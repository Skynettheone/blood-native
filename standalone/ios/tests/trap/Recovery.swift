import UIKit

private var failOpen = true
private var failStep = false
private var failClose = false

func bn_close(_ lo: UInt32, _ hi: UInt32) -> UInt32 {
    let result = liveClose(lo, hi)
    return failClose ? 0 : result
}

func bn_open(_ out: UnsafeMutablePointer<UInt8>, _ length: Int) -> UInt32 {
    if failOpen {
        failOpen = false
        return 0
    }
    return liveOpen(out, length)
}

func bn_step(_ lo: UInt32, _ hi: UInt32, _ input: UnsafePointer<UInt8>, _ size: Int,
             _ out: UnsafeMutablePointer<UInt8>, _ length: Int) -> UInt32 {
    if failStep {
        failStep = false
        return 0
    }
    return liveStep(lo, hi, input, size, out, length)
}

final class Recovery: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options: UIScene.ConnectionOptions) {
        let window = UIWindow(windowScene: scene as! UIWindowScene)
        window.rootViewController = TourController()
        self.window = window
        window.makeKeyAndVisible()
        Task { @MainActor in
            await restart(window)
            let controller = window.rootViewController as! TourController
            failStep = true
            precondition(controller.renderer.tap("Explore demos"))
            precondition(!failStep)
            await restart(window)
            let fresh = window.rootViewController as! TourController
            precondition(fresh.renderer.tap("Explore demos"))
            await wait { self.views(fresh.view).contains { ($0 as? UILabel)?.text == "LIQUID" } }
            failClose = true
            failStep = true
            precondition(fresh.renderer.tap("LIQUID"))
            await wait {
                self.views(fresh.view).contains { ($0 as? UILabel)?.text?.contains("app switcher") == true }
            }
            precondition(!views(fresh.view).contains { ($0 as? UIButton)?.configuration?.title == "Restart app" })
            try! Data("passed".utf8).write(to: URL.documentsDirectory.appending(path: "recovery"))
        }
    }

    private func views(_ root: UIView) -> [UIView] {
        [root] + root.subviews.flatMap(views)
    }

    private func wait(_ ready: () -> Bool) async {
        for _ in 0..<100 {
            if ready() { return }
            try! await Task.sleep(for: .milliseconds(50))
        }
        fatalError("Timed out waiting for recovery UI")
    }

    private func restart(_ window: UIWindow) async {
        let stopped = window.rootViewController as! TourController
        func button() -> UIButton? {
            views(stopped.view).compactMap { $0 as? UIButton }.first { $0.configuration?.title == "Restart app" }
        }
        await wait { button() != nil && window.windowScene?.activationState == .foregroundActive }
        window.layoutIfNeeded()
        let restart = button()!
        precondition(restart.superview?.accessibilityViewIsModal == true)
        let center = CGPoint(x: window.bounds.midX, y: window.bounds.midY)
        precondition(window.hitTest(center, with: nil)?.isDescendant(of: restart) == true)
        restart.sendActions(for: .primaryActionTriggered)
        let fresh = window.rootViewController as! TourController
        precondition(fresh !== stopped)
        await wait { self.views(fresh.view).contains { ($0 as? UILabel)?.text == "Explore demos" } }
    }
}
