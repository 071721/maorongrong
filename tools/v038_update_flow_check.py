#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""v0.4 执行清单第 3 条回归：后台下载后的应用内更新链路。
用法: python tools/v038_update_flow_check.py
只验证可独立运行的部分：updater.js 的落盘替换逻辑 + main.js/i18n.js 接线静态断言。
不模拟真实网络、不退出正在运行的毛茸茸。"""
import json
import os
import shutil
import subprocess
import sys
import tempfile
import zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
UPDATER = os.path.join(ROOT, "src", "main", "updater.js")
NODE = shutil.which("node") or "node"
results = []


def check(name, ok, detail=""):
    results.append(ok)
    print(("PASS " if ok else "FAIL ") + name + ((" — " + str(detail)[:180]) if detail else ""))


def read(name):
    with open(os.path.join(ROOT, name), encoding="utf-8") as f:
        return f.read()


def make_zip(path, with_app=True):
    with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED) as z:
        if with_app:
            z.writestr("resources/app/main.js", "console.log('NEW');")
            z.writestr("resources/app/package.json", json.dumps({"version": "9.9.9"}))
            z.writestr("resources/app/src/main/new.js", "module.exports = 1;")
            z.writestr("resources/app/pets/official/cat/manifest.json", "{}")
            z.writestr("resources/app/assets/pets/cat.png", "img")
            z.writestr("resources/app/node_modules/should-not-copy.txt", "bad")
        else:
            z.writestr("README.txt", "no app here")
    return path


def make_app(base):
    app = os.path.join(base, "resources", "app")
    for rel, body in [
        ("main.js", "console.log('OLD');"),
        ("package.json", json.dumps({"version": "0.0.1"})),
        ("src/old.js", "old"),
        ("pets/old.txt", "old"),
        ("assets/old.txt", "old"),
        ("node_modules/keep.txt", "keep"),
    ]:
        p = os.path.join(app, rel)
        os.makedirs(os.path.dirname(p), exist_ok=True)
        open(p, "w", encoding="utf-8").write(body)
    return app


def run_updater(zip_path, app, extra=()):
    args = [NODE, UPDATER, "--zip", zip_path, "--app", app,
            "--pid", "999999", "--no-restart", "1"] + list(extra)
    return subprocess.run(args, cwd=ROOT, capture_output=True, text=True,
                          encoding="utf-8", errors="replace", timeout=90)


def main():
    with tempfile.TemporaryDirectory() as tmp:
        good = make_zip(os.path.join(tmp, "good.zip"))
        app = make_app(tmp)
        user_file = os.path.join(tmp, "userData", "cat-settings.json")
        os.makedirs(os.path.dirname(user_file))
        open(user_file, "w", encoding="utf-8").write('{"pet":"cat"}')

        proc = run_updater(good, app)
        check("D1: 更新器正常退出", proc.returncode == 0,
              (proc.stderr or proc.stdout)[-300:])
        check("D2: 源码文件被覆盖",
              open(os.path.join(app, "main.js"), encoding="utf-8").read().find("NEW") >= 0)
        check("D3: 版本号随包更新",
              json.load(open(os.path.join(app, "package.json"), encoding="utf-8"))["version"] == "9.9.9")
        check("D4: 新 src 落地、旧 src 清掉",
              os.path.isfile(os.path.join(app, "src", "main", "new.js")) and
              not os.path.exists(os.path.join(app, "src", "old.js")))
        check("D5: 旧 pets/assets 被替换",
              os.path.isfile(os.path.join(app, "pets", "official", "cat", "manifest.json")) and
              not os.path.exists(os.path.join(app, "assets", "old.txt")))
        check("D6: node_modules 原样保留",
              open(os.path.join(app, "node_modules", "keep.txt"), encoding="utf-8").read() == "keep" and
              not os.path.exists(os.path.join(app, "node_modules", "should-not-copy.txt")))
        check("D7: 备份目录清理干净",
              not any(n.endswith(".-update-backup") for n in os.listdir(app)),
              os.listdir(app))
        check("D8: 应用目录外的设置不动",
              open(user_file, encoding="utf-8").read() == '{"pet":"cat"}')

        no_app = make_zip(os.path.join(tmp, "no-app.zip"), with_app=False)
        p2 = run_updater(no_app, app)
        check("D9: zip 没有 resources/app 时失败", p2.returncode != 0)
        broken = os.path.join(tmp, "broken.zip")
        open(broken, "wb").write(b"bad")
        p3 = run_updater(broken, app)
        check("D10: 坏 zip 时失败", p3.returncode != 0)
        p4 = run_updater(good, os.path.join(tmp, "no-such-app"))
        check("D11: app 目录不存在时失败", p4.returncode != 0)

        # 真机路径：Electron 运行时 + ELECTRON_RUN_AS_NODE=1 必须能当 Node 跑 updater
        electron = os.path.join(ROOT, "node_modules", "electron", "dist", "electron.exe")
        app2 = make_app(os.path.join(tmp, "electron-mode"))
        env = os.environ.copy()
        env["ELECTRON_RUN_AS_NODE"] = "1"
        p5 = subprocess.run(
            [electron, UPDATER, "--zip", good, "--app", app2,
             "--pid", "999999", "--no-restart", "1"],
            cwd=ROOT, env=env, capture_output=True, text=True,
            encoding="utf-8", errors="replace", timeout=90)
        check("D18: Electron 以 Node 模式能跑更新器", p5.returncode == 0 and
              "NEW" in open(os.path.join(app2, "main.js"), encoding="utf-8").read(),
              (p5.stderr or p5.stdout)[-300:])

    main_src = read("main.js")
    i18n = read("i18n.js")
    updater = read(os.path.join("src", "main", "updater.js"))
    build = read(os.path.join("tools", "build_portable.py"))
    # 第 4 条起 restartAndUpdate 多传 sha/published 两个参数，断言按前缀匹配。
    check("D12: 主进程接了「重启并更新」",
          "function restartAndUpdate(" in main_src and "restartAndUpdate(tmpFile," in main_src and
          "tr('updateRestart')" in main_src)
    check("D13: 只在便携版显示安装按钮", "function isInstalledApp()" in main_src and "installed && done.response === 0" in main_src)
    check("D14: 三类失败分开提示",
          all(k in main_src for k in ("tr('updateNetFail')", "tr('updateVerifyFail')", "tr('updateDiskFail')")))
    check("D15: updater 用干净环境拉起",
          "env.ELECTRON_RUN_AS_NODE = '1'" in main_src and "delete env.ELECTRON_RUN_AS_NODE" in updater)
    check("D16: 五语言都补了新文案",
          i18n.count("updateRestart:") >= 5 and i18n.count("updateDiskFail:") >= 5,
          (i18n.count("updateRestart:"), i18n.count("updateDiskFail:")))
    check("D17: updater 会随打包带进 resources/app/src", 'APP_DIRS = ["src", "pets"]' in build)

    ok = sum(results)
    print("\n结果：%d 通过 / %d 失败" % (ok, len(results) - ok))
    return 0 if ok == len(results) else 1


if __name__ == "__main__":
    sys.exit(main())
