/* 毛茸茸 v0.3 — Pet Host
   渲染层的宠物宿主：管理共享设置、标准事件流、宠物装载与切换。
   旧 window.cat 通道在这里收口，向下只给 Adapter 提供受限 api。 */
(function (window) {
  const CH_EVENT_VIS = 'runtime.visibility';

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
        this.runtime.dispatch(event);
      });
      // 宠物装载/切换（主进程校验过 manifest 之后才发）
      window.cat.onPetLoad(({ manifest } = {}) => {
        if (manifest) this.mount(manifest);
      });
      // 页面自身可见性（主进程 visibility 之外的双路保险）
      document.addEventListener('visibilitychange', () => this.scheduler.sync());
    }

    // 挂载（或切换到）一只宠物；切换时旧的先完整卸载，不残留动画和监听
    async mount(manifest) {
      const adapterId = manifest && manifest.runtime && manifest.runtime.adapter;
      const Adapter = window.MRRAdapters && window.MRRAdapters[adapterId];
      if (!Adapter) {
        console.error('[host] 找不到适配器实现:', adapterId, '（可用：', Object.keys(window.MRRAdapters || {}).join('/'), '）');
        this._showError(`宠物「${manifest && manifest.id}」的适配器不可用`);
        return;
      }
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
        this._hideError();
        console.log('[host] 宠物已挂载:', manifest.id, 'adapter:', adapterId);
      } catch (e) {
        console.error('[host] 挂载失败:', e);
        this._showError('宠物装载失败：' + (e && e.message ? e.message : e));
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
