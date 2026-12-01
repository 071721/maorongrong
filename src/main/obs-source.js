'use strict';
/* OBS 免抠像透明源（v0.4.3 A 级第 1 条）。
   OBS 的「窗口捕获」拿不到透明底，老是带一圈黑边；这里换个思路：
   主进程把宠物窗口截图（capturePage 带 alpha）从本地 HTTP 吐出去，
   OBS 里加「浏览器源」，填 http://127.0.0.1:27421/ 就能拿到干净的透明画面，
   不用绿幕、不用色度键。

   安全：只监听 127.0.0.1（外网/局域网都连不上），只在开关打开时启动，
   关掉立刻 destroy；帧数据只在内存里缓存一帧，不落盘。
   性能：按 30fps 节流抓帧，抓帧完成前重复请求直接复用上一帧。

   v0.6 修复（P2-2）：加代次号（gen）。stop() / 重新 start() 都会 +1，
   停止前发起、停止后才完成的 capture 回调拿的是旧代次，直接丢弃，
   不会把旧帧写进新一轮的 this.frame，也不会把新一轮的 busy 擦掉。 */
const http = require('http');

const PAGE_HTML = `<!doctype html>
<html><head><meta charset="utf-8"><title>毛茸茸 · 透明源</title>
<style>
  html, body { margin: 0; height: 100%; background: transparent; overflow: hidden; }
  body.green { background: #00ff00; }
  img { display: block; width: 100vw; height: 100vh; object-fit: contain; }
</style></head>
<body><img id="v" alt="">
<script>
  var img = document.getElementById('v');
  if (location.search.indexOf('bg=green') >= 0) document.body.className = 'green';
  function next() { setTimeout(function () { img.src = '/frame.png?t=' + Date.now(); }, 33); }
  img.onload = next;
  img.onerror = function () { setTimeout(next, 500); };
  img.src = '/frame.png?t=' + Date.now();
</script></body></html>`;

class ObsSource {
  constructor(opts) {
    const o = opts || {};
    this.port = Number(o.port) || 27421;
    this.capture = typeof o.capture === 'function' ? o.capture : async () => null;
    this.log = typeof o.log === 'function' ? o.log : () => {};
    this.server = null;
    this.frame = null;
    this.lastAt = 0;
    this.busy = false;
    this.requests = 0;
    this.gen = 0;   // 生命周期代次：每次 start/stop 都换一代
  }

  get url() { return 'http://127.0.0.1:' + this.port + '/'; }

  start() {
    if (this.server) return true;
    this.gen += 1;
    this.busy = false;
    try {
      this.server = http.createServer((req, res) => this._handle(req, res));
      this.server.on('error', (e) => {
        this.log('obs: server error ' + (e && e.message || e));
        // 端口被占用等启动期错误：直接释放，调用方按失败处理
        if (this.server) { try { this.server.close(); } catch (_) {} this.server = null; }
      });
      this.server.listen(this.port, '127.0.0.1');
      return true;
    } catch (e) {
      this.log('obs: listen failed ' + (e && e.message || e));
      this.server = null;
      return false;
    }
  }

  stop() {
    this.gen += 1;      // 让在途的 capture 失效
    this.frame = null;
    this.lastAt = 0;
    this.busy = false;
    if (this.server) {
      try { this.server.close(); } catch (_) { /* 已关闭 */ }
      this.server = null;
    }
  }

  _handle(req, res) {
    const url = String(req.url || '/');
    if (url === '/' || url.startsWith('/?')) {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(PAGE_HTML);
      return;
    }
    if (url.startsWith('/frame.png')) {
      this.requests += 1;
      this._refresh();
      if (!this.frame) { res.writeHead(204, { 'Cache-Control': 'no-store' }); res.end(); return; }
      res.writeHead(200, {
        'Content-Type': 'image/png', 'Cache-Control': 'no-store', 'Content-Length': this.frame.length
      });
      res.end(this.frame);
      return;
    }
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('404');
  }

  _refresh() {
    const now = Date.now();
    if (this.busy || now - this.lastAt < 30) return;
    const gen = this.gen;
    this.busy = true;
    Promise.resolve()
      .then(() => this.capture())
      .then((buf) => {
        if (gen !== this.gen) return;               // 已 stop / 已重启：丢弃旧结果
        if (buf && buf.length) { this.frame = buf; this.lastAt = Date.now(); }
      })
      .catch((e) => {
        if (gen !== this.gen) return;
        this.log('obs: capture failed ' + (e && e.message || e));
      })
      .then(() => {
        if (gen === this.gen) this.busy = false;    // 别把新一代的 busy 擦掉
      });
  }
}

module.exports = { ObsSource, PAGE_HTML };
