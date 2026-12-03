/* 毛茸茸 v0.3 — Pet Package Manager（主进程）
   扫描内置宠物包（pets/official/*），校验 manifest，维护 installed-pets.json
   （数组结构，为 v0.4 多宠物留模型）。v0.3 不支持用户安装宠物包。 */
'use strict';
const path = require('path');
const fs = require('fs');
const { loadManifestFile } = require('../shared/pet-schema');
const Behavior = require('../shared/behavior-params');
const { LIMITS } = require('../shared/declarative-limits');
// v0.6.0 Batch 6：安装期体检复用渲染层的校验器，避免主进程再写一套规则。
const SvgSanitizer = require('../renderer/adapters/declarative/svg-sanitizer');
const AnimationSchema = require('../shared/animation-schema');
const BehaviorSchema = require('../shared/behavior-schema');

const PETS_DIR = path.join(__dirname, '..', '..', 'pets');
// 内置宠物的展示顺序（readdir 的字母序会把豹猫排到最前，默认宠物就变了）
const PET_ORDER = [
  // 猫（默认猫排第一，避免 readdir 字母序把别种花色设成默认）
  'official.cat.default', 'official.sphynx.default', 'official.bengal.default',
  'official.ragdoll.default', 'official.abyssinian.default',
  // 狗（柯基排第一，其余按常见程度排）
  'official.corgi.default', 'official.shiba.default', 'official.husky.default',
  'official.golden.default', 'official.samoyed.default', 'official.bordercollie.default',
  'official.australian.default', 'official.germanshepherd.default', 'official.rural.default',
  'official.poodle.default', 'official.bichon.default'
];
const BUILTIN_DIR = path.join(PETS_DIR, 'official');

class PetPackageManager {
  constructor(userDataDir) {
    this.platformDir = path.join(userDataDir, 'platform');
    this.installedFile = path.join(this.platformDir, 'installed-pets.json');
    // v0.5.1 第三批：用户安装的 .mrpet 解压到 <userData>/pets/<id>，与内置目录分开
    this.userPetsDir = path.join(userDataDir, 'pets');
    this.pets = new Map();       // id -> { manifest, dir, source }
    this.activeId = null;
  }

  /* 安装/升级中断留下的临时目录（.install-<rand> / <id>.old-<ts>）：
     超过 1 小时的一律清掉，避免失败安装越攒越多；1 小时内的可能是正在进行，保留。 */
  _cleanStaleTemps() {
    const cutoff = Date.now() - 60 * 60 * 1000;
    try {
      if (!fs.existsSync(this.userPetsDir)) return;
      for (const entry of fs.readdirSync(this.userPetsDir, { withFileTypes: true })) {
        if (!entry.isDirectory()) continue;
        const isTemp = entry.name.startsWith('.install-') || /\.old-\d+/.test(entry.name);
        if (!isTemp) continue;
        const full = path.join(this.userPetsDir, entry.name);
        try {
          if (fs.statSync(full).mtimeMs < cutoff) fs.rmSync(full, { recursive: true, force: true });
        } catch (_) { /* 清不掉留给下次 */ }
      }
    } catch (_) { /* 目录读不了就算了 */ }
  }

