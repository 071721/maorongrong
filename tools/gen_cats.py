# -*- coding: utf-8 -*-
"""生成四只猫（无毛猫 / 豹猫 / 布偶猫 / 阿比西尼亚猫）的 SVG 舞台，写回 index.html。

它们和猫咪/柯基共用同一块 380x500 画布与同一套键位几何，只是外形不同：
  · 无毛猫（sphynx）：皮肤粉、轮廓光滑无毛边、大耳、皮肤褶皱、细长无毛尾
  · 豹猫（bengal）：暖棕底 + 密集环状玫瑰花斑、深色脸纹、带环的粗尾、绿眼
  · 布偶猫（ragdoll）：奶白长毛、重点色耳/面罩/尾、蓝眼、开脸白鼻梁、蓬松围脖
  · 阿比西尼亚猫（abyssinian）：纤细修长、暖棕渐层（ticked）、大高耳、金杏眼
结构契约（feline-adapter 按前缀取节点）：
  {p}-rig / {p}-bodyg / {p}-body / {p}-tailg / {p}-tail /
  {p}-head / {p}-earL / {p}-earR / {p}-eyeL / {p}-eyeR / {p}-pupilL / {p}-pupilR /
  {p}-glintL / {p}-glintR / {p}-armL / {p}-armL-body / {p}-armL-edge / {p}-pawL-g / {p}-pawL
  （右侧同）/ {p}-zzz / {p}-keyboard / {p}-mouse

前腿是「填充式轮廓」：从前腿中心线按宽度偏移出一圈闭合路径，顶端收成尖、埋在
胸口里，所以不会像描边圆头那样在肩上留一个半圆弧。宽度由 arm_outline() 算，
运行期由 feline-adapter.js 里同名逻辑每帧重算（两边参数必须一致）。

用法：python tools/gen_cats.py          # 重写 index.html 里 NEW-CATS 标记区
"""
import io
import math
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
INDEX = os.path.join(ROOT, 'index.html')
BEGIN = '  <!-- >>> NEW-CATS: 由 tools/gen_cats.py 生成，勿手改 >>> -->'
END = '  <!-- <<< NEW-CATS <<< -->'

# ===================== 通用骨架 =====================
# 沿用猫咪（黑猫）的身体轮廓：那只猫的身体比例已经调好，
# 新猫只要跟着它，侧影才是一个体系里的，不会做成"方肩花瓶"。
CAT_BODY_D = ('M 340 228 C 404 228 448 266 458 338 C 472 372 482 408 478 442 '
              'C 474 476 456 500 438 514 C 426 528 412 540 396 540 '
              'C 360 544 320 544 284 540 C 268 540 254 528 242 514 '
              'C 224 500 206 476 202 442 C 198 408 208 372 222 338 '
              'C 232 266 276 228 340 228 Z')


def scale_path(d, k, cx, cy):
    """把一条 path 的坐标按 (cx, cy) 为中心等比缩放（命令保留，数字逐对处理）"""
    import re
    toks = re.findall(r'[A-Za-z]|-?\d*\.?\d+', d)
    out, idx = [], 0
    for t in toks:
        if t.isalpha():
            out.append(t); idx = 0; continue
        v = float(t)
        out.append(f'{cx + (v - cx) * k:.1f}' if idx % 2 == 0 else f'{cy + (v - cy) * k:.1f}')
        idx += 1
    return ' '.join(out)


def reshape_path(d, cx, cy, kx, ky):
    """x / y 分别缩放（阿比西尼亚要更窄更高，等比缩做不到）"""
    import re
    toks = re.findall(r'[A-Za-z]|-?\d*\.?\d+', d)
    out, idx = [], 0
    for t in toks:
        if t.isalpha():
            out.append(t); idx = 0; continue
        v = float(t)
        out.append(f'{cx + (v - cx) * kx:.1f}' if idx % 2 == 0 else f'{cy + (v - cy) * ky:.1f}')
        idx += 1
    return ' '.join(out)


def body_path(k=0.95):
    return scale_path(CAT_BODY_D, k, 340, 400)


def head_path(cx, cy, rx, ry):
    """圆中带一点方：颧骨最宽，下颌略收"""
    return (
        f'M {cx:.0f} {cy - ry:.0f} '
        f'C {cx + rx * 0.66:.0f} {cy - ry:.0f} {cx + rx:.0f} {cy - ry * 0.62:.0f} {cx + rx:.0f} {cy - ry * 0.06:.0f} '
        f'C {cx + rx:.0f} {cy + ry * 0.46:.0f} {cx + rx * 0.82:.0f} {cy + ry * 0.78:.0f} {cx + rx * 0.46:.0f} {cy + ry * 0.94:.0f} '
        f'C {cx + rx * 0.22:.0f} {cy + ry * 1.02:.0f} {cx - rx * 0.22:.0f} {cy + ry * 1.02:.0f} {cx - rx * 0.46:.0f} {cy + ry * 0.94:.0f} '
        f'C {cx - rx * 0.82:.0f} {cy + ry * 0.78:.0f} {cx - rx:.0f} {cy + ry * 0.46:.0f} {cx - rx:.0f} {cy - ry * 0.06:.0f} '
        f'C {cx - rx:.0f} {cy - ry * 0.62:.0f} {cx - rx * 0.66:.0f} {cy - ry:.0f} {cx:.0f} {cy - ry:.0f} Z'
    )


def stage_open(p, title_note, defs=None, stage=None, stretch=1.0):
    out = []
    stage = stage or p
    out.append(f'  <!-- {title_note}（同一块 380×500 画布，共用键位几何） -->')
    out.append(f'  <div id="pet-{stage}" class="pet-stage" style="display:none">')
    out.append('  <svg viewBox="0 0 380 500" xmlns="http://www.w3.org/2000/svg">')
    out.append(f'    <g id="{p}-props">')
    out.append(f'      <g id="{p}-keyboard"></g>')
    out.append(f'      <g id="{p}-mouse"></g>')
    out.append('    </g>')
    if defs:
        out.append('    <defs>')
        out.extend(defs)
        out.append('    </defs>')
    out.append(f'    <g id="{p}-root" transform="scale(0.55)">')
    out.append(f'      <g id="{p}-rig">')
    if stretch != 1.0:
        # 以爪子所在的 y=552 为锚纵向拉长：脚不动，头和背往上长
        out.append(f'      <g transform="translate(0 552) scale(1 {stretch}) translate(0 -552)">')
    return out


def stage_close(p, zzz_y, stretch=1.0, tongue=False):
    out = []
    if tongue:
        # 舔毛时伸出的舌头：画在 rig 最上层（不在头组里，位置由 JS 按抬起的爪子算，
        # 永远搭在爪背上——黑猫同款思路）。在 stretch 包裹内，坐标与手臂同一空间。
        out.append('      <!-- 舔毛舌头：JS 控制位置/透明度 -->')
        out.append(f'      <g id="{p}-tongue" transform="translate(340 250)" opacity="0">')
        out.append('        <path d="M -7 1 C -11 13 -6 27 0 27 C 6 27 11 13 7 1 Z" fill="#e8889b"/>')
        out.append('        <path d="M 0 7 L 0 20" stroke="#d9738a" stroke-width="1.3" stroke-linecap="round" opacity=".7"/>')
        out.append('      </g>')
    if stretch != 1.0:
        out.append('      </g>')   # stretch wrapper
    out.append('      </g>')   # rig
    out.append(f'      <g id="{p}-zzz" opacity="0">')
    out.append('        <g fill="#5a6670" font-family="Segoe UI, sans-serif" font-weight="700">')
    out.append(f'          <text x="318" y="{zzz_y + 42}" font-size="12">z</text>')
    out.append(f'          <text x="336" y="{zzz_y + 24}" font-size="16">Z</text>')
    out.append(f'          <text x="356" y="{zzz_y + 2}" font-size="20">Z</text>')
    out.append('        </g>')
    out.append('      </g>')
    out.append('    </g>')
    out.append('  </svg>')
    out.append('  </div>')
    return out


