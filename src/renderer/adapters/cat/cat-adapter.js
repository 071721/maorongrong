/* 毛茸茸 v0.3 — 官方猫咪 Adapter
   由 v0.1~v0.2 的 renderer.js 完整迁移而来：SVG 骨骼、打字、舔毛、摸头、
   睡眠、道具层全部保持原逻辑（动画不改成数据驱动，交给专属 Adapter）。
   差异只有三处：
   1. 输入改收标准事件（handleEvent），不再直接挂 window.cat.onKey 等通道；
   2. 渲染循环交给 AnimationScheduler（update 每帧被调，循环本身不再自持）；
   3. 键盘/鼠标道具改用共享服务 KeyboardProps（柯基共用同一套键位几何）。 */
(function (window) {
  const { KeyboardProps, toCode, pawFor, shade, furLum } = window.MRRKeyboardProps;
  const TYPE = window.MRREvents.TYPE;
  const PRIORITY = window.MRREvents.PRIORITY;
  const $ = (id) => document.getElementById(id);

  const CAT_ANIMATIONS = {
    idle:     { priority: PRIORITY.idle,        loop: true,  interruptible: true },
    typing:   { priority: PRIORITY.keyboard,    loop: true,  interruptible: true },
    petting:  { priority: PRIORITY.interaction, loop: true,  interruptible: true },
    grooming: { priority: PRIORITY.auto,        loop: false, interruptible: true },
    wheeling: { priority: PRIORITY.mouse,       loop: false, interruptible: true },
    sleeping: { priority: PRIORITY.sleep,       loop: true,  interruptible: true }
  };

  // ================= 品种形状 =================
  // 缅因猫：整只猫等比放大一圈（含头/身体/四肢/尾巴），并同步修正坐标换算
  const MC_GROW = 1.12;
  const MC_PIVOT = { x: 190, y: 270 };       // viewBox 里的放大中心
  const MC_TAIL_D = 'M 452 430 C 530 448 596 405 586 342 C 580 304 546 292 528 320';
  const MC_TAIL_MARKS = [
    'M 518 452 Q 540 448 552 432',
    'M 568 402 Q 580 390 582 372',
    'M 586 344 Q 588 328 578 316'
  ];
  const MC_EARS = {
    L: 'M 244 154 C 232 110 250 44 283 6 C 285 1 290 2 293 9 C 310 44 314 74 316 90 C 342 112 366 124 376 130 C 352 150 322 160 244 154 Z',
    Li: 'M 288 36 C 276 70 264 102 258 138 C 298 146 316 130 320 120 C 308 90 297 60 288 36 Z',
    R: 'M 436 154 C 448 110 430 44 397 6 C 395 1 390 2 387 9 C 370 44 366 74 364 90 C 338 112 314 124 304 130 C 328 150 358 160 436 154 Z',
    Ri: 'M 392 36 C 404 70 416 102 422 138 C 382 146 364 130 360 120 C 372 90 383 60 392 36 Z'
  };
  const MC_FEET = { L: { cx: 238, cy: 497 }, R: { cx: 442, cy: 497 } };

  // 【v0.3.3 修复】默认形状只能在脚本加载时抓一次。
  // 原因：本文件是 index.html 末尾的静态 <script>，此刻 DOM 还是原始标记；
  // 一旦放到 Adapter.initialize 里抓，缅因猫状态下重挂载（切柯基再切回等）会把
  // 已经被 applyBreedShape 改过的耳朵/尾巴/后爪当成"默认值"，之后切普通品种
  // 就还原成缅因猫形状——表现就是"耳朵一直竖着，只有重启才恢复"。
  const SHAPE_DEFAULT = (function captureShapeDefaults() {
    const earL = $('ear-L') && $('ear-L').children;
    const earR = $('ear-R') && $('ear-R').children;
    const tailStroke = $('tail') && $('tail').querySelector('.tail-stroke');
    const bL = $('pawB-L'), bR = $('pawB-R');
    if (!earL || !earR || !tailStroke || !bL || !bR) return null;   // 非宠物页（如设置页）加载时没有这些节点
    return {
      tailD: tailStroke.getAttribute('d'),
      tailW: tailStroke.getAttribute('stroke-width'),
      tailMarks: Array.from($('mark-tabby-tail').querySelectorAll('path'), (p) => p.getAttribute('d')),
      earL: earL[0].getAttribute('d'), earLi: earL[1].getAttribute('d'),
      earR: earR[0].getAttribute('d'), earRi: earR[1].getAttribute('d'),
      footL: { cx: bL.getAttribute('cx'), cy: bL.getAttribute('cy'), t: bL.getAttribute('transform') },
      footR: { cx: bR.getAttribute('cx'), cy: bR.getAttribute('cy'), t: bR.getAttribute('transform') }
    };
  })();

  class CatAdapter {
    static id = 'cat';
    static containerId = 'pet-cat';
    constructor() {
      this.id = 'cat';
      this.animations = CAT_ANIMATIONS;
      this._cleanup = [];          // destroy 时统一执行
      this._timers = new Set();    // 一次性定时器池
      this._slots = null;          // 循环行为定时器槽位
      this._destroyed = false;
    }

    async initialize({ host, behaviors }) {
      // v0.5.1 第三批：行为节奏来自宠物包 behaviors/*.json（主进程读好、归一化后随 PET_LOAD 发来），
      // 没带或字段缺失就用内置默认值——第三方包写几行 JSON 就能调节奏，不用改代码。
      const BH = window.MRRBehavior;
      const B = BH ? BH.normalize(behaviors) : {
        blink: { everyMs: [2200, 5400], durationMs: 110 },
        idle: { everyMs: [3500, 8500] },
        groom: { chance: 0.6, checkEveryMs: [6000, 10000], durationMs: [3000, 4500], restMs: [15000, 30000] },
        typing: { lookMs: 1600, autoReleaseMs: 2000 },
        sleep: { afterMs: 300000 }
      };
      const pick = (r) => (BH ? BH.pick(r) : Math.round(r[0] + Math.random() * Math.max(0, r[1] - r[0])));
      const body = document.body;
      const errBox = null; // 键盘错误提示由 PetHost 统一负责
      const keyboard = $('keyboard');
      const root = document.documentElement;
      const typedEl = $('typed');
      const badgeEl = $('badge');

      // 共享设置（PetHost 维护，主进程同步过来）
      const settings = host.settings;

      // 定时器分两类：固定槽位（反复重排的循环行为）+ 一次性后进池（destroy 统一清）
      const T = { sleep: null, blink: null, idle: null, wake: null, groom: null, typed: null };
      const later = (fn, ms) => {
        const t = setTimeout(() => { this._timers.delete(t); fn(); }, ms);
        this._timers.add(t);
        return t;
      };

      // ================= 画布 =================
      const CAT_SCALE = 0.55;                       // index.html 里 cat-root 的缩放
      let catScale = CAT_SCALE;                     // 缅因猫会整体放大一圈
      let catOffX = 0, catOffY = 0;                 // 放大时为了不偏移中心做的补偿
      const toCatX = (v) => (v - catOffX) / catScale;
      const toCatY = (v) => (v - catOffY) / catScale;
      // 窗口尺寸变了（大小设置），窗口像素 -> viewBox 单位
      let VS = window.innerWidth / 380;
      const svgEl = document.querySelector('#pet-cat svg');
      const BASE_H = 500;
      let VB_TOP = 0;
      function layoutCanvas() {
        const h = Math.max(BASE_H, Math.round(window.innerHeight / VS));
        VB_TOP = BASE_H - h;                       // 0 或负数
        svgEl.setAttribute('viewBox', `0 ${VB_TOP} 380 ${h}`);
      }
      const onResize = () => {
        VS = window.innerWidth / 380;
        layoutCanvas();
        GEAR.cy = 15 + VB_TOP;
      };
      window.addEventListener('resize', onResize);
      this._cleanup.push(() => window.removeEventListener('resize', onResize));

      // ================= 道具层（共享服务） =================
      const kp = new KeyboardProps(keyboard, $('mouse'), settings);
      const keyMap = kp.keyMap;
      const mouseG = kp.mouseG;
      // 鼠标：贴着键盘左侧（或右侧）的空当，离前爪最近。
      const mouseLeft = () => !!settings.mouseLeft;
      const mouseSide = () => mouseLeft() ? 'L' : 'R';

      kp.build();

      // ================= 骨骼：前爪落键 =================
      const PAW_GEO = { L: { x: 282, y: 559 }, R: { x: 398, y: 559 } };   // 爪子在 SVG 里的原始位置
      const REST_BODY = { L: { x: 282, y: 559 }, R: { x: 398, y: 559 } }; // 猫内部坐标
      const SHOULDER_LOCAL = { L: { x: 274, y: 407 }, R: { x: 406, y: 407 } };
      const mouseVisible = () => !!settings.showMouse && !settings.privacy;
      // 真实鼠标动了以后的一小段时间里，爪子才伸到鼠标道具上；停住就收回原位。
      let mouseActiveUntil = 0;
      const mouseBusy = (now = performance.now()) => mouseVisible() && now < mouseActiveUntil;
      function restOf(side, now = performance.now()) {
        // 鼠标在动：那一侧的爪子搭在鼠标上、带着它挪
        if (mouseBusy(now) && mouseSide() === side) {
          const mp = kp.mousePos();
          const paw = { x: mp.x + 3, y: mp.y - 12 };
          return { x: toCatX(paw.x), y: toCatY(paw.y) };
        }
        // 平时两只爪子都收回身体两侧（不搭在鼠标上），并跟着身体侧转走
        return torsoPoint(REST_BODY[side]);
      }
      let wheelUntil = 0, wheelPhase = 0;
      let mouseDriftT = { x: 0, y: 0 };
      let lean = 0;                              // 身体朝鼠标那侧倾斜（viewBox 像素，负=左）
      let mouseLocal = { x: 190, y: 240 };
      let cursorInfo = { x: 0, y: 0, sw: 1920, sh: 1080 };
      let dragging = false;
      let lookPoint = { x: 208, y: 400 }, lookUntil = 0;
      let lastActivity = performance.now();
      const ARM = {
        L: { edge: $('armL-edge'), body: $('armL-body'), paw: $('paw-L'), wrist: $('wrist-L') },
        R: { edge: $('armR-edge'), body: $('armR-body'), paw: $('paw-R'), wrist: $('wrist-R') }
      };
      const held = { L: new Set(), R: new Set() };
      let pawTarget = { L: { ...REST_BODY.L }, R: { ...REST_BODY.R } };
      let pawNow = { L: { ...REST_BODY.L }, R: { ...REST_BODY.R } };

      function drawArm(side, extraY = 0) {
        const p = { x: pawNow[side].x, y: pawNow[side].y + extraY };
        const s = torsoPoint(SHOULDER_LOCAL[side]);
        const dx = p.x - s.x, dy = p.y - s.y;
        let c1x = s.x + dx * 0.06, c1y = s.y + dy * 0.5;
        let c2x = p.x - dx * 0.10, c2y = p.y - dy * 0.34;
        const grooms = side === groomSide && groomAmt > 0.04;
        if (grooms) {
          // 抬起来舔的那条前腿：肘往外撇一点，不然是一根直杆
          const o = side === 'L' ? -1 : 1;
          const g = Math.min(1, groomAmt);
          c1x += (s.x + 16 * o - c1x) * g;
          c1y += (s.y + dy * 0.55 - c1y) * g;
          c2x += (p.x + 18 * o - c2x) * g;
          c2y += (p.y - dy * 0.22 - c2y) * g;
        }
        const d = `M ${s.x} ${s.y} C ${c1x.toFixed(1)} ${c1y.toFixed(1)} ${c2x.toFixed(1)} ${c2y.toFixed(1)} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`;
        ARM[side].edge.setAttribute('d', d);
        ARM[side].body.setAttribute('d', d);
        ARM[side].edge.style.opacity = '';   // 交给 --arm-edge-opacity 控制，纯色毛不显手臂边
        ARM[side].body.style.opacity = '1';
        // 下方凸起跟着手臂末端，不随爪子缩放；无描边、同色，和爪垫拼成两段式猫爪
        const wrist = ARM[side].wrist;
        if (wrist) {
          wrist.setAttribute('cx', p.x.toFixed(1));
          wrist.setAttribute('cy', (p.y + 5).toFixed(1));   // 比爪心低 5px，露出下方凸起
          wrist.setAttribute('opacity', grooms ? '0' : '1');   // 抬爪舔毛时手臂藏起来，凸起也藏起来
        }
        // 抬起来的爪子压在胸前／脸上，黑对黑会糊成一片：这条腿整体提亮一档
        const pawEl = $('pad-' + side);
        if (grooms) {
          const base = pawBase();
          const lum = furLum(base);
          ARM[side].body.style.stroke = '';
          ARM[side].body.setAttribute('stroke-width', 30);
          ARM[side].edge.setAttribute('stroke', 'rgba(0,0,0,0)');
          ARM[side].edge.setAttribute('stroke-width', 34);
          if (pawEl) {
            pawEl.style.fill = shade(base, lum > 0.55 ? 1.06 : 1.75);
            pawEl.setAttribute('stroke', hasWhitePaws() ? '#9c9c9c'
              : (lum > 0.55 ? 'rgba(0,0,0,.16)' : 'rgba(255,255,255,.30)'));
            pawEl.setAttribute('stroke-width', '2');
          }
          const toes = $('toes-' + side);
          if (toes) {
            toes.setAttribute('opacity', '1');
            toes.setAttribute('stroke', lum > 0.55 ? 'rgba(0,0,0,.22)' : 'rgba(255,255,255,.5)');
          }
        } else {
          ARM[side].body.style.stroke = '';
          ARM[side].body.setAttribute('stroke-width', 46);
          ARM[side].edge.setAttribute('stroke', tintEdge() ? 'url(#armEdgeTint)' : 'url(#armEdge)');
          ARM[side].edge.setAttribute('stroke-width', 51);
          if (pawEl) {
            pawEl.style.fill = '';
            pawEl.setAttribute('stroke', pawRing());
            pawEl.setAttribute('stroke-width', hasWhitePaws() ? '1.8' : '0');
          }
          const toes = $('toes-' + side);
          if (toes) toes.setAttribute('opacity', '0');
        }
        // 爪子离位（落键/按鼠标）时缩小一点，免得整颗键被爪子盖住看不到高亮
        const r0 = restOf(side);
        const away = Math.min(1, Math.hypot(p.x - r0.x, p.y - r0.y) / 220);
        const onMouse = mouseBusy() && mouseSide() === side && !held[side].size && !dragging;
        const sc = grooms ? 1.0 : (1 - away * 0.30) * (onMouse ? 0.86 : 1);
        const g = PAW_GEO[side];
        const pawRot = grooms ? (side === 'L' ? 10 : -10) : 0;     // 舔的时候爪子朝嘴这边翻一点
        ARM[side].paw.setAttribute('transform',
          `translate(${(p.x - g.x).toFixed(1)},${(p.y - g.y).toFixed(1)}) translate(${g.x} ${g.y}) `
          + `scale(${(grooms ? sc * 0.86 : sc).toFixed(3)} ${(grooms ? sc * 1.08 : sc).toFixed(3)}) `
          + `rotate(${pawRot}) translate(${-g.x} ${-g.y})`);
      }

      function updatePawTargets() {
        for (const side of ['L', 'R']) {
          const codes = [...held[side]];
          let target = restOf(side);
          if (codes.length) {
            const k = keyMap.get(codes[codes.length - 1]);
            if (k) target = { x: toCatX(k.x), y: toCatY(k.y - 11) };
          } else {
            const lift = groomLift(side);
            if (lift) target = lift;
          }
          pawTarget[side] = target;
        }
      }

      // 舔毛时抬起的那只前爪：抬到下颌前（其他时候返回 null）
      function groomLift(side) {
        if (groomAmt < 0.02 || side !== groomSide) return null;
        const p = torsoPoint(GROOM_PAW[side]);
        return { x: p.x, y: p.y - groomLick() * 2 };
      }

      function pressCode(code) {
        const k = keyMap.get(code);
        if (!k) return;
        stopGroom();
        k.down = true;
        k.el.classList.add('down');
        const lit = settings.highlight && !settings.privacy;
        if (lit) {
          k.rect.setAttribute('fill', settings.kbHiColor);
          k.rect.setAttribute('stroke', shade(settings.kbHiColor, 0.75));
          k.rect.setAttribute('stroke-width', '1.5');
        }
        held[pawFor(code)].add(code);
        updatePawTargets();
        // 打字时：头朝键位那一侧转，眼睛盯着按下的键
        lookPoint = { x: k.x, y: k.y };
        lookUntil = performance.now() + B.typing.lookMs;
        lastActivity = performance.now();
        // 中间那几列也要转得出来，所以用平方根增益而不是线性
        const dxi = k.x - kp.KB.cx;
        const ti = Math.min(1, Math.abs(dxi) / (kp.KB.frontW * 0.46));
        headYawTarget = Math.sign(dxi) * Math.pow(ti, 0.62);
        wakeUp(true);        // 睡着时被按键吵醒 = 起床气（被摸醒不算，摸头走 pressPet）
        scheduleSleep();
        if (settings.showTypedLetter) showTyped(k);
        // 关掉"长按一直按着"时，2 秒后松爪（高亮仍然保留）
        if (!settings.holdKey) {
          later(() => {
            if (k.down) {
              held.L.delete(code); held.R.delete(code);
              updatePawTargets();
            }
          }, B.typing.autoReleaseMs);
        }
      }
      function releaseCode(code) {
        const k = keyMap.get(code);
        if (!k) return;
        k.down = false;
        k.el.classList.remove('down');
        k.rect.setAttribute('fill', k.baseFill);
        k.rect.setAttribute('stroke', 'rgba(120,112,92,.35)');
        k.rect.setAttribute('stroke-width', '0.6');
        held.L.delete(code); held.R.delete(code);
        updatePawTargets();
      }
      let typedTimer = null;
      function showTyped(k) {
        if (!typedEl) return;
        const label = k.label || window.MRRKeyboardProps.KEY_TEXT[k.code] || '';
        if (!label) return;
        typedEl.textContent = label;
        typedEl.classList.add('on');
        clearTimeout(typedTimer);
        typedTimer = setTimeout(() => typedEl.classList.remove('on'), 700);
      }

      // ================= 骨骼：头 / 眼 / 耳 / 尾 =================
      const HEAD_CENTER = { x: 340, y: 184 };
      // 整只猫绕着屁股底下这个点侧转，底下的坐垫不会跑
      const TORSO_PIVOT = { x: 340, y: 556 };
      const torso = { rot: 0, sx: 1, tx: 0 };
      // applyHead 每帧算完把「头这一帧自己的位移/旋转/缩放」留在这里，
      // 舌头要用它把嘴的位置算出来（舌头不在 head-rig 里，得自己跟头走）
      const headXf = { dx: 0, dy: 0, rot: 0, sx: 1 };
      // 把局部坐标点按当前侧转变换算一遍（肩膀要跟着身体走，爪子才仍然按在键上）
      function torsoPoint(p) {
        const x0 = (p.x - TORSO_PIVOT.x) * torso.sx;
        const y0 = p.y - TORSO_PIVOT.y;
        const r = torso.rot * Math.PI / 180, c = Math.cos(r), s = Math.sin(r);
        return {
          x: x0 * c - y0 * s + TORSO_PIVOT.x + torso.tx,
          y: x0 * s + y0 * c + TORSO_PIVOT.y
        };
      }
      const blink = { L: 0, R: 0 };
      // 头部局部坐标 → 画面坐标：先按 head-rig 的位移/旋转/缩放走一遍，再叠躯干侧转。
      // 舌头锚在嘴上，必须用这个，否则低头时会和头脱开。
      function headPoint(p) {
        const cx = HEAD_CENTER.x, cy = HEAD_CENTER.y;
        const r = headXf.rot * Math.PI / 180, c = Math.cos(r), s = Math.sin(r);
        const x0 = (p.x - cx) * headXf.sx * 0.97, y0 = p.y - cy;
        return torsoPoint({
          x: x0 * c - y0 * s + cx + headXf.dx * 0.88,
          y: x0 * s + y0 * c + cy + headXf.dy * 1.15
        });
      }
      const MOUTH = { x: 340, y: 250 };              // 嘴线（吻部椭圆 240±27 的下沿）
      let headTilt = 0, headTiltTarget = 0;
      let headYaw = 0, headYawTarget = 0;            // -1 左 / +1 右
      let earTwitch = 0, tailWag = 0, nuzzlePhase = 0, shakeUntil = 0;
      let pupilX = 0, pupilY = 0, pupilTX = 0, pupilTY = 0;
      let pupilRound = 0, pupilRoundT = 0;
      let blinkUntil = 0;
      let sleepAmt = 0;                              // 0..1 睡着（头歪下去、身子松下来）
      // ---- B8 情绪（v0.4.4）：呼噜 / 打盹 / 起床气 / 脸红 ----
      // 全是「响应式」的短时情绪，不写设置、不影响其它状态：
      //   呼噜：连续被摸 3 次起，6 秒，尾巴轻扫 + 眼睛眯一点
      //   打盹：超过 40 秒没被碰，眼睛半闭、头沉一点（比睡着轻，一动就醒）
      //   起床气：被键盘/滚轮从睡着里吵醒，2.6 秒，压眼 + 耳朵抖
      //   脸红：连续被摸 5 次，3.5 秒，两颊粉红（只有猫有腮红图层）
      let purrAmt = 0, dozeAmt = 0, grumpyAmt = 0, blushAmt = 0;
      let purrUntil = 0, grumpyUntil = 0, blushUntil = 0;
      // v0.5 C 级：confirm —— 外部程序喊「等你确认」时抬头盯你，2.6 秒
      let confirmUntil = 0, confirmAmt = 0;
      let petTouches = 0, lastTouchAt = 0;
      // ---- 舔毛 ----
      let groomAmt = 0, groomPhase = 0, groomSide = 'L';
      let groomEyesShut = false;                    // 本次舔毛是半睁眼还是纯闭眼（随机）
      let groomStart = -1, groomUntil = 0, nextGroomAt = 0;
      const groomLick = () => groomAmt * Math.max(0, Math.sin(groomPhase));
      // 抬起去舔的那只前爪：抬到下颌前面（猫内部坐标），舌头正好搭在爪背上
      const GROOM_PAW = { L: { x: 334, y: 294 }, R: { x: 346, y: 294 } };

      function applyHead() {
        const yaw = headYaw;
        const sleepT = sleepAmt;
        const groomT = groomAmt;
        const lick = groomLick();
        // ---- 整只猫侧转 + 朝鼠标那侧歪：身体、头、耳朵、尾巴一起动 ----
        torso.rot = yaw * 8.5 + lean * 0.06 - sleepT * 2.2;
        torso.sx = 1 - Math.abs(yaw) * 0.085;
        torso.tx = yaw * 8 + lean - sleepT * 2;
        const px = TORSO_PIVOT.x, py = TORSO_PIVOT.y;
        const torsoT = `translate(${torso.tx.toFixed(2)} 0) translate(${px} ${py}) `
          + `rotate(${torso.rot.toFixed(2)}) scale(${torso.sx.toFixed(3)} 1) translate(${-px} ${-py})`;
        $('torso').setAttribute('transform', torsoT);

        // ---- 头在身体之上再转一点（像真的扭头看键） ----
        const breathe = sleepT * Math.sin(performance.now() / 2100) * 1.5;
        const groomTilt = groomT * (groomSide === 'L' ? -9 : 9);
        // v0.5：confirm 时头顶微仰（rot 略减）、整体上抬（dyH 负偏移）
        const rot = (headTilt + yaw * 14 - sleepT * 15 + groomTilt - lick * 3
          - confirmAmt * 4.5).toFixed(2);
        const dxH = yaw * 16 + groomT * (groomSide === 'L' ? -4 : 4);
        const dyH = Math.abs(yaw) * 4 + sleepT * (15 + breathe) + groomT * 14 + lick * 4
          + dozeAmt * 5 - confirmAmt * 10;
        const sx = 1 - Math.abs(yaw) * 0.07;
        const cx = HEAD_CENTER.x, cy = HEAD_CENTER.y;
        const headT = `translate(${dxH.toFixed(2)} ${dyH.toFixed(2)}) translate(${cx} ${cy}) `
          + `rotate(${rot}) scale(${sx.toFixed(3)} 1) translate(${-cx} ${-cy})`;
        $('head-shape').setAttribute('transform', headT);
        $('ears').setAttribute('transform', headT);
        // 脸部花纹贴着 head-shape 走，否则转头时色块留在原地穿模
        $('marks-head').setAttribute('transform', headT);
        // 五官在另一个图层里，得先跟着身体转，再叠上自己的小动作
        $('head-rig').setAttribute('transform', torsoT +
          ` translate(${(dxH * 0.88).toFixed(2)} ${(dyH * 1.15).toFixed(2)}) translate(${cx} ${cy}) `
          + `rotate(${rot}) scale(${(sx * 0.97).toFixed(3)} 1) translate(${-cx} ${-cy})`);
        headXf.dx = dxH; headXf.dy = dyH; headXf.rot = Number(rot); headXf.sx = sx;
      }
      function applyEyes() {
        const rx = 9 + 8 * pupilRound;          // 竖瞳 9x29 -> 圆瞳 17x18
        const ry = 29 - 11 * pupilRound;
        // 眼睛高光：大小可调，位置和大小都被夹在瞳孔椭圆里
        const gs = Math.max(0.3, Math.min(2, (Number(settings.glintSize) || 100) / 100));
        const gr = Math.min(6 * gs, Math.min(rx, ry) * 0.88);
        const gk = gr / 6;                     // 实际生效的缩放（可能被瞳孔大小卡住）
        const maxX = Math.max(0, rx - gr), maxY = Math.max(0, ry - gr);
        const gx = Math.max(-maxX, Math.min(maxX, (Number(settings.glintX) || 0) / 100 * maxX));
        const gy = Math.max(-maxY, Math.min(maxY, (Number(settings.glintY) || 0) / 100 * maxY));
        for (const side of ['L', 'R']) {
          // 舔毛随机两种眼神：半睁眼（舒服得眯起来）或纯闭眼
          const squint = groomEyesShut
            ? Math.min(1, groomAmt * 1.3)
            : groomAmt * (side === groomSide ? 0.56 : 0.44);
          const b = Math.min(1, Math.max(0, blink[side] + squint));
          const h = Math.max(0, 92 * (1 - b));
          const rect = $('eyeClipRect-' + side);
          rect.setAttribute('y', (228 - h).toFixed(2));
          rect.setAttribute('height', h.toFixed(2));
          $('lid-' + side).setAttribute('opacity', b.toFixed(3));
          const pupil = $('pupil-' + side);
          pupil.setAttribute('transform', `translate(${pupilX.toFixed(2)} ${pupilY.toFixed(2)})`);
          const ell = pupil.querySelector('ellipse');
          if (ell) { ell.setAttribute('rx', rx.toFixed(2)); ell.setAttribute('ry', ry.toFixed(2)); }
          // 高光在瞳孔坐标系里：瞳孔中心 (294 / 386, 182)
          const gl = $('glint-' + side);
          if (gl) {
            const cx0 = side === 'L' ? 294 : 386;
            gl.setAttribute('transform',
              `translate(${(cx0 + gx).toFixed(2)} ${(182 + gy).toFixed(2)}) scale(${gk.toFixed(3)})`);
          }
        }
      }
      const followK = () => {
        const v = Number(settings && settings.followRange != null ? settings.followRange : 100);
        return Math.max(0, Math.min(2, v / 100));
      };
      const foldScale = (side) => {
        if (settings && settings.pattern === 'mainecoon') return 1;   // 缅因猫造型固定
        const f = (settings && settings.earFold) || 'off';
        if (f === 'both') return 0.48;
        if (f === 'left' && side === 'L') return 0.48;
        if (f === 'right' && side === 'R') return 0.48;
        return 1;
      };
      function applyEarsTail() {
        // 耳朵跟着头走（外层 #ears 用头的同一个变换），这里只做抖动与折耳
        // 折耳用「绕耳根纵向压缩」而不是整只旋转，正面看起来是耳尖塌下来，不像垂耳狗
        const sL = foldScale('L'), sR = foldScale('R');
        $('ear-L').setAttribute('transform',
          `translate(300 140) rotate(${(-earTwitch - headYaw * 5).toFixed(2)}) scale(1 ${sL}) translate(-300 -140)`);
        $('ear-R').setAttribute('transform',
          `translate(380 140) rotate(${(earTwitch - headYaw * 5).toFixed(2)}) scale(1 ${sR}) translate(-380 -140)`);
        // 尾巴在 #torso 里，已经跟着身体转了，这里只留甩尾
        $('tail').setAttribute('transform', `rotate(${tailWag.toFixed(2)} 452 468)`);
      }

      // 轻量模式：猫完全静止时隔 90ms 才画一帧（约 11fps）
      let lastDraw = 0;
      const restful = (now) => {
        if (body.classList.contains('sleeping')) return true;
        if (groomStart >= 0 && now < groomUntil) return false;
        if (now < shakeUntil || now < wheelUntil || now < blinkUntil) return false;
        if (mouseBusy(now) || held.L.size || held.R.size) return false;
        return now - lastActivity > 3000;
      };

      // 每帧更新（由 AnimationScheduler 调；窗口隐藏时不会进来）
      this.update = (dt, now) => {
        if (this._destroyed) return;
        // 轻量模式：跳过的帧只排下一次
        if (settings.lightweight && restful(now) && now - lastDraw < 90) return;
        lastDraw = now;
        const k = 1 - Math.pow(0.001, dt / 1000);

        // ---- 鼠标道具：真实鼠标在动的时候，它才在自己的小范围里跟着挪 ----
        if (mouseBusy(now)) {
          const nx = Math.max(-1, Math.min(1, (cursorInfo.x - cursorInfo.sw / 2) / (cursorInfo.sw * 0.36)));
          const ny = Math.max(-1, Math.min(1, (cursorInfo.y - cursorInfo.sh / 2) / (cursorInfo.sh * 0.36)));
          mouseDriftT = { x: nx * 8, y: ny * 6 };
        }
        const kd = 1 - Math.pow(0.02, dt / 1000);
        kp.mouseDrift.x += (mouseDriftT.x - kp.mouseDrift.x) * kd;
        kp.mouseDrift.y += (mouseDriftT.y - kp.mouseDrift.y) * kd;
        kp.setMouseDrift(kp.mouseDrift.x, kp.mouseDrift.y);

        // ---- 去够鼠标时整个身子歪过去 ----
        let leanT = 0;
        if (mouseBusy(now)) {
          const mp = kp.mousePos();
          const restX = REST_BODY[mouseSide()].x * catScale + catOffX;    // 爪子自然位置（viewBox）
          leanT = Math.max(-26, Math.min(26, (mp.x - restX) * 0.42));
        }
        lean += (leanT - lean) * (1 - Math.pow(0.03, dt / 1000));
        // 滚轮：爪子上下撸的相位
        if (now < wheelUntil) wheelPhase += dt / 1000 * 15; else wheelPhase = 0;

        // ---- 睡着：整只猫慢慢松下来 ----
        const sleeping = body.classList.contains('sleeping');
        sleepAmt += ((sleeping ? 1 : 0) - sleepAmt) * (1 - Math.pow(0.05, dt / 1000));

        // ---- B8 情绪量：各自平滑到 0/1，只在这几帧里用，不改设置 ----
        purrAmt += ((now < purrUntil ? 1 : 0) - purrAmt) * (1 - Math.pow(0.004, dt / 1000));
        dozeAmt += (((!sleeping && now - lastActivity > 40000) ? 1 : 0) - dozeAmt)
          * (1 - Math.pow(0.02, dt / 1000));
        grumpyAmt += ((now < grumpyUntil ? 1 : 0) - grumpyAmt) * (1 - Math.pow(0.01, dt / 1000));
        blushAmt += ((now < blushUntil ? 1 : 0) - blushAmt) * (1 - Math.pow(0.01, dt / 1000));
        // v0.5 confirm：0.18 秒起势、到点后 0.5 秒落下
        confirmAmt += ((now < confirmUntil ? 1 : 0) - confirmAmt) * (1 - Math.pow(0.01, dt / 1000));

        // ---- 舔毛：抬爪 → 舔几下 → 放下 ----
        let groomT = 0;
        if (groomStart >= 0 && now < groomUntil) {
          const t = now - groomStart, dur = groomUntil - groomStart;
          groomT = Math.max(0, Math.min(1, Math.min(t / 340, (dur - t) / 460)));
        }
        groomAmt += (groomT - groomAmt) * (1 - Math.pow(0.0008, dt / 1000));
        if (groomAmt > 0.02) groomPhase += dt / 1000 * 16.5; else groomPhase = 0;

        updatePawTargets();

        // ---- 摸头：悬停头部约半秒就蹭手；手离开（或停留太久没动也算离开）就结束 ----
        const headInNow = headV && inHeadOnly(headV.x, headV.y) && (now - headSeenAt < 450);
        if (headInNow) {
          if (!headHoverSince) headHoverSince = now;
          petSide = headV.x < HEAD.cx ? -1 : 1;
          if (!hoverPet && !pressPet && !dragging && !body.classList.contains('sleeping')
              && now - headHoverSince > 550) {
            hoverPet = true;
            stopGroom();
            earTwitch = 12;
            noteTouch(now);
            scheduleSleep();
            syncPet();
          }
        } else if (headHoverSince) {
          headHoverSince = 0;
          if (hoverPet) { hoverPet = false; syncPet(); scheduleSleep(); }
        }
        const petActive = pressPet || hoverPet;
        if (petActive) lastActivity = now;          // 摸着的时候不许睡着
        petAmt += ((petActive ? 1 : 0) - petAmt) * (1 - Math.pow(0.008, dt / 1000));

        nuzzlePhase += dt / 1000 * 7;
        let tiltTarget = headTiltTarget;
        // 被摸：头往手的方向偎过去，并跟着呼吸的节奏轻轻蹭
        if (petAmt > 0.01) tiltTarget += (Math.sin(nuzzlePhase) * 4 + petSide * 7) * petAmt;
        if (now < shakeUntil) tiltTarget += Math.sin(now / 22) * 5;
        headTilt += (tiltTarget - headTilt) * (1 - Math.pow(0.02, dt / 1000));

        // 只要还按着键就一直朝着那边看/转，松手 1.6 秒后回正
        const typingLook = now < lookUntil || held.L.size > 0 || held.R.size > 0;
        if (!typingLook) headYawTarget = 0;
        headYaw += (headYawTarget - headYaw) * (1 - Math.pow(0.006, dt / 1000));

        // 先算好身体/头的朝向，再画手臂（肩膀要跟着身体转）
        applyHead();
        for (const side of ['L', 'R']) {
          pawNow[side].x += (pawTarget[side].x - pawNow[side].x) * k;
          pawNow[side].y += (pawTarget[side].y - pawNow[side].y) * k;
          // 滚轮：前爪在鼠标上上下撸，鼠标本身不动
          const wheelDy = (now < wheelUntil && mouseVisible() && mouseSide() === side)
            ? Math.sin(wheelPhase) * 7 : 0;
          drawArm(side, wheelDy);
        }

        const idle = !sleeping && !typingLook && (now - lastActivity > 1300);
        // 眼睛：打字先看键，没打字就跟鼠标；睡着时不跟；舔毛时盯着自己抬起的爪子
        if (sleeping) {
          pupilTX = 0; pupilTY = 6.5;
        } else if (groomAmt > 0.35) {
          pupilTX = groomSide === 'L' ? -3.2 : 3.2;
          pupilTY = 9.5;
        } else if (typingLook) {
          const tx = toCatX(lookPoint.x), ty = toCatY(lookPoint.y);
          const dx = tx - HEAD_CENTER.x, dy = ty - HEAD_CENTER.y;
          const dist = Math.hypot(dx, dy) || 1;
          const mag = Math.min(15, dist * 0.06) * followK();
          pupilTX = (dx / dist) * mag;
          pupilTY = (dy / dist) * Math.min(8, mag);
        } else {
          const tx = toCatX(mouseLocal.x), ty = toCatY(mouseLocal.y);
          const dx = tx - HEAD_CENTER.x, dy = ty - HEAD_CENTER.y;
          const dist = Math.hypot(dx, dy) || 1;
          const mag = Math.min(13, dist * 0.055) * followK();
          pupilTX = (dx / dist) * mag;
          pupilTY = (dy / dist) * Math.min(8, mag);
        }
        // 没打字、鼠标也不动：竖瞳收成圆瞳（猫放松时的样子）
        pupilRoundT = idle ? 1 : 0;
        pupilRound += (pupilRoundT - pupilRound) * (1 - Math.pow(0.02, dt / 1000));

        pupilX += (pupilTX - pupilX) * k; pupilY += (pupilTY - pupilY) * k;
        earTwitch *= Math.pow(0.06, dt / 1000); tailWag *= Math.pow(0.25, dt / 1000);
        // B8：呼噜——尾巴慢慢扫，频率低幅度小；打盹——尾巴几乎不动地漂；起床气——耳朵抖
        if (purrAmt > 0.02) tailWag += Math.sin(now / 260) * 2.4 * purrAmt;
        if (dozeAmt > 0.02) tailWag += Math.sin(now / 900) * 0.8 * dozeAmt;
        if (grumpyAmt > 0.02) earTwitch += Math.sin(now / 60) * 1.2 * grumpyAmt;
        // confirm：耳朵小幅前倾抖动，像在等你说话
        if (confirmAmt > 0.02) earTwitch += Math.sin(now / 95) * 0.7 * confirmAmt;

        const blinking = now < blinkUntil;
        // 被摸的时候舒服地眯上眼（跟随 petAmt 平滑过渡，不和眨眼冲突）
        const targetBlink = Math.max(
          sleeping ? 1 : 0,
          blinking ? 1 : 0,
          Math.min(1, petAmt * 1.4),
          dozeAmt * 0.72,            // 打盹：半闭
          purrAmt * 0.32,            // 呼噜：舒服地眯
          grumpyAmt * 0.55           // 起床气：压着眼皮瞪人
        );
        blink.L += (targetBlink - blink.L) * (1 - Math.pow(0.0001, dt / 400));
        blink.R = blink.L;

        applyEyes(); applyEarsTail();
        // 舌头：从「嘴」伸出来，往抬起的爪子方向一点点探；根部钉在嘴线上，跟着头一起低头。
        const tongue = $('tongue');
        if (tongue) {
          const lk = groomLick();
          if (lk < 0.02) {
            tongue.setAttribute('opacity', '0');
          } else {
            const gp = torsoPoint(GROOM_PAW[groomSide]);      // 抬起的爪子（画面坐标）
            const mp = headPoint(MOUTH);                       // 嘴线（跟着头走）
            const px = mp.x + (gp.x - mp.x) * 0.35;            // 舌尖略偏向爪子那侧，不歪太多
            // 舌头 path 从 y=0 到 y=30，共 30px；按「嘴到爪背」的实际距离定全长，
            // 低峰也保留七成长度，保证「从嘴里伸出来」一直看得见；
            // 舔到 1 时刚好够到爪背。
            const reach = Math.max(18, gp.y + 4 - mp.y);
            const full = Math.max(0.80, Math.min(1.20, reach / 30));
            const sy = full * (0.90 + 0.10 * Math.min(1, lk));
            tongue.setAttribute('opacity', Math.min(1, lk * 3.2).toFixed(3));
            tongue.setAttribute('transform',
              `translate(${px.toFixed(1)} ${(mp.y - 3).toFixed(1)}) `
              + `scale(${(0.92 + lk * 0.1).toFixed(3)} ${sy.toFixed(3)})`);
          }
        }
        // 滚轮的时候只有滚轮自己亮一下
        kp.setWheelHi(now < wheelUntil);
        // B8：脸红——两颊粉红跟着 blushAmt 淡入淡出（只有猫有这个图层，别的宠物跳过）
        const blush = $('blush');
        if (blush) blush.setAttribute('opacity', (blushAmt * 0.55).toFixed(3));
      };

      // ================= 状态机 =================
      // B8：每「摸到一次」记一笔——3 次起呼噜、5 次脸红；停手超过 1.8 秒重新计数
      function noteTouch(now) {
        if (now - lastTouchAt > 1800) petTouches = 0;
        petTouches += 1;
        lastTouchAt = now;
        if (petTouches >= 3) purrUntil = now + 6000;
        if (petTouches >= 5) blushUntil = now + 3500;
        return petTouches;
      }

      let SLEEP_MS = B.sleep.afterMs;

      function goSleep() {
        if (settings.lock) return;
        stopGroom();
        pressPet = false; hoverPet = false; headHoverSince = 0;
        syncPet();
        body.classList.add('sleeping');
        headTiltTarget = 2;             // 再叠上 sleepAmt 的歪头，整体约歪 10°
        pupilTX = 0; pupilTY = 6;
      }
      function scheduleSleep() {
        clearTimeout(T.sleep);
        if (SLEEP_MS <= 0) return;                  // 0 = 不睡
        T.sleep = setTimeout(goSleep, SLEEP_MS);
      }
      // B8：被键盘/滚轮吵醒会起床气；被主动摸起来（点击/拖动）不会
      function wakeUp(grumpy) {
        const was = body.classList.contains('sleeping');
        body.classList.remove('sleeping');
        if (was) {
          body.classList.add('wake');
          clearTimeout(T.wake);
          T.wake = setTimeout(() => body.classList.remove('wake'), 380);
          shakeUntil = performance.now() + 360;
          headTiltTarget = 0;
          if (grumpy) grumpyUntil = performance.now() + 2600;
        }
        lastActivity = performance.now();      // 醒来就算「刚被碰过」，免得立刻又打盹
        scheduleSleep();
      }
      function doBlink() {
        blinkUntil = performance.now() + B.blink.durationMs;
        scheduleBlink();
      }
      function scheduleBlink() {
        clearTimeout(T.blink);
        T.blink = setTimeout(() => {
          // confirm 时睁着眼盯人，不眨
          if (!body.classList.contains('sleeping') && confirmAmt <= 0.4) doBlink();
          else scheduleBlink();
        }, pick(B.blink.everyMs));
      }
      function idle() {
        if (!body.classList.contains('sleeping') && !body.classList.contains('petting')
            && groomAmt < 0.05) {
          headTiltTarget = (Math.random() - 0.5) * 13;
          earTwitch = 10 + Math.random() * 8;
          tailWag = (Math.random() - 0.5) * 16;
          later(() => { headTiltTarget = 0; }, 900 + Math.random() * 700);
        }
        scheduleIdle();
      }
      function scheduleIdle() {
        clearTimeout(T.idle);
        T.idle = setTimeout(idle, pick(B.idle.everyMs));
      }

      // ================= 舔毛：待机一会儿之后按概率来一次 =================
      function canGroom() {
        const now = performance.now();
        return !body.classList.contains('sleeping')
          && !body.classList.contains('petting')
          && !dragging
          && !held.L.size && !held.R.size
          && !mouseBusy(now)
          && groomAmt < 0.05
          && now > nextGroomAt                 // 上一次舔完先歇一会儿
          && now - lastActivity > 10000;       // 先安静待机十几秒
      }
      function startGroom() {
        if (!canGroom()) return;
        groomSide = Math.random() < 0.5 ? 'L' : 'R';
        groomEyesShut = Math.random() < 0.5;   // 一半概率纯闭眼舔毛
        groomStart = performance.now();
        groomUntil = groomStart + pick(B.groom.durationMs);
        nextGroomAt = groomUntil + pick(B.groom.restMs);   // 舔完歇一会儿再舔
        groomPhase = 0;
        earTwitch = 7;
        tailWag = (Math.random() - 0.5) * 10;
      }
      function stopGroom() {
        if (groomStart < 0) return;
        groomUntil = performance.now();       // 立刻收尾，抬起/放下仍有过渡
        nextGroomAt = performance.now() + 12000;
      }
      function scheduleGroom() {
        clearTimeout(T.groom);
        T.groom = setTimeout(() => {
          if (Math.random() < B.groom.chance) startGroom();
          scheduleGroom();
        }, pick(B.groom.checkEveryMs));
      }

      // ================= 标准事件 =================
      this.handleEvent = (event) => {
        if (this._destroyed) return;
        const p = event.payload || {};
        switch (event.type) {
          case TYPE.KEYBOARD_ACTIVITY: {
            const code = toCode(p.name);
            if (!code) return;
            if (p.state === 'down') pressCode(code); else releaseCode(code);
            break;
          }
          case TYPE.MOUSE_WHEEL: {
            if (body.classList.contains('sleeping')) wakeUp(true);
            stopGroom();
            headTiltTarget = (Math.random() > 0.5 ? 1 : -1) * (10 + Math.random() * 6);
            earTwitch = 16;
            lastActivity = performance.now();
            // 滚轮时爪子要搭到鼠标上（鼠标自己不动，只有爪子在上下来回）
            mouseActiveUntil = performance.now() + 1400;
            wheelUntil = performance.now() + 620;
            later(() => { headTiltTarget = 0; }, 500);
            break;
          }
          case TYPE.MOUSE_MOVED:
            onMouseMove(p);
            break;
        }
      };

      // 鼠标穿透 / 摸头 / 眼睛跟随 / 拖动
      const HEAD = { cx: 187, cy: 101, rx: 62, ry: 58 };
      const BODY_HIT = { cx: 187, cy: 220, rx: 80, ry: 92 };
      const GEAR = { cx: 366, cy: 15, r: 11 };
      layoutCanvas();
      GEAR.cy = 15 + VB_TOP;                       // 齿轮是贴窗口右上角的 HTML 元素
      let interactive = false;
      function inCat(x, y) {
        const a = ((x - HEAD.cx) ** 2) / (HEAD.rx ** 2) + ((y - HEAD.cy) ** 2) / (HEAD.ry ** 2);
        const b = ((x - BODY_HIT.cx) ** 2) / (BODY_HIT.rx ** 2) + ((y - BODY_HIT.cy) ** 2) / (BODY_HIT.ry ** 2);
        return a <= 1 || b <= 1;
      }
      function inHeadOnly(x, y) {
        return ((x - HEAD.cx) ** 2) / (HEAD.rx ** 2) + ((y - HEAD.cy) ** 2) / (HEAD.ry ** 2) <= 1;
      }
      function inGear(x, y) {
          // v0.3.6：设置入口关掉时，齿轮区域不再响应点击
          if (!settings.showSettingsHandle) return false;
          return Math.hypot(x - GEAR.cx, y - GEAR.cy) < GEAR.r;
        }
      // 窗口像素 -> viewBox：顶部可能多出一条透明区（放长耳朵），所以 y 要加回 VB_TOP
      const vx = (px) => px / VS;
      const vy = (py) => py / VS + VB_TOP;

      let lastGlobal = null;
      // 摸头互动：光标在头上悬停约半秒，猫就闭眼歪头蹭手；按住拖动也算摸。
      // pressPet=按着猫，hoverPet=悬停在头上；两个来源统一到 body.petting。
      var pressPet = false, hoverPet = false, petAmt = 0, petSide = 0;
      var headHoverSince = 0, headSeenAt = 0, headV = null;
      const syncPet = () => body.classList.toggle('petting', pressPet || hoverPet);
      function onMouseMove(p) {
        if (!p || p.x == null) return;
        const v = { x: vx(p.x), y: vy(p.y) };     // 窗口像素 -> viewBox
        if (p.sw && p.sh) cursorInfo = { x: p.sx, y: p.sy, sw: p.sw, sh: p.sh };
        if (lastGlobal && Math.hypot(v.x - lastGlobal.x, v.y - lastGlobal.y) > 3) {
          lastGlobal = v;
          mouseLocal = v;
          lastActivity = performance.now();
          stopGroom();
          if (body.classList.contains('sleeping')) wakeUp(true);
          if (!held.L.size && !held.R.size && !dragging) mouseActiveUntil = performance.now() + 1500;
        } else if (!lastGlobal) { lastGlobal = v; mouseLocal = v; }
        if (settings.lock) {
          // 第三批第 12 条：锁定穿透时仍用全局鼠标位置摸头（设置开启时）；
          // 只更新 headV，不改 interactive，点击依旧穿透到下层窗口。
          if (settings.lockPet) {
            if (inHeadOnly(v.x, v.y)) { headV = v; headSeenAt = performance.now(); }
            else headV = null;
          }
          return;
        }
        if (inHeadOnly(v.x, v.y)) { headV = v; headSeenAt = performance.now(); }
        const hit = inCat(v.x, v.y) || inGear(v.x, v.y);
        if (hit !== interactive) { interactive = hit; host.api.setInteractive(hit); }
      }
      const onMouseMoveWin = (e) => {
        if (settings.lock) return;
        const v = { x: vx(e.clientX), y: vy(e.clientY) };
        const hit = inCat(v.x, v.y) || inGear(v.x, v.y);
        if (hit !== interactive) { interactive = hit; host.api.setInteractive(hit); }
      };
      const onMouseDown = (e) => {
        if (e.button !== 0) return;
        const v = { x: vx(e.clientX), y: vy(e.clientY) };
        if (inGear(v.x, v.y)) { host.api.openSettings(); return; }
        if (inCat(v.x, v.y)) {
          wakeUp(); stopGroom(); pressPet = true; syncPet(); earTwitch = 14; scheduleSleep();
          if (!settings.lock) {
            dragging = true;
            host.api.dragBegin(e.screenX, e.screenY);
          }
        }
      };
      const onMouseUp = () => {
        pressPet = false; syncPet();
        if (dragging) { dragging = false; host.api.dragEnd(); }
        scheduleSleep();
      };
      const onContext = (e) => {
        e.preventDefault();
        const v = { x: vx(e.clientX), y: vy(e.clientY) };
        if (inCat(v.x, v.y) || inGear(v.x, v.y)) host.api.openSettings();
      };
      window.addEventListener('mousemove', onMouseMoveWin);
      window.addEventListener('mousedown', onMouseDown);
      window.addEventListener('mouseup', onMouseUp);
      window.addEventListener('contextmenu', onContext);
      this._cleanup.push(() => {
        window.removeEventListener('mousemove', onMouseMoveWin);
        window.removeEventListener('mousedown', onMouseDown);
        window.removeEventListener('mouseup', onMouseUp);
        window.removeEventListener('contextmenu', onContext);
      });

      // ================= 设置应用 =================
      // 花纹相关的开关：v0.4.2 起 pattern 只是底色方案，叠加花纹看 marks 数组
      const PAT = () => settings.pattern || 'solid';
      const MARK_ON = (m) => {
        if (PAT() === 'mainecoon') return true;           // 缅因猫造型自带白爪/白胸/虎斑
        if (Array.isArray(settings.marks)) return settings.marks.indexOf(m) >= 0;
        // 还没迁移的老配置：按单值 pattern 折算
        if (window.MRPatterns) return window.MRPatterns.normalize(PAT(), null).marks.indexOf(m) >= 0;
        return false;
      };
      const hasWhitePaws = () => MARK_ON('paws');
      const hasWhiteChest = () => MARK_ON('chest');
      const hasTabby = () => MARK_ON('tabby');

      // 缅因猫常量（MC_*）与默认形状（SHAPE_DEFAULT）都在模块作用域：
      // 默认形状只在脚本加载时抓一次，不能在这里从当前 DOM 抓——否则缅因猫
      // 状态下重挂载会把缅因猫形状当成默认值（v0.3.3 修的耳朵残留 bug）。
      function applyBreedShape(pattern) {
        if (!SHAPE_DEFAULT) return;               // 非宠物页加载时跳过（无宠物节点）
        const mc = pattern === 'mainecoon';
        catScale = CAT_SCALE * (mc ? MC_GROW : 1);
        catOffX = mc ? -(MC_GROW - 1) * MC_PIVOT.x : 0;
        catOffY = mc ? -(MC_GROW - 1) * MC_PIVOT.y : 0;
        $('cat-root').setAttribute('transform', mc
          ? `translate(${MC_PIVOT.x} ${MC_PIVOT.y}) scale(${MC_GROW}) translate(${-MC_PIVOT.x} ${-MC_PIVOT.y}) scale(${CAT_SCALE})`
          : `scale(${CAT_SCALE})`);

        const tail = $('tail').querySelector('.tail-stroke');
        tail.setAttribute('d', mc ? MC_TAIL_D : SHAPE_DEFAULT.tailD);
        tail.setAttribute('stroke-width', mc ? '48' : SHAPE_DEFAULT.tailW);
        Array.from($('mark-tabby-tail').querySelectorAll('path')).forEach((p, i) => {
          const d = mc ? MC_TAIL_MARKS[i] : SHAPE_DEFAULT.tailMarks[i];
          if (d != null) p.setAttribute('d', d);
        });
        const earL = $('ear-L').children, earR = $('ear-R').children;
        earL[0].setAttribute('d', mc ? MC_EARS.L : SHAPE_DEFAULT.earL);
        earL[1].setAttribute('d', mc ? MC_EARS.Li : SHAPE_DEFAULT.earLi);
        earR[0].setAttribute('d', mc ? MC_EARS.R : SHAPE_DEFAULT.earR);
        earR[1].setAttribute('d', mc ? MC_EARS.Ri : SHAPE_DEFAULT.earRi);

        // 后爪位置（缅因猫往里收，避开鼠标）
        [['pawB-L', 'L'], ['pawB-R', 'R']].forEach(([id, side]) => {
          const el = $(id), d = SHAPE_DEFAULT['foot' + side], m = MC_FEET[side];
          el.setAttribute('cx', mc ? m.cx : d.cx);
          el.setAttribute('cy', mc ? m.cy : d.cy);
          el.setAttribute('transform', d.t);
        });

        // 缅因猫专属：白色胸口的细毛条
        ['mc-fur-body'].forEach((id) => {
          const el = $(id);
          if (el) el.setAttribute('opacity', mc ? '1' : '0');
        });
      }
      // 爪子本色（白爪就是白，没设就跟着主毛色）
      const pawBase = () => settings.pawColor || settings.fur;
      // 爪子不描边：描边会在爪垫和腕垫之间显出一条接缝线
      const pawRing = () => 'none';
      // 手臂描边色：显式指定优先；暹罗（重点色）自动跟爪色走
      const edgeCol = () => settings.armEdgeColor
        || (PAT() === 'point' && settings.pawColor ? pawBase() : '');
      const tintEdge = () => !!edgeCol();

      function applySettings() {
        const fur = settings.fur || '#1c1c1c';
        root.style.setProperty('--fur', fur);
        root.style.setProperty('--fur-dark', shade(fur, 0.92));
        root.style.setProperty('--fur2', settings.fur2 || shade(fur, 1.55));
        root.style.setProperty('--fur3', settings.fur3 || '#2b2825');
        root.style.setProperty('--ear', settings.earColor || fur);
        root.style.setProperty('--ear-inner', settings.earInner || '#d8a3ae');
        root.style.setProperty('--tail', settings.tailColor || fur);
        root.style.setProperty('--paw', pawBase());
        // 白胸颜色：没设就跟着爪子色（老配色不受影响）
        root.style.setProperty('--chest', settings.chestColor || pawBase());
        root.style.setProperty('--arm-edge-opacity', String(settings.armEdge == null ? 1 : settings.armEdge));
        root.style.setProperty('--arm-edge-color', edgeCol() || '#ffffff');
        root.style.setProperty('--pupil', settings.pupilColor || '#111111');
        root.style.setProperty('--pupil-r', settings.pupilColorR || settings.pupilColor || '#111111');
        root.style.setProperty('--iris', settings.iris);
        // 异色瞳：右眼单独一个颜色，没开就跟着左眼
        root.style.setProperty('--iris-r',
          settings.oddEyes && settings.irisR ? settings.irisR : settings.iris);
        body.classList.toggle('privacy', !!settings.privacy);
        body.classList.toggle('green', !!settings.green);
        // 花纹图层
        const P = PAT();
        applyBreedShape(P);
        const showMark = (id, on) => {
          const el = $(id);
          if (el) el.setAttribute('opacity', on ? '1' : '0');
        };
        showMark('mark-tabby-body', hasTabby());
        showMark('mark-tabby-head', hasTabby());
        showMark('mark-tabby-tail', hasTabby());
        showMark('mark-white-body', hasWhiteChest());
        showMark('mark-white-muzzle', hasWhiteChest());
        showMark('mark-calico-body', P === 'calico');
        showMark('mark-calico-head', P === 'calico');
        showMark('mark-point-head', P === 'point');
        // 后爪跟着爪色走；白爪品种描一圈灰边
        for (const id of ['pawB-L', 'pawB-R']) {
          const el = $(id);
          if (!el) continue;
          el.setAttribute('stroke', pawRing());
          el.setAttribute('stroke-width', hasWhitePaws() ? '1.8' : '0');
        }
        // 眼睛高光图层
        for (const side of ['L', 'R']) {
          const gl = $('glint-' + side);
          if (gl) gl.style.display = settings.glintShow ? '' : 'none';
        }
        // 嘴巴（鼻子 + 嘴）图层
        const face = $('face');
        if (face) face.style.display = settings.showMuzzle ? '' : 'none';
        // 白边
        const shape = $('cat-shape');
        if (shape) shape.setAttribute('filter', settings.whiteEdge ? 'url(#whiteEdge)' : 'none');
        // 道具显隐
        keyboard.classList.toggle('hide', !settings.showKeyboard || !!settings.privacy);
        if (mouseG) mouseG.classList.toggle('hide', !settings.showMouse || !!settings.privacy);
        // 角标
        if (badgeEl) badgeEl.classList.toggle('on', !!settings.privacy && !!settings.privacyBadge);
        // 睡眠时长
        SLEEP_MS = Number(settings.sleepMin) > 0 ? Number(settings.sleepMin) * 60000 : 0;
        if (SLEEP_MS > 0) scheduleSleep(); else clearTimeout(T.sleep);
        if (settings.lock && interactive) { interactive = false; host.api.setInteractive(false); }
      }
      function rebuildIfNeeded(prev) {
        if (kp.needsRebuild(prev)) {
          kp.alignSide();
          kp.build();
          updatePawTargets();
        }
      }

      // 宿主设置变化（初始 + 广播共用）
      this.onSettingsChanged = (prev) => {
        rebuildIfNeeded(prev);
        applySettings();
      };

      applySettings();
      scheduleSleep(); scheduleBlink(); scheduleIdle(); scheduleGroom();

      // 仅用于离屏截图验证姿势（正常运行不会调用）
      window.__catPose = {
        groom: (side, eyesShut) => {
          groomSide = side === 'R' ? 'R' : 'L';
          groomEyesShut = eyesShut === undefined ? Math.random() < 0.5 : !!eyesShut;
          groomStart = performance.now();
          groomUntil = groomStart + 6000;
          groomPhase = 0;
          earTwitch = 7;
        },
        stopGroom, sleep: goSleep, wake: wakeUp,
        // 演示摸头：和真实悬停摸头走同一套 petting 状态
        happy: (on) => { hoverPet = !!on; syncPet(); },
        state: () => ({ amt: groomAmt, start: groomStart, until: groomUntil, idleMs: performance.now() - lastActivity, can: canGroom(), confirmAmt, blinkUntil, behavior: B }),
        // v0.5 C 级：confirm 抬头盯人（外部控制面 / 测试用），2.6 秒自动落
        confirm: () => { confirmUntil = performance.now() + 2600; earTwitch = 8; },
        // B8 情绪：给测试与演示用——点火某个情绪，或读当前量
        mood: (kind) => {
          const n = performance.now();
          if (kind === 'purr') purrUntil = n + 6000;
          if (kind === 'blush') blushUntil = n + 3500;
          if (kind === 'grumpy') grumpyUntil = n + 2600;
          if (kind === 'doze') lastActivity = n - 41000;
          if (kind === 'touch') noteTouch(n);
          return { purr: purrAmt, doze: dozeAmt, grumpy: grumpyAmt, blush: blushAmt, touches: petTouches };
        }
      };
    }

    // 生命周期钩子（渲染循环由 Scheduler 接管，这里无需额外动作）
    pause() { /* 调度器已停帧；状态保留 */ }
    resume() { /* 调度器恢复 */ }

    async destroy() {
      this._destroyed = true;
      this.update = null;
      this.handleEvent = null;
      this.onSettingsChanged = null;
      if (this._slots) for (const t of Object.values(this._slots)) { try { clearTimeout(t); } catch (_) { /* ignore */ } }
      this._slots = null;
      for (const t of this._timers) { try { clearTimeout(t); } catch (_) { /* ignore */ } }
      this._timers.clear();
      for (const fn of this._cleanup) { try { fn(); } catch (_) { /* ignore */ } }
      this._cleanup = [];
      try { delete window.__catPose; } catch (_) { window.__catPose = undefined; }
    }
  }

  window.MRRAdapters = window.MRRAdapters || {};
  window.MRRAdapters.cat = CatAdapter;
})(window);
