# -*- coding: utf-8 -*-
"""毛茸茸发布脚本：用 Windows 凭据管理器里的 GitHub token 走 REST API 发版。

用法：
  py tools/release_push.py latest   # 只把 latest.json 推到 main
  py tools/release_push.py all      # latest.json + 建 Release + 上传整包 + 校验
  py tools/release_push.py verify   # 只校验远端状态

约定：读 latest.json 的 version 决定 tag 与资产名；
资产取 dist/maorongrong-v{version}-win64.zip；
Release 正文优先读 docs/release-notes-v{version}.md，没有就用 latest.json 的 notes 字段。

token 来源：LegacyGeneric 凭据 `git:https://github.com`（blob 是 UTF-16LE，直接解码即可，
不要再按 UTF-8 解——那样会得到 80 字符、中间夹 40 个 NUL，API 会 401）。
可用环境变量 GH_TOKEN 覆盖。
"""
import base64
import ctypes
import json
import os
import sys
import urllib.error
import urllib.parse
import urllib.request

REPO = "071721/maorongrong"
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
API = "https://api.github.com"


# ---------- token ----------
class _FILETIME(ctypes.Structure):
    _fields_ = [("dwLowDateTime", ctypes.c_uint32), ("dwHighDateTime", ctypes.c_uint32)]


class _CREDENTIAL(ctypes.Structure):
    _fields_ = [
        ("Flags", ctypes.c_uint32),
        ("Type", ctypes.c_uint32),
        ("TargetName", ctypes.c_wchar_p),
        ("Comment", ctypes.c_wchar_p),
        ("LastWritten", _FILETIME),
        ("CredentialBlobSize", ctypes.c_uint32),
        ("CredentialBlob", ctypes.POINTER(ctypes.c_ubyte)),
        ("Persist", ctypes.c_uint32),
        ("AttributeCount", ctypes.c_uint32),
        ("Attributes", ctypes.c_void_p),
        ("TargetAlias", ctypes.c_wchar_p),
        ("UserName", ctypes.c_wchar_p),
    ]


def _read_token():
    env = os.environ.get("GH_TOKEN", "").strip()
    if env:
        return env
    adv = ctypes.WinDLL("advapi32", use_last_error=True)
    adv.CredReadW.argtypes = [ctypes.c_wchar_p, ctypes.c_uint32, ctypes.c_uint32,
                              ctypes.POINTER(ctypes.POINTER(_CREDENTIAL))]
    ptr = ctypes.POINTER(_CREDENTIAL)()
    if not adv.CredReadW("git:https://github.com", 1, 0, ctypes.byref(ptr)):
        raise SystemExit("读不到凭据 git:https://github.com，请设置环境变量 GH_TOKEN")
    cred = ptr.contents
    raw = ctypes.string_at(cred.CredentialBlob, cred.CredentialBlobSize)
    adv.CredFree(ptr)
    for enc in ("utf-16-le", "utf-8", "mbcs"):
        try:
            tok = raw.decode(enc).replace("\x00", "").strip()
        except Exception:
            continue
        if tok:
            return tok
    raise SystemExit("凭据解码失败")


TOKEN = _read_token()


def req(method, url, data=None, headers=None):
    h = {
        "Authorization": "Bearer " + TOKEN,
        "Accept": "application/vnd.github+json",
        "User-Agent": "maorongrong-release-push",
        "X-GitHub-Api-Version": "2022-11-28",
    }
    if headers:
        h.update(headers)
    body = data
    if isinstance(data, (dict, list)):
        body = json.dumps(data).encode("utf-8")
        h["Content-Type"] = "application/json"
    r = urllib.request.Request(url, data=body, headers=h, method=method)
    try:
        with urllib.request.urlopen(r, timeout=900) as resp:
            txt = resp.read().decode("utf-8", "replace")
            try:
                return resp.status, json.loads(txt) if txt else {}
            except json.JSONDecodeError:
                return resp.status, txt
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode("utf-8", "replace")


def main():
    step = sys.argv[1] if len(sys.argv) > 1 else "all"
    meta = json.load(open(os.path.join(ROOT, "latest.json"), encoding="utf-8"))
    ver = meta["version"]
    tag = "v" + ver
    asset_name = "maorongrong-v%s-win64.zip" % ver
    asset = os.path.join(ROOT, "dist", asset_name)

    if step in ("all", "latest"):
        with open(os.path.join(ROOT, "latest.json"), "rb") as f:
            b64 = base64.b64encode(f.read()).decode("ascii")
        st, cur = req("GET", API + "/contents/latest.json?ref=main")
        sha = cur.get("sha") if isinstance(cur, dict) else None
        payload = {"message": "release: latest.json -> " + tag, "content": b64, "branch": "main"}
        if sha:
            payload["sha"] = sha
        st, res = req("PUT", API + "/contents/latest.json", payload)
        print("latest.json", st, res.get("commit", {}).get("sha") if isinstance(res, dict) else res)

    if step in ("all", "release"):
        notes_path = os.path.join(ROOT, "docs", "release-notes-%s.md" % tag)
        if os.path.exists(notes_path):
            body = open(notes_path, encoding="utf-8").read()
        else:
            body = meta.get("notes", "") + (
                "\n\n整包 sha256：`%s`\n包内 buildSha：`%s`\n"
                % (meta["assets"]["win64"]["sha256"], meta.get("buildSha", ""))
            )
        st, res = req("POST", API + "/repos/%s/releases" % REPO, {
            "tag_name": tag, "target_commitish": "main",
            "name": "毛茸茸 " + tag, "body": body,
            "draft": False, "prerelease": False,
        })
        print("create release", st)
        if isinstance(res, dict):
            print("  id", res.get("id"))
            json.dump({"id": res.get("id"), "upload_url": res.get("upload_url")},
                      open(os.path.join(os.environ.get("TEMP", ROOT), "mr_rel.json"), "w"))
        else:
            print(res[:500])

    if step in ("all", "asset"):
        info = json.load(open(os.path.join(os.environ.get("TEMP", ROOT), "mr_rel.json")))
        up = info["upload_url"].split("{")[0]
        size = os.path.getsize(asset)
        data = open(asset, "rb").read()
        st, res = req("POST", up + "?name=" + urllib.parse.quote(asset_name), data,
                      headers={"Content-Type": "application/zip", "Content-Length": str(size)})
        print("upload", st, size)
        if isinstance(res, dict):
            print("  asset id", res.get("id"), "digest", res.get("digest"), res.get("state"))
        else:
            print(res[:500])

    if step in ("all", "verify"):
        st, rel = req("GET", API + "/repos/%s/releases/tags/%s" % (REPO, tag))
        if isinstance(rel, dict):
            print("release", rel.get("tag_name"), "draft", rel.get("draft"), rel.get("html_url"))
            for a in rel.get("assets", []):
                print("  ", a.get("name"), a.get("size"), a.get("digest"), a.get("state"))
        else:
            print("release", st, rel[:400])
        st, raw = req("GET", "https://raw.githubusercontent.com/%s/main/latest.json" % REPO)
        print("remote latest.json", st, (raw if isinstance(raw, str) else json.dumps(raw))[:200])


if __name__ == "__main__":
    main()
