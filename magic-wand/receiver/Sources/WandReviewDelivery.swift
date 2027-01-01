// Review changes and Stage files share one selection. A URL open only tells us
// Launch Services accepted it, not that Better Git received the movement.
// The URL now opens one private connection for the selection. Never resend a
// step, silently start a second selection, or switch transports mid-hold.
import Foundation
import Darwin

final class WandReviewDelivery {
    typealias Request = WandReviewGesture.Request
    typealias Open = (URL, @escaping (Bool) -> Void) -> Void
    private let queue = DispatchQueue(label: "com.ethansk.wand.review", qos: .userInitiated)
    private let hosts: (pid_t) -> Set<pid_t>
    private let stillActive: (pid_t) -> Bool
    private let failed: (String, String, Bool) -> Void
    private var links = [String: Link]()

    init(hosts: @escaping (pid_t) -> Set<pid_t> = WandReviewDelivery.streamHosts,
         stillActive: @escaping (pid_t) -> Bool, failed: @escaping (String, String, Bool) -> Void) {
        self.hosts = hosts; self.stillActive = stillActive; self.failed = failed
    }

    // Only a running extension host can advertise this. Installed versions on
    // disk may not be active yet. Older or mixed windows keep the original URLs.
    static func streamHosts(_ app: pid_t) -> Set<pid_t> {
        let directory = FileManager.default.homeDirectoryForCurrentUser
            .appendingPathComponent("Library/Application Support/BetterGit/active-hosts")
        return streamHosts(app, directory: directory)
    }

    static func streamHosts(_ app: pid_t, directory: URL) -> Set<pid_t> {
        // Match the start times in Better Git’s activation receipt too. A
        // dead extension host can leave a receipt and macOS reuses PIDs.
        let timestamp = DateFormatter()
        timestamp.locale = Locale(identifier: "en_US_POSIX")
        timestamp.timeZone = TimeZone(secondsFromGMT: 0)
        timestamp.dateFormat = "EEE MMM d HH:mm:ss yyyy"
        func started(_ pid: pid_t) -> String? {
            var info = proc_bsdinfo()
            let size = Int32(MemoryLayout.size(ofValue: info))
            guard proc_pidinfo(pid, PROC_PIDTBSDINFO, 0, &info, size) == size,
                  info.pbi_uid == geteuid() else { return nil }
            return timestamp.string(from: Date(timeIntervalSince1970: Double(info.pbi_start_tvsec)))
        }
        guard let codeStart = started(app),
              let names = try? FileManager.default.contentsOfDirectory(atPath: directory.path) else { return [] }
        var result = Set<pid_t>()
        for name in names where name.hasSuffix(".json") {
            let file = directory.appendingPathComponent(name)
            var stat = stat()
            guard lstat(file.path, &stat) == 0, stat.st_uid == geteuid(), stat.st_mode & S_IFMT == S_IFREG,
                  stat.st_size > 0, stat.st_size <= 4096, stat.st_mode & 0o077 == 0,
                  let data = try? Data(contentsOf: file),
                  let v = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
                  v["schemaVersion"] as? Int == 1, v["codePid"] as? pid_t == app,
                  v["codeStartTime"] as? String == codeStart,
                  let host = v["hostPid"] as? pid_t, host > 1, host != app,
                  let hostStart = started(host), v["hostStartTime"] as? String == hostStart,
                  let activation = v["activationId"] as? String, UUID(uuidString: activation) != nil,
                  name == "\(host)-\(activation).json" else { continue }
            guard (v["capabilities"] as? [String])?.contains("wand-review-stream-v2") == true else { return [] }
            result.insert(host)
        }
        return result
    }

