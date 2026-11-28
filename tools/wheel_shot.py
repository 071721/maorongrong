import ctypes, time, sys
from ctypes import wintypes
from PIL import ImageGrab

u = ctypes.windll.user32
try:
    ctypes.windll.shcore.SetProcessDpiAwareness(2)
except Exception:
    u.SetProcessDPIAware()

N = int(sys.argv[1]) if len(sys.argv) > 1 else 3
gap = float(sys.argv[2]) if len(sys.argv) > 2 else 0.09
prefix = sys.argv[3] if len(sys.argv) > 3 else 'wheel'

def win_rect(title='desktop-cat', want_w=None):
    out = []
    @ctypes.WINFUNCTYPE(ctypes.c_bool, wintypes.HWND, wintypes.LPARAM)
    def cb(h, l):
        n = ctypes.create_unicode_buffer(512)
        u.GetWindowTextW(h, n, 512)
        if n.value == title:
            r = wintypes.RECT(); u.GetWindowRect(h, ctypes.byref(r))
            out.append((r.left, r.top, r.right, r.bottom))
        return True
    u.EnumWindows(cb, 0)
    if want_w:
        out = [r for r in out if abs((r[2]-r[0]) - want_w) < 40]
    return out[0] if out else None

d = u.FindWindowW('Progman', None)
if d: u.SetForegroundWindow(d)
time.sleep(0.3)
r = win_rect('desktop-cat')
if not r:
    print('no window'); sys.exit(1)
# 光标先挪到窗口上方，别让鼠标道具乱漂
u.SetCursorPos(r[0] + 380, r[1] - 200)
time.sleep(0.4)
u.mouse_event(0x0800, 0, 0, -120, 0)
for i in range(N):
    ImageGrab.grab(bbox=r, all_screens=True).save(f'{prefix}-{i}.png')
    print('saved', f'{prefix}-{i}.png')
    time.sleep(gap)
