import UIKit

let root = UIView(frame: CGRect(x: 0, y: 0, width: 430, height: 932))
let engine = Engine()
let renderer = Renderer(root: root, engine: engine)
let folder = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
let modules = Modules(engine: engine, root: root, storage: NativeStorage(directory: folder))
defer { try? FileManager.default.removeItem(at: folder) }
engine.onChange = { renderer.render() }
engine.start(root)
func checkTrace(_ paths: [String]) {
    let file = folder.appendingPathComponent("plasma-debug-trace.json")
    let until = Date().addingTimeInterval(3)
    while Date() < until {
        RunLoop.main.run(until: Date().addingTimeInterval(0.05))
        if let data = try? Data(contentsOf: file),
           let trace = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
           trace["expect"] as? [String] == ["screen/count", ""],
           trace["steps"] as? [[String]] == paths.map({ ["tap", "screen/buttons/" + $0] }) {
            print(String(decoding: data, as: UTF8.self))
            return
        }
    }
    fatalError("Missing trace for \(paths)")
}
checkTrace([])
precondition(renderer.tap("More"))
checkTrace(["more"])
precondition(renderer.tap("Less"))
checkTrace(["more", "less"])
