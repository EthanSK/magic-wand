import AppKit
import ScreenCaptureKit
import ImageIO

extension WandReceiver {
    /// D9 is still a wire channel on the Sense. Only an actual new press may
    /// take the screenshot pointer. Reconnects and restored short taps cannot.
    func circleKey(wasDown:Bool,down:Bool,other:Int,at now:Double) {
        let eligible=ready && !restoring && !actionPause.paused && !hudSession && !hudButtonHeld &&
            !scrollActive && !heldScroll.active && !pointerRouter.mouseButtonHeld && buttons==0 &&
            !screenshotActive && selectedReviewMode==nil && other==0 && debugControlFlags[.circleScreenshot]==true
        if let trace=screenshot.trace {
            let valid=eligible && screenshot.expired(now:now)==nil
            if valid && down {return}
            trace.finish(capture:valid && wasDown && !down)
            endScreenshot(reason:valid ? "circle released":"circle cancelled",contextActive:false)
        } else if down && !wasDown && eligible && screenshot.phase == .idle && !pointerDisplays.isEmpty {
            guard let trace=circleOverlay.start(at:currentPointerOrigin(),displays:pointerDisplays) else{return}
            screenshot.beginTrace(trace,now:now)
            takeScreenshotPointer(follow:"moveLatched")
        }
    }

    func restoreCircleFollow() {
        guard ready,!restoring,!actionPause.paused else{return}
        appliedSenseTouch=nil
        refreshSenseTouchFollowing()
    }
}

/// Geometry uses the same top-left desktop coordinates as CGEvent and
/// SCScreenshotManager. Only the view converts into each screen's local frame.
private final class WandTraceView:NSView {
    let origin:CGPoint
    var points=[CGPoint]()
    var rectangle:CGRect?
    var failed=false
    override var isFlipped:Bool {true}
    init(screen:NSScreen,top:CGFloat) {
        origin=CGPoint(x:screen.frame.minX,y:top-screen.frame.maxY)
        super.init(frame:CGRect(origin:.zero,size:screen.frame.size))
    }
    required init?(coder:NSCoder){nil}
    override func draw(_ dirtyRect:NSRect) {
        NSColor.clear.setFill();dirtyRect.fill(using:.copy)
        func local(_ p:CGPoint)->CGPoint {CGPoint(x:p.x-origin.x,y:p.y-origin.y)}
        let shape=NSBezierPath()
        if let rect=rectangle {
            let box=rect.offsetBy(dx:-origin.x,dy:-origin.y)
            shape.appendRect(box.insetBy(dx:1,dy:1))
            if failed {shape.move(to:box.origin);shape.line(to:CGPoint(x:box.maxX,y:box.maxY))}
        } else if let point=points.first {
            shape.move(to:local(point))
            for p in points.dropFirst() {shape.line(to:local(p))}
            if let last=points.last {let p=local(last);shape.appendOval(in:CGRect(x:p.x-4,y:p.y-4,width:8,height:8))}
        }
        shape.lineJoinStyle = .round;shape.lineCapStyle = .round
        NSColor.black.withAlphaComponent(0.7).setStroke();shape.lineWidth=4;shape.stroke()
        (failed ? NSColor.systemOrange:rectangle==nil ? NSColor.cyan:NSColor.systemGreen).setStroke()
        shape.lineWidth=2;shape.stroke()
    }
}

final class WandCircleOverlay {
    // At most one capture and one replaceable pending paint, even on a busy Mac.
    private let available=DispatchSemaphore(value:1)
    private let paintSlot=DispatchSemaphore(value:1)
    private var panels=[(NSPanel,WandTraceView)]()
    func start(at origin:CGPoint,displays:[CGRect])->WandCircleTrace? {
        guard available.wait(timeout:.now()) == .success else{return nil}
        let path=WandCircleTrace(origin:origin,displays:displays) { [self] bounds in
            DispatchQueue.main.async { self.finish(bounds) }
        }
        path.paint={ [weak self] points in
            guard let self,self.paintSlot.wait(timeout:.now()) == .success else{return}
            DispatchQueue.main.async {
                defer {self.paintSlot.signal()}
                self.paint(points)
            }
        }
        let initial=path.points
        DispatchQueue.main.async { self.paint(initial) }
        return path
    }
    private func paint(_ points:[CGPoint]) {
        if panels.isEmpty,let first=NSScreen.screens.first {
            for screen in NSScreen.screens {
                let view=WandTraceView(screen:screen,top:first.frame.maxY)
                let p=NSPanel(contentRect:screen.frame,styleMask:[.borderless,.nonactivatingPanel],
                              backing:.buffered,defer:false,screen:nil)
                p.backgroundColor = .clear;p.isOpaque=false;p.hasShadow=false;p.ignoresMouseEvents=true
                p.hidesOnDeactivate=false;p.collectionBehavior=[.canJoinAllSpaces,.fullScreenAuxiliary,.ignoresCycle]
                p.level = .screenSaver;p.contentView=view;p.setFrame(screen.frame,display:false)
                p.orderFrontRegardless();panels.append((p,view))
            }
        }
        for (_,view) in panels {view.points=points;view.needsDisplay=true}
    }
    private func clear() {
        for (panel,_) in panels {panel.orderOut(nil)}
        panels.removeAll();available.signal()
    }
    private func finish(_ rect:CGRect?) {
        guard let rect,!panels.isEmpty else{clear();return}
        // Remove our ink before asking the window server for the rectangle.
        for (panel,view) in panels {panel.orderOut(nil);view.points=[]}
        CATransaction.flush()
        DispatchQueue.main.async {
            if #available(macOS 15.2,*) {
                SCScreenshotManager.captureImage(in:rect) {image,_ in
                    DispatchQueue.global(qos:.utility).async {
                        let success=image.map(Self.save) ?? false
                        DispatchQueue.main.async { self.flash(rect,success:success) }
                    }
                }
            } else {self.flash(rect,success:false)}
        }
    }
    private static func save(_ image:CGImage)->Bool {
        let fm=FileManager.default
        let location=UserDefaults.standard.persistentDomain(forName:"com.apple.screencapture")?["location"] as? String
        let folder:URL
        if let location,!location.isEmpty {
            folder=URL(fileURLWithPath:(location as NSString).expandingTildeInPath,isDirectory:true)
        } else if let desktop=fm.urls(for:.desktopDirectory,in:.userDomainMask).first {folder=desktop}
        else {return false}
        let data=NSMutableData()
        guard let dest=CGImageDestinationCreateWithData(data,"public.png" as CFString,1,nil) else{return false}
        CGImageDestinationAddImage(dest,image,nil)
        guard CGImageDestinationFinalize(dest) else{return false}
        let url=folder.appendingPathComponent("Wand Screenshot "+UUID().uuidString+".png")
        do {try (data as Data).write(to:url,options:.withoutOverwriting);return true}
        catch {return false}
    }
    private func flash(_ bounds:CGRect,success:Bool) {
        log("CIRCLE_SCREENSHOT",success ? "saved":"capture or save failed")
        for (panel,view) in panels {
            view.rectangle=bounds;view.failed = !success
            view.needsDisplay=true;view.displayIfNeeded()
            panel.orderFrontRegardless()
        }
        NSAnimationContext.runAnimationGroup { context in
            context.duration=0.55
            for (panel,_) in panels {panel.animator().alphaValue=0}
        } completionHandler: {self.clear()}
    }
}
