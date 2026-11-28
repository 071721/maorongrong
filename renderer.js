(() => {
  const body = document.body;
  const errBox = document.getElementById('err');
  const keyboard = document.getElementById('keyboard');
  const mouseG = document.getElementById('mouse');
  const root = document.documentElement;
  const typedEl = document.getElementById('typed');
  const badgeEl = document.getElementById('badge');

  const CAT_SCALE = 0.55;                       // index.html 里 cat-root 的缩放
  let catScale = CAT_SCALE;                     // 缅因猫会整体放大一圈
  let catOffX = 0, catOffY = 0;                 // 放大时为了不偏移中心做的补偿
  const toCatX = (v) => (v - catOffX) / catScale;
  const toCatY = (v) => (v - catOffY) / catScale;
  const $ = (id) => document.getElementById(id);
  // 窗口尺寸变了（大小设置），窗口像素 -> viewBox 单位
  let VS = window.innerWidth / 380;
  // 画布宽度固定 380；高度可能比 500 高（缅因猫的耳朵要多留一截），
  // 高出来的部分算在画布顶部，所以 viewBox 的 y 从 -VB_TOP 开始，猫的坐标一律不用动
  const svgEl = document.querySelector('#stage svg');
  const BASE_H = 500;
  let VB_TOP = 0;
  function layoutCanvas() {
    const h = Math.max(BASE_H, Math.round(window.innerHeight / VS));
    VB_TOP = BASE_H - h;                       // 0 或负数
    svgEl.setAttribute('viewBox', `0 ${VB_TOP} 380 ${h}`);
  }
  window.addEventListener('resize', () => {
    VS = window.innerWidth / 380;
    layoutCanvas();
    GEAR.cy = 15 + VB_TOP;
  });

  // ================= 设置（主进程同步过来） =================
  const settings = {
    fur: '#1c1c1c', iris: '#c9d97d', irisR: '#c9d97d', oddEyes: false, furName: '黑猫',
    pattern: 'solid', fur2: '', fur3: '', earColor: '', earInner: '#d8a3ae',
    tailColor: '', pawColor: '', pupilColor: '', pupilColorR: '', furCustoms: [],
    armEdge: 1,             // 手臂描边强度，纯色毛可压低
    armEdgeColor: '',       // 手臂描边颜色（空=白色淡边；预设按品种注入棕/灰黑等）
    glintShow: true, glintX: -100, glintY: -45, glintSize: 100,
    opacity: 100, scale: 'normal', catSize: 100, sleepMin: 5, whiteEdge: true,
    showKeyboard: true, showMouse: true, mouseLeft: true,
    highlight: true, holdKey: true, eyeFollow: true, gameFollow: false,
    showLetters: false, showMuzzle: true,
    kbColor: '#33363a', kbHiColor: '#f2a851',
    mouseColor: '#f4f0e1', mouseHiColor: '#f0a35a',
    lock: false, green: false, privacy: false,
    showTypedLetter: true, privacyBadge: true,
    lightweight: false
  };

  // ================= 键盘布局 =================
  const ROWS = [
    [['Backquote',1,'`'],['Digit1',1,'1'],['Digit2',1,'2'],['Digit3',1,'3'],['Digit4',1,'4'],['Digit5',1,'5'],['Digit6',1,'6'],['Digit7',1,'7'],['Digit8',1,'8'],['Digit9',1,'9'],['Digit0',1,'0'],['Minus',1,'-'],['Equal',1,'='],['Backspace',2,'']],
    [['Tab',1.5,''],['KeyQ',1,'Q'],['KeyW',1,'W'],['KeyE',1,'E'],['KeyR',1,'R'],['KeyT',1,'T'],['KeyY',1,'Y'],['KeyU',1,'U'],['KeyI',1,'I'],['KeyO',1,'O'],['KeyP',1,'P'],['BracketLeft',1,'['],['BracketRight',1,']'],['Backslash',1.5,'\\']],
    [['CapsLock',1.75,''],['KeyA',1,'A'],['KeyS',1,'S'],['KeyD',1,'D'],['KeyF',1,'F'],['KeyG',1,'G'],['KeyH',1,'H'],['KeyJ',1,'J'],['KeyK',1,'K'],['KeyL',1,'L'],['Semicolon',1,';'],['Quote',1,"'"],['Enter',2.25,'']],
    [['ShiftLeft',2.25,''],['KeyZ',1,'Z'],['KeyX',1,'X'],['KeyC',1,'C'],['KeyV',1,'V'],['KeyB',1,'B'],['KeyN',1,'N'],['KeyM',1,'M'],['Comma',1,','],['Period',1,'.'],['Slash',1,'/'],['ShiftRight',2.75,'']],
    [['ControlLeft',1.25,''],['AltLeft',1.25,''],['MetaLeft',1.25,''],['Space',7.5,''],['MetaRight',1.25,''],['AltRight',1.25,''],['ControlRight',1.25,'']]
  ];
  // 键盘是给小猫用的：小猫坐在远端，键帽上的字母数字朝它（对我们来说是倒的），
  // 空格那一排贴着它，数字那排在我们这一侧。
  // 靠猫那一侧是"远端"——外壳后沿被键挡住，几乎看不到黑框；近端黑框厚，再往下还有一道侧壁。
  const KB = {
    cx: 214,          // 键盘中线（viewBox x）
    backY: 318,       // 键区后沿 y：正好贴着小猫前爪的底端
    depth: 70,        // 键区后沿 -> 前沿的屏幕高度
    frontW: 232,      // 键区前沿宽度（后沿 = frontW * dFront/dBack）
    dFront: 1.0,
    dBack: 1.30,      // 后沿离视点更远 => 更小
    localW: 330,      // 局部宽度（15 单位 × 22）
    unit: 22,
    gapX: 1.1,        // 键缝（局部单位）
    gapZ: 0.014,      // 排缝（深度比例）：只留一条细缝，键帽之间别空那么多
    bFar: 2.5,        // 后沿黑框：只留一条描边（被键挡住）
    bNear: 11,        // 前沿黑框
    frontT: 1.07      // 底盘前沿
  };
  // 键位整体转 180°：字母数字那排落到我们这一侧、空格那排贴着猫，
  // 键帽上的字也是从猫那边看的正方向。
  const FLIP = true;
  const uAt = (t) => KB.dFront / (KB.dFront + (KB.dBack - KB.dFront) * (1 - t));
  const U0 = uAt(0), U1 = uAt(1);
  const keyMap = new Map();
  const ACCENT = new Set(['Enter', 'Backquote', 'ShiftLeft', 'ShiftRight']);
  const NS = 'http://www.w3.org/2000/svg';

  // 局部平面 (lx, t) -> 屏幕：t=0 后沿 / t=1 前沿；u 越小离视点越远
  function project(lx, t) {
    const u = uAt(t);
    return {
      x: KB.cx + (lx / KB.localW - 0.5) * KB.frontW * (u / U1),
      y: KB.backY + KB.depth * (u - U0) / (U1 - U0),
      u
    };
  }

  function polyPoints(pts) {
    return pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  }
  function makePoly(pts, fill, cls) {
    const el = document.createElementNS(NS, 'polygon');
    el.setAttribute('points', polyPoints(pts));
    el.setAttribute('fill', fill);
    if (cls) el.setAttribute('class', cls);
    return el;
  }
  // 毛色本身的亮度（浅色毛要压暗才看得出"在身体前面"，深色毛要提亮）
  function furLum(hex) {
    const m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
    if (!m) return 0.2;
    const n = parseInt(m[1], 16);
    return (((n >> 16) & 255) * 0.299 + ((n >> 8) & 255) * 0.587 + (n & 255) * 0.114) / 255;
  }

  // 颜色提亮/压暗
  function shade(hex, k) {
    const m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
    if (!m) return hex;
    const n = parseInt(m[1], 16);
    const f = (v) => Math.max(0, Math.min(255, Math.round(v * k)));
    return '#' + [f((n >> 16) & 255), f((n >> 8) & 255), f(n & 255)]
      .map((v) => v.toString(16).padStart(2, '0')).join('');
  }

  // 鼠标：贴着键盘左侧（或右侧）的空当，离小猫的前爪最近，爪子够得到、也不压键帽。
  // 真实鼠标动的时候，它只在这个小范围里挪一点，猫的身体会跟着歪过去。
  const MOUSE_R = { rx: 19, ry: 22 };
  const MOUSE_RANGE = { x: 8, y: 6 };
  const MOUSE_Y = 322;
  // 键盘在某个 y 高度处的左右边界（viewBox 坐标）——用来把鼠标挡在键帽外面
  function kbEdgeAt(y) {
    const u = U0 + (y - KB.backY) * (U1 - U0) / KB.depth;
    if (!(u > U0)) return null;
    const half = KB.frontW * (u / U1) / 2;
    return { l: KB.cx - half, r: KB.cx + half };
  }
  function mouseBase() {
    const e = kbEdgeAt(MOUSE_Y + MOUSE_R.ry)
      || { l: KB.cx - KB.frontW / 2, r: KB.cx + KB.frontW / 2 };
    return settings.mouseLeft
      ? { x: e.l - MOUSE_R.rx - 5, y: MOUSE_Y }
      : { x: e.r + MOUSE_R.rx + 5, y: MOUSE_Y };
  }
  let mouseDrift = { x: 0, y: 0 }, mouseDriftT = { x: 0, y: 0 };
  function mousePos() {
    const b = mouseBase();
    const p = { x: b.x + mouseDrift.x, y: b.y + mouseDrift.y };
    const e = kbEdgeAt(p.y + MOUSE_R.ry);
    if (e) {                                   // 漂到键盘边上就停住，不许盖住键帽
      if (settings.mouseLeft) p.x = Math.min(p.x, e.l - MOUSE_R.rx - 2);
      else p.x = Math.max(p.x, e.r + MOUSE_R.rx + 2);
    }
    return p;
  }
  // 爪子搭在鼠标上：稍微偏右上一点，别把整只鼠标盖住
  const mousePaw = (mp) => ({ x: mp.x + 3, y: mp.y - 12 });

  function buildProps() {
    keyboard.textContent = '';
    keyMap.clear();
    const plateFill = settings.kbColor;
    const bedFill = shade(plateFill, 0.7);      // 键缝里露出的底色（阴影）
    const capFill = '#f4f0e1';

    // ---- 底盘：后沿几乎贴着最后一排键（看不见黑框），前沿厚黑框 ----
    const plate = makePoly([
      project(-KB.bFar, -0.022), project(KB.localW + KB.bFar, -0.022),
      project(KB.localW + KB.bNear, KB.frontT), project(-KB.bNear, KB.frontT)
    ], plateFill);
    plate.setAttribute('stroke', plateFill);
    plate.setAttribute('stroke-width', '3.4');
    plate.setAttribute('stroke-linejoin', 'round');
    keyboard.appendChild(plate);

    // 前沿侧壁（键盘躺着，最近的那条边能看到外壳厚度）
    const fl = project(-KB.bNear + 3, KB.frontT), fr = project(KB.localW + KB.bNear - 3, KB.frontT);
    keyboard.appendChild(makePoly([
      { x: fl.x, y: fl.y }, { x: fr.x, y: fr.y },
      { x: fr.x - 2, y: fr.y + 7 }, { x: fl.x + 2, y: fl.y + 7 }
    ], shade(plateFill, 0.58)));

    // 键床（只在键缝里露出来）
    keyboard.appendChild(makePoly([
      project(0, 0), project(KB.localW, 0), project(KB.localW, 1), project(0, 1)
    ], bedFill));

    // ---- 键帽 ----
    ROWS.forEach((row, r) => {
      const tB0 = r / ROWS.length + KB.gapZ;
      const tF0 = (r + 1) / ROWS.length - KB.gapZ;
      let lx = 0;
      row.forEach(([code, w, label]) => {
        let x0 = lx + KB.gapX / 2, x1 = lx + w * KB.unit - KB.gapX / 2;
        lx += w * KB.unit;
        let tB = tB0, tF = tF0;
        // 转 180°：左右镜像 + 前后镜像
        if (FLIP) {
          const nx0 = KB.localW - x1, ntB = 1 - tF;
          x1 = KB.localW - x0; x0 = nx0;
          tF = 1 - tB; tB = ntB;
        }

        const pts = [project(x0, tB), project(x1, tB), project(x1, tF), project(x0, tF)];
        const g = document.createElementNS(NS, 'g');
        g.setAttribute('class', 'key');
        g.dataset.code = code;

        // 键帽侧面（下沿一圈厚度，远处的键薄一点）
        const sh = 0.9 + 1.5 * pts[2].u;
        const skirt = makePoly(pts.map((p) => ({ x: p.x, y: p.y + sh })), shade(capFill, 0.82));
        g.appendChild(skirt);

        const fill = ACCENT.has(code) ? settings.kbHiColor : capFill;
        const top = makePoly(pts, fill, 'top');
        top.setAttribute('stroke', 'rgba(120,112,92,.35)');
        top.setAttribute('stroke-width', '0.6');
        g.appendChild(top);

        const c = project((x0 + x1) / 2, (tB + tF) / 2);
        const kw = x1 - x0;
        if (label && settings.showLetters) {
          const tx = document.createElementNS(NS, 'text');
          tx.setAttribute('class', 'key-label');
          tx.setAttribute('x', '0'); tx.setAttribute('y', '0');
          tx.setAttribute('font-size', '7.2');
          tx.setAttribute('text-anchor', 'middle');
          tx.setAttribute('dominant-baseline', 'central');
          tx.setAttribute('fill', '#6b6455');
          tx.setAttribute('transform',
            `translate(${c.x.toFixed(2)} ${c.y.toFixed(2)}) scale(${c.u.toFixed(3)})`
            + (FLIP ? ' rotate(180)' : ''));
          tx.textContent = label;
          g.appendChild(tx);
        }
        keyboard.appendChild(g);

        keyMap.set(code, { code, label, x: c.x, y: c.y, el: g, rect: top, baseFill: fill, down: false });
      });
    });

    // ---- 鼠标：独立图层，位置由 mouseDrift 每帧给 ----
    if (mouseG) {
      mouseG.textContent = '';
      const mp = mouseBase();
      // 鼠标斜着放，滚轮和按键在前端（屏幕上靠下），爪子压在上半截
      const g = document.createElementNS(NS, 'g');
      g.setAttribute('transform', `rotate(-9 ${mp.x} ${mp.y})`);
      const mb = document.createElementNS(NS, 'ellipse');
      mb.setAttribute('cx', mp.x); mb.setAttribute('cy', mp.y);
      mb.setAttribute('rx', MOUSE_R.rx); mb.setAttribute('ry', MOUSE_R.ry);
      mb.setAttribute('fill', settings.mouseColor);
      mb.setAttribute('stroke', '#26282b'); mb.setAttribute('stroke-width', 1.7);
      g.appendChild(mb);
      // 前端按键分缝
      const split = document.createElementNS(NS, 'path');
      split.setAttribute('d',
        `M ${mp.x} ${mp.y + MOUSE_R.ry - 1} L ${mp.x} ${mp.y + MOUSE_R.ry * 0.04}`);
      split.setAttribute('stroke', '#26282b'); split.setAttribute('stroke-width', 1.2);
      split.setAttribute('fill', 'none');
      g.appendChild(split);
      // 滚轮
      const wheel = document.createElementNS(NS, 'rect');
      wheel.setAttribute('id', 'mouse-wheel');
      wheel.setAttribute('x', mp.x - 2);
      wheel.setAttribute('y', mp.y + MOUSE_R.ry * 0.3);
      wheel.setAttribute('width', 4); wheel.setAttribute('height', 7);
      wheel.setAttribute('rx', 2);
      wheel.setAttribute('fill', '#8d8880');
      wheel.setAttribute('stroke', '#26282b'); wheel.setAttribute('stroke-width', 1);
      g.appendChild(wheel);
      mouseG.appendChild(g);
    }
  }
  buildProps();

  const LABEL_TO_CODE = {
    '`':'Backquote','-':'Minus','=':'Equal','[':'BracketLeft',']':'BracketRight','\\':'Backslash',
    ';':'Semicolon',"'":'Quote',',':'Comma','.':'Period','/':'Slash',
    'backspace':'Backspace','tab':'Tab','caps lock':'CapsLock','enter':'Enter',
    'left shift':'ShiftLeft','right shift':'ShiftRight',
    'left control':'ControlLeft','right control':'ControlRight',
    'left alt':'AltLeft','right alt':'AltRight',
    'left meta':'MetaLeft','right meta':'MetaRight','space':'Space'
  };
  function toCode(name) {
    if (!name) return null;
    let k = String(name).toLowerCase();
    if (/^[a-z]$/.test(k)) return 'Key' + k.toUpperCase();
    if (/^[0-9]$/.test(k)) return 'Digit' + k;
    return LABEL_TO_CODE[k] || null;
  }
  const LEFT_HAND = new Set([
    'Backquote','Digit1','Digit2','Digit3','Digit4','Digit5','Tab',
    'KeyQ','KeyW','KeyE','KeyR','KeyT','CapsLock','KeyA','KeyS','KeyD','KeyF','KeyG',
    'ShiftLeft','KeyZ','KeyX','KeyC','KeyV','KeyB','ControlLeft','AltLeft','MetaLeft'
  ]);
  // 键盘转了 180°（猫是打字的那一头），左右手也跟着镜像：屏幕左边的键用左边的爪子
  const pawFor = (code) => (LEFT_HAND.has(code) ? (FLIP ? 'R' : 'L') : (FLIP ? 'L' : 'R'));
  const mouseSide = () => settings.mouseLeft ? 'L' : 'R';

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
      const mp = mousePaw(mousePos());
      return { x: toCatX(mp.x), y: toCatY(mp.y) };
    }
    // 平时两只爪子都收回身体两侧（不搭在鼠标上），并跟着身体侧转走
    return torsoPoint(REST_BODY[side]);
  }
  let wheelUntil = 0, wheelPhase = 0;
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
    // 抬起来的爪子压在胸前／脸上，黑对黑会糊成一片：这条腿整体提亮一档（像在身体前面），
    // 再加一圈很淡的轮廓光，才能看出是"抬起来的爪子在前面"。
    const pawEl = $('pad-' + side);   // 爪垫：单个椭圆盖住前肢线帽，爪子与下方凸起一体
    if (grooms) {
      // 前腿本身藏在胸口里（同色，看不出来），只有抬到嘴边的爪子提亮一档 + 一点轮廓光，
      // 这样既看得出"爪子抬起来了"，又不会在胸前拖出一条浅色长条。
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

  // 舔毛时抬起的那只前爪：抬到下颌前（其他时候返回 null）
  function groomLift(side) {
    if (groomAmt < 0.02 || side !== groomSide) return null;
    const p = torsoPoint(GROOM_PAW[side]);
    return { x: p.x, y: p.y - groomLick() * 2 };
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
    lookUntil = performance.now() + 1600;
    lastActivity = performance.now();
    // 中间那几列也要转得出来，所以用平方根增益而不是线性
    const dxi = k.x - KB.cx;
    const ti = Math.min(1, Math.abs(dxi) / (KB.frontW * 0.46));
    headYawTarget = Math.sign(dxi) * Math.pow(ti, 0.62);
    wakeUp();
    scheduleSleep();
    if (settings.showTypedLetter) showTyped(k);
    // 关掉"长按一直按着"时，2 秒后松爪（高亮仍然保留）
    if (!settings.holdKey) {
      setTimeout(() => {
        if (k.down) {
          held.L.delete(code); held.R.delete(code);
          updatePawTargets();
        }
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
  const KEY_TEXT = {
    Space: '空格', Enter: '⏎', Backspace: '⌫', Tab: 'Tab', CapsLock: '⇪',
    ShiftLeft: '⇧', ShiftRight: '⇧', ControlLeft: '⌃', ControlRight: '⌃',
    AltLeft: '⌥', AltRight: '⌥', MetaLeft: '⌘', MetaRight: '⌘'
  };
  function showTyped(k) {
    if (!typedEl) return;
    const label = k.label || KEY_TEXT[k.code] || '';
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
  let headTilt = 0, headTiltTarget = 0;
  let headYaw = 0, headYawTarget = 0;            // -1 左 / +1 右
  let earTwitch = 0, tailWag = 0, nuzzlePhase = 0, shakeUntil = 0;
  let pupilX = 0, pupilY = 0, pupilTX = 0, pupilTY = 0;
  let pupilRound = 0, pupilRoundT = 0;
  let blinkUntil = 0;
  let sleepAmt = 0;                              // 0..1 睡着（头歪下去、身子松下来）
  // ---- 舔毛 ----
  let groomAmt = 0, groomPhase = 0, groomSide = 'L';
  let groomEyesShut = false;                    // 本次舔毛是半睁眼还是纯闭眼（随机）
  let groomStart = -1, groomUntil = 0, nextGroomAt = 0;
  const groomLick = () => groomAmt * Math.max(0, Math.sin(groomPhase));
  // 抬起去舔的那只前爪：抬到下颌前面（猫内部坐标），舌头正好搭在爪背上
  const GROOM_PAW = { L: { x: 334, y: 280 }, R: { x: 346, y: 280 } };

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
    // 睡着：整颗头往一侧歪下去、还带一点呼吸起伏；舔毛：低头去够爪子
    const breathe = sleepT * Math.sin(performance.now() / 2100) * 1.5;
    const groomTilt = groomT * (groomSide === 'L' ? -9 : 9);
    const rot = (headTilt + yaw * 14 - sleepT * 15 + groomTilt - lick * 3).toFixed(2);
    const dxH = yaw * 16 + groomT * (groomSide === 'L' ? -4 : 4);
    const dyH = Math.abs(yaw) * 4 + sleepT * (15 + breathe) + groomT * 14 + lick * 4;
    const sx = 1 - Math.abs(yaw) * 0.07;
    const cx = HEAD_CENTER.x, cy = HEAD_CENTER.y;
    const headT = `translate(${dxH.toFixed(2)} ${dyH.toFixed(2)}) translate(${cx} ${cy}) `
      + `rotate(${rot}) scale(${sx.toFixed(3)} 1) translate(${-cx} ${-cy})`;
    $('head-shape').setAttribute('transform', headT);
    $('ears').setAttribute('transform', headT);
    // 脸部花纹（虎斑/三花/重点色/白口鼻）贴着 head-shape 走，否则转头时色块留在原地穿模
    $('marks-head').setAttribute('transform', headT);
    // 五官在另一个图层里，得先跟着身体转，再叠上自己的小动作
    $('head-rig').setAttribute('transform', torsoT +
      ` translate(${(dxH * 0.88).toFixed(2)} ${(dyH * 1.15).toFixed(2)}) translate(${cx} ${cy}) `
      + `rotate(${rot}) scale(${(sx * 0.97).toFixed(3)} 1) translate(${-cx} ${-cy})`);
  }
  function applyEyes() {
    const rx = 9 + 8 * pupilRound;          // 竖瞳 9x29 -> 圆瞳 17x18
    const ry = 29 - 11 * pupilRound;
    // 眼睛高光：大小可调，位置和大小都被夹在瞳孔椭圆里（连高光本身也不许溢出去）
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
  function applyEarsTail() {
    // 耳朵跟着头走（外层 #ears 用头的同一个变换），这里只做抖动
    $('ear-L').setAttribute('transform', `rotate(${(-earTwitch - headYaw * 5).toFixed(2)} 300 140)`);
    $('ear-R').setAttribute('transform', `rotate(${(earTwitch - headYaw * 5).toFixed(2)} 380 140)`);
    // 尾巴在 #torso 里，已经跟着身体转了，这里只留甩尾
    $('tail').setAttribute('transform', `rotate(${tailWag.toFixed(2)} 452 468)`);
  }

  // 主循环：插值让骨骼运动平滑
  let last = performance.now();
  // 轻量模式：猫完全静止时把画面降到约 11fps；窗口隐藏/最小化时干脆停掉循环，
  // 恢复可见再继续（由主进程 visibility 事件和页面 visibilitychange 双路触发）。
  let rafId = 0, lastDraw = 0, pageVisible = true;
  const restful = (now) => {
    if (body.classList.contains('sleeping')) return true;
    if (groomStart >= 0 && now < groomUntil) return false;
    if (now < shakeUntil || now < wheelUntil || now < blinkUntil) return false;
    if (mouseBusy(now) || held.L.size || held.R.size) return false;
    return now - lastActivity > 3000;
  };
  const syncLoop = () => {
    const shouldRun = pageVisible && document.visibilityState !== 'hidden';
    if (shouldRun && !rafId) {
      last = performance.now();
      rafId = requestAnimationFrame(tick);
    } else if (!shouldRun && rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
  };
  document.addEventListener('visibilitychange', syncLoop);
  if (window.cat && window.cat.onVisibility) window.cat.onVisibility((v) => { pageVisible = !!v; syncLoop(); });
  syncLoop();   // 启动循环（之后由 visibility 事件接管暂停/恢复）
  function tick(now) {
    // 轻量模式：猫完全静止时隔 90ms 才画一帧（约 11fps），跳过的帧只排下一次
    if (settings.lightweight && restful(now) && now - lastDraw < 90) {
      rafId = requestAnimationFrame(tick);
      return;
    }
    lastDraw = now;
    const dt = Math.min(120, now - last); last = now;
    const k = 1 - Math.pow(0.001, dt / 1000);

    // ---- 鼠标道具：真实鼠标在动的时候，它才在自己的小范围里跟着挪 ----
    if (mouseBusy(now)) {
      const nx = Math.max(-1, Math.min(1, (cursorInfo.x - cursorInfo.sw / 2) / (cursorInfo.sw * 0.36)));
      const ny = Math.max(-1, Math.min(1, (cursorInfo.y - cursorInfo.sh / 2) / (cursorInfo.sh * 0.36)));
      mouseDriftT = { x: nx * MOUSE_RANGE.x, y: ny * MOUSE_RANGE.y };
    }
    const kd = 1 - Math.pow(0.02, dt / 1000);
    mouseDrift.x += (mouseDriftT.x - mouseDrift.x) * kd;
    mouseDrift.y += (mouseDriftT.y - mouseDrift.y) * kd;
    if (mouseG) mouseG.setAttribute('transform',
      `translate(${mouseDrift.x.toFixed(2)} ${mouseDrift.y.toFixed(2)})`);

    // ---- 去够鼠标时整个身子歪过去：用身体去够，前爪才不会拉成一根长杆 ----
    let leanT = 0;
    if (mouseBusy(now)) {
      const mp = mousePos();
      const restX = REST_BODY[mouseSide()].x * catScale + catOffX;    // 爪子自然位置（viewBox）
      leanT = Math.max(-26, Math.min(26, (mp.x - restX) * 0.42));
    }
    lean += (leanT - lean) * (1 - Math.pow(0.03, dt / 1000));
    // 滚轮：爪子上下撸的相位
    if (now < wheelUntil) wheelPhase += dt / 1000 * 15; else wheelPhase = 0;

    // ---- 睡着：整只猫慢慢松下来（头往一侧歪、身子沉下去一点） ----
    const sleeping = body.classList.contains('sleeping');
    sleepAmt += ((sleeping ? 1 : 0) - sleepAmt) * (1 - Math.pow(0.05, dt / 1000));

    // ---- 舔毛：抬爪 → 舔几下 → 放下（时长和节奏每次略有不同） ----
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
    // 被摸：头往手的方向偠过去，并跟着呼吸的节奏轻轻蹭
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
      const mag = Math.min(15, dist * 0.06);
      pupilTX = (dx / dist) * mag;
      pupilTY = (dy / dist) * Math.min(8, mag);
    } else {
      const tx = toCatX(mouseLocal.x), ty = toCatY(mouseLocal.y);
      const dx = tx - HEAD_CENTER.x, dy = ty - HEAD_CENTER.y;
      const dist = Math.hypot(dx, dy) || 1;
      const mag = Math.min(13, dist * 0.055);
      pupilTX = (dx / dist) * mag;
      pupilTY = (dy / dist) * Math.min(8, mag);
    }
    // 没打字、鼠标也不动：竖瞳收成圆瞳（猫放松时的样子）
    pupilRoundT = idle ? 1 : 0;
    pupilRound += (pupilRoundT - pupilRound) * (1 - Math.pow(0.02, dt / 1000));

    pupilX += (pupilTX - pupilX) * k; pupilY += (pupilTY - pupilY) * k;
    earTwitch *= Math.pow(0.06, dt / 1000); tailWag *= Math.pow(0.25, dt / 1000);

    const blinking = now < blinkUntil;
    // 被摸的时候舒服地眯上眼（跟随 petAmt 平滑过渡，不和眨眼冲突）
    const targetBlink = Math.max(sleeping ? 1 : 0, blinking ? 1 : 0, Math.min(1, petAmt * 1.4));
    blink.L += (targetBlink - blink.L) * (1 - Math.pow(0.0001, dt / 400));
    blink.R = blink.L;

    applyEyes(); applyEarsTail();
    // 舌头：跟着舔的节奏伸出来又缩回去；锚在抬起的爪子上方，永远搭在爪背上
    const tongue = $('tongue');
    if (tongue) {
      const lk = groomLick();
      if (lk < 0.02) {
        tongue.setAttribute('opacity', '0');
      } else {
        const gp = torsoPoint(GROOM_PAW[groomSide]);
        tongue.setAttribute('opacity', Math.min(1, lk * 3.2).toFixed(3));
        tongue.setAttribute('transform',
          `translate(${gp.x.toFixed(1)} ${(gp.y - 33).toFixed(1)}) `
          + `scale(${(0.92 + lk * 0.1).toFixed(3)} ${(0.3 + lk * 0.98).toFixed(3)})`);
      }
    }
    // 滚轮的时候只有滚轮自己亮一下（鼠标不动、颜色也不整个变）
    if (mouseG) {
      const hi = now < wheelUntil;
      if (mouseG.dataset.wheel !== String(hi)) {
        mouseG.dataset.wheel = String(hi);
        const w = $('mouse-wheel');
        if (w) w.setAttribute('fill', hi ? settings.mouseHiColor : '#8d8880');
      }
    }
    rafId = requestAnimationFrame(tick);
  }
  // 循环由 syncLoop 负责启动（窗口隐藏时不跑）

  // ================= 状态机 =================
  let sleepTimer = null, blinkTimer = null, idleTimer = null, wakeTimer = null;
  let SLEEP_MS = 5 * 60 * 1000;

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
    clearTimeout(sleepTimer);
    if (SLEEP_MS <= 0) return;                  // 0 = 不睡
    sleepTimer = setTimeout(goSleep, SLEEP_MS);
  }
  function wakeUp() {
    const was = body.classList.contains('sleeping');
    body.classList.remove('sleeping');
    if (was) {
      body.classList.add('wake');
      clearTimeout(wakeTimer);
      wakeTimer = setTimeout(() => body.classList.remove('wake'), 380);
      shakeUntil = performance.now() + 360;
      headTiltTarget = 0;
    }
    scheduleSleep();
  }
  function doBlink() {
    blinkUntil = performance.now() + 110;
    scheduleBlink();
  }
  function scheduleBlink() {
    clearTimeout(blinkTimer);
    blinkTimer = setTimeout(() => {
      if (!body.classList.contains('sleeping')) doBlink();
      else scheduleBlink();
    }, 2200 + Math.random() * 3200);
  }
  function idle() {
    if (!body.classList.contains('sleeping') && !body.classList.contains('petting')
        && groomAmt < 0.05) {
      headTiltTarget = (Math.random() - 0.5) * 13;
      earTwitch = 10 + Math.random() * 8;
      tailWag = (Math.random() - 0.5) * 16;
      setTimeout(() => { headTiltTarget = 0; }, 900 + Math.random() * 700);
    }
    scheduleIdle();
  }
  function scheduleIdle() {
    clearTimeout(idleTimer);
    idleTimer = setTimeout(idle, 3500 + Math.random() * 5000);
  }

  // ================= 舔毛：待机一会儿之后按概率来一次 =================
  let groomTimer = null;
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
    groomUntil = groomStart + 3000 + Math.random() * 1500;
    nextGroomAt = groomUntil + 15000 + Math.random() * 15000;   // 舔完歇一会儿再舔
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
    clearTimeout(groomTimer);
    groomTimer = setTimeout(() => {
      if (Math.random() < 0.6) startGroom();
      scheduleGroom();
    }, 6000 + Math.random() * 4000);
  }

  // ================= 事件 =================
  window.cat.onKey((payload) => {
    const code = toCode(payload.name);
    if (!code) return;
    if (payload.state === 'down') pressCode(code); else releaseCode(code);
  });
  window.cat.onKeyError((msg) => {
    errBox.style.display = 'block';
    errBox.textContent = '键盘监听启动失败：' + msg + '（试试以管理员身份运行）';
  });
  window.cat.onWheel(() => {
    if (body.classList.contains('sleeping')) wakeUp();
    stopGroom();
    headTiltTarget = (Math.random() > 0.5 ? 1 : -1) * (10 + Math.random() * 6);
    earTwitch = 16;
    lastActivity = performance.now();
    // 滚轮时爪子要搭到鼠标上（鼠标自己不动，只有爪子在上下来回）
    mouseActiveUntil = performance.now() + 1400;
    wheelUntil = performance.now() + 620;
    setTimeout(() => { headTiltTarget = 0; }, 500);
  });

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
  function inGear(x, y) { return Math.hypot(x - GEAR.cx, y - GEAR.cy) < GEAR.r; }
  // 窗口像素 -> viewBox：顶部可能多出一条透明区（放长耳朵），所以 y 要加回 VB_TOP
  const vx = (px) => px / VS;
  const vy = (py) => py / VS + VB_TOP;

  let lastGlobal = null;
  // 摸头互动：光标在头上悬停约半秒，猫就闭眼歪头蹭手；按住拖动也算摸。
  // pressPet=按着猫，hoverPet=悬停在头上；两个来源统一到 body.petting。
  let pressPet = false, hoverPet = false, petAmt = 0, petSide = 0;
  let headHoverSince = 0, headSeenAt = 0, headV = null;
  const syncPet = () => body.classList.toggle('petting', pressPet || hoverPet);
  window.cat.onMouseMove((p) => {
    const v = { x: vx(p.x), y: vy(p.y) };     // 窗口像素 -> viewBox
    if (p.sw && p.sh) cursorInfo = { x: p.sx, y: p.sy, sw: p.sw, sh: p.sh };
    if (lastGlobal && Math.hypot(v.x - lastGlobal.x, v.y - lastGlobal.y) > 3) {
      lastGlobal = v;
      mouseLocal = v;
      lastActivity = performance.now();
      stopGroom();
      if (body.classList.contains('sleeping')) wakeUp();
      if (!held.L.size && !held.R.size && !dragging) mouseActiveUntil = performance.now() + 1500;
    } else if (!lastGlobal) { lastGlobal = v; mouseLocal = v; }
    if (settings.lock) return;
    if (inHeadOnly(v.x, v.y)) { headV = v; headSeenAt = performance.now(); }
    const hit = inCat(v.x, v.y) || inGear(v.x, v.y);
    if (hit !== interactive) { interactive = hit; window.cat.setInteractive(hit); }
  });
  window.addEventListener('mousemove', (e) => {
    if (settings.lock) return;
    const v = { x: vx(e.clientX), y: vy(e.clientY) };
    const hit = inCat(v.x, v.y) || inGear(v.x, v.y);
    if (hit !== interactive) { interactive = hit; window.cat.setInteractive(hit); }
  });
  window.addEventListener('mousedown', (e) => {
    if (e.button !== 0) return;
    const v = { x: vx(e.clientX), y: vy(e.clientY) };
    if (inGear(v.x, v.y)) { window.cat.openSettings(); return; }
    if (inCat(v.x, v.y)) {
      wakeUp(); stopGroom(); pressPet = true; syncPet(); earTwitch = 14; scheduleSleep();
      if (!settings.lock) {
        dragging = true;
        window.cat.dragBegin(e.screenX, e.screenY);
      }
    }
  });
  window.addEventListener('mouseup', () => {
    pressPet = false; syncPet();
    if (dragging) { dragging = false; window.cat.dragEnd(); }
    scheduleSleep();
  });
  window.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    const v = { x: vx(e.clientX), y: vy(e.clientY) };
    if (inCat(v.x, v.y) || inGear(v.x, v.y)) window.cat.openSettings();
  });

  // ================= 设置应用 =================
  // 花纹相关的开关
  const PAT = () => settings.pattern || 'solid';
  const hasWhitePaws = () => ['paws', 'bicolor', 'tabbyWhite', 'mainecoon'].indexOf(PAT()) >= 0;
  const hasWhiteChest = () => ['bicolor', 'tabbyWhite', 'mainecoon'].indexOf(PAT()) >= 0;
  const hasTabby = () => ['tabby', 'tabbyWhite', 'mainecoon'].indexOf(PAT()) >= 0;

  // 缅因猫：整只猫等比放大一圈（含头/身体/四肢/尾巴），并同步修正坐标换算
  const MC_GROW = 1.12;
  const MC_PIVOT = { x: 190, y: 270 };       // viewBox 里的放大中心
  const MC_TAIL_D = 'M 452 430 C 530 448 596 405 586 342 C 580 304 546 292 528 320';
  const MC_TAIL_MARKS = [
    'M 518 452 Q 540 448 552 432',
    'M 568 402 Q 580 390 582 372',
    'M 586 344 Q 588 328 578 316'
  ];
  // 耳尖直竖，而且比普通猫长一大截（顶端约两倍）；窗口顶部为此多留了一块透明区
  const MC_EARS = {
    L: 'M 244 154 C 232 110 250 44 283 6 C 285 1 290 2 293 9 C 310 44 314 74 316 90 C 342 112 366 124 376 130 C 352 150 322 160 244 154 Z',
    Li: 'M 288 36 C 276 70 264 102 258 138 C 298 146 316 130 320 120 C 308 90 297 60 288 36 Z',
    R: 'M 436 154 C 448 110 430 44 397 6 C 395 1 390 2 387 9 C 370 44 366 74 364 90 C 338 112 314 124 304 130 C 328 150 358 160 436 154 Z',
    Ri: 'M 392 36 C 404 70 416 102 422 138 C 382 146 364 130 360 120 C 372 90 383 60 392 36 Z'
  };
  // 后爪：放大后外侧那只正好压在鼠标上，往里、往上收一点让开
  const MC_FEET = { L: { cx: 238, cy: 497 }, R: { cx: 442, cy: 497 } };
  const SHAPE_DEFAULT = (() => {
    const earL = $('ear-L').children, earR = $('ear-R').children;
    const bL = $('pawB-L'), bR = $('pawB-R');
    return {
      tailD: $('tail').querySelector('.tail-stroke').getAttribute('d'),
      tailW: $('tail').querySelector('.tail-stroke').getAttribute('stroke-width'),
      tailMarks: Array.from($('mark-tabby-tail').querySelectorAll('path'), (p) => p.getAttribute('d')),
      earL: earL[0].getAttribute('d'), earLi: earL[1].getAttribute('d'),
      earR: earR[0].getAttribute('d'), earRi: earR[1].getAttribute('d'),
      footL: { cx: bL.getAttribute('cx'), cy: bL.getAttribute('cy'), t: bL.getAttribute('transform') },
      footR: { cx: bR.getAttribute('cx'), cy: bR.getAttribute('cy'), t: bR.getAttribute('transform') }
    };
  })();
  function applyBreedShape(pattern) {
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
      p.setAttribute('d', mc ? MC_TAIL_MARKS[i] : SHAPE_DEFAULT.tailMarks[i]);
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
    const mo = $('mouse');
    if (mo) mo.classList.toggle('hide', !settings.showMouse || !!settings.privacy);
    // 角标
    if (badgeEl) badgeEl.classList.toggle('on', !!settings.privacy && !!settings.privacyBadge);
    // 睡眠时长
    SLEEP_MS = Number(settings.sleepMin) > 0 ? Number(settings.sleepMin) * 60000 : 0;
    if (SLEEP_MS > 0) scheduleSleep(); else clearTimeout(sleepTimer);
    if (settings.lock && interactive) { interactive = false; window.cat.setInteractive(false); }
  }
  function rebuildIfNeeded(prev) {
    const need = prev.kbColor !== settings.kbColor
      || prev.kbHiColor !== settings.kbHiColor
      || prev.mouseColor !== settings.mouseColor
      || prev.showLetters !== settings.showLetters
      || prev.mouseLeft !== settings.mouseLeft;
    if (need) {
      KB.cx = settings.mouseLeft ? 214 : 190;
      buildProps();
      applySettings();
    }
  }
  window.cat.onState((state) => {
    if (!state) return;
    const prev = { ...settings };
    Object.assign(settings, state);
    rebuildIfNeeded(prev);
    applySettings();
  });
  window.cat.getSettings((saved) => {
    if (saved) {
      const prev = { ...settings };
      Object.assign(settings, saved);
      rebuildIfNeeded(prev);
    }
    applySettings();
  });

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
    state: () => ({ amt: groomAmt, start: groomStart, until: groomUntil, idleMs: performance.now() - lastActivity, can: canGroom() })
  };
})();
