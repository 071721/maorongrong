#!/usr/bin/env python
"""R17_托盘调节（9 秒，两拍）
  前半 4s：真实托盘菜单。**不重绘**——直接拿本机右键托盘的真实抓图（tray_menu.png）
           裁出菜单区、放大后贴到洗淡桌面；字体/内边距/勾选符号全是原生像素，
           所以不会有「重绘版字体、阴影对不上」的破绽。
  后半 5s：直接取 R20_设置页缩放滑杆.mp4 的画面（已经有背景与圆角卡，接口一致）。
  两段都是 1920×1080 / 25fps，用 ffmpeg concat 拼成 9.00s。
  用法：py tools/promo_r17_v2.py
"""
import json
import os
import subprocess
import tempfile

from PIL import Image, ImageDraw

PROMO = r"C:\Users\apple\dsh-workspace\maorongrong-promo"
CLIPS = os.path.join(PROMO, "01_录屏")
STILL = os.path.join(tempfile.gettempdir(), "mr-promo", "still")
WORK = os.path.join(tempfile.gettempdir(), "mr-promo", "r17v2")
FFMPEG = r"C:\Users\apple\bin\ffmpeg.exe"
W, H, FPS = 1920, 1080, 25
A_DUR, B_DUR = 4.0, 5.0          # 前半 4s 菜单 / 后半 5s 滑杆 = 9s

CARD_BG = (255, 255, 255)        # 原生菜单底色（实测 255），补边用
MENU_CROP = (2037, 946, 2453, 1524)    # 真实抓图里菜单的白底矩形（2880×1800 屏，实测边缘）
SCALE = 1.50                     # 放大，而不是缩小塞进卡片
RADIUS = 18                      # 只切圆角（原生菜单自己就是圆角），不加任何自定义阴影
BOTTOM_FADE = 26                 # 底部柔和收边（不露刀口）


def fade(t, dur=0.45):
    return max(0.0, min(1.0, t / dur))


def menu_card():
    """真实菜单像素 → 圆角卡片。除了补底色、抹掉右缘外溢的 6 列、底部水印柔和收边，
       不动任何 UI 像素（字体、内边距、勾选符号、分隔线全部是抓图原样）。"""
    m = Image.open(os.path.join(STILL, "tray_menu.png")).convert("RGB").crop(MENU_CROP)
    # 右缘外面沾着桌面水印的一小截白，补成菜单底色
    px = m.load()
    for y in range(m.height):
        for x in range(m.width - 6, m.width):
            px[x, y] = CARD_BG
    m = m.resize((round(m.width * SCALE), round(m.height * SCALE)), Image.LANCZOS)

    mask = Image.new("L", m.size, 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, m.width - 1, m.height - 1), RADIUS, fill=255)
    # 底部渐隐：把「激活 Windows」水印所在的那条边柔下去，而不是硬切一刀
    mp = mask.load()
    for y in range(m.height - BOTTOM_FADE, m.height):
        v = (m.height - 1 - y) / BOTTOM_FADE
        for x in range(m.width):
            mp[x, y] = int(mp[x, y] * v)
    card = m.convert("RGBA")
    card.putalpha(mask)
    return card


def build_a():
    """前半 4s：菜单从下方 10px 浮起 + 0.45s 淡入，之后极缓推近（纯镜头运动）。"""
    out = os.path.join(WORK, "a")
    os.makedirs(out, exist_ok=True)
    for f in os.listdir(out):
        if f.endswith(".png"):
            os.remove(os.path.join(out, f))

    bg = Image.open(os.path.join(tempfile.gettempdir(), "mr-promo", "bg_raw.jpg")).convert("RGB").resize((W, H))
    bg = Image.blend(bg, Image.new("RGB", (W, H), (244, 241, 234)), 0.62)
    card = menu_card()

    # 托盘菜单本该从右下角弹出来：右缘距右 300、底边距底 120
    base_x = W - card.width - 300
    base_y = H - card.height - 120

    n = int(A_DUR * FPS)
    stamps = []
    for i in range(n):
        t = i / FPS
        frame = bg.copy().convert("RGBA")
        p = fade(t)
        if p > 0:
            c = card.copy()
            c.putalpha(c.getchannel("A").point(lambda v: int(v * p)))
            frame.alpha_composite(c, (base_x, round(base_y + 10 * (1 - p))))
        z = 1.0 + 0.02 * min(1.0, t / A_DUR)
        if z > 1.001:
            fw, fh = round(W * z), round(H * z)
            frame = frame.resize((fw, fh), Image.LANCZOS).crop(((fw - W) // 2, fh - H, (fw - W) // 2 + W, fh))
        frame.convert("RGB").save(os.path.join(out, "f%04d.png" % i), compress_level=1)
        stamps.append(round(i * 1000 / FPS))

    with open(os.path.join(out, "_stamps.json"), "w", encoding="utf-8") as fp:
        json.dump({"id": "R17a_托盘菜单", "w": W, "h": H, "frames": n,
                   "size": {"w": W, "h": H}, "stamps": stamps}, fp)

    a_mp4 = os.path.join(WORK, "a.mp4")
    subprocess.run([FFMPEG, "-y", "-loglevel", "error", "-framerate", str(FPS),
                    "-i", os.path.join(out, "f%04d.png"),
                    "-vf", "scale=%d:%d:flags=lanczos" % (W, H),
                    "-c:v", "libx264", "-preset", "slow", "-crf", "16",
                    "-pix_fmt", "yuv420p", "-r", str(FPS), a_mp4], check=True)
    return a_mp4


def build():
    os.makedirs(WORK, exist_ok=True)
    a_mp4 = build_a()
    b_src = os.path.join(CLIPS, "R20_设置页缩放滑杆.mp4")
    if not os.path.exists(b_src):
        raise SystemExit("缺 R20，先跑 py tools/promo_compose.py --only=R20")
    # 后半：取 R20 的第 1.0s 起 5s（正是「62% → 145% 顶格」那段）
    b_mp4 = os.path.join(WORK, "b.mp4")
    subprocess.run([FFMPEG, "-y", "-loglevel", "error", "-ss", "1.0", "-t", str(B_DUR),
                    "-i", b_src, "-c:v", "libx264", "-preset", "slow", "-crf", "16",
                    "-pix_fmt", "yuv420p", "-r", str(FPS), "-an", b_mp4], check=True)

    lst = os.path.join(WORK, "list.txt")
    with open(lst, "w", encoding="utf-8") as fp:
        fp.write("file '%s'\n" % a_mp4.replace("\\", "/"))
        fp.write("file '%s'\n" % b_mp4.replace("\\", "/"))
    dst = os.path.join(CLIPS, "R17_托盘调节.mp4")
    subprocess.run([FFMPEG, "-y", "-loglevel", "error", "-f", "concat", "-safe", "0",
                    "-i", lst, "-c:v", "libx264", "-preset", "slow", "-crf", "16",
                    "-pix_fmt", "yuv420p", "-r", str(FPS), dst], check=True)

    d = float(subprocess.run([FFMPEG.replace("ffmpeg.exe", "ffprobe.exe"), "-v", "error",
                              "-show_entries", "format=duration", "-of", "default=nw=1:nk=1", dst],
                             capture_output=True, text=True).stdout.strip())
    print("R17_托盘调节  %.2fs  (前 %.1fs 菜单 + 后 %.1fs 滑杆)  %s"
          % (d, A_DUR, B_DUR, os.path.basename(dst)))


if __name__ == "__main__":
    build()
