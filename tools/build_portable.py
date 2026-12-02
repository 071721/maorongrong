#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""
把 desktop-cat 打成免安装绿色版（Windows x64）。

思路：不动 npm / electron-builder，直接用本机 node_modules 里已下载的
electron 运行时 + 我们的源码，手工拼出一个可分发的目录：

    dist/毛茸茸/
      毛茸茸.exe            <- 由 electron.exe 改名
      *.dll / *.pak / ...   <- Electron 运行时
      resources/app/        <- 我们的源码（保持普通目录，方便日后替换更新）
        main.js / renderer.js / index.html / settings.* / i18n.js / assets/
        node_modules/uiohook-napi

关键点：
1. package.json 里不写 productName，保持 name=desktop-cat，
   这样 app.getPath('userData') 仍是 %APPDATA%/desktop-cat，老设置能沿用。
2. resources/app 不用 asar 打包，后续更新只需整目录覆盖（几 MB，而不是几百 MB）。
   注意：uiohook-napi 是原生模块（.node 二进制），若哪天改回 asar 单文件，
   必须靠 package.json 里 build.asarUnpack 把它解包出来，否则 .node 关在 asar 里加载不了。
   当前目录形式天然绕开这个坑，asarUnpack 配置只是留给未来的保险。
3. locales 只留用得到的 6 个语言包，省 50MB 左右。
"""
import datetime
import hashlib
import json
import os
import shutil
import subprocess
import sys
import zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ELECTRON_DIST = os.path.join(ROOT, "node_modules", "electron", "dist")
OUT = os.path.join(ROOT, "dist", "毛茸茸")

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
# v0.3 起主进程/渲染层拆分到 src/，宠物包在 pets/（main.js require ./src/*，
# PetPackageManager 扫 resources/app/pets）——不拷这些目录应用启动即崩。
APP_DIRS = ["src", "pets"]
ASSET_FILES = ["tray.png", "icon.ico", "sponsor-wechat.png", "sponsor-alipay.png"]   # 只带真正被加载的图标、快捷方式图标与设置页赞助二维码

# v0.3.6g：本版只发「新猫 + 柯基」——十只狗还要调，下次再发。
# 只拷这些宠物包（pets/official/<名字>）和对应缩略图；狗包不进安装包，
# 渲染层里狗的 SVG stage 虽然还在但不激活就不会显示。
RELEASE_PETS = {"cat", "corgi", "sphynx", "bengal", "ragdoll", "abyssinian"}
# 花色卡缩略图（不是独立宠物包，跟 cat 包走）
EXTRA_THUMBS = {"mainecoon"}

KEEP_LOCALES = {"zh-CN.pak", "zh-TW.pak", "en-US.pak", "en-GB.pak", "ja.pak", "ko.pak"}

# 运行时依赖：原生模块 + 它加载 .node 用的 node-gyp-build
RUNTIME_MODULES = ["uiohook-napi", "node-gyp-build", "adm-zip"]


def log(msg):
    print(msg, flush=True)


def sha256_file(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def app_fingerprint(app_dir):
    """执行清单第 4 条：对 resources/app 下所有文件算一个稳定摘要。
    注意 zip 自身的 sha256 不能写进包内（循环依赖），所以包内记的是
    「应用内容指纹」；打完 zip 后把整包 sha256 另写进 latest.json.buildSha，
    两个值都能让用户报问题时对上号。"""
    h = hashlib.sha256()
    for dirpath, dirnames, filenames in os.walk(app_dir):
        dirnames.sort()
        for fn in sorted(filenames):
            full = os.path.join(dirpath, fn)
            h.update(os.path.relpath(full, app_dir).replace("\\", "/").encode("utf-8"))
            with open(full, "rb") as f:
                for chunk in iter(lambda: f.read(1024 * 1024), b""):
                    h.update(chunk)
    return h.hexdigest()


def write_build_info(app_dir, ver, sha256, published):
    """写包内 build-info.json（关于页读取；详见 src/shared/build-info.js）。"""
    data = {
        "version": ver,
        "sha256": sha256,
        "published": published,
        "kind": "content",
    }
    with open(os.path.join(app_dir, "build-info.json"), "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)
        f.write("\n")


def write_latest(ver, zip_path, out_path=None, build_sha=None):
    """发布脚本自动生成项目根 latest.json（执行清单第 1 条）。
    发布说明可用环境变量 MAORONGRONG_RELEASE_NOTES 覆盖；downloadName 是
    GitHub Release 附件的 ASCII 名（附件不支持中文），内容不变故 sha256 仍对得上。"""
    notes = os.environ.get("MAORONGRONG_RELEASE_NOTES", "").strip()
    if not notes:
        notes = "毛茸茸 v%s 便携版（Windows x64）" % ver
    data = {
        "version": ver,
        "published": datetime.date.today().isoformat(),
        "notes": notes,
        "buildSha": build_sha or "",
        "assets": {
            "win64": {
                "file": os.path.basename(zip_path),
                "sha256": sha256_file(zip_path),
                "size": os.path.getsize(zip_path),
                "downloadName": "maorongrong-v%s-win64.zip" % ver,
            }
        },
    }
    out = out_path or os.path.join(ROOT, "latest.json")
    with open(out, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)
        f.write("\n")
    log("已生成更新清单：%s（sha256 %s）" % (out, data["assets"]["win64"]["sha256"][:12]))
    return data


def rmtree(p):
    if os.path.isdir(p):
        shutil.rmtree(p, ignore_errors=True)


def patch_exe_resources(exe, ver):
    """v0.4.2：把 exe 的图标和文件属性从 Electron 默认值改成「毛茸茸」。
    用 rcedit（devDependency，node_modules/rcedit/bin/rcedit-x64.exe）：
    - --set-icon 换成 assets/icon.ico（六尺寸，任务栏/桌面/资源管理器一致）
    - 版本字符串改掉 FileDescription / ProductName / CompanyName，
      否则右键属性里永远写着 Electron / GitHub, Inc.，任务栏也按它归组。"""
    rcedit = os.path.join(ROOT, "node_modules", "rcedit", "bin", "rcedit-x64.exe")
    ico = os.path.join(ROOT, "assets", "icon.ico")
    if not os.path.exists(exe):
        log("  [跳过] exe 不存在：" + exe)
        return False
    if not (os.path.exists(rcedit) and os.path.exists(ico)):
        log("  [跳过] 缺 rcedit 或 assets/icon.ico（先 npm i -D rcedit）")
        return False
    name = os.path.basename(exe)
    pairs = [
        ("ProductName", "毛茸茸"),
        ("FileDescription", "毛茸茸 · 桌面宠物"),
        ("CompanyName", "毛茸茸"),
        ("LegalCopyright", "毛茸茸"),
        ("OriginalFilename", name),
        ("InternalName", "毛茸茸"),
        ("FileVersion", ver),
        ("ProductVersion", ver),
    ]
    args = [rcedit, exe, "--set-icon", ico,
            "--set-file-version", ver, "--set-product-version", ver]
    for k, v in pairs:
        args += ["--set-version-string", k, v]
    r = subprocess.run(args, capture_output=True, text=True, encoding="utf-8", errors="replace")
    if r.returncode != 0:
        log("  [失败] rcedit 返回 %d：%s" % (r.returncode, (r.stderr or r.stdout or "").strip()[:400]))
        return False
    log("  exe 图标/版本信息已重写：%s" % name)
    return True


def main():
    if not os.path.isdir(ELECTRON_DIST):
        log("找不到 electron 运行时：" + ELECTRON_DIST)
        return 2

    if not os.path.isdir(os.path.join(ROOT, "node_modules", "uiohook-napi")):
        log("找不到 uiohook-napi，先 npm i")
        return 2

    log("清理旧产物 …")
    rmtree(OUT)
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

    # exe 改名
    old_exe = os.path.join(OUT, "electron.exe")
    new_exe = os.path.join(OUT, "毛茸茸.exe")
    if os.path.exists(old_exe):
        os.rename(old_exe, new_exe)
    # v0.4.2：改名后立刻重写内嵌图标与版本信息（Electron 默认原子图标太扎眼）
    ver0 = json.load(open(os.path.join(ROOT, "package.json"), encoding="utf-8")).get("version", "0.0.0")
    patch_exe_resources(new_exe, ver0)

    # locales 精简
    loc = os.path.join(OUT, "locales")
    if os.path.isdir(loc):
        for f in os.listdir(loc):
            if f not in KEEP_LOCALES:
                os.remove(os.path.join(loc, f))

    log("写入 resources/app …")
    app = os.path.join(OUT, "resources", "app")
    os.makedirs(app)

    for name in APP_FILES:
        src = os.path.join(ROOT, name)
        if os.path.exists(src):
            shutil.copy2(src, os.path.join(app, name))
        else:
            log("  缺少文件：" + name)
    for name in APP_DIRS:
        src = os.path.join(ROOT, name)
        if os.path.isdir(src):
            if name == "pets":
                # 只带本版发布的宠物包（狗包下次再发）
                official_src = os.path.join(src, "official")
                official_dst = os.path.join(app, "pets", "official")
                os.makedirs(official_dst)
                for pet in sorted(os.listdir(official_src)):
                    if pet not in RELEASE_PETS:
                        continue
                    shutil.copytree(os.path.join(official_src, pet),
                                    os.path.join(official_dst, pet))
                log("  宠物包：" + ", ".join(sorted(RELEASE_PETS)))
            else:
                shutil.copytree(src, os.path.join(app, name))
        else:
            log("  缺少目录：" + name)
    assets = os.path.join(app, "assets")
    os.makedirs(assets, exist_ok=True)
    for name in ASSET_FILES:
        src = os.path.join(ROOT, "assets", name)
        if os.path.exists(src):
            shutil.copy2(src, os.path.join(assets, name))
    # 设置页角色卡片的缩略图（settings.html 里按 assets/pets/<id>.png 加载）
    # 只带发布宠物的缩略图 + 花色卡用的 mainecoon
    petsThumb = os.path.join(ROOT, "assets", "pets")
    if os.path.isdir(petsThumb):
        thumb_dst = os.path.join(assets, "pets")
        os.makedirs(thumb_dst)
        wanted = RELEASE_PETS | EXTRA_THUMBS
        for fn in os.listdir(petsThumb):
            stem = os.path.splitext(fn)[0]
            if stem in wanted:
                shutil.copy2(os.path.join(petsThumb, fn), os.path.join(thumb_dst, fn))
        log("  缩略图：" + ", ".join(sorted(os.listdir(thumb_dst))))
    else:
        log("  缺少目录：assets/pets（设置页角色卡片缩略图）")

    pkg = json.load(open(os.path.join(ROOT, "package.json"), encoding="utf-8"))
    pruned = {
        "name": pkg.get("name", "desktop-cat"),
        "version": pkg.get("version", "0.0.0"),
        "description": pkg.get("description", ""),
        "main": "main.js",
        "dependencies": {
            "uiohook-napi": pkg.get("dependencies", {}).get("uiohook-napi", "^1.5.5"),
            "adm-zip": pkg.get("dependencies", {}).get("adm-zip", "^0.5.16"),
        },
    }
    with open(os.path.join(app, "package.json"), "w", encoding="utf-8") as f:
        json.dump(pruned, f, ensure_ascii=False, indent=2)

    log("复制运行时依赖 …")
    mods = os.path.join(app, "node_modules")
    os.makedirs(mods)
    for m in RUNTIME_MODULES:
        src = os.path.join(ROOT, "node_modules", m)
        if os.path.isdir(src):
            shutil.copytree(src, os.path.join(mods, m))
        else:
            log("  缺少依赖：" + m)

    # 首次使用的说明
    readme = os.path.join(OUT, "使用说明.txt")
    with open(readme, "w", encoding="utf-8") as f:
        f.write(
            "毛茸茸 · 桌面小猫\n"
            "=================\n\n"
            "1. 双击「毛茸茸.exe」就能用，不需要安装 Node 或别的东西。\n"
            "2. Windows 第一次运行可能会弹「已保护你的电脑」蓝框，\n"
            "   点「更多信息」→「仍要运行」即可（程序没做数字签名）。\n"
            "3. 想你自己的猫：右键猫 → 设置，可以改品种/毛色/眼睛/语言。\n"
            "4. 设置存在 C:\\Users\\你的用户名\\AppData\\Roaming\\desktop-cat\\cat-settings.json\n"
            "   换新版本时这个文件不会被动，设置不会丢。\n"
            "5. 更新：把新的 app 文件夹里的东西覆盖到 resources\\app\\ 即可。\n"
            "6. 双击 exe 完全没反应（无窗口无报错）：先试 Fix ACL and Run.bat。\n"
            "   有些 Win11 25H2 的受限目录缺少 AppContainer 读取权限，\n"
            "   Electron 子进程会静默崩溃；这个 bat 会补权限再启动。\n"
        )

    # 受限目录兜底启动器：补 AppContainer 读取权限再启动，清掉 ELECTRON_RUN_AS_NODE 污染。
    # 文件名与内容保持 ASCII，避免批处理编码问题；exe 用通配符匹配，不用写中文名。
    fixer = os.path.join(OUT, "Fix ACL and Run.bat")
    with open(fixer, "w", encoding="ascii", newline="\r\n") as f:
        f.write(
            "@echo off\r\n"
            "set ELECTRON_RUN_AS_NODE=\r\n"
            "icacls \"%~dp0.\" /grant *S-1-15-2-2:(OI)(CI)(RX) /T /C /Q >nul 2>&1\r\n"
            "for %%f in (\"%~dp0*.exe\") do if /i not \"%%~nxf\"==\"electron.exe\" start \"\" \"%%f\" %*\r\n"
        )

    total = 0
    for dirpath, _, filenames in os.walk(OUT):
        for fn in filenames:
            try:
                total += os.path.getsize(os.path.join(dirpath, fn))
            except OSError:
                pass

    log("")
    log("完成：%s" % OUT)
    log("体积：%.0f MB" % (total / 1024 / 1024))

    if "--zip" in sys.argv:
        log("压缩整包 …")
        ver = json.load(open(os.path.join(ROOT, "package.json"), encoding="utf-8")).get("version", "0.0.0")
        # 第 4 条：zip 不能自包含自身 sha（循环依赖），所以包内 build-info.json
        # 写「应用内容指纹」；latest.json.buildSha 记同一个值，关于页显示前 8 位。
        # assets.win64.sha256 仍是整包 sha（第 1 条下载校验用，两条链互不干扰）。
        published = datetime.date.today().isoformat()
        fp = app_fingerprint(app)
        write_build_info(app, ver, fp, published)
        zip_path = os.path.join(ROOT, "dist", "毛茸茸-v%s-win64.zip" % ver)
        with zipfile.ZipFile(zip_path, "w", zipfile.ZIP_DEFLATED, compresslevel=6) as z:
            for dirpath, _, filenames in os.walk(OUT):
                for fn in filenames:
                    full = os.path.join(dirpath, fn)
                    z.write(full, os.path.relpath(full, OUT))
        log("已打包：%s（%.1f MB）" % (zip_path, os.path.getsize(zip_path) / 1024 / 1024))
        write_latest(ver, zip_path, build_sha=fp)

    return 0


if __name__ == "__main__":
    sys.exit(main())
