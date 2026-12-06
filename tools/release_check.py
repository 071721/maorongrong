#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""v0.4 执行清单第 2 条：发布前自检（把 HANDOFF 第 6 节的人工 checklist 脚本化）。

用法：
    python tools/release_check.py                     # 检查 dist/毛茸茸-v<版本>-win64.zip
    python tools/release_check.py path/to/other.zip  # 指定包
    python tools/release_check.py --skip-regression  # 只做包体检查（调试用；正式发版禁止）

做四件事，任何一步失败立即 exit 1：
    1. 解压 zip 到临时目录，断言关键文件/目录齐全、宠物包白名单、版本一致；
    2. 跑现有回归（tools/v03*_check.js 与 tools/v040_*_check.js）；
    3. 输出 zip 的 sha256；
    4. 写项目根 latest.json 草稿（与 build_portable.py 共用同一个写出函数）。

注：为免把 220MB 的 Electron 运行时再解一遍，只把 resources/app 下要检查的
src / pets / package.json 解到临时目录；exe 的存在性从 zip 中央目录断言。
"""
import argparse
import json
import os
import shutil
import subprocess
import sys
import tempfile
import zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TOOLS = os.path.join(ROOT, "tools")
if TOOLS not in sys.path:
    sys.path.insert(0, TOOLS)
import build_portable as bp  # noqa: E402  (复用 RELEASE_PETS / write_latest / sha256_file)

REGRESSIONS = [
    "v03_check.js",
    "v031_privacy_check.js",
    "v031_check.js",
    "v032_check.js",
    "v033_check.js",
    "v034_check.js",
    "v035_check.js",
    "v036_check.js",
    "v040_ux_check.js",
    "v040_demo_check.js",
    "v041_second_batch_check.js",
    "v042_third_batch_check.js",
    "v043_check.js",
    "v044_check.js",
  "v045_check.js",
  "v046_check.js",
  "v047_check.js",
  # v0.4.5 B7：65% / 108 键双键盘布局
  "v048_check.js",
  # v0.5 C 级：本地控制面 + confirm 姿态
  "v049_check.js",
  # v0.5 C 级：MCP 包（stdio 转发控制面）
  os.path.join("mr-mcp", "v050_check.js"),
  # v0.6 修复清单 P3：键盘布局边界尺寸 + README/版本/构建信息同步
  "v050_kb_check.js",
  "v050_sync_check.js",
  # v0.6.0 Batch 1：Manifest Schema v3 + 声明式字段校验
  "v060_schema_check.js",
  # v0.6.0 Batch 2：SVG 清洗 + 场景 + 资源上限
  "v060_svg_sanitizer_check.js",
  # v0.6.0 Batch 3：动画格式 + 动画引擎 + 主进程读盘
  "v060_animation_check.js",
  # v0.6.0 Batch 4：行为格式 + 行为状态机 + 主进程读盘
  "v060_behavior_check.js",
  # v0.6.0 Batch 5：声明式适配器 + 动态容器 + PetHost 分流与回滚
  "v060_declarative_adapter_check.js",
  # v0.6.0 Batch 6：示例包 + 安装期资源体检 + 预览图
  "v060_install_check.js",
  # v0.6.4 稳定性修复 Batch 1：狗狗吐舌接共通状态机（舌位/幅度/收回/打断/切宠不残留）
  "v064_tongue_check.js",
  # v0.6.4 稳定性修复 Batch 2：狗狗头部水平位移 shake.headDx 接进通用 Adapter
  "v065_head_dx_check.js",
  # v0.6.4 稳定性修复 Batch 3：v0.6.3 身体甩毛回归（十通道接入/正反变换/爪子钉键帽/打断恢复/归零）
  "v066_body_shake_check.js",
  # v0.6.4 CAT 舌头：四只花纹猫补 tongueY（舔毛 transform 不再 NaN、亮起/隐藏/连两轮可重复）
  # （CAT-T1 复核结论是「无缺陷」，防误改断言加在 v064 的 D2~D4，不单列批次）
  "v067_cat_tongue_y_check.js",
  # v0.6.5 窗口位置：拖动落盘（补 move 监听）+ 恢复判定（≥60px 可见就原样，否则收敛）
  "v068_window_pos_check.js",
]
EXE = "毛茸茸.exe"
APP_PREFIX = "resources/app/"
SRC_PREFIX = APP_PREFIX + "src/"
PETS_PREFIX = APP_PREFIX + "pets/"
PKG_NAME = APP_PREFIX + "package.json"


def log(msg):
    print(msg, flush=True)


def _safe_rel(name):
    """拒绝 zip 里的绝对路径 / .. 穿越；返回规范化后的相对路径或 None。"""
    rel = name.replace("\\", "/").lstrip("/")
    if ":" in rel.split("/")[0] or not rel:
        return None
    parts = []
    for part in rel.split("/"):
        if part in ("", "."):
            continue
        if part == "..":
            return None
        parts.append(part)
    return "/".join(parts)


def check_archive(zip_path, tmp):
    """把要检查的部分解到 tmp，返回 (errors, package_version)。"""
    errors = []
    if not os.path.isfile(zip_path):
        return ["找不到 zip：" + zip_path], None
    try:
        with zipfile.ZipFile(zip_path) as z:
            names = z.namelist()
            # 文件与目录断言
            if EXE not in names:
                errors.append("缺少文件：" + EXE)
            if PKG_NAME not in names:
                errors.append("缺少文件：" + PKG_NAME)
            if not any(n.startswith(SRC_PREFIX) for n in names):
                errors.append("缺少目录：" + SRC_PREFIX.rstrip("/"))
            if not any(n.startswith(PETS_PREFIX) for n in names):
                errors.append("缺少目录：" + PETS_PREFIX.rstrip("/"))
            # 只解需要检查的成员，跳过 220MB 的 Electron 运行时
            for info in z.infolist():
                rel = _safe_rel(info.filename)
                if rel is None:
                    errors.append("zip 内有非法路径：" + info.filename)
                    continue
                if rel == PKG_NAME or rel.startswith(SRC_PREFIX) or rel.startswith(PETS_PREFIX):
                    z.extract(info, tmp)
    except (zipfile.BadZipFile, OSError) as e:
        return ["zip 无法解压：" + str(e)], None

    app = os.path.join(tmp, "resources", "app")
    pkg_path = os.path.join(app, "package.json")
    version = None
    if os.path.isfile(pkg_path):
        try:
            version = json.load(open(pkg_path, encoding="utf-8")).get("version")
            if not version:
                errors.append("包内 package.json 没有 version")
        except (ValueError, OSError) as e:
            errors.append("包内 package.json 无法读取：" + str(e))
    else:
        errors.append("解包后找不到：" + PKG_NAME)

    official = os.path.join(app, "pets", "official")
    if os.path.isdir(official):
        found = sorted(n for n in os.listdir(official)
                       if os.path.isdir(os.path.join(official, n)))
        extra = [n for n in found if n not in bp.RELEASE_PETS]
        missing = [n for n in sorted(bp.RELEASE_PETS) if n not in found]
        if extra:
            errors.append("含未发布宠物包：" + ", ".join(extra))
        if missing:
            errors.append("缺少应发布宠物包：" + ", ".join(missing))
        log("  宠物包：%s" % (", ".join(found) or "（空）"))
    else:
        errors.append("缺少目录：" + PETS_PREFIX + "official")
    return errors, version


def run_regressions():
    """跑 8 套 Electron 回归；返回 (errors, 通过断言数)。"""
    errors = []
    electron = os.path.join(ROOT, "node_modules", "electron", "dist", "electron.exe")
    if not os.path.isfile(electron):
        return ["找不到 Electron 运行时：" + electron], 0
    env = os.environ.copy()
    env.pop("ELECTRON_RUN_AS_NODE", None)  # Agent shell 里的污染会让 Electron 直接退出
    total = 0
    for name in REGRESSIONS:
        script = os.path.join(TOOLS, name)
        try:
            proc = subprocess.run(
                [electron, script], cwd=ROOT, env=env,
                capture_output=True, text=True, encoding="utf-8", errors="replace",
                timeout=300,
            )
        except (OSError, subprocess.TimeoutExpired) as e:
            errors.append("%s 执行失败：%s" % (name, e))
            continue
        out = (proc.stdout or "") + (proc.stderr or "")
        passed = sum(1 for line in out.splitlines() if line.startswith("PASS "))
        total += passed
        failed = any(line.startswith("FAIL ") for line in out.splitlines())
        if proc.returncode != 0 or failed:
            tail = "\n".join(out.splitlines()[-12:])
            errors.append("%s 失败（退出码 %d）：\n%s" % (name, proc.returncode, tail))
        else:
            log("  %-24s %d 项通过" % (name, passed))
    if total == 0 and not errors:
        errors.append("回归脚本没有输出任何断言结果")
    return errors, total


def check_release(zip_path, skip_regression=False, latest_path=None):
    """返回 (是否通过, 错误列表, 信息字典)。不抛异常；供命令行与测试复用。"""
    errors, info = [], {}
    log("[1/4] 检查包体结构 …")
    tmp = tempfile.mkdtemp(prefix="mr-release-check-")
    try:
        zip_errors, inner_version = check_archive(zip_path, tmp)
        errors.extend(zip_errors)
        info["version"] = inner_version
        if not zip_errors:
            try:
                root_version = json.load(
                    open(os.path.join(ROOT, "package.json"), encoding="utf-8")
                ).get("version")
            except (ValueError, OSError) as e:
                errors.append("项目根 package.json 无法读取：" + str(e))
                root_version = None
            info["root_version"] = root_version
            if inner_version and root_version and inner_version != root_version:
                errors.append("版本不一致：包内 %s / 项目根 %s" % (inner_version, root_version))
    finally:
        shutil.rmtree(tmp, ignore_errors=True)
    if errors:
        return False, errors, info

    if not skip_regression:
        log("[2/4] 跑 %d 套回归 …" % len(REGRESSIONS))
        reg_errors, total = run_regressions()
        errors.extend(reg_errors)
        info["assertions"] = total
        if errors:
            return False, errors, info
        log("  回归全部通过：%d 项断言" % total)
    else:
        log("[2/4] 跳过回归（--skip-regression，正式发版禁止）")

    log("[3/4] 计算 sha256 …")
    digest = bp.sha256_file(zip_path)
    info["sha256"] = digest
    info["size"] = os.path.getsize(zip_path)
    log("  sha256 %s" % digest)

    log("[4/4] 写 latest.json 草稿 …")
    out = latest_path or os.path.join(ROOT, "latest.json")
    # 第 4 条：包内 build-info.json 的应用内容指纹同步写进 latest.json.buildSha，
    # 与客户端「关于」页显示的前 8 位对得上（整包 sha256 仍在 assets.win64.sha256）。
    build_sha = ""
    try:
        with zipfile.ZipFile(zip_path) as z:
            bi = APP_PREFIX + "build-info.json"
            if bi in z.namelist():
                build_sha = json.loads(z.read(bi).decode("utf-8")).get("sha256", "")
    except (ValueError, KeyError, zipfile.BadZipFile):
        build_sha = ""
    bp.write_latest(info["version"], zip_path, out, build_sha=build_sha)
    info["latest_path"] = out
    log("发布前自检通过，可以发版。")
    return True, errors, info


def main(argv=None):
    parser = argparse.ArgumentParser(description="毛茸茸发布前自检")
    root_ver = json.load(open(os.path.join(ROOT, "package.json"), encoding="utf-8")).get("version", "0.0.0")
    parser.add_argument("zip_path", nargs="?",
                        default=os.path.join(ROOT, "dist", "毛茸茸-v%s-win64.zip" % root_ver),
                        help="待检查的 zip（默认 dist/毛茸茸-v<版本>-win64.zip）")
    parser.add_argument("--skip-regression", action="store_true",
                        help="只做包体检查；正式发版禁止")
    parser.add_argument("--out", default=None, help="latest.json 草稿输出路径（默认项目根）")
    args = parser.parse_args(argv)

    ok, errors, _ = check_release(args.zip_path, args.skip_regression, args.out)
    if not ok:
        log("")
        log("发布前自检失败，终止发版：")
        for e in errors:
            log("  - " + e)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
