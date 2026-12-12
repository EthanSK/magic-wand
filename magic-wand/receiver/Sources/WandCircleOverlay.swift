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
                        let success=image.map { WandScreenshotFile.save($0, bounds:rect) } ?? false
                        DispatchQueue.main.async { self.flash(rect,success:success) }
                    }
                }
            } else {self.flash(rect,success:false)}
        }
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

/// Ethan's “normal screenshot”. Agent Flow recognises capture metadata, not
/// the filename. Leave attachment and its recording window to the existing
/// watcher so a circle never pastes into the front app. — GPT-6.3 Astra
enum WandScreenshotFile {
    static func save(_ image:CGImage, bounds:CGRect) -> Bool {
        let location=UserDefaults.standard.persistentDomain(forName:"com.apple.screencapture")?["location"] as? String
        let folder:URL
        if let location,!location.isEmpty {
            folder=URL(fileURLWithPath:(location as NSString).expandingTildeInPath,isDirectory:true)
        } else if let desktop=FileManager.default.urls(for:.desktopDirectory,in:.userDomainMask).first {folder=desktop}
        else {return false}
        return write(image, bounds:bounds, in:folder, at:Date()) != nil
    }

    static func write(_ image:CGImage, bounds:CGRect, in folder:URL, at date:Date) -> URL? {
        let data=NSMutableData()
        guard let dest=CGImageDestinationCreateWithData(data,"public.png" as CFString,1,nil) else{return nil}
        // macOS also embeds this comment. It survives copying to a volume
        // without extended attributes and is the watcher's metadata fallback.
        let exif=[kCGImagePropertyExifUserComment:"Screenshot"]
        CGImageDestinationAddImage(dest,image,[kCGImagePropertyExifDictionary:exif] as CFDictionary)
        guard CGImageDestinationFinalize(dest) else{return nil}

        // Only expose a PNG after the pixels and metadata are complete.
        // A second capture in the same second must never replace the first.
        let staging=folder.appendingPathComponent(".wand-"+UUID().uuidString+".tmp")
        do {try (data as Data).write(to:staging,options:.withoutOverwriting)}
        catch {return nil}
        defer {try? FileManager.default.removeItem(at:staging)}
        func tag(_ name:String,_ value:Any) {
            guard let bytes=try? PropertyListSerialization.data(fromPropertyList:value,format:.binary,options:0) else{return}
            _=bytes.withUnsafeBytes { buffer in
                setxattr(staging.path,"com.apple.metadata:"+name,buffer.baseAddress,buffer.count,0,XATTR_NOFOLLOW)
            }
        }
        tag("kMDItemScreenCaptureGlobalRect",[bounds.minX,bounds.minY,bounds.width,bounds.height].map(Double.init))
        tag("kMDItemScreenCaptureType","selection")
        tag("kMDItemIsScreenCapture",true)
        let formatter=DateFormatter()
        formatter.locale=Locale(identifier:"en_US_POSIX")
        formatter.dateFormat="yyyy-MM-dd 'at' HH.mm.ss"
        let stem="Screenshot "+formatter.string(from:date)
        for index in 1...100 {
            let suffix=index == 1 ? "" : " (\(index))"
            let url=folder.appendingPathComponent(stem+suffix+".png")
            if renamex_np(staging.path,url.path,UInt32(RENAME_EXCL)) == 0 {return url}
            if errno != EEXIST {return nil}
        }
        return nil
    }
}
