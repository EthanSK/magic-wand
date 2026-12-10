import Foundation

/// Timers that must keep running while AppKit tracks a menu.
///
/// Opening the receiver's menu-bar menu runs the main run loop in event-tracking
/// mode, where a `Timer.scheduledTimer` (default mode only) does not fire. The
/// Sense link's 0.1 s supervision sends the board's heartbeat; with it paused,
/// the firmware ended the session after its 2 s host timeout (orange light, no
/// readings) and the receiver reconnected when the menu closed (2026-10-29,
/// 15 s without input). Main-queue work, Bluetooth delegate callbacks and the
/// virtual Puck's dispatch timers already run in every common mode.
/// Keep recording refresh, stop-to-click, button safety and gesture deadlines
/// in the same modes too; a menu must not defer those actions until it closes.
enum WandRunLoop {
    static func commonTimer(interval: TimeInterval, repeats: Bool = true, _ block: @escaping (Timer) -> Void) -> Timer {
        precondition(!WandInputLane.shared.isActive || WandInputLane.shared.isCurrent || Thread.isMainThread,
                     "Receiver timers require the input or AppKit run loop")
        let timer = Timer(timeInterval: interval, repeats: repeats, block: block)
        // The installed receiver confines its controls to one input run loop.
        // Inert fixtures retain their ordinary main-loop behavior. — GPT-6.1 Sol
        let loop = WandInputLane.shared.isActive ? RunLoop.current : RunLoop.main
        loop.add(timer, forMode: .common)
        return timer
    }
}

/// One native input owner, independent of AppKit's window/menu run loop.
/// CoreBluetooth's serial delegate queue hands each callback to this owner;
/// JavaScript, timers and native input keep their existing order here.
/// No sensor history, pacing or smoothing is added. — GPT-6.1 Sol
final class WandInputLane {
    static let shared = WandInputLane()
    let bluetoothCallbacks = DispatchQueue(label: "com.ethansk.wand.bluetooth", qos: .userInteractive)
    private var thread: Thread?
    private var loop: CFRunLoop?
    private var source: CFRunLoopSource?
    var isActive: Bool { thread != nil }
    var isCurrent: Bool { thread == nil || Thread.current === thread }

    func start() {
        guard thread == nil else { return }
        let ready = DispatchSemaphore(value: 0)
        let worker = Thread { [self] in
            var context = CFRunLoopSourceContext()
            let source = CFRunLoopSourceCreate(kCFAllocatorDefault, 0, &context)
            let loop = CFRunLoopGetCurrent()
            self.loop = loop; self.source = source
            CFRunLoopAddSource(loop, source, .commonModes)
            ready.signal()
            CFRunLoopRun()
        }
        worker.name = "Wand input"; worker.qualityOfService = .userInteractive
        thread = worker; worker.start(); ready.wait()
    }

    func async(_ action: @escaping () -> Void) {
        guard let loop else { DispatchQueue.main.async(execute: action); return }
        CFRunLoopPerformBlock(loop, CFRunLoopMode.commonModes.rawValue, action)
        CFRunLoopWakeUp(loop)
    }

    func sync<T>(_ action: @escaping () -> T) -> T {
        if isCurrent { return action() }
        let result = WandInputResult<T>(), done = DispatchSemaphore(value: 0)
        async { result.value = .success(action()); done.signal() }
        done.wait()
        switch result.value {
        case .success(let value): return value
        case .failure, .none: preconditionFailure("Input owner did not complete its operation")
        }
    }

    func syncThrowing<T>(_ action: @escaping () throws -> T) throws -> T {
        if isCurrent { return try action() }
        let result = WandInputResult<T>(), done = DispatchSemaphore(value: 0)
        async { result.value = Result(catching: action); done.signal() }
        done.wait()
        guard let value = result.value else { preconditionFailure("Input owner did not complete its operation") }
        return try value.get()
    }

    func asyncAfter(deadline: DispatchTime, execute action: @escaping () -> Void) {
        async {
            let now = DispatchTime.now().uptimeNanoseconds
            let seconds = deadline.uptimeNanoseconds > now ? Double(deadline.uptimeNanoseconds - now) / 1_000_000_000 : 0
            _ = WandRunLoop.commonTimer(interval: seconds, repeats: false) { _ in action() }
        }
    }

    func asyncAfter(deadline: DispatchTime, execute item: DispatchWorkItem) {
        asyncAfter(deadline: deadline) { if !item.isCancelled { item.perform() } }
    }
}

/// A result crosses threads only after its completion semaphore. — GPT-6.1 Sol
private final class WandInputResult<Value> { var value: Result<Value, Error>? }
