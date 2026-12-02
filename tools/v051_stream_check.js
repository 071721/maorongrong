// EPIPE 防护：输出管道被关掉时 console.log 会抛 EPIPE，把主进程错误弹窗顶出来；
// 测试结果以退出码和日志为准。
process.stdout.on('error', () => {});
process.stderr.on('error', () => {});
/* v0.5.1 第二批第 1 条回归：更新包流式下载。
   纯 Node（不起 Electron）。Release 服务器跑在**子进程**里，这样父进程的内存读数只代表下载端，
   才能真正证明「99 MB 包不会整包驻留」。
   包体按固定规则逐块生成（不预先分配大 Buffer），父进程也只逐块算哈希，测量不被测试自身污染。
   覆盖：正常下载（字节/sha/进度/内存）· 302 跟随 · 超出声明大小提前掐断 · 中途断线 · 非 https 拒绝 ·
   verifyFileInfo 三态 · .part→正式名 rename 语义。 */
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');
const { streamDownload } = require('../src/main/net-download');
const Verify = require('../src/shared/update-verify');

let pass = 0, fail = 0;
function check(name, cond, got) {
  if (cond) { pass++; console.log('PASS ' + name); }
  else { fail++; console.log('FAIL ' + name + ' — ' + JSON.stringify(got)); }
}

const SIZE = 40 * 1024 * 1024;     // 40 MB 包体（真实包 99 MB）
const CHUNK = 1024 * 1024;
const nChunks = Math.ceil(SIZE / CHUNK);
const chunkOf = (i) => Buffer.alloc(Math.min(CHUNK, SIZE - i * CHUNK), (i % 251));
function expectSha() {
  const h = crypto.createHash('sha256');
  for (let i = 0; i < nChunks; i++) h.update(chunkOf(i));
  return h.digest('hex');
}
const sha = expectSha();

// 子进程服务器：逐块生成，不持整包
const SERVER_SRC = `
const http=require('http');
const SIZE=${SIZE}, CHUNK=${CHUNK}, N=${nChunks};
const chunk=(i)=>Buffer.alloc(Math.min(CHUNK,SIZE-i*CHUNK),(i%251));
const srv=http.createServer((q,s)=>{
  const u=q.url;
  if(u==='/redirect'){ s.writeHead(302,{Location:'/pkg'}); return s.end(); }
  if(u==='/half'){ s.writeHead(200,{'Content-Length':String(SIZE)}); s.write(chunk(0)); s.write(chunk(1)); setTimeout(()=>s.destroy(),40); return; }
  if(u==='/pkg'){
    s.writeHead(200,{'Content-Type':'application/octet-stream','Content-Length':String(SIZE)});
    let i=0;
    const tick=()=>{ if(i>=N) return s.end(); const pc=chunk(i++); if(!s.write(pc)) return s.once('drain',tick); setImmediate(tick); };
    return tick();
  }
  s.writeHead(404); s.end();
});
srv.listen(0,'127.0.0.1',()=>console.log('PORT '+srv.address().port));
`;

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mr-stream-'));
const child = spawn(process.execPath, ['-e', SERVER_SRC], { stdio: ['ignore', 'pipe', 'inherit'] });
const portReady = new Promise((resolve, reject) => {
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', (t) => {
    const m = /PORT (\d+)/.exec(String(t));
    if (m) resolve(Number(m[1]));
  });
  child.on('exit', (c) => reject(new Error('server exited ' + c)));
});
const dl = (url, dest, extra) => streamDownload(url, dest, Object.assign({
  get: http.get, allowHttp: true, timeoutMs: 20000
}, extra || {}));

