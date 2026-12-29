import Foundation
import CoreGraphics
import Darwin
import Security
import ImageIO

/// Ethan's “Agent Flow circling”. Only posted Wand moves contribute. A circle
/// around text is often an oval. Test winding about its centre, not a fit to a
/// particular radius. No dependency on the trail, frame rate or display scale.
struct WandSubjectLoops {
    struct Sample {
        let p: CGPoint, time: Double
    }
    struct Region {
        let box: CGRect, start: Double, end: Double
    }
    private struct Lap {
        let box: CGRect, sign: CGFloat, start: Double
        func matches(_ next: CGRect) -> Bool {
            let w = box.width, h = box.height
            return (0.65...1.5).contains(next.width/w) && (0.65...1.5).contains(next.height/h)
                && abs(box.midX-next.midX) < 0.26*w && abs(box.midY-next.midY) < 0.26*h
        }
    }
    private var path: [Sample] = []
    private var laps: [Lap] = []
    private var lastCheck = -1.0
    private var latched: Lap?
    private func winding(_ points: ArraySlice<Sample>, in box: CGRect) -> CGFloat? {
        guard box.width >= 24, box.height >= 24, points.count >= 10 else { return nil }
        var previous: CGPoint?, net: CGFloat = 0, length: CGFloat = 0
        for sample in points {
            let v = CGPoint(x:(sample.p.x-box.midX)*2/box.width, y:(sample.p.y-box.midY)*2/box.height)
            guard (0.42...1.66).contains(hypot(v.x,v.y)) else { return nil }
            if let a = previous {
                let turn = atan2(a.x*v.y-a.y*v.x,a.x*v.x+a.y*v.y)
                guard abs(turn) < 1.24 else { return nil }
                net += turn; length += abs(turn)
            }
            previous = v
        }
        return abs(net) > length*0.83 ? net : nil
    }
    mutating func move(_ p: CGPoint, at now: Double) -> Region? {
        if let last = path.last {
            let dt = now-last.time, d = hypot(last.p.x-p.x,last.p.y-p.y)
            if dt < 0 || dt > 0.32 || d > 380 { self = Self() }
            else if dt < 0.008 || d < 2.5 { return nil }
        }
        path.append(Sample(p:p,time:now))
        if let seen = latched {
            if seen.box.insetBy(dx:-seen.box.width*0.35,dy:-seen.box.height*0.35).contains(p) {
                path = [path.last!]; return nil
            }
            latched = nil
        }
        if now-path[0].time > 2.6 || path.count > 340 {
            path.removeFirst(min(8,path.count-1)); laps.removeAll()
        }
        guard path.count >= 10, now-lastCheck >= 0.022 else { return nil }
        lastCheck = now
        if laps.count == 2, let first = laps.first,
           let t = winding(path[...],in:laps[1].box), first.sign*t >= 1.5 * .pi {
            let a = first.box, b = laps[1].box
            let mean = CGRect(x:(a.minX+b.minX)/2,y:(a.minY+b.minY)/2,
                              width:(a.width+b.width)/2,height:(a.height+b.height)/2)
            let answer = Region(box:mean.insetBy(dx:-5,dy:-5).integral,start:first.start,end:now)
            self = Self(); latched = first; path = [Sample(p:p,time:now)]
            return answer
        }
        // An approach to a subject need not itself be part of the first lap.
        var box = CGRect(origin:p,size:.zero)
        for i in path.indices.reversed() {
            let a = path[i]
            box = box.union(CGRect(origin:a.p,size:.zero))
            guard now-a.time >= 0.29, box.width >= 24, box.height >= 24,
                  hypot((a.p.x-p.x)/box.width,(a.p.y-p.y)/box.height) <= 0.082,
                  let angle = winding(path[i...],in:box),
                  abs(angle) >= 2*CGFloat.pi-0.19 && abs(angle) < 2*CGFloat.pi+0.28 else { continue }
            let lap = Lap(box:box,sign:angle.sign == .minus ? -1 : 1,start:a.time)
            if let previous = laps.last, (!previous.matches(box) || previous.sign != lap.sign
                    || i > 8 || laps.count > 1) { laps.removeAll() }
            laps.append(lap)
            path = [Sample(p:p,time:now)]
            break
        }
        return nil
    }
}
/// Validate the opposite end of this connected local stream, before sending any
/// request or image. A process name or a PID from a notification is insufficient.
private func signedPeer(_ fd: Int32, bundle: String) -> pid_t? {
    var uid = uid_t(), gid = gid_t(), token = audit_token_t()
    var size = socklen_t(MemoryLayout.size(ofValue: token))
    guard getpeereid(fd,&uid,&gid) == 0, uid == geteuid(),
          getsockopt(fd,SOL_LOCAL,LOCAL_PEERTOKEN,&token,&size) == 0,
          size == MemoryLayout.size(ofValue:token) else { return nil }
    let bytes = withUnsafeBytes(of:token) { Data($0) }
    let none = SecCSFlags(rawValue:0)
    var own: SecCode?, installed: SecStaticCode?, info: CFDictionary?, peer: SecCode?, requirement: SecRequirement?
    guard SecCodeCopySelf(none,&own) == errSecSuccess, let own,
          SecCodeCopyStaticCode(own,none,&installed) == errSecSuccess, let installed,
          SecCodeCopySigningInformation(installed,SecCSFlags(rawValue:kSecCSSigningInformation),&info) == errSecSuccess,
          let team = (info as? [String:Any])?[kSecCodeInfoTeamIdentifier as String] as? String,
          !team.isEmpty, team.allSatisfy({$0.isLetter || $0.isNumber}),
          SecCodeCopyGuestWithAttributes(nil,[kSecGuestAttributeAudit:bytes] as CFDictionary,none,&peer) == errSecSuccess,
          let peer else { return nil }
    let rule = "anchor apple generic and identifier \"\(bundle)\" and certificate leaf[subject.OU] = \"\(team)\" and certificate leaf[field.1.2.840.113635.100.6.1.13] exists"
    var pid: pid_t = 0; size = socklen_t(MemoryLayout<pid_t>.size)
    guard SecRequirementCreateWithString(rule as CFString,none,&requirement) == errSecSuccess, let requirement,
          SecCodeCheckValidity(peer,none,requirement) == errSecSuccess,
          getsockopt(fd,SOL_LOCAL,LOCAL_PEERPID,&pid,&size) == 0, pid > 0 else { return nil }
    return pid
}

