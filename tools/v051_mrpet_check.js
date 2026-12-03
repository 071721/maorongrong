// EPIPE 防护：输出管道被关掉时 console.log 会抛 EPIPE，把主进程错误弹窗顶出来；
// 测试结果以退出码和日志为准。
process.stdout.on('error', () => {});
process.stderr.on('error', () => {});
/* v0.5.1 第三批：.mrpet 第三方安装回归（纯 Node）。
   用 adm-zip 现场造包，只碰临时 userData 目录：
   正常安装 / 升级替换 / 内置 id 冲突 / 路径穿越 / 缺 manifest / 卸载回退。 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const AdmZip = require('adm-zip');
const { PetPackageManager } = require('../src/main/pet-package-manager');

let pass = 0, fail = 0;
function check(name, cond, got) {
  if (cond) { pass++; console.log('PASS ' + name); }
  else { fail++; console.log('FAIL ' + name + ' — ' + JSON.stringify(got)); }
}

const ROOT = path.join(__dirname, '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mr-mrpet-'));
const userData = path.join(tmp, 'user');

const baseManifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'pets', 'official', 'cat', 'manifest.json'), 'utf8'));
const behaviorsPath = path.join(ROOT, 'pets', 'official', 'cat', 'behaviors', 'default.json');
const behaviors = (() => {
  if (!fs.existsSync(behaviorsPath)) return '{}';
  // 第三方包自带节奏：验证安装后真正读到的是包里的值，而不是内置默认
  const b = JSON.parse(fs.readFileSync(behaviorsPath, 'utf8'));
  b.blink = Object.assign({}, b.blink, { everyMs: [1111, 2222], durationMs: 333 });
  return JSON.stringify(b);
})();

function makePet(id, version) {
  const m = JSON.parse(JSON.stringify(baseManifest));
  m.id = id;
  m.version = version || '1.0.0';
  m.name = { 'zh-CN': '桃桃', 'zh-TW': '桃桃', 'en-US': 'Peach', ja: '桃', ko: '복숭아' };
  m.author = 'Third Party';
  m.runtime = { minVersion: '0.3.0', adapter: 'cat' };
  const zip = new AdmZip();
  zip.addFile('manifest.json', Buffer.from(JSON.stringify(m, null, 2)));
  zip.addFile('behaviors/default.json', Buffer.from(behaviors));
  zip.addFile('assets/note.txt', Buffer.from('hello'));
  const file = path.join(tmp, id + '-' + (version || '1.0.0') + '.mrpet');
  zip.writeZip(file);
  return file;
}

const pm = new PetPackageManager(userData);
pm.scan();
const builtinCount = pm.pets.size;

// 1. 正常安装
const r1 = pm.installPackage(makePet('thirdparty.demo.peach'));
check('合法包安装成功', r1.ok === true && r1.id === 'thirdparty.demo.peach', r1);
check('解压后的 manifest 落地', fs.existsSync(path.join(userData, 'pets', 'thirdparty.demo.peach', 'manifest.json')));
check('资源文件也在', fs.existsSync(path.join(userData, 'pets', 'thirdparty.demo.peach', 'assets', 'note.txt')));
check('临时 .install 目录已清掉',
  !fs.readdirSync(path.join(userData, 'pets')).some((n) => n.startsWith('.install-')),
  fs.readdirSync(path.join(userData, 'pets')));
check('scan 后能列出，且 source=user',
  pm.pets.has('thirdparty.demo.peach') && pm.pets.get('thirdparty.demo.peach').source === 'user',
  pm.pets.get('thirdparty.demo.peach'));
check('内置宠物数量没变', pm.pets.size === builtinCount + 1, { now: pm.pets.size, before: builtinCount });
const inst = JSON.parse(fs.readFileSync(path.join(userData, 'platform', 'installed-pets.json'), 'utf8'));
const rec = inst.installed.find((p) => p.id === 'thirdparty.demo.peach');
check('installed-pets 登记为 user', !!rec && rec.source === 'user' && rec.version === '1.0.0', rec);
check('装进来的包带自己的行为节奏（333 / 1111-2222）',
  pm.readBehaviors('thirdparty.demo.peach').blink.durationMs === 333 &&
  pm.readBehaviors('thirdparty.demo.peach').blink.everyMs[0] === 1111,
  pm.readBehaviors('thirdparty.demo.peach').blink);

// 2. 同 id 升级
const r2 = pm.installPackage(makePet('thirdparty.demo.peach', '1.0.1'));
check('同 id 升级成功并标记 replaced', r2.ok === true && r2.replaced === true && r2.version === '1.0.1', r2);
check('升级后版本更新', pm.pets.get('thirdparty.demo.peach').manifest.version === '1.0.1');
check('升级没留下 .old 备份',
  !fs.readdirSync(path.join(userData, 'pets')).some((n) => n.includes('.old-')),
  fs.readdirSync(path.join(userData, 'pets')));

// 3. 试图覆盖内置 id
const r3 = pm.installPackage(makePet('official.cat.default'));
check('不能覆盖内置宠物', r3.ok === false && /内置/.test(r3.reason), r3);

// 4. 路径穿越
const evil = new AdmZip();
evil.addFile('manifest.json', Buffer.from(JSON.stringify(baseManifest)));
evil.addFile('assets/evil.txt', Buffer.from('boom'));
// adm-zip 的 addFile 会把 '../' 洗掉，这里直接改条目名，模拟真实恶意包里的原始名字
evil.getEntries().find((e) => e.entryName === 'assets/evil.txt').entryName = '../evil.txt';
const evilFile = path.join(tmp, 'evil.mrpet');
evil.writeZip(evilFile);
const r4 = pm.installPackage(evilFile);
check('路径穿越被拒', r4.ok === false && /穿越/.test(r4.reason), r4);
check('没有把文件写到上级目录', !fs.existsSync(path.join(userData, 'evil.txt')));

// 5. 缺 manifest
const noMan = new AdmZip();
noMan.addFile('assets/a.txt', Buffer.from('x'));
const noManFile = path.join(tmp, 'no-manifest.mrpet');
noMan.writeZip(noManFile);
const r5 = pm.installPackage(noManFile);
check('缺 manifest.json 被拒', r5.ok === false && /manifest/.test(r5.reason), r5);
// 三次失败（内置冲突 / 穿越 / 缺 manifest）都不能留下 .install-* 临时目录
check('失败安装没有留下 .install-* 临时目录',
  !fs.readdirSync(path.join(userData, 'pets')).some((n) => n.startsWith('.install-')),
  fs.readdirSync(path.join(userData, 'pets')));

// 6. 接线（静态）：通道、主进程 handler、preload、设置页按钮、五语文案
const chSrc = fs.readFileSync(path.join(ROOT, 'src', 'main', 'channels.js'), 'utf8');
const mainSrc = fs.readFileSync(path.join(ROOT, 'main.js'), 'utf8');
const preloadSrc = fs.readFileSync(path.join(ROOT, 'settings-preload.js'), 'utf8');
const htmlSrc = fs.readFileSync(path.join(ROOT, 'settings.html'), 'utf8');
const i18nSrc = fs.readFileSync(path.join(ROOT, 'i18n.js'), 'utf8');
check('通道定义齐全', /PET_INSTALL: 'pet:install'/.test(chSrc) && /PET_UNINSTALL: 'pet:uninstall'/.test(chSrc));
check('主进程挂了两个 handler',
  /ipcMain\.handle\(CH\.PET_INSTALL/.test(mainSrc) && /ipcMain\.handle\(CH\.PET_UNINSTALL/.test(mainSrc));
check('preload 暴露 installPet/uninstallPet',
  /installPet:/.test(preloadSrc) && /uninstallPet:/.test(preloadSrc));
check('设置页有按钮与用户包列表', /id="installPetBtn"/.test(htmlSrc) && /id="userPetList"/.test(htmlSrc));
check('五语都有 grpPacks', (i18nSrc.match(/grpPacks:/g) || []).length >= 5, (i18nSrc.match(/grpPacks:/g) || []).length);

// 7. 卸载
pm.setActive('thirdparty.demo.peach');
const r6 = pm.uninstall('thirdparty.demo.peach');
check('卸载成功', r6.ok === true, r6);
check('目录已删除', !fs.existsSync(path.join(userData, 'pets', 'thirdparty.demo.peach')));
check('卸载后不再列出', !pm.pets.has('thirdparty.demo.peach'));
check('激活回退到别的宠物', !!pm.getActive() && pm.activeId !== 'thirdparty.demo.peach', pm.activeId);
// 卸载后登记必须真的从磁盘删掉：旧实现先 scan() 会把这条从旧 json 里读回来
const afterUn = JSON.parse(fs.readFileSync(path.join(userData, 'platform', 'installed-pets.json'), 'utf8'));
check('盘上 installed-pets 已无该条记录',
  !afterUn.installed.some((p) => p.id === 'thirdparty.demo.peach'),
  afterUn.installed.find((p) => p.id === 'thirdparty.demo.peach'));
check('盘上 activePetId 指向仍然存在的宠物',
  !afterUn.activePetId || afterUn.activePetId !== 'thirdparty.demo.peach', afterUn.activePetId);
// 模拟重启：新实例重新 scan，记录也不能复活
const pm2 = new PetPackageManager(userData);
pm2.scan();
check('重启后不再出现被卸载的宠物', !pm2.pets.has('thirdparty.demo.peach'));
const afterRestart = JSON.parse(fs.readFileSync(path.join(userData, 'platform', 'installed-pets.json'), 'utf8'));
check('重启后登记里也没有它',
  !afterRestart.installed.some((p) => p.id === 'thirdparty.demo.peach'),
  afterRestart.installed);
// 遗留超过 1 小时的 .install-* 由 scan 清掉
const staleDir = path.join(userData, 'pets', '.install-stale-' + Date.now());
fs.mkdirSync(staleDir, { recursive: true });
const old = new Date(Date.now() - 2 * 60 * 60 * 1000);
fs.utimesSync(staleDir, old, old);
pm2.scan();
check('超过 1 小时的 .install-* 被清掉', !fs.existsSync(staleDir));
const r7 = pm.uninstall('official.cat.default');
check('内置宠物不能卸载', r7.ok === false, r7);

// 8. 卸载「不是当前激活」的宠物：登记照样要删，激活不能被动
const instFile = path.join(userData, 'platform', 'installed-pets.json');
const pa = pm.installPackage(makePet('thirdparty.demo.alpha'));
const pb = pm.installPackage(makePet('thirdparty.demo.beta'));
check('装两个用户宠物成功', pa.ok === true && pb.ok === true, [pa, pb]);
pm.setActive('thirdparty.demo.beta');
const r8 = pm.uninstall('thirdparty.demo.alpha');
check('卸载非激活宠物成功', r8.ok === true, r8);
check('激活宠物没被换掉', pm.activeId === 'thirdparty.demo.beta', pm.activeId);
const inst8 = JSON.parse(fs.readFileSync(instFile, 'utf8'));
check('非激活宠物卸载后登记也删掉了',
  !inst8.installed.some((p) => p.id === 'thirdparty.demo.alpha'), inst8.installed);
check('非激活宠物的目录也删了', !fs.existsSync(path.join(userData, 'pets', 'thirdparty.demo.alpha')));

// 9. 登记写盘失败：绝不能返回虚假成功（用同名目录占住 installed-pets.json，让 rename 必然失败）
const pf = pm.installPackage(makePet('thirdparty.demo.failwrite'));
check('准备写盘失败用例：宠物已装上', pf.ok === true, pf);
fs.rmSync(instFile, { force: true });
fs.mkdirSync(instFile);   // 同名目录占位：写 tmp 能成功，rename 到目录必然失败
const errBackup = console.error;
console.error = () => {};   // 预期的写盘失败日志，别污染测试输出
const r9 = pm.uninstall('thirdparty.demo.failwrite');
console.error = errBackup;
check('登记写盘失败时 uninstall 不返回成功', r9.ok === false, r9);
check('结果明确标记目录已删除', r9.removed === true, r9);
check('reason 指向登记写入失败', /登记/.test(String(r9.reason || '')), r9.reason);
check('宠物目录确实已经删除',
  !fs.existsSync(path.join(userData, 'pets', 'thirdparty.demo.failwrite')));
check('内存里也不再列出这只宠物', !pm.pets.has('thirdparty.demo.failwrite'));
fs.rmSync(instFile, { recursive: true, force: true });   // 恢复可写

// 10. 读侧兜底：登记里有、但目录已不在的用户宠物，重启扫描后要被剔除并落盘
pm.scan();   // 上一场把登记文件删了，先让它在磁盘上重新生成
const instNow = JSON.parse(fs.readFileSync(instFile, 'utf8'));
instNow.installed.push({ id: 'ghost.gone', version: '1.0.0', source: 'user' });
fs.writeFileSync(instFile, JSON.stringify(instNow, null, 2));
const pm3 = new PetPackageManager(userData);
pm3.scan();
check('目录已不存在的登记不会被当成宠物', !pm3.pets.has('ghost.gone'));
const instAfter = JSON.parse(fs.readFileSync(instFile, 'utf8'));
check('失效登记在扫描后被写掉',
  !instAfter.installed.some((p) => p.id === 'ghost.gone'), instAfter.installed);

try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (_) { /* 清理尽力 */ }
console.log(`v051_mrpet_check: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
