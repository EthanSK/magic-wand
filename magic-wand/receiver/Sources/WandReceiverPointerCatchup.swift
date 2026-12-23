import Foundation
import CoreGraphics

extension WandReceiver {
    /// Fresh steps are not combined. Late steps already in this transport
    /// delivery accumulate one bounded endpoint, with no timer or extra wait.
    /// Ethan calls this "summing the net result" rather than playing it back.
    /// — GPT-6.1 Sol
    func catchUpPointerMove(dx: Int, dy: Int, from point: CGPoint) -> (point: CGPoint, handled: Bool) {
        // No clock read or empty queue flush per ordinary pointer event.
        // Still settle an old endpoint if the option was just turned off.
        guard hasPointerPlayback || hasPointerCatchup || pointerCatchup.pending else{return (point,false)}
        let now=ProcessInfo.processInfo.systemUptime
        if hasPointerPlayback && isSense && !screenshot.ownsPointer {
            return (playPointerMove(dx:dx,dy:dy,now:now),true)
        }
        guard hasPointerCatchup, isSense,
              pointerCatchup.accepts(sampleTime:pointerCatchupSampleTime,now:now) else {
            let hadPending=pointerCatchup.pending
            flushPointerCatchup()
            return (hadPending ? currentPointerOrigin():point,false)
        }
        // The rejected output-interpolation trial must never pace old input.
        cancelPointerInterpolation()
        let base=pointerCatchup.targetPoint ?? point
        let target=WandPointerBounds.clamp(CGPoint(x:base.x+CGFloat(dx),y:base.y+CGFloat(dy)),to:pointerDisplays)
        pointerCatchup.append(from:base,target:target,buttons:buttons)
        return (target,true)
    }

    func flushPointerCatchup() {
        // A new action must never receive an old path after the user lets go.
        if hasPointerPlayback {cancelPointerPlayback()}
        guard let move=pointerCatchup.take() else { return }
        let actual=currentPointerOrigin(),hasDeliveryPoint=deliveryPoint != nil
        // A real mouse/trackpad or another owner moved meanwhile: discard the
        // unposted target rather than overwriting the newer position.
        guard actual==move.from, buttons==move.buttons else { if hasDeliveryPoint { deliveryPoint=actual }; return }
        if move.from != move.target { emitPointerMovement(from:move.from,to:move.target) }
        pointerCatchupCombined += max(0,move.count-1)
        if hasDeliveryPoint { deliveryPoint=move.target }
    }

    func cancelPointerCatchup() {
        if hasPointerPlayback {cancelPointerPlayback()}
        if pointerCatchup.pending { deliveryPoint=nil }
        pointerCatchup.cancel()
    }

    func pointerCatchupButtonPoint(next: Int) -> CGPoint? {
        if next != buttons && hasPointerPlayback {
            cancelPointerPlayback()
            return currentPointerOrigin()
        }
        guard next != buttons, pointerCatchup.pending else { return nil }
        flushPointerCatchup()
        return currentPointerOrigin()
    }
}

extension WandReceiver {
    func cancelPointerPlayback() {
        if pointerPlayback.pending {deliveryPoint=nil}
        pointerPlaybackTimer?.invalidate();pointerPlaybackTimer=nil
        pointerPlayback.cancel()
    }
    func playPointerMove(dx:Int,dy:Int,now:Double)->CGPoint {
        let actual=currentPointerOrigin()
        if pointerPlayback.lastPosted != actual || pointerPlayback.buttons != buttons {cancelPointerPlayback()}
        let origin=pointerPlayback.target ?? actual
        let target=WandPointerBounds.clamp(CGPoint(x:origin.x+CGFloat(dx),y:origin.y+CGFloat(dy)),to:pointerDisplays)
        let points=pointerPlayback.enqueue(from:origin,to:target,sample:pointerCatchupSampleTime,now:now,buttons:buttons)
        postPlayback(points,from:actual)
        return target
    }
    func postPlayback(_ points:[CGPoint],from start:CGPoint) {
        var point=start
        for next in points {
            emitPointerMovement(from:point,to:next)
            point=next
        }
        guard let due=pointerPlayback.nextDue else {
            pointerPlaybackTimer?.invalidate();pointerPlaybackTimer=nil
            return
        }
        guard pointerPlaybackTimer==nil else{return}
        let wait=max(0,due-ProcessInfo.processInfo.systemUptime)
        pointerPlaybackTimer=WandRunLoop.commonTimer(interval:wait,repeats:false) { [weak self] timer in
            guard let self,self.pointerPlaybackTimer===timer else{return}
            self.pointerPlaybackTimer=nil
            self.tickPointerPlayback()
        }
    }
    func tickPointerPlayback(now:Double=ProcessInfo.processInfo.systemUptime) {
        let actual=currentPointerOrigin()
        guard hasPointerPlayback,isSense,ready,!restoring,!actionPause.paused,!recordingPointerPaused,
              !scrollActive,!screenshot.ownsPointer,pointerInputPolicy.allowsPointer(at:now),
              pointerInputPolicy.permitsPointer(hudOpen:hudSession, operating:hudButtonHeld || hudEntryPress || pointerInHUD, allowHeldPointer:hasPointerDuringHUD),
              pointerPlayback.lastPosted==actual,pointerPlayback.buttons==buttons else {cancelPointerPlayback();return}
        let points=pointerPlayback.take(at:now)
        postPlayback(points,from:actual)
    }
}
