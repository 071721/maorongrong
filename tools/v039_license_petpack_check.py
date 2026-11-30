#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""执行清单第 11~12 条回归：LICENSE / 宠物包规范与校验器。"""
import json
import os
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


# --- 第 11 条：LICENSE ---
lic = read("LICENSE")
readme = read("README.md")
check("A1: LICENSE 存在且非空", len(lic) > 200)
check("A2: 免费使用", "免费" in lic)
check("A3: 禁止收费倒卖", "禁止收费倒卖" in lic)
check("A4: 禁止改名发布", "禁止改名发布" in lic)
check("A5: README 链接 LICENSE", "[LICENSE](LICENSE)" in readme)
check("A6: README 链接规范", "宠物包规范.md" in readme)
check("A7: 非标准开源许可说明", "不是标准开源许可证" in lic)

# --- 第 12 条：规范 + 校验器 ---
doc = read("docs/宠物包规范.md")
validator = read("tools/validate_pet.py")
check("B1: 规范文档存在", len(doc) > 800)
for kw in ["manifest.json", "capabilities", "JS", "schemaVersion", "离线", "宠物库"]:
    check("B2-%s: 规范覆盖" % kw, kw in doc)
check("B3: 校验器复用 pet-schema", "pet-schema.js" in validator and "loadManifestFile" in validator)
check("B4: 禁止 JS 检查", "check_js_files" in validator)
check("B5: json 模式", "--json" in validator)

# 好包
r = subprocess.run(["python", os.path.join(ROOT, "tools", "validate_pet.py"),
                    os.path.join(ROOT, "examples", "pet-package-demo")],
                   capture_output=True, text=True, encoding="utf-8")
check("C1: 示例包校验通过", r.returncode == 0 and "校验通过" in r.stdout)

# 坏包：缺 manifest
with tempfile.TemporaryDirectory() as td:
    r = subprocess.run(["python", os.path.join(ROOT, "tools", "validate_pet.py"), td],
                       capture_output=True, text=True, encoding="utf-8")
    check("C2: 缺 manifest 被拒", r.returncode != 0 and "缺少 manifest.json" in r.stdout)

# 坏包：包内塞 JS
with tempfile.TemporaryDirectory() as td:
    src = os.path.join(ROOT, "examples", "pet-package-demo")
    for item in os.listdir(src):
        s = os.path.join(src, item)
        d = os.path.join(td, item)
        shutil.copytree(s, d) if os.path.isdir(s) else shutil.copy2(s, d)
    with open(os.path.join(td, "evil.js"), "w") as f:
        f.write("console.log('no');")
    r = subprocess.run(["python", os.path.join(ROOT, "tools", "validate_pet.py"), td],
                       capture_output=True, text=True, encoding="utf-8")
    check("C3: 包内 JS 被拒", r.returncode != 0 and "禁止 JS" in r.stdout)

# 坏包：非法 schemaVersion
with tempfile.TemporaryDirectory() as td:
    src = os.path.join(ROOT, "examples", "pet-package-demo")
    for item in os.listdir(src):
        s = os.path.join(src, item)
        d = os.path.join(td, item)
        shutil.copytree(s, d) if os.path.isdir(s) else shutil.copy2(s, d)
    p = os.path.join(td, "manifest.json")
    m = json.load(open(p, encoding="utf-8"))
    m["schemaVersion"] = 99
    json.dump(m, open(p, "w", encoding="utf-8"), ensure_ascii=False)
    r = subprocess.run(["python", os.path.join(ROOT, "tools", "validate_pet.py"), td],
                       capture_output=True, text=True, encoding="utf-8")
    check("C4: 非法 schemaVersion 被拒", r.returncode != 0 and "schemaVersion" in r.stdout)

print("第 11~12 条（LICENSE/宠物包规范）：%d 项通过，%d 项失败" % (passed, len(failed)))
for f in failed:
    print("  FAIL:", f)
sys.exit(1 if failed else 0)
