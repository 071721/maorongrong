# -*- coding: utf-8 -*-
"""把 pet_preview.js 抓的几张图拼成交付用的对照图（白底、带中文标签）。

用法：
  python tools/compose_sheet.py states  <输出.png> <idle> <typing> <happy> <sleep>
      四态横排（待机 / 打字 / 被摸 / 睡觉）
  python tools/compose_sheet.py lineup  <输出.png> <名字=图片> [<名字=图片> ...] [--cols N]
      多只宠物并排（脚底对齐；--cols 指定每行几只，默认一行放完）
  python tools/compose_sheet.py compare <输出.png> <左图> <右图> <左标签> <右标签>
      两张图左右对照（同一裁剪区域应事先裁好）
"""
import os
import sys

from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
W, H = 380, 500          # 单格尺寸（与 380×500 viewBox 一致）
LABEL_H = 34
BG = (255, 255, 255)
INK = (74, 66, 58)
DIM = (150, 141, 130)


def font(size, bold=True):
    p = 'C:/Windows/Fonts/msyhbd.ttc' if bold else 'C:/Windows/Fonts/msyh.ttc'
    if os.path.exists(p):
        return ImageFont.truetype(p, size)
    return ImageFont.load_default()


def panel(src, size=(W, H)):
    im = Image.open(src).convert('RGBA')
    im = im.resize(size, Image.LANCZOS)
    canvas = Image.new('RGBA', size, BG + (255,))
    canvas.alpha_composite(im)
    return canvas


def paste_center_line(img, text, cx, y, f, color=DIM):
    d = ImageDraw.Draw(img)
    w = d.textbbox((0, 0), text, font=f)[2]
    d.text((cx - w / 2, y), text, font=f, fill=color)


def states(out, imgs, labels):
    n = len(imgs)
    canvas = Image.new('RGBA', (W * n, H + LABEL_H), BG + (255,))
    f = font(17)
    for i, (src, lab) in enumerate(zip(imgs, labels)):
        canvas.alpha_composite(panel(src), (i * W, LABEL_H))
        paste_center_line(canvas, lab, i * W + W // 2, 7, f)
    canvas.convert('RGB').save(out)
    print('saved', out, canvas.size)


def lineup(out, items, cols=None):
    n = len(items)
    cols = max(1, min(cols or n, n))
    rows = (n + cols - 1) // cols
    canvas = Image.new('RGBA', (W * cols, (H + LABEL_H) * rows), BG + (255,))
    f = font(17)
    for i, (name, src) in enumerate(items):
        cx, cy = i % cols, i // cols
        canvas.alpha_composite(panel(src), (cx * W, cy * (H + LABEL_H) + LABEL_H))
        paste_center_line(canvas, name, cx * W + W // 2, cy * (H + LABEL_H) + 7, f, INK)
    canvas.convert('RGB').save(out)
    print('saved', out, canvas.size)


def compare(out, a, b, la, lb, crop=None):
    pa, pb = panel(a), panel(b)
    canvas = Image.new('RGBA', (W * 2, H + LABEL_H), BG + (255,))
    canvas.alpha_composite(pa, (0, LABEL_H))
    canvas.alpha_composite(pb, (W, LABEL_H))
    f = font(17)
    paste_center_line(canvas, la, W // 2, 7, f, DIM)
    paste_center_line(canvas, lb, W + W // 2, 7, f, INK)
    canvas.convert('RGB').save(out)
    print('saved', out, canvas.size)


def main(argv):
    if not argv:
        print(__doc__)
        return 1
    cmd, out = argv[0], argv[1]
    rest = argv[2:]
    if cmd == 'states':
        states(out, rest, ['待机', '打字', '被摸', '睡觉'])
    elif cmd == 'lineup':
        cols = None
        if '--cols' in rest:
            i = rest.index('--cols')
            cols = int(rest[i + 1])
            rest = rest[:i] + rest[i + 2:]
        lineup(out, [it.split('=', 1) for it in rest], cols)
    elif cmd == 'compare':
        compare(out, rest[0], rest[1], rest[2], rest[3])
    else:
        print('unknown command', cmd)
        return 1
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
