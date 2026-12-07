# -*- coding: utf-8 -*-
"""生成四只狐狸（赤狐 / 北极狐 / 藏狐 / 耳廓狐）的 SVG 舞台，
写回 index.html 的 NEW-FOXES 标记区。

v0.7.0-r2 重画：不再是「狗头 + 白嘴垫」的猫化造型，改成一套狐狸基础骨架——
  · 头部：颅顶宽、颊部收、下半直接拉出一根逐渐变窄的长吻（吻部在头形 path 里）
  · 耳朵：三角形，根部嵌在颅顶，顶部略尖，内耳一块素色
  · 身体：肩 < 腰 < 臀的修长坐姿，四肢有独立轮廓（legEdge 实色描边 + 黑靴）
  · 尾巴：从臀后伸出、尾根藏进身体，一条弧形蓬尾；尾尖用「尾巴形状 clip +
    弧形分界」上色，不是一块方方正正盖上去的色块
  · 脸：眼睛缩小、鼻头小而靠前、嘴只用一小段竖线 + 两道短弧，胡须两根淡的

动画兼容：节点 id / 层级 / 坐标系与四足契约完全一致
（{p}-rig / bodyg / body / tailg / tail / head / head-shape / earL,R / eyeL,R /
pupilL,R / glintL,R / armL,R / armL,R-body / armL,R-edge / pawL,R-g / pawL,R /
zzz / keyboard / mouse），根节点仍是 380×500 + 一条绕脚底的缩放矩阵。

用法：python tools/gen_foxes.py
"""
import io
import math
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import gen_dogs as G   # 复用舞台外壳 / 前腿 / 眼睛 / 后爪 / 渐隐渐变

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
INDEX = os.path.join(ROOT, 'index.html')
BEGIN = '  <!-- >>> NEW-FOXES: 由 tools/gen_foxes.py 生成，勿手改 >>> -->'
END = '  <!-- <<< NEW-FOXES <<< -->'

STRETCH = 1.10          # 竖向轻微拉长（狗是 1.22；狐狸靠自身轮廓比例，不靠拉长）
# 绕脚底 (340,552) 放大约 6%：0.55 → 0.583，让狐狸和 380×500 窗口里的狗体量接近
FOX_ROOT = 'matrix(0.583 0 0 0.583 -11.22 -18.2)'
CX = 340


# ======================= 基础工具 =======================
def flipx(d):
    """把路径沿 x=340 镜像（绝对坐标 x,y 成对，按序号奇偶翻转）。"""
    toks = re.findall(r'[A-Za-z]|-?\d*\.?\d+', d)
    out, idx = [], 0
    for t in toks:
        if t.isalpha():
            out.append(t); idx = 0; continue
        v = float(t)
        out.append(f'{680 - v:.1f}' if idx % 2 == 0 else t)
        idx += 1
    return ' '.join(out)


def catmull_closed(pts):
    """闭合 Catmull-Rom（骨架轮廓用）。"""
    n = len(pts)
    d = f'M {pts[0][0]:.1f} {pts[0][1]:.1f}'
    for i in range(n):
        p0, p1, p2, p3 = pts[(i - 1) % n], pts[i], pts[(i + 1) % n], pts[(i + 2) % n]
        c1 = (p1[0] + (p2[0] - p0[0]) / 6.0, p1[1] + (p2[1] - p0[1]) / 6.0)
        c2 = (p2[0] - (p3[0] - p1[0]) / 6.0, p2[1] - (p3[1] - p1[1]) / 6.0)
        d += f' C {c1[0]:.1f} {c1[1]:.1f} {c2[0]:.1f} {c2[1]:.1f} {p2[0]:.1f} {p2[1]:.1f}'
    return d + ' Z'


def mirror_pts(right):
    """右半轮廓（含顶部中点）→ 完整闭合点列。"""
    left = [(2 * CX - x, y) for (x, y) in reversed(right[1:-1])]
    return right + left


def catmull(pts, seg=8):
    if len(pts) < 3:
        return list(pts)
    ext = [pts[0]] + list(pts) + [pts[-1]]
    res = []
    for i in range(1, len(ext) - 2):
        p0, p1, p2, p3 = ext[i - 1], ext[i], ext[i + 1], ext[i + 2]
        for s in range(seg):
            t = s / float(seg)
            t2, t3 = t * t, t * t * t
            x = 0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t
                       + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2
                       + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3)
            y = 0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t
                       + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2
                       + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3)
            res.append((x, y))
    res.append(pts[-1])
    return res


