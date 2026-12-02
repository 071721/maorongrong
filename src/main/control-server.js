'use strict';
/* 毛茸茸 v0.5 · 本地控制面（C 级 C11-a）
   给外部程序（MCP 客户端、编辑器 hook、脚本）一个受控的入口，让它们能指挥宠物做动作。

   设计约束：
   - 只听 127.0.0.1（外网 / 局域网连不上），默认关闭，用户在设置页显式打开才启动；
   - 每次开启生成 128 位随机熵 token（32 位 hex），请求必须带 X-MR-Token 头（或 Authorization: Bearer），恒定时间比较；
     不接受 ?token= —— 令牌进 URL 会留在浏览器历史、代理与 Referer 里（第二批第 2 条）；
   - 动作白名单 + 请求体 1KB + 20 次/秒限流；
   - 日志只写动作名与状态码，不写 payload，不写 token。
   本模块不碰窗口、不碰设置，只把「想要什么动作」交给注入的回调。

   v0.6 修复（P1-4）：
   ① 令牌从 8 位 hex（32 位熵）提到 32 位 hex（128 位熵）；旧配置里的短令牌仍可用（只比较、不卡长度）。
   ② 请求体超限不再 req.destroy() 静默断开，而是先把剩余字节 drain 掉，再明确回 413 payload_too_large。
   ③ start(cb) 多了监听结果回调与 status：starting / listening / error，
      调用方不必假设 listen() 返回就等于端口真的起来了。 */

const http = require('http');
const crypto = require('crypto');

const ACTIONS = ['pet', 'typing', 'sleep', 'wake', 'groom', 'purr', 'confirm'];
const STATES = ['typing', 'confirm', 'groom', 'purr', 'sleep'];
const MAX_BODY = 1024;
const MAX_DRAIN = 64 * 1024;   // 超限后最多再收 64KB，再多就掐断
const RATE_MAX = 20;          // 每个 1 秒窗口最多 20 次
const MAX_MS = 30000;

function safeEqual(a, b) {
  const x = Buffer.from(String(a || ''));
  const y = Buffer.from(String(b || ''));
  if (x.length !== y.length) return false;
  return crypto.timingSafeEqual(x, y);
}

function makeToken() {
  return crypto.randomBytes(16).toString('hex');   // 32 位 hex = 128 位熵
}

class ControlServer {
  constructor(opts) {
    const o = opts || {};
    this.port = Number(o.port) || 27422;
    this.token = String(o.token || '');
    this.onAction = typeof o.onAction === 'function' ? o.onAction : () => {};
    this.getInfo = typeof o.getInfo === 'function' ? o.getInfo : () => ({});
    this.log = typeof o.log === 'function' ? o.log : () => {};
    this.server = null;
    this.status = 'idle';        // idle | starting | listening | error
    this.lastError = '';
    this._ready = false;
    this._rateStart = 0;
    this._rateCount = 0;
  }

  get url() { return 'http://127.0.0.1:' + this.port + '/'; }
  /** 端口是否真的在监听（listen 成功事件之后才为 true）。 */
  get listening() { return this.status === 'listening' && !!this.server; }

  /**
   * 启动。传 cb(err, server) 可拿到监听结果；不传也能用 this.status / this.listening 后查。
   * 返回 false 仅表示「同步就失败了」（参数错误之类），异步失败走 cb。
   */
  start(onReady) {
    if (this.server) return true;
    const done = typeof onReady === 'function' ? onReady : null;
    const settle = (err) => {
      if (this._ready) return;
      this._ready = true;
      if (err) this.status = 'error';
      if (done) done(err || null, err ? null : this);
    };
    this.status = 'starting';
    try {
      this.server = http.createServer((req, res) => this._handle(req, res));
      this.server.on('error', (e) => {
        this.lastError = String(e && e.message || e);
        this.log('control: server error ' + this.lastError);
        if (!this._ready) {
          // 端口占用 / 权限不够：listen 失败，回收句柄
          try { this.server.close(); } catch (_) {}
          this.server = null;
          settle(e);
          return;
        }
        if (this.server) { try { this.server.close(); } catch (_) {} this.server = null; }
        this.status = 'error';
      });
      this.server.once('listening', () => {
        this.status = 'listening';
        this.lastError = '';
        this.log('control: listening 127.0.0.1:' + this.port);
        settle(null);
      });
      this.server.listen(this.port, '127.0.0.1');
      return true;
    } catch (e) {
      this.status = 'error';
      this.lastError = String(e && e.message || e);
      this.log('control: listen failed ' + this.lastError);
      this.server = null;
      settle(e);
      return false;
    }
  }

