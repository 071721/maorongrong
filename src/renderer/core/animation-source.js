/* 毛茸茸 v0.4 — AnimationSource 接口（执行清单第 10 条）
   目标：帧序列 / 静态图 / 将来的 Live2D、Spine 统一接口，PetHost 只依赖接口。
   当前实现：SvgAdapterSource —— 把现有 SVG 适配器（update/handleEvent/pose）
   包装成标准接口，视觉表现与节点 id 完全不变，270 项回归不受影响。

   接口（最小集）：
     load(ctx)         -> Promise<void>
     play(name, opts)  -> void      启动一个命名动画（idle/typing/sleep/happy/groom/shake…）
     stop(name?)       -> void      停止（不传则停全部）
     update(dt, now)   -> void      由调度器逐帧驱动
     getState()        -> object    当前状态快照（调试/回归用）
     destroy()         -> void      释放资源

   v0.6 修复（P2-8）：
   ① 只松开「本对象真的按下过」的模拟键（_pressed 集合），不再无条件给 8 个键发 up；
   ② 一次性动画（shake / happy / groom）按真实时长自动出 playing 集合，
      getState() 不会一直显示「还在播」；
   ③ destroy() 与 _clearTyping() 幂等，重复调用不会重复发 up。 */
(function (window) {
  const STATES = ['idle', 'typing', 'sleep', 'happy', 'groom', 'shake'];
  // 一次性动画的参考时长（毫秒）：到这时间就从 playing 里摘掉，状态自称一致
  const ONCE_MS = { shake: 900, groom: 1800, happy: 2600 };
  // 演示打字用到的键位（只用于模拟输入）
  const DEMO_KEYS = ['a', 's', 'd', 'f', 'j', 'k', 'l', 'space'];
  const root = window || globalThis;

  class AnimationSource {
    load(_ctx) { throw new Error('AnimationSource.load 未实现'); }
    play(_name, _opts) { throw new Error('AnimationSource.play 未实现'); }
    stop(_name) { throw new Error('AnimationSource.stop 未实现'); }
    update(_dt, _now) { throw new Error('AnimationSource.update 未实现'); }
    getState() { return {}; }
    destroy() {}
  }

  // 把现有 SVG 适配器适配成 AnimationSource。
  // 不接管 DOM，也不改适配器内部状态；play() 只把命名动画翻译成适配器
  // 已有的入口（handleEvent / pose 钩子），保持表现一致。
  class SvgAdapterSource extends AnimationSource {
    constructor(adapter, pose) {
      super();
      this.adapter = adapter;
      this.pose = pose || null;
      this.playing = new Set();
      this.ctx = null;
      this._typingTimers = [];
      this._pressed = new Set();       // 本对象按下过、还没松开的模拟键
      this._onceTimers = new Map();    // 一次性动画的结束定时器
    }
    // 演示打字：适配器本来只在真实键盘事件到达时才有反应，这里是同一条入口的
    // 模拟输入（不写设置、不记录按键内容），2 秒后 stop 会把模拟按键松开。
    _sendKey(name, state) {
      // 只有按下过才发 up：避免给从没按过的键补一条 up 事件
      if (state === 'up') {
        if (!this._pressed.has(name)) return;
        this._pressed.delete(name);
      } else if (state === 'down') {
        this._pressed.add(name);
      }
      if (!this.adapter || typeof this.adapter.handleEvent !== 'function') return;
      const T = (root && root.MRREvents && root.MRREvents.TYPE) || { KEYBOARD_ACTIVITY: 'keyboard.activity' };
      this.adapter.handleEvent({
        type: T.KEYBOARD_ACTIVITY,
        payload: { name, state, hand: 'left', keyCategory: name === 'space' ? 'special' : 'letter' }
      });
    }
    _clearTyping() {
      this._typingTimers.forEach((t) => clearTimeout(t));
      this._typingTimers = [];
      for (const k of Array.from(this._pressed)) this._sendKey(k, 'up');
      this._pressed.clear();
    }
    _armOnce(name) {
      const ms = ONCE_MS[name];
      if (!ms) return;
      const old = this._onceTimers.get(name);
      if (old) clearTimeout(old);
      const timer = setTimeout(() => {
        this._onceTimers.delete(name);
        this.playing.delete(name);       // 播完了就摘掉，不靠外部 stop
      }, ms);
      if (timer && typeof timer.unref === 'function') timer.unref();
      this._onceTimers.set(name, timer);
    }
    _disarmOnce(name) {
      const t = this._onceTimers.get(name);
      if (t) clearTimeout(t);
      this._onceTimers.delete(name);
    }
    load(ctx) {
      this.ctx = ctx || null;
      return Promise.resolve();
    }
    play(name, opts) {
      if (!STATES.includes(name)) return false;
      this.playing.add(name);
      this._armOnce(name);
      const p = this.pose || {};
      const o = opts || {};
      switch (name) {
        case 'sleep':
          if (typeof p.sleep === 'function') p.sleep();
          break;
        case 'happy':
          if (typeof p.happy === 'function') p.happy(o.on !== false);
          break;
        case 'groom':
          if (typeof p.groom === 'function') p.groom();
          break;
        case 'shake':
          if (typeof p.shake === 'function') p.shake();
          else if (typeof p.groom === 'function') p.groom();
          break;
        case 'typing': {
          // 用适配器自己的键盘入口跑一段短促输入，猫狗都能看到真实打字反应。
          this._clearTyping();
          DEMO_KEYS.forEach((key, i) => {
            this._typingTimers.push(setTimeout(() => this._sendKey(key, 'down'), i * 170));
            this._typingTimers.push(setTimeout(() => this._sendKey(key, 'up'), i * 170 + 110));
          });
          break;
        }
        default:
          break;
      }
      return true;
    }
    stop(name) {
      if (!name || name === 'typing') this._clearTyping();
      if (!name) {
        this._onceTimers.forEach((t) => clearTimeout(t));
        this._onceTimers.clear();
        if (this.playing.has('sleep') && this.pose && typeof this.pose.wake === 'function') this.pose.wake();
        if (this.pose && typeof this.pose.happy === 'function') this.pose.happy(false);
        this.playing.clear();
        return true;
      }
      this._disarmOnce(name);
      if (!this.playing.delete(name)) return false;
      if (name === 'sleep' && this.pose && typeof this.pose.wake === 'function') this.pose.wake();
      if ((name === 'happy' || name === 'groom') && this.pose && typeof this.pose.happy === 'function') {
        this.pose.happy(false);
      }
      return true;
    }
    update(dt, now) {
      if (this.adapter && typeof this.adapter.update === 'function') this.adapter.update(dt, now);
    }
    getState() {
      const s = this.pose && typeof this.pose.state === 'function' ? this.pose.state() : {};
      return Object.assign({}, s, {
        playing: Array.from(this.playing),
        pressed: Array.from(this._pressed),
        sourceType: 'svg-frame-sequence'
      });
    }
    destroy() {
      this.stop();
      this._clearTyping();   // 幂等：_pressed 已空，不会重复发 up
      this.adapter = null;
      this.pose = null;
      this.ctx = null;
    }
  }

  // v0.6.0 Batch 5：声明式 SVG 宠物。动画与行为全部在适配器内部，
  // 这里只把 AnimationSource 的壳搭上，让 PetHost 的演示/帧循环无需分支。
  class DeclarativeSvgSource extends AnimationSource {
    constructor(adapter) {
      super();
      this.adapter = adapter || null;
      this.ctx = null;
    }
    load(ctx) { this.ctx = ctx || null; return Promise.resolve(); }
    play(name, opts) {
      if (!this.adapter || typeof this.adapter.play !== 'function') return false;
      return this.adapter.play(name, opts) === true;
    }
    stop(name) {
      if (!this.adapter || typeof this.adapter.stop !== 'function') return false;
      return this.adapter.stop(name) === true;
    }
    update(dt, now) {
      if (this.adapter && typeof this.adapter.update === 'function') this.adapter.update(dt, now);
    }
    getState() {
      const s = this.adapter && typeof this.adapter.getState === 'function' ? this.adapter.getState() : {};
      return Object.assign({}, s, { sourceType: 'declarative-svg' });
    }
    destroy() {
      this.stop();
      this.adapter = null;
      this.ctx = null;
    }
  }

  // 工厂：以后加 Live2D/Spine 只需在这里注册新实现，PetHost 不改。
  function createSource(type, adapter, pose) {
    if (type === 'declarative' || type === 'declarative-svg') return new DeclarativeSvgSource(adapter);
    if (type === 'svg' || type == null) return new SvgAdapterSource(adapter, pose);
    throw new Error('未知 AnimationSource 类型：' + type);
  }

  root.MRRAnimation = {
    AnimationSource, SvgAdapterSource, DeclarativeSvgSource, createSource, STATES, ONCE_MS, DEMO_KEYS
  };
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = root.MRRAnimation;
  }
})(typeof window !== 'undefined' ? window : globalThis);
