// EPIPE 防护：输出管道被关掉（cmd 重定向窗口、日志查看器退出、CI 抓完就断）时，
// console.log 会抛 EPIPE 并把 Electron 主进程的「A JavaScript error」弹窗顶出来。
// 这些脚本只在开发机上跑，直接吞掉写失败，测试结果以退出码和日志为准。
process.stdout.on('error', () => {});
process.stderr.on('error', () => {});
/* v0.4 执行清单第 1 条回归：更新清单解析 + sha256/size 校验（纯 Node，不开 Electron）。
   用法: node tools/v037_update_check.js */
const crypto = require('crypto');
const V = require('../src/shared/update-verify');

let pass = 0, fail = 0;
const check = (name, ok, detail) => {
  if (ok) pass++; else fail++;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + String(detail).slice(0, 160) : ''}`);
};
const throws = (fn) => { try { fn(); return false; } catch (e) { return true; } };

const sha = crypto.createHash('sha256').update(Buffer.from('abc')).digest('hex');
const manifest = {
  version: '0.4.0', published: '2026-11-30', notes: '验证用清单',
  assets: { win64: {
    file: '毛茸茸-v0.4.0-win64.zip', sha256: sha, size: 3,
    downloadName: 'maorongrong-v0.4.0-win64.zip'
  } }
};
const text = JSON.stringify(manifest);

check('A1: 合法清单解析成功', (() => {
  const m = V.parseManifest(text);
  return m.version === '0.4.0' && m.assets.win64.sha256 === sha && m.assets.win64.size === 3;
})());

check('A2: 非法 JSON 被拒绝', throws(() => V.parseManifest('not json')));
check('A3: 缺 version 被拒绝', throws(() => {
  const m = JSON.parse(text); delete m.version; V.parseManifest(JSON.stringify(m));
}));
check('A4: 非法 sha256 被拒绝', throws(() => {
  const m = JSON.parse(text); m.assets.win64.sha256 = 'abc'; V.parseManifest(JSON.stringify(m));
}));
check('A5: size 非正整数被拒绝', throws(() => {
  const m = JSON.parse(text); m.assets.win64.size = -1; V.parseManifest(JSON.stringify(m));
}));
check('A6: file 路径穿越被拒绝', throws(() => {
  const m = JSON.parse(text); m.assets.win64.file = '../../evil.zip'; V.parseManifest(JSON.stringify(m));
}));

check('A7: 正确内容校验通过', V.verifyBuffer(Buffer.from('abc'), manifest.assets.win64).ok);
check('A8: 篡改内容 → sha256 不符', (() => {
  const r = V.verifyBuffer(Buffer.from('abd'), manifest.assets.win64);
  return !r.ok && r.reason === 'sha256';
})());
check('A9: 长度不符 → size 不符', (() => {
  const r = V.verifyBuffer(Buffer.from('abcd'), manifest.assets.win64);
  return !r.ok && r.reason === 'size';
})());
check('A10: 下载 URL 用 ASCII 附件名', V.downloadUrl(V.parseManifest(text), 'https://github.com/071721/maorongrong') ===
  'https://github.com/071721/maorongrong/releases/latest/download/maorongrong-v0.4.0-win64.zip');
check('A11: 无 downloadName 时退回 file 并做 URL 编码', (() => {
  const m = JSON.parse(text); delete m.assets.win64.downloadName;
  return V.downloadUrl(V.parseManifest(JSON.stringify(m)), 'https://x/y') ===
    'https://x/y/releases/latest/download/' + encodeURIComponent('毛茸茸-v0.4.0-win64.zip');
})());
check('A12: 清单里塞 URL 当文件名被拒绝（下载不会跳 host）', throws(() => {
  const m = JSON.parse(text); m.assets.win64.downloadName = 'https://evil.example/x.zip';
  V.parseManifest(JSON.stringify(m));
}));

console.log(`\n结果：${pass} 通过 / ${fail} 失败`);
process.exitCode = fail ? 1 : 0;
