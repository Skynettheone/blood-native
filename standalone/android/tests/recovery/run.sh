#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/../../../.."
export ANDROID_SERIAL="${1:-${ANDROID_SERIAL:-emulator-5580}}"
[[ "$ANDROID_SERIAL" =~ ^emulator-[0-9]+$ ]] || { echo "Use a test emulator" >&2; exit 1; }
export PATH="${ANDROID_HOME:?Set ANDROID_HOME}/platform-tools:$PATH"
unset PLASMA_TRACE_PATH
out=$(mktemp -d)
trap 'rm -rf "$out"' EXIT
export BLOOD_APP="$out/Recovery"
mkdir "$BLOOD_APP"
cp -R standalone/android/tests/recovery/src "$BLOOD_APP/"
source standalone/identity.sh
BLOOD_BUILD_ONLY=1 standalone/android/run.sh
adb install --no-incremental .build/android/Tour.apk
trap 'adb uninstall "$android_id" >/dev/null; rm -rf "$out"' EXIT
python3 standalone/android/tests/recovery/check.py "$android_id" "$scheme"
