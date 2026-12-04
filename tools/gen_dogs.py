# -*- coding: utf-8 -*-
"""生成十只狗狗（柴犬 / 哈士奇 / 金毛 / 萨摩耶 / 边牧 / 澳牧 / 德牧 / 中华田园犬 /
贵宾 / 比熊）的 SVG 舞台，写回 index.html 的 NEW-DOGS 标记区。

与猫科共用同一块 380x500 画布和同一套键位几何；造型各不相同，但都遵守
feline-adapter 的节点契约（{p}-rig / bodyg / body / tailg / tail / head /
earL / earR / eyeL / eyeR / pupilL / pupilR / glintL / glintR /
armL / armL-body / armL-edge / pawL-g / pawL / zzz / keyboard / mouse）。

用法：python tools/gen_dogs.py
"""
import io
import math
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
INDEX = os.path.join(ROOT, 'index.html')
BEGIN = '  <!-- >>> NEW-DOGS: 由 tools/gen_dogs.py 生成，勿手改 >>> -->'
END = '  <!-- <<< NEW-DOGS <<< -->'

# 坐着的狗：身体下宽上窄，胸前白毛从领口延到爪子
DOG_BODY_D = ('M 340 250 C 412 250 458 292 468 360 C 480 398 488 434 480 470 '
              'C 474 500 456 522 434 536 C 418 546 400 550 380 550 '
              'C 358 552 322 552 300 550 C 280 550 262 546 246 536 '
              'C 224 522 206 500 200 470 C 192 434 200 398 212 360 '
              'C 222 292 268 250 340 250 Z')


def scale_path(d, k, cx=340, cy=500):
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


def head_path(cx, cy, rx, ry):
    return (
        f'M {cx:.0f} {cy - ry:.0f} '
        f'C {cx + rx * .62:.0f} {cy - ry:.0f} {cx + rx:.0f} {cy - ry * .58:.0f} {cx + rx:.0f} {cy - ry * .04:.0f} '
        f'C {cx + rx:.0f} {cy + ry * .44:.0f} {cx + rx * .82:.0f} {cy + ry * .78:.0f} {cx + rx * .46:.0f} {cy + ry * .94:.0f} '
        f'C {cx + rx * .20:.0f} {cy + ry * 1.02:.0f} {cx - rx * .20:.0f} {cy + ry * 1.02:.0f} {cx - rx * .46:.0f} {cy + ry * .94:.0f} '
        f'C {cx - rx * .82:.0f} {cy + ry * .78:.0f} {cx - rx:.0f} {cy + ry * .44:.0f} {cx - rx:.0f} {cy - ry * .04:.0f} '
        f'C {cx - rx:.0f} {cy - ry * .58:.0f} {cx - rx * .62:.0f} {cy - ry:.0f} {cx:.0f} {cy - ry:.0f} Z'
    )


def catmull(pts):
    n = len(pts)
    d = f'M {pts[0][0]:.1f} {pts[0][1]:.1f}'
    for i in range(n):
        p0 = pts[(i - 1) % n]; p1 = pts[i]; p2 = pts[(i + 1) % n]; p3 = pts[(i + 2) % n]
        c1 = (p1[0] + (p2[0] - p0[0]) / 6.0, p1[1] + (p2[1] - p0[1]) / 6.0)
        c2 = (p2[0] - (p3[0] - p1[0]) / 6.0, p2[1] - (p3[1] - p1[1]) / 6.0)
        d += f' C {c1[0]:.1f} {c1[1]:.1f} {c2[0]:.1f} {c2[1]:.1f} {p2[0]:.1f} {p2[1]:.1f}'
    return d + ' Z'


def blob(cx, cy, rx, ry, rot, jitter, seed, n=11):
    import random
    rnd = random.Random(seed)
    pts = []
    for i in range(n):
        a = 2 * math.pi * i / n + rnd.uniform(-.12, .12)
        k = 1 + rnd.uniform(-jitter, jitter)
        x, y = rx * k * math.cos(a), ry * k * math.sin(a)
        r = math.radians(rot)
        pts.append((cx + x * math.cos(r) - y * math.sin(r),
                    cy + x * math.sin(r) + y * math.cos(r)))
    return catmull(pts)


# ---------- 前腿：与 feline-adapter 相同的锥形淡入 ----------
def arm_outline(s, p, half_w, bend=0.0, n=14, top=.34, top_k=.04):
    mx = s[0] + (p[0] - s[0]) * .45 + bend
    my = s[1] + (p[1] - s[1]) * .58

    def pt(t):
        u = 1 - t
        return (u*u*s[0] + 2*u*t*mx + t*t*p[0], u*u*s[1] + 2*u*t*my + t*t*p[1])

    def tg(t):
        return (2*(1-t)*(mx-s[0]) + 2*t*(p[0]-mx), 2*(1-t)*(my-s[1]) + 2*t*(p[1]-my))

    left, right = [], []
    for i in range(n + 1):
        t = i / float(n)
        b = pt(t); d = tg(t)
        ln = math.hypot(d[0], d[1]) or 1.0
        nx, ny = -d[1]/ln, d[0]/ln
        r = min(1.0, t/top)
        k = r*r*(3-2*r)
        h = half_w * (top_k + (1-top_k)*k)
        left.append((b[0]+nx*h, b[1]+ny*h))
        right.append((b[0]-nx*h, b[1]-ny*h))
    b1, d1 = pt(1.0), tg(1.0)
    ln1 = math.hypot(d1[0], d1[1]) or 1.0
    tx, ty = d1[0]/ln1, d1[1]/ln1
    nx, ny = -ty, tx
    cap = []
    for j in range(1, 6):
        a = math.pi*j/6
        cap.append((b1[0]+half_w*(math.cos(a)*nx+math.sin(a)*tx),
                    b1[1]+half_w*(math.cos(a)*ny+math.sin(a)*ty)))
    pts = left + cap + right[::-1]
    return 'M ' + ' L '.join(f'{x:.1f} {y:.1f}' for x, y in pts) + ' Z'


def fade_defs(p, arm, edge, y0=400, y1=440, e0=456, e1=496):
    """手臂改黑猫式（v0.3.6b）：实体是一根中心线 stroke，不再用渐变填充轮廓 ——
    armBodyStroke 让手臂顶端渐隐（上不封顶，肩上没有圆头边界），
    armEdgeStroke 是外圈描边，中段最实、上下两端渐隐（顶端不封口）。
    v0.6.1：用户反馈「前臂和身体的衔接太明显」——把两条渐变的过渡段整体上移、
    描边在中段才开始实，肩线那道弧不再越过胸口。"""
    out = [f'      <linearGradient id="{p}-armBodyStroke" gradientUnits="userSpaceOnUse" '
           f'x1="0" y1="368" x2="0" y2="472">',
           f'        <stop offset="0" stop-color="{arm}" stop-opacity="0"/>',
           f'        <stop offset=".45" stop-color="{arm}" stop-opacity=".35"/>',
           f'        <stop offset="1" stop-color="{arm}" stop-opacity="1"/>',
           '      </linearGradient>',
           f'      <linearGradient id="{p}-armEdgeStroke" gradientUnits="userSpaceOnUse" '
           f'x1="0" y1="398" x2="0" y2="584">',
           f'        <stop offset="0" stop-color="{edge}" stop-opacity="0"/>',
           f'        <stop offset=".34" stop-color="{edge}" stop-opacity="0"/>',
           f'        <stop offset=".52" stop-color="{edge}" stop-opacity=".9"/>',
           f'        <stop offset=".86" stop-color="{edge}" stop-opacity=".9"/>',
           f'        <stop offset="1" stop-color="{edge}" stop-opacity="0"/>',
           '      </linearGradient>']
    return out


DOG_STRETCH = 1.22   # v0.3.6b：十只狗身体再拉长（柯基不在本生成器里，不动）
HEAD_K = 1.28        # v0.3.6b：整个头按参考图放大（头组统一 scale，柯基除外）
EAR_WW = 1.90        # 立耳向中间拉宽：耳宽倍率（最终视觉值；v0.3.6d 用户指定 1.90）
EAR_EW = 0.60        # 立耳向中间收：耳距倍率（最终视觉值；v0.3.6d 用户指定 0.60，v0.3.6e 不变）
EAR_OUT = 0.55       # 立耳外缘系数：耳尖/耳根外角相对耳中心的偏移（原 0.42；v0.3.6e 外端点回到 v0.3.6c 位置）
EAR_HK = 1.33         # 立耳高度倍率（v0.3.6f：2.0 降三分之一 → 1.33）
# 耳朵画在放大的头组内时，用这组上下文把「最终想要的视觉参数」反解回组内坐标
_EAR_CTX = {'hy': 196.0, 'k': 1.0}


def stage_open(p, note, defs=None, root_extra='', stretch=1.0, outline=None):
    out = []
    out.append(f'  <!-- {note} -->')
    out.append(f'  <div id="pet-{p}" class="pet-stage" style="display:none">')
    out.append('  <svg viewBox="0 0 380 500" xmlns="http://www.w3.org/2000/svg">')
    out.append(f'    <g id="{p}-props">')
    out.append(f'      <g id="{p}-keyboard"></g>')
    out.append(f'      <g id="{p}-mouse"></g>')
    out.append('    </g>')
    # v0.6.1e：白狗在白底上看不清主体边界。用形态学膨胀在「合成后的 alpha」上外扩一圈实色，
    # 再叠原图 —— 内部团块交叠不会留线（逐个描边做不到），缩到实际桌面尺寸也不糊（投影会糊）。
    rim_attr = ''
    if outline:
        defs = list(defs or []) + [
            f'      <filter id="{p}-rim" x="-12%" y="-12%" width="124%" height="124%" '
            'color-interpolation-filters="sRGB">',
            '        <feMorphology in="SourceAlpha" operator="dilate" radius="2.4" result="d"/>',
            '        <feFlood flood-color="%s" result="c"/>' % outline,
            '        <feComposite in="c" in2="d" operator="in" result="rim"/>',
            '        <feMerge><feMergeNode in="rim"/><feMergeNode in="SourceGraphic"/></feMerge>',
            '      </filter>',
        ]
        rim_attr = f' filter="url(#{p}-rim)"'
    if defs:
        out.append('    <defs>')
        out.extend(defs)
        out.append('    </defs>')
    tr = root_extra or 'scale(0.55)'
    out.append(f'    <g id="{p}-root" transform="{tr}">')
    out.append(f'      <g id="{p}-rig"{rim_attr}>')
    if stretch != 1.0:
        # 爪子锚在 y=552 不动，头和背往上拉长
        out.append(f'      <g transform="translate(0 552) scale(1 {stretch}) translate(0 -552)">')
    return out


