/* 毛茸茸 v0.3 — Pet Manifest v1 校验器（仅主进程使用）
   v0.3 只加载内置宠物（pets/official/*），但校验规则按未来 .mrpet 包的
   安全标准来写：路径穿越、绝对路径、外部协议、资源存在性全部拦下。 */
'use strict';
const fs = require('fs');
const path = require('path');

const KNOWN_ADAPTERS = ['cat', 'corgi', 'sphynx', 'bengal', 'ragdoll', 'abyssinian',
  'shiba', 'husky', 'golden', 'samoyed', 'bordercollie', 'australian',
  'germanshepherd', 'rural', 'poodle', 'bichon'];
const KNOWN_SPECIES = ['cat', 'dog'];   // 卡片只分猫 / 狗，花色是物种下面的子选项
const KNOWN_ANIMATIONS = ['idle', 'typing', 'blink', 'sleep', 'groom', 'happy', 'wheel'];
const KNOWN_CAPABILITIES = ['keyboard.activity', 'mouse.position', 'mouse.interaction'];
const MAX_MANIFEST_BYTES = 64 * 1024;

// 执行清单第 9 条：schemaVersion + 逐级迁移。
// 新包显式写 schemaVersion: 2；老包缺省按 1 处理，加载时自动升到当前版本。
const CURRENT_SCHEMA_VERSION = 2;

// v1 -> v2：v1 没有 schemaVersion 字段；appearance.type 缺省 svg，
// capabilities 缺省空数组 = 不订阅输入事件（校验器同样接受空数组，见 validateManifest）。
const MIGRATIONS = {
  1: (m) => {
    const out = Object.assign({}, m);
    if (!out.appearance) out.appearance = {};
    if (!out.appearance.type) out.appearance.type = 'svg';
    if (!Array.isArray(out.capabilities)) out.capabilities = [];
    out._migratedFrom = 1;
    return out;
  }
};

// 把老 manifest 升到当前版本；版本非法直接拒绝，不让坏包混进运行时。
function migrateManifest(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, errors: ['manifest 必须是 JSON 对象'] };
  }
  const v = raw.schemaVersion == null ? 1 : raw.schemaVersion;
  if (!Number.isInteger(v) || v < 1 || v > CURRENT_SCHEMA_VERSION) {
    return { ok: false, errors: ['schemaVersion 非法：' + String(v) + '（支持 1~' + CURRENT_SCHEMA_VERSION + '）'] };
  }
  let cur = Object.assign({}, raw);
  const from = v;
  for (let ver = v; ver < CURRENT_SCHEMA_VERSION; ver++) {
    if (!MIGRATIONS[ver]) return { ok: false, errors: ['缺少 schemaVersion ' + ver + ' 的迁移规则'] };
    cur = MIGRATIONS[ver](cur);
  }
  cur.schemaVersion = CURRENT_SCHEMA_VERSION;
  return { ok: true, manifest: cur, migratedFrom: from < CURRENT_SCHEMA_VERSION ? from : null };
}

// 资源路径只允许包内相对路径：禁绝对路径、盘符、协议头、路径穿越。
// v0.6 修复（P2-5）：不再用 p.includes('..') 一刀切（那会误伤 assets/cat..svg 这种
// 合法文件名），改成按分隔符拆段，只拒绝真正的 .. 段；拼接后的最终路径另外校验。
function isSafeRelPath(p) {
  if (typeof p !== 'string' || !p || p.length > 200) return false;
  if (/^[a-zA-Z]:[\\/]/.test(p)) return false;              // C:\...
  if (/^[\\/]/.test(p)) return false;                        // 绝对路径 / UNC
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(p)) return false;    // file:/// http:// ...
  if (/[<>"|?*\u0000-\u001f]/.test(p)) return false;
  const segs = p.split(/[\\/]+/);
  for (const seg of segs) {
    if (seg === '..') return false;                          // 只拒绝「整段是 ..」
  }
  return true;
}

function _norm(p) {
  const s = String(p);
  return process.platform === 'win32' ? s.toLowerCase() : s;
}

function _inside(root, full) {
  const r = _norm(root).replace(/[\\/]+$/, '');
  const f = _norm(full);
  return f === r || f.startsWith(r + path.sep) || f.startsWith(r + '/');
}

// 把相对路径落到 baseDir 里并确认没跑出去；存在时再用 realpath 核一遍（防符号链接逃逸）。
function resolveInside(baseDir, rel) {
  if (!isSafeRelPath(rel)) return null;
  const root = path.resolve(baseDir);
  const full = path.resolve(root, rel);
  if (!_inside(root, full)) return null;
  try {
    const real = fs.realpathSync(full);
    if (!_inside(fs.realpathSync(root), real)) return null;
    return real;
  } catch (_) {
    return full;   // 还不存在（新建包/占位资源）就只看字符串路径
  }
}

function checkLocalizedText(v) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
  const out = {};
  for (const [lang, text] of Object.entries(v)) {
    if (/^[a-zA-Z]{2,5}(-[a-zA-Z0-9]{2,8})?$/.test(lang) && typeof text === 'string') {
      out[lang] = text.slice(0, 120);
    }
  }
  return Object.keys(out).length ? out : null;
}

function checkSemver(v) {
  return typeof v === 'string' && /^\d{1,3}\.\d{1,3}\.\d{1,3}(-[\w.]+)?$/.test(v) ? v : null;
}

