import Foundation
import CoreGraphics

extension WandReceiver {
    /// Fresh steps are not combined. Late steps already in this transport
    /// delivery accumulate one bounded endpoint, with no timer or extra wait.
    /// Ethan calls this "summing the net result" rather than playing it back.
    /// — GPT-6.1 Sol
    func catchUpPointerMove(dx: Int, dy: Int, from point: CGPoint) -> (point: CGPoint, handled: Bool) {
        let now=ProcessInfo.processInfo.systemUptime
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
        if pointerCatchup.pending { deliveryPoint=nil }
        pointerCatchup.cancel()
    }

    func pointerCatchupButtonPoint(next: Int) -> CGPoint? {
        guard next != buttons, pointerCatchup.pending else { return nil }
        flushPointerCatchup()
        return currentPointerOrigin()
    }
}
