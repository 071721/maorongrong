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
*/
(function (window) {
  const STATES = ['idle', 'typing', 'sleep', 'happy', 'groom', 'shake'];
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
    }
    // 演示打字：适配器本来只在真实键盘事件到达时才有反应，这里是同一条入口的
    // 模拟输入（不写设置、不记录按键内容），2 秒后 stop 会把模拟按键松开。
    _sendKey(name, state) {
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
      ['a', 's', 'd', 'f', 'j', 'k', 'l', 'space'].forEach((k) => this._sendKey(k, 'up'));
    }
    load(ctx) {
      this.ctx = ctx || null;
      return Promise.resolve();
    }
    play(name, opts) {
      if (!STATES.includes(name)) return false;
      this.playing.add(name);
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
          ['a', 's', 'd', 'f', 'j', 'k', 'l', 'space'].forEach((key, i) => {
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
        if (this.playing.has('sleep') && this.pose && typeof this.pose.wake === 'function') this.pose.wake();
        if (this.pose && typeof this.pose.happy === 'function') this.pose.happy(false);
        this.playing.clear();
        return true;
      }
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
      return Object.assign({}, s, { playing: Array.from(this.playing), sourceType: 'svg-frame-sequence' });
    }
    destroy() {
      this.stop();
      this._clearTyping();
      this.adapter = null;
      this.pose = null;
      this.ctx = null;
    }
  }

  // 工厂：以后加 Live2D/Spine 只需在这里注册新实现，PetHost 不改。
  function createSource(type, adapter, pose) {
    if (type === 'svg' || type == null) return new SvgAdapterSource(adapter, pose);
    throw new Error('未知 AnimationSource 类型：' + type);
  }

  root.MRRAnimation = { AnimationSource, SvgAdapterSource, createSource, STATES };
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = root.MRRAnimation;
  }
})(typeof window !== 'undefined' ? window : globalThis);
