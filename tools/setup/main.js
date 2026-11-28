/* 毛茸茸安装向导主进程：复制绿色版 + 可选创建桌面快捷方式 */
const { app, BrowserWindow, ipcMain, dialog } = require('electron');
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');

const PAYLOAD = path.join(__dirname, 'payload');
let win = null;

function defaultDir() {
  return path.join(app.getPath('localAppData'), '毛茸茸');
}

function createWindow() {
  win = new BrowserWindow({
    width: 520, height: 420, resizable: false, frame: false,
    backgroundColor: '#f7faf8', center: true, show: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });
  win.loadFile(path.join(__dirname, 'index.html'));
}

function run(cmd, args) {
  return new Promise((resolve, reject) => {
    execFile(cmd, args, { windowsHide: true }, (err, stdout, stderr) => {
      if (err) reject(new Error(stderr || err.message));
      else resolve(stdout);
    });
  });
}

async function createShortcut(dir) {
  const root = String(dir).replace(/'/g, "''");
  const name = '[string]::Concat([char]0x6BDB,[char]0x8338,[char]0x8338)';
  const ps = [
    `$root='${root}';`,
    `$name=${name};`,
    `$exe=Join-Path $root ($name + '.exe');`,
    `$ico=Join-Path $root 'assets\\icon.ico';`,
    `$desktop=[Environment]::GetFolderPath('Desktop');`,
    `$lnk=Join-Path $desktop ($name + '.lnk');`,
    `$sh=New-Object -ComObject WScript.Shell;`,
    `$sc=$sh.CreateShortcut($lnk);`,
    `$sc.TargetPath=$exe; $sc.WorkingDirectory=$root;`,
    `$sc.IconLocation=($ico + ',0'); $sc.Description=$name; $sc.Save();`
  ].join(' ');
  await run('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', ps]);
}

app.whenReady().then(createWindow);
app.on('window-all-closed', () => app.quit());

ipcMain.handle('setup-info', () => ({ dir: defaultDir(), version: app.getVersion() }));
ipcMain.handle('choose-dir', async () => {
  const r = await dialog.showOpenDialog(win, {
    title: '选择安装位置',
    defaultPath: defaultDir(),
    properties: ['openDirectory', 'createDirectory']
  });
  return r.canceled ? null : r.filePaths[0];
});
ipcMain.handle('install', async (_e, opts) => {
  const dir = String(opts && opts.dir || '').trim();
  if (!dir) throw new Error('没有选择安装位置');
  await fs.promises.mkdir(dir, { recursive: true });
  await fs.promises.cp(PAYLOAD, dir, { recursive: true, force: true });
  if (opts.desktop) {
    try { await createShortcut(dir); }
    catch (e) { return { ok: true, shortcut: false, error: String(e && e.message || e) }; }
  }
  return { ok: true, shortcut: !!opts.desktop };
});
ipcMain.handle('setup-quit', () => app.quit());
