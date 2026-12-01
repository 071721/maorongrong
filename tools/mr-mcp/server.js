#!/usr/bin/env node
'use strict';
/* 毛茸茸 MCP 服务（stdio，零依赖）。
   作用：把「毛茸茸」的本地控制面（v0.5 C 级第 10 条，127.0.0.1:27422）包装成 MCP 工具，
   让 Claude / Cursor / 其它支持 MCP 的客户端可以直接指挥桌面上的猫。
   不监听端口、不联网，只在 stdio 上收发 JSON-RPC，HTTP 只打本机。

   用法：
     node tools/mr-mcp/server.js
   环境变量：
     MR_URL    控制面地址，默认 http://127.0.0.1:27422
     MR_TOKEN  访问令牌（设置页「窗口 → 本地控制面」里那 8 位 hex）
   也可以自己写一份 tools/mr-mcp/config.json：{ "url": "...", "token": "..." }
*/
const fs = require('fs');
const path = require('path');
const readline = require('readline');

const VERSION = '0.1.0';
const SERVER_INFO = { name: 'maorongrong', version: VERSION };

function readConfig() {
  let cfg = { url: 'http://127.0.0.1:27422', token: '' };
  try {
    const p = path.join(__dirname, 'config.json');
    if (fs.existsSync(p)) cfg = Object.assign(cfg, JSON.parse(fs.readFileSync(p, 'utf8')));
  } catch (_) { /* 配置坏了就当没配 */ }
  if (process.env.MR_URL) cfg.url = process.env.MR_URL;
  if (process.env.MR_TOKEN) cfg.token = process.env.MR_TOKEN;
  cfg.url = String(cfg.url).replace(/\/+$/, '');
  return cfg;
}

let CFG = readConfig();

async function api(method, pathname, body) {
  const url = CFG.url + pathname;
  const headers = { 'Content-Type': 'application/json', 'X-MR-Token': CFG.token || '' };
  const opts = { method, headers };
  if (body !== undefined) opts.body = JSON.stringify(body);
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), 8000);
  opts.signal = ac.signal;
  try {
    const res = await fetch(url, opts);
    const text = await res.text();
    let data = null;
    try { data = JSON.parse(text); } catch (_) { data = { raw: text }; }
    return { ok: res.ok, status: res.status, data };
  } catch (e) {
    return { ok: false, status: 0, error: String(e && e.message || e) };
  } finally {
    clearTimeout(timer);
  }
}

function okText(text) {
  return { content: [{ type: 'text', text }] };
}

function errText(text) {
  return { content: [{ type: 'text', text }], isError: true };
}

const ACTIONS = ['pet', 'typing', 'sleep', 'wake', 'groom', 'purr', 'confirm'];
const STATES = ['typing', 'confirm', 'groom', 'purr', 'sleep'];

const MS_SCHEMA = {
  type: 'object',
  properties: {
    ms: { type: 'integer', minimum: 300, maximum: 30000, description: '持续毫秒，默认 2000' }
  }
};

const TOOLS = [
  {
    name: 'mr_actions',
    description: '看看毛茸茸现在支持哪些动作、在哪只宠物身上、控制面通不通。做其它动作前先调它确认连通。',
    inputSchema: { type: 'object', properties: {} }
  },
  {
    name: 'mr_pet',
    description: '摸一下头：猫会眯眼歪头蹭。适合在用户完成任务、需要一句轻反馈的时候。',
    inputSchema: MS_SCHEMA
  },
  {
    name: 'mr_typing',
    description: '让猫做起打字动作（前爪落键、键帽亮）。不干扰真实输入，只是一次 2 秒左右的演示。',
    inputSchema: MS_SCHEMA
  },
  {
    name: 'mr_sleep',
    description: '让猫去睡觉（歪头闭眼）。',
    inputSchema: MS_SCHEMA
  },
  {
    name: 'mr_wake',
    description: '把睡着的猫叫醒（带起床气）。',
    inputSchema: MS_SCHEMA
  },
  {
    name: 'mr_groom',
    description: '让猫舔毛。',
    inputSchema: MS_SCHEMA
  },
  {
    name: 'mr_state',
    description: '强制指定状态并保持一段时间（typing / confirm / groom / purr / sleep），到期自动恢复。',
    inputSchema: {
      type: 'object',
      properties: {
        state: { type: 'string', enum: STATES },
        ttlMs: { type: 'integer', minimum: 300, maximum: 30000 }
      },
      required: ['state']
    }
  }
];