# ===================== 前腿：填充式锥形轮廓 =====================
# 与 feline-adapter.js 的 armOutlineD() 必须一致：中心线是同一条二次贝塞尔，
# 宽度按 smoothstep 在前 34% 里从 4% 长到 100%，顶端因此收成尖 —— 没有圆头弧线。
ARM_TOP = 0.26
ARM_TOP_K = 0.22


def arm_outline(s, p, half_w, bend=0.0, n=14, top=ARM_TOP, top_k=ARM_TOP_K):
    mx = s[0] + (p[0] - s[0]) * 0.45 + bend
    my = s[1] + (p[1] - s[1]) * 0.58

    def pt(t):
        u = 1 - t
        return (u * u * s[0] + 2 * u * t * mx + t * t * p[0],
                u * u * s[1] + 2 * u * t * my + t * t * p[1])

    def tg(t):
        return (2 * (1 - t) * (mx - s[0]) + 2 * t * (p[0] - mx),
                2 * (1 - t) * (my - s[1]) + 2 * t * (p[1] - my))

    left, right = [], []
    for i in range(n + 1):
        t = i / float(n)
        b = pt(t); d = tg(t)
        ln = math.hypot(d[0], d[1]) or 1.0
        nx, ny = -d[1] / ln, d[0] / ln
        r = min(1.0, t / top)
        k = r * r * (3 - 2 * r)
        h = half_w * (top_k + (1 - top_k) * k)
        left.append((b[0] + nx * h, b[1] + ny * h))
        right.append((b[0] - nx * h, b[1] - ny * h))
    # 末端半圆（被爪垫盖住，只是别留缺口）
    b1 = pt(1.0); d1 = tg(1.0)
    ln1 = math.hypot(d1[0], d1[1]) or 1.0
    tx, ty = d1[0] / ln1, d1[1] / ln1
    nx, ny = -ty, tx
    cap = []
    for j in range(1, 6):
        a = math.pi * j / 6
        cap.append((b1[0] + half_w * (math.cos(a) * nx + math.sin(a) * tx),
                    b1[1] + half_w * (math.cos(a) * ny + math.sin(a) * ty)))
    pts = left + cap + right[::-1]
    return 'M ' + ' L '.join(f'{x:.1f} {y:.1f}' for x, y in pts) + ' Z'


def fade_defs(p, arm, edge, y0=398, y1=436, e0=456, e1=496):
    """手臂改黑猫式（v0.3.6b）：中心线 stroke + 渐变描边，不再用渐变填充轮廓。
    armBodyStroke 顶端渐隐（上不封顶）；armEdgeStroke 中段实、上下两端渐隐。"""
    return [
        f'      <linearGradient id="{p}-armBodyStroke" gradientUnits="userSpaceOnUse" '
        f'x1="0" y1="394" x2="0" y2="452">',
        f'        <stop offset="0" stop-color="{arm}" stop-opacity="0"/>',
        f'        <stop offset="1" stop-color="{arm}" stop-opacity="1"/>',
        '      </linearGradient>',
        f'      <linearGradient id="{p}-armEdgeStroke" gradientUnits="userSpaceOnUse" '
        f'x1="0" y1="394" x2="0" y2="580">',
        f'        <stop offset="0" stop-color="{edge}" stop-opacity="0"/>',
        f'        <stop offset=".16" stop-color="{edge}" stop-opacity=".9"/>',
        f'        <stop offset=".86" stop-color="{edge}" stop-opacity=".9"/>',
        f'        <stop offset="1" stop-color="{edge}" stop-opacity="0"/>',
        '      </linearGradient>',
    ]


def arms_block(p, sh, rest, w, pad, arm, edge, edge_op=None, paw=None, toe=None,
               paw_rx=None, paw_ry=None, toe_marks=None):
    """黑猫同款前腿（v0.3.6b）：中心线一条微弯 stroke，
    edge = 外圈渐变描边（上下两端渐隐，上不封顶），body = 实色 stroke（顶端渐隐）。"""
    out = [f'        <g id="{p}-arms">']
    for side, s, r in (('L', sh['L'], rest['L']), ('R', sh['R'], rest['R'])):
        bend = -5.0 if side == 'L' else 5.0
        mx = s[0] + (r[0] - s[0]) * .45 + bend
        my = s[1] + (r[1] - s[1]) * .58
        d = f'M {s[0]:.0f} {s[1]:.0f} Q {mx:.1f} {my:.1f} {r[0]:.0f} {r[1]:.0f}'
        out.append(f'          <g id="{p}-arm{side}">')
        out.append(f'            <path id="{p}-arm{side}-edge" fill="none" '
                   f'stroke="url(#{p}-armEdgeStroke)" stroke-width="{w + 7:.0f}" '
                   f'stroke-linecap="round" d="{d}"/>')
        out.append(f'            <path id="{p}-arm{side}-body" fill="none" '
                   f'stroke="url(#{p}-armBodyStroke)" stroke-width="{w:.0f}" '
                   f'stroke-linecap="round" d="{d}"/>')
        out.append(f'            <g id="{p}-paw{side}-g">')
        if toe_marks:
            out.append(f'              <path d="{toe_marks(side, r[0])}" stroke="{toe}" '
                       'stroke-width="4.6" stroke-linecap="round" opacity=".75"/>')
        out.append(f'              <ellipse id="{p}-paw{side}" cx="{r[0]}" cy="{r[1]}" '
                   f'rx="{paw_rx}" ry="{paw_ry}" fill="{paw}"/>')
        if not toe_marks:
            out.append(f'              <path d="M {r[0] - 9} {r[1] - 6} L {r[0] - 9} {r[1] - 11} '
                       f'M {r[0]} {r[1] - 7} L {r[0]} {r[1] - 12} '
                       f'M {r[0] + 9} {r[1] - 6} L {r[0] + 9} {r[1] - 11}" stroke="{toe}" '
                       'stroke-width="2.2" stroke-linecap="round" fill="none"/>')
        out.append('            </g>')
        out.append('          </g>')
    out.append('        </g>')
    return out


def catmull(pts):
    """闭合 Catmull-Rom → 三次贝塞尔：把一圈抖过的点连成顺滑的闭合块"""
    n = len(pts)
    d = f'M {pts[0][0]:.1f} {pts[0][1]:.1f}'
    for i in range(n):
        p0 = pts[(i - 1) % n]; p1 = pts[i]; p2 = pts[(i + 1) % n]; p3 = pts[(i + 2) % n]
        c1 = (p1[0] + (p2[0] - p0[0]) / 6.0, p1[1] + (p2[1] - p0[1]) / 6.0)
        c2 = (p2[0] - (p3[0] - p1[0]) / 6.0, p2[1] - (p3[1] - p1[1]) / 6.0)
        d += f' C {c1[0]:.1f} {c1[1]:.1f} {c2[0]:.1f} {c2[1]:.1f} {p2[0]:.1f} {p2[1]:.1f}'
    return d + ' Z'


