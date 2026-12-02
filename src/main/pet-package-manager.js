/* 毛茸茸 v0.3 — Pet Package Manager（主进程）
   扫描内置宠物包（pets/official/*），校验 manifest，维护 installed-pets.json
   （数组结构，为 v0.4 多宠物留模型）。v0.3 不支持用户安装宠物包。 */
'use strict';
const path = require('path');
const fs = require('fs');
const { loadManifestFile } = require('../shared/pet-schema');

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
    this.pets = new Map();       // id -> { manifest, dir }
    this.activeId = null;
  }

  // 启动时扫描内置宠物目录，全部过一遍 Manifest Validator
  scan() {
    this.pets.clear();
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
        this.pets.set(res.manifest.id, { manifest: res.manifest, dir });
      }
    } catch (e) {
      console.error('[pets] 扫描内置宠物失败:', e);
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
    // 补登记内置宠物（installed 数组只增不减，v0.4 安装宠物包时复用同一模型）
    for (const id of this.pets.keys()) {
      if (!this.installed.installed.some((p) => p.id === id)) {
        this.installed.installed.push({ id, version: this.pets.get(id).manifest.version, source: 'builtin' });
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