    func submit(_ requests: [Request], app: pid_t, open: @escaping Open) {
        guard !requests.isEmpty else { return }
        queue.async { [self] in
            for packet in requests {
                if packet.phase == "begin", packet.seq == 1, links[packet.id] == nil {
                    let link = Link(id: packet.id, app: app, peers: app > 1 ? hosts(app) : [])
                    links[packet.id] = link
                    guard app > 1, stillActive(app) else { close(link, "inactive"); continue }
                    if !link.peers.isEmpty {
                        guard listen(link) else { close(link, "listener"); continue }
                        launch(link, path: "/wand-review/connect?version=2&id=\(link.id)", open: open)
                    }
                }
                guard let link = links[packet.id] else { continue }
                guard app == link.app, stillActive(app), packet.seq == link.sent + 1, link.terminal == nil else {
                    close(link, "interrupted"); continue
                }
                let path = "/wand-review/\(packet.phase)?version=1&id=\(packet.id)&seq=\(packet.seq)&direction=\(packet.direction)&mode=\(packet.mode)"
                link.sent += 1
                if packet.phase == "finish" || packet.phase == "cancel" { link.terminal = packet.phase }
                if link.peers.isEmpty {
                    launch(link, path: path, open: open)
                } else {
                    if packet.phase == "cancel" && link.peer == nil { close(link); continue }
                    link.output.append(contentsOf: (path + "\n").utf8)
                    if link.output.count > 65536 { close(link, "backlog"); continue }
                    flush(link)
                }
                if link.sent == 1 { check(link) }
            }
        }
    }

    func interrupt() {
        queue.async { [self] in
            for link in Array(links.values) { close(link) }
        }
    }

    private final class Link {
        let id: String, app: pid_t, peers: Set<pid_t>
        var listener: DispatchSourceRead?, peer: DispatchSourceRead?
        var writable: DispatchSourceWrite?
        var sent = 0, accepted = 0, terminal: String?
        var output = Data()
        var lastProgress = ProcessInfo.processInfo.systemUptime
        init(id: String, app: pid_t, peers: Set<pid_t>) { self.id = id; self.app = app; self.peers = peers }
        deinit { listener?.cancel(); peer?.cancel(); writable?.cancel() }
    }

    private func close(_ link: Link, _ reason: String? = nil) {
        guard links[link.id] === link else { return }
        links.removeValue(forKey: link.id)
        link.listener?.cancel()
        link.peer?.cancel()
        link.writable?.cancel()
        if let reason, link.terminal != "cancel" {
            failed(link.id, "\(reason) received=\(link.accepted)/\(link.sent)", link.terminal == "finish")
        }
    }

    private func launch(_ link: Link, path: String, open: Open) {
        guard let url = URL(string: "vscode://ethansk.better-git-vscode" + path) else { close(link, "URL"); return }
        open(url) { [weak self, weak link] success in
            guard let self, let link else { return }
            self.queue.async {
                if !success { self.close(link, "Code unavailable") }
                else if link.peers.isEmpty { self.receive(link, 1) }
            }
        }
    }

    // Only a fault deadline. Neither sending nor pointer input waits for a receipt.
    private func check(_ link: Link) {
        queue.asyncAfter(deadline: .now() + 0.5) { [weak self, weak link] in
            guard let self, let link, self.links[link.id] === link else { return }
            if !self.stillActive(link.app) { self.close(link, "focus changed"); return }
            if ProcessInfo.processInfo.systemUptime - link.lastProgress >= 3 {
                self.close(link, "no receipt"); return
            }
            self.check(link)
        }
    }

    private func receive(_ link: Link, _ count: Int) {
        link.accepted += count
        link.lastProgress = ProcessInfo.processInfo.systemUptime
        if link.accepted > link.sent { close(link, "unexpected receipt") }
        else if link.terminal != nil && link.accepted == link.sent { close(link) }
    }