private func prepareCircleChannel(_ fd: Int32) -> Bool {
    var yes: Int32 = 1, limit = timeval(tv_sec:3,tv_usec:0)
    let width = socklen_t(MemoryLayout.size(ofValue:limit))
    return fcntl(fd,F_SETFD,FD_CLOEXEC) == 0 &&
        setsockopt(fd,SOL_SOCKET,SO_NOSIGPIPE,&yes,4) == 0 &&
        setsockopt(fd,SOL_SOCKET,SO_SNDTIMEO,&limit,width) == 0 &&
        setsockopt(fd,SOL_SOCKET,SO_RCVTIMEO,&limit,width) == 0
}

/// A fresh, single-use connection per gesture. Only the live Agent Flow
/// session can admit a crop. No files here and no watched-folder fallback.
private enum CircleDelivery {
    static func transfer(_ region: WandSubjectLoops.Region, deadline: WandShotDeadline) async -> Bool {
        guard #available(macOS 15.2,*), CGPreflightScreenCaptureAccess(),
              region.box.width * region.box.height < 16_000_000 else { return false }
        let fd = socket(AF_UNIX,SOCK_STREAM,0)
        guard fd >= 0 else { return false }
        defer { close(fd) }
        let path = FileManager.default.temporaryDirectory.appendingPathComponent("af-circling-v1.sock").path
        var addr = sockaddr_un()
        guard prepareCircleChannel(fd), path.utf8.count < MemoryLayout.size(ofValue:addr.sun_path) else { return false }
        addr.sun_family = sa_family_t(AF_UNIX)
        addr.sun_len = UInt8(MemoryLayout<sockaddr_un>.size)
        withUnsafeMutableBytes(of:&addr.sun_path) { $0.copyBytes(from:Array(path.utf8)+[0]) }
        let connected = withUnsafePointer(to:&addr) { ptr in
            ptr.withMemoryRebound(to:sockaddr.self,capacity:1) { Darwin.connect(fd,$0,socklen_t(MemoryLayout<sockaddr_un>.size)) }
        }
        guard connected == 0, let pid = signedPeer(fd,bundle:"com.ethansk.VoiceInkPlusPlus") else { return false }
        let box = region.box
        let values = [region.start,region.end,box.minX,box.minY,box.width,box.height]
        func write(_ data: Data) -> Bool {
            data.withUnsafeBytes { bytes in
                guard let base = bytes.baseAddress else { return false }
                var offset = 0
                while offset < bytes.count && deadline.active {
                    let n = send(fd,base.advanced(by:offset),bytes.count-offset,0)
                    guard n > 0 else { return false }
                    offset += n
                }
                return offset == bytes.count
            }
        }
        var answer: UInt8 = 0
        guard write(values.withUnsafeBytes {Data($0)}), recv(fd,&answer,1,0) == 1, answer == 1 else { return false }
        let valid = {
            var byte: UInt8 = 0
            return deadline.active && recv(fd,&byte,1,MSG_PEEK | MSG_DONTWAIT) < 0 && errno == EAGAIN
        }
        guard valid(), let image = try? await WandScreenRegion.image(box,excluding:[],showsCursor:false,
            deadline:deadline,recordingPeer:pid,stillRecording:valid), valid() else { return false }
        let data = NSMutableData()
        guard let destination = CGImageDestinationCreateWithData(data,"public.png" as CFString,1,nil) else { return false }
        CGImageDestinationAddImage(destination,image,nil)
        guard CGImageDestinationFinalize(destination), data.length <= 32*1024*1024, valid() else { return false }
        var size = UInt32(data.length).bigEndian
        return write(withUnsafeBytes(of:&size) { Data($0) }) && write(data as Data)
            && recv(fd,&answer,1,0) == 1 && answer == 2
    }
}

