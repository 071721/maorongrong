'use strict';
/* v0.5 C 级 · MCP 包回归：套 selftest.js（假控制面走一遍 MCP 协议）。
   由 release_check.py 用 electron.exe 起，所以这里显式 ELECTRON_RUN_AS_NODE=1 当 node 用。 */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

let pass = 0;
const ok = (name) => { pass += 1; console.log('  ok ' + name); };
const bad = (name, extra) => { console.log('  FAIL ' + name + (extra ? ' → ' + extra : '')); process.exitCode = 1; };

const dir = __dirname;
const need = ['server.js', 'selftest.js', 'e2e.js'];
for (const f of need) {
  if (fs.existsSync(path.join(dir, f))) ok('文件存在 ' + f);
  else bad('文件缺失 ' + f);
}

const src = fs.readFileSync(path.join(dir, 'server.js'), 'utf8');
const toolNames = [...src.matchAll(/name: '(mr_[a-z]+)'/g)].map((m) => m[1]);
if (toolNames.length === 7) ok('声明 7 个 mr_ 工具');
else bad('工具数应为 7，实际 ' + toolNames.length);
for (const n of ['mr_actions', 'mr_pet', 'mr_typing', 'mr_sleep', 'mr_wake', 'mr_groom', 'mr_state']) {
  if (toolNames.includes(n)) ok('含工具 ' + n);
  else bad('缺工具 ' + n);
}
if (/127\.0\.0\.1|localhost|MR_URL/.test(src) && !/0\.0\.0\.0/.test(src)) ok('只打本机地址，不监听 0.0.0.0');
else bad('地址边界可疑');
if (src.includes("'X-MR-Token'")) ok('带上令牌头');
else bad('未见令牌头');

try {
  const out = execFileSync(process.execPath, [path.join(dir, 'selftest.js')], {
    env: Object.assign({}, process.env, { ELECTRON_RUN_AS_NODE: '1' }),
    encoding: 'utf8',
    timeout: 30000
  });
  const oks = (out.match(/^ok /gm) || []).length;
  if (out.includes('ALL PASS')) ok('selftest 全通过（' + oks + ' 项）');
  else bad('selftest 未全通过', out.split('\n').filter((l) => l.includes('FAIL')).join(' | '));
} catch (e) {
  bad('selftest 执行失败', String(e && e.message || e));
}

console.log((process.exitCode ? 'MCP 包 FAILED' : 'MCP 包通过') + '：' + pass + ' 项');
process.exit(process.exitCode ? 1 : 0);
