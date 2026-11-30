'use strict';
/* Windows 前台全屏探测（v0.4.1 第三批第 11 条）。
   系统没有跨平台的「是否有全屏窗口」API，这里用一条常驻 PowerShell
   每 2.2 秒采样前台窗口矩形与所在显示器矩形，只在状态变化时输出一行：
     FS 1  → 有全屏窗口
     FS 0  → 没有
   主进程按行切换宠物的停靠/回位。PowerShell 退出后自动重启（最多 3 次），
   失败则静默禁用，不影响其他功能。非 Windows 平台 start() 直接返回 false。 */
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const PS_SOURCE = `
using System;
using System.Runtime.InteropServices;
[StructLayout(LayoutKind.Sequential)]
public struct RECT { public int Left; public int Top; public int Right; public int Bottom; }
[StructLayout(LayoutKind.Sequential)]
public struct MONITORINFO { public int cbSize; public RECT rcMonitor; public RECT rcWork; public int dwFlags; }
public class FsWin {
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern IntPtr MonitorFromWindow(IntPtr h, int flags);
  [DllImport("user32.dll")] public static extern bool GetMonitorInfo(IntPtr hMon, ref MONITORINFO mi);
}
`;

const PS_SCRIPT = `$ErrorActionPreference = 'SilentlyContinue'
Add-Type -TypeDefinition @"
${PS_SOURCE}
"@
$last = -1
while ($true) {
  $full = 0
  $h = [FsWin]::GetForegroundWindow()
  if ($h -ne [IntPtr]::Zero) {
    $r = New-Object RECT
    $ok = [FsWin]::GetWindowRect($h, [ref]$r)
    if ($ok) {
      $mi = New-Object MONITORINFO
      $mi.cbSize = 40
      $mon = [FsWin]::MonitorFromWindow($h, 2)
      if ([FsWin]::GetMonitorInfo($mon, [ref]$mi)) {
        $m = $mi.rcMonitor
        $mw = $m.Right - $m.Left
        $mh = $m.Bottom - $m.Top
        $ww = $r.Right - $r.Left
        $wh = $r.Bottom - $r.Top
        if ($ww -ge ($mw - 2) -and $wh -ge ($mh - 2) -and $r.Left -le ($m.Left + 2) -and $r.Top -le ($m.Top + 2)) { $full = 1 }
      }
    }
  }
  if ($full -ne $last) { $last = $full; Write-Output "FS $full"; [Console]::Out.Flush() }
  Start-Sleep -Milliseconds 2200
}
`;

class FullscreenWatcher {
  constructor(opts) {
    const o = opts || {};
    this.onEnter = typeof o.onEnter === 'function' ? o.onEnter : () => {};
    this.onExit = typeof o.onExit === 'function' ? o.onExit : () => {};
    this.log = typeof o.log === 'function' ? o.log : () => {};
    this.scriptPath = path.join(os.tmpdir(), 'maorongrong-fullscreen.ps1');
    this.child = null;
    this.running = false;
    this.restarts = 0;
    this.state = 0;
    this._timer = null;
  }

  start() {
    if (process.platform !== 'win32' || this.running) return false;
    try {
      fs.writeFileSync(this.scriptPath, PS_SCRIPT, 'utf8');
    } catch (e) {
      this.log('fullscreen: write ps1 failed ' + (e && e.message || e));
      return false;
    }
    this.running = true;
    this._spawn();
    return true;
  }

  stop() {
    this.running = false;
    if (this._timer) { clearTimeout(this._timer); this._timer = null; }
    if (this.child) {
      try { this.child.kill(); } catch (_) { /* 已退出 */ }
      this.child = null;
    }
  }

  _spawn() {
    if (!this.running) return;
    let child;
    try {
      child = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', this.scriptPath], {
        windowsHide: true, stdio: ['ignore', 'pipe', 'ignore']
      });
    } catch (e) {
      this.log('fullscreen: spawn failed ' + (e && e.message || e));
      this._retry();
      return;
    }
    this.child = child;
    let buf = '';
    child.stdout.on('data', (chunk) => {
      buf += String(chunk);
      const lines = buf.split(/\r?\n/);
      buf = lines.pop() || '';
      lines.forEach((line) => this._line(line));
    });
    child.on('exit', () => {
      this.child = null;
      if (this.state === 1) { this.state = 0; this.onExit(); }
      this._retry();
    });
    child.on('error', () => { /* exit 事件会兜底 */ });
  }

  _retry() {
    if (!this.running) return;
    if (this.restarts >= 3) {
      this.log('fullscreen: watcher gave up after 3 restarts');
      this.running = false;
      return;
    }
    this.restarts += 1;
    this._timer = setTimeout(() => { this._timer = null; this._spawn(); }, 5000);
  }

  _line(line) {
    const m = /^FS\s+(\d)/.exec(String(line).trim());
    if (!m) return;
    const next = m[1] === '1' ? 1 : 0;
    if (next === this.state) return;
    this.state = next;
    try { if (next === 1) this.onEnter(); else this.onExit(); } catch (e) {
      this.log('fullscreen: handler failed ' + (e && e.message || e));
    }
  }
}

module.exports = { FullscreenWatcher, PS_SCRIPT };
