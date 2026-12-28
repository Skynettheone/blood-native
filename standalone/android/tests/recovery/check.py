import re
import subprocess
import sys
import time
import xml.etree.ElementTree as ET

app, scheme = sys.argv[1:]
component = app + '/dev.bloodnative.tour.MainActivity'
failure = 'The app stopped responding'

def adb(*args):
    return subprocess.check_output(['adb', *args], timeout=30).decode().strip()

def screen(*labels):
    deadline = time.monotonic() + 12
    while time.monotonic() < deadline:
        xml = adb('exec-out', 'uiautomator', 'dump', '/dev/tty')
        tree = ET.fromstring(xml[:xml.index('</hierarchy>') + 12])
        items = {node.get('text').lower(): node for node in tree.iter('node')
                 if node.get('package') == app and node.get('text')}
        if all(label.lower() in items for label in labels):
            return items
    raise AssertionError(f'Expected {labels}, found {list(items)}')

def tap(items, label):
    node = items[label.lower()]
    left, top, right, bottom = map(int, re.findall(r'-?\d+', node.get('bounds')))
    adb('shell', 'input', 'tap', str((left + right) // 2), str((top + bottom) // 2))
    time.sleep(0.5)

adb('shell', 'am', 'start', '-W', '-S', '-n', component, '-d', scheme + '://broken')
pid = adb('shell', 'pidof', app)
tap(screen(failure, 'Restart', 'Close'), 'Restart')
tap(screen('Count 0', 'More'), 'More')
tap(screen('Count 1', 'Ask'), 'Ask')
tap(screen(failure, 'Restart', 'Close'), 'Restart')
tap(screen('Count 0', 'More'), 'More')
screen('Count 1')
if not pid or adb('shell', 'pidof', app) != pid:
    raise AssertionError('Restart replaced the process')
log = adb('logcat', '-d', '--pid=' + pid, 'Plasma:E', 'WindowManager:E', '*:S')
if log.count('Blood trapped during step: trap: bounds_check') != 2 or 'WindowLeaked' in log:
    raise AssertionError(log)
print('Recovered from a launch link and a timer trap with an alert open')
