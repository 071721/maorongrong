# -*- coding: utf-8 -*-
"""把「修改前 / 修改后」两张狐狸预览图上下拼成一张对比图，加中文标签。
用法：python tools/fox_compare.py <before.png> <after.png> <out.png> [左标签] [右标签]
"""
import sys
from PIL import Image, ImageDraw, ImageFont

FONT = r'C:\Windows\Fonts\msyh.ttc'


def main():
    before, after, out = sys.argv[1], sys.argv[2], sys.argv[3]
    lb = sys.argv[4] if len(sys.argv) > 4 else '修改前（r1 猫化造型）'
    la = sys.argv[5] if len(sys.argv) > 5 else '修改后（r2 狐狸基础造型）'
    a, b = Image.open(before).convert('RGB'), Image.open(after).convert('RGB')
    w = max(a.width, b.width)
    bar, pad = 74, 24
    H = a.height + b.height + bar * 2 + pad * 3
    canvas = Image.new('RGB', (w + pad * 2, H), (255, 255, 255))
    d = ImageDraw.Draw(canvas)
    try:
        f = ImageFont.truetype(FONT, 44)
    except Exception:
        f = ImageFont.load_default()
    y = pad
    for img, label in ((a, lb), (b, la)):
        d.text((pad + 8, y + 12), label, fill=(40, 40, 40), font=f)
        y += bar
        canvas.paste(img, (pad + (w - img.width) // 2, y))
        y += img.height + pad
    canvas.save(out)
    print('saved', out, canvas.size)


if __name__ == '__main__':
    main()
