import Foundation
import CoreGraphics
import Darwin

/// Passive mouse observation on its own run loop. Own wand posts never enter
/// AppKit's global-monitor delivery path. No event is consumed or changed.
final class WandPointerObservation {
    private let onExternal:(CGEvent)->Void
    private let ownerPID:Int64
    private let lock=NSLock()
    private var tap:CFMachPort?,source:CFRunLoopSource?,runLoop:CFRunLoop?
    private var stopped=false
    init(ownerPID:Int64=Int64(getpid()),onExternal:@escaping (CGEvent)->Void) {
        self.ownerPID=ownerPID;self.onExternal=onExternal
    }
    func start()->Bool {
        guard CGPreflightListenEventAccess() else{return false}
        let types:[CGEventType]=[.mouseMoved,.leftMouseDragged,.rightMouseDragged,.otherMouseDragged]
        let mask=types.reduce(CGEventMask(0)){$0 | (CGEventMask(1)<<$1.rawValue)}
        guard let tap=CGEvent.tapCreate(tap:.cgSessionEventTap,place:.headInsertEventTap,options:.listenOnly,
            eventsOfInterest:mask,callback:{ _,type,event,context in
                if let context {Unmanaged<WandPointerObservation>.fromOpaque(context).takeUnretainedValue().receive(type,event)}
                return Unmanaged.passUnretained(event)
            },userInfo:Unmanaged.passUnretained(self).toOpaque()),
              let source=CFMachPortCreateRunLoopSource(kCFAllocatorDefault,tap,0) else{return false}
        self.tap=tap;self.source=source
        let thread=Thread { [self] in
            let loop=CFRunLoopGetCurrent()
            lock.lock();runLoop=loop;let shouldStop=stopped;lock.unlock()
            guard !shouldStop else{return}
            CFRunLoopAddSource(loop,source,.commonModes)
            CGEvent.tapEnable(tap:tap,enable:true)
            CFRunLoopRun()
            CFRunLoopRemoveSource(loop,source,.commonModes)
            lock.lock();runLoop=nil;lock.unlock()
        }
        thread.name="Wand physical mouse observation";thread.qualityOfService = .userInteractive;thread.start()
        return true
    }
    // Internal so inert fixtures can check filtering without installing an event tap.
    func receive(_ type:CGEventType,_ event:CGEvent) {
        if type == .tapDisabledByTimeout {if let tap {CGEvent.tapEnable(tap:tap,enable:true)};return}
        guard type == .mouseMoved || type == .leftMouseDragged || type == .rightMouseDragged || type == .otherMouseDragged,
              event.getIntegerValueField(.eventSourceUnixProcessID) != ownerPID,let copy=event.copy() else{return}
        lock.lock();let isStopped=stopped;lock.unlock()
        guard !isStopped else{return}
        WandInputLane.shared.async { [weak self] in
            guard let self else{return}
            self.lock.lock();let isStopped=self.stopped;self.lock.unlock()
            if !isStopped {self.onExternal(copy)}
        }
    }
    func stop() {
        lock.lock();stopped=true;let loop=runLoop,tap=tap;lock.unlock()
        if let tap {CGEvent.tapEnable(tap:tap,enable:false);CFMachPortInvalidate(tap)}
        if let loop {CFRunLoopStop(loop);CFRunLoopWakeUp(loop)}
    }
    deinit {stop()}
}
