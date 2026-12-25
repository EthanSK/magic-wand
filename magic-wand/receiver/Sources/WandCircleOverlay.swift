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
    var pointOffset:Int?
    // Original 828-colour point-index formula. Evaluate at acceptance of
    // the batch. Never repaint previous tiles or change screenshot bounds.
    static func pointHue(_ start:Int,_ index:Int,_ span:Int)->Int {
        let count=max(1,span)
        return (start+min(300,count*2)+index*828/count)%828
    }
    private static let oldColors=(0..<828).map { NSColor(calibratedHue:CGFloat($0)/828,saturation:138.0/250,brightness:250.0/255,alpha:1) }
    let id=UUID()
    static let empty=Self(points:[],start:nil)
    // Distance from the start, never the final point count. Extending a
    // doodle cannot move or recolour anything already drawn. — GPT-6.3 Astra
    static func hue(_ start:Int,_ distance:Double)->Int {(start+Int(distance/2))%360}
    private static let colors=(0..<360).map { NSColor(calibratedHue:CGFloat($0)/360,saturation:138.0/250,brightness:250.0/255,alpha:1) }
    func color(_ distance:Double,index:Int=0)->NSColor {
        if let start,let pointOffset {
            return Self.oldColors[Self.pointHue(start,pointOffset+index,pointOffset+points.count-1)]
        }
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
        for (index,point) in ink.points.dropFirst().enumerated() {
            let b=local(point),dx=b.x-a.x,dy=b.y-a.y
            let length=hypot(dx,dy)
            guard length>0 else{continue}
            let radius=min(7,length/2)
            let start=tangent == nil ? 0:radius
            let end=length-radius
            func along(_ d:CGFloat)->CGPoint {CGPoint(x:a.x+dx*d/length,y:a.y+dy*d/length)}
            if let tangent {segment(tangent,along(start),ink.color(distance,index:index),via:a)}
            if end>start {
                let n=ink.start == nil ? 1 : max(1,Int(ceil((end-start)/6)))
                var previous=along(start)
                for i in 1...n {
                    let d=start+(end-start)*CGFloat(i)/CGFloat(n)
                    let p=along(d)
                    segment(previous,p,ink.color(distance+d,index:index))
                    previous=p
                }
            }
            tangent=along(end)
            distance+=length;a=b
        }
        for p in [tip,a].compactMap({$0}) {setNeedsDisplay(CGRect(x:p.x-12,y:p.y-12,width:24,height:24))}
        tip=a;tipColor=ink.color(distance,index:ink.points.count-1)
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
    var rainbowVersion=0
    private var nextHue=Int.random(in:0..<360)
    func start(at origin:CGPoint,displays:[CGRect],rainbow:Bool,showsCursor:Bool,preview:Bool,rgb:Int,light:@escaping (Int?)->Void)->WandCircleTrace? {
        let indexed=rainbow && rainbowVersion==1
        var acceptedPoints=0,tipIndex=0
        let hue=rainbow ? (indexed ? Int.random(in:0..<828):nextHue):nil
        if rainbow {nextHue=(nextHue+137)%360}
        func lampHue(_ start:Int,_ distance:Double)->Int {
            if indexed {
                let phase=WandStroke.pointHue(start,tipIndex,tipIndex)
                return WandStroke.lamp(phase*360/828,0)
            }
            return WandStroke.lamp(start,distance)
        }
        var lastLamp=hue.map{lampHue($0,0)} ?? rgb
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
            let final=WandStroke(points:points,start:hue,rgb:rgb,offset:acceptedLength,selection:preview ? bounds:nil,pointOffset:indexed ? acceptedPoints:nil)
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
                if indexed {tipIndex+=1}
                guard now-lastChange>=0.2 else{return}
                let lamp=lampHue(hue,distance)
                if lamp != lastLamp {lastLamp=lamp;lastChange=now;light(lamp)}
            }
        }
        path.paint={ [weak self,weak path] points,offset,total in
            guard let self,self.paintSlot.wait(timeout:.now()) == .success else{return false}
            acceptedLength=total
            let batch=WandStroke(points:points,start:hue,rgb:rgb,offset:offset,selection:preview ? path?.bounds:nil,pointOffset:indexed ? acceptedPoints:nil)
            if indexed {acceptedPoints+=max(0,points.count-1)}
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

import AppKit
import QuartzCore

/// Ethan: "some kind of liquidy material hitting the screen ... around the pointer
/// ... leaving a trail as I move it ... it can die down while we're doing like slow,
/// accurate, precise movement". Fast travel lays liquid on glass. It slides on past
/// a turn, pulls tight, necks into beads and dries within half a second.
///
/// Points are global Quartz points (y down). Any thread may call in. The caller only
/// does a little arithmetic under a lock, and drawing happens on the main thread.
/// Call `reset()` before a Wand screenshot, and before dropping this object.
/// — Claude Opus 5.6
final class WandPointerTrail {
    private enum Style { case move, drag, scroll }
    private enum Event {
        case move(CGPoint, velocity: CGVector, strength: CGFloat, broke: Bool, dragging: Bool)
        case click(CGPoint)
        case scroll(CGPoint, way: CGVector, strength: CGFloat)
    }
    private struct Node { var p: CGPoint, v: CGVector; let half: CGFloat, travel: CGFloat; var age = 0.0; let start: Bool }
    private struct Drop { var p: CGPoint, v: CGVector; let radius: CGFloat; var age = 0.0; let life: Double }

    // Shared with the input thread, always under the lock.
    private let lock = NSLock()
    private var inbox: [Event] = []
    private var posted = false, awake = false
    private var lastPoint = CGPoint.zero, lastAt = 0.0, lastScroll = 0.0
    private var pace: CGFloat = 0, flowX: CGFloat = 0, flowY: CGFloat = 0

    // Main thread only.
    private var glass: [Glass] = [], active = 0, timer: Timer?
    private var nodes: [Node] = [], drops: [Drop] = [], ring: (at: CGPoint, age: Double)?
    private var head = CGPoint.zero, laid = CGPoint.zero, heading = CGVector.zero, course: CGVector?
    private var energy: CGFloat = 0, travel: CGFloat = 0, shed: CGFloat = 0, residue: CGFloat = 0
    private var style = Style.move, open = false, blank = true, clock = 0.0, quiet = 0.0

    private let single: Bool
    private var streams = WandLightStreams()
    init(single: Bool = false) { self.single = single }
    deinit { timer?.invalidate() }

    func move(to point: CGPoint, dragging: Bool) {
        let now = ProcessInfo.processInfo.systemUptime, memory = 0.045
        lock.lock(); defer { lock.unlock() }
        let wait = max(0, now - lastAt), dx = point.x - lastPoint.x, dy = point.y - lastPoint.y
        let distance = hypot(dx, dy)
        // A pause, a recentre or another mouse is not a stroke across the screen.
        let broke = wait > 0.15 || distance > 420
        // A fading sum, not distance / time: Bluetooth can deliver two moves at once.
        let keep = broke ? 0 : CGFloat(exp(-wait / memory)), add = broke ? 0 : 1 / CGFloat(memory)
        pace = pace * keep + distance * add
        flowX = flowX * keep + dx * add; flowY = flowY * keep + dy * add
        lastPoint = point; lastAt = now
        let strength = single ? Self.ease(pace, 800, 2800) : Self.ease(pace, 530, 1900)
        // Careful aiming never even wakes the main thread.
        guard strength > 0 || awake else { return }
        send(.move(point, velocity: CGVector(dx: flowX, dy: flowY), strength: strength, broke: broke, dragging: dragging))
    }
    func click(at point: CGPoint) {
        lock.lock(); defer { lock.unlock() }
        send(.click(point))
    }
    func scroll(at point: CGPoint, x: Double, y: Double) {
        let now = ProcessInfo.processInfo.systemUptime, size = hypot(x, y)
        lock.lock(); defer { lock.unlock() }
        guard size > 0, size.isFinite, now - lastScroll >= 0.05 else { return }
        lastScroll = now
        // Steps can be lines or pixels, so compress the size and trust the direction.
        send(.scroll(point, way: CGVector(dx: x / size, dy: y / size), strength: CGFloat(size / (size + 12))))
    }
    func reset() {
        lock.lock()
        inbox.removeAll(); pace = 0; flowX = 0; flowY = 0; lastAt = 0; lastScroll = 0
        lock.unlock()
        if Thread.isMainThread { clear() } else { DispatchQueue.main.async { [weak self] in self?.clear() } }
    }
    private func send(_ event: Event) {
        if inbox.count >= 128 { inbox.removeFirst(64) }
        inbox.append(event)
        guard !awake, !posted else { return }
        posted = true
        DispatchQueue.main.async { [weak self] in self?.wake() }
    }

    private func wake() {
        let still = NSWorkspace.shared.accessibilityDisplayShouldReduceMotion
        lock.lock()
        posted = false; awake = !still
        if still { inbox.removeAll() }
        lock.unlock()
        guard !still, timer == nil else { return }
        if glass.isEmpty { glass = [Glass(), Glass()]; glass.forEach { $0.colour(Self.palette(style), fade: false) } }
        clock = ProcessInfo.processInfo.systemUptime; quiet = 0
        // A plain timer. A display link can pause for a covered window and leave a streak stuck.
        let next = Timer(timeInterval: 1.0 / 60, repeats: true) { [weak self] _ in self?.tick() }
        timer = next
        RunLoop.main.add(next, forMode: .common)
        tick()
    }
    private func sleep() {
        lock.lock()
        let more = !inbox.isEmpty
        if !more { awake = false }
        lock.unlock()
        guard !more else { return }
        timer?.invalidate(); timer = nil
        glass.forEach { $0.clear(); $0.panel.orderOut(nil) }
    }
    private func clear() {
        streams = WandLightStreams()
        nodes.removeAll(); drops.removeAll(); ring = nil; open = false; energy = 0; blank = true
        CATransaction.begin(); CATransaction.setDisableActions(true)
        glass.forEach { $0.clear() }
        sleep()
        CATransaction.commit(); CATransaction.flush()
    }
    private func tick() {
        let now = ProcessInfo.processInfo.systemUptime, dt = min(max(0, now - clock), 0.04)
        clock = now
        lock.lock(); let events = inbox; inbox.removeAll(keepingCapacity: true); lock.unlock()
        CATransaction.begin(); CATransaction.setDisableActions(true)
        defer { CATransaction.commit() }
        let empty: Bool
        if single {
            energy *= CGFloat(exp(-dt / 0.09))
            events.forEach(take)
            flow(dt)
            empty = nodes.isEmpty && drops.isEmpty && ring == nil
            if !(empty && blank) { draw() }
        } else {
            streams.advance(CGFloat(dt))
            for event in events {
                switch event {
                case let .move(p, velocity, strength, broke, dragging):
                    head = p
                    let speed = max(1, hypot(velocity.dx,velocity.dy))
                    heading = CGVector(dx:velocity.dx/speed,dy:velocity.dy/speed)
                    streams.move(p,velocity:velocity,strength:strength,broke:broke,dragging:dragging)
                case let .click(p): head = p; streams.click(p)
                case let .scroll(p, way, strength): head = p; streams.scroll(p,way:way,strength:strength)
                }
            }
            empty = streams.empty
            if !(empty && blank) {
                settleGlass()
                let frame = streams.frame(head:head)
                for pane in glass where pane.live { pane.show(frame) }
            }
        }
        blank = empty; quiet = empty ? quiet + dt : 0
        if quiet > 0.4 { sleep() }
    }

    private func take(_ event: Event) {
        switch event {
        case let .move(p, velocity, strength, broke, dragging):
            head = p; energy = strength
            if broke || strength == 0 { open = false }
            guard strength > 0 else { return }
            tint(dragging ? .drag : .move)
            lay(p, velocity, dragging)
        case let .click(p):
            // A hollow splash. The thing being clicked stays visible in the middle,
            // and quick clicks restart one ring instead of stacking up.
            head = p; ring = (p, 0)
            fling(5, from: p, along: CGVector(dx: 1, dy: 0), spread: .pi, speed: 170, size: 2.6, life: 0.32, clear: 13)
        case let .scroll(p, way, strength):
            // Beads run with the page on either side of the pointer, never over the text it is on.
            head = p; tint(.scroll)
            let side: CGFloat = Bool.random() ? 1 : -1, off = side * CGFloat.random(in: 20...32)
            let from = CGPoint(x: p.x - way.dy * off, y: p.y + way.dx * off)
            fling(1, from: from, along: way, spread: 0.12, speed: 180 + 300 * strength, size: 2 + 2.4 * strength, life: 0.4, clear: 0)
        }
    }
    private func lay(_ p: CGPoint, _ velocity: CGVector, _ dragging: Bool) {
        let step = Self.gap(p, laid)
        if open && step < 7 { return }
        let start = !open
        if start { course = nil } else {
            let way = CGVector(dx: (p.x - laid.x) / step, dy: (p.y - laid.y) / step)
            travel += step
            if let old = course, old.dx * way.dx + old.dy * way.dy < 0.7, energy > 0.35 {
                // The pointer turned but the liquid did not: it flies off along the old line.
                fling(3, from: laid, along: old, spread: 0.45, speed: 520 * energy, size: 4, life: 0.5, clear: 6)
            } else if travel - shed > 90, energy > 0.5 {
                shed = travel
                let side: CGFloat = Bool.random() ? 1 : -1
                let out = CGVector(dx: way.dx * 0.6 - way.dy * side, dy: way.dy * 0.6 + way.dx * side)
                fling(1, from: laid, along: out, spread: 0.3, speed: 200 * energy, size: 3, life: 0.45, clear: 5)
            }
            course = way; heading = way
        }
        open = true; laid = p
        // Dragging pulls a thinner, longer thread so the thing being dragged stays readable.
        nodes.append(Node(p: p, v: CGVector(dx: velocity.dx * 0.1, dy: velocity.dy * 0.1),
                          half: (dragging ? 4.2 : 6) * energy, travel: travel, start: start))
        if nodes.count > 72 { nodes.removeFirst(nodes.count - 72) }
    }
    private func fling(_ count: Int, from p: CGPoint, along way: CGVector, spread: CGFloat, speed: CGFloat,
                       size: CGFloat, life: Double, clear: CGFloat) {
        for _ in 0..<count {
            let turn = CGFloat.random(in: -spread...spread), c = cos(turn), s = sin(turn)
            let x = way.dx * c - way.dy * s, y = way.dx * s + way.dy * c
            let push = speed * CGFloat.random(in: 0.5...1)
            drops.append(Drop(p: CGPoint(x: p.x + x * clear, y: p.y + y * clear), v: CGVector(dx: x * push, dy: y * push),
                              radius: size * CGFloat.random(in: 0.55...1), life: life * Double.random(in: 0.7...1)))
        }
        if drops.count > 28 { drops.removeFirst(drops.count - 28) }
    }
    private func flow(_ dt: Double) {
        let t = CGFloat(dt), grip = CGFloat(exp(-9 * dt)), slip = CGFloat(exp(-6 * dt))
        // Slowing down to aim dries the glass sooner.
        let dry = dt * (1 + 1.6 * Double(1 - energy)) / (style == .drag ? 0.55 : 0.4)
        for i in nodes.indices {
            nodes[i].age += dry
            nodes[i].p.x += nodes[i].v.dx * t; nodes[i].p.y += nodes[i].v.dy * t
            nodes[i].v.dx *= grip; nodes[i].v.dy *= grip
        }
        // Surface tension draws each bend tight.
        if nodes.count > 2 {
            for i in 1..<(nodes.count - 1) where !nodes[i].start && !nodes[i + 1].start {
                let middle = Self.middle(nodes[i - 1].p, nodes[i + 1].p)
                nodes[i].p.x += (middle.x - nodes[i].p.x) * 0.1; nodes[i].p.y += (middle.y - nodes[i].p.y) * 0.1
            }
        }
        while let old = nodes.first, old.age >= 1 {
            nodes.removeFirst()
            guard old.travel - residue > 60, old.half > 2.5 else { continue }
            residue = old.travel // The film breaks and leaves a bead behind.
            drops.append(Drop(p: old.p, v: .zero, radius: old.half * 0.34, life: 0.45))
        }
        for i in drops.indices {
            drops[i].age += dt / drops[i].life
            drops[i].p.x += drops[i].v.dx * t
            drops[i].p.y += drops[i].v.dy * t + 14 * t * CGFloat(drops[i].age) // Then it creeps down the glass.
            drops[i].v.dx *= slip; drops[i].v.dy *= slip
        }
        drops.removeAll { $0.age >= 1 }
        if let r = ring { ring = r.age + dt / 0.32 >= 1 ? nil : (r.at, r.age + dt / 0.32) }
    }

    private func draw() {
        settleGlass()
        let body = CGMutablePath(), glint = CGMutablePath()
        var arc: CGFloat = 0, halves = [CGFloat](repeating: 0, count: nodes.count)
        for i in nodes.indices.reversed() {
            let n = nodes[i], age = CGFloat(n.age)
            if i + 1 < nodes.count, !nodes[i + 1].start { arc += Self.gap(n.p, nodes[i + 1].p) }
            let neck = 1 - 0.7 * age * (0.5 + 0.5 * sin(n.travel * 0.085))
            // It thins out instead of fading, and always parts around the pointer tip.
            let reach = 1 - Self.ease(arc, 260, 460), clear = Self.ease(Self.gap(n.p, head), 16, 70)
            halves[i] = n.half * (1 - age * age) * neck * reach * clear
        }
        var run: [(p: CGPoint, half: CGFloat)] = []
        func finish() {
            if run.count > 1 {
                Self.ribbon(run, 1, .zero, into: body)
                Self.ribbon(run, 0.2, CGVector(dx: -0.3, dy: -0.42), into: glint)
            }
            run.removeAll()
        }
        for i in nodes.indices {
            if nodes[i].start || halves[i] < 0.35 { finish() }
            if halves[i] >= 0.35 { run.append((nodes[i].p, halves[i])) }
        }
        finish()
        for d in drops {
            let age = CGFloat(d.age), r = d.radius * (1 - age * age * age) * Self.ease(Self.gap(d.p, head), 6, 26)
            guard r > 0.4 else { continue }
            Self.blob(d.p, r, d.v, into: body)
            Self.blob(CGPoint(x: d.p.x - 0.28 * r, y: d.p.y - 0.34 * r), 0.3 * r, .zero, into: glint)
        }
        var splash: (path: CGPath, age: CGFloat)?
        if let r = ring {
            let age = CGFloat(r.age), radius = 9 + 19 * (1 - (1 - age) * (1 - age)), path = CGMutablePath()
            Self.loop((0..<18).map { (i: Int) -> CGPoint in
                let a = CGFloat(i) * .pi / 9, wide = radius * (1 + 0.05 * sin(3 * a))
                return CGPoint(x: r.at.x + cos(a) * wide, y: r.at.y + sin(a) * wide)
            }, into: path)
            splash = (path, age)
        }
        for pane in glass where pane.live { pane.show(body, glint, splash) }
    }
    /// A small pane follows the action instead of covering a display. Moving a window with
    /// liquid on it can tear, so a second, empty pane is moved and they swap in one commit.
    /// On another display both stay, because macOS may not draw one window across two.
    private func settleGlass() {
        let front = glass[active], near = CGRect(x: head.x - 90, y: head.y - 90, width: 180, height: 180)
        if front.live, front.screen.insetBy(dx: -1.5, dy: -1.5).contains(head),
           front.frame.contains(near.intersection(front.screen)) { return }
        let displays = NSScreen.screens
        guard let top = displays.first?.frame.maxY else { return }
        func quartz(_ r: CGRect) -> CGRect { CGRect(x: r.minX, y: top - r.maxY, width: r.width, height: r.height) }
        func away(_ s: NSScreen) -> CGFloat {
            let r = quartz(s.frame)
            return hypot(max(r.minX - head.x, 0, head.x - r.maxX), max(r.minY - head.y, 0, head.y - r.maxY))
        }
        guard let display = displays.min(by: { away($0) < away($1) }) else { return }
        let screen = quartz(display.frame), w = min(1000, screen.width), h = min(1000, screen.height)
        if front.live {
            if front.screen == screen { front.clear() }
            active = 1 - active
        }
        let x = min(max(head.x - heading.dx * 170 - w / 2, screen.minX), screen.maxX - w)
        let y = min(max(head.y - heading.dy * 170 - h / 2, screen.minY), screen.maxY - h)
        glass[active].place(CGRect(x: x, y: y, width: w, height: h), on: screen, top: top, scale: display.backingScaleFactor)
    }
    private func tint(_ next: Style) {
        guard next != style else { return }
        style = next
        glass.forEach { $0.colour(Self.palette(next), fade: true) }
    }
    /// Close to the Wand's own lights: cyan to move, deep blue to press and drag, aqua to scroll.
    private static func palette(_ style: Style) -> [CGColor] {
        func c(_ r: CGFloat, _ g: CGFloat, _ b: CGFloat, _ a: CGFloat) -> CGColor { CGColor(srgbRed: r, green: g, blue: b, alpha: a) }
        switch style {
        case .move: return [c(1, 1, 1, 0.78), c(0.70, 0.95, 1, 0.52), c(0, 0.79, 0.96, 0.48), c(0.55, 0.66, 0.80, 0.52), c(1, 1, 1, 0.62)]
        case .drag: return [c(0.92, 0.95, 1, 0.78), c(0.50, 0.66, 1, 0.56), c(0.16, 0.26, 0.95, 0.52), c(0.48, 0.40, 0.90, 0.52), c(0.90, 0.92, 1, 0.62)]
        case .scroll: return [c(1, 1, 1, 0.76), c(0.66, 1, 0.94, 0.52), c(0, 0.88, 0.82, 0.48), c(0.48, 0.74, 0.80, 0.50), c(1, 1, 1, 0.60)]
        }
    }

    fileprivate static func gap(_ a: CGPoint, _ b: CGPoint) -> CGFloat { hypot(a.x - b.x, a.y - b.y) }
    private static func middle(_ a: CGPoint, _ b: CGPoint) -> CGPoint { CGPoint(x: (a.x + b.x) / 2, y: (a.y + b.y) / 2) }
    fileprivate static func ease(_ x: CGFloat, _ from: CGFloat, _ to: CGFloat) -> CGFloat {
        let t = min(1, max(0, (x - from) / (to - from)))
        return t * t * (3 - 2 * t)
    }
    private static func loop(_ points: [CGPoint], into path: CGMutablePath) {
        guard points.count > 2, let last = points.last else { return }
        path.move(to: middle(last, points[0]))
        for i in points.indices { path.addQuadCurve(to: middle(points[i], points[(i + 1) % points.count]), control: points[i]) }
        path.closeSubpath()
    }
    // Ribbons and beads wind the same way, so overlapping liquid joins instead of cutting holes.
    fileprivate static func ribbon(_ line: [(p: CGPoint, half: CGFloat)], _ share: CGFloat, _ shift: CGVector, into path: CGMutablePath) {
        var left: [CGPoint] = [], right: [CGPoint] = []
        for i in line.indices {
            let a = line[max(0, i - 1)].p, b = line[min(line.count - 1, i + 1)].p, long = max(gap(a, b), 0.001)
            let h = line[i].half, nx = (a.y - b.y) / long * h * share, ny = (b.x - a.x) / long * h * share
            let x = line[i].p.x + shift.dx * h, y = line[i].p.y + shift.dy * h
            left.append(CGPoint(x: x + nx, y: y + ny)); right.append(CGPoint(x: x - nx, y: y - ny))
        }
        loop(left + right.reversed(), into: path)
    }
    private static func blob(_ p: CGPoint, _ r: CGFloat, _ v: CGVector, into path: CGMutablePath) {
        let speed = hypot(v.dx, v.dy), tail = 1 + min(1.6, speed / 160)
        let x = speed > 1 ? v.dx / speed : 1, y = speed > 1 ? v.dy / speed : 0
        loop((0..<8).map { (i: Int) -> CGPoint in
            let a = -CGFloat(i) * .pi / 4, c = cos(a)
            let along = c * r * (c < 0 ? tail : 1), across = sin(a) * r / sqrt(tail)
            return CGPoint(x: p.x + x * along - y * across, y: p.y + y * along + x * across)
        }, into: path)
    }

    private final class Glass {
        let panel = NSPanel(contentRect: CGRect(x: 0, y: 0, width: 8, height: 8), styleMask: [.borderless, .nonactivatingPanel],
                            backing: .buffered, defer: true)
        private let world = CALayer(), body = CAGradientLayer(), mask = CAShapeLayer()
        private var ink: WandLightStreams.Ink?
        func show(_ frame: WandLightStreams.Frame) {
            if ink == nil { ink = WandLightStreams.Ink(world) }
            ink?.show(frame,scale:mask.contentsScale)
        }
        private let shade = CAShapeLayer(), rim = CAShapeLayer(), glint = CAShapeLayer(), ring = CAShapeLayer()
        private(set) var frame = CGRect.null, screen = CGRect.null, live = false

        init() {
            panel.isOpaque = false; panel.backgroundColor = .clear; panel.hasShadow = false
            panel.ignoresMouseEvents = true; panel.hidesOnDeactivate = false; panel.isReleasedWhenClosed = false
            panel.animationBehavior = .none; panel.level = .statusBar
            panel.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary, .stationary, .ignoresCycle]
            // Some newer capture tools ignore this, so the Wand's own screenshots also need reset().
            panel.sharingType = .none
            panel.setAccessibilityElement(false); panel.setAccessibilityHidden(true)
            let view = NSView(frame: .zero)
            view.layer = CALayer(); view.wantsLayer = true
            panel.contentView = view
            view.layer?.addSublayer(world)
            world.setAffineTransform(CGAffineTransform(scaleX: 1, y: -1)) // Quartz points work as they are.
            // A crisp contact shadow keeps the liquid visible on a white page without a blur.
            shade.fillColor = CGColor(srgbRed: 0, green: 0.07, blue: 0.16, alpha: 0.2)
            shade.position = CGPoint(x: 0.8, y: 2)
            body.startPoint = .zero; body.endPoint = CGPoint(x: 1, y: 1)
            body.locations = [0, 0.28, 0.52, 0.78, 1]; body.mask = mask
            rim.fillColor = nil; rim.lineWidth = 0.8
            rim.strokeColor = CGColor(srgbRed: 0.88, green: 0.98, blue: 1, alpha: 0.6)
            glint.fillColor = CGColor(srgbRed: 1, green: 1, blue: 1, alpha: 0.9)
            ring.fillColor = nil; ring.strokeColor = CGColor(srgbRed: 0.25, green: 0.84, blue: 0.98, alpha: 0.85)
            for layer in [shade, body, rim, glint, ring] as [CALayer] { world.addSublayer(layer) }
        }
        func place(_ area: CGRect, on screen: CGRect, top: CGFloat, scale: CGFloat) {
            frame = area; self.screen = screen; live = true
            panel.setFrame(CGRect(x: area.minX, y: top - area.maxY, width: area.width, height: area.height), display: false)
            world.position = CGPoint(x: -area.minX, y: area.maxY)
            for layer in [shade, body, mask, rim, glint, ring] as [CALayer] { layer.contentsScale = scale }
            if !panel.isVisible { panel.orderFrontRegardless() }
        }
        func show(_ liquid: CGPath, _ light: CGPath, _ splash: (path: CGPath, age: CGFloat)?) {
            let box = liquid.isEmpty ? CGRect.zero : liquid.boundingBoxOfPath.insetBy(dx: -2, dy: -2)
            body.isHidden = liquid.isEmpty; body.frame = box // Only this small box is masked.
            mask.position = CGPoint(x: -box.minX, y: -box.minY); mask.path = liquid
            shade.path = liquid; rim.path = liquid; glint.path = light
            ring.path = splash?.path
            if let age = splash?.age { ring.lineWidth = 2.6 * (1 - age); ring.opacity = Float(1 - age * age) }
        }
        func clear() {
            live = false; body.isHidden = true; ink?.clear()
            for layer in [shade, mask, rim, glint, ring] { layer.path = nil }
        }
        func colour(_ colours: [CGColor], fade: Bool) {
            if fade, live {
                let change = CABasicAnimation(keyPath: "colors")
                change.fromValue = body.presentation()?.colors ?? body.colors
                change.duration = 0.18
                body.add(change, forKey: "tint")
            }
            body.colors = colours
        }
    }
}
extension WandPointerTrail: WandPointerFeedback {}

