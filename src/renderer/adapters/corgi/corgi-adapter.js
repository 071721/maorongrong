/* 毛茸茸 v0.3 — 柯基 Adapter（第二宠物，用于验证 Runtime 通用性）
   与猫咪完全不同的身体结构：立耳、圆瞳、短尾摇摆、白色胸口与白爪、
   没有舔毛动作。只依赖平台能力：标准事件、KeyboardProps、生命周期。
   动作集（manifest 声明）：idle / typing / blink / sleep / happy。 */
(function (window) {
  const { KeyboardProps, toCode, pawFor, shade } = window.MRRKeyboardProps;
  const TYPE = window.MRREvents.TYPE;
  const PRIORITY = window.MRREvents.PRIORITY;
  const $ = (id) => document.getElementById(id);

  const CORGI_ANIMATIONS = {
    idle:     { priority: PRIORITY.idle,        loop: true,  interruptible: true },
    typing:   { priority: PRIORITY.keyboard,    loop: true,  interruptible: true },
    petting:  { priority: PRIORITY.interaction, loop: true,  interruptible: true },
    sleeping: { priority: PRIORITY.sleep,       loop: true,  interruptible: true }
  };

  class CorgiAdapter {
    static id = 'corgi';
    static containerId = 'pet-corgi';
    constructor() {
      this.id = 'corgi';
      this.animations = CORGI_ANIMATIONS;
      this._cleanup = [];
      this._timers = new Set();
      this._slots = null;
      this._destroyed = false;
    }

    async initialize({ host, behaviors }) {
      // v0.5.1 第三批：行为节奏来自宠物包 behaviors/*.json，缺省回落内置默认值
      const BH = window.MRRBehavior;
      const B = BH ? BH.normalize(behaviors) : {
        blink: { everyMs: [2000, 5200], durationMs: 120 },
        idle: { everyMs: [3200, 8000] },
        typing: { lookMs: 1400, autoReleaseMs: 2000 },
        sleep: { afterMs: 300000 }
      };
      const pick = (r) => (BH ? BH.pick(r) : Math.round(r[0] + Math.random() * Math.max(0, r[1] - r[0])));
      const body = document.body;
      const typedEl = $('typed');
      const badgeEl = $('badge');
      const settings = host.settings;

      const T = { sleep: null, blink: null, idle: null, wake: null, happyOff: null, typed: null };
      this._slots = T;
      const later = (fn, ms) => {
        const t = setTimeout(() => { this._timers.delete(t); fn(); }, ms);
        this._timers.add(t);
        return t;
      };

      // ================= 画布（与猫同一块 380×500 viewBox） =================
      let VS = window.innerWidth / 380;
      const svgEl = document.querySelector('#pet-corgi svg');
      const BASE_H = 500;
      let VB_TOP = 0;
      function layoutCanvas() {
        const h = Math.max(BASE_H, Math.round(window.innerHeight / VS));
        VB_TOP = BASE_H - h;
        svgEl.setAttribute('viewBox', `0 ${VB_TOP} 380 ${h}`);
      }
      const onResize = () => { VS = window.innerWidth / 380; layoutCanvas(); GEAR.cy = 15 + VB_TOP; };
      window.addEventListener('resize', onResize);
      this._cleanup.push(() => window.removeEventListener('resize', onResize));

      // ================= 道具层（共享同一套键位几何） =================
      const kp = new KeyboardProps($('cg-keyboard'), $('cg-mouse'), settings);
      const keyMap = kp.keyMap;
      const mouseG = kp.mouseG;
      kp.build();

      // ================= 骨骼 =================
      // v0.3.4：前腿是「肩 → 前爪」一整条形（见 legD），不是腿管子 + 单独一只爪子。
      // 柯基是短腿：肩点压在身体下缘里，露在外面的只有很短一截；腿基本竖直（肩在爪正上方），
      // 左右落点/肩点略不对称，避免机械感。爪子落在键盘后沿上。
      const REST_BODY = { L: { x: 286, y: 590 }, R: { x: 394, y: 590 } };
      const SHOULDER = { L: { x: 286, y: 538 }, R: { x: 394, y: 538 } };
      const TORSO_PIVOT = { x: 340, y: 540 };
      // 腿的横截面（局部坐标）：肩部略宽、脚踝收一点、爪垫只比脚踝宽一点点——
      // 上宽下窄的「倒三角」会看成肌肉，所以整条腿基本等宽、只轻微收窄
      const LEG = { top: 46, ankle: 46, paw: 52, pawH: 26 };
      const SOCK = 16;               // 白袜从「爪心往上 18」开始，永远只盖住爪子上面一小截
      // v0.3.5：头整体下压 40 个单位（原 30，再往下 10），压进身体顶部——
      // 柯基没有脖子，头太高会像叠罗汉。
      // v0.3.6c：按参考图再往下压 15（共 55），头和身体的衔接更紧。
      const HEAD_DROP = 55;
      const HEAD_CENTER = { x: 340, y: 202 + HEAD_DROP };
      const EYE = { L: { cx: 272, cy: 204 }, R: { cx: 408, cy: 204 }, r: 13 };
      const mouseVisible = () => !!settings.showMouse && !settings.privacy;
      const mouseSide = () => settings.mouseLeft ? 'L' : 'R';
      const toLocalX = (v) => v / 0.55;      // viewBox -> 内部坐标（scale 0.55）
      const toLocalY = (v) => v / 0.55;

      let held = { L: new Set(), R: new Set() };
      let pawTarget = { L: { ...REST_BODY.L }, R: { ...REST_BODY.R } };
      let pawNow = { L: { ...REST_BODY.L }, R: { ...REST_BODY.R } };
      let lean = 0;
      let cursorInfo = { x: 0, y: 0, sw: 1920, sh: 1080 };
      let mouseLocal = { x: 190, y: 240 };
      let mouseActiveUntil = 0;
      let dragging = false;
      let interactive = false;
      let lastActivity = performance.now();
      let lookPoint = { x: 208, y: 400 }, lookUntil = 0;
      let blink = 0, blinkUntil = 0, sleepAmt = 0;
      let petAmt = 0, petSide = 0;
      let headHoverSince = 0, headSeenAt = 0, headV = null;
      let earTwitch = 0, tailWag = 0, tailWagPhase = 0, headTiltTarget = 0, headTilt = 0;
      let headYaw = 0, headYawTarget = 0;
      let SLEEP_MS = B.sleep.afterMs;

      // ================= 狗狗共通行为（甩毛 + 吐舌形态） =================
      // v0.4：共通逻辑在 MRRDogCommon（状态机/触发/打断/恢复），
      // 这里只注入柯基的品种参数和部件引用，每帧取增量叠到骨骼上。
      const dogBehavior = window.MRRDogCommon.create({
        shake: {
          bodyDeg: 5.2,     // 柯基身体长：摆幅要能看出「抖水」的劲
          bodyDx: 8,
          headDeg: 3.4, headLag: 0.55,
          earDeg: 10, earLag: 0.95,   // 立耳软，甩得最欢
          tailDeg: 9                     // 尾巴反相位
        },
        onTrigger: () => { earTwitch = 10; }   // 甩毛起手耳朵抖一下
      });
      this._dogBehavior = dogBehavior;
      this._cleanup.push(() => dogBehavior.destroy());

      // 身体（含前腿）整体的倾斜角：歪头、睡觉松下来时都走这一个角度
      function torsoTheta() { return lean * 0.05 - sleepAmt * 1.8; }
      function torsoPoint(p) {
        const x0 = p.x - TORSO_PIVOT.x, y0 = p.y - TORSO_PIVOT.y;
        const r = torsoTheta() * Math.PI / 180, c = Math.cos(r), s = Math.sin(r);
        return { x: x0 * c - y0 * s + TORSO_PIVOT.x + lean, y: x0 * s + y0 * c + TORSO_PIVOT.y };
      }
      // 反向：屏幕坐标 -> 身体局部坐标（前腿画在 #cg-torso 里，爪子要落到真的键位上）
      function toTorsoPoint(p) {
        const x = p.x - lean, y = p.y;
        const x0 = x - TORSO_PIVOT.x, y0 = y - TORSO_PIVOT.y;
        const r = -torsoTheta() * Math.PI / 180, c = Math.cos(r), s = Math.sin(r);
        return { x: x0 * c - y0 * s + TORSO_PIVOT.x, y: x0 * s + y0 * c + TORSO_PIVOT.y };
      }
      function restOf(side) {
        return torsoPoint(REST_BODY[side]);
      }
      function updatePawTargets() {
        for (const side of ['L', 'R']) {
          const codes = [...held[side]];
          let target = restOf(side);
          if (codes.length) {
            const k = keyMap.get(codes[codes.length - 1]);
            if (k) {
              // 柯基腿短：按键时只让爪子在肩下小范围移动，不把整条腿拉成猫式斜前肢。
              // 键帽照常高亮，视觉上仍是「在敲那个键」。
              const sh = SHOULDER[side];
              target = {
                x: Math.max(sh.x - 48, Math.min(sh.x + 48, toLocalX(k.x))),
                y: Math.max(sh.y + 34, Math.min(sh.y + 62, toLocalY(k.y - 11)))
              };
            }
          }
          pawTarget[side] = target;
        }
      }

      function pressCode(code) {
        const k = keyMap.get(code);
        if (!k) return;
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
        lookPoint = { x: k.x, y: k.y };
        lookUntil = performance.now() + B.typing.lookMs;
        lastActivity = performance.now();
        const dxi = k.x - kp.KB.cx;
        const ti = Math.min(1, Math.abs(dxi) / (kp.KB.frontW * 0.46));
        headYawTarget = Math.sign(dxi) * Math.pow(ti, 0.62);
        wakeUp();
        scheduleSleep();
        showTyped(k);
        if (!settings.holdKey) {
          later(() => {
            if (k.down) { held.L.delete(code); held.R.delete(code); updatePawTargets(); }
          }, 2000);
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
        if (!typedEl || !settings.showTypedLetter) return;
        const label = k.label || window.MRRKeyboardProps.KEY_TEXT[k.code] || '';
        if (!label) return;
        typedEl.textContent = label;
        typedEl.classList.add('on');
        clearTimeout(typedTimer);
        typedTimer = setTimeout(() => typedEl.classList.remove('on'), 700);
      }

      // ================= 前腿（肩→爪一整条轮廓） =================
      // 在「腿坐标系」里画：x 以腿中线为 0，y 从肩部 0 到爪子中心 len。
      // 整条腿是一个轻微收窄的短柱，末端自己收成圆爪垫——不是「柱子 + 一只椭圆手」，
      // 也不能上宽下窄做成倒三角（那会看成鼓起的肱二头肌）。
      function legD(len) {
        const y0 = -16;                       // 起点埋进身体里，不露出上沿
        const ht = LEG.top / 2, ha = LEG.ankle / 2, hp = LEG.paw / 2;
        const yA = len - LEG.pawH * 0.66;     // 脚踝：从这里开始圆成爪垫
        const yB = len + LEG.pawH * 0.5;      // 爪底
        const yW = yA + (yB - yA) * 0.55;     // 爪垫最宽处
        const f = (v) => v.toFixed(1);
        return `M ${-ht} ${y0}`
          + ` C ${-ht} ${f(y0 + (yA - y0) * 0.55)} ${-ha} ${f(yA - (yA - y0) * 0.45)} ${-ha} ${f(yA)}`
          + ` C ${f(-ha - 1)} ${f(yA + (yB - yA) * 0.2)} ${-hp} ${f(yA + (yB - yA) * 0.3)} ${-hp} ${f(yW)}`
          + ` C ${-hp} ${f(yB - 1)} ${f(-hp * 0.56)} ${f(yB + 1)} 0 ${f(yB + 1)}`
          + ` C ${f(hp * 0.56)} ${f(yB + 1)} ${hp} ${f(yB - 1)} ${hp} ${f(yW)}`
          + ` C ${hp} ${f(yA + (yB - yA) * 0.3)} ${f(ha + 1)} ${f(yA + (yB - yA) * 0.2)} ${ha} ${f(yA)}`
          + ` C ${ha} ${f(yA - (yA - y0) * 0.45)} ${ht} ${f(y0 + (yA - y0) * 0.55)} ${ht} ${y0}`
          + ` Q 0 ${y0 - 14} ${-ht} ${y0} Z`;
      }

      // 白袜起点跟着腿长走：腿伸到哪，袜子都只包住爪子上面一小截，
      // 不会因为腿变长就把整条腿刷白（那会看成一只白手套）
      function setSock(id, len) {
        const g = document.getElementById(id);
        if (!g || g.children.length < 4) return;
        const y0 = -16, yB = len + LEG.pawH * 0.5 + 1;
        const o = Math.min(0.9, Math.max(0.08, ((len - SOCK) - y0) / (yB - y0)));
        const st = g.children;
        st[1].setAttribute('offset', o.toFixed(3));
        st[2].setAttribute('offset', (o + 0.012).toFixed(3));
        st[3].setAttribute('offset', (o + 0.028).toFixed(3));
      }

      function drawArm(side) {
        const p = toTorsoPoint(pawNow[side]);
        const s = SHOULDER[side];
        const dx = p.x - s.x, dy = p.y - s.y;
        const len = Math.max(46, Math.hypot(dx, dy));
        const deg = Math.atan2(-dx, dy) * 180 / Math.PI;   // 0 = 垂直向下
        const rig = $('cg-arm' + side);
        if (rig) {
          rig.setAttribute('transform',
            `translate(${s.x.toFixed(1)} ${s.y.toFixed(1)}) rotate(${deg.toFixed(2)})`);
        }
        const el = $('cg-arm' + side + '-body');
        if (el) el.setAttribute('d', legD(len));
        setSock('cg-legFade' + side, len);
        // 脚趾线跟着爪垫走（同一条腿坐标系，所以不用再纠正角度）
        const paw = $('cg-paw' + side);
        if (paw) paw.setAttribute('transform', `translate(0 ${len.toFixed(1)})`);
      }

      // ================= 每帧更新 =================
      this.update = (dt, now) => {
        if (this._destroyed) return;
        const k = 1 - Math.pow(0.001, dt / 1000);
        const sleeping = body.classList.contains('sleeping');
        const happy = body.classList.contains('petting');

        // 呼吸：竖着的身体轻微起伏
        const breath = sleeping ? 0 : Math.sin(now / 1500) * 1.2;

        // 睡着：头往一侧歪下去、整体松下来
        sleepAmt += ((sleeping ? 1 : 0) - sleepAmt) * (1 - Math.pow(0.05, dt / 1000));

        // 摸头 = 开心：耳朵立起、短尾快速摇摆、吐舌头
        petAmt += ((happy ? 1 : 0) - petAmt) * (1 - Math.pow(0.008, dt / 1000));
        if (happy) lastActivity = now;
        if (happy || petAmt > 0.05) tailWagPhase += dt / 1000 * 26;

        // 鼠标：身子朝那侧歪一点
        let leanT = 0;
        const mouseBusy = mouseVisible() && now < mouseActiveUntil;
        if (mouseBusy) {
          const mp = kp.mousePos();
          const restX = REST_BODY[mouseSide()].x * 0.55;
          leanT = Math.max(-18, Math.min(18, (mp.x - restX) * 0.32));
        }
        lean += (leanT - lean) * (1 - Math.pow(0.03, dt / 1000));

        // 头：打字看键，被摸朝手的方向偎，平时微微歪
        let tiltTarget = headTiltTarget;
        if (petAmt > 0.01) tiltTarget += Math.sin(now / 260) * 3 * petAmt + petSide * 6 * petAmt;
        headTilt += (tiltTarget - headTilt) * (1 - Math.pow(0.02, dt / 1000));
        const typingLook = now < lookUntil || held.L.size > 0 || held.R.size > 0;
        if (!typingLook) headYawTarget = 0;
        headYaw += (headYawTarget - headYaw) * (1 - Math.pow(0.006, dt / 1000));

        // 共通行为增量：甩毛（睡眠/打字/开心会被打断或禁止）+ 吐舌形态
        const shake = dogBehavior.update(dt, now,
          { sleeping, typing: typingLook, happy, petAmt });

        updatePawTargets();

        // 身体 + 头变换（甩毛增量叠加在歪头/睡觉姿态之上）
        const px = TORSO_PIVOT.x, py = TORSO_PIVOT.y;
        const theta = torsoTheta() + shake.bodyRot;
        const torsoT = `translate(${(lean + shake.bodyDx).toFixed(2)} 0) translate(${px} ${py}) `
          + `rotate(${theta.toFixed(2)}) translate(${-px} ${-py})`;
        $('cg-torso').setAttribute('transform', torsoT);
        // 呼吸起伏加在身体上（头不受影响）
        $('cg-bodyg').setAttribute('transform',
          `translate(${px} 540) scale(1 ${(1 + breath * 0.004).toFixed(4)}) translate(${-px} -540)`);

        const dyH = Math.abs(headYaw) * 3 + sleepAmt * 16 + petAmt * 2 + HEAD_DROP;
        const dxH = headYaw * 14 + petAmt * (petSide * 4) + shake.headDx;
        const rot = (headTilt + headYaw * 12 - sleepAmt * 14 + shake.headRot).toFixed(2);
        const cx = HEAD_CENTER.x, cy = HEAD_CENTER.y;
        const headT = `translate(${dxH.toFixed(2)} ${(dyH + breath * 0.4).toFixed(2)}) `
          + `translate(${cx} ${cy}) rotate(${rot}) translate(${-cx} ${-cy})`;
        $('cg-head').setAttribute('transform', headT);

        // 耳朵：平时抖一抖，开心立起（往外张开一点），睡觉耷拉；甩毛时滞后摆动
        const perk = petAmt * 6;
        $('cg-earL').setAttribute('transform',
          `rotate(${(-earTwitch - headYaw * 4 - perk + sleepAmt * 14 + shake.earL).toFixed(2)} 262 180)`);
        $('cg-earR').setAttribute('transform',
          `rotate(${(earTwitch - headYaw * 4 + perk - sleepAmt * 14 - shake.earR).toFixed(2)} 418 180)`);

        // 眼睛：眨眼 / 睡觉闭眼 / 开心眯眼；瞳孔跟随
        const blinking = now < blinkUntil;
        const targetBlink = Math.max(sleeping ? 1 : 0, blinking ? 1 : 0, Math.min(1, petAmt * 0.8));
        blink += (targetBlink - blink) * (1 - Math.pow(0.0001, dt / 400));
        // 瞳孔跟随：打字看键，没打字跟鼠标
        let pupilTX = 0, pupilTY = 0;
        if (!sleeping) {
          const look = typingLook ? lookPoint : mouseLocal;
          const tx = toLocalX(look.x), ty = toLocalY(look.y);
          const dx = tx - HEAD_CENTER.x, dy = ty - HEAD_CENTER.y;
          const dist = Math.hypot(dx, dy) || 1;
          const mag = Math.min(7, dist * 0.045);
          pupilTX = (dx / dist) * mag;
          pupilTY = (dy / dist) * Math.min(5, mag);
        }
        for (const side of ['L', 'R']) {
          const e = EYE[side];
          const g = $('cg-eye' + side);
          g.setAttribute('transform',
            `translate(${pupilTX.toFixed(2)} ${pupilTY.toFixed(2)}) `
            + `translate(${e.cx} ${e.cy}) scale(1 ${(1 - blink * 0.92).toFixed(3)}) translate(${-e.cx} ${-e.cy})`);
          const gl = $('cg-glint' + side);
          if (gl) gl.setAttribute('opacity', blink > 0.5 ? '0' : '1');
        }

        // 前腿
        for (const side of ['L', 'R']) {
          pawNow[side].x += (pawTarget[side].x - pawNow[side].x) * k;
          pawNow[side].y += (pawTarget[side].y - pawNow[side].y) * k;
          drawArm(side);
        }

        // 短尾摇摆：平时偶尔摆一下，开心时快摆（尾巴短，摆幅也收小，
        // 否则一小截尾巴甩 20 度会看着像在抽动）
        const wag = happy || petAmt > 0.05
          ? Math.sin(tailWagPhase) * 9 * Math.min(1, petAmt * 1.4)
          : tailWag;
        tailWag *= Math.pow(0.25, dt / 1000);
        // v0.3.6d：尾巴改长上翘后，摇尾轴心跟着挪到新尾根；甩毛时反相位叠加
        $('cg-tail').setAttribute('transform',
          `rotate(${(wag + shake.tailRot).toFixed(2)} 452 524)`);

        // 舌头：形态由共通层给（开心伸出+喘动；睡觉强制收回）——伸出跟头一起动
        const tongue = $('cg-tongue');
        if (tongue) {
          const tOut = shake.tongueOut;
          tongue.setAttribute('opacity', (tOut * 0.9).toFixed(3));
          tongue.setAttribute('transform',
            `translate(340 ${(268 + tOut * 2 + shake.tongueBob).toFixed(1)}) scale(1 ${(0.35 + tOut * 0.65).toFixed(3)})`);
        }

        // 鼠标道具跟漂
        if (mouseBusy) {
          const nx = Math.max(-1, Math.min(1, (cursorInfo.x - cursorInfo.sw / 2) / (cursorInfo.sw * 0.36)));
          const ny = Math.max(-1, Math.min(1, (cursorInfo.y - cursorInfo.sh / 2) / (cursorInfo.sh * 0.36)));
          kp.mouseDrift.x = nx * 8;
          kp.mouseDrift.y = ny * 6;
        }
        kp.setMouseDrift(kp.mouseDrift.x, kp.mouseDrift.y);
      };

      // ================= 状态机 =================
      function goSleep() {
        if (settings.lock) return;
        pressPetOff();
        body.classList.add('sleeping');
        headTiltTarget = 2;
      }
      function scheduleSleep() {
        clearTimeout(T.sleep);
        if (SLEEP_MS <= 0) return;
        T.sleep = setTimeout(goSleep, SLEEP_MS);
      }
      function wakeUp() {
        const was = body.classList.contains('sleeping');
        body.classList.remove('sleeping');
        if (was) {
          earTwitch = 14;
          headTiltTarget = 0;
        }
        scheduleSleep();
      }
      function doBlink() {
        blinkUntil = performance.now() + B.blink.durationMs;
        scheduleBlink();
      }
      function scheduleBlink() {
        clearTimeout(T.blink);
        T.blink = setTimeout(() => {
          if (!body.classList.contains('sleeping')) doBlink();
          else scheduleBlink();
        }, pick(B.blink.everyMs));
      }
      function idle() {
        if (!body.classList.contains('sleeping') && !body.classList.contains('petting')) {
          headTiltTarget = (Math.random() - 0.5) * 10;
          earTwitch = 9 + Math.random() * 8;
          tailWag = (Math.random() - 0.5) * 14;
          later(() => { headTiltTarget = 0; }, 800 + Math.random() * 600);
        }
        clearTimeout(T.idle);
        T.idle = setTimeout(idle, pick(B.idle.everyMs));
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
            if (body.classList.contains('sleeping')) wakeUp();
            earTwitch = 15;
            lastActivity = performance.now();
            break;
          }
          case TYPE.MOUSE_MOVED:
            onMouseMove(p);
            break;
        }
      };

      // ================= 命中 / 互动 =================
      // 命中区沿用「头 + 身体」两个椭圆；v0.3.3 换身体后按新的轮廓重新贴合
      const HEAD = { cx: 187, cy: 141, rx: 88, ry: 59 };
      const BODY_HIT = { cx: 187, cy: 252, rx: 92, ry: 76 };
      const GEAR = { cx: 366, cy: 15, r: 11 };
      layoutCanvas();
      GEAR.cy = 15 + VB_TOP;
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
      const vx = (px) => px / VS;
      const vy = (py) => py / VS + VB_TOP;
      let pressPet = false;
      const syncPet = () => body.classList.toggle('petting', pressPet || hoverPet);
      var hoverPet = false;
      function pressPetOff() { pressPet = false; hoverPet = false; headHoverSince = 0; syncPet(); }

      function onMouseMove(p) {
        if (!p || p.x == null) return;
        const v = { x: vx(p.x), y: vy(p.y) };
        if (p.sw && p.sh) cursorInfo = { x: p.sx, y: p.sy, sw: p.sw, sh: p.sh };
        if (Math.hypot(v.x - mouseLocal.x, v.y - mouseLocal.y) > 3) {
          mouseLocal = v;
          lastActivity = performance.now();
          if (body.classList.contains('sleeping')) wakeUp();
          if (!held.L.size && !held.R.size && !dragging) mouseActiveUntil = performance.now() + 1500;
        }
        if (settings.lock) {
          // 第三批第 12 条：锁定穿透时仍能摸头（只更新 headV，不改 interactive）
          if (settings.lockPet) {
            if (inHeadOnly(v.x, v.y)) { headV = v; headSeenAt = performance.now(); }
            else headV = null;
          }
          return;
        }
        if (inHeadOnly(v.x, v.y)) { headV = v; headSeenAt = performance.now(); }
        // 摸头：悬停约半秒开始开心摇尾巴
        const headInNow = headV && inHeadOnly(headV.x, headV.y) && (performance.now() - headSeenAt < 450);
        if (headInNow) {
          if (!headHoverSince) headHoverSince = performance.now();
          petSide = headV.x < HEAD.cx ? -1 : 1;
          if (!hoverPet && !pressPet && !dragging && !body.classList.contains('sleeping')
              && performance.now() - headHoverSince > 550) {
            hoverPet = true; syncPet(); scheduleSleep();
          }
        } else if (headHoverSince) {
          headHoverSince = 0;
          if (hoverPet) { hoverPet = false; syncPet(); scheduleSleep(); }
        }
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
          wakeUp(); pressPet = true; syncPet(); earTwitch = 14; scheduleSleep();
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
      function applySettings() {
        body.classList.toggle('green', !!settings.green);
        kp.keyboard.classList.toggle('hide', !settings.showKeyboard || !!settings.privacy);
        if (mouseG) mouseG.classList.toggle('hide', !settings.showMouse || !!settings.privacy);
        if (badgeEl) badgeEl.classList.toggle('on', !!settings.privacy && !!settings.privacyBadge);
        SLEEP_MS = Number(settings.sleepMin) > 0 ? Number(settings.sleepMin) * 60000 : 0;
        if (SLEEP_MS > 0) scheduleSleep(); else clearTimeout(T.sleep);
        if (settings.lock && interactive) { interactive = false; host.api.setInteractive(false); }
      }
      this.onSettingsChanged = () => {
        if (kp.needsRebuild(this._prevSettings || {})) { kp.alignSide(); kp.build(); updatePawTargets(); }
        this._prevSettings = { ...settings };
        applySettings();
      };

      applySettings();
      scheduleSleep(); scheduleBlink(); T.idle = setTimeout(idle, 3000);

      // 离屏验证钩子
      window.__corgiPose = {
        sleep: goSleep, wake: wakeUp,
        happy: (on) => { hoverPet = !!on; syncPet(); },
        shake: () => dogBehavior.trigger(performance.now()),   // 手动触发一次甩毛（验证/预览用）
        shakeState: () => dogBehavior.state,
        state: () => ({ idleMs: performance.now() - lastActivity })
      };
    }

    pause() { /* 调度器已停帧 */ }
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
      try { delete window.__corgiPose; } catch (_) { window.__corgiPose = undefined; }
    }
  }

  window.MRRAdapters = window.MRRAdapters || {};
  window.MRRAdapters.corgi = CorgiAdapter;
})(window);
