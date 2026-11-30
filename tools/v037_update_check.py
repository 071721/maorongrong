#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""v0.4 执行清单第 1 条回归：打包脚本自动生成 latest.json。
用法: python tools/v037_update_check.py"""
import hashlib
import importlib.util
import json
import os
import sys
import tempfile
import zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
spec = importlib.util.spec_from_file_location("build_portable", os.path.join(ROOT, "tools", "build_portable.py"))
bp = importlib.util.module_from_spec(spec)
spec.loader.exec_module(bp)

results = []


def check(name, ok, detail=""):
    results.append(ok)
    print(("PASS " if ok else "FAIL ") + name + ((" — " + str(detail)[:160]) if detail else ""))


def main():
    with tempfile.TemporaryDirectory() as tmp:
        zip_path = os.path.join(tmp, "maorongrong-v9.9.9-win64.zip")
        with zipfile.ZipFile(zip_path, "w", zipfile.ZIP_DEFLATED) as z:
            z.writestr("毛茸茸.exe", b"fake-exe")
            z.writestr("resources/app/main.js", b"console.log(1)")
        latest_path = os.path.join(tmp, "latest.json")

        os.environ.pop("MAORONGRONG_RELEASE_NOTES", None)
        data = bp.write_latest("9.9.9", zip_path, latest_path)
        raw = json.load(open(latest_path, encoding="utf-8"))

        check("B1: latest.json 生成且字段齐全",
              all(k in raw for k in ("version", "published", "notes", "assets")) and
              all(k in raw["assets"]["win64"] for k in ("file", "sha256", "size", "downloadName")))
        check("B2: version 与打包版本一致", raw["version"] == "9.9.9", raw["version"])
        check("B3: published 是 ISO 日期", len(raw["published"]) == 10 and raw["published"][4] == "-", raw["published"])
        expected = hashlib.sha256(open(zip_path, "rb").read()).hexdigest()
        check("B4: sha256 与包内容一致", raw["assets"]["win64"]["sha256"] == expected, expected[:12])
        check("B5: size 与包体积一致", raw["assets"]["win64"]["size"] == os.path.getsize(zip_path))
        check("B6: file 用本地包名", raw["assets"]["win64"]["file"] == "maorongrong-v9.9.9-win64.zip")
        check("B7: downloadName 是 ASCII 附件名", raw["assets"]["win64"]["downloadName"].isascii())
        check("B8: 默认 notes 非空", bool(raw["notes"].strip()), raw["notes"])

        os.environ["MAORONGRONG_RELEASE_NOTES"] = "自定义发布说明"
        bp.write_latest("9.9.9", zip_path, latest_path)
        raw2 = json.load(open(latest_path, encoding="utf-8"))
        check("B9: 环境变量可覆盖发布说明", raw2["notes"] == "自定义发布说明", raw2["notes"])
        os.environ.pop("MAORONGRONG_RELEASE_NOTES", None)

    ok = sum(results)
    print("\n结果：%d 通过 / %d 失败" % (ok, len(results) - ok))
    return 0 if ok == len(results) else 1


if __name__ == "__main__":
    sys.exit(main())
