#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""执行清单第 5~7 条回归：撤销栈 / 恢复默认 / 演示一下。
纯 Python + Node，无 Electron。"""
import json
import os
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
passed = 0
failed = []


def check(label, cond):
    global passed
    if cond:
        passed += 1
    else:
        failed.append(label)


def read(rel):
    with open(os.path.join(ROOT, rel), encoding="utf-8") as f:
        return f.read()


def run_node(code, cwd=None):
    probe = os.path.join(ROOT, "tools", "_settings_probe.js")
    with open(probe, "w", encoding="utf-8") as f:
        f.write(code)
    try:
        r = subprocess.run(["node", probe], cwd=cwd or ROOT,
                           capture_output=True, text=True, encoding="utf-8")
        return r.stdout.strip(), r.stderr.strip(), r.returncode
    finally:
        if os.path.exists(probe):
            os.remove(probe)


main = read("main.js")
ch = read("src/main/channels.js")
pre = read("settings-preload.js")
html = read("settings.html")
sjs = read("settings.js")
et = read("src/shared/event-types.js")
host = read("src/renderer/core/pet-host.js")
i18n = read("i18n.js")

# --- 默认值表 ---
out, err, rc = run_node("""
const D = require('../src/shared/defaults');
console.log(JSON.stringify({n: Object.keys(D.DEFAULTS).length,
  sleep: D.DEFAULTS.sleepMin, cat: D.DEFAULTS.catSize,
  p: D.patchFor('sleepMin'), bad: D.patchFor('nope'),
  clone: D.clone() !== D.clone()}));
""")
d = json.loads(out)
check("A1: defaults 表非空", d["n"] > 40)
check("A2: 睡眠默认 5 分钟", d["sleep"] == 5)
check("A3: 单项补丁", d["p"] == {"sleepMin": 5})
check("A4: 未知键返回 null", d["bad"] is None)
check("A5: clone 独立", d["clone"] is True)
check("A6: 主进程用共享表", "MRRDefaults.clone()" in main and "require('./src/shared/defaults')" in main)

# --- 第 5 条：撤销栈 ---
check("B1: 撤销栈限深 10", "const UNDO_DEPTH = 10;" in main)
check("B2: 写盘前压快照", "pushUndo();" in main and "undoStack.push(JSON.stringify(settings))" in main)
check("B3: 写盘失败弹出幽灵快照", "undoStack.pop()" in main)
check("B4: undoSettings 恢复并广播", "function undoSettings()" in main and "broadcast(settings);" in main)
check("B5: IPC 通道", "UNDO_SETTINGS: 'undo-settings'" in ch and "ipcMain.handle(CH.UNDO_SETTINGS" in main)
check("B6: preload 暴露", "undoSettings: () => ipcRenderer.invoke('undo-settings')" in pre)
check("B7: 设置页按钮", 'id="undoCfg"' in html and "$('undoCfg').addEventListener" in sjs)

# --- 第 6 条：恢复默认 ---
check("C1: resetSettings 用共享表", "MRRDefaults.patchFor(String(k))" in main and "MRRDefaults.clone()" in main)
check("C2: IPC 通道", "RESET_SETTINGS: 'reset-settings'" in ch and "ipcMain.handle(CH.RESET_SETTINGS" in main)
check("C3: preload 暴露", "resetSettings: (keys)" in pre)
check("C4: 设置页恢复默认按钮", 'id="resetCfg"' in html and "$('resetCfg').addEventListener" in sjs)
check("C5: 单项按钮走共享表", "window.cat.resetSettings([k])" in sjs and "window.MRRDefaults" in sjs)
check("C6: defaults.js 进设置页", 'src/shared/defaults.js' in html)

# --- 第 7 条：演示 ---
check("D1: demo 事件类型", "DEMO: 'runtime.demo'" in et)
check("D2: 主进程发开始/结束事件", "function applyDemo(kind)" in main and "end: false" in main and "end: true" in main)
check("D3: 2 秒自动结束", "}, 2000);" in main)
check("D4: 真实输入打断", "if (this._demoToken) this._stopDemo(true);" in host)
check("D5: 演示走 pose 钩子", "_handleDemo(event)" in host and "window.__corgiPose" in host)
check("D6: IPC 通道", "DEMO_BEHAVIOR: 'demo-behavior'" in ch and "ipcMain.on(CH.DEMO_BEHAVIOR" in main)
check("D7: preload 暴露", "demoBehavior: (kind)" in pre)
check("D8: 四个演示入口", all(('data-demo="%s"' % k) in html for k in ["sleep", "pet", "typing", "personality"]))
check("D9: 不写设置文件", "saveSettings" not in main[main.index("function applyDemo"):main.index("function applyDemo")+700])

# --- 文案 ---
for k in ["undoCfg", "resetCfg", "undoHint", "resetConfirm", "toastUndone", "toastNothingUndo",
          "toastReset", "demoBtn", "demoHint", "demoTyping", "demoPet", "demoPersonality"]:
    check("E-%s: 五语言齐全" % k, i18n.count(k + ":") == 5)

print("第 5~7 条（撤销/恢复默认/演示）：%d 项通过，%d 项失败" % (passed, len(failed)))
for f in failed:
    print("  FAIL:", f)
sys.exit(1 if failed else 0)