def blob(cx, cy, rx, ry, rot, jitter, seed, n=10):
    import random
    rnd = random.Random(seed)
    pts = []
    for i in range(n):
        a = 2 * math.pi * i / n + rnd.uniform(-0.12, 0.12)
        k = 1 + rnd.uniform(-jitter, jitter)
        x, y = rx * k * math.cos(a), ry * k * math.sin(a)
        r = math.radians(rot)
        pts.append((cx + x * math.cos(r) - y * math.sin(r),
                    cy + x * math.sin(r) + y * math.cos(r)))
    return catmull(pts)


# ============ v0.3.6：后爪 + 实心后腿（新猫都补上） ============
def cat_back_paws(p, col, dx=0):
    """像黑猫那样在身体两侧露出一对后爪。必须画在身体路径之前（身体盖在爪内侧之上，
    透视才对：后爪在身体后面）。v0.3.6g：dx 让窄身猫（阿比）把爪往身体方向挪。"""
    lx, rx_ = 224 + dx, 456 - dx
    return [
        f'        <g id="{p}-hindPaws" fill="{col}">',
        f'          <ellipse cx="{lx}" cy="514" rx="38" ry="24" transform="rotate(-58 {lx} 514)"/>',
        f'          <ellipse cx="{rx_}" cy="514" rx="38" ry="24" transform="rotate(58 {rx_} 514)"/>',
        '        </g>',
    ]


def cat_hind_legs(p, col, op='.5'):
    """v0.3.6d：大腿 hint 整块删除 —— 半透明椭圆贴在前臂旁边读作「椭圆阴影」
    （与 gen_dogs.hind_legs 同一批返工）。后腿体量只保留 hindPaws 后爪。"""
    return []


# ===================== 无毛猫 =====================
SP = dict(
    p='sp', stretch=1.22, HEAD_K=1.28,
    skin='#f8dbd6', skin2='#efc7c2', arm='#f6d5d0', edge='#eab9b4', edgeOp='0', paw='#fbe6e2',
    deep='#dfa6a2', inner='#f2aeb2',
    muzzle='#fff8f5', nose='#e08a92', eye='#a9c274', pupil='#1b1a19',
    fold='#dda7a4', whisker='#cf9f9c',
)


def sphynx_block():
    p = SP['p']
    out = stage_open(p, '无毛猫（v0.3.6）：皮肤粉、轮廓光滑、大耳、细长无毛尾',
                     defs=fade_defs(p, SP['arm'], SP['skin2']), stage='sphynx', stretch=SP['stretch'])
    out.append('        <!-- 尾巴：细长、无毛团感，从臀后向上外侧慢弯 -->')
    out.append(f'        <g id="{p}-tailg">')
    out.append(f'          <path id="{p}-tail" d="M 452 486 C 512 502 562 470 560 410 '
               'C 558 366 534 344 516 356" fill="none" stroke="%s" stroke-width="13" '
               'stroke-linecap="round"/>' % SP['skin'])
    out.append('        </g>')
    out.append(f'        <g id="{p}-bodyg">')
    out.extend(cat_back_paws(p, SP['skin2']))
    out.append(f'          <path id="{p}-body" fill="{SP["skin"]}" d="{body_path()}"/>')
    # v0.3.6：后腿用实心淡色块画出，像黑猫那样看得出后腿
    out.extend(cat_hind_legs(p, SP['deep'], '.38'))
    # 皮肤褶皱：脖子两道、肩胛两道（少量弧线，别画成皱纹网）
    folds = [
        'M 296 272 Q 340 288 384 272',
        'M 302 288 Q 340 302 378 288',
        'M 252 332 Q 264 356 258 382',
        'M 428 332 Q 416 356 422 382',
        'M 268 496 Q 280 508 294 504',
    ]
    out.append(f'          <g stroke="{SP["fold"]}" stroke-width="2.6" fill="none" '
               'stroke-linecap="round" opacity=".75">')
    for d in folds:
        out.append(f'            <path d="{d}"/>')
    out.append('          </g>')
    out.append('        </g>')

    out.extend(arms_block(
        p, sh={'L': (272, 404), 'R': (408, 404)}, rest={'L': (282, 552), 'R': (398, 552)},
        w=30, pad=4, arm=SP['arm'], edge=SP['edge'], edge_op=SP['edgeOp'],
        paw=SP['paw'], toe=SP['deep'], paw_rx=25, paw_ry=17))

    # 头（v0.3.6b：整组按参考图大头比例放大）
    out.append(f'        <g id="{p}-head" transform="translate(340 186) scale({SP["HEAD_K"]}) translate(-340 -186)">')
    out.append(f'          <g id="{p}-earL">')
    out.append(f'            <path fill="{SP["skin"]}" d="M 250 168 C 222 132 198 72 190 26 '
               'C 187 12 199 6 211 12 C 258 38 298 84 322 128 C 306 156 280 168 250 168 Z"/>')
    out.append(f'            <path fill="{SP["inner"]}" opacity=".95" d="M 250 156 C 228 124 208 78 202 40 '
               'C 218 48 260 92 306 130 C 290 148 268 156 250 156 Z"/>')
    out.append('          </g>')
    out.append(f'          <g id="{p}-earR">')
    out.append(f'            <path fill="{SP["skin"]}" d="M 430 168 C 458 132 482 72 490 26 '
               'C 493 12 481 6 469 12 C 422 38 382 84 358 128 C 374 156 400 168 430 168 Z"/>')
    out.append(f'            <path fill="{SP["inner"]}" opacity=".95" d="M 430 156 C 452 124 472 78 478 40 '
               'C 462 48 420 92 374 130 C 390 148 412 156 430 156 Z"/>')
    out.append('          </g>')
    out.append(f'          <path id="{p}-head-shape" fill="{SP["skin"]}" d="{head_path(340, 186, 100, 92)}"/>')
    # 额头褶皱：三道细弧（无毛猫最容易被认出来的地方之一）
    out.append(f'          <g stroke="{SP["fold"]}" stroke-width="2.4" fill="none" '
               'stroke-linecap="round" opacity=".7">')
    out.append('            <path d="M 302 126 Q 340 116 378 126"/>')
    out.append('            <path d="M 308 142 Q 340 134 372 142"/>')
    out.append('            <path d="M 316 156 Q 340 150 364 156"/>')
    out.append('          </g>')
    # 口鼻：白色 + 粉鼻
    out.append(f'          <ellipse cx="340" cy="242" rx="45" ry="32" fill="{SP["muzzle"]}"/>')
    out.append(f'          <path d="M 330 220 C 336 214 344 214 350 220 C 353 224 347 229 340 229 '
               f'C 333 229 327 224 330 220 Z" fill="{SP["nose"]}"/>')
    out.append(f'          <path d="M 340 229 L 340 237 M 340 237 Q 332 244 326 237 M 340 237 Q 348 244 354 237" '
               f'stroke="{SP["nose"]}" stroke-width="2.2" fill="none" stroke-linecap="round" opacity=".9"/>')
    # 眼睛：大杏仁眼 + 竖瞳
    for side, cx in (('L', 288), ('R', 392)):
        out.append(f'          <g id="{p}-eye{side}">')
        out.append(f'            <ellipse cx="{cx}" cy="188" rx="32" ry="26" fill="{SP["eye"]}"/>')
        out.append(f'            <g id="{p}-pupil{side}"><ellipse cx="{cx}" cy="188" rx="7.5" ry="21" '
                   f'fill="{SP["pupil"]}"/></g>')
        out.append(f'            <g id="{p}-glint{side}"><circle cx="{cx - 10}" cy="178" r="5" '
                   'fill="#ffffff" opacity=".85"/></g>')
        out.append('          </g>')
    # 胡须
    out.append(f'          <g stroke="{SP["whisker"]}" stroke-width="2" fill="none" stroke-linecap="round" opacity=".95">')
    out.append('            <path d="M 300 236 L 250 228 M 300 244 L 246 246 M 300 252 L 252 262"/>')
    out.append('            <path d="M 380 236 L 430 228 M 380 244 L 434 246 M 380 252 L 428 262"/>')
    out.append('          </g>')
    out.append('        </g>')
    out.extend(stage_close(p, 60, SP['stretch'], tongue=True))
    return out


