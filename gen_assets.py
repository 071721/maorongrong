"""把 AI 生成的猫图处理成桌宠素材：
- 透明底（彻底去白底残留）
- 独立前爪图层 + 去爪身体（打字时用）
- 完整猫图（睡觉时用，避免爪子分层断裂）
"""
from PIL import Image
import os

SRC = r'C:/Users/apple/WorkBuddy/2026-11-22-14-32-13/desktop-cat/参考软件/简笔画风格的猫_黑白线条手绘线稿_真实家猫的身体比例_正面坐_2026-11-22T07-32-56.png'
OUT = r'C:/Users/apple/WorkBuddy/2026-11-22-14-32-13/desktop-cat/assets'
os.makedirs(OUT, exist_ok=True)

# 有效区域（裁掉右下角水印）
CROP = (270, 30, 850, 955)

# 前爪在原裁图内的坐标
PAW_L = (128, 835, 232, 922)
PAW_R = (228, 835, 348, 922)

THRESHOLD = 228  # 亮度 >= 此值直接全透明，彻底去掉白底残留


def to_transparent(img):
    """白底转透明：亮度高于阈值直接归零，低于阈值按曲线映射，消除半透明白雾。"""
    img = img.convert('RGBA')
    px = img.load()
    w, h = img.size
    for y in range(h):
        for x in range(w):
            r, g, b, _ = px[x, y]
            gray = 0.299 * r + 0.587 * g + 0.114 * b
            if gray >= THRESHOLD:
                alpha = 0
            else:
                t = (THRESHOLD - gray) / THRESHOLD
                alpha = min(255, int(255 * t * 1.35))
            px[x, y] = (r, g, b, alpha)
    return img


src = Image.open(SRC).convert('RGB')
cat = src.crop(CROP)
print('有效区域尺寸:', cat.size)

# 1) 完整猫图（睡觉用，爪子和身体一体，不会断开）
full = to_transparent(cat)
full.save(os.path.join(OUT, 'cat-full.png'))
print('已生成 cat-full.png（完整猫，睡觉用）')

# 2) 去爪身体图（打字用，爪子区域留空给独立爪图层）
body = cat.copy()
bp = body.load()
for box in (PAW_L, PAW_R):
    for y in range(box[1], box[3]):
        for x in range(box[0], box[2]):
            bp[x, y] = (255, 255, 255, 0)
body = to_transparent(body)
body.save(os.path.join(OUT, 'cat-body.png'))
print('已生成 cat-body.png（去爪身体，打字用）')

# 3) 左右前爪独立图层
for name, box in (('paw-left.png', PAW_L), ('paw-right.png', PAW_R)):
    paw = to_transparent(cat.crop(box))
    paw.save(os.path.join(OUT, name))
    print('已生成', name, paw.size)

print('素材输出目录:', OUT)
