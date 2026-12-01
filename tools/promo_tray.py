#!/usr/bin/env python
"""R17_托盘调节：托盘菜单是 Windows 原生菜单，录不到干净背景（真屏会带出用户桌面）。
   这里用本机实拍的两张菜单像素（tray_menu.png / tray_menu2.png，右键托盘图标截下来的），
   裁成圆角卡片，再叠到干净桌面上做成「右键托盘 → 菜单弹出 → 切换宠物子菜单滑出」的镜头。
   用法：py tools/promo_tray.py
"""
import json
import math
import os
import tempfile

from PIL import Image, ImageDraw, ImageFilter

ROOT = r"C:\Users\apple\WorkBuddy\2026-11-22-14-32-13\desktop-cat"
STILL = os.path.join(tempfile.gettempdir(), "mr-promo", "still")
OUT = os.path.join(tempfile.gettempdir(), "mr-promo", "frames", "R17_托盘调节")
W, H, FPS = 1920, 1080, 25
DUR = 9.0


def ease(t):
    t = max(0.0, min(1.0, t))
    return 1 - (1 - t) ** 3


def rounded_card(img, radius=12, shadow=18):
    w, h = img.size
    mask = Image.new("L", (w, h), 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, w - 1, h - 1), radius, fill=255)
    card = img.convert("RGBA")
    card.putalpha(mask)
    pad = 26
    canvas = Image.new("RGBA", (w + pad * 2, h + pad * 2), (0, 0, 0, 0))
    sh = Image.new("L", canvas.size, 0)
    ImageDraw.Draw(sh).rounded_rectangle((pad, pad + 8, pad + w - 1, pad + h - 1), radius, fill=110)
    sh = sh.filter(ImageFilter.GaussianBlur(shadow))
    layer = Image.new("RGBA", canvas.size, (40, 34, 28, 0))
    layer.putalpha(sh)
    canvas = Image.alpha_composite(canvas, layer)
    canvas.alpha_composite(card, (pad, pad))
    return canvas


def cursor_img():
    s = 44
    im = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    pts = [(6, 4), (6, 32), (13, 25), (18, 37), (23, 35), (18, 23), (28, 23)]
    d.polygon(pts, fill=(255, 255, 255, 255), outline=(30, 30, 30, 255))
    d.line([(7, 6), (7, 30)], fill=(30, 30, 30, 255), width=2)
    return im


