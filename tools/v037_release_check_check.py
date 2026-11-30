#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""v0.4 执行清单第 2 条回归：release_check.py 的包体断言与失败退出。
用法: python tools/v037_release_check_check.py
不跑 Electron 回归（用 --skip-regression 路径），只验证自检脚本本身。"""
import hashlib
import importlib.util
import json
import os
import sys
import tempfile
import zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TOOLS = os.path.join(ROOT, "tools")


def load(name):
    spec = importlib.util.spec_from_file_location(name, os.path.join(TOOLS, name + ".py"))
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


bp = load("build_portable")
rc = load("release_check")
VER = json.load(open(os.path.join(ROOT, "package.json"), encoding="utf-8"))["version"]
results = []


def check(name, ok, detail=""):
    results.append(ok)
    print(("PASS " if ok else "FAIL ") + name + ((" — " + str(detail)[:160]) if detail else ""))


def make_zip(path, version=VER, exe=True, pkg=True, src=True, pets=True, extra=False, traversal=False):
    with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED) as z:
        if exe:
            z.writestr("毛茸茸.exe", b"fake-exe")
        if pkg:
            z.writestr("resources/app/package.json", json.dumps({"version": version}))
        if src:
            z.writestr("resources/app/src/shared/demo.js", b"module.exports = 1;")
        if pets:
            for pet in sorted(bp.RELEASE_PETS):
                z.writestr("resources/app/pets/official/%s/manifest.json" % pet, b"{}")
        if extra:
            z.writestr("resources/app/pets/official/shiba/manifest.json", b"{}")
        if traversal:
            z.writestr("resources/app/../../evil.txt", b"bad")
    return path


def main():
    with tempfile.TemporaryDirectory() as tmp:
        good = make_zip(os.path.join(tmp, "good.zip"))
        out = os.path.join(tmp, "latest.json")
        ok, errors, info = rc.check_release(good, skip_regression=True, latest_path=out)
        check("C1: 完整包通过自检", ok, errors)
        check("C2: 返回包内版本", info.get("version") == VER, info.get("version"))
        raw = json.load(open(out, encoding="utf-8"))
        expected = hashlib.sha256(open(good, "rb").read()).hexdigest()
        check("C3: sha256 写入 latest.json", raw["assets"]["win64"]["sha256"] == expected)
        check("C4: size 写入 latest.json", raw["assets"]["win64"]["size"] == os.path.getsize(good))
        check("C5: 跳过回归时不谎报断言数", "assertions" not in info)

        cases = [
            ("C6: 缺 exe 失败", dict(exe=False), "毛茸茸.exe"),
            ("C7: 缺 package.json 失败", dict(pkg=False), "package.json"),
            ("C8: 缺 src 失败", dict(src=False), "src"),
            ("C9: 缺宠物包失败", dict(pets=False), "pets"),
            ("C10: 混入未发布宠物失败", dict(extra=True), "未发布宠物包"),
            ("C11: 版本不一致失败", dict(version="9.9.9"), "版本不一致"),
            ("C12: 非法路径失败", dict(traversal=True), "非法路径"),
        ]
        for i, (name, kwargs, keyword) in enumerate(cases):
            p = make_zip(os.path.join(tmp, "bad%d.zip" % i), **kwargs)
            ok2, errs, _ = rc.check_release(p, skip_regression=True, latest_path=os.path.join(tmp, "l%d.json" % i))
            check(name, not ok2 and any(keyword in e for e in errs), errs)

        bad = os.path.join(tmp, "not-a-zip.zip")
        open(bad, "wb").write(b"hello")
        ok3, errs3, _ = rc.check_release(bad, skip_regression=True)
        check("C13: 坏 zip 失败且报原因", not ok3 and any("zip 无法解压" in e for e in errs3), errs3)
        ok4, errs4, _ = rc.check_release(os.path.join(tmp, "missing.zip"), skip_regression=True)
        check("C14: 包不存在失败", not ok4 and any("找不到 zip" in e for e in errs4), errs4)

    ok = sum(results)
    print("\n结果：%d 通过 / %d 失败" % (ok, len(results) - ok))
    return 0 if ok == len(results) else 1


if __name__ == "__main__":
    sys.exit(main())
