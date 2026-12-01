/* 毛茸茸 v0.4 — 狗狗共通行为模块（Dog Common Behavior）
   犬类宠物的共通行为动画：甩毛抖身体（shake）+ 吐舌喘气（pant）。
   共通逻辑只负责：动作状态管理、随机触发时机、动画进度、
   优先级与打断、结束后的姿态恢复（所有增量精确归零，无残留）。
   品种差异全部由各犬种 Adapter 通过 config 注入：
     shake  — 甩毛参数：身体/头/耳/尾各自的摆幅、头部延迟、时长
     tongue — 吐舌参数：伸出量、上下喘动幅度、频率
     onTrigger — 甩毛开始瞬间的回调（可选）
   （v0.6 P3-1：原注释里的 parts 配置项已删除——实现从未用到，部件引用由 Adapter 自己持有）
   Adapter 在自己的每帧 update 里调用 behavior.update(dt, now, ctx)，
   把返回的增量叠加到既有变换上（不接管变换，不打乱品种自己的骨骼）。

   ctx 约定（由 Adapter 每帧提供）：
     sleeping — 睡眠中（禁止甩毛与喘气）
     typing   — 打字中（甩毛不让位……禁触发；进行中则被打断）
     happy    — 摸头开心中（优先响应用户，禁触发；进行中则被打断）
     petAmt   — 开心值 0..1（吐舌幅度跟着它走）
   返回（都是增量，Adapter 直接加到自己的角度/位移上）：
     bodyRot / bodyDx — 身体绕髋摆动角、水平位移
     headRot / headDx — 头部（滞后于身体）
     earL / earR      — 耳朵（滞后于头，幅度更大）
     tailRot          — 尾巴（反相位）
     tongueOut        — 吐舌量 0..1（Adapter 自己换算到舌头的 scale/位移）
     tongueBob        — 喘气上下位移（px，viewBox 坐标） */