def stage_close(p, zzz_y=60, stretch=1.0):
    out = []
    if stretch != 1.0:
        out.append('      </g>')   # stretch wrapper
    out.append('      </g>')
    out.append(f'      <g id="{p}-zzz" opacity="0">')
    out.append('        <g fill="#5a6670" font-family="Segoe UI, sans-serif" font-weight="700">')
    out.append(f'          <text x="318" y="{zzz_y+42}" font-size="12">z</text>')
    out.append(f'          <text x="336" y="{zzz_y+24}" font-size="16">Z</text>')
    out.append(f'          <text x="356" y="{zzz_y+2}" font-size="20">Z</text>')
    out.append('        </g>')
    out.append('      </g>')
    out.append('    </g>')
    out.append('  </svg>')
    out.append('  </div>')
    return out


def arms_block(p, pal, sh, rest, w, pad, paw_rx, paw_ry, toe_marks=None, edge_op=None):
    """黑猫同款手臂（v0.3.6b）：中心线一条微弯 stroke ——
    body = 实心 arm 色（顶端经 armBodyStroke 渐隐，肩上不留圆头）；
    edge = 外圈描边 stroke（宽 +pad*2+6，armEdgeStroke 渐变：中段实、上下两端渐隐）。
    去掉了旧的渐变填充轮廓 —— 那一圈深色就是用户说的「前臂周围的阴影」。"""
    out = [f'        <g id="{p}-arms">']
    for side, s, r in (('L', sh['L'], rest['L']), ('R', sh['R'], rest['R'])):
        bend = -5.0 if side == 'L' else 5.0
        mx = s[0] + (r[0]-s[0])*.45 + bend
        my = s[1] + (r[1]-s[1])*.58
        d = (f'M {s[0]:.0f} {s[1]:.0f} Q {mx:.1f} {my:.1f} {r[0]:.0f} {r[1]:.0f}')
        out.append(f'          <g id="{p}-arm{side}">')
        out.append(f'            <path id="{p}-arm{side}-edge" fill="none" '
                   f'stroke="url(#{p}-armEdgeStroke)" stroke-width="{w+7:.0f}" '
                   f'stroke-linecap="round" d="{d}"/>')
        # v0.6.1e：白狗前腿与身体同色，白底上读不出腿。先铺一条实色细线当腿的左右轮廓，
        # 再把中间的渐变收窄 2.6 —— 外宽不变，两侧各露 1.3 的灰边。
        le = pal.get('legEdge')
        if le:
            out.append(f'            <path fill="none" stroke="{le}" stroke-width="{w:.0f}" '
                       f'stroke-linecap="round" d="{d}"/>')
        out.append(f'            <path id="{p}-arm{side}-body" fill="none" '
                   f'stroke="url(#{p}-armBodyStroke)" stroke-width="{w-3.0 if le else w:.1f}" '
                   f'stroke-linecap="round" d="{d}"/>')
        out.append(f'            <g id="{p}-paw{side}-g">')
        if toe_marks:
            out.append(f'              <path d="{toe_marks(side, r[0])}" stroke="{pal["toe"]}" '
                       'stroke-width="4.6" stroke-linecap="round" fill="none" opacity=".75"/>')
        else:
            out.append(f'              <path d="M {r[0]-9} {r[1]-6} L {r[0]-9} {r[1]-11} '
                       f'M {r[0]} {r[1]-7} L {r[0]} {r[1]-12} '
                       f'M {r[0]+9} {r[1]-6} L {r[0]+9} {r[1]-11}" stroke="{pal["toe"]}" '
                       'stroke-width="2.2" stroke-linecap="round" fill="none"/>')
        out.append(f'              <ellipse id="{p}-paw{side}" cx="{r[0]}" cy="{r[1]}" '
                   f'rx="{paw_rx}" ry="{paw_ry}" fill="{pal["paw"]}"'
                   + (f' stroke="{pal["pawEdge"]}" stroke-width="1.8"' if pal.get('pawEdge') else '')
                   + '/>')
        out.append('            </g>')
        out.append('          </g>')
    out.append('        </g>')
    return out


def ears_triangle(p, pal, h=64, w=58, spread=150, root_y=160, tilt=0, inner=True):
    """短宽三角立耳（v0.6.1）：柴犬 / 萨摩耶 / 田园犬 / 德牧 / 哈士奇 按此逐只调参。
    与 ears_point 的区别：厚重实心三角 + 圆鼻头，不是细长面条。
    参数都是「最终视觉值」，进头组前除以 HEAD_K 反解。"""
    hy, k = _EAR_CTX['hy'], _EAR_CTX['k']
    if k != 1.0:
        h = h / k; w = w / k
        root_y = hy + (root_y - hy) / k
        spread = spread / k
    out = []
    for side in ('L', 'R'):
        sgn = -1 if side == 'L' else 1
        bx = 340 + sgn*spread/2
        tipx = bx + sgn*tilt
        tipy = root_y - h
        out.append(f'          <g id="{p}-ear{side}">')
        out.append(f'            <path fill="{pal["base"]}" d="M {bx-sgn*w*.52:.0f} {root_y:.0f} '
                   f'C {bx-sgn*w*.50:.0f} {root_y-h*.50:.0f} {tipx-sgn*w*.34:.0f} {tipy+h*.24:.0f} '
                   f'{tipx-sgn*w*.08:.0f} {tipy:.0f} '
                   f'Q {tipx:.0f} {tipy-h*.05:.0f} {tipx+sgn*w*.10:.0f} {tipy+h*.04:.0f} '
                   f'C {tipx+sgn*w*.34:.0f} {tipy+h*.26:.0f} {bx+sgn*w*.50:.0f} {root_y-h*.50:.0f} '
                   f'{bx+sgn*w*.54:.0f} {root_y:.0f} '
                   f'Q {bx:.0f} {root_y+h*.12:.0f} {bx-sgn*w*.52:.0f} {root_y:.0f} Z"/>')
        if inner:
            out.append(f'            <path fill="{pal["inner"]}" opacity=".9" '
                       f'd="M {bx-sgn*w*.28:.0f} {root_y-h*.04:.0f} '
                       f'C {bx-sgn*w*.26:.0f} {root_y-h*.48:.0f} {tipx-sgn*w*.18:.0f} {tipy+h*.30:.0f} '
                       f'{tipx-sgn*w*.04:.0f} {tipy+h*.10:.0f} '
                       f'Q {tipx:.0f} {tipy+h*.04:.0f} {tipx+sgn*w*.06:.0f} {tipy+h*.12:.0f} '
                       f'C {tipx+sgn*w*.20:.0f} {tipy+h*.32:.0f} {bx+sgn*w*.26:.0f} {root_y-h*.46:.0f} '
                       f'{bx+sgn*w*.32:.0f} {root_y-h*.02:.0f} '
                       f'Q {bx:.0f} {root_y+h*.05:.0f} {bx-sgn*w*.28:.0f} {root_y-h*.04:.0f} Z"/>')
        out.append('          </g>')
    return out


def ears_point(p, pal, top=26, width=54, spread=118, root_y=168, inner=True,
               hk=None, ww=None, ew=None, out=None):
    """尖立耳：柴犬 / 哈士奇 / 德牧 / 田园犬 / 萨摩耶。
    画在放大的头组里 —— 这里把最终视觉值反解回组内坐标。
    v0.3.6e：耳距不变（EAR_EW 0.60）、耳高 ×EAR_HK、外端点（耳尖/耳根外角）
    外扩回 v0.3.6c 的位置（外缘系数 0.42→EAR_OUT）。
    v0.6.1：hk/ww/ew/out 可逐只覆盖（柴犬按照片改短宽三角，不再跟着全局倍率变窄高）。"""
    hy, k = _EAR_CTX['hy'], _EAR_CTX['k']
    HK = EAR_HK if hk is None else hk
    WW = EAR_WW if ww is None else ww
    EW = EAR_EW if ew is None else ew
    OUT = EAR_OUT if out is None else out
    inner_dy = 20
    if k != 1.0:
        top = root_y - (root_y - top) * HK              # 耳高（最终视觉值）
        inner_dy = (root_y - top) * 0.14                # 内耳尖随耳高等比
        top = hy + (top - hy) / k
        root_y = hy + (root_y - hy) / k
        width = width * WW / k
        spread = spread * EW / k
    out = []
    for side in ('L', 'R'):
        sgn = -1 if side == 'L' else 1
        x = 340 + sgn*spread/2
        tip = x + sgn*width*OUT
        base_in = 340 + sgn*(spread/2-width*.62)
        base_out = 340 + sgn*(spread/2+width*OUT)
        out.append(f'          <g id="{p}-ear{side}">')
        out.append(f'            <path fill="{pal["base"]}" d="M {base_in:.0f} {root_y:.0f} '
                   f'Q {x-sgn*width*.15:.0f} {root_y-58:.0f} {tip:.0f} {top:.0f} '
                   f'Q {base_out+sgn*8:.0f} {root_y-72:.0f} {base_out:.0f} {root_y-8:.0f} '
                   f'Q {x:.0f} {root_y+8:.0f} {base_in:.0f} {root_y:.0f} Z"/>')
        if inner:
            ix = x + sgn*width*.22
            out.append(f'            <path fill="{pal["inner"]}" opacity=".9" '
                       f'd="M {base_in+sgn*8:.0f} {root_y-12:.0f} '
                       f'Q {ix-sgn*12:.0f} {root_y-50:.0f} {tip-sgn*8:.0f} {top+inner_dy:.0f} '
                       f'Q {base_out-sgn*8:.0f} {root_y-52:.0f} {base_out-sgn*10:.0f} {root_y-18:.0f} Z"/>')
        out.append('          </g>')
    return out