  // 启动时扫描内置宠物目录，全部过一遍 Manifest Validator
  scan() {
    this.pets.clear();
    this._cleanStaleTemps();
    try {
      for (const entry of fs.readdirSync(BUILTIN_DIR, { withFileTypes: true })) {
        if (!entry.isDirectory()) continue;
        const dir = path.join(BUILTIN_DIR, entry.name);
        const file = path.join(dir, 'manifest.json');
        if (!fs.existsSync(file)) continue;
        const res = loadManifestFile(file);
        if (!res.ok) {
          console.error(`[pets] 内置宠物 ${entry.name} 的 manifest 校验失败，已跳过:\n  - ` + res.errors.join('\n  - '));
          continue;
        }
        if (res.warnings && res.warnings.length) {
          console.warn(`[pets] ${res.manifest.id} 警告:`, res.warnings.join('; '));
        }
        this.pets.set(res.manifest.id, { manifest: res.manifest, dir, source: 'builtin' });
      }
    } catch (e) {
      console.error('[pets] 扫描内置宠物失败:', e);
    }
    // v0.5.1 第三批：扫描用户安装的宠物包（id 与内置冲突的直接跳过，不让第三方顶替官方）
    try {
      if (fs.existsSync(this.userPetsDir)) {
        for (const entry of fs.readdirSync(this.userPetsDir, { withFileTypes: true })) {
          if (!entry.isDirectory() || entry.name.startsWith('.')) continue;
          const dir = path.join(this.userPetsDir, entry.name);
          const file = path.join(dir, 'manifest.json');
          if (!fs.existsSync(file)) continue;
          const res = loadManifestFile(file);
          if (!res.ok) {
            console.error(`[pets] 用户宠物 ${entry.name} 的 manifest 校验失败，已跳过:\n  - ` + res.errors.join('\n  - '));
            continue;
          }
          if (this.pets.has(res.manifest.id)) {
            console.warn('[pets] 用户宠物 id 与内置重复，已跳过:', res.manifest.id);
            continue;
          }
          this.pets.set(res.manifest.id, { manifest: res.manifest, dir, source: 'user' });
        }
      }
    } catch (e) {
      console.error('[pets] 扫描用户宠物失败:', e);
    }
    // 按 PET_ORDER 重排（不认识的排到最后，同序按 id）
    const ordered = new Map();
    Array.from(this.pets.keys())
      .sort((a, b) => {
        const ia = PET_ORDER.indexOf(a), ib = PET_ORDER.indexOf(b);
        return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || (a < b ? -1 : a > b ? 1 : 0);
      })
      .forEach((id) => ordered.set(id, this.pets.get(id)));
    this.pets = ordered;
    this.loadInstalled();
    return Array.from(this.pets.values()).map((p) => p.manifest);
  }

  // installed-pets.json：{ schemaVersion, activePetId, installed: [{id, version, source}] }
  loadInstalled() {
    let data = null;
    try {
      if (fs.existsSync(this.installedFile)) {
        data = JSON.parse(fs.readFileSync(this.installedFile, 'utf8'));
      }
    } catch (e) {
      console.error('[pets] installed-pets.json 读取失败，按空数据处理:', e);
      data = null;
    }
    if (!data || data.schemaVersion !== 1 || !Array.isArray(data.installed)) {
      this.installed = { schemaVersion: 1, activePetId: null, installed: [] };
    } else {
      this.installed = {
        schemaVersion: 1,
        activePetId: typeof data.activePetId === 'string' ? data.activePetId : null,
        installed: data.installed.filter((p) => p && typeof p.id === 'string').slice(0, 64)
      };
    }
    // 读侧兜底：用户宠物目录已经不在的登记视为失效（比如卸载时写盘失败，旧 json 里还留着）。
    // 不剔除的话每次启动都会把已删的宠物重新登记一遍。
    this.installed.installed = this.installed.installed.filter((p) => {
      if (!p || p.source !== 'user') return true;
      try { return fs.existsSync(path.join(this.userPetsDir, p.id)); } catch (_) { return true; }
    });
    // 补登记内置/用户宠物（installed 数组只增不减，卸载时单独删条目）
    for (const [id, rec] of this.pets) {
      const exist = this.installed.installed.find((p) => p.id === id);
      if (!exist) {
        this.installed.installed.push({ id, version: rec.manifest.version, source: rec.source });
      } else {
        exist.version = rec.manifest.version;
        exist.source = rec.source;
      }
    }
    // 当前激活的宠物：优先上次记录；无效则退回第一只内置宠物
    if (this.installed.activePetId && this.pets.has(this.installed.activePetId)) {
      this.activeId = this.installed.activePetId;
    } else {
      this.activeId = this.pets.size ? this.pets.keys().next().value : null;
    }
    this.saveInstalled();
  }