(function (window) {
  'use strict';

  const DEFAULTS = {
    shake: {
      durMs: 1000,        // 单次时长（0.8~1.2s 区间中值）
      minGapMs: 28000,    // 随机触发下限间隔
      maxGapMs: 75000,    // 随机触发上限间隔
      hz: 10.5,           // 摆动基频（甩水的手感在 9~12Hz）
      bodyDeg: 3.4,       // 身体摆幅
      bodyDx: 5,          // 身体水平位移幅度（px）
      headLag: 0.55,      // 头部相位滞后（rad）
      headDeg: 2.6,       // 头部摆幅（比身体小，惯性甩出来靠相位差）
      earLag: 0.95,       // 耳朵相位滞后（比头更晚）
      earDeg: 7.5,        // 耳朵摆幅（相对头部放大——软而甩得欢）
      tailDeg: 6          // 尾巴摆幅（反相位）
    },
    tongue: {
      bobAmp: 1.6,        // 喘气上下幅度（px）
      bobMs: 320          // 喘气周期
    }
  };

  function create(config) {
    const c = config || {};
    const S = Object.assign({}, DEFAULTS.shake, c.shake || {});
    const TG = Object.assign({}, DEFAULTS.tongue, c.tongue || {});
    const onTrigger = c.onTrigger;        // 触发瞬间回调（Adapter 可拿来抬头看之类）
    // P3-1：以前这里还读了一个 c.parts，但全程没人用——增量由 Adapter 自己叠加，
    // 共通层不碰部件引用。去掉，避免配置项看着有用实际是死字段。

    // ---- 甩毛状态机：idle -> active -> recover -> idle ----
    let state = 'idle';
    let t0 = 0;               // 本段开始时间（active=触发时刻；recover=打断时刻）
    let nextAt = 0;           // 下次尝试触发的时间
    let frozen = null;        // 打断瞬间冻结的增量（recover 阶段平滑归零）

    function armNext(now) {
      nextAt = now + S.minGapMs + Math.random() * (S.maxGapMs - S.minGapMs);
    }
    armNext(0);

    function start(now) {
      state = 'active';
      t0 = now;
      frozen = null;
      if (onTrigger) tryCall(onTrigger);
    }
    function interrupt(now) {
      // 高优先级行为（打字/摸头/睡眠）来了：冻结当前增量，300ms 内平滑归零
      if (state !== 'active') { state = 'idle'; return; }
      const out = sample(now);
      frozen = out;
      state = 'recover';
      t0 = now;
    }
    function tryCall(fn) { try { fn(); } catch (_) { /* 回调失败不影响动画 */ } }

    // 甩水波形：高频正弦 × 中段鼓、两头收零的包络。
    // 包络用 sin(pi*p)^1.4，保证 p=0 和 p=1 时全部增量精确为 0（无残留）。
    // 相位差制造惯性：头慢半拍、耳朵更慢、尾巴反着来——不是整只 SVG 在转。
    function osc(p, hz) { return Math.sin(p * hz * 2 * Math.PI); }
    function env(p) { const e = Math.sin(Math.PI * Math.min(1, Math.max(0, p))); return e * e * Math.sqrt(e); }
    function sample(now) {
      const p = (now - t0) / S.durMs;
      if (p >= 1) return null;                       // 自然结束（调用方负责 state=idle）
      const e = env(p);
      const base = osc(p, S.hz);
      const headP = Math.max(0, p - S.headLag / (S.hz * 2 * Math.PI));
      const earP = Math.max(0, p - S.earLag / (S.hz * 2 * Math.PI));
      return {
        p,
        bodyRot: base * e * S.bodyDeg,
        bodyDx: base * e * S.bodyDx,
        headRot: osc(headP, S.hz) * e * S.headDeg,
        headDx: osc(headP, S.hz) * e * S.bodyDx * 0.8,
        earL: osc(earP, S.hz) * e * S.earDeg,
        earR: osc(earP, S.hz) * e * S.earDeg,
        tailRot: -base * e * S.tailDeg              // 反相位
      };
    }

    // ---- 每帧更新 ----
    // P3-1：dt 参数保留是为了和 AnimationSource/Adapter 的 update(dt, now, ctx) 接口一致，
    // 但波形完全按绝对时间 now 采样（不做积分），所以内部不使用 dt。改名 _dt 明示。
    function update(_dt, now, ctx) {
      const x = ctx || {};
      const sleeping = !!x.sleeping, typing = !!x.typing, happy = !!x.happy;
      const blocked = sleeping || typing || happy;

      if (state === 'active') {
        if (blocked) { interrupt(now); }
        else {
          const out = sample(now);
          if (!out) { state = 'idle'; armNext(now); }   // 播完，恢复调度
          else return finish(out, x, now);
        }
      }
      if (state === 'recover') {
        // 冻结增量 × 300ms 线性衰减 —— 不再来一拍，直接滑回原位
        const p = (now - t0) / 300;
        if (p >= 1 || !frozen) { state = 'idle'; armNext(now); frozen = null; }
        else {
          const w = 1 - p;
          return finish(scale(frozen, w), x, now);
        }
      }
      // idle：随机低频触发（睡眠/打字/开心都不触发）
      if (state === 'idle' && now >= nextAt) {
        if (blocked || x.petAmt > 0.15) { armNext(now); }   // 忙，稍后再试
        else { start(now); const out = sample(now); if (out) return finish(out, x, now); }
      }
      return finish(ZERO, x, now);
    }

    function scale(o, w) {
      const r = {};
      for (const k in o) if (typeof o[k] === 'number') r[k] = o[k] * w;
      r.p = o.p;
      return r;
    }
    function finish(out, ctx, now) {
      out.tongueOut = tongueOut(ctx);
      out.tongueBob = tongueBob(out.tongueOut, now);
      return out;
    }

    // ---- 吐舌 / 喘气 ----
    // 伸出量跟开心值走；睡觉强制 0（并停止喘动）。不在共通层调度触发——
    // 「什么时候开心」是品种/交互层的事，共通层只管形态。
    function tongueOut(ctx) {
      if (ctx.sleeping) return 0;
      return Math.min(1, Math.max(0, ctx.petAmt || 0));
    }
    function tongueBob(out, now) {
      if (out <= 0.02) return 0;
      return Math.sin((now || 0) / TG.bobMs * Math.PI * 2) * TG.bobAmp * out;
    }

    return {
      update,
      trigger: (now) => { if (state === 'idle') { start(now || 0); } },   // 手动触发（调试/验证钩子）
      get state() { return state; },
      get nextShakeIn() { return nextAt; },
      destroy() { state = 'idle'; frozen = null; nextAt = Infinity; }
    };
  }

  const ZERO = { bodyRot: 0, bodyDx: 0, headRot: 0, headDx: 0, earL: 0, earR: 0, tailRot: 0, p: 1 };

  window.MRRDogCommon = { create, DEFAULTS };
})(window);
