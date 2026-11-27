import ctypes, sys, time
from ctypes import wintypes
from PIL import ImageGrab

try:
    ctypes.windll.shcore.SetProcessDpiAwareness(2)
except Exception:
    ctypes.windll.user32.SetProcessDPIAware()

def find(title_part):
    out = []
    @ctypes.WINFUNCTYPE(ctypes.c_bool, wintypes.HWND, wintypes.LPARAM)
    def cb(h, l):
        n = ctypes.create_unicode_buffer(512)
        ctypes.windll.user32.GetWindowTextW(h, n, 512)
        if title_part in n.value:
            out.append(h)
        return True
    ctypes.windll.user32.EnumWindows(cb, 0)
    return out

part = sys.argv[1] if len(sys.argv) > 1 else 'desktop-cat'
out = sys.argv[2] if len(sys.argv) > 2 else 'shot.png'
hs = find(part)
if not hs:
    print('no window'); sys.exit(1)
h = hs[0]
r = wintypes.RECT()
ctypes.windll.user32.GetWindowRect(h, ctypes.byref(r))
w, hh = r.right - r.left, r.bottom - r.top
img = ImageGrab.grab(bbox=(r.left, r.top, r.right, r.bottom), all_screens=True)
img.save(out)
print('saved', out, img.size, 'at', r.left, r.top, w, hh)