final class WandCircling {
    // Called on the input lane. A single drain consumes a bounded batch, never
    // a queue of recognition or screenshot jobs behind the actual pointer.
    private let worker = DispatchQueue(label:"wand.circling",qos:.userInitiated)
    private let lock = NSLock()
    private var epoch: UInt = 0, draining = false
    private var pending: [WandSubjectLoops.Sample] = []
    private var live: WandShotDeadline?
    private var active = false
    private var detector = WandSubjectLoops(), generation: UInt = 0
    func cancel() {
        guard active else { return }
        active = false
        lock.lock(); epoch &+= 1; pending.removeAll(keepingCapacity:true)
        let shot = live; lock.unlock()
        _ = shot?.close(false)
    }
    func post(_ p:CGPoint, at time:Double) {
        active = true
        lock.lock()
        if pending.count >= 128 { pending.removeAll(keepingCapacity:true); epoch &+= 1 }
        pending.append(.init(p:p,time:time))
        let wake = !draining
        draining = true; lock.unlock()
        if wake { worker.async { self.drain() } }
    }
    private func drain() {
        while true {
            lock.lock()
            if pending.isEmpty { draining = false; lock.unlock(); return }
            let points = pending, stamp = epoch; pending = []; lock.unlock()
            if generation != stamp { detector = .init(); generation = stamp }
            for point in points {
                guard let region = detector.move(point.p,at:point.time) else { continue }
                let deadline = WandShotDeadline()
                lock.lock()
                let take = stamp == epoch && live == nil
                if take { live = deadline }
                lock.unlock()
                guard take else { continue }
                Task.detached(priority:.userInitiated) {
                    let ok = await CircleDelivery.transfer(region,deadline:deadline)
                    self.finish(deadline,accepted:ok)
                }
                worker.asyncAfter(deadline:.now()+3) { self.finish(deadline,accepted:false) }
            }
        }
    }
    private func finish(_ shot:WandShotDeadline,accepted:Bool) {
        lock.lock(); defer {lock.unlock()}
        if live === shot { live = nil; _ = shot.close(accepted) }
    }
}