(async () => {
  const port = await portReady;
  const base = 'http://127.0.0.1:' + port;

  // 1. 正常下载：字节 / 哈希 / 进度 / 内存
  const part = path.join(tmpDir, 'pkg.zip.part');
  const baseMem = process.memoryUsage();
  let peakExtra = 0, peakRss = 0;
  const memTimer = setInterval(() => {
    const m = process.memoryUsage();
    peakExtra = Math.max(peakExtra, m.external - baseMem.external);
    peakRss = Math.max(peakRss, m.rss - baseMem.rss);
  }, 15);
  const ticks = [];
  const info = await dl(base + '/pkg', part, {
    expectedSize: SIZE,
    onProgress: (loaded) => ticks.push(loaded)
  });
  clearInterval(memTimer);
  const diskSize = fs.statSync(part).size;
  check('文件大小正确', info.size === SIZE && diskSize === SIZE, { info: info.size, disk: diskSize });
  check('sha256 正确', info.sha256 === sha, info.sha256);
  check('返回只有元信息、没有整包缓冲', !('buffer' in info) && !('data' in info), Object.keys(info));
  check('进度单调且收尾等于总长', ticks.length > 10 && ticks[ticks.length - 1] === SIZE &&
    ticks.every((v, i) => i === 0 || v > ticks[i - 1]), { n: ticks.length, last: ticks[ticks.length - 1] });
  check('下载端内存没有整包驻留（external 峰值 < 包体一半）',
    peakExtra < SIZE / 2, { peakExternalMB: +(peakExtra / 1048576).toFixed(1), peakRssMB: +(peakRss / 1048576).toFixed(1) });

  // 2. 重定向：302 → 200
  const p2 = path.join(tmpDir, 'redir.zip.part');
  const i2 = await dl(base + '/redirect', p2, { expectedSize: SIZE });
  check('302 跟随成功', i2.size === SIZE && i2.sha256 === sha, i2.size);
  try { fs.unlinkSync(p2); } catch (_) { /* 已不在 */ }

  // 3. 超量提前掐断（清单写小了）
  const p3 = path.join(tmpDir, 'over.zip.part');
  let overErr = null;
  try { await dl(base + '/pkg', p3, { expectedSize: CHUNK }); } catch (e) { overErr = e; }
  check('超出声明大小立刻报 verify', !!(overErr && overErr.code === 'verify'), overErr && overErr.code);
  const overSize = fs.existsSync(p3) ? fs.statSync(p3).size : 0;
  check('超量即时停手（没有下满整包）', overSize > 0 && overSize <= 4 * CHUNK, overSize);
  try { fs.unlinkSync(p3); } catch (_) { /* 已不在 */ }

  // 4. 中途断线
  const p4 = path.join(tmpDir, 'half.zip.part');
  let halfErr = null;
  try { await dl(base + '/half', p4, { expectedSize: SIZE }); } catch (e) { halfErr = e; }
  check('断线报 net', !!(halfErr && halfErr.code === 'net'), halfErr && halfErr.code);
  try { fs.unlinkSync(p4); } catch (_) { /* 已不在 */ }

  // 5. 非 https 默认拒绝（生产路径不能关这道闸）
  let httpsErr = null;
  try { await streamDownload(base + '/pkg', path.join(tmpDir, 'x.part'), { timeoutMs: 5000 }); } catch (e) { httpsErr = e; }
  check('默认只认 https', !!(httpsErr && /only https/.test(httpsErr.message)), httpsErr && httpsErr.message);

  // 6. verifyFileInfo 三态
  const asset = { sha256: sha, size: SIZE };
  check('verifyFileInfo: 对上', Verify.verifyFileInfo({ size: SIZE, sha256: sha }, asset).ok === true);
  const vs = Verify.verifyFileInfo({ size: SIZE - 1, sha256: sha }, asset);
  check('verifyFileInfo: 大小不符 reason=size', vs.ok === false && vs.reason === 'size', vs.reason);
  const vh = Verify.verifyFileInfo({ size: SIZE, sha256: 'a'.repeat(64) }, asset);
  check('verifyFileInfo: 哈希不符 reason=sha256', vh.ok === false && vh.reason === 'sha256', vh.reason);

  // 7. .part → 正式名的 rename 语义（与 main.js 一致）
  const finalName = path.join(tmpDir, 'pkg.zip');
  fs.renameSync(part, finalName);
  check('rename 后 .part 不再存在', !fs.existsSync(part) && fs.statSync(finalName).size === SIZE, fs.existsSync(part));

  child.kill();
  try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch (_) { /* 清理尽力 */ }
  console.log(`v051_stream_check: ${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch((e) => {
  console.log('FAIL 测试自身出错 — ' + (e && e.stack || e));
  try { child.kill(); } catch (_) { /* 已退出 */ }
  process.exit(1);
});


