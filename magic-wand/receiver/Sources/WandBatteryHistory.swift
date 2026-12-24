// WandReceiverSense feeds this history from the battery reports it already gets.
// The local Debug View reads the bounded file only when its chart is open. — GPT-6.3 Astra
import Foundation
import Darwin

/// Compare the last actual reading before standby with the first one back.
/// Nothing here polls the device, records motion or changes the sleep policy.
/// All sampling and file work happen outside the input lane. — GPT-6.3 Astra
final class WandBatteryHistory {
    enum Mode: String, Codable { case active, resting, deskSleep }
    enum Kind: String, Codable { case sample, connected, standby, offline, gap, paused, resumed }
    struct Entry: Codable, Equatable {
        let time: Double
        let kind: Kind
        var mode: Mode?
        var millivolts: Int?
        var percent: Int?
        var transport: String?
        var charging: Bool?
        var awakeUntil: Double?
        var wake: Bool?
    }

    private let file: URL
    private let storage = DispatchQueue(label: "wand.battery-history", qos: .utility)
    private var history: Archive?
    private var latest: Entry?
    private var connected = false, standbyRequested = false
    private var savedBoard = ""
    private let statusLock = NSLock()
    private var revision = 0, failed = false, otherBoard = false
    private(set) var enabled: Bool

    init(directory: URL, enabled: Bool) {
        file = directory.appendingPathComponent("battery-history.json")
        self.enabled = enabled
    }

    func setEnabled(_ value: Bool, at time: Double = Date().timeIntervalSince1970) {
        guard value != enabled else { return }
        enabled = value
        record { [self] in
            if !value { saveLatest() }
            latest = nil
            append(Entry(time: time, kind: value ? .resumed : .paused))
        }
    }

    func connect(board: String, wake: Bool, at time: Double = Date().timeIntervalSince1970) {
        guard board.utf8.count == 16, board.allSatisfy(\.isHexDigit) else { return }
        let logging = enabled
        record { [self] in
            latest = nil
            connected = true
            standbyRequested = false
            history?.selected = board
            // Don't write a new selection while paused, or show the last
            // Wand’s measurements under a different Wand’s live percentage.
            statusLock.lock()
            otherBoard = savedBoard != board
            revision += 1
            statusLock.unlock()
            if logging {
                // wake describes this boot. It repeats on a transport switch.
                // Only a preceding standby command makes this a paired wake.
                append(Entry(time: time, kind: .connected, wake: wake))
            }
        }
    }

    func sample(millivolts: Int, percent: Int, charging: Bool, transport: String, mode: Mode,
                awakeUntil: Double, at time: Double = Date().timeIntervalSince1970) {
        guard enabled else { return }
        let reading = Entry(time: time, kind: .sample, mode: mode, millivolts: millivolts,
                            percent: percent, transport: transport, charging: charging,
                            awakeUntil: awakeUntil > time ? awakeUntil : nil)
        record { [self] in
            guard connected else { return }
            // A sleep command alone is never proof. If the link keeps
            // sending readings, keep logging and abandon this pairing.
            if standbyRequested {
                append(Entry(time: time, kind: .gap))
                standbyRequested = false
            }
            let previous = latest
            let gap = previous.map { time - $0.time > 35 || time < $0.time } ?? false
            // At a transition keep BOTH real endpoints with their own times.
            // No interpolated battery readings across a quiet radio or Mac sleep.
            let changed = previous?.mode != mode || previous?.charging != charging ||
                previous?.transport != transport || previous?.awakeUntil != reading.awakeUntil
            if changed || gap {
                saveLatest()
                if gap { append(Entry(time: time, kind: .gap)) }
            }
            if changed || gap || time - (last?.time ?? 0) >= 300 { append(reading) }
            latest = reading
        }
    }

