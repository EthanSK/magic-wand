import AppKit
import ScreenCaptureKit
import ImageIO

extension WandReceiver {
    /// The role router owns the top-left pin. Only an actual new press may
    /// take the screenshot pointer. Reconnects and restored short taps cannot.
    func circleKey(wasDown:Bool,down:Bool,other:Int,at now:Double) {
        // An open HUD can stay parked. A held HUD key still belongs to
        // its current operation or the two-key handwriting shortcut.
        let eligible=ready && !restoring && !actionPause.paused && !hudButtonHeld &&
            !scrollActive && !heldScroll.active && !pointerRouter.mouseButtonHeld && buttons==0 &&
            !screenshotActive && selectedReviewMode==nil && other==0 && debugControlFlags[.circleScreenshot]==true
        if let trace=screenshot.trace {
            let valid=eligible && screenshot.expired(now:now)==nil
            if valid && down {return}
            trace.finish(capture:valid && wasDown && !down)
            endScreenshot(reason:valid ? "circle released":"circle cancelled",contextActive:false)
        } else if down && !wasDown && eligible && screenshot.phase == .idle && !pointerDisplays.isEmpty {
            guard let trace=circleOverlay.start(at:currentPointerOrigin(),displays:pointerDisplays,rainbow:debugControlFlags[.rainbowScreenshot] ?? false,showsCursor:debugControlFlags[.screenshotCursor] == true,
                preview:debugControlFlags[.screenshotPreview] != false,rgb:screenshotLineColor,light:{[weak self] in self?.senseVirtual?.drawingLight($0)}) else{return}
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
    var rgb:Int=0x00FFFF
    var offset:Double=0
    var selection:CGRect?
    let id=UUID()
    static let empty=Self(points:[],start:nil)
    // Distance from the start, never the final point count. Extending a
    // doodle cannot move or recolour anything already drawn. — GPT-6.3 Astra
    static func hue(_ start:Int,_ distance:Double)->Int {(start+Int(distance/2))%360}
    private static let colors=(0..<360).map { NSColor(calibratedHue:CGFloat($0)/360,saturation:138.0/250,brightness:250.0/255,alpha:1) }
    func color(_ distance:Double)->NSColor {
        if let start {return Self.colors[Self.hue(start,distance)]}
        return NSColor(srgbRed:CGFloat(rgb>>16)/255,green:CGFloat((rgb>>8)&255)/255,blue:CGFloat(rgb&255)/255,alpha:1)
    }
    static func lamp(_ start:Int,_ distance:Double)->Int {
        // Reserve the pure red pulse for recording. Use pink at the red end.
        let ring=[0xff3988,0xff8000,0xffff00,0x80ff00,0x00ff00,0x00ff80,
                  0x00ffff,0x0080ff,0x0000ff,0x8000ff,0xff00ff,0xff0080]
        return ring[((hue(start,distance)+15)%360)/30]
    }
}

// macOS counts cursor hides. Balance only this stroke's successful hide,
// even on cancellation or disconnect. Never move the mouse to draw the line.
final class WandInkCursor {
    private var restore:(()->Void)?
    var imageTaken:(()->Void)?
    init(visible:Bool, hide:()->Bool={CGDisplayHideCursor(CGMainDisplayID()) == .success},
         show:@escaping ()->Void={_ = CGDisplayShowCursor(CGMainDisplayID())}) {
        if !visible && hide() {restore=show}
    }
    func finish(){
        let show=restore,release=imageTaken
        restore=nil;imageTaken=nil
        show?();release?()
    }
    deinit {finish()}
}

private final class WandInkView:NSView {
    var origin=CGPoint.zero
    private var lastID:UUID?
    private var tip:CGPoint?
    private var tipColor=NSColor.cyan
    private let tileSize:CGFloat=256
    private var tiles=[Int:(CGRect,CGContext)]()
    override var isFlipped:Bool {true}
    func local(_ p:CGPoint)->CGPoint {CGPoint(x:p.x-origin.x,y:p.y-origin.y)}
    private func tile(_ x:Int,_ y:Int)->CGContext? {
        let key=x+y*65536
        if let cached=tiles[key] {return cached.1}
        let scale=window?.backingScaleFactor ?? 1
        let rect=CGRect(x:CGFloat(x)*tileSize,y:CGFloat(y)*tileSize,width:tileSize,height:tileSize)
        let side=Int(ceil(tileSize*scale))
        guard let c=CGContext(data:nil,width:side,height:side,bitsPerComponent:8,bytesPerRow:0,
                              space:CGColorSpace(name:CGColorSpace.sRGB)!,bitmapInfo:CGImageAlphaInfo.premultipliedLast.rawValue) else{return nil}
        c.scaleBy(x:scale,y:scale);c.translateBy(x:-rect.minX,y:-rect.minY)
        // The screenshot line and tip use only the selected colour. A dark
        // backing would build up where short strokes overlap. — GPT-6.3 Astra
        c.setLineCap(.round);c.setLineWidth(3);tiles[key]=(rect,c)
        return c
    }
    // Keep a short tangent at the live tip. It is visible immediately, so
    // rounding the next join never delays the pen. Every completed curve is
    // rasterised once at backing resolution, including across tile seams.
    // The capture rectangle still uses the original unsmoothed extrema.
    private var tangent:CGPoint?
    private func segment(_ a:CGPoint,_ b:CGPoint,_ color:NSColor,via control:CGPoint?=nil){
        let path=CGMutablePath()
        path.move(to:a)
        if let control {path.addQuadCurve(to:b,control:control)} else {path.addLine(to:b)}
        let box=path.boundingBox.insetBy(dx:-4,dy:-4).intersection(bounds)
        guard !box.isEmpty else{return}
        for x in Int(box.minX/tileSize)...Int(box.maxX/tileSize) {
            for y in Int(box.minY/tileSize)...Int(box.maxY/tileSize) {
                guard let c=tile(x,y) else{continue}
                c.setStrokeColor(color.cgColor);c.addPath(path);c.strokePath()
            }
        }
        setNeedsDisplay(box)
    }
    func append(_ ink:WandStroke) {
        guard lastID != ink.id,let first=ink.points.first else{return}
        lastID=ink.id
        var a=local(first),distance=ink.offset
        if tip != a {
            if let tangent,let tip {segment(tangent,tip,tipColor)}
            tangent=nil
        }
        for point in ink.points.dropFirst() {
            let b=local(point),dx=b.x-a.x,dy=b.y-a.y
            let length=hypot(dx,dy)
            guard length>0 else{continue}
            let radius=min(7,length/2)
            let start=tangent == nil ? 0:radius
            let end=length-radius
            func along(_ d:CGFloat)->CGPoint {CGPoint(x:a.x+dx*d/length,y:a.y+dy*d/length)}
            if let tangent {segment(tangent,along(start),ink.color(distance),via:a)}
            if end>start {
                let n=ink.start == nil ? 1 : max(1,Int(ceil((end-start)/6)))
                var previous=along(start)
                for i in 1...n {
                    let d=start+(end-start)*CGFloat(i)/CGFloat(n)
                    let p=along(d)
                    segment(previous,p,ink.color(distance+d))
                    previous=p
                }
            }
            tangent=along(end)
            distance+=length;a=b
        }
        for p in [tip,a].compactMap({$0}) {setNeedsDisplay(CGRect(x:p.x-12,y:p.y-12,width:24,height:24))}
        tip=a;tipColor=ink.color(distance)
    }
    override func draw(_ dirtyRect:NSRect) {
        NSColor.clear.setFill();dirtyRect.fill(using:.copy)
        guard let context=NSGraphicsContext.current?.cgContext else{return}
        for (rect,tile) in tiles.values where rect.intersects(dirtyRect) {
            if let image=tile.makeImage() {context.draw(image,in:rect)}
        }
        if let tip {
            if let tangent {
                context.saveGState()
                context.setLineCap(.round);context.setLineWidth(3);context.setStrokeColor(tipColor.cgColor)
                context.strokeLineSegments(between:[tangent,tip])
                context.restoreGState()
            }
            let dot=NSBezierPath(ovalIn:CGRect(x:tip.x-4,y:tip.y-4,width:8,height:8))
            tipColor.setStroke();dot.lineWidth=2;dot.stroke()
        }
    }
}

/// Fade exactly the view Ethan drew in. A second press owns a new view,
/// even if the first image is still saving. — GPT-6.3 Astra
private final class WandTraceView:NSView {
    let origin:CGPoint
    private var current:WandInkView?
    private var preview:CAShapeLayer?
    private var previewRect:CGRect?
    private var pendingBoxes=[UUID:CAShapeLayer]()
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
        view.append(ink)
        // The dim border is a crop guide, never a success signal. Change
        // one layer only when an extremum moves. The original ink stays put.
        if previewRect != ink.selection {
            previewRect=ink.selection
            CATransaction.begin();CATransaction.setDisableActions(true)
            defer {CATransaction.commit()}
            guard let rect=ink.selection,let layer else{
                preview?.removeFromSuperlayer();preview=nil;return
            }
            let box=rect.offsetBy(dx:-origin.x,dy:-origin.y)
            guard bounds.intersects(box) else{return}
            let shape=preview ?? CAShapeLayer()
            if preview==nil {
                shape.strokeColor=NSColor.systemGreen.cgColor
                shape.opacity=0.36;shape.fillColor=nil;shape.lineWidth=2
                shape.lineJoin = .round
                layer.insertSublayer(shape,at:0);preview=shape
            }
            shape.path=Self.border(box)
        }
    }
    // Both states use the very same screen coordinates and inside edge.
    // Never clip before building the path or a seam appears between displays.
    private static func border(_ box:CGRect)->CGMutablePath {
        let path=CGMutablePath()
        path.addRect(box.insetBy(dx:1,dy:1))
        return path
    }
    /// Ethan wants the line to stay visible until the green outline shows.
    /// Freeze this stroke, freeing the next press immediately. Two identical
    /// rectangles can have different results, so match by capture. — GPT-6.3 Astra
    func releaseInk(for shot:WandCaptureQueue.Shot?) {
        guard let view=current else{return}
        current=nil
        if let preview {
            if let shot {pendingBoxes[shot.id]=preview}
            else {preview.removeFromSuperlayer()}
        }
        preview=nil;previewRect=nil
        guard let shot else{fade(view);return}
        // Retain only the painted region while waiting for the save. Include
        // the tip, keeping drawing coordinates fixed across screens.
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
            pendingBoxes.removeValue(forKey:shot.id)?.removeFromSuperlayer()
            if let view=pending.removeValue(forKey:shot.id) {fade(view)}
            CATransaction.commit()
        }
        let box=shot.rect.offsetBy(dx:-origin.x,dy:-origin.y)
        guard bounds.intersects(box),let layer else{return}
        let outline=CAShapeLayer(),path=Self.border(box)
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
    struct Shot {
        let rect:CGRect
        let id=UUID()
        var showsCursor=false
        var cursor:WandInkCursor?
    }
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
            shot.cursor?.finish() // Also release on refusal before capture.
            self.taking=false
            self.report(shot,success)
            self.next()
        }
    }
}

