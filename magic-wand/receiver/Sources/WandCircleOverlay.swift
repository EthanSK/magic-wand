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
            guard let trace=circleOverlay.start(at:currentPointerOrigin(),displays:pointerDisplays,rainbow:debugControlFlags[.rainbowScreenshot] ?? false,showsCursor:debugControlFlags[.screenshotCursor] == true) else{return}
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

/// Screen coordinates in the receiver always have a top-left origin. Keep
/// the path, the selection and the animation in those same coordinates.
struct WandStroke {
    let points:[CGPoint]
    let start:Int?
    static let paletteSize=828
    static let empty=Self(points:[],start:nil)
    // Advance through the bright ring only as the path grows. Reuse its
    // swatches across strokes. A still hand never starts a paint timer.
    static let colors:[NSColor]=(0..<paletteSize).map { i in
        NSColor(calibratedHue:CGFloat(i)/CGFloat(paletteSize),saturation:138.0/250,brightness:250.0/255,alpha:1)
    }
    static func pieces(_ points:[CGPoint],limit:Int)->[(Int,Int)] {
        guard points.count>=2 else{return []}
        let stride=max(1,(points.count-2)/limit+1)
        return Swift.stride(from:0,to:points.count-1,by:stride).map{($0,min($0+stride,points.count-1))}
    }
    func color(_ i:Int)->NSColor {
        guard let start else{return .cyan}
        let span=max(1,points.count-1)
        return Self.colors[(start+min(300,span*2)+i*Self.paletteSize/span)%Self.paletteSize]
    }
}

private final class WandInkView:NSView {
    var origin=CGPoint.zero
    var ink=WandStroke.empty
    override var isFlipped:Bool {true}
    func local(_ p:CGPoint)->CGPoint {CGPoint(x:p.x-origin.x,y:p.y-origin.y)}
    override func draw(_ dirtyRect:NSRect) {
        NSColor.clear.setFill();dirtyRect.fill(using:.copy)
        let points=ink.points
        guard let first=points.first,let last=points.last else{return}
        let shape=NSBezierPath()
        shape.lineJoinStyle = .round;shape.lineCapStyle = .round
        shape.move(to:local(first))
        for p in points.dropFirst() {shape.line(to:local(p))}
        let tip=local(last)
        shape.appendOval(in:CGRect(x:tip.x-4,y:tip.y-4,width:8,height:8))
        NSColor.black.withAlphaComponent(0.7).setStroke();shape.lineWidth=4;shape.stroke()
        shape.lineWidth=2
        if ink.start==nil {NSColor.cyan.setStroke();shape.stroke();return}
        for (a,b) in WandStroke.pieces(points,limit:96) {
            shape.removeAllPoints();shape.move(to:local(points[a]))
            for i in (a+1)...b {shape.line(to:local(points[i]))}
            ink.color(a).setStroke();shape.stroke()
        }
        ink.color(points.count-1).setStroke()
        let dot=NSBezierPath(ovalIn:CGRect(x:tip.x-4,y:tip.y-4,width:8,height:8))
        dot.lineWidth=2;dot.stroke()
    }
}