  // 第二批第 3 条：原子写。断电/崩溃时最多丢掉这一次写入，不会留下半截 JSON
  // （半截文件会被 loadInstalled 当成「读取失败 → 空数据」，等于把已登记宠物全清零）。
  saveInstalled() {
    const tmp = this.installedFile + '.tmp';
    try {
      fs.mkdirSync(this.platformDir, { recursive: true });
      fs.writeFileSync(tmp, JSON.stringify(this.installed, null, 2));
      fs.renameSync(tmp, this.installedFile);   // 同目录 rename：POSIX/Windows 都是原子替换
      return true;
    } catch (e) {
      console.error('[pets] installed-pets.json 写入失败:', e);
      try { if (fs.existsSync(tmp)) fs.unlinkSync(tmp); } catch (_) { /* 清理尽力 */ }
      return false;
    }
  }

  list() { return Array.from(this.pets.values()).map((p) => p.manifest); }
  getActive() {
    const rec = this.pets.get(this.activeId);
    return rec ? { manifest: rec.manifest, dir: rec.dir } : null;
  }
  get(id) { return this.pets.get(id) || null; }

  // v0.5.1 第三批：读出并归一化该宠物的行为参数（blink / idle / groom / typing 等）。
  // 文件缺失、超限、JSON 坏、entry 指到宠物目录外面，一律回落内置默认值，绝不抛。
  readBehaviors(id) {
    const MAX_BYTES = 64 * 1024;
    const rec = this.pets.get(id);
    if (!rec) return Behavior.normalize(null);
    const entry = (rec.manifest && rec.manifest.behaviors && rec.manifest.behaviors.entry) || 'behaviors/default.json';
    try {
      const base = path.resolve(rec.dir);
      const full = path.resolve(base, entry);
      if (!(full === base || full.startsWith(base + path.sep))) {
        console.warn('[pets] 行为文件路径越界，已用默认值:', entry);
        return Behavior.normalize(null);
      }
      const st = fs.statSync(full);
      if (!st.isFile() || st.size > MAX_BYTES) {
        console.warn('[pets] 行为文件过大或不是文件，已用默认值:', entry, st.size);
        return Behavior.normalize(null);
      }
      const raw = JSON.parse(fs.readFileSync(full, 'utf8'));
      return Behavior.normalize(raw);
    } catch (e) {
      console.warn('[pets] 行为文件读取失败，已用默认值:', id, e && e.message);
      return Behavior.normalize(null);
    }
  }

  // v0.6.0 Batch 2：读出声明式宠物的外观 SVG 文本，随 PET_LOAD 一起下发。
  // 渲染层没有文件系统权限（也不该有），所以资源统一由主进程读、走 IPC。
  // 这里只做粗筛（体积 + 明显危险字符），真正的白名单重建在渲染层的 MRRSvg.sanitize。
  // 非声明式宠物（内置 16 只）返回 null，渲染层照旧走静态画布。
  readAppearance(id) {
    const rec = this.pets.get(id);
    if (!rec) return null;
    const m = rec.manifest || {};
    if (!m.runtime || m.runtime.adapter !== 'declarative-svg') return null;
    const entry = (m.appearance && m.appearance.entry) || null;
    if (!entry) return { ok: false, error: '缺少 appearance.entry' };
    try {
      const base = path.resolve(rec.dir);
      const full = path.resolve(base, entry);
      if (!(full === base || full.startsWith(base + path.sep))) {
        return { ok: false, error: '外观文件路径越界：' + entry };
      }
      const st = fs.statSync(full);
      if (!st.isFile()) return { ok: false, error: '外观文件不是普通文件：' + entry };
      if (st.size > LIMITS.svgBytes) {
        return { ok: false, error: `外观文件超过 ${Math.round(LIMITS.svgBytes / 1024)} KB 上限` };
      }
      const text = fs.readFileSync(full, 'utf8');
      return {
        ok: true,
        entry,
        bytes: st.size,
        viewBox: (m.appearance && m.appearance.viewBox) || null,
        text
      };
    } catch (e) {
      return { ok: false, error: '外观文件读取失败：' + (e && e.message ? e.message : e) };
    }
  }

