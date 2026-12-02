/* 毛茸茸 v0.4 · 更新清单解析与包校验（执行清单第 1 条）
   UMD：主进程 require()，渲染层挂 window.MRRUpdateVerify。
   纯逻辑模块：不联网、不写文件，只做「清单字段校验 + sha256/size 比对」。
   Crypto 用 Node 内置 crypto，仅主进程可用。 */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.MRRUpdateVerify = api;
})(typeof window !== 'undefined' ? window : globalThis, () => {
  const crypto = (typeof require === 'function') ? require('crypto') : null;

  const safeName = (name) => {
    const s = typeof name === 'string' ? name.trim() : '';
    if (!s || /[\\/]/.test(s) || s.includes('..') || /[\x00-\x1f]/.test(s)) return '';
    return s;
  };

  // 解析发布脚本生成的 latest.json。字段不全 / 格式不对一律拒绝，不给下载机会。
  function parseManifest(text) {
    let raw;
    try {
      raw = JSON.parse(String(text));
    } catch (e) {
      throw new Error('更新清单不是合法 JSON');
    }
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('更新清单格式错误');

    const version = typeof raw.version === 'string' ? raw.version.trim() : '';
    // 整串必须匹配（P1-3：原来少了结尾锚点，0.4.5abc / 0.4.5-invalid 也能过）
    if (!/^\d+(?:\.\d+){1,3}$/.test(version)) throw new Error('更新清单缺少合法 version');

    const asset = raw.assets && raw.assets.win64;
    if (!asset || typeof asset !== 'object' || Array.isArray(asset)) throw new Error('更新清单缺少 assets.win64');

    const file = safeName(asset.file);
    if (!file) throw new Error('更新清单的 assets.win64.file 非法');

    const sha256 = typeof asset.sha256 === 'string' ? asset.sha256.trim().toLowerCase() : '';
    if (!/^[0-9a-f]{64}$/.test(sha256)) throw new Error('更新清单的 sha256 非法');

    const size = Number(asset.size);
    if (!Number.isInteger(size) || size <= 0) throw new Error('更新清单的 size 非法');

    // GitHub Release 附件名不支持中文：发布时改用 downloadName（ASCII），
    // 内容不变，sha256 仍然对得上。没写就退回 file；写了但非法直接拒绝，不静默回退。
    let downloadName = file;
    if (asset.downloadName !== undefined && asset.downloadName !== null &&
        String(asset.downloadName).trim()) {
      const dn = safeName(asset.downloadName);
      if (!dn) throw new Error('更新清单的 downloadName 非法');
      downloadName = dn;
    }

    return {
      version,
      published: typeof raw.published === 'string' ? raw.published : '',
      notes: typeof raw.notes === 'string' ? raw.notes : '',
      assets: { win64: { file, sha256, size, downloadName } }
    };
  }

  function sha256(buf) {
    if (!crypto) throw new Error('sha256 仅在主进程可用');
    return crypto.createHash('sha256').update(buf).digest('hex');
  }

  // 校验下载到的字节：先比 size，再比 sha256。不符时由调用方删除临时文件并报错。
  function verifyBuffer(buf, asset) {
    if (!Buffer.isBuffer(buf)) throw new Error('待校验内容不是 Buffer');
    if (!asset || !/^[0-9a-f]{64}$/.test(String(asset.sha256 || '').toLowerCase())) {
      throw new Error('校验参数缺少合法 sha256');
    }
    if (buf.length !== Number(asset.size)) {
      return { ok: false, reason: 'size', expected: Number(asset.size), actual: buf.length };
    }
    const actual = crypto ? sha256(buf) : '';
    if (actual !== String(asset.sha256).toLowerCase()) {
      return { ok: false, reason: 'sha256', expected: String(asset.sha256).toLowerCase(), actual };
    }
    return { ok: true };
  }

  // 流式下载用：不再把整包读进内存，size/sha256 由下载器边写边算好再拿来比对。
  function verifyFileInfo(info, asset) {
    if (!info || !Number.isInteger(Number(info.size)) || typeof info.sha256 !== 'string') {
      throw new Error('校验参数缺少 size/sha256');
    }
    if (!asset || !/^[0-9a-f]{64}$/.test(String(asset.sha256 || '').toLowerCase())) {
      throw new Error('校验参数缺少合法 sha256');
    }
    if (Number(info.size) !== Number(asset.size)) {
      return { ok: false, reason: 'size', expected: Number(asset.size), actual: Number(info.size) };
    }
    const actual = String(info.sha256).toLowerCase();
    if (actual !== String(asset.sha256).toLowerCase()) {
      return { ok: false, reason: 'sha256', expected: String(asset.sha256).toLowerCase(), actual };
    }
    return { ok: true };
  }

  function downloadUrl(manifest, repoUrl) {
    const name = manifest && manifest.assets && manifest.assets.win64
      ? (manifest.assets.win64.downloadName || manifest.assets.win64.file) : '';
    if (!safeName(name)) throw new Error('更新清单缺少可下载文件名');
    return String(repoUrl || '').replace(/\/+$/, '') + '/releases/latest/download/' + encodeURIComponent(name);
  }

  return { parseManifest, sha256, verifyBuffer, verifyFileInfo, downloadUrl };
});
