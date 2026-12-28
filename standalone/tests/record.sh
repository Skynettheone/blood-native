#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/../.."
device="${2:?Specify a simulator or emulator}"
app=examples/counter
standalone/plasma record "$1" "$app" screen/count "$device"
case "$1" in
  ios)
    standalone/ios/tests/recording/run.sh "$device" | tail -1 |
      node packages/blood-native/bin/blood-native.mjs replay - --project "$app" --expect-text 0 ;;
  android)
    adb="$ANDROID_HOME/platform-tools/adb"
    point="$("$adb" -s "$device" exec-out uiautomator dump /dev/tty | python3 -c '
import sys, re, xml.etree.ElementTree as ET
xml = sys.stdin.buffer.read().split(b"</hierarchy>")[0] + b"</hierarchy>"
button = ET.fromstring(xml).find(".//node[@text=\"More\"]")
assert button.get("package").startswith("dev.bloodnative.recorder.debug")
x,y,r,b = map(int,re.findall("[0-9]+", button.get("bounds")))
print((x+r)//2,(y+b)//2)')"
    read -r x y <<< "$point"
    "$adb" -s "$device" shell input tap "$x" "$y"
    for i in {1..30}; do
      trace="$(standalone/plasma trace android "$app" "$device")"
      if [[ "$trace" == *screen/buttons/more* ]]; then break; fi
      sleep 0.2
    done
    node packages/blood-native/bin/blood-native.mjs replay - --project "$app" --expect-text 1 <<< "$trace" ;;
esac