    func disconnect(standby: Bool = false, at time: Double = Date().timeIntervalSince1970) {
        let logging = enabled
        record { [self] in
            guard connected else { return }
            connected = standby
            if logging && !standbyRequested {
                saveLatest()
                append(Entry(time: time, kind: standby ? .standby : .offline))
            }
            latest = nil
            standbyRequested = standby
        }
    }

    var status: [String: Any] {
        statusLock.lock()
        defer { statusLock.unlock() }
        return ["revision": revision, "storageProblem": failed, "otherBoard": otherBoard]
    }

    // Called only at final shutdown or by the inert test harness. — GPT-6.3 Astra
    func flush() { storage.sync {} }

    /// IDs stay inside this private archive. A different board, update, or
    /// reconnect must never join two unrelated discharge curves. — GPT-6.3 Astra
    private struct Archive: Codable {
        var selected = ""
        var boards: [String: [Entry]] = [:]
    }
    private var dirty = false
    private var last: Entry? { history.flatMap { $0.boards[$0.selected]?.last } }
    private func append(_ entry: Entry) {
        guard let board = history?.selected, !board.isEmpty else { return }
        history?.boards[board, default: []].append(entry)
        dirty = true
    }
    private func saveLatest() {
        if let latest, last != latest { append(latest) }
    }

    private func record(_ task: @escaping () -> Void) {
        storage.async { [self] in
            do {
                if history == nil { history = try load(); savedBoard = history?.selected ?? "" }
                task()
                guard dirty, let time = last?.time else { return }
                try save(at: time)
                dirty = false
                savedBoard = history?.selected ?? ""
                statusLock.lock()
                otherBoard = false
                revision += 1
                failed = false
                statusLock.unlock()
            } catch {
                statusLock.lock()
                failed = true
                statusLock.unlock()
            }
        }
    }

    private func load() throws -> Archive {
        let fd = open(file.path, O_RDONLY | O_NOFOLLOW | O_NONBLOCK)
        if fd < 0 && errno == ENOENT { return Archive() }
        guard fd >= 0 else { throw CocoaError(.fileReadUnknown) }
        let handle = FileHandle(fileDescriptor: fd, closeOnDealloc: true)
        defer { try? handle.close() }
        var info = stat()
        guard fstat(fd, &info) == 0, info.st_uid == geteuid(), info.st_nlink == 1,
              info.st_mode & S_IFMT == S_IFREG, info.st_mode & 0o077 == 0,
              info.st_size > 0, info.st_size <= 4_194_304 else { throw CocoaError(.fileReadCorruptFile) }
        return try JSONDecoder().decode(Archive.self, from: handle.readToEnd() ?? Data())
    }

    private func save(at time: Double) throws {
        guard var archive = history else { return }
        // A normal three-day run has about 865 points. Cap noisy transitions
        // too. Prune on writes, including after a long pause or clock change.
        let start = time - 3 * 86400
        var budget = 12_000
        let order = archive.boards.keys.sorted {
            (archive.boards[$0]?.last?.time ?? 0) > (archive.boards[$1]?.last?.time ?? 0)
        }
        for board in order {
            let rows = archive.boards[board, default: []].filter { ($0.time >= start && $0.time <= time) }.suffix(budget)
            archive.boards[board] = rows.isEmpty ? nil : Array(rows)
            budget -= rows.count
        }
        history = archive
        let data = try JSONEncoder().encode(archive)
        let temporary = file.deletingLastPathComponent().appendingPathComponent(".battery-" + UUID().uuidString)
        let fd = open(temporary.path, O_WRONLY | O_CREAT | O_EXCL | O_NOFOLLOW, 0o600)
        guard fd >= 0 else { throw CocoaError(.fileWriteUnknown) }
        defer { unlink(temporary.path) }
        let handle = FileHandle(fileDescriptor: fd, closeOnDealloc: true)
        try handle.write(contentsOf: data)
        try handle.close()
        guard rename(temporary.path, file.path) == 0 else { throw CocoaError(.fileWriteUnknown) }
    }
}