  // v0.6.0 Batch 3：读出声明式宠物的动画定义，随 PET_LOAD 下发。
  // manifest 里每条动画都可能指向同一个文件，按 entry 去重后合并；同名动画后者覆盖前者。
  // 只做「读 + 合并 + 解析」，格式校验交给 src/shared/animation-schema.js（渲染层与安装检查共用一份）。
  readAnimations(id) {
    const rec = this.pets.get(id);
    if (!rec) return null;
    const m = rec.manifest || {};
    if (!m.runtime || m.runtime.adapter !== 'declarative-svg') return null;

    const declared = m.animations && typeof m.animations === 'object' ? m.animations : {};
    const entries = [];
    Object.keys(declared).forEach((name) => {
      const a = declared[name];
      if (a && a.entry && entries.indexOf(a.entry) < 0) entries.push(a.entry);
    });
    if (!entries.length) return { ok: false, error: '缺少 animations.entry' };

    const base = path.resolve(rec.dir);
    const merged = {};
    let bytes = 0;
    for (const entry of entries) {
      try {
        const full = path.resolve(base, entry);
        if (!(full === base || full.startsWith(base + path.sep))) {
          return { ok: false, error: '动画文件路径越界：' + entry };
        }
        const st = fs.statSync(full);
        if (!st.isFile()) return { ok: false, error: '动画文件不是普通文件：' + entry };
        if (st.size > LIMITS.animBytes) {
          return { ok: false, error: `动画文件超过 ${Math.round(LIMITS.animBytes / 1024)} KB 上限` };
        }
        bytes += st.size;
        const doc = JSON.parse(fs.readFileSync(full, 'utf8'));
        const anims = doc && typeof doc === 'object' && doc.animations && typeof doc.animations === 'object'
          ? doc.animations : null;
        if (!anims) return { ok: false, error: '动画文件缺少 animations 对象：' + entry };
        Object.keys(anims).forEach((n) => { merged[n] = anims[n]; });
      } catch (e) {
        return { ok: false, error: '动画文件读取失败：' + (e && e.message ? e.message : e) };
      }
    }
    return { ok: true, entries, bytes, doc: { version: 1, animations: merged } };
  }

  // v0.6.0 Batch 4：读出声明式宠物的行为状态机（behaviors.json）。
  // 只读不判：格式校验交给 src/shared/behavior-schema.js，主进程不重复实现一套。
  readBehaviorTree(id) {
    const rec = this.pets.get(id);
    if (!rec) return null;
    const m = rec.manifest || {};
    if (!m.runtime || m.runtime.adapter !== 'declarative-svg') return null;
    const entry = (m.behaviors && m.behaviors.entry) || null;
    if (!entry) return { ok: false, error: '缺少 behaviors.entry' };
    try {
      const base = path.resolve(rec.dir);
      const full = path.resolve(base, entry);
      if (!(full === base || full.startsWith(base + path.sep))) {
        return { ok: false, error: '行为文件路径越界：' + entry };
      }
      const st = fs.statSync(full);
      if (!st.isFile()) return { ok: false, error: '行为文件不是普通文件：' + entry };
      if (st.size > LIMITS.behaviorBytes) {
        return { ok: false, error: `行为文件超过 ${Math.round(LIMITS.behaviorBytes / 1024)} KB 上限` };
      }
      const doc = JSON.parse(fs.readFileSync(full, 'utf8'));
      if (!doc || typeof doc !== 'object' || !doc.states || typeof doc.states !== 'object') {
        return { ok: false, error: '行为文件缺少 states 对象' };
      }
      return { ok: true, entry, bytes: st.size, doc };
    } catch (e) {
      return { ok: false, error: '行为文件读取失败：' + (e && e.message ? e.message : e) };
    }
  }

