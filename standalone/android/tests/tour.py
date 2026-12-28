import os
import re
import struct
import subprocess
import sys
import time
import xml.etree.ElementTree as ET
from pathlib import Path

serial = sys.argv[1] if len(sys.argv) > 1 else os.getenv('ANDROID_SERIAL', 'emulator-5580')
if not serial.startswith('emulator-'):
    sys.exit('Use a test emulator')
out = Path(__file__).resolve().parents[3] / '.build/android/screens'
out.mkdir(parents=True, exist_ok=True)
app = 'dev.bloodnative.tour'

def adb(*args):
    return subprocess.check_output(['adb', '-s', serial, *args], timeout=35)

def snapshot(name):
    top = adb('shell', 'dumpsys', 'activity', 'activities').decode()
    if not any(app + '/' in line and 'ResumedActivity' in line for line in top.splitlines()):
        raise RuntimeError('Tour lost focus at ' + name)
    (out / (name + '.png')).write_bytes(adb('exec-out', 'screencap', '-p'))

def labels(check_controls=False):
    xml = adb('exec-out', 'uiautomator', 'dump', '/dev/tty')
    tree = ET.fromstring(xml[:xml.index(b'</hierarchy>') + 12])
    result = {}
    bounds = {}
    for item in tree.iter('node'):
        if item.get('package') == app and item.get('text'):
            a,b,c,d = map(int,re.findall(r'-?\d+', item.get('bounds')))
            bounds[item.get('text')] = (b,d)
            result[item.get('text')] = (str((a+c)//2), str((b+d)//2))
    if check_controls:
        types = ['O+', 'A+', 'B+', 'AB+', 'O-', 'A-', 'B-', 'AB-']
        if max(bounds[key][1] for key in types) > bounds['Show blood type'][0]:
            raise RuntimeError('Blood type buttons overlap the switch row')
    return result

def tap(point):
    adb('shell','input','tap',*point)
    time.sleep(0.55)

def video_frame():
    data = adb('exec-out', 'screencap')
    width, height, fmt = struct.unpack_from('<III', data)
    if fmt not in (1, 2) or len(data) < width * height * 4 + 12:
        raise RuntimeError('Expected a 32-bit Android screenshot')
    pixels = data[-width * height * 4:]
    return pixels[height * 2 * width:height * 5 // 8 * width * 4]

def check_video():
    deadline = time.monotonic() + 30
    while time.monotonic() < deadline:
        buttons = labels()
        if 'Play' in buttons:
            break
        if 'Try again' in buttons:
            raise RuntimeError('Video failed to load')
    else:
        raise RuntimeError('Timed out loading the video')
    tap(buttons['Play'])
    before = video_frame()
    time.sleep(0.6)
    after = video_frame()
    snapshot('video-playing')
    tap(labels()['Pause'])
    if before == after or 'Play' not in labels():
        raise RuntimeError('Expected moving video and working pause')
    time.sleep(0.6)
    paused = video_frame()
    time.sleep(0.6)
    if paused != video_frame():
        raise RuntimeError('Video continued playing after Pause')
    controls = labels()
    if 'Play' not in controls or 'Try again' in controls:
        raise RuntimeError('Player failed while paused')
    print('Passed live video playback and pause', flush=True)

adb('shell','am','start','-W','-S','-n',app+'/.MainActivity')
time.sleep(3)
snapshot('cover')
tap(labels()['Explore demos'])
menu = labels()
snapshot('menu')

for page in 'LIQUID PULSE CARDS SPRINGS CONTROLS SHEETS TABS SCREENS HAPTICS LISTS FEED STYLE EVENTS VIDEO PLACES'.split():
    tap(menu[page])
    snapshot(page.lower())
    if page == 'VIDEO' and os.getenv('PLASMA_TEST_VIDEO') == '1':
        check_video()
    if page == 'CONTROLS':
        controls = labels(check_controls=True)
        tap(controls['A+'])
        if 'Blood type pending' in labels():
            raise RuntimeError('Blood type did not update')
        tap(controls['Reset'])
        if 'Blood type pending' not in labels():
            raise RuntimeError('Reset failed')
    adb('shell','input','keyevent','BACK')
    time.sleep(0.4)
    snapshot('returned-' + page.lower())
    if (out / (page.lower()+'.png')).read_bytes() == (out / ('returned-'+page.lower()+'.png')).read_bytes():
        raise RuntimeError('No change after back on ' + page)
    print('Opened and returned from',page,flush=True)
if 'LIQUID' not in labels():
    raise RuntimeError('Expected the menu after Back')


def open_page(page):
    for attempt in range(3):
        menu = labels()
        if page in menu:
            tap(menu[page])
            return
        width,height=map(int,re.findall(r'\d+',adb('shell','wm','size').decode())[-2:])
        adb('shell','input','swipe',str(width//2),str(height*3//4),str(width//2),str(height//4),'350')
        time.sleep(0.8)
    raise RuntimeError('Missing page '+page)

def expect(title):
    if title not in labels():
        raise RuntimeError('Missing '+title)

for page in ['REPRO','GALLERY','BENCHMARKS','PLAYGROUND']:
    open_page(page)
    snapshot(page.lower())
    if page == 'REPRO':
        for step in ['Add','Coupon','Coupon','Remove','Minimize failure']:
            tap(labels()[step])
        expect('4 taps reduced to 3')
        snapshot('failure')
        tap(labels()['Try fix'])
        time.sleep(2)
        expect('Passed · Coupon cleared')
        snapshot('fixed')
    if page == 'GALLERY':
        tap(labels()['BLOOM'])
        time.sleep(1)
        snapshot('bloom')
        point = labels()['BLOOM']
        center = (str(int(point[0])*2//3),str(int(point[1])//2))
        tap(center)
        expect('Tap or drag down to return')
        snapshot('details')
        tap(center)
        point=labels()['BLOOM']
        adb('shell','input','swipe',point[0],str(int(point[1])//2),'120',str(int(point[1])//2),'400')
        time.sleep(1)
        snapshot('scrub')
        expect('MOTION GALLERY')
        if (out / 'bloom.png').read_bytes() == (out / 'scrub.png').read_bytes():
            raise RuntimeError('Gallery did not change on drag')
    if page == 'BENCHMARKS':
        tap(labels()['Append'])
        expect('Append 1,000 to 10,000 rows')
        snapshot('append')
        tap(labels()['Run locally'])
        for size in ['100 cells', '400 cells']:
            tap(labels()[size])
            for _ in range(4):
                results = labels()
                if size + ' × 32 updates' in results:
                    break
            else:
                raise RuntimeError('Repaint timeout for ' + size)
            print(size, next(t for t in results if t.endswith(' ms total')), flush=True)
            snapshot('grid-' + size.split()[0])
        tap(labels()['Recorded results'])
        expect('Append 1,000 to 10,000 rows')
    if page == 'PLAYGROUND':
        expect('Hello, Blood')
        tap(labels()['Reset'])
    adb('shell','input','keyevent','BACK')
    time.sleep(0.6)
    print('Checked',page,flush=True)
