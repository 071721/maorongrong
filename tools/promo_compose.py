#!/usr/bin/env python
"""把 %TEMP%\\mr-promo\\frames 下的帧序列合成 1920x1080 / 25fps 的素材片，落到 01_录屏。
   - 透明段（宠物窗，960x1264 带 alpha）：铺统一暖木纹背景，宠物居中贴底
   - 不透明段（设置页 1720x1560 / OBS 1920x1080）：圆角 + 投影，居中摆放
   - 用 _stamps.json 重定时：screencast 只在画面变化时推帧，必须按时间戳铺成恒定 25fps
   用法：py tools/promo_compose.py [--only=R01,R03]
"""
import glob
import json
import math
import os
import shutil
import subprocess
import sys
import tempfile
import urllib.request

from PIL import Image, ImageDraw, ImageFilter

PROMO = r"C:\Users\apple\dsh-workspace\maorongrong-promo"
OUT_DIR = os.path.join(PROMO, "01_录屏")
FRAMES = os.path.join(tempfile.gettempdir(), "mr-promo", "frames")
WORK = os.path.join(tempfile.gettempdir(), "mr-promo", "compose")
BG_CACHE = os.path.join(tempfile.gettempdir(), "mr-promo", "bg_1920.jpg")
WALL = os.path.join(tempfile.gettempdir(), "mr-promo", "bg_raw.jpg")
WALL_URL = "https://aka.doubaocdn.com/s/p6dXj3sf0k"
FFMPEG = r"C:\Users\apple\bin\ffmpeg.exe"
W, H, FPS = 1920, 1080, 25

ORDER = [
    "R01_待机抬头", "R02_桌面全景(7只)", "R03_打字65", "R04_打字108", "R05_滚轮",
    "R06_三键气泡", "R07_摸头", "R08_呼噜", "R09_脸红", "R10_打盹", "R11_起床气",
    "R12_犯困睡", "R13_舔毛", "R14_隐私模式", "R15_密码遮蔽", "R16_OBS浏览器源",
    "R17_托盘调节", "R18_设置页自定义", "R19_语言切换", "R20_设置页缩放滑杆",
]


def background():
    if os.path.exists(BG_CACHE):
        return Image.open(BG_CACHE).convert("RGB")
    if not os.path.exists(WALL):
        urllib.request.urlretrieve(WALL_URL, WALL)
    raw = Image.open(WALL).convert("RGB").resize((W, H), Image.LANCZOS)
    wash = Image.new("RGB", (W, H), (244, 241, 234))
    bg = Image.blend(raw, wash, 0.62)
    bg.save(BG_CACHE, quality=95)
    return bg


def rounded(img, radius=16, shadow=True):
    """圆角 + 柔和投影，返回可直接贴到背景上的 RGBA 块。"""
    w, h = img.size
    mask = Image.new("L", (w, h), 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, w - 1, h - 1), radius, fill=255)
    cut = img.convert("RGBA")
    cut.putalpha(mask)
    if not shadow:
        return cut
    pad = 30
    canvas = Image.new("RGBA", (w + pad * 2, h + pad * 2), (0, 0, 0, 0))
    sh = Image.new("L", canvas.size, 0)
    ImageDraw.Draw(sh).rounded_rectangle((pad, pad + 10, pad + w - 1, pad + h - 1), radius, fill=95)
    sh = sh.filter(ImageFilter.GaussianBlur(16))
    canvas.putalpha(0)
    layer = Image.new("RGBA", canvas.size, (46, 38, 30, 0))
    layer.putalpha(sh)
    canvas = Image.alpha_composite(canvas, layer)
    canvas.alpha_composite(cut, (pad, pad))
    return canvas


def load_meta(pid):
    p = os.path.join(FRAMES, pid, "_stamps.json")
    with open(p, encoding="utf-8") as fp:
        return json.load(fp)


