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
      this.scheduler = new window.MRRScheduler((dt, now) => {
        const a = this.runtime.adapter;
        if (a && typeof a.update === 'function') a.update(dt, now);
      });
      this.currentContainer = null;
      this.manifest = null;            // 当前已装载宠物的 manifest（切换失败回滚用）
      this.errBox = document.getElementById('err');
      // v0.3.2：装载流程串行化。任意时刻只有一个 _doMount 在跑，后续请求排队，
      // 防止快速切换/失败回滚/主进程重发互相交叠造成重复 mount、重复 destroy。
      this._mountChain = Promise.resolve();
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
      window.cat.onPetLoad(({ manifest } = {}) => {
        if (manifest) this.mount(manifest);
      });
      // 页面自身可见性（主进程 visibility 之外的双路保险）
      document.addEventListener('visibilitychange', () => this.scheduler.sync());
    }

    // 平台壳层开关：右上角设置入口（v0.3.6 默认关）。
    // 用 body class 控制显示，适配器里的齿轮命中区也读同一个设置。
    syncShell() {
      try {
        document.body.classList.toggle('show-settings-handle', !!this.settings.showSettingsHandle);
      } catch (_) { /* 测试桩里没有 body 时静默跳过 */ }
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
      // 链上吞掉异常，保证后续请求不因前一个失败而被卡死
      this._mountChain = run.then(() => undefined, () => undefined);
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
      try {
        if (this.runtime.adapter) await this.runtime.destroy();
        const newContainer = document.getElementById(Adapter.containerId);
        // v0.3.3：把所有宠物画布复位成"只显示目标那一块"。
        // 之前只隐藏 currentContainer，首装（活动宠物是柯基）时 #pet-cat 的静态
        // 标记仍是可见状态，会与柯基叠在一起。
        document.querySelectorAll('.pet-stage').forEach((el) => {
          if (el !== newContainer) el.style.display = 'none';
        });
        if (newContainer) newContainer.style.display = '';
        this.currentContainer = newContainer;
        const adapter = new Adapter();
        await this.runtime.load(manifest, adapter, { scheduler: this.scheduler, context: { host: this } });
        this.runtime.start();
        if (adapter.onSettingsChanged) adapter.onSettingsChanged({});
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
