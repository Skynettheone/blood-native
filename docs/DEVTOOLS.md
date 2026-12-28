# Inspect a running app

Run `blood-native web` and open [the timeline](http://localhost:4800/?inspect) on the default port. For another port, add `?inspect` to the preview URL. The panel sits beside the phone or below it on narrow screens. It only opens in a live preview.

Pick 100%, 150% or 200% under Text size to check the app with larger phone text. Text and fields grow and `v.env.font_scale` follows, on the same screen with the same state. The navigation titles and tab labels that the preview draws itself keep their size. Reloading the page goes back to 100%.

Each bar splits one step into engine and host time. The longest step sets the scale. A very fast step can round to zero. Above the bars, the panel shows step times in milliseconds: the sample count, median and p95 for engine and host.

```text
Step times (ms) · 3 samples — Engine median 2.40, p95 4.10 · Host median 0.60, p95 1.20
```

Select a step to freeze the display and inspect its operations. Pause holds the display while the app keeps recording. Resume returns to the most recent 120 steps. Clear starts a new recording. Reloading resets the live history.

## Use the console

In the browser preview, open the console and start recording.

```js
bloodNative.profile(120)
```

Tap a button or scroll a list, then inspect the completed steps.

```js
console.table(bloodNative.history().map(({ counts, ...step }) => ({ ...step, ...counts })))
console.log(bloodNative.stats)
bloodNative.profile(0)
```

On a phone, import the same functions from the host package. Call `profile()` before the interaction and inspect `history()` afterwards.

```js
import { profile, history, stats } from 'blood-native'

profile()
const inspect = () => ({ totals: stats(), steps: history() })
```

`stats()` reads cumulative totals on the first mounted surface. It returns `undefined` when that surface has no active host. Each history entry covers one completed engine step. Compare `engineMs` with `hostMs` to see where the time went. Inspect `counts` to distinguish node creation from updates, and `commits` to see how often the host submitted a root. These timings exclude subsequent display work and cannot measure frame rate.

History starts disabled. Each call to `profile` clears history and sets a limit for all surfaces. The default is 120 steps, the maximum is 1024, and zero stops recording. The newest steps replace the oldest. Readings are copies in chronological order. Recording keeps timings and counts only. It collects no text, event payloads, or app state. Reloading keeps the recording limit and starts a fresh history.

## Check a live reload

Tap **More** in the counter, edit its label and save. The number should survive if the updated app can decode the previous state. A `v.list` or `v.feed` under the same path also returns to its first visible row. If the list got shorter and no longer has that place, it stops at its end. A `v.scroll` starts at its top. Check `bloodNative.stats.reload` on the web or `stats()?.reload` on the phone.

| Outcome | Meaning |
| --- | --- |
| `initial` | The app started without a previous state. |
| `restored` | The new app accepted the previous state. |
| `unavailable` | The previous app provided no snapshot. |
| `incompatible` | The new decoder rejected the snapshot and kept its initial state. |
| `save-failed` | Saving threw an error. The app started fresh. |
| `load-failed` | Restoring threw an error. The host discarded that engine and opened a fresh one. |

The reload mechanism keeps a separate snapshot in memory. This can contain sensitive application data. The generated adapter uses the app's JSON support for `State`. The decoder determines compatibility, so a change in meaning can still require a manual restart even if decoding succeeds. A compile error lets you fix the code and retry. A full page refresh or process restart discards the snapshot. Native handles and pending work do not migrate.

## Inspect a recorded interaction in Blood

Enable [automatic recording](RECORDER.md) at the top of the app's draw function in a development build. The recorder keeps actions in memory. State inspection happens in a test with the app's own types. You can inspect a prefix without serializing the state or changing the running app.

Try this inside a test in the [tap meter](../examples/automatic/src/main.blood).

```blood
let t = native.Test.open<State, Msg>(State {}, draw, on)
t.tap("meter/actions/more")
t.tap("meter/actions/less")
let history = t.app.view.recorded.clone()
history.rewind()
assert t.travel(State {}, history)
assert t.app.state.count == 1
history.next()
assert t.travel(State {}, history)
assert t.text("meter/count") == "0"
```

Keep the history separate. Each successful trip replaces the test with a fresh run through the cursor in its current environment. Recording a new step after rewinding replaces the remaining steps. If the prefix is malformed or a tap target disappeared, travel returns false and leaves the test unchanged. This replays supported actions only. Supply the same starting state and deterministic fixtures. It cannot restore native handles, external responses or typed input.

## Export a test from the app

Use `v.recorded.test_source(goal, false)` to get a Blood test for the current prefix. Pass `true` if the app starts with `init()`. The goal is a `native.TraceGoal` with the expected text, path and platform. Use a known correct value when reproducing a failure. The method returns an empty string for invalid input.

Exclude the export button with `v.exclude_from_recording("export")` before drawing it. Share the result with `cmds.share(source)` in the message handler. Review the paths and expected text before sharing. Save it as `src/regression_tests.blood` in a standard app with namespace `app`, rename the test if you keep several, and run `blood-native test` in the project. Use the [replay CLI](REPLAY.md) to minimize a failing trace or handle a different namespace.
