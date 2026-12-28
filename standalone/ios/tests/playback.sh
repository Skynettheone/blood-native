#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/../../.."
device="${1:-booted}"
out="$PWD/.build/standalone"
work=$(mktemp -d)
id="dev.bloodnative.test.playback$RANDOM"
trap 'rm -rf "$work"' EXIT
app="$work/Tour.app"
cp -R "$out/Tour.app" "$app"
plutil -replace CFBundleIdentifier -string "$id" "$app/Info.plist"
plutil -remove CFBundleURLTypes "$app/Info.plist"
plutil -replace UIApplicationSceneManifest.UISceneConfigurations.UIWindowSceneSessionRoleApplication.0.UISceneDelegateClassName -string Tour.Playback "$app/Info.plist"
xcrun --sdk iphonesimulator swiftc -sdk "$(xcrun --sdk iphonesimulator --show-sdk-path)" -target arm64-apple-ios17.4-simulator \
    -I standalone/layout -I packages/blood-native/ios -import-objc-header standalone/ios/Bridge.h \
    standalone/ios/*.swift standalone/ios/tests/Playback.swift "$out/adapter.o" "$out/libbloodapp.a" "$out/liblayout.a" -o "$app/Tour"
codesign --force --sign - "$app"
xcrun simctl install "$device" "$app"
trap 'xcrun simctl uninstall "$device" "$id"; rm -rf "$work"' EXIT
xcrun simctl launch "$device" "$id"
data=$(xcrun simctl get_app_container "$device" "$id" data)
for ((i=0;i<60;i++)); do
  if [ -f "$data/Documents/playback" ]; then echo 'Passed live video playback'; exit 0; fi
  sleep 1
done
echo 'Playback did not pass within 60 seconds' >&2
exit 1
