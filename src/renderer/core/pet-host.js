/* 毛茸茸 v0.3 — Pet Host
   渲染层的宠物宿主：管理共享设置、标准事件流、宠物装载与切换。
   旧 window.cat 通道在这里收口，向下只给 Adapter 提供受限 api。 */
(function (window) {
  const CH_EVENT_VIS = 'runtime.visibility';
  const Evt = window.MRREvents || {};

  // P0-2：具体按键名只给官方内置宠物（id 以 official. 开头）
  function isOfficialId(id) {
    return typeof id === 'string' && id.indexOf('official.') === 0;
  }

  class PetHost {
    constructor() {
      // 渲染端设置种子：真实值由主进程 settings-data 同步（旧 renderer.js 的默认值）
      this.settings = {
        fur: '#1c1c1c', iris: '#c9d97d', irisR: '#c9d97d', oddEyes: false, furName: '黑猫',
        pattern: 'solid', fur2: '', fur3: '', earColor: '', earInner: '#d8a3ae',
        tailColor: '', pawColor: '', pupilColor: '', pupilColorR: '', furCustoms: [],
        armEdge: 1, armEdgeColor: '',
        glintShow: true, glintX: -100, glintY: -45, glintSize: 100,
        opacity: 100, scale: 'normal', catSize: 100, sleepMin: 5, whiteEdge: true,
        showSettingsHandle: false,
        showKeyboard: true, showMouse: true, mouseLeft: true,
        highlight: true, holdKey: true, eyeFollow: true, gameFollow: false,
        showLetters: false, showMuzzle: true,
        kbColor: '#33363a', kbHiColor: '#f2a851',
        mouseColor: '#f4f0e1', mouseHiColor: '#f0a35a',
        lock: false, green: false, privacy: false,
        showTypedLetter: true, privacyBadge: true,
        lightweight: false
      };
      this.bus = new window.MRREventBus();
      this.runtime = new window.MRRPetRuntime();
      // 第 10 条：调度器只依赖 AnimationSource 接口；没有接口实现时回退到
      // 现有 adapter.update，保证老脚本顺序/回归桩不受影响。
      this.scheduler = new window.MRRScheduler((dt, now) => {
        const src = this.animationSource;
        if (src && typeof src.update === 'function') { src.update(dt, now); return; }
        const a = this.runtime.adapter;
        if (a && typeof a.update === 'function') a.update(dt, now);
      });
      this.animationSource = null;
      this.currentContainer = null;
      this.manifest = null;            // 当前已装载宠物的 manifest（切换失败回滚用）
      this.errBox = document.getElementById('err');
      // v0.3.2：装载流程串行化。任意时刻只有一个 _doMount 在跑，后续请求排队，
      // 防止快速切换/失败回滚/主进程重发互相交叠造成重复 mount、重复 destroy。
      this._mountChain = Promise.resolve();
      // v0.6.0 Batch 5：还在装载中的请求数。演示事件若撞上装载，先排队等装配完成，
      // 否则会落到旧 pose 钩子上（打字演示看起来「没反应」）。
      this._mountPending = 0;
      // 受限平台 API：适配器能做的只有这些，摸不到 IPC 和文件
      this.api = {
        setInteractive: (v) => window.cat.setInteractive(v),
        openSettings: () => window.cat.openSettings(),
        dragBegin: (x, y) => window.cat.dragBegin(x, y),
        dragEnd: () => window.cat.dragEnd()
      };
    }

    start() {
      // 初始设置
      window.cat.getSettings((saved) => {
        if (saved) Object.assign(this.settings, saved);
        this.syncShell();
        const a = this.runtime.adapter;
        if (a && a.onSettingsChanged) a.onSettingsChanged({});
      });
      // 设置广播
      window.cat.onState((state) => {
        if (!state) return;
        const prev = { ...this.settings };
        Object.assign(this.settings, state);
        this.syncShell();
        const a = this.runtime.adapter;
        if (a && a.onSettingsChanged) a.onSettingsChanged(prev);
      });
      // 键盘钩子启动失败提示（全平台共享 UI）
      window.cat.onKeyError((msg) => {
        if (this.errBox) {
          this.errBox.style.display = 'block';
          this.errBox.textContent = '键盘监听启动失败：' + msg + '（试试以管理员身份运行）';
        }
      });
      // 标准事件流 → 当前宠物
      window.cat.onEvent((event) => {
        if (!event || !event.type) return;
        if (event.type === CH_EVENT_VIS) {
          this.scheduler.setVisible(!!(event.payload && event.payload.visible));
          return;
        }
        // v0.4.3 A5：别人全屏/游戏时降帧（平台级，不发给宠物）
        if (Evt.TYPE && event.type === Evt.TYPE.FRAME_RATE) {
          this.scheduler.setFpsLimit(event.payload && event.payload.fps);
          return;
        }
        // v0.4.3 A2：前台是密码框 → 宠物与键帽整体遮蔽（平台级）
        if (Evt.TYPE && event.type === Evt.TYPE.SECURE) {
          const on = !!(event.payload && event.payload.on);
          try { document.body.classList.toggle('secure', on); } catch (_) { /* 测试桩 */ }
          return;
        }
        // v0.4.3 A6：鼠标三键分色气泡（平台级 UI，不依赖宠物实现）
        if (Evt.TYPE && event.type === Evt.TYPE.MOUSE_BUTTON
            && event.payload && event.payload.state === 'down') {
          this._spawnBubble(event.payload.button);
        }
        // 第 7 条：演示事件——临时跑一次行为，2 秒后由主进程发 end 恢复。
        // 不写设置文件；期间任何真实输入事件都会立刻打断演示。
        if (Evt.TYPE && event.type === Evt.TYPE.DEMO) {
          this._handleDemo(event);
          return;
        }
        if (this._demoToken) this._stopDemo(true);
        // 小只第二批：按键声音（默认关，音量可调；只用 Web Audio 合成，不新增音频资源）
        if (event.type === Evt.TYPE.KEYBOARD_ACTIVITY
            && event.payload && event.payload.state === 'down') {
          this._keyClick();
        }
        // P0-2 能力门控：只分发 manifest.capabilities 里申请过的事件类型；
        // runtime.* 等平台生命周期事件不属能力范围，不经这里。
        const cap = Evt.capabilityFor && Evt.capabilityFor(event.type);
        if (cap && !(this.manifest && Array.isArray(this.manifest.capabilities)
            && this.manifest.capabilities.includes(cap))) {
          return;
        }
        // P0-2 隐私边界：具体按键名（payload.name）只允许官方内置宠物收到，
        // 其它宠物拿到的是剥过 name 的通用事件（hand/keyCategory/state）。
        this.runtime.dispatch(
          (this.allowsKeyDetail || !Evt.stripKeyDetail) ? event : Evt.stripKeyDetail(event)
        );
      });
      // 宠物装载/切换（主进程校验过 manifest 之后才发）
      // behaviors：宠物包里的行为参数（主进程读好并归一化），没带就走 adapter 内置默认
      // v0.6.0 Batch 5：appearance / animations / behaviorTree 是声明式宠物的三件套，
      // 一起透传给适配器；内置宠物拿到也不会用。
      window.cat.onPetLoad(({ manifest, behaviors, appearance, animations, behaviorTree } = {}) => {
        if (manifest) this.mount(manifest, { behaviors, appearance, animations, behaviorTree });
      });
      // 页面自身可见性（主进程 visibility 之外的双路保险）
      document.addEventListener('visibilitychange', () => this.scheduler.sync());
    }

    // 第 7 条：演示.once。用离屏验证钩子（__catPose / __<adapter>Pose / __corgiPose）
    // 临时触发一次行为，不改设置；真实输入或 end 事件都会恢复。
    _pose() {
      if (window.__corgiPose) return window.__corgiPose;
      if (window.__catPose) return window.__catPose;
      const key = Object.keys(window).find((k) => /^__.+Pose$/.test(k)
        && window[k] && typeof window[k] === 'object');
      return key ? window[key] : null;
    }

    _handleDemo(event) {
      const p = event.payload || {};
      if (p.end || !p.kind) { if (p.end) this._stopDemo(false); return; }
      // v0.6.0 Batch 5：切完宠物马上点演示时装载可能还没完成，animationSource 尚未建好。
      // 演示由主进程 2 秒后自动 end，挂到装载链后面补跑一次即可，不要静默落空。
      if (!this.animationSource && this._mountPending > 0) {
        const token = p.token;
        this._mountChain.then(() => {
          if (this._demoToken && this._demoToken !== token) return;   // 已被新的演示顶掉
          this._handleDemo(event);
        });
        return;
      }
      const pose = this._pose();
      if (!pose) return;
      this._stopDemo(true);   // 连点演示时先撤销上一次，避免姿态叠加
      this._demoToken = p.token;
      this._demoRestore = () => {
        if (this.animationSource) { this.animationSource.stop(); return; }
        const cur = this._pose();
        if (!cur) return;
        if (p.kind === 'sleep' && typeof cur.wake === 'function') cur.wake();
        if (p.kind === 'groom' && typeof cur.stopGroom === 'function') cur.stopGroom();
        if ((p.kind === 'pet' || p.kind === 'personality' || p.kind === 'confirm')
            && typeof cur.happy === 'function') cur.happy(false);
      };
      // 第 10 条：有 AnimationSource 时统一走 play()，否则兼容旧 pose 钩子。
      // v0.5：groom / purr / confirm 不在宠物包动画集里，直接走 pose 钩子。
      if (this.animationSource && ['sleep', 'pet', 'typing', 'personality'].includes(p.kind)) {
        const name = p.kind === 'typing' ? 'typing'
          : p.kind === 'personality' ? 'shake'
          : p.kind === 'pet' ? 'happy' : p.kind;
        this.animationSource.play(name);
        return;
      }
      if (p.kind === 'sleep' && typeof pose.sleep === 'function') pose.sleep();
      else if (p.kind === 'pet' && typeof pose.happy === 'function') pose.happy(true);
      else if (p.kind === 'typing' && typeof pose.typing === 'function') pose.typing(true);
      else if (p.kind === 'groom' && typeof pose.groom === 'function') pose.groom('L', false);
      else if (p.kind === 'purr' && typeof pose.mood === 'function') pose.mood('purr');
      else if (p.kind === 'wake' && typeof pose.wake === 'function') pose.wake();
      else if (p.kind === 'confirm') {
        // 第一版只有猫科实现了真正的「抬头盯人」，其它物种回落到摸头反应
        if (typeof pose.confirm === 'function') pose.confirm();
        else if (typeof pose.happy === 'function') pose.happy(true);
      }
      else if (p.kind === 'personality') {
        // 性格演示只在有 shake 钩子的物种上出现（当前：狗狗甩毛）
        if (typeof pose.shake === 'function') pose.shake();
      }
    }

    _stopDemo(interrupted) {
      if (!this._demoToken) return;
      const restore = this._demoRestore;
      this._demoToken = null;
      this._demoRestore = null;
      try { if (restore) restore(); } catch (_) { /* 恢复失败不影响真实输入 */ }
      if (interrupted && this.runtime.adapter && typeof this.runtime.adapter.handleEvent === 'function') {
        // 真实输入已由 EventBus 正常分发，这里不再重复发事件
      }
    }

    // 平台壳层开关：右上角设置入口（v0.3.6 默认关）。
    // 用 body class 控制显示，适配器里的齿轮命中区也读同一个设置。
    syncShell() {
      try {
        document.body.classList.toggle('show-settings-handle', !!this.settings.showSettingsHandle);
        // 小只第二批：悬停变透明（CSS 在 index.html 里只对 SVG 的绘制区域生效）
        document.body.classList.toggle('pet-hover', !!this.settings.hoverFade);
        // v0.4.3 A2：密码框自动遮蔽关掉后，别把上一次的 secure 状态留在身上
        if (!this.settings.autoBlind) document.body.classList.remove('secure');
        this._guardHover();
      } catch (_) { /* 测试桩里没有 body 时静默跳过 */ }
    }

    // v0.4.3 A6：鼠标三键气泡。左=蓝、中=黄、右=橙，从宠物头顶飘一下就走。
    // 只是平台装饰层，不参与宠物事件，所以任何宠物都能用。
    _spawnBubble(button) {
      if (!this.settings || !this.settings.clickBubble) return;
      const key = button === 'left' ? 'left' : button === 'right' ? 'right' : button === 'middle' ? 'middle' : '';
      if (!key) return;
      try {
        let layer = document.getElementById('bubbles');
        if (!layer) return;
        const el = document.createElement('span');
        el.className = 'btn-bubble b-' + key;
        el.textContent = key === 'left' ? 'L' : key === 'middle' ? 'M' : 'R';
        el.style.left = (44 + Math.random() * 14) + '%';
        el.style.top = (6 + Math.random() * 8) + '%';
        layer.appendChild(el);
        setTimeout(() => { try { el.remove(); } catch (_) {} }, 1000);
        // 只保留最近 6 个，连点也不至于铺满屏幕
        while (layer.children.length > 6) layer.removeChild(layer.firstChild);
      } catch (_) { /* 测试桩没有 DOM 时静默跳过 */ }
    }

    // v0.4.2b：透明无边框窗口偶尔收不到「鼠标已离开」的事件，:hover 会卡在透明状态。
    // 这里监听文档级 pointerleave / 窗口 blur，挂 pet-hover-off 把透明度强制拉回；
    // 指针再回到窗口内（pointerenter / pointermove）立刻解除。
    _guardHover() {
      if (this._hoverGuarded) return;
      this._hoverGuarded = true;
      const body = document.body;
      const setOff = (v) => { try { body.classList.toggle('pet-hover-off', !!v); } catch (_) {} };
      try {
        document.addEventListener('pointerleave', () => setOff(true));
        document.addEventListener('pointerenter', () => setOff(false));
        document.addEventListener('pointermove', () => {
          if (body.classList.contains('pet-hover-off')) setOff(false);
        }, { passive: true });
        window.addEventListener('blur', () => setOff(true));
        window.addEventListener('focus', () => setOff(false));
      } catch (_) { /* 非浏览器环境（测试桩）直接跳过 */ }
    }

    // 小只第二批：键盘咔嗒声。默认关；第一次按下去才创建 AudioContext，
    // 避免启动时无故占用音频设备。
    _keyClick() {
      if (!this.settings || !this.settings.keySound) return;
      try {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        if (!this._audio) this._audio = new AC();
        const ctx = this._audio;
        if (ctx.state === 'suspended') ctx.resume();
        const v = Math.max(0, Math.min(100, Number(this.settings.keyVolume == null ? 60 : this.settings.keyVolume)));
        const gain = ctx.createGain();
        gain.gain.value = 0.02 + (v / 100) * 0.12;
        const osc = ctx.createOscillator();
        osc.type = 'triangle';
        osc.frequency.value = 700 + Math.random() * 260;
        osc.connect(gain);
        gain.connect(ctx.destination);
        const t = ctx.currentTime;
        gain.gain.setValueAtTime(gain.gain.value, t);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.055);
        osc.start(t);
        osc.stop(t + 0.06);
      } catch (_) { /* 没有音频设备时静默，不影响键盘动画 */ }
    }

    // 装载结果回报（P1-1）：主进程据此决定是否持久化 activePetId / 回滚。
    // 测试桩没有这个桥时静默跳过。
    _reportLoad(result) {
      try { if (window.cat && typeof window.cat.petLoadResult === 'function') window.cat.petLoadResult(result); }
      catch (_) { /* ignore */ }
    }

    // 挂载（或切换到）一只宠物：对外入口。串行化排队后交给 _doMount。
    // 返回最终是否成功（排队中的请求按顺序依次执行，各自独立报告结果）。
    mount(manifest, opts = {}) {
      const run = this._mountChain.then(() => this._doMount(manifest, opts || {}));
      this._mountPending += 1;
      const done = () => { this._mountPending = Math.max(0, this._mountPending - 1); };
      // 链上吞掉异常，保证后续请求不因前一个失败而被卡死
      this._mountChain = run.then(() => done(), () => done());
      return run;
    }

    // 实际装载流程。回滚责任单一化（v0.3.2）：
    //  - 只有渲染层发起且只发起一次回滚（opts.rollback=true 的装载不再级联）；
    //  - 每次装载只向主进程回报一次最终结果；回滚装载静默（silent），
    //    其结果合并进失败报告的 rolledBack / activeId 字段，由主进程落盘；
    //  - 主进程只在报告 rolledBack=false（渲染层确实恢复不了）时才重发旧宠物，
    //    不再出现“渲染层刚恢复完又被重发一遍”的重复 mount。
    async _doMount(manifest, opts) {
      const adapterId = manifest && manifest.runtime && manifest.runtime.adapter;
      const Adapter = window.MRRAdapters && window.MRRAdapters[adapterId];
      const prevManifest = this.manifest;
      const failId = manifest && manifest.id;
      if (!Adapter) {
        console.error('[host] 找不到适配器实现:', adapterId, '（可用：', Object.keys(window.MRRAdapters || {}).join('/'), '）');
        this._showError(`宠物「${failId}」的适配器不可用`);
        // 旧宠物没有被破坏，原样继续跑；把当前有效状态如实回报，主进程无需重发
        this._reportLoad({ ok: false, id: failId, error: 'adapter-not-found:' + adapterId,
          rolledBack: true, activeId: prevManifest ? prevManifest.id : null });
        return false;
      }
      let newContainer = null;   // 失败清理时也要能拿到（悬挂在外面的动态容器）
      try {
        if (this.runtime.adapter) await this.runtime.destroy();
        // v0.6.0 Batch 5：容器来源分两种——
        // 内置宠物用 Adapter.containerId 指向 index.html 里的静态画布；
        // 声明式宠物没有静态画布，由适配器自建一块 .pet-stage（destroy 时一起摘掉）。
        if (Adapter.containerId) newContainer = document.getElementById(Adapter.containerId);
        else if (typeof Adapter.createContainer === 'function') newContainer = Adapter.createContainer();
        // v0.3.3：把所有宠物画布复位成"只显示目标那一块"。
        // 之前只隐藏 currentContainer，首装（活动宠物是柯基）时 #pet-cat 的静态
        // 标记仍是可见状态，会与柯基叠在一起。
        document.querySelectorAll('.pet-stage').forEach((el) => {
          if (el !== newContainer) el.style.display = 'none';
        });
        if (newContainer) newContainer.style.display = '';
        this.currentContainer = newContainer;
        const adapter = new Adapter();
        // behaviors 只在 PET_LOAD 里带；回滚等内部重挂载沿用上一次的值，避免节奏突然回默认
        const behaviors = opts.behaviors || this.behaviors || null;
        // 声明式三件套同理：切换失败回滚时沿用上一只的，不要回滚出一只白板。
        // 注意：这里只算候选值，装载成功后才写回 this.*，否则失败回滚会拿坏数据再挂一次。
        const declarative = adapterId === 'declarative-svg';
        const appearance = opts.appearance !== undefined ? opts.appearance : this.appearance;
        const animations = opts.animations !== undefined ? opts.animations : this.animations;
        const behaviorTree = opts.behaviorTree !== undefined ? opts.behaviorTree : this.behaviorTree;
        await this.runtime.load(manifest, adapter, {
          scheduler: this.scheduler,
          context: {
            host: this,
            behaviors,
            container: newContainer,
            // 只有声明式适配器需要这三样，内置宠物不塞多余字段
            ...(declarative ? { appearance, animations, behaviorTree } : {})
          }
        });
        // 第 10 条：把 SVG 适配器包成 AnimationSource；以后换 Live2D/Spine 只改工厂。
        if (window.MRRAnimation && typeof window.MRRAnimation.createSource === 'function') {
          if (this.animationSource) this.animationSource.destroy();
          const pose = this._pose();
          this.animationSource = window.MRRAnimation.createSource(
            declarative ? 'declarative' : 'svg', adapter, pose
          );
          this.animationSource.load({ manifest, host: this });
        }
        this.runtime.start();
        if (adapter.onSettingsChanged) adapter.onSettingsChanged({});
        // 到这里才算真的换成了：回滚与下次重挂载都以这组值为准
        this.behaviors = behaviors;
        this.appearance = appearance;
        this.animations = animations;
        this.behaviorTree = behaviorTree;
        this.manifest = manifest;
        this.allowsKeyDetail = isOfficialId(manifest.id);
        this._hideError();
        console.log('[host] 宠物已挂载:', manifest.id, 'adapter:', adapterId);
        if (!opts.silent) this._reportLoad({ ok: true, id: manifest.id });
        return true;
      } catch (e) {
        console.error('[host] 挂载失败:', e);
        const errMsg = String(e && e.message ? e.message : e);
        const msg = '宠物装载失败：' + errMsg;
        // v0.6.0 Batch 5：动态容器在 initialize 之前就建好了，适配器可能还没来得及接管
        // （比如 SVG 清洗一上来就失败）。不摘掉的话每次失败都会在页面上留一块空画布。
        try {
          if (newContainer && newContainer.dataset && newContainer.dataset.dynamic === '1'
              && newContainer.parentNode) newContainer.parentNode.removeChild(newContainer);
        } catch (_) { /* 已经被适配器摘掉了 */ }
        if (this.currentContainer === newContainer) this.currentContainer = null;

        if (opts.rollback) {
          // 回滚装载本身也失败：如实报告，绝不假装恢复成功
          this._showError(msg + '；自动恢复上一只宠物也失败，请重启应用');
          this._reportLoad({ ok: false, id: failId, error: errMsg, rolledBack: false, activeId: null });
          return false;
        }

        // 单一回滚：重建上一只宠物，不留空白窗口（静默装载，不单独报告）
        let rolledBack = false, restoredId = null;
        if (prevManifest && (!manifest || prevManifest.id !== manifest.id)) {
          try {
            rolledBack = await this._doMount(prevManifest, { rollback: true, silent: true });
            restoredId = prevManifest.id;
          } catch (_) { rolledBack = false; }
        }
        this._showError(rolledBack ? msg + '（已恢复上一只宠物）'
                                   : msg + '（自动恢复失败，请重启应用）');
        // 最终失败结果（一次切换只有这一条失败报告）：
        // rolledBack=true 时 activeId 是渲染层实际恢复出的宠物，主进程以它落盘。
        this._reportLoad({ ok: false, id: failId, error: errMsg,
          rolledBack, activeId: rolledBack ? restoredId : null });
        // 返回值语义：请求的宠物是否装载成功——回滚成功也返回 false，
        // 回滚本身的结果只通过 rolledBack/activeId 字段向主进程表达。
        return false;
      }
    }

    _showError(msg) {
      if (this.errBox) {
        this.errBox.style.display = 'block';
        this.errBox.textContent = msg;
      }
    }
    _hideError() {
      if (this.errBox) { this.errBox.style.display = 'none'; this.errBox.textContent = ''; }
    }
  }

  window.MRRPetHost = PetHost;
})(window);