  // v0.6.0 Batch 6：设置页宠物卡缩略图。
  // 返回 data URL（不把文件路径暴露给渲染层），声明式包没写 preview.entry 时返回 null，
  // 设置页自己回落到内置品种图。预览图也走体积与格式体检：SVG 必须过安全粗筛。
  readPreview(id) {
    const rec = this.pets.get(id);
    if (!rec) return null;
    const m = rec.manifest || {};
    const entry = (m.preview && m.preview.entry) || null;
    if (!entry) return null;
    const MAX_BYTES = 256 * 1024;
    const MIME = {
      '.svg': 'image/svg+xml', '.png': 'image/png',
      '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp'
    };
    try {
      const base = path.resolve(rec.dir);
      const full = path.resolve(base, entry);
      if (!(full === base || full.startsWith(base + path.sep))) return null;
      const st = fs.statSync(full);
      if (!st.isFile() || st.size > MAX_BYTES) return null;
      const ext = path.extname(full).toLowerCase();
      const mime = MIME[ext];
      if (!mime) return null;
      const buf = fs.readFileSync(full);
      if (mime === 'image/svg+xml') {
        const scan = SvgSanitizer.precheck(buf.toString('utf8'));
        if (!scan.ok) return null;
      }
      return `data:${mime};base64,${buf.toString('base64')}`;
    } catch (_) {
      return null;
    }
  }

  // 切换宠物：只接受已扫描登记过的 id（校验过的 manifest）。
  // persist=false：先不写盘，等渲染层确认装载成功后再 saveInstalled()（P1-1 回滚用）。
  setActive(id, { persist = true } = {}) {
    if (!this.pets.has(id)) return null;
    this.activeId = id;
    this.installed.activePetId = id;
    if (persist) this.saveInstalled();
    return this.getActive();
  }

  // P1-1：装载失败回滚——把激活宠物退回 prevId；prevId 无效则退回另一只内置宠物。
  // 总会写盘，保证 installed-pets.json 不指向装载失败的宠物。
  revertActive(prevId) {
    if (!prevId || !this.pets.has(prevId)) {
      for (const id of this.pets.keys()) {
        if (id !== this.activeId) { prevId = id; break; }
      }
    }
    if (prevId && this.pets.has(prevId)) {
      this.activeId = prevId;
      this.installed.activePetId = prevId;
    }
    this.saveInstalled();
    return this.getActive();
  }

  // P1-1：除 excludeId 外的第一只内置宠物（启动首装失败时找备胎用）
  fallbackFrom(excludeId) {
    for (const [id, rec] of this.pets) {
      if (id !== excludeId) return { manifest: rec.manifest, dir: rec.dir };
    }
    return null;
  }

  // ================= v0.5.1 第三批：.mrpet 第三方安装 =================
  // 包格式：zip，根目录必须有 manifest.json（其余资源相对根目录）。
  // 安全边界：只接受普通文件、拒绝路径穿越/绝对路径/盘符/符号链接，
  // 限制条目数、单文件与总解压体积，防止 zip 炸弹把磁盘写满。
  // 先解到 <userData>/pets/.install-<rand> 校验，通过后才 rename 成 <id>；
  // 同 id 的旧用户包先挪到 .old-<ts>，成功后删除，失败恢复。
  static get ZIP_LIMITS() {
    return { entries: 300, fileBytes: 32 * 1024 * 1024, totalBytes: 96 * 1024 * 1024 };
  }

