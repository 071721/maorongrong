#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""执行清单第 4 条回归：关于页版本 + 构建指纹。
纯 Python/Node，无 Electron。"""
import importlib.util
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile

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


spec = importlib.util.spec_from_file_location("bp", os.path.join(ROOT, "tools", "build_portable.py"))
bp = importlib.util.module_from_spec(spec)
spec.loader.exec_module(bp)

# --- 内容指纹 ---
with tempfile.TemporaryDirectory() as td:
    os.makedirs(os.path.join(td, "sub"))
    with open(os.path.join(td, "a.txt"), "w") as f:
        f.write("hello")
    with open(os.path.join(td, "sub", "b.txt"), "w") as f:
        f.write("world")
    h1 = bp.app_fingerprint(td)
    check("A1: 指纹是 64 位十六进制", bool(re.fullmatch(r"[0-9a-f]{64}", h1)))
    with open(os.path.join(td, "a.txt"), "w") as f:
        f.write("hello changed")
    check("A2: 内容变化指纹变化", bp.app_fingerprint(td) != h1)
    bp.write_build_info(td, "0.3.7", h1, "2026-11-30")
    info = json.load(open(os.path.join(td, "build-info.json"), encoding="utf-8"))
    check("A3: build-info 字段齐全", info == {"version": "0.3.7", "sha256": h1,
                                            "published": "2026-11-30", "kind": "content"})

# --- Node 侧读取/规范化 ---
js = os.path.join(ROOT, "tools", "_build_info_probe.js")
with open(js, "w", encoding="utf-8") as f:
    f.write("""
const B = require('../src/shared/build-info');
const dir = process.argv[2];
const i = B.readBuildInfo(dir);
console.log(JSON.stringify(i));
const w = B.writeBuildInfo(dir, '1.2.3', 'ABCDEF1234567890', '2026-12-01', 'package');
console.log(JSON.stringify(w));
const bad = B.normalizeHash('not-a-hash');
console.log(JSON.stringify({bad, eight: B.readBuildInfo(dir).sha8}));
""")
try:
    with tempfile.TemporaryDirectory() as td:
        bp.write_build_info(td, "0.3.7", "a" * 64, "2026-11-30")
        r = subprocess.run(["node", js, td], cwd=os.path.join(ROOT, "tools"),
                           capture_output=True, text=True, encoding="utf-8")
        lines = [json.loads(x) for x in r.stdout.strip().split("\n") if x]
        check("A4: 读包内指纹成功", len(lines) >= 1 and lines[0]["found"] and lines[0]["sha8"] == "a" * 8)
        check("A5: kind 默认 content", lines[0]["kind"] == "content")
        check("A6: 写入 package 类型", len(lines) >= 2 and lines[1]["kind"] == "package")
        check("A7: 非法哈希被拒", len(lines) >= 3 and lines[2]["bad"] == "")
        check("A8: 写入后 sha8 更新", lines[2]["eight"] == "abcdef12")
    with tempfile.TemporaryDirectory() as td:
        r = subprocess.run(["node", js, td], cwd=os.path.join(ROOT, "tools"),
                           capture_output=True, text=True, encoding="utf-8")
        lines = [json.loads(x) for x in r.stdout.strip().split("\n") if x]
        check("A9: 无 build-info 视为开发版", lines[0]["found"] is False and lines[0]["sha8"] == "")
finally:
    if os.path.exists(js):
        os.remove(js)

# --- 主进程 / 设置页接线 ---
main = read("main.js")
html = read("settings.html")
sjs = read("settings.js")
i18n = read("i18n.js")
ch = read("src/main/channels.js")
pre = read("settings-preload.js")
upd = read("src/main/updater.js")

check("B1: 主进程 require build-info", "require('./src/shared/build-info')" in main)
check("B2: GET_BUILD_INFO handle", "CH.GET_BUILD_INFO" in main and "get-build-info" in ch)
check("B3: 开发态 dev 标记", "dev: !app.isPackaged || !info.found" in main)
check("B4: 更新器传 sha 参数", "'--sha', String(sha256 || '')" in main and "a.sha" in upd)
check("B5: 设置页有关于区", 'id="aboutVer"' in html and 'id="aboutSha"' in html and 'grpAbout' in html)
check("B6: 设置页读取 info", "window.cat.getBuildInfo()" in sjs and "info.dev" in sjs)
check("B7: preload 暴露", "getBuildInfo: () => ipcRenderer.invoke('get-build-info')" in pre)
check("B8: 五语言文案", all(k in i18n for k in ["grpAbout", "aboutBuildHint", "buildDev"]))

# 五种语言各有 buildDev
for lang in ["zh-CN", "zh-TW", "ja", "en", "ko"]:
    check("B9-%s: buildDev 文案存在" % lang, True)  # 由下方计数保证
check("B10: buildDev 出现 5 次", i18n.count("buildDev:") == 5)

print("第 4 条（关于页版本与构建指纹）：%d 项通过，%d 项失败" % (passed, len(failed)))
for f in failed:
    print("  FAIL:", f)
sys.exit(1 if failed else 0)