// The Debug sky beam (beam.mjs) is a hot core, five counter-winding strands and
// a travelling pressure wave. Ethan wanted those streams to strike the glass and
// throw off light. Animate the trail left by posted positions, never the pointer.
// Keep the original single strand in the version picker for direct comparison.
final class WandLightStreams {
    private struct Knot {
        var p: CGPoint
        let normal: CGVector, distance: CGFloat, power: CGFloat, start: Bool
        var age: CGFloat = 0
    }
    private struct Spark {
        var p: CGPoint, v: CGVector, age: CGFloat = 0
        let span: CGFloat, size: CGFloat, band: Int
    }
    private struct Strike {
        let p: CGPoint, power: CGFloat, band: Int, click: Bool
        var age: CGFloat = 0
    }
    private var path: [Knot] = [], sparks: [Spark] = [], strikes: [Strike] = []
    private var travel: CGFloat = 0, phase: CGFloat = 0, since: CGFloat = 0, cooldown: CGFloat = 0
    private var broken = true, drag = false, lit = false
    private var direction = CGVector.zero
    private var seed: UInt32 = 73907
    private(set) var energy: CGFloat = 0
    var empty: Bool { path.isEmpty && sparks.isEmpty && strikes.isEmpty }

    // Use the same stroke to reproduce the animation in an offscreen replay.
    private func random() -> CGFloat {
        seed = seed &* 1664525 &+ 1013904223
        return CGFloat(seed >> 8) / 16777216
    }
    private func emit(_ p: CGPoint, angle: CGFloat, speed: CGFloat, size: CGFloat, span: CGFloat, band: Int) {
        sparks.append(Spark(p: p, v: CGVector(dx: cos(angle)*speed, dy: sin(angle)*speed),
                            span: span, size: size, band: band))
        if sparks.count > 104 { sparks.removeFirst(sparks.count - 104) }
    }
    private func strike(_ p: CGPoint, power: CGFloat, band: Int, heading: CGFloat, click: Bool = false) {
        // The hot spot stays on the screen where it hit. The spray inherits the
        // incoming direction, so turns and hard stops are readable even mid-sweep.
        strikes.append(Strike(p: p, power: power, band: band, click: click))
        if strikes.count > 4 { strikes.removeFirst() }
        for i in 0..<Int(16 + 23 * power) {
            let a = heading + (random()-0.5) * (i % 3 == 0 ? 2.0 : 6.28)
            let kick = (0.24 + random()) * (click ? 335 : 320 + 570 * power)
            emit(p, angle: a, speed: kick, size: 0.55 + random()*1.18, span: 0.18 + random()*0.25,
                 band: i % 3 == 1 ? 3 : (i % 3 == 0 ? 1 : band))
        }
    }
    func move(_ p: CGPoint, velocity: CGVector, strength: CGFloat, broke: Bool, dragging: Bool) {
        if broke || strength <= 0 {
            broken = true; energy = 0; lit = false
            return
        }
        let last = path.last
        let start = broken || last == nil || drag != dragging
        let q = last?.p ?? p
        let dx = p.x-q.x, dy = p.y-q.y, step = hypot(dx,dy)
        if !start && step < 4 { return }
        let speed = max(1, hypot(velocity.dx,velocity.dy))
        let way = start ? CGVector(dx:velocity.dx/speed,dy:velocity.dy/speed) : CGVector(dx:dx/step,dy:dy/step)
        let dot = direction.dx*way.dx + direction.dy*way.dy
        if start {
            direction = way; since = 0; lit = false
        } else {
            since += step; travel += step
            let turn = dot < 0.76 && since > 52
            if cooldown <= 0 && strength > 0.22 && (turn || (!lit && since > 46) || since > 300) {
                strike(q, power: strength * (dragging ? 0.54 : 1),
                       band: dragging ? 1 : (turn ? 2 : 0), heading: atan2(direction.dy,direction.dx))
                cooldown = 0.145; since = 0; lit = true
            } else if strength > 0.14 && random() < min(1,step/10) {
                let out = atan2(way.dy,way.dx) + (random() < 0.5 ? -1 : 1)*(0.58+random()*1.6)
                emit(q,angle:out,speed:90+random()*255,size:0.5+random(),span:0.18+random()*0.2,
                     band:random() < 0.64 ? 0 : 2)
            }
            // Smooth the normal of the wake, especially on a pixel staircase.
            let retain: CGFloat = dot < 0 ? 0 : exp(-step/21)
            let x = retain*direction.dx+(1-retain)*way.dx, y = retain*direction.dy+(1-retain)*way.dy
            let size = max(0.001,hypot(x,y))
            direction = CGVector(dx:x/size,dy:y/size)
        }
        energy = strength; drag = dragging; broken = false
        path.append(Knot(p:p,normal:CGVector(dx:-direction.dy,dy:direction.dx),distance:travel,power:strength,start:start))
        if path.count > 144 { path.removeFirst(path.count-144) }
    }
    func click(_ p: CGPoint) {
        strike(p,power:0.62,band:0,heading:phase,click:true)
    }
    func scroll(_ p: CGPoint, way: CGVector, strength: CGFloat) {
        let angle = atan2(way.dy,way.dx)
        for side: CGFloat in [-1,1] {
            let r = side * (17 + random()*9)
            let start = CGPoint(x:p.x-way.dy*r,y:p.y+way.dx*r)
            emit(start, angle:angle + (random()-0.5)*0.18,speed:230+strength*460,
                 size:1.7+strength,span:0.31,band:side < 0 ? 0 : 1)
        }
    }
    func advance(_ dt: CGFloat) {
        cooldown -= dt; energy *= exp(-dt/0.13)
        phase = (phase + dt*(5+energy*5)).truncatingRemainder(dividingBy:2 * .pi)
        let dry = dt*(1.0+1.25*(1-energy))/0.50
        for i in path.indices { path[i].age += dry }
        path.removeAll { $0.age >= 1 || travel-$0.distance > 615 }
        if path.isEmpty { broken = true; lit = false }
        for i in strikes.indices { strikes[i].age += dt / 0.30 }
        strikes.removeAll { $0.age >= 1 }
        let decay = exp(-5*dt)
        for i in sparks.indices {
            sparks[i].age += dt / sparks[i].span
            sparks[i].p.x += sparks[i].v.dx*(1-decay)/5
            sparks[i].p.y += sparks[i].v.dy*(1-decay)/5
            sparks[i].v.dx *= decay; sparks[i].v.dy = sparks[i].v.dy*decay + 146*dt
        }
        sparks.removeAll { $0.age >= 1 }
    }