  _checkZipEntry(entry) {
    const raw = String(entry.entryName || '');
    if (!raw || raw.length > 240) return '文件名为空或过长';
    if (/[\\]/.test(raw)) return '文件名含反斜杠：' + raw;
    if (raw.startsWith('/') || /^[A-Za-z]:/.test(raw)) return '绝对路径：' + raw;
    if (raw.split('/').some((seg) => seg === '..' || seg === '.')) return '路径穿越：' + raw;
    if (/[\x00-\x1f]/.test(raw)) return '控制字符：' + raw;
    // 符号链接（unix 权限位 0xA000）
    const mode = (entry.attr >>> 16) & 0xF000;
    if (mode === 0xA000) return '不允许符号链接：' + raw;
    return '';
  }

  /* v0.6.0 Batch 6：安装期的声明式资源体检。
     在解压临时目录里就把外观 SVG、animations.json、behaviors.json 过一遍，
     用的是渲染层同一批校验器（MRRSvg.precheck / animation-schema / behavior-schema）。
     坏包直接拒装：宁可不装，也不要把「装上就崩」的包放进 pets/。 */
  _checkDeclarativeResources(dir, manifest) {
    if (!manifest.runtime || manifest.runtime.adapter !== 'declarative-svg') return '';
    const base = path.resolve(dir);
    const readInside = (entry, limitBytes, label) => {
      if (!entry) return { error: label + '入口为空' };
      const full = path.resolve(base, entry);
      if (!(full === base || full.startsWith(base + path.sep))) return { error: label + '路径越界：' + entry };
      let st;
      try { st = fs.statSync(full); } catch (_) { return { error: label + '不存在：' + entry }; }
      if (!st.isFile()) return { error: label + '不是普通文件：' + entry };
      if (st.size > limitBytes) return { error: label + '超过 ' + Math.round(limitBytes / 1024) + ' KB 上限' };
      try { return { size: st.size, text: fs.readFileSync(full, 'utf8') }; }
      catch (e) { return { error: label + '读取失败：' + (e && e.message || e) }; }
    };

    // 1) 外观 SVG
    const app = readInside(manifest.appearance && manifest.appearance.entry, LIMITS.svgBytes, '外观文件');
    if (app.error) return app.error;
    const scan = SvgSanitizer.precheck(app.text);
    if (!scan.ok) return '外观 SVG 未通过安全检查：' + scan.error;

    // 2) 动画：按 entry 去重合并后再校验（与 readAnimations 的合并口径一致）
    const declared = manifest.animations && typeof manifest.animations === 'object' ? manifest.animations : {};
    const entries = [];
    Object.keys(declared).forEach((n) => {
      const a = declared[n];
      if (a && a.entry && entries.indexOf(a.entry) < 0) entries.push(a.entry);
    });
    const merged = {};
    for (const entry of entries) {
      const f = readInside(entry, LIMITS.animBytes, '动画文件');
      if (f.error) return f.error;
      let doc;
      try { doc = JSON.parse(f.text); } catch (_) { return '动画文件不是合法 JSON：' + entry; }
      if (!doc || typeof doc !== 'object' || !doc.animations || typeof doc.animations !== 'object') {
        return '动画文件缺少 animations 对象：' + entry;
      }
      Object.keys(doc.animations).forEach((n) => { merged[n] = doc.animations[n]; });
    }
    const animRes = AnimationSchema.normalize({ version: 1, animations: merged });
    if (!animRes.ok) return '动画格式校验失败：' + animRes.error;
    const animNames = Object.keys(animRes.animations);
    const absent = Object.keys(declared).filter((n) => animNames.indexOf(n) < 0);
    if (absent.length) return 'manifest 声明的动画在动画文件里不存在：' + absent.join('、');

    // 3) 行为：先查状态机引用的动画是否都在，再校验格式
    const beh = readInside(manifest.behaviors && manifest.behaviors.entry, LIMITS.behaviorBytes, '行为文件');
    if (beh.error) return beh.error;
    let behaviorDoc;
    try { behaviorDoc = JSON.parse(beh.text); } catch (_) { return '行为文件不是合法 JSON：' + (manifest.behaviors && manifest.behaviors.entry); }
    if (behaviorDoc && behaviorDoc.states && typeof behaviorDoc.states === 'object') {
      const missing = [];
      Object.keys(behaviorDoc.states).forEach((n) => {
        const a = behaviorDoc.states[n] && behaviorDoc.states[n].animation;
        if (a && animNames.indexOf(a) < 0 && missing.indexOf(a) < 0) missing.push(a);
      });
      if (missing.length) return '行为状态引用了未定义的动画：' + missing.join('、');
    }
    const behRes = BehaviorSchema.normalize(behaviorDoc, { animations: animNames });
    if (!behRes.ok) return '行为格式校验失败：' + behRes.error;
    return '';
  }

