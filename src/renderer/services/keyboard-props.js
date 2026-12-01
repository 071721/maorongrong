/* 毛茸茸 v0.3 — 键盘/鼠标道具服务
   从旧 renderer.js 抽出来的共享道具层：键盘建模、透视投影、键位映射、
   鼠标道具。猫咪和柯基共用一套键位几何（两只宠物坐在同一张键盘后面），
   各自的 SVG 里放自己的 <g id=...> 容器，实例化时传进来。

   v0.4.5 B7：两套布局。compact = 原来那副 65% 五排键盘（默认，视觉不变）；
   full = 108 键（功能行 + 主键区 + 编辑区 + 小键盘），unit 压到 13.5，
   整键盘前沿加宽到 290 并往下挪 2px，换"键帽略小、键盘更大"的折中。 */
(function (window) {
  const NS = 'http://www.w3.org/2000/svg';

  // ================= 键盘布局（viewBox 坐标系） =================
  // 每个键：[code, 宽度(单位), 键面文字]；code = null 表示空隙占位（不画、只占宽）
  const K = (code, w, label) => [code, w, label || ''];
  const G = (w) => [null, w, ''];

  // 紧凑 65%：五排主键区（15 单位宽）
  const MAIN_KEYS = [
    [['Backquote',1,'`'],['Digit1',1,'1'],['Digit2',1,'2'],['Digit3',1,'3'],['Digit4',1,'4'],['Digit5',1,'5'],['Digit6',1,'6'],['Digit7',1,'7'],['Digit8',1,'8'],['Digit9',1,'9'],['Digit0',1,'0'],['Minus',1,'-'],['Equal',1,'='],['Backspace',2,'']],
    [['Tab',1.5,''],['KeyQ',1,'Q'],['KeyW',1,'W'],['KeyE',1,'E'],['KeyR',1,'R'],['KeyT',1,'T'],['KeyY',1,'Y'],['KeyU',1,'U'],['KeyI',1,'I'],['KeyO',1,'O'],['KeyP',1,'P'],['BracketLeft',1,'['],['BracketRight',1,']'],['Backslash',1.5,'\\']],
    [['CapsLock',1.75,''],['KeyA',1,'A'],['KeyS',1,'S'],['KeyD',1,'D'],['KeyF',1,'F'],['KeyG',1,'G'],['KeyH',1,'H'],['KeyJ',1,'J'],['KeyK',1,'K'],['KeyL',1,'L'],['Semicolon',1,';'],['Quote',1,"'"],['Enter',2.25,'']],
    [['ShiftLeft',2.25,''],['KeyZ',1,'Z'],['KeyX',1,'X'],['KeyC',1,'C'],['KeyV',1,'V'],['KeyB',1,'B'],['KeyN',1,'N'],['KeyM',1,'M'],['Comma',1,','],['Period',1,'.'],['Slash',1,'/'],['ShiftRight',2.75,'']],
    [['ControlLeft',1.25,''],['AltLeft',1.25,''],['MetaLeft',1.25,''],['Space',7.5,''],['MetaRight',1.25,''],['AltRight',1.25,''],['ControlRight',1.25,'']]
  ];

  // 紧凑：五排均分整条深度
  const ROWS_COMPACT = MAIN_KEYS.map((keys, r) => ({
    x0: 0, t0: r / MAIN_KEYS.length, t1: (r + 1) / MAIN_KEYS.length, keys
  }));

  // 全键 108：功能行(0~0.13) + 主键五排(0.15~1.0) + 编辑区 / 小键盘并排在其右
  const FULL_ROWS = [
    {
      x0: 0, t0: 0, t1: 0.13,
      keys: [
        K('Escape', 1, 'Esc'), G(0.25),
        K('F1', 0.8, 'F1'), K('F2', 0.8, 'F2'), K('F3', 0.8, 'F3'), K('F4', 0.8, 'F4'), G(0.2),
        K('F5', 0.8, 'F5'), K('F6', 0.8, 'F6'), K('F7', 0.8, 'F7'), K('F8', 0.8, 'F8'), G(0.2),
        K('F9', 0.8, 'F9'), K('F10', 0.8, 'F10'), K('F11', 0.8, 'F11'), K('F12', 0.8, 'F12'), G(0.25),
        K('PrintScreen', 0.95, 'Prt'), K('ScrollLock', 0.95, 'Scr'), K('Pause', 0.95, 'Pse')
      ]
    }
  ];
  MAIN_KEYS.forEach((keys, i) => {
    const t0 = 0.15 + i * 0.17;
    FULL_ROWS.push({ x0: 0, t0, t1: t0 + 0.17, keys });
  });
  // 编辑区（Insert/Home/PgUp · Del/End/PgDn · 空 · ↑ · ←↓→）
  [
    [K('Insert',1,'Ins'), K('Home',1,'Home'), K('PageUp',1,'PgUp')],
    [K('Delete',1,'Del'), K('End',1,'End'), K('PageDown',1,'PgDn')],
    [G(3)],
    [G(1), K('ArrowUp',1,'↑'), G(1)],
    [K('ArrowLeft',1,'←'), K('ArrowDown',1,'↓'), K('ArrowRight',1,'→')]
  ].forEach((keys, i) => {
    const t0 = 0.15 + i * 0.17;
    FULL_ROWS.push({ x0: 15.3, t0, t1: t0 + 0.17, keys });
  });
  // 小键盘（4 列 5 排；+ 和 Enter 是跨两排的长键，第 4 列只在起始排出现）
  [
    [K('NumLock',1,'Num'), K('NumpadDivide',1,'/'), K('NumpadMultiply',1,'*'), K('NumpadSubtract',1,'-')],
    [K('Numpad7',1,'7'), K('Numpad8',1,'8'), K('Numpad9',1,'9'), ['NumpadAdd',1,'+',2]],
    [K('Numpad4',1,'4'), K('Numpad5',1,'5'), K('Numpad6',1,'6')],
    [K('Numpad1',1,'1'), K('Numpad2',1,'2'), K('Numpad3',1,'3'), ['NumpadEnter',1,'⏎',2]],
    [K('Numpad0',2,'0'), K('NumpadDecimal',1,'.')]
  ].forEach((keys, i) => {
    const t0 = 0.15 + i * 0.17;
    FULL_ROWS.push({ x0: 18.7, t0, t1: t0 + 0.17, keys });
  });

  const FULL_UNITS = 22.7;           // 主键 15 + 0.3 缝 + 编辑 3 + 0.4 缝 + 小键盘 4
  const LAYOUTS = {
    compact: {
      unit: 22, localW: 330, frontW: 232, depth: 70, backY: 318,
      cx: 214, cxAlt: 190, gapX: 1.1, labelSize: 7.2, rows: ROWS_COMPACT
    },
    full: {
      unit: 13.5, localW: FULL_UNITS * 13.5, frontW: 290, depth: 72, backY: 316,
      cx: 190, cxAlt: 190, gapX: 0.75, labelSize: 5.8, rows: FULL_ROWS
    }
  };

  // 键盘是给宠物用的：宠物坐在远端，键帽上的字母数字朝它（对我们来说是倒的），
  // 空格那一排贴着它，数字那排在我们这一侧。
  const KB_DEFAULTS = {
    cx: 214,          // 键盘中线（viewBox x）
    backY: 318,       // 键区后沿 y：正好贴着前爪的底端
    depth: 70,        // 键区后沿 -> 前沿的屏幕高度
    frontW: 232,      // 键区前沿宽度（后沿按透视自动收窄）
    dFront: 1.0,
    dBack: 1.30,      // 后沿离视点更远 => 更小
    localW: 330,      // 局部宽度（15 单位 × 22）
    unit: 22,
    gapX: 1.1,        // 键缝（局部单位）
    gapZ: 0.014,      // 排缝（深度比例）
    bFar: 2.5,        // 后沿黑框
    bNear: 11,        // 前沿黑框
    frontT: 1.07,     // 底盘前沿
    labelSize: 7.2    // 键面文字字号（local 单位）
  };
  // 键位整体转 180°：字母数字那排落到我们这一侧、空格那排贴着宠物
  const FLIP = true;
  const ACCENT = new Set(['Enter', 'Backquote', 'ShiftLeft', 'ShiftRight']);
  const CAP_FILL = '#f4f0e1';

  const uAt = (t) => KB_DEFAULTS.dFront / (KB_DEFAULTS.dFront + (KB_DEFAULTS.dBack - KB_DEFAULTS.dFront) * (1 - t));
  const U0 = uAt(0), U1 = uAt(1);

  // 按键名 -> 键位 code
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
  // 键盘转了 180°（宠物是打字的那一头），左右手也跟着镜像：屏幕左边的键用左边的爪子
  const pawFor = (code) => (LEFT_HAND.has(code) ? (FLIP ? 'R' : 'L') : (FLIP ? 'L' : 'R'));

  // 特殊键显示文本（弹出键标签用）
  const KEY_TEXT = {
    Space: '空格', Enter: '⏎', Backspace: '⌫', Tab: 'Tab', CapsLock: '⇪',
    ShiftLeft: '⇧', ShiftRight: '⇧', ControlLeft: '⌃', ControlRight: '⌃',
    AltLeft: '⌥', AltRight: '⌥', MetaLeft: '⌘', MetaRight: '⌘',
    Escape: 'Esc', PrintScreen: 'Prt', ScrollLock: 'Scr', Pause: 'Pse',
    Insert: 'Ins', Delete: 'Del', Home: 'Home', End: 'End', PageUp: 'PgUp', PageDown: 'PgDn',
    ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→',
    NumLock: 'Num', NumpadAdd: '+', NumpadSubtract: '-', NumpadMultiply: '*', NumpadDivide: '/',
    NumpadEnter: '⏎', NumpadDecimal: '.',
    Numpad0: '0', Numpad1: '1', Numpad2: '2', Numpad3: '3', Numpad4: '4',
    Numpad5: '5', Numpad6: '6', Numpad7: '7', Numpad8: '8', Numpad9: '9'
  };
  for (let i = 1; i <= 12; i += 1) KEY_TEXT['F' + i] = 'F' + i;
  function keyLabel(code) {
    const k = KEY_TEXT[code];
    if (k != null) return k;
    const meta = KEY_META[code];
    return meta ? meta.label : '';
  }

  // 颜色提亮/压暗（键帽侧影/高亮描边用）
  function shade(hex, k) {
    const m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
    if (!m) return hex;
    const n = parseInt(m[1], 16);
    const f = (v) => Math.max(0, Math.min(255, Math.round(v * k)));
    return '#' + [f((n >> 16) & 255), f((n >> 8) & 255), f(n & 255)]
      .map((v) => v.toString(16).padStart(2, '0')).join('');
  }
  function furLum(hex) {
    const m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
    if (!m) return 0.2;
    const n = parseInt(m[1], 16);
    return (((n >> 16) & 255) * 0.299 + ((n >> 8) & 255) * 0.587 + (n & 255) * 0.114) / 255;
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

  // 键位元数据表（供 keyLabel 与遍历）
  const KEY_META = new Map();

  class KeyboardProps {
    // keyboardG/mouseG：各自宠物 SVG 里的 <g> 容器；settings：共享设置对象（引用）
    constructor(keyboardG, mouseG, settings) {
      this.keyboard = keyboardG;
      this.mouseG = mouseG;
      this.s = settings;
      this.keyMap = new Map();
      this.layout = settings && settings.keyboardLayout === 'full' ? 'full' : 'compact';
      this.KB = { ...KB_DEFAULTS, ...LAYOUTS[this.layout] };
      this.mouseDrift = { x: 0, y: 0 };
    }

    // 切换到另一套布局（compact / full），几何一起换
    setLayout(name) {
      const next = name === 'full' ? 'full' : 'compact';
      this.layout = next;
      this.KB = { ...KB_DEFAULTS, ...LAYOUTS[next] };
      this.alignSide();
    }

    project(lx, t) {
      const u = uAt(t);
      return {
        x: this.KB.cx + (lx / this.KB.localW - 0.5) * this.KB.frontW * (u / U1),
        y: this.KB.backY + this.KB.depth * (u - U0) / (U1 - U0),
        u
      };
    }

    // 键盘在某个 y 高度处的左右边界（viewBox 坐标）——用来把鼠标挡在键帽外面
    kbEdgeAt(y) {
      const u = U0 + (y - this.KB.backY) * (U1 - U0) / this.KB.depth;
      if (!(u > U0)) return null;
      const half = this.KB.frontW * (u / U1) / 2;
      return { l: this.KB.cx - half, r: this.KB.cx + half };
    }

    mouseBase() {
      const e = this.kbEdgeAt(this.MOUSE_Y + 22)
        || { l: this.KB.cx - this.KB.frontW / 2, r: this.KB.cx + this.KB.frontW / 2 };
      return this.s.mouseLeft
        ? { x: e.l - 19 - 5, y: this.MOUSE_Y }
        : { x: e.r + 19 + 5, y: this.MOUSE_Y };
    }
    mousePos() {
      const b = this.mouseBase();
      const p = { x: b.x + this.mouseDrift.x, y: b.y + this.mouseDrift.y };
      const e = this.kbEdgeAt(p.y + 22);
      if (e) {                                   // 漂到键盘边上就停住，不许盖住键帽
        if (this.s.mouseLeft) p.x = Math.min(p.x, e.l - 19 - 2);
        else p.x = Math.max(p.x, e.r + 19 + 2);
      }
      return p;
    }

    build() {
      const KB = this.KB;
      const s = this.s;
      this.keyboard.textContent = '';
      this.keyMap.clear();
      KEY_META.clear();
      const plateFill = s.kbColor;
      const bedFill = shade(plateFill, 0.7);
      const capFill = CAP_FILL;

      // ---- 底盘：后沿几乎贴着最后一排键（看不见黑框），前沿厚黑框 ----
      const plate = makePoly([
        this.project(-KB.bFar, -0.022), this.project(KB.localW + KB.bFar, -0.022),
        this.project(KB.localW + KB.bNear, KB.frontT), this.project(-KB.bNear, KB.frontT)
      ], plateFill);
      plate.setAttribute('stroke', plateFill);
      plate.setAttribute('stroke-width', '3.4');
      plate.setAttribute('stroke-linejoin', 'round');
      this.keyboard.appendChild(plate);

      // 前沿侧壁（键盘躺着，最近的那条边能看到外壳厚度）
      const fl = this.project(-KB.bNear + 3, KB.frontT), fr = this.project(KB.localW + KB.bNear - 3, KB.frontT);
      this.keyboard.appendChild(makePoly([
        { x: fl.x, y: fl.y }, { x: fr.x, y: fr.y },
        { x: fr.x - 2, y: fr.y + 7 }, { x: fl.x + 2, y: fl.y + 7 }
      ], shade(plateFill, 0.58)));

      // 键床（只在键缝里露出来）
      this.keyboard.appendChild(makePoly([
        this.project(0, 0), this.project(KB.localW, 0), this.project(KB.localW, 1), this.project(0, 1)
      ], bedFill));

      // ---- 键帽（按行铺，行自带 x0 与 t 区间：紧凑等分、全键分区）----
      KB.rows.forEach((row) => {
        const tB0 = row.t0 + KB.gapZ;
        const tF0 = row.t1 - KB.gapZ;
        // row.x0 是「单位」值（0 / 15.3 / 18.7），这里换算成局部坐标
        let lx = (row.x0 || 0) * KB.unit;
        const rowH = row.t1 - row.t0;
        row.keys.forEach(([code, w, label, h]) => {
          if (code == null) { lx += w * KB.unit; return; }   // 占位空隙
          const span = Math.max(1, Number(h) || 1);          // 跨行长键（小键盘 + / ⏎）
          let x0 = lx + KB.gapX / 2, x1 = lx + w * KB.unit - KB.gapX / 2;
          lx += w * KB.unit;
          let tB = tB0, tF = span > 1 ? row.t0 + rowH * span - KB.gapZ : tF0;
          // 转 180°：左右镜像 + 前后镜像
          if (FLIP) {
            const nx0 = KB.localW - x1, ntB = 1 - tF;
            x1 = KB.localW - x0; x0 = nx0;
            tF = 1 - tB; tB = ntB;
          }

          const pts = [this.project(x0, tB), this.project(x1, tB), this.project(x1, tF), this.project(x0, tF)];
          const g = document.createElementNS(NS, 'g');
          g.setAttribute('class', 'key');
          g.dataset.code = code;

          // 键帽侧面（下沿一圈厚度，远处的键薄一点）
          const sh = 0.9 + 1.5 * pts[2].u;
          const skirt = makePoly(pts.map((p) => ({ x: p.x, y: p.y + sh })), shade(capFill, 0.82));
          g.appendChild(skirt);

          const fill = ACCENT.has(code) ? s.kbHiColor : capFill;
          const top = makePoly(pts, fill, 'top');
          top.setAttribute('stroke', 'rgba(120,112,92,.35)');
          top.setAttribute('stroke-width', '0.6');
          g.appendChild(top);

          const c = this.project((x0 + x1) / 2, (tB + tF) / 2);
          if (label && s.showLetters) {
            const tx = document.createElementNS(NS, 'text');
            tx.setAttribute('class', 'key-label');
            tx.setAttribute('x', '0'); tx.setAttribute('y', '0');
            tx.setAttribute('font-size', String(KB.labelSize || 7.2));
            tx.setAttribute('text-anchor', 'middle');
            tx.setAttribute('dominant-baseline', 'central');
            tx.setAttribute('fill', '#6b6455');
            tx.setAttribute('transform',
              `translate(${c.x.toFixed(2)} ${c.y.toFixed(2)}) scale(${c.u.toFixed(3)})`
              + (FLIP ? ' rotate(180)' : ''));
            tx.textContent = label;
            g.appendChild(tx);
          }
          this.keyboard.appendChild(g);

          const meta = { code, label, x: c.x, y: c.y, el: g, rect: top, baseFill: fill, down: false };
          // 跨行键（小键盘 + / Enter）会重复出现：保留先出现的那个做高亮对象
          if (!this.keyMap.has(code)) this.keyMap.set(code, meta);
          if (!KEY_META.has(code)) KEY_META.set(code, meta);
        });
      });

      // ---- 鼠标：独立图层，位置由 setMouseDrift 每帧给 ----
      if (this.mouseG) {
        this.mouseG.textContent = '';
        const mp = this.mouseBase();
        // 鼠标斜着放，滚轮和按键在前端（屏幕上靠下），爪子压在上半截
        const g = document.createElementNS(NS, 'g');
        g.setAttribute('transform', `rotate(-9 ${mp.x} ${mp.y})`);
        const mb = document.createElementNS(NS, 'ellipse');
        mb.setAttribute('cx', mp.x); mb.setAttribute('cy', mp.y);
        mb.setAttribute('rx', 19); mb.setAttribute('ry', 22);
        mb.setAttribute('fill', s.mouseColor);
        mb.setAttribute('stroke', '#26282b'); mb.setAttribute('stroke-width', 1.7);
        g.appendChild(mb);
        // 前端按键分缝
        const split = document.createElementNS(NS, 'path');
        split.setAttribute('d',
          `M ${mp.x} ${mp.y + 22 - 1} L ${mp.x} ${mp.y + 22 * 0.04}`);
        split.setAttribute('stroke', '#26282b'); split.setAttribute('stroke-width', 1.2);
        split.setAttribute('fill', 'none');
        g.appendChild(split);
        // 滚轮
        const wheel = document.createElementNS(NS, 'rect');
        wheel.setAttribute('id', 'mouse-wheel');
        wheel.setAttribute('x', mp.x - 2);
        wheel.setAttribute('y', mp.y + 22 * 0.3);
        wheel.setAttribute('width', 4); wheel.setAttribute('height', 7);
        wheel.setAttribute('rx', 2);
        wheel.setAttribute('fill', '#8d8880');
        wheel.setAttribute('stroke', '#26282b'); wheel.setAttribute('stroke-width', 1);
        g.appendChild(wheel);
        this.mouseG.appendChild(g);
      }
    }

    // 重建判断：颜色/字母/鼠标侧/键盘布局变了才需要重画
    needsRebuild(prev) {
      const s = this.s;
      const want = s.keyboardLayout === 'full' ? 'full' : 'compact';
      if (want !== this.layout) { this.setLayout(want); return true; }
      return prev.kbColor !== s.kbColor || prev.kbHiColor !== s.kbHiColor
        || prev.mouseColor !== s.mouseColor || prev.showLetters !== s.showLetters
        || prev.mouseLeft !== s.mouseLeft;
    }
    alignSide() {
      if (this.layout === 'full') { this.KB.cx = LAYOUTS.full.cx; return; }
      this.KB.cx = this.s.mouseLeft ? LAYOUTS.compact.cx : LAYOUTS.compact.cxAlt;
    }

    // 每帧：鼠标道具跟漂
    setMouseDrift(dx, dy) {
      if (this.mouseG) this.mouseG.setAttribute('transform', `translate(${dx.toFixed(2)} ${dy.toFixed(2)})`);
    }
    // 滚轮高亮（只有滚轮自己亮一下，鼠标不动、颜色也不整个变）
    setWheelHi(on) {
      if (!this.mouseG) return;
      if (this.mouseG.dataset.wheel === String(!!on)) return;
      this.mouseG.dataset.wheel = String(!!on);
      const w = this.mouseG.querySelector('#mouse-wheel');
      if (w) w.setAttribute('fill', on ? this.s.mouseHiColor : '#8d8880');
    }
  }
  KeyboardProps.prototype.MOUSE_Y = 322;   // 鼠标道具基准 y（viewBox）
  KeyboardProps.prototype.MOUSE_R = { rx: 19, ry: 22 };

  window.MRRKeyboardProps = {
    KeyboardProps, toCode, pawFor, shade, furLum, keyLabel, keyMeta: (c) => KEY_META.get(c),
    KEY_TEXT, FLIP, LAYOUTS, MAIN_KEYS
  };
})(window);