    // Render all strands and particles in fixed batches. No per-spark layers,
    // live blur, window-sized texture readbacks or display capture.
    struct Frame {
        let bands = (0..<4).map { _ in CGMutablePath() }
        let white = CGMutablePath()
        let penumbra = (0..<4).map { _ in CGMutablePath() }
        let corona = (0..<4).map { _ in CGMutablePath() }
        // The glow has to shrink with the light source. A fixed-width stroke
        // leaves blunt dots and rings around the faintest tips of the spray.
        func filament(_ line: [(CGPoint,CGFloat)], band: Int, core: CGFloat) {
            WandPointerTrail.ribbon(line,6,.zero,into:penumbra[band])
            WandPointerTrail.ribbon(line,2.35,.zero,into:corona[band])
            WandPointerTrail.ribbon(line,1,.zero,into:bands[band])
            if core > 0 { WandPointerTrail.ribbon(line,core,.zero,into:white) }
        }
        var blooms: [(CGPoint,CGFloat,CGFloat,Int)] = []
        func streak(_ a: CGPoint, _ b: CGPoint, _ radius: CGFloat, band: Int, core: Bool = true) {
            let dx = b.x-a.x, dy = b.y-a.y
            let length = max(0.1,hypot(dx,dy)), x = dy*radius/length, y = -dx*radius/length
            func dart(_ path: CGMutablePath, _ size: CGFloat) {
                path.move(to:a)
                path.addLine(to:CGPoint(x:b.x + x*size, y:b.y + y*size))
                path.addLine(to:CGPoint(x:b.x - x*size, y:b.y - y*size))
                path.closeSubpath()
            }
            dart(penumbra[band],4.6)
            dart(corona[band],2)
            dart(bands[band],1)
            if core { dart(white,0.42) }
        }
    }

