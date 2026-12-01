#!/usr/bin/env node
'use strict';
/* MCP 服务自检：起一个假的控制面（本机随机端口），再用 stdio 跟 server.js 走一遍
   initialize / tools/list / tools/call。不碰真实毛茸茸、不需要开控制面。
   用法：node tools/mr-mcp/selftest.js */
const http = require('http');
const { spawn } = require('child_process');
const path = require('path');

const TOKEN = 'deadbeef';
let calls = 0;

const mock = http.createServer((req, res) => {
  const url = String(req.url || '');
  const t = req.headers['x-mr-token'];
  const write = (code, obj) => {
    res.writeHead(code, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(obj));
  };
  if (t !== TOKEN) return write(401, { ok: false, error: 'bad token' });
  if (url === '/v1/actions') {
    return write(200, { ok: true, version: '0.5.0', pet: 'official.cat.default', actions: ['pet', 'typing', 'sleep', 'wake', 'groom', 'purr', 'confirm'] });
  }
  if (url === '/v1/cmd' && req.method === 'POST') {
    let n = 0; let body = '';
    req.on('data', (c) => { n += c.length; body += c; });
    req.on('end', () => {
      calls += 1;
      write(200, { ok: true, got: JSON.parse(body || '{}') });
    });
    return;
  }
  if (url === '/v1/state' && req.method === 'POST') {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => { calls += 1; write(200, { ok: true, got: JSON.parse(body || '{}') }); });
    return;
  }
  write(404, { ok: false });
});

function run(port) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [path.join(__dirname, 'server.js')], {
      env: Object.assign({}, process.env, {
        MR_URL: 'http://127.0.0.1:' + port,
        MR_TOKEN: TOKEN,
        // 本机自检可能被 electron.exe 起（这是回归套的跑法），此时要把子进程当 node 用
        ELECTRON_RUN_AS_NODE: '1'
      }),
      stdio: ['pipe', 'pipe', 'pipe']
    });
    const out = [];
    let buf = '';
    child.stdout.on('data', (d) => {
      buf += d.toString();
      for (;;) {
        const i = buf.indexOf('\n');
        if (i < 0) break;
        const line = buf.slice(0, i).trim();
        buf = buf.slice(i + 1);
        if (!line) continue;
        try { out.push(JSON.parse(line)); } catch (_) { /* 忽略非 JSON */ }
      }
    });
    const msgs = [
      { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'selftest', version: '1' } } },
      { jsonrpc: '2.0', method: 'notifications/initialized' },
      { jsonrpc: '2.0', id: 2, method: 'tools/list' },
      { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'mr_actions', arguments: {} } },
      { jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'mr_pet', arguments: { ms: 1200 } } },
      { jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'mr_state', arguments: { state: 'Sleep', ttlMs: 5000 } } },
      { jsonrpc: '2.0', id: 6, method: 'tools/call', params: { name: 'mr_state', arguments: { state: 'nope' } } }
    ];
    msgs.forEach((m) => child.stdin.write(JSON.stringify(m) + '\n'));
    setTimeout(() => {
      child.stdin.end();
      setTimeout(() => {
        child.kill();
        resolve(out);
      }, 400);
    }, 900);
  });
}

function assert(name, cond, extra) {
  if (cond) { console.log('ok   ' + name); return 0; }
  console.log('FAIL ' + name + (extra ? ' → ' + extra : ''));
  return 1;
}

mock.listen(0, '127.0.0.1', async () => {
  const port = mock.address().port;
  const out = await run(port);
  const byId = {};
  for (const m of out) if (m && m.id) byId[m.id] = m;

  let bad = 0;
  const init = byId[1] && byId[1].result;
  bad += assert('initialize 返回 serverInfo', !!(init && init.serverInfo && init.serverInfo.name === 'maorongrong'));
  bad += assert('initialize 声明 tools 能力', !!(init && init.capabilities && init.capabilities.tools));
  const tools = byId[2] && byId[2].result && byId[2].result.tools;
  bad += assert('tools/list 有 7 个工具', !!(tools && tools.length === 7), tools && tools.length);
  bad += assert('每个工具都有 inputSchema', !!(tools && tools.every((t) => t.inputSchema && t.name && t.description)));
  const a = byId[3] && byId[3].result;
  bad += assert('mr_actions 读到动作表', !!(a && a.content && a.content[0].text.includes('confirm')), a && a.content && a.content[0].text);
  const p = byId[4] && byId[4].result;
  bad += assert('mr_pet 转发成功', !!(p && !p.isError && p.content[0].text.includes('pet 1200ms')), p && p.content && p.content[0].text);
  const s = byId[5] && byId[5].result;
  bad += assert('mr_state 大小写不敏感', !!(s && !s.isError && s.content[0].text.includes('sleep')), s && s.content && s.content[0].text);
  const e = byId[6] && byId[6].result;
  bad += assert('非法 state 报错不抛异常', !!(e && e.isError), e && e.content && e.content[0].text);
  bad += assert('假控制面收到 2 次调用', calls === 2, calls);

  mock.close();
  console.log(bad ? 'FAILED ' + bad : 'ALL PASS');
  process.exit(bad ? 1 : 0);
});
