/*
 **MOVED FROM — MOVE HISTORY**
 ========================================
 Logging and status publication were in main.swift (log and status).
 This extraction keeps their file work on one bounded diagnostic worker,
 instead of making pointer delivery wait for filesystem operations.
 The caller still owns live control decisions and supplies value snapshots.
 Moved 2026-12-10. — GPT-6.1 Sol
 */
import Foundation

/// Extraction of existing receiver diagnostics, with bounded asynchronous file
/// publication. No input event is queued, changed or discarded here. — GPT-6.1 Sol
final class WandDiagnosticOutput {
    private let directory: URL
    private let queue = DispatchQueue(label: "com.ethansk.wand.diagnostic-output", qos: .utility)
    private let lock = NSLock()
    private var pending: [(Date, String)] = []
    private var pendingStatus: (Date, [String: Any])?
    private var scheduled = false, dropped = 0
    private var file: FileHandle?
    private var size = 0
    private var lastStatus: NSDictionary?
    private let formatter = ISO8601DateFormatter()
    private let maximumLines: Int, maximumFileBytes: Int

    init(directory: URL, maximumLines: Int = 256, maximumFileBytes: Int = 524288) {
        self.directory = directory
        self.maximumLines = max(1, maximumLines)
        self.maximumFileBytes = max(1024, maximumFileBytes)
    }

    func record(_ message: String, at date: Date = Date()) {
        let maximumMessageBytes = min(8192, maximumFileBytes - 100)
        let bounded = String(decoding: message.utf8.prefix(maximumMessageBytes), as: UTF8.self)
        lock.lock()
        if pending.count < maximumLines { pending.append((date, bounded)) }
        else { dropped += 1 }
        let needsWorker = !scheduled
        scheduled = true
        lock.unlock()
        if needsWorker { queue.async { [self] in drain() } }
    }

    func publish(_ snapshot: [String: Any], at date: Date = Date()) {
        lock.lock()
        // Only diagnostic publication coalesces: the latest complete state wins.
        // Pointer, button and settings actions have already run on their owner.
        pendingStatus = (date, snapshot)
        let needsWorker = !scheduled
        scheduled = true
        lock.unlock()
        if needsWorker { queue.async { [self] in drain() } }
    }

    /// Final process shutdown may wait for diagnostics; live input never does.
    /// Call only after stopping input and before exit. — GPT-6.1 Sol
    func flush() { queue.sync { drain() } }

    private func drain() {
        while true {
            lock.lock()
            let lines = pending, status = pendingStatus, lost = dropped
            pending.removeAll(keepingCapacity: true); pendingStatus = nil; dropped = 0
            if lines.isEmpty && status == nil && lost == 0 {
                scheduled = false; lock.unlock(); return
            }
            lock.unlock()
            if lost > 0 { write("DIAGNOSTIC_LINES_DROPPED \(lost)", at: Date()) }
            for (date, message) in lines { write(message, at: date) }
            if let (date, snapshot) = status { writeStatus(snapshot, at: date) }
        }
    }

    private func write(_ message: String, at date: Date) {
        let url = directory.appendingPathComponent("receiver.log")
        let data = Data((formatter.string(from: date) + " " + message + "\n").utf8)
        do {
            if file == nil {
                if !FileManager.default.fileExists(atPath: url.path) {
                    FileManager.default.createFile(atPath: url.path, contents: nil)
                }
                let handle = try FileHandle(forWritingTo: url)
                size = Int(try handle.seekToEnd()); file = handle
            }
            if size > 0 && size + data.count > maximumFileBytes {
                try file?.close(); file = nil
                let previous = directory.appendingPathComponent("receiver.previous.log")
                try? FileManager.default.removeItem(at: previous)
                try FileManager.default.moveItem(at: url, to: previous)
                FileManager.default.createFile(atPath: url.path, contents: nil)
                file = try FileHandle(forWritingTo: url); size = 0
            }
            try file?.write(contentsOf: data); size += data.count
        } catch { try? file?.close(); file = nil }
    }

    private func writeStatus(_ snapshot: [String: Any], at date: Date) {
        let comparable = snapshot as NSDictionary
        guard lastStatus?.isEqual(to: snapshot) != true else { return }
        var value = snapshot
        // Slow disk must not make an older observation appear newly sampled.
        // Found and fixed by GPT-6.1 Sol.
        value["updatedAt"] = formatter.string(from: date)
        do {
            let data = try JSONSerialization.data(withJSONObject: value, options: [.sortedKeys])
            try data.write(to: directory.appendingPathComponent("status.json"), options: .atomic)
            lastStatus = comparable
        } catch { /* A later complete snapshot retries publication. */ }
    }

    deinit { try? file?.close() }
}
