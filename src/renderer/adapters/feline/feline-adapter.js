/* 毛茸茸 v0.3.5 — 通用宠物 Adapter 工厂
   四只猫（sphynx / bengal / ragdoll / abyssinian）与十只狗
   （shiba / husky / golden / samoyed / bordercollie / australian /
   germanshepherd / rural / poodle / bichon）共用这一套逻辑：骨架、键盘道具、
   打字、摸头、睡眠、鼠标跟随全部一致，只有外形（SVG）、几处骨骼参数和舌头不同。
   节点按前缀取，见 tools/gen_cats.py 与 tools/gen_dogs.py 里的结构契约。

   动作集（manifest 声明）：idle / typing / blink / sleep / happy。 */
(function (window) {
  const { KeyboardProps, toCode, pawFor, shade } = window.MRRKeyboardProps;
  const TYPE = window.MRREvents.TYPE;
  const PRIORITY = window.MRREvents.PRIORITY;

  const FELINE_ANIMATIONS = {
    idle:     { priority: PRIORITY.idle,        loop: true, interruptible: true },
    typing:   { priority: PRIORITY.keyboard,    loop: true, interruptible: true },
    petting:  { priority: PRIORITY.interaction, loop: true, interruptible: true },
    sleeping: { priority: PRIORITY.sleep,       loop: true, interruptible: true }
  };

  // 四只猫的骨骼参数（local 坐标 = viewBox / 0.55）
  // v0.4：四只猫开启 groom（舔毛，黑猫同款思路）；狗不开。
  const GROOM_PAW = { L: { x: 334, y: 296 }, R: { x: 346, y: 296 } };  // 抬起的爪子落到下巴下面的胸口前
  // v0.6.4 边界保护：舌头基准的最终兜底值。六只狗的实际嘴线在 272~278 之间，取中值 276；
  // 只有「节点 transform 解析不出来」且「def.tongueY 也不是有限数字」时才会走到这里，
  // 目的是任何情况下都不往下游输出 NaN / undefined 坐标。冻结，防止运行期被改写。
  const TONGUE_SAFE = Object.freeze({ x: 340, y: 276, sy: 0.35 });
  const isFiniteNumber = (v) => typeof v === 'number' && Number.isFinite(v);
  // 严格口径：整串只能是一个完整的 translate + scale（首尾允许空白），数字必须是合法 SVG 数值，
  // 尾部多余内容、逗号写法、缺项、NaN 一律算损坏 —— 走兜底，绝不能被误判成正常路径。
  const TONGUE_TF = /^\s*translate\(\s*([+-]?(?:\d+(?:\.\d+)?|\.\d+))\s+([+-]?(?:\d+(?:\.\d+)?|\.\d+))\s*\)\s*scale\(\s*([+-]?(?:\d+(?:\.\d+)?|\.\d+))\s+([+-]?(?:\d+(?:\.\d+)?|\.\d+))\s*\)\s*$/;
  // 解析舌头基准（x / y / scaleX / scaleY）。顺序：节点自带 transform（唯一真源）→ 品种嘴线 def.tongueY → TONGUE_SAFE。
  // 兜底时 tf 按选中的安全值重新拼一个合法串：原串损坏/缺失时直接回写，节点会掉到原点附近。
  const tongueBaseOf = (tf, defY) => {
    const m = TONGUE_TF.exec(tf || '');
    if (m) {
      const x = +m[1], y = +m[2], sx = +m[3], sy = +m[4];
      // 四个数必须都是有限值（超长数字 +m 会溢出成 Infinity），且 sx / sy 必须为正（0 或负会把舌头压没/翻面）
      if ([x, y, sx, sy].every(isFiniteNumber) && sx > 0 && sy > 0) {
        return { tf, x, y, sx, sy, fallback: false };   // 正常路径：原串原样保留，收回时字符串级复位
      }
    }
    const y = isFiniteNumber(defY) ? defY : TONGUE_SAFE.y;
    return {
      tf: `translate(${TONGUE_SAFE.x} ${y}) scale(1 ${TONGUE_SAFE.sy})`,
      x: TONGUE_SAFE.x, y, sx: 1, sy: TONGUE_SAFE.sy, fallback: true
    };
  };
  const DEFS = {
    sphynx: {
      id: 'sphynx',
      container: 'pet-sphynx',
      p: 'sp',
      groom: true,
      // v0.6.4 CAT-T2：缺 tongueY 会让舔毛分支算不出嘴线（translate NaN），补 250 = 舌头节点基准 y
      tongueY: 250,
      eye: { L: { cx: 288, cy: 188 }, R: { cx: 392, cy: 188 } },
      headC: { x: 340, y: 210 },
      ears: { L: { x: 274, y: 162 }, R: { x: 406, y: 162 } },
      legs: {
        sh: { L: { x: 272, y: 404 }, R: { x: 408, y: 404 } },
        rest: { L: { x: 282, y: 552 }, R: { x: 398, y: 552 } },
        w: 30, pad: 4
      },
      tail: { pivot: { x: 452, y: 486 }, amp: 15 },
      // v0.3.6：整只向上拉长 1.12 倍，命中区上移
      hit: {
        head: { cx: 187, cy: 90, rx: 82, ry: 70 },
        body: { cx: 187, cy: 214, rx: 66, ry: 60 }
      }
    },
    bengal: {
      id: 'bengal',
      container: 'pet-bengal',
      p: 'bg',
      groom: true,
      // v0.6.4 CAT-T2：同上（花纹猫舌头节点基准 340,250）
      tongueY: 250,
      eye: { L: { cx: 288, cy: 190 }, R: { cx: 392, cy: 190 } },
      headC: { x: 340, y: 210 },
      ears: { L: { x: 274, y: 158 }, R: { x: 406, y: 158 } },
      legs: {
        sh: { L: { x: 272, y: 402 }, R: { x: 408, y: 402 } },
        rest: { L: { x: 282, y: 550 }, R: { x: 398, y: 550 } },
        w: 38, pad: 4.5
      },
      tail: { pivot: { x: 452, y: 484 }, amp: 13 },
      // v0.3.5 整只向上拉长 1.1 倍（锚在爪子 y=552），头部在 viewBox 里上移约 10
      hit: {
        head: { cx: 187, cy: 94, rx: 84, ry: 72 },
        body: { cx: 187, cy: 216, rx: 68, ry: 62 }
      }
    },
    ragdoll: {
      id: 'ragdoll',
      container: 'pet-ragdoll',
      p: 'rd',
      groom: true,
      // v0.6.4 CAT-T2：同上（花纹猫舌头节点基准 340,250）
      tongueY: 250,
      eye: { L: { cx: 288, cy: 188 }, R: { cx: 392, cy: 188 } },
      headC: { x: 340, y: 212 },
      ears: { L: { x: 268, y: 160 }, R: { x: 412, y: 160 } },
      legs: {
        sh: { L: { x: 274, y: 402 }, R: { x: 406, y: 402 } },
        rest: { L: { x: 284, y: 552 }, R: { x: 396, y: 552 } },
        w: 36, pad: 4.5
      },
      tail: { pivot: { x: 450, y: 486 }, amp: 12 },
      hit: {
        head: { cx: 187, cy: 104, rx: 85, ry: 72 },
        body: { cx: 187, cy: 230, rx: 72, ry: 64 }
      }
    },
    abyssinian: {
      id: 'abyssinian',
      container: 'pet-abyssinian',
      p: 'ab',
      groom: true,
      // v0.6.4 CAT-T2：同上（花纹猫舌头节点基准 340,250）
      tongueY: 250,
      eye: { L: { cx: 290, cy: 186 }, R: { cx: 390, cy: 186 } },
      headC: { x: 340, y: 208 },
      ears: { L: { x: 258, y: 152 }, R: { x: 422, y: 152 } },
      legs: {
        sh: { L: { x: 278, y: 392 }, R: { x: 402, y: 392 } },
        rest: { L: { x: 286, y: 552 }, R: { x: 394, y: 552 } },
        w: 25, pad: 4
      },
      tail: { pivot: { x: 444, y: 472 }, amp: 14 },  // v0.3.6g 尾巴上移 28，轴心跟到新尾根
      // v0.3.5 整只向上拉长 1.1 倍，命中区上移
      hit: {
        head: { cx: 187, cy: 92, rx: 78, ry: 70 },
        body: { cx: 187, cy: 214, rx: 60, ry: 58 }
      }
    },
    // ---- 十只狗：共用骨架，骨骼参数随外形微调 ----
    shiba: {
      id: 'shiba', container: 'pet-shiba', p: 'shiba',
      // v0.6.3 甩毛品种参数：耳形软硬走 earDeg/earLag，尾巴形态走 tailDeg，体量/体态走 bodyDeg/bodyDx（rig 里摆动，爪子按同一组 rigTheta 反算所以不脱键帽）
      shake: { durMs: 950, hz: 10.8, headDeg: 2.2, headLag: 0.62, earDeg: 10.0, earLag: 0.85, tailDeg: 4.0, bodyDeg: 5.8, bodyDx: 8 },
      eye: { L: { cx: 290, cy: 198 }, R: { cx: 390, cy: 198 } },
      headC: { x: 340, y: 196 },
      ears: { L: { x: 282, y: 164 }, R: { x: 398, y: 164 } },
      legs: { sh: { L: { x: 274, y: 414 }, R: { x: 406, y: 414 } },
              rest: { L: { x: 284, y: 552 }, R: { x: 396, y: 552 } }, w: 40, pad: 4.5 },
      tail: { pivot: { x: 452, y: 490 }, amp: 16 },
      hit: { head: { cx: 187, cy: 90, rx: 84, ry: 72 }, body: { cx: 187, cy: 214, rx: 64, ry: 62 } }
    },
    husky: {
      id: 'husky', container: 'pet-husky', p: 'husky',
      // v0.6.3 甩毛品种参数：耳形软硬走 earDeg/earLag，尾巴形态走 tailDeg，体量/体态走 bodyDeg/bodyDx（rig 里摆动，爪子按同一组 rigTheta 反算所以不脱键帽）
      shake: { durMs: 1050, hz: 10.4, headDeg: 2.0, headLag: 0.66, earDeg: 11.5, earLag: 0.90, tailDeg: 8.5, bodyDeg: 5.0, bodyDx: 7 },
      eye: { L: { cx: 290, cy: 198 }, R: { cx: 390, cy: 198 } },
      headC: { x: 340, y: 194 },
      ears: { L: { x: 280, y: 162 }, R: { x: 400, y: 162 } },
      legs: { sh: { L: { x: 274, y: 414 }, R: { x: 406, y: 414 } },
              rest: { L: { x: 284, y: 552 }, R: { x: 396, y: 552 } }, w: 40, pad: 4.5 },
      tail: { pivot: { x: 450, y: 494 }, amp: 12 },
      hit: { head: { cx: 187, cy: 89, rx: 86, ry: 74 }, body: { cx: 187, cy: 214, rx: 68, ry: 62 } }
    },
    golden: {
      id: 'golden', container: 'pet-golden', p: 'golden',
      // v0.6.3 甩毛品种参数：耳形软硬走 earDeg/earLag，尾巴形态走 tailDeg，体量/体态走 bodyDeg/bodyDx（rig 里摆动，爪子按同一组 rigTheta 反算所以不脱键帽）
      shake: { durMs: 1080, hz: 9.8, headDeg: 2.6, headLag: 0.56, earDeg: 6.5, earLag: 1.45, tailDeg: 11.0, bodyDeg: 5.4, bodyDx: 8 },
      eye: { L: { cx: 288, cy: 200 }, R: { cx: 392, cy: 200 } },
      headC: { x: 340, y: 196 },
      ears: { L: { x: 284, y: 160 }, R: { x: 396, y: 160 } },
      legs: { sh: { L: { x: 274, y: 414 }, R: { x: 406, y: 414 } },
              rest: { L: { x: 284, y: 552 }, R: { x: 396, y: 552 } }, w: 42, pad: 4.5 },
      tail: { pivot: { x: 452, y: 494 }, amp: 18 }, tongueY: 270,
      hit: { head: { cx: 187, cy: 90, rx: 88, ry: 72 }, body: { cx: 187, cy: 216, rx: 70, ry: 62 } }
    },
    samoyed: {
      id: 'samoyed', container: 'pet-samoyed', p: 'samoyed',
      // v0.6.3 甩毛品种参数：耳形软硬走 earDeg/earLag，尾巴形态走 tailDeg，体量/体态走 bodyDeg/bodyDx（rig 里摆动，爪子按同一组 rigTheta 反算所以不脱键帽）
      shake: { durMs: 920, hz: 11.4, headDeg: 1.8, headLag: 0.70, earDeg: 8.5, earLag: 0.75, tailDeg: 6.0, bodyDeg: 4.4, bodyDx: 6 },
      eye: { L: { cx: 288, cy: 200 }, R: { cx: 392, cy: 200 } },
      headC: { x: 340, y: 196 },
      ears: { L: { x: 277, y: 146 }, R: { x: 403, y: 146 } },
      legs: { sh: { L: { x: 274, y: 414 }, R: { x: 406, y: 414 } },
              rest: { L: { x: 284, y: 552 }, R: { x: 396, y: 552 } }, w: 44, pad: 4.5 },
      tail: { pivot: { x: 450, y: 486 }, amp: 14 }, tongueY: 272,
      hit: { head: { cx: 187, cy: 90, rx: 90, ry: 74 }, body: { cx: 187, cy: 218, rx: 74, ry: 64 } }
    },
    bordercollie: {
      id: 'bordercollie', container: 'pet-bordercollie', p: 'bordercollie',
      // v0.6.3 甩毛品种参数：耳形软硬走 earDeg/earLag，尾巴形态走 tailDeg，体量/体态走 bodyDeg/bodyDx（rig 里摆动，爪子按同一组 rigTheta 反算所以不脱键帽）
      shake: { durMs: 1000, hz: 10.6, headDeg: 2.2, headLag: 0.60, earDeg: 8.5, earLag: 1.15, tailDeg: 9.0, bodyDeg: 5.2, bodyDx: 7 },
      eye: { L: { cx: 290, cy: 198 }, R: { cx: 390, cy: 198 } },
      headC: { x: 340, y: 194 },
      ears: { L: { x: 280, y: 160 }, R: { x: 400, y: 160 } },
      legs: { sh: { L: { x: 274, y: 414 }, R: { x: 406, y: 414 } },
              rest: { L: { x: 284, y: 552 }, R: { x: 396, y: 552 } }, w: 38, pad: 4.5 },
      tail: { pivot: { x: 450, y: 492 }, amp: 16 }, tongueY: 268,
      hit: { head: { cx: 187, cy: 89, rx: 84, ry: 72 }, body: { cx: 187, cy: 216, rx: 66, ry: 62 } }
    },
    australian: {
      id: 'australian', container: 'pet-australian', p: 'australian',
      // v0.6.3 甩毛品种参数：耳形软硬走 earDeg/earLag，尾巴形态走 tailDeg，体量/体态走 bodyDeg/bodyDx（rig 里摆动，爪子按同一组 rigTheta 反算所以不脱键帽）
      shake: { durMs: 1000, hz: 10.4, headDeg: 2.4, headLag: 0.58, earDeg: 8.0, earLag: 1.30, tailDeg: 5.0, bodyDeg: 5.0, bodyDx: 7 },
      eye: { L: { cx: 288, cy: 200 }, R: { cx: 392, cy: 200 } },
      headC: { x: 340, y: 196 },
      ears: { L: { x: 281, y: 158 }, R: { x: 399, y: 158 } },
      legs: { sh: { L: { x: 274, y: 414 }, R: { x: 406, y: 414 } },
              rest: { L: { x: 284, y: 552 }, R: { x: 396, y: 552 } }, w: 42, pad: 4.5 },
      tail: { pivot: { x: 450, y: 492 }, amp: 14 },
      hit: { head: { cx: 187, cy: 90, rx: 88, ry: 74 }, body: { cx: 187, cy: 216, rx: 70, ry: 64 } }
    },
    germanshepherd: {
      id: 'germanshepherd', container: 'pet-germanshepherd', p: 'germanshepherd',
      // v0.6.3 甩毛品种参数：耳形软硬走 earDeg/earLag，尾巴形态走 tailDeg，体量/体态走 bodyDeg/bodyDx（rig 里摆动，爪子按同一组 rigTheta 反算所以不脱键帽）
      shake: { durMs: 1060, hz: 10.2, headDeg: 2.0, headLag: 0.62, earDeg: 13.0, earLag: 0.80, tailDeg: 8.0, bodyDeg: 5.6, bodyDx: 8 },
      eye: { L: { cx: 292, cy: 196 }, R: { cx: 388, cy: 196 } },
      headC: { x: 340, y: 190 },
      ears: { L: { x: 278, y: 154 }, R: { x: 402, y: 154 } },
      legs: { sh: { L: { x: 274, y: 414 }, R: { x: 406, y: 414 } },
              rest: { L: { x: 284, y: 552 }, R: { x: 396, y: 552 } }, w: 40, pad: 4.5 },
      tail: { pivot: { x: 452, y: 494 }, amp: 10 },
      hit: { head: { cx: 187, cy: 87, rx: 82, ry: 72 }, body: { cx: 187, cy: 218, rx: 66, ry: 64 } }
    },
    rural: {
      id: 'rural', container: 'pet-rural', p: 'rural',
      // v0.6.3 甩毛品种参数：耳形软硬走 earDeg/earLag，尾巴形态走 tailDeg，体量/体态走 bodyDeg/bodyDx（rig 里摆动，爪子按同一组 rigTheta 反算所以不脱键帽）
      shake: { durMs: 980, hz: 10.6, headDeg: 2.4, headLag: 0.60, earDeg: 10.5, earLag: 0.85, tailDeg: 7.0, bodyDeg: 5.6, bodyDx: 8 },
      eye: { L: { cx: 290, cy: 200 }, R: { cx: 390, cy: 200 } },
      headC: { x: 340, y: 196 },
      ears: { L: { x: 279, y: 160 }, R: { x: 401, y: 160 } },
      legs: { sh: { L: { x: 274, y: 414 }, R: { x: 406, y: 414 } },
              rest: { L: { x: 284, y: 552 }, R: { x: 396, y: 552 } }, w: 40, pad: 4.5 },
      tail: { pivot: { x: 450, y: 494 }, amp: 14 }, tongueY: 272,
      hit: { head: { cx: 187, cy: 90, rx: 86, ry: 72 }, body: { cx: 187, cy: 216, rx: 68, ry: 62 } }
    },
    poodle: {
      id: 'poodle', container: 'pet-poodle', p: 'poodle',
      // v0.6.3 甩毛品种参数：耳形软硬走 earDeg/earLag，尾巴形态走 tailDeg，体量/体态走 bodyDeg/bodyDx（rig 里摆动，爪子按同一组 rigTheta 反算所以不脱键帽）
      shake: { durMs: 940, hz: 11.0, headDeg: 2.6, headLag: 0.55, earDeg: 7.5, earLag: 1.55, tailDeg: 4.5, bodyDeg: 4.6, bodyDx: 6 },
      eye: { L: { cx: 290, cy: 204 }, R: { cx: 390, cy: 204 } },
      headC: { x: 340, y: 198 },
      ears: { L: { x: 278, y: 162 }, R: { x: 402, y: 162 } },
      legs: { sh: { L: { x: 274, y: 414 }, R: { x: 406, y: 414 } },
              rest: { L: { x: 284, y: 552 }, R: { x: 396, y: 552 } }, w: 46, pad: 4.5 },
      tail: { pivot: { x: 452, y: 492 }, amp: 12 }, tongueY: 270,
      hit: { head: { cx: 187, cy: 90, rx: 88, ry: 74 }, body: { cx: 187, cy: 216, rx: 70, ry: 62 } }
    },
    bichon: {
      id: 'bichon', container: 'pet-bichon', p: 'bichon',
      // v0.6.3 甩毛品种参数：耳形软硬走 earDeg/earLag，尾巴形态走 tailDeg，体量/体态走 bodyDeg/bodyDx（rig 里摆动，爪子按同一组 rigTheta 反算所以不脱键帽）
      shake: { durMs: 900, hz: 11.2, headDeg: 1.6, headLag: 0.66, earDeg: 5.0, earLag: 1.20, tailDeg: 3.5, bodyDeg: 4.8, bodyDx: 7 },
      eye: { L: { cx: 288, cy: 202 }, R: { cx: 392, cy: 202 } },
      headC: { x: 340, y: 196 },
      ears: { L: { x: 277, y: 162 }, R: { x: 403, y: 162 } },
      legs: { sh: { L: { x: 274, y: 414 }, R: { x: 406, y: 414 } },
              rest: { L: { x: 284, y: 552 }, R: { x: 396, y: 552 } }, w: 48, pad: 4.5 },
      tail: { pivot: { x: 450, y: 486 }, amp: 12 }, tongueY: 272,
      hit: { head: { cx: 187, cy: 90, rx: 92, ry: 76 }, body: { cx: 187, cy: 218, rx: 74, ry: 64 } }
    }
  };

  const RIG_PIVOT = { x: 340, y: 520 };
  // 没有甩毛（猫）时的零增量，避免每帧分支取空值
  // v0.6.4 Batch 2：补 headDx（狗会用，猫恒为 0；缺了会让 dxz 变 NaN）
  const ZERO_SHAKE = { bodyRot: 0, bodyDx: 0, headRot: 0, headDx: 0, earL: 0, earR: 0, tailRot: 0 };

  function makeFelineAdapter(def) {
    const P = def.p;
    const $ = (suffix) => document.getElementById(P + '-' + suffix);

    class FelineAdapter {
      static id = def.id;
      static containerId = def.container;
      constructor() {
        this.id = FelineAdapter.id;
        this.animations = FELINE_ANIMATIONS;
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
          groom: { chance: 0.6, checkEveryMs: [6000, 10000], durationMs: [3000, 4500], restMs: [15000, 30000] },
          typing: { lookMs: 1400, autoReleaseMs: 2000 },
          sleep: { afterMs: 300000 }
        };
        const pick = (r) => (BH ? BH.pick(r) : Math.round(r[0] + Math.random() * Math.max(0, r[1] - r[0])));
        const body = document.body;
        const typedEl = document.getElementById('typed');
        const badgeEl = document.getElementById('badge');
        const settings = host.settings;
        const poseKey = '__' + FelineAdapter.id + 'Pose';

        const T = { sleep: null, blink: null, idle: null, groom: null };
        this._slots = T;
        const later = (fn, ms) => {
          const t = setTimeout(() => { this._timers.delete(t); fn(); }, ms);
          this._timers.add(t);
          return t;
        };

        // ================= 画布（与猫咪/柯基同一块 380×500 viewBox） =================
        let VS = window.innerWidth / 380;
        const svgEl = document.querySelector('#' + def.container + ' svg');
        const BASE_H = 500;
        let VB_TOP = 0;
        function layoutCanvas() {
          const h = Math.max(BASE_H, Math.round(window.innerHeight / VS));
          VB_TOP = BASE_H - h;
          if (svgEl) svgEl.setAttribute('viewBox', `0 ${VB_TOP} 380 ${h}`);
        }
        const onResize = () => { VS = window.innerWidth / 380; layoutCanvas(); GEAR.cy = 15 + VB_TOP; };
        window.addEventListener('resize', onResize);
        this._cleanup.push(() => window.removeEventListener('resize', onResize));

        // ================= 道具层（共享同一套键位几何） =================
        const kp = new KeyboardProps($('keyboard'), $('mouse'), settings);
        const keyMap = kp.keyMap;
        const mouseG = kp.mouseG;
        kp.build();

        // 舔毛臂描边色：体色深一档（读身体 fill 算一次）
        const bodyEl0 = $('body');
        const groomEdgeColor = shade(bodyEl0 ? bodyEl0.getAttribute('fill') : '#cccccc', 0.8);

        // 眼白/瞳孔几何（读一次）：瞳孔跟随时把位移夹在眼白椭圆内
        const eyeGeom = {};
        for (const side of ['L', 'R']) {
          const g = $('eye' + side);
          const white = g && g.querySelector('ellipse');
          const pup = $('pupil' + side);
          const pe = pup && pup.querySelector('ellipse');
          eyeGeom[side] = {
            wrx: white ? white.rx.baseVal.value : 24,
            wry: white ? white.ry.baseVal.value : 22,
            prx: pe ? pe.rx.baseVal.value : 7,
            pry: pe ? pe.ry.baseVal.value : 18
          };
        }

        // ================= 骨骼 =================
        const REST = def.legs.rest;
        const SHOULDER = def.legs.sh;
        const TAIL = def.tail;
        const EYE = def.eye;
        const mouseVisible = () => !!settings.showMouse && !settings.privacy;
        const mouseSide = () => settings.mouseLeft ? 'L' : 'R';
        const toLocalX = (v) => v / 0.55;
        const toLocalY = (v) => v / 0.55;

        let held = { L: new Set(), R: new Set() };
        let pawTarget = { L: { ...REST.L }, R: { ...REST.R } };
        let pawNow = { L: { ...REST.L }, R: { ...REST.R } };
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
        let earTwitch = 0, tailWag = 0, tailPhase = 0, headTiltTarget = 0, headTilt = 0;
        // v0.6.2 甩毛（shake）：状态机/波形/时序全共用 dog-common.js，
        // 十只狗只按自己的 def.shake 注入幅度与滞后（猫没有 def.shake，不启用）。
        // v0.6.3 起 bodyRot/bodyDx 也消费：身体摆动接进 rig 自己的倾角体系
        // （rigTheta = lean*0.04 - sleepAmt*1.6 + shakeBodyRot，rig 平移 x += lean + shakeBodyDx），
        // 爪子落点仍按同一组 rigTheta/rigPoint/toRigPoint 反算，所以身体摆起来爪子还钉在键帽上。
        // 采样必须排在 updatePawTargets() 之前，否则爪子会用上一帧的身体角，10Hz 下能看出滞后抖动。
        let shakeBodyRot = 0, shakeBodyDx = 0;
        const dogBehavior = def.shake
          ? window.MRRDogCommon.create({ shake: def.shake, onTrigger: () => { earTwitch = 10; } })
          : null;
        // v0.6.4 吐舌：狗舌头节点在 {p}-head 组里，坐标就是「头局部」（和柯基同一套口径），
        // 嘴线位置各犬种不同，由生成器写在节点自带的 transform 上。这里原样记下基准，
        // 收回时字符串级复位——不拿 def.tongueY 硬套（它和实际嘴线有 2~9px 偏差，会伸得悬空）。
        const tongueEl0 = $('tongue');
        const tongueBase = tongueBaseOf(tongueEl0 && tongueEl0.getAttribute('transform'), def.tongueY);
        if (dogBehavior) this._cleanup.push(() => {
          // 切宠物 / 销毁时把舌头复位：别把「伸着舌头」的状态留在 DOM 里（v0.6.4）
          const el = $('tongue');
          if (el) { el.setAttribute('opacity', '0'); el.setAttribute('transform', tongueBase.tf); }
          dogBehavior.destroy();
        });
        // v0.5 C 级：confirm —— 抬头盯你 2.6 秒（外部控制面 / 测试用）
        let confirmUntil = 0, confirmAmt = 0;
        let headYaw = 0, headYawTarget = 0;
        // 头这一帧的位移/转角，舌头要用它算嘴的位置（舌头不在 head 组里）
        const headXf = { dx: 0, dz: 0, rot: 0 };
        let SLEEP_MS = B.sleep.afterMs;

        // ---- 舔毛（v0.4，四只猫，黑猫同款思路）----
        // 抬爪 → 舔几下 → 放下；共通调度在下面，动作幅度按 groomAmt 包络过渡，
        // 打断（打字/摸头/睡）走 stopGroom，过渡仍有收尾不会瞬跳。
        let groomAmt = 0, groomPhase = 0, groomSide = 'L';
        let groomStart = -1, groomUntil = 0, nextGroomAt = 0;
        const groomLick = () => groomAmt * Math.max(0, Math.sin(groomPhase));
        function canGroom() {
          const now = performance.now();
          return !!def.groom
            && !body.classList.contains('sleeping')
            && !body.classList.contains('petting')
            && !dragging
            && !held.L.size && !held.R.size
            && !(mouseVisible() && now < mouseActiveUntil)
            && groomAmt < 0.05
            && now > nextGroomAt
            && now - lastActivity > 10000;
        }
        function startGroom() {
          if (!canGroom()) return;
          groomSide = Math.random() < 0.5 ? 'L' : 'R';
          groomStart = performance.now();
          groomUntil = groomStart + pick(B.groom.durationMs);
          nextGroomAt = groomUntil + pick(B.groom.restMs);
          groomPhase = 0;
          earTwitch = 7;
        }
        function stopGroom() {
          if (groomStart < 0) return;
          groomUntil = performance.now();
          nextGroomAt = performance.now() + 12000;
        }
        function scheduleGroom() {
          clearTimeout(T.groom);
          T.groom = setTimeout(() => {
            if (Math.random() < B.groom.chance) startGroom();
            scheduleGroom();
          }, pick(B.groom.checkEveryMs));
        }

        // 整只猫（身体 + 前腿 + 头）的整体倾角：歪身、睡觉松下来、甩毛摆动共用
        function rigTheta() { return lean * 0.04 - sleepAmt * 1.6 + shakeBodyRot; }
        function rigPoint(p) {
          const x0 = p.x - RIG_PIVOT.x, y0 = p.y - RIG_PIVOT.y;
          const r = rigTheta() * Math.PI / 180, c = Math.cos(r), s = Math.sin(r);
          return { x: x0 * c - y0 * s + RIG_PIVOT.x + lean + shakeBodyDx,
                   y: x0 * s + y0 * c + RIG_PIVOT.y };
        }
        // 反变换：键位在 viewBox 坐标里，前腿画在 rig 里，爪子要落到真的键位上
        function toRigPoint(p) {
          const x = p.x - lean - shakeBodyDx, y = p.y;
          const x0 = x - RIG_PIVOT.x, y0 = y - RIG_PIVOT.y;
          const r = -rigTheta() * Math.PI / 180, c = Math.cos(r), s = Math.sin(r);
          return { x: x0 * c - y0 * s + RIG_PIVOT.x, y: x0 * s + y0 * c + RIG_PIVOT.y };
        }
        function restOf(side) { return rigPoint(REST[side]); }
        // 头部局部坐标 → 画面坐标（头部自己的位移/转角 + 整只猫的 tilt）
        function headPoint(p) {
          const cx = def.headC.x, cy = def.headC.y;
          const r = headXf.rot * Math.PI / 180, c = Math.cos(r), s = Math.sin(r);
          const x0 = p.x - cx, y0 = p.y - cy;
          return rigPoint({ x: x0 * c - y0 * s + cx + headXf.dx,
                            y: x0 * s + y0 * c + cy + headXf.dz });
        }
        function updatePawTargets() {
          for (const side of ['L', 'R']) {
            const codes = [...held[side]];
            let target = restOf(side);
            if (codes.length) {
              const k = keyMap.get(codes[codes.length - 1]);
              if (k) target = { x: toLocalX(k.x), y: toLocalY(k.y - 11) };
            }
            pawTarget[side] = target;
          }
        }

        function pressCode(code) {
          const k = keyMap.get(code);
          if (!k) return;
          stopGroom();                                   // 打字优先，舔毛让位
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

        // ================= 前腿（肩 → 爪的中心线 stroke，爪子随按键移动） =================
        // v0.3.6b 黑猫同款：SVG 里 arm-edge / arm-body 是两条同中心线的 stroke
        // （edge 宽 = SVG 里静态的 stroke-width，body 同理），这里只随爪子
        // 重算中心线 —— 不再生成填充轮廓，前臂周围那圈深色阴影随之消失。
        void (def.legs && def.legs.w);
        function armCenterD(s, p, bend) {
          const mx = s.x + (p.x - s.x) * 0.45 + bend;
          const my = s.y + (p.y - s.y) * 0.58;
          return `M ${s.x.toFixed(1)} ${s.y.toFixed(1)} Q ${mx.toFixed(1)} ${my.toFixed(1)} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`;
        }
        function drawArm(side) {
          let p = toRigPoint(pawNow[side]);
          const grooming = def.groom && side === groomSide && groomAmt > 0.04;
          // 舔毛：抬起的那只爪子向下巴下面的胸口移动（groomAmt 包络，收尾平滑放下）
          if (grooming) {
            const gp = rigPoint(GROOM_PAW[side]);
            p = { x: p.x + (gp.x - p.x) * groomAmt,
                  y: p.y + (gp.y - p.y) * groomAmt - groomLick() * 2 };
          }
          // 抬臂时手臂超出静止位渐变范围（y<394 描边透明 + 同色看不出），
          // 换成比体色深一档的实色描边让它读得出来；放下后恢复渐变
          const edgeEl = $('arm' + side + '-edge');
          if (edgeEl) {
            if (grooming) {
              edgeEl.setAttribute('stroke', groomEdgeColor);
              edgeEl.setAttribute('stroke-opacity', '0.9');
            } else if (edgeEl.getAttribute('stroke') !== 'url(#' + P + '-armEdgeStroke)') {
              edgeEl.setAttribute('stroke', 'url(#' + P + '-armEdgeStroke)');
              edgeEl.setAttribute('stroke-opacity', '1');
            }
            edgeEl.setAttribute('d', armCenterD(SHOULDER[side], p, side === 'L' ? -5 : 5));
          }
          const el = $('arm' + side + '-body');
          if (el) el.setAttribute('d', armCenterD(SHOULDER[side], p, side === 'L' ? -5 : 5));
          const pawG = $('paw' + side + '-g');
          if (pawG) {
            pawG.setAttribute('transform',
              `translate(${(p.x - REST[side].x).toFixed(1)} ${(p.y - REST[side].y).toFixed(1)})`);
          }
        }

        // ================= 每帧更新 =================
        this.update = (dt, now) => {
          if (this._destroyed) return;
          const k = 1 - Math.pow(0.001, dt / 1000);
          const sleeping = body.classList.contains('sleeping');
          const happy = body.classList.contains('petting');

          const breath = sleeping ? Math.sin(now / 2200) * 0.7 : Math.sin(now / 1500) * 1.1;
          sleepAmt += ((sleeping ? 1 : 0) - sleepAmt) * (1 - Math.pow(0.05, dt / 1000));
          petAmt += ((happy ? 1 : 0) - petAmt) * (1 - Math.pow(0.008, dt / 1000));
          // v0.5 confirm：和睡觉相反，抬头 + 耳朵立起来
          confirmAmt += ((now < confirmUntil ? 1 : 0) - confirmAmt) * (1 - Math.pow(0.01, dt / 1000));
          if (happy) lastActivity = now;
          if (happy || petAmt > 0.05) tailPhase += dt / 1000 * (happy ? 13 : 5);

          // 舔毛包络：抬爪 340ms → 舔到收爪前 460ms 内放下
          let groomT = 0;
          if (def.groom && groomStart >= 0 && now < groomUntil) {
            const t = now - groomStart, dur = groomUntil - groomStart;
            groomT = Math.max(0, Math.min(1, Math.min(t / 340, (dur - t) / 460)));
          }
          groomAmt += (groomT - groomAmt) * (1 - Math.pow(0.0008, dt / 1000));
          if (groomAmt > 0.02) groomPhase += dt / 1000 * 16.5; else groomPhase = 0;
          const lick = def.groom ? groomLick() : 0;

          // 鼠标在动：身子朝那侧歪一点
          let leanT = 0;
          const mouseBusy = mouseVisible() && now < mouseActiveUntil;
          if (mouseBusy) {
            const mp = kp.mousePos();
            const restX = REST[mouseSide()].x * 0.55;
            leanT = Math.max(-14, Math.min(14, (mp.x - restX) * 0.26));
          }
          lean += (leanT - lean) * (1 - Math.pow(0.03, dt / 1000));

          // 头：打字看键、被摸朝手那边偎、平时微微歪
          let tiltTarget = headTiltTarget;
          if (petAmt > 0.01) tiltTarget += Math.sin(now / 260) * 3 * petAmt + petSide * 6 * petAmt;
          headTilt += (tiltTarget - headTilt) * (1 - Math.pow(0.02, dt / 1000));
          const typingLook = now < lookUntil || held.L.size > 0 || held.R.size > 0;
          if (!typingLook) headYawTarget = 0;
          headYaw += (headYawTarget - headYaw) * (1 - Math.pow(0.006, dt / 1000));

          // 甩毛增量（共通状态机；打字/摸头/睡觉会让位打断，收尾走 300ms 归零）
          // 先采样再算爪子：本帧的 bodyRot/bodyDx 要参与 rigTheta，爪子反算才跟得上
          const shake = dogBehavior
            ? dogBehavior.update(dt, now, {
                sleeping, happy, petAmt,
                typing: held.L.size > 0 || held.R.size > 0
              })
            : ZERO_SHAKE;
          shakeBodyRot = shake.bodyRot || 0;
          shakeBodyDx = shake.bodyDx || 0;

          updatePawTargets();

          // 整只猫的倾角
          const px = RIG_PIVOT.x, py = RIG_PIVOT.y;
          const rig = $('rig');
          if (rig) {
            rig.setAttribute('transform',
              `translate(${(lean + shakeBodyDx).toFixed(2)} 0) translate(${px} ${py}) `
              + `rotate(${rigTheta().toFixed(2)}) translate(${-px} ${-py})`);
          }
          // 呼吸：只有身体起伏，头不受影响
          const bodyg = $('bodyg');
          if (bodyg) {
            bodyg.setAttribute('transform',
              `translate(${px} 500) scale(1 ${(1 + breath * 0.004).toFixed(4)}) translate(${-px} -500)`);
          }

          // 头：睡着往下沉、被摸往上抬一点；舔毛时低头看爪子、一点一点的
          const groomTilt = def.groom ? groomAmt * (groomSide === 'L' ? -9 : 9) : 0;
          const groomDip = def.groom ? groomAmt * 14 + lick * 4 : 0;
          const dz = sleepAmt * 12 - petAmt * 2 + groomDip - confirmAmt * 10;
          // v0.6.4 Batch 2：补上 shake.headDx——头和身体同向甩但慢半拍（0.8×bodyDx，headLag 相位），
          // 与柯基同一口径。headDx 是首位 translate 的 x 增量，不进 rotate，所以和 headYaw/petAmt 不重复计。
          const dxz = petAmt * (petSide * 4) + headYaw * 10
            + (def.groom ? groomAmt * (groomSide === 'L' ? -4 : 4) : 0)
            + shake.headDx;
          const rot = (headTilt + headYaw * 10 - sleepAmt * 12 + groomTilt - lick * 3
            - confirmAmt * 4.5 + shake.headRot).toFixed(2);
          const cx = def.headC.x, cy = def.headC.y;
          const headEl = $('head');
          if (headEl) {
            headEl.setAttribute('transform',
              `translate(${dxz.toFixed(2)} ${(dz + breath * 0.35).toFixed(2)}) `
              + `translate(${cx} ${cy}) rotate(${rot}) translate(${-cx} ${-cy})`);
            headXf.dx = dxz; headXf.dz = dz + breath * 0.35; headXf.rot = Number(rot);
          }

          // 耳朵：平时抖一下，被摸朝外张开，睡着往后倒，舔毛时放松后倾；折耳（仅猫）
          const perk = petAmt * 5 + (def.groom ? groomAmt * 5 : 0) + confirmAmt * 3;
          const foldOf = (side) => {
            if (!def.groom) return 1;
            const f = (settings && settings.earFold) || 'off';
            if (f === 'both') return 0.48;
            if (f === 'left' && side === 'L') return 0.48;
            if (f === 'right' && side === 'R') return 0.48;
            return 1;
          };
          const sL = foldOf('L'), sR = foldOf('R');
          const eL = $('earL'), eR = $('earR');
          if (eL) {
            eL.setAttribute('transform',
              `translate(${def.ears.L.x} ${def.ears.L.y}) `
              + `rotate(${(-earTwitch - headYaw * 4 - perk + sleepAmt * 10 + shake.earL).toFixed(2)}) `
              + `scale(1 ${sL}) translate(${-def.ears.L.x} ${-def.ears.L.y})`);
          }
          if (eR) {
            eR.setAttribute('transform',
              `translate(${def.ears.R.x} ${def.ears.R.y}) `
              + `rotate(${(earTwitch - headYaw * 4 + perk - sleepAmt * 10 - shake.earR).toFixed(2)}) `
              + `scale(1 ${sR}) translate(${-def.ears.R.x} ${-def.ears.R.y})`);
          }

          // 眼睛：眨眼 / 睡 / 被摸眯起来 / 舔毛眯眼；
          // v0.4：眨眼squash压在整只眼组上，瞳孔跟随只动瞳孔+高光（黑猫同款，
          // 不再整只眼珠在脸上跑），幅度夹在各自眼白椭圆内
          const blinking = now < blinkUntil;
          const groomSquint = def.groom ? groomAmt * 0.6 : 0;
          const targetBlink = Math.max(sleeping ? 1 : 0, blinking ? 1 : 0,
            Math.min(1, petAmt * 0.75), groomSquint);
          blink += (targetBlink - blink) * (1 - Math.pow(0.0001, dt / 400));
          let pupilTX = 0, pupilTY = 0;
          if (!sleeping) {
            const look = typingLook ? lookPoint : mouseLocal;
            const tx = toLocalX(look.x), ty = toLocalY(look.y);
            const dx = tx - def.headC.x, dy = ty - def.headC.y;
            const dist = Math.hypot(dx, dy) || 1;
            const followV = Number(settings && settings.followRange != null ? settings.followRange : 100);
            const mag = Math.min(7, dist * 0.04) * Math.max(0, Math.min(2, followV / 100));
            pupilTX = (dx / dist) * mag;
            pupilTY = (dy / dist) * Math.min(5, mag);
          }
          for (const side of ['L', 'R']) {
            const e = EYE[side];
            const g = $('eye' + side);
            if (g) {
              g.setAttribute('transform',
                `translate(${e.cx} ${e.cy}) scale(1 ${(1 - blink * 0.9).toFixed(3)}) `
                + `translate(${-e.cx} ${-e.cy})`);
            }
            const G = eyeGeom[side];
            const mx = Math.max(0, G.wrx - G.prx - 2), my = Math.max(0, G.wry - G.pry - 2);
            const px2 = Math.max(-mx, Math.min(mx, pupilTX));
            const py2 = Math.max(-my, Math.min(my, pupilTY));
            const pup = $('pupil' + side);
            if (pup) pup.setAttribute('transform', `translate(${px2.toFixed(2)} ${py2.toFixed(2)})`);
            const gl = $('glint' + side);
            if (gl) gl.setAttribute('transform', `translate(${px2.toFixed(2)} ${py2.toFixed(2)})`);
          }

          // 前腿
          // 身体在甩毛摆动时，爪子的「rig 局部位置」其实没变（还是 REST），变的只是屏幕位置，
          // 所以不能按屏幕坐标做慢速插值（k≈0.11/帧，145ms 时间常数）——10Hz 摆动下手臂会被拖成
          // 橡皮筋。此时直接取目标，爪子作为身体一部分刚性摆动；不摆动时恢复插值。
          const bodySway = shakeBodyRot !== 0 || shakeBodyDx !== 0;
          for (const side of ['L', 'R']) {
            if (bodySway) {
              pawNow[side].x = pawTarget[side].x;
              pawNow[side].y = pawTarget[side].y;
            } else {
              pawNow[side].x += (pawTarget[side].x - pawNow[side].x) * k;
              pawNow[side].y += (pawTarget[side].y - pawNow[side].y) * k;
            }
            drawArm(side);
          }

          // 尾巴：慢慢摆，被摸摆得欢一点（猫尾长，摆幅别太大）
          const wag = (happy || petAmt > 0.05)
            ? Math.sin(tailPhase) * TAIL.amp * Math.min(1, petAmt * 1.3)
            : tailWag;
          tailWag *= Math.pow(0.25, dt / 1000);
          const tailEl = $('tailg');
          if (tailEl) {
            tailEl.setAttribute('transform',
              `rotate(${(wag + shake.tailRot).toFixed(2)} ${TAIL.pivot.x} ${TAIL.pivot.y})`);
          }

          // 舌头：猫舔毛时搭在抬起的爪背上（黑猫同款）；睡觉强制收回
          // v0.6.4：狗改走 dog-common 的 tongueOut/tongueBob（开心伸出+喘动、睡着归零），
          // 猫那一支一行不动，仍在 else 里。
          const tongue = $('tongue');
          if (tongue) {
            if (dogBehavior) {
              // 狗：头局部坐标，和柯基一套算法（translate y 前移 2px、scaleY 0.35→1、喘动叠在 y 上）。
              // 不能再套 headPoint —— 头组每帧自己会被写 translate/rotate（静态还有 1.28 缩放），
              // 用画面坐标会把舌头二次变换放大、甩到嘴外面去。
              const tOut = Math.max(0, Math.min(1, shake.tongueOut || 0));
              const bob = shake.tongueBob || 0;
              if (tOut < 0.02) {
                tongue.setAttribute('opacity', '0');
                tongue.setAttribute('transform', tongueBase.tf);   // 精确回到原始基准，零残留
              } else {
                tongue.setAttribute('opacity', (tOut * 0.9).toFixed(3));
                tongue.setAttribute('transform',
                  `translate(${tongueBase.x.toFixed(1)} `
                  + `${(tongueBase.y + tOut * 2 + bob).toFixed(1)}) `
                  + `scale(1 ${(tongueBase.sy + tOut * (1 - tongueBase.sy)).toFixed(3)})`);
              }
            } else {
              const lk = (def.groom && !sleeping) ? lick : 0;
              if (lk < 0.02) {
                tongue.setAttribute('opacity', '0');
              } else {
                // 舌头从「嘴」伸出来（每条品种的 def.tongueY 就是嘴线），根部跟着头动
                const gp = rigPoint(GROOM_PAW[groomSide]);
                const mp = headPoint({ x: 340, y: def.tongueY });
                const px2 = mp.x + (gp.x - mp.x) * 0.35;
                // 舌头 path 从 y=0 到 y=30，共 30px；低峰也保留七成长度，
                // 保证「从嘴里伸出来」一直看得见，舔到 1 时刚好够到爪背。
                const reach = Math.max(18, gp.y + 4 - mp.y);
                const full = Math.max(0.80, Math.min(1.20, reach / 30));
                const sy = full * (0.90 + 0.10 * Math.min(1, lk));
                tongue.setAttribute('opacity', Math.min(1, lk * 3.2).toFixed(3));
                tongue.setAttribute('transform',
                  `translate(${px2.toFixed(1)} ${(mp.y - 3).toFixed(1)}) `
                  + `scale(${(0.92 + lk * 0.1).toFixed(3)} ${sy.toFixed(3)})`);
              }
            }
          }

          // 睡觉的 Zzz
          const zzz = $('zzz');
          if (zzz) zzz.setAttribute('opacity', sleepAmt.toFixed(3));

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
          stopGroom();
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
          if (was) { earTwitch = 14; headTiltTarget = 0; }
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
            headTiltTarget = (Math.random() - 0.5) * 9;
            earTwitch = 8 + Math.random() * 8;
            tailWag = (Math.random() - 0.5) * 10;
            later(() => { headTiltTarget = 0; }, 800 + Math.random() * 600);
            startGroom();                            // 安静待机时有机会自己舔毛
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
        const HEAD = def.hit.head;
        const BODY_HIT = def.hit.body;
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
        var hoverPet = false;
        const syncPet = () => body.classList.toggle('petting', pressPet || hoverPet);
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
          const headInNow = headV && inHeadOnly(headV.x, headV.y) && (performance.now() - headSeenAt < 450);
          if (headInNow) {
            if (!headHoverSince) headHoverSince = performance.now();
            petSide = headV.x < HEAD.cx ? -1 : 1;
            if (!hoverPet && !pressPet && !dragging && !body.classList.contains('sleeping')
                && performance.now() - headHoverSince > 550) {
              hoverPet = true; syncPet(); scheduleSleep();
              stopGroom();                             // 摸头优先，舔毛让位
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
            stopGroom();                               // 用户互动优先，舔毛让位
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
        scheduleSleep(); scheduleBlink(); scheduleGroom(); T.idle = setTimeout(idle, 3000);

        // 离屏验证钩子
        window[poseKey] = {
          sleep: goSleep, wake: wakeUp,
          happy: (on) => { hoverPet = !!on; syncPet(); },
          groom: () => { nextGroomAt = 0; lastActivity = performance.now() - 20000; startGroom(); },   // 强制舔一次（验证用）
          // 甩毛触发（猫卡片不会显示这个按钮；猫无 dogBehavior，静默忽略）
          shake: () => {
            if (body.classList.contains('sleeping')) wakeUp();
            if (dogBehavior) dogBehavior.trigger(performance.now());
          },
          shakeState: () => (dogBehavior ? dogBehavior.state : 'off'),
          groomState: () => ({ amt: groomAmt, side: groomSide, until: groomUntil }),
          // v0.5 C 级：confirm 抬头盯人（外部控制面 / 测试用）
          confirm: () => { confirmUntil = performance.now() + 2600; earTwitch = 8; },
          state: () => ({ idleMs: performance.now() - lastActivity, confirmAmt })
        };
        this._poseKey = poseKey;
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
        if (this._poseKey) {
          try { delete window[this._poseKey]; } catch (_) { window[this._poseKey] = undefined; }
        }
      }
    }
    return FelineAdapter;
  }

  window.MRRAdapters = window.MRRAdapters || {};
  // v0.6.4 边界保护：把舌头基准解析出口挂出来（纯函数，不参与渲染路径），
  // 供 v064_tongue_check.js 直接验「异常 transform / 缺失 tongueY」两种兜底，不必改 DEFS。
  // 冻结导出：测试与外部都只能读，改不动（TONGUE_SAFE 本身也已在定义处冻结）。
  // Batch 1.1.1：连 window 属性本身也锁死——只 Object.freeze 对象的话，
  // window.MRRFelineTongue = null 仍能把整个出口换掉。故用不可写/不可重配置的定义。
  Object.defineProperty(window, 'MRRFelineTongue', {
    value: Object.freeze({ base: tongueBaseOf, SAFE: TONGUE_SAFE }),
    writable: false, configurable: false, enumerable: true
  });
  Object.keys(DEFS).forEach((id) => {
    window.MRRAdapters[id] = makeFelineAdapter(DEFS[id]);
  });
})(window);
