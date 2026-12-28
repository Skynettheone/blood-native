import UIKit

func exercise(_ scenario: Int32) {
    mode = scenario
    steps = 0
    closes = 0
    autoreleasepool {
        let engine = Engine()
        let view = UIView(frame: CGRect(x: 0, y: 0, width: 390, height: 800))
        var stops = 0
        engine.onStop = { stops += 1 }
        var cancelled = [Int]()
        engine.onCancel = { [weak engine] id in
            cancelled.append(id)
            engine?.reply(id, true, 200, "cancelled")
        }
        engine.start(view)
        let first = engine.roots.first
        if scenario != 1 {
            precondition(first?.kind == "View" && engine.framesRunning)
            engine.update(view, keyboard: 210)
        }
        engine.reply(7, true, 200, "late reply")
        engine.update(view, keyboard: 0)
        engine.setFramesActive(false)
        engine.setFramesActive(true)
        engine.requestFrame()
        RunLoop.main.run(until: Date(timeIntervalSinceNow: 0.05))
        precondition(engine.roots.first === first)
        precondition(stops == 1 && !engine.framesRunning)
        precondition(cancelled == (scenario == 1 ? [] : [7]))
        precondition(steps == (scenario == 1 ? 0 : 2))
    }
    precondition(closes == (scenario == 1 ? 0 : 1))
}

for scenario: Int32 in [2, 3, 1] { exercise(scenario) }
print("Passed Plasma engine traps on open, step and output retry")