  /**
   * 安装一个 .mrpet（zip）。
   * @returns {{ok:true, id:string, version:string, replaced:boolean} | {ok:false, reason:string}}
   */
  installPackage(zipPath) {
    let AdmZip;
    try { AdmZip = require('adm-zip'); } catch (_) { return { ok: false, reason: '缺少解压组件（adm-zip）' }; }
    const lim = PetPackageManager.ZIP_LIMITS;
    let zip;
    try {
      const size = fs.statSync(zipPath).size;
      if (size > lim.totalBytes) return { ok: false, reason: '包太大（上限 ' + Math.round(lim.totalBytes / 1048576) + ' MB）' };
      zip = new AdmZip(zipPath);
    } catch (e) {
      return { ok: false, reason: '不是合法的 zip：' + (e && e.message || e) };
    }

    const entries = zip.getEntries();
    if (!entries.length) return { ok: false, reason: '空包' };
    if (entries.length > lim.entries) return { ok: false, reason: '条目太多（上限 ' + lim.entries + '）' };
    let total = 0;
    for (const en of entries) {
      const bad = this._checkZipEntry(en);
      if (bad) return { ok: false, reason: bad };
      total += Number(en.header.size || 0);
      if (Number(en.header.size || 0) > lim.fileBytes) {
        return { ok: false, reason: '单个文件超过 ' + Math.round(lim.fileBytes / 1048576) + ' MB：' + en.entryName };
      }
      if (total > lim.totalBytes) return { ok: false, reason: '解压后体积超过 ' + Math.round(lim.totalBytes / 1048576) + ' MB' };
    }
    if (!entries.some((en) => String(en.entryName).toLowerCase() === 'manifest.json')) {
      return { ok: false, reason: '包根目录没有 manifest.json' };
    }

    const stamp = Date.now() + '-' + Math.random().toString(36).slice(2, 8);
    const tmpDir = path.join(this.userPetsDir, '.install-' + stamp);
    let targetDir = '';
    let backupDir = '';
    try {
      fs.mkdirSync(tmpDir, { recursive: true });
      zip.extractAllTo(tmpDir, true);
      const res = loadManifestFile(path.join(tmpDir, 'manifest.json'));
      if (!res.ok) return { ok: false, reason: 'manifest 校验失败：' + res.errors.join('；') };
      const badResource = this._checkDeclarativeResources(tmpDir, res.manifest);
      if (badResource) return { ok: false, reason: badResource };
      const id = res.manifest.id;
      if (this.pets.get(id) && this.pets.get(id).source === 'builtin') {
        return { ok: false, reason: '不能覆盖内置宠物（' + id + '）' };
      }
      targetDir = path.join(this.userPetsDir, id);
      let replaced = false;
      if (fs.existsSync(targetDir)) {
        replaced = true;
        backupDir = targetDir + '.old-' + stamp;
        fs.renameSync(targetDir, backupDir);
      }
      fs.renameSync(tmpDir, targetDir);
      if (backupDir) { try { fs.rmSync(backupDir, { recursive: true, force: true }); } catch (_) { /* 旧包删不掉不影响新包 */ } }
      const prevActive = this.activeId;
      this.scan();
      // 若之前激活的宠物还在，保持不变；否则沿用旧逻辑（首只内置）
      if (prevActive && this.pets.has(prevActive)) this.setActive(prevActive);
      return { ok: true, id, version: res.manifest.version, replaced };
    } catch (e) {
      try { if (backupDir && fs.existsSync(backupDir) && !fs.existsSync(targetDir)) fs.renameSync(backupDir, targetDir); } catch (_) { /* 尽力恢复 */ }
      return { ok: false, reason: '安装失败：' + (e && e.message || e) };
    } finally {
      // 校验失败/内置冲突等提前 return 时临时目录也要清掉，别在 pets/ 下留下 .install-*
      try { if (fs.existsSync(tmpDir)) fs.rmSync(tmpDir, { recursive: true, force: true }); } catch (_) { /* 尽力清理 */ }
    }
  }