def compose(pid, bg):
    meta = load_meta(pid)
    files = sorted(glob.glob(os.path.join(FRAMES, pid, "f*.png")))
    if not files:
        print("SKIP", pid, "no frames")
        return None
    stamps = meta.get("stamps") or [i * 40 for i in range(len(files))]
    if len(stamps) > len(files):
        stamps = stamps[:len(files)]
    # 录屏桩存的是绝对时间戳（Date.now()），先归零再算时长
    base = stamps[0]
    stamps = [s - base for s in stamps]
    dur_ms = stamps[-1] + 220
    n = max(int(math.ceil(dur_ms / 1000 * FPS)), 2)

    first = Image.open(files[0])
    alpha = first.convert("RGBA").getchannel("A")
    transparent = alpha.getextrema()[0] < 200

    crop_box = None
    if transparent:
        # 宠物帧四周有大量透明留白：用首帧的 alpha 外框 + 留 8% 余量做统一裁窗，
        # 每帧裁同一块，避免逐帧 bbox 变化造成缩放跳动
        b = alpha.getbbox()
        if b:
            padx = int((b[2] - b[0]) * 0.08)
            pady = int((b[3] - b[1]) * 0.06)
            crop_box = (max(0, b[0] - padx), max(0, b[1] - pady),
                        min(first.width, b[2] + padx), min(first.height, b[3] + pady))

    out = os.path.join(WORK, pid)
    shutil.rmtree(out, ignore_errors=True)
    os.makedirs(out, exist_ok=True)

    if pid.startswith("R02"):
        # R02 已经是 1080p 合成帧，直接复制
        for i in range(n):
            src = files[min(i, len(files) - 1)]
            shutil.copy(src, os.path.join(out, "f%04d.png" % i))
        return out, n

    cache = {}

    def frame_at(idx):
        if idx in cache:
            return cache[idx]
        im = Image.open(files[idx]).convert("RGBA")
        if transparent:
            if crop_box:
                im = im.crop(crop_box)
            hh = 1006
            ww = round(im.width * hh / im.height)
            im = im.resize((ww, hh), Image.LANCZOS)
            y = H - 26 - hh
            x = (W - ww) // 2
            canvas = bg.copy().convert("RGBA")
            canvas.alpha_composite(im, (x, y))
            res = canvas.convert("RGB")
        else:
            if im.width <= W - 200:
                # 设置页：按高缩放，居中
                hh = min(940, H - 90)
                ww = round(im.width * hh / im.height)
                im = im.resize((ww, hh), Image.LANCZOS)
                block = rounded(im, 16)
                canvas = bg.copy().convert("RGBA")
                canvas.alpha_composite(block, ((W - block.width) // 2, (H - block.height) // 2))
                res = canvas.convert("RGB")
            else:
                res = im.convert("RGB")
        cache[idx] = res
        if len(cache) > 4:
            cache.pop(next(iter(cache)))
        return res

    cursor = 0
    for i in range(n):
        t = i * 1000 / FPS
        while cursor + 1 < len(stamps) and stamps[cursor + 1] <= t:
            cursor += 1
        frame_at(cursor).save(os.path.join(out, "f%04d.png" % i), compress_level=1)
    return out, n


def encode(pid, seqdir, n):
    mp4 = os.path.join(OUT_DIR, pid + ".mp4")
    cmd = [FFMPEG, "-y", "-loglevel", "error", "-framerate", str(FPS),
           "-i", os.path.join(seqdir, "f%04d.png"), "-frames:v", str(n),
           "-c:v", "libx264", "-preset", "medium", "-crf", "18",
           "-pix_fmt", "yuv420p", "-r", str(FPS), "-movflags", "+faststart", mp4]
    subprocess.run(cmd, check=True)
    return mp4


def main():
    only = None
    for a in sys.argv[1:]:
        if a.startswith("--only="):
            only = [s.strip() for s in a[7:].split(",") if s.strip()]
    if not os.path.exists(FFMPEG):
        print("ffmpeg 不在", FFMPEG)
        return
    os.makedirs(OUT_DIR, exist_ok=True)
    os.makedirs(WORK, exist_ok=True)
    bg = background()
    ids = [p for p in ORDER if os.path.isdir(os.path.join(FRAMES, p))]
    if only:
        ids = [p for p in ids if any(p.startswith(o) for o in only)]
    for pid in ids:
        r = compose(pid, bg)
        if not r:
            continue
        seq, n = r
        mp4 = encode(pid, seq, n)
        size = os.path.getsize(mp4)
        print("%-18s %3d 帧  %.2fs  %4.1fMB" % (pid, n, n / FPS, size / 1048576))
        shutil.rmtree(seq, ignore_errors=True)


if __name__ == "__main__":
    main()
