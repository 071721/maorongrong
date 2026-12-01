'use strict';
/* 密码框自动遮蔽（v0.4.3 A 级第 2 条）。
   目的：录屏/直播时别把正在输入的密码拍进去。做法——前台窗口一旦被判定成
   「密码场景」，宠物整体淡出到几乎看不见、键帽与字母一起隐掉，头顶显示小锁。

   判定方式（只在本机做，不外传、不记录任何内容）：
   - 前台窗口标题命中关键词（密码 / 登录 / sign in / 1Password / KeePass …）
   - 或前台进程名命中密码管理工具清单
   局限：网页里嵌的密码框（页面标题通常是网站名）识别不到，需要手动开隐私模式兜底。

   实现沿用 FullscreenWatcher 的思路：一条常驻 PowerShell 采样前台窗口，
   只在状态翻转时输出 SEC 1 / SEC 0；退出自动重启（最多 3 次），失败静默禁用。
   非 Windows 平台 start() 直接返回 false。

   v0.6 修复（P2-3）：同 fullscreen-watch —— error/exit/stop 统一幂等下线、
   临时脚本带 pid 且 stop 删除、代次号隔离新旧进程。 */
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const PS_SOURCE = `
using System;
using System.Text;
using System.Runtime.InteropServices;
public class SecWin {
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
}
`;

const PS_SCRIPT = `$ErrorActionPreference = 'SilentlyContinue'
Add-Type -TypeDefinition @"
${PS_SOURCE}
"@
$kw = @(
  'password', 'passwd', 'passcode', 'passphrase', 'sign in', 'sign-in', 'log in', 'login',
  '密码', '密碼', '登录', '登入', '凭证', '憑證', 'credential',
  '1password', 'keepass', 'bitwarden', 'lastpass', 'dashlane', 'authenticator', 'windows security'
)
$procs = @('1password.exe', 'keepass.exe', 'keepassxc.exe', 'bitwarden.exe', 'lastpass.exe', 'dashlane.exe', 'authy.exe', 'authenticator.exe')
$last = -1
while ($true) {
  $hit = 0
  $h = [SecWin]::GetForegroundWindow()
  if ($h -ne [IntPtr]::Zero) {
    $sb = New-Object System.Text.StringBuilder 512
    [void][SecWin]::GetWindowText($h, $sb, 512)
    $title = $sb.ToString().ToLower()
    $fgPid = 0
    [void][SecWin]::GetWindowThreadProcessId($h, [ref]$fgPid)
    $proc = ''
    if ($fgPid -gt 0) { $proc = (Get-Process -Id $fgPid -ErrorAction SilentlyContinue).ProcessName }
    if ($proc) { $proc = $proc.ToLower() + '.exe' }
    foreach ($k in $kw) { if ($title.Contains($k)) { $hit = 1; break } }
    if (-not $hit) { foreach ($p in $procs) { if ($proc -eq $p) { $hit = 1; break } } }
  }
  if ($hit -ne $last) { $last = $hit; Write-Output "SEC $hit"; [Console]::Out.Flush() }
  Start-Sleep -Milliseconds 600
}
`;

class SecureWatcher {
  constructor(opts) {
    const o = opts || {};
    this.onChange = typeof o.onChange === 'function' ? o.onChange : () => {};
    this.log = typeof o.log === 'function' ? o.log : () => {};
    this.scriptPath = path.join(os.tmpdir(), 'maorongrong-secure-' + process.pid + '.ps1');
    this.child = null;
    this.running = false;
    this.restarts = 0;
    this.state = 0;
    this._timer = null;
    this.gen = 0;
  }

  start() {
    if (process.platform !== 'win32' || this.running) return false;
    try {
      fs.writeFileSync(this.scriptPath, PS_SCRIPT, 'utf8');
    } catch (e) {
      this.log('secure: write ps1 failed ' + (e && e.message || e));
      return false;
    }
    this.running = true;
    this.restarts = 0;
    this.state = 0;
    this.gen += 1;
    this._spawn(this.gen);
    return true;
  }

  stop() {
    this.running = false;
    this.gen += 1;
    if (this._timer) { clearTimeout(this._timer); this._timer = null; }
    if (this.child) {
      try { this.child.kill(); } catch (_) { /* 已退出 */ }
      this.child = null;
    }
    if (this.state === 1) {
      this.state = 0;
      try { this.onChange(false); } catch (_) { /* 回调失败不影响停止 */ }
    }
    try { fs.rmSync(this.scriptPath, { force: true }); } catch (_) { /* 下次覆盖写就行 */ }
  }

  _spawn(gen) {
    if (!this.running || gen !== this.gen) return;
    let child;
    try {
      child = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', this.scriptPath], {
        windowsHide: true, stdio: ['ignore', 'pipe', 'ignore']
      });
    } catch (e) {
      this.log('secure: spawn failed ' + (e && e.message || e));
      this._retry(gen);
      return;
    }
    this.child = child;
    let buf = '';
    let down = false;
    const onDown = (why) => {
      if (down) return;
      down = true;
      if (gen !== this.gen) return;
      if (this.child === child) this.child = null;
      this.log('secure: watcher down (' + why + ')');
      if (this.state === 1) {
        this.state = 0;
        try { this.onChange(false); } catch (e) { this.log('secure: handler failed ' + (e && e.message || e)); }
      }
      this._retry(gen);
    };
    child.stdout.on('data', (chunk) => {
      if (gen !== this.gen) return;
      buf += String(chunk);
      const lines = buf.split(/\r?\n/);
      buf = lines.pop() || '';
      lines.forEach((line) => this._line(line));
    });
    child.on('error', (e) => {
      this.log('secure: child error ' + (e && e.message || e));
      onDown('error');
    });
    child.on('exit', () => onDown('exit'));
  }

  _retry(gen) {
    if (!this.running || gen !== this.gen) return;
    if (this.restarts >= 3) {
      this.log('secure: watcher gave up after 3 restarts');
      this.running = false;
      return;
    }
    this.restarts += 1;
    this._timer = setTimeout(() => {
      this._timer = null;
      this._spawn(gen);
    }, 5000);
  }

  _line(line) {
    const m = /^SEC\s+(\d)/.exec(String(line).trim());
    if (!m) return;
    const next = m[1] === '1' ? 1 : 0;
    if (next === this.state) return;
    this.state = next;
    try { this.onChange(next === 1); } catch (e) {
      this.log('secure: handler failed ' + (e && e.message || e));
    }
  }
}

module.exports = { SecureWatcher, PS_SCRIPT };
