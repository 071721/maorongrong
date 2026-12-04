// EPIPE 防护：输出管道被关掉（cmd 重定向窗口、日志查看器退出、CI 抓完就断）时，
// console.log 会抛 EPIPE 并把 Electron 主进程的「A JavaScript error」弹窗顶出来。
// 这些脚本只在开发机上跑，直接吞掉写失败，测试结果以退出码和日志为准。
process.stdout.on('error', () => {});
process.stderr.on('error', () => {});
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
  const beforeA7 = events.length;
  h.down({ keycode: 30 });
  // v0.6（修复清单 P1-2）：白名单一改，之前已经广播出去的 s 必须补一条 up（否则宠物按死），
  // 但新按下的 a 一条都不许出现。
  const added = events.slice(beforeA7);
  const a7last = added[added.length - 1] || {};
  check('A7: 列表清空后新键不上报，已按下的 s 被配对松开',
    added.length === 1 && a7last.payload && a7last.payload.name === 's'
    && a7last.payload.state === 'up',
    `added=${JSON.stringify(added)}`);

  // ============ 静态：设置链路 ============
  const mainjs = fs.readFileSync(path.join(ROOT, 'main.js'), 'utf8');
  // v0.4 执行清单第 6 条：默认值已迁到 src/shared/defaults.js（唯一来源），
  // main.js 通过 MRRDefaults.clone() 取，断言跟着改，检测意图不变。
  const defaultsjs = fs.readFileSync(path.join(ROOT, 'src', 'shared', 'defaults.js'), 'utf8');
  check('B1: 默认值包含 activeKeysOnly:false / activeKeys:[]',
    /activeKeysOnly:\s*false/.test(defaultsjs) && /activeKeys:\s*\[\]/.test(defaultsjs)
    && /MRRDefaults\.clone\(\)/.test(mainjs));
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
  // v0.6（P1-2）：down 走白名单源头过滤，up 改成「只松真的广播过 down 的键」
  check('B7: input-manager 在源头过滤（down 查白名单、up 查已广播集合）',
    /inActive\(name\)/.test(imjs) && /downKeys\.has\(name\)/.test(imjs)
    && /downButtons\.has/.test(imjs) && /flushPressed/.test(imjs));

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

  // 柴犬豆豆眉：v0.6.1 按照片改成奶油色浅眉点，每边一颗、比眼睛小一圈
  const shibaFrag = grab('shiba');
  const browG = shibaFrag.match(/<g fill="#f7e2c4" opacity="\.95">([\s\S]*?)<\/g>/);
  const browDots = browG ? (browG[1].match(/<ellipse /g) || []).length : 0;
  const browRx = browG ? (browG[1].match(/rx="([\d.]+)"/) || [])[1] : '';
  check('C6: 柴犬豆豆眉是奶油色浅点、每边一颗、比眼睛（rx15）小一圈',
    browDots === 2 && Number(browRx) > 11 && Number(browRx) < 15,
    `dots=${browDots} rx=${browRx}`);

  check('C7: 柴犬尾巴是贴背卷尾（stroke 34 粗 + 浅色尾尖，不再是羽状填充）',
    /id="shiba-tail"[^>]*d="M 452 490[^"]{80,}" fill="none" stroke="#d98a3c" stroke-width="34"/.test(shibaFrag)
    && /stroke="#fbf1e0" stroke-width="15"/.test(shibaFrag));

  const tailM = shibaFrag.match(/id="shiba-tail"[^>]*d="M ([\d.]+) ([\d.]+)/) || [];
  check('C8: 狗尾根上移不盖后爪（尾路径起点 y<530，旧版 543）',
    Number(tailM[2]) > 0 && Number(tailM[2]) < 530, `start=(${tailM[1]},${tailM[2]})`);

  check('C9: 立耳参数 v0.3.6d/f 用户指定（EAR_WW 1.90 / EAR_EW 0.60 / EAR_OUT 0.55 / EAR_HK 1.33）',
    /EAR_WW = 1\.90/.test(fs.readFileSync(path.join(ROOT, 'tools/gen_dogs.py'), 'utf8'))
    && /EAR_EW = 0\.60/.test(fs.readFileSync(path.join(ROOT, 'tools/gen_dogs.py'), 'utf8'))
    && /EAR_OUT = 0\.55/.test(fs.readFileSync(path.join(ROOT, 'tools/gen_dogs.py'), 'utf8'))
    && /EAR_HK = 1\.33/.test(fs.readFileSync(path.join(ROOT, 'tools/gen_dogs.py'), 'utf8')));

  check('C10: 前臂描边改细（shiba edge stroke-width 39 = 32+7，细腿后不再是 55 光晕）',
    /id="shiba-armL-edge"[^>]*stroke-width="39"/.test(shibaFrag));

  check('C11: 柯基手臂有深褐描边 + 身体收窄 + 头下移 55',
    /id="cg-armL-body"[^>]*stroke="url\(#cg-armOutline\)"/.test(grab('corgi'))
    && /C 398 334 462 366 485 420/.test(grab('corgi'))
    && /HEAD_DROP = 55/.test(fs.readFileSync(path.join(ROOT, 'src/renderer/adapters/corgi/corgi-adapter.js'), 'utf8')));

  const setjs2 = fs.readFileSync(path.join(ROOT, 'settings.js'), 'utf8');
  const html2 = fs.readFileSync(path.join(ROOT, 'settings.html'), 'utf8');
  // v0.5 命名规范方案 A：缅因猫是独立宠物项，不再作为「猫咪的花色」出现在纹理下拉；
  // 选中它时整块花色区隐藏，改为显示「独立宠物，造型固定」说明。
  check('C12: 缅因猫独立宠物卡（pattern:mainecoon 芯片 + pickMaine + 纹理下拉不再收录）',
    /pattern:mainecoon/.test(setjs2) && /pickMaine/.test(setjs2)
    && !/value="mainecoon"/.test(html2) && /id="maineHint"/.test(html2)
    && /maineHint/.test(setjs2));

  // ============ 静态：v0.6.1 十只狗按照片重画 ============
  // 造型工具函数在 gen_dogs.py，十只狗必须逐只复用同一套狗专用构件；
  // 之前十只共用猫的 head_path/muzzle，所以「十只都是换色的猫」。
  const genSrc = fs.readFileSync(path.join(ROOT, 'tools/gen_dogs.py'), 'utf8');
  check('D1: 十只狗头轮廓都走 head_path_dog（上宽下窄 + 宽平下颌）',
    (genSrc.match(/head_d=head_path_dog/g) || []).length === 10
    && dogs.every((d) => new RegExp(`id="${d}-head-shape" fill="#[0-9a-f]{6}" d="M [^"]{200,}"`).test(grab(d))));

  check('D2: 十只狗吻部都走 muzzle_dog（吻部投影 .10 + 鼻梁高光 .35）',
    (genSrc.match(/muzzle_fn=lambda p, c: muzzle_dog/g) || []).length === 10
    && dogs.every((d) => grab(d).includes('opacity=".10"') && grab(d).includes('opacity=".35"')));

  check('D3: 十只狗都不画猫胡须', dogs.every((d) => !/whisker/i.test(grab(d))));

  check('D4: 金毛不画脖子上的骨头吊牌',
    !/golden-tag|id="golden-bone"/.test(grab('golden')));

  check('D5: 十只狗都保留 earL / earR 节点', dogs.every((d) =>
    grab(d).includes(`id="${d}-earL"`) && grab(d).includes(`id="${d}-earR"`)));

  check('D6: 吐舌的四只（golden/samoyed/bordercollie/bichon）都有 tongue 节点',
    ['golden', 'samoyed', 'bordercollie', 'bichon'].every((d) => grab(d).includes(`id="${d}-tongue"`)));

  // ============ v0.3.6d：椭圆阴影（大腿 hint）/ 柯基参考图 / 缅因猫配色 ============
  const gencats = fs.readFileSync(path.join(ROOT, 'tools/gen_cats.py'), 'utf8');
  const gendogs = fs.readFileSync(path.join(ROOT, 'tools/gen_dogs.py'), 'utf8');
  check('C13: 大腿 hint 生成已清空（gen_dogs.hind_legs / gen_cats.cat_hind_legs 返回空）',
    /def hind_legs\(p, pal, op='\.5'\):\s*\n\s*"""[\s\S]{0,200}"""\s*\n\s*return \[\]/.test(gendogs)
    && /def cat_hind_legs\(p, col, op='\.5'\):\s*\n\s*"""[\s\S]{0,200}"""\s*\n\s*return \[\]/.test(gencats));

  check('C14: index.html 里没有残留的半透明大腿椭圆（旧路径 226 482 / 228 480）',
    !/d="M 226 482 C 226 432/.test(index) && !/d="M 228 480 C 228 432/.test(index)
    && !/opacity="\.4"/.test(grab('shiba')) && !/opacity="\.38"/.test(grab('ragdoll')));

  const corgiFrag = grab('corgi');
  check('C15: 柯基前臂整条改白（legFade 全档 #fdfaf3，与白胸衔接无色差）',
    (corgiFrag.match(/stop-color="#fdfaf3"/g) || []).length >= 10
    && !/stop-color="#e29a4e"\/>\s*<\/linearGradient>/.test(corgiFrag));

  check('C16: 柯基尾巴粗长朝上（新 path 起点 M 428 536、尖端到 y≈356、带浅色尾尖 clip）',
    /id="cg-tail-shape"[\s\S]{0,80}M 428 536/.test(corgiFrag)
    && /C 537 364 546 356 557 362/.test(corgiFrag)
    && /id="cg-tailClip"/.test(corgiFrag)
    && (/#cg-tailClip\)"[^>]*fill="#fdfaf3"/.test(corgiFrag)
      || /fill="#fdfaf3"[^>]*clip-path="url\(#cg-tailClip\)"/.test(corgiFrag)));

  check('C17: 摇尾轴心跟到新尾根 (452 524)，v0.4 起叠加甩毛增量',
    /rotate\(\$\{\(wag \+ shake\.tailRot\)\.toFixed\(2\)\} 452 524\)/.test(
      fs.readFileSync(path.join(ROOT, 'src/renderer/adapters/corgi/corgi-adapter.js'), 'utf8')));

  check('C18: 缅因猫独立宠物卡套完整预设（maineFurSet：银灰虎斑 + pawColor + armEdgeColor）',
    /function maineFurSet\(\)/.test(setjs2)
    && /fur: p\.fur \|\| '#aeb4b0'/.test(setjs2)
    && /armEdgeColor: p\.armEdgeColor/.test(setjs2)
    && /applyFurSet\(maineFurSet\(\), T\('breedMaine'\)\)/.test(setjs2));

  check('C19: 缅因猫缩略图注入完整花色（mainecoon_thumb.js 不再只注 pattern）',
    /fur: '#aeb4b0'/.test(fs.readFileSync(path.join(ROOT, 'tools/mainecoon_thumb.js'), 'utf8')));

  // ============ v0.3.6e：缩略图带道具 / 柯基尾减半+白胸接腿 / 耳高加倍 ============
  const thumbsrc = fs.readFileSync(path.join(ROOT, 'tools/pet_thumb.js'), 'utf8');
  const mainethumb = fs.readFileSync(path.join(ROOT, 'tools/mainecoon_thumb.js'), 'utf8');
  check('C20: 缩略图统一保留键盘/鼠标道具（pet_thumb / mainecoon_thumb 不再隐藏）',
    !/-keyboard/.test(thumbsrc) && !/-mouse[^s]/.test(thumbsrc)
    && !/-keyboard/.test(mainethumb));

  check('C21: 柯基尾巴减半（scale 0.5 包裹）+ 白胸铃形下段（v0.3.6f 外扩到 254/426 罩住腿顶端）',
    /translate\(452 530\) scale\(0\.5\) translate\(-452 -530\)/.test(corgiFrag)
    && /C 254 538 254 556 268 564/.test(corgiFrag)
    && /C 426 556 426 538 414 514/.test(corgiFrag));

  check('C23: 柯基前腿画在白胸下层（cg-arms 在 cg-chest 之前）+ 描边只留在露出下段',
    corgiFrag.indexOf('id="cg-arms"') < corgiFrag.indexOf('id="cg-chest"')
    && /stop offset="\.40" stop-color="#6b4423" stop-opacity="0"/.test(corgiFrag)
    && /stop offset="\.58" stop-color="#6b4423" stop-opacity="\.85"/.test(corgiFrag));

  // ============ v0.3.6g：后爪图层在身体下层 / 阿比爪贴身+尾根入体 ============
  for (const px of ['bg', 'rd', 'ab']) {
    const frag = grab(px === 'ab' ? 'abyssinian' : px === 'bg' ? 'bengal' : 'ragdoll');
    check(`C24: ${px} 后爪画在身体路径之前（hindPaws 在 ${px}-body 之前，身体盖住爪内侧）`,
      frag.indexOf(`id="${px}-hindPaws"`) > 0
      && frag.indexOf(`id="${px}-hindPaws"`) < frag.indexOf(`id="${px}-body"`));
  }
  check('C25: 阿比后爪往身体挪（dx=28 → cx 252/428）+ 尾根上移入体（M 444 472，适配器轴心同步）',
    /cx="252" cy="514"/.test(grab('abyssinian')) && /cx="428" cy="514"/.test(grab('abyssinian'))
    && /M 444 472 C 518 490/.test(grab('abyssinian'))
    && /pivot: \{ x: 444, y: 472 \}/.test(
      fs.readFileSync(path.join(ROOT, 'src/renderer/adapters/feline/feline-adapter.js'), 'utf8')));

  // v0.4：狗狗共通行为（甩毛 + 吐舌形态）
  const dogCommon = fs.readFileSync(path.join(ROOT, 'src/renderer/adapters/dog-common.js'), 'utf8');
  const corgiSrc = fs.readFileSync(path.join(ROOT, 'src/renderer/adapters/corgi/corgi-adapter.js'), 'utf8');
  const indexHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  check('C26: dog-common 共通模块（状态机 active/recover/idle + 随机触发 + 打断恢复）',
    /state = 'active'/.test(dogCommon) && /state = 'recover'/.test(dogCommon)
    && /function interrupt\(/.test(dogCommon) && /minGapMs/.test(dogCommon)
    && /sleeping\|\|typing\|\|happy|sleeping \|\| typing \|\| happy/.test(dogCommon));
  check('C27: dog-common 不依赖柯基专属 ID（无 $\/getElementById 直接取 cg-* 部件）',
    !/\$\('cg-|getElementById\('cg-/.test(dogCommon));
  check('C28: 柯基接入共通行为（MRRDogCommon.create 注入参数；增量叠加 body/head/ear/tail）',
    /MRRDogCommon\.create\(/.test(corgiSrc)
    && /shake\.bodyRot/.test(corgiSrc) && /shake\.headRot/.test(corgiSrc)
    && /shake\.earL/.test(corgiSrc) && /shake\.tailRot/.test(corgiSrc)
    && /shake\.tongueOut/.test(corgiSrc));
  check('C29: 睡眠强制收舌停喘（dog-common tongueOut 睡眠归零）+ 加载顺序（dog-common 在 corgi 适配器之前）',
    /if \(ctx\.sleeping\) return 0;/.test(dogCommon)
    && indexHtml.indexOf('dog-common.js') < indexHtml.indexOf('corgi-adapter.js')
    && indexHtml.includes('src/renderer/adapters/dog-common.js'));

  // v0.4 补：四只新猫对齐黑猫行为（瞳孔跟随 / 舔毛 / 键鼠绑定复核）
  const felineSrc = fs.readFileSync(path.join(ROOT, 'src/renderer/adapters/feline/feline-adapter.js'), 'utf8');
  const catsHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  check('C30: 四猫瞳孔跟随只动瞳孔+高光（pupilL/R 平移，眼组只做眨眼 squash，位移夹在眼白内）',
    /const pup = \$\('pupil' \+ side\);/.test(felineSrc)
    && /pup\.setAttribute\('transform', `translate\(\$\{px2/.test(felineSrc)
    && !/translate\(\$\{pupilTX\.toFixed\(2\)\} \$\{pupilTY\.toFixed\(2\)\}\) `\n?\s*\+ `translate\(\$\{e\.cx/.test(felineSrc)
    && /const mx = Math\.max\(0, G\.wrx - G\.prx - 2\)/.test(felineSrc));
  check('C31: 四猫开启舔毛（DEFS groom:true ×4 + GROOM_PAW + 抬臂实色描边 + 打断挂到打字/摸头/睡眠）',
    (felineSrc.match(/groom: true/g) || []).length === 4
    && /GROOM_PAW = \{ L: \{ x: 334, y: 296 \}/.test(felineSrc)
    && /groomEdgeColor/.test(felineSrc)
    && /stopGroom\(\);\s*\/\/ 打字优先/.test(felineSrc)
    && /function startGroom\(\)/.test(felineSrc) && /function scheduleGroom\(\)/.test(felineSrc)
    && /scheduleSleep\(\); scheduleBlink\(\); scheduleGroom\(\);/.test(felineSrc));
  check('C32: 四猫有舔毛舌头部件（sp/bg/rd/ab-tongue）+ 缅因猫不再列在毛色下拉（种类卡保留）',
    /\b(sp|bg|rd|ab)-tongue"/.test(catsHtml)
    && (catsHtml.match(/id="(sp|bg|rd|ab)-tongue"/g) || []).length === 4
    && /if \(f\.pattern === 'mainecoon'\) return;/.test(
      fs.readFileSync(path.join(ROOT, 'settings.js'), 'utf8')));

  check('C22: 立耳降 1/3 后画布余量收紧（main.js PET_HEADROOM 狗 70，预览/缩略图脚本同步）',
    /shiba: 70, husky: 70/.test(fs.readFileSync(path.join(ROOT, 'main.js'), 'utf8'))
    && /shiba: 70, husky: 70/.test(thumbsrc));

  const fails = results.filter((r) => !r.ok).length;
  console.log(`TOTAL ${results.length} PASS ${results.length - fails} FAIL ${fails}`);
  app.exit(fails ? 1 : 0);
}).catch((e) => { console.error('FATAL', e); app.exit(2); });
