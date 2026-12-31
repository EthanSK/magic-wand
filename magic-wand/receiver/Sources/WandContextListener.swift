import Foundation
import AppKit
import Darwin

final class WandContextListener {
    private var fd:Int32 = -1
    private var source:DispatchSourceRead?
    var onBeginHandwriting:(()->Void)?
    var onHighlight: ((String, Int) -> Void)?
    var onAdjustmentRelease:((String)->Void)?
    var onChange:((Bool)->Void)?
    var onModeChange:((String?)->Void)?
    var onSelectionChange:((String?)->Void)?
    var onScreenshotChange:((Bool)->Void)?
    /// Agentic Mouse's dotted home Switch App with Command held and a live
    /// wand stream (its `switchAppAdjusting`); older apps never send it.
    var onSwitchAppAdjustingChange:((Bool)->Void)?
    private(set) var switchAppAdjusting=false
    private var reviewSelection:String?
    private var screenshotActive=false
    var onReviewChange:((String?)->Void)?
    private var reviewMode:String?
    private(set) var appMode:String?
    private var expiry:DispatchWorkItem?
    private var reported=false
    private var active=false, received=Date.distantPast
    private var appPID:Int32=0
    private let path=FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent("Library/Application Support/WandReceiver/context.sock").path
    var isFresh:Bool {Date().timeIntervalSince(received)<0.8 && kill(appPID,0)==0}
    var isActive:Bool {active && isFresh}
    private var reportedPanels=[Int]()
    var movablePanels:[Int] { isFresh ? reportedPanels : [] }
    func start() {
        var info=stat()
        if lstat(path,&info)==0 {
            guard info.st_uid==geteuid(),info.st_mode & S_IFMT == S_IFSOCK else{return}
            unlink(path)
        }
        fd=socket(AF_UNIX,SOCK_DGRAM,0);guard fd>=0 else{return}
        var address=sockaddr_un();address.sun_family=sa_family_t(AF_UNIX)
        let bytes=Array(path.utf8)+[0];guard bytes.count<=MemoryLayout.size(ofValue:address.sun_path) else{return}
        withUnsafeMutableBytes(of:&address.sun_path){$0.copyBytes(from:bytes)}
        address.sun_len=UInt8(MemoryLayout<sockaddr_un>.size)
        let result=withUnsafePointer(to:&address){$0.withMemoryRebound(to:sockaddr.self,capacity:1){bind(fd,$0,socklen_t(MemoryLayout<sockaddr_un>.size))}}
        guard result==0 else{close(fd);fd = -1;return}
        chmod(path,0o600);_=fcntl(fd,F_SETFL,O_NONBLOCK)
        let handle=fd
        let reader=DispatchSource.makeReadSource(fileDescriptor:handle,queue:WandInputLane.shared.bluetoothCallbacks)
        reader.setEventHandler{[weak self] in WandInputLane.shared.sync { self?.read(expectedFD:handle) }}
        reader.setCancelHandler { close(handle) };reader.resume();source=reader
    }
    private func read(expectedFD:Int32) {
        guard fd==expectedFD else{return}
        var bytes=[UInt8](repeating:0,count:1024)
        while true {
            let n=recv(fd,&bytes,bytes.count,0);if n<=0{return}
            guard n<=512,let v=(try? JSONSerialization.jsonObject(with:Data(bytes.prefix(n)))) as? [String:Any],
                  let version=v["version"] as? Int,
                  let pid=v["pid"] as? Int32,let time=v["sentAt"] as? Double,
                  abs(Date().timeIntervalSince1970-time)<0.8,
                  let app=NSRunningApplication(processIdentifier:pid),
                  app.bundleURL?.standardizedFileURL.path == "/Applications/AgenticMouse.app" else {continue}
            // This one-shot highlight only echoes the originating motion.
            // It cannot establish/refresh a lease or change HUD state.
            if version == 2 {
                if isActive, pid == appPID, !screenshotActive, !switchAppAdjusting,
                   let id = v["highlight"] as? String, id.utf8.count == 36,
                   let number = v["seq"] as? NSNumber, CFGetTypeID(number) != CFBooleanGetTypeID(),
                   let sequence = number as? Int, sequence > 0 {
                    onHighlight?(id, sequence)
                }
                continue
            }
            guard version == 1, let a=v["active"] as? Bool else { continue }
            // A one-shot Draw to Text handoff must belong to the wheel we
            // already know. Never accept it as a heartbeat or a new lease.
            if v["beginHandwriting"] as? Bool == true {
                if !a, isActive, pid == appPID, !screenshotActive, !switchAppAdjusting {
                    onBeginHandwriting?()
                }
                continue
            }
            active=a;appPID=pid;received=Date()
            reportedPanels=Array(((v["movableWindows"] as? [Int]) ?? []).filter{$0>0}.prefix(8))
            let rawMode=v["appMode"] as? String ?? ""
            let mode=a && !rawMode.isEmpty && rawMode.count<=32 && rawMode.allSatisfy({$0.isLetter}) ? rawMode : nil
            if mode != appMode {appMode=mode;onModeChange?(mode)}
            if reported != isActive {reported=isActive;onChange?(reported)}
            if a,let release=v["releasedAdjustment"] as? String,release.utf8.count==36 {
                onAdjustmentRelease?(release)
            }
            let rawReview = v["reviewMode"] as? String ?? ""
            let nextReview = a && ["changes","files"].contains(rawReview) ? rawReview : nil
            if nextReview != reviewMode {reviewMode=nextReview;onReviewChange?(nextReview)}
            let selection=v["reviewSelection"] as? String ?? ""
            let selected=["changes","files"].contains(selection) ? selection : nil
            if selected != reviewSelection {reviewSelection=selected;onSelectionChange?(selected)}
            let adjusting=a && (v["switchAppAdjusting"] as? Bool ?? false)
            if adjusting != switchAppAdjusting {switchAppAdjusting=adjusting;onSwitchAppAdjustingChange?(adjusting)}
            let screenshot=v["screenshotActive"] as? Bool ?? false
            if screenshot != screenshotActive {screenshotActive=screenshot;onScreenshotChange?(screenshot)}
            expiry?.cancel()
            let task=DispatchWorkItem{[weak self] in
                guard let self else{return}
                if Date().timeIntervalSince(self.received)>=0.8 {
                    if self.reported {self.reported=false;self.onChange?(false)}
                    if self.reviewMode != nil {self.reviewMode=nil;self.onReviewChange?(nil)}
                    if self.reviewSelection != nil {self.reviewSelection=nil;self.onSelectionChange?(nil)}
                    if self.screenshotActive {self.screenshotActive=false;self.onScreenshotChange?(false)}
                    if self.switchAppAdjusting {self.switchAppAdjusting=false;self.onSwitchAppAdjustingChange?(false)}
                    if self.appMode != nil {self.appMode=nil;self.onModeChange?(nil)}
                }
            }
            expiry=task;WandInputLane.shared.asyncAfter(deadline:.now()+0.9,execute:task)
        }
    }
    deinit{source?.cancel();unlink(path)}
}
