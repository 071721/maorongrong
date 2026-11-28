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
        const a = this.runtime.adapter;
        if (a && a.onSettingsChanged) a.onSettingsChanged({});
      });
      // 设置广播
      window.cat.onState((state) => {
        if (!state) return;
        const prev = { ...this.settings };
        Object.assign(this.settings, state);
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

    // 装载结果回报（P1-1）：主进程据此决定是否持久化 activePetId / 回滚。
    // 测试桩没有这个桥时静默跳过。
    _reportLoad(result) {
      try { if (window.cat && typeof window.cat.petLoadResult === 'function') window.cat.petLoadResult(result); }
      catch (_) { /* ignore */ }
    }

    // 挂载（或切换到）一只宠物；切换时旧的先完整卸载，不残留动画和监听。
    // 失败时自动回滚到上一只宠物（P1-1）：不留空白窗口，并回报失败结果。
    // opts.rollback=true 表示本次本身就是回滚装载，失败后不再级联回滚。
    async mount(manifest, opts = {}) {
      const adapterId = manifest && manifest.runtime && manifest.runtime.adapter;
      const Adapter = window.MRRAdapters && window.MRRAdapters[adapterId];
      if (!Adapter) {
        console.error('[host] 找不到适配器实现:', adapterId, '（可用：', Object.keys(window.MRRAdapters || {}).join('/'), '）');
        this._showError(`宠物「${manifest && manifest.id}」的适配器不可用`);
        this._reportLoad({ ok: false, id: manifest && manifest.id, error: 'adapter-not-found:' + adapterId, rolledBack: false });
        return false;
      }
      const prevManifest = this.manifest;
      try {
        if (this.runtime.adapter) await this.runtime.destroy();
        const newContainer = document.getElementById(Adapter.containerId);
        if (this.currentContainer && this.currentContainer !== newContainer) {
          this.currentContainer.style.display = 'none';
        }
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
        this._reportLoad({ ok: true, id: manifest.id });
        return true;
      } catch (e) {
        console.error('[host] 挂载失败:', e);
        const msg = '宠物装载失败：' + (e && e.message ? e.message : e);
        this._reportLoad({ ok: false, id: manifest && manifest.id, error: String(e && e.message ? e.message : e), rolledBack: false });
        // 回滚：重建上一只宠物，不留空白窗口（回滚装载本身失败就不再级联）
        let rolledBack = false;
        if (!opts.rollback && prevManifest && (!manifest || prevManifest.id !== manifest.id)) {
          try { rolledBack = await this.mount(prevManifest, { rollback: true }); }
          catch (_) { rolledBack = false; }
        }
        this._showError(rolledBack ? msg + '（已恢复上一只宠物）' : msg);
        return rolledBack;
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
