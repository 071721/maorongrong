import ctypes, time, sys
from ctypes import wintypes
from PIL import ImageGrab

u = ctypes.windll.user32
try:
    ctypes.windll.shcore.SetProcessDpiAwareness(2)
except Exception:
    u.SetProcessDPIAware()

VK = {'q':0x51,'w':0x57,'e':0x45,'r':0x52,'t':0x54,'y':0x59,'u':0x55,'i':0x49,
      'o':0x4F,'p':0x50,'a':0x41,'l':0x4C,'z':0x5A,'m':0x4D}

def win_rect(title='desktop-cat', want_w=None):
    hs = []
    @ctypes.WINFUNCTYPE(ctypes.c_bool, wintypes.HWND, wintypes.LPARAM)
    def cb(h, l):
        n = ctypes.create_unicode_buffer(512)
        u.GetWindowTextW(h, n, 512)
        if n.value == title:
            r = wintypes.RECT(); u.GetWindowRect(h, ctypes.byref(r))
            hs.append((r.left, r.top, r.right, r.bottom))
        return True
    u.EnumWindows(cb, 0)
    if want_w:
        hs = [r for r in hs if abs((r[2]-r[0]) - want_w) < 40]
    return hs[0] if hs else None

def grab(path, rect):
    ImageGrab.grab(bbox=rect, all_screens=True).save(path)
    print('saved', path, rect)

if __name__ == '__main__':
    key = sys.argv[1]
    out = sys.argv[2]
    hold = float(sys.argv[3]) if len(sys.argv) > 3 else 1.6
    # 让桌面拿焦点，别把测试按键打进别的窗口
    d = u.FindWindowW('Progman', None)
    if d: u.SetForegroundWindow(d)
    time.sleep(0.25)
    vk = VK[key]
    u.keybd_event(vk, 0, 0, 0)
    try:
        time.sleep(hold)
        r = win_rect('desktop-cat')
        if r: grab(out, r)
    finally:
        u.keybd_event(vk, 0, 2, 0)
    print('released', key)
