# -*- coding: utf-8 -*-
"""把 pet_thumb.js 抓下来的原始截图裁成设置页卡片用的缩略图（原地覆盖）。

口径与之前手工裁的一致：464×580 透明画布，宠物等比缩放到框内（留 24 边距），
水平居中、底边留 10px —— 角色卡片用 background-size: auto 126px 贴上去，
所有宠物的"脚底"都在同一高度的视觉基线上。

用法：python tools/thumb_crop.py cat corgi sphynx bengal
"""
import os
import sys

from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TW, TH = 464, 580
MARGIN = 24
BOTTOM = 10


def crop_one(name):
    path = os.path.join(ROOT, 'assets', 'pets', name + '.png')
    im = Image.open(path).convert('RGBA')
    bb = im.getbbox()
    if not bb:
        print(name, 'empty, skipped')
        return
    pet = im.crop(bb)
    s = min((TW - MARGIN * 2) / pet.width, (TH - MARGIN * 2) / pet.height)
    pet = pet.resize((max(1, round(pet.width * s)), max(1, round(pet.height * s))), Image.LANCZOS)
    canvas = Image.new('RGBA', (TW, TH), (0, 0, 0, 0))
    canvas.alpha_composite(pet, ((TW - pet.width) // 2, TH - pet.height - BOTTOM))
    canvas.save(path)
    print('cropped', name, canvas.size, 'pet', pet.size)


def main():
    names = sys.argv[1:] or ['cat', 'corgi', 'sphynx', 'bengal']
    for n in names:
        crop_one(n)


if __name__ == '__main__':
    main()