def ears_flop(p, pal, top=96, width=72, spread=110, root_y=164, out_y=250):
    """垂耳：金毛 / 澳牧。贴在头两侧自然垂下，画在头之后才不会被盖住。"""
    out = []
    for side in ('L', 'R'):
        sgn = -1 if side == 'L' else 1
        x = 340 + sgn*spread/2
        xo = x + sgn*width*.42
        out.append(f'          <g id="{p}-ear{side}">')
        out.append(f'            <path fill="{pal["ear"] if "ear" in pal else pal["base"]}" '
                   f'd="M {x-sgn*8:.0f} {root_y-46:.0f} '
                   f'C {xo:.0f} {root_y-58:.0f} {xo+sgn*width*.34:.0f} {root_y-16:.0f} '
                   f'{xo+sgn*width*.22:.0f} {out_y:.0f} '
                   f'C {xo-sgn*width*.24:.0f} {out_y+16:.0f} {x-sgn*width*.28:.0f} {out_y-6:.0f} '
                   f'{x-sgn*14:.0f} {root_y+6:.0f} Z"/>')
        out.append(f'            <path fill="{pal["inner"]}" opacity=".35" '
                   f'd="M {x-sgn*14:.0f} {root_y-26:.0f} '
                   f'C {xo-sgn*4:.0f} {root_y-30:.0f} {xo+sgn*width*.16:.0f} {root_y:.0f} '
                   f'{xo+sgn*width*.1:.0f} {out_y-18:.0f} '
                   f'C {x-sgn*4:.0f} {out_y-8:.0f} {x-sgn*18:.0f} {root_y+10:.0f} '
                   f'{x-sgn*14:.0f} {root_y-26:.0f} Z"/>')
        out.append('          </g>')
    return out



# 金毛垂耳（左耳坐标，右耳靠 x 镜像复制，保证左右绝对对称）
# 耳根挂在颅顶偏中 (292,106)，外缘鼓出到脸颊外 (196~206)，耳垂落到下颌高度 (216,284)，
# 内缘沿 x≈268 上行 —— 正好在左眼（269..307）外侧，不会糊到眼睛上。
GOLDEN_EAR_D = ('M 292 106 C 250 94 216 120 206 164 C 196 210 198 258 216 284 '
                'C 232 304 260 302 268 282 C 272 258 268 222 270 192 '
                'C 272 152 282 120 292 106 Z')
GOLDEN_EAR_IN_D = ('M 288 124 C 260 116 234 136 224 170 C 216 206 218 244 232 266 '
                   'C 242 282 254 280 258 266 C 260 242 256 212 258 186 '
                   'C 260 158 274 134 288 124 Z')


def ears_flop_golden(p, pal):
    """金毛：从颅顶长出、贴着腮帮垂下的宽圆垂耳（参考图样式）。"""
    out = []
    for side in ('L', 'R'):
        mirror = '' if side == 'L' else ' transform="translate(680 0) scale(-1 1)"'
        out.append(f'          <g id="{p}-ear{side}"><g{mirror}>')
        out.append(f'            <path fill="{pal["base2"]}" d="{GOLDEN_EAR_D}"/>')
        out.append(f'            <path fill="{pal["inner"]}" opacity=".45" d="{GOLDEN_EAR_IN_D}"/>')
        out.append('          </g></g>')
    return out


def ears_round(p, pal, top=96, width=68, spread=116, root_y=166, inner=True):
    """圆耳毛团：贵宾 / 比熊"""
    out = []
    for side in ('L', 'R'):
        sgn = -1 if side == 'L' else 1
        x = 340 + sgn*spread/2
        out.append(f'          <g id="{p}-ear{side}">')
        out.append(f'            <ellipse cx="{x:.0f}" cy="{top+34:.0f}" rx="{width*.72:.0f}" '
                   f'ry="{width*.86:.0f}" fill="{pal["base"]}"/>')
        if inner:
            out.append(f'            <ellipse cx="{x-sgn*6:.0f}" cy="{top+40:.0f}" rx="{width*.46:.0f}" '
                       f'ry="{width*.58:.0f}" fill="{pal["inner"]}" opacity=".42"/>')
        out.append('          </g>')
    return out


def ears_semi(p, pal, top=52, width=62, spread=118, root_y=166):
    """半折耳：边牧"""
    out = []
    for side in ('L', 'R'):
        sgn = -1 if side == 'L' else 1
        x = 340 + sgn*spread/2
        tip = x + sgn*width*.55
        base_in = 340 + sgn*(spread/2-width*.58)
        base_out = 340 + sgn*(spread/2+width*.48)
        out.append(f'          <g id="{p}-ear{side}">')
        out.append(f'            <path fill="{pal["base"]}" d="M {base_in:.0f} {root_y:.0f} '
                   f'Q {x-sgn*width*.25:.0f} {root_y-56:.0f} {tip:.0f} {top:.0f} '
                   f'Q {base_out-sgn*width*.2:.0f} {top+46:.0f} {base_out:.0f} {root_y-6:.0f} '
                   f'Q {x:.0f} {root_y+10:.0f} {base_in:.0f} {root_y:.0f} Z"/>')
        out.append(f'            <path fill="{pal["inner"]}" opacity=".85" '
                   f'd="M {base_in+sgn*10:.0f} {root_y-14:.0f} '
                   f'Q {tip-sgn*4:.0f} {top+24:.0f} {base_out-sgn*10:.0f} {root_y-20:.0f} Z"/>')
        out.append('          </g>')
    return out


def eyes(p, pal, cy=202, cx=288, rx=19, ry=16, pupil_rx=9, pupil_ry=12, glint=True, brow=None,
         pupil_dx=0.0, pupil_dy=0.0):
    out = []
    for side, x in (('L', cx), ('R', 680-cx)):
        sgn = -1 if side == 'L' else 1
        px, py = x + sgn*pupil_dx, cy + pupil_dy
        out.append(f'          <g id="{p}-eye{side}">')
        out.append(f'            <ellipse cx="{x}" cy="{cy}" rx="{rx}" ry="{ry}" fill="{pal["eye"]}"/>')
        out.append(f'            <g id="{p}-pupil{side}"><ellipse cx="{px:.0f}" cy="{py:.0f}" '
                   f'rx="{pupil_rx}" ry="{pupil_ry}" fill="#161411"/></g>')
        if glint:
            out.append(f'            <g id="{p}-glint{side}"><circle cx="{px-6:.0f}" cy="{py-6:.0f}" r="4" '
                       'fill="#ffffff" opacity=".9"/></g>')
        out.append('          </g>')
    if brow:
        # 豆豆眉（v0.3.6b）：每边只留靠内侧的一颗，放大到比眼睛小一圈
        # v0.6.1：brow 可传 dict 覆盖颜色/偏移/大小（柴犬按照片是浅色眉点）
        b = brow if isinstance(brow, dict) else {}
        col = b.get('fill', pal['toe'])
        bdx = b.get('dx', 15)
        bdy = b.get('dy', 0)
        brx = b.get('rx', 13)
        bry = b.get('ry', 10.5)
        out.append(f'          <g fill="{col}" opacity="{b.get("op", ".95")}">')
        for side, x in (('L', cx), ('R', 680-cx)):
            dx = bdx if side == 'L' else -bdx
            out.append(f'            <ellipse cx="{x+dx}" cy="{cy-ry-16+bdy}" rx="{brx}" ry="{bry}"/>')
        out.append('          </g>')
    return out


def muzzle(p, pal, cy=246, rx=46, ry=34, nose_w=22, tongue=False, smile=False):
    out = []
    out.append(f'          <ellipse cx="340" cy="{cy}" rx="{rx}" ry="{ry}" fill="{pal["muzzle"]}"/>')
    out.append(f'          <path d="M {340-nose_w/2:.0f} {cy-8} Q 340 {cy-16} {340+nose_w/2:.0f} {cy-8} '
               f'Q {340+nose_w/2+3:.0f} {cy+2:.0f} 340 {cy+6:.0f} '
               f'Q {340-nose_w/2-3:.0f} {cy+2:.0f} {340-nose_w/2:.0f} {cy-8} Z" fill="{pal["nose"]}"/>')
    if smile:
        out.append(f'          <path d="M 340 {cy+7} Q 326 {cy+20} 314 {cy+10} '
                   f'M 340 {cy+7} Q 354 {cy+20} 366 {cy+10}" stroke="{pal["toe"]}" '
                   'stroke-width="2.6" fill="none" stroke-linecap="round" opacity=".8"/>')
    else:
        out.append(f'          <path d="M 340 {cy+6} L 340 {cy+16} '
                   f'M 340 {cy+16} Q 330 {cy+22} 324 {cy+15} '
                   f'M 340 {cy+16} Q 350 {cy+22} 356 {cy+15}" stroke="{pal["toe"]}" '
                   'stroke-width="2.2" fill="none" stroke-linecap="round" opacity=".85"/>')
    if tongue:
        out.append(f'          <g id="{p}-tongue" transform="translate(340 {cy+18}) scale(1 .35)" opacity="0">')
        out.append('            <path d="M -10 0 C -12 12 -10 28 0 28 C 10 28 12 12 10 0 Z" fill="#e8889b"/>')
        out.append('            <path d="M 0 6 L 0 21" stroke="#d9738a" stroke-width="1.4" '
                   'stroke-linecap="round" opacity=".6"/>')
        out.append('          </g>')
    return out


def whiskers(p, pal, cy=248, color=None):
    c = color or pal.get('whisker', '#8a7a6a')
    out = [f'          <g stroke="{c}" stroke-width="1.9" fill="none" stroke-linecap="round" opacity=".75">']
    out.append(f'            <path d="M 304 {cy-8} L 258 {cy-16} M 304 {cy} L 252 {cy} M 304 {cy+8} L 258 {cy+16}"/>')
    out.append(f'            <path d="M 376 {cy-8} L 422 {cy-16} M 376 {cy} L 428 {cy} M 376 {cy+8} L 422 {cy+16}"/>')
    out.append('          </g>')
    return out


