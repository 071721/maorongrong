/* v0.3.6b 回归：生效按键（activeKeysOnly/activeKeys）+ 黑猫式手臂 + 大头比例 + 豆豆眉。
   用法: electron tools/v036_check.js
   主进程部分直接调 InputManager 处理函数（不开全局钩子），静态部分读文件断言。 */
const { app } = require('electron');
const fs = require('fs');
const path = require('path');
const { InputManager } = require('../src/main/input-manager');
const { TYPE } = require('../src/shared/event-types');

const ROOT = path.join(__dirname, '..');
const results = [];
const check = (name, ok, detail) => {
  results.push({ name, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + String(detail).slice(0, 200) : ''}`);
};

app.whenReady().then(async () => {
  // ============ 主进程：生效按键源头过滤 ============
  const events = [];
  const bus = { emit: (type, payload, source) => events.push({ type, payload, source }) };
  let bumps = 0;
  const settings = { privacy: false, activeKeysOnly: true, activeKeys: ['a', 'space'] };
  const im = new InputManager({
    eventBus: bus, win: null, settingsWin: null,
    getSettings: () => settings, bumpTypeCount: () => bumps++
  });
  im.startKeyListener();
  const h = im.handlers;

  h.down({ keycode: 30 });                 // a —— 在列表里
  check('A1: 列表内的键正常上报',
    events.length === 1 && events[0].payload.name === 'a' && events[0].payload.state === 'down',
    JSON.stringify(events[0] || {}));

  h.down({ keycode: 31 });                 // s —— 不在列表里
  check('A2: 列表外的键不上报（宠物不动）', events.length === 1, `events=${events.length}`);

  h.up({ keycode: 31 });
  check('A3: 列表外的键 keyup 也不上报', events.length === 1, `events=${events.length}`);

  h.up({ keycode: 30 });
  check('A4: 列表内的键 keyup 上报',
    events.length === 2 && events[1].payload.state === 'up', JSON.stringify(events[1] || {}));

  check('A5: 打字计数不受生效按键过滤影响（每次 keydown 都 +1）', bumps === 2, `bumps=${bumps}`);

  settings.activeKeysOnly = false;
  h.down({ keycode: 31 });
  check('A6: 关掉开关后所有键恢复上报',
    events.length === 3 && events[2].payload.name === 's', JSON.stringify(events[2] || {}));

  settings.activeKeys = [];
  settings.activeKeysOnly = true;
  h.down({ keycode: 30 });
  check('A7: 列表为空 + 开关打开 = 全部键不上报', events.length === 3, `events=${events.length}`);

  // ============ 静态：设置链路 ============
  const mainjs = fs.readFileSync(path.join(ROOT, 'main.js'), 'utf8');
  check('B1: main.js 默认值包含 activeKeysOnly:false / activeKeys:[]',
    /activeKeysOnly:\s*false/.test(mainjs) && /activeKeys:\s*\[\]/.test(mainjs));
  check('B2: main.js BOOL_KEYS 收录 activeKeysOnly（进设置白名单）',
    /'privacyBadge', 'typingStats', 'lightweight', 'activeKeysOnly'/.test(mainjs));
  check('B3: main.js 对 activeKeys 做数组/长度校验（≤16 项、每项 ≤24 字符）',
    /activeKeys:\s*\(v\)\s*=>\s*\{[\s\S]{0,300}slice\(0,\s*16\)/.test(mainjs));

  const html = fs.readFileSync(path.join(ROOT, 'settings.html'), 'utf8');
  check('B4: 设置页有开关 + 芯片容器 + 按键捕获输入框',
    /id="activeKeysOnly"/.test(html) && /id="activeKeyChips"/.test(html) && /id="activeKeyInput"/.test(html));

  const setjs = fs.readFileSync(path.join(ROOT, 'settings.js'), 'utf8');
  check('B5: settings.js 有捕获按键与芯片渲染逻辑',
    /keyNameFromEvent/.test(setjs) && /renderActiveKeys/.test(setjs)
    && /activeKeyInput'\)\.addEventListener\('keydown'/.test(setjs));

  const i18njs = fs.readFileSync(path.join(ROOT, 'i18n.js'), 'utf8');
  const langs = (i18njs.match(/activeKeysOnly:/g) || []).length;
  check('B6: 五种语言都有生效按键文案', langs === 5, `found=${langs}`);

  const imjs = fs.readFileSync(path.join(ROOT, 'src/main/input-manager.js'), 'utf8');
  check('B7: input-manager 在源头过滤（down/up 都检查）',
    /inActive\(name\)/.test(imjs) && imjs.split('if (!inActive(name)) return').length >= 3);

  // ============ 静态：SVG 新画法 ============
  const index = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const grab = (pid) => {
    const m = index.match(new RegExp(`<div id="pet-${pid}".*?</svg>\\s*</div>`, 's'));
    return m ? m[0] : '';
  };
  const dogs = ['shiba', 'husky', 'golden', 'samoyed', 'bordercollie', 'australian',
    'germanshepherd', 'rural', 'poodle', 'bichon'];
  check('C1: 十只狗头组都有 scale(1.28) 大头变换',
    dogs.every((d) => /scale\(1\.28\)/.test(grab(d))));

  check('C2: 无毛猫头组放大 + 身体 1.22 拉长',
    /scale\(1\.28\)/.test(grab('sphynx')) && /translate\(0 552\) scale\(1 1\.22\)/.test(grab('sphynx')));

  check('C3: 手臂改黑猫式 stroke（shiba/sphynx/golden 的 arm-body 都是 stroke 渐变、无填充轮廓）',
    [['shiba', 'shiba'], ['sphynx', 'sp'], ['golden', 'golden']].every(([pid, pre]) => {
      const frag = grab(pid);
      return new RegExp(`id="${pre}-armL-body"`).test(frag)
        && !new RegExp(`fill="url\\(#${pre}-armFade\\)"`).test(frag)
        && new RegExp(`stroke="url\\(#${pre}-armBodyStroke\\)"`).test(frag);
    }));

  check('C4: 不再生成 armFade / armFadeEdge 填充渐变（阴影来源已移除）',
    !/armFadeEdge/.test(index) && !/-armFade"/.test(index));

  check('C5: 描边渐变 armEdgeStroke 存在（顶端 opacity 0 = 上不封顶）',
    [['shiba', 'shiba'], ['sphynx', 'sp'], ['bengal', 'bg']].every(([pid, pre]) =>
      new RegExp(`${pre}-armEdgeStroke`).test(grab(pid))));

  // 柴犬豆豆眉：眉组里每边只剩一颗（共 2 颗椭圆），且比眼睛小一圈
  const shibaFrag = grab('shiba');
  const browG = shibaFrag.match(/<g fill="#6b4a33" opacity="\.95">([\s\S]*?)<\/g>/);
  const browDots = browG ? (browG[1].match(/<ellipse /g) || []).length : 0;
  const browRx = browG ? (browG[1].match(/rx="([\d.]+)"/) || [])[1] : '';
  check('C6: 柴犬豆豆眉每边一颗、比眼睛（rx17）小一圈',
    browDots === 2 && Number(browRx) > 11 && Number(browRx) < 16,
    `dots=${browDots} rx=${browRx}`);

  check('C7: 柴犬尾巴是蓬松羽状填充轮廓（不再是一笔弧线）',
    /id="shiba-tail" fill="#dc9350" d="M [^"]{300,}"/.test(shibaFrag));

  const tailM = shibaFrag.match(/id="shiba-tail"[^>]*d="M ([\d.]+) ([\d.]+)/) || [];
  check('C8: 狗尾根上移不盖后爪（尾路径起点 y<530，旧版 543）',
    Number(tailM[2]) > 0 && Number(tailM[2]) < 530, `start=(${tailM[1]},${tailM[2]})`);

  check('C9: 立耳再加宽（EAR_WW 1.6 → 哈士奇耳 path 宽度特征）',
    /EAR_WW = 1\.60/.test(fs.readFileSync(path.join(ROOT, 'tools/gen_dogs.py'), 'utf8')));

  check('C10: 前臂描边改细（shiba edge stroke-width 47 = 40+7，不再是 55 光晕）',
    /id="shiba-armL-edge"[^>]*stroke-width="47"/.test(shibaFrag));

  check('C11: 柯基手臂有深褐描边 + 身体收窄 + 头下移 55',
    /id="cg-armL-body"[^>]*stroke="url\(#cg-armOutline\)"/.test(grab('corgi'))
    && /C 398 334 462 366 485 420/.test(grab('corgi'))
    && /HEAD_DROP = 55/.test(fs.readFileSync(path.join(ROOT, 'src/renderer/adapters/corgi/corgi-adapter.js'), 'utf8')));

  const setjs2 = fs.readFileSync(path.join(ROOT, 'settings.js'), 'utf8');
  const html2 = fs.readFileSync(path.join(ROOT, 'settings.html'), 'utf8');
  check('C12: 缅因猫花色预览卡（pattern:mainecoon 芯片 + pickMaine + 花纹下拉隐藏）',
    /pattern:mainecoon/.test(setjs2) && /pickMaine/.test(setjs2)
    && /value="mainecoon"[^>]*hidden/.test(html2));

  const fails = results.filter((r) => !r.ok).length;
  console.log(`TOTAL ${results.length} PASS ${results.length - fails} FAIL ${fails}`);
  app.exit(fails ? 1 : 0);
}).catch((e) => { console.error('FATAL', e); app.exit(2); });