def build():
    os.makedirs(OUT, exist_ok=True)
    for f in os.listdir(OUT):
        if f.endswith(".png"):
            os.remove(os.path.join(OUT, f))

    bg = Image.open(os.path.join(tempfile.gettempdir(), "mr-promo", "bg_raw.jpg")).convert("RGB").resize((W, H))
    bg = Image.blend(bg, Image.new("RGB", (W, H), (244, 241, 234)), 0.62)

    m1 = Image.open(os.path.join(STILL, "tray_menu.png")).convert("RGB").crop((2034, 1016, 2448, 1562))
    # 裁剪口离卡片底边还差十几像素，底部补一条卡片底色，免得露出截断的残行
    padded = Image.new("RGB", (m1.width, m1.height + 16), (249, 249, 249))
    padded.paste(m1, (0, 0))
    m1 = padded
    # 卡片右缘外面沾着桌面水印的一小截白，直接补成卡片底色
    im1 = m1.load()
    for y in range(m1.height):
        for x in range(m1.width - 6, m1.width):
            im1[x, y] = (249, 249, 249)
    # 子菜单原图里有「激活 Windows」水印、又超出屏幕，截到水印之上，底部用渐隐收边
    m2 = Image.open(os.path.join(STILL, "tray_menu2.png")).convert("RGB").crop((2496, 974, 2790, 1396))
    k = 0.65
    main = rounded_card(m1.resize((round(m1.width * k), round(m1.height * k)), Image.LANCZOS))
    sub = rounded_card(m2.resize((round(m2.width * k), round(m2.height * k)), Image.LANCZOS))
    # 底部渐隐（作用在卡片自身 alpha 上，卡片外圈阴影保留）
    a = sub.getchannel("A")
    fade = 64
    px = a.load()
    for y in range(sub.height - fade, sub.height):
        v = (sub.height - 1 - y) / fade
        for x in range(sub.width):
            cur_a = px[x, y]
            if cur_a:
                px[x, y] = int(cur_a * v)

    tray_icon = Image.open(os.path.join(ROOT, "assets", "tray.png")).convert("RGBA").resize((56, 56), Image.LANCZOS)
    cur = cursor_img()

    # 布局：任务栏在底部，托盘图标靠右；主菜单贴在图标上方，子菜单向上翻
    bar_h = 74
    icon_x, icon_y = 1756, H - bar_h + 9
    main_x = 1250
    main_y = H - bar_h - main.height - 26
    sub_x = main_x + main.width - 30
    sub_y = H - bar_h - sub.height - 10

    n = int(DUR * FPS)
    stamps = []
    for i in range(n):
        t = i / FPS
        frame = bg.copy().convert("RGBA")

        # 底部任务栏（中性底色，不含任何真实图标与时间）
        bar = Image.new("RGBA", (W, bar_h), (32, 38, 52, 255))
        frame.paste(bar, (0, H - bar_h), bar)
        # 托盘图标 + 右键时的高亮方框
        frame.alpha_composite(tray_icon, (icon_x, icon_y))
        if t > 1.15:
            hl = Image.new("RGBA", (72, 72), (0, 0, 0, 0))
            ImageDraw.Draw(hl).rounded_rectangle((0, 0, 71, 71), 8, fill=(255, 255, 255, 38))
            frame.alpha_composite(hl, (icon_x - 8, icon_y - 8))

        # 主菜单：1.15s 起 0.45s 缩放淡入
        p = ease((t - 1.15) / 0.45)
        if p > 0:
            a = main.copy()
            sc = 0.94 + 0.06 * p
            sized = a.resize((round(a.width * sc), round(a.height * sc)), Image.LANCZOS)
            alpha = sized.getchannel("A").point(lambda v: int(v * p))
            sized.putalpha(alpha)
            frame.alpha_composite(sized, (round(main_x + (a.width - sized.width) / 2 + 26),
                                         round(main_y + (a.height - sized.height) / 2 + 26 - 10 * (1 - p))))

        # 子菜单：3.1s 起 0.5s 从右侧滑入
        q = ease((t - 3.1) / 0.5)
        if q > 0:
            b = sub.copy()
            alpha = b.getchannel("A").point(lambda v: int(v * q))
            b.putalpha(alpha)
            frame.alpha_composite(b, (round(sub_x + 26 + 24 * (1 - q)), round(sub_y + 26)))

        # 光标：先在图标上，2.4s 移到「切换宠物」
        prow = main_y + 96
        if t < 2.4:
            cx, cy = icon_x + 34, icon_y + 30
        elif t < 3.0:
            u = ease((t - 2.4) / 0.6)
            cx = icon_x + 34 + (main_x + 90 - icon_x - 34) * u
            cy = icon_y + 30 + (prow - icon_y - 30) * u
        else:
            cx, cy = main_x + 90, prow
        frame.alpha_composite(cur, (int(cx), int(cy)))

        # 轻微推近收尾
        z = 1.0 + 0.02 * ease(t / DUR)
        if z > 1.001:
            fw, fh = round(W * z), round(H * z)
            frame = frame.resize((fw, fh), Image.LANCZOS).crop(((fw - W) // 2, fh - H, (fw - W) // 2 + W, fh))

        frame.convert("RGB").save(os.path.join(OUT, "f%04d.png" % i), compress_level=1)
        stamps.append(round(i * 1000 / FPS))

    with open(os.path.join(OUT, "_stamps.json"), "w", encoding="utf-8") as fp:
        json.dump({"id": "R17_托盘调节", "w": W, "h": H, "frames": n,
                   "size": {"w": W, "h": H}, "stamps": stamps}, fp)
    print("R17 frames", n, OUT)


if __name__ == "__main__":
    build()