# ===================== 豹猫 =====================
BG = dict(
    p='bg', stretch=1.10,
    base='#d8a45f', base2='#c48c49', arm='#d39b56', edge='#eed9af', edgeOp='0', belly='#f5e7cb',
    muzzle='#fbf4e4', nose='#a9684f', eye='#a9c163', pupil='#171614',
    mark='#7a4a26', rosette='#e8bd7f', inner='#f0b7b4', whisker='#fffaf0',
)

# 奶白胸腹：偏窄、偏下，上沿顺着胸口。豹纹要绕开它（evenodd 挖洞）
BELLY_D = ('M 340 302 C 362 302 376 330 378 372 C 380 414 374 452 366 480 '
           'C 358 504 350 514 340 514 C 330 514 322 504 314 480 '
           'C 306 452 300 414 302 372 C 304 330 318 302 340 302 Z')
BELLY_C = (340, 405)      # 近似椭圆中心
BELLY_R = (40, 110)


def in_belly(x, y, pad=0.0):
    return (((x - BELLY_C[0]) / (BELLY_R[0] + pad)) ** 2
            + ((y - BELLY_C[1]) / (BELLY_R[1] + pad)) ** 2) < 1.0


def _arc_point(cx, cy, rx, ry, rot, deg):
    a = math.radians(deg)
    x, y = rx * math.cos(a), ry * math.sin(a)
    r = math.radians(rot)
    return cx + x * math.cos(r) - y * math.sin(r), cy + x * math.sin(r) + y * math.cos(r)


def rosette_d(cx, cy, rx, ry, rot):
    # 两道断开的弧组成开放式花斑：大弧 230° + 小弧 100°，中间留缺口。
    # 比三小段更接近真豹纹，也不会缩成一团深色 blob。
    out = []
    for a0, a1 in ((-62, 168), (196, 296)):
        x0, y0 = _arc_point(cx, cy, rx, ry, rot, a0)
        x1, y1 = _arc_point(cx, cy, rx, ry, rot, a1)
        large = 1 if abs(a1 - a0) > 180 else 0
        out.append(f'M {x0:.1f} {y0:.1f} A {rx:.1f} {ry:.1f} {rot:.0f} {large} 0 {x1:.1f} {y1:.1f}')
    return ' '.join(out)


# 身体两侧各 6 朵主花斑：腰部最大、肩部略小；腹部由 clip 挖空
ROSETTES = [
    (248, 356, 32, 22, -18), (258, 414, 36, 25, 16), (250, 478, 30, 21, -10),
    (296, 380, 27, 18, 24),  (294, 452, 29, 19, -20), (286, 512, 24, 16, 12),
    (432, 356, 32, 22, 18),  (422, 414, 36, 25, -16), (430, 478, 30, 21, 10),
    (384, 380, 27, 18, -24), (386, 452, 29, 19, 20),  (394, 512, 24, 16, -12),
]


def gen_spots():
    # 少量实心小点，只在主花斑的空隙里点缀
    import random
    rnd = random.Random(4411)
    out = []
    for y in range(330, 520, 42):
        for x in range(224, 456, 46):
            if rnd.random() < 0.55:
                continue
            jx, jy = x + rnd.uniform(-8, 8), y + rnd.uniform(-7, 7)
            if in_belly(jx, jy, 14):
                continue
            out.append((round(jx, 1), round(jy, 1), round(rnd.uniform(3, 4.8), 1),
                        round(rnd.uniform(0, 180), 1)))
    return out


