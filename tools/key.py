import ctypes, time, sys
u = ctypes.windll.user32

def focus_desktop():
    h = u.FindWindowW('Progman', None)
    if h:
        u.SetForegroundWindow(h)

VK = {
    'q': 0x51, 'w': 0x57, 'e': 0x45, 'r': 0x52, 't': 0x54, 'y': 0x59, 'u': 0x55,
    'i': 0x49, 'o': 0x4F, 'p': 0x50, 'a': 0x41, 's': 0x53, 'd': 0x44, 'f': 0x46,
    'g': 0x47, 'h': 0x48, 'j': 0x4A, 'k': 0x4B, 'l': 0x4C, 'z': 0x5A, 'x': 0x58,
    'c': 0x43, 'v': 0x56, 'b': 0x42, 'n': 0x4E, 'm': 0x4D,
    'space': 0x20, 'enter': 0x0D,
}

def down(ch):
    u.keybd_event(VK[ch], 0, 0, 0)

def up(ch):
    u.keybd_event(VK[ch], 0, 2, 0)

if __name__ == '__main__':
    focus_desktop()
    time.sleep(0.2)
    keys = [a for a in sys.argv[1:] if not a.startswith('--')]
    hold = 0.15
    for a in sys.argv[1:]:
        if a.startswith('--hold='):
            hold = float(a.split('=')[1])
    for k in keys:
        down(k)
    time.sleep(hold)
    for k in keys:
        up(k)
    print('sent', keys, 'hold', hold)
