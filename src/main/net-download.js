/* 毛茸茸 v0.5.1 · 更新包流式下载（外部审查第二批第 1 条）
   原来 httpsGetBuffer() 把整个 99 MiB 包 concat 进内存，再 writeFileSync、再 readFileSync 校验，
   峰值一下子吃掉三份。这里改成：数据到达就写盘 + 同步喂给 sha256，内存里只有当前那一块。
   设计要点：
   - 只认 https（可注入 get/allowHttp 仅用于测试，生产路径不开）；
   - 先写 .part，调用方校验通过后自己 rename，失败由调用方删 .part；
   - 声明了 size 就在超过时立刻掐断，不让坏包把磁盘写满；
   - 超时是「连接 + 停顿」双保险：长时间没有任何数据也算超时。 */

const http = require('http');
const https = require('https');
const fs = require('fs');
const crypto = require('crypto');

const MAX_REDIRECTS = 5;

function streamDownload(url, dest, opts) {
  opts = opts || {};
  const getFn = opts.get || https.get;
  const timeoutMs = Number(opts.timeoutMs) > 0 ? Number(opts.timeoutMs) : 120000;
  const expectedSize = Number(opts.expectedSize) > 0 ? Number(opts.expectedSize) : 0;
  const onProgress = typeof opts.onProgress === 'function' ? opts.onProgress : null;

  return new Promise((resolve, reject) => {
    let settled = false;
    let req = null;
    let out = null;
    let timer = null;

    const done = (err, value) => {
      if (settled) return;
      settled = true;
      if (timer) { clearTimeout(timer); timer = null; }
      if (err) {
        try { if (req) req.destroy(); } catch (_) { /* 已断开 */ }
        try { if (out) out.destroy(); } catch (_) { /* 已关闭 */ }
        reject(err);
      } else {
        resolve(value);
      }
    };

    const armTimer = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        const e = new Error('timeout');
        e.code = 'net';
        done(e);
      }, timeoutMs);
    };

    const go = (target, hops) => {
      if (hops > MAX_REDIRECTS) {
        const e = new Error('too many redirects');
        e.code = 'net';
        return done(e);
      }
      let u;
      try { u = new URL(target); } catch (e) { e.code = 'net'; return done(e); }
      if (!opts.allowHttp && u.protocol !== 'https:') {
        const e = new Error('only https is allowed');
        e.code = 'net';
        return done(e);
      }

      armTimer();
      req = getFn(u, {
        headers: {
          'User-Agent': 'maorongrong-update-check',
          'Accept': 'application/octet-stream'
        },
        timeout: timeoutMs
      }, (res) => {
        const code = res.statusCode || 0;
        if (code >= 300 && code < 400 && res.headers.location) {
          res.resume();
          let next;
          try { next = new URL(res.headers.location, u).toString(); } catch (e) { e.code = 'net'; return done(e); }
          return go(next, hops + 1);
        }
        if (code !== 200) {
          res.resume();
          const e = new Error('HTTP ' + code);
          e.code = 'net';
          return done(e);
        }

        armTimer();   // 收到响应头，重新计时
        const hash = crypto.createHash('sha256');
        let loaded = 0;
        let finished = false;

        try {
          out = fs.createWriteStream(dest, { flags: 'w' });
        } catch (e) {
          e.code = 'disk';
          return done(e);
        }
        out.on('error', (e) => { e.code = 'disk'; done(e); });

        res.on('data', (chunk) => {
          if (finished) return;
          armTimer();   // 每来一块都续命：真卡住才会超时
          loaded += chunk.length;
          if (expectedSize && loaded > expectedSize) {
            finished = true;
            const e = new Error('size overflow: expected ' + expectedSize + ', got more than ' + loaded);
            e.code = 'verify';
            return done(e);
          }
          hash.update(chunk);
          if (!out.write(chunk)) {
            res.pause();
            out.once('drain', () => { try { res.resume(); } catch (_) { /* 已结束 */ } });
          }
          if (onProgress) {
            try { onProgress(loaded, expectedSize || Number(res.headers['content-length'] || 0)); } catch (_) { /* 进度回调不许影响下载 */ }
          }
        });
        res.on('error', (e) => { e.code = 'net'; done(e); });
        res.on('end', () => {
          if (finished || settled) return;
          finished = true;
          out.end(() => {
            const info = { size: loaded, sha256: hash.digest('hex'), file: dest };
            if (expectedSize && loaded !== expectedSize) {
              const e = new Error('size mismatch: expected ' + expectedSize + ', got ' + loaded);
              e.code = 'verify';
              e.info = info;
              return done(e);
            }
            done(null, info);
          });
        });
      });

      req.on('timeout', () => {
        const e = new Error('timeout');
        e.code = 'net';
        done(e);
      });
      req.on('error', (e) => {
        if (!e.code) e.code = 'net';
        done(e);
      });
    };

    go(url, 0);
  });
}

module.exports = { streamDownload, MAX_REDIRECTS };
