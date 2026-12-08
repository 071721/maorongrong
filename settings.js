(() => {
  const $ = (id) => document.getElementById(id);
  const I18N = window.CAT_I18N || {
    dict: { 'zh-CN': { t: {}, fur: [] } },
    resolveLang: () => 'zh-CN'
  };
  // 毛色预设：名字走语言包（同下标），这里只存颜色
  const FURS = [
    { fur: '#1c1c1c', fur2: '#3a3a3a', pattern: 'solid', marks: [], iris: '#c9d97d' },
    { fur: '#1c1c1c', fur2: '#3a3a3a', pattern: 'solid', marks: ['paws'], pawColor: '#f7f6f2', iris: '#e8c04a' },
    { fur: '#e8913f', fur2: '#d0801f', pattern: 'solid', marks: ['tabby'], armEdgeColor: '#6e3d17', iris: '#6f8f3f' },
    { fur: '#8d7b62', fur2: '#6f5d47', pattern: 'solid', marks: ['tabby'], armEdgeColor: '#6e3d17', iris: '#8fbf5a' },
    { fur: '#f6f3ea', fur2: '#e09a4d', fur3: '#2b2825', pattern: 'calico', marks: [], tailColor: '#2b2825', armEdgeColor: '#b08a5e', iris: '#d8a93a' },
    { fur: '#f4f1e8', fur2: '#dcd9cf', pattern: 'solid', marks: [], armEdgeColor: '#b08a5e', iris: '#6fa8dc' },
    { fur: '#6f7a88', fur2: '#5d6875', pattern: 'solid', marks: [], armEdgeColor: '#3c4249', iris: '#e8b93a' },
    { fur: '#7b8794', fur2: '#647080', pattern: 'solid', marks: ['paws', 'chest'], pawColor: '#f6f4ee', armEdgeColor: '#3c4249', iris: '#e8b93a' },
    { fur: '#e8913f', fur2: '#d0801f', pattern: 'solid', marks: ['tabby', 'paws', 'chest'], pawColor: '#f8f6ef', armEdgeColor: '#6e3d17', iris: '#6f8f3f' },
    { fur: '#ecd9b0', fur2: '#d8bd8c', pattern: 'solid', marks: ['tabby'], armEdgeColor: '#b08a5e', iris: '#a8752c' },
    { fur: '#d0d3d1', fur2: '#d0d3d1', pattern: 'solid', marks: [], armEdgeColor: '#3c4249', iris: '#3f7f4f' },
    { fur: '#efe3cf', fur2: '#4a3a30', pattern: 'point', marks: [], earColor: '#4a3a30', tailColor: '#4a3a30', pawColor: '#4a3a30', iris: '#6fa8dc' },
    { fur: '#f3e2c8', fur2: '#e0b98c', pattern: 'point', marks: [], earColor: '#c97a42', tailColor: '#c97a42', pawColor: '#e8a878', iris: '#5f92c9' },
    { fur: '#aeb4b0', fur2: '#5c665f', fur3: '#8f968f', pattern: 'mainecoon', marks: [], pawColor: '#f2f1ea', armEdgeColor: '#3c4249', iris: '#8a9a4b' }
  ];
  // 一套毛色的所有字段（套预设时统一清掉没写的项）
  const COLS = ['fur', 'fur2', 'fur3', 'earColor', 'earInner', 'tailColor', 'pawColor', 'chestColor',
    'iris', 'irisR', 'pupilColor', 'pupilColorR', 'pattern', 'marks', 'armEdge', 'armEdgeColor'];
  const DEFAULTS = {
    kbColor: '#33363a', kbHiColor: '#f2a851', mouseColor: '#f4f0e1', mouseHiColor: '#f0a35a',
    iris: '#c9d97d', irisR: '#c9d97d', uiAccent: '#5ec8a6'
  };
  let s = {};
  const PM = window.MRPatterns || {
    normalize: (p, m) => ({ pattern: p || 'solid', marks: Array.isArray(m) ? m : [] }),
    cleanMarks: (m) => (Array.isArray(m) ? m : []),
    BACKGROUNDS: ['solid', 'calico', 'point', 'mainecoon'],
    MARKS: ['paws', 'tabby', 'chest']
  };
  // 纹理解析（老单值也能算）
  const patOf = (src) => PM.normalize(src.pattern, src.marks);
  const marksOf = (src) => patOf(src).marks;
  const samePattern = (a, b) => {
    const A = patOf(a || {}), B = patOf(b || {});
    if (A.pattern !== B.pattern) return false;
    return A.marks.slice().sort().join('|') === B.marks.slice().sort().join('|');
  };

  // ================= 界面主题色 =================
  function hex2rgb(h) {
    const m = /^#?([0-9a-f]{6})$/i.exec(String(h || ''));
    if (!m) return { r: 94, g: 200, b: 166 };
    const n = parseInt(m[1], 16);
    return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
  }
  const toHex = ({ r, g, b }) =>
    '#' + [r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
  const shade = (h, k) => {
    const c = hex2rgb(h);
    return toHex({ r: c.r * k, g: c.g * k, b: c.b * k });
  };
  // 把颜色往白色里混 t（0=原色，1=纯白）
  const tint = (h, t) => {
    const c = hex2rgb(h);
    return toHex({ r: c.r + (255 - c.r) * t, g: c.g + (255 - c.g) * t, b: c.b + (255 - c.b) * t });
  };
  function applyTheme(hex) {
    const accent = /^#?[0-9a-f]{6}$/i.test(hex || '') ? tint(hex, 0) : DEFAULTS.uiAccent;
    const c = hex2rgb(accent);
    const lum = (0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b) / 255;
    const st = document.documentElement.style;
    st.setProperty('--accent', accent);
    st.setProperty('--accent-d', shade(accent, 0.82));
    st.setProperty('--accent-s', tint(accent, 0.84));
    st.setProperty('--on-accent', lum > 0.62 ? '#22302a' : '#ffffff');
    st.setProperty('--bg', tint(accent, 0.945));
    st.setProperty('--bg-bar', tint(accent, 0.90));
    st.setProperty('--line', tint(accent, 0.78));
    st.setProperty('--field', tint(accent, 0.42));
    st.setProperty('--surface', tint(accent, 0.97));
  }

  // ================= 语言 =================
  const systemTag = () => navigator.language || 'zh-CN';
  const resolveLang = () => I18N.resolveLang(s.lang, systemTag());
  let appliedLang = '';
  function T(key) {
    const d = I18N.dict[resolveLang()] || I18N.dict['zh-CN'];
    const base = I18N.dict['zh-CN'].t;
    return (d && d.t && d.t[key] != null) ? d.t[key] : (base[key] != null ? base[key] : key);
  }
  function optGroup(label) {
    const g = document.createElement('optgroup');
    g.label = label;
    return g;
  }
  // 毛色下拉按当前物种变化：猫列猫的花色/预设，狗列狗的品种（都是切换宠物），
  // 不会再出现「切到狗以后毛色里全是猫」的问题。
  function renderFurOptions() {
    const sel = $('fur');
    const keep = sel.value;
    const names = (I18N.dict[resolveLang()] || I18N.dict['zh-CN']).fur || [];
    sel.textContent = '';
    const breeds = petList.filter((p) => speciesOf(p) === activeSpecies);
    if (breeds.length) {
      const g = optGroup(T('grpBreed'));
      breeds.forEach((p) => {
        const o = document.createElement('option');
        o.value = 'b:' + p.id;
        o.textContent = p.breedName || p.name;
        g.appendChild(o);
      });
      sel.appendChild(g);
    }
    // 只有「猫咪」本体支持自定义毛色，其它宠物是固定造型
    if (activeSpecies === 'cat') {
      const g = optGroup(T('grpFur'));
      FURS.forEach((f, i) => {
        // v0.3.6h：缅因猫迁到「种类 / 花色」卡，不再列在毛色下拉（索引对齐保留在 FURS 里供 pickMaine 取参）
        if (f.pattern === 'mainecoon') return;
        const o = document.createElement('option');
        o.value = String(i);
        o.textContent = names[i] || String(i + 1);
        g.appendChild(o);
      });
      sel.appendChild(g);
      (s.furCustoms || []).forEach((c, i) => {
        const o = document.createElement('option');
        o.value = 'c' + i;
        o.textContent = c.name || ('★ ' + (i + 1));
        sel.appendChild(o);
      });
    }
    const oc = document.createElement('option');
    oc.value = 'custom';
    oc.textContent = T('custom');
    sel.appendChild(oc);
    // 当前宠物是某个具体品种时，让它显示在下拉里
    const activeId = lastPetInfo && lastPetInfo.activeId;
    if (activeId && breeds.some((p) => p.id === activeId)) sel.value = 'b:' + activeId;
    else if (keep && [...sel.options].some((o) => o.value === keep)) sel.value = keep;
  }
  let lastPetInfo = null;      // 最近一次宠物列表（换语言时按新语言重画卡片）
  let petList = [];
  let activeSpecies = 'cat';
  let petReady = false;        // 宠物那一区初始化完了才允许重画
  function applyLang() {
    const l = resolveLang();
    appliedLang = l;
    document.documentElement.lang = l;
    document.querySelectorAll('[data-i18n]').forEach((el) => {
      const v = T(el.dataset.i18n);
      if (v != null && v !== '') el.textContent = v;
    });
    document.querySelectorAll('[data-i18n-ph]').forEach((el) => {
      const v = T(el.dataset.i18nPh);
      if (v != null && v !== '') el.placeholder = v;
    });
    document.querySelectorAll('[data-i18n-alt]').forEach((el) => {
      const v = T(el.dataset.i18nAlt);
      if (v != null && v !== '') el.alt = v;
    });
    document.title = T('title');
    renderFurOptions();
    refreshTypingStats();
    if (petReady && lastPetInfo) renderPetCards(lastPetInfo);
  }

  // ---------- 毛色下拉 ----------
  renderFurOptions();
  const furCustom = document.createElement('input');
  furCustom.type = 'color'; furCustom.id = 'furCustom';
  furCustom.style.cssText = 'display:none;width:40px;height:24px;padding:0;border:1px solid var(--line);border-radius:5px;background:none;cursor:pointer;margin-left:6px';
  $('fur').parentNode.appendChild(furCustom);

  function glintLabel() {
    $('glintX-val').textContent = Number(s.glintX) + '%';
    $('glintY-val').textContent = Number(s.glintY) + '%';
    $('glintSize-val').textContent = Number(s.glintSize) + '%';
  }

  function syncUI() {
    if (resolveLang() !== appliedLang) applyLang();
    $('opacity').value = s.opacity;
    $('opacity-val').textContent = s.opacity + '%';
    const cs = Math.max(20, Math.min(150, Number(s.catSize != null ? s.catSize : 100)));
    $('catSize').value = cs;
    $('catSize-val').textContent = cs + '%';
    $('sleepMin').value = String(s.sleepMin);
    $('iris').value = s.iris;
    $('irisR').value = s.irisR || s.iris;
    $('irisR-row').style.display = s.oddEyes ? '' : 'none';
    $('lang').value = s.lang || 'zh-CN';
    $('uiAccent').value = s.uiAccent || DEFAULTS.uiAccent;
    $('glintShow').checked = !!s.glintShow;
    $('glintRows').style.display = s.glintShow ? '' : 'none';
    $('glintX').value = Number(s.glintX != null ? s.glintX : -100);
    $('glintY').value = Number(s.glintY != null ? s.glintY : -45);
    $('glintSize').value = Number(s.glintSize != null ? s.glintSize : 100);
    glintLabel();
    applyTheme(s.uiAccent || DEFAULTS.uiAccent);
    const idx = FURS.findIndex((f) => String(f.fur).toLowerCase() === String(s.fur).toLowerCase()
      && samePattern(f, s));
    // 命不中预设时，再看是不是自己存的某一套，让它显示存档名而不是「自定义…」
    const cIdx = idx < 0 ? (s.furCustoms || []).findIndex((c) =>
      String(c.fur || '').toLowerCase() === String(s.fur || '').toLowerCase()
      && samePattern(c, s)
      && String(c.fur2 || '') === String(s.fur2 || '')) : -1;
    furCustom.style.display = 'none';
    // 当前选的是品种（b:）时别用颜色预设覆盖它；狗物种下没有这些预设
    const furSel = $('fur');
    const keepBreed = furSel.value && furSel.value.indexOf('b:') === 0;
    if (!keepBreed) {
      if (idx >= 0 && [...furSel.options].some((o) => o.value === String(idx))) furSel.value = String(idx);
      else if (cIdx >= 0 && [...furSel.options].some((o) => o.value === 'c' + cIdx)) furSel.value = 'c' + cIdx;
      else furSel.value = 'custom';
    }
    renderPatternUI();
    $('furMain').value = s.fur || '#1c1c1c';
    $('earColor').value = s.earColor || s.fur || '#1c1c1c';
    $('earInner').value = s.earInner || '#d8a3ae';
    $('tailColor').value = s.tailColor || s.fur || '#1c1c1c';
    $('pawColor').value = s.pawColor || s.fur || '#1c1c1c';
    $('chestColor').value = s.chestColor || s.pawColor || s.fur || '#f7f4ea';
    $('pupil').value = s.pupilColor || '#111111';
    $('pupilR').value = s.pupilColorR || s.pupilColor || '#111111';
    ['whiteEdge','showSettingsHandle','showKeyboard','showMouse','mouseLeft','highlight','holdKey',
     'gameFollow','showLetters','showMuzzle','oddEyes','lock','lockPet','alwaysOnTop','fsDodge','hotkeys','green','autoLaunch','desktopShortcut',
     'autoUpdate','privacy','showTypedLetter','privacyBadge','typingStats','lightweight','activeKeysOnly',
     // v0.4.3 A 级
     'clickBubble','gameLowFps','autoBlind','obsSource','controlEnabled'].forEach((k) => { $(k).checked = !!s[k]; });
    // v0.4.3 A1：OBS 端口行只在开启时显示，地址跟着端口走
    $('obsPortRow').style.display = s.obsSource ? '' : 'none';
    const op = Math.max(1024, Math.min(65535, Number(s.obsPort != null ? s.obsPort : 27421)));
    $('obsPort').value = op;
    $('obsUrl').textContent = 'http://127.0.0.1:' + op + '/';
    // v0.5 C11：本地控制面（端口 + 令牌 + 验证地址）
    $('controlRow').style.display = s.controlEnabled ? '' : 'none';
    const cp = Math.max(1024, Math.min(65535, Number(s.controlPort != null ? s.controlPort : 27422)));
    $('controlPort').value = cp;
    const tk = s.controlToken || '';
    $('controlToken').textContent = tk || '--------';
    $('controlProbe').style.display = s.controlEnabled && tk ? '' : 'none';
    $('controlProbe').textContent = s.controlEnabled && tk
      ? 'curl -H "X-MR-Token: ' + tk + '" http://127.0.0.1:' + cp + '/v1/ping' + T('controlProbeTip')
      : '';
    ['kbColor','kbHiColor','mouseColor','mouseHiColor'].forEach((k) => { $(k).value = s[k]; });
    $('privacyShortcut').value = s.privacyShortcut || 'Control+Alt+P';
    $('gameHint').style.display = s.gameFollow ? 'block' : 'none';
    // 小只 1.1.6：鼠标跟随幅度 / 按键声音
    const fr = Math.max(0, Math.min(200, Number(s.followRange != null ? s.followRange : 100)));
    $('followRange').value = fr;
    $('followRange-val').textContent = fr + '%';
    $('followRange').disabled = !s.eyeFollow;
    $('keySound').checked = !!s.keySound;
    $('keyVolumeRow').style.display = s.keySound ? '' : 'none';
    const kv = Math.max(0, Math.min(100, Number(s.keyVolume != null ? s.keyVolume : 60)));
    $('keyVolume').value = kv;
    $('keyVolume-val').textContent = kv + '%';
    $('earFold').value = s.earFold || 'off';
    // v0.4.5 B7：键盘布局
    $('keyboardLayout').value = s.keyboardLayout === 'full' ? 'full' : 'compact';
    $('hoverFade').checked = !!s.hoverFade;
    $('activeKeysRows').style.display = s.activeKeysOnly ? '' : 'none';
    renderActiveKeys();
    refreshTypingStats();
  }

  function push(patch) {
    Object.assign(s, patch);
    const r = window.cat.applySettings(patch);
    // v0.6 P0-2：写盘失败要当场告诉用户（主进程返回 false），不能默默当成功
    if (r && typeof r.then === 'function') {
      r.then((ok) => { if (ok === false) toast(T('saveFailed')); }).catch(() => { /* 通道异常就算了 */ });
    }
  }
  function bindChk(id) {
    $(id).addEventListener('change', (e) => push({ [id]: e.target.checked }));
  }
  ['whiteEdge','showSettingsHandle','showKeyboard','showMouse','mouseLeft','highlight','holdKey',
   'gameFollow','showLetters','showMuzzle','oddEyes','lock','lockPet','alwaysOnTop','fsDodge','hotkeys','autoLaunch',
   'autoUpdate','privacy','showTypedLetter','privacyBadge','typingStats','lightweight','hoverFade',
   // v0.4.3 A 级：鼠标气泡 / 游戏降帧 / 密码框遮蔽
   'clickBubble','gameLowFps','autoBlind'].forEach(bindChk);
  // v0.4.3 A1：OBS 透明源开关 + 端口
  $('obsSource').addEventListener('change', (e) => {
    const on = e.target.checked;
    push({ obsSource: on });
    $('obsPortRow').style.display = on ? '' : 'none';
  });
  $('obsPort').addEventListener('change', (e) => {
    const v = Math.max(1024, Math.min(65535, Number(e.target.value) || 27421));
    e.target.value = v;
    $('obsUrl').textContent = 'http://127.0.0.1:' + v + '/';
    push({ obsPort: v });
  });
  $('obsPort').addEventListener('input', (e) => {
    const v = Math.max(1024, Math.min(65535, Number(e.target.value) || 27421));
    $('obsUrl').textContent = 'http://127.0.0.1:' + v + '/';
  });
  // v0.5 C11：本地控制面开关 / 端口 / 令牌复制
  $('controlEnabled').addEventListener('change', (e) => {
    const on = e.target.checked;
    push({ controlEnabled: on });
    $('controlRow').style.display = on ? '' : 'none';
    // 打开时主进程会换新令牌并广播，syncUI 会跟着刷新
  });
  $('controlPort').addEventListener('change', (e) => {
    const v = Math.max(1024, Math.min(65535, Number(e.target.value) || 27422));
    e.target.value = v;
    push({ controlPort: v });
  });
  $('copyToken').addEventListener('click', () => {
    const tk = s.controlToken || $('controlToken').textContent || '';
    if (!tk || tk === '--------') { toast(T('controlTokenEmpty')); return; }
    const ok = () => toast(T('controlTokenCopied'));
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(tk).then(ok).catch(ok);
    } else ok();
  });
  // 桌面快捷方式（v0.4.2）：主进程负责建/删 lnk，失败会回滚开关并回一条结果
  $('desktopShortcut').addEventListener('change', (e) => push({ desktopShortcut: e.target.checked }));
  if (window.cat.onDesktopShortcutResult) window.cat.onDesktopShortcutResult((res) => {
    if (res && !res.ok) { toast(T('desktopShortcutFail')); syncUI(); }
    else if (res && res.ok) toast(T(res.on ? 'desktopShortcutOn' : 'desktopShortcutOff'));
  });
  // 绿幕联动：开绿幕时强制关掉键帽字母，避免直播时露出输入内容（小只 1.1.5 同款修复）
  $('green').addEventListener('change', (e) => {
    const on = e.target.checked;
    const patch = { green: on };
    if (on && s.showLetters) { patch.showLetters = false; toast(T('greenLettersHint')); }
    push(patch);
    syncUI();
  });
  $('activeKeysOnly').addEventListener('change', (e) => {
    $('activeKeysRows').style.display = e.target.checked ? '' : 'none';
    push({ activeKeysOnly: e.target.checked });
  });

  // ================= 生效按键：点击输入框捕获按键，芯片可删 =================
  function keyNameFromEvent(e) {
    const k = e.key;
    if (!k) return null;
    if (k === ' ') return 'space';
    if (k.length === 1) return k.toLowerCase();
    if (['Control', 'Alt', 'Shift', 'Meta', 'CapsLock', 'NumLock', 'ScrollLock',
         'Dead', 'Unidentified'].includes(k)) return null;
    return k.toLowerCase();   // ArrowUp → arrowup、Enter → enter…
  }
  function renderActiveKeys() {
    const host = $('activeKeyChips');
    host.textContent = '';
    const list = Array.isArray(s.activeKeys) ? s.activeKeys : [];
    if (!list.length) {
      const p = document.createElement('span');
      p.className = 'hint';
      p.setAttribute('data-i18n', 'activeKeysEmpty');
      p.textContent = (I18N.dict[resolveLang()] || I18N.dict['zh-CN']).t.activeKeysEmpty || '';
      host.appendChild(p);
      return;
    }
    list.forEach((name) => {
      const chip = document.createElement('span');
      chip.style.cssText = 'display:inline-flex;align-items:center;gap:4px;padding:2px 8px;border-radius:10px;'
        + 'background:var(--accent-s,#eee);font-size:12px;line-height:20px';
      const label = document.createElement('b');
      label.textContent = name;
      const del = document.createElement('button');
      del.type = 'button';
      del.textContent = '×';
      del.style.cssText = 'border:0;background:none;cursor:pointer;font-size:13px;line-height:1;padding:0 2px;color:inherit';
      del.addEventListener('click', () => {
        push({ activeKeys: list.filter((x) => x !== name) });
        renderActiveKeys();
      });
      chip.appendChild(label);
      chip.appendChild(del);
      host.appendChild(chip);
    });
  }
  $('activeKeyInput').addEventListener('keydown', (e) => {
    e.preventDefault();
    const name = keyNameFromEvent(e);
    if (!name) return;
    const list = Array.isArray(s.activeKeys) ? s.activeKeys : [];
    if (!list.includes(name) && list.length < 16) {
      push({ activeKeys: list.concat(name) });
      renderActiveKeys();
    }
  });
  $('checkUpdate').addEventListener('click', () => window.cat.checkUpdate());

  function refreshTypingStats() {
    if (!window.cat || !window.cat.getTypingCount) return;
    window.cat.getTypingCount().then(({ count, enabled }) => {
      const n = Number(count) || 0;
      $('typingCount').textContent = n.toLocaleString();
      $('typingRows').style.display = enabled ? '' : 'none';
      const list = (I18N.dict[resolveLang()] || I18N.dict['zh-CN']).t.typingMetaphors || [];
      const pool = list.filter((x) => n >= x.n);
      const pick = pool.length ? pool[Math.floor(Math.random() * pool.length)] : { text: '' };
      $('typingMetaphor').textContent = String(pick.text).replace('{n}', n.toLocaleString());
    }).catch(() => {});
  }
  $('typingStats').addEventListener('change', refreshTypingStats);
  $('typingMore').addEventListener('click', refreshTypingStats);

  $('glintShow').addEventListener('change', (e) => {
    $('glintRows').style.display = e.target.checked ? '' : 'none';
    push({ glintShow: e.target.checked });
  });
  [['glintX', 'glintX'], ['glintY', 'glintY'], ['glintSize', 'glintSize']].forEach(([id, key]) => {
    $(id).addEventListener('input', (e) => {
      s[key] = Number(e.target.value);
      glintLabel();
      window.cat.applySettings({ [key]: Number(e.target.value) });
    });
  });

  $('opacity').addEventListener('input', (e) => {
    const v = Number(e.target.value);
    $('opacity-val').textContent = v + '%';
    s.opacity = v;
    window.cat.applySettings({ opacity: v });
  });
  $('catSize').addEventListener('input', (e) => {
    const v = Number(e.target.value);
    $('catSize-val').textContent = v + '%';
    s.catSize = v;
    window.cat.applySettings({ catSize: v });
  });
  $('sleepMin').addEventListener('change', (e) => push({ sleepMin: Number(e.target.value) }));
  // 小只第二批：跟随幅度 / 按键声音与音量 / 折耳
  $('followRange').addEventListener('input', (e) => {
    const v = Number(e.target.value);
    $('followRange-val').textContent = v + '%';
    s.followRange = v;
    window.cat.applySettings({ followRange: v });
  });
  $('keySound').addEventListener('change', (e) => {
    $('keyVolumeRow').style.display = e.target.checked ? '' : 'none';
    push({ keySound: e.target.checked });
  });
  $('keyVolume').addEventListener('input', (e) => {
    const v = Number(e.target.value);
    $('keyVolume-val').textContent = v + '%';
    s.keyVolume = v;
    window.cat.applySettings({ keyVolume: v });
  });
  $('earFold').addEventListener('change', (e) => push({ earFold: e.target.value }));
  // v0.4.5 B7：键盘布局切换（compact 65% / full 108）
  $('keyboardLayout').addEventListener('change', (e) => push({ keyboardLayout: e.target.value }));
  // ---------- 宠物切换：猫 / 狗两张物种卡 + 该物种下的花色 ----------
  // 主进程是唯一权威：这里只发请求，等 pet:active 广播回来再更新界面。
  // 无毛猫、豹猫、布偶猫、阿比西尼亚猫都是「猫咪」这个物种下的花色，
  // 不占独立的卡片；狗狗目前只有柯基一个花色，但走同一套子选择逻辑。
  const PET_THUMB = {
    cat: 'assets/pets/cat.png', corgi: 'assets/pets/corgi.png',
    sphynx: 'assets/pets/sphynx.png', bengal: 'assets/pets/bengal.png',
    ragdoll: 'assets/pets/ragdoll.png', abyssinian: 'assets/pets/abyssinian.png',
    shiba: 'assets/pets/shiba.png', husky: 'assets/pets/husky.png',
    golden: 'assets/pets/golden.png', samoyed: 'assets/pets/samoyed.png',
    bordercollie: 'assets/pets/bordercollie.png', australian: 'assets/pets/australian.png',
    germanshepherd: 'assets/pets/germanshepherd.png', rural: 'assets/pets/rural.png',
    poodle: 'assets/pets/poodle.png', bichon: 'assets/pets/bichon.png'
  };
  const SPECIES = [
    { key: 'cat', label: 'speciesCat' },
    { key: 'dog', label: 'speciesDog' },
    // v0.6.0 Batch 1：第三方物种（fox / panda…）单开一栏，不再归进「猫咪」
    { key: 'other', label: 'speciesOther' }
  ];
  let petSwitching = false;

  // 官方 cat/dog 原样，其余物种一律「第三方」
  const speciesOf = (p) => {
    const sp = p && p.species;
    if (sp === 'dog') return 'dog';
    if (sp == null || sp === 'cat') return 'cat';
    return 'other';
  };
  function thumbOf(p) {
    // v0.6.0 Batch 6：第三方包自带预览图（data URL）就用它，没有再按品种回落内置图。
    if (p && typeof p === 'object') {
      if (typeof p.preview === 'string' && p.preview) return p.preview;
      const seg = String(p.id || '').split('.')[1] || '';
      return PET_THUMB[seg] || PET_THUMB.cat;
    }
    const seg = String(p || '').split('.')[1] || '';
    return PET_THUMB[seg] || PET_THUMB.cat;
  }
  function currentIn(sp) {
    const activeId = lastPetInfo && lastPetInfo.activeId;
    return petList.find((p) => speciesOf(p) === sp && p.id === activeId)
      || petList.find((p) => speciesOf(p) === sp) || null;
  }
  function paintPetCards(activeId) {
    const grid = $('petGrid');
    const breeds = $('breedGrid');
    if (grid) {
      [...grid.children].forEach((b) => {
        const sp = b.dataset.species;
        const on = sp === activeSpecies;
        b.classList.toggle('on', on);
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
        b.disabled = petSwitching;
        const pet = currentIn(sp);
        const pick = b.querySelector('.pick');
        if (pick) pick.textContent = on ? T('petInUse') : T('petUse');
        const state = b.querySelector('.pstate');
        if (state) {
          const breed = (pet && (pet.breedName || pet.name)) || T('petState');
          state.textContent = breed + ' · ' + T('petState');
        }
        const thumb = b.querySelector('.thumb');
        if (thumb && pet) {
          thumb.style.backgroundImage = 'url("' + thumbOf(pet) + '"), '
            + 'linear-gradient(180deg, #ffffff 0%, var(--accent-s) 190%)';
        }
      });
    }
    if (breeds) {
      // 缅因猫是独立宠物（A 档：复用猫咪画布与造型，但卡片、选中态、外观记忆都独立）。
      const maine = activeId === 'official.cat.default' && s.pattern === 'mainecoon';
      const chipId = maine ? 'pattern:mainecoon' : activeId;
      [...breeds.children].forEach((b) => {
        const on = b.dataset.id === chipId;
        b.classList.toggle('on', on);
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
        b.disabled = petSwitching;
        const lab = b.querySelector('.bname');
        if (lab) lab.textContent = (on ? '✓ ' : '') + (b.dataset.name || '');
      });
      // 名字放在 thumb 的 title 里由下面 render 时写入，这里只补「当前」标记
    }
    // 外观页按物种/宠物分区：狗不使用猫的花色设置；缅因猫造型固定，也不显示花色区。
    // v0.6.0：第三方栏（other）同样不显示花色——那些字段只对内置猫画布有意义。
    const dog = activeSpecies === 'dog';
    const nonCat = activeSpecies !== 'cat';
    const maine = activeId === 'official.cat.default' && s.pattern === 'mainecoon';
    const furSec = $('furSection'); if (furSec) furSec.style.display = (nonCat || maine) ? 'none' : '';
    const dogHint = $('furDogHint'); if (dogHint) dogHint.style.display = dog ? '' : 'none';
    const maineHint = $('maineHint'); if (maineHint) maineHint.style.display = maine ? '' : 'none';
    const patRow = $('patternRow'); if (patRow) patRow.style.display = nonCat ? 'none' : '';
    // 甩毛演示移到宠物页「行为演示」；目前只有狗有甩毛，按物种显示。
    const demoRow = $('personalityDemoRow'); if (demoRow) demoRow.style.display = dog ? '' : 'none';
  }
  function renderPetCards(info) {
    if (!info) return;
    if (Array.isArray(info.pets)) petList = info.pets;
    lastPetInfo = { ...info, pets: petList };
    if (info.activeId) {
      const p = petList.find((x) => x.id === info.activeId);
      activeSpecies = speciesOf(p) || 'cat';
    }
    // 物种/花色变了，外观页的毛色下拉要跟着换（狗不再显示猫的毛色）
    renderFurOptions();
    const grid = $('petGrid');
    if (grid) {
      const sig = SPECIES.map((sp) => sp.key + ':' + T(sp.label)).join('|')
        + '#' + T('petUse') + T('petInUse') + T('petState');
      if (grid.dataset.sig !== sig) {
        grid.textContent = '';
        SPECIES.forEach((sp) => {
          const card = document.createElement('button');
          card.type = 'button';
          card.className = 'petcard';
          card.dataset.species = sp.key;
          card.innerHTML = '<span class="thumb"></span>'
            + '<span class="meta"><span class="pname"></span><span class="pstate"></span></span>'
            + '<span class="pick"></span>';
          card.querySelector('.pname').textContent = T(sp.label);
          card.addEventListener('click', () => {
            const p = currentIn(sp.key);
            if (p) pickPet(p.id);
          });
          grid.appendChild(card);
        });
        grid.dataset.sig = sig;
      }
    }
    const breeds = $('breedGrid');
    if (breeds) {
      const items = petList.filter((p) => speciesOf(p) === activeSpecies);
      const sig = activeSpecies + '#' + items.map((p) => p.id + ':' + (p.breedName || p.name)).join('|')
        + '#' + T('petInUse') + T('petUse') + '#maine';
      if (breeds.dataset.sig !== sig) {
        breeds.textContent = '';
        items.forEach((p) => {
          const chip = document.createElement('button');
          chip.type = 'button';
          chip.className = 'breed-chip';
          chip.dataset.id = p.id;
          chip.dataset.name = p.breedName || p.name;
          chip.title = p.name;
          chip.innerHTML = '<span class="bthumb"></span><span class="bname"></span>';
          const thumb = chip.querySelector('.bthumb');
          thumb.style.backgroundImage = 'url("' + thumbOf(p) + '")';
          chip.querySelector('.bname').textContent = p.breedName || p.name;
          chip.addEventListener('click', () => pickPet(p.id));
          breeds.appendChild(chip);
        });
        // 缅因猫：独立宠物项（A 档）。卡片名不带任何「猫咪花色」后缀，
        // 位置紧随「猫咪」，选中时只亮它自己。
        if (activeSpecies === 'cat') {
          const chip = document.createElement('button');
          chip.type = 'button';
          chip.className = 'breed-chip';
          chip.dataset.id = 'pattern:mainecoon';
          chip.dataset.name = T('breedMaine');
          chip.title = T('breedMaine');
          chip.innerHTML = '<span class="bthumb"></span><span class="bname"></span>';
          chip.querySelector('.bthumb').style.backgroundImage = 'url("assets/pets/mainecoon.png")';
          chip.querySelector('.bname').textContent = T('breedMaine');
          chip.addEventListener('click', pickMaine);
          breeds.appendChild(chip);
        }
        breeds.dataset.sig = sig;
      }
    }
    if (info.activeId) paintPetCards(info.activeId);
    else if (!petSwitching) paintPetCards(null);
    if (info.error) {
      petSwitching = false;
      paintPetCards(info.activeId);
      const failed = petList.find((p) => p.id === info.failedId);
      toast(T('petSwitchFailed').replace('{name}', failed ? failed.name : ''));
    }
    renderUserPets();
  }

  // 第三批：自己装的宠物包列表（内置的不出现在这里）
  function renderUserPets() {
    const box = $('userPetList');
    if (!box) return;
    const users = (petList || []).filter((p) => p.source === 'user');
    box.textContent = '';
    box.style.display = users.length ? '' : 'none';
    users.forEach((p) => {
      const row = document.createElement('div');
      row.className = 'up-row';
      const nm = document.createElement('span');
      nm.textContent = (p.breedName || p.name) + ' · ' + p.id;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn-mini';
      btn.textContent = T('petUninstall');
      btn.addEventListener('click', async () => {
        if (!window.confirm(T('petUninstallConfirm'))) return;
        const r = window.cat.uninstallPet ? await window.cat.uninstallPet(p.id) : null;
        if (r && r.ok) toast(T('petUninstallOk'));
        else if (r && r.removed) toast(T('petUninstallPartial'));
        else toast(T('petInstallFail') + ((r && r.reason) || ''));
      });
      row.appendChild(nm);
      row.appendChild(btn);
      box.appendChild(row);
    });
  }
  const installPetBtn = $('installPetBtn');
  if (installPetBtn && window.cat.installPet) {
    installPetBtn.addEventListener('click', async () => {
      const r = await window.cat.installPet();
      if (!r || r.canceled) return;
      if (r.ok) toast(T('petInstallOk').replace('{name}', r.id));
      else toast(T('petInstallFail') + (r.reason || ''));
    });
  }
  function pickPet(id) {
    if (!id || petSwitching) return;
    if (id === 'pattern:mainecoon') { pickMaine(); return; }
    const cur = document.querySelector('#breedGrid .breed-chip.on');
    if (cur && cur.dataset.id === id) return;   // 已经是当前花色，不用再切
    // 离开缅因猫：恢复进入前的猫咪外观（A 档：缅因猫有自己的独立外观记忆）
    if (s.pattern === 'mainecoon') restoreCatLook();
    if (id === (lastPetInfo && lastPetInfo.activeId)) { paintPetCards(id); return; }
    petSwitching = true;
    [...document.querySelectorAll('#petGrid .petcard, #breedGrid .breed-chip')]
      .forEach((b) => { b.disabled = true; });
    toast(T('petSwitching'));
    window.cat.switchPet(id);
  }
  // 缅因猫（A 档）：独立宠物项，复用猫咪画布与造型；进入时记下猫咪原外观，
  // 退出时恢复，避免把大体型或缅因毛色带到别的宠物上。
  let pendingMaine = false;
  let catLookBackup = null;
  function snapshotCatLook() {
    const o = { furName: s.furName };
    COLS.forEach((k) => { o[k] = s[k]; });
    return o;
  }
  function restoreCatLook() {
    const back = catLookBackup;
    catLookBackup = null;
    if (back) { applyFurSet(back, back.furName || T('custom')); return; }
    // 没有记录（例如启动时就停在缅因猫）：回到默认黑猫，而不是留下缅因灰
    const names = (I18N.dict[resolveLang()] || I18N.dict['zh-CN']).fur || [];
    applyFurSet(FURS[0], names[0] || T('custom'));
  }
  function maineFurSet() {
    const p = FURS.find((f) => f.pattern === 'mainecoon') || {};
    return {
      fur: p.fur || '#aeb4b0',
      fur2: p.fur2 || '', fur3: p.fur3 || '',
      earColor: '', earInner: '', tailColor: '',
      pawColor: p.pawColor || '',
      chestColor: '',
      pattern: 'mainecoon',
      marks: [],
      iris: p.iris || DEFAULTS.iris,
      irisR: p.iris || DEFAULTS.iris,
      pupilColor: '', pupilColorR: '',
      armEdge: 1, armEdgeColor: p.armEdgeColor || '',
      furName: T('breedMaine')
    };
  }
  function pickMaine() {
    if (petSwitching) return;
    const activeId = lastPetInfo && lastPetInfo.activeId;
    if (s.pattern === 'mainecoon') {
      // 再点一次当前卡片 = 退出缅因猫，回到进入前的猫咪外观
      if (activeId === 'official.cat.default') {
        restoreCatLook();
        toast(T('maineCancel'));
        paintPetCards(activeId);
      }
      return;
    }
    if (activeId === 'official.cat.default') {
      catLookBackup = snapshotCatLook();
      applyFurSet(maineFurSet(), T('breedMaine'));
      toast(T('maineApply'));
      paintPetCards(activeId);
      return;
    }
    catLookBackup = snapshotCatLook();
    pendingMaine = true;
    pickPet('official.cat.default');
  }
  window.cat.onPetActive((info) => {
    // 成功切到目标 / 失败回退 / 首次推送，都会走到这里
    if (info && info.activeId) petSwitching = false;
    // 从别的宠物切回猫咪包后补上缅因猫造型
    if (pendingMaine && info && info.activeId === 'official.cat.default') {
      pendingMaine = false;
      applyFurSet(maineFurSet(), T('breedMaine'));
    } else if (pendingMaine && info && info.error) {
      pendingMaine = false;   // 切换失败就不强改外观
      catLookBackup = null;
    }
    renderPetCards(info);
  });
  petReady = true;
  if (window.cat.getPets) window.cat.getPets().then(renderPetCards).catch(() => {});

  // ---------- 左侧分区导航 ----------
  const pages = [...document.querySelectorAll('.page')];
  const navItems = [...document.querySelectorAll('.navitem')];
  function showPage(name) {
    if (!pages.some((p) => p.dataset.page === name)) name = 'pet';
    pages.forEach((p) => p.classList.toggle('on', p.dataset.page === name));
    navItems.forEach((n) => n.classList.toggle('on', n.dataset.page === name));
    const sc = $('scroll');
    if (sc) sc.scrollTop = 0;
    // 打开「帮助与反馈」才取一次更新公告（不做后台定时联网）
    if (name === 'help') loadUpdateNotes();
  }
  navItems.forEach((n) => n.addEventListener('click', () => showPage(n.dataset.page)));
  showPage('pet');

  // ---------- 侧栏搜索（v0.7.0）：扫「分组 + 条目名」建索引，点结果跳到对应那一行 ----------
  const navEl = $('nav');
  const sInput = $('navSearch');
  const sClear = $('navClear');
  const sRes = $('sres');
  let sIdx = null;
  let sIdxLang = '';

  // 提示文字（p.hint）不当跳转目标，但挂到上一个条目当「关键词」，
  // 这样搜「绿幕」之外的「色度键」「抠像」也能找到对应开关。
  function hintAfter(node) {
    const nx = node.nextElementSibling;
    return nx && nx.classList.contains('hint') ? nx.textContent.trim() : '';
  }

  function collectRows(el, pageId, pageTtl, group, ctx) {
    [...el.children].forEach((ch) => {
      if (ch.classList.contains('grp-hd')) { group = ch.textContent.trim(); ctx = ''; return; }
      // 开关行本身就是一条设置项（绿幕、锁定、自动更新…），必须能搜到
      if (ch.tagName === 'LABEL' && ch.classList.contains('chk')) {
        const sp = ch.querySelector('span');
        const text = sp ? sp.textContent.trim() : ch.textContent.trim();
        if (text) {
          sIdx.push({
            page: pageId, pageTtl, group, ctx: '',
            name: text, keys: hintAfter(ch), el: ch, kind: 'chk'
          });
        }
        ctx = text;                   // 供后面同组 .row 当上下文（如两个「端口」）
        return;
      }
      if (ch.classList.contains('row')) {
        const lbl = ch.querySelector('.lbl');
        const name = lbl ? lbl.textContent.trim() : '';
        // 冒号后面的解释太长，只取前半句当上下文
        const c = ctx ? ctx.split(/[：:]/)[0].trim() : '';
        if (name) sIdx.push({ page: pageId, pageTtl, group, ctx: c, name, keys: hintAfter(ch), el: ch, kind: 'row' });
        return;                       // 行内不再往下扫，免得把控件文字当成条目
      }
      if (ch.classList.contains('page-hd')) return;
      collectRows(ch, pageId, pageTtl, group, ctx);
    });
  }
  function buildSearchIndex() {
    sIdx = [];
    pages.forEach((pg) => {
      const ttlEl = pg.querySelector('.page-hd h1');
      const ttl = ttlEl ? ttlEl.textContent.trim() : pg.dataset.page;
      collectRows(pg, pg.dataset.page, ttl, '', '');
    });
    sIdxLang = resolveLang();
  }
  const normTxt = (s) => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();

  function runSearch(raw) {
    const q = normTxt(raw);
    if (!sIdx || sIdxLang !== resolveLang()) buildSearchIndex();
    sClear.classList.toggle('on', !!q);
    sRes.textContent = '';
    if (!q) {
      sRes.classList.remove('on');
      navEl.classList.remove('srch');
      return;
    }
    navEl.classList.add('srch');
    // 排序：条目名命中 > 分组/所属开关/页名命中 > 只命中提示词（hint），同级保持文档顺序
    const scored = sIdx.map((it, i) => {
      const inName = normTxt(it.name).includes(q);
      const inMeta = normTxt(`${it.ctx} ${it.group} ${it.pageTtl}`).includes(q);
      const inKeys = normTxt(it.keys || '').includes(q);
      return { it, i, s: inName ? 0 : (inMeta ? 1 : (inKeys ? 2 : 9)) };
    }).filter((x) => x.s < 9).sort((a, b) => (a.s - b.s) || (a.i - b.i));
    const hits = scored.map((x) => x.it);
    if (!hits.length) {
      const none = document.createElement('div');
      none.className = 'snone';
      none.textContent = T('searchNone');
      sRes.appendChild(none);
    } else {
      hits.slice(0, 12).forEach((it) => {
        const d = document.createElement('div');
        d.className = 'sres';
        d.innerHTML = '<span></span><span class="sw"><span class="st"></span><span class="sg"></span></span>';
        d.querySelector('.st').textContent = it.name.split(/[：:]/)[0].trim() || it.name;
        // 开关项显示所属分组；.row 项优先显示所属开关（如两个「端口」）
        const base = (it.kind === 'row' ? (it.ctx || it.group) : it.group);
        d.querySelector('.sg').textContent = base ? `${base} · ${it.pageTtl}` : it.pageTtl;
        d.addEventListener('click', () => gotoHit(it));
        sRes.appendChild(d);
      });
    }
    sRes.classList.add('on');
  }

  function gotoHit(it) {
    showPage(it.page);
    sInput.value = '';
    runSearch('');
    requestAnimationFrame(() => {
      it.el.scrollIntoView({ block: 'center' });
      it.el.classList.remove('flash');
      void it.el.offsetWidth;              // 读一次布局，让动画能重放
      it.el.classList.add('flash');
      setTimeout(() => it.el.classList.remove('flash'), 1600);
    });
  }

  sInput.addEventListener('input', (e) => runSearch(e.target.value));
  sInput.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { sInput.value = ''; runSearch(''); sInput.blur(); }
    if (e.key === 'Enter') { const top = sRes.querySelector('.sres'); if (top) top.click(); }
    e.stopPropagation();
  });
  sClear.addEventListener('click', () => { sInput.value = ''; runSearch(''); sInput.focus(); });

  $('lang').addEventListener('change', (e) => {
    push({ lang: e.target.value });
    applyLang();
    syncUI();
    // 宠物名来自 manifest 的多语言字段，语言变了要重新取一遍
    petReady = true;
  if (window.cat.getPets) window.cat.getPets().then(renderPetCards).catch(() => {});
  });

  $('uiAccent').addEventListener('input', (e) => {
    s.uiAccent = e.target.value;
    applyTheme(e.target.value);
    window.cat.applySettings({ uiAccent: e.target.value });
  });

  // 套一整套毛色（预设或自定义存档）
  function applyFurSet(p, name) {
    const pat = patOf(p);
    const set = {
      fur: p.fur || '#1c1c1c',
      fur2: p.fur2 || '', fur3: p.fur3 || '',
      earColor: p.earColor || '', earInner: p.earInner || '',
      tailColor: p.tailColor || '', pawColor: p.pawColor || '',
      chestColor: p.chestColor || '',
      pattern: pat.pattern, marks: pat.marks,
      iris: p.iris || DEFAULTS.iris,
      irisR: p.irisR || p.iris || DEFAULTS.iris,
      pupilColor: p.pupilColor || '', pupilColorR: p.pupilColorR || '',
      armEdge: p.armEdge == null ? 1 : p.armEdge,
      armEdgeColor: p.armEdgeColor || '',
      furName: name || T('custom')
    };
    push(set);
    syncUI();
  }
  $('fur').addEventListener('change', (e) => {
    const v = e.target.value;
    // 选了某个品种：直接切换宠物（外观页与宠物页共用这一套花色）
    if (v.indexOf('b:') === 0) { pickPet(v.slice(2)); return; }
    const names = (I18N.dict[resolveLang()] || I18N.dict['zh-CN']).fur || [];
    if (v === 'custom') { push({ furName: T('custom') }); return; }
    if (v.charAt(0) === 'c') {
      const c = (s.furCustoms || [])[Number(v.slice(1))];
      if (c) applyFurSet(c, c.name);
      return;
    }
    applyFurSet(FURS[Number(v)], names[Number(v)] || '');
  });

  // 单色修改
  [['furMain', 'fur'], ['earColor', 'earColor'], ['earInner', 'earInner'],
   ['tailColor', 'tailColor'], ['pawColor', 'pawColor'],
   ['pupil', 'pupilColor'], ['pupilR', 'pupilColorR']].forEach(([id, key]) => {
    $(id).addEventListener('input', (e) => {
      push({ [key]: e.target.value, furName: T('custom') });
      // 主毛色改了，还没单独设过的耳朵/尾巴/爪子跟着一起变
      if (key === 'fur') {
        const v = e.target.value;
        if (!s.earColor) $('earColor').value = v;
        if (!s.tailColor) $('tailColor').value = v;
        if (!s.pawColor) $('pawColor').value = v;
      }
    });
  });
  $('chestColor').addEventListener('input', (e) => push({ chestColor: e.target.value, furName: T('custom') }));

  // ---------- 纹理卡片（v0.4.2：底色单选 + 花纹叠加） ----------
  function renderPatternUI() {
    const p = s.pattern || 'solid';
    const marks = marksOf(s);
    const st = document.documentElement.style;
    const fur = s.fur || '#1c1c1c';
    // 纯色卡小样跟随当前毛色（其余花纹卡用固定示意色，见 settings.html）
    st.setProperty('--ui-fur', fur);
    const bg = $('bgGrid'), mk = $('markGrid');
    if (bg) bg.querySelectorAll('[data-bg]').forEach((b) => b.classList.toggle('on', b.dataset.bg === p));
    if (mk) mk.querySelectorAll('[data-mark]').forEach((b) => {
      b.classList.toggle('on', marks.indexOf(b.dataset.mark) >= 0);
      // 三花 / 重点色是整体配色，不叠虎斑（自动置灰防误点）
      b.disabled = (p === 'calico' || p === 'point') && b.dataset.mark === 'tabby';
    });
    const chestRow = $('chestColorRow');
    if (chestRow) chestRow.style.display = (p === 'mainecoon' || marks.indexOf('chest') >= 0) ? '' : 'none';
    // 「已叠 N 项」计数 + 空着时把清空按钮收起来
    const cnt = $('markCount');
    if (cnt) cnt.textContent = T('patternCount').replace('{n}', String(marks.length));
    const clr = $('markClear');
    if (clr) clr.style.display = marks.length ? '' : 'none';
  }
  const bgGrid = $('bgGrid'), markGrid = $('markGrid');
  if (bgGrid) bgGrid.addEventListener('click', (e) => {
    const b = e.target.closest('[data-bg]');
    if (!b) return;
    const next = PM.normalize(b.dataset.bg, s.marks);
    push({ pattern: next.pattern, marks: next.marks, furName: T('custom') });
    syncUI();
  });
  if (markGrid) markGrid.addEventListener('click', (e) => {
    const b = e.target.closest('[data-mark]');
    if (!b || b.disabled) return;
    const cur = marksOf(s).slice();
    const i = cur.indexOf(b.dataset.mark);
    if (i >= 0) cur.splice(i, 1); else cur.push(b.dataset.mark);
    const next = PM.normalize(s.pattern, cur);
    push({ marks: next.marks, furName: T('custom') });
    syncUI();
  });
  // 一键清空叠加花纹（底色方案不动）
  const clearMarks = $('markClear');
  if (clearMarks) clearMarks.addEventListener('click', () => {
    if (!marksOf(s).length) return;
    push({ marks: [], furName: T('custom') });
    syncUI();
  });

  // 保存成我的毛色
  $('furSave').addEventListener('click', () => {
    const name = ($('furSaveName').value || '').trim() || T('custom');
    const item = { name };
    COLS.forEach((k) => { item[k] = s[k]; });
    const list = [...(s.furCustoms || []), item];
    push({ furCustoms: list, furName: name });
    $('furSaveName').value = '';
    renderFurOptions();
    syncUI();
    toast(T('toastSaved') + name);
  });

  $('iris').addEventListener('input', (e) => push({ iris: e.target.value }));
  $('irisR').addEventListener('input', (e) => push({ irisR: e.target.value }));
  $('iris-def').addEventListener('click', () => {
    $('iris').value = DEFAULTS.iris;
    push({ iris: DEFAULTS.iris });
  });
  ['kbColor','kbHiColor','mouseColor','mouseHiColor'].forEach((k) => {
    $(k).addEventListener('input', (e) => push({ [k]: e.target.value }));
  });
  [...document.querySelectorAll('.def[data-def]')].forEach((el) => {
    el.addEventListener('click', async () => {
      const k = el.dataset.def;
      // 第 6 条：默认值唯一来源是主进程 src/shared/defaults.js
      const D = window.MRRDefaults;
      const val = D && D.DEFAULTS[k] !== undefined ? D.DEFAULTS[k] : DEFAULTS[k];
      $(k).value = val;
      if (k === 'uiAccent') applyTheme(val);
      if (window.cat.resetSettings) await window.cat.resetSettings([k]);
      else push({ [k]: val });
    });
  });

  // ---------- 隐私快捷键 ----------
  let toastTimer = null;
  function toast(msg) {
    const t = $('toast');
    t.textContent = msg;
    t.classList.add('on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('on'), 1800);
  }
  $('saveShortcut').addEventListener('click', () => {
    const acc = ($('privacyShortcut').value || '').replace(/\s+/g, '');
    if (!acc || !/\+/.test(acc)) { toast(T('toastBadAcc')); return; }
    window.cat.registerShortcut(acc);
  });
  window.cat.onShortcutResult((res) => {
    if (res && res.disabled) toast(T('toastShortcutsOff'));
    else if (res && res.ok) toast(T('toastSaved') + res.accelerator);
    else toast(T('toastTaken'));
  });

  // ---------- 拖动 / 关闭 ----------
  $('bar').addEventListener('mousedown', (e) => {
    if (e.target.closest('.winbtn') || e.target.id === 'close') return;
    window.cat.dragSettings(e.screenX, e.screenY);
  });
  if ($('min')) $('min').addEventListener('click', () => window.cat.minSettings && window.cat.minSettings());
  if ($('max')) $('max').addEventListener('click', () => window.cat.toggleMaxSettings && window.cat.toggleMaxSettings());
  if (window.cat.onWinState) window.cat.onWinState((st) => {
    if (!$('max')) return;
    const maxed = !!(st && st.maximized);
    $('max').title = T(maxed ? 'restoreSettings' : 'maxSettings');
    $('max').classList.toggle('restoring', maxed);
  });
  $('close').addEventListener('click', () => window.cat.closeSettings());
  $('feedback').addEventListener('click', () => window.cat.openFeedback());
  if ($('feedbackMail')) $('feedbackMail').addEventListener('click', () => window.cat.openMail && window.cat.openMail());

  // ---------- 赞助二维码：点图放大，Esc / 点任意处关闭 ----------
  const qrZoom = $('qrZoom'), qrZoomImg = $('qrZoomImg');
  if (qrZoom && qrZoomImg) {
    document.querySelectorAll('.qrs img').forEach((img) => {
      img.addEventListener('click', () => {
        qrZoomImg.src = img.src;
        qrZoomImg.alt = img.alt;
        qrZoom.classList.add('on');
      });
    });
    const closeZoom = () => { qrZoom.classList.remove('on'); qrZoomImg.src = ''; };
    qrZoom.addEventListener('click', closeZoom);
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && qrZoom.classList.contains('on')) closeZoom();
    });
  }

  // ---------- 设置撤销 / 恢复默认（第 5/6 条） ----------
  $('undoCfg').addEventListener('click', async () => {
    const r = window.cat.undoSettings ? await window.cat.undoSettings() : { ok: false };
    if (r && r.ok) toast(T('toastUndone'));
    else if (r && r.reason === 'disk') toast(T('saveFailed'));
    else toast(T('toastNothingUndo'));
  });
  $('resetCfg').addEventListener('click', async () => {
    if (!window.confirm(T('resetConfirm'))) return;
    const r = window.cat.resetSettings ? await window.cat.resetSettings([]) : { ok: false };
    if (r && r.ok) toast(T('toastReset'));
    else if (r && r.reason === 'disk') toast(T('saveFailed'));
  });
  // 第 7 条：演示一下（只发事件，不写设置）
  [...document.querySelectorAll('.demo[data-demo]')].forEach((el) => {
    el.addEventListener('click', () => {
      const kind = el.dataset.demo;
      // 性格演示是某些物种才有的行为（当前：狗狗甩毛）；猫卡片不显示也不触发。
      if (kind === 'personality' && activeSpecies !== 'dog') return;
      if (window.cat.demoBehavior) window.cat.demoBehavior(kind);
    });
  });

  // ---------- 配置导入导出 ----------
  $('exportCfg').addEventListener('click', async () => {
    const r = await window.cat.exportConfig();
    if (r && r.ok) toast(T('toastCfgExported'));
    else if (r && !r.canceled) toast(T('toastCfgFail'));
  });
  $('importCfg').addEventListener('click', async () => {
    const r = await window.cat.importConfig();
    if (r && r.ok) toast(T('toastCfgImported'));
    else if (r && !r.canceled) toast(T('toastCfgFail'));
  });

  // ---------- 关于：版本 + 构建指纹（第 4 条）+ 更新公告 ----------
  let notesLoaded = false;
  function loadUpdateNotes(force) {
    if (!window.cat.getUpdateNotes) return;
    if (notesLoaded && !force) return;
    notesLoaded = true;
    window.cat.getUpdateNotes().then((info) => {
      if (!info) return;
      $('aboutNotes').textContent = String(info.notes || '')
        || (info.remoteVersion ? T('aboutNotesNone') : '—');
      $('aboutUnread').hidden = !info.unread;
      // 看过了就记下版本，下次不再提示未读
      if (info.remoteVersion && window.cat.markUpdateSeen) window.cat.markUpdateSeen(info.remoteVersion);
    }).catch(() => { $('aboutNotes').textContent = '—'; });
  }
  if (window.cat.getBuildInfo) {
    window.cat.getBuildInfo().then((info) => {
      if (!info) return;
      $('aboutVer').textContent = 'v' + (info.version || '?');
      $('aboutSha').textContent = info.dev ? T('buildDev') : (info.sha8 || T('buildDev'));
      if (info.notes) $('aboutNotes').textContent = info.notes;
      $('aboutUnread').hidden = !info.unread;
    }).catch(() => { $('aboutVer').textContent = '—'; $('aboutSha').textContent = T('buildDev'); });
  }

  applyLang();
  window.cat.getSettings((saved) => { if (saved) { s = { ...saved }; syncUI(); } });
  window.cat.onState((state) => { if (state) { s = { ...s, ...state }; syncUI(); } });

  if (location.hash === '#bottom') {
    setTimeout(() => { $('scroll').scrollTop = 99999; }, 80);
  }
})();
