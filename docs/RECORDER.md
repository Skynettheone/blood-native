# Record a sequence of actions

## Test a copied trace

If your development app has a **Copy trace** button, copy the trace and run this from the app folder on macOS. Replace `Today` with the text the recorded view should show.

```sh
pbpaste | npx blood-native replay - --expect-text "Today" --minimize --out src/bug_tests.blood
```

The dash reads JSON from standard input. The replacement changes only the expected text for the recorded path. Omit it to keep the original expectation. A reproduced mismatch exits 1 and writes the test. Fix the app and run `npx blood-native test` to verify it. Use a new output filename for each trace. MCP needs a file because it uses standard input for messages.

## Record interactions automatically

Call `v.record_interactions()` at the start of each draw in a development build. Blood Native then records supported interactions as it dispatches them. No per-button calls to `record` are needed. The [tap meter](../examples/automatic/src/main.blood) shows how to offer a copy button.

```blood
v.record_interactions()
let trace = v.recorded.trace(native.TraceGoal { path: "count", text: "${s.count}", platform: v.env.platform })
v.text("count", "${s.count}", native.Style {})
v.button("more", "More", .More, native.Style {})
v.exclude_from_recording("copy")
v.button("copy", "Copy trace", .Copy(trace.clone()), native.Style {})
```

Handle `.Copy(trace)` with `cmds.copy_text(trace)`. The goal is the visible text you expect at the end. Choose a known correct value when recording a bug. Copying the current value preserves the behavior you observed, including mistakes.

From the repository root, install dependencies with `npm ci`, then run the example.

```sh
node packages/blood-native/bin/blood-native.mjs web --project examples/automatic
```

Tap More twice, Less once, then Copy trace. Save the clipboard contents as meter.json. From a second shell, run the following command.

```sh
node packages/blood-native/bin/blood-native.mjs replay meter.json --project examples/automatic
```

Expect three taps and a final count of 1. The copy button is excluded. Reset changes the count and remains part of the recording. To discard a recording, stop opting in for a draw or restart the app.

For an iOS Simulator smoke test, open a fresh copy of the example in Expo Go and run `maestro test examples/automatic/maestro.yaml` from the repository root. Save and replay the clipboard as above.

### What gets recorded

- Taps that fire a handler, long presses, refreshes, tab selections, swipe dismissals, back actions, field focus and blur, and handled app lifecycle changes. Long presses become press, wait and release steps.
- Stable view keys and the chosen expectation. Use unique keys made of letters, numbers, dots, underscores and hyphens. Avoid user data in keys and expected text. Call `v.exclude_from_recording(key)` before drawing a private control or group in that scope.
- Up to 64 steps in memory. Recording stops accepting steps at the limit. A long press needs three free slots. The app can show `v.recorded.cursor` to indicate progress.

The runtime skips canceled taps, text input, unsupported keys and programmatic tab echoes. It does not capture arbitrary drag coordinates, scroll positions, wall-clock delays, network responses or native state. Begin with the same initial state and provide deterministic fixtures for external inputs. Review the exported JSON before sharing it. No trace is sent automatically.

## Choose the actions yourself

Use `native.Recorder` in a test screen when the order of events matters. The [replay app](../examples/replay/src/main.blood) lets you deliver two replies in either order and copy the steps that showed the wrong story.

Add a recorder to your app's State. It starts empty. Your message handler decides which actions to keep. No event listener runs in the background.

```blood
let log = native.Recorder { limit: 32 }
assert log.record(.Tap("news/refresh"))
assert log.record(.Wait(250))
log.rewind()
assert log.record(.Tap("news/retry"))
```

Here the retry replaces the wait. `rewind()` and `next()` stop at either end. A rejected action returns false and keeps the future intact. The default and maximum length is 64. When full, rewind or replace the recorder with a fresh one. Keep `steps`, `cursor` and `limit` read-only after construction.

Rebuild the screen from its initial state by applying `log.steps[i]` for `i` in `0..log.cursor`. Record synthetic replies as buttons in the test screen. Rewinding the log cannot undo a request, a purchase or a device command. Keep those effects out of the replay function.

Use Tap, Press, Release, Cancel, Pull, SwipeBack, OpenTab, Focus or Blur with a stable view path. Focus and blur record paths, never field contents. Use Wait with 0 through 5000 milliseconds. Back, Leave, ComeBack and Settle take no arguments.

## Export the current prefix

```blood
let goal = native.TraceGoal {
    path: "news/title"
    text: "Today"
    require_path: "news/status"
    require_text: "Complete"
    platform: .Android
}
let trace = log.trace(goal)
if !trace.is_empty() { cmds.copy_text(trace) }
```

Call this from a message handler after a deliberate copy action. Paste the result into a file and [run the replay CLI](REPLAY.md). The optional prerequisite keeps incomplete requests out of a reduction. The default target is Ios, which omits the platform field. The replay app passes `v.env.platform` with its copy message so Android and Web traces target the same platform on replay.

Invalid goals or a malformed active prefix return an empty string. Paths accept 1 through 160 ASCII letters, digits, dots, slashes, underscores or hyphens. Assertion text allows up to 240 UTF-8 bytes. It excludes ASCII controls below 32, dollar signs and Unicode line and paragraph separators.

Paths and assertions are visible in the trace. Use fixed labels and synthetic data. Never put credentials, names, user input or identifying paths into the recorder. A JSON state snapshot can also include the rewound steps. Clear the recorder before saving or sharing such a snapshot.

## Find implicit states in a recording

In a Blood test, call `t.machine(State {}, log, label)` with the initial state and a function that gives each state a short name. For a sign-in form, the function might return `"editing"`, `"sending"` or `"signed in"`. Keep personal data out of labels.

The test runs the actions up to `log.cursor` on a fresh copy of the app in the same environment. It leaves `t` alone. An invalid recording or a step that cannot replay returns `.None`.

In `.Some(machine)`, `states[0]` is the initial label. Each edge records the indices `start` and `end`, the recorded `step` and how many times it happened (`hits`). An action that stays in the same state counts too.

If tapping Send from "editing" sometimes stays there and sometimes starts "sending", `machine.ambiguous` is true. Try splitting "editing" into "valid" and "invalid" and replay the same recording. The graph covers only the transitions in that recording. See the [test on both platforms](../blood/native/machine_tests.blood).
