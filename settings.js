(() => {
  const $ = (id) => document.getElementById(id);
  const I18N = window.CAT_I18N || {
    dict: { 'zh-CN': { t: {}, fur: [] } },
    resolveLang: () => 'zh-CN'
  };
  // 毛色预设：名字走语言包（同下标），这里只存颜色
  const FURS = [
    { fur: '#1c1c1c', fur2: '#3a3a3a', pattern: 'solid', iris: '#c9d97d' },
    { fur: '#1c1c1c', fur2: '#3a3a3a', pattern: 'paws', pawColor: '#f7f6f2', iris: '#e8c04a' },
    { fur: '#e8913f', fur2: '#d0801f', pattern: 'tabby', armEdgeColor: '#6e3d17', iris: '#6f8f3f' },
    { fur: '#8d7b62', fur2: '#6f5d47', pattern: 'tabby', armEdgeColor: '#6e3d17', iris: '#8fbf5a' },
    { fur: '#f6f3ea', fur2: '#e09a4d', fur3: '#2b2825', pattern: 'calico', tailColor: '#2b2825', armEdgeColor: '#b08a5e', iris: '#d8a93a' },
    { fur: '#f4f1e8', fur2: '#dcd9cf', pattern: 'solid', armEdgeColor: '#b08a5e', iris: '#6fa8dc' },
    { fur: '#6f7a88', fur2: '#5d6875', pattern: 'solid', armEdgeColor: '#3c4249', iris: '#e8b93a' },
    { fur: '#7b8794', fur2: '#647080', pattern: 'bicolor', pawColor: '#f6f4ee', armEdgeColor: '#3c4249', iris: '#e8b93a' },
    { fur: '#e8913f', fur2: '#d0801f', pattern: 'tabbyWhite', pawColor: '#f8f6ef', armEdgeColor: '#6e3d17', iris: '#6f8f3f' },
    { fur: '#ecd9b0', fur2: '#d8bd8c', pattern: 'tabby', armEdgeColor: '#b08a5e', iris: '#a8752c' },
    { fur: '#d0d3d1', fur2: '#d0d3d1', pattern: 'solid', armEdgeColor: '#3c4249', iris: '#3f7f4f' },
    { fur: '#efe3cf', fur2: '#4a3a30', pattern: 'point', earColor: '#4a3a30', tailColor: '#4a3a30', pawColor: '#4a3a30', iris: '#6fa8dc' },
    { fur: '#aeb4b0', fur2: '#5c665f', fur3: '#8f968f', pattern: 'mainecoon', pawColor: '#f2f1ea', armEdgeColor: '#3c4249', iris: '#8a9a4b' }
  ];
  // 一套毛色的所有字段（套预设时统一清掉没写的项）
  const COLS = ['fur', 'fur2', 'fur3', 'earColor', 'earInner', 'tailColor', 'pawColor', 'iris', 'irisR', 'pupilColor', 'pupilColorR', 'pattern', 'armEdge', 'armEdgeColor'];
  const DEFAULTS = {
    kbColor: '#33363a', kbHiColor: '#f2a851', mouseColor: '#f4f0e1', mouseHiColor: '#f0a35a',
    iris: '#c9d97d', irisR: '#c9d97d', uiAccent: '#5ec8a6'
  };
  let s = {};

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
  function renderFurOptions() {
    const sel = $('fur');
    const keep = sel.value;
    const names = (I18N.dict[resolveLang()] || I18N.dict['zh-CN']).fur || [];
    sel.textContent = '';
    FURS.forEach((_, i) => {
      const o = document.createElement('option');
      o.value = String(i);
      o.textContent = names[i] || String(i + 1);
      sel.appendChild(o);
    });
    (s.furCustoms || []).forEach((c, i) => {
      const o = document.createElement('option');
      o.value = 'c' + i;
      o.textContent = c.name || ('★ ' + (i + 1));
      sel.appendChild(o);
    });
    const oc = document.createElement('option');
    oc.value = 'custom';
    oc.textContent = T('custom');
    sel.appendChild(oc);
    if (keep) sel.value = keep;
  }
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
    document.title = T('title');
    renderFurOptions();
    refreshTypingStats();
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
    const cs = Math.max(60, Math.min(160, Number(s.catSize != null ? s.catSize : 100)));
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
      && (f.pattern || 'solid') === (s.pattern || 'solid'));
    // 命不中预设时，再看是不是自己存的某一套，让它显示存档名而不是「自定义…」
    const cIdx = idx < 0 ? (s.furCustoms || []).findIndex((c) =>
      String(c.fur || '').toLowerCase() === String(s.fur || '').toLowerCase()
      && (c.pattern || 'solid') === (s.pattern || 'solid')
      && String(c.fur2 || '') === String(s.fur2 || '')) : -1;
    furCustom.style.display = 'none';
    if (idx >= 0) $('fur').value = String(idx);
    else if (cIdx >= 0) $('fur').value = 'c' + cIdx;
    else $('fur').value = 'custom';
    $('pattern').value = s.pattern || 'solid';
    $('furMain').value = s.fur || '#1c1c1c';
    $('earColor').value = s.earColor || s.fur || '#1c1c1c';
    $('earInner').value = s.earInner || '#d8a3ae';
    $('tailColor').value = s.tailColor || s.fur || '#1c1c1c';
    $('pawColor').value = s.pawColor || s.fur || '#1c1c1c';
    $('pupil').value = s.pupilColor || '#111111';
    $('pupilR').value = s.pupilColorR || s.pupilColor || '#111111';
    ['whiteEdge','showKeyboard','showMouse','mouseLeft','highlight','holdKey',
     'gameFollow','showLetters','showMuzzle','oddEyes','lock','alwaysOnTop','green','autoLaunch',
     'privacy','showTypedLetter','privacyBadge','typingStats','lightweight'].forEach((k) => { $(k).checked = !!s[k]; });
    ['kbColor','kbHiColor','mouseColor','mouseHiColor'].forEach((k) => { $(k).value = s[k]; });
    $('privacyShortcut').value = s.privacyShortcut || 'Control+Alt+P';
    $('gameHint').style.display = s.gameFollow ? 'block' : 'none';
    refreshTypingStats();
  }

  function push(patch) {
    Object.assign(s, patch);
    window.cat.applySettings(patch);
  }
  function bindChk(id) {
    $(id).addEventListener('change', (e) => push({ [id]: e.target.checked }));
  }
  ['whiteEdge','showKeyboard','showMouse','mouseLeft','highlight','holdKey',
   'gameFollow','showLetters','showMuzzle','oddEyes','lock','alwaysOnTop','green','autoLaunch',
   'privacy','showTypedLetter','privacyBadge','typingStats','lightweight'].forEach(bindChk);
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
  $('lang').addEventListener('change', (e) => {
    push({ lang: e.target.value });
    applyLang();
    syncUI();
  });

  $('uiAccent').addEventListener('input', (e) => {
    s.uiAccent = e.target.value;
    applyTheme(e.target.value);
    window.cat.applySettings({ uiAccent: e.target.value });
  });

  // 套一整套毛色（预设或自定义存档）
  function applyFurSet(p, name) {
    const set = {
      fur: p.fur || '#1c1c1c',
      fur2: p.fur2 || '', fur3: p.fur3 || '',
      earColor: p.earColor || '', earInner: p.earInner || '',
      tailColor: p.tailColor || '', pawColor: p.pawColor || '',
      pattern: p.pattern || 'solid',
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
  $('pattern').addEventListener('change', (e) => push({ pattern: e.target.value, furName: T('custom') }));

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
    el.addEventListener('click', () => {
      const k = el.dataset.def;
      $(k).value = DEFAULTS[k];
      if (k === 'uiAccent') applyTheme(DEFAULTS.uiAccent);
      push({ [k]: DEFAULTS[k] });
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
    if (res && res.ok) toast(T('toastSaved') + res.accelerator);
    else toast(T('toastTaken'));
  });

  // ---------- 拖动 / 关闭 ----------
  $('bar').addEventListener('mousedown', (e) => {
    if (e.target.id === 'close') return;
    window.cat.dragSettings(e.screenX, e.screenY);
  });
  $('close').addEventListener('click', () => window.cat.closeSettings());
  $('feedback').addEventListener('click', () => window.cat.openFeedback());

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

  applyLang();
  window.cat.getSettings((saved) => { if (saved) { s = { ...saved }; syncUI(); } });
  window.cat.onState((state) => { if (state) { s = { ...s, ...state }; syncUI(); } });

  if (location.hash === '#bottom') {
    setTimeout(() => { $('scroll').scrollTop = 99999; }, 80);
  }
})();
