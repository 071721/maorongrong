#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""
打「增量更新包」：只装源码，不含 Electron 运行时（几百 KB 而不是 200MB）。

用法：
    python tools/make_update.py            # 版本号取自 package.json
    python tools/make_update.py 0.1.1      # 手动指定版本号

产出：
    dist/更新/毛茸茸-更新-<版本>.zip
        main.js / preload.js / renderer.js / settings*.* / index.html / i18n.js
        assets/...
        version.txt
    对方解压后，把里面所有东西覆盖到  毛茸茸\\resources\\app\\  即可。

不含 node_modules（原生模块 uiohook-napi 不会变），所以覆盖不会破坏运行时；
也不含 cat-settings.json（它存在 %APPDATA%\\desktop-cat\\，更新不影响）。
"""
import json
import os
import re
import sys
import zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_DIR = os.path.join(ROOT, "dist", "更新")

APP_FILES = [
    "main.js",
    "preload.js",
    "renderer.js",
    "settings-preload.js",
    "settings.js",
    "settings.html",
    "index.html",
    "i18n.js",
]
ASSET_FILES = ["tray.png"]   # 只带真正被加载的图标，早期图片版残留不打包


def main():
    pkg = json.load(open(os.path.join(ROOT, "package.json"), encoding="utf-8"))
    ver = sys.argv[1] if len(sys.argv) > 1 else pkg.get("version", "0.0.0")
    ver = re.sub(r"[^\w.\-]", "", ver)

    os.makedirs(OUT_DIR, exist_ok=True)
    zip_path = os.path.join(OUT_DIR, "毛茸茸-更新-%s.zip" % ver)

    files = []
    for name in APP_FILES:
        p = os.path.join(ROOT, name)
        if os.path.exists(p):
            files.append((p, name))
    for name in ASSET_FILES:
        p = os.path.join(ROOT, "assets", name)
        if os.path.exists(p):
            files.append((p, "assets/" + name))

    with zipfile.ZipFile(zip_path, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as z:
        for full, arc in files:
            z.write(full, arc.replace("\\", "/"))
        z.writestr("version.txt", "毛茸茸 %s\n" % ver)
        z.writestr(
            "更新方法.txt",
            "更新毛茸茸\n"
            "==========\n\n"
            "1. 先退出正在运行的毛茸茸（右键猫 → 退出）。\n"
            "2. 把本压缩包里的所有文件和 assets 文件夹，\n"
            "   覆盖到毛茸茸安装目录下的 resources\\app\\ 里。\n"
            "3. 重新双击 毛茸茸.exe。\n\n"
            "覆盖时只替换程序文件，以下东西不会动：\n"
            "  - resources\\app\\node_modules\\  （原生模块，不用换）\n"
            "  - 你的设置：C:\\Users\\你\\AppData\\Roaming\\desktop-cat\\cat-settings.json\n",
        )

    size = os.path.getsize(zip_path)
    print("已生成：%s" % zip_path)
    print("文件数：%d，体积：%.0f KB" % (len(files) + 2, size / 1024))
    return 0


if __name__ == "__main__":
    sys.exit(main())
