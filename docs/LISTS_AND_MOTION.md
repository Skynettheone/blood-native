# Lists and motion

Use `v.list` for equal heights. Its window accounts for top padding and clamps old offsets when the list shrinks. Use `v.feed` for rows that need measuring. If fast scrolling reveals unmounted rows, try `v.feed_ahead` with the same arguments.

A `v.list` opens with the rows on the screen and one more. A moment later it draws another quarter of its height below them, so their images and requests start before anyone scrolls. In a test, `t.wait(60.0)` brings those rows. While the list is scrolled, it keeps rows for at least a quarter of its height ready above and below.

When a row of a `v.list` goes away, comes in or changes its place, the other rows keep their native views and only move, and their images stay on the screen. A row is recognized by its views, keys, texts, labels and images. A row that shows its own number says something else after every change above it, so its views stay at the number and get new texts.

```blood
v.feed_ahead("posts", s.people.len(), { _ => 90.0 }, native.Style { gap: 12.0 }) { v, i =>
    v.text("name", s.people[i], native.Style {})
}
```

The feed starts with half a screen of extra rows on each side. As the offset changes between draws, it extends the window in that direction by the distance moved, up to one extra screen. A redraw at the same offset keeps those rows mounted. A change in direction moves the extra space to the other end on the next draw. Measuring a row above the viewport adjusts the previous offset too, so the correction does not count as scrolling. Programmatic jumps use their own source and destination windows while in flight.

This trades more mounted views for fewer window changes during steady scrolling. Row work can start earlier. Check memory and frame times on your target device before switching a large feed. Row paths use indices, so keep item state keyed by stable IDs in the model if the order can change.

## Stop a spring at its target

```blood
let open = v.spring("open", if s.adding { 1.0 } else { 0.0 }, native.Motion { clamp: true, ..native.BOUNCY })
```

With `clamp`, the spring stops on the first target crossing and clears its velocity. The default still allows overshoot. Reusing the key keeps the position and velocity during a reversal, so the value can briefly continue away from the new target. Bound the output separately for properties with strict limits. Reduced motion lands immediately. A change already inside the rest tolerance also lands exactly, even when no frame is scheduled.

Run `cd blood && blood test` from the repository root. The cases in `native/list_tests.blood` and `native/spring_tests.blood` drive the in-memory renderer with iOS and Android environments. They check row membership and frame behavior, without measuring device performance.