def bengal_block():
    p = BG['p']
    bpath = reshape_path(body_path(), 340, 400, 1.04, 0.98)
    clip = (f'      <!-- 豹纹裁在身体里，同时把奶白胸腹挖成洞：纹路不沾白毛 -->\n'
            f'      <clipPath id="{p}-bodyClip">\n'
            f'        <path clip-rule="evenodd" fill-rule="evenodd" d="{bpath} {BELLY_D}"/>\n'
            f'      </clipPath>\n'
            f'      <clipPath id="{p}-headClip"><path d="{head_path(340, 186, 104, 96)}"/></clipPath>')
    shade = (f'      <linearGradient id="{p}-bodyShade" gradientUnits="userSpaceOnUse" '
             'x1="0" y1="280" x2="0" y2="560">\n'
             f'        <stop offset="0" stop-color="{BG["rosette"]}" stop-opacity=".35"/>\n'
             f'        <stop offset="1" stop-color="{BG["base2"]}" stop-opacity=".55"/>\n'
             '      </linearGradient>')
    out = stage_open(p, '豹猫（v0.3.5）：暖金棕底 + 少量开放式玫瑰花斑、深色脸纹、带环的粗尾',
                     defs=[clip, shade] + fade_defs(p, BG['arm'], BG['base2']),
                     stage='bengal', stretch=BG['stretch'])
    # 尾巴：粗，带四道环
    out.append(f'        <g id="{p}-tailg">')
    out.append(f'          <path id="{p}-tail" d="M 452 484 C 522 504 578 466 572 402 '
               f'C 568 356 540 338 520 350" fill="none" stroke="{BG["base"]}" stroke-width="26" '
               'stroke-linecap="round"/>')
    out.append(f'          <g stroke="{BG["mark"]}" stroke-width="8" stroke-linecap="round" fill="none" opacity=".92">')
    out.append('            <path d="M 500 500 Q 512 490 508 476"/>')
    out.append('            <path d="M 548 476 Q 558 464 552 450"/>')
    out.append('            <path d="M 572 428 Q 578 414 570 402"/>')
    out.append('            <path d="M 560 366 Q 556 354 544 350"/>')
    out.append('          </g>')
    out.append('        </g>')
    out.append(f'        <g id="{p}-bodyg">')
    # v0.3.6g：后爪画在身体之前（身体盖在爪内侧上，透视才对；原先画在末尾浮在身体上面）
    out.extend(cat_back_paws(p, BG['base2']))
    out.extend(cat_hind_legs(p, BG['base2'], '.45'))
    out.append(f'          <path id="{p}-body" fill="{BG["base"]}" d="{bpath}"/>')
    out.append(f'          <rect x="180" y="240" width="320" height="340" fill="url(#{p}-bodyShade)" '
               f'clip-path="url(#{p}-bodyClip)"/>')
    out.append(f'          <path fill="{BG["belly"]}" d="{BELLY_D}" opacity=".96"/>')
    # 玫瑰花斑（裁在身体轮廓里，胸腹那块挖空）
    out.append(f'          <g id="{p}-rosettes" clip-path="url(#{p}-bodyClip)">')
    out.append(f'            <g fill="none" stroke="{BG["mark"]}" stroke-width="5.2" '
               'stroke-linecap="round" opacity=".88">')
    for (cx, cy, rx, ry, rot) in ROSETTES:
        out.append(f'              <path d="{rosette_d(cx, cy, rx, ry, rot)}"/>')
    out.append('            </g>')
    out.append(f'            <g fill="{BG["mark"]}" opacity=".6">')
    for (cx, cy, rx, ry, rot) in ROSETTES[::2]:
        out.append(f'              <ellipse cx="{cx:.1f}" cy="{cy:.1f}" rx="{rx*0.20:.1f}" '
                   f'ry="{ry*0.20:.1f}" transform="rotate({rot} {cx:.1f} {cy:.1f})"/>')
    out.append('            </g>')
    out.append(f'            <g fill="{BG["mark"]}" opacity=".7">')
    for (cx, cy, r, rot) in gen_spots():
        out.append(f'              <ellipse cx="{cx}" cy="{cy}" rx="{r}" ry="{round(r * 0.82, 1)}" '
                   f'transform="rotate({rot} {cx} {cy})"/>')
    out.append('            </g>')
    out.append('          </g>')
    out.append('        </g>')

    def toe_marks(side, px):
        return (f'M {px - 8} 512 L {px - 10} 526 M {px + 9} 522 L {px + 11} 534')

    out.extend(arms_block(
        p, sh={'L': (272, 402), 'R': (408, 402)}, rest={'L': (282, 550), 'R': (398, 550)},
        w=38, pad=4.5, arm=BG['arm'], edge=BG['edge'], edge_op=BG['edgeOp'],
        paw=BG['belly'], toe=BG['mark'], paw_rx=28, paw_ry=18, toe_marks=toe_marks))

    # 头
    out.append(f'        <g id="{p}-head">')
    out.append(f'          <g id="{p}-earL">')
    out.append(f'            <path fill="{BG["base"]}" d="M 256 164 C 236 130 218 82 212 44 '
               'C 210 30 222 24 232 30 C 270 56 302 96 324 134 C 308 156 282 164 256 164 Z"/>')
    out.append(f'            <path fill="{BG["inner"]}" opacity=".9" d="M 256 150 C 240 122 226 86 220 56 '
               'C 236 66 272 102 312 132 C 298 146 276 150 256 150 Z"/>')
    out.append('          </g>')
    out.append(f'          <g id="{p}-earR">')
    out.append(f'            <path fill="{BG["base"]}" d="M 424 164 C 444 130 462 82 468 44 '
               'C 470 30 458 24 448 30 C 410 56 378 96 356 134 C 372 156 398 164 424 164 Z"/>')
    out.append(f'            <path fill="{BG["inner"]}" opacity=".9" d="M 424 150 C 440 122 454 86 460 56 '
               'C 444 66 408 102 368 132 C 382 146 404 150 424 150 Z"/>')
    out.append('          </g>')
    out.append(f'          <path id="{p}-head-shape" fill="{BG["base"]}" d="{head_path(340, 186, 104, 96)}"/>')
    # 脸部花纹：额「M」+ 脸颊短纹（裁在脸型里；泪线单独画在口鼻之后）
    out.append(f'          <g clip-path="url(#{p}-headClip)" stroke="{BG["mark"]}" stroke-width="4.6" '
               'stroke-linecap="round" fill="none" opacity=".88">')
    out.append('            <path d="M 312 124 Q 326 110 340 122 Q 354 110 368 124"/>')
    out.append('            <path d="M 340 104 L 340 118"/>')
    out.append('            <path d="M 258 220 Q 272 226 284 234"/>')
    out.append('            <path d="M 422 220 Q 408 226 396 234"/>')
    out.append('            <path d="M 264 244 Q 278 248 290 256"/>')
    out.append('            <path d="M 416 244 Q 402 248 390 256"/>')
    out.append('          </g>')
    # 眼角纹和脸颊纹（不画环状斑点，脸要干净）
    out.append(f'          <g clip-path="url(#{p}-headClip)" stroke="{BG["mark"]}" '
               'stroke-width="3.4" stroke-linecap="round" fill="none" opacity=".65">')
    out.append('            <path d="M 304 178 L 316 174 M 376 178 L 364 174"/>')
    out.append('            <path d="M 252 266 Q 268 270 282 276 M 428 266 Q 412 270 398 276"/>')
    out.append('          </g>')
    # 白口鼻
    out.append(f'          <ellipse cx="340" cy="244" rx="49" ry="32" fill="{BG["muzzle"]}"/>')
    # 泪线：从内眼角顺着口鼻两侧下来（画在口鼻之后才看得见）
    out.append(f'          <g stroke="{BG["mark"]}" stroke-width="4.4" stroke-linecap="round" fill="none" opacity=".9">')
    out.append('            <path d="M 306 206 Q 300 224 298 240"/>')
    out.append('            <path d="M 374 206 Q 380 224 382 240"/>')
    out.append('          </g>')
    out.append(f'          <path d="M 331 222 C 336 216 344 216 349 222 C 352 226 346 231 340 231 '
               f'C 334 231 328 226 331 222 Z" fill="{BG["nose"]}"/>')
    out.append(f'          <path d="M 340 231 L 340 239 M 340 239 Q 332 246 326 239 M 340 239 Q 348 246 354 239" '
               f'stroke="{BG["nose"]}" stroke-width="2.2" fill="none" stroke-linecap="round"/>')
    # 眼睛：杏眼，绿虹膜
    for side, cx in (('L', 288), ('R', 392)):
        out.append(f'          <g id="{p}-eye{side}">')
        out.append(f'            <ellipse cx="{cx}" cy="190" rx="30" ry="24" fill="{BG["eye"]}"/>')
        out.append(f'            <g id="{p}-pupil{side}"><ellipse cx="{cx}" cy="190" rx="6.5" ry="19" '
                   f'fill="{BG["pupil"]}"/></g>')
        out.append(f'            <g id="{p}-glint{side}"><circle cx="{cx - 9}" cy="180" r="4.6" '
                   'fill="#ffffff" opacity=".85"/></g>')
        out.append('          </g>')
    # 胡须：白色，从脸颊往两侧伸（不压在口鼻上）
    out.append(f'          <g stroke="{BG["whisker"]}" stroke-width="2" fill="none" stroke-linecap="round" opacity=".92">')
    out.append('            <path d="M 296 234 L 244 226 M 296 244 L 240 246 M 296 254 L 246 266"/>')
    out.append('            <path d="M 384 234 L 436 226 M 384 244 L 440 246 M 384 254 L 434 266"/>')
    out.append('          </g>')
    out.append('        </g>')
    out.extend(stage_close(p, 60, BG['stretch'], tongue=True))
    return out