/// Fade exactly the view Ethan drew in. A second press owns a new view,
/// even if the first image is still saving. — GPT-6.3 Astra
private final class WandTraceView:NSView {
    let origin:CGPoint
    private var current:WandInkView?
    private var pending=[UUID:WandInkView]()
    static var fadeDuration:Double {NSWorkspace.shared.accessibilityDisplayShouldReduceMotion ? 0.08:0.16}
    override var isFlipped:Bool {true}
    init(frame:CGRect,origin:CGPoint) {
        self.origin=origin
        super.init(frame:frame)
        wantsLayer=true
    }
    required init?(coder:NSCoder){nil}
    func paint(_ ink:WandStroke) {
        guard !ink.points.isEmpty else{return}
        let view=current ?? WandInkView(frame:bounds)
        if current==nil {
            view.origin=origin;view.wantsLayer=true;addSubview(view);current=view
        }
        view.ink=ink;view.needsDisplay=true
    }
    /// Ethan wants the line to stay visible until the green outline shows.
    /// Freeze this stroke, freeing the next press immediately. Two identical
    /// rectangles can have different results, so match by capture. — GPT-6.3 Astra
    func releaseInk(for shot:WandCaptureQueue.Shot?) {
        guard let view=current else{return}
        current=nil
        guard let shot else{fade(view);return}
        // Retain only the painted region while waiting for the save. Include
        // the tip and border, keeping drawing coordinates fixed across screens.
        let box=shot.rect.offsetBy(dx:-origin.x,dy:-origin.y)
        let visible=bounds.intersection(box.insetBy(dx:-7,dy:-7).integral)
        guard !visible.isEmpty else{view.removeFromSuperview();return}
        view.frame=visible;view.bounds=visible
        view.needsDisplay=true
        pending[shot.id]=view
    }
    private func fade(_ layer:CALayer,duration:Double) {
        let fade=CABasicAnimation(keyPath:"opacity")
        fade.fromValue=1;fade.toValue=0;fade.duration=duration
        layer.add(fade,forKey:"fade")
    }
    private func fade(_ view:WandInkView) {
        guard let layer=view.layer else{view.removeFromSuperview();return}
        let duration=Self.fadeDuration
        view.alphaValue=0
        fade(layer,duration:duration)
        DispatchQueue.main.asyncAfter(deadline:.now()+duration) {view.removeFromSuperview()}
    }
    func finish(_ shot:WandCaptureQueue.Shot,success:Bool) {
        // Begin the fade in the same display update as the actual result,
        // including a queued result or a failed save. Never flash success early.
        CATransaction.begin();CATransaction.setDisableActions(true)
        defer {
            if let view=pending.removeValue(forKey:shot.id) {fade(view)}
            CATransaction.commit()
        }
        let box=shot.rect.offsetBy(dx:-origin.x,dy:-origin.y)
        guard bounds.intersects(box),let layer else{return}
        let outline=CAShapeLayer(),path=CGMutablePath()
        path.addRect(box.insetBy(dx:1,dy:1))
        if !success {path.move(to:box.origin);path.addLine(to:CGPoint(x:box.maxX,y:box.maxY))}
        outline.path=path;outline.strokeColor=(success ? NSColor.systemGreen:NSColor.systemOrange).cgColor
        outline.fillColor=nil;outline.lineWidth=2;outline.lineJoin = .round
        outline.shadowColor=NSColor.black.cgColor;outline.shadowOpacity=0.8
        outline.shadowRadius=1;outline.shadowOffset = .zero
        outline.opacity=0;layer.addSublayer(outline)
        fade(outline,duration:0.55)
        DispatchQueue.main.asyncAfter(deadline:.now()+0.56) {outline.removeFromSuperlayer()}
    }
}

/// Serialize files and results. Drawing never waits for the previous save.
final class WandCaptureQueue {
    // Keep Ethan’s pointer choice with each stroke, including queued captures.
    struct Shot {let rect:CGRect;let id=UUID();var showsCursor=false}
    private var waiting=[Shot]()
    private(set) var taking=false
    var capture:((Shot,@escaping (Bool)->Void)->Void)?
    var report:(Shot,Bool)->Void={_,_ in}
    func submit(_ shot:Shot){
        waiting.append(shot)
        next()
    }
    private func next(){
        guard !taking,!waiting.isEmpty,let capture else{return}
        let shot=waiting.removeFirst()
        taking=true
        capture(shot){[weak self] success in
            guard let self else{return}
            self.taking=false
            self.report(shot,success)
            self.next()
        }
    }
}

final class WandCircleOverlay {
    private let paintSlot=DispatchSemaphore(value:1)
    private var panels=[(NSPanel,WandTraceView)]()
    private var ink=WandStroke.empty
    private var fading=0
    private var results=[(WandCaptureQueue.Shot,Bool)]()
    private var showingResult=false
    private lazy var shots:WandCaptureQueue = {
        let queue=WandCaptureQueue()
        queue.capture={ [weak self] shot,complete in
            guard #available(macOS 15.2,*),let self,!self.panels.isEmpty else{complete(false);return}
            let excluded=Set(self.panels.compactMap{CGWindowID(exactly:$0.0.windowNumber)})
            guard excluded.count==self.panels.count else{complete(false);return}
            Task.detached(priority:.userInitiated) {
                let image=try? await WandScreenRegion.image(shot.rect,excluding:excluded,showsCursor:shot.showsCursor)
                let success=image.map{WandScreenshotFile.save($0,bounds:shot.rect)} ?? false
                DispatchQueue.main.async {complete(success)}
            }
        }
        queue.report={ [weak self] shot,success in
            log("CIRCLE_SCREENSHOT",success ? "saved":"capture or save failed")
            self?.results.append((shot,success))
            self?.presentNext()
        }
        return queue
    }()
    func start(at origin:CGPoint,displays:[CGRect],rainbow:Bool,showsCursor:Bool)->WandCircleTrace? {
        let hue=rainbow ? Int.random(in:0..<WandStroke.paletteSize):nil
        let path=WandCircleTrace(origin:origin,displays:displays) { [self] bounds,points in
            let final=WandStroke(points:points,start:hue)
            DispatchQueue.main.async {
                self.ink=final
                self.render()
                let shot=bounds.map {WandCaptureQueue.Shot(rect:$0,showsCursor:showsCursor)}
                for (_,view) in self.panels {view.releaseInk(for:shot)}
                self.ink = .empty
                if let shot {
                    self.shots.submit(shot)
                } else {
                    // Cancelled and too-small strokes have no result to wait for.
                    self.fading+=1
                    DispatchQueue.main.asyncAfter(deadline:.now()+WandTraceView.fadeDuration) {
                        self.fading-=1;self.render()
                    }
                }
            }
        }
        path.paint={ [weak self] points in
            guard let self,self.paintSlot.wait(timeout:.now()) == .success else{return}
            DispatchQueue.main.async {
                defer {self.paintSlot.signal()}
                self.ink=WandStroke(points:points,start:hue);self.render()
            }
        }
        path.paint?(path.points)
        return path
    }
    private func render() {
        if ink.points.isEmpty && fading==0 && !shots.taking && results.isEmpty {
            for (panel,_) in panels {panel.orderOut(nil)}
            panels.removeAll();return
        }
        if panels.isEmpty,let first=NSScreen.screens.first {
            for screen in NSScreen.screens {
                let view=WandTraceView(frame:CGRect(origin:.zero,size:screen.frame.size),
                                       origin:CGPoint(x:screen.frame.minX,y:first.frame.maxY-screen.frame.maxY))
                let p=NSPanel(contentRect:screen.frame,styleMask:[.borderless,.nonactivatingPanel],
                              backing:.buffered,defer:false,screen:nil)
                p.animationBehavior = .none;p.backgroundColor = .clear;p.isOpaque=false;p.hasShadow=false;p.ignoresMouseEvents=true
                p.hidesOnDeactivate=false;p.collectionBehavior=[.canJoinAllSpaces,.fullScreenAuxiliary,.ignoresCycle]
                p.level = .screenSaver;p.contentView=view;p.setFrame(screen.frame,display:false)
                panels.append((p,view))
            }
        }
        for (panel,view) in panels {
            view.paint(ink)
            if !panel.isVisible {view.displayIfNeeded();panel.orderFrontRegardless()}
        }
    }
    private func presentNext() {
        guard !showingResult,!results.isEmpty else{return}
        showingResult=true
        let (shot,success)=results.removeFirst()
        // A fast batch can finish together. Give each result its own onset.
        DispatchQueue.main.asyncAfter(deadline:.now()+0.20) { [weak self] in
            self?.showingResult=false;self?.presentNext()
        }
        fading+=1;render()
        for (_,view) in panels {view.finish(shot,success:success)}
        DispatchQueue.main.asyncAfter(deadline:.now()+0.56){[weak self] in
            guard let self else{return}
            self.fading-=1;self.render()
        }
    }
}