final class WandCircleOverlay {
    // Input lane only. Another stroke can start while a previous image
    // is being captured. Each image releases only its own pointer hold.
    private var pendingFrames=0
    private var capturedThrough = -Double.infinity
    func blocksMotion(sampledAt time:Double)->Bool {pendingFrames>0 || time<=capturedThrough}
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
            let rect=shot.rect, showsCursor=shot.showsCursor
            let resume=DispatchWorkItem {shot.cursor?.finish()}
            Task.detached(priority:.userInitiated) {
                let image=try? await WandScreenRegion.image(rect,excluding:excluded,showsCursor:showsCursor)
                // Resume as soon as the pixels exist. Saving and the
                // confirmation animation must never add pointer delay.
                DispatchQueue.main.async(execute:resume)
                let success=image.map{WandScreenshotFile.save($0,bounds:rect)} ?? false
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
    private var nextHue=Int.random(in:0..<360)
    func start(at origin:CGPoint,displays:[CGRect],rainbow:Bool,showsCursor:Bool,preview:Bool,rgb:Int,light:@escaping (Int?)->Void)->WandCircleTrace? {
        let hue=rainbow ? nextHue:nil
        if rainbow {nextHue=(nextHue+137)%360}
        var lastLamp=hue.map{WandStroke.lamp($0,0)} ?? rgb
        var lastChange=ProcessInfo.processInfo.systemUptime
        light(lastLamp)
        var acceptedLength=0.0
        let cursor=WandInkCursor(visible:showsCursor)
        let path=WandCircleTrace(origin:origin,displays:displays) { [self] bounds,points in
            if bounds != nil {
                pendingFrames+=1
                cursor.imageTaken={ [weak self] in
                    let now=ProcessInfo.processInfo.systemUptime
                    WandInputLane.shared.async {
                        guard let self else{return}
                        self.pendingFrames-=1
                        self.capturedThrough=max(self.capturedThrough,now)
                    }
                }
            } else {cursor.finish()}
            light(nil)
            let final=WandStroke(points:points,start:hue,rgb:rgb,offset:acceptedLength,selection:preview ? bounds:nil)
            DispatchQueue.main.async {
                self.ink=final
                self.render()
                let shot=bounds.map {WandCaptureQueue.Shot(rect:$0,showsCursor:showsCursor,cursor:cursor)}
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
        if let hue {
            path.progress={distance,now in
                guard now-lastChange>=0.2 else{return}
                let lamp=WandStroke.lamp(hue,distance)
                if lamp != lastLamp {lastLamp=lamp;lastChange=now;light(lamp)}
            }
        }
        path.paint={ [weak self,weak path] points,offset,total in
            guard let self,self.paintSlot.wait(timeout:.now()) == .success else{return false}
            acceptedLength=total
            let batch=WandStroke(points:points,start:hue,rgb:rgb,offset:offset,selection:preview ? path?.bounds:nil)
            DispatchQueue.main.async {
                defer {self.paintSlot.signal()}
                self.ink=batch;self.render()
            }
            return true
        }
        _=path.paint?(path.points,0,0)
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