# ===================== 布偶猫 =====================
RD = dict(
    p='rd',
    base='#f9f2e7', base2='#eee3d3', ruff='#fdf9f1', edgeLine='#e4d5c2',
    point='#6f5a56', point2='#584441', inner='#dba3a8',
    muzzle='#fffdfa', nose='#e79aa4',
    eye='#7fa9d8', pupil='#26333f',
    paw='#fefaf5', toe='#cdbdb2', whisker='#cdc0b3',
)

# 胸口围脖：长毛猫的标志，画在手臂之后再压上去，把前腿顶端彻底盖住
# 布偶脸：加宽加肥（rx 104→114 / ry 94→100），比原版更圆润
RD_HEAD = (340, 188, 114, 100)


def rd_ear_y(d, base=168, k=0.76):
    """把布偶耳朵沿 y 压缩到黑猫耳高 - 5（黑猫耳尖 ~50 → 布偶 ~55），耳根不动。"""
    import re
    toks = re.findall(r'[A-Za-z]|-?\d*\.?\d+', d)
    out, idx = [], 0
    for t in toks:
        if t.isalpha():
            out.append(t); idx = 0; continue
        v = float(t)
        out.append(f'{v:.1f}' if idx % 2 == 0 else f'{base + (v - base) * k:.1f}')
        idx += 1
    return ' '.join(out)

RD_RUFF_D = ('M 258 244 C 282 224 308 216 340 216 C 372 216 398 224 422 244 '
             'C 432 282 430 330 420 366 C 410 352 400 372 392 386 '
             'C 384 368 372 382 364 394 C 356 374 348 388 340 400 '
             'C 332 388 324 374 316 394 C 308 382 296 368 288 386 '
             'C 280 372 270 352 260 366 C 250 330 248 282 258 244 Z')


def ragdoll_block():
    p = RD['p']
    bpath = body_path(1.05)
    clip = (f'      <clipPath id="{p}-bodyClip"><path d="{bpath}"/></clipPath>\n'
            f'      <clipPath id="{p}-headClip"><path d="{head_path(*RD_HEAD)}"/></clipPath>')
    out = stage_open(p, '布偶猫（v0.3.5）：奶白长毛、重点色耳面罩、蓝眼、开脸白鼻梁',
                     defs=[clip] + fade_defs(p, RD['base'], RD['base2']), stage='ragdoll')

    # 尾巴：蓬松，重点色，末端更淡一点
    out.append(f'        <g id="{p}-tailg">')
    out.append(f'          <path d="M 450 486 C 516 500 566 470 566 412 '
               f'C 566 372 542 348 522 358" fill="none" stroke="{RD["edgeLine"]}" stroke-width="26" '
               'stroke-linecap="round"/>')
    out.append(f'          <path id="{p}-tail" d="M 450 486 C 516 500 566 470 566 412 '
               f'C 566 372 542 348 522 358" fill="none" stroke="{RD["point"]}" stroke-width="23" '
               'stroke-linecap="round"/>')
    # 蓬松感：沿尾巴外侧铺几团虚毛（圆头、低透明度），不用尖刺
    out.append(f'          <g stroke="{RD["point"]}" stroke-width="10" stroke-linecap="round" opacity=".16">')
    out.append('            <path d="M 500 492 L 506 490"/>')
    out.append('            <path d="M 540 474 L 546 470"/>')
    out.append('            <path d="M 566 430 L 572 426"/>')
    out.append('            <path d="M 552 388 L 556 382"/>')
    out.append('          </g>')
    out.append('        </g>')

    out.append(f'        <g id="{p}-bodyg">')
    # v0.3.6g：后爪画在身体之前（身体盖在爪内侧上，透视才对；原先画在末尾浮在身体上面）
    out.extend(cat_back_paws(p, RD['point']))
    out.extend(cat_hind_legs(p, RD['point'], '.38'))
    # 蓬松侧影：沿身体外缘铺几团奶白虚毛，轮廓柔和不呆板
    out.append(f'          <g fill="{RD["base"]}" opacity=".3">')
    for cx, cy, rx, ry in ((210, 380, 14, 22), (202, 430, 15, 26), (212, 490, 15, 22),
                           (470, 380, 14, 22), (478, 430, 15, 26), (468, 490, 15, 22)):
        out.append(f'            <ellipse cx="{cx}" cy="{cy}" rx="{rx}" ry="{ry}"/>')
    out.append('          </g>')
    out.append(f'          <path id="{p}-body" fill="{RD["base"]}" stroke="{RD["edgeLine"]}" '
               'stroke-width="2.2" d="%s"/>' % bpath)
    # 长毛：身体两侧的毛缕（比底色略深，只是让轮廓不呆板）
    out.append('        </g>')

    out.extend(arms_block(
        p, sh={'L': (274, 402), 'R': (406, 402)}, rest={'L': (284, 552), 'R': (396, 552)},
        w=36, pad=4.5, arm=RD['base'], edge=RD['point'], edge_op='0',
        paw=RD['paw'], toe=RD['toe'], paw_rx=27, paw_ry=18))

    # 围脖：压在两条前腿顶端之上（长毛盖住肩，因此完全没有圆头弧线）
    out.append(f'        <g fill="{RD["ruff"]}" opacity=".55">')
    for cx, cy, rx, ry in ((268, 262, 22, 17), (250, 300, 20, 22), (262, 348, 21, 24),
                           (412, 262, 22, 17), (430, 300, 20, 22), (418, 348, 21, 24)):
        out.append(f'          <ellipse cx="{cx}" cy="{cy}" rx="{rx}" ry="{ry}"/>')
    out.append('        </g>')
    out.append(f'        <path fill="{RD["ruff"]}" d="{RD_RUFF_D}"/>')

    # 头
    out.append(f'        <g id="{p}-head">')
    out.append(f'          <g id="{p}-earL">')
    out.append(f'            <path fill="{RD["point"]}" d="{rd_ear_y("M 254 168 C 228 134 206 80 200 34 C 198 20 212 14 224 22 C 264 50 300 96 322 132 C 306 158 282 168 254 168 Z")}"/>')
    out.append(f'            <path fill="{RD["inner"]}" opacity=".85" d="{rd_ear_y("M 254 154 C 234 126 218 84 212 48 C 230 58 268 98 306 130 C 292 146 272 154 254 154 Z")}"/>')
    out.append('          </g>')
    out.append(f'          <g id="{p}-earR">')
    out.append(f'            <path fill="{RD["point"]}" d="{rd_ear_y("M 426 168 C 452 134 474 80 480 34 C 482 20 468 14 456 22 C 416 50 380 96 358 132 C 374 158 398 168 426 168 Z")}"/>')
    out.append(f'            <path fill="{RD["inner"]}" opacity=".85" d="{rd_ear_y("M 426 154 C 446 126 462 84 468 48 C 450 58 412 98 374 130 C 388 146 408 154 426 154 Z")}"/>')
    out.append('          </g>')
    out.append(f'          <path id="{p}-head-shape" fill="{RD["base"]}" stroke="{RD["edgeLine"]}" '
               f'stroke-width="2.2" d="{head_path(*RD_HEAD)}"/>')
    # 面罩（重点色）：整张脸铺重点色，中间挖出一道白色开脸 —— 轮廓跟着头形走，
    # 不会出现方块接缝；开脸从额头窄处往下敞开，接住口鼻和下巴。
    out.append(f'          <g clip-path="url(#{p}-headClip)">')
    out.append(f'            <path fill="{RD["point"]}" d="{head_path(*RD_HEAD)}"/>')
    out.append(f'            <path fill="{RD["muzzle"]}" d="M 340 88 C 351 88 357 94 359 106 '
               'C 364 150 372 190 390 218 C 398 234 392 256 372 264 '
               'C 356 270 348 272 340 272 C 332 272 324 270 308 264 '
               'C 288 256 282 234 290 218 C 308 190 316 150 321 106 C 323 94 329 88 340 88 Z"/>')
    out.append('          </g>')
    out.append(f'          <path d="M 330 220 C 336 214 344 214 350 220 C 353 224 347 229 340 229 '
               f'C 333 229 327 224 330 220 Z" fill="{RD["nose"]}"/>')
    out.append(f'          <path d="M 340 229 L 340 237 M 340 237 Q 332 244 326 237 M 340 237 Q 348 244 354 237" '
               f'stroke="{RD["nose"]}" stroke-width="2.2" fill="none" stroke-linecap="round" opacity=".9"/>')
    # 眼睛：蓝，圆
    for side, cx in (('L', 288), ('R', 392)):
        out.append(f'          <g id="{p}-eye{side}">')
        out.append(f'            <ellipse cx="{cx}" cy="188" rx="34" ry="30" fill="{RD["eye"]}"/>')
        out.append(f'            <ellipse cx="{cx}" cy="188" rx="34" ry="30" fill="none" '
                   f'stroke="{RD["pupil"]}" stroke-width="2" opacity=".35"/>')
        out.append(f'            <g id="{p}-pupil{side}"><ellipse cx="{cx}" cy="188" rx="8" ry="22" '
                   f'fill="{RD["pupil"]}"/></g>')
        out.append(f'            <g id="{p}-glint{side}"><circle cx="{cx - 10}" cy="177" r="5.2" '
                   'fill="#ffffff" opacity=".9"/></g>')
        out.append('          </g>')
    # 胡须：浅灰
    out.append(f'          <g stroke="{RD["whisker"]}" stroke-width="1.9" fill="none" stroke-linecap="round" opacity=".95">')
    out.append('            <path d="M 298 236 L 246 228 M 298 244 L 242 246 M 298 252 L 248 262"/>')
    out.append('            <path d="M 382 236 L 434 228 M 382 244 L 438 246 M 382 252 L 432 262"/>')
    out.append('          </g>')
    out.append('        </g>')
    out.extend(stage_close(p, 60, tongue=True))
    return out