// 校验一个 manifest 对象；成功返回 { ok:true, manifest:清洗后的规范对象, warnings:[] }，
// 失败返回 { ok:false, errors:[...] }。baseDir 用于资源存在性检查。
function validateManifest(input, baseDir) {
  const errors = [];
  const warnings = [];
  const need = (cond, msg) => { if (!cond) errors.push(msg); };

  // 第 9 条：先按 schemaVersion 迁移，再走原有校验；迁移失败直接返回错误。
  const mig = migrateManifest(input);
  if (!mig.ok) return mig;
  const raw = mig.manifest;

  need(raw.manifestVersion === 1, 'manifestVersion 必须为 1');
  need(typeof raw.id === 'string' && /^[a-z0-9]+(\.[a-z0-9_-]+){2,3}$/.test(raw.id),
    'id 必须形如 official.cat.default（小写字母/数字/点/连字符，至少三段）');
  const name = checkLocalizedText(raw.name);
  need(name, 'name 必须是多语言文本对象（如 {"zh-CN":"毛茸茸"}）');
  need(checkSemver(raw.version), 'version 必须是语义化版本（如 1.0.0）');
  need(typeof raw.author === 'string' && raw.author.length <= 80, 'author 缺失或过长');
  const species = raw.species == null ? 'cat' : raw.species;
  need(KNOWN_SPECIES.includes(species), `species 必须是 ${KNOWN_SPECIES.join('/')}`);

  const runtime = raw.runtime || {};
  need(typeof runtime.adapter === 'string' && KNOWN_ADAPTERS.includes(runtime.adapter),
    `runtime.adapter 必须是内置适配器之一：${KNOWN_ADAPTERS.join('/')}`);
  const minVersion = checkSemver(runtime.minVersion);
  need(minVersion, 'runtime.minVersion 必须是语义化版本');

  const appearance = raw.appearance || {};
  need(appearance.type === 'svg' || appearance.type === 'html', 'appearance.type 只支持 svg/html');
  if (appearance.entry != null) {
    need(isSafeRelPath(appearance.entry), 'appearance.entry 必须是包内相对路径');
    if (baseDir && isSafeRelPath(appearance.entry)) {
      const p = resolveInside(baseDir, appearance.entry);
      if (!p) warnings.push(`appearance.entry 解析后跑出了宠物包目录：${appearance.entry}`);
      else if (!fs.existsSync(p)) warnings.push(`appearance.entry 不存在：${appearance.entry}`);
    }
  }

  const animations = raw.animations || {};
  need(animations && typeof animations === 'object' && !Array.isArray(animations)
    && Object.keys(animations).length > 0, 'animations 至少要声明一项');
  for (const [key, def] of Object.entries(animations)) {
    need(KNOWN_ANIMATIONS.includes(key), `未知动画名：${key}（允许：${KNOWN_ANIMATIONS.join('/')}）`);
    need(def && def.type === 'native', `动画 ${key} 的 type 必须是 native（v0.3 不支持数据驱动动画）`);
  }

  // v0.6 修复（P1-5）：迁移器给老包补的是空数组，校验器却要求至少一项 ——
  // 老包缺 capabilities 必被拒，等于迁移白做。现在统一口径：允许空数组，
  // 语义是「这只宠物不订阅任何输入事件」（只做外观/自带动画），逐项仍在白名单内。
  const capabilities = raw.capabilities || [];
  need(Array.isArray(capabilities), 'capabilities 必须是数组');
  for (const c of capabilities) {
    need(typeof c === 'string' && KNOWN_CAPABILITIES.includes(c), `未知能力：${c}`);
  }

  if (raw.behaviors != null) {
    need(raw.behaviors.entry == null || isSafeRelPath(raw.behaviors.entry),
      'behaviors.entry 必须是包内相对路径');
    if (baseDir && raw.behaviors.entry && isSafeRelPath(raw.behaviors.entry)) {
      const p = resolveInside(baseDir, raw.behaviors.entry);
      if (!p) warnings.push(`behaviors.entry 解析后跑出了宠物包目录：${raw.behaviors.entry}`);
      else if (!fs.existsSync(p)) warnings.push(`behaviors.entry 不存在：${raw.behaviors.entry}`);
    }
  }

  if (errors.length) return { ok: false, errors };

  // 清洗：只保留规范字段，杜绝夹带
  const manifest = {
    manifestVersion: 1,
    schemaVersion: CURRENT_SCHEMA_VERSION,
    id: raw.id,
    name,
    description: checkLocalizedText(raw.description) || {},
    version: raw.version,
    author: raw.author,
    species,
    runtime: { adapter: runtime.adapter, minVersion },
    appearance: { type: appearance.type, entry: appearance.entry || null },
    animations: Object.fromEntries(Object.entries(animations).map(([k, d]) => [k, { type: 'native' }])),
    behaviors: raw.behaviors && raw.behaviors.entry ? { entry: raw.behaviors.entry } : null,
    capabilities: capabilities.slice()
  };
  return { ok: true, manifest, warnings, migratedFrom: mig.migratedFrom };
}

// 从磁盘读取并校验一个 manifest.json 文件
function loadManifestFile(file) {
  try {
    const st = fs.statSync(file);
    if (st.size > MAX_MANIFEST_BYTES) return { ok: false, errors: ['manifest 文件超过 64KB 上限'] };
    const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
    return validateManifest(raw, path.dirname(file));
  } catch (e) {
    return { ok: false, errors: ['manifest 读取/解析失败：' + (e && e.message ? e.message : e)] };
  }
}

module.exports = { validateManifest, loadManifestFile, migrateManifest, isSafeRelPath,
  resolveInside, CURRENT_SCHEMA_VERSION, KNOWN_ADAPTERS, KNOWN_CAPABILITIES, KNOWN_SPECIES };
