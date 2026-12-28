import Foundation

/// Ethan's "it's your bedtime" fades the light, never the motion of the pointer.
/// Use the actual interval supplied by the shared schedule. A local bedtime may
/// be on the next date, or change its UTC offset before the alarm. — GPT-6.3 Astra
struct WandBedtimeWindow: Equatable {
    let start: Date
    let wake: Date
    static let fade: TimeInterval = 2 * 60 * 60
    static let minimum: Float = 0.30

    init?(schedule: Data) {
        struct Interval: Decodable { let configured: Bool, start: String, end: String }
        let dates = ISO8601DateFormatter()
        guard let interval = try? JSONDecoder().decode(Interval.self, from: schedule),
              interval.configured,
              let start = dates.date(from: interval.start), let end = dates.date(from: interval.end),
              start < end, end.timeIntervalSince(start) <= 26 * 3600 else { return nil }
        self.start = start
        wake = end
    }

    func intensity(at date: Date) -> Float {
        guard date < wake else { return 1 }
        // Ease in and out. The largest one-minute change is less than one percent.
        let x = Float(max(0, min(1, start.timeIntervalSince(date) / Self.fade)))
        return Self.minimum + (1 - Self.minimum) * x * x * (3 - 2 * x)
    }
}

/// A read-only client of the same optional schedule as Agent Flow. Neither
/// the speech mute switch nor a prefilled Settings value describes a bedtime.
final class WandTrailBedtime {
    private let queue = DispatchQueue(label: "wand.trail.bedtime", qos: .utility)
    private let home: URL
    private let helper: URL
    private let settingsFile: URL
    private let deliver: (Float?) -> Void
    private var timer: DispatchSourceTimer?
    private var interval: WandBedtimeWindow?
    private var revision: Revision?
    private var lastLevel: Float?
    private var previousCheck: Date?
    private struct Revision: Equatable {
        let modified: Date
        let inode: UInt64
        let ownerModified: Date
    }

    init(home: URL = FileManager.default.homeDirectoryForCurrentUser, deliver: @escaping (Float?) -> Void) {
        self.home = home
        helper = home.appendingPathComponent(".codex/skills/speak-action-reminder/scripts/quiet_hours.py")
        // Only observe replacement. The shared helper owns all reads, time zones and validation.
        settingsFile = home.appendingPathComponent(".config/codex-speech/quiet-hours.json")
        self.deliver = deliver
    }

    // Called on a setting or renderer change. No timer or work on the input lane.
    func setEnabled(_ enabled: Bool) {
        queue.async { [weak self] in
            guard let self, enabled != (self.timer != nil) else { return }
            guard enabled else {
                self.timer?.cancel()
                self.timer = nil
                self.interval = nil
                self.revision = nil
                self.previousCheck = nil
                self.lastLevel = nil
                return
            }
            let timer = DispatchSource.makeTimerSource(queue: self.queue)
            self.timer = timer
            timer.setEventHandler { [weak self] in self?.refresh(at: Date()) }
            timer.resume()
            self.refresh(at: Date())
        }
    }

    private func currentRevision() -> Revision? {
        let files = FileManager.default
        guard let attrs = try? files.attributesOfItem(atPath: settingsFile.path),
              let modified = attrs[.modificationDate] as? Date,
              let inode = attrs[.systemFileNumber] as? NSNumber,
              let owner = try? files.attributesOfItem(atPath: helper.path),
              let ownerModified = owner[.modificationDate] as? Date else { return nil }
        return Revision(modified: modified, inode: inode.uint64Value, ownerModified: ownerModified)
    }

    /// Wake and clock jumps use the current wall clock, never accumulated animation time.
    private func refresh(at now: Date) {
        guard let timer else { return }
        let current = currentRevision()
        if current == nil {
            interval = nil
        } else if revision != current || now >= (interval?.wake ?? .distantPast) || now < (previousCheck ?? now) {
            interval = load()
        }
        revision = current
        previousCheck = now
        let level = interval?.intensity(at: now)
        if level != lastLevel {
            lastLevel = level
            deliver(level)
        }
        let nextMinute = (floor(now.timeIntervalSince1970 / 60) + 1) * 60
        timer.schedule(wallDeadline: DispatchWallTime(timespec: timespec(tv_sec: Int(nextMinute), tv_nsec: 0)),
                       leeway: .seconds(1))
    }

    /// The helper normally returns a few hundred bytes. Its absence, a failure or
    /// an unreadable schedule leaves the original light alone. Never save a copy.
    func load() -> WandBedtimeWindow? {
        guard FileManager.default.isReadableFile(atPath: helper.path) else { return nil }
        let task = Process(), output = Pipe(), exited = DispatchSemaphore(value: 0)
        task.executableURL = URL(fileURLWithPath: "/usr/bin/python3")
        task.arguments = ["-I", "-B", helper.path, "schedule"]
        task.environment = ["HOME": home.path, "PATH": "/usr/bin:/bin"]
        task.standardOutput = output
        task.standardInput = FileHandle.nullDevice
        task.standardError = FileHandle.nullDevice
        task.terminationHandler = { _ in exited.signal() }
        do { try task.run() } catch { return nil }
        guard exited.wait(timeout: .now() + 3) == .success else {
            if task.isRunning { task.terminate() }
            return nil
        }
        guard task.terminationStatus == 0,
              let data = try? output.fileHandleForReading.read(upToCount: 4097),
              data.count <= 4096 else { return nil }
        return WandBedtimeWindow(schedule: data)
    }
}
