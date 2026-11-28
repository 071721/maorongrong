"""移动真实鼠标后立刻截图：验证爪子在鼠标动的时候会搭到鼠标道具上。
用法: python tools/move_shot.py 检查-鼠标动.png
"""
import ctypes, sys, time
from ctypes import wintypes
from PIL import ImageGrab

u = ctypes.windll.user32
try:
    ctypes.windll.shcore.SetProcessDpiAwareness(2)
except Exception:
    u.SetProcessDPIAware()


def find(title='desktop-cat'):
    out = []

    @ctypes.WINFUNCTYPE(ctypes.c_bool, wintypes.HWND, wintypes.LPARAM)
    def cb(h, l):
        n = ctypes.create_unicode_buffer(512)
        u.GetWindowTextW(h, n, 512)
        if n.value == title:
            r = wintypes.RECT()
            u.GetWindowRect(h, ctypes.byref(r))
            out.append((r.left, r.top, r.right, r.bottom))
        return True

    u.EnumWindows(cb, 0)
    return out


out = sys.argv[1] if len(sys.argv) > 1 else 'move.png'
hs = find()
if not hs:
    print('no window'); sys.exit(1)
# 取最大那个窗口（桌宠本体 380x500 缩放后比设置窗宽小，取宽度接近 570 的）
hs.sort(key=lambda r: (r[2] - r[0]))
box = hs[-1]

# 让真实鼠标在屏幕上小幅晃动
start = wintypes.POINT()
u.GetCursorPos(ctypes.byref(start))
for i in range(8):
    u.SetCursorPos(start.x + (i % 4) * 6, start.y + (i % 3) * 4)
    time.sleep(0.03)

time.sleep(0.5)   # 等爪子挪过去（鼠标"忙"的窗口是 1.5 秒）
img = ImageGrab.grab(bbox=box, all_screens=True)
img.save(out)
print('saved', out, img.size)