# ===================== 阿比西尼亚猫 =====================
AB = dict(
    p='ab', stretch=1.10,
    base='#cf8b48', base2='#ad6c33', belly='#ecc998', arm='#c98545', edge='#e5bd86', edgeOp='.5',
    tick='#8b5527', tick2='#e2b77c',
    muzzle='#f2ddbe', nose='#a8624f', eye='#d9a53e', pupil='#221a12',
    inner='#e8aca4', paw='#e8c99c', toe='#9a6634', whisker='#fff5e3',
)

AB_BODY_TX = dict(cx=340, cy=548, kx=0.80, ky=0.96)


def abi_body_path():
    return reshape_path(body_path(0.95), AB_BODY_TX['cx'], AB_BODY_TX['cy'],
                        AB_BODY_TX['kx'], AB_BODY_TX['ky'])


def abi_speckles():
    # 逐根毛的色带用「少量细点 + 几层透明棕色」表达，不画一堆短划线。
    import random
    rnd = random.Random(7788)
    dots = []
    for y in range(300, 536, 17):
        for x in range(238, 442, 21):
            if rnd.random() < 0.62:
                continue
            dots.append((round(x + rnd.uniform(-6, 6), 1),
                         round(y + rnd.uniform(-6, 6), 1),
                         round(rnd.uniform(1.1, 2.1), 1)))
    return dots