def chest(p, pal, d=None):
    d = d or ('M 340 268 C 376 268 396 306 396 360 C 396 420 388 482 376 520 '
              'C 368 540 352 546 340 546 C 328 546 312 540 304 520 '
              'C 292 482 284 420 284 360 C 284 306 304 268 340 268 Z')
    return [f'          <path d="{d}" fill="{pal["belly"]}" opacity=".96"/>']


def back_paws(p, pal, dx=0):
    """v0.3.6：后爪——像黑猫那样在身体两侧露出一对小椭圆，先于身体绘制。
    v0.6.1b：dx 把后爪往中间收（体型收窄的小只狗，后爪不能再探出身体轮廓）。"""
    col = pal.get('hind', pal['edge'])
    return [
        f'          <g id="{p}-hindPaws" fill="{col}">',
        f'            <ellipse cx="{226+dx}" cy="514" rx="38" ry="24" '
        f'transform="rotate(-58 {226+dx} 514)"/>',
        f'            <ellipse cx="{454-dx}" cy="514" rx="38" ry="24" '
        f'transform="rotate(58 {454-dx} 514)"/>',
        '          </g>',
    ]


def hind_legs(p, pal, op='.5'):
    """v0.3.6d：大腿 hint 整块删除 —— 用户反馈：这块半透明椭圆贴在前臂旁边，
    读作「前臂旁边的椭圆阴影」，三轮都没认对。后腿体量只保留 back_paws 的后爪。"""
    return []


def _catmull_pts(pts, seg=10):
    """开曲线 Catmull-Rom 采样（端点各复制一份），返回 (x, y) 列表。"""
    P = [pts[0]] + list(pts) + [pts[-1]]
    out = []
    for i in range(1, len(P) - 2):
        p0, p1, p2, p3 = P[i-1], P[i], P[i+1], P[i+2]
        for j in range(seg):
            t = j / float(seg)
            t2, t3 = t*t, t*t*t
            x = .5*((2*p1[0]) + (-p0[0]+p2[0])*t + (2*p0[0]-5*p1[0]+4*p2[0]-p3[0])*t2
                    + (-p0[0]+3*p1[0]-3*p2[0]+p3[0])*t3)
            y = .5*((2*p1[1]) + (-p0[1]+p2[1])*t + (2*p0[1]-5*p1[1]+4*p2[1]-p3[1])*t2
                    + (-p0[1]+3*p1[1]-3*p2[1]+p3[1])*t3)
            out.append((x, y))
    out.append(pts[-1])
    return out


def _tri(i, p):
    """三角波（尖峰毛边的形状函数）。"""
    ph = (i % p) / float(p)
    return 1.0 - abs(ph * 2 - 1.0)


# 蓬松尾中心线（参考图 ref-grid：从臀后向右上方挑起的一片粗羽毛）+ 各站半宽
PLUME_CTR = [(432, 500), (502, 484), (556, 450), (578, 402), (568, 352), (550, 320)]
PLUME_HW = [24, 42, 50, 50, 40, 22]