  /** 卸载用户宠物（内置不允许）。 */
  uninstall(id) {
    const rec = this.pets.get(id);
    if (!rec || rec.source !== 'user') return { ok: false, reason: '只能卸载自己安装的宠物' };
    try {
      fs.rmSync(rec.dir, { recursive: true, force: true });
    } catch (e) {
      return { ok: false, reason: '删除目录失败：' + (e && e.message || e) };
    }
    this.installed.installed = this.installed.installed.filter((p) => p.id !== id);
    // 先落盘再 scan：scan() 里的 loadInstalled() 会从磁盘重读 installed-pets.json，
    // 旧写法先 scan 会把刚删掉的登记从旧文件里恢复回来。
    if (!this.pets.has(this.activeId) || this.activeId === id) {
      const rest = Array.from(this.pets.keys()).filter((k) => k !== id);
      this.activeId = rest.length ? rest[0] : null;
    }
    this.installed.activePetId = this.activeId;
    // 写盘失败不能假装成功：目录确实删了，但登记还在旧文件里，必须如实上报
    // （removed:true 让界面能说「文件已删除，但登记清理失败」，而不是笼统的「卸载失败」）。
    if (!this.saveInstalled()) {
      this.scan();
      return { ok: false, removed: true, reason: '登记文件写入失败', activeId: this.activeId };
    }
    this.scan();
    return { ok: true, activeId: this.activeId };
  }

  // ================= B9：宠物包热重载（v0.4.4） =================
  // 改完 pets/official/<id>/manifest.json 或 behaviors 后不用退出应用：
  // 监听整个 pets 目录（递归），600ms 防抖后回调；回调里由 main.js 重新 scan() 并原地重载。
  // fs.watch 在 Windows 上对深层文件变化偶尔会漏事件，所以回调侧仍以「整目录重扫」为准，
  // 不依赖事件里的文件名。watcher 出错就静默关掉，不影响正常使用。
  startWatch(onChange) {
    if (this._watch) return true;
    if (typeof onChange !== 'function') return false;
    this._onChange = onChange;
    try {
      this._watch = fs.watch(BUILTIN_DIR, { recursive: true }, () => {
        if (this._timer) clearTimeout(this._timer);
        this._timer = setTimeout(() => {
          this._timer = null;
          try { this._onChange(); } catch (e) { console.warn('[pets] 热重载回调失败:', e); }
        }, 600);
      });
      this._watch.on('error', (e) => {
        console.warn('[pets] 目录监听失效，热重载已关闭:', e && e.message);
        this.stopWatch();
      });
      return true;
    } catch (e) {
      console.warn('[pets] 无法监听宠物目录，热重载已关闭:', e && e.message);
      this._watch = null;
      return false;
    }
  }

  stopWatch() {
    if (this._timer) { clearTimeout(this._timer); this._timer = null; }
    if (this._watch) {
      try { this._watch.close(); } catch (_) { /* 已关闭 */ }
      this._watch = null;
    }
    this._onChange = null;
  }
}

module.exports = { PetPackageManager };
