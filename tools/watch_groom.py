import time, ctypes
from ctypes import wintypes
from PIL import ImageGrab

u = ctypes.windll.user32
try: ctypes.windll.shcore.SetProcessDpiAwareness(2)
except Exception: u.SetProcessDPIAware()

def win_rect(title_part):
    res = []
    @ctypes.WINFUNCTYPE(ctypes.c_bool, wintypes.HWND, wintypes.LPARAM)
    def cb(h, l):
        n = ctypes.create_unicode_buffer(512); u.GetWindowTextW(h, n, 512)
        if n.value and u.IsWindowVisible(h) and title_part in n.value:
            r = wintypes.RECT(); u.GetWindowRect(h, ctypes.byref(r))
            res.append((r.left, r.top, r.right, r.bottom))
        return True
    u.EnumWindows(cb, 0)
    return res[0] if res else None

box = win_rect('desktop-cat')
print('window', box, flush=True)

def pink(im):
    n = 0
    for y in range(150, 300):
        for x in range(240, 340):
            r, g, b = im.getpixel((x, y))
            if r > 190 and 100 < g < 180 and 120 < b < 190:
                n += 1
    return n

found = False
for i in range(220):
    im = ImageGrab.grab(bbox=box, all_screens=True).convert('RGB')
    if pink(im) > 150:
        found = True
        print('hit at', i * 0.5, 's', flush=True)
        for j in range(7):
            fr = ImageGrab.grab(bbox=box, all_screens=True)
            fr.save(f'groom-{j}.png')
            time.sleep(0.33)
        break
    time.sleep(0.5)
print('found' if found else 'none', flush=True)