function clampMs(v, def) {
  const n = Number(v);
  if (!Number.isFinite(n)) return def;
  return Math.max(300, Math.min(30000, Math.round(n)));
}

async function callTool(name, args) {
  const a = args || {};
  if (name === 'mr_actions') {
    const r = await api('GET', '/v1/actions');
    if (!r.ok) return errText('连不上毛茸茸控制面（' + CFG.url + '）：' + (r.error || r.status) + '\n'
      + '检查：设置页 → 窗口 → 本地控制面 是否打开；令牌是否填对（MR_TOKEN 或 config.json）。');
    return okText('当前宠物：' + (r.data.pet || '?') + '\n可用动作：' + (r.data.actions || []).join(', ')
      + '\n可用状态：' + (r.data.states || STATES).join(', '));
  }
  if (name === 'mr_state') {
    const state = String(a.state || '').toLowerCase();
    if (!STATES.includes(state)) return errText('不认识的状态：' + a.state + '，可用：' + STATES.join(', '));
    const ttlMs = clampMs(a.ttlMs, 2000);
    const r = await api('POST', '/v1/state', { state, ttlMs });
    if (!r.ok) return errText('控制面拒绝（' + r.status + '）：' + JSON.stringify(r.data));
    return okText('已切到 ' + state + '，保持 ' + ttlMs + 'ms。');
  }
  const action = name.replace(/^mr_/, '');
  if (!ACTIONS.includes(action)) return errText('不支持的动作：' + action);
  const ms = clampMs(a.ms, 2000);
  const r = await api('POST', '/v1/cmd', { action, ms });
  if (!r.ok) return errText('控制面拒绝（' + r.status + '）：' + JSON.stringify(r.data));
  return okText('好，' + action + ' ' + ms + 'ms。');
}

function send(msg) {
  process.stdout.write(JSON.stringify(msg) + '\n');
}

function reply(id, result) { send({ jsonrpc: '2.0', id, result }); }
function fail(id, code, message) { send({ jsonrpc: '2.0', id, error: { code, message } }); }

async function handle(msg) {
  const id = msg.id;
  const method = msg.method;
  if (!method) return; // 客户端回的 result，不需要处理

  if (method === 'initialize') {
    return reply(id, {
      protocolVersion: msg.params && msg.params.protocolVersion || '2024-11-05',
      capabilities: { tools: {} },
      serverInfo: SERVER_INFO
    });
  }
  if (method === 'ping') return reply(id, {});
  if (method === 'tools/list') return reply(id, { tools: TOOLS });
  if (method === 'tools/call') {
    const p = msg.params || {};
    try {
      const out = await callTool(p.name, p.arguments);
      return reply(id, out);
    } catch (e) {
      return reply(id, errText('调用失败：' + String(e && e.message || e)));
    }
  }
  if (method === 'resources/list') return reply(id, { resources: [] });
  if (method === 'prompts/list') return reply(id, { prompts: [] });
  if (id === undefined || id === null) return; // 通知类（notifications/initialized 等）
  return fail(id, -32601, 'Method not found: ' + method);
}

function main() {
  if (CFG.token && /^[0-9a-f]{8}$/i.test(CFG.token) === false) {
    process.stderr.write('[maorongrong-mcp] 令牌看着不像 8 位 hex，仍按原样发送\n');
  }
  process.stderr.write('[maorongrong-mcp] 控制面 ' + CFG.url + '，令牌 ' + (CFG.token ? '已配置' : '未配置') + '\n');
  const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
  rl.on('line', (line) => {
    const s = line.trim();
    if (!s) return;
    let msg;
    try { msg = JSON.parse(s); } catch (_) { return; }
    if (Array.isArray(msg)) { msg.forEach(handle); return; }
    handle(msg);
  });
  rl.on('close', () => process.exit(0));
  process.stdout.on('error', () => {});
}

main();
