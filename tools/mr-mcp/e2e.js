#!/usr/bin/env node
'use strict';
/* 真实链路自检：对着一个真在跑的毛茸茸（控制面已开），走 MCP stdio 调用三个工具。
   用法：MR_URL=http://127.0.0.1:27423 MR_TOKEN=xxxxxxxx node tools/mr-mcp/e2e.js */
const { spawn } = require('child_process');
const path = require('path');

const URL_ = process.env.MR_URL || 'http://127.0.0.1:27422';
const TOKEN = process.env.MR_TOKEN || '';

function run() {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [path.join(__dirname, 'server.js')], {
      env: Object.assign({}, process.env, { MR_URL: URL_, MR_TOKEN: TOKEN, ELECTRON_RUN_AS_NODE: '1' }),
      stdio: ['pipe', 'pipe', 'inherit']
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
        if (line) { try { out.push(JSON.parse(line)); } catch (_) {} }
      }
    });
    const msgs = [
      { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'e2e', version: '1' } } },
      { jsonrpc: '2.0', method: 'notifications/initialized' },
      { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'mr_actions', arguments: {} } },
      { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'mr_pet', arguments: { ms: 1500 } } },
      { jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'mr_state', arguments: { state: 'groom', ttlMs: 2000 } } }
    ];
    msgs.forEach((m) => child.stdin.write(JSON.stringify(m) + '\n'));
    setTimeout(() => { child.stdin.end(); setTimeout(() => { child.kill(); resolve(out); }, 500); }, 1400);
  });
}

run().then((out) => {
  const byId = {};
  for (const m of out) if (m && m.id) byId[m.id] = m;
  const t = (id) => byId[id] && byId[id].result && byId[id].result.content && byId[id].result.content[0].text;
  console.log('initialize:', byId[1] ? 'ok ' + byId[1].result.serverInfo.name : 'missing');
  console.log('mr_actions:', t(2) || '(no text)');
  console.log('mr_pet:', t(3) || '(no text)');
  console.log('mr_state:', t(4) || '(no text)');
  const bad = [2, 3, 4].some((id) => !byId[id] || (byId[id].result && byId[id].result.isError));
  console.log(bad ? 'E2E FAILED' : 'E2E PASS');
  process.exit(bad ? 1 : 0);
});