    private func listen(_ link: Link) -> Bool {
        let directory = "/tmp/wand-review-\(geteuid())"
        var info = stat()
        guard UUID(uuidString: link.id) != nil, mkdir(directory, 0o700) == 0 || errno == EEXIST,
              lstat(directory, &info) == 0, info.st_mode & S_IFMT == S_IFDIR,
              info.st_uid == geteuid(), info.st_mode & 0o077 == 0 else { return false }
        let path = directory + "/" + link.id + ".sock"
        let fd = socket(AF_UNIX, SOCK_STREAM, 0)
        guard fd >= 0 else { return false }
        var address = sockaddr_un()
        address.sun_family = sa_family_t(AF_UNIX)
        address.sun_len = UInt8(MemoryLayout<sockaddr_un>.size)
        let bytes = Array(path.utf8) + [0]
        guard bytes.count <= MemoryLayout.size(ofValue: address.sun_path),
              fcntl(fd, F_SETFL, O_NONBLOCK) == 0, fcntl(fd, F_SETFD, FD_CLOEXEC) == 0 else { Darwin.close(fd); return false }
        withUnsafeMutableBytes(of: &address.sun_path) { $0.copyBytes(from: bytes) }
        let bound = withUnsafePointer(to: &address) {
            $0.withMemoryRebound(to: sockaddr.self, capacity: 1) { Darwin.bind(fd, $0, socklen_t(MemoryLayout<sockaddr_un>.size)) }
        }
        guard bound == 0 else { Darwin.close(fd); return false }
        guard Darwin.listen(fd, 1) == 0 else { Darwin.close(fd); unlink(path); return false }
        let source = DispatchSource.makeReadSource(fileDescriptor: fd, queue: queue)
        link.listener = source
        source.setCancelHandler { Darwin.close(fd); unlink(path) }
        source.setEventHandler { [weak self, weak link] in
            guard let self, let link, self.links[link.id] === link, link.peer == nil else { return }
            let client = accept(fd, nil, nil)
            guard client >= 0 else { if errno != EAGAIN { self.close(link, "accept") }; return }
            var uid: uid_t = 0, gid: gid_t = 0, pid: pid_t = 0, flag: Int32 = 1
            var size = socklen_t(MemoryLayout<pid_t>.size)
            guard getpeereid(client, &uid, &gid) == 0, uid == geteuid(),
                  getsockopt(client, SOL_LOCAL, LOCAL_PEERPID, &pid, &size) == 0,
                  link.peers.contains(pid), self.stillActive(link.app),
                  fcntl(client, F_SETFL, O_NONBLOCK) == 0, fcntl(client, F_SETFD, FD_CLOEXEC) == 0,
                  setsockopt(client, SOL_SOCKET, SO_NOSIGPIPE, &flag, 4) == 0 else {
                Darwin.close(client); self.close(link, "host changed"); return
            }
            link.listener?.cancel()
            let peer = DispatchSource.makeReadSource(fileDescriptor: client, queue: self.queue)
            link.peer = peer
            peer.setCancelHandler { Darwin.close(client) }
            peer.setEventHandler { [weak self, weak link] in
                guard let self, let link, self.links[link.id] === link else { return }
                var bytes = [UInt8](repeating: 0, count: 512)
                let count = Darwin.read(client, &bytes, bytes.count)
                if count < 0 && (errno == EAGAIN || errno == EINTR) { return }
                guard count > 0, bytes.prefix(count).allSatisfy({ $0 == 43 }) else {
                    self.close(link, "stream lost"); return
                }
                self.receive(link, count)
            }
            peer.resume()
            self.flush(link)
        }
        source.resume()
        return true
    }

    private func flush(_ link: Link) {
        guard let peer = link.peer, link.writable == nil, !link.output.isEmpty else { return }
        let fd = Int32(peer.handle)
        let count = link.output.withUnsafeBytes { Darwin.write(fd, $0.baseAddress, $0.count) }
        if count > 0 { link.output.removeFirst(count) }
        else if count == 0 || (errno != EAGAIN && errno != EINTR) { close(link, "write"); return }
        guard !link.output.isEmpty else { return }
        // A coalesced burst can exceed the local socket's write capacity.
        // Continue at the exact byte boundary, never retry an accepted command.
        let descriptor = dup(fd)
        guard descriptor >= 0 else { close(link, "capacity"); return }
        _ = fcntl(descriptor, F_SETFD, FD_CLOEXEC)
        let writable = DispatchSource.makeWriteSource(fileDescriptor: descriptor, queue: queue)
        link.writable = writable
        writable.setCancelHandler { Darwin.close(descriptor) }
        writable.setEventHandler { [weak self, weak link] in
            guard let self, let link, self.links[link.id] === link else { return }
            link.writable?.cancel()
            link.writable = nil
            self.flush(link)
        }
        writable.resume()
    }
}
