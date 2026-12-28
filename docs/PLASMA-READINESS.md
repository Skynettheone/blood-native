# Plasma release checklist

Plasma is ready for development trials. Keep the Expo build available while you validate your app. The [coverage report](STANDALONE-COVERAGE.md) describes the layout cases tested so far.

## Before shipping a pilot

- Build a signed release for each platform with an app-specific ID, version, assets, permission text and only the capabilities the app uses. New projects use a [minimal profile](../standalone/README.md#app-permissions-and-version). Projects without a profile still include Tour resources and module declarations. Verify upgrades preserve data and installing a second app cannot open the first app's files or links.
- On a real iPhone and Android phone, deny, grant and revoke microphone, camera and location access. Interrupt recording, lock the phone and background the app. Verify that indicators turn off and drafts are handled correctly.
- Force a Blood trap during startup, recording and playback. Verify that the recovery screen is accessible, restart works and no old callback affects the new session. Engine tests inject traps at the native boundary. Separate simulator tests exercise the restart controls. Malformed wire data still needs testing.
- Kill and reopen the process with an incoming link. Check saved state, migrations, offline recovery and slow or failed requests.
- Run primary journeys with VoiceOver, TalkBack, large text and right-to-left content. Check baselines and nested percentages against reference layouts.
- Measure cold start, dropped frames and memory in release builds on target hardware. Repeat navigation and media use for 30 minutes. Investigate sustained memory growth and collect symbolicated crash reports before expanding the pilot.

## Known recovery issue

On Android API 36 arm64 with Blood 0.0.25, 30 ordinary activity recreations with a 1 MiB vector held native allocations near 16 MiB. In the same process, 30 forced bounds traps with that payload increased native allocations from 19.89 to 51.02 MiB. The restart button recovered the UI, but `bn_close` returned zero after a trap. Switching to scoped box access also retained memory.

On the iOS 27.2 arm64 simulator, 30 forced bounds traps with the same payload retained 31.12 MiB of allocated memory. Ordinary engine recreation grew allocations by at most 3,120 bytes per 30 cycles. The Swift engine was released each time, but cleanup failed in all 150 measured trap cycles. This probe ran the engine directly without the restart UI.

Keep this as a release blocker until the host can reclaim the failed runtime or isolate it, then repeat the measurement on both platforms.

## Repeatable checks

Run `standalone/tests/create.sh` for project isolation. Run `standalone/ios/tests/run.sh <simulator-udid>` for iOS. Then run `standalone/ios/tests/playback.sh <simulator-udid>` to check the network sample in a separate simulator app.

On Android, run `standalone/plasma run android examples/tour <emulator-id>`, then `python3 standalone/android/tests/tour.py <emulator-id>`. Set `PLASMA_TEST_VIDEO=1` on the Python command to verify playback and pause. Run `standalone/android/tests/render/run.sh`, `standalone/android/tests/services.sh`, `standalone/android/tests/engine/run.sh` and `standalone/android/tests/recovery/run.sh` with the same emulator ID. Run these native checks on both hosts before release. The default Linux workflow alone cannot establish device readiness.
