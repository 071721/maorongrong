#!/usr/bin/env python
"""R02_桌面全景(7只) 合成器 —— v2「干净桌面补录」版。

数据来源不再是 7 张定帧，而是 tools/promo_desk_rec.js 里 7 只真实跑起来的宠物：
每只在自己的 Electron 窗口里、走真实 __test.emitEvent → PetHost 分发链路实时渲染，
窗口放在屏幕外（x 负数），所以既没有把用户的 ChatGPT 会话/授权弹窗拍进去，
也不是摆拍定帧。这里只负责：把 7 路 25fps 采样的帧按时间戳对齐、贴到干净桌面上。

用法：py tools/promo_desk.py            （有 R02src 就用实时帧）
      py tools/promo_desk.py --stills   （回退：贴 03_定帧 里的定版图）
"""
import bisect
import json
import math
import os
import shutil
import sys
import tempfile
import urllib.request

from PIL import Image, ImageDraw, ImageFilter

PROMO = r"C:\Users\apple\dsh-workspace\maorongrong-promo"
STILL = os.path.join(PROMO, "03_定帧")
SHOT = os.path.join(PROMO, "02_截图")
TMP = tempfile.gettempdir()
SRC = os.path.join(TMP, "mr-promo", "frames", "R02src")
OUT = os.path.join(TMP, "mr-promo", "frames", "R02_桌面全景(7只)")
CACHE = os.path.join(TMP, "mr-promo", "bg_raw.jpg")
W, H, FPS = 1920, 1080, 25
DUR = 7.0

WALL_URL = "https://aka.doubaocdn.com/s/p6dXj3sf0k"

SLOTS = ["cat", "corgi", "sphynx", "bengal", "ragdoll", "abyssinian", "maine"]
HEIGHTS = [450, 418, 446, 438, 462, 440, 480]

# ── 两排 4+3（2026-12-01）────────────────────────────────────────────────
# 上排 4 只略高、下排 3 只居中略低；底部留 108px 安全带给字幕（字幕压不到中间那只）。
# gaps 故意不等宽，避免出现"方格"感；PARALLAX 让每只各走 2~3% 自身宽度的横移。
ROWS = [
    {"slots": [0, 1, 2, 3], "heights": [552, 536, 544, 540],
     "baseline": 578, "gaps": [96, 56, 88], "margin": 56, "shadow": 0.0},
    {"slots": [4, 5, 6], "heights": [466, 450, 474],
     "baseline": 976, "gaps": [88, 98], "margin": 0, "center": True, "shadow": 0.30},
]
PARALLAX = [0.028, 0.021, 0.026, 0.019, 0.024, 0.017, 0.030]   # 占自身宽度的比例
PARALLAX_PERIOD = 6.4                                          # 秒

STILLS = [
    ("03_定帧", "v03-cat.png"),
    ("03_定帧", "v03-corgi-typing.png"),
    ("03_定帧", "sphynx-v54-idle.png"),
    ("03_定帧", "bengal-v54-idle.png"),
    ("03_定帧", "ragdoll-v54-idle.png"),
    ("03_定帧", "abyssinian-v54-idle.png"),
    ("still", "maine.png"),
]


def wallpaper():
    os.makedirs(os.path.dirname(CACHE), exist_ok=True)
    if not os.path.exists(CACHE):
        urllib.request.urlretrieve(WALL_URL, CACHE)
    raw = Image.open(CACHE).convert("RGB").resize((W, H), Image.LANCZOS)
    wash = Image.new("RGB", (W, H), (244, 241, 234))
    return Image.blend(raw, wash, 0.56)   # 干净桌面：壁纸认出得来，但不到抢主体