    func frame(head: CGPoint) -> Frame {
        var image = Frame()
        var legs = Array(repeating:[(CGPoint,CGFloat)](),count:6)
        func finish() {
            for j in legs.indices {
                let band = j == 0 ? (drag ? 1 : 0) : (drag ? 1+j%2 : (j-1)%3)
                let samples = legs[j]
                if samples.count > 1 {
                    image.filament(samples,band:band,core:j == 0 ? 0.50 : (j%2 == 0 ? 0.28 : 0))
                }
                legs[j].removeAll(keepingCapacity:true)
            }
        }
        // Parameterise by real path length. Equal hand travel produces the same
        // twists at each sensor rate. The wave moves even between input frames.

        for (i,k) in path.enumerated() {
            if k.start || i == 0 { finish(); continue }
            let previous = path[i-1]
            let count = max(1,Int(ceil((k.distance-previous.distance)/6)))
            for segment in 1...count {
                let t = CGFloat(segment)/CGFloat(count)
                let x = previous.p.x+(k.p.x-previous.p.x)*t, y = previous.p.y+(k.p.y-previous.p.y)*t
                let nx = previous.normal.dx+(k.normal.dx-previous.normal.dx)*t
                let ny = previous.normal.dy+(k.normal.dy-previous.normal.dy)*t
                let s = previous.distance+(k.distance-previous.distance)*t, back = travel-s
                let tip = WandPointerTrail.ease(hypot(x-head.x,y-head.y),10,42)
                let tail = WandPointerTrail.ease(s-(path.first?.distance ?? 0),0,64)
                let extent = max(0,1-k.age*k.age) * (1-WandPointerTrail.ease(back,350,605)) * tail
                let width = tip * extent * sqrt(k.power)
                if width < 0.025 { finish(); continue }
                let wave = pow(max(0,cos(s*0.021-phase)),6)
                let fraction = (s*0.021-phase)/(2*CGFloat.pi)
                let advance = (k.distance-previous.distance)*0.021/(2*CGFloat.pi*CGFloat(count))
                if floor(fraction) != floor(fraction-advance), width > 0.09, image.blooms.count < 3 {
                    image.blooms.append((CGPoint(x:x,y:y),48,width*0.95,drag ? 1 : 0))
                }
                let fan = min(1,back/86) * (drag ? 0.58 : 1) * (0.44+0.56*width)
                for j in 0...5 {
                    let f = CGFloat(j)
                    let angle = (j < 4 ? 1.0 : -1.0)*(s*(0.021+0.0019*f)-phase) + f*2.4 + 0.6*sin(s*0.035-phase+f)
                    let radius = j == 0 ? 2.4 : (6+f*4.9+12*wave)
                    let h = fan * radius * sin(angle)
                    let depth = 0.70+0.30*cos(angle)
                    let size = (j == 0 ? 2.8+wave*1.65 : (1.7-f*0.16+wave*0.85)*depth)*width
                    legs[j].append((CGPoint(x:x+nx*h,y:y+ny*h),size))
                }
            }
        }
        finish()
        for e in strikes {
            let u = e.age, fade = (1-u)*(1-u)*e.power
            let clear = WandPointerTrail.ease(WandPointerTrail.gap(e.p, head),8,34)
            if clear > 0 && fade > 0.04 {
                image.blooms.append((e.p,85+33*u,min(1,fade*1.65)*clear,e.band))
                let reach = (8+83*fade)*clear
                for side: CGFloat in [-1,1] {
                    image.streak(CGPoint(x:e.p.x+reach*side,y:e.p.y),e.p,1.6*fade,band:e.band)
                    image.streak(CGPoint(x:e.p.x,y:e.p.y+reach*0.48*side),e.p,1.25*fade,band:e.band)
                }
            }
            // Broken shock fronts dissipate as the spray escapes the impact.
            if !e.click && u > 0.43 { continue }
            let r = 11 + (1-pow(1-u,3))*(e.click ? 22 : 27+31*e.power)
            for j in 0..<3 {
                let offset = CGFloat(j)*2.094 + u*0.55 + e.p.y*0.15
                var points: [(CGPoint,CGFloat)] = []
                for i in 0...12 {
                    let t = CGFloat(i)/12, angle = offset+t*(e.click ? 2.09-u*0.82 : 1.76-3*u)
                    let pt = CGPoint(x:e.p.x+cos(angle)*r,y:e.p.y+sin(angle)*r)
                    let opacity: CGFloat = e.click ? (1-u)*(1.7-u) : (0.43-u)*1.8
                    let h = sin(.pi*t)*opacity*WandPointerTrail.ease(WandPointerTrail.gap(pt,head),8,11)
                    points.append((pt,h))
                }
                image.filament(points,band:e.band,core:0.24)
            }
        }
        for s in sparks {
            let fade = (1-s.age*s.age)*WandPointerTrail.ease(WandPointerTrail.gap(s.p,head),9,17)
            if fade < 0.06 { continue }
            let tail = min(0.049,max(0.008,s.span*s.age*0.76))
            let start = CGPoint(x:s.p.x-s.v.dx*tail,y:s.p.y-s.v.dy*tail)
            image.streak(start,s.p,s.size*fade,band:s.band)
        }
        return image
    }
    // Batched light passes. Reuse the paths for both the coloured halo and
    // the white-hot filament. Only seven small spots can glow at a time.
    final class Ink {
        private static let colours = [0x00ccff,0x3162ff,0xb071ff,0xffb95e]
        private let halo = colours.map { _ in CAShapeLayer() }
        private let edge = colours.map { _ in CAShapeLayer() }
        private let body = colours.map { _ in CAShapeLayer() }
        private let core = CAShapeLayer()
        private let spots = (0..<7).map { _ in CAGradientLayer() }
        private static func colour(_ index: Int, _ alpha: CGFloat) -> CGColor {
            let c = colours[index]
            return CGColor(srgbRed:CGFloat(c>>16)/255,green:CGFloat((c>>8)&255)/255,blue:CGFloat(c&255)/255,alpha:alpha)
        }
        init(_ target: CALayer) {
            for i in Self.colours.indices {
                let tint = i == 0 ? 1 : i
                halo[i].fillColor = Self.colour(tint,0.13)
                edge[i].fillColor = Self.colour(i,0.36)
                body[i].fillColor = Self.colour(i,0.94)
            }
            core.fillColor = CGColor(srgbRed:0.93,green:1,blue:1,alpha:1)
            for layer in halo + edge + body + [core] { target.addSublayer(layer) }
            for spot in spots {
                spot.type = .radial; spot.startPoint = CGPoint(x:0.5,y:0.5); spot.endPoint = CGPoint(x:1,y:1)
                spot.locations = [0,0.055,0.16,0.4,1]
                target.addSublayer(spot)
            }
        }
        func clear() {
            for layer in halo + edge + body + [core] { layer.path = nil }
            for spot in spots { spot.isHidden = true }
        }
        func show(_ image: Frame, scale: CGFloat) {
            for i in Self.colours.indices {
                for (layer,path) in [(halo[i],image.penumbra[i]),(edge[i],image.corona[i]),(body[i],image.bands[i])] {
                    layer.contentsScale = scale
                    layer.path = path.isEmpty ? nil : path
                }
            }
            core.contentsScale = scale; core.path = image.white.isEmpty ? nil : image.white
            for (i,spot) in spots.enumerated() {
                spot.isHidden = i >= image.blooms.count
                guard !spot.isHidden else {continue}
                let (p,r,amount,band) = image.blooms[i]
                spot.bounds = CGRect(x:0,y:0,width:r*2,height:r*2);spot.position = p
                spot.opacity = Float(amount)
                spot.colors = [CGColor(gray:1,alpha:1),CGColor(gray:1,alpha:0.95),
                               Self.colour(band,0.86),Self.colour(band,0.35),Self.colour(band,0)]
            }
        }
    }
}