/// Exclude the drawing and the previous result at capture time. Ordering
/// windows out and back races the compositor on rapid strokes. — GPT-6.3 Astra
@available(macOS 15.2,*)
enum WandScreenRegion {
    static func image(_ rect:CGRect,excluding ids:Set<CGWindowID>,showsCursor:Bool) async throws ->CGImage? {
        let content=try await SCShareableContent.excludingDesktopWindows(false,onScreenWindowsOnly:false)
        let overlays=content.windows.filter{ids.contains($0.windowID)}
        let owner=content.applications.first{$0.processID==getpid()}
        let otherWindows=content.windows.filter{$0.owningApplication?.processID==getpid() && !ids.contains($0.windowID)}
        var tiles=[(CGRect,CGImage)]()
        var scale:CGFloat=1
        for display in content.displays {
            let frame=CGDisplayBounds(display.displayID)
            let tile=frame.intersection(rect)
            guard !tile.isEmpty else{continue}
            let filter:SCContentFilter
            if overlays.count==ids.count {
                filter=SCContentFilter(display:display,excludingWindows:overlays)
            } else if let owner {
                // A just-created panel may not appear in the window list yet.
                filter=SCContentFilter(display:display,excludingApplications:[owner],exceptingWindows:otherWindows)
            } else {return nil}
            filter.includeMenuBar=true
            let config=SCStreamConfiguration()
            config.sourceRect=tile.offsetBy(dx:-frame.minX,dy:-frame.minY)
            let density=CGFloat(filter.pointPixelScale)
            scale=max(scale,density)
            config.width=max(1,Int((tile.width*density).rounded()))
            config.height=max(1,Int((tile.height*density).rounded()))
            config.showsCursor=showsCursor
            let image=try await SCScreenshotManager.captureImage(contentFilter:filter,configuration:config)
            if tile==rect {return image}
            tiles.append((tile,image))
        }
        return composite(tiles,rect:rect,scale:scale)
    }

    static func composite(_ tiles:[(CGRect,CGImage)],rect:CGRect,scale:CGFloat)->CGImage? {
        guard !tiles.isEmpty,let canvas=CGContext(data:nil,width:Int(ceil(rect.width*scale)),
            height:Int(ceil(rect.height*scale)),bitsPerComponent:8,bytesPerRow:0,
            space:CGColorSpaceCreateDeviceRGB(),bitmapInfo:CGImageAlphaInfo.premultipliedLast.rawValue) else{return nil}
        canvas.scaleBy(x:scale,y:scale)
        for (tile,image) in tiles {
            canvas.draw(image,in:CGRect(x:tile.minX-rect.minX,y:rect.maxY-tile.maxY,width:tile.width,height:tile.height))
        }
        return canvas.makeImage()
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