def abyssinian_block():
    p = AB['p']
    bpath = abi_body_path()
    clip = (f'      <clipPath id="{p}-bodyClip"><path d="{bpath}"/></clipPath>\n'
            f'      <clipPath id="{p}-headClip"><path d="{head_path(340, 184, 98, 90)}"/></clipPath>\n'
            f'      <radialGradient id="{p}-bellyFade" gradientUnits="userSpaceOnUse" '
            'cx="340" cy="370" r="84">\n'
            f'        <stop offset="0" stop-color="{AB["belly"]}" stop-opacity=".8"/>\n'
            f'        <stop offset="0.55" stop-color="{AB["belly"]}" stop-opacity=".6"/>\n'
            f'        <stop offset="1" stop-color="{AB["belly"]}" stop-opacity="0"/>\n'
            '      </radialGradient>\n'
            f'      <linearGradient id="{p}-bodyShade" gradientUnits="userSpaceOnUse" '
            'x1="0" y1="360" x2="0" y2="548">\n'
            f'        <stop offset="0" stop-color="{AB["base2"]}" stop-opacity="0"/>\n'
            f'        <stop offset="0.45" stop-color="{AB["base2"]}" stop-opacity=".18"/>\n'
            f'        <stop offset="1" stop-color="{AB["base2"]}" stop-opacity=".5"/>\n'
            '      </linearGradient>')
    clip += (f'      <linearGradient id="{p}-backGlow" gradientUnits="userSpaceOnUse" '
             'x1="0" y1="284" x2="0" y2="500">\n'
             f'        <stop offset="0" stop-color="{AB["tick2"]}" stop-opacity=".42"/>\n'
             f'        <stop offset="1" stop-color="{AB["tick2"]}" stop-opacity="0"/>\n'
             '      </linearGradient>')
    out = stage_open(p, '阿比西尼亚猫（v0.3.5）：纤细修长、暖棕渐层毛、大高耳、金杏眼',
                     defs=[clip] + fade_defs(p, AB['arm'], AB['base2']),
                     stage='abyssinian', stretch=AB['stretch'])

    # 尾巴：细长，末端深色；v0.3.6g 整体上移 28 —— 尾根 (444,472) 营进身体轮廓里
    # （阿比身窄，原尾根 (444,500) 悬在身体边缘外，看着是断的；适配器 TAIL.pivot 同步改）
    out.append(f'        <g id="{p}-tailg">')
    out.append(f'          <path id="{p}-tail" d="M 444 472 C 518 490 584 460 594 406 '
               f'C 602 364 578 336 554 342" fill="none" stroke="{AB["base"]}" stroke-width="14" '
               'stroke-linecap="round"/>')
    out.append(f'          <path d="M 586 432 C 598 398 586 362 558 342" fill="none" '
               f'stroke="{AB["tick"]}" stroke-width="14" stroke-linecap="round"/>')
    out.append('        </g>')

    out.append(f'        <g id="{p}-bodyg">')
    # v0.3.6g：后爪画在身体之前 + 往身体挪（dx 28：阿比身子窄 kx 0.80，
    # 原位 224/456 整只爪悬在身体外）；身体盖在爪内侧上
    out.extend(cat_back_paws(p, AB['base2'], dx=28))
    out.extend(cat_hind_legs(p, AB['base2'], '.45'))
    out.append(f'          <path id="{p}-body" fill="{AB["base"]}" d="{bpath}"/>')
    # 浅色胸腹（径向渐隐，不留硬边）
    out.append(f'          <rect x="262" y="272" width="156" height="208" fill="url(#{p}-bellyFade)"/>')
    # 暖金渐层：背部偏亮、下半身压深，几团柔和色块代替划痕
    out.append(f'          <rect x="200" y="270" width="290" height="290" fill="url(#{p}-backGlow)" '
               f'clip-path="url(#{p}-bodyClip)"/>')
    out.append(f'          <rect x="200" y="330" width="290" height="230" fill="url(#{p}-bodyShade)" '
               f'clip-path="url(#{p}-bodyClip)"/>')
    out.append(f'          <g clip-path="url(#{p}-bodyClip)" fill="{AB["tick2"]}" opacity=".16">')
    for cx, cy, rx, ry in ((266, 330, 30, 44), (414, 344, 28, 40), (244, 428, 26, 50),
                           (436, 432, 26, 50), (322, 302, 34, 26)):
        out.append(f'            <ellipse cx="{cx}" cy="{cy}" rx="{rx}" ry="{ry}"/>')
    out.append('          </g>')
    out.append(f'          <g clip-path="url(#{p}-bodyClip)" fill="{AB["tick"]}" opacity=".34">')
    for (x, y, r) in abi_speckles():
        out.append(f'            <circle cx="{x}" cy="{y}" r="{r}"/>')
    out.append('          </g>')
    out.append('        </g>')

    out.extend(arms_block(
        p, sh={'L': (278, 392), 'R': (402, 392)}, rest={'L': (286, 552), 'R': (394, 552)},
        w=25, pad=4, arm=AB['arm'], edge=AB['edge'], edge_op=AB['edgeOp'],
        paw=AB['paw'], toe=AB['toe'], paw_rx=24, paw_ry=16))

    # 头：窄一些、下巴收一点
    out.append(f'        <g id="{p}-head">')
    out.append(f'          <g id="{p}-earL">')
    out.append(f'            <path fill="{AB["base"]}" d="M 256 156 C 234 116 214 62 208 20 '
               'C 206 6 220 2 232 12 C 268 46 300 92 320 128 C 304 150 282 158 256 156 Z"/>')
    out.append(f'            <path fill="{AB["inner"]}" opacity=".85" d="M 256 142 C 238 110 224 68 218 34 '
               'C 234 46 268 88 306 126 C 292 140 274 144 256 142 Z"/>')
    out.append('          </g>')
    out.append(f'          <g id="{p}-earR">')
    out.append(f'            <path fill="{AB["base"]}" d="M 424 156 C 446 116 466 62 472 20 '
               'C 474 6 460 2 448 12 C 412 46 380 92 360 128 C 376 150 398 158 424 156 Z"/>')
    out.append(f'            <path fill="{AB["inner"]}" opacity=".85" d="M 424 142 C 442 110 456 68 462 34 '
               'C 446 46 412 88 374 126 C 388 140 406 144 424 142 Z"/>')
    out.append('          </g>')
    out.append(f'          <path id="{p}-head-shape" fill="{AB["base"]}" d="{head_path(340, 184, 98, 90)}"/>')
    # 额头短纹 + 眼角深线（渐层猫的额头本来就有一点点纹）
    out.append(f'          <g clip-path="url(#{p}-headClip)" stroke="{AB["tick"]}" stroke-width="3.2" '
               'stroke-linecap="round" fill="none" opacity=".45">')
    out.append('            <path d="M 318 118 Q 330 108 340 118 Q 350 108 362 118"/>')
    out.append('            <path d="M 340 104 L 340 114"/>')
    out.append('            <path d="M 306 132 L 318 128 M 374 132 L 362 128"/>')
    out.append('          </g>')
    # 浅色口鼻
    out.append(f'          <ellipse cx="340" cy="238" rx="42" ry="30" fill="{AB["muzzle"]}"/>')
    out.append(f'          <ellipse cx="340" cy="216" rx="12" ry="7" fill="{AB["muzzle"]}" opacity=".7"/>')
    out.append(f'          <path d="M 331 220 C 336 215 344 215 349 220 C 352 224 346 228 340 228 '
               f'C 334 228 328 224 331 220 Z" fill="{AB["nose"]}"/>')
    out.append(f'          <path d="M 340 228 L 340 236 M 340 236 Q 332 243 326 236 M 340 236 Q 348 243 354 236" '
               f'stroke="{AB["nose"]}" stroke-width="2.1" fill="none" stroke-linecap="round" opacity=".9"/>')
    # 眼睛：金杏眼 + 深色眼线（阿比西尼亚的眼睛偏杏仁，往上挑）
    for side, cx, sgn in (('L', 290, -1), ('R', 390, 1)):
        out.append(f'          <g id="{p}-eye{side}">')
        out.append(f'            <ellipse cx="{cx}" cy="186" rx="29" ry="21" fill="{AB["eye"]}" '
                   f'transform="rotate({sgn * -9} {cx} 186)"/>')
        out.append(f'            <ellipse cx="{cx}" cy="186" rx="29" ry="21" fill="none" '
                   f'stroke="{AB["tick"]}" stroke-width="3" opacity=".65" '
                   f'transform="rotate({sgn * -9} {cx} 186)"/>')
        out.append(f'            <g id="{p}-pupil{side}"><ellipse cx="{cx}" cy="186" rx="7" ry="17" '
                   f'fill="{AB["pupil"]}"/></g>')
        out.append(f'            <g id="{p}-glint{side}"><circle cx="{cx - 9}" cy="176" r="4.4" '
                   'fill="#ffffff" opacity=".85"/></g>')
        out.append('          </g>')
    # 胡须：奶白，细
    out.append(f'          <g stroke="{AB["whisker"]}" stroke-width="1.8" fill="none" stroke-linecap="round" opacity=".9">')
    out.append('            <path d="M 300 234 L 252 226 M 300 242 L 248 244 M 300 250 L 254 260"/>')
    out.append('            <path d="M 380 234 L 428 226 M 380 242 L 432 244 M 380 250 L 426 260"/>')
    out.append('          </g>')
    out.append('        </g>')
    out.extend(stage_close(p, 60, AB['stretch'], tongue=True))
    return out


def build():
    lines = [BEGIN]
    for fn in (sphynx_block, bengal_block, ragdoll_block, abyssinian_block):
        lines.extend(fn())
        lines.append('')
    lines.append(END)
    return '\n'.join(lines)


def main():
    block = build()
    s = io.open(INDEX, encoding='utf-8').read()
    if BEGIN in s and END in s:
        i = s.index(BEGIN)
        j = s.index(END) + len(END)
        s = s[:i] + block + s[j:]
    else:
        anchor = '  <!-- v0.3 平台脚本'
        i = s.index(anchor)
        s = s[:i] + block + '\n\n' + s[i:]
    io.open(INDEX, 'w', encoding='utf-8', newline='\n').write(s)
    print('cats written:', len(block.splitlines()), 'lines')


if __name__ == '__main__':
    sys.exit(main())