def plume_seg(pts, hw, t0=0.0, t1=1.0, amp_out=4.0, amp_in=2.0, period=5):
    """中心线 + 宽度曲线 → 一段毛边轮廓。
    t0/t1 把整条尾巴切成两截（主毛 / 尾尖），切口是一条跟着尾巴走向的截面，
    拼接处不会出现「整块色块盖上去」的直角。"""
    line = catmull(pts, 9)
    n = len(line)
    # 按弧长切分（catmull 的点间距不均，用索引切会让尾尖面积偏大）
    cum = [0.0]
    for k in range(1, n):
        cum.append(cum[-1] + math.hypot(line[k][0] - line[k - 1][0],
                                        line[k][1] - line[k - 1][1]))
    total = cum[-1] or 1.0

    def idx(t):
        return min(range(n), key=lambda k: abs(cum[k] / total - t))

    i0 = max(0, min(n - 2, idx(t0)))
    i1 = max(i0 + 2, min(n - 1, idx(t1)))
    seg = line[i0:i1 + 1]

    def halfw(t):
        x = t * (len(hw) - 1)
        i = min(int(x), len(hw) - 2)
        f = x - i
        return hw[i] * (1 - f) + hw[i + 1] * f

    def tri(i, p):
        return 0.5 + 0.5 * math.cos(2 * math.pi * (i % p) / p)

    m = len(seg)
    outer, inner = [], []
    for k, (x, y) in enumerate(seg):
        a = seg[max(0, k - 1)]
        b = seg[min(m - 1, k + 1)]
        dx, dy = b[0] - a[0], b[1] - a[1]
        ln = math.hypot(dx, dy) or 1.0
        nx, ny = -dy / ln, dx / ln
        g = cum[i0 + k] / total
        w = halfw(g)
        wo = w + amp_out * tri(i0 + k, period)
        wi = max(4.0, w - amp_in * tri(i0 + k + period // 2, period))
        outer.append((x + nx * wo, y + ny * wo))
        inner.append((x - nx * wi, y - ny * wi))
    tail = []
    if i1 >= n - 1:
        tip, a = seg[-1], seg[-2]
        dx, dy = tip[0] - a[0], tip[1] - a[1]
        ln = math.hypot(dx, dy) or 1.0
        tx, ty = dx / ln, dy / ln
        nx, ny = -ty, tx
        wt = halfw(1.0)
        for j in range(1, 7):
            ang = math.pi * j / 7.0
            tail.append((tip[0] + nx * wt * math.cos(ang) + tx * wt * math.sin(ang),
                         tip[1] + ny * wt * math.cos(ang) + ty * wt * math.sin(ang)))
    return ('M ' + ' L '.join(f'{x:.1f} {y:.1f}' for x, y in outer + tail + inner[::-1]) + ' Z')


def plume_d(pts, hw, **kw):
    return plume_seg(pts, hw, 0.0, 1.0, **kw)


# ======================= 狐狸基础造型 =======================
def head_d(rx, ry, sn, snw, cheek=1.02, top=130):
    """狐狸头：宽颅顶 + 颊毛下撇 + 中间拉出逐渐变窄的长吻（吻部就在头形里）。"""
    cy = top + ry
    chin = cy + sn                 # 下巴
    right = [
        (CX, top),
        (CX + rx * .38, top + ry * .04),
        (CX + rx * .80, top + ry * .24),
        (CX + rx * cheek, top + ry * .48),
        (CX + rx * cheek * .92, top + ry * .80),
        (CX + snw * 2.10, cy + sn * .42),      # 吻根：颊部到这里收一台阶
        (CX + snw * 1.58, cy + sn * .70),
        (CX + snw * 1.02, cy + sn * .90),
        (CX, chin),
    ]
    return catmull_closed(mirror_pts(right))


def snout_white_d(ry, sn, snw, ey, top=130):
    """白色吻部：集中在吻部与下颌的倒锥形 —— 上缘在眼下留一段橙色，
    往下先收再在吻端略宽，一路收到下巴；不是盖住半张脸的面罩，也不是圆嘴垫。"""
    cy = top + ry
    chin = cy + sn
    y0 = ey + ry * .10 + 24
    right = [
        (CX, y0),
        (CX + snw * 1.00, y0 + 8),
        (CX + snw * 1.10, cy + sn * .44),
        (CX + snw * 1.52, cy + sn * .66),
        (CX + snw * 1.02, cy + sn * .86),
        (CX + snw * .50, chin - 6),
        (CX, chin - 4),
    ]
    return catmull_closed(mirror_pts(right))


def nose_d(ry, sn, top=130, w=9.0):
    """小鼻头：压在吻端、略向前，不是贴在小圆垫上的猫鼻。"""
    y = top + ry + sn * .84
    return (f'M {CX - w:.1f} {y - 15:.1f} Q {CX:.1f} {y - 24:.1f} {CX + w:.1f} {y - 15:.1f} '
            f'Q {CX + w:.1f} {y - 6:.1f} {CX:.1f} {y - 4:.1f} '
            f'Q {CX - w:.1f} {y - 6:.1f} {CX - w:.1f} {y - 15:.1f} Z')


def mouth_d(ry, sn, top=130):
    """一条短人中 + 两道向下的短弧：不做猫式 W。"""
    y = top + ry + sn * .88
    return (f'M {CX} {y + 1:.1f} L {CX} {y + 4:.1f} '
            f'M {CX} {y + 4:.1f} Q {CX - 7:.1f} {y + 10:.1f} {CX - 13:.1f} {y + 4:.1f} '
            f'M {CX} {y + 4:.1f} Q {CX + 7:.1f} {y + 10:.1f} {CX + 13:.1f} {y + 4:.1f}')


def ear_d(bx, by, w, h, tilt):
    """三角立耳：外缘微鼓、内缘微凹、顶略尖；根部藏在颅顶下面。"""
    tipx, tipy = bx + tilt, by - h
    ob, ib = bx - w * .52, bx + w * .52
    return (f'M {ob:.1f} {by:.1f} '
            f'C {ob - w * .06:.1f} {by - h * .40:.1f} {tipx - w * .22:.1f} {by - h * .80:.1f} {tipx:.1f} {tipy:.1f} '
            f'C {tipx + w * .16:.1f} {by - h * .58:.1f} {ib + w * .04:.1f} {by - h * .16:.1f} {ib:.1f} {by:.1f} '
            f'Q {bx:.1f} {by + h * .10:.1f} {ob:.1f} {by:.1f} Z')


def ear_inner_d(bx, by, w, h, tilt, k=0.60):
    """内耳：把外耳整体往耳尖缩 k 倍。"""
    tipx, tipy = bx + tilt, by - h
    ob, ib = bx - w * .52, bx + w * .52

    def sc(p):
        return (bx + (p[0] - bx) * k, by + (p[1] - by) * k)

    o, t, i = sc((ob, by)), sc((tipx, tipy)), sc((ib, by))
    return (f'M {o[0]:.1f} {o[1]:.1f} '
            f'C {o[0] + w * .02:.1f} {o[1] - h * k * .40:.1f} {t[0] - w * .14:.1f} {t[1] + h * k * .22:.1f} {t[0]:.1f} {t[1]:.1f} '
            f'C {t[0] + w * .10:.1f} {t[1] + h * k * .26:.1f} {i[0] - w * .02:.1f} {i[1] - h * k * .20:.1f} {i[0]:.1f} {i[1]:.1f} '
            f'Q {bx:.1f} {by - h * k * .10:.1f} {o[0]:.1f} {o[1]:.1f} Z')


def ears(p, pal, bx_off, by, w, h, tilt):
    left = ear_d(CX - bx_off, by, w, h, -tilt)
    left_in = ear_inner_d(CX - bx_off, by, w, h, -tilt)
    return [f'          <g id="{p}-earL">',
            f'            <path d="{left}" fill="{pal["base"]}"/>',
            f'            <path d="{left_in}" fill="{pal["inner"]}" opacity=".9"/>',
            '          </g>',
            f'          <g id="{p}-earR">',
            f'            <path d="{flipx(left)}" fill="{pal["base"]}"/>',
            f'            <path d="{flipx(left_in)}" fill="{pal["inner"]}" opacity=".9"/>',
            '          </g>']


def body_d(sw, wt, hp, t0=292.0):
    """修长坐姿：肩略收、腰微收、臀最宽，两侧近乎平行、底部圆圆落地。
    t0 = 身体顶点（跟着下巴走，头不会悬在身体上方）。"""
    H = 555.0 - t0

    def y(f):
        return t0 + H * f

    right = [
        (CX, t0),
        (CX + sw * .88, y(.02)),
        (CX + sw * .98, y(.16)),
        (CX + wt, y(.35)),
        (CX + hp * .99, y(.58)),
        (CX + hp, y(.75)),
        (CX + hp * .95, y(.87)),
        (CX + hp * .74, y(.965)),
        (CX + hp * .36, y(.99)),
        (CX, 555),
    ]
    return catmull_closed(mirror_pts(right))


def chest_d(hp, t0):
    """胸口白毛：一片心形，从锁骨铺到腹下，两侧让出前腿。"""
    H = 548.0 - t0

    def y(f):
        return t0 + H * f

    right = [
        (CX, t0 + 10),
        (CX + hp * .44, y(.07)),
        (CX + hp * .60, y(.28)),
        (CX + hp * .62, y(.50)),
        (CX + hp * .54, y(.71)),
        (CX + hp * .34, y(.84)),
        (CX + hp * .16, y(.89)),
        (CX, y(.90)),
    ]
    return catmull_closed(mirror_pts(right))


def hind_paws(p, pal, hp, y=524):
    col = pal.get('hind', pal['edge'])
    x1, x2 = CX - hp * .62, CX + hp * .62
    return [f'          <g id="{p}-hindPaws" fill="{col}">',
            f'            <ellipse cx="{x1:.0f}" cy="{y}" rx="{hp * .34:.0f}" ry="20" '
            f'transform="rotate(-52 {x1:.0f} {y})"/>',
            f'            <ellipse cx="{x2:.0f}" cy="{y}" rx="{hp * .34:.0f}" ry="20" '
            f'transform="rotate(52 {x2:.0f} {y})"/>',
            '          </g>']


def tail_block(p, pal, pts, hw, tip=None, tip_at=.62):
    """蓬尾：一条从臀后伸出的弧形毛尾。
    尾尖不是「整块色块盖上去」：把整条尾巴在 tip_at 处切成两截，切口顺着尾巴的
    截面走，颜色分界跟着尾巴的弧线，不会出现方边或垂直色带。"""
    if not tip:
        d = plume_d(pts, hw)
        return [f'          <path id="{p}-tail" d="{d}" fill="{pal["base"]}"/>']
    main = plume_seg(pts, hw, 0.0, tip_at)
    tipd = plume_seg(pts, hw, tip_at - 0.03, 1.0)
    return [f'          <path id="{p}-tail" d="{main}" fill="{pal["base"]}"/>',
            f'          <path d="{tipd}" fill="{tip}"/>']


def whiskers_light(p, pal, y):
    c = pal.get('whisker', '#c9b79f')
    return [f'          <g stroke="{c}" stroke-width="1.6" fill="none" stroke-linecap="round" opacity=".45">',
            f'            <path d="M 306 {y - 4} L 268 {y - 10} M 306 {y + 4} L 270 {y + 12}"/>',
            f'            <path d="M 374 {y - 4} L 412 {y - 10} M 374 {y + 4} L 410 {y + 12}"/>',
            '          </g>']


def socks(pal, rest, w):
    """赤狐的黑靴：只压前腿下半段，画在 arm 组之后、头之前。"""
    out = []
    for side in ('L', 'R'):
        r = rest[side]
        out.append(f'          <path d="M {r[0]} {r[1] - 46} Q {r[0]} {r[1] - 22} {r[0]} {r[1] - 4}" '
                   f'stroke="{pal["paw"]}" stroke-width="{w - 4:.0f}" stroke-linecap="round" fill="none"/>')
    return out


def fox_fade_defs(p, pal, sh_y, rest_y):
    """前腿渐变：顶端完全透明（肩上不留圆头），到底部实色；
    另加一条 legEdgeStroke —— 腿的轮廓线只在腿的下半段出现，这样腿和躯干
    之间有轮廓、又不会在上端切出一条硬边。"""
    arm, edge, le = pal['arm'], pal['edge'], pal.get('legEdge', pal['edge'])
    y0 = sh_y - 42
    return [f'      <linearGradient id="{p}-armBodyStroke" gradientUnits="userSpaceOnUse" '
            f'x1="0" y1="{y0}" x2="0" y2="{rest_y}">',
            f'        <stop offset="0" stop-color="{arm}" stop-opacity="0"/>',
            f'        <stop offset=".34" stop-color="{arm}" stop-opacity=".30"/>',
            f'        <stop offset="1" stop-color="{arm}" stop-opacity="1"/>',
            '      </linearGradient>',
            f'      <linearGradient id="{p}-armEdgeStroke" gradientUnits="userSpaceOnUse" '
            f'x1="0" y1="{sh_y}" x2="0" y2="{rest_y + 36}">',
            f'        <stop offset="0" stop-color="{edge}" stop-opacity="0"/>',
            f'        <stop offset=".30" stop-color="{edge}" stop-opacity="0"/>',
            f'        <stop offset=".52" stop-color="{edge}" stop-opacity=".85"/>',
            f'        <stop offset=".88" stop-color="{edge}" stop-opacity=".85"/>',
            f'        <stop offset="1" stop-color="{edge}" stop-opacity="0"/>',
            '      </linearGradient>',
            f'      <linearGradient id="{p}-legEdgeStroke" gradientUnits="userSpaceOnUse" '
            f'x1="0" y1="{sh_y}" x2="0" y2="{rest_y}">',
            f'        <stop offset="0" stop-color="{le}" stop-opacity="0"/>',
            f'        <stop offset=".40" stop-color="{le}" stop-opacity="0"/>',
            f'        <stop offset=".62" stop-color="{le}" stop-opacity=".9"/>',
            f'        <stop offset="1" stop-color="{le}" stop-opacity="1"/>',
            '      </linearGradient>']


def legs_block(p, pal, sh, rest, w, paw_rx, paw_ry):
    """前腿：中心线 stroke。arm{side} > arm{side}-edge（外圈）+ legEdge 轮廓 +
    arm{side}-body（实色，压窄 3px，两侧各露 1.5px 轮廓）+ paw{side}-g。"""
    out = [f'        <g id="{p}-arms">']
    for side in ('L', 'R'):
        s, r = sh[side], rest[side]
        bend = -5.0 if side == 'L' else 5.0
        mx = s[0] + (r[0] - s[0]) * .45 + bend
        my = s[1] + (r[1] - s[1]) * .58
        d = f'M {s[0]:.0f} {s[1]:.0f} Q {mx:.1f} {my:.1f} {r[0]:.0f} {r[1]:.0f}'
        out.append(f'          <g id="{p}-arm{side}">')
        out.append(f'            <path id="{p}-arm{side}-edge" fill="none" '
                   f'stroke="url(#{p}-armEdgeStroke)" stroke-width="{w + 6:.0f}" '
                   f'stroke-linecap="round" d="{d}"/>')
        out.append(f'            <path fill="none" stroke="url(#{p}-legEdgeStroke)" '
                   f'stroke-width="{w:.0f}" stroke-linecap="round" d="{d}"/>')
        out.append(f'            <path id="{p}-arm{side}-body" fill="none" '
                   f'stroke="{pal["arm"]}" stroke-width="{w:.0f}" '
                   f'stroke-linecap="round" d="{d}"/>')
        out.append(f'            <g id="{p}-paw{side}-g">')
        out.append(f'              <path d="M {r[0] - 9} {r[1] - 6} L {r[0] - 9} {r[1] - 11} '
                   f'M {r[0]} {r[1] - 7} L {r[0]} {r[1] - 12} '
                   f'M {r[0] + 9} {r[1] - 6} L {r[0] + 9} {r[1] - 11}" stroke="{pal["toe"]}" '
                   'stroke-width="2.2" stroke-linecap="round" fill="none" opacity=".8"/>')
        out.append(f'              <ellipse id="{p}-paw{side}" cx="{r[0]}" cy="{r[1]}" '
                   f'rx="{paw_rx}" ry="{paw_ry}" fill="{pal["paw"]}"'
                   + (f' stroke="{pal["pawEdge"]}" stroke-width="1.6"' if pal.get('pawEdge') else '')
                   + '/>')
        out.append('            </g>')
        out.append('          </g>')
    out.append('        </g>')
    return out


def stage(cfg):
    p = cfg['id']
    pal = cfg['pal']
    top = cfg.get('top', 130)
    rx, ry, sn, snw = cfg['rx'], cfg['ry'], cfg['sn'], cfg['snw']
    hp = cfg['hp']
    t0 = top + ry + sn - 10        # 身体顶点跟着下巴走，头和身体之间不留缝
    bd = body_d(cfg['sw'], cfg['wt'], hp, t0)
    hd = head_d(rx, ry, sn, snw, cfg.get('cheek', 1.02), top)
    defs = [f'      <clipPath id="{p}-bodyClip"><path d="{bd}"/></clipPath>',
            f'      <clipPath id="{p}-headClip"><path d="{hd}"/></clipPath>']
    defs += fox_fade_defs(p, pal, cfg['sh']['L'][1], cfg['rest']['L'][1])
    out = G.stage_open(p, cfg['note'], defs=defs, stretch=STRETCH,
                       root_extra=cfg.get('root', FOX_ROOT), outline=cfg.get('outline'))

    # 尾巴在最底层，尾根藏进臀部
    out.append(f'        <g id="{p}-tailg">')
    out.extend(tail_block(p, pal, cfg['tail_pts'], cfg['tail_hw'],
                          tip=cfg.get('tail_tip'), tip_at=cfg.get('tip_at', .62)))
    out.append('        </g>')

    out.append(f'        <g id="{p}-bodyg">')
    if cfg.get('fluff'):
        out.extend(cfg['fluff'](p, pal))
    out.extend(hind_paws(p, pal, hp))
    out.append(f'          <path id="{p}-body" fill="{pal["base"]}" d="{bd}"/>')
    if cfg.get('shade'):
        out.append(cfg['shade'](p, pal))
    out.extend([f'          <path d="{chest_d(hp, t0)}" fill="{pal["belly"]}" opacity=".96"/>'])
    if cfg.get('body_marks'):
        out.extend(cfg['body_marks'](p, pal))
    out.append('        </g>')

    out.extend(legs_block(p, pal, cfg['sh'], cfg['rest'], cfg['leg_w'],
                          cfg['paw_rx'], cfg['paw_ry']))
    if cfg.get('socks'):
        out.extend(socks(pal, cfg['rest'], cfg['leg_w']))

    out.append(f'        <g id="{p}-head">')
    out.extend(ears(p, pal, cfg['ear_x'], cfg['ear_y'], cfg['ear_w'], cfg['ear_h'], cfg['ear_tilt']))
    out.append(f'          <path id="{p}-head-shape" fill="{pal["base"]}" d="{hd}"/>')
    if cfg.get('face_marks'):
        out.extend(cfg['face_marks'](p, pal))
    out.append(f'          <path d="{snout_white_d(ry, sn, snw, cfg["ey"], top)}" '
               f'fill="{pal["muzzle"]}"/>')
    out.append(f'          <path d="{nose_d(ry, sn, top, cfg.get("nose_w", 9))}" fill="{pal["nose"]}"/>')
    out.append(f'          <path d="{mouth_d(ry, sn, top)}" stroke="{pal["toe"]}" stroke-width="2.0" '
               'fill="none" stroke-linecap="round" opacity=".8"/>')
    out.extend(G.eyes(p, pal, cfg['ey'], cfg['ex'], cfg['erx'], cfg['ery'], cfg['prx'], cfg['pry']))
    out.extend(whiskers_light(p, pal, cfg['ey'] + 34))
    out.append('        </g>')

    out.extend(G.stage_close(p, stretch=STRETCH))
    return out


# ======================= 赤狐 =======================
def redfox():
    pal = dict(base='#d3612a', base2='#a8461d', belly='#fbf1e2', arm='#d3612a',
               edge='#cd5f27', legEdge='#a8461d', hind='#b8561f',
               paw='#2e2118', toe='#191109', eye='#c08a2e', inner='#8d3f1c',
               muzzle='#fdf6ec', nose='#201813', whisker='#cdaa8d')
    rx, ry, sn, snw, top = 86, 74, 86, 22, 130
    cy = top + ry

    def body_marks(p, c):
        # 背线一道稍深的毛：坐姿的「背 → 臀」转折
        return [f'          <path d="M 340 294 C 392 296 426 320 438 356 '
                f'C 410 340 376 332 340 332 C 304 332 270 340 242 356 '
                f'C 254 320 288 296 340 294 Z" fill="{c["base2"]}" opacity=".45"/>']

    return dict(id='redfox', note='赤狐：长尖吻、三角大耳、橙红背白胸、黑靴、弧形蓬尾带白尾尖',
                pal=pal, rx=rx, ry=ry, sn=sn, snw=snw, cheek=1.02, top=top, snout_k=.60,
                sw=94, wt=100, hp=104,
                ear_x=58, ear_y=160, ear_w=62, ear_h=104, ear_tilt=9,
                ey=cy - 18, ex=288, erx=12, ery=11, prx=6, pry=8, nose_w=9,
                sh={'L': (286, 380), 'R': (394, 380)},
                rest={'L': (292, 552), 'R': (388, 552)},
                leg_w=30, paw_rx=16, paw_ry=12,
                tail_pts=[(392, 494), (458, 506), (520, 484), (562, 430), (570, 358), (546, 304)],
                tail_hw=[30, 50, 64, 64, 48, 26], tail_tip=pal['belly'], tip_at=.86,
                socks=True, body_marks=body_marks)


# ======================= 北极狐 =======================
def arcticfox():
    pal = dict(base='#cfe0ef', base2='#b6c8da', belly='#ffffff', arm='#d9e6f2',
               edge='#cddcea', legEdge='#b3c6d6', hind='#c9d9e7',
               paw='#ffffff', toe='#4b5866', eye='#44566a', inner='#c2cfdb',
               muzzle='#ffffff', nose='#232a30', whisker='#aebecd')
    rx, ry, sn, snw, top = 90, 78, 64, 26, 130

    def shade(p, c):
        return (f'          <rect x="200" y="300" width="280" height="260" fill="{c["base2"]}" '
                f'opacity=".22" clip-path="url(#{p}-bodyClip)"/>')

    def fluff(p, c):
        # 保暖体态：臀侧一小截蓬出来的毛，贴着身体轮廓，不做独立圆球
        return [f'          <g fill="{c["base"]}">',
                '            <ellipse cx="256" cy="486" rx="26" ry="34"/>',
                '            <ellipse cx="424" cy="486" rx="26" ry="34"/>',
                '          </g>']

    return dict(id='arcticfox', note='北极狐：短圆耳、冷白、圆润体态、蓬松白尾',
                pal=pal, rx=rx, ry=ry, sn=sn, snw=snw, cheek=1.06, top=top, snout_k=.58,
                sw=106, wt=112, hp=118, outline='#a9b9c7',
                ear_x=60, ear_y=160, ear_w=62, ear_h=62, ear_tilt=1,
                ey=top + ry - 22, ex=290, erx=12, ery=11, prx=6, pry=9, nose_w=10,
                sh={'L': (279, 380), 'R': (401, 380)},
                rest={'L': (286, 552), 'R': (394, 552)},
                leg_w=33, paw_rx=17, paw_ry=13,
                tail_pts=[(390, 496), (456, 510), (524, 490), (570, 432), (576, 358), (550, 310)],
                tail_hw=[34, 54, 68, 68, 54, 30], tail_tip=None,
                shade=shade, fluff=fluff)


# ======================= 藏狐 =======================
def tibetanfox():
    pal = dict(base='#b6a284', base2='#7a684c', belly='#f2ebdb', arm='#b6a284',
               edge='#ac987a', legEdge='#8a775a', hind='#9c8a6e',
               paw='#a08d72', toe='#453d33', eye='#3a2f26', inner='#9a8970',
               muzzle='#f1e8d8', nose='#2b251f', whisker='#a99a85')
    rx, ry, sn, snw, top = 96, 82, 74, 30, 130
    cy = top + ry

    def face(p, c):
        # 方脸两侧的深色块：藏狐唯一的脸部色块语言，跟着颊部下缘走
        d = (f'M {CX - rx * .62:.0f} {cy - ry * .52:.0f} '
             f'C {CX - rx * .90:.0f} {cy - ry * .26:.0f} {CX - rx * .86:.0f} {cy + sn * .22:.0f} '
             f'{CX - rx * .60:.0f} {cy + sn * .48:.0f} '
             f'L {CX - snw * 1.55:.0f} {cy + sn * .56:.0f} '
             f'C {CX - snw * 2.00:.0f} {cy + sn * .10:.0f} {CX - snw * 2.05:.0f} {cy - ry * .24:.0f} '
             f'{CX - snw * 1.75:.0f} {cy - ry * .48:.0f} Z')
        return [f'          <g clip-path="url(#{p}-headClip)" fill="{c["base2"]}" opacity=".55">',
                f'            <path d="{d}"/>',
                f'            <path d="{flipx(d)}"/>',
                '          </g>']

    def body_marks(p, c):
        return [f'          <path d="M 340 294 C 396 296 432 322 446 358 '
                f'C 418 342 380 334 340 334 C 300 334 262 342 234 358 '
                f'C 248 322 284 296 340 294 Z" fill="{c["base2"]}" opacity=".4"/>']

    return dict(id='tibetanfox', note='藏狐：宽方头、小耳、宽钝吻、方脸深色块、粗短厚尾（面瘫）',
                pal=pal, rx=rx, ry=ry, sn=sn, snw=snw, cheek=1.12, top=top, snout_k=.44,
                sw=100, wt=106, hp=110,
                ear_x=70, ear_y=166, ear_w=48, ear_h=50, ear_tilt=10,
                ey=cy - 22, ex=288, erx=11, ery=8, prx=5, pry=6, nose_w=11,
                sh={'L': (283, 380), 'R': (397, 380)},
                rest={'L': (290, 552), 'R': (390, 552)},
                leg_w=32, paw_rx=17, paw_ry=13,
                tail_pts=[(394, 498), (460, 510), (520, 486), (558, 440), (572, 392)],
                tail_hw=[32, 52, 60, 46, 28], tail_tip=pal['belly'], tip_at=.80,
                face_marks=face, body_marks=body_marks)


# ======================= 耳廓狐 =======================
def fennec():
    pal = dict(base='#e6c795', base2='#c8a672', belly='#fdf5e6', arm='#e6c795',
               edge='#dbbd8c', legEdge='#c09a63', hind='#d6b884',
               paw='#f3e5cd', toe='#6b563c', eye='#2f2620', inner='#cda574',
               muzzle='#fdf6e9', nose='#2a221b', whisker='#c6ab88')
    rx, ry, sn, snw, top = 92, 82, 62, 18, 130
    cy = top + ry

    def face(p, c):
        # 眼线外挑（耳廓狐的招牌），不加整块面罩
        y = cy - 16
        return [f'          <g fill="none" stroke="{c["toe"]}" stroke-width="2.6" '
                'stroke-linecap="round" opacity=".45">',
                f'            <path d="M {286 - 8:.0f} {y:.0f} L {286 - 26:.0f} {y - 9:.0f}"/>',
                f'            <path d="M {680 - 286 + 8:.0f} {y:.0f} L {680 - 286 + 26:.0f} {y - 9:.0f}"/>',
                '          </g>']

    return dict(id='fennec', note='耳廓狐：超大三角耳、沙黄小脸、细长吻、细尾深色尾尖',
                pal=pal, rx=rx, ry=ry, sn=sn, snw=snw, cheek=.96, top=top, snout_k=.52,
                sw=80, wt=84, hp=88,
                ear_x=60, ear_y=182, ear_w=98, ear_h=110, ear_tilt=12,
                ey=cy - 14, ex=288, erx=13, ery=12, prx=7, pry=9, nose_w=8,
                sh={'L': (292, 380), 'R': (388, 380)},
                rest={'L': (298, 552), 'R': (382, 552)},
                leg_w=26, paw_rx=14, paw_ry=11,
                tail_pts=[(396, 502), (456, 514), (510, 492), (542, 446), (552, 400)],
                tail_hw=[26, 40, 44, 34, 20], tail_tip=pal['base2'], tip_at=.72,
                face_marks=face)


FOXES = [redfox, arcticfox, tibetanfox, fennec]


def build():
    lines = [BEGIN]
    for fn in FOXES:
        lines.extend(stage(fn()))
        lines.append('')
    lines.append(END)
    return '\n'.join(lines)


def main():
    block = build()
    s = io.open(INDEX, encoding='utf-8').read()
    if BEGIN in s and END in s:
        i = s.index(BEGIN); j = s.index(END) + len(END)
        s = s[:i] + block + s[j:]
    else:
        anchor = '  <!-- v0.3 平台脚本'
        if anchor not in s:
            raise SystemExit('找不到插入锚点：' + anchor)
        i = s.index(anchor)
        s = s[:i] + block + '\n\n' + s[i:]
    io.open(INDEX, 'w', encoding='utf-8', newline='\n').write(s)
    print('foxes written:', len(block.splitlines()), 'lines')


if __name__ == '__main__':
    sys.exit(main())
