// EPIPE 防护：输出管道被关掉（cmd 重定向窗口、日志查看器退出、CI 抓完就断）时，
// console.log 会抛 EPIPE 并把 Electron 主进程的「A JavaScript error」弹窗顶出来。
// 这些脚本只在开发机上跑，直接吞掉写失败，测试结果以退出码和日志为准。
process.stdout.on('error', () => {});
process.stderr.on('error', () => {});
/* v0.4.0 体验修复离屏功能测试（Electron）。
   用法：electron tools/v040_ux_check.js  */
const { app, BrowserWindow } = require('electron');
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

// ---- 静态契约：第一批 5 个小改动 ----
const im = read('src/main/input-manager.js');
check('S1 小键盘数字键映射', /Numpad'\s*\+\s*c/.test(im) && /NumpadEnter/.test(im), null);
const mj = read('main.js');
const ch = read('src/main/channels.js');
check('S2 更新失败可复制错误', /clipboard/.test(mj) && /showUpdateError/.test(mj)
  && /updateCopyError/.test(mj), null);
check('S3 关于页更新公告通道', /GET_UPDATE_NOTES/.test(ch) && /getUpdateNotes/.test(read('settings-preload.js'))
  && /aboutNotesBox/.test(read('settings.html')), null);
check('S4 绿幕联动隐藏键帽', /greenLettersHint/.test(read('settings.js'))
  && /patch\.showLetters\s*=\s*false/.test(read('settings.js')), null);
check('S5 设置窗口可缩放', /resizable: true, minWidth/.test(mj)
  && /MIN_SETTINGS/.test(ch) && /TOGGLE_MAX_SETTINGS/.test(ch), null);
const I18N = require(path.join(ROOT, 'i18n.js'));
check('S6 五语言都有新文案', Object.keys(I18N.dict).every((l) =>
  I18N.dict[l].t.updateCopyError && I18N.dict[l].t.aboutNotes && I18N.dict[l].t.greenLettersHint),
  Object.keys(I18N.dict).map((l) => l + ':' + !!I18N.dict[l].t.updateCopyError));
check('S7 已读版本有默认值', /lastSeenVersion:/.test(read('src/shared/defaults.js')), null);

app.whenReady().then(async () => {
  const win = new BrowserWindow({
    x: -2400, y: 0, width: 900, height: 800, show: true, frame: false, skipTaskbar: true,
    webPreferences: {
      preload: path.join(__dirname, 'v040_stub.js'),
      contextIsolation: true, nodeIntegration: false, backgroundThrottling: false
    }
  });
  await win.loadFile(path.join(__dirname, '..', 'settings.html'));
  await new Promise((r) => setTimeout(r, 500));
  let R;
  try {
    R = await win.webContents.executeJavaScript(`(async () => {
      const $ = (id) => document.getElementById(id);
      const wait = (ms) => new Promise((r) => setTimeout(r, ms));
      const PETS = [
        { id: 'official.cat.default', name: '猫咪', breedName: '猫咪', species: 'cat' },
        { id: 'official.bengal.default', name: '豹猫', breedName: '豹猫', species: 'cat' },
        { id: 'official.corgi.default', name: '柯基', breedName: '柯基', species: 'dog' },
        { id: 'official.shiba.default', name: '柴犬', breedName: '柴犬', species: 'dog' }
      ];
      const vis = (id) => { const e = $(id); return e ? getComputedStyle(e).display : 'null'; };
      const out = {};
      await wait(80);
      out.initial = {
        fur: vis('furSection'), dogHint: vis('furDogHint'), person: vis('personalityDemoRow'),
        personStyle: $('personalityDemoRow').style.display,
        maineChip: !!document.querySelector('#breedGrid .breed-chip[data-id="pattern:mainecoon"]'),
      };
      document.querySelector('.navitem[data-page=\"help\"]').click();
      await wait(120);
      out.about = { notes: $('aboutNotes').textContent, unread: !$('aboutUnread').hidden,
        seen: window.cat.getCalls().seen.slice() };
      window.cat.emitPet({ activeId: 'official.corgi.default', pets: PETS });
      await wait(40);
      out.dog = {
        fur: vis('furSection'), dogHint: vis('furDogHint'), person: vis('personalityDemoRow'),
        catPatternOptions: [...document.querySelectorAll('#fur option')].filter((o) => /^[0-9]+$/.test(o.value)).length
      };
      window.cat.emitState({ pattern: 'mainecoon' });
      window.cat.emitPet({ activeId: 'official.cat.default', pets: PETS });
      await wait(40);
      out.maineOn = [...document.querySelectorAll('#breedGrid .breed-chip.on')].map((b) => b.dataset.id);
      document.querySelector('#breedGrid .breed-chip[data-id="pattern:mainecoon"]').click();
      await wait(40);
      out.maineAfter = [...document.querySelectorAll('#breedGrid .breed-chip.on')].map((b) => b.dataset.id);
      out.mainePatch = window.cat.getCalls().applied.filter((p) => p.pattern === 'solid').slice(-1)[0] || null;
      window.cat.emitState({ showLetters: true, green: false });
      $('green').checked = true;
      $('green').dispatchEvent(new Event('change', { bubbles: true }));
      await wait(30);
      out.greenPatch = window.cat.getCalls().applied.filter((p) => p.green === true).slice(-1)[0] || null;
      window.cat.resetCalls('demo');
      document.querySelector('[data-demo="personality"]').click();
      out.demoCat = window.cat.getCalls().demo.slice();
      window.cat.emitPet({ activeId: 'official.corgi.default', pets: PETS });
      await wait(40);
      document.querySelector('[data-demo="personality"]').click();
      out.demoDog = window.cat.getCalls().demo.slice();
      $('min').click(); $('max').click();
      out.win = window.cat.getCalls().win.slice();
      out.personStyle = $('personalityDemoRow').style.display;
      out.lookPageOn = document.querySelector('.page[data-page=\"look\"]').classList.contains('on');
      return out;
    })()`);
  } catch (e) {
    console.log('SCRIPT-ERROR:', String(e && e.message || e).slice(0, 300));
    app.exit(1); return;
  }
  console.log('PROBE ' + JSON.stringify(R));
  check('U1 猫咪卡片显示猫毛色区', R.initial.fur !== 'none', R.initial.fur);
  check('U2 猫咪卡片隐藏性格演示', R.initial.personStyle === 'none', R.initial.personStyle);
  check('U3 猫咪种类区含缅因猫卡', R.initial.maineChip === true, R.initial.maineChip);
  check('U4 关于页显示更新公告', R.about.notes === '测试更新内容', R.about.notes);
  check('U5 关于页未读角标', R.about.unread === true, R.about.unread);
  check('U6 看过公告后记住版本', R.about.seen.indexOf('0.4.0') >= 0, R.about.seen);
  check('U7 狗狗卡片隐藏猫毛色区', R.dog.fur === 'none', R.dog.fur);
  check('U8 狗狗卡片隐藏猫花纹预设', R.dog.catPatternOptions === 0, R.dog.catPatternOptions);
  check('U9 狗狗卡片显示说明', R.dog.dogHint !== 'none', R.dog.dogHint);
  check('U10 狗狗卡片显示性格演示', R.dog.person !== 'none', R.dog.person);
  check('U11 缅因猫只亮一张卡', R.maineOn.length === 1 && R.maineOn[0] === 'pattern:mainecoon', R.maineOn);
  check('U12 再点缅因猫可取消', R.maineAfter.length === 1 && R.maineAfter[0] === 'official.cat.default', R.maineAfter);
  check('U13 取消缅因猫会清花纹', !!(R.mainePatch && R.mainePatch.pattern === 'solid'), R.mainePatch);
  check('U14 绿幕联动隐藏键帽字母', !!(R.greenPatch && R.greenPatch.showLetters === false), R.greenPatch);
  check('U15 猫卡片不触发性格演示', R.demoCat.length === 0, R.demoCat);
  check('U16 狗卡片触发性格演示', R.demoDog.length === 1 && R.demoDog[0] === 'personality', R.demoDog);
  check('U17 标题栏最小化/还原按钮', R.win.join(',') === 'min,max', R.win);
  console.log('v040 体验修复：' + pass + ' 项通过，' + fail + ' 项失败');
  app.exit(fail ? 1 : 0);
});