def plume_tail(p, col, light=None):
    """参考图同款蓬松尾：厚羽状 + 外缘锯齿毛边 + 浅色尾尖（整块画在身体后面）。

    别再回到两种旧画法：细弧线一笔画（用户：像猫尾）；弯月+叠小圆（圆凸进凹处像爪子）。"""
    pts = _catmull_pts(PLUME_CTR, 10)
    n = len(pts)

    def halfw(t):
        x = t * (len(PLUME_HW) - 1)
        i = min(int(x), len(PLUME_HW) - 2)
        f = x - i
        return PLUME_HW[i] * (1 - f) + PLUME_HW[i + 1] * f

    amp_out, amp_in, period = 6.5, 4.0, 4
    outer, inner = [], []
    for i, (x, y) in enumerate(pts):
        a = pts[max(0, i - 1)]; b = pts[min(n - 1, i + 1)]
        dx, dy = b[0] - a[0], b[1] - a[1]
        ln = math.hypot(dx, dy) or 1.0
        nx, ny = -dy / ln, dx / ln          # 行进方向右侧 = 背离身体的外侧
        w = halfw(i / float(n - 1))
        wo = w + amp_out * _tri(i, period)
        wi = max(6.0, w - amp_in * _tri(i + period // 2, period))
        outer.append((x + nx * wo, y + ny * wo))
        inner.append((x - nx * wi, y - ny * wi))
    tip, a = pts[-1], pts[-2]
    dx, dy = tip[0] - a[0], tip[1] - a[1]
    ln = math.hypot(dx, dy) or 1.0
    tx, ty = dx / ln, dy / ln
    nx, ny = -ty, tx
    wt = halfw(1.0)
    cap = []
    for j in range(1, 6):
        ang = math.pi * j / 6.0
        cap.append((tip[0] + nx * wt * math.cos(ang) + tx * wt * math.sin(ang),
                    tip[1] + ny * wt * math.cos(ang) + ty * wt * math.sin(ang)))
    seq = outer + cap + inner[::-1]
    d = 'M ' + ' L '.join(f'{x:.1f} {y:.1f}' for x, y in seq) + ' Z'
    out = [f'          <path id="{p}-tail" fill="{col}" d="{d}"/>']
    if light:
        # 尾尖浅色：直接用尾巴自己的轮廓做 clip，交界线跟着毛边走
        out.append(f'          <clipPath id="{p}-tailClip"><path d="{d}"/></clipPath>')
        out.append(f'          <path d="M 400 288 H 680 V 414 H 400 Z" fill="{light}" '
                   f'opacity=".92" clip-path="url(#{p}-tailClip)"/>')
    return out


def base_stage(cfg):
    """公共骨架，返回 lines。breed 特有部分由 cfg 的回调注入。"""
    p = cfg['id']
    pal = cfg['pal']
    # 头组放大上下文：耳朵回调读取这组值，把「最终视觉参数」反解回组内坐标
    _EAR_CTX['hy'] = float(cfg['hy'])
    _EAR_CTX['k'] = HEAD_K
    bpath = cfg.get('body', DOG_BODY_D)
    head_d = cfg.get('head_d') or head_path(340, cfg['hy'], cfg['rx'], cfg['ry'])
    clip = (f'      <clipPath id="{p}-bodyClip"><path d="{bpath}"/></clipPath>\n'
            f'      <clipPath id="{p}-headClip"><path d="{head_d}"/></clipPath>')
    defs = [clip] + fade_defs(p, pal['arm'], pal.get('base2', pal['edge']), y0=cfg.get('fade0', 402), y1=cfg.get('fade1', 442),
                              e0=cfg.get('edge0', 458), e1=cfg.get('edge1', 498))
    defs += cfg.get('defs', [])
    out = stage_open(p, cfg['note'], defs=defs, root_extra=cfg.get('root_extra', ''),
                     stretch=DOG_STRETCH, outline=cfg.get('outline'))

    # 尾巴（ breed 提供 tbuilder）
    out.append(f'        <g id="{p}-tailg">')
    out.extend(cfg['tail'](p, pal))
    out.append('        </g>')

    out.append(f'        <g id="{p}-bodyg">')
    out.extend(cfg.get('fluff', lambda p, pal: [])(p, pal))
    out.extend(back_paws(p, pal, cfg.get('hind_dx', 0)))
    out.append(f'          <path id="{p}-body" fill="{pal["base"]}" d="{bpath}"/>')
    if cfg.get('shade'):
        out.append(cfg['shade'](p, pal))
    out.extend(chest(p, pal, cfg.get('chest_d')))
    out.extend(hind_legs(p, pal, cfg.get('hind_op', '.4')))
    if cfg.get('body_marks'):
        out.extend(cfg['body_marks'](p, pal))
    out.append('        </g>')

    out.extend(arms_block(p, pal, cfg.get('sh', {'L': (274, 414), 'R': (406, 414)}),
                          cfg.get('rest', {'L': (284, 552), 'R': (396, 552)}),
                          cfg.get('leg_w', 30), cfg.get('pad', 4.5),
                          cfg.get('paw_rx', 24), cfg.get('paw_ry', 16),
                          toe_marks=cfg.get('toe_marks'), edge_op='0'))

    # 整个头按参考图放大：组内坐标不动，视觉上以 (340, hy) 为中心放大 HEAD_K 倍
    out.append(f'        <g id="{p}-head" transform="translate(340 {cfg["hy"]}) scale({HEAD_K}) '
               f'translate(-340 -{cfg["hy"]})">')
    if not cfg.get('ears_after') and not cfg.get('ears_last'):
        out.extend(cfg['ears'](p, pal))
    out.append(f'          <path id="{p}-head-shape" fill="{pal["base"]}" d="{head_d}"/>')
    if cfg.get('ears_after'):
        out.extend(cfg['ears'](p, pal))
    if cfg.get('face_marks'):
        out.extend(cfg['face_marks'](p, pal))
    if cfg.get('ears_last'):
        out.extend(cfg['ears'](p, pal))
    if cfg.get('muzzle_fn'):
        out.extend(cfg['muzzle_fn'](p, pal))
    else:
        out.extend(muzzle(p, pal, cfg.get('my', 246), cfg.get('mrx', 46), cfg.get('mry', 34),
                          cfg.get('nose_w', 22), cfg.get('tongue', False), cfg.get('smile', False)))
    out.extend(eyes(p, pal, cfg.get('ey', 200), cfg.get('ex', 288),
                    cfg.get('erx', 19), cfg.get('ery', 16),
                    cfg.get('prx', 9), cfg.get('pry', 12),
                    brow=cfg.get('brow', False),
                    pupil_dx=cfg.get('pupil_dx', 0.0), pupil_dy=cfg.get('pupil_dy', 0.0)))
    if cfg.get('whiskers', True):
        out.extend(whiskers(p, pal, cfg.get('wy', 250)))
    out.append('        </g>')
    out.extend(stage_close(p, stretch=DOG_STRETCH))
    return out


# ======================= 十只狗 =======================
def head_path_dog(cx, cy, rx, ry, jaw=0.62, cheek=1.0, chin=1.02):
    """狗头轮廓（v0.6.1）：上半是圆颅，两侧颊部外鼓，下颌宽而平——不是猫的尖下巴。
    jaw = 下颌宽 / 头宽（0.55~0.72）；cheek = 颊部外鼓系数。"""
    right = [
        (cx, cy - ry),
        (cx + rx*.42, cy - ry*1.00),
        (cx + rx*.80, cy - ry*.80),
        (cx + rx*.98, cy - ry*.34),
        (cx + rx*cheek, cy + ry*.10),
        (cx + rx*cheek*.97, cy + ry*.52),
        (cx + rx*jaw*1.14, cy + ry*.84),
        (cx + rx*jaw, cy + ry*chin),
        (cx + rx*jaw*.48, cy + ry*(chin+.03)),
        (cx + rx*.14, cy + ry*(chin+.04)),
    ]
    left = [(2*cx - x, y) for (x, y) in reversed(right[1:])]
    pts = right + left
    return catmull(pts)


def muzzle_dog(p, pal, cy=252, rx=46, ry=38, nose_w=20, tongue=False, smile=False, jaw=0.0):
    """狗的口鼻（v0.6.1）：圆角方形吻部 + 前突鼻头 + 宽嘴线。
    猫版 muzzle 是一个扁椭圆贴片，正面看只是「白嘴套」；狗的吻要占脸的下三分之一，
    鼻头压在吻端、嘴线横贯，中间再留一条鼻梁高光。"""
    out = []
    # 吻部投影：比吻大一圈的浅阴影，让吻在脸上「凸出来」而不是一块平贴的白斑
    out.append(f'          <ellipse cx="340" cy="{cy+ry*.10:.0f}" rx="{rx*1.10:.0f}" '
               f'ry="{ry*1.06:.0f}" fill="{pal["toe"]}" opacity=".10"/>')
    out.append(f'          <path d="M {340-rx} {cy-ry*.55} '
               f'C {340-rx} {cy-ry*.95} {340-rx*.60} {cy-ry*1.0} 340 {cy-ry*1.0} '
               f'C {340+rx*.60} {cy-ry*1.0} {340+rx} {cy-ry*.95} {340+rx} {cy-ry*.55} '
               f'C {340+rx} {cy+ry*.55} {340+rx*.56} {cy+ry*1.02} 340 {cy+ry*1.02} '
               f'C {340-rx*.56} {cy+ry*1.02} {340-rx} {cy+ry*.55} {340-rx} {cy-ry*.55} Z" '
               f'fill="{pal["muzzle"]}"/>')
    # 鼻梁高光：吻部中间更亮的一条，制造前突
    out.append(f'          <ellipse cx="340" cy="{cy-ry*.34:.0f}" rx="{rx*.30:.0f}" '
               f'ry="{ry*.30:.0f}" fill="#ffffff" opacity=".35"/>')
    # 鼻头（狗鼻头比猫的大、略下垂，带高光）
    nw = nose_w
    out.append(f'          <path d="M {340-nw*.62:.0f} {cy-ry*.10:.1f} '
               f'Q 340 {cy-ry*.34:.1f} {340+nw*.62:.0f} {cy-ry*.10:.1f} '
               f'Q {340+nw*.70:.0f} {cy+ry*.10:.1f} 340 {cy+ry*.16:.1f} '
               f'Q {340-nw*.70:.0f} {cy+ry*.10:.1f} {340-nw*.62:.0f} {cy-ry*.10:.1f} Z" '
               f'fill="{pal["nose"]}"/>')
    out.append(f'          <ellipse cx="{340-nw*.16:.0f}" cy="{cy-ry*.06:.1f}" rx="{nw*.16:.0f}" '
               f'ry="{nw*.09:.0f}" fill="#ffffff" opacity=".5"/>')
    # 人中 + 嘴线：狗是宽 W 形，不是猫的两颗小八字
    my = cy + ry*.18
    if smile:
        out.append(f'          <path d="M 340 {my:.0f} L 340 {my+ry*.12:.0f} '
                   f'M 340 {my+ry*.12:.0f} Q {340-rx*.42:.0f} {my+ry*.20:.0f} {340-rx*.80:.0f} {my-ry*.06:.0f} '
                   f'M 340 {my+ry*.12:.0f} Q {340+rx*.42:.0f} {my+ry*.20:.0f} {340+rx*.80:.0f} {my-ry*.06:.0f}" '
                   f'stroke="{pal["toe"]}" stroke-width="2.8" fill="none" stroke-linecap="round" opacity=".8"/>')
    else:
        out.append(f'          <path d="M 340 {my:.0f} L 340 {my+ry*.12:.0f} '
                   f'M 340 {my+ry*.12:.0f} Q {340-rx*.40:.0f} {my+ry*.18:.0f} {340-rx*.76:.0f} {my-ry*.04:.0f} '
                   f'M 340 {my+ry*.12:.0f} Q {340+rx*.40:.0f} {my+ry*.18:.0f} {340+rx*.76:.0f} {my-ry*.04:.0f}" '
                   f'stroke="{pal["toe"]}" stroke-width="2.4" fill="none" stroke-linecap="round" opacity=".85"/>')
    if tongue:
        out.append(f'          <g id="{p}-tongue" transform="translate(340 {my+ry*.24:.0f}) scale(1 .35)" opacity="0">')
        out.append('            <path d="M -10 0 C -12 12 -10 28 0 28 C 10 28 12 12 10 0 Z" fill="#e8889b"/>')
        out.append('            <path d="M 0 6 L 0 21" stroke="#d9738a" stroke-width="1.4" '
                   'stroke-linecap="round" opacity=".6"/>')
        out.append('          </g>')
    return out


def curl_tail(p, col, light=None, w=28):
    """卷尾（柴犬）：贴着右侧向上卷成一圈奶油卷。
    照片里的赤柴坐姿就是这种「向右上盘一圈」的尾，不是羽状尾。"""
    d = ('M 452 490 C 512 486 560 462 572 418 '
         'C 582 380 558 346 522 342 '
         'C 490 339 470 364 478 392 '
         'C 484 414 508 420 524 406')
    out = [f'          <path id="{p}-tail" d="{d}" fill="none" stroke="{col}" '
           f'stroke-width="{w}" stroke-linecap="round"/>']
    if light:
        out.append(f'          <path d="M 524 342 C 498 340 482 356 478 376" fill="none" '
                   f'stroke="{light}" stroke-width="{w*.45:.0f}" stroke-linecap="round" opacity=".9"/>')
    return out


def scallop_tail(p, col, ctr, hws, n=4, amp=5.0, amp_in=2.0):
    """短团尾（v0.6.1g 柴犬）：粗带 + 外缘余弦凸起 = 一串半圆毛瓣，末端是圆头。
    与 curl_tail 的区别：不再是一笔细弧（用户：像猴子），长度收到原来一半。
    与 plume_tail 的区别：凸起是半圆拱不是三角尖，整体短而卷。

    ctr 是中心线控制点，hws 是沿线各站半宽；沿弧长重采样后再算凸起，凸瓣才均匀。"""
    pts = _catmull_pts(ctr, 16)
    seg = [0.0]
    for i in range(1, len(pts)):
        seg.append(seg[-1] + math.dist(pts[i-1], pts[i]))
    total = seg[-1] or 1.0
    N = 140
    dense = []
    for k in range(N + 1):
        s = total * k / N
        j = 1
        while j < len(seg) - 1 and seg[j] < s:
            j += 1
        a, b = seg[j-1], seg[j]
        f = 0.0 if b == a else (s - a) / (b - a)
        dense.append((pts[j-1][0] + (pts[j][0]-pts[j-1][0])*f,
                      pts[j-1][1] + (pts[j][1]-pts[j-1][1])*f))

    def hw_of(t):
        x = t * (len(hws) - 1)
        i = min(int(x), len(hws) - 2)
        f = x - i
        return hws[i]*(1-f) + hws[i+1]*f

    outer, inner = [], []
    for k, (x, y) in enumerate(dense):
        t = k / float(len(dense) - 1)
        a = dense[max(0, k-1)]
        b = dense[min(len(dense)-1, k+1)]
        dx, dy = b[0]-a[0], b[1]-a[1]
        ln = math.hypot(dx, dy) or 1.0
        nx, ny = -dy/ln, dx/ln
        ph = 2*math.pi*n*t
        w = hw_of(t)
        wo = w + amp * (0.5 + 0.5*math.cos(ph))
        wi = max(4.0, w - amp_in * (0.5 + 0.5*math.cos(ph + math.pi)))
        outer.append((x + nx*wo, y + ny*wo))
        inner.append((x - nx*wi, y - ny*wi))
    tip, prev = dense[-1], dense[-2]
    dx, dy = tip[0]-prev[0], tip[1]-prev[1]
    ln = math.hypot(dx, dy) or 1.0
    tx, ty = dx/ln, dy/ln
    nx, ny = -ty, tx
    wt = hw_of(1.0)
    cap = [(tip[0] + nx*wt*math.cos(math.pi*j/7.0) + tx*wt*math.sin(math.pi*j/7.0),
            tip[1] + ny*wt*math.cos(math.pi*j/7.0) + ty*wt*math.sin(math.pi*j/7.0))
           for j in range(1, 7)]
    seq = outer + cap + inner[::-1]
    return [f'          <path id="{p}-tail" fill="{col}" '
            f'd="M ' + ' L '.join(f'{x:.1f} {y:.1f}' for x, y in seq) + ' Z"/>']


def fluff_ball(p, col, cx, cy, r, n=9, amp=4.0, ring=None):
    """球状毛茸尾（v0.6.1g 贵宾 / 比熊）：一颗棉球，边缘余弦凸起做毛瓣。
    比熊是白狗，`ring` 先垫一颗稍大的同形球当描边（白球贴白底没有这层就糊掉）。"""
    def ball(rr, wob):
        M = 120
        pts = []
        for k in range(M):
            a = 2*math.pi*k/M
            rad = rr + wob*(0.5 + 0.5*math.cos(n*a))
            pts.append((cx + math.cos(a)*rad, cy + math.sin(a)*rad*0.98))
        return 'M ' + ' L '.join(f'{x:.1f} {y:.1f}' for x, y in pts) + ' Z'
    out = []
    if ring:
        out.append(f'          <path d="{ball(r + 4.5, amp)}" fill="{ring}"/>')
    out.append(f'          <path id="{p}-tail" d="{ball(r, amp)}" fill="{col}"/>')
    return out


def shiba():
    pal = dict(base='#d98a3c', base2='#b96f2b', belly='#fbf1e0', arm='#d78a3d',
               edge='#efc08b', paw='#fbf1e0', toe='#5d4130', eye='#3c2517',
               inner='#e7b09c', muzzle='#fbf1e0', nose='#332c26', whisker='#a58b72')
    def face(p, c):
        # 照片：白毛从眼下包住两腮到下颌，鼻梁两侧也是白的；额头保持赤色。
        # 边界顺着颊部轮廓走，不留直角方块。
        return [f'          <g clip-path="url(#{p}-headClip)" fill="{c["belly"]}">',
                '            <path d="M 340 216 C 384 216 412 244 418 278 '
                'C 422 306 398 328 340 330 C 282 328 258 306 262 278 '
                'C 268 244 296 216 340 216 Z"/>',
                '          </g>']
    return dict(id='shiba', note='柴犬（赤柴）：短宽三角立耳、浅色豆豆眉、白脸白胸、卷尾',
                pal=pal, hy=196, rx=98, ry=92, jaw=.72,
                ey=196, ex=292, erx=15, ery=17, prx=10, pry=9,
                head_d=head_path_dog(340, 196, 98, 92, jaw=.72, cheek=1.02),
                muzzle_fn=lambda p, c: muzzle_dog(p, c, cy=258, rx=46, ry=36, nose_w=24,
                                                 tongue=False, smile=True),
                brow=dict(fill='#f7e2c4', dx=9, dy=7, rx=12, ry=8.5),
                whiskers=False,
                # v0.6.1g：用户说旧卷尾「像猴子」—— 带状路径怎么调都像手臂，
                # 改成一团贴臀的毛球卷：外缘 5 个半圆毛瓣，卷芯用奶油色月牙点一下。
                tail=lambda p, c: fluff_ball(p, c['base'], 500, 418, 52, n=8, amp=8.0)
                + [f'          <path d="M 474 424 C 476 398 508 390 519 412 C 529 432 512 452 492 446" '
                   f'fill="none" stroke="{c["belly"]}" stroke-width="5" stroke-linecap="round" opacity=".38"/>'],
                ears=lambda p, c: ears_triangle(p, c, h=118, w=84, spread=146, root_y=172, tilt=16),
                face_marks=face, body=reshape_path(DOG_BODY_D, 340, 500, .96, .96),
                leg_w=32, paw_rx=24, paw_ry=16)


def husky():
    pal = dict(base='#e9eaea', base2='#8d969c', belly='#ffffff', arm='#e6e8e8',
               edge='#c2c8cc', paw='#ffffff', toe='#3a4046', eye='#6fbcdf',
               inner='#d8b5b7', muzzle='#ffffff', nose='#24282b', whisker='#b9c0c3')
    def tail(p, c):
        return [f'          <path id="{p}-tail" d="M 450 494 C 520 506 570 476 566 420 '
                f'C 562 380 534 362 512 376" fill="none" stroke="{c["base2"]}" '
                'stroke-width="32" stroke-linecap="round"/>',
                f'          <path id="{p}-tail" d="M 450 494 C 520 506 570 476 566 420 '
                f'C 562 380 534 362 512 376" fill="none" stroke="{c["base"]}" '
                'stroke-width="22" stroke-linecap="round"/>']
    def shade(p, c):
        return (f'          <rect x="190" y="250" width="300" height="300" fill="{c["base2"]}" '
                f'opacity=".18" clip-path="url(#{p}-bodyClip)"/>')
    def face(p, c):
        # 照片：灰帽压在额顶与两侧，正中一道白条从额心直下到鼻梁；眼周到嘴全白。
        return [f'          <g clip-path="url(#{p}-headClip)">',
                f'            <path fill="{c["base2"]}" d="M 192 206 C 206 142 258 96 340 96 '
                f'C 422 96 474 142 488 206 C 452 176 400 164 340 164 '
                f'C 280 164 228 176 192 206 Z"/>',
                f'            <path fill="{c["belly"]}" d="M 331 96 C 335 92 345 92 349 96 '
                f'C 347 130 344 154 340 168 C 336 154 333 130 331 96 Z"/>',
                '          </g>']
    def body_marks(p, c):
        return [f'          <g clip-path="url(#{p}-bodyClip)" fill="{c["base2"]}" opacity=".85">',
                '            <path d="M 340 262 C 424 262 486 300 496 372 '
                'C 502 424 486 480 470 516 L 210 516 C 194 480 178 424 184 372 '
                'C 194 300 256 262 340 262 Z"/>',
                f'            <g fill="{c["belly"]}">',
                '              <path d="M 340 264 C 392 264 418 306 418 366 '
                'C 418 424 410 480 396 518 L 284 518 C 270 480 262 424 262 366 '
                'C 262 306 288 264 340 264 Z"/>',
                '            </g>',
                '          </g>']
    return dict(id='husky', note='哈士奇：灰白双色、冰蓝眼、灰帽白条面具、尖立耳',
                pal=pal, hy=194, rx=102, ry=94, jaw=.70,
                ey=196, ex=292, erx=20, ery=18, prx=8, pry=9,
                head_d=head_path_dog(340, 194, 102, 94, jaw=.70, cheek=1.02),
                pupil_dx=4, pupil_dy=3,
                muzzle_fn=lambda p, c: muzzle_dog(p, c, cy=256, rx=48, ry=36, nose_w=26,
                                                 tongue=False, smile=False),
                whiskers=False,
                tail=lambda p, c: plume_tail(p, c['base'], c.get('belly')),
                ears=lambda p, c: ears_triangle(p, c, h=118, w=88, spread=152, root_y=128, tilt=14),
                face_marks=face, shade=shade, body_marks=body_marks,
                body=reshape_path(DOG_BODY_D, 340, 500, 1.04, 1.0), leg_w=32)


def golden():
    pal = dict(base='#d99a4f', base2='#ac7433', belly='#f2d9b0', arm='#d89951',
               edge='#f0c795', paw='#e8bd85', toe='#89562c', eye='#5b3c22',
               inner='#8f5a2b', muzzle='#f0d9b4', nose='#3b2c22', whisker='#b48f66')
    def tail(p, c):
        return [f'          <path id="{p}-tail" d="M 452 494 C 520 508 566 474 562 420 '
                f'C 558 386 536 368 514 378" fill="none" stroke="{c["base"]}" '
                'stroke-width="28" stroke-linecap="round"/>']
    def fluff(p, c):
        return [f'          <g fill="{c["base"]}" opacity=".45">'] + [
            f'            <ellipse cx="{x}" cy="{y}" rx="16" ry="24"/>'
            for x, y in ((214, 370), (206, 424), (220, 480), (466, 370), (474, 424), (460, 480))
        ] + ['          </g>']
    return dict(id='golden', note='金毛：暖金色长毛、长垂耳、长吻微笑吐舌（不画脖子上的牌子）',
                pal=pal, hy=196, rx=104, ry=94, jaw=.66,
                ey=200, ex=290, erx=17, ery=15, prx=9, pry=11,
                head_d=head_path_dog(340, 196, 104, 94, jaw=.66, cheek=1.05),
                muzzle_fn=lambda p, c: muzzle_dog(p, c, cy=260, rx=50, ry=44, nose_w=26,
                                                 tongue=True, smile=True),
                whiskers=False,
                tail=lambda p, c: plume_tail(p, c['base'], c['belly']),
                ears=ears_flop_golden, ears_after=True, fluff=fluff, body=reshape_path(DOG_BODY_D, 340, 500, 1.06, 1.0), leg_w=34)


def samoyed():
    pal = dict(base='#fbfaf6', base2='#e9e6de', belly='#ffffff', arm='#faf9f5',
               edge='#cdc6b8', paw='#ffffff', pawEdge='#c8c1b3', legEdge='#d9d3c6', toe='#8f8578', eye='#332c26',
               inner='#e8cfca', muzzle='#ffffff', nose='#2c2724', whisker='#d6cdc0')
    def tail(p, c):
        return [f'          <path d="M 450 486 C 524 496 572 458 566 404 C 562 368 538 350 516 360" '
                f'fill="none" stroke="{c["base2"]}" stroke-width="30" stroke-linecap="round"/>',
                f'          <path id="{p}-tail" d="M 450 486 C 524 496 572 458 566 404 '
                f'C 562 368 538 350 516 360" fill="none" stroke="{c["base"]}" '
                'stroke-width="27" stroke-linecap="round"/>']
    def fluff(p, c):
        return [f'          <g fill="{c["base"]}" opacity=".55">'] + [
            f'            <ellipse cx="{x}" cy="{y}" rx="{r}" ry="{r*1.3:.0f}"/>'
            for x, y, r in ((210, 372, 20), (202, 424, 22), (216, 482, 20),
                            (470, 372, 20), (478, 424, 22), (464, 482, 20))
        ] + ['          </g>']
    def head_fluff(p, c):
        # 照片：萨摩耶的毛领是一圈从耳根涌到颊侧的厚毛，不是几颗贴在脸上的圆点。
        return [f'          <g fill="{c["base"]}" opacity=".95">'] + [
            f'            <ellipse cx="{x}" cy="{y}" rx="{r}" ry="{r2}"/>'
            for x, y, r, r2 in ((258, 150, 34, 40), (422, 150, 34, 40),
                                (236, 196, 30, 34), (444, 196, 30, 34),
                                (340, 96, 44, 30), (288, 104, 30, 24), (392, 104, 30, 24))
        ] + ['          </g>']
    return dict(id='samoyed', note='萨摩耶：雪白厚毛领、短三角立耳、短吻笑脸吐舌',
                pal=pal, hy=196, rx=106, ry=94, jaw=.70,
                ey=200, ex=288, erx=16, ery=15, prx=9, pry=10,
                head_d=head_path_dog(340, 196, 106, 94, jaw=.70, cheek=1.04),
                muzzle_fn=lambda p, c: muzzle_dog(p, c, cy=256, rx=46, ry=38, nose_w=25,
                                                 tongue=True, smile=True),
                tail=lambda p, c: plume_tail(p, c['base'], c.get('belly')),
                ears=lambda p, c: ears_triangle(p, c, h=70, w=82, spread=152, root_y=130, tilt=10),
                ears_last=True, fluff=fluff, face_marks=head_fluff, whiskers=False,
                body=reshape_path(DOG_BODY_D, 340, 500, 1.1, 1.02), leg_w=35,
                outline='#a8a094')


def border_collie():
    pal = dict(base='#2f3438', base2='#1c2023', belly='#f7f5ee', arm='#33383c',
               edge='#5a6268', paw='#f4f1e8', toe='#17191b', eye='#9b6a3e',
               inner='#6b6f73', muzzle='#f7f5ee', nose='#17191b', whisker='#d7d4ca')
    def tail(p, c):
        return [f'          <path id="{p}-tail" d="M 450 492 C 520 504 568 470 566 414 '
                f'C 562 378 538 360 516 370" fill="none" stroke="{c["base"]}" '
                'stroke-width="24" stroke-linecap="round"/>',
                f'          <path d="M 552 392 C 566 380 568 366 562 358" fill="none" '
                f'stroke="{c["belly"]}" stroke-width="10" stroke-linecap="round" opacity=".9"/>']
    def face(p, c):
        # 照片：白色鼻梁条从额心直下到吻，两侧黑；下颌一圈白。
        return [f'          <g clip-path="url(#{p}-headClip)">',
                f'            <path fill="{c["belly"]}" d="M 331 90 C 338 86 344 86 351 90 '
                f'C 356 126 362 172 368 214 C 372 246 358 282 340 288 '
                f'C 322 282 308 246 312 214 C 318 172 324 126 331 90 Z"/>',
                '          </g>']
    def body_marks(p, c):
        return [f'          <g clip-path="url(#{p}-bodyClip)" fill="{c["belly"]}">',
                '            <path d="M 340 268 C 376 268 396 306 396 360 C 396 420 388 482 376 520 '
                'C 368 540 352 546 340 546 C 328 546 312 540 304 520 '
                'C 292 482 284 420 284 360 C 284 306 304 268 340 268 Z"/>',
                '          </g>']
    return dict(id='bordercollie', note='边牧：黑白配色、白鼻梁连白围脖、一立一半折耳、活泼吐舌',
                pal=pal, hy=194, rx=100, ry=93, jaw=.66,
                ey=196, ex=290, erx=17, ery=15, prx=9, pry=11,
                head_d=head_path_dog(340, 194, 100, 93, jaw=.66, cheek=1.03),
                muzzle_fn=lambda p, c: muzzle_dog(p, c, cy=260, rx=44, ry=40, nose_w=25,
                                                 tongue=True, smile=True),
                whiskers=False,
                tail=lambda p, c: plume_tail(p, c['base'], c.get('belly')),
                ears=lambda p, c: ears_semi(p, c, top=52, width=62, spread=132, root_y=166),
                face_marks=face, body_marks=body_marks,
                body=reshape_path(DOG_BODY_D, 340, 500, .98, 1.04), leg_w=30)


def australian():
    pal = dict(base='#9fa3a1', base2='#5d6467', belly='#f7f3ea', arm='#a3a6a4',
               edge='#cfcdc7', paw='#f7f3ea', toe='#4a4038', eye='#b9832f',
               inner='#c99a88', muzzle='#f7f3ea', nose='#2e2b27', whisker='#dcd6c8',
               copper='#c07038', ear='#596065')
    def tail(p, c):
        return [f'          <path id="{p}-tail" d="M 450 492 C 520 506 570 470 566 414 '
                f'C 562 380 536 362 514 374" fill="none" stroke="{c["base"]}" '
                'stroke-width="26" stroke-linecap="round"/>']
    def fluff(p, c):
        return [f'          <g fill="{c["base"]}" opacity=".4">'] + [
            f'            <ellipse cx="{x}" cy="{y}" rx="{r}" ry="{r*1.2:.0f}"/>'
            for x, y, r in ((212, 372, 18), (204, 428, 20), (218, 484, 18),
                            (468, 372, 18), (476, 428, 20), (462, 484, 18))
        ] + ['          </g>']
    def body_marks(p, c):
        import random
        rnd = random.Random(9021)
        out = [f'          <g clip-path="url(#{p}-bodyClip)">',
               f'            <path fill="{c["base2"]}" opacity=".55" d="M 200 300 C 250 276 300 288 340 300 '
               f'C 380 288 430 276 480 300 L 480 360 C 430 340 380 352 340 364 '
               f'C 300 352 250 340 200 360 Z"/>',
               f'            <ellipse cx="252" cy="440" rx="44" ry="30" fill="{c["belly"]}" opacity=".8"/>',
               f'            <ellipse cx="428" cy="440" rx="44" ry="30" fill="{c["belly"]}" opacity=".8"/>',
               f'            <g fill="{c["base2"]}" opacity=".5">']
        for _ in range(34):
            x = rnd.uniform(212, 468); y = rnd.uniform(310, 520)
            if abs(x-340) < 40 and 340 < y < 520:
                continue
            out.append(f'              <ellipse cx="{x:.0f}" cy="{y:.0f}" rx="{rnd.uniform(3,8):.0f}" '
                       f'ry="{rnd.uniform(2,5):.0f}"/>')
        out.append('            </g>')
        out.append('          </g>')
        return out
    def face(p, c):
        # 照片：灰底脸 + 两腮橙黄斑（不是整块头顶）+ 中央白鼻梁；耳朵也是橙黄的。
        # v0.6.1c：橙斑缩到脸颊外侧一小块（原 rx28/ry56@cy222 与深灰耳并置读作四只耳朵）。
        return [f'          <g clip-path="url(#{p}-headClip)">',
                f'            <g fill="{c["copper"]}" opacity=".8">',
                '              <ellipse cx="252" cy="256" rx="14" ry="19"/>',
                '              <ellipse cx="428" cy="256" rx="14" ry="19"/>',
                '            </g>',
                f'            <path fill="{c["belly"]}" d="M 330 88 C 338 84 344 84 352 88 '
                f'C 357 126 363 172 369 214 C 373 246 358 282 340 288 '
                f'C 322 282 307 246 311 214 C 317 172 323 126 330 88 Z"/>',
                f'            <path fill="{c["base2"]}" opacity=".35" d="M 240 118 '
                f'C 278 100 402 100 440 118 C 408 106 370 102 340 102 '
                f'C 310 102 272 106 240 118 Z"/>',
                '          </g>']
    return dict(id='australian', note='澳牧：陨石灰底橙黄斑、白鼻梁白胸、琥珀眼、半垂耳',
                pal=pal, hy=196, rx=104, ry=94, jaw=.70,
                ey=198, ex=290, erx=17, ery=15, prx=9, pry=11,
                head_d=head_path_dog(340, 196, 104, 94, jaw=.70, cheek=1.04),
                muzzle_fn=lambda p, c: muzzle_dog(p, c, cy=258, rx=44, ry=38, nose_w=25,
                                                 tongue=False, smile=False),
                whiskers=False,
                tail=lambda p, c: plume_tail(p, c['base'], c.get('belly')),
                ears=lambda p, c: ears_flop(p, c, top=100, width=78, spread=138, root_y=178, out_y=262),
                ears_after=True, fluff=fluff, face_marks=face, body_marks=body_marks,
                body=reshape_path(DOG_BODY_D, 340, 500, 1.04, 1.02), leg_w=34)


def german():
    pal = dict(base='#c08a4a', base2='#3a322c', belly='#e3c69a', arm='#c08a4a',
               edge='#8a7358', paw='#d8b98c', toe='#332b24', eye='#a8712f',
               inner='#a87258', muzzle='#c9a273', nose='#211c18', whisker='#a89070')
    def tail(p, c):
        return [f'          <path id="{p}-tail" d="M 452 494 C 518 508 566 474 562 424 '
                f'C 558 392 536 376 516 386" fill="none" stroke="{c["base2"]}" '
                'stroke-width="22" stroke-linecap="round"/>']
    def face(p, c):
        # 照片：黑面罩＝额顶一条横带 + 两眼周围的黑圈 + 中间一段黑鼻梁，
        # 眉上是浅褐色豆点，两腮保持褐色；不是整颗头套一个黑头套。
        return [f'          <g clip-path="url(#{p}-headClip)">',
                f'            <path fill="{c["base2"]}" d="M 340 94 C 386 94 414 116 424 152 '
                f'C 400 136 372 130 340 130 C 308 130 280 136 256 152 '
                f'C 266 116 294 94 340 94 Z"/>',
                f'            <g fill="{c["base2"]}" opacity=".96">',
                '              <ellipse cx="292" cy="196" rx="30" ry="25"/>',
                '              <ellipse cx="388" cy="196" rx="30" ry="25"/>',
                '              <path d="M 318 158 C 330 152 350 152 362 158 L 372 226 '
                'C 356 240 324 240 308 226 Z"/>',
                '            </g>',
                '          </g>']
    def body_marks(p, c):
        # 黑褐背：一整块从肩到腰的黑马鞍，只在体侧铺开；胸口白毛留空，
        # 不画成几道横带（横带会看成浣熊/斑马）。
        return [f'          <g clip-path="url(#{p}-bodyClip)" fill="{c["base2"]}">',
                f'            <path d="M 340 264 C 404 264 452 292 470 340 '
                f'C 482 392 480 448 466 486 C 448 470 420 462 392 470 '
                f'C 372 476 356 478 340 478 C 324 478 308 476 288 470 '
                f'C 260 462 232 470 214 486 C 200 448 198 392 210 340 '
                f'C 228 292 276 264 340 264 Z" opacity=".92"/>',
                '          </g>',
                f'          <path d="M 340 268 C 376 268 396 306 396 360 C 396 420 388 482 376 520 '
                f'C 368 540 352 546 340 546 C 328 546 312 540 304 520 '
                f'C 292 482 284 420 284 360 C 284 306 304 268 340 268 Z" '
                f'fill="{c["belly"]}" opacity=".96"/>']
    return dict(id='germanshepherd', note='德牧：高立耳、长吻、黑面罩延到鼻梁、黑褐马鞍背',
                pal=pal, hy=192, rx=96, ry=94, jaw=.66,
                ey=196, ex=292, erx=16, ery=14, prx=8, pry=11,
                head_d=head_path_dog(340, 192, 96, 94, jaw=.66, cheek=1.0),
                muzzle_fn=lambda p, c: muzzle_dog(p, c, cy=266, rx=42, ry=46, nose_w=28,
                                                 tongue=False, smile=False),
                whiskers=False,
                tail=lambda p, c: plume_tail(p, c['base'], c.get('belly')),
                ears=lambda p, c: ears_triangle(p, c, h=126, w=70, spread=140, root_y=126, tilt=6),
                brow=dict(fill='#e6c08a', dx=4, dy=-2, rx=13, ry=7, op='.9'),
                face_marks=face, body_marks=body_marks,
                body=reshape_path(DOG_BODY_D, 340, 500, 1.0, 1.1), leg_w=32)


def rural():
    pal = dict(base='#d9a866', base2='#b98545', belly='#f5ead5', arm='#d7a569',
               edge='#efd3aa', paw='#f5ead5', toe='#6b5136', eye='#5a4128',
               inner='#dba692', muzzle='#f0e2c8', nose='#2e2823', whisker='#b39f82')
    def tail(p, c):
        return [f'          <path id="{p}-tail" d="M 450 494 C 520 504 568 472 566 420 '
                f'C 562 386 540 370 518 380" fill="none" stroke="{c["base"]}" '
                'stroke-width="22" stroke-linecap="round"/>']
    def face(p, c):
        # 照片：大黄狗，脸宽、腮部略带浅色，嘴边一圈浅毛包住下唇。
        return [f'          <g clip-path="url(#{p}-headClip)" fill="{c["belly"]}" opacity=".85">',
                '            <path d="M 340 226 C 372 226 392 248 396 274 '
                'C 400 300 380 316 340 318 C 300 316 280 300 284 274 '
                'C 288 248 308 226 340 226 Z"/>',
                '          </g>']
    return dict(id='rural', note='中华田园犬（土狗）：大黄狗、宽脸、短三角竖耳、张嘴大笑',
                pal=pal, hy=196, rx=104, ry=92, jaw=.74,
                ey=198, ex=290, erx=17, ery=15, prx=9, pry=11,
                head_d=head_path_dog(340, 196, 104, 92, jaw=.74, cheek=1.05),
                muzzle_fn=lambda p, c: muzzle_dog(p, c, cy=260, rx=48, ry=38, nose_w=26,
                                                 tongue=True, smile=True),
                whiskers=False,
                tail=lambda p, c: plume_tail(p, c['base'], c.get('belly')),
                ears=lambda p, c: ears_triangle(p, c, h=90, w=84, spread=158, root_y=132, tilt=12),
                face_marks=face, body=reshape_path(DOG_BODY_D, 340, 500, 1.0, 1.0), leg_w=32)


def poodle():
    pal = dict(base='#d99b5c', base2='#bd7e42', belly='#e9b67c', arm='#d99b5c',
               edge='#f0c99c', paw='#e8b87e', toe='#8b5e35', eye='#3a2a1e',
               inner='#e5b38d', muzzle='#eac294', nose='#33271f', whisker='#c2a27c',
               ear='#c2823f')
    def tail(p, c):
        # v0.6.1g：用户要「球状毛茸茸」——一根弧线不像贵宾，改成一颗带毛瓣的棉球
        return fluff_ball(p, c['base'], 494, 458, 41, n=8, amp=5.5, ring=c['base2'])
    def fluff(p, c):
        import random
        rnd = random.Random(3371)
        out = [f'          <g fill="{c["base"]}" opacity=".6">']
        for _ in range(30):
            x = rnd.uniform(244, 436); y = rnd.uniform(322, 522)
            out.append(f'            <circle cx="{x:.0f}" cy="{y:.0f}" r="{rnd.uniform(10,19):.0f}"/>')
        out.append('          </g>')
        return out
    def face(p, c):
        # 照片：头顶一大团髻（比颅顶还高），脸是短圆的泰迪脸。
        # v0.6.1g：用户要「卷毛更多更蓬松、朝两边扩张」——中心一颗大球 + 左右各三级递减的卷团，
        # 最外两级压到颊侧外沿，顶上再点三颗小卷做起伏。
        out = [f'          <g fill="{c["base"]}">',
               '            <circle cx="340" cy="94" r="46"/>',
               '            <circle cx="340" cy="58" r="24"/>',
               '            <circle cx="308" cy="66" r="20"/>',
               '            <circle cx="372" cy="66" r="20"/>',
               '            <circle cx="292" cy="104" r="36"/>',
               '            <circle cx="388" cy="104" r="36"/>',
               '            <circle cx="258" cy="130" r="28"/>',
               '            <circle cx="422" cy="130" r="28"/>',
               '            <circle cx="232" cy="158" r="20"/>',
               '            <circle cx="448" cy="158" r="20"/>',
               '          </g>']
        return out
    return dict(id='poodle', note='泰迪/贵宾：头顶髻＋厚垂耳＋短圆吻，杏色卷毛（体型偏小）',
                pal=pal, hy=200, rx=97, ry=87, jaw=.70,
                ey=205, ex=290, erx=16, ery=15, prx=8, pry=10,
                head_d=head_path_dog(340, 200, 97, 87, jaw=.70, cheek=1.02),
                muzzle_fn=lambda p, c: muzzle_dog(p, c, cy=261, rx=40, ry=32, nose_w=23,
                                                 tongue=True, smile=True),
                whiskers=False,
                tail=tail, ears=lambda p, c: ears_flop(p, c, top=142, width=84, spread=186, root_y=192, out_y=272),
                ears_after=True, fluff=fluff, face_marks=face,
                body=reshape_path(DOG_BODY_D, 340, 500, .95, .90), leg_w=34, paw_rx=24, paw_ry=16, hind_dx=16)


def bichon():
    pal = dict(base='#fcfbf8', base2='#ece9e2', belly='#ffffff', arm='#fbfaf7',
               edge='#cdc6b8', paw='#ffffff', pawEdge='#c8c1b3', legEdge='#d9d3c6', toe='#8d8376', eye='#2b2622',
               hind='#f4f1ea',
               inner='#e6d2cc', muzzle='#ffffff', nose='#2b2521', whisker='#ddd6c9')
    def tail(p, c):
        # v0.6.1g：同贵宾，改球状毛茸尾；白球先垫一层 base2 当自身轮廓
        return fluff_ball(p, c['base'], 500, 452, 40, n=8, amp=5.5, ring=c['base2'])
    def fluff(p, c):
        import random
        rnd = random.Random(5512)
        out = [f'          <g fill="{c["base"]}" opacity=".7">']
        for _ in range(38):
            x = rnd.uniform(236, 444); y = rnd.uniform(318, 530)
            out.append(f'            <circle cx="{x:.0f}" cy="{y:.0f}" r="{rnd.uniform(11,20):.0f}"/>')
        out.append('          </g>')
        return out
    def face(p, c):
        # 照片：整颗头就是一团白棉球，耳融进头轮廓里，只看得出两团更圆的耳位。
        # v0.6.1b：用户要「棉球头更大更蓬松」——外圈加 12 团起伏当毛边，再压一颗大圆。
        import math
        out = [f'          <g fill="{c["base"]}">']
        for i in range(12):
            a = math.pi*2*i/12
            rr = 27 if i % 2 == 0 else 21
            out.append(f'            <circle cx="{340+math.cos(a)*96:.0f}" '
                       f'cy="{190+math.sin(a)*90:.0f}" r="{rr}"/>')
        out += ['            <circle cx="340" cy="190" r="108"/>',
                '            <circle cx="252" cy="158" r="52"/>',
                '            <circle cx="428" cy="158" r="52"/>',
                '          </g>']
        return out
    return dict(id='bichon', note='比熊犬：整颗头一大团白棉球、短吻、吐舌（体型偏小）',
                pal=pal, hy=196, rx=110, ry=100, jaw=.72,
                ey=206, ex=290, erx=17, ery=16, prx=9, pry=11,
                head_d=head_path_dog(340, 196, 110, 100, jaw=.72, cheek=1.02),
                muzzle_fn=lambda p, c: muzzle_dog(p, c, cy=262, rx=44, ry=34, nose_w=24,
                                                 tongue=True, smile=True),
                whiskers=False,
                tail=tail, ears=lambda p, c: ears_round(p, c, top=132, width=72, spread=152, root_y=186, inner=False),
                ears_last=True, fluff=fluff, face_marks=face,
                body=reshape_path(DOG_BODY_D, 340, 500, 1.06, .90), leg_w=36, paw_rx=25, paw_ry=17, hind_dx=10,
                outline='#a8a094')


BREEDS = [shiba, husky, golden, samoyed, border_collie, australian,
          german, rural, poodle, bichon]


def build():
    lines = [BEGIN]
    for fn in BREEDS:
        lines.extend(base_stage(fn()))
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
        i = s.index(anchor)
        s = s[:i] + block + '\n\n' + s[i:]
    io.open(INDEX, 'w', encoding='utf-8', newline='\n').write(s)
    print('dogs written:', len(block.splitlines()), 'lines')


if __name__ == '__main__':
    sys.exit(main())
