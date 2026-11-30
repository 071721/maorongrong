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

// 资源路径只允许包内相对路径：禁绝对路径、盘符、协议头、路径穿越
function isSafeRelPath(p) {
  if (typeof p !== 'string' || !p || p.length > 200) return false;
  if (/^[a-zA-Z]:[\\/]/.test(p)) return false;              // C:\...
  if (/^\\\\/.test(p)) return false;                        // UNC
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(p)) return false;    // file:/// http:// ...
  if (p.includes('..')) return false;                       // 穿越上级目录
  if (/[<>"|?*\u0000-\u001f]/.test(p)) return false;
  return true;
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
function validateManifest(raw, baseDir) {
  const errors = [];
  const warnings = [];
  const need = (cond, msg) => { if (!cond) errors.push(msg); };

  need(raw && typeof raw === 'object' && !Array.isArray(raw), 'manifest 必须是 JSON 对象');
  if (errors.length) return { ok: false, errors };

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
      const p = path.join(baseDir, appearance.entry);
      if (!fs.existsSync(p)) warnings.push(`appearance.entry 不存在：${appearance.entry}`);
    }
  }

  const animations = raw.animations || {};
  need(animations && typeof animations === 'object' && !Array.isArray(animations)
    && Object.keys(animations).length > 0, 'animations 至少要声明一项');
  for (const [key, def] of Object.entries(animations)) {
    need(KNOWN_ANIMATIONS.includes(key), `未知动画名：${key}（允许：${KNOWN_ANIMATIONS.join('/')}）`);
    need(def && def.type === 'native', `动画 ${key} 的 type 必须是 native（v0.3 不支持数据驱动动画）`);
  }

  const capabilities = raw.capabilities || [];
  need(Array.isArray(capabilities) && capabilities.length > 0, 'capabilities 至少要声明一项');
  for (const c of capabilities) {
    need(typeof c === 'string' && KNOWN_CAPABILITIES.includes(c), `未知能力：${c}`);
  }

  if (raw.behaviors != null) {
    need(raw.behaviors.entry == null || isSafeRelPath(raw.behaviors.entry),
      'behaviors.entry 必须是包内相对路径');
  }

  if (errors.length) return { ok: false, errors };

  // 清洗：只保留规范字段，杜绝夹带
  const manifest = {
    manifestVersion: 1,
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
  return { ok: true, manifest, warnings };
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

module.exports = { validateManifest, loadManifestFile, isSafeRelPath, KNOWN_ADAPTERS, KNOWN_CAPABILITIES, KNOWN_SPECIES };
