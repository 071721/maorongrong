// EPIPE 防护：输出管道被关掉（cmd 重定向窗口、日志查看器退出、CI 抓完就断）时，
// console.log 会抛 EPIPE 并把 Electron 主进程的「A JavaScript error」弹窗顶出来。
// 这些脚本只在开发机上跑，直接吞掉写失败，测试结果以退出码和日志为准。
process.stdout.on('error', () => {});
process.stderr.on('error', () => {});
/* v0.4.2 静态契约测试。
   覆盖：纹理两层模型（底色单选 + 花纹多选）、胸口颜色、旧值迁移、桌面快捷方式开关。
   用法：electron tools/v044_check.js  */
const { app } = require('electron');
const path = require('path');
const fs = require('fs');
app.disableHardwareAcceleration();

const ROOT = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
let pass = 0, fail = 0;
function check(name, cond, got) {
  if (cond) { pass++; console.log('PASS ' + name); }
  else { fail++; console.log('FAIL ' + name + ' — ' + JSON.stringify(got)); }
}

app.whenReady().then(() => {
  const PM = require(path.join(ROOT, 'src/shared/pattern-model.js'));
  const defs = read('src/shared/defaults.js');
  const mj = read('main.js');
  const html = read('settings.html');
  const sj = read('settings.js');
  const idx = read('index.html');
  const ad = read('src/renderer/adapters/cat/cat-adapter.js');
  const spp = read('settings-preload.js');
  const stub = read('tools/docs_stub.js');
  const rc = read('tools/release_check.py');
  const I18N = require(path.join(ROOT, 'i18n.js'));
  const LANGS = Object.keys(I18N.dict);
  const hasAll = (key) => LANGS.every((l) => {
    const d = I18N.dict[l];
    return d && d.t && typeof d.t[key] === 'string' && d.t[key].length > 0;
  });

  // ---- 1：模型本身 ----
  const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  check('A1 底色方案 4 个、叠加花纹 3 个',
    eq(PM.BACKGROUNDS, ['solid', 'calico', 'point', 'mainecoon']) && eq(PM.MARKS, ['paws', 'tabby', 'chest']), PM.BACKGROUNDS);
  check('A2 双色折算成 白爪 + 白胸',
    eq(PM.normalize('bicolor', []), { pattern: 'solid', marks: ['paws', 'chest'] }), PM.normalize('bicolor', []));
  check('A3 虎斑+白胸折算成 虎斑 + 白爪 + 白胸',
    eq(PM.normalize('tabbyWhite', []), { pattern: 'solid', marks: ['tabby', 'paws', 'chest'] }), PM.normalize('tabbyWhite', []));
  check('A4 老 tabby / paws 也能折算',
    eq(PM.normalize('tabby', []), { pattern: 'solid', marks: ['tabby'] })
    && eq(PM.normalize('paws', []), { pattern: 'solid', marks: ['paws'] }), null);
  check('A5 三花 / 重点色自动去掉虎斑',
    eq(PM.normalize('calico', ['tabby', 'paws']), { pattern: 'calico', marks: ['paws'] })
    && eq(PM.normalize('point', ['tabby']), { pattern: 'point', marks: [] }), null);
  check('A6 缅因猫清空叠加层',
    eq(PM.normalize('mainecoon', ['paws', 'chest']), { pattern: 'mainecoon', marks: [] }), null);
  check('A7 非法值回落纯色、非法花纹丢弃并去重',
    eq(PM.normalize('nope', ['tail', 'paws', 'paws']), { pattern: 'solid', marks: ['paws'] }), PM.normalize('nope', ['tail', 'paws', 'paws']));

  // ---- 2：默认值与 IPC 白名单 ----
  check('B1 默认值含 marks / chestColor / desktopShortcut',
    /marks:\s*\[\]/.test(defs) && /chestColor:\s*''/.test(defs) && /desktopShortcut:\s*false/.test(defs), null);
  check('B2 主进程底色白名单只留 4 个（不再有 paws / bicolor / tabbyWhite）',
    /const PATTERNS = \['solid', 'calico', 'point', 'mainecoon'\]/.test(mj)
    && !/const PATTERNS = \[[^\]]*'paws'/.test(mj) && !/const PATTERNS = \[[^\]]*'bicolor'/.test(mj), null);
  check('B3 SCHEMA 收 marks 数组、chestColor 颜色、desktopShortcut 布尔',
    /marks: \(v\) => \(Array\.isArray\(v\) \? MRPatterns\.cleanMarks\(v\)/.test(mj)
    && /chestColor: vColor/.test(mj) && /'autoLaunch', 'desktopShortcut'/.test(mj), null);
  check('B4 老单值调用仍可用（sanitize 前折算）',
    /MRPatterns\.LEGACY\[data\.pattern\]/.test(mj), null);
  check('B5 applySettings 合并后统一收敛纹理',
    /MRPatterns\.normalize\(settings\.pattern, settings\.marks\)/.test(mj), null);
  check('B6 存档毛色折算 marks',
    /MRPatterns\.normalize\(c\.pattern, c\.marks\)/.test(mj), null);

  // ---- 3：桌面快捷方式 ----
  check('C1 主进程有桌面快捷方式同步函数',
    /function syncDesktopShortcut/.test(mj) && /shell\.writeShortcutLink/.test(mj), null);
  check('C2 快捷方式落在桌面「毛茸茸.lnk」',
    /DESKTOP_LNK = '毛茸茸\.lnk'/.test(mj) && /app\.getPath\('desktop'\)/.test(mj), null);
  check('C3 源码运行也指向 electron + 项目目录',
    /app\.isPackaged \? '' : '"' \+ __dirname \+ '"'/.test(mj) && /!app\.isPackaged/.test(mj), null);
  check('C4 关掉时删除 lnk',
    /fs\.unlinkSync\(lnk\)/.test(mj), null);
  check('C5 建不成会回滚开关并撤回设置页',
    /if \(!ok && settings\.desktopShortcut\)/.test(mj) && /saveSettings\(\{ desktopShortcut: false \}\)/.test(mj)
    && /send\('desktop-shortcut-result'/.test(mj), null);
  check('C6 applySettings 联动 + 启动静默同步',
    /prev\.desktopShortcut !== settings\.desktopShortcut/.test(mj)
    && /syncDesktopShortcut\(true\)/.test(mj) && /syncDesktopShortcut\(false\)/.test(mj), null);
  check('C7 设置页有开关和说明，preload 有结果通道',
    /id="desktopShortcut"/.test(html) && /data-i18n="desktopShortcutHint"/.test(html)
    && /onDesktopShortcutResult/.test(spp) && /onDesktopShortcutResult/.test(sj), null);

  // ---- 4：设置页纹理卡片与胸口颜色 ----
  check('D1 花色组是两张卡片网格（底色 3 + 叠加 3）',
    /id="bgGrid"/.test(html) && /id="markGrid"/.test(html)
    && (html.match(/data-bg="/g) || []).length === 3 && (html.match(/data-mark="/g) || []).length === 3, null);
  check('D2 卡片带小字提示',
    /data-i18n="patternHint"/.test(html) && /data-i18n="patternMarksHint"/.test(html), null);
  check('D3 旧下拉与双色 / 虎斑+白胸选项已移除',
    !/id="pattern"/.test(html) && !/patternBicolor/.test(html) && !/patternTabbyWhite/.test(html), null);
  check('D4 胸口颜色行只在开白胸时出现（默认隐藏）',
    /id="chestColorRow"/.test(html) && /id="chestColor"/.test(html)
    && /chestRow\.style\.display = \(p === 'mainecoon' \|\| marks\.indexOf\('chest'\) >= 0\)/.test(sj), null);
  check('D5 卡片选中态 / 三花重点色禁用虎斑',
    /function renderPatternUI/.test(sj) && /classList\.toggle\('on'/.test(sj)
    && /b\.disabled = \(p === 'calico' \|\| p === 'point'\) && b\.dataset\.mark === 'tabby'/.test(sj), null);
  check('D6 点卡片写 pattern / marks',
    /push\(\{ pattern: next\.pattern, marks: next\.marks, furName: T\('custom'\) \}\)/.test(sj)
    && /push\(\{ marks: next\.marks, furName: T\('custom'\) \}\)/.test(sj), null);
  check('D7 预设改新结构（marks 数组）并参与匹配 / 套用',
    /marks: \['paws', 'chest'\]/.test(sj) && /marks: \['tabby', 'paws', 'chest'\]/.test(sj)
    && /samePattern/.test(sj) && /pattern: pat\.pattern, marks: pat\.marks/.test(sj), null);
  check('D8 卡片样式齐备，纯色小样跟随当前毛色',
    /\.pat-card\b/.test(html) && /\.pat-grid\b/.test(html) && /var\(--ui-fur/.test(html)
    && /setProperty\('--ui-fur', fur\)/.test(sj), null);

  // ---- 5：渲染层 ----
  check('E1 渲染层按 marks 判定三处花纹',
    /MARK_ON\('paws'\)/.test(ad) && /MARK_ON\('chest'\)/.test(ad) && /MARK_ON\('tabby'\)/.test(ad)
    && /settings\.marks/.test(ad), null);
  check('E2 白胸图层用 --chest，适配层写 --chest',
    (idx.match(/var\(--chest\)/g) || []).length >= 2 && /setProperty\('--chest', settings\.chestColor \|\| pawBase\(\)\)/.test(ad), null);
  check('E3 index.html 与 settings.html 都引入 pattern-model', /pattern-model\.js/.test(idx) && /pattern-model\.js/.test(html), null);

  // ---- 6：文案与回归入口 ----
  const NEW_KEYS = ['patternBg', 'patternMarks', 'patternHint', 'patternMarksHint', 'patternPaws',
    'patternTabby', 'patternChest', 'chestColor', 'desktopShortcut', 'desktopShortcutHint',
    'desktopShortcutOn', 'desktopShortcutOff', 'desktopShortcutFail'];
  check('F1 五语新键齐全', NEW_KEYS.every(hasAll), NEW_KEYS.filter((k) => !hasAll(k)));
  check('F2 五语不再有双色 / 虎斑+白胸文案',
    LANGS.every((l) => !('patternBicolor' in I18N.dict[l].t) && !('patternTabbyWhite' in I18N.dict[l].t)), null);
  check('F3 docs_stub 补了新默认值',
    /marks: \[\]/.test(stub) && /chestColor: ''/.test(stub) && /desktopShortcut: false/.test(stub), null);
  check('F4 release_check 已挂 v044', /v044_check/.test(rc), null);

  console.log('---- v044: ' + pass + ' pass, ' + fail + ' fail ----');
  app.exit(fail ? 1 : 0);
});