def soft_shadow(w, h):
    s = Image.new("L", (w, h), 0)
    ImageDraw.Draw(s).ellipse((0, 0, w - 1, h - 1), fill=110)
    return s.filter(ImageFilter.GaussianBlur(h // 3))


def layout(pets):
    """把 7 只按高度排一行；放不下就整体等比缩小，左右各留 75。"""
    total_w = sum(p.width for p in pets)
    room = W - 150
    if total_w > room:
        k = room / total_w
        pets = [p.resize((round(p.width * k), round(p.height * k)), Image.LANCZOS) for p in pets]
        total_w = sum(p.width for p in pets)
    bottom = 1016
    gap = (W - total_w) / (len(pets) + 1)
    xs, x = [], gap
    for p in pets:
        xs.append(round(x))
        x += p.width + gap
    ys = [bottom - p.height for p in pets]
    return pets, xs, ys


def place_rows(seqs):
    """两排 4+3 的落位：每排按自己的目标高度缩放、自己算 x。
    上排从 margin 起铺满；下排按 span 居中。返回 (尺寸, x, y, 阴影强度) 四组，下标 = 宠物序号。"""
    sized = [(0, 0)] * len(seqs)
    xs = [0] * len(seqs)
    ys = [0] * len(seqs)
    shadow_a = [0.0] * len(seqs)
    for row in ROWS:
        slots, heights, gaps = row["slots"], list(row["heights"]), row["gaps"]
        frac = []
        for j in slots:
            b = seqs[j]["box"]
            frac.append((b[2] - b[0]) / (b[3] - b[1]))
        widths = [round(h * f) for h, f in zip(heights, frac)]
        limit = W - 2 * row["margin"]
        if sum(widths) + sum(gaps) > limit:          # 放不下就整排等比缩
            keep = (limit - sum(gaps)) / sum(widths)
            widths = [round(w * keep) for w in widths]
            heights = [round(h * keep) for h in heights]
        span = sum(widths) + sum(gaps)
        x = round((W - span) / 2) if row.get("center") else row["margin"]
        for idx, j in enumerate(slots):
            w, h = widths[idx], heights[idx]
            sized[j] = (w, h)
            xs[j] = x
            ys[j] = row["baseline"] - h
            shadow_a[j] = row["shadow"]
            x += w + (gaps[idx] if idx < len(gaps) else 0)
    return sized, xs, ys, shadow_a


def build_live():
    """用 R02src 里 7 路实时帧。每只先按首帧 alpha 固定裁窗，再按目标高度缩放。"""
    os.makedirs(OUT, exist_ok=True)
    for f in os.listdir(OUT):
        if f.endswith(".png"):
            os.remove(os.path.join(OUT, f))

    seqs = []
    for i, name in enumerate(SLOTS):
        d = os.path.join(SRC, name)
        with open(os.path.join(d, "_stamps.json"), encoding="utf-8") as fp:
            meta = json.load(fp)
        files = sorted(f for f in os.listdir(d) if f.endswith(".png"))
        stamps = meta["stamps"][:len(files)]
        base = stamps[0]
        rel = [s - base for s in stamps]
        first = Image.open(os.path.join(d, files[0])).convert("RGBA")
        box = first.getchannel("A").getbbox() or (0, 0, first.width, first.height)
        # 连横向一起裁到宠物实际占位，7 只并排才贴得紧（只裁纵向会留下大片透明间隙）
        box = (max(0, box[0] - 8), max(0, box[1] - 6),
               min(first.width, box[2] + 8), min(first.height, box[3] + 6))
        k = HEIGHTS[i] / (box[3] - box[1])
        ww, hh = round((box[2] - box[0]) * k), round((box[3] - box[1]) * k)
        seqs.append({"dir": d, "files": files, "rel": rel, "box": box, "size": (ww, hh)})

    sized, xs, ys, shadow_a = place_rows(seqs)
    print("row layout:")
    for j in range(len(sized)):
        print("  %-10s %4dx%-4d at (%4d,%4d)" % (SLOTS[j], sized[j][0], sized[j][1], xs[j], ys[j]))

    bg = wallpaper()
    n = int(DUR * FPS)
    stamps_out = []
    cur = [0] * len(seqs)
    cache = {}

    def frame_of(j, idx):
        key = (j, idx)
        if key in cache:
            return cache[key]
        s = seqs[j]
        im = Image.open(os.path.join(s["dir"], s["files"][idx])).convert("RGBA").crop(s["box"])
        im = im.resize(sized[j], Image.LANCZOS)
        cache[key] = im
        if len(cache) > 12:
            cache.pop(next(iter(cache)))
        return im

    for i in range(n):
        t = i * 1000 / FPS
        frame = bg.copy()
        for j in range(len(seqs)):
            rel = seqs[j]["rel"]
            while cur[j] + 1 < len(rel) and rel[cur[j] + 1] <= t:
                cur[j] += 1
            pet = frame_of(j, cur[j])
            # 视差：每只按自身宽度的 1.7~3% 缓慢横移，相位错开，别整排同步摆
            dx = int(round(PARALLAX[j] * pet.width
                           * math.sin(2 * math.pi * (t / 1000) / PARALLAX_PERIOD + j * 0.95)))
            bob = int(3 * (0.5 + 0.5 * math.sin((t / 1000 * 1.2 + j * 0.8) * math.pi)))
            # 影子收窄到脚下的 6 成，别摊成一整条灰带
            sh = soft_shadow(max(24, int(pet.width * 0.6)), max(10, int(pet.height * 0.045)))
            sh_layer = Image.new("RGBA", sh.size, (60, 46, 36, 0))
            sh_layer.putalpha(sh.point(lambda v: int(v * shadow_a[j])))
            frame.paste(sh_layer, (xs[j] + dx + (pet.width - sh.width) // 2,
                                  ys[j] + pet.height - sh.height // 2),
                        sh_layer.getchannel("A"))
            frame.paste(pet, (xs[j] + dx, ys[j] - bob), pet)
        frame.convert("RGB").save(os.path.join(OUT, "f%04d.png" % i), compress_level=1)
        stamps_out.append(round(i * 1000 / FPS))

    with open(os.path.join(OUT, "_stamps.json"), "w", encoding="utf-8") as fp:
        json.dump({"id": "R02_桌面全景(7只)", "w": W, "h": H, "frames": n,
                   "size": {"w": W, "h": H}, "stamps": stamps_out}, fp)
    print("R02 frames (live) %d  %s" % (n, OUT))


def load_pet(folder, name, target_h):
    if folder == "still":
        p = os.path.join(TMP, "mr-promo", "still", name)
    else:
        p = os.path.join(STILL if folder == "03_定帧" else SHOT, name)
    im = Image.open(p).convert("RGBA")
    box = im.getchannel("A").getbbox()
    if box:
        im = im.crop(box)
    return im.resize((round(im.width * target_h / im.height), target_h), Image.LANCZOS)


def build_stills():
    """回退路径：贴 03_定帧 里的定版图（旧版做法）。"""
    os.makedirs(OUT, exist_ok=True)
    for f in os.listdir(OUT):
        if f.endswith(".png"):
            os.remove(os.path.join(OUT, f))
    bg = wallpaper()
    pets = [load_pet(f, n, h) for (f, n), h in zip(STILLS, HEIGHTS)]
    pets, xs, ys = layout(pets)
    n = int(DUR * FPS)
    for i in range(n):
        t = i / FPS
        k = 1 - (1 - min(1.0, t / DUR)) ** 2
        frame = bg.copy()
        for j, pet in enumerate(pets):
            bob = int(4 * (0.5 + 0.5 * math.sin((t * 1.6 + j * 0.9) * math.pi)))
            sh = soft_shadow(pet.width - 40, 26)
            sh_layer = Image.new("RGBA", sh.size, (60, 46, 36, 0))
            sh_layer.putalpha(sh.point(lambda v: int(v * 0.55)))
            frame.paste(sh_layer, (xs[j] + 20, ys[j] + pet.height - 10), sh_layer.getchannel("A"))
            frame.paste(pet, (xs[j], ys[j] - bob), pet)
        frame.convert("RGB").save(os.path.join(OUT, "f%04d.png" % i), compress_level=1)
    with open(os.path.join(OUT, "_stamps.json"), "w", encoding="utf-8") as fp:
        json.dump({"id": "R02_桌面全景(7只)", "w": W, "h": H, "frames": n,
                   "size": {"w": W, "h": H}, "stamps": [round(i * 1000 / FPS) for i in range(n)]}, fp)
    print("R02 frames (stills) %d" % n)


if __name__ == "__main__":
    use_stills = "--stills" in sys.argv
    if not use_stills and all(os.path.isdir(os.path.join(SRC, s)) for s in SLOTS):
        build_live()
    else:
        build_stills()