  stop() {
    if (this.server) {
      try { this.server.close(); } catch (_) { /* 已关闭 */ }
      this.server = null;
    }
    this.status = 'idle';
    this._ready = false;
  }

  _json(res, code, obj) {
    if (res.writableEnded || res.headersSent) return;
    const body = JSON.stringify(obj);
    res.writeHead(code, {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'Content-Length': Buffer.byteLength(body)
    });
    res.end(body);
  }

  _rateOk() {
    const now = Date.now();
    if (now - this._rateStart >= 1000) { this._rateStart = now; this._rateCount = 0; }
    this._rateCount += 1;
    return this._rateCount <= RATE_MAX;
  }

  _handle(req, res) {
    let path = String(req.url || '/');
    const qi = path.indexOf('?');
    if (qi >= 0) path = path.slice(0, qi);   // 只切路径；query 一律不看（令牌不接受走 URL）

    if (!this._rateOk()) { this._json(res, 429, { ok: false, error: 'rate_limited' }); return; }
    // 鉴权：只认请求头（X-MR-Token，或标准 Authorization: Bearer）。
    // 第二批第 2 条：删掉 ?token= —— 令牌进 URL 会留在浏览器历史、代理日志、Referer 里。
    const auth = String(req.headers['authorization'] || '');
    const bearer = auth.toLowerCase().startsWith('bearer ') ? auth.slice(7).trim() : '';
    const token = String(req.headers['x-mr-token'] || bearer || '');
    if (!this.token || !safeEqual(token, this.token)) {
      this._json(res, 401, { ok: false, error: 'unauthorized' });
      return;
    }

    if (req.method === 'GET' && (path === '/v1/ping' || path === '/v1/actions')) {
      const info = this.getInfo() || {};
      this._json(res, 200, {
        ok: true,
        service: 'maorongrong-control',
        version: String(info.version || ''),
        pet: String(info.pet || ''),
        actions: ACTIONS,
        states: STATES,
        maxMs: MAX_MS
      });
      return;
    }

    if (req.method !== 'POST' || (path !== '/v1/cmd' && path !== '/v1/state')) {
      this._json(res, 404, { ok: false, error: 'not_found' });
      return;
    }

    const chunks = [];
    let size = 0;
    let tooLarge = false;
    // 超限不立刻 destroy（那样客户端只会看到连接被重置）：
    // 继续把多余字节读完，end 时明确回 413；只有离谱的大 body（>1KB+64KB）才断开。
    req.on('data', (buf) => {
      size += buf.length;
      if (tooLarge) { if (size > MAX_BODY + MAX_DRAIN) req.destroy(); return; }
      if (size > MAX_BODY) { tooLarge = true; chunks.length = 0; return; }
      chunks.push(buf);
    });
    req.on('end', () => {
      if (tooLarge) {
        this.log('control: payload too large ' + size + 'B');
        this._json(res, 413, { ok: false, error: 'payload_too_large', maxBytes: MAX_BODY });
        return;
      }
      let body = {};
      try { body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'); } catch (_) { body = null; }
      if (!body || typeof body !== 'object' || Array.isArray(body)) {
        this._json(res, 400, { ok: false, error: 'bad_json' });
        return;
      }
      const isCmd = path === '/v1/cmd';
      const name = String(isCmd ? (body.action || '') : (body.state || '').toLowerCase());
      const list = isCmd ? ACTIONS : STATES;
      if (!list.includes(name)) {
        this._json(res, 400, { ok: false, error: 'unknown_' + (isCmd ? 'action' : 'state') });
        return;
      }
      const rawMs = Number(isCmd ? body.ms : body.ttlMs);
      const fallbackMs = isCmd ? 2000 : 8000;
      const ms = Math.max(300, Math.min(MAX_MS, Math.round(rawMs || fallbackMs)));
      try {
        this.onAction(name, ms, isCmd ? 'cmd' : 'state');
      } catch (_) {
        this._json(res, 500, { ok: false, error: 'handler_failed' });
        return;
      }
      this.log('control: ' + (isCmd ? 'cmd ' : 'state ') + name + ' ' + ms + 'ms');
      this._json(res, 200, { ok: true, action: name, ms });
    });
  }
}

module.exports = { ControlServer, ACTIONS, STATES, makeToken, MAX_BODY };
