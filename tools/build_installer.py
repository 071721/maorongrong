#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""把 dist/毛茸茸（绿色版）包装成真正带勾选框的 Windows 安装向导。

产物：
    dist/安装程序/
        毛茸茸-安装.exe       <- Electron 运行时改名
        *.dll / *.pak / ...
        resources/app/        <- 安装向导自身
        resources/app/payload/<- 要安装的绿色版整目录
    dist/毛茸茸-安装程序-win64.zip  （带 --zip 时）
"""
import json
import os
import shutil
import sys
import zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ELECTRON_DIST = os.path.join(ROOT, "node_modules", "electron", "dist")
PAYLOAD = os.path.join(ROOT, "dist", "毛茸茸")
SETUP_SRC = os.path.join(ROOT, "tools", "setup")
OUT = os.path.join(ROOT, "dist", "安装程序")
KEEP_LOCALES = {"zh-CN.pak", "zh-TW.pak", "en-US.pak", "en-GB.pak", "ja.pak", "ko.pak"}


def log(msg):
    print(msg, flush=True)


def main():
    if not os.path.isdir(ELECTRON_DIST):
        log("找不到 Electron 运行时：" + ELECTRON_DIST)
        return 2
    if not os.path.isdir(PAYLOAD):
        log("找不到绿色版产物：" + PAYLOAD + "，先跑 tools/build_portable.py")
        return 2

    log("清理旧安装程序 …")
    if os.path.isdir(OUT):
        shutil.rmtree(OUT, ignore_errors=True)
    os.makedirs(OUT)

    log("复制 Electron 运行时 …")
    for name in os.listdir(ELECTRON_DIST):
        if name == "resources":
            continue
        src = os.path.join(ELECTRON_DIST, name)
        dst = os.path.join(OUT, name)
        if os.path.isdir(src):
            shutil.copytree(src, dst)
        else:
            shutil.copy2(src, dst)
    old_exe = os.path.join(OUT, "electron.exe")
    new_exe = os.path.join(OUT, "毛茸茸-安装.exe")
    if os.path.exists(old_exe):
        os.rename(old_exe, new_exe)

    loc = os.path.join(OUT, "locales")
    if os.path.isdir(loc):
        for f in os.listdir(loc):
            if f not in KEEP_LOCALES:
                os.remove(os.path.join(loc, f))

    log("写入安装向导 …")
    app = os.path.join(OUT, "resources", "app")
    os.makedirs(app)
    for name in ["main.js", "preload.js", "index.html", "package.json", "tray.png"]:
        src = os.path.join(SETUP_SRC, name)
        if name == "tray.png":
            src = os.path.join(ROOT, "assets", "tray.png")
        if os.path.exists(src):
            shutil.copy2(src, os.path.join(app, name))
        else:
            log("  缺少文件：" + name)

    log("复制待安装程序 …")
    shutil.copytree(PAYLOAD, os.path.join(app, "payload"))

    total = 0
    for dirpath, _, filenames in os.walk(OUT):
        for fn in filenames:
            try:
                total += os.path.getsize(os.path.join(dirpath, fn))
            except OSError:
                pass
    log("完成：%s（%.0f MB）" % (OUT, total / 1024 / 1024))

    if "--zip" in sys.argv:
        ver = json.load(open(os.path.join(ROOT, "package.json"), encoding="utf-8")).get("version", "0.1.0")
        zip_path = os.path.join(ROOT, "dist", "毛茸茸-安装程序-v%s-win64.zip" % ver)
        log("压缩安装程序 …")
        with zipfile.ZipFile(zip_path, "w", zipfile.ZIP_DEFLATED, compresslevel=6) as z:
            for dirpath, _, filenames in os.walk(OUT):
                for fn in filenames:
                    full = os.path.join(dirpath, fn)
                    z.write(full, os.path.relpath(full, OUT))
        log("已打包：%s（%.1f MB）" % (zip_path, os.path.getsize(zip_path) / 1024 / 1024))
    return 0


if __name__ == "__main__":
    sys.exit(main())
