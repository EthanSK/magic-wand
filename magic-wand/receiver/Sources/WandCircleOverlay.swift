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
            !screenshotActive && other==0 && debugControlFlags[.circleScreenshot]==true
        if let trace=screenshot.trace {
            let valid=eligible && screenshot.expired(now:now)==nil
            if valid && down {return}
            trace.finish(capture:valid && wasDown && !down)
            endScreenshot(reason:valid ? "circle released":"circle cancelled",contextActive:false)
        } else if down && !wasDown && eligible && screenshot.phase == .idle && !pointerDisplays.isEmpty {
            // Only the deliberate mouse + right chord may borrow the review
            // pointer. Check once on entry. Either key may come up first.
            guard selectedReviewMode == nil || (senseRoleRouter.mouseClaimed && senseRoleRouter.circleDown) else{return}
            guard let trace=circleOverlay.start(at:currentPointerOrigin(),displays:pointerDisplays,rainbow:debugControlFlags[.rainbowScreenshot] ?? false,showsCursor:debugControlFlags[.screenshotCursor] == true,
                preview:debugControlFlags[.screenshotPreview] != false,rgb:screenshotLineColor,light:{[weak self] in self?.senseVirtual?.drawingLight($0)}) else{return}
            circling.cancel()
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
    private let lock=NSLock()
    private var restore:(()->Void)?
    var imageTaken:(()->Void)?
    init(visible:Bool, hide:()->Bool={CGDisplayHideCursor(CGMainDisplayID()) == .success},
         show:@escaping ()->Void={_ = CGDisplayShowCursor(CGMainDisplayID())}) {
        if !visible && hide() {restore=show}
    }
    // The capture worker and a deadline outside the AppKit run loop can
    // race. Balance just the hide owned by this stroke, exactly once.
    @discardableResult func finish()->Bool {
        lock.lock()
        let show=restore,release=imageTaken
        restore=nil;imageTaken=nil
        lock.unlock()
        release?();show?()
        return show != nil || release != nil
    }
    func releaseIfStalled(after seconds:Double=0.65, notify:@escaping ()->Void){
        DispatchQueue.global(qos:.userInitiated).asyncAfter(deadline:.now()+seconds) { [weak self] in
            if self?.finish()==true { notify() }
        }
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
        let path=Self.border(box)
        if !success {path.move(to:box.origin);path.addLine(to:CGPoint(x:box.maxX,y:box.maxY))}
        let outline=Self.outline(path,success ? .systemGreen:.systemOrange)
        layer.addSublayer(outline)
        fade(outline,duration:0.55)
        DispatchQueue.main.asyncAfter(deadline:.now()+0.56) {outline.removeFromSuperlayer()}
    }
    // Both kinds of screenshot share this one line. It rests invisible, so
    // only its animation ever shows it.
    private static func outline(_ path:CGPath,_ color:NSColor)->CAShapeLayer {
        let outline=CAShapeLayer()
        outline.path=path;outline.strokeColor=color.cgColor
        outline.fillColor=nil;outline.lineWidth=2;outline.lineJoin = .round
        outline.shadowColor=NSColor.black.cgColor;outline.shadowOpacity=0.8
        outline.shadowRadius=1;outline.shadowOffset = .zero
        outline.opacity=0
        return outline
    }
    /// A circled screenshot has no dim crop guide to brighten, so its box
    /// arrives as well as leaves. Its size never moves. It marks what was
    /// really taken. With Reduce Motion it just shows, then goes.
    func confirm(_ rect:CGRect,duration:Double) {
        guard let layer else{return}
        CATransaction.begin();CATransaction.setDisableActions(true)
        defer {CATransaction.commit()}
        let outline=Self.outline(Self.border(rect.offsetBy(dx:-origin.x,dy:-origin.y)),.systemGreen)
        layer.addSublayer(outline)
        let still=NSWorkspace.shared.accessibilityDisplayShouldReduceMotion
        let pulse=CAKeyframeAnimation(keyPath:"opacity")
        pulse.values=still ? [1.0,1.0,0.0]:[0.0,1.0,1.0,0.0]
        pulse.keyTimes=still ? [0.0,0.85,1.0]:[0.0,0.15,0.4,1.0]
        pulse.duration=duration
        outline.add(pulse,forKey:"confirm")
    }
}

/// Ethan: "we have the green box fade in, pulse in like we do for the normal
/// screenshot mode. Once a screenshot is taken". The caller shows it only when
/// Agent Flow has accepted the picture, with the bounds that were captured.
/// "If the circle grows in size, we should take a new screenshot to replace the
/// old one", so a newer box takes the place of one still fading.
///
/// Main thread, in global points from the top left. Each display gets a small
/// pane over its own part of the box. The line is drawn whole in every one, so
/// it is cut by the seam between screens and never closed along it. The panes
/// ignore the mouse, take no focus and leave the pointer alone. — Claude Opus 5.6
enum WandCircleFeedback {
    private static let duration=0.8
    private static var panels=[NSPanel](),turn=0
    private static var explicit:UUID?,held:(rect:CGRect,until:Double)?

    static func show(rect:CGRect) {
        guard Thread.isMainThread else{DispatchQueue.main.async {show(rect:rect)};return}
        guard !rect.isNull,!rect.isInfinite,rect.minX.isFinite,rect.minY.isFinite,rect.width>2,rect.height>2 else{return}
        // His own screenshot comes first. Its list of windows to leave out is
        // already fixed, so a pane opened now could end up in the picture.
        guard explicit==nil else{held=(rect,ProcessInfo.processInfo.systemUptime+1);return}
        clear()
        guard let top=NSScreen.screens.first?.frame.maxY else{return}
        for screen in NSScreen.screens {
            let area=CGRect(x:screen.frame.minX,y:top-screen.frame.maxY,width:screen.frame.width,height:screen.frame.height)
            guard area.intersects(rect) else{continue}
            let piece=area.intersection(rect.insetBy(dx:-4,dy:-4).integral)
            let frame=CGRect(x:piece.minX,y:top-piece.maxY,width:piece.width,height:piece.height)
            let view=WandTraceView(frame:CGRect(origin:.zero,size:frame.size),origin:piece.origin)
            let p=NSPanel(contentRect:frame,styleMask:[.borderless,.nonactivatingPanel],
                          backing:.buffered,defer:false,screen:nil)
            p.animationBehavior = .none;p.backgroundColor = .clear;p.isOpaque=false;p.hasShadow=false;p.ignoresMouseEvents=true
            p.hidesOnDeactivate=false;p.collectionBehavior=[.canJoinAllSpaces,.fullScreenAuxiliary,.ignoresCycle]
            // Never layer zero, which is all a circled capture keeps of this app.
            p.level = .screenSaver;p.contentView=view;p.setFrame(frame,display:false)
            panels.append(p)
            view.displayIfNeeded();p.orderFrontRegardless()
            view.confirm(rect,duration:duration)
        }
        // Only the newest box may put the panes away.
        let mine=turn
        DispatchQueue.main.asyncAfter(deadline:.now()+duration+0.02) {if turn==mine {clear()}}
    }
    private static func clear() {
        turn &+= 1;held=nil
        for panel in panels {panel.orderOut(nil)}
        panels.removeAll()
    }
    /// An explicit screenshot is reading the screen. Returns the panes it must leave out.
    fileprivate static func begin(explicit id:UUID)->Set<CGWindowID> {
        explicit=id
        return Set(panels.compactMap{CGWindowID(exactly:$0.windowNumber)})
    }
    fileprivate static func end(explicit id:UUID) {
        guard explicit==id else{return}
        explicit=nil
        guard let waiting=held else{return}
        held=nil
        if ProcessInfo.processInfo.systemUptime<waiting.until {show(rect:waiting.rect)}
    }
}

/// A deadline travels with the stroke, including time waiting for the main
/// thread. A late screen capture must not turn into an unexpected file.
/// Only the final, exclusive rename competes with expiry. No image work or
/// file encoding runs under this lock or on the input lane.
final class WandShotDeadline {
    private let lock=NSLock()
    let end:DispatchTime
    private var closed=false, published=false
    init(seconds:Double=5) {end = .now()+seconds}
    var active:Bool {
        lock.lock();defer {lock.unlock()}
        return !closed && DispatchTime.now()<end
    }
    func publish(_ rename:()->Bool)->Bool {
        lock.lock();defer {lock.unlock()}
        guard !closed,DispatchTime.now()<end,rename() else{return false}
        published=true;closed=true
        return true
    }
    func close(_ success:Bool)->Bool {
        lock.lock();defer {lock.unlock()}
        closed=true
        return published || (success && DispatchTime.now()<end)
    }
}

/// Serialize files and results. Drawing never waits for the previous save.
final class WandCaptureQueue {
    struct Shot {
        let rect:CGRect
        let id=UUID()
        var showsCursor=false
        var cursor:WandInkCursor?
        var deadline=WandShotDeadline()
    }
    private var waiting=[Shot]()
    private var current:UUID?
    var taking:Bool {current != nil}
    var capture:((Shot,@escaping (Bool)->Void)->Void)?
    var report:(Shot,Bool)->Void={_,_ in}
    func submit(_ shot:Shot){
        waiting.append(shot)
        next()
    }
    private func next(){
        guard !taking,!waiting.isEmpty,let capture else{return}
        let shot=waiting.removeFirst()
        current=shot.id
        // Each completion can finish only its own shot. A timed-out
        // capture can still call back while a later shot is in flight.
        let complete: (Bool)->Void = { [weak self] success in
            guard let self,self.current==shot.id else{return}
            let result=shot.deadline.close(success)
            shot.cursor?.finish()
            self.current=nil
            self.report(shot,result)
            self.next()
        }
        guard shot.deadline.active else {complete(false);return}
        DispatchQueue.main.asyncAfter(deadline:shot.deadline.end) {complete(false)}
        capture(shot,complete)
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
            let own=Set(self.panels.compactMap{CGWindowID(exactly:$0.0.windowNumber)})
            guard own.count==self.panels.count else{complete(false);return}
            // The green box from a circled screenshot may still be fading.
            let excluded=own.union(WandCircleFeedback.begin(explicit:shot.id))
            let rect=shot.rect, showsCursor=shot.showsCursor
            log("CIRCLE_CAPTURE","started")
            Task.detached(priority:.userInitiated) {
                guard shot.deadline.active else {DispatchQueue.main.async {complete(false)};return}
                let image=try? await WandScreenRegion.image(rect,excluding:excluded,showsCursor:showsCursor,deadline:shot.deadline)
                // Never depend on the Settings window being responsive
                // to resume pointer movement once the pixels exist.
                shot.cursor?.finish()
                guard shot.deadline.active else {DispatchQueue.main.async {complete(false)};return}
                log("CIRCLE_CAPTURE", image == nil ? "no image":"pixels ready")
                let success=image.map{WandScreenshotFile.save($0,bounds:rect,deadline:shot.deadline)} ?? false
                DispatchQueue.main.async {complete(success)}
            }
        }
        queue.report={ [weak self] shot,success in
            log("CIRCLE_SCREENSHOT",success ? "saved":"capture or save failed")
            self?.results.append((shot,success))
            self?.presentNext()
            WandCircleFeedback.end(explicit:shot.id)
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
            let shot=bounds.map {WandCaptureQueue.Shot(rect:$0,showsCursor:showsCursor,cursor:cursor)}
            if shot != nil {
                pendingFrames+=1
                cursor.imageTaken={ [weak self] in
                    let now=ProcessInfo.processInfo.systemUptime
                    WandInputLane.shared.async {
                        guard let self else{return}
                        self.pendingFrames-=1
                        self.capturedThrough=max(self.capturedThrough,now)
                    }
                }
                // Start on the input lane, before enqueueing UI work. Even
                // a blocked Settings window cannot trap the pointer.
                cursor.releaseIfStalled {log("CIRCLE_CAPTURE","pointer released while waiting")}
                log("CIRCLE_CAPTURE","queued")
            } else {cursor.finish()}
            light(nil)
            let final=WandStroke(points:points,start:hue,rgb:rgb,offset:acceptedLength,selection:preview ? bounds:nil,pointOffset:indexed ? acceptedPoints:nil)
            DispatchQueue.main.async {
                self.ink=final
                self.render()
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
    static func image(_ rect:CGRect,excluding ids:Set<CGWindowID>,showsCursor:Bool,deadline:WandShotDeadline = .init(),
                      recordingPeer:pid_t? = nil,stillRecording:()->Bool = {true}) async throws ->CGImage? {
        let content=try await SCShareableContent.excludingDesktopWindows(false,onScreenWindowsOnly:false)
        guard deadline.active else{return nil}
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
            if let recordingPeer {
                // Exclude both apps' overlay panels by owner, even if a new
                // trail glass or outline panel opens after enumeration.
                let owners = content.applications.filter { $0.processID == getpid() || $0.processID == recordingPeer }
                guard owners.count == 2 else { return nil }
                let ordinary = content.windows.filter { window in
                    guard let pid = window.owningApplication?.processID else { return false }
                    return (pid == recordingPeer || pid == getpid()) && window.windowLayer == 0
                }
                filter = SCContentFilter(display:display,excludingApplications:owners,exceptingWindows:ordinary)
            } else if overlays.count==ids.count {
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
            guard deadline.active, stillRecording() else{return nil}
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
    static func save(_ image:CGImage, bounds:CGRect, deadline:WandShotDeadline) -> Bool {
        let location=UserDefaults.standard.persistentDomain(forName:"com.apple.screencapture")?["location"] as? String
        let folder:URL
        if let location,!location.isEmpty {
            folder=URL(fileURLWithPath:(location as NSString).expandingTildeInPath,isDirectory:true)
        } else if let desktop=FileManager.default.urls(for:.desktopDirectory,in:.userDomainMask).first {folder=desktop}
        else {return false}
        return write(image, bounds:bounds, in:folder, at:Date(),deadline:deadline) != nil
    }

    static func write(_ image:CGImage, bounds:CGRect, in folder:URL, at date:Date, deadline:WandShotDeadline = .init()) -> URL? {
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
        // Agent Flow can tell this silent ScreenCaptureKit save from a native
        // screenshot which macOS may already have sounded. No personal metadata.
        _ = setxattr(staging.path,"com.ethansk.wand.manualScreenshot","1",1,0,XATTR_NOFOLLOW)
        tag("kMDItemIsScreenCapture",true)
        let formatter=DateFormatter()
        formatter.locale=Locale(identifier:"en_US_POSIX")
        formatter.dateFormat="yyyy-MM-dd 'at' HH.mm.ss"
        let stem="Screenshot "+formatter.string(from:date)
        for index in 1...100 {
            let suffix=index == 1 ? "" : " (\(index))"
            let url=folder.appendingPathComponent(stem+suffix+".png")
            var collision=false
            if deadline.publish({
                if renamex_np(staging.path,url.path,UInt32(RENAME_EXCL)) == 0 {return true}
                collision=errno==EEXIST
                return false
            }) {return url}
            if !collision {return nil}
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
    // Main thread only. Do not sample the OS cursor during normal Wand use.
    static var sampleBounds = CGRect.null
    private var insideSample = false
    // Only the newest live trail samples the app. Read at most eight times
    // a second while scrolling, with a single request in flight. A stale,
    // missing or unsupported range falls back to the original feedback.
    // All fields here share the inbox lock. — GPT-6.3 Astra
    typealias RangeReader = (CGPoint, Bool, UInt) -> WandScrollRange?
    private let readRange: RangeReader?
    private let wheelQueue = DispatchQueue(label:"wand.trail.range",qos:.utility)
    private var rangeBusy = false, wheelBlocked = false
    private var rangeDue = 0.0, rangeExpires = 0.0, nextProbe = 0.0
    private var wheelAnchor = CGPoint.zero, wheelDirection = 0, wheelEpoch: UInt = 0
    private func forgetRange() {
        wheelEpoch &+= 1
        wheelBlocked=false; rangeDue=0; rangeExpires=0; wheelDirection=0
    }
    func mousePressed() {
        guard charged || stories else { return }
        lock.lock(); defer { lock.unlock() }
        if charged {
            forgetRange()
            lastWheel=0; lastScroll=0; scrollPower=0; scrollMeter=ScrollMeter()
        }
        guard stories, allowed, touching, mix.interactiveSpells, !hud, !followsMac, !previewing else { return }
        send(.mousePress)
    }
    private func showSpeedLines(_ p: CGPoint, x: Double, y: Double, now: Double, gap: Double) -> Bool {
        guard charged, let readRange else { return true }
        let vertical = abs(y) >= abs(x)
        let positive = (vertical ? y : x) > 0
        let direction = (vertical ? 1 : 2) * (positive ? 1 : -1)
        if gap > 0.25 || direction != wheelDirection || Self.gap(p,wheelAnchor) > 5 {
            forgetRange()
            wheelAnchor=p; wheelDirection=direction
        }
        if !rangeBusy && now >= max(nextProbe,rangeDue) {
            rangeBusy=true; nextProbe=now+0.125
            let epoch=wheelEpoch
            wheelQueue.async { [weak self] in
                let range=readRange(p,vertical,epoch)
                WandTrailTiming.shared.probed(known:range != nil && range?.motion == nil, tracking:range?.motion != nil)
                guard let self else { return }
                self.lock.lock(); defer { self.lock.unlock() }
                self.rangeBusy=false
                guard epoch==self.wheelEpoch else { return }
                // Never use a late probe to silence a fresh stroke. A single
                // missing reply need not undo a still-fresh confirmed edge.
                let received = ProcessInfo.processInfo.systemUptime
                if let range, received < now + 0.25 {
                    self.wheelBlocked=range.blocked(positive:positive)
                    self.rangeExpires=now+0.25
                } else {
                    self.rangeDue=now+(self.jet ? 0.25 : 0.6)
                    if !self.jet { self.wheelBlocked=false }
                }
            }
        }
        return !wheelBlocked || now >= rangeExpires
    }


    // Ethan wants the stream to leave the edge that faces travel. Quartz
    // points start at the hotspot, often nowhere near the glyph's centre.
    // Read only the cursor artwork, never the desktop. Refresh on the display
    // thread at most four times a second, outside the input lock.
    struct CursorRim {
        let outline: [CGPoint]
        static let arrow = CursorRim(outline: [.zero, CGPoint(x:0,y:15), CGPoint(x:12,y:12), CGPoint(x:8,y:18)])
        func exit(_ way: CGVector) -> CGPoint {
            var reach = -CGFloat.infinity, edge = CGPoint.zero
            for point in outline {
                let along = point.x * way.dx + point.y * way.dy
                if along > reach { reach = along; edge = point }
            }
            return CGPoint(x:edge.x + 3 * way.dx, y:edge.y + 3 * way.dy)
        }
        static func read(_ cursor: NSCursor?) -> Self {
            guard let cursor else {return .arrow}
            let size = cursor.image.size
            guard size.width > 0, size.width <= 256, size.height > 0, size.height <= 256,
                  let image = cursor.image.cgImage(forProposedRect:nil,context:nil,hints:nil),
                  let mask = CGContext(data:nil,width:64,height:64,bitsPerComponent:8,bytesPerRow:256,
                                       space:CGColorSpaceCreateDeviceRGB(),bitmapInfo:CGImageAlphaInfo.premultipliedLast.rawValue),
                  let data = mask.data else {return .arrow}
            mask.draw(image, in:CGRect(x:0,y:0,width:64,height:64))
            let alpha = data.assumingMemoryBound(to:UInt8.self)
            var edge = [CGPoint]()
            let hot = cursor.hotSpot
            for y in 0..<64 {
                // Row endpoints also cover oblique motion. Ignore the shadow.
                guard let lo = (0..<64).first(where:{alpha[4*(y*64+$0)+3] >= 128}),
                      let hi = (lo..<64).last(where:{alpha[4*(y*64+$0)+3] >= 128}) else {continue}
                let row = (CGFloat(y)+0.5)*size.height/64 - hot.y
                edge.append(CGPoint(x:CGFloat(lo)*size.width/64-hot.x,y:row))
                edge.append(CGPoint(x:CGFloat(hi+1)*size.width/64-hot.x,y:row))
            }
            return edge.isEmpty ? .arrow : CursorRim(outline:edge)
        }
    }
    private var rim = CursorRim.arrow, nextRim = 0.0
    private enum Style { case move, drag, scroll }
    private enum Event {
        case move(CGPoint, velocity: CGVector, strength: CGFloat, broke: Bool, dragging: Bool)
        case impact(CGPoint, WandTrailElement, Int = 0)
        case puff(CGPoint?)
        case mousePress, padLift
        case releaseSpell // Preserve a brief lift even if the next touch lands before the next frame.
        case plume // wake only, never carries a sampled desktop position
        case scroll(CGPoint, way: CGVector, strength: CGFloat, travelling: Bool, style: WandTrailElement?, pointsPerSecond: CGFloat?)
    }
    private struct Node { var p: CGPoint, v: CGVector; let half: CGFloat, travel: CGFloat; var age = 0.0; let start: Bool }
    private struct Drop { var p: CGPoint, v: CGVector; let radius: CGFloat; var age = 0.0; let life: Double }

    // Shared with the input thread, always under the lock.
    private let lock = NSLock()
    private var inbox: [Event] = []
    private var queuedFrom = 0.0, dropped = 0
    private var posted = false, awake = false
    private var lastPoint = CGPoint.zero, lastAt = 0.0, lastScroll = 0.0
    private var sweepX = 0.0, sweepY = 0.0, scrollPower = 0.0, lastWheel = 0.0
    private var reducedMotion = false
    private var pace: CGFloat = 0, flowX: CGFloat = 0, flowY: CGFloat = 0

    // Main thread only.
    private var glass: [Glass] = [], active = 0, timer: Timer?
    private var bedtime: Float = 1
    /// How bright the light is, from 1 in the day down to 0.3 at bedtime. The host works out when.
    /// Call it on the main queue. It never wakes the trail or draws a frame, and nothing on the
    /// input lane or in a frame reads it. — Claude Opus 5.6
    func setBedtimeIntensity(_ factor: Float) {
        let level = factor.isFinite ? min(1, max(0.3, factor)) : 1
        guard level != bedtime else { return }
        bedtime = level
        glass.forEach { $0.dim(to: level) }
    }
    private var nodes: [Node] = [], drops: [Drop] = [], ring: (at: CGPoint, age: Double)?
    private var head = CGPoint.zero, laid = CGPoint.zero, heading = CGVector.zero, course: CGVector?
    private var energy: CGFloat = 0, travel: CGFloat = 0, shed: CGFloat = 0, residue: CGFloat = 0
    private var style = Style.move, open = false, blank = true, clock = 0.0, quiet = 0.0

    private let single: Bool
    private let anchored: Bool
    private let cosmos = WandCosmos()
    private var meter = WandSpellMeter(), statsHome: CGRect?
    private var streams: WandLightStreams
    // Input lane. A switch never waits on a window or a screen lookup.
    private var allowed = true, recording = false, touching = false, painting = false
    private var mix = WandTrailMix(), configured = false, hud = false, showStats = false
    // Ethan wants the plume when lifting his thumb, even after the trace
    // has dried. Only an actual Wand post can give us a place to light it.
    // Never ask where a different mouse has moved the cursor.
    private var wandPoint: CGPoint?
    private var confirmedVoice = false
    // Keep the real recording independent of a three-way preview.
    private var recordingIvy: Bool {
        stories && mix.loopCasting && mix.natureTrail && mix.hud > 0 && mix.recording > 0 &&
            confirmedVoice && hud && !previewing
    }
    private var sparkAt: (p: CGPoint, start: Double)?
    private var liftedUntil: Double = 0
    // Latest. Ethan: "when I touch it ... can I spark the flame a bit? And then it rests and it
    // can be slightly more inflamed ... while I'm touching the touchpad versus not". And "I see
    // like a glitch of a flame sometimes ... when I don't touch it and it jolts".
    //
    // A touch lights at once and never waits to be believed. A brush too short to be a thumb just
    // can't earn the thumb-up plume, so a jolt fades before it blooms. A contact that drops out and
    // comes straight back is still the same touch. It is all judged from the edges the host sends,
    // under the lock, with no timer of its own. — Claude Opus 5.6
    private var landedAt = -Double.infinity, leftAt = -Double.infinity, tappedAt = -Double.infinity
    private var meant = true, restUntil = 0.0
    private var cue: WandFlameCue?, cuedAt = -Double.infinity
    // Ethan wants a subtle response on first touching the pad, including
    // before the first move. Only a hardware edge can start it. Never let
    // a stale contact or a visual wake take pointer ownership from the Mac.
    private var contact: (time:Double, p:CGPoint?, drag:Bool)?
    func padDown(at arrival: Double) {
        lock.lock(); defer { lock.unlock() }
        guard stories, mix.touchGlint, allowed, !reducedMotion, selecting == nil,
              mix.movement > 0 || recording else { return }
        let now = ProcessInfo.processInfo.systemUptime
        guard now >= arrival, now - arrival < 0.12, now - tappedAt > 0.075,
              !meant || now - leftAt >= 0.12 else { return }
        contact = (arrival, nil, false)
        send(.plume)
    }
    // The host has already applied the user's LED brightness, channel mix,
    // fades and cadence. Read its requested red byte, never a second clock.
    // A light sample alone cannot start a recording, wake a trail or move it.
    private var redLight: (at: Double, fraction: Float)?
    func recordingLight(red: UInt8, peakPercent: Int, enabled: Bool) {
        guard selection else { return }
        lock.lock(); defer { lock.unlock() }
        guard enabled, allowed, !reducedMotion, mix.recording > 0, peakPercent > 0 else {
            redLight = nil
            return
        }
        let peak = (255 * Double(peakPercent) / 100).rounded()
        redLight = (ProcessInfo.processInfo.systemUptime, Float(min(1, Double(red) / peak)))
    }

    // Keep a visible ember at the trough. A lost feed cannot leave an old
    // dim level applied to the next stroke. Repeated equal bytes are coalesced.
    private func fireOpacity(at now: Double) -> Float {
        // Repeated red bytes are coalesced. A held, quiet recording must
        // not flash back to maximum after a moment of silence. Keep fire
        // legible along the stroke without covering the actual aim point.
        if mix.elementScroll, recording, let redLight {
            return 0.58 + 0.42 * sqrt(redLight.fraction)
        }
        guard recording, let redLight, now - redLight.at < 0.6 else { return 1 }
        return 0.22 + 0.78 * redLight.fraction
    }
    private func plume(at now: Double) -> CGPoint? {
        guard mix.touchFlame else {
            return jet && recording && !touching && !reducedMotion && now < liftedUntil ? wandPoint : nil
        }
        // Ethan: "I've got the touchpad down. We don't see the flame ... We should now because it's
        // actually much more subtle". Only over a real Wand position, and never on a sleeping Wand.
        guard jet, recording, allowed, !reducedMotion else { return nil }
        return touching || now < min(liftedUntil, restUntil) ? wandPoint : nil
    }
    // Call under the lock.
    private func prompt(_ kind: WandFlameCue, at now: Double) {
        guard jet, mix.touchFlame, recording, allowed, !reducedMotion, wandPoint != nil else { return }
        // A tap can land, click and lift inside one frame. The click is the part to show.
        if kind == .lift, cue == .click { return }
        cue = kind; cuedAt = now
    }
    // Call under the lock, once `configure` has settled who owns the fire. `wandLed` is whether the
    // Wand owned it before. A thumb resting while the mouse paints says nothing here.
    private func feel(landed: Bool, left: Bool, wandLed: Bool, at now: Double) {
        if landed {
            if meant && now - leftAt < 0.12 {
                if cue == .lift { cue = nil }
            } else {
                landedAt = now
                if !mix.touchGlint && !followsMac { prompt(.touch, at: now) }
            }
        }
        if left {
            meant = now - landedAt >= 0.08 || tappedAt >= landedAt
            leftAt = now
            if !meant { cue = nil } else if wandLed && now < liftedUntil { prompt(.lift, at: now) }
        }
        // A brush leaves an earlier plume its own ending, neither cut short nor renewed.
        if !touching && meant { restUntil = liftedUntil }
        if !recording { cue = nil }
    }
    // V3–5 colour a real Wand stroke. Recording never owns the Mac cursor.
    // Use the same gap that separates two strokes so brief packet gaps
    // don't flicker and a stationary microphone can't run a display timer.
    private static let strokeGap = 0.15
    private var firePoint: CGPoint?
    private var appAction: (time: Double, point: CGPoint?)?
    private var lastInput: Double?
    private var clearOnFrame = false
    // Agent Flow's switch lends this fire to the Mac's own pointer while its
    // microphone is on, with or without a Wand. `allowed` still means the Wand
    // may draw. With the switch off, `desktop` is false and none of this runs.
    //
    // There is one fire, and the newest input owns it. A thumb moving the Wand
    // takes it, and the next mouse or trackpad movement takes it back. The
    // frame that draws the fire also reads the pointer, so there is no event to
    // wait for and no reading while nothing burns. — Claude Opus 5.6
    private var desktop = false, sparking = false, previewing = false
    private var live: Bool { allowed || desktop }
    private var followsMac: Bool { desktop && (recording || previewing) && !reducedMotion && !(touching && lastInput != nil) }
    /// AppKit's own coordinates. A replay supplies its own.
    var mouseLocation: () -> CGPoint = { NSEvent.mouseLocation }
    // The Mac's pointer takes over. Paint already on the glass dries as usual.
    private func handOver() {
        lastInput = nil; appAction = nil; selecting = nil; wandPoint = nil; cue = nil
    }
    // A settled fire paints 30 times a second. Let its timer wake no more often
    // than that, and bring it straight back for a movement, a touch or a stop.
    private var resting = false
    private func rouse() {
        guard resting else { return }
        resting = false
        DispatchQueue.main.async { [weak self] in self?.timer?.fireDate = Date() }
    }
    // Main thread. Real pointer positions only. Never extrapolate a fast turn.
    // A change of element belongs to the last real Wand point. It never
    // animates the pointer itself or holds a click for a visual transition.
    private var previousElement: WandTrailElement?
    private var transfer: (from: WandTrailElement, to: WandTrailElement, at: CGPoint, time: Double)?
    private var burning = false, onPad = false
    private var displays: [(rect: CGRect, scale: CGFloat)] = []
    private var displayTop: CGFloat = 0
    private var preparedDisplays = false
    private var motionObserver: NSObjectProtocol?
    private var layoutObserver: NSObjectProtocol?
    // The second press can still be a double click. Only a changed, posted
    // drag position can light the selection cue, even for a one-point move.
    // The app still decides what gets selected. No target probe or delay.
    private struct SelectionPoint {
        let from: CGPoint, tip: CGPoint, at: Double, stroke: UInt
        /// Latest only. Which way its two filaments lie from here, settled when it is laid.
        var side = CGVector(dx: 0, dy: 1)
    }
    private var selecting: SelectionPoint?, selectionStroke: UInt = 0 // inbox lock
    private var selectionMarks: [SelectionPoint] = [] // display lane only
    private let charged: Bool, expanding: Bool, jet: Bool, elemental: Bool, selection: Bool
    let stories: Bool, counted: Bool
    init(single: Bool = false, travelling: Bool = false, charged: Bool = true, expanding: Bool = true, jet: Bool = false, elemental: Bool = false, selection: Bool = false, stories: Bool = false, counted: Bool = true, readRange: RangeReader? = nil) {
        self.charged = charged && !single && !travelling
        self.expanding = self.charged && expanding
        self.jet = self.expanding && jet
        self.elemental = self.jet && elemental
        self.selection = self.elemental && selection
        self.stories = self.selection && stories
        self.counted = self.stories && counted
        self.readRange = readRange
        self.single = single
        anchored = !single && !travelling
        streams = WandLightStreams(anchored: !single && !travelling, charged: self.charged, expanding: self.expanding, jet: self.jet, elemental: self.elemental, closeSpray: self.selection, stories: self.stories)
    }

    func configure(allowed: Bool, recording: Bool, touching: Bool, mix: WandTrailMix, liftedUntil: Double = 0, hud: Bool = false, showStats: Bool = false, desktop: Bool = false, previewing: Bool = false) {
        guard anchored else {return}
        lock.lock()
        let now = ProcessInfo.processInfo.systemUptime
        let wasLit = followsMac || plume(at: now) != nil, wasLive = live, lives = allowed || desktop
        let old = WandTrailElement.pointer(recording: self.recording, hud: self.hud, mix: self.mix)
        self.liftedUntil = liftedUntil
        self.showStats = stories && showStats
        let nextPreview = stories && previewing && desktop
        let switched = self.previewing != nextPreview || (nextPreview && self.hud != hud)
        self.previewing = nextPreview
        self.hud = elemental && hud
        let burning = lives && recording && mix.recording > 0 && !(stories && hud && mix.hud > 0)
        // A real recording edge, independent of HUD visibility. Closing
        // the menu or getting the next level must not re-ignite the cursor.
        let catching = stories && configured && !confirmedVoice && burning && !nextPreview && !switched
        confirmedVoice = recording
        if !burning { sparkAt = nil; sparking = false }
        if !allowed || switched || old != .pointer(recording:burning, hud:self.hud, mix:mix) { contact = nil }
        let changed = switched || self.touching != touching || self.recording != burning
        // A resting thumb can change the sensor state while the physical
        // mouse is painting. Only a real Wand stroke should lift that brush.
        let mouseContinues = followsMac && desktop && (burning || nextPreview) && lastInput == nil
        let landed = touching && !self.touching, left = self.touching && !touching, wandLed = !followsMac
        if self.touching != touching && !mouseContinues {
            // Lifting and re-entering the pad starts a new stroke at the
            // current pointer. A previous fast sweep must not light a tap.
            painting = false; pace = 0; flowX = 0; flowY = 0; lastAt = 0
        }
        if !burning || touching != self.touching { firePoint = nil }
        if !burning { redLight = nil }
        let start = jet && lives && (!configured || !wasLive)
        // Trying a look changes the brush, without dropping queued clicks,
        // handing off the cursor or restarting a spell. — GPT-6.3 Astra
        var prior = self.mix
        prior.mouseLook = mix.mouseLook
        prior.recordingLook = mix.recordingLook
        prior.hudLook = mix.hudLook
        let purge = configured && (wasLive && !lives || prior != mix)
        // The Wand has gone to sleep or left. The fire stays with the Mac.
        if self.allowed && !allowed && desktop { handOver(); redLight = nil }
        self.recording = burning; self.touching = touching; self.mix = mix
        self.allowed = allowed; self.desktop = desktop; configured = true
        if purge {
            let keepOwner = jet && lives ? wandPoint : nil, stamp = lastInput
            discard()
            if let keepOwner { wandPoint = keepOwner; lastInput = stamp }
            if jet && lives { clearOnFrame = awake }
            else { DispatchQueue.main.async { [weak self] in self?.clear() } }
        }
        if mix.recordingEight && !purge && ((left && burning) ||
            (changed && old != .pointer(recording: burning, hud: self.hud, mix: mix) && (old == .fire || burning))) {
            send(.releaseSpell)
        } else if mix.interactiveSpells && !purge && left && wandLed {
            // A lift and the next touch can arrive in one display frame.
            // Only end a cast held by a press. Free casting keeps its regrip.
            send(.padLift)
        }
        feel(landed: landed, left: left, wandLed: wandLed, at: now)
        if changed || purge { rouse() }
        if start { DispatchQueue.main.async { [weak self] in self?.prepareDisplays() } }
        // A lift can follow a long pause. Queue the edge even if the main
        // thread is about to go to sleep, but never queue repeated heartbeats.
        if catching && followsMac {
            // Only the main thread asks where the pointer is. It does so as it draws.
            sparking = true
            send(.plume)
        } else if catching && !reducedMotion, let p = wandPoint, touching || now < liftedUntil {
            sparkAt = (p, now)
            send(.plume)
        } else if stories && allowed && mix.trailTransitions && !purge && wandPoint != nil &&
                    (touching || now < liftedUntil) &&
                    old != .pointer(recording: burning, hud: self.hud, mix: mix) {
            send(.plume)
        } else if (!wasLit || purge) && (followsMac || plume(at: now) != nil) { send(.plume) }
        lock.unlock()
    }

    // An app activation on its own could be a keyboard shortcut, a mouse
    // click or another app opening. Allow one response to a recent Wand
    // action. No delay or polling while waiting for macOS to report it.
    func hudAction() {
        guard anchored else { return }
        lock.lock(); defer { lock.unlock() }
        guard allowed, mix.puff > 0, !reducedMotion else { return }
        let now = ProcessInfo.processInfo.systemUptime
        lastInput = now
        appAction = (now, nil)
    }
    func switchedApp() {
        lock.lock(); defer {lock.unlock()}
        guard let action = appAction else { return }
        appAction = nil
        if allowed && mix.puff > 0 && ProcessInfo.processInfo.systemUptime - action.time <= 0.5 {
            send(.puff(action.point))
        }
    }

    // Called by the existing passive mouse observer. Drop queued input
    // and old paint once per handover, including after a stationary click
    // or scroll that left no movement in the pointer origin history.
    func externalPointer(at time: Double) {
        lock.lock()
        if let contact, time >= contact.time { self.contact = nil }
        guard let lastInput, time >= lastInput else {
            if desktop { rouse() }
            lock.unlock(); return
        }
        if desktop && (recording || previewing) && !reducedMotion {
            // Agent Flow asked for the fire to stay with whichever pointer moves.
            handOver()
            if awake { rouse() } else { send(.plume) }
            lock.unlock(); return
        }
        discard()
        // Erase at the next paint boundary. This coalesces rapid handovers,
        // never flushes a transaction on the input lane and never wipes a
        // newer stroke queued between handover and the next display tick.
        clearOnFrame = awake
        rouse()
        lock.unlock()
    }
    deinit {
        timer?.invalidate()
        if let motionObserver {NSWorkspace.shared.notificationCenter.removeObserver(motionObserver)}
        if let layoutObserver {NotificationCenter.default.removeObserver(layoutObserver)}
    }

    var showingSelection: Bool {
        guard selection else { return false }
        return lock.withLock { selecting != nil }
    }

    func endSelection() {
        guard selection else { return }
        lock.lock()
        selecting = nil
        rouse()
        lock.unlock()
    }

    func move(to point: CGPoint, dragging: Bool, selectionOrigin: CGPoint? = nil) {
        let now = ProcessInfo.processInfo.systemUptime
        lock.lock(); defer { lock.unlock() }
        guard !anchored || (live && !reducedMotion) else {return}
        // Keep just the latest actual post for the display. Slow selection
        // must remain visible even too far apart to make a continuous beam.
        if selection && allowed {
            if dragging, let from = selectionOrigin, from != point, mix.drag > 0 {
                if selecting == nil { selectionStroke &+= 1 }
                selecting = SelectionPoint(from: from, tip: point, at: now, stroke: selectionStroke)
            } else { selecting = nil }
        }
        // With no thumb on the pad, the fire already follows the Mac's pointer,
        // and this post moved it. Drawing it here as well would draw it twice.
        if desktop && touching && lastInput == nil && followsMac {
            // The Wand really moved. Start its new stroke here instead of
            // joining the two devices with an invented streak.
            painting = false; pace = 0; flowX = 0; flowY = 0; lastAt = 0
        }
        if desktop && !touching {
            lastInput = now
            if followsMac {
                if jet { wandPoint = point }
                rouse()
                return
            }
        }
        stroke(to: point, dragging: dragging, now: now, wand: true)
    }
    // Call under the lock. `wand` is a post from the Wand. Otherwise it is the
    // Mac's pointer as this frame found it, and it needs no thumb on a pad.
    private func stroke(to point: CGPoint, dragging: Bool, now: Double, wand: Bool) {
        let memory = 0.045
        let wait = max(0, now - lastAt), dx = point.x - lastPoint.x, dy = point.y - lastPoint.y
        let distance = hypot(dx, dy)
        guard distance > 0 || lastAt == 0 || (wand && selecting != nil) else { return }
        // A pause, a recentre or another mouse is not a stroke across the screen.
        let broke = wait > Self.strokeGap || distance > (charged && wait < 0.055 ? 850 : 420)
        // A fading sum, not distance / time: Bluetooth can deliver two moves at once.
        let keep = broke ? 0 : CGFloat(exp(-wait / memory)), add = broke ? 0 : 1 / CGFloat(memory)
        pace = pace * keep + distance * add
        flowX = flowX * keep + dx * add; flowY = flowY * keep + dy * add
        lastPoint = point; lastAt = now
        if wand {
            lastInput = now
            if jet { wandPoint = point }
            else if recording && (touching || dragging) { firePoint = point }
        }
        let strength: CGFloat
        if anchored {
            // Ethan wants a little more light as he slows down, and nothing
            // over a precise target. Avoid toggling on every noisy crossing.
            let level = dragging ? mix.drag : mix.movement
            // Use recent displacement rather than adding up speed. A brisk
            // correction within a small button deserves only a hairline.
            // Reversing a few pixels repeatedly cannot charge a long sweep.
            let fade = exp(-wait / 0.18)
            if broke || level == 0 || (wand && !touching) {
                painting = false; sweepX = 0; sweepY = 0
            } else {
                sweepX = sweepX * fade + dx; sweepY = sweepY * fade + dy
                painting = pace > (painting ? 14 : 22)
            }
            let reach = Self.ease(hypot(sweepX, sweepY), 12, dragging ? 113 : 174)
            let speed = Self.ease(pace, 35, dragging ? 1120 : 1550)
            strength = painting ? 0.042 + 0.958 * speed * (0.027 + 0.973 * reach) : 0
        } else { strength = single ? Self.ease(pace, 800, 2800) : Self.ease(pace, 530, 1900) }
        // A quiet aim outside recording never wakes the main thread.
        guard strength > 0 || awake || firePoint != nil || plume(at: now) != nil || selecting != nil else { return }
        send(.move(point, velocity: CGVector(dx: flowX, dy: flowY), strength: strength, broke: broke, dragging: dragging))
    }
    func click(at point: CGPoint, count: Int64 = 1, tap: Bool = true) {
        lock.lock(); defer { lock.unlock() }
        guard !anchored || (allowed && !reducedMotion) else {return}
        let now = ProcessInfo.processInfo.systemUptime
        if !tap && !(counted && count > 1) {
            guard counted, mix.dragCue, mix.drag > 0, count == 1 else { return }
            // One cue per accepted drag. Reuse the touch slot so the two
            // cannot pile up. Movement owns the separate purple selection.
            contact = (now, point, true)
            send(.plume)
            return
        }
        lastInput = now
        if jet {
            wandPoint = point
            // A click proves the touch, however short, and even if it is posted after the lift.
            tappedAt = now; contact = nil
            if !touching { meant = true; restUntil = liftedUntil }
            if !followsMac && plume(at: now) != nil { prompt(.click, at: now) }
            if mix.movement == 0 && plume(at: now) != nil { send(.plume) }
        }
        selecting = nil
        if anchored && mix.puff > 0 { appAction = (now, point) }
        guard !anchored || mix.movement > 0 else {return}
        send(.impact(point, .pointer(recording: recording, hud: hud, mix: mix), counted ? Int(min(3,max(1,count))) : 0))
    }
    // Keep a short, bounded history of signed distance, before the paint
    // rate limit. A brake displaces the fast samples. A reversal starts a
    // fresh stream. There is no timer, interpolation or future input here.
    private struct ScrollMeter {
        struct Step { let time: TimeInterval, delta: CGVector }
        private var steps: [Step] = []
        private static let window = 0.1
        mutating func add(_ tick: WandScrollOutput) -> (speed: CGFloat, turned: Bool) {
            let p = tick.travel, now = tick.postedAt
            let turn = steps.last.map { p.dx*$0.delta.dx+p.dy*$0.delta.dy < 0 } ?? false
            if turn || (steps.last?.time ?? now) > now { steps.removeAll(keepingCapacity:true) }
            while let first = steps.first, now-first.time >= Self.window-1e-7 { steps.removeFirst() }
            if steps.count == 32 {
                // Extremely dense batches still contribute their whole distance.
                let a = steps.removeFirst(), b = steps[0]
                steps[0] = Step(time:b.time,delta:CGVector(dx:a.delta.dx+b.delta.dx,dy:a.delta.dy+b.delta.dy))
            }
            steps.append(Step(time:now,delta:p))
            var x: CGFloat=0, y: CGFloat=0
            for step in steps { x+=step.delta.dx; y+=step.delta.dy }
            return (hypot(x,y)/Self.window,turn)
        }
    }
    private var scrollMeter = ScrollMeter()
    func endScrollFeedback() {
        lock.lock(); defer { lock.unlock() }
        scrollMeter = ScrollMeter()
        lastWheel = 0; lastScroll = 0; scrollPower = 0
        forgetRange()
    }
    func scroll(_ output: WandScrollOutput) {
        let now = output.postedAt, point = output.point
        lock.lock(); defer { lock.unlock() }
        let followsOutput = anchored && mix.followsWheel
        let delta = followsOutput ? output.travel : output.delta
        let x = delta.dx, y = delta.dy, size = hypot(x,y)
        guard !anchored || (allowed && !reducedMotion), size > 0, size.isFinite else {return}
        if jet {
            wandPoint = point; lastInput = now
            if mix.scroll == 0 && !awake && !posted && plume(at: now) != nil { send(.plume) }
        }
        selecting = nil
        guard !anchored || mix.scroll > 0 else {return}
        // A stream of single-pixel ticks can be fast. Measure the distance
        // from every tick before limiting visual emissions to 30 per second.
        let firstWheel = lastWheel == 0
        let gap = max(0, now - lastWheel)
        let rate = followsOutput ? scrollMeter.add(output) : nil
        if anchored {
            if !followsOutput { scrollPower = (gap > 0.18 ? 0 : scrollPower * exp(-gap / 0.08)) + size }
            lastWheel = now
        }
        lastInput = now
        guard rate?.turned == true || now - lastScroll >= (anchored ? 1.0/30 : 0.05) else {return}
        lastScroll = now
        let amount = rate.map { $0.speed / 80 } ?? (anchored ? scrollPower : size)
        let travelling = showSpeedLines(point,x:x,y:y,now:now,gap:gap)
        // Hold-to-scroll never posts a desktop click. Splash once on the first
        // moving tick. A confirmed edge keeps just its quiet wave.
        // Save the mode now. A release or opening the HUD before the next
        // frame must not recolour light which has already left the pointer.
        let style: WandTrailElement? = mix.elementScroll ? .pointer(recording:recording, hud:hud, mix:mix) : nil
        if style == nil && elemental && travelling && firstWheel { send(.impact(point, .water)) }
        send(.scroll(point, way: CGVector(dx:x / size, dy:y / size), strength: CGFloat(amount / (amount + 12)),
                     travelling: travelling, style:style, pointsPerSecond:rate?.speed))
    }
    private func discard() {
        contact = nil
        forgetRange()
        lastInput = nil; appAction = nil; firePoint = nil; wandPoint = nil; sparkAt = nil; sparking = false; selecting = nil; redLight = nil; cue = nil
        inbox.removeAll(); pace = 0; flowX = 0; flowY = 0; lastAt = 0; lastScroll = 0; painting = false
        scrollMeter = ScrollMeter(); scrollPower = 0; lastWheel = 0; sweepX = 0; sweepY = 0
    }
    func reset() {
        lock.lock()
        configured = false; recording = false; desktop = false
        discard()
        lock.unlock()
        if Thread.isMainThread { clear() } else { DispatchQueue.main.async { [weak self] in self?.clear() } }
    }
    private func send(_ event: Event) {
        if anchored && reducedMotion {return}
        if inbox.isEmpty { queuedFrom = CACurrentMediaTime() }
        if charged && inbox.count >= 24 {
            // Pressure is visual only. Keep the latest position and the
            // control edges. Never play a backlog of old mouse moves.
            if let i = inbox.firstIndex(where:{ if case let .move(_,_,_,broke,_) = $0 {return !elemental || !broke}; return false }) {
                inbox.remove(at:i); dropped += 1
            }
        }
        if inbox.count >= 128 { inbox.removeFirst(64) }
        inbox.append(event)
        guard !awake, !posted else { rouse(); return }
        posted = true
        DispatchQueue.main.async { [weak self] in self?.wake() }
    }

    private func wake() {
        let still = NSWorkspace.shared.accessibilityDisplayShouldReduceMotion
        lock.lock()
        if anchored { reducedMotion = still }
        posted = false; resting = false; awake = !still && (!inbox.isEmpty || followsMac)
        if still { inbox.removeAll(); selecting = nil; contact = nil }
        let shouldWake = awake
        lock.unlock()
        if anchored { installObservers() }
        guard shouldWake, timer == nil else { return }
        if anchored && !preparedDisplays { cacheDisplays() }
        CATransaction.begin(); CATransaction.setDisableActions(true)
        defer { CATransaction.commit() }
        if glass.isEmpty { glass = [Glass(light: bedtime), Glass(light: bedtime)]; glass.forEach { $0.colour(Self.palette(style), fade: false) } }
        clock = ProcessInfo.processInfo.systemUptime; quiet = 0
        // A plain timer. A display link can pause for a covered window and leave a streak stuck.
        let hz = anchored ? min(120, max(60, NSScreen.screens.map { $0.maximumFramesPerSecond }.max() ?? 60)) : 60
        interval = 1.0 / Double(hz)
        let next = Timer(timeInterval: interval, repeats: true) { [weak self] _ in self?.tick() }
        timer = next
        RunLoop.main.add(next, forMode: .common)
        tick()
    }
    private func sleep() {
        lock.lock()
        let more = !inbox.isEmpty || followsMac
        if !more { awake = false; resting = false }
        lock.unlock()
        guard !more else { return }
        timer?.invalidate(); timer = nil
        cosmos.clear()
        meter.clear()
        for pane in glass {
            pane.clear()
            if !preparedDisplays { pane.panel.orderOut(nil) }
        }
    }
    private func eraseTrail() {
        cosmos.clear()
        meter.clear()
        streams = WandLightStreams(anchored: anchored, charged: charged, expanding: expanding, jet: jet, elemental: elemental, closeSpray: selection, stories: stories)
        previousElement = nil; transfer = nil
        burning = false; onPad = false
        selectionMarks.removeAll(keepingCapacity: true)
        nodes.removeAll(); drops.removeAll(); ring = nil; open = false; energy = 0; blank = true
        glass.forEach { $0.clear() }
    }
    private func clear() {
        CATransaction.begin(); CATransaction.setDisableActions(true)
        preparedDisplays = false
        eraseTrail()
        sleep()
        CATransaction.commit(); CATransaction.flush()
    }
    private var interval = 1.0 / 60.0
    // A delayed paint mustn't spend the next frame replaying a queue of
    // nearly identical positions. Keep the first and latest points, corners,
    // contacts, clicks and scroll edges. This runs after releasing the input
    // lock and never drops or changes a pointer post.
    private func trimLateMoves(_ events:[Event], age:Double) -> [Event] {
        guard elemental, age > 2*interval, events.count > 5 else {return events}
        var result=[Event]()
        result.reserveCapacity(events.count)
        for event in events {
            if case let .move(c,_,_,false,drag) = event, result.count>=2,
               case let .move(b,_,_,false,lastDrag) = result[result.count-1], lastDrag == drag,
               case let .move(a,_,_,_,firstDrag) = result[result.count-2], firstDrag == drag {
                let x=b.x-a.x, y=b.y-a.y, dx=c.x-b.x, dy=c.y-b.y
                let dot=x*dx+y*dy
                if dot>0, abs(x*dy-y*dx)<0.09*dot, hypot(c.x-a.x,c.y-a.y)<72 {
                    result.removeLast()
                }
            }
            result.append(event)
        }
        return result
    }

    // Two magenta nibs above and below the text. Older pairs fall away at
    // their original screen positions, leaving the normal green, blue or
    // recording effect intact. No centre dot or line through the selection.
    private func selectionPath(_ point: SelectionPoint?, now: Double, level: Int, latest: Bool = false) -> CGPath? {
        guard let point, now - point.at < 0.65 else {
            if !selectionMarks.isEmpty { selectionMarks.removeAll(keepingCapacity: true) }
            return nil
        }
        if latest { return filaments(point, now: now, level: level) }
        if now - point.at < 0.28 {
            if selectionMarks.last?.stroke != point.stroke {
                selectionMarks.removeAll(keepingCapacity: true)
                selectionMarks.append(SelectionPoint(from: point.from, tip: point.from, at: point.at, stroke: point.stroke))
            }
            selectionMarks.removeAll { now - $0.at >= 0.28 || Self.gap($0.tip, point.tip) > 150 }
            if selectionMarks.last.map({ Self.gap($0.tip, point.tip) >= 6 }) ?? true {
                if selectionMarks.count == 10 { selectionMarks.removeFirst() }
                selectionMarks.append(point)
            }
        } else if !selectionMarks.isEmpty { selectionMarks.removeAll(keepingCapacity: true) }
        let path = CGMutablePath(), tip = point.tip
        let size: CGFloat = level == 1 ? 0.75 : level == 3 ? 1.22 : 1
        let scale = size * (1 - Self.ease(now - point.at, 0.45, 0.65))
        for side: CGFloat in [-1, 1] {
            let y = tip.y + side * 14, x = tip.x
            path.move(to: CGPoint(x: x, y: y))
            path.addLine(to: CGPoint(x: x - 6.5 * scale, y: y + side * 7 * scale))
            path.addLine(to: CGPoint(x: x, y: y + side * 5.5 * scale))
            path.addLine(to: CGPoint(x: x + 6.5 * scale, y: y + side * 7 * scale))
            path.closeSubpath()
            for mark in selectionMarks {
                let p = CGPoint(x: mark.tip.x, y: mark.tip.y + side * 18)
                guard Self.gap(p, tip) > 13 && Self.gap(mark.tip, tip) > 5 else { continue }
                let r = 2.1 * size * (1 - (now - mark.at) / 0.28)
                if r > 0.5 { path.addEllipse(in: CGRect(x: p.x - r, y: p.y - r, width: 2 * r, height: 2 * r)) }
            }
        }
        return path
    }

    /// Latest. Ethan: "does it have two trails then? Maybe it should or like the trail should be
    /// more visible while I'm moving more slowly", and of the old marks: "Just random triangles?
    /// Maybe they need to be more integrated, in tune with the design of the rest of the trail".
    ///
    /// So a selection leaves two tapered filaments, one on each side of the text. They remember
    /// over a second of movement, so even a slow drag has a tail. Each stretch keeps the side it
    /// was laid on, so turning back never swings the old ones round. The far end is an exact point
    /// on the path, not the oldest sample, so it draws in smoothly. — Claude Opus 5.6
    private func filaments(_ point: SelectionPoint, now: Double, level: Int) -> CGPath? {
        let memory = 1.2, pitch: CGFloat = 7, tip = point.tip
        if let last = selectionMarks.last, last.stroke != point.stroke || Self.gap(last.tip, tip) > 150 {
            // A jump is not a drag across the screen.
            let jumped = last.stroke == point.stroke
            selectionMarks.removeAll(keepingCapacity: true)
            if jumped { selectionMarks.append(point) }
        }
        if selectionMarks.isEmpty {
            let near = Self.gap(point.from, tip) <= 150
            selectionMarks.append(SelectionPoint(from: point.from, tip: near ? point.from : tip, at: point.at, stroke: point.stroke))
        }
        guard let last = selectionMarks.last else { return nil }
        // Across the way he is going, on whichever side is nearer the last one. It turns with the
        // distance covered, and arrives exactly where the next mark will be laid.
        var side = last.side
        let far = Self.gap(last.tip, tip)
        if far > 0.05 {
            var x = (last.tip.y - tip.y) / far, y = (tip.x - last.tip.x) / far
            // Straight down after straight across is a tie. Lean one way, so a pixel can't flip it.
            if x * side.dx + y * side.dy < -0.25 { x = -x; y = -y }
            let turn: CGFloat = 0.45 * min(1, far / pitch)
            let dx = side.dx + (x - side.dx) * turn, dy = side.dy + (y - side.dy) * turn, long = max(0.001, hypot(dx, dy))
            side = CGVector(dx: dx / long, dy: dy / long)
        }
        if far >= pitch {
            selectionMarks.append(SelectionPoint(from: point.from, tip: tip, at: point.at, stroke: point.stroke, side: side))
        }
        // Keep one mark beyond the end, to draw towards. Eighteen always reach past `reach`.
        while selectionMarks.count > 18 || (selectionMarks.count > 1 && now - selectionMarks[1].at >= memory) {
            selectionMarks.removeFirst()
        }

        let left = 1 - Self.ease(now - point.at, 0.45, 0.65)
        guard left > 0.03 else { return nil }
        let size: CGFloat = level == 1 ? 0.75 : level == 3 ? 1.22 : 1
        let reach: CGFloat = 104 * left, stub: CGFloat = 18 * left, neck: CGFloat = 5 * left
        var rail: [(p: CGPoint, side: CGVector, at: CGFloat)] = [(tip, side, 0)]
        rail.reserveCapacity(22)
        func add(_ p: CGPoint, _ way: CGVector) {
            let old = rail[rail.count - 1], step = Self.gap(old.p, p)
            guard step > 0.05 else { return }
            // One extra point just behind the pointer, where each filament swells from its tip.
            if old.at < neck && old.at + step > neck + 0.5 {
                let t = (neck - old.at) / step
                rail.append((CGPoint(x: old.p.x + (p.x - old.p.x) * t, y: old.p.y + (p.y - old.p.y) * t),
                             CGVector(dx: old.side.dx + (way.dx - old.side.dx) * t, dy: old.side.dy + (way.dy - old.side.dy) * t), neck))
            }
            rail.append((p, way, old.at + step))
        }
        var newer = point.at
        for mark in selectionMarks.reversed() {
            let old = rail[rail.count - 1], step = Self.gap(old.p, mark.tip)
            defer { newer = mark.at }
            guard step > 0.05 else { continue }
            var t = min(1, (reach - old.at) / step)
            if now - mark.at > memory { t = min(t, CGFloat((newer - now + memory) / max(0.001, newer - mark.at))) }
            if t > 0 {
                add(CGPoint(x: old.p.x + (mark.tip.x - old.p.x) * t, y: old.p.y + (mark.tip.y - old.p.y) * t),
                    CGVector(dx: old.side.dx + (mark.side.dx - old.side.dx) * t, dy: old.side.dy + (mark.side.dy - old.side.dy) * t))
            }
            if t < 1 { break }
        }
        // The first point of a selection still has to show, so there is always a short pair.
        let end = rail[rail.count - 1]
        if end.at < stub {
            let x = -end.side.dy, y = end.side.dx
            let back: CGFloat = (end.p.x - tip.x) * x + (end.p.y - tip.y) * y < 0 ? -1 : 1, more = (stub - end.at) * back
            add(CGPoint(x: end.p.x + x * more, y: end.p.y + y * more), end.side)
        }
        let total = max(1, rail[rail.count - 1].at), path = CGMutablePath()
        for hand: CGFloat in [-1, 1] {
            let line = rail.map { (k) -> (p: CGPoint, half: CGFloat) in
                // Fourteen points clear at the pointer, then a little wider round the text.
                let off: CGFloat = hand * (14 + 2 * Self.ease(k.at, 0, 9))
                let fade: CGFloat = 1 - 0.92 * Self.ease(k.at, 0.15 * total, total)
                let half: CGFloat = 2.4 * size * left * (0.3 + 0.7 * Self.ease(k.at, 0, 5)) * fade
                return (CGPoint(x: k.p.x + k.side.dx * off, y: k.p.y + k.side.dy * off), half)
            }
            Self.ribbon(line, 1, .zero, into: path)
        }
        return path
    }

    private var lastMeasuredPicture: UInt = 0
    private func tick() {
        let now = ProcessInfo.processInfo.systemUptime, gap = max(0, now - clock)
        let dt = min(gap, anchored ? 0.75 : 0.04)
        let started = CACurrentMediaTime()
        // AppKit answers before the lock, so an input post never waits for it.
        let testing = Self.sampleBounds
        let at = !testing.isNull || lock.withLock({ followsMac || (contact != nil && contact?.p == nil) }) ? pointer() : nil
        // Don't leave a second jet over the sample or bridge a stroke across it.
        if let at, testing.contains(at) {
            let entering = !insideSample
            insideSample = true
            lock.lock()
            discard()
            clock = now
            resting = true
            timer?.fireDate = Date(timeIntervalSinceNow:1.0/30)
            lock.unlock()
            if entering {
                CATransaction.begin(); CATransaction.setDisableActions(true)
                eraseTrail()
                CATransaction.commit()
            }
            sleep()
            return
        }
        insideSample = false
        lock.lock()
        resting = false
        let follows = at != nil && followsMac
        if follows, let at {
            if sparking { sparkAt = (at, now); sparking = false }
            stroke(to: at, dragging: false, now: now, wand: false)
        }
        if now - lastAt > Self.strokeGap { firePoint = nil }
        let flame = follows ? (recording ? at : nil) : (jet ? plume(at: now) : firePoint), pad = touching && !follows
        let levels = mix, red = recording, menu = hud, sampling = previewing
        // The HUD still owns the shape. Only an actual recording can light the wood.
        let kindleIvy = recordingIvy
        // Sample the exact cursor once on the drawing lane. Don't replay a
        // delayed touch. The live flame already has a touch response.
        if let hit = contact {
            let age = now - hit.time
            if age > 0.23 || (hit.p == nil && age > 0.12) { contact = nil }
            else if hit.p == nil, let at {
                if red && flame != nil {
                    if cue != .click { cue = .touch; cuedAt = now }
                    contact = nil
                } else { contact?.p = at }
            }
        }
        let glint = contact
        // Keep the timer responsive to a touch or mouse handover. Only
        // repaint a settled plume at 30 Hz, with no input delay. A touch or a
        // lift after a long rest still gets every frame while it answers.
        let stillSelection = selecting.map { now - $0.at > 0.2 && streams.empty } ?? false
        let settled = now - (follows ? lastAt : lastInput ?? now) > 0.75 && !(follows && sparkAt != nil) &&
            !(levels.touchFlame && now - cuedAt < 0.5)
        let idle = (jet || follows) && !clearOnFrame && inbox.isEmpty &&
            (stillSelection || (burning && flame != nil && settled) || (follows && previewing && settled && streams.empty))
        let cadence = idle ? 1.0 / 30 : interval
        if idle && gap + interval * 0.25 < cadence { lock.unlock(); return }
        if idle { resting = true; timer?.fireDate = Date(timeIntervalSinceNow: cadence) }
        clock = now
        let handover = clearOnFrame, mark = selecting, fire = fireOpacity(at: now)
        if let edge = sparkAt, now-edge.start >= 0.47 { sparkAt = nil }
        let ignition = sparkAt
        let canChange = stories && levels.trailTransitions && allowed && !reducedMotion
        let measuring = showStats && (allowed || follows) && !reducedMotion
        let water = lastWheel > 0 && now - lastWheel < 0.18 && levels.scroll > 0
        let source = canChange && (water || pad || now < liftedUntil || now - (lastInput ?? 0) < 0.2) ? wandPoint : nil
        let element: WandTrailElement = water && !levels.elementScroll ? .water : .pointer(recording: red, hud: menu, mix: levels)
        clearOnFrame = false
        // A cue that sat behind a stalled main thread is old news. Never flare late.
        let struck = now - cuedAt < 0.25 ? cue : nil
        cue = nil
        let pending = inbox, age = inbox.isEmpty ? 0 : max(0, started - queuedFrom), discarded = dropped
        dropped = 0
        inbox = []
        lock.unlock()
        let events = trimLateMoves(pending, age:age)
        let skipped = discarded + (pending.count - events.count)
        var scrolling = false, edge = false, panels = 0
        var spell = false, ending = false, gpu: Double?
        CATransaction.begin(); CATransaction.setDisableActions(true)
        defer {
            // Submission is not display presentation. Never block on a
            // fence or treat a repeated picture as a second GPU sample.
            let committing = WandTrailTiming.detailed ? CACurrentMediaTime() : 0
            CATransaction.commit()
            let submitted = CACurrentMediaTime()
            let cost = submitted - started
            if meter.active { meter.prepared(cost) }
            WandTrailTiming.shared.record(queue:age,prepare:cost,gap:gap,cadence:cadence,idle:idle,
                                          panels:panels,skipped:skipped,scrolling:scrolling,edge:edge,
                                          hud:menu,recording:red,desktop:follows,spell:spell,ending:ending,
                                          gpu:gpu,submit:submitted-committing)
        }
        if handover {
            eraseTrail()
            if events.isEmpty && flame == nil { sleep(); return }
        }
        let empty: Bool
        if single {
            energy *= CGFloat(exp(-dt / 0.09))
            events.forEach(take)
            flow(dt)
            empty = nodes.isEmpty && drops.isEmpty && ring == nil
            if !(empty && blank) { draw() }
        } else {
            if anchored {
                if streams.mix != levels { streams.mix = levels }
                if jet || follows, let flame { head = flame }
                burning = flame != nil; onPad = pad
                if burning && levels.freshTrail {
                    // Share the scroll renderer’s cached cursor silhouette.
                    // This is on the drawing lane only, never on pointer input.
                    if now >= nextRim {
                        rim = CursorRim.read(NSCursor.currentSystem)
                        nextRim = now + 0.25
                    }
                    streams.cursorBase(rim.exit(CGVector(dx:0,dy:1)))
                }
                streams.status(recording: red, touching: pad, at: flame ?? head, emitting: burning, hud: menu, desktop: follows, cue: struck, kindleIvy: kindleIvy)
            }
            streams.advance(CGFloat(dt))
            for event in events {
                switch event {
                case .plume: break
                case .mousePress: streams.keepPressedSpell()
                case .padLift: streams.endPressedSpell()
                case .releaseSpell: streams.releaseSpell()
                case let .puff(point):
                    // Only the HUD has no pointer coordinate of its own.
                    head = point ?? pointer(); streams.puff(at:head)
                case let .move(p, velocity, strength, broke, dragging):
                    head = p
                    let speed = max(1, hypot(velocity.dx,velocity.dy))
                    heading = CGVector(dx:velocity.dx/speed,dy:velocity.dy/speed)
                    streams.move(p,velocity:velocity,strength:strength,broke:broke,dragging:dragging)
                case let .impact(p, kind, n): head = p; streams.click(p, kind: kind, count:n)
                case let .scroll(p, way, strength, travelling, style, rate):
                    scrolling = true; edge = !travelling
                    if style != nil && now >= nextRim {
                        rim = CursorRim.read(NSCursor.currentSystem)
                        nextRim = now + 0.25
                    }
                    head = p
                    streams.scroll(p, way:way, strength:strength, travelling:travelling, style:style, rim:rim, pointsPerSecond: rate)
                }
            }
            let selectionPath = selection ? selectionPath(mark, now: now, level: levels.drag, latest: levels.elementScroll) : nil
            if let source {
                if let old = previousElement, old != element {
                    // A newly confirmed recording already has its own ignition.
                    // A quick second change replaces the unfinished arc.
                    transfer = (element == .fire && ignition != nil) || (element == .electricity && levels.movement == 0)
                        ? nil : (old, element, source, now)
                }
                previousElement = element
            } else {
                previousElement = nil
                if !canChange { transfer = nil }
            }
            if let edge = transfer, now - edge.time >= 0.32 { transfer = nil }
            empty = streams.empty && selectionPath == nil && ignition == nil && transfer == nil && glint == nil
            if !(empty && blank) {
                if selection { streams.screens(displays) }
                var frame = streams.frame(head:head)
                // One off-main rendering job per cast shared by every screen.
                // Never push a pointer event or wait for a picture on this path.
                // V10 was fire only. Latest paints the other skies on the
                // same GPU worker without changing how a cast starts.
                let illustrated = levels.modeCasting && frame.sky?.mode == .nature
                let cinematic = !levels.usesParticles(hud:frame.sky?.mode == .nature || (frame.sky == nil && menu)) && levels.cinematicSpells && (levels.elementScroll || frame.sky?.mode == .fire)
                if cinematic && levels.wildCasting { cosmos.prepare() }
                if cinematic, let sky=frame.sky {
                    let c=sky.canvas, m=c.fit
                    let width = hypot(m.a,m.b), height = hypot(m.c,m.d)
                    let gen = c.book == nil ? Int(c.progress/24) : 0
                    let seed = Float((c.seed &+ gen &* 37) & 65535)/65536
                    frame.photo=cosmos.picture(.init(lap: Float(c.book?.openingLap ?? c.progress.truncatingRemainder(dividingBy:24)),
                        time: Float(c.time), seed: seed, turn: Float(c.direction),
                        thread: c.thread.first ?? .zero, size:Int(min(512,max(width,height)*3)),
                        world:c.book?.uniforms ?? .zero,history:c.book?.history ?? .zero,
                        element:illustrated ? 0 : sky.mode == .nature ? 2 : (sky.mode == .electricity ? 1 : 0),
                        living:levels.living && (sky.mode == .fire || illustrated), intensity:Float(c.intensity),
                        page:levels.changingWorlds ? c.book?.index : nil, wildlife:levels.wildlife),
                        cast:c.seed, at:now)
                    // The new skies own the whole portal. While Metal loads or if
                    // unavailable, the moving trail itself still carries the charge.
                    frame.litStorm = levels.changingWorlds || (levels.wildCasting && sky.mode == .electricity && !cosmos.failed)
                    if levels.living, sky.mode == .fire || illustrated, frame.photo != nil {
                        // Metal now owns the space beyond the white room. Only
                        // retire the earlier drawing when a real frame arrived.
                        let lap = c.book?.openingLap ?? c.progress.truncatingRemainder(dividingBy:24)
                        frame.beyond = Self.ease(lap, 17.8, 18.3)
                    }
                } else {cosmos.clear()}
                if let edge = transfer {
                    WandPaintedLight.handoff(edge.at, from: edge.from, to: edge.to,
                                             age: CGFloat((now-edge.time)/0.32), in: &frame)
                }
                if WandTrailTiming.detailed {
                    spell = frame.sky != nil || frame.charge != nil || frame.wildTime != nil
                    ending = (frame.sky?.canvas.ending ?? 0) > 0
                    if cosmos.pictureNumber != lastMeasuredPicture {
                        lastMeasuredPicture = cosmos.pictureNumber
                        gpu = cosmos.gpuMilliseconds
                    }
                }
                frame.selection = selectionPath
                frame.fireOpacity = fire
                if let glint, let p = glint.p {
                    if streams.empty && flame == nil { head = p }
                    let age = CGFloat((now-glint.time)/0.23)
                    if glint.drag {
                        WandPaintedLight.brackets(p, age, levels, in:&frame)
                    } else {
                        let kind = WandTrailElement.pointer(recording:red, hud:menu, mix:levels)
                        WandPaintedLight.contact(p, age, kind, levels, ember:kindleIvy, in:&frame)
                    }
                }
                if let ignition {
                    let age = CGFloat((now - ignition.start)/0.47)
                    WandPaintedLight.kindling(ignition.p, age, levels.recording, in: &frame)
                }
                // An old screen can remain open briefly to finish a tail.
                // Do not rasterise the whole new scene a second time there.
                // Keep both halves alive when the paint straddles the seam.
                let bounds = charged && displays.count > 1 ? frame.extent : nil
                if anchored { settleAnchoredGlass(now: now, paint: bounds) } else { settleGlass() }
                // Ethan: "why doesn't it show the stats widget even for normal spells?"
                // It used to wait for a world, which a first lap and a line never have.
                let reading: WandSpellMeter.Reading?
                if measuring, let subject = WandSpellMeter.subject(frame, cinematic:cinematic, failed:cosmos.failed) {
                    reading = meter.sample(now:now, cast:subject.cast, progress:subject.progress, renderer:subject.title,
                                           unit:subject.unit, picture:cosmos.pictureNumber, gpu:cosmos.gpuMilliseconds,
                                           skipped:skipped, cadence:cadence)
                } else if measuring {
                    // The spell has let go and its light is still on the glass.
                    reading = meter.rest(at:now)
                } else {
                    meter.clear()
                    reading = nil
                }
                // The existing development launch flag also lets Ethan compare the
                // models without turning the performance graphs back on.
                let credit = WandSpellCredit.current(frame, illustrated:illustrated,
                    photo:cosmos.visibleExposure, developer:WandTrailTiming.detailed && !reducedMotion && !sampling)
                statsHome = reading == nil && credit == nil ? nil
                    : WandSpellBadge.home(statsHome, head:head, live:glass.compactMap { $0.live ? $0.screen : nil })
                for pane in glass where pane.live {
                    pane.stats(pane.screen == statsHome ? reading : nil, pointer:head,
                               credit:pane.screen == statsHome ? credit : nil, mode:frame.sky?.mode ?? .electricity)
                    if let bounds, !pane.screen.intersects(bounds) {
                        pane.eraseInk()
                    } else {
                        pane.show(frame)
                        panels += 1
                    }
                }
            } else if meter.active || statsHome != nil {
                // Nothing is painting. The readings go with the light, even while the timer stays up.
                meter.clear(); statsHome = nil
                for pane in glass { pane.stats(nil, pointer:head) }
            }
        }
        blank = empty; quiet = empty ? quiet + dt : 0
        if quiet > (anchored ? 0.08 : 0.4) { sleep() }
    }

    private func pointer() -> CGPoint {
        let p = mouseLocation()
        return CGPoint(x: p.x, y: displayTop - p.y)
    }
    private func installObservers() {
        guard layoutObserver == nil else {return}
        layoutObserver = NotificationCenter.default.addObserver(forName:NSApplication.didChangeScreenParametersNotification,
            object:nil, queue:.main) { [weak self] _ in
                guard let self, self.timer != nil || self.preparedDisplays || self.jet else {return}
                self.preparedDisplays = false
                self.glass.forEach { $0.clear(); $0.panel.orderOut(nil) }
                self.cacheDisplays()
                if self.jet { self.prepareDisplays() }
        }
        motionObserver = NSWorkspace.shared.notificationCenter.addObserver(forName:NSWorkspace.accessibilityDisplayOptionsDidChangeNotification,
            object:nil, queue:.main) { [weak self] _ in
                guard let self else {return}
                let still = NSWorkspace.shared.accessibilityDisplayShouldReduceMotion
                self.lock.lock()
                self.reducedMotion = still
                // A recording may still be running when Reduce Motion goes off again.
                if still { self.discard() } else if self.followsMac { self.send(.plume) }
                self.lock.unlock()
                if still {self.clear()} else if self.jet { self.prepareDisplays() }
        }
    }
    // Opening a full-screen panel on the next monitor can cost several
    // frames. Prepare one clear, click-through surface per display when
    // the Wand becomes available. Never order, resize or move a window
    // during a crossing. No ink or timer while idle. Desk sleep, disabling
    // the effect, Reduce Motion and disconnect all put the surfaces away.
    private func prepareDisplays() {
        guard jet && !preparedDisplays else {return}
        installObservers()
        let still = NSWorkspace.shared.accessibilityDisplayShouldReduceMotion
        lock.lock()
        reducedMotion = still
        let needed = configured && live && !still
        lock.unlock()
        guard needed else {return}
        cacheDisplays()
        guard displays.count > 1 else {return}
        CATransaction.begin(); CATransaction.setDisableActions(true)
        defer { CATransaction.commit() }
        // Keep any screen already showing a trail on its own panel.
        for display in displays {
            let area = display.rect
            if let existing = glass.first(where: { $0.screen == area && $0.live }) {
                existing.prepareInk()
                continue
            }
            let pane: Glass
            if let same = glass.first(where: { $0.screen == area }) { pane = same }
            else if let spare = glass.first(where: { candidate in
                !candidate.live && !displays.contains(where: { $0.rect == candidate.screen })
            }) { pane = spare }
            else { pane = Glass(light: bedtime); glass.append(pane) }
            pane.place(area,on:area,top:displayTop,scale:display.scale)
            pane.prepareInk()
            pane.clear()
        }
        preparedDisplays = true
    }
    private func cacheDisplays() {
        let screens = NSScreen.screens
        displayTop = screens.first?.frame.maxY ?? 0
        displays = screens.map { screen in
            let r = screen.frame
            return (CGRect(x:r.minX,y:displayTop-r.maxY,width:r.width,height:r.height),screen.backingScaleFactor)
        }
    }
    // The old moving 1000pt panes could retract an entire tail on a quick
    // reversal. Keep a fixed Quartz transform per active display instead.
    // Draw only shape paths. Never make a screen-sized bitmap or mask.
    private func settleAnchoredGlass(now: Double, paint: CGRect? = nil) {
        for display in displays {
            let needed = paint.map { display.rect.intersects($0) } ?? display.rect.insetBy(dx:-85,dy:-85).contains(head)
            guard needed else { continue }
            if let pane = glass.first(where: { ($0.live || preparedDisplays) && $0.screen == display.rect }) {
                pane.markActive(now); continue
            }
            if glass.allSatisfy({$0.live}) {glass.append(Glass(light: bedtime))}
            guard let pane = glass.first(where: {!$0.live}) else {continue}
            pane.place(display.rect, on:display.rect, top:displayTop, scale:display.scale)
            pane.lastSeen = now
        }
        for pane in glass where pane.live && now - pane.lastSeen > 0.8 {
            pane.clear()
            if !preparedDisplays { pane.panel.orderOut(nil) }
        }
    }

    private func take(_ event: Event) {
        switch event {
        case .puff, .plume, .releaseSpell, .mousePress, .padLift: return
        case let .move(p, velocity, strength, broke, dragging):
            head = p; energy = strength
            if broke || strength == 0 { open = false }
            guard strength > 0 else { return }
            tint(dragging ? .drag : .move)
            lay(p, velocity, dragging)
        case let .impact(p, _, _):
            // A hollow splash. The thing being clicked stays visible in the middle,
            // and quick clicks restart one ring instead of stacking up.
            head = p; ring = (p, 0)
            fling(5, from: p, along: CGVector(dx: 1, dy: 0), spread: .pi, speed: 170, size: 2.6, life: 0.32, clear: 13)
        case let .scroll(p, way, strength, _, _, _):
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
        var lastSeen = 0.0
        private var ink: WandLightStreams.Ink?
        // This is a child of the click-through glass, never a new panel.
        // Use the unflipped view layer so the captions stay upright.
        private var badge: WandSpellBadge?
        private var byline: WandSpellCredit?
        func stats(_ reading: WandSpellMeter.Reading?, pointer: CGPoint, credit: String? = nil, mode: WandTrailElement = .electricity) {
            if let credit, let parent = world.superlayer {
                let label = byline ?? WandSpellCredit()
                byline = label
                label.show(credit,in:parent,screen:screen,pointer:pointer,scale:mask.contentsScale,mode:mode,chart:reading != nil)
            } else { byline?.remove() }
            guard let reading, let parent = world.superlayer else { badge?.remove(); return }
            let card = badge ?? WandSpellBadge()
            badge = card
            card.show(reading, in:parent, screen:screen, pointer:pointer, scale:mask.contentsScale)
        }
        private var painted = false
        func eraseInk() {
            if painted { ink?.clear(); painted = false }
        }
        func prepareInk() {
            if ink == nil { ink = WandLightStreams.Ink(world) }
        }
        func markActive(_ time: Double) { live = true; lastSeen = time }
        func show(_ frame: WandLightStreams.Frame) {
            painted = true
            prepareInk()
            ink?.show(frame,scale:mask.contentsScale)
        }
        private let shade = CAShapeLayer(), rim = CAShapeLayer(), glint = CAShapeLayer(), ring = CAShapeLayer()
        private(set) var frame = CGRect.null, screen = CGRect.null
        private(set) var live = false {
            didSet { if live && !oldValue { settle(fading: false) } }
        }

        // Bedtime. Everything any version draws hangs from `world`, and the spell's readings hang
        // beside it, so one number here dims all of the light and none of the words.
        //
        // The number is handed down to each shape. Fading them as one group would need a picture
        // of its own as big as the screen, on every frame. Handing it down also looks right: the
        // wide glow goes first, and where the shapes overlap the thread of the stroke stays
        // readable on a white page or a black one. — Claude Opus 5.6
        private var light: Float
        func dim(to level: Float) {
            light = level
            // A blank pane takes it when it next has something to show. Until then, touch nothing.
            if live { settle(fading: true) }
        }
        private func settle(fading: Bool) {
            guard world.opacity != light else { return }
            let from = world.presentation()?.opacity ?? world.opacity
            CATransaction.begin(); CATransaction.setDisableActions(true)
            world.allowsGroupOpacity = false
            world.opacity = light
            if fading && abs(from - light) > 0.02 && !NSWorkspace.shared.accessibilityDisplayShouldReduceMotion {
                // Only the switch moves it this far at once. The window server runs the fade.
                let ease = CABasicAnimation(keyPath: "opacity")
                ease.fromValue = from
                ease.duration = 0.8
                ease.timingFunction = CAMediaTimingFunction(name: .easeInEaseOut)
                world.add(ease, forKey: "bedtime")
            } else { world.removeAnimation(forKey: "bedtime") }
            CATransaction.commit()
        }

        init(light: Float = 1) {
            self.light = light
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
            let target = CGRect(x: area.minX, y: top - area.maxY, width: area.width, height: area.height)
            if panel.frame != target { panel.setFrame(target, display: false) }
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
            live = false; body.isHidden = true; eraseInk(); badge?.remove(); byline?.remove()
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

// Capture the light at the input edge. A recording or HUD can close before
// the next display frame. Already deposited light keeps the mood of its stroke.
enum WandTrailElement: String {
    case electricity, fire, nature, water

    static func pointer(recording: Bool, hud: Bool, mix: WandTrailMix) -> Self {
        if recording && mix.recording > 0 { return .fire }
        return hud && mix.hud > 0 ? .nature : .electricity
    }
}

// Ethan wants stats in a corner while casting. Count actual animation
// updates, not the timer's target or the display's refresh rate. The Metal
// picture can update less often than the surrounding Core Animation trail.
// No sampling timer, observer, pointer logging or file writes. He also wants to
// "see like how it changes over time", so the last 15 seconds of readings stay
// in memory, across casts, and nothing older does. — Claude Opus 5.6
struct WandSpellMeter {
    /// One finished reading, usually half a second. Times are seconds, costs ms.
    struct Moment: Equatable {
        let at, span, gap: Double
        let late: Int
        /// Nil when nothing was measured. Never drawn as zero.
        let prep, gpu: Double?
        /// The first of a cast or a new renderer. Lines don't join across it.
        let starts: Bool
    }
    struct Reading: Equatable {
        let title, rate, work, timing, late: String
        var time = 0.0, history: [Moment] = []
        /// Some of its frames came late. The headline turns amber. Red belongs to recording.
        var rough = false
        /// The spell is over. These are its last real numbers, held for a moment.
        var ended = false
    }
    static let window = 15.0
    /// How long the last reading stays after a spell, and only while the trail still paints.
    static let hold = 2.0
    /// What this frame gives the card to measure, or nil when no spell is charged. A world
    /// names its own renderer. Before there is one, and for a line, the trail itself is the
    /// spell, and Core Animation draws all of that.
    static func subject(_ frame: WandLightStreams.Frame, cinematic: Bool, failed: Bool)
        -> (cast: Int, title: String, progress: CGFloat, unit: String)? {
        if let sky = frame.sky {
            let c = sky.canvas
            if let badge = sky.effect {
                // The performance chart is public. The separate creator HUD is private.
                let title = badge.name
                return (c.seed,title + " · Core Animation",c.time,"s")
            }
            return (c.seed, renderer(sky.mode, requested:cinematic, photo:frame.photo != nil, failed:failed),
                    frame.wildTime?.duration ?? c.book?.progress ?? c.progress, frame.wildTime == nil ? "laps" : "s")
        }
        if let wild = frame.wildTime {
            return (0, renderer(wild.mode, requested:false, photo:false, failed:false), wild.duration, "s")
        }
        guard let charge = frame.charge else { return nil }
        return (0, renderer(charge.mode, requested:false, photo:false, failed:false), charge.turns,
                charge.line ? "sweeps" : "turns")
    }
    static func renderer(_ mode: WandTrailElement, requested: Bool, photo: Bool, failed: Bool) -> String {
        let title:String
        switch mode {
        case .nature: title = "Nature"
        case .electricity: title = "Storm"
        case .water: return "Water · Core Animation"
        case .fire: title = "Fire"
        }
        if photo { return title + " · Metal" }
        if !requested { return title + " · Core Animation" }
        return title + (failed ? " · Core Animation fallback" : " · Waiting for Metal")
    }
    private static func processTime() -> Double? {
        var stamp = timespec()
        guard clock_gettime(CLOCK_PROCESS_CPUTIME_ID, &stamp) == 0 else { return nil }
        return Double(stamp.tv_sec) + Double(stamp.tv_nsec) * 1e-9
    }
    private var cast: Int?, title = "", reading: Reading?, cpu: Double?
    private var start = 0.0, last = 0.0, work = 0.0, worst = 0.0
    private var frames = 0, costs = 0, gaps = 0, skipped = 0, pictures = 0
    private var lastPicture: UInt = 0
    private var history: [Moment] = [], opening = true, device: Double?
    private var progress = 0.0, unit = "laps", paused = false, measured = false
    var active: Bool { cast != nil }
    mutating func clear() {
        guard active else { return }
        // A hitch right at the end of a cast still counts. A rested one is already kept.
        if !paused, last - start >= 0.1 { keep(until: last) }
        let kept = history
        self = Self()
        history = kept
    }
    private mutating func keep(until now: Double) {
        guard frames > 0, now > start else { return }
        history.append(Moment(at: now, span: now - start, gap: worst * 1000, late: gaps,
                              prep: costs > 0 ? 1000 * work / Double(costs) : nil,
                              gpu: pictures > 0 ? device : nil, starts: opening))
        opening = false
    }
    private mutating func recent(at now: Double) -> [Moment] {
        history.removeAll { $0.at <= now - Self.window || $0.at > now }
        if history.count > 64 { history.removeFirst(history.count - 64) }
        return history
    }
    mutating func prepared(_ seconds: Double) { if !paused { work += seconds; costs += 1 } }

    private mutating func begin(at now: Double, stamp: Double?) {
        start = now; cpu = stamp
        frames = 0; costs = 0; work = 0; gaps = 0; skipped = 0; pictures = 0; worst = 0
    }
    /// Turn what was counted since `start` into a reading, and count afresh from `now`.
    /// `wall` is when the processor clock is read, a frame after `now` when a spell ends.
    /// The headline says the two things he asks first: how fast, and did any frame come late.
    private mutating func close(at now: Double, wall: Double? = nil) {
        let stamp = Self.processTime(), dt = now - start, span = (wall ?? now) - start
        if dt > 0, frames > 0 {
            let rate = String(format:"%.0f fps", Double(frames) / dt)
            let verdict = gaps == 0 ? " · no late frames" : String(format:" · %d late", gaps)
            let metal = pictures > 0 ? String(format:"   Metal %.0f fps",Double(pictures) / dt) : ""
            let prep = costs > 0 ? String(format:"Prep %.2f ms", 1000 * work / Double(costs)) : "Prep —"
            let chip = pictures > 0 ? device.map { String(format:"   GPU %.2f ms", $0) } ?? "   GPU —" : ""
            let process: String
            if let cpu, let stamp, stamp >= cpu, span > 0 {
                process = String(format:"Receiver CPU %.0f%% of one core", 100 * (stamp - cpu) / span)
            } else { process = "Receiver CPU unavailable" }
            var result = Reading(title:title, rate:rate + verdict, work:process, timing:prep + chip + metal,
                                 late:String(format:"Max gap %.0f ms   Skips %d   %.1f ",worst*1000,skipped,progress) + unit)
            result.rough = gaps > 0
            keep(until: now)
            result.time = now
            result.history = recent(at: now)
            reading = result; measured = true
        }
        begin(at: now, stamp: stamp)
    }

    /// No spell in this frame. Its last real numbers stay for a moment while the trail
    /// still paints. Nothing is counted meanwhile and nothing is made up: a cast too
    /// short to measure shows nothing.
    mutating func rest(at now: Double) -> Reading? {
        guard active else { return nil }
        if !paused {
            if last - start >= 0.1 { close(at: last, wall: now) }
            paused = true
            reading?.ended = true
        }
        guard measured, now >= last, now - last <= Self.hold, let reading else { clear(); return nil }
        return reading
    }

    mutating func sample(now: Double, cast id: Int, progress laps: CGFloat, renderer: String, unit name: String = "laps",
                         picture: UInt, gpu: Double?, skipped moves: Int, cadence: Double = 0) -> Reading {
        // A clock that ran back, or a reading nobody ended: start clean.
        if active, now < last || now - last > Self.hold { clear() }
        if !active {
            cast = id; title = renderer; opening = true
            begin(at: now, stamp: Self.processTime())
        } else if paused {
            // Picked up again within the hold. The pause is no frame gap, and the
            // numbers already up stay until the new ones are real.
            paused = false; opening = true; reading?.ended = false
            cast = id; title = renderer
            begin(at: now, stamp: Self.processTime())
        } else {
            frames += 1
            if picture != lastPicture { pictures += 1 }
            // A settled fire rests at thirty pictures a second on purpose. Only a
            // frame well past its own cadence is late.
            if now - last > max(0.025, 1.5 * cadence) { gaps += 1 }
            worst = max(worst, now - last)
        }
        skipped += moves
        last = now; lastPicture = picture; device = gpu
        progress = Double(laps); unit = name
        // Another renderer or cast ends the reading early, under the name it was
        // measured with. It never blanks the card or starts the count again.
        let changed = title != renderer || cast != id
        if reading == nil {
            var first = Reading(title:renderer, rate:"Measuring…", work:"", timing:"", late:"")
            first.time = now; first.history = recent(at: now)
            reading = first
        } else if now - start >= (changed ? 0.1 : 0.5) { close(at: now) }
        if changed { cast = id; title = renderer; opening = true }
        return reading ?? Reading(title:renderer, rate:"", work:"", timing:"", late:"")
    }
}

/// Ethan: "so I can see like how it changes over time, like the stats, maybe
/// graphs, make it good for me, useful". Two small graphs of the last 15 seconds,
/// newest on the right. The top one answers "did it stutter?" and the bottom one
/// "was that the Mac preparing it, or the graphics chip?".
/// Blank means nothing was cast or nothing was measured. It draws only when a new
/// reading arrives, about twice a second. — Claude Opus 5.6
private final class WandSpellChart {
    let layer = CALayer()
    private let grid = CAShapeLayer(), limit = CAShapeLayer()
    private let steady = CAShapeLayer(), hitch = CAShapeLayer(), prep = CAShapeLayer(), gpu = CAShapeLayer()
    private let gapName = CATextLayer(), gapWorst = CATextLayer(), gapTop = CATextLayer(), gapLimit = CATextLayer()
    private let prepName = CATextLayer(), gpuName = CATextLayer(), costPeak = CATextLayer(), costTop = CATextLayer(), costHalf = CATextLayer()
    private let oldest = CATextLayer(), newest = CATextLayer()
    private var texts: [CATextLayer] {
        [gapName, gapWorst, gapTop, gapLimit, prepName, gpuName, costPeak, costTop, costHalf, oldest, newest]
    }
    private var lines: [CAShapeLayer] { [grid, limit, steady, hitch, prep, gpu] }
    private var width: CGFloat = 0, plot: CGFloat = 0
    /// Room for the numbers beside each graph.
    private static let gutter: CGFloat = 48
    /// The same gap the reading above counts as late.
    private static let late = 25.0

    static func height(plot: CGFloat) -> CGFloat { 2 * plot + 66 }
    private var costFloor: CGFloat { 25 }
    private var gapFloor: CGFloat { costFloor + plot + 25 }

    init() {
        let cyan = CGColor(srgbRed: 0.49, green: 0.88, blue: 1, alpha: 1)
        let amber = CGColor(srgbRed: 1, green: 0.70, blue: 0.28, alpha: 1)
        let pink = CGColor(srgbRed: 1, green: 0.56, blue: 0.86, alpha: 1)
        let quiet = CGColor(gray: 1, alpha: 0.72)
        for line in lines { line.fillColor = nil; layer.addSublayer(line) }
        grid.strokeColor = CGColor(gray: 1, alpha: 0.2); grid.lineWidth = 1
        limit.strokeColor = amber.copy(alpha: 0.75); limit.lineWidth = 1; limit.lineDashPattern = [3, 3]
        steady.fillColor = cyan.copy(alpha: 0.75)
        hitch.fillColor = amber // Red belongs to recording.
        prep.strokeColor = cyan; prep.lineWidth = 2; prep.lineJoin = .round
        gpu.strokeColor = pink; gpu.lineWidth = 2; gpu.lineJoin = .round
        for text in texts { text.truncationMode = .end; text.foregroundColor = quiet; layer.addSublayer(text) }
        gapName.foregroundColor = CGColor(gray: 1, alpha: 1)
        gapLimit.foregroundColor = amber
        prepName.foregroundColor = cyan; gpuName.foregroundColor = pink
        for text in [gapWorst, gapTop, gapLimit, costPeak, costTop, costHalf, newest] { text.alignmentMode = .right }
    }

    func fit(width: CGFloat, plot: CGFloat, large: Bool) {
        self.width = width; self.plot = plot
        for text in texts {
            let number = [gapTop, gapLimit, costTop, costHalf, oldest, newest].contains { $0 === text }
            let size: CGFloat = (number ? 11 : 12) + (large ? 1 : 0)
            text.font = NSFont.monospacedDigitSystemFont(ofSize: size, weight: .medium)
            text.fontSize = size
        }
        let above = gapFloor + plot + 3, between = costFloor + plot + 3
        gapName.frame = CGRect(x: 0, y: above, width: width * 0.42, height: 16)
        gapWorst.frame = CGRect(x: width * 0.42, y: above, width: width * 0.58, height: 16)
        prepName.frame = CGRect(x: 0, y: between, width: width * 0.35, height: 16)
        gpuName.frame = CGRect(x: width * 0.35, y: between, width: width * 0.35, height: 16)
        costPeak.frame = CGRect(x: width * 0.70, y: between, width: width * 0.30, height: 16)
        oldest.frame = CGRect(x: Self.gutter, y: 8, width: 80, height: 14)
        newest.frame = CGRect(x: width - 60, y: 8, width: 60, height: 14)
    }

    func clear() {
        for line in lines { line.path = nil }
        for text in texts { text.string = nil }
    }

    /// The smallest of a few fixed scales that fits, so the graph doesn't breathe
    /// with every reading. Anything past the largest stops at the top edge and
    /// its real value stays in the caption.
    private static func scale(_ peak: Double, _ steps: [Double]) -> Double {
        steps.first { peak <= $0 } ?? steps[steps.count - 1]
    }
    /// A caption that has not changed is not drawn again. Most of these never change.
    private func write(_ text: CATextLayer, _ string: String) {
        if text.string as? String != string { text.string = string }
    }
    private func number(_ text: CATextLayer, _ string: String, at y: CGFloat) {
        write(text, string)
        let place = CGRect(x: 0, y: y - 7, width: Self.gutter - 5, height: 14)
        if text.frame != place { text.frame = place }
    }

    func draw(_ reading: WandSpellMeter.Reading, scale: CGFloat) {
        for line in lines { line.contentsScale = scale }
        for text in texts { text.contentsScale = scale }
        let past = reading.history, left = Self.gutter, wide = width - left
        func x(_ time: Double) -> CGFloat {
            left + wide * CGFloat(max(0, min(1, 1 - (reading.time - time) / WandSpellMeter.window)))
        }
        func y(_ value: Double, of top: Double, from floor: CGFloat) -> CGFloat {
            floor + plot * CGFloat(max(0, min(1, value / top)))
        }

        let worst = past.map(\.gap).max() ?? 0, count = past.reduce(0) { $0 + $1.late }
        let gapScale = Self.scale(worst, [50, 100, 200])
        let calm = CGMutablePath(), rough = CGMutablePath()
        for moment in past {
            let from = x(moment.at - moment.span), to = x(moment.at)
            let bar = CGRect(x: from, y: gapFloor, width: max(1, to - from - 1),
                             height: max(1, y(moment.gap, of: gapScale, from: gapFloor) - gapFloor))
            (moment.late > 0 ? rough : calm).addRect(bar)
        }
        steady.path = calm; hitch.path = rough

        let costs: [Double] = past.compactMap(\.prep) + past.compactMap(\.gpu), peak = costs.max()
        let costScale = Self.scale(peak ?? 0, [4, 8, 16, 32])
        // Flat across the time each value covers, with a break where there is none.
        func steps(_ value: (WandSpellMeter.Moment) -> Double?) -> CGPath {
            let path = CGMutablePath()
            var joined = false
            for moment in past {
                guard let cost = value(moment) else { joined = false; continue }
                let height = y(cost, of: costScale, from: costFloor)
                let start = CGPoint(x: x(moment.at - moment.span), y: height)
                if joined && !moment.starts { path.addLine(to: start) } else { path.move(to: start) }
                path.addLine(to: CGPoint(x: x(moment.at), y: height))
                joined = true
            }
            return path
        }
        prep.path = steps { $0.prep }; gpu.path = steps { $0.gpu }

        let rules = CGMutablePath(), mark = CGMutablePath(), half = costFloor + plot / 2
        for level in [gapFloor, gapFloor + plot, costFloor, half, costFloor + plot] {
            rules.move(to: CGPoint(x: left, y: level)); rules.addLine(to: CGPoint(x: width, y: level))
        }
        let line = y(Self.late, of: gapScale, from: gapFloor)
        mark.move(to: CGPoint(x: left, y: line)); mark.addLine(to: CGPoint(x: width, y: line))
        grid.path = rules; limit.path = mark

        write(gapName, "Longest frame gap")
        write(gapWorst, past.isEmpty ? "Measuring…" : String(format: "Worst %.0f ms   %d late", worst, count))
        write(prepName, "● CPU prepare")
        write(gpuName, past.contains { $0.gpu != nil } ? "● Metal GPU" : "○ Metal GPU —")
        write(costPeak, peak.map { String(format: "Peak %.1f ms", $0) } ?? "")
        write(oldest, "15 s ago"); write(newest, "Now")
        // The top numbers sit just under their line, clear of the caption above.
        number(gapTop, String(format: "%.0f ms", gapScale), at: gapFloor + plot - 5)
        number(gapLimit, "25", at: line)
        number(costTop, String(format: "%.0f ms", costScale), at: costFloor + plot - 5)
        number(costHalf, String(format: "%.0f", costScale / 2), at: half)
    }
}

// The overlay owns attribution. Keep the Metal renderer usable on its own.
extension WandCosmos.Exposure {
    // Use the same chapter and aperture as the Metal spell. The opening
    // and travelField are Astra's. Beyond and wilds are Opus's. At a
    // transition credit the spell filling most of the illustrated disc.
    var illustratedSpell: WandOrbitEffects.Badge {
        if page != nil && world.w >= 0.5 {
            return .init(name:"Changing worlds",author:"GPT-6.3 Astra")
        }
        if lap >= 11.7 {
            return .init(name:lap >= 19.5 && living ? "Living skies" : "Beyond the white room",author:"Claude Opus 5.6")
        }
        return .init(name:"Birth of the universe",author:"GPT-6.3 Astra")
    }
}

/// A development-only HUD for the spell, separate from the optional performance
/// chart. It rides above the paint, in the same click-through window. Never
/// create or activate a second window while a spell is being cast.
final class WandSpellCredit {
    static func current(_ frame: WandLightStreams.Frame, illustrated: Bool,
                        photo: WandCosmos.Exposure?, developer: Bool) -> String? {
        guard developer, let sky = frame.sky, sky.opacity > 0.01 else { return nil }
        if let spell = sky.effect { return spell.credit(developer:true) }
        // Credit the displayed frame, not a chapter the GPU has yet to draw.
        guard illustrated, sky.mode == .nature, frame.photo != nil else { return nil }
        return photo?.illustratedSpell.credit(developer:true)
    }
    let card = CALayer()
    let title = CATextLayer(), subtitle = CATextLayer()
    private let jewel = CAShapeLayer()
    private var last: String?, hue: WandTrailElement?
    private var lowered = false
    init() {
        card.cornerRadius = 17
        card.cornerCurve = .continuous
        card.backgroundColor = CGColor(srgbRed:0.035,green:0.054,blue:0.099,alpha:0.94)
        card.borderWidth = 1
        card.shadowColor = CGColor(gray:0,alpha:1)
        card.shadowOpacity = 0.24
        card.shadowOffset = CGSize(width:0,height:-3)
        card.shadowRadius = 8
        card.zPosition = 100
        for text in [title,subtitle] {
            let primary = text === title
            text.fontSize = primary ? 17:13
            text.font = NSFont.systemFont(ofSize:text.fontSize,weight:primary ? .semibold:.medium)
            text.alignmentMode = .left
            text.truncationMode = .end
            card.addSublayer(text)
        }
        title.foregroundColor = CGColor(gray:1,alpha:1)
        let path = CGMutablePath()
        path.move(to:CGPoint(x:0,y:14))
        for i in 0..<4 {
            let t = CGFloat(i+1)*CGFloat.pi*0.5
            let p = CGPoint(x:12*sin(t),y:14*cos(t))
            path.addQuadCurve(to:p,control:.zero)
        }
        path.closeSubpath()
        jewel.path = path
        jewel.position = CGPoint(x:28,y:31)
        card.addSublayer(jewel)
    }
    func remove() { card.removeFromSuperlayer(); lowered = false }
    func show(_ credit: String, in parent: CALayer, screen: CGRect, pointer: CGPoint,
              scale: CGFloat, mode: WandTrailElement = .electricity, chart: Bool = false) {
        let width = min(304,screen.width-32), height: CGFloat = 62
        guard width >= 160, screen.height >= 110 else { remove(); return }
        let offset: CGFloat = chart && screen.width < 1350 && screen.height >= 410 ? 248:60
        let x = (0.5*(screen.width-width)).rounded()
        let top = CGRect(x:x,y:max(12,screen.height-offset-height),width:width,height:height)
        let low = CGRect(x:x,y:min(60,max(12,(screen.height-height)/6)),width:width,height:height)
        let p = CGPoint(x:pointer.x-screen.minX,y:screen.maxY-pointer.y)
        let current = lowered ? low:top
        if current.insetBy(dx:-28,dy:-28).contains(p) { lowered.toggle() }
        let rect = lowered ? low:top
        if card.frame != rect {
            card.frame = rect
            title.frame = CGRect(x:52,y:29,width:width-62,height:23)
            subtitle.frame = CGRect(x:52,y:9,width:width-62,height:18)
            card.shadowPath = CGPath(roundedRect:card.bounds,cornerWidth:17,cornerHeight:17,transform:nil)
        }
        if last != credit || hue != mode {
            let parts = credit.components(separatedBy:" · ")
            title.string = parts.first
            let name:String, tint:CGColor
            switch mode {
            case .fire:
                name = "Recording"
                tint = CGColor(srgbRed:1,green:0.72,blue:0.43,alpha:1)
            case .nature:
                name = "HUD"
                tint = CGColor(srgbRed:0.62,green:0.94,blue:0.63,alpha:1)
            case .electricity, .water:
                name = "Mouse"
                tint = CGColor(srgbRed:0.48,green:0.85,blue:1,alpha:1)
            }
            subtitle.string = name + " spell · " + parts.dropFirst().joined(separator:" · ")
            subtitle.foregroundColor = tint
            jewel.fillColor = tint
            card.borderColor = tint.copy(alpha:0.44)
            last = credit
            hue = mode
        }
        if title.contentsScale != scale {
            for layer in [title,subtitle,jewel,card] as [CALayer] { layer.contentsScale = scale }
        }
        if card.superlayer !== parent { parent.addSublayer(card) }
    }
}


final class WandSpellBadge {
    private let plate = CALayer()
    private let rows = (0..<5).map { _ in CATextLayer() }
    private let chart = WandSpellChart()
    private var shown: WandSpellMeter.Reading?
    private var right = true
    private var written = [String](repeating:"", count:5), tinted = false
    /// The headline is white while every frame is on time, and amber when some were late.
    static let calm = CGColor(gray:1,alpha:1), late = CGColor(srgbRed:1,green:0.70,blue:0.28,alpha:1)
    /// Which display carries the card: the one under the pointer. It stays where it is
    /// while a circle straddles a seam, so the words are not drawn again at every
    /// crossing, and the far edge that no display owns cannot blank it.
    static func home(_ current: CGRect?, head: CGPoint, live: [CGRect]) -> CGRect? {
        func away(_ r: CGRect) -> CGFloat {
            hypot(max(r.minX - head.x, 0, head.x - r.maxX), max(r.minY - head.y, 0, head.y - r.maxY))
        }
        if let current, live.contains(current), away(current) <= 60 { return current }
        return live.min { away($0) < away($1) }
    }
    init() {
        plate.backgroundColor = CGColor(srgbRed:0.035, green:0.052, blue:0.10, alpha:0.94)
        // A held reading dims without a second picture of the whole card.
        plate.allowsGroupOpacity = false
        plate.cornerRadius = 13
        plate.borderWidth = 1
        plate.borderColor = CGColor(gray:1,alpha:0.24)
        for (i,row) in rows.enumerated() {
            let size: CGFloat = i == 1 ? 19 : i == 0 ? 15 : 14
            row.font = NSFont.monospacedDigitSystemFont(ofSize:size,weight:i < 2 ? .semibold : .regular)
            row.fontSize = size
            row.foregroundColor = i == 0 ? CGColor(srgbRed:0.49,green:0.88,blue:1,alpha:1) : CGColor(gray:1,alpha:1)
            row.truncationMode = .end
            row.frame = CGRect(x:14,y:[116,87,61,36,11][i],width:372,height:24)
            plate.addSublayer(row)
        }
        // The graphs hang below the last reading, so the card stays five rows.
        rows[4].addSublayer(chart.layer)
    }
    func remove() {
        guard plate.superlayer != nil else { return }
        plate.removeFromSuperlayer()
        shown = nil
        for row in rows { row.string = nil }
        written = [String](repeating:"", count:5)
        chart.clear()
    }
    func show(_ value: WandSpellMeter.Reading, in parent: CALayer, screen: CGRect, pointer: CGPoint, scale: CGFloat) {
        // A bigger display gets a bigger card. A very short one keeps the numbers
        // and drops the graphs, rather than covering half of what he's doing.
        let large = screen.width >= 1700 && screen.height >= 900
        let w: CGFloat = min(screen.width-36,large ? 470 : 414), plot: CGFloat = large ? 66 : 44, top: CGFloat = 44
        let graphs = WandSpellChart.height(plot:plot), drawsGraphs = 146+graphs <= screen.height*0.49
        let extra = drawsGraphs ? graphs : 0, h = 146+extra
        guard w >= 286, screen.height > h+top else { remove(); return }
        if plate.superlayer == nil { parent.addSublayer(plate) }
        // Stay clear of the tip without following the hand around the screen.
        func x() -> CGFloat { right ? screen.width - w - 16 : 16 }
        let local = CGPoint(x:pointer.x-screen.minX,y:pointer.y-screen.minY)
        if CGRect(x:x(),y:top,width:w,height:h).insetBy(dx:-18,dy:-18).contains(local) {
            if screen.width > 2*w+72 { right.toggle() }
            else { plate.isHidden = true; return }
        }
        plate.isHidden = false
        let resized = plate.bounds.size != CGSize(width:w,height:h)
        if resized {
            // The readings keep their places. The graphs use the space below zero.
            plate.bounds = CGRect(x:0,y:-extra,width:w,height:h)
            for row in rows { row.frame.size.width = w-28 }
            chart.layer.isHidden = !drawsGraphs
            chart.layer.frame = CGRect(x:0,y:-rows[4].frame.minY-graphs,width:w-28,height:graphs)
            chart.fit(width:w-28,plot:plot,large:large)
        }
        let box = CGRect(x:x(),y:screen.height-top-h,width:w,height:h)
        if plate.frame != box { plate.frame = box }
        let rescaled = plate.contentsScale != scale
        guard value != shown || resized || rescaled else { return }
        plate.contentsScale = scale
        let moved = shown?.time != value.time || shown?.history != value.history
        shown = value
        // Only a row that says something new is drawn again. Twice a second, under
        // load, that is one or two lines of text and not sixteen.
        for (i, text) in [value.title,value.rate,value.work,value.timing,value.late].enumerated() {
            if rows[i].contentsScale != scale { rows[i].contentsScale = scale }
            if written[i] != text { written[i] = text; rows[i].string = text }
        }
        if tinted != value.rough { tinted = value.rough; rows[1].foregroundColor = tinted ? Self.late : Self.calm }
        let level: Float = value.ended ? 0.62 : 1
        if plate.opacity != level { plate.opacity = level }
        if drawsGraphs, moved || resized || rescaled { chart.draw(value, scale:scale) }
    }
}

/// Aggregate only. The timing file writer collects these once per snapshot.
/// No coordinates, window names or screen contents. The timer gap describes
/// the effect and cannot tell us when the display showed a mouse event.
/// — GPT-6.3 Astra
final class WandTrailTiming {
    static let shared = WandTrailTiming()
    // Ethan asked for an app-scoped opt-in on his own Mac. There are no
    // extra timers, positions, sound data or files. Reuse the existing
    // 60 second ring. Queue and input durations already live in this snapshot.
    static let detailed = ProcessInfo.processInfo.environment["AGENTIC_WAND_TIMING"] == "1"
    struct Detail: Encodable {
        var hud = 0, recording = 0, desktop = 0, spells = 0, metalFrames = 0, afterStop = 0
        var maxGPUms = 0.0, maxSubmitMs = 0.0
        var totalGPUms = 0.0
    }
    struct Sample: Encodable {
        var detail: Detail?
        var second = 0, lateFrames = 0, idleFrames = 0
        var frames = 0, multiDisplay = 0, skippedMoves = 0, gapsOver25ms = 0
        var scrollFrames = 0, edgeFrames = 0, probes = 0, knownRanges = 0, contentSamples = 0
        var maxQueueMs = 0.0, maxPrepareMs = 0.0, maxGapMs = 0.0, totalPrepareMs = 0.0
    }
    private let lock = NSLock()
    private var history = [Sample](repeating:Sample(),count:60)
    // Input diagnostics use uptime seconds. Sample only active seconds, with
    // no positions, no page details, and no new disk writes or timers.
    private func update(_ action: (inout Sample) -> Void) {
        guard lock.try() else { return }
        defer { lock.unlock() }
        let second = Int(ProcessInfo.processInfo.systemUptime), i = second % history.count
        if history[i].second != second { history[i] = Sample(second:second) }
        action(&history[i])
    }
    func record(queue: Double, prepare: Double, gap: Double, cadence: Double, idle: Bool, panels: Int, skipped: Int, scrolling: Bool, edge: Bool,
                hud:Bool, recording:Bool, desktop:Bool, spell:Bool, ending:Bool, gpu:Double?, submit:Double) {
        update { sample in
            if idle { sample.idleFrames += 1 }
            if gap > cadence * 1.5 { sample.lateFrames += 1 }
            sample.frames += 1
            if panels > 1 { sample.multiDisplay += 1 }
            if scrolling { sample.scrollFrames += 1 }
            if edge { sample.edgeFrames += 1 }
            sample.skippedMoves += skipped
            sample.maxQueueMs = max(sample.maxQueueMs, queue * 1000)
            sample.maxPrepareMs = max(sample.maxPrepareMs, prepare * 1000)
            sample.totalPrepareMs += prepare * 1000
            if Self.detailed {
                var d = sample.detail ?? Detail()
                if hud { d.hud += 1 }
                if recording { d.recording += 1 }
                if desktop { d.desktop += 1 }
                if spell { d.spells += 1 }
                if ending { d.afterStop += 1 }
                if let gpu, gpu.isFinite, gpu >= 0 {
                    d.metalFrames += 1; d.maxGPUms = max(d.maxGPUms,gpu); d.totalGPUms += gpu
                }
                d.maxSubmitMs = max(d.maxSubmitMs,submit*1000)
                sample.detail = d
            }
            sample.maxGapMs = max(sample.maxGapMs, gap * 1000)
            if !idle && gap > 0.025 { sample.gapsOver25ms += 1 }
        }
    }
    func probed(known: Bool, tracking: Bool) {
        update { sample in
            sample.probes += 1
            if known { sample.knownRanges += 1 }
            if tracking { sample.contentSamples += 1 }
        }
    }
    func recent(at now: Double) -> [Sample] {
        lock.lock()
        let result = history.filter { ($0.frames > 0 || $0.probes > 0) && Int(now) - $0.second < 60 }
        lock.unlock()
        return result.sorted { $0.second < $1.second }
    }
}


/// A system-wide AX hit inside Settings can synchronously re-enter SwiftUI
/// on the calling thread, before we have a PID to check. Resolve only the
/// windows at the press (and the native resize margin), then scope every
/// hit to that process. Quartz coordinates also work on secondary displays.
/// This query runs on the existing workers, never on the input lane.
// Only the live Debug page can identify its sky. Other local views keep
// native Accessibility routing, and external apps never run this probe.
@MainActor protocol WandDebugHitTesting: AnyObject {
    func debugDrag(at point:CGPoint, reply:@escaping (Bool)->Void)
}

struct WandProbeWindow {
    let owner: pid_t
    let frame: CGRect
    var number:Int?=nil
    var debugDrag=false
    var aboveDesktopApp=false
    var confirmedNotificationWindow=false
    static func near(_ point: CGPoint, rows: [[String:Any]]? =
        CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements],
                                   kCGNullWindowID) as? [[String:Any]]) -> [Self] {
        (rows ?? []).compactMap { row in
            guard let layer=row[kCGWindowLayer as String] as? Int, layer >= 0,
                  (row[kCGWindowAlpha as String] as? Double ?? 1) > 0,
                  let pid=row[kCGWindowOwnerPID as String] as? pid_t, pid > 0,
                  !(pid == getpid() && layer == CGWindowLevelForKey(.statusWindow)),
                  let bounds=row[kCGWindowBounds as String] as? [String:Any],
                  let frame=CGRect(dictionaryRepresentation:bounds as CFDictionary),
                  !frame.isEmpty, frame.insetBy(dx:-3,dy:-3).contains(point) else { return nil }
            return Self(owner:pid,frame:frame,number:row[kCGWindowNumber as String] as? Int,aboveDesktopApp:layer>0)
        }
    }
    static func owner(at point:CGPoint, windows:[Self]) -> pid_t? {
        windows.first(where: { $0.frame.contains(point) })?.owner
    }
    static func external(at point:CGPoint, windows:[Self]) -> pid_t? {
        guard let pid=owner(at:point,windows:windows),pid != getpid() else{return nil}
        return pid
    }
    // A banner can occupy a full-display transparent window. This is a
    // window hit, not an assumption that its entire area is a banner.
    static func resolveWindow(_ number:Int,at point:CGPoint,in windows:[Self],center:pid_t)->[Self] {
        guard number>0,let index=windows.firstIndex(where:{$0.number==number && $0.frame.contains(point)})
        else {return windows}
        var hit=Array(windows[index...])
        hit[0].confirmedNotificationWindow=hit[0].owner==center
        return hit
    }
    static func inspect(at point:CGPoint, on worker:DispatchQueue, debug:Bool=false, notifications:Bool=false, tracks:Bool=false, _ inspect:@escaping ([Self])->Void) {
        worker.async {
            let windows=near(point)
            let center=notifications ? windows.first(where:{
                $0.aboveDesktopApp && $0.frame.contains(point) && $0.owner != getpid() &&
                NSRunningApplication(processIdentifier:$0.owner)?.bundleIdentifier=="com.apple.notificationcenterui"
            }):nil
            let overlay=tracks && windows.first(where:{$0.frame.contains(point)})?.aboveDesktopApp==true
            if center != nil || overlay {
                // Ignore click-through overlays, including the clear part of
                // Notification Centre itself. Keep external AX on the worker.
                DispatchQueue.main.async {
                    let p=CGPoint(x:point.x,y:CGDisplayBounds(CGMainDisplayID()).maxY-point.y)
                    let number=NSWindow.windowNumber(at:p,belowWindowWithWindowNumber:0)
                    let hit=resolveWindow(number,at:point,in:windows,center:center?.owner ?? -1)
                    if owner(at:point,windows:hit)==getpid() { inspectLocal(hit,at:point,debug:debug,inspect) }
                    else {worker.async { inspect(hit) }}
                }
                return
            }
            // Preserve Debug's drag handles and Settings' controls. Only
            // local hit tests (including the outer resize edge) use AppKit.
            let first=windows.prefix((windows.firstIndex(where:{$0.frame.contains(point)}) ?? windows.count)+1)
            if !windows.isEmpty && first.contains(where:{$0.owner == getpid()}) {
                DispatchQueue.main.async { inspectLocal(windows,at:point,debug:debug,inspect) }
            } else { inspect(windows) }
        }
    }
    @MainActor private static func inspectLocal(_ windows:[Self],at point:CGPoint,debug:Bool,_ inspect:@escaping ([Self])->Void) {
        guard debug, let index=windows.firstIndex(where:{$0.frame.contains(point)}),
              windows[index].owner==getpid(), let number=windows[index].number,
              let view=NSApp.window(withWindowNumber:number)?.contentView as? WandDebugHitTesting
        else { inspect(windows); return }
        // One asynchronous DOM hit at the actual press. Even a stalled
        // web process cannot queue the click or extend hold recognition.
        var pending=true
        func finish(_ hit:Bool) {
            guard pending else { return }
            pending=false
            var result=windows
            result[index].debugDrag=hit
            inspect(result)
        }
        DispatchQueue.main.asyncAfter(deadline:.now()+0.035) {finish(false)}
        view.debugDrag(at:point,reply:finish)
    }
}

/// A scroll event tells us what the Wand asked for. A scroll bar can
/// confirm the end. Otherwise we can sometimes tell that content stopped. Never hold back the real wheel events or
/// inspect page text or screenshots to drive an animation. — GPT-6.3 Astra
struct WandScrollRange {
    let minimum, maximum, value: Double
    // A moving item coming to rest is evidence for the effect, never a
    // command to cancel scrolling. Never record the item's location.
    fileprivate var motion: Motion?
    struct Motion {
        private var last: Double?, moved = false, unchanged = 0
        var stopped: Bool { moved && unchanged >= 2 }
        mutating func observe(_ position: Double) {
            defer { last = position }
            guard let previous = last else { return }
            if abs(previous-position) > 0.01 { moved=true; unchanged=0 }
            else if moved { unchanged=min(2,unchanged+1) }
        }
    }
    static func reported(_ row: [AnyObject], normalized: Bool) -> Self? {
        guard row.count == 3, let actual = row[0] as? NSNumber, actual.doubleValue.isFinite else {return nil}
        let value = actual.doubleValue
        if let lo=row[1] as? NSNumber, let hi=row[2] as? NSNumber {
            guard lo.doubleValue.isFinite,hi.doubleValue.isFinite,
                  lo.doubleValue <= value,value <= hi.doubleValue else {return nil}
            return Self(minimum:lo.doubleValue, maximum:hi.doubleValue, value:value)
        }
        // Only an actual scroll bar reported by its area can use the
        // normalized convention. Never assume this for sliders or text.
        guard normalized, (0...1).contains(value), !(row[1] is NSNumber), !(row[2] is NSNumber) else { return nil }
        return Self(minimum:0,maximum:1,value:value)
    }
    // AppKit scroll bars may omit both limits and expose a 0...1 value.
    // Only accept the explicit omissions on an enabled vertical scroll bar.
    // A failed read, a partial range or a disabled control isn't a page end.
    static func pageRange(_ row:[AnyObject],role:String?,enabled:Bool) -> Self? {
        guard enabled,role==kAXScrollBarRole,row.count==3 else{return nil}
        func omitted(_ item:AnyObject) -> Bool {
            if item is NSNull {return true}
            guard CFGetTypeID(item)==AXValueGetTypeID() else{return false}
            var error=AXError.success
            return AXValueGetValue(item as! AXValue,.axError,&error) &&
                (error == .attributeUnsupported || error == .noValue)
        }
        guard let range=reported(row,normalized:omitted(row[1]) && omitted(row[2])),
              range.minimum<range.maximum else{return nil}
        return range
    }
    func blocked(positive: Bool) -> Bool {
        if let motion { return motion.stopped }
        guard minimum.isFinite && maximum.isFinite && value.isFinite,
              minimum <= value, value <= maximum else { return false }
        // Positive Quartz deltas travel up/left, toward the minimum.
        return positive ? value == minimum : value == maximum
    }

    /// Each serial worker owns a separate probe. Re-reading the same bar
    /// avoids walking up the app's Accessibility tree on every scroll pulse.
    final class Probe {
        fileprivate let trackContent: Bool
        init(trackContent: Bool = false) { self.trackContent = trackContent }
        // Page turns are independent of the visual effect. Follow the actual
        // hit on every check, never the cached bar or a motionless child.
        fileprivate var requestedOwner:pid_t?, window:Int?
        private var prior:(bar:AXUIElement,window:Int,lo:Double,hi:Double)?
        private var token:UInt=0
        func pageEdge(at point:CGPoint,owner:pid_t,positive:Bool)->UInt? {
            guard owner>0,owner != getpid(),!trackContent else{return nil}
            requestedOwner=owner
            defer {requestedOwner=nil}
            guard let range=read(at:point,vertical:true,epoch:0),let bar,let window,
                  range.motion==nil,range.minimum<range.maximum,range.blocked(positive:positive)
            else {prior=nil;return nil}
            if let p=prior,p.window==window,p.lo==range.minimum,p.hi==range.maximum,CFEqual(p.bar,bar) {return token}
            prior=(bar,window,range.minimum,range.maximum)
            token &+= 1
            return token
        }
        fileprivate var witness: AXUIElement?
        fileprivate var motion = Motion()
        fileprivate var bar: AXUIElement?
        fileprivate var epoch: UInt = 0
        fileprivate var expires = 0.0
        func read(at point: CGPoint, vertical: Bool, epoch: UInt) -> WandScrollRange? {
            WandScrollRange.read(at: point, vertical: vertical, epoch: epoch, cache: self)
        }
    }
    private static func read(at point: CGPoint, vertical: Bool, epoch: UInt, cache: Probe) -> Self? {
        guard AXIsProcessTrusted() else { return nil }
        let deadline = CACurrentMediaTime() + 0.024
        func prepare(_ item: AXUIElement) -> Bool {
            let left = deadline - CACurrentMediaTime()
            guard left > 0.001 else { return false }
            AXUIElementSetMessagingTimeout(item, Float(min(0.009,left)))
            return true
        }
        func element(_ object: CFTypeRef?) -> AXUIElement? {
            guard let object, CFGetTypeID(object) == AXUIElementGetTypeID() else { return nil }
            return (object as! AXUIElement)
        }
        func range(_ bar: AXUIElement) -> Self? {
            guard prepare(bar) else { return nil }
            var reply: CFArray?
            var fields = [kAXValueAttribute,kAXMinValueAttribute,kAXMaxValueAttribute]
            if cache.requestedOwner != nil {fields += [kAXRoleAttribute,kAXEnabledAttribute]}
            guard AXUIElementCopyMultipleAttributeValues(bar,fields as CFArray,[],&reply) == .success,
                  let row = reply as? [AnyObject], CACurrentMediaTime() <= deadline else { return nil }
            if cache.requestedOwner != nil {
                guard row.count==5 else{return nil}
                return Self.pageRange(Array(row.prefix(3)),role:row[3] as? String,enabled:row[4] as? Bool==true)
            }
            return Self.reported(row, normalized:cache.trackContent)
        }
        func observe(_ child: AXUIElement) -> Self? {
            guard prepare(child) else {return nil}
            var raw:CFTypeRef?, point=CGPoint.zero
            guard AXUIElementCopyAttributeValue(child,kAXPositionAttribute as CFString,&raw) == .success,
                  let raw, CFGetTypeID(raw)==AXValueGetTypeID(),
                  AXValueGetValue(raw as! AXValue,.cgPoint,&point), point.x.isFinite, point.y.isFinite,
                  CACurrentMediaTime() <= deadline else {return nil}
            cache.motion.observe(vertical ? point.y : point.x)
            return Self(minimum:0,maximum:0,value:0,motion:cache.motion)
        }
        let strict=cache.requestedOwner != nil
        if !strict,epoch == cache.epoch, CACurrentMediaTime() < cache.expires {
            if let bar=cache.bar, let result=range(bar) {return result}
            if let child=cache.witness, let result=observe(child) {
                // An edge can last longer than the lookup cache. Keep testing
                // the same item while stopped, instead of losing the evidence
                // every two seconds. A new hold/axis/target changes the epoch.
                if cache.motion.stopped { cache.expires=CACurrentMediaTime()+0.5 }
                return result
            }
        }
        cache.bar=nil;cache.witness=nil;cache.motion=Motion()
        guard CACurrentMediaTime() < deadline else { return nil }
        // Settings can still scroll normally. No decorative range query
        // should call into the Receiver itself, even if the window changes
        // between resolving its owner and asking for a hit.
        let windows=WandProbeWindow.near(point)
        guard let pid=WandProbeWindow.external(at:point,windows:windows) else {return nil}
        if let owner=cache.requestedOwner {
            guard owner==pid,let window=windows.first(where:{$0.frame.contains(point)})?.number,window>0 else{return nil}
            cache.window=window
        }
        let app=AXUIElementCreateApplication(pid)
        var hit:AXUIElement?
        guard prepare(app),AXUIElementCopyElementAtPosition(app,Float(point.x),Float(point.y),&hit) == .success else { return nil }
        let barKey = vertical ? kAXVerticalScrollBarAttribute : kAXHorizontalScrollBarAttribute
        var item = hit
        var webContainer = false
        var candidate:WandScrollRange?
        func witness(_ area: AXUIElement) -> Self? {
            guard cache.trackContent, let hit, !CFEqual(hit,area), let result=observe(hit) else {return nil}
            cache.witness=hit; cache.epoch=epoch; cache.expires=CACurrentMediaTime()+2
            return result
        }
        for _ in 0..<(cache.trackContent ? 48 : 32) {
            guard let current=item, prepare(current) else { return nil }
            // One IPC per ancestor. Stop at the nearest scroll area, so an
            // outer window at its limit can't silence a moving inner list.
            var reply: CFArray?
            let fields = [kAXRoleAttribute,barKey,kAXParentAttribute] as CFArray
            guard AXUIElementCopyMultipleAttributeValues(current,fields,[],&reply) == .success,
                  let row = reply as? [AnyObject], row.count == 3 else { return nil }
            let role = row[0] as? String
            if strict {
                // An outer scroll bar can be at its limit while an inner list
                // is still moving. Require a single, enabled vertical bar up
                // to the containing window, including on Chromium pages.
                guard let role else{return nil}
                var owner:pid_t=0
                guard AXUIElementGetPid(current,&owner) == .success,owner==pid else{return nil}
                if role==kAXWindowRole {return CACurrentMediaTime()<=deadline ? candidate:nil}
                let bar=element(row[1])
                if webContainer && role != kAXScrollAreaRole {return nil}
                webContainer=false
                if let bar {
                    if let first=cache.bar {
                        guard CFEqual(first,bar) else{return nil}
                    } else {
                        guard AXUIElementGetPid(bar,&owner) == .success,owner==pid,let value=range(bar) else{return nil}
                        cache.bar=bar;candidate=value
                    }
                } else if role=="AXWebArea" {
                    guard candidate==nil else{return nil}
                    webContainer=true
                } else if role==kAXScrollAreaRole || role==kAXApplicationRole {return nil}
                item=element(row[2])
                continue
            }
            // A web document can have its own bar or be the content
            // of a native scroll area. Only accept its immediate scroll
            // container. Never walk out to a different enclosing panel.
            if webContainer && role != kAXScrollAreaRole {return witness(current)}
            let bar=element(row[1])
            if let bar, let result=range(bar) {
                cache.bar = bar; cache.epoch = epoch; cache.expires = CACurrentMediaTime() + 1
                return result
            }
            if cache.trackContent && bar == nil && role == "AXWebArea" {
                guard let parent=element(row[2]) else {return witness(current)}
                webContainer=true; item=parent; continue
            }
            if bar != nil || role == kAXScrollAreaRole {
                // Some pages expose no bar. Track only the geometry of the
                // original item in this area. A stationary toolbar, new hold,
                // other axis or reversal has no movement evidence. Never let
                // an outer bar at its limit silence an inner scrolling list.
                return witness(current)
            }
            if role == kAXWindowRole || role == kAXApplicationRole { return nil }
            item=element(row[2])
        }
        return nil
    }
}



/// What his thumb just did to the little recording flame. Latest only.
enum WandFlameCue { case touch, lift, click }

/// What a scroll throws off. Ethan: "flame fireballs that go spitting out", "like liquid
/// gel neony", and "plants and nature for the HUD". — Claude Opus 5.6
///
/// Each one faces right in a 72 by 24 box with y pointing down. Every motion is a whole
/// number of turns in `phase`, so frame 7 runs straight into frame 0. Between x 20 and 28
/// there is only a level streak, which makes x 24 safe to stretch.
enum WandScrollArt {
    static func paint(_ context: CGContext, mode: WandTrailElement, phase: CGFloat) {
        let p: CGFloat = phase.isFinite ? phase - floor(phase) : 0
        context.saveGState()
        defer { context.restoreGState() }
        context.clip(to: CGRect(x: 0, y: 0, width: 72, height: 24))
        context.setLineJoin(.round)
        context.setLineCap(.round)
        switch mode {
        case .fire: fireball(context, p)
        case .nature: blossom(context, p)
        default: gel(context, p)
        }
    }

    // MARK: Recording

    /// A spat fireball. Two ragged tongues lick back over a white-hot heart.
    private static func fireball(_ c: CGContext, _ p: CGFloat) {
        glow(c, 0xff5a00, 0.42)
        let a = wave(p), b = wave(p, 0.37), d = wave(p, 0.68)

        let outer = CGMutablePath()
        comet(outer, front: 69.3, rx: 8.6, ry: 8.5, neck: 2.6, tip: CGPoint(x: 2, y: 12 + 1.8 * b))
        blade(outer, CGPoint(x: 62, y: 7.5), CGPoint(x: 34.5 + 2.5 * a, y: 3.4 + 1.2 * b), 3.1)
        blade(outer, CGPoint(x: 62, y: 16.5), CGPoint(x: 32.5 + 2.5 * d, y: 20.6 + 1.2 * a), 3.1)
        // Embers spat loose behind it. They are born and go out at no size.
        for i in 0..<2 {
            let v = wrap(p + 0.5 * CGFloat(i)), y: CGFloat = i == 0 ? 6.5 - 2 * v : 17.5 + 2 * v
            dot(outer, 17 - 12 * v, y, 1.8 * sin(.pi * v))
        }
        contour(c, outer, 0x4a0500)
        pour(c, outer, 0xc81000, 0xff3c00)

        let middle = CGMutablePath()
        comet(middle, front: 68.2, rx: 7, ry: 6.5, neck: 1.3, tip: CGPoint(x: 11, y: 12 + b))
        blade(middle, CGPoint(x: 61, y: 9), CGPoint(x: 41 + 2.5 * b, y: 5.4 + a), 2.1)
        blade(middle, CGPoint(x: 61, y: 15), CGPoint(x: 39 + 2.5 * a, y: 18.6 + d), 2.1)
        fill(c, middle, 0xff9a00)

        let heart = CGMutablePath()
        blade(heart, CGPoint(x: 66, y: 12), CGPoint(x: 38 + 3 * d, y: 12 + 1.6 * a), 3.2)
        dot(heart, 62.3, 12, 4.9)
        fill(c, heart, 0xffe04a)
        let core = CGMutablePath()
        dot(core, 63.4, 12 + 0.4 * b, 3.1)
        fill(c, core, 0xfffbe6)
    }

    // MARK: Mouse

    /// Neon gel. The drop wobbles, violet liquid sloshes inside it, and its tail pinches
    /// off beads. One live filament runs down the neck.
    private static func gel(_ c: CGContext, _ p: CGFloat) {
        glow(c, 0x00c8ff, 0.40)
        let a = wave(p), b = wave(p, 0.25)
        let rx: CGFloat = 8.6 + 0.55 * a, ry: CGFloat = 8.5 - 0.6 * a, x: CGFloat = 69.3 - rx

        let body = CGMutablePath()
        comet(body, front: 69.3, rx: rx, ry: ry, neck: 2.1, tip: CGPoint(x: 11, y: 12 + 0.8 * b))
        // A slug of gel slides down the neck. It is gone before the stretch begins.
        let slide = wrap(p + 0.3)
        dot(body, 46 - 12 * slide, 12, 5.2 * sin(.pi * slide))
        let loose = wrap(p)
        dot(body, 11 - 7 * loose, 12 + 0.6 * b, 2.6 * sin(.pi * loose))
        contour(c, body, 0x08104f)
        pour(c, body, 0x3a3dff, 0x00e6ff)

        let slosh = CGMutablePath()
        let left = CGPoint(x: x - 6, y: 13.4 + 1.4 * b), right = CGPoint(x: x + 6, y: 13.4 - 1.4 * b)
        slosh.move(to: left)
        slosh.addCurve(to: right, control1: CGPoint(x: x - 2, y: 15.2 + 2.4 * a),
                       control2: CGPoint(x: x + 2, y: 15.2 - 2.4 * a))
        slosh.addCurve(to: left, control1: CGPoint(x: x + 5, y: 20.4), control2: CGPoint(x: x - 5, y: 20.4))
        slosh.closeSubpath()
        fill(c, slosh, 0xb02cff, 0.9)

        let spark = CGMutablePath()
        spark.move(to: CGPoint(x: 30, y: 12))
        spark.addCurve(to: CGPoint(x: 53, y: 11.5), control1: CGPoint(x: 37, y: 12 + 4 * a),
                       control2: CGPoint(x: 45, y: 12 - 4 * a))
        c.addPath(spark)
        c.setStrokeColor(ink(0xd8ffff, 0.95))
        c.setLineWidth(1.3)
        c.strokePath()

        let shine = CGMutablePath()
        blade(shine, CGPoint(x: x + 5, y: 8 + 0.3 * a), CGPoint(x: x - 4.5, y: 7.4 - 0.3 * a), 1.5, -1.2)
        dot(shine, x + 5.2, 11.3, 1.1)
        fill(c, shine, 0xffffff)
    }

    // MARK: HUD

    /// A blossom rolling along on its own vine. It turns by one petal in each cycle.
    private static func blossom(_ c: CGContext, _ p: CGFloat) {
        glow(c, 0x5dff6a, 0.34)
        let a = wave(p), b = wave(p, 0.3), d = wave(p, 0.62)

        let vine = CGMutablePath()
        comet(vine, front: 66, rx: 5.5, ry: 3, neck: 1.3, tip: CGPoint(x: 1, y: 12 + 1.2 * b))
        contour(c, vine, 0x063a1c)
        fill(c, vine, 0x1f9d3f)

        // Leaves stream back from the stem. None of them reaches into the stretch.
        let leaves: [(CGPoint, CGPoint, CGFloat)] = [
            (CGPoint(x: 52, y: 11), CGPoint(x: 35, y: 3.6 + 1.3 * a), 2.7),
            (CGPoint(x: 46, y: 13), CGPoint(x: 30, y: 20.2 + 1.3 * b), 2.7),
            (CGPoint(x: 18, y: 12), CGPoint(x: 6, y: 7 + 1.1 * d), 1.9)
        ]
        let green = CGMutablePath(), ribs = CGMutablePath()
        for (root, tip, wide) in leaves {
            blade(green, root, tip, wide)
            ribs.move(to: root)
            ribs.addLine(to: CGPoint(x: root.x + 0.7 * (tip.x - root.x), y: root.y + 0.7 * (tip.y - root.y)))
        }
        contour(c, green, 0x063a1c)
        fill(c, green, 0x35cf4e)
        c.addPath(ribs)
        c.setStrokeColor(ink(0xc9ff8a, 0.9))
        c.setLineWidth(0.8)
        c.strokePath()

        let petals = CGMutablePath(), blush = CGMutablePath()
        for i in 0..<5 {
            let angle: CGFloat = 2 * .pi * (CGFloat(i) + p) / 5
            let x = cos(angle), y = sin(angle)
            dot(petals, 60.5 + 4.7 * x, 12 + 4.7 * y, 4)
            dot(blush, 60.5 + 5.5 * x, 12 + 5.5 * y, 2.1)
        }
        contour(c, petals, 0x07431f)
        fill(c, petals, 0x8df03c)
        fill(c, blush, 0xe6ffb0)

        let eye = CGMutablePath()
        dot(eye, 60.5, 12, 3.5)
        contour(c, eye, 0x6b4300)
        fill(c, eye, 0xffc61a)
        let light = CGMutablePath()
        dot(light, 61.3, 11.2, 1.5)
        fill(c, light, 0xfffbd6)

        // One grain of pollen falls behind.
        let v = wrap(p + 0.15), pollen = CGMutablePath()
        dot(pollen, 17 - 11 * v, 16 + 3 * v, 1.7 * sin(.pi * v))
        contour(c, pollen, 0x6b4300)
        fill(c, pollen, 0xffd83a)
    }

    // MARK: Shapes. They all wind the same way, so parts of one path join without holes.

    /// A round head with a tail that is level where it gets stretched.
    private static func comet(_ path: CGMutablePath, front: CGFloat, rx: CGFloat, ry: CGFloat,
                              neck: CGFloat, tip: CGPoint) {
        let x = front - rx, y: CGFloat = 12, k: CGFloat = 0.5523
        path.move(to: CGPoint(x: x, y: y - ry))
        path.addCurve(to: CGPoint(x: 28, y: y - neck), control1: CGPoint(x: x - 9, y: y - ry),
                      control2: CGPoint(x: 42, y: y - neck))
        path.addLine(to: CGPoint(x: 20, y: y - neck))
        path.addQuadCurve(to: tip, control: CGPoint(x: 11, y: y - neck))
        path.addQuadCurve(to: CGPoint(x: 20, y: y + neck), control: CGPoint(x: 11, y: y + neck))
        path.addLine(to: CGPoint(x: 28, y: y + neck))
        path.addCurve(to: CGPoint(x: x, y: y + ry), control1: CGPoint(x: 42, y: y + neck),
                      control2: CGPoint(x: x - 9, y: y + ry))
        path.addCurve(to: CGPoint(x: front, y: y), control1: CGPoint(x: x + k * rx, y: y + ry),
                      control2: CGPoint(x: front, y: y + k * ry))
        path.addCurve(to: CGPoint(x: x, y: y - ry), control1: CGPoint(x: front, y: y - k * ry),
                      control2: CGPoint(x: x + k * rx, y: y - ry))
        path.closeSubpath()
    }
    /// A leaf or a lick of flame from `a` to `b`. `bow` moves its middle down.
    private static func blade(_ path: CGMutablePath, _ a: CGPoint, _ b: CGPoint, _ half: CGFloat, _ bow: CGFloat = 0) {
        let dx = b.x - a.x, dy = b.y - a.y, k: CGFloat = 2 * half / max(0.1, hypot(dx, dy))
        let x = (a.x + b.x) / 2, y = (a.y + b.y) / 2 + bow
        path.move(to: a)
        path.addQuadCurve(to: b, control: CGPoint(x: x - dy * k, y: y + dx * k))
        path.addQuadCurve(to: a, control: CGPoint(x: x + dy * k, y: y - dx * k))
        path.closeSubpath()
    }
    private static func dot(_ path: CGMutablePath, _ x: CGFloat, _ y: CGFloat, _ r: CGFloat) {
        guard r > 0.1 else { return }
        // Mirrored, which turns its winding round to match the others.
        path.addEllipse(in: CGRect(x: x - r, y: y - r, width: 2 * r, height: 2 * r),
                        transform: CGAffineTransform(a: -1, b: 0, c: 0, d: 1, tx: 2 * x, ty: 0))
    }

    // MARK: Ink

    private static func wrap(_ x: CGFloat) -> CGFloat { x - floor(x) }
    private static func wave(_ p: CGFloat, _ offset: CGFloat = 0) -> CGFloat { sin(2 * .pi * (p + offset)) }
    private static func ink(_ rgb: Int, _ alpha: CGFloat = 1) -> CGColor {
        CGColor(srgbRed: CGFloat((rgb >> 16) & 255) / 255, green: CGFloat((rgb >> 8) & 255) / 255,
                blue: CGFloat(rgb & 255) / 255, alpha: alpha)
    }
    private static func fill(_ c: CGContext, _ path: CGPath, _ rgb: Int, _ alpha: CGFloat = 1) {
        c.addPath(path)
        c.setFillColor(ink(rgb, alpha))
        c.fillPath()
    }
    /// The dark edge that holds the shape on white. The fill covers its inner half.
    private static func contour(_ c: CGContext, _ path: CGPath, _ rgb: Int) {
        c.addPath(path)
        c.setStrokeColor(ink(rgb, 0.85))
        c.setLineWidth(1.4)
        c.strokePath()
    }
    /// One colour at the tail running into another at the head.
    private static func pour(_ c: CGContext, _ path: CGPath, _ tail: Int, _ head: Int) {
        guard let blend = CGGradient(colorsSpace: CGColorSpace(name: CGColorSpace.sRGB),
                                     colors: [ink(tail), ink(head)] as CFArray, locations: nil) else { return }
        c.saveGState()
        c.addPath(path)
        c.clip()
        // It starts past the stretch, so the long part stays one flat colour.
        c.drawLinearGradient(blend, start: CGPoint(x: 28, y: 12), end: CGPoint(x: 60, y: 12),
                             options: [.drawsBeforeStartLocation, .drawsAfterEndLocation])
        c.restoreGState()
    }
    /// A little light round the head, gone by the edge of the box.
    private static func glow(_ c: CGContext, _ rgb: Int, _ alpha: CGFloat) {
        guard let light = CGGradient(colorsSpace: CGColorSpace(name: CGColorSpace.sRGB),
                                     colors: [ink(rgb, alpha), ink(rgb, 0)] as CFArray, locations: [0.5, 1]) else { return }
        let middle = CGPoint(x: 60, y: 12)
        c.drawRadialGradient(light, startCenter: middle, startRadius: 0, endCenter: middle, endRadius: 12, options: [])
    }
}

// Ethan wants slower particles to reach the same place at the same size.
// Use V24's actual velocity and exponential drag for the path. Change only
// how long Core Animation takes to play it. No second wheel-speed estimate.
// Use the same footprint and bend for the older vector front, the soft
// page-end response and the cached ripple on a travelling scroll.
private enum WandScrollWave {
    static let span: CGFloat = 0.38
    static let lead: CGFloat = 30
    static func width(_ power: CGFloat) -> CGFloat { 30 + 26 * power }
    static func reach(_ power: CGFloat) -> CGFloat { 34 + 130 * power }
    static func bend(_ k: CGFloat, _ width: CGFloat, age: CGFloat?) -> CGFloat {
        -0.42 * width * k * k + (age.map { 3.2 * sin(k * 5 - $0 * 13) } ?? 0)
    }

    // Half-size templates. A travelling wave has a fixed shape at each
    // phase, scaled to the scroll strength by the layer, not redrawn by Swift.
    private static func pictures(_ mode: WandTrailElement) -> [CGImage] {
        let colour: CGColor
        switch mode {
        case .fire: colour = CGColor(srgbRed:1, green:0.31, blue:0.035, alpha:0.86)
        case .nature: colour = CGColor(srgbRed:0.04, green:0.78, blue:0.35, alpha:0.86)
        default: colour = CGColor(srgbRed:0.025, green:0.61, blue:1, alpha:0.86)
        }
        let wide: CGFloat = 48
        return (0..<8).compactMap { n in
            guard let c = CGContext(data:nil,width:128,height:208,bitsPerComponent:8,bytesPerRow:0,
                                    space:CGColorSpaceCreateDeviceRGB(),
                                    bitmapInfo:CGImageAlphaInfo.premultipliedLast.rawValue) else { return nil }
            c.scaleBy(x:2,y:2)
            let t = CGFloat(n) / 8
            var line = [(p: CGPoint, half: CGFloat)]()
            for i in 0...8 {
                let k = CGFloat(i)/4 - 1
                let p = CGPoint(x:32 + bend(k,wide,age:t*span), y:52 - k*wide)
                line.append((p, 2 * (1-k*k) * (1-t)))
            }
            func ink(_ width: CGFloat,_ fill: CGColor) {
                let path = CGMutablePath()
                WandPointerTrail.ribbon(line,width,.zero,into:path)
                c.setFillColor(fill)
                c.addPath(path)
                c.fillPath()
            }
            c.setShadow(offset:.zero,blur:6,color:colour)
            ink(1.7,CGColor(gray:0.06,alpha:0.38))
            c.setShadow(offset:.zero,blur:0,color:nil)
            ink(1.05,colour)
            ink(0.30,CGColor(gray:1,alpha:0.96))
            return c.makeImage()
        }
    }
    private static let blue = pictures(.electricity), red = pictures(.fire), green = pictures(.nature)
    static func frames(_ mode: WandTrailElement) -> [CGImage] {
        switch mode {
        case .fire: return red
        case .nature: return green
        default: return blue
        }
    }
}

final class WandScrollFlight {
    static let limit = 64
    let element: WandTrailElement
    let origin, destination: CGPoint
    let direction, heading: CGVector
    let diameter, reach, sourceSpeed: CGFloat
    let started, duration: CFTimeInterval
    let phase: Float
    let slot: Int
    let isWave: Bool

    init(element: WandTrailElement, origin: CGPoint, angle: CGFloat, heading: CGVector, speed: CGFloat,
         radius: CGFloat, span: CGFloat, phase: CGFloat, started: CFTimeInterval, slot: Int, wavePower: CGFloat? = nil) {
        self.element = element
        self.origin = origin
        self.started = started
        self.slot = slot
        self.phase = Float(phase)
        sourceSpeed = speed
        self.heading = heading
        direction = CGVector(dx:cos(angle),dy:sin(angle))
        isWave = wavePower != nil
        diameter = wavePower.map(WandScrollWave.width) ?? radius * 3.2
        reach = wavePower.map(WandScrollWave.reach) ?? speed * Self.distanceFactor(span)
        destination = CGPoint(x:origin.x + direction.dx * reach, y:origin.y + direction.dy * reach)
        let u = min(1, max(0, (speed - 120) / 680))
        duration = span * (1 + 1.1 * (1 - u*u*(3-2*u)))
    }
    static let drag: CGFloat = 2.2
    static func distanceFactor(_ span: CGFloat) -> CGFloat { -expm1(-drag * span) / drag }
    var extent: CGRect {
        let pad = diameter * (isWave ? 1.3 : 3.2)
        return CGRect(origin:origin,size:.zero).union(CGRect(origin:destination,size:.zero)).insetBy(dx:-pad,dy:-pad)
    }
}

// The render server moves, animates and fades the cached picture from a
// single submission. In particular, a slow particle needs no extra drawing
// work per display frame. One pool belongs to each existing display pane.
final class WandScrollSprites {
    private static func pictures(_ style: WandTrailElement) -> [CGImage] {
        (0..<8).compactMap { i in
            guard let c = CGContext(data:nil,width:144,height:48,bitsPerComponent:8,bytesPerRow:0,
                                    space:CGColorSpaceCreateDeviceRGB(),
                                    bitmapInfo:CGImageAlphaInfo.premultipliedLast.rawValue) else { return nil }
            c.scaleBy(x:2,y:2)
            WandScrollArt.paint(c,mode:style,phase:CGFloat(i)/8)
            return c.makeImage()
        }
    }
    private static let gel = pictures(.electricity)
    private static let fire = pictures(.fire)
    private static let plants = pictures(.nature)
    static func frames(_ element: WandTrailElement) -> [CGImage] {
        switch element {
        case .fire: return fire
        case .nature: return plants
        default: return gel
        }
    }

    private struct Slot {
        let layer = CALayer()
        var flight: WandScrollFlight?
    }
    private var slots = [Slot]()
    private var newest: WandScrollFlight?
    private var count = 0
    func clear() {
        guard newest != nil else { return }
        for i in slots.indices where slots[i].flight != nil { retire(i) }
        newest = nil; count = 0
    }
    private func retire(_ i: Int) {
        let layer = slots[i].layer
        layer.removeAnimation(forKey:"flight")
        layer.contents = nil
        slots[i].flight = nil
    }

    func show(_ flights: [WandScrollFlight], time: CFTimeInterval, in world: CALayer) {
        guard !flights.isEmpty else { clear(); return }
        guard flights.last !== newest || count != flights.count else { return }
        newest = flights.last; count = flights.count
        var used: UInt64 = 0
        for f in flights {
            used |= 1 << f.slot
            while slots.count <= f.slot { slots.append(Slot()) }
            if slots[f.slot].flight === f { continue }
            let layer = slots[f.slot].layer
            if layer.superlayer == nil {
                world.addSublayer(layer)
                layer.opacity = 0
            }
            slots[f.slot].flight = f
            launch(f, layer, elapsed:max(0, time - f.started))
        }
        for i in slots.indices where slots[i].flight != nil && used & (1 << i) == 0 { retire(i) }
    }

    private func launch(_ f: WandScrollFlight, _ layer: CALayer, elapsed: Double) {
        layer.setAffineTransform(CGAffineTransform(rotationAngle:atan2(f.direction.dy, f.direction.dx)))
        let run = CAAnimationGroup()
        run.duration = f.duration
        run.timeOffset = elapsed
        let move = CABasicAnimation(keyPath:"position")
        move.duration = f.duration
        if f.isWave {
            let faces = WandScrollWave.frames(f.element)
            guard let first = faces.first else { return }
            layer.contents = first
            layer.anchorPoint = CGPoint(x:0.5,y:0.5)
            layer.contentsCenter = CGRect(x:0,y:0,width:1,height:1)
            layer.contentsScale = 96 / f.diameter
            layer.bounds = CGRect(x:0,y:0,width:CGFloat(first.width)/layer.contentsScale,
                                  height:CGFloat(first.height)/layer.contentsScale)
            move.fromValue = f.origin
            move.toValue = f.destination
            // 1 - (1-t)^3, the same ease-out as the vector ripple.
            move.timingFunction = CAMediaTimingFunction(controlPoints:1.0/3,1,2.0/3,1)
            let ripple = CAKeyframeAnimation(keyPath:"contents")
            ripple.values = faces
            ripple.duration = f.duration
            ripple.calculationMode = .discrete
            let fade = CABasicAnimation(keyPath:"opacity")
            fade.fromValue = 1
            fade.toValue = 0
            fade.duration = f.duration
            run.animations = [move,ripple,fade]
            layer.add(run,forKey:"flight")
            return
        }
        // Stretch only the uninterrupted piece of the wake. The head
        // stays round and a flame never grows into a long orange bar.
        layer.anchorPoint = CGPoint(x:1,y:0.5)
        layer.contentsCenter = CGRect(x:23.0/72,y:0,width:2.0/72,height:1)
        let frames = Self.frames(f.element)
        guard let first = frames.first else { return }
        let h = f.diameter, w = 3*h
        layer.contents = first
        layer.contentsScale = 48/h
        layer.bounds = CGRect(x:0,y:0,width:w,height:h)
        // Keep the tail outside the real cursor from the very first frame.
        let offset = CGVector(dx:f.direction.dx*w,dy:f.direction.dy*w)
        move.fromValue = CGPoint(x:f.origin.x+offset.dx,y:f.origin.y+offset.dy)
        move.toValue = CGPoint(x:f.destination.x+offset.dx,y:f.destination.y+offset.dy)
        move.timingFunction = CAMediaTimingFunction(controlPoints:1.0/3,0.46,2.0/3,0.77)
        let tail = CAKeyframeAnimation(keyPath:"bounds.size.width")
        let extensionLength = min(220, f.reach * 0.22)
        tail.values = [w, w+extensionLength, w+extensionLength*0.50, w]
        tail.keyTimes = [0,0.2,0.78,1]
        tail.duration = f.duration
        let flare = CAKeyframeAnimation(keyPath:"contents")
        flare.values = frames
        flare.calculationMode = .discrete
        flare.duration = min(0.32, f.duration)
        flare.timeOffset = Double(f.phase) * flare.duration
        flare.repeatCount = .infinity
        let fade = CAKeyframeAnimation(keyPath:"opacity")
        fade.values = [0.78,1,0.86,0]
        fade.keyTimes = [0,0.11,0.50,1]
        fade.duration = f.duration
        run.animations = [move,tail,flare,fade]
        layer.add(run,forKey:"flight")
    }
}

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
    // Latest hands every call to WandPaintedLight. Nil is the travelling light
    // of V2, untouched, for the version picker.
    // Debug's Try a trail paints with the real materials. It never
    // needs a spell tracker, even while drawing a perfect loop.
    func previewOnly() { painted?.previewOnly = true }
    private let painted: WandPaintedLight?
    func cursorBase(_ p: CGPoint) { painted?.cursorBase(p) }
    func releaseSpell() { painted?.releaseSpell() }
    func keepPressedSpell() { painted?.keepPressedSpell() }
    func endPressedSpell() { painted?.endPressedSpell() }
    func screens(_ displays: [(rect: CGRect, scale: CGFloat)]) { painted?.screens = displays }
    var mix = WandTrailMix() { didSet { painted?.mix = mix } }
    init(anchored: Bool = false, charged: Bool = false, expanding: Bool = false, jet: Bool = false, elemental: Bool = false, closeSpray: Bool = false, stories: Bool = false) {
        painted = anchored ? WandPaintedLight(charged: charged, expanding: expanding, jet: jet, elemental: elemental, closeSpray: closeSpray, stories: stories) : nil
    }
    var empty: Bool { painted?.empty ?? (path.isEmpty && sparks.isEmpty && strikes.isEmpty) }

    /// A stationary Wand click can still be red without lighting a fire.
    func status(recording: Bool, touching: Bool, at p: CGPoint, emitting: Bool, hud: Bool = false, desktop: Bool = false, cue: WandFlameCue? = nil, kindleIvy: Bool = false) {
        painted?.kindleIvy = kindleIvy
        painted?.status(recording: recording, touching: touching, at: p, emitting: emitting, hud: hud, desktop: desktop, cue: cue)
    }
    func puff(at p: CGPoint) { painted?.puff(p) }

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
        if let painted {
            painted.move(p, strength: strength, broke: broke, dragging: dragging)
            energy = painted.energy
            return
        }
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
    fileprivate func click(_ p: CGPoint, kind: WandTrailElement? = nil, count: Int = 0) {
        if let painted { painted.click(p, kind: kind, count: count); return }
        strike(p,power:0.62,band:0,heading:phase,click:true)
    }
    func scroll(_ p: CGPoint, way: CGVector, strength: CGFloat, travelling: Bool = true,
                style: WandTrailElement? = nil, rim: WandPointerTrail.CursorRim = .arrow, pointsPerSecond: CGFloat? = nil) {
        if let painted { painted.scroll(p, way: way, strength: strength, travelling: travelling, style:style, rim:rim, pointsPerSecond:pointsPerSecond); return }
        let angle = atan2(way.dy,way.dx)
        for side: CGFloat in [-1,1] {
            let r = side * (17 + random()*9)
            let start = CGPoint(x:p.x-way.dy*r,y:p.y+way.dx*r)
            emit(start, angle:angle + (random()-0.5)*0.18,speed:230+strength*460,
                 size:1.7+strength,span:0.31,band:side < 0 ? 0 : 1)
        }
    }
    func advance(_ dt: CGFloat) {
        if let painted { painted.advance(dt); energy = painted.energy; return }
        cooldown -= dt; energy *= exp(-dt/0.13)
        phase = (phase + dt*(5+energy*5)).truncatingRemainder(dividingBy:2 * .pi)
        let dry = dt*(1.0+1.25*(1-energy))/(0.50 * mix.persistence)
        for i in path.indices { path[i].age += dry }
        path.removeAll { $0.age >= 1 || travel-$0.distance > 615 * mix.persistence }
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

    // Batch the vector trail. V25 scrolls also carry bounded, reusable Core Animation sprites.
    struct Sky {
        let opacity: Float
        let mode: WandTrailElement
        let canvas: WandSpellCanvas
        var effect: WandOrbitEffects.Badge? = nil
    }
    struct Frame {
        var flights: [WandScrollFlight] = []
        var flightTime: CFTimeInterval = 0
        var sky: Sky?
        var litStorm = false
        var photo: CGImage?
        var beyond: CGFloat = 0
        /// Stats only, never drawn. The charge behind this frame while there is one: turns
        /// earned, a line or a circle, and its element. A cast has this before it has a
        /// world, and a line never gets a world.
        var wildTime: (duration: CGFloat, mode: WandTrailElement)? = nil
        var charge: (turns: CGFloat, line: Bool, mode: WandTrailElement)? = nil
        var ivyPoints = [CGPoint](), ivyTurns = [CGPoint]()
        var falling = [WandIvy.Airborne]()
        var ivyTime = 0.0
        var woody = false, soil = false
        let bands = (0..<4).map { _ in CGMutablePath() }
        let white = CGMutablePath()
        let penumbra = (0..<4).map { _ in CGMutablePath() }
        let corona = (0..<4).map { _ in CGMutablePath() }
        // The glow has to shrink with the light source. A fixed-width stroke
        // leaves blunt dots and rings around the faintest tips of the spray.
        func filament(_ line: [(CGPoint,CGFloat)], band: Int, core: CGFloat) {
            let ink = tube(band)
            WandPointerTrail.ribbon(line,6,.zero,into:ink.halo)
            WandPointerTrail.ribbon(line,2.35,.zero,into:ink.edge)
            WandPointerTrail.ribbon(line,1,.zero,into:ink.body)
            if core > 0 { WandPointerTrail.ribbon(line,core,.zero,into:ink.core) }
        }
        var selection: CGPath?
        var fireOpacity: Float = 1
        var extent: CGRect {
            var rect = selection?.boundingBox ?? .null
            for flight in flights { rect = rect.union(flight.extent) }
            for leaf in falling {
                rect = rect.union(CGRect(origin:leaf.point,size:.zero).insetBy(dx:-28,dy:-28))
            }
            if let first = ivyPoints.first {
                var foliage = CGRect(origin:first,size:.zero)
                for point in ivyPoints { foliage = foliage.union(CGRect(origin:point,size:.zero)) }
                rect = rect.union(foliage.insetBy(dx:-32,dy:-32))
            }
            // Margin belongs to alternating trail passes only. Vines at a
            // display edge must not drag the entire scene onto its neighbour.
            var scene = CGRect.null
            if let c = sky?.canvas {
                let world = CGRect(x:-1,y:-1,width:2,height:2).applying(c.fit)
                if photo != nil { scene = world }
                if !litStorm && (photo == nil || sky?.mode != .fire) {
                    for p in [c.night,c.pearl,c.heat,c.light,c.dark,c.glint] where !p.isEmpty {
                        scene = scene.union(p.boundingBox)
                    }
                    if sky?.effect == nil, sky?.mode == .nature, !c.display.isEmpty, c.display.contains(world.insetBy(dx:-40,dy:-40)) {
                        scene = scene.intersection(c.display)
                    }
                }
            }
            for i in 0...6 {
                let ink = tube(i)
                if !ink.halo.isEmpty { rect = rect.union(ink.halo.boundingBox) }
                if !ink.body.isEmpty { rect = rect.union(ink.body.boundingBox) }
                if !ink.edge.isEmpty { rect = rect.union(ink.edge.boundingBox) }
            }
            if !white.isEmpty { rect = rect.union(white.boundingBox) }
            if !heat.isEmpty { rect = rect.union(heat.boundingBox) }
            for (p,r,_,_) in blooms + glows {
                rect = rect.union(CGRect(x:p.x-r,y:p.y-r,width:r*2,height:r*2))
            }
            return rect.insetBy(dx:-2-margin,dy:-2-margin).union(scene)
        }
        // V4 only. A kept layer still shows its last path, so leave it alone. `margin` allows for
        // that light in `extent`. The same serial twice is the same picture: nothing to send.
        // — Claude Opus 5.6
        var deep = false, violet = false, green = false, keepsHalo = false, keepsEdge = false, margin: CGFloat = 0, serial = 0
        var blooms: [(CGPoint,CGFloat,CGFloat,Int)] = []
        // The recording fire: lava red, orange and gold, with its own warm core.
        // V2 never fills these, so its layers stay empty.
        let fire = (0..<3).map { _ in CGMutablePath() }
        let flame = (0..<3).map { _ in CGMutablePath() }
        let smoulder = (0..<3).map { _ in CGMutablePath() }
        let heat = CGMutablePath()
        /// Soft light with no hot point: centre, radius, amount and band.
        var glows: [(CGPoint,CGFloat,CGFloat,Int)] = []
        struct Tube { let halo: CGMutablePath, edge: CGMutablePath, body: CGMutablePath, core: CGMutablePath }
        /// Bands 0...3 are cool and 4...6 are fire.
        func tube(_ band: Int) -> Tube {
            let hot = band - 4
            return hot < 0 ? Tube(halo: penumbra[band], edge: corona[band], body: bands[band], core: white)
                : Tube(halo: smoulder[hot], edge: flame[hot], body: fire[hot], core: heat)
        }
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
        // Painted light has no use for the head. That is what keeps it still.
        if let painted { return painted.frame() }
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
        private let sprites = WandScrollSprites()
        // The last three are the recording fire, drawn over the cool light so
        // that gold sits inside orange, and orange inside red.
        private static let colours = [0x00ccff,0x3162ff,0xb071ff,0xffb95e,0xff2a12,0xff7a18,0xffd04a]
        /// V4. Ethan: "the dark blue should be a bit stronger", and "slightly less purple, make it
        /// a bit more masculine ... just slightly". The older versions keep the colours above.
        private static let steel = [0x00bcff,0x1a4aff,0x8a6cff,0xffb95e,0xff2a12,0xff7a18,0xffd04a]
        private var deep = false, violet = false, green = false, seen = 0
        private let halo = colours.map { _ in CAShapeLayer() }
        private let edge = colours.map { _ in CAShapeLayer() }
        private let body = colours.map { _ in CAShapeLayer() }
        private let core = CAShapeLayer(), heat = CAShapeLayer()
        // Install once on first selection, above all elements. A dark rim
        // keeps the same accent readable on light and dark document pages.
        // One set of layers per pane, allocated on its first actual lap.
        // Keep them below the ribbons, above the other background glow.
        private var skyLayers = [CAShapeLayer]()
        private var hasOpenSky = false
        private var skyMode: WandTrailElement?
        private var photograph: CALayer?
        private var ivy: WandIvy?
        private func showSky(_ sky: Sky?, scale: CGFloat, photo:CGImage? = nil, beyond:CGFloat = 0, litStorm:Bool = false) {
            if let photo, let sky, let world=halo.first?.superlayer {
                let layer=photograph ?? CALayer()
                if photograph == nil {
                    photograph=layer
                    layer.bounds=CGRect(x:0,y:0,width:2,height:2)
                    // Put the atmosphere behind the wildlife even when
                    // vector frames arrive during Metal warmup.
                    let foreground:CALayer = skyLayers.first.map { $0 as CALayer } ?? halo[0]
                    world.insertSublayer(layer,below:foreground)
                }
                let fit=sky.canvas.fit
                layer.position=CGPoint(x:fit.tx,y:fit.ty)
                layer.setAffineTransform(CGAffineTransform(a:fit.a,b:fit.b,c:-fit.c,d:-fit.d,tx:0,ty:0))
                layer.contents=photo
                layer.opacity=sky.opacity
                if sky.mode == .fire || litStorm {
                    if skyMode != nil {for item in skyLayers {item.path=nil}; skyMode=nil}
                    return
                }
            } else if photograph?.contents != nil {photograph?.contents=nil}
            guard let sky, !litStorm else {
                if skyMode != nil { for layer in skyLayers {layer.path = nil}; skyMode = nil }
                return
            }
            if skyLayers.isEmpty, let world = halo.first?.superlayer {
                for _ in 0..<6 {
                    let layer = CAShapeLayer()
                    world.insertSublayer(layer, below: halo[0])
                    skyLayers.append(layer)
                }
            }
            if skyMode != sky.mode || hasOpenSky != (sky.effect != nil) {
                hasOpenSky = sky.effect != nil
                skyMode = sky.mode
                let tint: Int = sky.mode == .fire ? 0xff5c16 : sky.mode == .nature ? 0x16ba73 : 0x2c66f0
                let bright: Int = sky.mode == .fire ? 0xffe6ac : sky.mode == .nature ? 0xb4ff7e : 0x98eeff
                let pearl = sky.mode == .nature ? 0x42e8e9 : sky.mode == .fire ? 0xf7f8ff : 0xccedff
                let backdrop = hasOpenSky ? tint : sky.mode == .nature ? 0x04313a : 0x050519
                for (i,pair) in zip(skyLayers,[backdrop,pearl,tint,bright,0x070617,sky.mode == .nature ? 0xffdc77 : 0xffffff]).enumerated() {
                    let (layer,rgb) = pair
                    let alpha: CGFloat = !hasOpenSky ? 1 : i == 0 ? 0.15 : i == 4 ? 0.32 : 1
                    layer.fillColor = CGColor(srgbRed:CGFloat(rgb>>16)/255,green:CGFloat((rgb>>8)&255)/255,blue:CGFloat(rgb&255)/255,alpha:alpha)
                }
            }
            let c=sky.canvas
            // Keep the edge vines, lightning and wildlife while the lit
            // canopy or storm replaces the flat night fill.
            for (index,pair) in zip(skyLayers,[c.night,c.pearl,c.heat,c.light,c.dark,c.glint]).enumerated() {
                let (layer,path) = pair
                let opacity:Float
                if photo == nil {opacity=sky.opacity}
                else if index == 0 {opacity=0}
                else {opacity=sky.opacity * Float(1-beyond) * (index==5 ? 0.82 : index==4 ? 0.44 : 0.33)}
                if layer.opacity != opacity {layer.opacity = opacity}
                if opacity==0 {layer.path=nil} else {Self.lay(path,on:layer,scale)}
            }
        }
        private var selectionLayer: CAShapeLayer?
        private var fireOpacity: Float = 1
        private let spots = (0..<7).map { _ in CAGradientLayer() }
        private let mist = (0..<7).map { _ in CAGradientLayer() }
        // A gradient only needs new colours when its band changes.
        private var spotBands = [Int](repeating: -1, count: 7), mistBands = [Int](repeating: -1, count: 7)
        private func colour(_ index: Int, _ alpha: CGFloat) -> CGColor {
            // Ethan wanted only a hint more purple in the deep blue. Keep cyan and fire intact.
            // Reserve the old amber pass for the HUD's green in Latest. Gold
            // is already in the fire palette, so this adds no surface or layer.
            let c = green && index == 3 ? 0x28e889 : (violet && index == 1 ? 0x2848ff : (deep ? Self.steel : Self.colours)[index])
            return CGColor(srgbRed:CGFloat(c>>16)/255,green:CGFloat((c>>8)&255)/255,blue:CGFloat(c&255)/255,alpha:alpha)
        }
        private func paint() {
            for i in Self.colours.indices {
                let tint = i == 0 ? 1 : i
                halo[i].fillColor = colour(tint,deep ? 0.17 : 0.13)
                edge[i].fillColor = colour(i,deep && i == 1 ? 0.5 : 0.36)
                body[i].fillColor = colour(i,0.94)
                spotBands[i] = -1; mistBands[i] = -1
            }
        }
        init(_ target: CALayer) {
            paint()
            core.fillColor = CGColor(srgbRed:0.93,green:1,blue:1,alpha:1)
            heat.fillColor = CGColor(srgbRed:1,green:0.97,blue:0.84,alpha:1)
            for cloud in mist {
                cloud.type = .radial; cloud.startPoint = CGPoint(x:0.5,y:0.5); cloud.endPoint = CGPoint(x:1,y:1)
                cloud.locations = [0,0.3,0.64,1]; cloud.isHidden = true
                target.addSublayer(cloud)
            }
            for layer in halo + edge + body + [core,heat] { target.addSublayer(layer) }
            for spot in spots {
                spot.type = .radial; spot.startPoint = CGPoint(x:0.5,y:0.5); spot.endPoint = CGPoint(x:1,y:1)
                spot.locations = [0,0.055,0.16,0.4,1]
                target.addSublayer(spot)
            }
        }
        func clear() {
            seen = 0
            sprites.clear()
            showSky(nil,scale:1)
            ivy?.clear()
            if selectionLayer?.path != nil { selectionLayer?.path = nil }
            for layer in halo + edge + body + [core,heat] { layer.path = nil }
            for spot in spots + mist { spot.isHidden = true }
        }
        // An unused band costs nothing. Setting nil over nil still wakes the layer.
        private static func lay(_ path: CGPath, on layer: CAShapeLayer, _ scale: CGFloat) {
            if path.isEmpty {
                if layer.path != nil { layer.path = nil }
                return
            }
            if layer.contentsScale != scale { layer.contentsScale = scale }
            layer.path = path
        }
        func show(_ image: Frame, scale: CGFloat) {
            if let path = image.selection {
                if selectionLayer == nil {
                    let layer = CAShapeLayer()
                    layer.fillColor = CGColor(srgbRed: 0.73, green: 0.34, blue: 1, alpha: 1)
                    layer.strokeColor = CGColor(srgbRed: 0.18, green: 0.02, blue: 0.24, alpha: 0.94)
                    layer.lineWidth = 0.85; layer.lineJoin = .round
                    heat.superlayer?.addSublayer(layer)
                    selectionLayer = layer
                }
                if let layer = selectionLayer { Self.lay(path, on: layer, scale) }
            } else if selectionLayer?.path != nil { selectionLayer?.path = nil }
            // The trails, fire clicks and thumb-up plume share these warm
            // layers. Keep blue water, leaves and the selection accent steady.
            let changed = image.fireOpacity != fireOpacity
            if changed {
                fireOpacity = image.fireOpacity
                for i in 4...6 {
                    halo[i].opacity = fireOpacity
                    edge[i].opacity = fireOpacity
                    body[i].opacity = fireOpacity
                }
                heat.opacity = fireOpacity
            }
            if !changed && image.serial != 0 && image.serial == seen { return }
            seen = image.serial
            if let world = heat.superlayer {
                sprites.show(image.flights,time:image.flightTime,in:world)
            }
            showSky(image.sky,scale:scale,photo:image.photo,beyond:image.beyond,litStorm:image.litStorm)
            if image.ivyPoints.count > 1 || !image.falling.isEmpty {
                if ivy == nil {ivy=WandIvy()}
                ivy?.show(points:image.ivyPoints,turn:image.ivyTurns,time:image.ivyTime,below:body[3],scale:scale,falling:image.falling,woody:image.woody,soil:image.soil)
            } else {ivy?.clear()}
            if image.deep != deep || image.violet != violet || image.green != green {
                deep = image.deep; violet = image.violet; green = image.green; paint()
            }
            for i in Self.colours.indices {
                let tube = image.tube(i)
                if !image.keepsHalo { Self.lay(tube.halo, on: halo[i], scale) }
                if !image.keepsEdge { Self.lay(tube.edge, on: edge[i], scale) }
                Self.lay(tube.body, on: body[i], scale)
            }
            Self.lay(image.white, on: core, scale)
            Self.lay(image.heat, on: heat, scale)
            for (i,spot) in spots.enumerated() {
                let shown = i < image.blooms.count
                if spot.isHidden == shown { spot.isHidden = !shown }
                guard shown else {continue}
                let (p,r,amount,band) = image.blooms[i]
                spot.bounds = CGRect(x:0,y:0,width:r*2,height:r*2);spot.position = p
                spot.opacity = Float(amount) * (band >= 4 ? fireOpacity : 1)
                guard spotBands[i] != band else {continue}
                spotBands[i] = band
                spot.colors = [CGColor(gray:1,alpha:1),CGColor(gray:1,alpha:0.95),
                               colour(band,0.86),colour(band,0.35),colour(band,0)]
            }
            for (i,cloud) in mist.enumerated() {
                let shown = i < image.glows.count
                if cloud.isHidden == shown { cloud.isHidden = !shown }
                guard shown else {continue}
                let (p,r,amount,band) = image.glows[i]
                cloud.bounds = CGRect(x:0,y:0,width:r*2,height:r*2);cloud.position = p
                cloud.opacity = Float(amount) * (band >= 4 ? fireOpacity : 1)
                guard mistBands[i] != band else {continue}
                mistBands[i] = band
                cloud.colors = [colour(band,0.5),colour(band,0.28),colour(band,0.09),colour(band,0)]
            }
        }
    }
}

/// Ethan: "They also shouldn't move with the mouse, like they should remain once spawned
/// ... a genuine trail you're leaving behind", and it "kind of like flashes in and out".
///
/// Every slice of a streak is worked out once, at a place the pointer really was. After
/// that only its own age can change it: it opens from the pointer in a twentieth of a
/// second, then stays put and thins away. Nothing here reads the current pointer or the
/// current speed to draw light that is already down, so a stop, a turn or a slow moment
/// cannot make it chase, jump or blink. Only loose sparks and embers travel.
///
/// The colours follow the Wand's own light. Blue is a hand on the pad, red is recording,
/// and both at once are two strands wound round each other. Recording alone is a small
/// fire with no blue in it. — Claude Opus 5.6
///
/// `charged` is V4: recording is striped lava with no blue in it unless he scrolls, broad loops
/// build a spell, and a fast scribble stays joined. Without it every formula below is V3's, for the version picker.
///
/// V4 is also built to be cheap. Core Animation puts the layers together on the GPU, but every
/// path that changes is built here, copied to the window server and filled again there. So the
/// price is how many layers change, how much screen each covers and how many points it has.
/// V4 shares one glow and one rim between the colours of a family, takes turns redrawing them,
/// keeps loose sparks out of both, and spends fewer, bolder strands. — Claude Opus 5.6
///
/// `jet` is V6. Ethan: "the red thing doesn't look very different to the blue thing. It should be
/// more fire, like actual flames coming out of the trail, like a jet engine almost, or rocket".
/// With his thumb off the pad he is not aiming, so a jet stands above the tip. With it on, there
/// is only a slim exhaust behind the pointer, and any flames keep their distance. Latest's flame is
/// small enough to stay lit under his thumb, at the cursor's foot and never over its tip. — Claude Opus 5.6
fileprivate final class WandPaintedLight {
    typealias Frame = WandLightStreams.Frame
    private typealias Lanes = SIMD8<Double>
    private enum Mood: Int { case cool, surge, fire, both, vine }
    private enum Kind { case spark, gust, ember, powder, leaf, airborne, drop, filament, prominence, current, coal, sprig }

    /// One strand of a streak.
    private struct Fibre {
        let band: Int, girth: CGFloat, reach: CGFloat, swell: CGFloat, turn: CGFloat, lean: CGFloat
        /// The strength at which it joins, so slow movement is one fine line.
        let from: CGFloat
        /// Above 1 it cools before the others: gold goes first, then orange, then red.
        let haste: CGFloat
        let core: CGFloat
        /// 0 is the bare strand, 1 adds a rim and 2 a wide glow.
        let coat: Int
        /// 0 is smooth light. Above 0 it is lava, lumpy by this much, and it never winds.
        let grit: CGFloat
        init(_ band: Int, _ girth: CGFloat, _ reach: CGFloat, swell: CGFloat = 0, turn: CGFloat = 0.021, lean: CGFloat = 0,
             from: CGFloat = -1, haste: CGFloat = 1, core: CGFloat = 0, coat: Int = 0, grit: CGFloat = 0) {
            self.band = band; self.girth = girth; self.reach = reach; self.swell = swell; self.turn = turn; self.lean = lean
            self.from = from; self.haste = haste; self.core = core; self.coat = coat; self.grit = grit
        }
    }
    private static let weaves: [[Fibre]] = [
        // Moving. One bright filament, and the counter-winding streams as it speeds up.
        [Fibre(0, 2.9, 2.4, core: 0.5, coat: 2),
         Fibre(1, 1.75, 11, swell: 12, turn: 0.0229, lean: 2.4, from: -0.1, coat: 1),
         Fibre(2, 1.55, 16, swell: 12, turn: 0.0248, lean: 4.8, from: 0.12, core: 0.28, coat: 1),
         Fibre(0, 1.35, 21, swell: 12, turn: 0.0267, lean: 7.2, from: 0.2),
         Fibre(1, 1.3, 26, swell: 12, turn: -0.0286, lean: 9.6, from: 0.28, core: 0.3, coat: 1),
         Fibre(2, 1.1, 31, swell: 10, turn: -0.0305, lean: 12, from: 0.38)],
        // Dragging. "like real power": a white beam in a blue sheath, with wider streams.
        [Fibre(0, 5.6, 2.4, haste: 1.15, coat: 2),
         Fibre(1, 4.0, 2.4, core: 0.6, coat: 1),
         Fibre(0, 1.7, 14, swell: 17, turn: 0.026, lean: 2.4, haste: 1.1, core: 0.42, coat: 1),
         Fibre(2, 1.9, 21, swell: 17, turn: 0.029, lean: 5.4, from: -0.1, coat: 1),
         Fibre(1, 2.1, 28, swell: 15, turn: -0.031, lean: 8.4, from: 0.3, core: 0.3, coat: 1),
         Fibre(0, 1.2, 35, swell: 12, turn: -0.034, lean: 11.1, from: 0.45, haste: 1.2)],
        // Recording without a touch. Molten: the first three share one path and cool in turn.
        [Fibre(4, 4.6, 2.4, coat: 2),
         Fibre(5, 3.1, 2.4, haste: 1.15),
         Fibre(6, 1.7, 2.4, haste: 1.5, core: 0.6),
         Fibre(5, 1.6, 13, swell: 12, turn: 0.0235, lean: 2.4, from: 0, haste: 1.1, core: 0.3, coat: 1),
         Fibre(4, 1.9, 20, swell: 13, turn: 0.0262, lean: 4.8, from: 0.1, coat: 1),
         Fibre(6, 1.1, 26, swell: 10, turn: -0.0286, lean: 9.6, from: 0.26, haste: 1.35)],
        // Recording and moving. Fire and light wind round each other as mirrored pairs.
        [Fibre(5, 3.0, 5.5, swell: 4, turn: 0.036, core: 0.48, coat: 2),
         Fibre(0, 3.0, 5.5, swell: 4, turn: 0.036, lean: 3.1416, core: 0.5, coat: 2),
         Fibre(4, 2.1, 17, swell: 14, turn: 0.0248, lean: 4.8, from: 0.04, coat: 1),
         Fibre(1, 2.1, 17, swell: 14, turn: 0.0248, lean: 7.9416, from: 0.04, coat: 1),
         Fibre(6, 1.2, 27, swell: 11, turn: -0.0286, lean: 2, from: 0.25, haste: 1.3, core: 0.3),
         Fibre(2, 1.2, 27, swell: 11, turn: -0.0286, lean: 5.1416, from: 0.25)]
    ]
    /// V4. Ethan: "the red ones should have a different vibe, like ... lava stripes, burn marks
    /// going along them. Just looks too even". Two mirrored strands could only ever match, so
    /// fire is now one lumpy river with a broken seam of gold in it. The river cools before its
    /// slice ends, which leaves the burn marks showing.
    ///
    /// Then: "It should actually just probably just be red, fire, lava mode during recording".
    /// So a recording streak has no blue strand at all, touched or not. — Claude Opus 5.6
    private static let lava: [Fibre] = [
        Fibre(4, 5.4, 0, haste: 1.3, coat: 2, grit: 1),
        Fibre(4, 2.0, 15, from: 0, haste: 1.25, grit: 0.9),
        Fibre(5, 2.3, 1.8, haste: 1.55, grit: 0.8),
        Fibre(5, 1.6, 22, from: 0.12, haste: 1.4, grit: 1),
        Fibre(6, 1.25, 1.4, haste: 2, core: 0.6, grit: 1)
    ]
    /// Five strands each, where V3 has six. Deep blue has two of them, and they are thicker.
    private static let brews: [[Fibre]] = [
        [Fibre(0, 2.9, 2.4, core: 0.5, coat: 2),
         Fibre(1, 2.7, 12, swell: 12, turn: 0.0229, lean: 2.4, from: -0.12, coat: 1),
         Fibre(1, 2.0, 19, swell: 12, turn: -0.0267, lean: 4.8, from: 0.1),
         Fibre(0, 1.45, 25, swell: 12, turn: 0.0267, lean: 7.2, from: 0.2, core: 0.3),
         Fibre(2, 1.25, 30, swell: 10, turn: -0.0305, lean: 12, from: 0.34)],
        [Fibre(0, 5.6, 2.4, haste: 1.15, coat: 2),
         Fibre(1, 4.3, 2.4, core: 0.6),
         Fibre(1, 2.4, 15, swell: 17, turn: 0.026, lean: 2.4, haste: 1.1, coat: 1),
         Fibre(0, 1.8, 23, swell: 17, turn: -0.031, lean: 5.4, from: -0.1, core: 0.4),
         Fibre(2, 1.4, 32, swell: 13, turn: 0.034, lean: 8.4, from: 0.3)],
        lava, lava
    ]
    /// V6. A rocket's exhaust where V4 has a river: white and gold at the pointer, then orange,
    /// then red, all on one line. Two thin wisps peel off it. — Claude Opus 5.6
    private static let exhaust: [Fibre] = [
        Fibre(4, 3.7, 0, haste: 1.15, coat: 2, grit: 0.7),
        Fibre(5, 2.4, 0.9, haste: 1.7, grit: 0.6),
        Fibre(6, 1.4, 0.6, haste: 2.5, core: 0.65, grit: 0.4),
        Fibre(5, 1.0, 7, from: 0.1, haste: 1.6, grit: 1),
        Fibre(4, 1.3, 11, from: 0.2, haste: 1.3, grit: 1)
    ]
    private static let jets: [[Fibre]] = [brews[0], brews[1], exhaust, exhaust]
    // Two curling tendrils and a fine stem. Five slots, like every jet
    // brush, so changes of mode can share a frame without re-tinting it.
    private static let plants: [Fibre] = [
        Fibre(3, 2.3, 1.8, core: 0.34, coat: 2),
        Fibre(3, 1.35, 8, swell: 6, turn: 0.013, from: 0.02, coat: 1),
        Fibre(3, 1.1, 12, swell: 9, turn: -0.013, lean: 1.3, from: 0.15, core: 0.28),
        Fibre(3, 0.7, 18, turn: 0.018, lean: 2.6, from: 0.35),
        Fibre(3, 0.6, 21, turn: -0.016, lean: 4.7, from: 0.55)
    ]
    private static let up: CGFloat = -1.5708, circle: CGFloat = 6.2832
    // Each earned loop draws the next figure. Its shape, colours, points and inner figure repeat
    // at different rates, so the spell keeps changing long after it is at full strength.
    private static let figures = [0, 3, 1, 4, 2], rings: [CGFloat] = [1.16, 0.66, 1.38, 0.9, 1.6]
    private static let charmed = [(0, 1), (1, 0), (0, 2), (1, 2), (0, 1)]
    private static let embered = [(5, 6), (4, 6), (6, 5), (5, 4), (6, 4)]

    /// A place on the way round a loop, and how far he had turned by then.
    private struct Mark { let p: CGPoint, spun: CGFloat }
    /// One figure of the spell. It opens round the loop that earned it, turns there and fades.
    private struct Rune {
        let p: CGPoint, radius: CGFloat, power: CGFloat, turn: CGFloat, spin: CGFloat, span: CGFloat
        /// `inner` is a second figure inside the first, or -1.
        let form: Int, inner: Int, points: Int, band: Int, mate: Int
        var age: CGFloat = 0
    }
    private struct Bead {
        let p: CGPoint, normal: CGVector, side: Lanes, girth: Lanes
        let mood: Mood, start: Bool, travel: CGFloat, life: CGFloat
        /// V4's soft wide passes leave this one out. It is settled when the slice is laid, so
        /// their outline never shifts as the far end dries.
        let spare: Bool
        let lift: CGVector
        /// V6: how much it moves once left behind, 0 to 1. Careful aiming lays 0, which only dries.
        let zest: CGFloat
        var age: CGFloat = 0
    }
    private struct Mote {
        var p: CGPoint, v: CGVector
        let kind: Kind, band: Int, size: CGFloat, span: CGFloat, sway: CGFloat
        var age: CGFloat = 0
        var root: CGPoint?
    }
    private struct Strike {
        let p: CGPoint, power: CGFloat, band: Int, mate: Int, click: Bool
        var age: CGFloat = 0
        var element: WandTrailElement?
        var count = 0
        var seed = 0
        static let span: CGFloat = 0.42
        var lifetime: CGFloat {
            element == .fire && count > 0 ? 0.68 + CGFloat(seed % 9) * 0.011 : Self.span
        }
    }
    private struct Flame {
        let p: CGPoint, tall: CGFloat, wide: CGFloat, lean: CGFloat, sway: CGFloat, span: CGFloat, blue: Bool
        var age: CGFloat = 0, direction = CGVector(dx: 0, dy: -1)
    }
    private struct Glow {
        let p: CGPoint, from: CGFloat, to: CGFloat, amount: CGFloat, band: Int, span: CGFloat, breathes: Bool
        var age: CGFloat = 0
    }
    private struct Front {
        let p: CGPoint, way: CGVector, power: CGFloat, band: Int
        var age: CGFloat = 0
        static let span = WandScrollWave.span
    }
    private struct Bolt {
        let points: [CGPoint], width: CGFloat, band: Int
        var age: CGFloat = 0
        static let span: CGFloat = 0.26
    }
    private struct Puff {
        let p: CGPoint, size: CGFloat, spin: CGFloat, bands: [Int]
        var age: CGFloat = 0
        static let span: CGFloat = 0.6
    }
    /// V6's storm: one leap of lightning or fire, from the trail to the trail, or outwards from it
    /// when `free`. Only the two ends are kept. The way between is worked out from `seed` and `age`.
    /// — Claude Opus 5.6
    private struct Arc {
        let a: CGPoint, b: CGPoint, bow: CGVector, jag: CGFloat, width: CGFloat
        let band: Int, seed: Int, span: CGFloat, free: Bool
        var age: CGFloat = 0
    }
    /// V6's storm: the lap he has just drawn, sent outwards as a wave. `shape` is measured from its
    /// middle, so every wave is as round or as rough as his hand was. — Claude Opus 5.6
    private struct Echo {
        let p: CGPoint, shape: [CGPoint], grow: CGFloat, spin: CGFloat, width: CGFloat, band: Int, seed: Int, big: Bool
        var age: CGFloat = 0
        /// V11: how far a burst runs out along a figure eight. A circle's starts at its rim, so it is 0.
        var reach: CGFloat = 0
        static let span: CGFloat = 0.62
    }
    private struct Slice {
        let p: CGPoint, half: CGFloat, core: CGFloat
        var spare = false
        /// The electric ridge: how fresh it is from 0 to 1, how tall, which peak it is, and how
        /// round its corner is. Everything without a ridge keeps the usual smooth corner.
        var rough: CGFloat = 0, crest: CGFloat = 0, mark = 0, round: CGFloat = 1
    }

    var mix = WandTrailMix() { didSet { chooseLook() } }
    // Ethan wants to “try them with the actual thing”. Only moving paint
    // changes. All gestures and feedback still read the real material. One
    // brush owns the stroke, the clock and the frame. — GPT-6.3 Astra
    private var chosen = 0
    private var lab = WandTrailLab()
    private var tint: WandTrailElement?, labID: String?
    private var labTip: CGPoint?
    private var trail: WandTrailElement { dragging ? material : tint ?? material }
    private func chooseLook() {
        let enabled = stories && mix.customLooks && !previewOnly
        let choice = enabled ? (nature ? mix.hudLook : recording ? mix.recordingLook : mix.mouseLook) : 0
        guard choice != chosen else { return }
        chosen = choice
        let id = WandTrailMix.lookID(choice)
        tint = id.flatMap(WandTrailElement.init(rawValue:))
        labID = tint == nil ? id : nil
        clearLab()
    }
    private func clearLab() {
        lab.reset()
        labTip = nil
        kept = nil
    }
    // Ethan: the electricity “goes too crazy too fast”. Charge just the
    // extra waves and sparks, using real travel time. The fine centre,
    // speed response, click, drag and spell trigger stay immediate. — GPT-6.3 Astra
    private var softerBlue: Bool {
        mix.customLooks && stories && !previewOnly && !dragging && material == .electricity
    }
    private var electricBuild: CGFloat {
        softerBlue ? 0.36 + 0.64 * Self.ease(CGFloat(stroke.active), 0, 1.6) : 1
    }
    private(set) var energy: CGFloat = 0
    // A flight is fully specified at launch. Later frames just retire it.
    private var flights: [WandScrollFlight] = []
    private var flightTime: CFTimeInterval = 0
    private var nextSlot = 0
    private var loneSpray: Frame?
    private var beads: [Bead] = [], motes: [Mote] = [], strikes: [Strike] = [], flames: [Flame] = []
    private var glows: [Glow] = [], fronts: [Front] = [], bolts: [Bolt] = [], puffs: [Puff] = []
    // The brush. A nil pen is lifted, and no way yet means the next line begins a streak.
    private var pen: CGPoint?, way = CGVector.zero, dragging = false, mood = Mood.cool
    private var travel: CGFloat = 0, origin: CGFloat = 0, since: CGFloat = 0, charge: CGFloat = 0
    private var cooldown: CGFloat = 0, gap: CGFloat = 0, lit = false, flip = false
    // Slices laid since the last step still need their exact ages.
    private static let sliceLimit = 175
    private var dated = 0, lastStep: CGFloat = 0
    private var recording = false, emitting = false, touching = true, hearth = CGPoint.zero
    private var kindle: CGFloat = 0, pulse: CGFloat = 0, stir: CGFloat = 0
    private var fuel: CGFloat = 0, ash: CGFloat = 0, haze: CGFloat = 0
    private var line: [Slice] = [], rim: [CGVector] = [], few: [Int] = []
    // The same strand with its ridge cut in. Both keep their storage between strands and frames.
    private var crags: [Slice] = [], cragRim: [CGVector] = [], cragged = false
    private var seed: UInt32 = 40961

    // V4 only from here. The brush remembers its strength, so a slow corner cannot thin a fast stroke.
    private let charged: Bool, loom: [[Fibre]]
    private var held: CGFloat = 0, inked: CGFloat = 0, bent: CGFloat = 0
    /// Recent distance, fading over 0.12 s. Divided by that, it is the speed.
    private var tempo: CGFloat = 0
    private var corner = CGVector.zero, turnBudget: CGFloat = 0, throwGap: CGFloat = 0, archGap: CGFloat = 0, leafGap: CGFloat = 0
    private var castTravel: CGFloat = 0
    private var nextSky = UInt32.random(in: UInt32.min ... UInt32.max)
    // `wind` is how far he has turned one way lately, and `spell` counts the loops earned.
    private var track: [Mark] = [], bearing = CGVector.zero, spun: CGFloat = 0, wind: CGFloat = 0
    private var spell: CGFloat = 0, rest: CGFloat = 0, nextRune: CGFloat = 1, stage = 0
    private var eye = CGPoint.zero, loop: CGFloat = 0, sense: CGFloat = 1, runes: [Rune] = []
    // Whether this frame redraws the rims and the glows. V3 always does.
    private var rims = true, auras = true, drawn = 0, slices = 0
    private var kept: Frame?, stale: CGFloat = 0, widest: CGFloat = 0
    /// How many times wider than the strand its rim and its glow are.
    private static let rimShare: CGFloat = 2.25, auraShare: CGFloat = 5.2

    private let expanding: Bool
    private var lap: [(p: CGPoint, at: CGFloat)] = []
    private var lapLength: CGFloat = 0, lapTravel: CGFloat = 0
    private var texture: CGFloat = 0, crestAt: CGFloat = 0

    // V6 only. `thrust` is how far the jet is open, 0 to 1, and `flare` is how lately he let go.
    private let jet: Bool, elemental: Bool, responsive: Bool, stories: Bool
    private var hud = false
    private var nature: Bool { hud && !recording }
    fileprivate var kindleIvy = false
    private var thrust: CGFloat = 0, flare: CGFloat = 0, nozzle = CGPoint.zero
    // Latest leaves the jet open under a thumb. The newest cue leans on `thrust`, and there is only
    // ever one, so quick touches and clicks replace each other and can never add up.
    private var flick: (cue: WandFlameCue, age: CGFloat, thrown: Bool)?
    private var draft = FlameDraft(), macFlame = false
    private var cursorFoot = CGPoint(x: 7, y: 17)
    func cursorBase(_ p: CGPoint) {
        let next = CGPoint(x:min(12,max(5,p.x)), y:min(34,max(11,p.y-3)))
        if next != cursorFoot {cursorFoot=next; kept=nil}
    }

    // Ethan wants the flame above the pointer to blow backwards in the wind.
    // Use the position already sampled for this picture. Zero travel really is
    // zero, even when the last input report carried a fast velocity.
    private struct FlameDraft {
        var last: CGPoint?
        var lower = CGVector.zero, upper = CGVector.zero
        var curve: FlameCurve?
        var moved = false

        // A bounded high percentile follows the speeds of the current
        // hand, without collecting a movement history. Very slow aim and
        // jumps between monitors cannot train a sideways flame.
        var fast: CGFloat = 1250
        var curl: CGFloat = 1
        mutating func step(_ p: CGPoint, _ dt: CGFloat, power: CGFloat, base: CGPoint? = nil) {
            defer {
                if let base {
                    let side = abs(lower.dx)>95 ? (lower.dx>0 ? -1.0 : 1.0) : curl
                    if abs(lower.dy)<320 || abs(lower.dx)>190 {curl=side}
                    let pace=hypot(lower.dx,lower.dy)
                    if moved && pace>220 && dt>0 && dt<0.12 {
                        fast = min(1650, max(880, fast + dt * (pace>fast ? 430 : -44)))
                    }
                    curve = FlameCurve(p, lower, upper, power, base:base, fast:fast, curl:curl)
                }
            }
            let previous = last
            last = p
            moved = previous != p
            guard let previous, dt > 0, dt < 0.12 else {
                lower = .zero; upper = .zero; curve = nil; return
            }
            // Don't bridge recentres, warps or an abrupt change of display.
            let dx = p.x - previous.x, dy = p.y - previous.y, distance = hypot(dx,dy)
            guard distance < min(420, max(130, dt * 11500)) else {
                lower = .zero; upper = .zero; curve = nil; return
            }
            if !moved && lower == .zero && upper == .zero { return }
            let rate = min(1 / max(dt,1/240), 1750 / max(distance,0.001))
            let now = 1 - exp(-dt / 0.042), later = 1 - exp(-dt / 0.105)
            lower.dx += (dx * rate - lower.dx) * now
            lower.dy += (dy * rate - lower.dy) * now
            upper.dx += (lower.dx - upper.dx) * later
            upper.dy += (lower.dy - upper.dy) * later
            let speed = max(hypot(lower.dx,lower.dy),hypot(upper.dx,upper.dy))
            if speed < 3 && !moved { lower = .zero; upper = .zero }
            curve = speed > 24 ? FlameCurve(p, lower, upper, power) : nil
        }
    }

    // A continuous curve through two wind directions. The foot stays at its
    // actual position while the thinner tips trail a turn for a fraction of a
    // second. The same curve carries both tongues, loose wisps and their glow.
    private struct FlameCurve {
        let foot: CGPoint, root: CGVector, tip: CGVector
        let height: CGFloat, length: CGFloat, width: CGFloat
        private var anchor: CGPoint?
        // Lean away from travel by rotating from upright. A straight
        // upward flick uses the side chosen on the preceding bend, so
        // the tip curls past the pointer instead of flipping at zero X.
        private static func wind(_ v:CGVector, fast:CGFloat, curl:CGFloat)->CGVector {
            let speed=hypot(v.dx,v.dy)
            let t=WandPointerTrail.ease(speed, 78, fast)
            guard t>0 else {return CGVector(dx:0,dy:-1)}
            let x = -v.dx/max(1,speed), y = v.dy/max(1,speed)
            let angle = y < 0 && abs(x)<0.16 ? curl*acos(max(-1,min(1,y))) : atan2(x,y)
            let lean=angle*t
            return CGVector(dx:sin(lean),dy:-cos(lean))
        }
        private static func direction(_ v: CGVector) -> CGVector {
            let speed = hypot(v.dx,v.dy)
            let force = WandPointerTrail.ease(speed,24,145) * min(1,1100 / max(1,speed))
            let x = -v.dx * force
            // Travelling up shortens the fire. Never fold it over the pointer.
            let y = -max(155,abs(x)*0.46,420+v.dy*force)
            let scale = 1/hypot(x,y)
            return CGVector(dx:x*scale,dy:y*scale)
        }
        init(_ p: CGPoint, _ leading: CGVector, _ trailing: CGVector, _ power: CGFloat) {
            foot = CGPoint(x:p.x+1,y:p.y-8)
            root = Self.direction(leading); tip = Self.direction(trailing)
            height = max(1,46*power)
            let stretch = 0.30 * min(1,abs(trailing.dx)/900)
            length = min(1.38,max(0.62,1 + stretch + trailing.dy/3200))
            width = 1 / sqrt(length)
        }
        init(_ p: CGPoint, _ leading: CGVector, _ trailing: CGVector, _ power: CGFloat,
             base: CGPoint, fast: CGFloat, curl: CGFloat) {
            // Same design coordinates as V12. Fit the whole attached
            // flame, including glow and sparks, to the cursor itself.
            foot = CGPoint(x:p.x+1,y:p.y-8)
            anchor = CGPoint(x:p.x+base.x,y:p.y+base.y)
            root=Self.wind(leading,fast:fast,curl:curl)
            tip=Self.wind(trailing,fast:fast,curl:curl)
            height = max(1,46*power)
            length = min(0.55,base.y/48) * (1 + 0.14 * min(1,hypot(leading.dx,leading.dy)/fast))
            width = min(0.64,base.y/33)
        }
        func point(_ p: CGPoint) -> CGPoint {
            let rise = foot.y-p.y, side = (p.x-foot.x)*width
            let t = min(1,max(0,rise/height))
            // Integral of the linearly changing tangent. After a reversal the
            // two halves can lean in different directions without a hinge.
            let k = 0.5*t, x = root.dx+(tip.dx-root.dx)*k, y = root.dy+(tip.dy-root.dy)*k
            let wx = root.dx+(tip.dx-root.dx)*t, wy = root.dy+(tip.dy-root.dy)*t
            if let anchor {
                let end = CGPoint(x:anchor.x+rise*length*x-side*wy,y:anchor.y+rise*length*y+side*wx)
                // Ease around the hot spot even with a tall, loud flare.
                let clearance=max(0,1-abs(end.x-foot.x)/5)
                return CGPoint(x:end.x,y:max(foot.y+8+clearance*4,end.y))
            }
            return CGPoint(x:foot.x+rise*length*x-side*wy,
                           y:foot.y+min(1.5,rise*length*y+side*wx))
        }
    }
    /// Time for the light running down the trail, and how bright it is at each slice this frame.
    private var wave: CGFloat = 0, glints: [CGFloat] = []
    // V6's storm. `storm` is how hard it blows, 0 to 1. It follows the spell and dies with the hand.
    // `brim` fills from 0 to 1 between one burst and the next. `breadth` is how far out it reaches
    // from `heart`, and `strain` rises when frames run late, which thins everything out.
    private var storm: CGFloat = 0, brim: CGFloat = 0, breadth: CGFloat = 0, heart = CGPoint.zero
    private var gale: CGFloat = 0, spool: CGFloat = 0, strain: CGFloat = 0, vigour: CGFloat = 1
    private var burstAt: CGFloat = 5, spent: CGFloat = 0, lull: CGFloat = 0
    private var arcs: [Arc] = [], echoes: [Echo] = [], shock: (at: CGFloat, push: CGFloat) = (0, 0)

    // V11 only, and the one place that says so. `trace` is the last couple of laps, whatever shape
    // they are. It finds figure eights and keeps the portal round what he is drawing. `woven` is on
    // while he draws an eight. `either` means the next circle may go round either way.
    // `stream` is how far the whole shape moves for each point his hand travels.
    private var infinite: Bool { stories && mix.elementScroll }
    private var trace: [(p: CGPoint, at: CGFloat)] = [], lobe: Lobe?
    private var woven = false, either = false, stream = CGVector.zero, fitted: CGFloat = 0
    /// Ethan: "it should just increase at runtime". `might` is nearly full after thirty laps. This one
    /// grows as much from 30 to 300 as it does from 300 to 3000. What it feeds is still limited.
    private var fervor: CGFloat { infinite ? log(1 + spell / 6) : 0 }

    init(charged: Bool = false, expanding: Bool = false, jet: Bool = false, elemental: Bool = false, closeSpray: Bool = false, stories: Bool = false) {
        self.charged = charged
        self.expanding = charged && expanding
        self.jet = charged && jet
        self.elemental = self.jet && elemental
        self.responsive = self.elemental && closeSpray
        self.stories = self.responsive && stories
        loom = self.elemental ? Self.jets + [Self.plants] : (charged ? (jet ? Self.jets : Self.brews) : Self.weaves)
        if self.expanding {
            seed = UInt32.random(in: .min ... .max)
            texture = between(0, 64000)
            crestAt = between(210, 360)
            lap.reserveCapacity(160)
        }
    }

    /// How strong the spell is, 0 to 1. It always climbs, and never quite arrives.
    private var might: CGFloat {
        if expanding { return spell / (spell + 3.5) }
        return charged && spell > 0.5 ? 1 - exp((0.5 - spell) / 4.5) : 0
    }

    /// Once the Wand stops, only its remaining paint keeps the timer alive.
    var empty: Bool { flights.isEmpty && noOtherPaint }
    private var noOtherPaint: Bool {
        labTip == nil && !emitting && thrust == 0 && beads.isEmpty && motes.isEmpty && strikes.isEmpty && flames.isEmpty
            && glows.isEmpty && fronts.isEmpty && bolts.isEmpty && puffs.isEmpty && runes.isEmpty
            && storm == 0 && arcs.isEmpty && echoes.isEmpty && (journey?.fade ?? 0) == 0
    }

    private func random() -> CGFloat {
        seed = seed &* 1664525 &+ 1013904223
        return CGFloat(seed >> 8) / 16777216
    }
    private func between(_ low: CGFloat, _ high: CGFloat) -> CGFloat { low + (high - low) * random() }
    /// Off, subtle, normal and strong in the trail settings.
    private static func gain(_ level: Int) -> CGFloat { level <= 0 ? 0 : (level == 1 ? 0.6 : (level == 2 ? 1 : 1.5)) }
    private static func ease(_ x: CGFloat, _ from: CGFloat, _ to: CGFloat) -> CGFloat { WandPointerTrail.ease(x, from, to) }
    private static func middle(_ a: CGPoint, _ b: CGPoint) -> CGPoint { CGPoint(x: (a.x + b.x) / 2, y: (a.y + b.y) / 2) }
    /// The signed turn from one direction to the next. Positive is clockwise on the screen.
    private static func veer(_ a: CGVector, _ b: CGVector) -> CGFloat {
        atan2(a.dx * b.dy - a.dy * b.dx, a.dx * b.dx + a.dy * b.dy)
    }
    // Lava's roughness is a function of distance along the path, never of time or the frame, so
    // a stripe keeps its shape and place for its whole life. Nothing has to be stored for it.
    private static func grain(_ i: Int, _ salt: Int) -> CGFloat {
        var x = UInt32(truncatingIfNeeded: i) &* 374761393 &+ UInt32(truncatingIfNeeded: salt) &* 668265263
        x = (x ^ (x >> 13)) &* 1274126177
        return CGFloat((x ^ (x >> 16)) & 0xffff) / 65535
    }
    /// Smooth noise from -1 to 1, with one bump for each whole step of `x`.
    private static func rough(_ x: CGFloat, _ salt: Int) -> CGFloat {
        let cell = floor(x), t = x - cell, i = Int(cell)
        let a = grain(i, salt), b = grain(i + 1, salt)
        return 2 * (a + (b - a) * t * t * (3 - 2 * t)) - 1
    }
    /// The same bumps joined by straight lines, so each one has a corner.
    private static func shoulder(_ x: CGFloat, _ salt: Int) -> CGFloat {
        let cell = floor(x), i = Int(cell), a = grain(i, salt), b = grain(i + 1, salt)
        return 2 * (a + (b - a) * (x - cell)) - 1
    }

    /// A loose spark's colour. Fire has no blue in it until there is a hand on the pad, and in V4
    /// none at all. V4 keeps to two colours, because one stray spark stretches its whole layer.
    private func tone() -> Int {
        let r = random()
        if nature { return 3 }
        if charged { return recording ? (r < 0.6 ? 5 : 6) : (r < 0.6 ? 0 : 1) }
        if recording, !touching || random() < 0.5 { return r < 0.5 ? 5 : (r < 0.8 ? 6 : 4) }
        return r < 0.52 ? 0 : (r < 0.72 ? 1 : (r < 0.87 ? 2 : 3))
    }
    /// A burst's main colour and its partner's.
    private func pair(click: Bool) -> (Int, Int) {
        guard recording else { return !click && dragging ? (1, 0) : (0, charged ? 1 : 2) }
        guard touching, !charged else { return (5, 6) }
        flip.toggle()
        return flip ? (0, 5) : (5, 0)
    }

    // MARK: Input

    // Ethan highlights text while talking. Only the red spell needs a
    // figure eight. A lift releases the spell, never the recording or flame.
    private var needsEight: Bool { mix.recordingEight && material == .fire && !previewOnly }
    private var heldSpell: Bool { (needsEight || stroke.keptByPress) && touching && !macFlame && stroke.lit }
    // Ethan wants to click, select text, let go of the button and carry on
    // with the same spell. Contact owns it from the first press until lift.
    // A drag by itself can never earn a cast or take over a Mac or HUD spell.
    func keepPressedSpell() {
        guard mix.interactiveSpells, !nature, !previewOnly, touching, !macFlame,
              stroke.lit, stroke.grip == nil else { return }
        stroke.keptByPress = true
    }
    func endPressedSpell() {
        if stroke.keptByPress { releaseSpell() }
    }
    func releaseSpell() {
        stroke = SpellStroke()
        momentum = nil; scatter = Scatter(); castTravel = 0
        endCircuits(); journey = nil; dispel()
    }

    func status(recording now: Bool, touching pad: Bool, at p: CGPoint, emitting active: Bool = true, hud: Bool = false, desktop: Bool = false, cue: WandFlameCue? = nil) {
        let previousMode = material
        if labID != nil && desktop != macFlame { clearLab() }
        if mix.fallingIvy && nature && (!hud || now) {
            motes.removeAll { $0.kind == .airborne }
            leafGap = 0
        }
        self.hud = elemental && hud && mix.hud > 0
        if freestyle && ((touching && !pad) || desktop != macFlame || previousMode != (self.hud ? .nature : now ? .fire : .electricity)) {
            if touching && !pad && !desktop && previousMode == (self.hud ? .nature : now ? .fire : .electricity) {
                coast(lift: true)
            }
            if mix.modeCasting {
                let same = previousMode == (self.hud ? .nature : now ? .fire : .electricity)
                // During recording the Mac flame starts following the cursor as soon
                // as the thumb lifts. Only actual Mac movement changes the painter.
                if stroke.keptByPress || (mix.recordingEight && (previousMode == .fire || now)) {
                    releaseSpell()
                } else if same && !self.hud && touching && !pad && !dragging && !macFlame {
                    stroke.interrupt(at: ProcessInfo.processInfo.systemUptime, sustaining: mix.evolvingSpells)
                } else if !same || stroke.grip == nil || desktop {
                    stroke = SpellStroke()
                }
            }
            momentum = nil
            scatter = Scatter()
            if stroke.grip != nil {
                pen = nil; castTravel = 0
                journey?.quiet = 0
            } else {
                endCircuits()
                journey?.resumable = false
            }
            journey?.running = false
        }
        // The recording palette is independent of emission. A held mic
        // alone must never wake or keep the animation alive.
        if jet {
            // A touch closes the jet, whatever the caller says. Letting go lights the trail, but
            // only during a recording, so ending one can never relight anything. — Claude Opus 5.6
            //
            // Latest keeps it burning under his thumb, and takes a lift only from its cue. A trail
            // that has just been wiped starts out "touched", which would otherwise read as a lift.
            if pad || !now { flare = 0 } else if touching && !mix.touchFlame { flare = 1 }
            if !now || pad != touching { flick = nil }
            // Letting go also ends a spell, so nothing goes on charging without a hand on it.
            if touching, !pad, (spell > 0 || elemental) {
                if stroke.grip == nil { journey?.resumable = false }
                dispel()
            }
            if mix.prominences && recording && !now {
                motes.removeAll { $0.kind == .prominence }
                archGap = 0
            }
            touching = pad; recording = now
            if material != previousMode {
                if labID != nil { clearLab() }
                chooseLook()
            }
            emitting = now && active && (!pad || mix.touchFlame) && mix.recording > 0
            if let cue, now { flick = (cue, 0, false) }
            // `p` is only sure to be the Wand's own position while it emits.
            // A different owner can have an entirely different first position.
            if !emitting || desktop != macFlame {
                // Latest hands the fire over at the pointer they share, as a thumb lands or lifts.
                // Keep its lean there, or it would snap upright in the middle of a sweep.
                let shared = mix.touchFlame && emitting && draft.last.map { hypot($0.x - p.x, $0.y - p.y) < 24 } == true
                if !shared, draft.last != nil { draft = FlameDraft(); kept = nil }
                macFlame = desktop
            }
            if emitting { hearth = p } else { ash = 0 }
            return
        }
        hearth = p; touching = pad; recording = now
        let litNow = now && active
        guard litNow != emitting else { return }
        emitting = litNow; kindle = 0; pulse = 0; haze = 0; ash = 0; fuel = litNow ? (charged ? 2 : 3) : 0
        guard litNow, mix.recording > 0 else { return }
        for _ in 0..<(charged ? 5 : 9) {
            let x: CGFloat = p.x + 4 + between(-9, 9)
            fling(.ember, CGPoint(x: x, y: p.y + (charged ? -12 : 14)), angle: Self.up + between(-1.1, 1.1), speed: between(70, 190),
                  size: between(0.8, 1.7), span: between(0.6, 1.1), band: random() < 0.6 ? 5 : 6)
        }
    }

    func move(_ p: CGPoint, strength: CGFloat, broke: Bool, dragging now: Bool) {
        hearth = p; stir = max(stir, strength)
        if mix.modeCasting && freestyle && !previewOnly {
            if stroke.grip != nil && (macFlame || !touching) {
                // The first sample of a stationary recording cursor can be a
                // zero-strength break. Never paint across the change of owner.
                if !now, strength == 0, let point = stroke.last?.p,
                   hypot(p.x-point.x,p.y-point.y) <= 3 { return }
                stroke = SpellStroke()
                journey?.resumable = false
            }
            if now { keepPressedSpell() }
            if now && !stroke.keptByPress {
                stroke = SpellStroke()
            } else if strength > 0 || broke {
                let wasLit=stroke.lit
                let stamp = ProcessInfo.processInfo.systemUptime
                stroke.push(p,at:stamp,broke:broke,evolving:mix.evolvingSpells && !nature,latched:heldSpell)
                if wasLit && !stroke.lit { journey = nil; endCircuits() }
                if nature && !stroke.lit && !broke {
                    circuit(p, step:0)
                    if (circuitLap?.count ?? 0) >= 2 && (!mix.flowingSpells || stroke.brisk(at:stamp)) { stroke.lit = true }
                }
            }
        }
        let continuedAtEdge = mix.evolvingSpells && stroke.lit && !nature && (!now || stroke.keptByPress)
        if freestyle && (broke || now) && stroke.grip == nil && !continuedAtEdge {
            scatter = Scatter()
            endCircuits()
            momentum = nil
            journey = nil
        }
        if now && !dragging { lit = false } // Taking hold earns its own burst.
        dragging = now
        if labID != nil {
            if broke || now || (pen == nil && strength > 0) { clearLab() }
            if !now, mix.movement > 0, broke || strength > 0 {
                labTip = p
            }
        }
        // The last gesture has gone from the screen, so its spell has too.
        if spell > 0, beads.isEmpty, runes.isEmpty { dispel() }
        guard strength > 0, !broke, let from = pen else {
            // A pause, a recentre or careful aiming lifts the brush. The paint stays.
            if broke, !heldSpell, stroke.grip == nil, let old = pen, let sky = journey,
               hypot(old.x-p.x,old.y-p.y) > max(90,max(sky.fit.xx,sky.fit.yy)*2) { journey = nil }
            energy = broke ? 0 : max(0, strength)
            pen = broke || strength > 0 ? p : nil
            way = .zero; since = 0; lit = false
            corner = .zero; turnBudget = 0
            track.removeAll(keepingCapacity: true); bearing = .zero
            if expanding { dispel() } else if broke { wind = 0 }
            return
        }
        let dx = p.x - from.x, dy = p.y - from.y, step = hypot(dx, dy)
        // V4 skips crumbs at speed, so frequent reports cannot spend the whole budget on one inch.
        // V6 skips a little more inside a spell, where laps lie over each other.
        let crumb: CGFloat = charged ? 3 + min(7, tempo / 26) : 3
        guard step >= (jet ? crumb + 2 * self.might : crumb) else { return }
        energy = strength
        let intensity = Self.gain(now ? mix.drag : mix.movement)
        let zeal = nature ? intensity * sqrt(Self.gain(mix.hud)) : intensity
        vigour = zeal
        let chord = CGVector(dx: dx / step, dy: dy / step), fresh = way == .zero
        let dot = fresh ? 1 : way.dx * chord.dx + way.dy * chord.dy
        if charged {
            tempo += step
            if stories {
                castTravel += step
                if freestyle && !now && zeal > 0 {
                    if !mix.modeCasting {
                        if mix.roaming { scatter.steer(p, step:step, allowRough:mix.expandedOrbit) }
                        else { scatter.add(p, step:step) }
                    }
                    if mix.loopCasting && !previewOnly {
                        if !mix.roaming { circuit(p, step: step) }
                        rememberVelocity(p, along: chord, step: step)
                    }
                }
                spill(at: from, along: chord, step: step, gain: zeal)
            }
            if !previewOnly && !needsEight {
                if expanding { orbit(from, p, step: step, zeal: zeal) }
                else { gather(p, zeal: zeal) }
            }
        }
        let might = self.might

        // Ethan: "if I move it around really fast, I see some gaps in the trails". Three things
        // made them. The speed dips at every bend, which switched the outer strands off and on:
        // now strength fades instead, and runs evenly from one report to the next. A sharp
        // reversal began again from a thin point: now the strands go round the corner. Late
        // reports squeezed their ages into one frame: see `date`. Only real strokes are joined.
        // A jump still arrives as `broke` and lifts the brush. — Claude Opus 5.6
        let raw: CGFloat = now ? 0.3 + 0.7 * strength : strength
        held = charged && !fresh ? max(raw, held * exp(-step / 260)) : raw
        // A spell only lends its strength to a moving hand. Aiming straight after one stays fine.
        let power: CGFloat = charged ? min(1, held + 0.7 * might * Self.ease(tempo / 0.12, 60, 360)) : raw
        let tail = charged && !fresh ? inked : power
        // Faint wiggles keep the old way. Wrapping each of those would only cost slices.
        let flows = charged && !fresh && inked > 0.12
        let hairpin = flows && dot < 0 && travel - bent > 20
        // Doubling back starts a new streak at the corner. Bending the old one would
        // fold it over itself. Any softer turn stays one curve.
        let begins = fresh || (dot < 0 && !hairpin)
        let old = begins || hairpin ? chord : way, incoming = fresh ? chord : way
        // Smooth the direction, especially over a slow pixel staircase.
        let keep = exp(-step / 21)
        // A chord lags behind the curve it cuts. Lean ahead on long ones, so quick loops are round.
        let lead: CGFloat = charged && dot > 0.3 ? 0.4 * Self.ease(step, 14, 40) : 0
        let nx: CGFloat = keep * old.dx + (1 - keep) * chord.dx + lead * (chord.dx - old.dx)
        let ny: CGFloat = keep * old.dy + (1 - keep) * chord.dy + lead * (chord.dy - old.dy)
        let long = max(0.001, hypot(nx, ny)), new = CGVector(dx: nx / long, dy: ny / long)
        let next: Mood = trail == .fire ? (touching && !charged ? .both : .fire) : (trail == .nature ? .vine : (now ? .surge : .cool))
        if begins && !flows { origin = travel }

        let starts = begins || next != mood || beads.isEmpty
        mood = next
        let hot = charged && trail == .fire
        func lasting(_ force: CGFloat) -> CGFloat {
            let wear: CGFloat = next == .cool ? 0.36 + 0.24 * force : 0.52 + 0.32 * force
            // Burn marks outlive the lava. A spell's loops stay long enough to lie over each other.
            let longer: CGFloat = hot ? 1.25 + 0.5 * might : 1 + 0.8 * might
            return wear * (0.7 + 0.3 * zeal) * longer * mix.persistence
        }
        let fibres = loom[next.rawValue]
        let decorate = labID != nil && !now
        let build = next == .cool ? electricBuild : 1
        // Ethan wants less blue over text when underlining. Delay only the
        // outer waves, keeping the fine trace, spells and full speed intact. — GPT-6.3 Astra
        let extra: CGFloat = mix.dragCue && next == .cool && might == 0 ? 0.02 : 0
        // V6 charges on circles as small as his fingertips. Strands made for broad loops would
        // cross the middle of those and fill it in, so they keep closer to the line there.
        let snug: CGFloat = jet && spell > 0 ? min(1, 0.25 + loop / 90) : 1
        func bead(_ at: CGPoint, _ normal: CGVector, _ s: CGFloat, _ force: CGFloat, start: Bool) {
            // Sample along the stroke once. Changes in refresh rate must never move old light.
            let stretch: CGFloat = mix.loopCasting && next == .cool ? 0.72 : 1
            let phase = (expanding ? s + texture : s) * stretch
            let tide: CGFloat = expanding ? Self.rough(phase / 134, 13) : 0
            let surge: CGFloat = expanding ? might * (1 + 0.23 * tide) : 0
            let grasp: CGFloat = now && recording ? (jet ? 1.15 : 1.35) : 1
            // Keep the centre thread fine. Charge opens the surrounding
            // waveform and throws light off it instead of fattening the pen.
            let airy = freestyle && !streaking
            let bulk: CGFloat = airy ? 1 : 1 + snug * 0.55 * might + snug * 2.25 * surge
            let width: CGFloat = sqrt(force * zeal) * grasp * bulk
            let base: CGFloat = next == .both || hot ? 0.42 : 0.2
            let opened: CGFloat = airy ? 1 + (woven ? 1.45 : 0.24) * surge : 1 + 0.35 * might + 1.25 * surge
            let spread: CGFloat = (base + (1 - base) * force) * opened * snug
            let beat = cos(phase * 0.021 + 0.85 * tide), high = max(0, beat)
            let swell = high * high * high * high * high * high
            let taper = Self.ease(s - origin, 0, 46), fan = min(1, (s - origin) / 70) * spread
            // Recording light swells where touch light rests, as the Wand's lamp does.
            let warm = 0.97 + 0.35 * beat, chill = 0.94 - 0.3 * beat
            // The river's bed wanders with no rhythm at all. An exhaust runs nearly straight.
            let stray: CGFloat = jet ? 0.3 : 1
            let bed: CGFloat = hot ? stray * (9 * Self.rough(s / 61, 1) + 3.5 * Self.rough(s / 22, 2)) : 0
            var side = Lanes(repeating: 0), girth = Lanes(repeating: 0)
            for (j, f) in fibres.enumerated() {
                // Keep a hairline on short adjustments, then let the
                // chosen design own the rest of the moving light.
                if decorate {
                    girth[0] = Double(0.70 * width)
                    break
                }
                let onset = f.from > 0 ? f.from + extra : f.from
                let joined = Self.ease(f.reach < 4 ? force : force * build, onset, onset + 0.24)
                if f.grit > 0 {
                    let own = s + CGFloat(j) * 311
                    let lump: CGFloat = 0.36 * Self.rough(own / 33, 5) + 0.24 * Self.rough(own / 13, 7)
                    var g: CGFloat = f.girth * max(0.26, 0.74 + f.grit * lump) * width * joined
                    // The gold seam inside the river comes and goes.
                    if !jet, j > 0, f.reach < 4 { g *= Self.ease(Self.rough(own / 41, 9), -0.6, -0.2) }
                    side[j] = Double(fan * (bed + f.reach * Self.rough(own / 24, 3)))
                    girth[j] = Double(g * (0.3 + 0.7 * taper))
                    continue
                }
                let angle = f.turn * phase + f.lean + 0.6 * sin(phase * 0.035 + f.turn * 90) + tide * (j.isMultiple(of: 2) ? 1 : -1)
                let main = f.reach < 4
                let depth: CGFloat = main ? (airy ? 1 : 1 + 0.45 * swell) : 0.7 + 0.3 * cos(angle) + 0.4 * swell
                var g: CGFloat = f.girth * depth * width * joined
                g *= j < 2 ? 0.3 + 0.7 * taper : taper
                if next == .both { g *= f.band > 3 ? warm : chill }
                side[j] = Double(fan * (f.reach + f.swell * swell) * sin(angle) * (main ? 1 : build))
                girth[j] = Double(g)
            }
            // Leave the centre on the stroke and peel the outer ribbons away as they cool.
            // Save the outward direction here so the next lap cannot tug an old trail along.
            var lift = CGVector.zero
            if surge > 0 {
                let x = at.x - eye.x, y = at.y - eye.y
                let throwing: CGFloat = jet ? min(110, loop * (0.2 + 0.14 * storm + 0.05 * fervor)) : min(210, 48 + 0.84 * loop)
                let rim = throwing * surge * (0.6 + 0.4 * surge), far = max(1, hypot(x, y))
                var k = rim / far, round = sense
                if woven {
                    // An eight runs through its own middle, where outwards flips over. Let the
                    // ribbons close up there, and trail whichever way this half is going round.
                    k *= Self.ease(footprint.radius(at), 0.05, 0.6)
                    round = (x * chord.dy - y * chord.dx) / far
                }
                lift = CGVector(dx: x * k, dy: y * k)
                if jet {
                    // The ribbons fall behind as they fly out, which bends them into the arms of a
                    // whirlwind. Fire falls behind less and leans upwards. — Claude Opus 5.6
                    let lag: CGFloat = round * (hot ? 0.2 : 0.6), rise: CGFloat = hot ? 0.3 * rim : 0
                    lift = CGVector(dx: (x + y * lag) * k, dy: (y - x * lag) * k - rise)
                }
            }
            slices += 1
            // A drag's strength starts at 0.3, so take that off before judging how brisk it is.
            let drive: CGFloat = now ? (force - 0.3) / 0.7 : force
            let heat = elemental && hot && force > 0.15 ? max(drive, Self.ease(tempo, 56, 210)) : drive
            let zest: CGFloat = jet && !decorate ? Self.ease(heat, 0.15, 0.6) * min(1, zeal) * (0.7 + 0.3 * Self.rough(s / 190, 41)) * build : 0
            beads.append(Bead(p: at, normal: normal, side: side, girth: girth, mood: next, start: start, travel: s, life: lasting(force),
                              spare: charged && slices % 2 == 0, lift: lift, zest: zest))
        }
        func lay(_ t: CGFloat, start: Bool) {
            // A Hermite curve between two real positions, with both directions already known.
            let t2 = t * t, t3 = t2 * t
            let a = (t3 - 2 * t2 + t) * step, b = 3 * t2 - 2 * t3, c = (t3 - t2) * step
            let x: CGFloat = from.x + dx * b + old.dx * a + new.dx * c, y: CGFloat = from.y + dy * b + old.dy * a + new.dy * c
            let normal = CGVector(dx: -(old.dy + (new.dy - old.dy) * t), dy: old.dx + (new.dx - old.dx) * t)
            bead(CGPoint(x: x, y: y), normal, travel + step * t, tail + (power - tail) * t, start: start)
        }
        // A long quick step needs fewer slices for each point travelled, and a full trail fewer still.
        let pitch: CGFloat = charged ? 11 + min(12, step * 0.13) + (beads.count > 90 ? 5 : 0) : 8 + 4 * strength
        // Broad laps in V6 space their slices out as the spell grows, which helps pay for the storm.
        let apart: CGFloat = jet ? pitch + 7 * might : pitch
        let count = min(48, max(1, Int(ceil(step / apart))))
        if starts {
            lay(0, start: true)
        } else if hairpin {
            // Swing the brush round on the spot. Each strand draws its own arc about the corner.
            let facing = atan2(way.dy, way.dx), swing = Self.veer(way, chord), parts = max(2, Int(ceil(abs(swing) / 0.5)))
            for i in 1...parts {
                let angle = facing + swing * CGFloat(i) / CGFloat(parts)
                bead(from, CGVector(dx: -sin(angle), dy: cos(angle)), travel, tail, start: false)
            }
            bent = travel
        }
        for i in 1...count { lay(CGFloat(i) / CGFloat(count), start: false) }
        inked = power

        // Each crest of the weave leaves a soft light where it was laid.
        let turns = CGFloat(0.021 / (2 * Double.pi)), crest = floor((travel + step) * turns)
        let lights = expanding ? travel + step >= crestAt : crest > floor(travel * turns)
        let peak = expanding ? crestAt : crest / turns
        if expanding && lights { crestAt = max(travel + step, crestAt) + between(218, 379) }
        if lights, power > 0.2, !decorate, glows.count < (charged ? 4 : 5) {
            let along = min(step, max(0, peak - travel))
            let shade = next == .vine ? 3 : (charged ? (hot ? 5 : 1) : pair(click: false).0)
            glows.append(Glow(p: CGPoint(x: from.x + chord.dx * along, y: from.y + chord.dy * along), from: 34 + 14 * power, to: 46 + 20 * power,
                              amount: min(1, 0.75 * power * zeal), band: shade, span: lasting(power) * 0.95,
                              breathes: might > 0.15))
        }
        travel += step; since += step; pen = p; way = new

        // Let pairs of leaves drift off the stem, with no electric sparks
        // during ordinary HUD travel. A precise adjustment stays a fine line.
        if decorate { return }
        if trail == .nature {
            if power > 0.16 && since >= 42 && motes.count < 24 {
                since = 0
                let angle = atan2(chord.dy, chord.dx)
                if kindleIvy {
                    fling(.ember, from, angle: Self.up + between(-0.68,0.68), speed: between(75,135) * power,
                          size: 1.7 * sqrt(power * zeal), span: 0.32, band: 5)
                }
                for side: CGFloat in [-1, 1] {
                    fling(.leaf, from, angle: angle + side * between(1.8, 2.7), speed: between(70, 145) * power,
                          size: between(2.1, 4.5) * sqrt(power * zeal), span: between(0.48, 0.76), band: 3)
                }
            }
            return
        }
        // Every bend of a tight loop would burst, and that strobes. Use the lap instead.
        let turned = dot < 0.76 && since > 52 && might < 0.15
        if cooldown <= 0, (turned && strength > 0.24) || (!lit && since > 46 && strength > 0.34) {
            // Ethan: "Sometimes I feel like it gets ahead". It was the sparks. In V4 a new stroke
            // throws them back the way it came, and a turn throws them on along the old way.
            let facing: CGFloat = atan2(incoming.dy, incoming.dx), away: CGFloat = charged && !turned ? 3.1416 : 0
            burst(from, power: min(1, power * (lit ? 0.9 : 0.75)) * build, zeal: zeal, heading: facing + away, click: false)
            cooldown = now ? 0.15 : 0.22; since = 0; lit = true
        } else if power > 0.16, random() < min(1, step / (charged ? 34 : 15)) * zeal {
            let side: CGFloat = random() < 0.5 ? -1 : 1, forward: CGFloat = atan2(chord.dy, chord.dx)
            let push: CGFloat = (0.45 + 0.55 * power) * (charged ? 0.8 : 1)
            let turn: CGFloat = charged ? between(1.7, 2.9) : between(0.5, 2)
            fling(.spark, from, angle: forward + side * turn, speed: between(90, 340) * push,
                  size: between(0.5, now ? 1.9 : 1.4), span: between(0.24, 0.56), band: tone())
        }
        if recording, random() < min(1, step / (charged ? 60 : 30)) * Self.gain(mix.recording) {
            fling(.ember, from, angle: Self.up + between(-1, 1), speed: between(30, 110),
                  size: between(0.7, 1.6), span: between(0.55, 1.05), band: random() < 0.6 ? 5 : 6)
        }
        // Dragging throws forks of power, and so does a spell once it is well under way.
        // In V6 the storm's own lightning leaves the trail instead, away from the pointer.
        let forks: CGFloat = (now ? 1 : 0) + (jet ? 0 : 0.9 * max(0, might - 0.25))
        if forks > 0 {
            charge += step * forks
            if charge > (charged ? 92 : 64) { charge = random() * 26; bolt(from, along: incoming, power: power) }
        }
        if !expanding, might > 0.08, random() < min(1, step / 60) * (0.3 + 0.7 * might) { stoke(p, might) }
    }

    // MARK: The spell

    /// The lap sets the size. Repeating it adds electricity or fire within that
    /// space. Use the axes of a closed loop so an oval fits even when tilted.
    /// Nothing here runs on the pointer path. Only fit plausible closures.
    fileprivate struct Footprint {
        var center = CGPoint.zero
        var axis = CGVector(dx: 1, dy: 0)
        var major: CGFloat = 0, minor: CGFloat = 0
        var strip = false

        func local(_ p: CGPoint) -> CGPoint {
            let x=p.x-center.x, y=p.y-center.y
            return CGPoint(x:(x * axis.dx + y * axis.dy) / major,
                           y:(y * axis.dx - x * axis.dy) / minor)
        }
        func point(_ u: CGFloat, _ v: CGFloat) -> CGPoint {
            CGPoint(x:center.x + u * major * axis.dx - v * minor * axis.dy,
                    y:center.y + u * major * axis.dy + v * minor * axis.dx)
        }
        func radius(_ p: CGPoint) -> CGFloat {
            let q=local(p)
            return hypot(q.x,q.y)
        }

        // A hand can travel a full radius during a lap. Remove just that
        // translation for the shape test. The light stays on the real path
        // and the next storm grows around the new centre. No cursor motion
        // is inferred. Only try this when both ends point the same way.
        static func drifting(_ marks: ArraySlice<(p: CGPoint, at: CGFloat)>, end: CGPoint,
                             length: CGFloat, direction: CGFloat) -> Footprint? {
            guard let first=marks.first, length>0 else {return nil}
            let dx=first.p.x-end.x,dy=first.p.y-end.y
            var shifted:[(p:CGPoint,at:CGFloat)]=[]
            shifted.reserveCapacity(marks.count)
            var prev=CGPoint.zero,area:CGFloat=0
            for mark in marks {
                let remaining=1-(mark.at-first.at)/length
                let q=CGPoint(x:mark.p.x-dx*remaining,y:mark.p.y-dy*remaining)
                let v=CGPoint(x:q.x-end.x,y:q.y-end.y)
                area+=prev.x*v.y-prev.y*v.x
                prev=v;shifted.append((q,mark.at))
            }
            guard area*direction>0 else {return nil}
            return measured(shifted[...],end:end,area2:area,roundness:0.66,rough:true)
        }

        static func measured(_ marks: ArraySlice<(p: CGPoint, at: CGFloat)>, end: CGPoint,
                             area2: CGFloat, roundness: CGFloat, rough: Bool) -> Footprint? {
            // Integrate the enclosed area, so lingering at one end of an
            // ellipse doesn't pull the centre over. Translate before summing
            // to keep small loops accurate on distant displays.
            var prev=CGPoint.zero, mx:CGFloat=0, my:CGFloat=0
            var xx:CGFloat=0, xy:CGFloat=0, yy:CGFloat=0
            for mark in marks {
                let x=mark.p.x-end.x, y=mark.p.y-end.y
                let cross=prev.x*y-x*prev.y
                mx += (prev.x+x)*cross; my += (prev.y+y)*cross
                xx += (prev.x*prev.x+prev.x*x+x*x)*cross
                yy += (prev.y*prev.y+prev.y*y+y*y)*cross
                xy += ((prev.x+x)*(prev.y+y)+prev.x*prev.y+x*y)*cross
                prev=CGPoint(x:x,y:y)
            }
            guard abs(area2)>1 else {return nil}
            mx /= 3*area2; my /= 3*area2
            xx = xx/(6*area2)-mx*mx; yy = yy/(6*area2)-my*my
            xy = xy/(12*area2)-mx*my
            let angle=atan2(2*xy,xx-yy)/2
            let delta=hypot(xx-yy,2*xy)
            let big=2*(xx+yy+delta), small=2*(xx+yy-delta)
            guard small>=16*16, small >= (rough ? 0.035 : 0.0625)*big, big.isFinite else {return nil}
            let fit=Footprint(center:CGPoint(x:end.x+mx,y:end.y+my),
                axis:CGVector(dx:cos(angle),dy:sin(angle)),major:sqrt(big),minor:sqrt(small))
            // Test roundness in this frame. This keeps squares and scribbles
            // out, without disqualifying a narrow deliberate ellipse.
            let finish=fit.local(end)
            var before=finish, length:CGFloat=0, straight:CGFloat=0, heading=CGPoint.zero
            var backtrack: CGFloat = 0
            for mark in marks {
                let v=fit.local(mark.p), rr=v.x*v.x+v.y*v.y
                if rough {
                    // Allow an uneven rim and brief backtracking, but a crossing or a
                    // second lobe must not count as another revolution.
                    guard rr > 0.09 && rr < 3.24 else {return nil}
                    let turn = before.x * v.y - before.y * v.x
                    backtrack += max(0, area2 > 0 ? -turn : turn)
                    guard backtrack < 1.45 else {return nil}
                } else if rr <= 0.32 || rr >= 1.96 {return nil}
                // At low sample rates a square can lose its corners and
                // pass the area test. Check for long straight sides too.
                let dx=v.x-before.x, dy=v.y-before.y, step=hypot(dx,dy)
                if step>0.001 {
                    if dx*heading.x+dy*heading.y<0.98*step {
                        heading=CGPoint(x:dx/step,y:dy/step)
                        straight=0
                    }
                    straight += step
                    guard straight < (rough ? 1.24 : 1.05) else {return nil}
                }
                length += step
                before=v
            }
            length += hypot(finish.x-before.x,finish.y-before.y)
            let area=abs(area2)/(fit.major*fit.minor)
            guard 2 * CGFloat.pi * area > roundness * length * length else {return nil}
            return fit
        }
    }
    private var footprint=Footprint()

    /// Ethan's "line spell" builds only on fast repeated passes over the
    /// same strip. The two most recent ends set its length and direction.
    /// A turn is earned by net travel away from an extreme, so small wobbles
    /// at either end do not count twice. — GPT-6.3 Astra
    private struct Sweep {
        var start: CGPoint
        var tip: CGPoint
        var vertical: Bool
        var passes = 0, steps = 1
        var previousCenter: CGPoint?
        var elapsed: CGFloat = 0

        var ready: Bool { passes >= 4 }

        init(_ p: CGPoint, _ q: CGPoint) {
            start = p; tip = q
            vertical = abs(q.y - p.y) > abs(q.x - p.x)
        }

        var shortLegs = 0
        mutating func turn(at p: CGPoint, forgiving: Bool = false) -> Footprint? {
            let x = tip.x - start.x, y = tip.y - start.y
            let u = p.x - start.x, v = p.y - start.y
            let along = vertical ? y : x, next = vertical ? v : u
            let span = abs(along), across = abs(vertical ? u : v)
            let playing = forgiving && ready
            if across > 12 + (playing ? 0.22 : 0.145) * max(span, abs(next)) || elapsed > 0.46 {
                self = Sweep(tip, p)
                return nil
            }
            if span < 1 || (next - along) * along > 0 {
                tip = p; steps += 1
                return nil
            }
            guard abs(next - along) >= min(40, 14 + 0.06 * span) else { return nil }
            guard steps >= 2, span >= 100, span >= 720 * elapsed else {
                // One shortened round trip during an established sweep used to
                // erase all four passes. Keep the last good strip in place,
                // without awarding it another burst for the short leg.
                if playing && shortLegs < 2 && span >= 40 && span >= 370 * elapsed {
                    start = tip; tip = p; elapsed = 0; steps = 1; shortLegs += 1
                    return nil
                }
                self = Sweep(tip, p)
                return nil
            }
            shortLegs = 0
            let length = hypot(x, y), center = WandPaintedLight.middle(start, tip)
            if let previousCenter {
                // A zigzag that travels across the page leaves a succession of
                // parallel strokes. A line spell keeps retracing the same one.
                let drift = vertical ? center.x - previousCenter.x : center.y - previousCenter.y
                if abs(drift) > max(12, (playing ? 0.16 : 0.095) * span) { passes = 0 }
            }
            previousCenter = center
            // Keep the two ends in the same order when the hand changes
            // direction, so pulses already travelling along the strip continue.
            let scale: CGFloat = along < 0 ? -1 / length : 1 / length
            let strip = Footprint(center: center,
                axis: CGVector(dx: x * scale, dy: y * scale),
                major: length * 0.5, minor: min(74, 14 + length * 0.065), strip: true)
            passes = min(passes + 1, 30)
            start = tip; tip = p; elapsed = 0; steps = 1
            return ready ? strip : nil
        }
    }
    /// V14–16 open a world from sustained scrambling. Later versions
    /// keep that energy in the trail and reserve worlds for repeated loops.
    /// Use the same accepted trail samples and frame clock, not a second tap.
    private struct Scatter {
        struct Bend {
            let time: CGFloat, point: CGPoint, direction: CGVector, turn: CGFloat, reversed: Bool
            var path: CGFloat = 0
        }
        var bends: [Bend] = []
        var time: CGFloat = 0, last: CGFloat = -1, duration: CGFloat = 0, sinceTurn: CGFloat = 0
        var previous: CGVector = .zero
        var anchor: CGPoint?
        var area = CGRect.null
        var eightTime: CGFloat = 0
        static let onset: CGFloat = 3.35
        // Ethan can write slowly in the air. Count turns by distance
        // travelled, not packet count or speed. Once lit, even a changing
        // circle can carry a spell. Only a sustained change of direction
        // on several axes can light it in the first place.
        var lit = false
        var steering: CGFloat = 0
        var focus: CGPoint?
        var dragRadius: CGFloat = 95
        var distance: CGFloat = 0
        var arc: [CGPoint] = []
        // A ragged outline may have many local kinks while still turning
        // one way around its subject. Measure that sweep in desktop points.
        func pointingOut() -> Bool {
            guard arc.count > 5 else { return false }
            var box = CGRect.null
            for p in arc { box = box.union(CGRect(origin:p,size:.zero)) }
            let x=box.midX,y=box.midY
            var advance: CGFloat=0, travel: CGFloat=0
            var last = CGVector.zero
            for p in arc {
                let d = CGVector(dx:p.x-x,dy:p.y-y)
                if last != .zero {
                    let cross = d.dy*last.dx - d.dx*last.dy
                    let dot = d.dx*last.dx + d.dy*last.dy
                    let step = atan2(cross,dot)
                    advance += step; travel += abs(step)
                }
                last=d
            }
            return abs(advance)>2.8 && abs(advance)>0.77*travel
        }

        // Ethan can circle several subjects, switching from clockwise to
        // counterclockwise between them. Don't add these turns together. A
        // local circuit closes after going around its own centre, whatever
        // the bounding box of the whole presentation looks like.
        enum Outline { case none, approaching, complete }
        var outline = Outline.none

        func subjectOutline(_ tip: CGPoint, allowRough: Bool) -> Outline {
            guard arc.count >= 10 else { return .none }
            var result = Outline.none
            var lowX=tip.x, highX=tip.x, lowY=tip.y, highY=tip.y
            var length: CGFloat = 0, next = tip, longest: CGFloat = 0
            circuit: for start in stride(from:arc.count-2, through:0, by:-1) {
                let p = arc[start]
                let chord = hypot(p.x-next.x,p.y-next.y)
                length += chord; longest = max(longest,chord); next = p
                lowX = min(lowX,p.x); highX = max(highX,p.x)
                lowY = min(lowY,p.y); highY = max(highY,p.y)
                let span = max(highX-lowX,highY-lowY)
                guard arc.count-start >= 10, span > 49, longest < 0.36*span,
                      length > 2*span, length < (allowRough ? 4.55 : 4.4)*span else { continue }
                var close = hypot(p.x-tip.x,p.y-tip.y) < 0.32*span
                guard close || allowRough else { continue }
                let x = (lowX+highX)/2, y = (lowY+highY)/2
                var advance: CGFloat = 0, travel: CGFloat = 0
                var ax = p.x-x, ay = p.y-y
                let rx = (highX-lowX)/2, ry = (highY-lowY)/2
                guard rx>15, ry>15 else { continue }
                for point in arc[(start+1)...] {
                    let bx = point.x-x, by = point.y-y
                    let radial = hypot(bx/rx,by/ry)
                    guard radial >= 0.56, radial <= 1.31 else { continue circuit }
                    close = close && radial >= 0.78 && radial <= 1.21
                    guard close || allowRough else { continue circuit }
                    let step = atan2(ax*by-ay*bx,ax*bx+ay*by)
                    advance += step; travel += abs(step)
                    ax=bx; ay=by
                }
                guard abs(advance) > 0.90*travel, abs(advance) > 5 else { continue }
                // After a quick hook, a rough loop can finish charging before
                // its ends meet. Keep that subject readable. A loose arc alone
                // mustn't erase the charge of an irregular, unfinished cast.
                if close || abs(advance) > 7.05 { return .complete }
                result = .approaching
            }
            return result
        }
        var lastCorner = -CGFloat.infinity

        mutating func steer(_ p: CGPoint, step: CGFloat, allowRough: Bool) {
            guard step <= 380 else { self = Self(); return }
            last = time
            distance += step
            let q = focus ?? p
            let u = 1-exp(-step/178)
            focus = CGPoint(x:q.x + (p.x-q.x)*u, y:q.y + (p.y-q.y)*u)
            dragRadius += (min(325,max(44,hypot(p.x-q.x,p.y-q.y)))-dragRadius)*u*0.42
            guard let a = anchor else { anchor = p; arc.append(p); return }
            let x = p.x-a.x, y = p.y-a.y, r = hypot(x,y)
            guard r >= 16 else { return }
            anchor = p
            if !lit {
                arc.append(p)
                if arc.count>72 { arc.removeFirst() }
                outline = subjectOutline(p, allowRough: allowRough)
                if outline == .complete {
                    outline = .none
                    bends.removeAll(keepingCapacity:true)
                    duration=0; steering=0; lastCorner = -.infinity
                    arc.removeAll(keepingCapacity:true)
                    arc.append(p)
                    previous = .zero
                    return
                }
            }
            let next = CGVector(dx:x/r,dy:y/r)
            defer { previous = next }
            guard previous != .zero else { return }
            let dot = previous.dx*next.dx + previous.dy*next.dy
            let cross = previous.dx*next.dy - previous.dy*next.dx
            steering += atan2(cross,dot)
            if abs(steering) > 0.66, time-sinceTurn > 0.049 {
                sinceTurn = time
                bends.append(Bend(time:time,point:a,direction:next,turn:steering,reversed:dot < -0.55,path:distance))
                if bends.count > 30 { bends.removeFirst() }
                steering = 0
            }
        }

        mutating func roam(_ dt: CGFloat, moving: Bool, woven: Bool, line: Bool) {
            time += dt
            guard dt <= 0.32, time-last < 0.32 else { self = Self(); return }
            if woven && moving { eightTime += dt } else if !woven { eightTime = 0 }
            guard let c = focus else { return }
            area = CGRect(x:c.x-dragRadius,y:c.y-dragRadius,width:2*dragRadius,height:2*dragRadius)
            // Slow writing covers the same path over more seconds. Keep
            // at most 30 turns, never across a pause, lift or ownership change.
            while let oldest = bends.first, time-oldest.time > 4.55,
                  distance-oldest.path > 800 || time-oldest.time > 21 {
                bends.removeFirst()
            }
            guard moving else { idle = min(0.08,idle+dt); return }
            defer { idle = 0 }
            if lit { duration = min(3600,duration+dt); return }
            var turn: CGFloat = 0, total: CGFloat = 0, xx: CGFloat = 0, xy: CGFloat = 0
            var rect = CGRect.null
            var flips = 0, back = 0, sign: CGFloat = 0
            for b in bends {
                let d = b.direction
                xx += d.dx*d.dx-d.dy*d.dy; xy += 2*d.dx*d.dy
                rect = rect.union(CGRect(origin:b.point,size:.zero))
                turn += b.turn; total += abs(b.turn)
                if sign*b.turn < 0 { flips += 1 }
                sign = b.turn
                if b.reversed { back += 1 }
            }
            let manyAxes = hypot(xx,xy) < 0.88*CGFloat(bends.count)
            let mixed = (flips >= 2 && abs(turn) < 0.73*total) || back >= 4 ||
                (back >= 2 && flips >= 1 && total > 8)
            let recent = time-sinceTurn <= 0.85 ||
                (time-sinceTurn < 3.4 && distance-(bends.last?.path ?? 0) < 140)
            if !woven && !line && mixed && manyAxes && recent && total > 5.5 && bends.count >= 5 &&
                min(rect.width,rect.height) > 37 && (back >= 3 || !pointingOut()) {
                lastCorner = time
            }
            guard !line && !woven && time-lastCorner < 0.35 else {
                duration = max(0,duration-dt)
                return
            }
            // Frame intervals with no actual movement never pay for a chapter.
            duration += min(0.09,dt+idle)
            if duration >= 1.35 && distance > 280 {
                if outline == .approaching { duration = 1.35 }
                else { lit = true }
            }
        }
        var idle: CGFloat = 0


        mutating func add(_ p: CGPoint, step: CGFloat) {
            guard step <= 420 else { self = Self(); return }
            last = time
            guard let a = anchor else { anchor = p; return }
            let dx = p.x-a.x, dy = p.y-a.y, distance = hypot(dx,dy)
            guard distance >= 18 else { return }
            let unit = CGVector(dx: dx/distance, dy: dy/distance)
            defer { previous = unit; anchor = p }
            guard previous != .zero else { return }
            let dot = unit.dx*previous.dx + unit.dy*previous.dy
            // Only count new corners. Curvature in a fast circle has one
            // handedness, and repeated left-right sweeps have only one axis.
            if dot < 0.54, time - sinceTurn >= 0.042 {
                sinceTurn = time
                let cross = previous.dx*unit.dy - previous.dy*unit.dx
                bends.append(Bend(time: time, point: a, direction: unit, turn: cross, reversed: dot < -0.48))
                if bends.count > 24 { bends.removeFirst() }
            }
        }

        mutating func advance(_ dt: CGFloat, woven: Bool, line: Bool, moving: Bool, carry: Bool = false) {
            time += dt
            guard dt <= 0.12, time-last < 0.23 else { self = Self(); return }
            if woven || line {
                eightTime = woven && moving ? min(3600, eightTime+dt) : (woven ? eightTime : 0)
                // A broad angular scribble can cross itself for a single
                // apparent eight. Stop showing the scene immediately but let
                // the accumulated energy drain instead of losing it at once.
                duration = line && !carry ? 0 : max(0,duration-dt*0.5)
                if duration == 0 { bends.removeAll(keepingCapacity:true) }
                return
            }
            eightTime = 0
            while let start = bends.first, time-start.time > 1.2 { bends.removeFirst() }
            var x: CGFloat = 0, y: CGFloat = 0, left = 0, right = 0, back = 0
            var rect = CGRect.null
            for bend in bends {
                let u = bend.direction
                x += u.dx*u.dx-u.dy*u.dy; y += 2*u.dx*u.dy
                if bend.turn > 0.12 { left += 1 }
                if bend.turn < -0.12 { right += 1 }
                if bend.reversed { back += 1 }
                rect = rect.union(CGRect(origin:bend.point, size:.zero))
            }
            // A fast zigzag may keep turning the same way. Several
            // reversals across distinct axes also count, unlike a circle.
            let active = bends.count >= 4 && ((left > 0 && right > 0) || back >= 3) &&
                hypot(x,y) < CGFloat(bends.count)*0.84 && min(rect.width,rect.height) > 46
            if active, time - sinceTurn < 0.39, moving {
                area = rect
                duration = min(3600, duration + dt)
            } else if !active || time - sinceTurn > 0.39 {
                duration = max(0, duration - dt * 1.3)
            }
        }
    }
    var previewOnly = false
    // Ethan casts in the air at very different scales. Keep the gesture on
    // the painting lane, independent of how many beads survive the brush.
    // No input is held back, added to the trail or sent to the screenshot tool.
    private struct SpellStroke {
        struct Mark { let p: CGPoint, t: Double; var start = false }
        var marks: [Mark] = []
        var fit: Footprint?
        var last: Mark?
        // Ethan sometimes loses thumb contact while shaking. This belongs
        // only to the paint. A lift still ends the real input immediately.
        struct Grip {
            let lift: Double
            // Only a running spell gets a longer, bounded chance to resume.
            // New contacts can't string guesses together indefinitely.
            var interrupted: Double?
            var first: Double?
            var segment: CGVector?
            var travel: CGFloat = 0
            var bend: CGFloat = 0
            func expired(_ t: Double) -> Bool {
                if let interrupted {
                    if t-interrupted > 1.0 { return true }
                    if let first { return t-first > 0.26 }
                    return t-lift > 0.50
                }
                if let first { return t-first > 0.18 }
                return t-lift > 0.36
            }
        }
        var grip: Grip?
        // Remember a crossing for this cast. Grip and mode boundaries
        // already belong to this stroke. They never belong to a screen.
        var infinity = false
        var keptByPress = false
        var fresh = 0.0, active = 0.0
        var lit = false
        var checked = -Double.infinity
        var chord: CGFloat = 4
        var sampled = false
        var direction: CGFloat = 1

        mutating func interrupt(at t: Double, sustaining: Bool) {
            if let hold = grip {
                // Ethan sometimes loses contact twice in one shake. A short
                // moving fragment may buy one more grip, never any charge.
                if let start = hold.interrupted, !hold.expired(t), hold.travel >= 9 {
                    grip = Grip(lift:t, interrupted:start)
                } else {
                    grip = Grip(lift:hold.lift, interrupted:hold.interrupted)
                }
                return
            }
            let live = sustaining && lit
            guard let last, t-last.t <= (live ? 0.32 : 0.12), active >= 0.18 else { self = Self(); return }
            grip = Grip(lift:t, interrupted:live ? t : nil)
            fresh = 0; sampled = false
        }

        // Require new turning motion. Resting a thumb or pointing along
        // one line must not restart a chapter. Never interpolate the gap.
        mutating func regrip(_ p: CGPoint, at t: Double, broke: Bool) {
            guard var hold = grip, let prior = last else { return }
            let dx=p.x-prior.p.x, dy=p.y-prior.p.y, d=hypot(dx,dy)
            let anchor = hold.first == nil
            let radius = min(hold.interrupted == nil ? 185 : 380,max(36,1.6*(fit?.major ?? 0)))
            guard !hold.expired(t), t >= prior.t, d <= radius, anchor || !broke else {
                self = Self()
                push(p,at:t,broke:true)
                return
            }
            if anchor {
                hold.first=t
            } else {
                guard t-prior.t >= 0.012, d >= min(7,chord) else { return }
                let segment = CGVector(dx:dx/d,dy:dy/d)
                if let old = hold.segment {
                    hold.bend += abs(atan2(old.dx*segment.dy-old.dy*segment.dx,
                                            old.dx*segment.dx+old.dy*segment.dy))
                }
                hold.segment=segment
                hold.travel+=d
            }
            let mark = Mark(p:p,t:t,start:anchor)
            if marks.count >= 144 { marks.removeFirst() }
            marks.append(mark); last=mark
            if hold.travel >= min(26,max(9,radius*0.12)), hold.bend >= 0.46 {
                grip = nil
                sampled = true
            } else { grip = hold }
        }

        mutating func push(_ p: CGPoint, at t: Double, broke: Bool, evolving: Bool = false, latched: Bool = false) {
            if grip != nil { regrip(p,at:t,broke:broke); return }
            if p == last?.p && !broke { return }
            defer { last = Mark(p:p,t:t) }
            guard let prior = last else { marks.append(Mark(p:p,t:t)); return }
            let dt = t - prior.t
            let step = hypot(p.x-prior.p.x,p.y-prior.p.y)
            // Ignore a small pause at a display edge. Skipping back
            // across a gap or pointing from target to target earns nothing.
            let quiet = t - (marks.last?.t ?? t)
            let clipped = (p.x == prior.p.x || p.y == prior.p.y) && step < 55
            let leap = step > 125 && step > max(1,fit?.major ?? 100)*1.65
            // The delivery lane already marked discontinuities. A fast,
            // continuous cross-screen stroke can exceed 380 points.
            let continuing = evolving && lit && !broke
            if latched && (broke || dt > 0.25 || step > 850) {
                // Re-anchor without inventing a stroke across screens or a pause.
                marks.removeAll(keepingCapacity:true)
                marks.append(Mark(p:p,t:t))
                checked=t
                return
            }
            // A brief dwell can lift the painted brush at either end
            // of a slow eight. Re-anchor the same end with no travel
            // credit. A thumb lift takes the separate grip path above.
            if evolving && (broke || dt > 0.25) && dt >= 0.14 && dt <= 0.50 && step <= (lit ? 55 : 16) {
                if marks.count >= 144 { marks.removeFirst() }
                marks.append(Mark(p:p,t:t,start:lit))
                checked=t
                return
            }
            if dt < 0 || (dt > 0.25 && !((clipped || continuing) && dt < 0.32)) || step > (continuing ? 850 : 380) ||
                (quiet > (evolving ? 0.50 : 0.25) && dt < 0.1 && !continuing) || (leap && !lit && marks.count >= 16) ||
                (broke && (dt < 0.14 || step > 55)) {
                self = Self()
                marks.append(Mark(p:p,t:t))
                return
            }
            if broke {
                fresh = 0; lit = false
                // Start a separate fragment. Never invent a turn or a
                // connecting line across the gap.
                if marks.count >= 144 { marks.removeFirst() }
                marks.append(Mark(p:p,t:t,start:true))
                checked = t
                return
            }
            sampled = true
            if let a = marks.last {
                let span = t-a.t
                if span < 0.012 || hypot(p.x-a.p.x,p.y-a.p.y) < chord { return }
                let credit = min(0.085,span)
                fresh += credit; active = min(3600,active+credit)
            }
            if marks.count >= 144 { marks.removeFirst() }
            marks.append(Mark(p:p,t:t))
        }

        // Ethan traces text while reading. Only a brisk gesture starts a
        // spell. Count time moving, never distance from a fast jolt. Use
        // the same spaced marks as the recogniser in screen points, so
        // display scale, sensor rate and the frame rate don't set the pace.
        func brisk(at now: Double) -> Bool {
            guard var end = marks.last, now-end.t <= 0.10 else { return false }
            var moving = 0.0, recent = 0.0
            for a in marks.dropLast().reversed() {
                if end.start || end.t <= now-0.46 { break }
                let dt = end.t-a.t
                if dt > 0, dt <= 0.125, hypot(end.p.x-a.p.x,end.p.y-a.p.y) >= 240*dt {
                    moving += min(0.075, end.t - max(a.t, now-0.46))
                    recent += max(0, end.t - max(a.t, now-0.17))
                    if moving >= 0.24 && recent >= 0.065 { return true }
                }
                end = a
            }
            return false
        }

        // Use the long and short directions of the actual stroke, including
        // its tilt. Extrema keep an oval's diameter independent of hand speed.
        mutating func measure(_ now: Double, lap: WandRoughLoops.Lap?, green: Bool, evolving: Bool, electric: Bool, requiresEight: Bool = false, needsPace: Bool = false) {
            guard now-checked >= 0.038, marks.count >= 5 else { return }
            checked = now
            let extent = lap.map { min(2.35,max(0.34,$0.end-$0.start)) } ?? 1.28
            while let head = marks.first, now-head.t > 5.8 { marks.removeFirst() }
            let path = marks.drop(while: { now-$0.t > extent })
            guard path.count >= 4 else { return }
            var x: CGFloat=0, y: CGFloat=0
            for m in path { x+=m.p.x; y+=m.p.y }
            x/=CGFloat(path.count); y/=CGFloat(path.count)
            var xx: CGFloat=0, xy: CGFloat=0
            for m in path {
                let u=m.p.x-x, v=m.p.y-y
                xx+=u*u-v*v; xy+=2*u*v
            }
            let a=atan2(xy,xx)*0.5, c=cos(a), s=sin(a)
            var loX=CGFloat.infinity, loY=loX, hiX = -loX, hiY = -loY
            for m in path {
                let u=m.p.x-x, v=m.p.y-y
                let along=u*c+v*s, across=v*c-u*s
                loX=min(loX,along); hiX=max(hiX,along)
                loY=min(loY,across); hiY=max(hiY,across)
            }
            let w=hiX-loX, h=hiY-loY, dx=(hiX+loX)*0.5, dy=(hiY+loY)*0.5
            let shape=Footprint(center:CGPoint(x:x+dx*c-dy*s,y:y+dx*s+dy*c),
                axis:CGVector(dx:c,dy:s),major:max(4,w/2),minor:max(4,h/2))
            fit=shape
            chord = min(24,max(3.5,min(w/14,h/7)))
            // This is an entry condition only. A live spell keeps its story
            // through a slow movement, click, drag or stationary hold.
            if needsPace && !lit && !brisk(at:now) { return }
            if evolving && (electric || requiresEight) && !infinity && active >= 0.44 && figureEight(recording: requiresEight) {
                infinity = true
            }
            if requiresEight {
                lit = infinity
                return
            }
            guard !lit, !green, active >= 1.35, fresh >= 0.18 else { return }
            // Even a flat eight has two sides. Its evidence comes from
            // the crossing, before the ordinary freehand breadth check.
            if infinity { lit = true; return }
            guard w >= 23, h >= max(12,w*0.065), marks.count >= 10 else { return }
            // Ethan retraces a line of text to guide his eyes. Check
            // breadth along the stroke's own axes, so an incline, a small
            // hook on either end or a slow drift down the page is harmless.
            // This only guards entry. Reading never erases a live chapter.
            if evolving && abs(s) < 0.72 {
                if h < max(18, w*0.17) { return }
                // The line can advance a row at each end. Count travel
                // along it in both directions, rather than just its bounds.
                var across: CGFloat = 0, along: CGFloat = 0
                for (m,n) in zip(path,path.dropFirst()) where !n.start {
                    let dx=n.p.x-m.p.x, dy=n.p.y-m.p.y
                    across += abs(dx*s-dy*c)
                    along += abs(dx*c+dy*s)
                }
                if across < 0.31*along { return }
            }
            // Earlier readings should not fight a fresh shake or mix
            // highlight circles on two different words into one spell.
            if freehand(shape, from:evolving ? path.startIndex : 0, evolving:evolving) { lit = true }
        }

        // A steady sweep, an oval and a figure eight are useful on their
        // own. Look for several real bends on both sides, on a path that
        // doesn't simply follow a rim or retrace the same two lobes.
        // Follow a trip from one end of the eight to the other and back.
        // On a true eight the two pieces swap sides. They coincide on a
        // retraced underline and stay on the same side around a subject.
        // All distances are relative to the drawn axis, even on a tilt.
        private func hasWings(_ left: Int, _ middle: Int, _ right: Int, recording: Bool) -> Bool {
            guard middle-left >= 4, right-middle >= 4 else { return false }
            let a=marks[left], b=marks[middle], end=marks[right]
            let span = end.t-a.t
            guard span > 0 else { return false }
            let dx=end.p.x-a.p.x, dy=end.p.y-a.p.y
            let offset=hypot(dx,dy)
            let turn=(b.t-a.t)/span
            let x=b.p.x-a.p.x-dx*turn, y=b.p.y-a.p.y-dy*turn
            let width=hypot(x,y)
            guard width >= 30, offset <= width*0.56 else { return false }
            let u=x/width, v=y/width

            // Walk each leg from the same end. Only five cross sections
            // are needed. Allow hooks and stumbles, not another full pass.
            func leg(_ start:Int, _ step:Int) -> [CGFloat]? {
                var depth=[CGFloat]()
                depth.reserveCapacity(5)
                var last:CGFloat=0, height:CGFloat=0, travel:CGFloat=0
                for i in stride(from:start+step, through:middle, by:step) {
                    let m=marks[i], t=(m.t-a.t)/span
                    let sx=m.p.x-a.p.x-dx*t, sy=m.p.y-a.p.y-dy*t
                    let along=sx*u+sy*v, across=sy*u-sx*v
                    // A jump to a neighbouring word cannot supply a missing
                    // side of the figure. Require a sampled journey across.
                    if hypot(along-last, across-height) > width*0.40 { return nil }
                    while depth.count < Self.cuts.count {
                        let cut=width*Self.cuts[depth.count]
                        guard along >= cut else { break }
                        depth.append(height+(across-height)*(cut-last)/(along-last))
                    }
                    travel += abs(along-last)
                    last=along; height=across
                }
                return depth.count == 5 && travel < width*1.62 ? depth : nil
            }
            guard let out=leg(left,1), let back=leg(right,-1) else { return false }
            let l=out[0]-back[0], l2=out[1]-back[1], r=out[4]-back[4], r2=out[3]-back[3]
            if recording {
                // The smaller lobe of a very unequal but closed eight
                // can fit between an end and the second cut. Both arms
                // must turn back across the axis and pass each other.
                if offset < width*0.20, out[2]*back[2] < 0, l*r < 0, out[0]*back[0] < 0, out[4]*back[4] < 0,
                   min(abs(l),abs(r)) > max(12,0.05*width),
                   max(abs(l),abs(r)) > min(abs(l),abs(r))*2.5,
                   (l*l2>0 && l2*(out[2]-back[2])>0 && r2*r<0) ||
                   (r*r2>0 && r2*(out[2]-back[2])>0 && l2*l<0) { return true }
                // A scribble can double back over one branch while both
                // pieces are still on the same side of the long axis. The
                // two lobes of the starting gesture both need room to turn.
                let smaller=min(abs(l)+abs(l2), abs(r)+abs(r2))
                let larger=max(abs(l)+abs(l2), abs(r)+abs(r2))
                guard smaller > 0.16*larger,
                      (out[0]+out[1])*(back[0]+back[1]) < 0,
                      (out[3]+out[4])*(back[3]+back[4]) < 0,
                      min(abs(out[0]+out[1]),abs(out[3]+out[4]),abs(back[0]+back[1]),abs(back[3]+back[4])) > 0.16*smaller,
                      min(abs(l),abs(r)) > abs(out[2]-back[2])*0.60 else { return false }
            }
            let minimum=max(11,width*0.026)
            return l*r < 0 && l*l2 > 0 && r*r2 > 0 &&
                min(abs(l),abs(l2),abs(r),abs(r2)) > minimum &&
                abs(out[2]-back[2]) < max(abs(l),abs(l2),abs(r),abs(r2))*0.93
        }
        private static let cuts: [CGFloat] = [0.15,0.28,0.5,0.72,0.85]
        // An eight can start at the crossing. If the tip has returned
        // there, test the same two passes from one end without waiting
        // for an extra quarter turn. Join only nearby samples.
        private func closedEight(since seam: Int, from a: Int, to b: Int, span: CGFloat) -> Bool {
            let end=marks.count-1
            guard a-seam >= 2, b-a >= 4, end-b >= 2 else { return false }
            func distance(_ i:Int, _ j:Int) -> CGFloat {
                hypot(marks[i].p.x-marks[j].p.x, marks[i].p.y-marks[j].p.y)
            }
            let width=distance(a,b)
            guard width >= 0.72*span, distance(b,end) >= 0.22*width else { return false }
            guard distance(seam,end) <= width*0.17, distance(seam,a) >= 0.22*width else { return false }
            let before=marks[end-2].p, after=marks[seam+2].p
            let x=marks[end].p.x-before.x, y=marks[end].p.y-before.y
            let u=after.x-marks[seam].p.x, v=after.y-marks[seam].p.y
            guard x*u+y*v > 0.54*hypot(x,y)*hypot(u,v) else { return false }
            var loop=Self()
            loop.marks=Array(marks[a...end])
            let duration=marks[end].t-marks[seam].t
            for m in marks[(seam+1)...a] {
                loop.marks.append(Mark(p:m.p,t:m.t+duration))
            }
            return loop.hasWings(0, b-a, loop.marks.count-1,recording:true)
        }

        private func figureEight(recording: Bool) -> Bool {
            let start=marks.lastIndex(where: { $0.start }) ?? 0
            guard marks.count-start >= 9 else { return false }
            // The two ends need not match exactly, nor be symmetrical.
            // Use principal axes over a whole pass, independent of the
            // shorter window used to place the artwork.
            var xx:CGFloat=0, xy:CGFloat=0, cx:CGFloat=0, cy:CGFloat=0
            for i in start..<marks.count {
                let p=marks[i].p, x=p.x-cx, y=p.y-cy
                cx+=x/CGFloat(i-start+1); cy+=y/CGFloat(i-start+1)
                xx+=x*(p.x-cx)-y*(p.y-cy); xy+=2*x*(p.y-cy)
            }
            let a=atan2(xy,xx)*0.5, u=cos(a), v=sin(a)
            func along(_ i:Int) -> CGFloat { marks[i].p.x*u + marks[i].p.y*v }
            var maxP=along(start), minP=maxP
            for i in start+1..<marks.count {
                let d=along(i); maxP=max(maxP,d); minP=min(minP,d)
            }
            guard maxP-minP >= 30 else { return false }
            let threshold=0.28*(maxP-minP)
            var high=start, low=start, sense=0, first=start, second=start
            for i in start+1..<marks.count {
                let value=along(i)
                if value > along(high) { high=i }
                if value < along(low) { low=i }
                if sense != 1 && value-along(low) >= threshold {
                    sense=1; high=i; first=second; second=low
                } else if sense != -1 && along(high)-value >= threshold {
                    sense = -1; low=i; first=second; second=high
                }
            }
            let last=sense==1 ? high : low
            if recording && (closedEight(since:start,from:second,to:last,span:maxP-minP) ||
                             closedEight(since:start,from:first,to:second,span:maxP-minP)) {return true}
            guard last > second, marks.last!.t-marks[last].t < 0.36 else { return false }
            guard second > first, last > second else { return false }
            // At a screen edge the entire end of a lobe can be flat.
            // Take its middle sample instead of one arbitrary corner.
            let tolerance = min(14,(maxP-minP)*0.06)
            func centered(_ index:Int) -> Int {
                let target=along(index)
                var a=index, b=index
                while a>start && abs(along(a-1)-target)<tolerance { a-=1 }
                while b+1<marks.count && abs(along(b+1)-target)<tolerance { b+=1 }
                return (a+b)/2
            }
            return hasWings(first, second, last, recording:recording) ||
                hasWings(centered(first),centered(second),centered(last),recording:recording)
        }

        private mutating func freehand(_ shape: Footprint, from start: Int, evolving: Bool) -> Bool {
            var chord = CGVector.zero, bend: CGFloat = 0, total: CGFloat = 0
            var net: CGFloat = 0, angle: CGFloat = 0, sweep: CGFloat = 0
            var width: CGFloat = 0, length: CGFloat = 0, prior: CGFloat = 0
            var netX: CGFloat = 0, netY: CGFloat = 0
            var changes = 0, corners = 0, crossings = 0
            var p=marks[start].p
            let minimum=min(30,max(4,shape.major*0.09))
            var rim=shape.local(p)
            var middle = false
            for mark in marks.dropFirst(start+1) {
                let q=mark.p, x=q.x-p.x, y=q.y-p.y, d=hypot(x,y)
                if mark.start {
                    chord = .zero; bend=0; prior=0
                    p=q; rim=shape.local(q); continue
                }
                guard d >= minimum else { continue }
                width+=abs(y*shape.axis.dx-x*shape.axis.dy); length+=d
                netX+=x; netY+=y
                let v=shape.local(q)
                if evolving {
                    if d > max(40,shape.major*0.70) { return false }
                    if v.x*v.x + v.y*v.y < 0.64 { middle=true }
                }
                let da=atan2(rim.x*v.y-rim.y*v.x,rim.x*v.x+rim.y*v.y)
                angle+=da; sweep+=abs(da)
                if rim.x*v.x < 0 && abs(rim.y)+abs(v.y) < 0.66 { crossings+=1 }
                if chord != .zero {
                    let turn=atan2(chord.dx*y-chord.dy*x,chord.dx*x+chord.dy*y)
                    bend+=turn
                    if abs(bend) >= 0.68 {
                        if bend*prior < 0 { changes+=1 }
                        corners+=1; total+=abs(bend); net+=bend
                        prior=bend; bend=0
                    }
                }
                rim=v; chord=CGVector(dx:x/d,dy:y/d); p=q
            }
            direction=prior
            guard (!evolving || middle), corners>=5, changes>=2, total>5.5, abs(net)<0.79*total,
                  length>=max(84,shape.major*3.3), width>length*0.073,
                  hypot(netX,netY) < 0.78*length,
                  abs(angle)<0.76*sweep else { return false }
            return crossings < 2 || changes > crossings+2
        }
    }
    private var stroke = SpellStroke()
    private var scatter = Scatter()
    private var circuits = WandRoughLoops()
    private var circuitLap: WandRoughLoops.Lap?
    private var circuitLast = -Double.infinity
    private func endCircuits() {
        circuits = WandRoughLoops()
        circuitLap = nil
        circuitLast = -.infinity
        if mix.loopCasting { journey?.resumable = false; journey?.running = false }
    }

    /// Ethan's third would-be screenshot. Use the shared loop test even
    /// with the mic off. The renderer never requests a capture or sees one.
    private func circuit(_ p: CGPoint, step: CGFloat) {
        let now = ProcessInfo.processInfo.systemUptime
        if step > 380 || now-circuitLast > WandRoughLoops.breakInterval {
            endCircuits()
        } else if let lap = circuitLap {
            let box = lap.box, patience = min(3.2, max(0.78, 2.1 * (lap.end-lap.start)))
            if now-lap.end > patience || !box.insetBy(dx: -max(18,box.width*0.55), dy: -max(18,box.height*0.55)).contains(p) {
                endCircuits()
            }
        }
        circuitLast = now
        if let earned = circuits.move(p, at:now) {
            circuitLap = earned
            if earned.count == 1 { journey?.resumable = false; journey?.running = false }
        }
    }
    private var freestyle: Bool { infinite && mix.wildCasting }
    private var scatterActive: Bool {
        guard freestyle else { return false }
        if mix.modeCasting { return stroke.lit && stroke.grip == nil }
        if mix.roaming { return scatter.lit }
        if mix.loopCasting { return (circuitLap?.count ?? 0) >= 3 && !streaking }
        return scatter.duration >= Scatter.onset && scatter.time - scatter.sinceTurn < 0.42 && !woven && !streaking
    }
    private func scatteredFit() -> SkyFit {
        if mix.modeCasting, let shape = stroke.fit { return SkyFit(shape) }
        let a = mix.loopCasting && (!mix.roaming || (mix.modeCasting && nature)) ? circuitLap?.box ?? .zero : scatter.area
        let wide = a.width >= a.height
        let major = min(460, max(mix.loopCasting ? 14 : 62, max(a.width,a.height) * 0.54))
        let minor = min(major, max(major*(mix.loopCasting ? 0.18 : 0.48), min(a.width,a.height) * 0.54))
        return SkyFit(Footprint(center: CGPoint(x:a.midX,y:a.midY),
            axis: CGVector(dx: wide ? 1 : 0, dy: wide ? 0 : 1), major:major, minor:minor))
    }
    // Ethan likes the opening, but wants the mouse storm to move on sooner.
    // This clock starts after a successful cast. It never earns a gesture.
    private var chapterPace: CGFloat {
        mix.changingWorlds && mix.cinematicSpells && material == .electricity ? 3.05 : 2.15
    }
    private func scatterStep(_ dt: CGFloat) {
        if mix.modeCasting {
            let stamp = ProcessInfo.processInfo.systemUptime
            if let grip = stroke.grip, !grip.expired(stamp) {
                scatter.duration = 0
                return
            }
            let gap: Double = mix.evolvingSpells && !nature ? 0.50 : 0.32
            if let last = stroke.last, !heldSpell, stroke.grip != nil || stamp - last.t > gap {
                stroke = SpellStroke()
                endCircuits()
            } else if stroke.sampled {
                stroke.measure(stamp,lap:circuitLap,green:nature,evolving:mix.evolvingSpells,electric:!recording && !nature,requiresEight:needsEight,needsPace:mix.flowingSpells)
                if mix.evolvingSpells && !nature && stroke.lit && streaking { dispel() }
                stroke.sampled = false
            }
            // Drawing attention to a word is not casting. Time spent on a
            // straight underline or a recording oval must not power the
            // outburst or its timer before a gesture actually qualifies.
            if mix.evolvingSpells && !nature {
                // One clock for both kinds of casting. No accumulated
                // reading time, no restart at a missed lobe or a change
                // from shaking to eights. Only moving frames earn time.
                scatter.duration = stroke.lit ? journey?.elapsed ?? 0 : 0
                scatter.eightTime = stroke.infinity ? scatter.duration : 0
            } else {
                scatter.duration = stroke.lit ? stroke.active : 0
                scatter.eightTime = woven ? scatter.eightTime + dt : 0
            }
            if !stroke.lit { journey?.resumable = false; journey?.running = false }
        } else if mix.roaming {
            scatter.roam(dt,moving:castTravel > 0,woven:woven,line:streaking)
            if !scatter.lit { journey?.resumable = false; journey?.running = false }
        } else {
            scatter.advance(dt, woven: woven, line: streaking, moving: castTravel > 0, carry: mix.loopCasting)
        }
        if mix.loopCasting {
            coast(lift:false)
            if !(mix.modeCasting && stroke.lit) && circuitLast.isFinite && ProcessInfo.processInfo.systemUptime - circuitLast > WandRoughLoops.breakInterval {
                endCircuits()
            }
        }
        guard scatterActive, castTravel > 0, vigour > 0, !dragging || stroke.keptByPress else { return }
        let fit = scatteredFit(), now = ProcessInfo.processInfo.systemUptime
        // A vigorous path can look like an eight for a few crossings.
        // Use the existing cast grace while still moving. The scene can
        // fade, but it must not restart its story at each such crossing.
        // A stop resets scatter, so a new gesture still earns a new seed.
        if let sky = journey, sky.resumable, sky.mode == material,
           heldSpell || sky.running || now - sky.last < (mix.keepChapter ? sky.grace : 0.65) {
            journey?.running = true
            // At high report rates some individual moves are smaller than
            // a brush sample. Include the interval up to that sample once,
            // with the same bound as driftSky, never a stopped interval.
            let credit = mix.loopCasting ? min(0.075,dt+sky.quiet) : dt
            journey?.goal = min(sky.progress+1, sky.goal+credit*chapterPace)
            return
        }
        nextSky &+= 0x9e3779b9
        let path = mix.loopCasting ? beads.suffix(16).map { $0.p } : scatter.bends.suffix(16).map { $0.point }
        let marks = path.map { point -> CGPoint in
            let p = fit.local(point)
            let k = 0.52 / max(1,hypot(p.x,p.y))
            return CGPoint(x:p.x*k,y:p.y*k)
        }
        let turn = mix.modeCasting ? (nature ? circuitLap?.sign : stroke.direction) : (mix.loopCasting && !mix.roaming ? circuitLap?.sign : scatter.bends.last?.turn)
        journey = Journey(initialDirection: (turn ?? 0) < 0 ? -1 : 1,
                          fit:fit, thread:marks, seed:Int(nextSky), last:now, mode:material)
    }

    private var orbitEffects = WandOrbitEffects()
    private var journey: Journey? { didSet { if journey == nil { orbitEffects.reset() } } }
    private var material: WandTrailElement { nature ? .nature : recording ? .fire : .electricity }
    var screens: [(rect: CGRect, scale: CGFloat)] = []
    private var sweep: Sweep?
    private var streaking: Bool { spell > 0 && footprint.strip }

    /// Share the storm's existing brush, particle limits and decay. No
    /// second timer, screen layer or pointer processing. — GPT-6.3 Astra
    private func sweepLine(from: CGPoint, to p: CGPoint) -> Bool {
        if sweep == nil { sweep = Sweep(from, p); return false }
        if let strip = sweep?.turn(at: p, forgiving: mix.loopCasting) {
            // The old line spell has a second way in, independent of
            // freehand casting. Keep the vertical sweep, including its
            // four-pass timing. Repeated sideways passes are underlines.
            if mix.evolvingSpells && (stroke.lit || abs(strip.axis.dx) >= abs(strip.axis.dy)) { return false }
            if !streaking { dispel(keepSweep: true) }
            if mix.loopCasting && circuitLap != nil && !mix.modeCasting { endCircuits() }
            if !mix.roaming { journey = nil }
            footprint = strip; eye = strip.center; loop = strip.minor
            spell = min(9999, spell + 1); rest = 0; sense = 1
            _ = chargeBurst()
        }
        guard streaking else { return false }
        let q = footprint.local(p)
        guard sweep?.ready == true, abs(q.y) <= 2.6, abs(q.x) <= 1.9 else {
            dispel()
            return false
        }
        if tempo > 74 { rest = 0 }
        return true
    }

    // MARK: The figure eight

    /// One closed loop of his stroke. Two side by side that turn opposite ways are a figure eight,
    /// however lopsided. The sums are the line's own length and moments, so the two halves add up to
    /// a fit of the whole shape, and lingering in one of them cannot pull it over. — Claude Opus 5.6
    private struct Lobe {
        let way: CGFloat, begin: CGFloat, end: CGFloat, radius: CGFloat
        /// How much of a lap it has already earned.
        var paid: CGFloat = 0
        private var long: CGFloat = 0, x: CGFloat = 0, y: CGFloat = 0
        private var xx: CGFloat = 0, xy: CGFloat = 0, yy: CGFloat = 0

        init(_ marks: ArraySlice<(p: CGPoint, at: CGFloat)>, to tip: CGPoint, at end: CGFloat, area2: CGFloat) {
            way = area2 > 0 ? 1 : -1
            begin = marks.first?.at ?? end
            self.end = end
            radius = sqrt(abs(area2) / (2 * CGFloat.pi))
            for k in marks.indices {
                let a = marks[k].p, b = k + 1 < marks.endIndex ? marks[k + 1].p : tip
                let step = hypot(b.x - a.x, b.y - a.y), half = step / 2, third = step / 3
                long += step
                x += (a.x + b.x) * half; y += (a.y + b.y) * half
                xx += (a.x * a.x + a.x * b.x + b.x * b.x) * third
                yy += (a.y * a.y + a.y * b.y + b.y * b.y) * third
                xy += ((a.x + b.x) * (a.y + b.y) + a.x * a.y + b.x * b.y) * half / 3
            }
        }
        var length: CGFloat { end - begin }
        private var center: CGPoint { CGPoint(x: x / max(1, long), y: y / max(1, long)) }

        /// The other half starts about where this one closed, turns the other way and lies beside it.
        /// Going round again does not, and nor does turning back round the same circle.
        func pairs(with next: Lobe, reach: CGFloat) -> Bool {
            let a = center, b = next.center, apart = hypot(b.x - a.x, b.y - a.y)
            guard way != next.way, next.begin - end < reach * max(length, next.length) else { return false }
            return max(radius, next.radius) < 4.5 * min(radius, next.radius) && apart > 0.6 * (radius + next.radius)
        }
        func whole(with next: Lobe) -> Footprint? {
            let all = max(1, long + next.long), mx = (x + next.x) / all, my = (y + next.y) / all
            return WandPaintedLight.ellipse(CGPoint(x: mx, y: my), (xx + next.xx) / all - mx * mx, (xy + next.xy) / all - mx * my,
                                            (yy + next.yy) / all - my * my, reach: WandPaintedLight.eightReach)
        }
    }
    /// The line of an eight spreads about 0.69 of its half-length either side of the middle.
    private static let eightReach: CGFloat = 1.45
    /// The ellipse with this spread. It never gets thinner than a fifth or so of its length, so the
    /// portal cannot collapse into a line.
    private static func ellipse(_ center: CGPoint, _ xx: CGFloat, _ xy: CGFloat, _ yy: CGFloat, reach: CGFloat) -> Footprint? {
        let angle = atan2(2 * xy, xx - yy) / 2, spread = hypot(xx - yy, 2 * xy)
        let big = (xx + yy + spread) / 2, small = (xx + yy - spread) / 2
        guard big.isFinite, small > 0 else { return nil }
        let major = reach * sqrt(big), minor = max(0.18 * major, reach * sqrt(small))
        guard minor >= 11 else { return nil }
        return Footprint(center: center, axis: CGVector(dx: cos(angle), dy: sin(angle)), major: major, minor: minor)
    }

    /// V11. Ethan: "if I'm moving it roughly in infinity ... The trail should just keep getting more
    /// and more intense and keep charging up ... It's like a flow state".
    ///
    /// Look back along the last couple of laps for the place where the stroke meets itself. A loop
    /// must be round enough and its neck narrow, which leaves out zigzags and the ends of a straight
    /// sweep. One loop alone earns nothing here. A second beside it, turning the other way, makes an
    /// eight, and from then on each half earns half a lap. Nothing resets at the crossing.
    ///
    /// Returns true while an eight has hold of the stroke, so the circle and the line below stand
    /// aside and cannot pay for the same light. — Claude Opus 5.6
    private func weave(_ from: CGPoint, _ p: CGPoint, step: CGFloat, zeal: CGFloat) -> Bool {
        let end = travel + step
        if woven {
            if step > max(220, footprint.major * 1.6) {
                dispel()
            } else if end - lapTravel > 1.3 * lapLength {
                // More than two halves went by without one closing. He is drawing something else.
                woven = false; lap.removeAll(keepingCapacity: true)
            } else if footprint.radius(p) < 2.2 { rest = 0 }
        }
        if trace.isEmpty { trace.append((p: from, at: travel)) }
        guard let last = trace.last, hypot(p.x - last.p.x, p.y - last.p.y) >= min(14, max(6, lapLength / 64)) else { return woven }
        if trace.count == 160 {
            for i in 0..<48 { trace[i] = trace[2 * i] }
            trace.removeSubrange(48..<96)
        }
        defer { trace.append((p: p, at: end)) }
        // Use the circle's entry speed for both shapes. At a much lower
        // threshold an unhurried aiming correction can light the crossing.
        // Once recognised, coast through the slower outside turns.
        guard trace.count >= 7, tempo > (woven ? 12 : 29) else { return woven }

        // The next half can begin a little before the last one closed, because the crossing wanders.
        let floor = lobe.map { $0.end - 0.35 * $0.length } ?? -CGFloat.infinity
        let dx = p.x - last.p.x, dy = p.y - last.p.y
        let neck: CGFloat = woven ? 0.6 : 0.35, round: CGFloat = woven ? 0.4 : 0.55
        var area: CGFloat = 0, newer = CGPoint.zero
        for i in trace.indices.reversed() {
            let mark = trace[i]
            guard mark.at >= floor else { break }
            let q = CGPoint(x: mark.p.x - p.x, y: mark.p.y - p.y), next = newer
            area += q.x * next.y - q.y * next.x
            newer = q
            let length = end - mark.at
            guard length >= 80, trace.count - i >= 6 else { continue }
            // Going round the same way again only counts from where the last loop closed.
            if let lobe, mark.at < lobe.end, (area > 0) == (lobe.way > 0) { continue }
            let open = hypot(q.x, q.y)
            if open * length > neck * abs(area) {
                // Not close yet, unless this very step cuts across the old line.
                let ex = next.x - q.x, ey = next.y - q.y
                let a = dx * q.y - dy * q.x, b = dx * next.y - dy * next.x
                let c = ey * q.x - ex * q.y, d = c + ey * dx - ex * dy
                guard a * b <= 0, c * d <= 0 else { continue }
            }
            let rim = length + open
            guard 2 * CGFloat.pi * abs(area) >= round * rim * rim else { continue }

            let half = Lobe(trace[i...], to: p, at: end, area2: area)
            if pair(half, zeal: zeal) { return true }
            if woven, let last = lobe, last.way == half.way, half.begin - last.end > 0.5 * last.length {
                // The half between them was too rough to read. Pay for this one and carry on.
                earn(half, from: half.begin, pay: 0.5, zeal: zeal)
                return true
            }
            if woven {
                // Round and round one side. Give the circle this loop, which nothing has paid for.
                woven = false
                lap = Array(trace[i...])
            }
            lobe = half
            return false
        }
        return woven
    }

    /// Two halves are worth one lap between them. If the first was already paid for as a circle, the
    /// second is covered.
    private func pair(_ half: Lobe, zeal: CGFloat) -> Bool {
        guard !trace.isEmpty, let last = lobe, last.pairs(with: half, reach: woven ? 1.8 : 0.9), let whole = last.whole(with: half) else { return false }
        if !woven {
            sweep = nil; stream = .zero
            if spell == 0 { sense = last.way }
        }
        footprint = whole; lapLength = half.end - last.begin
        earn(half, from: last.begin, pay: 1 - last.paid, zeal: zeal)
        return true
    }
    private func earn(_ half: Lobe, from begin: CGFloat, pay: CGFloat, zeal: CGFloat) {
        woven = true; either = true
        eye = footprint.center; loop = footprint.minor
        lapTravel = half.end; rest = 0
        spell += pay
        lobe = half; lobe?.paid = 0.5
        // Lend both halves to the code that reads a lap.
        lap = Array(trace[(trace.firstIndex { $0.at >= begin } ?? 0)...])
        let second = lap.firstIndex { $0.at >= half.begin } ?? 0
        if zeal > 0 { creditLap(0, delta: .zero, length: half.end - begin, drifting: false, share: pay) }
        resound(from: second, whole: 0)
        shower(from: second, zeal: zeal)
        lap.removeAll(keepingCapacity: true)
    }
    /// Light thrown off the half he has just closed, in the material of the moment. There is more of
    /// it the longer he goes on, up to twenty pieces.
    private func shower(from first: Int, zeal: CGFloat) {
        guard lap.indices.contains(first) else { return }
        let power = might, wanted: CGFloat = (3 + 7 * power + 3 * fervor) * zeal
        let push: CGFloat = (0.38 + power) * min(1, footprint.major / 410), points = CGFloat(lap.count - first)
        for _ in 0..<min(20, Int(wanted)) {
            let at = lap[first + Int(random() * points)].p
            let out = atan2(at.y - eye.y, at.x - eye.x) + between(-0.5, 0.5)
            let kind: Kind = random() < 0.5 ? .spark : nature ? .leaf : recording ? .ember : .gust
            fling(kind, at, angle: out, speed: between(240, 960) * push, size: between(0.8, 1.9) * (1 + power),
                  span: between(0.3, 0.65), band: tone())
        }
    }

    // MARK: The portal

    /// V11. Ethan: "every now and again it moves. I don't like that. I want it to be like in the center
    /// of the portal I'm making". It moved once a lap, because that is when a lap was measured.
    ///
    /// So measure his latest whole turn on every frame instead. A whole turn has no loose end, so the
    /// middle cannot follow the pen round. Older points are first carried along with the shape, at the
    /// speed the last turn moved from the one before, or a drifting portal would sit half a lap
    /// behind. Two passes over at most 160 points, and none while he is still. — Claude Opus 5.6
    private func portrait() -> SkyFit? {
        guard lapLength > 0, trace.count >= 8, let tip = pen else { return nil }
        let turn = fullTurn(tip)
        guard var now = oval(tip, before: 0, over: turn) else { return nil }
        guard let prior = oval(tip, before: turn, over: turn) else { return now }
        let learn: CGFloat = (1 - exp(-castTravel / (0.4 * turn))) / turn
        let x = stream.dx + (now.center.x - prior.center.x) * learn, y = stream.dy + (now.center.y - prior.center.y) * learn
        let calm = min(1, 0.5 / max(0.001, hypot(x, y)))
        stream = CGVector(dx: x * calm, dy: y * calm)
        // A turn's size is the size half a turn ago. Lean ahead by as much as it has been growing.
        let size = max(1, now.xx * now.yy - now.xy * now.xy), old = max(1, prior.xx * prior.yy - prior.xy * prior.xy)
        let grow: CGFloat = min(1.15, max(0.87, sqrt(sqrt(size / old))))
        now.xx *= grow; now.xy *= grow; now.yy *= grow
        return now
    }
    /// How far back he was last at this point of the shape, going this way.
    private func fullTurn(_ tip: CGPoint) -> CGFloat {
        let n = trace.count, a = travel - trace[n - 1].at > 3 ? trace[n - 1] : trace[n - 2]
        let dx = tip.x - a.p.x, dy = tip.y - a.p.y, long = hypot(dx, dy), middle = (travel + a.at) / 2
        guard long > 0.5 else { return lapLength }
        let at = Self.middle(a.p, tip), weight = 2 * footprint.minor * footprint.minor
        var best = CGFloat.infinity, turn = lapLength
        for k in stride(from: n - 2, through: 0, by: -1) {
            let b = trace[k], c = trace[k + 1], gone = middle - (b.at + c.at) / 2
            if gone > 1.45 * lapLength { break }
            let ux = c.p.x - b.p.x, uy = c.p.y - b.p.y, size = hypot(ux, uy)
            guard gone >= 0.62 * lapLength, size > 0.5 else { continue }
            let agree = (ux * dx + uy * dy) / (size * long)
            guard agree > 0.2 else { continue }
            let mid = Self.middle(b.p, c.p)
            let x = at.x - mid.x - stream.dx * gone, y = at.y - mid.y - stream.dy * gone
            let cost = x * x + y * y + weight * (1 - agree)
            guard cost < best else { continue }
            best = cost
            let slide = (x * ux + y * uy) / size
            turn = gone - max(-size / 2, min(size / 2, slide))
        }
        return turn
    }
    /// The ellipse round one stretch of the stroke. A circle is measured by the area inside it, which
    /// hardly minds where the turn begins or ends. The two halves of an eight would cancel out, so
    /// that is measured by the line.
    private func oval(_ tip: CGPoint, before skip: CGFloat, over length: CGFloat) -> SkyFit? {
        let late = travel - skip, early = late - length
        var newer = tip, when = travel, home: CGPoint?, whole = false
        var sum: CGFloat = 0, mx: CGFloat = 0, my: CGFloat = 0, xx: CGFloat = 0, xy: CGFloat = 0, yy: CGFloat = 0
        var long: CGFloat = 0, open: CGFloat = 0
        for mark in trace.reversed() {
            guard mark.at < when else { continue }
            let q = newer, from = when, span = from - mark.at
            newer = mark.p; when = mark.at
            guard mark.at < late else { continue }
            func carried(_ at: CGFloat) -> CGPoint {
                let t = (from - at) / span, age = travel - at
                return CGPoint(x: q.x + (mark.p.x - q.x) * t + stream.dx * age, y: q.y + (mark.p.y - q.y) * t + stream.dy * age)
            }
            let b = carried(min(from, late)), a = carried(max(mark.at, early))
            let start = home ?? b
            home = start
            let bx = b.x - start.x, by = b.y - start.y, ax = a.x - start.x, ay = a.y - start.y
            let step = hypot(ax - bx, ay - by)
            long += step; open = hypot(ax, ay)
            let part = woven ? step : bx * ay - ax * by
            sum += part
            mx += (ax + bx) * part; my += (ay + by) * part
            xx += (ax * ax + ax * bx + bx * bx) * part
            yy += (ay * ay + ay * by + by * by) * part
            xy += ((ax + bx) * (ay + by) + ax * ay + bx * by) * part
            if mark.at <= early { whole = true; break }
        }
        guard whole, let home, abs(sum) > 1 else { return nil }
        // The same sums stand for a line's length or for twice an area, and only the shares differ.
        let one: CGFloat = woven ? 2 : 3, two: CGFloat = woven ? 3 : 6
        if !woven {
            // A scribble or a line has no middle to give. Leave the portal where it is.
            let rim = long + open
            guard 2 * CGFloat.pi * abs(sum) > 0.36 * rim * rim else { return nil }
        }
        mx /= one * sum; my /= one * sum
        xx = xx / (two * sum) - mx * mx; yy = yy / (two * sum) - my * my
        xy = xy / (2 * two * sum) - mx * my
        return Self.ellipse(CGPoint(x: home.x + mx, y: home.y + my), xx, xy, yy, reach: woven ? Self.eightReach : 2).map { SkyFit($0) }
    }

    /// Ethan wants the trail itself to explode as he goes round. A signed turn alone also
    /// rewards corners and spirals that never meet. Check a short, spaced set of positions
    /// for closure and roundness (enclosed area for the distance travelled). A rough circle
    /// scores near one, a square below 0.79 and overlapping scribbles cancel. Work stays on
    /// the drawing side and is bounded independently of time spent circling. — GPT-6.3 Astra
    ///
    /// V6. Ethan: "if I like swirl the mouse really fast in place, it should ... be like casting a
    /// spell". So a circle only 34 points across now counts, if it is brisk. Samples sit closer
    /// together, a few points of drift are forgiven, and a small circle must be rounder than a
    /// broad one. Inside the last ring, one lap that fails to meet costs half the charge instead
    /// of all of it. Leaving the ring still ends the spell at once. — Claude Opus 5.6
    private func orbit(_ from: CGPoint, _ p: CGPoint, step: CGFloat, zeal: CGFloat) {
        // Both older ways to join lobes share the same point history.
        let legacyWeave = infinite && (!mix.evolvingSpells || nature)
        if legacyWeave && weave(from, p, step: step, zeal: zeal) { return }
        if elemental && sweepLine(from: from, to: p) { return }
        let end = travel + step
        if lapLength == 0 { rest = 0 }
        if lap.isEmpty { lap.append((p: from, at: travel)) }
        if lapLength > 0 {
            let x = p.x - eye.x, y = p.y - eye.y
            let radius = hypot(x, y)
            let forward = sense * (x * (p.y - from.y) - y * (p.x - from.x))
            let roam: CGFloat = jet ? loop * 0.64 + 6 : loop * 0.64
            let outside = jet ? abs(footprint.radius(p)-1) > 0.65+6/footprint.minor : abs(radius-loop)>roam
            let astray = outside || forward < -max(12, step * 0.55) * radius
            let overdue = end - lapTravel > 1.45 * lapLength
            if elemental {
                // Ethan draws rough circles all over the screen. The previous
                // ellipse is evidence of a lap, never a fence around the next.
                // Allow drifting centres, changes of size and a brief wobble.
                // A jump still lifts the brush, and a long straight exit leaves
                // the storm behind. — GPT-6.3 Astra
                let length = end - lapTravel, start = lap[0].p
                let leaving = outside && length > 3.6 * footprint.major
                    && hypot(p.x - start.x, p.y - start.y) > 0.96 * length
                if leaving || step > max(220, footprint.major * 1.6) || length > 4 * lapLength {
                    dispel(keepSweep: true)
                    lap.append((p: from, at: travel))
                } else if forward > 0 || !outside ||
                            (infinite && lobe != nil && tempo > 29 && length < 1.6 * lapLength &&
                             hypot(p.x - start.x, p.y - start.y) < 0.92 * length) {
                    // An opposite lobe turns away from the old centre for
                    // longer than the rest timeout. Carry a bending stroke
                    // across that gap without earning credit for travel alone.
                    rest = 0
                }
            } else if jet, overdue, !astray, spell > 1.5 {
                spell *= 0.5; lapTravel = end
                lap.removeAll(keepingCapacity: true); lap.append((p: from, at: travel))
            } else if astray || overdue {
                dispel()
                lap.append((p: from, at: travel))
            } else if forward > step * radius * 0.25 {
                rest = 0
            }
        }
        guard let last = lap.last, hypot(p.x - last.p.x, p.y - last.p.y) >= (jet ? 6 : 14) else { return }
        if lap.count == 160 {
            // Thin older samples in place. Even a monitor-sized loop can then meet its
            // beginning without raising the budget or losing detail near the pointer.
            for i in 0..<48 { lap[i] = lap[2 * i] }
            lap.removeSubrange(48..<96)
        }
        defer { lap.append((p: p, at: end)) }
        guard lap.count >= 9, tempo > (elemental && spell > 0 ? 17 : 29) else { return }
        var low = p, high = p, twiceArea: CGFloat = 0, prev = CGPoint.zero
        // Nearby candidate closures overlap almost entirely. Bound costly
        // shape checks even when a stalled frame contains a whole turn.
        var below=lap.count, remainingFits=5, driftFits=3
        for i in lap.indices.reversed() {
            let mark = lap[i], a = mark.p, length = end - mark.at
            let delta = CGPoint(x: a.x - p.x, y: a.y - p.y)
            twiceArea += delta.x * prev.y - delta.y * prev.x
            prev = delta
            low.x = min(low.x, a.x); low.y = min(low.y, a.y)
            high.x = max(high.x, a.x); high.y = max(high.y, a.y)
            guard length >= (jet ? 100 : 205), lap.count - i >= 9 else { continue }
            let tolerance: CGFloat = elemental ? (spell > 0 ? 0.092 : 0.068) : 0.038
            let close = length * tolerance + (jet ? 5 : 0)
            let d2=delta.x * delta.x + delta.y * delta.y
            let drifting=d2 > close * close
            if drifting && !(elemental && driftFits>0 && d2 < 0.105*length*length) {continue}
            // Each lobe of a figure eight can enclose enough area. At the crossing the
            // pointer cuts across its old path instead of following it into another lap.
            // Found and fixed by GPT-6.3 Astra.
            let first = lap[i + 1].p
            let ax = first.x - a.x, ay = first.y - a.y
            let bx = p.x - last.p.x, by = p.y - last.p.y
            let agreement: CGFloat = drifting ? 0.82 : elemental ? (spell > 0 ? -0.35 : 0.58) : 0.5
            guard ax * bx + ay * by > agreement * hypot(ax, ay) * hypot(bx, by) else { continue }
            let perimeter = length + hypot(delta.x, delta.y)
            let round: CGFloat = jet && perimeter < 330 ? 0.86 : 0.83
            let w = high.x - low.x, h = high.y - low.y
            if jet {
                let target: CGFloat = elemental ? (perimeter < 240 ? 0.67 : 0.54) : round
                guard min(w,h)>=33, !elemental || abs(twiceArea) > 0.76*w*h else {continue}
                if drifting {
                    guard i<below, lap.count-i>=12 else {continue}
                    driftFits-=1
                    guard let fit=Footprint.drifting(lap[i...],end:p,length:length,direction:twiceArea) else {
                        below=i-2;continue
                    }
                    footprint=fit
                } else {
                    if elemental {
                        guard remainingFits>0 else {continue}
                        remainingFits-=1
                    }
                    guard let fit=Footprint.measured(lap[i...],end:p,area2:twiceArea,roundness:target,rough:elemental) else {continue}
                    footprint=fit
                }
            } else {
                guard 2 * CGFloat.pi * abs(twiceArea) > round * perimeter * perimeter,
                    min(w,h)>=62, min(w,h)>=0.57*max(w,h) else {continue}
            }
            // The two halves of a round-lobed eight each look like a circle. Catch the second one
            // here, before a change of direction could throw the charge away.
            let ring = legacyWeave ? Lobe(lap[i...], to: p, at: end, area2: twiceArea) : nil
            if let ring, pair(ring, zeal: zeal) { return }
            let direction: CGFloat = twiceArea > 0 ? 1 : -1
            if direction != sense && !either { spell = 0 }
            sense = direction; either = false
            lobe = ring; lobe?.paid = 1
            eye = jet ? footprint.center : Self.middle(low, high)
            loop = jet ? footprint.minor : (w+h)*0.25
            lapLength = perimeter; lapTravel = end
            spell = min(9999, spell + 1); rest = 0
            // Spray from points on this very lap. V4's rotating figures stay in its preview.
            // V6 sends a few of them. Its storm and the wave of this lap do the rest.
            let power = might, spray: CGFloat = jet ? 2 + 10 * power : 3 + 26 * power
            let count = min(jet ? 14 : 32, Int(spray * zeal))
            if stories && zeal > 0 { creditLap(i,delta:delta,length:length,drifting:drifting) }
            if jet { resound(from: i) }
            for _ in 0..<count {
                let at = lap[i + Int(random() * CGFloat(lap.count - i))].p
                let direction = atan2(at.y - eye.y, at.x - eye.x) - sense * between(0.02, 0.6)
                fling(random() < power * 0.42 ? .gust : .spark, at, angle: direction, speed: between(240, 960) * (0.38 + power) * (jet ? min(1,loop/410) : 1),
                      size: between(0.8, 1.9) * (1 + power), span: between(0.3, 0.65), band: tone())
            }
            lap.removeAll(keepingCapacity: true)
            return
        }
    }


    /// Ethan: "if I'm like going roughly in circles. Like I'm building up a spell that's getting
    /// more and more intense ... That just keeps growing and growing and growing".
    ///
    /// Add up how far he has turned. Bends to the left and right cancel, so only going round
    /// counts, and either way round will do. The first half turn is never paid for, which
    /// leaves ordinary arcs alone. A loop must also be broad and brisk: shaking the Wand, tiny
    /// circles and carefully drawn ones earn nothing. — Claude Opus 5.6
    private func gather(_ p: CGPoint, zeal: CGFloat) {
        guard let last = track.last else { track.append(Mark(p: p, spun: spun)); return }
        let dx = p.x - last.p.x, dy = p.y - last.p.y, far = hypot(dx, dy)
        guard far >= 14 else { return }
        let aim = CGVector(dx: dx / far, dy: dy / far), before = bearing
        bearing = aim
        guard before != .zero else { track.append(Mark(p: p, spun: spun)); return }
        let bend = Self.veer(before, aim)
        guard abs(bend) < 2.4 else {
            // Straight back the way he came is a scribble, not a loop.
            wind = 0
            track.removeAll(keepingCapacity: true); track.append(Mark(p: p, spun: spun))
            return
        }
        spun += bend
        track.append(Mark(p: p, spun: spun))
        // Keep one full turn. That is the loop he is on, however rough or lopsided.
        while track.count > 3, abs(spun - track[0].spun) > Self.circle || track.count > 72 { track.removeFirst() }
        if wind * bend < 0 {
            // Unwinding goes twice as fast, so changing direction soon counts again.
            let side: CGFloat = bend < 0 ? -1 : 1
            wind += side * (abs(bend) + min(abs(bend), abs(wind) / 2))
        } else { wind += bend }
        let over = abs(wind) - 2.8
        guard over > 0 else { return }
        sense = wind > 0 ? 1 : -1; wind = 2.8 * sense

        var low = p, high = p
        for m in track {
            low.x = min(low.x, m.p.x); low.y = min(low.y, m.p.y)
            high.x = max(high.x, m.p.x); high.y = max(high.y, m.p.y)
        }
        let wide = high.x - low.x, tall = high.y - low.y
        let broad = Self.ease(min(wide, tall), 40, 80), brisk = Self.ease(tempo / 0.12, 240, 640)
        let earned: CGFloat = min(over, 1.5) / Self.circle * broad * brisk
        guard earned > 0.0005 else { return }
        spell = min(9999, spell + earned); rest = 0
        eye = CGPoint(x: (low.x + high.x) / 2, y: (low.y + high.y) / 2); loop = min(320, (wide + tall) / 4)
        guard spell >= nextRune else { return }
        nextRune = spell + 1 - 0.3 * might
        conjure(zeal)
    }
    private func dispel(keepSweep: Bool = false) {
        if !freestyle, journey != nil { journey?.running = false }
        if elemental && !keepSweep { sweep = nil }
        spell = 0; wind = 0; rest = 0; stage = 0; nextRune = 1; burstAt = 5; spent = 0
        lap.removeAll(keepingCapacity: true); lapLength = 0
        trace.removeAll(keepingCapacity: true); lobe = nil; woven = false; either = false; stream = .zero
    }

    /// Every loop leaves one figure where it was drawn: rings, spirals, stars, ticks, petals.
    /// Early ones are single and close in. Later ones are wider, last longer, overlap and hold a
    /// second figure turning against the first. Three at most, with a limit on their size, because
    /// every layer they use is filled again across their whole width. A new one waits for room,
    /// so none is ever cut short. They swell in and thin out, and nothing flashes. — Claude Opus 5.6
    private func conjure(_ zeal: CGFloat) {
        defer { stage += 1 }
        guard runes.count < 3 else { return }
        let might = self.might, lap = stage / 5, form = Self.figures[stage % 5]
        let growth: CGFloat = 1 + 0.22 * log(1 + spell / 4)
        let pairs = recording ? Self.embered : Self.charmed
        let (band, mate) = pairs[(stage + lap) % 5]
        let power: CGFloat = min(1.6, 0.6 + 0.55 * might + 0.1 * log(1 + spell / 10)) * sqrt(zeal)
        let speed: CGFloat = (0.9 + 1.3 * might) * (stage % 2 == 0 ? 1 : -0.7)
        runes.append(Rune(p: eye, radius: min(270, max(36, loop * Self.rings[stage % 5] * growth)), power: power,
                          turn: between(0, Self.circle), spin: sense * speed, span: 1.1 + 0.9 * might,
                          form: form, inner: lap > 0 ? (form + 1 + lap % 4) % 5 : -1, points: 5 + stage * 3 % 8,
                          band: band, mate: mate))
        guard glows.count < 5 else { return }
        glows.append(Glow(p: eye, from: loop * 0.5, to: min(240, loop * 1.1), amount: 0.25 + 0.35 * might, band: band,
                          span: 1.2, breathes: true))
    }
    /// Light is drawn in from outside the loop and curls round its middle. Some is thrown clear.
    private func stoke(_ p: CGPoint, _ might: CGFloat) {
        let round = between(0, Self.circle), far = min(300, loop * between(1.1, 1.45))
        let start = CGPoint(x: eye.x + cos(round) * far, y: eye.y + sin(round) * far)
        fling(.gust, start, angle: round + 3.1416 - sense * between(0.35, 0.75), speed: min(900, far * 3.3),
              size: between(0.9, 1.5) + 0.7 * might, span: between(0.4, 0.6), band: tone())
        guard random() < might * 0.6 else { return }
        // Outward and a little back, so it leaves the loop without running ahead of the pointer.
        fling(.spark, p, angle: atan2(p.y - eye.y, p.x - eye.x) - sense * between(0.2, 1), speed: between(140, 400),
              size: between(0.8, 2), span: between(0.35, 0.7), band: tone())
    }

    func click(_ p: CGPoint, kind: WandTrailElement? = nil, count: Int = 0) {
        hearth = p
        keepPressedSpell()
        if stroke.grip != nil { stroke = SpellStroke(); endCircuits() }
        guard elemental else {
            burst(p, power: 0.6, zeal: max(0.6, Self.gain(mix.movement)), heading: between(0, Self.circle), click: true)
            return
        }
        let kind = kind ?? .pointer(recording: recording, hud: hud, mix: mix)
        let band: Int, mate: Int, amount: CGFloat
        let movement = Self.gain(mix.movement)
        switch kind {
        case .fire: band = 4; mate = 6; amount = movement * sqrt(Self.gain(mix.recording))
        case .nature: band = 3; mate = 3; amount = movement * sqrt(Self.gain(mix.hud))
        case .water: band = 1; mate = 0; amount = 0.72 * Self.gain(mix.scroll)
        case .electricity: band = 1; mate = 0; amount = movement
        }
        guard amount > 0 else { return }
        // Taps should always register, even in the middle of a busy sweep.
        // Spend an old turn first, then the oldest fading impact. Same cap.
        if strikes.count >= 3 { strikes.remove(at: strikes.firstIndex { !$0.click } ?? 0) }
        // Only the latest hit speaks for this run. No overlapping double
        // and triple marks, even at the same point on back-to-back frames.
        if count > 1 {
            strikes.removeAll { $0.count > 0 && hypot($0.p.x-p.x,$0.p.y-p.y) <= 4 }
        }
        // Keep Ethan's inward lightning at its original strength. Only the
        // other materials need a softer single tap under the counting arcs.
        let scale: CGFloat
        switch count {
        case 1: scale = kind == .electricity ? 1 : 0.50
        case 2: scale = kind == .electricity ? 1.04 : 0.94
        case 3: scale = 1.14
        default: scale = 1
        }
        strikes.append(Strike(p: p, power: sqrt(amount) * scale, band: band, mate: mate, click: true,
                              element: kind, count:count, seed: Int(random() * 65535)))
    }

    /// Lines run with the page on both sides of the pointer and leave the lane it is in clear.
    /// Faster scrolling sends more of them, further, behind stronger fronts.
    ///
    /// Ethan: the trailing lines should stop "once you reach the end, even though it can still
    /// keep having those like blue wavy things". `travelling` is false when the page has not
    /// moved, and then only the fronts go out. — Claude Opus 5.6
    func scroll(_ p: CGPoint, way: CGVector, strength: CGFloat, travelling: Bool = true,
                style: WandTrailElement? = nil, rim: WandPointerTrail.CursorRim = .arrow, pointsPerSecond: CGFloat? = nil) {
        func launch(_ flight: WandScrollFlight) {
            loneSpray = nil
            if flights.first?.slot == nextSlot { flights.removeFirst() }
            flights.append(flight)
            nextSlot = (nextSlot+1) % WandScrollFlight.limit
        }
        keepPressedSpell()
        if mix.modeCasting && !stroke.keptByPress { stroke = SpellStroke(); endCircuits(); journey = nil }
        let zeal = Self.gain(mix.scroll), across = CGVector(dx: -way.dy, dy: way.dx)
        guard zeal > 0 else { return }
        hearth = p
        let forward: CGFloat = atan2(way.dy, way.dx), pace: CGFloat = pointsPerSecond ?? (270 + 820 * strength)
        let reach: CGFloat = 24 + 34 * strength, bulk: CGFloat = 0.7 + 0.3 * zeal
        if charged {
            // Ethan: "Sparks causing so much lag, especially sometimes on scroll". A hard scroll sent
            // up to thirteen lines thirty times a second, each drawn four times over. Now it sends
            // two to four, each one shape, starting beside the pointer rather than in front of it.
            // V11 keeps the old pace and fan, but narrows the nozzle. The
            // first visible mark starts past the pointer, even on slow ticks.
            let tip = style == nil ? .zero : rim.exit(way)
            let origin = CGPoint(x:p.x + tip.x, y:p.y + tip.y)
            let band = style == .fire ? 5 : style == .nature ? 3 : 1
            if let prior = flights.last, !travelling || prior.heading.dx*way.dx + prior.heading.dy*way.dy < 0 {
                // A confirmed page end or new direction mustn't replay a slow wake.
                flights.removeAll(keepingCapacity:true)
                loneSpray = nil
            }
            for i in 0..<(travelling ? min(4, 2 + Int(1.5 * strength * zeal)) : 0) {
                let r = random(), side: CGFloat = i % 2 == 0 ? 1 : -1
                // V8. Start just outside the pointer. The fan opens as the
                // water travels, leaving its centre lane and the edge wave clear.
                // The same sample still controls the original speed distribution.
                let off: CGFloat = 15 + r * sqrt(r) * reach
                let lane = side * (style != nil ? 1.4 + 2.4 * r : responsive ? 12 + 3 * r : off)
                let behind = style == nil ? between(0, responsive ? 4 : 24) : -between(0, 1.5)
                let fan = responsive ? side * (0.06 + 0.16 * r) : lane * 0.0016
                let x = origin.x + across.dx * lane - way.dx * behind
                let y = origin.y + across.dy * lane - way.dy * behind
                if mix.scrollSprites, let speed = pointsPerSecond, let style {
                    // Same fan, launch radius and lifespan samples as V24. Keep the random
                    // stream shared with the rest of the trail in the same order too.
                    let radius = (between(1.3, 2.3) + 1.1 * strength) * bulk
                    let span = between(0.24,0.4)
                    if band == 1 { _ = random() }
                    let phase = random()
                    launch(WandScrollFlight(element:style, origin:CGPoint(x:x,y:y),
                        angle:forward+fan, heading:way, speed:speed, radius:radius, span:span,
                        phase:phase, started:flightTime, slot:nextSlot))
                    continue
                }
                let kind: Kind
                switch style {
                case .fire: kind = .coal
                case .nature: kind = .sprig
                case .electricity: kind = .current
                default: kind = elemental ? .drop : .gust
                }
                fling(kind, CGPoint(x:x,y:y), angle:forward + fan, speed:pointsPerSecond ?? (pace * (1.1 - 0.006 * off) * between(0.75, 1.2)),
                      size:(between(1.3, 2.3) + 1.1 * strength) * bulk, span:between(0.24, 0.4),
                      band:band == 1 ? (random() < 0.55 ? 0 : 1) : band)
            }
            guard gap <= 0, strength > (travelling ? 0.2 : 0.05), fronts.count < 3 else { return }
            // At the end of a page only these go out, and gently.
            let power = min(1, strength * bulk) * (travelling ? 1 : 0.6)
            if travelling, mix.scrollSprites, let speed = pointsPerSecond, let style {
                guard flights.lazy.filter({ $0.isWave }).count + fronts.count < 3 else { return }
                let lead = WandScrollWave.lead
                let start = CGPoint(x:origin.x + way.dx*lead,y:origin.y + way.dy*lead)
                launch(WandScrollFlight(element:style, origin:start, angle:forward, heading:way, speed:speed,
                    radius:0, span:Front.span, phase:0, started:flightTime, slot:nextSlot, wavePower:power))
            } else {
                fronts.append(Front(p:origin,way:way,power:power,band:band))
            }
            gap = 0.12
            return
        }
        let count: CGFloat = (2.4 + 6.5 * strength) * zeal
        for i in 0..<(travelling ? max(2, Int(count)) : 0) {
            let r = random(), side: CGFloat = i % 2 == 0 ? 1 : -1
            let off: CGFloat = 15 + r * sqrt(r) * reach, lane = side * off, ahead = between(5, 21)
            // The lines nearest the pointer run fastest.
            let speed: CGFloat = pace * (1.1 - 0.006 * off) * between(0.75, 1.25)
            let x: CGFloat = p.x + across.dx * lane + way.dx * ahead, y: CGFloat = p.y + across.dy * lane + way.dy * ahead
            let size: CGFloat = between(1.1, 2.2) + 0.9 * strength
            fling(.gust, CGPoint(x: x, y: y), angle: forward + lane * 0.0016, speed: speed,
                  size: size * bulk, span: between(0.32, 0.56), band: tone())
        }
        // At the end of a page the fronts are the only sign left, so a gentle try shows one too.
        if gap <= 0, strength > (travelling ? 0.2 : 0.05), fronts.count < 6 {
            gap = 0.065
            fronts.append(Front(p: p, way: way, power: min(1, strength * (0.7 + 0.3 * zeal)), band: pair(click: true).0))
        }
    }

    /// Ethan: "maybe something when I switch app, like a little puff explosion animation."
    func puff(_ p: CGPoint) {
        let zeal = Self.gain(mix.puff)
        guard zeal > 0, puffs.count < (charged ? 2 : 3) else { return }
        hearth = p
        // Violet and gold by default. Blue only joins with a hand on the pad.
        let gold = elemental ? 6 : 3
        let bands = recording ? (touching && !charged ? [5, 0, 6, 1] : [5, 6, 4, 6]) : (touching ? [2, 0, gold, 1] : [2, gold, 2, gold])
        let size = sqrt(zeal)
        puffs.append(Puff(p: p, size: size, spin: between(0, Self.circle), bands: bands))
        glows.append(Glow(p: p, from: 16, to: 62 * size, amount: 0.9, band: bands[0], span: 0.44, breathes: false))
        glows.append(Glow(p: p, from: 24, to: 88 * size, amount: 0.65, band: bands[1], span: 0.56, breathes: false))
        for i in 0..<Int((charged ? 14 : 26) * zeal) {
            fling(.powder, p, angle: between(0, Self.circle), speed: between(120, 520) * size, size: between(0.8, 2.1),
                  span: between(0.32, 0.6), band: bands[i % bands.count])
        }
    }

    // MARK: Loose light

    // Only the paint coasts when Ethan stops short. Keep one impulse at
    // the last real sample. A display jump, a drag or a new owner drops it.
    private var momentum: (at: CGPoint, way: CGVector, time: Double, power: CGFloat)?
    private func rememberVelocity(_ p: CGPoint, along chord: CGVector, step: CGFloat) {
        guard step < 260, tempo > 118, since > 36, vigour > 0 else { momentum = nil; return }
        let power = Self.ease(tempo, 118, 285) * min(1,sqrt(vigour)) * electricBuild
        guard power > 0.08 else { momentum = nil; return }
        momentum = (p,chord,circuitLast,power)
    }
    private func coast(lift: Bool) {
        guard let impulse = momentum else { return }
        let age = ProcessInfo.processInfo.systemUptime - impulse.time
        guard lift || age >= 0.055 else { return }
        momentum = nil
        guard age < 0.14, !dragging, !previewOnly, !beads.isEmpty else { return }
        let heading = atan2(impulse.way.dy, impulse.way.dx)
        let power = impulse.power
        for j in -1...1 {
            let angle = heading + CGFloat(j)*0.16
            let speed = (290+610*power) * (j == 0 ? 1 : 0.73)
            let kind: Kind = nature ? .leaf : recording ? .ember : .filament
            fling(kind, impulse.at, angle: angle, speed: speed, size: (nature ? 2.5 : 1.35)*power,
                  span: 0.18+0.18*power, band: nature ? 3 : recording ? 5 : 1)
        }
    }

    /// Full is full. Dropping an older spark to make room is a visible blink.
    // Ethan wants the light to shoot past a corner even during a tight shake.
    // Measure the change across a bend, independent of net displacement or earned laps.
    // The emitted filament retains the incoming velocity when the hand turns back.
    private func spill(at p: CGPoint, along chord: CGVector, step: CGFloat, gain: CGFloat) {
        let force = Self.ease(tempo, 39, 145)
        guard gain > 0, force > 0, way != .zero else {
            corner = chord; turnBudget = step; return
        }
        let dot = corner.dx*chord.dx + corner.dy*chord.dy
        let sharp = way.dx*chord.dx + way.dy*chord.dy < 0.18
        guard sharp || dot < 0.51 else {
            turnBudget += step
            return
        }
        defer { corner = chord; turnBudget = step }
        guard turnBudget >= 13, throwGap <= 0 else { return }
        let energy = min(1, sqrt(force*gain)) * electricBuild
        let heading = atan2(way.dy - 0.38*chord.dy, way.dx - 0.38*chord.dx)
        let heat = min(infinite ? 2.5 : 1,might + 0.18*(journey?.intensity ?? 0) + 0.45*fervor)
        let band = nature ? 3 : recording ? 5 : 1
        let flank = nature ? 2 : recording ? 6 : 0
        let discharge = mix.loopCasting && mix.trailTransitions && material == .electricity
        let count = discharge ? 1 : 1 + Int(2*energy + heat)
        for i in 0..<count {
            let fan = CGFloat(i) - CGFloat(count-1)*0.5
            let spread = 0.12 + 0.06 * heat
            let ivy = nature && mix.natureTrail
            // Let the current escape at different points around the turn.
            // The direction and attachment are picked once at launch.
            let irregular = discharge && mix.roaming
            let back = irregular ? between(0,8) : 0
            let across = irregular ? between(-6,6) : 0
            let origin = CGPoint(x:p.x-way.dx*back-way.dy*across, y:p.y-way.dy*back+way.dx*across)
            let scatterAngle: CGFloat = irregular ? 0.30 : 0.04
            fling(ivy ? .leaf : .filament, origin, angle: heading + fan*spread + between(-scatterAngle,scatterAngle),
                  speed: (260+650*energy+180*heat)*(discharge ? 1.16 : between(0.7,1.08)),
                  size: (ivy ? 1.8 : 1)*(0.55+1.05*energy)*between(0.72,1.1),
                  span: 0.12+(discharge ? 0.24 : 0.14)*energy, band: i.isMultiple(of:2) ? band : flank,
                  root: discharge ? origin : nil)
        }
        if mix.fallingIvy, stories, nature, mix.natureTrail, leafGap <= 0, energy > 0.24, motes.count < 64 {
            // One catchable leaf per strong corner. The strike keeps its old
            // outgoing sparks and random sequence even when this slot is full.
            let phase = abs(p.x * 0.073 + p.y * 0.051 + heading).truncatingRemainder(dividingBy:Self.circle)
            let speed = 225 + 375 * energy
            let wind = CGVector(dx:cos(heading)*speed, dy:sin(heading)*speed - 42)
            motes.append(Mote(p:p,v:wind,kind:.airborne,band:3,size:14+8*energy,
                              span:1.12+0.34*abs(cos(phase)),sway:phase))
            leafGap = 0.16
        }
        // Ethan wants solar flares in addition to the existing sparks, even
        // without casting. Keep the same random sequence for those sparks.
        if mix.prominences, recording, mix.recording > 0, archGap <= 0, motes.count < 64 {
            let bend = min(dot, way.dx * chord.dx + way.dy * chord.dy)
            let strength = Self.ease(tempo,61,182) * (0.6 + 0.4 * Self.ease(-bend,-0.51,0.95))
            if strength > 0.12 {
                let cross = way.dx * chord.dy - way.dy * chord.dx
                let side: CGFloat = abs(cross) < 0.06 ? (way.dx < 0 ? -1 : 1) : (cross < 0 ? -1 : 1)
                let lift = (13 + 38 * strength) * min(1.25,energy * sqrt(Self.gain(mix.recording)))
                motes.append(Mote(p:p,v:CGVector(dx:cos(heading),dy:sin(heading)),
                    kind:.prominence,band:5,size:lift,span:0.19+0.18*strength,sway:side*(1+abs(heading))))
                archGap = 0.083
            }
        }
        throwGap = sharp ? 0.022 : 0.055
    }
    private func fling(_ kind: Kind, _ p: CGPoint, angle: CGFloat, speed: CGFloat, size: CGFloat, span: CGFloat, band: Int, root: CGPoint? = nil) {
        guard motes.count < (charged ? 64 : 150) else { return }
        motes.append(Mote(p: p, v: CGVector(dx: cos(angle) * speed, dy: sin(angle) * speed),
                          kind: kind, band: band, size: size, span: span, sway: between(0, Self.circle), root: root))
    }
    private func burst(_ p: CGPoint, power: CGFloat, zeal: CGFloat, heading: CGFloat, click: Bool) {
        guard strikes.count < (charged ? 3 : 5) else { return }
        let (band, mate) = pair(click: click)
        strikes.append(Strike(p: p, power: power, band: band, mate: mate, click: click))
        if charged {
            // The flash and the rings carry the hit. A few sparks are enough, none against `heading`.
            let few: CGFloat = click ? 7 : 5 + 8 * power, kick: CGFloat = click ? 240 : 200 + 300 * power
            for i in 0..<Int(few * zeal) {
                let turn: CGFloat = click ? between(-3.14, 3.14) : (i % 3 == 0 ? between(-0.8, 0.8) : between(-1.8, 1.8))
                let cool: Int = i % 3 == 1 ? (elemental ? 2 : 3) : (i % 3 == 0 ? 1 : 0)
                fling(.spark, p, angle: heading + turn, speed: between(0.3, 1.2) * kick,
                      size: between(0.7, 1.8), span: between(0.26, 0.55), band: recording ? tone() : cool)
            }
            return
        }
        let count: CGFloat = click ? 15 : 12 + 22 * power, push: CGFloat = click ? 280 : 280 + 470 * power
        for i in 0..<Int(count * zeal) {
            // A third of the spray keeps the way it came, so a turn reads as one.
            let turn: CGFloat = i % 3 == 0 ? between(-1, 1) : between(-3.14, 3.14)
            let cool: Int = i % 3 == 1 ? 3 : (i % 3 == 0 ? 1 : band)
            fling(.spark, p, angle: heading + turn, speed: between(0.24, 1.24) * push,
                  size: between(0.55, 1.7), span: between(0.26, 0.6), band: recording ? tone() : cool)
        }
    }
    /// A short fork of power off a drag.
    private func bolt(_ p: CGPoint, along way: CGVector, power: CGFloat) {
        guard bolts.count < (charged ? 4 : 7) else { return }
        let side: CGFloat = random() < 0.5 ? -1 : 1
        let forward: CGFloat = atan2(way.dy, way.dx), angle = forward + side * between(0.7, 1.6), joint = 7 + 8 * power + 12 * might
        var at = p, points = [p]
        for _ in 0..<5 {
            let bend = angle + between(-0.9, 0.9), reach = joint * between(0.7, 1.3)
            at = CGPoint(x: at.x + cos(bend) * reach, y: at.y + sin(bend) * reach)
            points.append(at)
        }
        let band = recording ? (!charged && touching && random() < 0.5 ? 0 : 6) : (random() < 0.6 ? 0 : (charged ? 1 : 2))
        bolts.append(Bolt(points: points, width: 1.1 + 1.1 * power, band: band))
    }

    /// Embers finish where the Wand left them, even when the stroke ends.
    /// The flames start under the pointer and lick up beside it. They stay low above its tip.
    private func burn(_ dt: CGFloat) {
        if jet { ignite(dt); return }
        guard emitting else { return }
        let zeal = Self.gain(mix.recording)
        guard zeal > 0 else { return }
        kindle = min(1, kindle + dt / 0.4); pulse += dt
        // One swell every two seconds, like the Wand's recording light.
        let breath: CGFloat = cos(pulse * CGFloat.pi)
        let heat: CGFloat = kindle * (0.82 + 0.18 * breath) * sqrt(zeal)
        if charged { hover(dt, heat: heat, zeal: zeal); return }
        let calm: CGFloat = 1 - 0.8 * min(1, stir)
        fuel = min(9, fuel + dt * 22 * calm)
        while fuel >= 1 {
            fuel -= 1
            let x = between(-17, 17), out = abs(x) / 17, low = abs(x + 4) < 7
            let tall = low ? between(12, 17) : between(19, 34), wide = between(3.2, 5.6)
            let foot = CGPoint(x: hearth.x + 4 + x, y: hearth.y + 21 - 6 * out * out)
            flames.append(Flame(p: foot, tall: tall * heat, wide: wide * (0.6 + 0.4 * heat), lean: between(-0.25, 0.25),
                                sway: between(0, Self.circle), span: between(0.42, 0.68), blue: touching && random() < 0.36))
        }
        ash = min(6, ash + dt * 11 * zeal * (0.4 + 0.6 * calm))
        while ash >= 1 {
            ash -= 1
            let r = random(), hot: Int = r < 0.55 ? 5 : (r < 0.85 ? 6 : 4)
            let spot = CGPoint(x: hearth.x + between(-10, 18), y: hearth.y + between(6, 16))
            fling(.ember, spot, angle: Self.up + between(-0.55, 0.55), speed: between(36, 102),
                  size: between(0.8, 1.7), span: between(0.65, 1.15), band: touching && random() < 0.25 ? 0 : hot)
        }
        haze -= dt
        if haze <= 0, glows.count < 7 {
            // Overlapping swells add up to one steady glow, and leave it behind when he moves on.
            haze = 0.24
            let band = touching && random() < 0.3 ? 1 : (random() < 0.4 ? 5 : 4)
            glows.append(Glow(p: CGPoint(x: hearth.x + 4, y: hearth.y + 8), from: 40, to: 54, amount: 0.62 * heat, band: band,
                              span: 0.95, breathes: true))
        }
    }
    /// V4. Ethan: the idle fire "is actually a bit distracting ... Maybe it can be a bit higher up
    /// or like come out of the top of the mouse so you can still see the bottom bit and see where
    /// it will point". So it stands clear of the tip. Nothing is drawn on the arrow or on what it
    /// points at, and the flames are smaller, slower and never blue. — Claude Opus 5.6
    private func hover(_ dt: CGFloat, heat: CGFloat, zeal: CGFloat) {
        // On the move the river is the fire.
        let calm: CGFloat = 1 - 0.95 * min(1, 2.5 * stir)
        fuel = min(3, fuel + dt * 9 * calm)
        while fuel >= 1 {
            fuel -= 1
            let x = between(-8, 8), out = abs(x) / 8
            let tall: CGFloat = between(15, 25) * (1 - 0.35 * out), wide = between(2.8, 4.4)
            flames.append(Flame(p: CGPoint(x: hearth.x + 1 + x, y: hearth.y - 8 - 2 * out), tall: tall * heat, wide: wide * (0.6 + 0.4 * heat),
                                lean: between(-0.2, 0.2), sway: between(0, Self.circle), span: between(0.55, 0.85), blue: false))
        }
        ash = min(3, ash + dt * 4 * zeal * (0.3 + 0.7 * calm))
        while ash >= 1 {
            ash -= 1
            fling(.ember, CGPoint(x: hearth.x + between(-7, 9), y: hearth.y - between(10, 18)), angle: Self.up + between(-0.45, 0.45),
                  speed: between(30, 72), size: between(0.8, 1.4), span: between(0.55, 0.95), band: random() < 0.6 ? 5 : 6)
        }
        haze -= dt
        if haze <= 0, glows.count < 4 {
            haze = 0.47
            glows.append(Glow(p: CGPoint(x: hearth.x + 1, y: hearth.y - 21), from: 24, to: 30, amount: 0.5 * heat, band: random() < 0.4 ? 5 : 4,
                              span: 0.94, breathes: true))
        }
    }

    // MARK: The jet

    private func near(_ p: CGPoint, _ far: CGFloat) -> Bool {
        let x = p.x - hearth.x, y = p.y - hearth.y
        return x * x + y * y < far * far
    }
    /// V6. The jet is one number that opens and shuts, so holding it stores nothing but its sparks.
    /// A touch shuts it in about a twentieth of a second. Flames on the trail stand on slices that
    /// are already down. While he aims they are small, and none starts near the pointer or on the
    /// hairline of a careful move. When he lets go the whole trail catches. — Claude Opus 5.6
    private func ignite(_ dt: CGFloat) {
        flare *= exp(-dt / 0.3)
        let (aim, pace) = breathe(dt)
        if emitting {
            nozzle = hearth; pulse += dt
            thrust += (aim - thrust) * (1 - exp(-dt / pace))
            if responsive && mix.windFlame {
                draft.step(hearth, dt, power:thrust * sqrt(Self.gain(mix.recording)), base:mix.freshTrail ? cursorFoot : nil)
            }
            spit()
        } else if thrust > 0 {
            pulse += dt; thrust *= exp(-dt / (touching && !mix.touchFlame ? 0.015 : 0.06))
            if thrust < 0.03 { thrust = 0 }
        }
        let zeal = Self.gain(mix.recording)
        guard recording, zeal > 0 else { fuel = 0; return }
        // Under a thumb he is aiming, so nothing drifts up past the tip. It only burns brighter.
        if emitting && !touching {
            ash = min(3, ash + dt * 7 * zeal)
            while ash >= 1 {
                ash -= 1
                let source = CGPoint(x: hearth.x + 1 + between(-6, 6), y: hearth.y - between(22, 40))
                let base = motes.count
                fling(.ember, draft.curve?.point(source) ?? source, angle: Self.up + between(-0.4, 0.4),
                      speed: between(80, 170), size: between(0.8, 1.5), span: between(0.4, 0.8) * (mix.freshTrail ? 0.45 : 1), band: random() < 0.55 ? 5 : 6)
                if let curve = draft.curve, base < motes.count {
                    // An ember keeps its own impulse after it leaves the flame.
                    let speed = hypot(motes[base].v.dx,motes[base].v.dy)
                    motes[base].v.dx += curve.tip.dx * speed - 0.16 * draft.lower.dx
                    if mix.freshTrail {
                        motes[base].v.dx *= 0.26
                        motes[base].v.dy = 0.28 * (curve.tip.dy * speed - 0.12 * draft.lower.dy)
                    } else {
                        motes[base].v.dy = min(-40,curve.tip.dy * speed - 0.12 * draft.lower.dy)
                    }
                }
            }
        }
        guard !beads.isEmpty else { fuel = 0; return }
        fuel = min(4, fuel + dt * zeal * (touching ? 46 : 34 + 110 * flare))
        while fuel >= 1 {
            fuel -= 1
            guard flames.count < (touching ? 14 : 18) else { fuel = 0; return }
            // At ordinary speed the former 100 ms plus 56 pt exclusion
            // left room for flame only at the very end. Probe a few recent
            // deposits, keeping the tip and precision movements clear.
            let early = mix.elementScroll && touching
            var index = min(beads.count - 1,Int(random() * CGFloat(beads.count)))
            if early {
                for _ in 0..<4 {
                    let candidate = beads[index]
                    if candidate.age >= 0.028 && candidate.age < candidate.life*0.58 &&
                        !near(candidate.p,28) && candidate.girth[0] > 0.55 { break }
                    index = min(beads.count-1,Int(random()*CGFloat(beads.count)))
                }
            }
            let bead = beads[index], girth = CGFloat(bead.girth[0])
            guard bead.mood == .fire, bead.age < 0.72 * bead.life, girth > (early ? 0.55 : touching ? 1 : 0.35) else { continue }
            if touching, bead.age < (early ? 0.028 : 0.1) || near(bead.p,early ? 28 : 56) { continue }
            let power = min(1, girth / 3)
            // Use the direction of this piece of the stroke. Opposite passes
            // should throw flames opposite ways without moving old fire, even
            // when the net travel of a fast left-right sweep is nearly zero.
            let basis = elemental ? Self.exhaustDirection(bead.normal) : CGVector(dx: 0, dy: -1)
            let drive: CGFloat = elemental ? min(1, 0.7 * bead.zest + 0.3 * power) : 0
            let gain: CGFloat = elemental ? between(0.72, 1.28) + 1.2 * drive * drive : 1
            let tall: CGFloat = between(13, 24) * (0.55 + 0.45 * power) * (1 + 0.7 * flare) * gain
            let wide: CGFloat = between(2.4, 4) * (0.6 + 0.4 * power) * (1 + 0.25 * flare) * (1 + 0.6 * drive)
            flames.append(Flame(p: bead.p, tall: tall, wide: wide, lean: between(-6, 6), sway: between(0, Self.circle),
                                span: between(0.28, 0.5), blue: false, direction: basis))
            guard flare > 0.2, random() < 0.4 else { continue }
            fling(.ember, bead.p, angle: Self.up + between(-0.7, 0.7), speed: between(60, 170),
                  size: between(0.8, 1.6), span: between(0.35, 0.7), band: random() < 0.55 ? 5 : 6)
        }
    }

    /// Latest. Where the flame is heading, and how fast. Ethan: "can I spark the flame a bit? And
    /// then it rests and it can be slightly more inflamed ... while I'm touching the touchpad".
    ///
    /// A touch starts to rise on its first frame, but only draws its breath once it has lasted
    /// longer than a jolt. A click is certain, so it answers at full speed. A lift lets go slowly.
    /// — Claude Opus 5.6
    private func breathe(_ dt: CGFloat) -> (aim: CGFloat, pace: CGFloat) {
        let rest: CGFloat = mix.touchFlame && touching ? 1.12 : 1
        guard var now = flick else { return (rest, 0.11) }
        let before = now.age
        now.age += dt
        flick = now.age < 0.8 ? now : nil
        switch now.cue {
        case .touch:
            guard now.age >= 0.05 else { return (rest, 0.11) }
            return (rest + 0.3 * exp(-(now.age - 0.05) / 0.16), 0.055)
        case .click:
            return (rest + 0.34 * exp(-now.age / 0.12), 0.045)
        case .lift:
            // The trail still catches as he lets go. It swells over a few frames instead of
            // jumping, so a contact that drops out for a moment never shows.
            if before < 0.08 { flare = max(flare, Self.ease(now.age, 0, 0.08)) }
            return (rest + 0.16 * exp(-now.age / 0.28), 0.11)
        }
    }
    /// A few sparks pop out sideways as a real touch takes, and two embers leave as he lets go.
    /// They clear the tip on either side. A click's own impact already throws some.
    private func spit() {
        guard let now = flick, !now.thrown, now.age >= 0.06 else { return }
        flick?.thrown = true
        guard now.cue != .click else { return }
        let landing = now.cue == .touch, tall = 46 * thrust * sqrt(Self.gain(mix.recording))
        for i in 0..<(landing ? 4 : 2) {
            let side: CGFloat = i % 2 == 0 ? -1 : 1
            let source = CGPoint(x: hearth.x + 1 + side * between(1, 4), y: hearth.y - 8 - tall * between(0.35, 0.7))
            fling(landing ? .spark : .ember, draft.curve?.point(source) ?? source, angle: Self.up + side * between(0.7, 1.3),
                  speed: between(50, 115), size: between(0.7, 1.2), span: between(0.2, 0.36), band: i < 2 ? 5 : 6)
        }
    }

    // A normal is (-dy, dx), so the backwards tangent is (-ny, nx).
    // A slight upward draft keeps the heat rising even on a horizontal pass.
    private static func exhaustDirection(_ normal: CGVector) -> CGVector {
        let x = -normal.dy, y = normal.dx - 0.24, k = 1 / max(0.001, hypot(x, y))
        return CGVector(dx: x * k, dy: y * k)
    }

    // MARK: The storm

    /// V6. Ethan: "it should ... almost be like casting a spell ... charging up over and over, like
    /// electricity flowing and interacting more and more, zapping across, beams of light, thunder",
    /// with a "tempest wizard tornado mode" for blue and a "fusion star explosion" for fire. "But they
    /// shouldn't like be like actual items. It should all be like part of the animation."
    ///
    /// So every piece comes from the light he has drawn. Lightning, or fire while recording, leaps
    /// between slices of the trail and outwards from it. Each lap rolls away as a wave in the shape
    /// his hand gave it. The middle fills with light for six laps or so, then bursts, throws the
    /// ribbons outwards and starts to fill again. The reach and the number of leaps go on growing
    /// with the laps, up to fixed limits. It all sits in layers the trail already uses.
    ///
    /// The first lap is only a circle and the second starts the storm. It starts to fade as soon as
    /// the hand slows, breaks away or lets go, and by design takes about half a second at most.
    /// — Claude Opus 5.6
    private func rage(_ dt: CGFloat) {
        if freestyle { scatterStep(dt) }
        if journey != nil { driftSky(dt) }
        castTravel = 0
        let might = self.might, alive = spell > 0 && !beads.isEmpty
        let goal: CGFloat = alive ? might * Self.ease(spell, 0.5, 3) * Self.ease(tempo, 8, 26) : 0
        // What is left over once he stops goes out quicker than it would have.
        let hurry: CGFloat = goal > 0 ? 1 : 2.5
        for i in arcs.indices { arcs[i].age += dt * hurry }
        arcs.removeAll { $0.age >= $0.span }
        for i in echoes.indices { echoes[i].age += dt * hurry }
        echoes.removeAll { $0.age >= Echo.span }
        let late: CGFloat = dt > 0.022 ? 1 : 0
        strain += (late - strain) * (1 - exp(-dt / 0.4)); lull = max(0, lull - dt)

        guard storm > 0 || goal > 0.04 else { return }
        if storm == 0 { heart = eye; breadth = loop }
        let pace: CGFloat = goal > storm ? 0.16 : 0.07
        storm += (goal - storm) * (1 - exp(-dt / pace))
        if goal < 0.02, storm < 0.02 { storm = 0; brim = 0; spool = 0; return }

        // Tiny circles should feel just as charged, but stay where they were drawn.
        // More laps add branches, rhythm and light rather than a fixed screen radius.
        let depth: CGFloat = log(1 + spell / 6), follow: CGFloat = 1 - exp(-dt / 0.12)
        let room: CGFloat = min(120,loop * 0.38) * (0.7 + 0.3 * min(1,vigour))
        let wide: CGFloat = loop + storm * room * min(1, 0.55 + 0.31 * depth)
        breadth = min(loop + room, max(loop, breadth + (wide - breadth) * follow))
        heart.x += (eye.x - heart.x) * follow; heart.y += (eye.y - heart.y) * follow
        gale += dt * (0.8 + 1.4 * storm)
        burstAt = min(burstAt, spell + 7); spent = min(spent, spell)
        let full: CGFloat = min(1, (spell - spent) / max(1, burstAt - spent))
        brim += (full - brim) * follow

        guard goal > 0, storm > 0.1, !freestyle || streaking else { return }
        let calm: CGFloat = 1 - 0.6 * strain, crowd: CGFloat = (2 + 6 * storm + 2 * depth) * calm
        let most = min(showJourney ? min(9, 3 + Int(1.6 * fervor)) : 12, Int(crowd) + (lull > 1 ? 3 : 0))
        let rate: CGFloat = storm * (8 + 14 * storm + 9 * depth) * calm
        spool = min(6, spool + dt * rate * (recording ? 0.6 : 1))
        while spool >= 1 {
            spool -= 1
            guard arcs.count < most else { break }
            if !stories || !nature { leap() }
        }
    }
    /// Where the outermost ribbon of this slice has got to.
    private func perch(_ bead: Bead) -> CGPoint {
        let u = min(1, bead.age / bead.life), k = u * (2 - u)
        return CGPoint(x: bead.p.x + bead.lift.dx * k, y: bead.p.y + bead.lift.dy * k)
    }
    /// Starts one leap from a real place on the trail. The newest slices are left alone, because the
    /// pointer is there.
    private func leap() {
        let hot = recording, beyond = max(loop * 0.05, breadth - loop)
        func pick() -> Bead { beads[min(beads.count - 1, Int(random() * 0.85 * CGFloat(beads.count)))] }
        let one = pick(), from = one.p
        // Light from before the circle began has no part in it.
        guard one.age < 0.8 * one.life, footprint.radius(from) < 1.38 else { return }
        if woven && footprint.radius(from) < 0.45 { return }
        let across = streaking || (!showJourney && random() < 0.42)
        var to = from, bow = CGVector.zero
        if streaking {
            // Fire bends out in long loops. Lightning crosses the same line in
            // short forks. Keep both between the last two turnaround points.
            let along: CGFloat = footprint.local(from).x > 0 ? -1 : 1
            to = footprint.point(along * between(0.52, 0.98), between(-0.42, 0.42))
            let bend: CGFloat = loop * (hot ? 1.0 : 0.48) * between(-1, 1)
            bow = CGVector(dx: -footprint.axis.dy * bend, dy: footprint.axis.dx * bend)
        } else if across {
            // Take the furthest of three, so it jumps the gap and does not run along the line.
            var best: CGFloat = 0
            for _ in 0..<3 {
                let p = perch(pick()), far = hypot(p.x - from.x, p.y - from.y)
                if far > best, far < 2.4 * footprint.major, footprint.radius(p) < 1.45 { best = far; to = p }
            }
            guard best > min(90, 0.8 * loop) else { return }
            // Fire arches right out and back, as it does on the sun.
            let x = (from.x + to.x) / 2 - eye.x, y = (from.y + to.y) / 2 - eye.y
            let k: CGFloat = (hot ? 0.8 : 0.2) * beyond / max(1, hypot(x, y))
            bow = CGVector(dx: x * k, dy: y * k)
        } else {
            let origin=footprint.local(from)
            let angle = atan2(origin.y, origin.x) + between(-0.45, 0.45) - sense * 0.3
            let far = 1 + beyond / loop * between(0.55, 1.15)
            to = footprint.point(cos(angle)*far,sin(angle)*far)
            if hot {to.y -= 0.22 * beyond}
        }
        let long = hypot(to.x - from.x, to.y - from.y), force: CGFloat = between(0.7, 1.3) * sqrt(vigour)
        let thick: CGFloat = hot ? 2.6 + 4.2 * storm : 1.1 + 1.5 * storm, jag: CGFloat = hot ? min(18, 0.1 * long) : min(26, 0.14 * long)
        let span: CGFloat = hot ? between(0.3, 0.5) : between(0.13, 0.26), dice = random()
        let band: Int = hot ? (dice < 0.45 ? 4 : 5) : (dice < 0.65 ? 0 : 1)
        arcs.append(Arc(a: from, b: to, bow: bow, jag: min(0.21 * loop,jag), width: thick * force,
                        band: band, seed: Int(random() * 65535), span: span, free: !across))
    }
    /// Both shapes share the same upper limit on bursts, even when the
    /// drawing changes from a circle to a line. — GPT-6.3 Astra
    private func chargeBurst() -> Bool {
        guard spell >= burstAt && lull <= 0 else { return false }
        spent = spell; burstAt = spell + 6; lull = 1.3; spool = 6
        return true
    }

    /// The lap that ends here rolls outwards. Every sixth or so is a burst, and those are kept more
    /// than a second apart, so the big flash can never strobe.
    /// Each half of an eight sends its own small wave. A burst sends the `whole` figure.
    private func resound(from newest: Int, whole: Int? = nil) {
        guard storm > 0.15, !freestyle else { return }
        let big = chargeBurst(), first = big ? whole ?? newest : newest
        // Two small ones at most, so a burst always has room.
        guard big || (echoes.count < 2 && strain < 0.5) else { return }
        let hop = max(1, Int(ceil(CGFloat(lap.count - first) / 16)))
        var shape = [CGPoint]()
        shape.reserveCapacity(17)
        for k in stride(from: first, to: lap.count, by: hop) {
            shape.append(CGPoint(x: lap[k].p.x - eye.x, y: lap[k].p.y - eye.y))
        }
        let beyond = max(loop * 0.05, breadth - loop), far: CGFloat = beyond * (big ? 1.25 : 0.8)
        let thick: CGFloat = big ? 3.4 + 3.2 * storm : 1.5 + 1.4 * storm, lag: CGFloat = recording ? 0.2 : 0.5
        let band: Int = stories && nature ? 3 : (recording ? (big ? 5 : 4) : (big ? 0 : 1))
        echoes.append(Echo(p: eye, shape: shape, grow: far / max(1, loop), spin: woven ? 0 : -sense * lag * loop / footprint.major, width: thick * sqrt(vigour),
                           band: band, seed: Int(random() * 65535), big: big, reach: woven ? 1.15 * footprint.major : 0))
        guard big else { return }
        for _ in 0..<Int(10 * min(1, vigour)) {
            let q = shape[min(shape.count - 1, Int(random() * CGFloat(shape.count)))]
            fling(recording ? .ember : .gust, CGPoint(x: eye.x + q.x, y: eye.y + q.y), angle: atan2(q.y, q.x) - sense * between(0, 0.5),
                  speed: between(300, 620) * (0.5 + 0.5 * storm) * min(1,loop/300), size: between(1.2, 2.4), span: between(0.35, 0.6), band: tone())
        }
    }

    // MARK: Time

    func advance(_ dt: CGFloat) {
        if !flights.isEmpty {
            flightTime += dt
            let old = flights.count
            flights.removeAll { !mix.scrollSprites || mix.scroll <= 0 || flightTime - $0.started >= $0.duration }
            if flights.isEmpty { loneSpray = nil }
            else if flights.count != old { loneSpray?.flights = flights }
        }
        lastStep = min(dt, 0.06)
        cooldown -= dt; gap -= dt; energy *= exp(-dt / 0.13); stir *= exp(-dt / 0.2)
        if charged {
            throwGap = max(0,throwGap-dt)
            archGap = max(0,archGap-dt)
            leafGap = max(0,leafGap-dt)
            stale += dt
            // Strength carries through a corner, but not into slow aiming over a target.
            held *= exp(-dt / 0.16)
            tempo *= exp(-dt / 0.12); wind *= exp(-dt / 1.2); rest += dt
            // Hold a spell through a rough patch, then let it go within a second or two.
            if elemental { sweep?.elapsed += dt }
            if expanding && rest > 0.3 && (!lap.isEmpty || streaking || woven) { dispel() }
            if rest > 0.3, spell > 0 {
                spell *= exp(-dt / 0.55); nextRune = min(nextRune, spell + 1)
                if spell < 0.05 { dispel() }
            }
            for i in runes.indices { runes[i].age += dt }
            runes.removeAll { $0.age >= $0.span }
        }
        // A very long sweep dries from its far end sooner, instead of being cut.
        // V4's slices are further apart, so fewer reach as far. It dries the excess fast enough that
        // the hard limit is a last resort.
        let spare = beads.count - (charged ? 105 + Int(30 * might - 40 * strain) : 130)
        let rush: CGFloat = charged ? 7 : 2, ramp: CGFloat = charged ? 50 : 40
        for i in beads.indices {
            let hurry = i < spare ? 1 + rush * min(1, CGFloat(spare - i) / ramp) : 1
            beads[i].age += dt * hurry
        }
        var gone = max(0, beads.count - (charged ? Self.sliceLimit : 210))
        while gone < beads.count, beads[gone].age >= beads[gone].life { gone += 1 }
        if gone > 0 { beads.removeFirst(gone) }
        dated = beads.count
        if jet { wave = beads.isEmpty ? 0 : wave + dt }

        // Exact steps, so a late frame lands where an on-time one would have.
        // In V6 a touch also hurries out any fire that is close to the pointer.
        let hush = jet && touching
        for i in motes.indices {
            Self.drift(&motes[i], dt)
            if hush, motes[i].kind == .ember, near(motes[i].p, 44) { motes[i].age += 5 * dt }
        }
        motes.removeAll { $0.age >= $0.span }
        for i in strikes.indices { strikes[i].age += dt }
        strikes.removeAll { $0.age >= $0.lifetime }
        for i in flames.indices { flames[i].age += hush && near(flames[i].p, mix.elementScroll ? 25 : 44) ? 6 * dt : dt }
        flames.removeAll { $0.age >= $0.span }
        for i in glows.indices { glows[i].age += dt }
        glows.removeAll { $0.age >= $0.span }
        for i in fronts.indices { fronts[i].age += dt }
        fronts.removeAll { $0.age >= Front.span }
        for i in bolts.indices { bolts[i].age += dt }
        bolts.removeAll { $0.age >= Bolt.span }
        for i in puffs.indices { puffs[i].age += dt }
        puffs.removeAll { $0.age >= Puff.span }
        burn(dt)
        if jet { rage(dt) }
    }
    private static func drift(_ m: inout Mote, _ dt: CGFloat) {
        m.age += dt
        let grip: CGFloat, aim: CGVector
        switch m.kind {
        case .spark: grip = 5; aim = CGVector(dx: 0, dy: 26)
        case .prominence: return
        case .filament: grip = 5.5; aim = .zero
        case .gust, .drop, .current, .coal, .sprig: grip = WandScrollFlight.drag; aim = .zero
        case .airborne:
            // Quartz Y grows down. Momentum dies before gravity takes over.
            // A leaf stalls as it turns broadside and drops faster edge-on.
            let bank = m.sway + (m.age - dt * 0.5) * (5.4 + 0.42 * m.sway)
            grip = 7.4
            aim = CGVector(dx:86 * sin(bank), dy:48 + 62 * abs(sin(bank)))
        case .leaf: grip = 4; aim = CGVector(dx: 40 * sin(m.sway + m.age * 8), dy: 52)
        case .powder: grip = 6.5; aim = CGVector(dx: 0, dy: 12)
        case .ember: grip = 2.6; aim = CGVector(dx: sin(m.sway + m.age * 5) * 26, dy: -58)
        }
        // Each settles toward its own steady drift: sparks fall and embers rise.
        let keep = exp(-grip * dt), glide = (1 - keep) / grip
        m.p.x += aim.dx * dt + (m.v.dx - aim.dx) * glide
        m.p.y += aim.dy * dt + (m.v.dy - aim.dy) * glide
        m.v.dx = aim.dx + (m.v.dx - aim.dx) * keep
        m.v.dy = aim.dy + (m.v.dy - aim.dy) * keep
    }
    /// Several reports can arrive in one display frame. Spread their ages over that frame, or
    /// the opening strands would show a step at every one.
    private func date() {
        defer { dated = beads.count }
        guard dated < beads.count, lastStep > 0, let end = beads.last?.travel else { return }
        let begin = beads[max(0, dated - 1)].travel, span = end - begin
        guard span > 0 else { return }
        // Bluetooth can miss two frames and then deliver three reports at once. The slice before
        // them knows how long that took. Start from its age, or the strands jump sideways there.
        let joins = charged && dated > 0 && !beads[dated].start
        let since = joins ? min(0.12, max(lastStep, beads[dated - 1].age)) : lastStep
        for i in dated..<beads.count { beads[i].age = since * (end - beads[i].travel) / span }
    }

    // MARK: Drawing

    /// Only the idle fire is left.
    private var resting: Bool {
        charged && emitting && beads.isEmpty && strikes.isEmpty && fronts.isEmpty && bolts.isEmpty && puffs.isEmpty && runes.isEmpty
            && storm == 0 && arcs.isEmpty && echoes.isEmpty && motes.allSatisfy { $0.kind == .ember }
    }

    /// V4 draws less often where that cannot be seen. A small idle fire needs 30 pictures a second,
    /// not 120. Otherwise the rim and the glow take turns. Only light that stays where it was laid
    /// has either, so waiting one frame can only show at its newest, thinnest end. Everything that
    /// flies, turns or spreads is a bare shape, and borrows its softness from the gradients,
    /// which have no path to send or fill. — Claude Opus 5.6
    func frame() -> Frame {
        // Only reuse a truly stationary plume. Otherwise a cached edge
        // would trail the live pointer and separate from the hot core.
        let movingFlame = draft.moved || draft.curve != nil
        let resting = labTip == nil && !movingFlame && self.resting
        if resting, flights.isEmpty, stale < 0.024, let kept { return kept }
        // No path work between launches if only the render server is busy.
        // Never cache another effect or delay the first frame of a new one.
        if !flights.isEmpty && noOtherPaint {
            if var last = loneSpray {
                last.flightTime = flightTime
                return last
            }
            drawn += 1
            var sheet = Frame()
            sheet.deep = true; sheet.violet = expanding; sheet.green = elemental
            sheet.serial = drawn; sheet.flights = flights; sheet.flightTime = flightTime
            loneSpray = sheet; kept = nil
            return sheet
        }
        loneSpray = nil
        // The timer ages old paint before consuming input. A burst of
        // coalesced moves can still arrive between that trim and drawing.
        // Keep the head of the new stroke and bound this frame too.
        if charged && beads.count > Self.sliceLimit {
            let excess = beads.count - Self.sliceLimit
            beads.removeFirst(excess)
            dated = max(0, dated - excess)
        }
        var image = Frame()
        image.flights = flights
        image.flightTime = flightTime
        date()
        if charged {
            stale = 0; drawn += 1
            // The last picture has to clear both.
            let whole = labTip != nil || movingFlame || resting || empty
            rims = whole || drawn % 2 == 0; auras = whole || drawn % 2 == 1
            image.deep = true; image.violet = expanding; image.green = elemental; image.serial = drawn
            image.keepsEdge = !rims; image.keepsHalo = !auras
        }
        if jet { shock = blast() }
        drawStreaks(image)
        if let id = labID, let point = labTip {
            let gain = Self.gain(mix.movement) * (nature ? sqrt(Self.gain(mix.hud)) : 1)
            let now = ProcessInfo.processInfo.systemUptime / Double(mix.persistence)
            if !lab.draw(id:id, point:point, at:now, in:&image, gain:gain) { labTip = nil }
        }
        if stories && mix.natureTrail && trail == .nature && (labID == nil || dragging) {
            image.woody = mix.loopCasting
            image.soil = mix.soil && image.woody
            // Dated knots are already in global screen coordinates. Never
            // connect two branches across a lift, recenter or new gesture.
            for bead in beads.suffix(160) {
                if bead.start || bead.mood != .vine { image.ivyPoints.removeAll(keepingCapacity:true) }
                if bead.mood == .vine && bead.age < bead.life { image.ivyPoints.append(bead.p) }
            }
            if mix.fallingIvy {
                for m in motes where m.kind == .airborne && !near(m.p,29) {
                    image.falling.append(.init(point:m.p,age:m.age,span:m.span,phase:m.sway,size:m.size))
                }
            } else {
                image.ivyTurns = motes.compactMap { $0.kind == .leaf && $0.age < $0.span * 0.8 ? $0.p : nil }
            }
            image.ivyTime = Double(gale)
        }
        if nature && kindleIvy && !image.ivyPoints.isEmpty { drawKindling(image) }
        // Allow for whichever is waiting its turn, or a second display would lose it every other frame.
        if charged { image.margin = widest * (auras ? (rims ? 0 : Self.rimShare) : Self.auraShare) }
        for b in bolts {
            let left = 1 - b.age / Bolt.span, last = CGFloat(b.points.count)
            for (i, p) in b.points.enumerated() {
                let half = b.width * (1 - CGFloat(i) / last) * left * left
                line.append(Slice(p: p, half: half, core: half * 0.5))
            }
            dress(b.band, coat: charged ? 1 : 2, core: true, sharp: true, in: image)
        }
        let coat = charged ? 0 : 2
        for e in strikes {
            if let element = e.element {
                impact(e, element, in: &image)
                continue
            }
            let u = e.age / Strike.span, left = 1 - u, fade = left * left * e.power
            image.blooms.append((e.p, 46 + 28 * e.power + 22 * u, min(1, fade * 1.35), e.band))
            let reach = (10 + 76 * e.power) * left
            for side: CGFloat in [-1, 1] {
                spike(CGPoint(x: e.p.x + reach * side, y: e.p.y), e.p, 1.7 * fade, e.band, image)
                spike(CGPoint(x: e.p.x, y: e.p.y + reach * 0.5 * side), e.p, 1.3 * fade, e.band, image)
                guard e.power > 0.62 else { continue }
                spike(CGPoint(x: e.p.x + reach * 0.34 * side, y: e.p.y + reach * 0.34), e.p, fade, e.mate, image)
                spike(CGPoint(x: e.p.x + reach * 0.34 * side, y: e.p.y - reach * 0.34), e.p, fade, e.mate, image)
            }
            // Broken shock fronts open round the impact and thin out where they stop.
            let r = 10 + (1 - left * left * left) * (e.click ? 26 : 26 + 32 * e.power)
            let sweep: CGFloat = e.click ? 1.9 - 0.6 * u : 1.7 - 1.2 * u, thick = 1.7 * left * left * (0.5 + 0.5 * e.power)
            for j in 0..<3 {
                let begin = CGFloat(j) * 2.094 + e.p.y * 0.15
                arc(e.p, r, 0, from: begin, sweep: sweep, half: thick, steps: charged ? 6 : 8)
                dress(j == 1 ? e.mate : e.band, coat: coat, core: true, in: image)
            }
        }
        for f in fronts {
            let u = f.age / Front.span, left = 1 - u, out = 1 - left * left * left
            let wide = WandScrollWave.width(f.power), ahead = WandScrollWave.lead + WandScrollWave.reach(f.power) * out
            for i in 0...8 {
                let k = CGFloat(i) / 4 - 1, side = k * wide
                // Ethan calls these the "blue wavy things", so V4's have a ripple running along them.
                let along = ahead + WandScrollWave.bend(k, wide, age:charged ? f.age : nil)
                let half: CGFloat = (0.9 + 1.7 * f.power) * (1 - k * k) * left
                let x: CGFloat = f.p.x + f.way.dx * along - f.way.dy * side
                let y: CGFloat = f.p.y + f.way.dy * along + f.way.dx * side
                line.append(Slice(p: CGPoint(x: x, y: y), half: half, core: half * 0.3))
            }
            if charged {
                let outside = f.band == 5 ? 4 : f.band == 3 ? 3 : 0
                measure()
                skin(1.7, into:image.tube(outside).body)
                skin(1.05, into:image.tube(f.band).body)
                skin(1, core:true, into:image.tube(f.band).core)
                line.removeAll(keepingCapacity: true)
                let mid = CGPoint(x: f.p.x + f.way.dx * ahead, y: f.p.y + f.way.dy * ahead)
                image.glows.append((mid, wide * 1.15, 0.7 * f.power * left, f.band))
                continue
            }
            dress(f.band, coat: 2, core: true, in: image)
        }
        for f in puffs {
            // Six scallops of one small cloud, with a finer ring opening inside it.
            let u = f.age / Puff.span, left = 1 - u, out = 1 - left * left * left, thick = 2.7 * f.size * left * sqrt(left)
            if image.blooms.count < 7 { image.blooms.append((f.p, 30 + 18 * u, 0.6 * left * left * left, f.bands[0])) }
            for k in 0..<6 {
                let begin = f.spin + CGFloat(k) * 1.0472
                arc(f.p, (9 + 41 * out) * f.size, 0.2, from: begin, sweep: 1.0, half: thick, steps: 6)
                dress(f.bands[k % 2], coat: coat, core: true, in: image)
                guard k % 2 == 0 else { continue }
                arc(f.p, (5 + 25 * out) * f.size, 0.3, from: begin + 0.6, sweep: 1.7, half: thick * 0.6, steps: 7)
                dress(f.bands[2], coat: charged ? 0 : 1, core: false, in: image)
            }
        }
        for r in runes { draw(r, in: image) }
        if jet { tempest(&image) }
        if thrust > 0 { plume(&image) }
        for f in flames { draw(f, in: image) }
        for m in motes { draw(m, in: image) }
        for g in glows {
            let u = g.age / g.span, left = 1 - u
            let swell: CGFloat = sin(CGFloat.pi * u), flare: CGFloat = min(1, g.age / 0.05) * left * left
            let shine = g.breathes ? swell : flare, r: CGFloat = g.from + (g.to - g.from) * (1 - left * left)
            image.glows.append((g.p, r, min(1, g.amount * shine), g.band))
        }
        if freestyle && !woven && !streaking && scatter.duration > 0.25 {
            image.wildTime = (scatter.duration, material)
        }
        if spell >= 1 { image.charge = (spell, footprint.strip, material) } // For the stats card alone.
        if charged { kept = resting && flights.isEmpty ? image : nil }
        return image
    }

    /// V6. Ethan: "even though it's not moving on the page, it can still like move or animate or
    /// like even like spread out ... a cool animation going down the trail". Crests of light run
    /// from the pointer end towards the old end, uneven in strength, and pass each place once or
    /// twice before it dries. They need one cosine for each slice, shared by all its strands, and
    /// add no points or layers. None shows on the newest light, by the pointer. — Claude Opus 5.6
    private func shimmer() {
        glints.removeAll(keepingCapacity: true)
        let turn: CGFloat = Self.circle / 300, run: CGFloat = 760 * wave
        for b in beads {
            let u = b.age / b.life
            guard b.zest > 0, u > 0.1, u < 1 else { glints.append(0); continue }
            let crest = max(0, cos((b.travel + run) * turn))
            glints.append(crest * crest * b.zest * Self.ease(u, 0.1, 0.35))
        }
    }

    private func drawStreaks(_ image: Frame) {
        widest = 0
        guard beads.count > 1 else { return }
        if jet { shimmer() }
        // Ethan: "it wasn't just sine waves because the corners are too round ... more like
        // electricity, like a rough mountain edge almost ... But it can like get more smooth over
        // time as it spends longer in the trail". Every peak depends only on where it was drawn,
        // so it settles in place and never jumps about. — Claude Opus 5.6
        let crisp = responsive && mix.elementScroll
        for j in loom[0].indices {
            var fibre = loom[0][j], seam: (p: CGPoint, s: CGFloat)?
            for i in beads.indices {
                let bead = beads[i]
                if bead.start || i == 0 {
                    dress(fibre.band, coat: fibre.coat, core: fibre.core > 0, in: image)
                    fibre = loom[bead.mood.rawValue][j]; seam = nil
                }
                // Age alone. It arrives within a few frames, holds, and thins to nothing.
                let u = bead.age / bead.life, x = min(1, u * fibre.haste), left = 1 - x * x * (3 - 2 * x)
                // V4 opens from almost nothing, so the light always comes to a point behind the arrow.
                let dawn: CGFloat = charged ? 0.06 + bead.age / 0.05 : 0.4 + bead.age / 0.045
                var half = CGFloat(bead.girth[j]) * left * min(1, dawn)
                let open = min(1, bead.age / 0.05)
                var out = CGFloat(bead.side[j]) * open * (2 - open), glint: CGFloat = 0
                // Nothing by the pointer, full height just behind it, and smooth well before it dries.
                // The strands that share the middle share one ridge, so the sheath stays on its beam.
                var rough: CGFloat = 0
                let main = fibre.reach < 4, strand = main ? 0 : j
                if crisp, bead.zest > 0, bead.mood == .cool || bead.mood == .surge {
                    let rise = Self.ease(bead.age, 0.018, 0.07), calm = Self.ease(u, 0.2, 0.62)
                    if mix.freshTrail {
                        // Scratch only the fresh head. The earlier glow and
                        // the settled, smooth tail stay on the exact track.
                        let behind = max(0, travel - bead.travel)
                        let pulse = Self.ease(behind,3,13) * (1-Self.ease(behind,49,118))
                        let spark = Self.ease(bead.age,0.002,0.018) * (1-Self.ease(bead.age,0.054,0.14))
                        rough = pulse * spark * min(1, 2.5 * bead.zest)
                    } else {
                        rough = rise * (1 - calm) * min(1, 2.5 * bead.zest)
                    }
                    out *= 1 + (main ? 0.3 : 0.55) * rough * Self.shoulder(bead.travel / 39, 163 + strand)
                }
                if jet, bead.zest > 0 {
                    // Each strand catches the light one slice after the last, so a crest is a V.
                    // The middle stays on the path. The outer strands open away from it with age.
                    glint = glints[max(0, i - j)]
                    half *= 1 + 0.5 * glint
                    // "Etching" at the head only. Keep the deposited centre line
                    // still and let each outer filament cool on its own clock.
                    // Latest has the ridge instead, which holds still.
                    if responsive, !crisp, j > 0, bead.age < 0.14, bead.mood == .cool || bead.mood == .surge {
                        let spark = 1 - Self.ease(bead.age, 0.024, 0.14)
                        let cell = Int(bead.travel / 9)
                        let step = Int(bead.age * 33)
                        let kick = 2 * Self.grain(cell, j * 113 + step) - 1
                        out += kick * (4 + CGFloat(j)) * spark * bead.zest * min(1, open * 2.5)
                    }
                    if fibre.reach >= 4 {
                        // Loops already peel a long way out, so there this mostly stands aside.
                        let bloom: CGFloat = 0.9 / (1 + (abs(bead.lift.dx) + abs(bead.lift.dy)) / 30)
                        out *= 1 + bloom * bead.zest * u * (2 - u) + 0.3 * glint
                    }
                }
                var at = CGPoint(x: bead.p.x + bead.normal.dx * out, y: bead.p.y + bead.normal.dy * out)
                if j > 0 && bead.lift != .zero {
                    let peel = CGFloat(j * j) * (1.0 / 16) * u * (2 - u)
                    at.x += bead.lift.dx * peel
                    at.y += bead.lift.dy * peel
                    // A burst passes through the ribbons and throws them out as it goes by.
                    if shock.push > 0.5 { shove(&at, settled: min(1, bead.age / 0.12)) }
                }
                // V6's fire lifts as it cools, the wisps most of all. Its flames replace the lava marks.
                if jet, fibre.band > 3 { at.y -= 3.5 * CGFloat(j + 1) * u * u }
                if !jet, j == 0, fibre.grit > 0 {
                    // Before the check below, because burn marks outlast the lava that made them.
                    if let seam { sear(seam.p, at, from: seam.s, to: bead.travel, girth: CGFloat(bead.girth[0]), half: half, u: u, in: image) }
                    seam = (at, bead.travel)
                }
                guard half > 0.03 else {
                    dress(fibre.band, coat: fibre.coat, core: fibre.core > 0, in: image)
                    continue
                }
                widest = max(widest, half)
                let core: CGFloat = half * fibre.core * max(0, 1 - u) * (1 + 0.6 * glint)
                var slice = Slice(p: at, half: half, core: core, spare: bead.spare)
                if rough > 0.01 {
                    // Tallest at the tops and bottoms of the weave, where the curves were roundest.
                    slice.rough = rough
                    slice.crest = main ? 2.1 : min(7.5, 2.4 + 0.34 * abs(out))
                    slice.mark = Int(bead.travel * 8) &+ strand &* 7919
                    if mix.freshTrail {
                        let phase = Int(min(0.083,bead.age)*26+Self.grain(slice.mark,31))
                        slice.mark = slice.mark &+ phase &* 313
                    }
                    cragged = true
                }
                line.append(slice)
            }
            dress(fibre.band, coat: fibre.coat, core: fibre.core > 0, in: image)
        }
    }
    /// The marks on one stretch of the lava river: cracks cut through to the dull crust, slanted
    /// orange and gold stripes, and scorches beside it that smoulder after the rest has cooled.
    /// About one every 23 points, unevenly spaced. — Claude Opus 5.6
    private func sear(_ a: CGPoint, _ b: CGPoint, from s0: CGFloat, to s1: CGFloat, girth: CGFloat, half: CGFloat, u: CGFloat,
                      in image: Frame) {
        let dx = b.x - a.x, dy = b.y - a.y, long = hypot(dx, dy)
        guard s1 > s0, long > 0.5 else { return }
        let way = CGVector(dx: dx / long, dy: dy / long), red = image.tube(4), cell: CGFloat = 23
        let scorch: CGFloat = min(1, 0.2 + 3 * u) * (1 - Self.ease(u, 0.62, 1)), heat: CGFloat = 1 - Self.ease(u, 0.2, 0.64)
        for k in Int(floor(s0 / cell))...Int(floor(s1 / cell)) {
            let s: CGFloat = (CGFloat(k) + 0.8 * Self.grain(k, 21)) * cell
            guard s > s0, s <= s1 else { continue }
            let t = (s - s0) / (s1 - s0), x = a.x + dx * t, y = a.y + dy * t
            let pick = Self.grain(k, 22), size = 0.55 + 0.9 * Self.grain(k, 23), side: CGFloat = Self.grain(k, 24) < 0.5 ? -1 : 1

            if rims {
                let off: CGFloat = side * girth * (0.8 + 0.8 * pick), run: CGFloat = 6 + 12 * size, flick: CGFloat = off + side * 4 * size
                let heel = CGPoint(x: x - way.dy * off - way.dx * run, y: y + way.dx * off - way.dy * run)
                let toe = CGPoint(x: x - way.dy * flick + way.dx * run, y: y + way.dx * flick + way.dy * run)
                Self.leaf(heel, toe, (0.9 + 0.55 * girth * size) * scorch, into: red.edge)
            }

            guard half > 1.2, pick < 0.85 else { continue }
            // Straight across the river plus some slant, so one half-width always spans one bank.
            let lean: CGFloat = 2.2 * (Self.grain(k, 25) - 0.5)
            let cross = CGVector(dx: (way.dx * lean - way.dy) * half, dy: (way.dy * lean + way.dx) * half)
            if pick < 0.45 {
                Self.leaf(CGPoint(x: x - cross.dx * 0.84, y: y - cross.dy * 0.84), CGPoint(x: x + cross.dx * 0.84, y: y + cross.dy * 0.84),
                          (0.9 + 1.1 * size) * min(1, half / 3), cut: true, into: red.body)
            } else if heat > 0.05 {
                let gold = pick > 0.67, tube = image.tube(gold ? 6 : 5), lick: CGFloat = side * (1.1 + 0.7 * size)
                let root = CGPoint(x: x - cross.dx * 0.7 * side, y: y - cross.dy * 0.7 * side)
                let tip = CGPoint(x: x + cross.dx * lick, y: y + cross.dy * lick), thick: CGFloat = (0.7 + 1.1 * size) * heat
                Self.leaf(root, tip, thick, into: tube.body)
                if gold { Self.leaf(root, tip, thick * 0.5, into: tube.core) }
            }
        }
    }
    private func draw(_ r: Rune, in image: Frame) {
        let u = r.age / r.span, left = 1 - u, level = Self.ease(u, 0, 0.16) * (1 - Self.ease(u, 0.5, 1))
        guard level > 0.03 else { return }
        // Bare shapes, drawn a little heavier than when each had a rim and a glow of its own.
        let size = r.radius * (1.04 - 0.2 * left * left * left), half = 2.4 * r.power * level, angle = r.turn + r.spin * r.age
        // Spiral arms trail behind the way they turn.
        let lag: CGFloat = r.spin > 0 ? -1 : 1
        trace(r.form, r.p, size, points: r.points, at: angle, lag: lag, half: half, r.band, r.mate, image)
        guard r.inner >= 0 else { return }
        trace(r.inner, r.p, size * 0.58, points: r.points, at: -angle, lag: -lag, half: half * 0.7, r.mate, r.band, image)
    }
    private func trace(_ form: Int, _ p: CGPoint, _ r: CGFloat, points n: Int, at angle: CGFloat, lag: CGFloat, half: CGFloat,
                       _ band: Int, _ mate: Int, _ image: Frame) {
        switch form {
        case 0: // A broken ring, and a finer one inside turning against it.
            let count = 3 + n % 3, gap = Self.circle / CGFloat(count)
            for i in 0..<count {
                let begin = CGFloat(i) * gap
                arc(p, r, 0, from: angle + begin, sweep: gap * 0.74, half: half, steps: 8)
                dress(band, coat: 0, core: true, in: image)
                arc(p, r * 0.87, 0, from: begin - angle * 1.4, sweep: gap * 0.5, half: half * 0.55, steps: 5)
                dress(mate, coat: 0, core: false, in: image)
            }
        case 1: // A star, each point joined to one further round.
            let hop = max(2, n * 2 / 5), gap = Self.circle / CGFloat(n), tube = image.tube(band)
            for i in 0..<n {
                let a = angle + CGFloat(i) * gap, b = a + CGFloat(hop) * gap
                let from = CGPoint(x: p.x + cos(a) * r, y: p.y + sin(a) * r), to = CGPoint(x: p.x + cos(b) * r, y: p.y + sin(b) * r)
                Self.leaf(from, to, half, into: tube.body)
                Self.leaf(from, to, half * 0.4, into: tube.core)
            }
        case 2: // Petals.
            let gap = Self.circle / CGFloat(n)
            for i in 0..<n {
                arc(p, r * 0.56, 0.78, from: angle + CGFloat(i) * gap, sweep: gap, half: half, steps: 6)
                dress(i % 2 == 0 ? band : mate, coat: 0, core: true, in: image)
            }
        case 3: // Spiral arms.
            let count = 2 + n % 4, gap = Self.circle / CGFloat(count)
            for i in 0..<count {
                for k in 0...8 {
                    let t = CGFloat(k) / 8, a: CGFloat = angle + CGFloat(i) * gap + lag * 2.4 * t, far: CGFloat = r * (0.22 + 0.84 * t)
                    let thick: CGFloat = half * 5.2 * t * (1 - t)
                    line.append(Slice(p: CGPoint(x: p.x + cos(a) * far, y: p.y + sin(a) * far), half: thick, core: thick * 0.3))
                }
                dress(i % 2 == 0 ? band : mate, coat: 0, core: true, in: image)
            }
        default: // Long and short ticks round two half rings.
            let count = n * 2, gap = Self.circle / CGFloat(count)
            for i in 0..<count {
                let a = angle + CGFloat(i) * gap, x = cos(a) * r, y = sin(a) * r, far: CGFloat = i % 2 == 0 ? 1.16 : 1.04
                spike(CGPoint(x: p.x + x * far, y: p.y + y * far), CGPoint(x: p.x + x * 0.94, y: p.y + y * 0.94), half * 0.9,
                      i % 2 == 0 ? band : mate, image)
            }
            for i in 0..<2 {
                arc(p, r * 0.9, 0, from: CGFloat(i) * 3.1416 - angle, sweep: 2.8, half: half * 0.6, steps: 10)
                dress(mate, coat: 0, core: false, in: image)
            }
        }
    }
    private func draw(_ f: Flame, in image: Frame) {
        let u = f.age / f.span, rise = Self.ease(u, 0, 0.3), left = 1 - Self.ease(u, 0.3, 1)
        let tall = f.tall * (0.45 + 0.55 * rise) * (0.6 + 0.4 * left), wide = f.wide * rise * left
        guard wide > 0.12 else { return }
        if jet {
            // Two curves for each colour, where V4 has fourteen. Here `lean` is in points.
            let bend: CGFloat = f.lean + 4 * sin(f.sway - f.age * 13), foot = CGPoint(x: f.p.x, y: f.p.y - 16 * u * u)
            // A quick reversal may put the pointer in a still-burning flame.
            // Thin it before it reaches the tip, including its bent outer rim.
            let d = f.direction
            let clearance = tall * 1.12
            // Only a flame pointing towards the tip needs its full length
            // reserved. Backward tongues can burn along the fresh path.
            let fade: CGFloat
            if mix.elementScroll && touching {
                let dx = hearth.x-foot.x, dy = hearth.y-foot.y
                let along = min(clearance,max(0,dx*d.dx + dy*d.dy))
                let distance = hypot(dx-d.dx*along,dy-d.dy*along)
                let rim = 10 + 1.7*wide + abs(bend)
                fade = Self.ease(distance,rim,rim+10)
            } else {
                fade = elemental && touching ? Self.ease(hypot(foot.x - hearth.x, foot.y - hearth.y), 18 + clearance, 37 + clearance) : 1
            }
            let wide = wide * fade
            if rims { tongue(foot, tall * 1.12, wide * 1.7, bend, along: d, into: image.tube(4).edge) }
            tongue(foot, tall, wide, bend, along: d, into: image.tube(4).body)
            tongue(foot, tall * 0.76, wide * 0.64, bend * 0.7, along: d, into: image.tube(5).body)
            if left > 0.4 { tongue(foot, tall * 0.48, wide * 0.34, bend * 0.4, along: d, into: image.tube(6).body) }
            return
        }
        for k in 0...6 {
            let t = CGFloat(k) / 6
            let sway: CGFloat = sin(f.sway + t * 2.8 - f.age * (charged ? 7 : 11)), lick = sway * (charged ? 3 : 4.2) * t
            let x: CGFloat = f.p.x + f.lean * tall * t * t + lick, y: CGFloat = f.p.y - 9 * u * u - tall * t
            // V4's stand in the open, where a flat foot would show. They come to a point below too.
            let half: CGFloat = wide * (1 - t) * (charged ? 0.12 + 2.3 * t : 0.55 + 1.5 * t)
            line.append(Slice(p: CGPoint(x: x, y: y), half: half, core: 0))
        }
        measure()
        // Red outside, orange within, gold at the heart. The heart goes out first.
        let skinTube = image.tube(f.blue ? 1 : 4)
        if !charged { skin(4.2, into: skinTube.halo) }
        if rims { skin(1.7, into: skinTube.edge) }
        skin(1, into: skinTube.body)
        if f.blue {
            skin(0.4 * left, into: skinTube.core)
        } else {
            skin(0.66, into: image.tube(5).body)
            skin(0.38 * left, into: image.tube(6).body)
            skin(0.17 * left * left, into: skinTube.core)
        }
        line.removeAll(keepingCapacity: true)
    }
    /// A tapered jet with five tongues climbing off it. V6–11 rise vertically.
    /// Latest also carries the whole jet along the draft above the pointer.
    /// — Claude Opus 5.6
    private func plume(_ image: inout Frame) {
        let power: CGFloat = thrust * sqrt(Self.gain(mix.recording)), t = pulse
        let foot = CGPoint(x: nozzle.x + 1, y: nozzle.y - 8)
        let throb: CGFloat = 1 + 0.07 * sin(t * 23) + 0.1 * Self.rough(t * 9, 31)
        let tall: CGFloat = 46 * power * throb, wide: CGFloat = 6.4 * power * (1 - 0.1 * sin(t * 17))
        let bend: CGFloat = power * (responsive ? 7 * Self.rough(t * 4.6, 33) + 2.4 * sin(t * 13) : 4.5 * Self.rough(t * 3.1, 33))
        let red = image.tube(4), orange = image.tube(5), gold = image.tube(6)
        if rims { tongue(foot, tall * 1.08, wide * 1.65, bend, plume: draft.curve, into: red.edge) }
        tongue(foot, tall, wide, bend, plume: draft.curve, into: red.body)
        tongue(foot, tall * 0.8, wide * 0.7, bend * 0.8, plume: draft.curve, into: orange.body)
        tongue(foot, tall * 0.6, wide * 0.44, bend * 0.5, plume: draft.curve, into: gold.body)
        tongue(foot, tall * 0.46, wide * 0.16, bend * 0.3, plume: draft.curve, into: gold.core)
        if responsive {
            // Asymmetric split into two faster, shorter jets. Both tongues
            // share the heat of the core but rise and break at different rates.
            for side: CGFloat in [-1, 1] {
                let flare = Self.rough(t * (6 + side), side > 0 ? 29 : 91)
                let origin = CGPoint(x: foot.x + side * wide * 0.51, y: foot.y - tall * 0.06)
                let h = tall * (0.56 + 0.26 * flare)
                let drift = side * wide * (0.82 - 0.36 * flare) + 0.58 * bend
                tongue(origin, h, wide * 0.54, drift, plume: draft.curve, into: red.body)
                tongue(origin, h * 0.72, wide * 0.31, drift * 0.64, plume: draft.curve, into: orange.body)
            }
        } else {
            for k in 0..<3 {
                let n = CGFloat(k), up: CGFloat = 0.14 + 0.13 * n + 0.012 * sin(t * 19)
                let w: CGFloat = wide * (0.34 - 0.08 * n), h: CGFloat = tall * 0.05, x = foot.x, y: CGFloat = foot.y - tall * up
                gold.core.move(to: CGPoint(x: x, y: y + h))
                gold.core.addLine(to: CGPoint(x: x + w, y: y))
                gold.core.addLine(to: CGPoint(x: x, y: y - h))
                gold.core.addLine(to: CGPoint(x: x - w, y: y))
                gold.core.closeSubpath()
            }
        }
        for k in 0..<5 {
            // Each climb draws its own side and size, so the fire never repeats.
            let beat: CGFloat = t * 2.3 + CGFloat(k) * 0.2, cycle = floor(beat), u = beat - cycle, id = Int(cycle) * 5 + k
            let side: CGFloat = 2 * Self.grain(id, 35) - 1
            let size: CGFloat = sin(CGFloat.pi * u) * power * (0.7 + 0.6 * Self.grain(id, 36))
            let x: CGFloat = foot.x + side * wide * (0.9 + 0.5 * u) + 0.6 * bend * u, y: CGFloat = foot.y - tall * (0.12 + 0.72 * u)
            let lean: CGFloat = 4 * side + 3 * sin(t * 13 + CGFloat(k) * 2)
            tongue(CGPoint(x: x, y: y), 17 * size, 2.9 * size, lean, plume: draft.curve, into: red.body)
            tongue(CGPoint(x: x, y: y), 12 * size, 1.8 * size, lean * 0.7, plume: draft.curve, into: orange.body)
        }
        let hot = CGPoint(x:foot.x, y:foot.y - 20 * power)
        let outer = CGPoint(x:foot.x, y:foot.y - 32 * power)
        image.glows.append((draft.curve?.point(hot) ?? hot, mix.freshTrail ? 14 : 38, min(1, 0.6 * power), 5))
        image.glows.append((draft.curve?.point(outer) ?? outer, mix.freshTrail ? 20 : 54, min(1, 0.35 * power), 4))
    }
    /// How far the burst has got from the middle, and how hard it still pushes.
    private func blast() -> (at: CGFloat, push: CGFloat) {
        guard let e = echoes.first(where: { $0.big }) else { return (0, 0) }
        let left = 1 - e.age / Echo.span, start = hypot(e.shape[0].x, e.shape[0].y)
        if e.reach > 0 { return (e.reach * (1 - left * left * left), min(34,loop * 0.26) * left) }
        return (start * (1 + e.grow * (1 - left * left * left)), min(34,loop * 0.26) * left)
    }
    private func shove(_ at: inout CGPoint, settled: CGFloat) {
        let x = at.x - heart.x, y = at.y - heart.y, far = hypot(x, y), k = (far - shock.at) / 42
        guard far > 1, abs(k) < 1 else { return }
        let bump = 1 - k * k, push: CGFloat = shock.push * bump * bump * settled / far
        at.x += x * push; at.y += y * push
    }
    /// The storm thins out close to the pointer, so there is always a small clearing round it.
    private func pocket(_ p: CGPoint) -> CGFloat { Self.ease(hypot(p.x - hearth.x, p.y - hearth.y), 9, 28) }

    /// V6's storm, all of it. The softness is gradients, which cost no path. The beams are the one
    /// thing here in the shared glow and rim. They turn slowly, so taking turns does not show, and
    /// the widest gradient always reaches past them, which keeps `extent` right on the frames when
    /// they are left alone. — Claude Opus 5.6
    private var showJourney: Bool { stories && (journey?.fade ?? 0) > 0.015 }
    private func tempestWaves(_ image: Frame) {
        let elapsed = woven ? scatter.eightTime : scatter.duration
        // The extra discharge builds over a longer moving gesture.
        // At full charge the peak and all subsequent stages match.
        let age = softerBlue ? elapsed * (0.38 + 0.62 * Self.ease(elapsed, 1, 10)) : elapsed
        let eight = woven || (mix.evolvingSpells && stroke.infinity)
        // A slow, deliberate eight is still casting. Fade the light
        // as the brush stops, without reducing the earned radius.
        let pace = Self.ease(tempo,12,75)
        let motion = mix.evolvingSpells && stroke.infinity ? max(pace,0.82*Self.ease(tempo,0,6)) : pace
        let energy = (1-exp(-age/3)) * min(1,vigour) * motion
        if energy > 0.035 { drawOutburst(image, energy:energy, duration:age, infinity:eight) }
    }

    private func tempest(_ image: inout Frame) {
        if showJourney, let sky = journey { drawJourney(sky,in:&image) }
        if freestyle && !streaking {
            tempestWaves(image)
            return
        }
        for e in echoes {
            draw(e, in: image)
            guard e.big && image.sky == nil else { continue }
            let left = 1 - e.age / Echo.span, flash: CGFloat = Self.ease(e.age, 0, 0.08) * left * left * left
            let glare: CGFloat = min(400, breadth * (1.3 - 0.45 * left))
            image.blooms.append((e.p, glare, 0.85 * flash, e.band > 3 ? 6 : 0))
        }
        for z in arcs {
            draw(z, in: image)
            // Where lightning lands there is a spark of light.
            guard z.free, z.band < 4, image.blooms.count < 4 else { continue }
            let size: CGFloat = min(loop*0.5,18 + 8 * z.width), shine: CGFloat = 0.8 * (1 - z.age / z.span) * pocket(z.b)
            image.blooms.append((z.b, size, shine, z.band))
        }
        guard storm > 0 else { return }
        let hot = recording, deep = hot ? 4 : 1, main = hot ? 5 : 0, beyond = max(loop * 0.05, breadth - loop)
        // A slow roll of brightness, too gentle and too slow to flicker.
        let roll: CGFloat = 0.82 + 0.18 * Self.rough(gale * 2, 61)
        let haze: CGFloat = loop + 1.6 * beyond, star: CGFloat = min(loop, (18 + 0.45 * min(loop, 120)) * (1 + 1.1 * brim))
        let shine: CGFloat = storm * (0.4 + 0.55 * brim)
        if image.sky == nil {
            image.glows.append((heart, haze, 0.75 * storm * roll, deep))
            image.blooms.append((heart, star, shine, main))
        }

        guard storm > 0.1 else { return }
        let family = image.tube(deep), ray = image.tube(main)
        let slots: CGFloat = (image.sky == nil ? 3 + 6 * storm : 2) * (1 - 0.6 * strain), flash: CGFloat = shock.push / 34
        for k in 0..<Int(ceil(slots)) {
            // Each beam opens, sweeps round a little and closes, then comes back somewhere else.
            let beat: CGFloat = gale * 0.5 + CGFloat(k) * 0.382, cycle = floor(beat), u = beat - cycle, id = Int(cycle) * 16 + k
            let swell: CGFloat = sin(CGFloat.pi * u) * min(1, slots - CGFloat(k))
            let angle: CGFloat = Self.circle * Self.grain(id, 52) + sense * 1.4 * u, x = cos(angle), y = sin(angle)
            let near: CGFloat = 0.36 + 0.48 * Self.grain(id, 79)
            let most: CGFloat = beyond * (0.65 + 0.45 * Self.grain(id, 53)), drawn: CGFloat = 1 - 0.3 * brim + 0.4 * flash
            let reach: CGFloat = most * (0.4 + 0.6 * swell) * drawn
            let rim = 1 + reach / max(1,loop)
            let a: CGPoint, b: CGPoint
            if footprint.strip {
                // Send alternating pulses from end to end along the stroke.
                // They spread sideways as the charge climbs. — GPT-6.3 Astra
                let along: CGFloat = k.isMultiple(of: 2) ? 1 : -1
                let s = along * (2 * u - 1)
                let width: CGFloat = (0.3 + 0.7 * storm) * y
                a = footprint.point(s, width * swell)
                b = footprint.point(s + along * (1 - u) * (0.5 + 0.7 * near), -width * swell)
            } else if infinite, image.sky != nil, let fit = journey?.fit {
                // Stay on the rim of the portal, which now moves between laps.
                a = fit.map(CGPoint(x: x * 0.85, y: y * 0.85))
                b = fit.map(CGPoint(x: x * rim, y: y * rim))
            } else {
                let inner = image.sky == nil ? near : 0.85
                a = footprint.point(x * inner,y * inner)
                b = footprint.point(x * rim,y * rim)
            }
            let soft: CGFloat = min(loop*0.24,7 + 9 * Self.grain(id,54)) * swell * storm * pocket(a)
            guard soft > 0.4 else { continue }
            if auras { Self.leaf(a, b, soft, into: family.halo) }
            if rims { Self.leaf(a, b, soft * 0.36, into: family.edge) }
            Self.leaf(a, b, 0.1 * soft, into: ray.body)
        }
    }
    /// One wave, drawn through the points of his lap and the places half way between them. It is
    /// thinnest where the lap closed, which is where the pointer was.
    private func draw(_ e: Echo, in image: Frame) {
        let u = e.age / Echo.span, left = 1 - u, out = 1 - left * left * left, hot = e.band > 3
        let turn = e.spin * out, c = cos(turn), s = sin(turn), last = 2 * e.shape.count - 2
        guard last > 1 else { return }
        // Thunder is ragged and keeps cracking. Fire heaves in and out.
        let crack = e.seed + Int(e.age * 16), loose: CGFloat = min(1, 3 * out) * (e.big ? 0.1 : 0.06)
        for ring in 0..<(e.big ? 2 : 1) {
            let share: CGFloat = ring == 0 ? 1 : 0.6
            let size: CGFloat = 1 + e.grow * out * share, thick: CGFloat = e.width * left * sqrt(left) * share
            for i in 0...last {
                let t = CGFloat(i) / CGFloat(last)
                let q = i % 2 == 0 ? e.shape[i / 2] : Self.middle(e.shape[i / 2], e.shape[i / 2 + 1])
                let stray: CGFloat = hot ? Self.rough(CGFloat(i) * 0.6 + e.age * 5, e.seed + ring) : 2 * Self.grain(i, crack + ring * 97) - 1
                let k = size * (1 + loose * stray)
                let p = CGPoint(x: e.p.x + (q.x * c - q.y * s) * k, y: e.p.y + (q.x * s + q.y * c) * k)
                let half: CGFloat = thick * sin(CGFloat.pi * t) * (0.5 + Self.grain(i, e.seed)) * pocket(p)
                line.append(Slice(p: p, half: half, core: half * 0.4))
            }
            let band = ring == 0 ? e.band : (hot ? 6 : 1)
            dress(band, coat: 0, core: e.big, sharp: !hot, in: image)
        }
    }
    /// Lightning is there at once, then finds a new way across about eighteen times a second while it
    /// fades. It never blinks off and on. Fire climbs out in one curl and lets go of its root.
    private func draw(_ z: Arc, in image: Frame, discharge: Bool = false) {
        let u = z.age / z.span, hot = z.band > 3, dx = z.b.x - z.a.x, dy = z.b.y - z.a.y, long = max(1, hypot(dx, dy))
        // The initial contact jumps between a few branching paths. The last
        // path then relaxes continuously for the rest of this click's afterglow.
        let crackle = discharge && responsive && !hot
        let attack: CGFloat = crackle ? 1 - Self.ease(z.age, 0.036, 0.225) : 1
        let steps = crackle ? 9 : min(10, 4 + Int(long / 32))
        // Keep the live electricity. Some forks hold their course, then
        // snap just once, instead of all the paths crawling in lockstep.
        let jump = elemental && z.seed.isMultiple(of: 3) ? (u > 0.43 ? 1 : 0) : Int(z.age * 18)
        let seed = hot ? z.seed : z.seed + (crackle ? min(3, Int(z.age * 39)) * 61 : jump)
        let head: CGFloat = hot ? Self.ease(u, -0.15, 0.4) : min(1, 0.35 + z.age / 0.045)
        let root: CGFloat = hot ? 0.75 * Self.ease(u, 0.4, 1) : 0
        let level: CGFloat = z.width * (hot ? 1 - u * u * u : 1 - u * u), curl = CGFloat(z.seed % 7) - z.age * 10
        let jag = z.jag * (crackle ? 0.05 + 1.45 * attack : 1)
        let ax = -dy / long * jag, ay = dx / long * jag
        for i in 0...steps {
            let s = CGFloat(i) / CGFloat(steps), t = root + (head - root) * s, arch: CGFloat = sin(CGFloat.pi * t)
            // Held at both ends when it joins two places. The far end of a free one whips about.
            let grip: CGFloat = min(1, 5 * t * (1 - t) + (z.free ? 0.5 * t : 0))
            let stray: CGFloat = hot ? sin(5.5 * t + curl) * t : (2 * Self.grain(i, seed) - 1) * grip
            let p = CGPoint(x: z.a.x + dx * t + z.bow.dx * arch + ax * stray, y: z.a.y + dy * t + z.bow.dy * arch + ay * stray)
            var shape: CGFloat = 1 - 0.9 * s
            if hot { shape = 1.3 * (1 - s) * (0.2 + 2.4 * s) } else if !z.free { shape = 0.6 + 0.4 * abs(2 * s - 1) }
            let half: CGFloat = level * shape * pocket(p)
            line.append(Slice(p: p, half: half, core: half * 0.45))
        }
        if hot {
            measure()
            let gold = image.tube(6)
            skin(1, into: image.tube(z.band).body); skin(0.58, into: gold.body); skin(0.26, into: gold.core)
            line.removeAll(keepingCapacity: true)
            return
        }
        let knee = line[2].p, elbow = line[3].p
        dress(z.band, coat: 0, core: true, sharp: !crackle || attack > 0.35, in: image)
        guard z.free else { return }
        func limb(_ q: CGPoint, _ k: Int) {
            let side: CGFloat = k == 0 ? 1 : -1, angle: CGFloat = atan2(dy, dx) + side * (0.45 + 0.6 * Self.grain(k, z.seed))
            let far: CGFloat = long * (0.2 + 0.22 * Self.grain(k + 2, z.seed)), x = cos(angle), y = sin(angle)
            for i in 0...3 {
                let t = CGFloat(i) / 3, stray: CGFloat = i == 0 ? 0 : 0.5 * jag * (2 * Self.grain(i + 20 * (k + 1), seed) - 1)
                let p = CGPoint(x: q.x + x * far * t - y * stray, y: q.y + y * far * t + x * stray)
                let half: CGFloat = 0.55 * level * (1 - t) * pocket(p)
                line.append(Slice(p: p, half: half, core: half * 0.45))
            }
            dress(z.band, coat: 0, core: true, sharp: !crackle || attack > 0.35, in: image)
        }
        limb(knee, 0); limb(elbow, 1)
    }
    /// A solar prominence grows from two feet on the outside of a turn.
    /// A fast head climbs the arch first. The cooler strands slip behind it,
    /// narrow and unravel at the top. The feet stay where the turn happened.
    private func prominence(_ m: Mote, in image: Frame) {
        guard recording, mix.prominences else { return }
        let u = m.age / m.span
        let raise = Self.ease(u,0,0.38)
        let fade = 1 - Self.ease(u,0.31,1)
        let height = m.size * (0.26 + 0.74 * raise + 0.14 * u)
        let peel = Self.ease(u,0.43,1)
        let side: CGFloat = m.sway < 0 ? -1 : 1
        let dx = m.v.dx, dy = m.v.dy
        let weight = (0.75 + 0.025 * m.size) * fade
        var arc: [(CGPoint,CGFloat)] = []
        arc.reserveCapacity(16)
        for k in 0..<3 {
            let strand = CGFloat(k)
            let end = min(1,max(0,u * 2.9 - 0.06 * strand))
            let start = peel * (0.66 + 0.11 * strand)
            guard end > start + 0.02 else { continue }
            arc.removeAll(keepingCapacity:true)
            for i in 0...15 {
                let s = CGFloat(i) / 15, t = start + s * (end - start)
                let a = t * CGFloat.pi, rise = sin(a)
                let braid = sin(3 * a - 8 * u + 2.1 * strand + abs(m.sway))
                let out = height * rise * (1 - 0.072 * strand + 0.047 * braid)
                let curl = side * height * (cos(a) * (0.16 + 0.21 * rise) + 0.08 * rise * braid)
                let p = CGPoint(x:m.p.x + dx * out - dy * curl, y:m.p.y + dy * out + dx * curl - 13 * u * u)
                let width = weight * (k == 0 ? 1 : 0.44) * (1.03 + 0.18 * braid)
                let taper = min(1,min(s * 6,(1 - s) * 7))
                arc.append((p,width * taper * pocket(p)))
            }
            let fire = image.tube(k == 0 ? 5 : (k == 1 ? 6 : 4))
            WandPointerTrail.ribbon(arc,1,.zero,into:fire.body)
            WandPointerTrail.ribbon(arc,2.15,.zero,into:fire.edge)
            if k == 0 {
                WandPointerTrail.ribbon(arc,4.5,.zero,into:fire.halo)
                WandPointerTrail.ribbon(arc,0.36,.zero,into:fire.core)
            }
        }
    }

    /// Hot sap follows the grain of the vine. Leave the tip and the
    /// silhouette of each leaf clear. Reuse the ordinary fire passes.
    private func drawKindling(_ image: Frame) {
        var seam = [(CGPoint,CGFloat)]()
        // A new stroke, another material, a dried slice or the pointer ends
        // a run. Draw what it had, so old sap cools where it was laid. A
        // faint slice can dry before the stronger ones on either side, and
        // sap must not leap that gap. — Claude Opus 5.6
        func finish() {
            if seam.count > 1 { image.filament(seam,band:5,core:0.24) }
            seam.removeAll(keepingCapacity:true)
        }
        for b in beads.suffix(70) {
            if b.start { finish() }
            guard b.mood == .vine, b.age < b.life, !near(b.p,17) else { finish(); continue }
            let phase = 0.103*b.travel - 7*gale
            let wave = sin(phase)
            let width = 0.75 * (1-b.age/b.life) * sqrt(Self.gain(mix.recording))
            let offset = 3.2 + 1.7*wave
            let p = CGPoint(x:b.p.x + b.normal.dx*offset, y:b.p.y + b.normal.dy*offset)
            seam.append((p,width*(0.92+0.42*wave)))
            if wave > 0.80 && seam.count.isMultiple(of:3) {
                let tip = CGPoint(x:p.x+3*cos(phase), y:p.y-13*width)
                let bend = CGPoint(x:p.x-3,y:p.y-5*width)
                image.filament([(p,width),(bend,1.4*width),(tip,0.03)],band:5,core:0.2)
            }
        }
        finish()
    }

    /// One discharge, fixed to the turning point, forks as the leading
    /// charge flies on. Its kinks belong to the bolt, never the next frame.
    private func lightning(_ m: Mote, from root: CGPoint, width: CGFloat, in image: Frame) {
        let dx = m.p.x-root.x, dy = m.p.y-root.y
        let length = hypot(dx,dy)
        guard length > 2 else { return }
        let seed = Int(m.sway*65536)
        let nx = -dy/length, ny = dx/length
        func at(_ along: CGFloat, _ across: CGFloat) -> CGPoint {
            CGPoint(x:root.x+dx*along+nx*across, y:root.y+dy*along+ny*across)
        }
        var spine = [(CGPoint,CGFloat)]()
        let jitter = min(13,length*0.12)
        let open = mix.roaming
        let first = open ? Int(Self.grain(76,seed)*3.99) : 2
        let middle = open ? 4 + Int(Self.grain(77,seed)*2.99) : 5
        let last = open ? 7 + Int(Self.grain(78,seed)*1.99) : 7
        for i in 0...10 {
            let t = CGFloat(i)/10
            let drift = (2*Self.grain(i,seed)-1)*jitter*sin(.pi*t)
            let p = at(t,drift)
            let r = width*(1-0.82*t)
            spine.append((p,near(p,12) ? 0 : r))
            if length > 16 && (i == first || i == middle || i == last) {
                let reverse = open ? Self.grain(i+19,seed)<0.5 : i == middle
                let side: CGFloat = reverse ? -1 : 1
                let reach = side * length * (0.12 + Self.grain(i+40,seed)*0.21)
                let elbow = at(t+0.08,drift+reach*0.48)
                let end = at(t+(open ? 0.09+0.29*Self.grain(i+35,seed) : 0.24),drift+reach)
                if !near(p,12) && !near(elbow,12) && !near(end,12) {
                    let joint = at(t+0.16,drift+reach*0.51)
                    image.filament([(p,0.70*r),(elbow,0.45*r),(joint,0.37*r),(end,0.04)],band:0,core:0.27)
                    Self.tear(elbow,at(t+0.05,drift+reach*0.91),0.36*r,into:image.tube(1).body)
                }
            }
        }
        image.filament(spine,band:1,core:0.55)
    }
    private func draw(_ m: Mote, in image: Frame) {
        if m.kind == .airborne { return }
        if m.kind == .prominence { prominence(m,in:image); return }
        let u = m.age / m.span, ember = m.kind == .ember
        var r = m.size * (1 - u * u)
        if ember { r *= 0.78 + 0.22 * sin(m.sway + m.age * 21) }
        guard r > 0.08 else { return }
        let speed = hypot(m.v.dx, m.v.dy)
        let x = speed > 1 ? m.v.dx / speed : 0, y = speed > 1 ? m.v.dy / speed : -1
        if m.kind == .filament {
            if let root = m.root { lightning(m,from:root,width:r,in:image); return }
            let length = min(48, speed * min(m.age, 0.07))
            guard length > 0.5, !near(m.p, 10) else { return }
            let a = CGPoint(x:m.p.x-x*length, y:m.p.y-y*length)
            let beam = image.tube(m.band)
            if mix.trailTransitions, m.band < 2, !nature {
                // The recoil continues in the incoming direction. Its short
                // branching discharge keeps the same kinks as it travels.
                let drift = 4*r*sin(3*m.sway)
                let b = CGPoint(x:a.x+0.4*x*length-y*drift,y:a.y+0.4*y*length+x*drift)
                let c = CGPoint(x:a.x+0.59*x*length+y*drift,y:a.y+0.59*y*length-x*drift)
                image.filament([(a,0.3*r),(b,r),(c,0.74*r),(m.p,0.1*r)],band:m.band,core:0.5)
                Self.tear(b,CGPoint(x:c.x-2*y*drift,y:c.y+2*x*drift),0.5*r,into:beam.edge)
                return
            }
            Self.tear(a, m.p, 2.3*r, into: beam.edge)
            Self.tear(a, m.p, r, into: beam.body)
            Self.tear(Self.middle(a,m.p), m.p, 0.47*r, into: beam.core)
            return
        }
        if m.kind == .leaf {
            guard !near(m.p, 18) else { return }
            let angle = m.sway + 5 * m.age, dx = 2.6 * r * cos(angle), dy = 2.6 * r * sin(angle)
            let a = CGPoint(x: m.p.x - dx, y: m.p.y - dy), b = CGPoint(x: m.p.x + dx, y: m.p.y + dy)
            Self.leaf(a, b, r * (0.65 + 0.35 * cos(2 * angle)), into: image.tube(3).body)
            Self.leaf(a, Self.middle(m.p, b), 0.14 * r, into: image.white)
            return
        }
        if m.kind == .current || m.kind == .coal || m.kind == .sprig {
            // Never stretch the first tail backwards through the cursor.
            let length = min(speed * m.age, speed * 0.044 + r * 2)
            guard length > 0.25 else { return }
            func point(_ back: CGFloat, _ offset: CGFloat = 0) -> CGPoint {
                CGPoint(x:m.p.x - x*length*back - y*offset*r, y:m.p.y - y*length*back + x*offset*r)
            }
            let ink = image.tube(m.band)
            switch m.kind {
            case .current:
                // Forked lightning, with the bend carried along by the spark.
                let knee = point(0.55, 0.87*sin(m.sway))
                Self.tear(point(1),knee,r*0.56,into:ink.body)
                Self.tear(knee,m.p,r*0.93,into:ink.body)
                Self.tear(point(0.35),m.p,r*0.32,into:ink.core)
            case .coal:
                // A red wake curls away from a hot yellow centre.
                let tail = point(1, sin(m.sway + u*6))
                Self.tear(tail,m.p,r*1.52,into:image.tube(4).body)
                Self.tear(point(0.76),m.p,r,into:ink.body)
                Self.tear(point(0.41),m.p,r*0.6,into:image.tube(6).body)
            default:
                // Each leaf twists on its stem as it leaves the HUD.
                let turn = cos(m.sway + u*5)
                let root = point(0.85), tip = point(0,turn)
                Self.leaf(root,tip,r*(0.7 + 0.8*abs(turn)),into:ink.body)
                Self.leaf(root,Self.middle(root,tip),0.22*r,into:ink.core)
            }
            return
        }
        if m.kind == .drop {
            let length = min(speed * m.age, 0.046 * speed + 2 * r)
            let a = CGPoint(x: m.p.x - x * length, y: m.p.y - y * length)
            Self.tear(a, m.p, 1.18 * r, into: image.tube(m.band).body)
            if m.band == 0 { Self.tear(Self.middle(a, m.p), m.p, 0.46 * r, into: image.white) }
            return
        }
        let trail: CGFloat = m.kind == .gust ? 0.15 : (m.kind == .powder ? 0.018 : 0.05)
        // Its tail never reaches back past the place it left.
        let tail = max(1.7 * r, speed * min(trail, m.age * 0.76)), a = CGPoint(x: m.p.x - x * tail, y: m.p.y - y * tail)
        let tube = image.tube(m.band)
        // V4: one shape each. Sparks roam furthest, so four apiece stretched every layer there is.
        if charged { Self.tear(a, m.p, r * 1.15, into: tube.body); return }
        Self.tear(a, m.p, r, into: tube.body)
        Self.tear(a, m.p, r * 2.1, into: tube.edge)
        // Every hot ember glows red, whatever its own heat.
        if ember || m.size > 1.25 { Self.tear(a, m.p, r * 4.6, into: ember && m.band > 3 ? image.tube(4).halo : tube.halo) }
        if u < 0.8 { Self.tear(a, m.p, r * 0.5 * (1 - u), into: tube.core) }
    }

    /// Each tap throws light outwards from a hollow centre. Keep the shape
    /// and random seed at contact, so neither a mode change nor the next tap
    /// can rewrite a fading click. Reuse the existing paths and glow budget.
    private func impact(_ e: Strike, _ element: WandTrailElement, in image: inout Frame) {
        let u = e.age / e.lifetime, left = 1 - u, out = 1 - left * left * left
        let phase = Self.circle * Self.grain(0, e.seed), power = e.power
        let radius = 16 + (12 + 30 * out) * power, width = power * left * left
        let shine = min(1, width * 0.85)
        if image.glows.count < 7 { image.glows.append((e.p, radius * 1.6, shine, e.band)) }

        if e.count > 1 {
            // A double or triple crest, readable from frame one. The open
            // centre leaves both the selected line and pointer tip visible.
            let ink = element == .fire ? 6 : element == .nature ? 3 : 0
            for index in 0..<e.count {
                let rise = Self.ease(u,0.035 * CGFloat(index),0.66)
                let r = 14 + 7 * CGFloat(index) + 19 * rise
                let half = min(1.6,1.55 * power) * (1 - Self.ease(u,0.32,0.94))
                for side: CGFloat in [-1,1] {
                    arc(e.p,r,0.015,from:side * CGFloat.pi/2 - 0.87,sweep:1.74,half:half,steps:12)
                    dress(ink,coat:0,core:true,sharp:true,in:image)
                }
            }
        }
        if responsive, element != .electricity {
            // The click inherits the material of the gesture at contact. No
            // extra views, particles, clocks or per-click animation lifetimes.
            switch element {
            case .fire:
                if e.count > 0 {
                    fireImpact(e, phase:phase, in:image)
                    return
                }
                // A short pressure front breaks up into jets. The leading
                // embers rise free of the plume while the base burns away.
                let launch = Self.ease(u, 0, 0.22)
                for i in 0..<8 {
                    let seed = Self.grain(i, e.seed)
                    let angle = Self.up + (CGFloat(i) - 3.5) * 0.49 + 0.25 * (seed - 0.5)
                    let side = cos(angle), vertical = sin(angle)
                    let drift = 17 + power * (13 * launch + 18 * out * seed)
                    let foot = CGPoint(x: e.p.x + drift * side, y: e.p.y + drift * vertical - 38 * u * u)
                    let axis = CGVector(dx: side * (1 - 0.73 * u), dy: vertical * left - u)
                    let h = (37 + 61 * Self.grain(i + 41, e.seed)) * power * (0.35 + 0.9 * launch) * left
                    let curl = power * (6 + 9 * seed) * sin(phase + CGFloat(i) * 1.9 - 9 * u)
                    let w = (4.6 + 5.5 * seed) * width
                    tongue(foot, h, w, curl, along: axis, into: image.tube(4).body)
                    tongue(foot, h * 0.76, w * 0.66, curl * 0.65, along: axis, into: image.tube(5).body)
                    tongue(foot, h * 0.4, w * 0.35, curl * 0.4, along: axis, into: image.tube(6).body)
                    let ash = CGPoint(x: foot.x + side * (h + 21 * out),
                                      y: foot.y + axis.dy * h - 25 * u)
                    Self.tear(ash, CGPoint(x: ash.x + 3 * side, y: ash.y - 6 * out), 2.1 * power * left, into: image.heat)
                }
            case .nature:
                // Curled shoots open in succession. Two offset leaves grow
                // from each stem, turn edge-on and drift apart at the tips.
                for i in 0..<5 {
                    let start = phase + CGFloat(i) * Self.circle / 5
                    let rise = Self.ease(u, 0.07 * Self.grain(i, e.seed), 0.58)
                    let r = 16 + power * (9 + rise * (18 + 11 * Self.grain(i + 1, e.seed)))
                    let a = start + rise * 0.78
                    let root = CGPoint(x: e.p.x + 16 * cos(start), y: e.p.y + 16 * sin(start))
                    let crown = CGPoint(x: e.p.x + r * cos(a), y: e.p.y + r * sin(a))
                    let knot = CGPoint(x: e.p.x + 0.85 * r * cos(start), y: e.p.y + 0.85 * r * sin(start))
                    Self.leaf(root, knot, 1.65 * width, into: image.tube(3).body)
                    Self.leaf(knot, crown, 1.1 * width, into: image.tube(3).body)
                    for j in 0...1 {
                        let side: CGFloat = j == 0 ? -1 : 1
                        let angle = a + 0.53 + side * (0.24 + rise * 0.7)
                        let l = power * (14 + 18 * rise) * (1 - u * u) * (j == 0 ? 1 : 0.77)
                        let from = j == 0 ? crown : Self.middle(knot, crown)
                        let tip = CGPoint(x: from.x + l * cos(angle), y: from.y + l * sin(angle))
                        Self.leaf(from, tip, (0.12 + 0.14 * rise) * l, into: image.tube(3).body)
                        Self.leaf(from, Self.middle(from, tip), 0.035 * l, into: image.white)
                    }
                }
            case .water:
                // The lip splits like a water crown. A second wave behind it
                // and ballistic drops move at different speeds.
                let wave = Self.ease(u, 0.08, 0.85)
                arc(e.p, 15 + wave * 29 * power, 0, from: phase, sweep: Self.circle,
                    half: 1.75 * power * sin(.pi * wave), steps: 18)
                dress(e.band, coat: 0, core: false, in: image)
                for i in 0..<7 {
                    let angle = phase + CGFloat(i) * Self.circle / 7
                    let size = Self.grain(i, e.seed)
                    arc(e.p, radius, 0.14 * left, from: angle, sweep: 0.88 - 0.25 * u,
                        half: width * (2.2 + size), steps: 4)
                    dress(e.mate, coat: 0, core: true, in: image)
                    let run = radius + (10 + 28 * size) * power * out
                    let dx = cos(angle + 0.44), dy = sin(angle + 0.44)
                    let lift = power * (42 * u * u - 28 * u)
                    let drop = CGPoint(x: e.p.x + dx * run, y: e.p.y + dy * run + lift)
                    let tail = CGPoint(x: drop.x - 13 * dx * left, y: drop.y - 13 * dy * left - 8 * u)
                    Self.tear(tail, drop, 4.4 * power * left, into: image.tube(e.mate).body)
                    Self.tear(Self.middle(tail, drop), drop, 1.3 * power * left, into: image.white)
                }
            case .electricity: break
            }
            return
        }
        switch element {
        case .electricity:
            // A forked discharge. Hold the same path for its attack, then let
            // a few branches find another route before the afterglow fades.
            let reach = 24 + 58 * power * (1 - 0.35 * u)
            for i in 0..<5 {
                let angle = phase + CGFloat(i) * 1.2566 + 0.24 * Self.grain(i + 1, e.seed)
                let x = cos(angle), y = sin(angle), length = reach * (0.7 + 0.45 * Self.grain(i + 7, e.seed))
                let a = CGPoint(x: e.p.x + x * 16, y: e.p.y + y * 16)
                let b = CGPoint(x: e.p.x + x * length, y: e.p.y + y * length)
                let bolt = Arc(a: a, b: b, bow: .zero, jag: 9 * power, width: 4.1 * width,
                               band: i.isMultiple(of: 2) ? e.mate : e.band, seed: e.seed + i * 7,
                               span: Strike.span, free: i.isMultiple(of: 2), age: e.age)
                draw(bolt, in: image, discharge: true)
                if i.isMultiple(of: 2) && image.blooms.count < 5 {
                    let spark = CGPoint(x: a.x + x * 11, y: a.y + y * 11)
                    image.blooms.append((spark, 28 * power, min(1, 1.5 * shine * left), e.mate))
                }
            }
        case .fire:
            // Tall shoots of fire fan up and slightly out. Their feet lift as
            // the orange cools, leaving embers instead of an electric ring.
            for i in 0..<9 {
                let angle = Self.up + CGFloat(i - 4) * 0.47 + 0.2 * Self.grain(i, e.seed)
                let away = CGVector(dx: cos(angle), dy: sin(angle))
                let span = 18 + 25 * out * power
                let foot = CGPoint(x: e.p.x + away.dx * span, y: e.p.y + away.dy * span - 24 * u * u)
                let height = power * (25 + 44 * Self.grain(i + 13, e.seed)) * (0.48 + 0.52 * sin(.pi * u))
                let wide = (4.4 + 4 * Self.grain(i + 35, e.seed)) * power * left
                let bend = sin(phase + CGFloat(i) * 3 - 12 * u) * 8
                tongue(foot, height, wide, bend, along: away, into: image.tube(4).body)
                tongue(foot, 0.74 * height, wide * 0.68, bend * 0.7, along: away, into: image.tube(5).body)
                tongue(foot, 0.46 * height, wide * 0.34, bend * 0.4, along: away, into: image.tube(6).body)
                let tip = CGPoint(x: foot.x + away.dx * (height + 5), y: foot.y + away.dy * (height + 5) - 14 * u)
                Self.tear(tip, CGPoint(x: tip.x + bend * 0.34, y: tip.y - 7 * u), width * 2, into: image.heat)
            }
        case .nature:
            // A rosette opens round the tip, then unfurls into separate leaves.
            for i in 0..<10 {
                let angle = phase + CGFloat(i) * 0.6283 + 0.55 * out
                let span = radius * (0.75 + 0.3 * Self.grain(i, e.seed))
                let a = CGPoint(x: e.p.x + span * cos(angle), y: e.p.y + span * sin(angle))
                let curl = angle + 1.2 * u + 0.4 * Self.grain(i + 10, e.seed)
                let size = power * (14 + 18 * Self.grain(i + 20, e.seed)) * (1 - u * u)
                let b = CGPoint(x: a.x + size * cos(curl), y: a.y + size * sin(curl))
                Self.leaf(a, b, size * 0.22, into: image.tube(3).body)
                Self.leaf(a, Self.middle(a, b), size * 0.032, into: image.white)
            }
        case .water:
            // A ripple, a smaller delayed echo and a crown of blue droplets.
            for i in 0..<2 {
                let r = i == 0 ? radius : 14 + 26 * u * power
                let width = i == 0 ? 1.95 * width : 1.25 * power * sin(.pi * u)
                arc(e.p, r, 0, from: phase, sweep: Self.circle, half: width, steps: 18)
                dress(i == 0 ? e.mate : e.band, coat: 0, core: i == 0, in: image)
            }
            for i in 0..<7 {
                let angle = phase + CGFloat(i) * 0.8976
                let length = radius + 24 * out * Self.grain(i + 1, e.seed)
                let a = CGPoint(x: e.p.x + length * cos(angle), y: e.p.y + length * sin(angle))
                let b = CGPoint(x: a.x + cos(angle) * 11 * left, y: a.y + sin(angle) * 11 * left)
                Self.tear(a, b, 3.5 * power * left, into: image.tube(e.mate).body)
            }
        }
    }

    /// Spit short billows from the click. Only the loose embers drift up.
    /// Use the same three flame masks as the trail, with no extra layers.
    private func fireImpact(_ e:Strike, phase:CGFloat, in image:Frame) {
        let t=e.age/e.lifetime
        let opening = Self.ease(t,0,0.14)
        let lift = Self.ease(t,0.08,1)
        let fade = 1 - Self.ease(t,0.25,1)
        let heat = e.power * fade
        let count = e.count == 1 ? 3 : 4
        for i in 0..<count {
            let seed=Self.grain(i+22,e.seed)
            let side=CGFloat(i)*2 / CGFloat(count-1) - 1
            let angle=Self.up + side * 1.38 + (seed - 0.5)*0.32
            // Grow each tongue from the point that was clicked, leaving
            // a clear centre for the insertion point. Only its tip rises.
            let axis=CGVector(dx:cos(angle)*(1-0.51*lift),dy:sin(angle)*(1-lift)-lift)
            let reach=15 + 3 * opening * e.power
            let root=CGPoint(x:e.p.x+cos(angle)*reach,y:e.p.y+sin(angle)*reach)
            let curl=heat * (6 + 13*opening) * sin(phase+CGFloat(i)*1.8-4.4*t)
            let h=heat * (0.42 + 0.72*opening) * (38+34*seed) * (1 + 0.36*lift)
            let width=heat * (14+8*seed) * (0.76+0.31*opening)
            for band in 0...2 {
                let lane=CGFloat(band)
                let size=1-0.31*lane
                let path=image.tube(4+band).body
                let w=width*size
                let height=h*size
                tongue(root,height,w,curl*size,along:axis,into:path)
                let f=0.29+0.08*seed
                let center=CGPoint(x:root.x+axis.dx*height*f-axis.dy*curl*0.2,
                                   y:root.y+axis.dy*height*f+axis.dx*curl*0.2)
                // The round shoulder carries the impact even as the tip cools.
                let r=min(hypot(center.x-e.p.x,center.y-e.p.y)-12,w*(0.52+0.16*opening))
                if r>0.25 {
                    // Follow the winding of tongue(). Otherwise a shoulder
                    // cuts a hole in its own flame under the nonzero fill.
                    path.addEllipse(in:CGRect(x:center.x-r,y:center.y-r,width:2*r,height:2*r),
                                    transform:CGAffineTransform(a:-1,b:0,c:0,d:1,tx:2*center.x,ty:0))
                }
            }
            let life = min(1,t/(0.65+0.35*seed))
            let reachY = (28+42*seed) * (2*life-life*life)
            let fleck=CGPoint(x:root.x+cos(angle)*opening*(14+15*seed)+sin(phase+life*7)*life*5,
                              y:root.y+sin(angle)*opening*20-reachY)
            let ember = 2.7 * e.power * (1-life*life) * (0.8+0.2*cos(31*life+phase))
            if ember>0.13 { Self.tear(fleck,CGPoint(x:fleck.x+3*side,y:fleck.y-5*opening),ember,into:image.heat) }
        }
    }
    /// Fills `line` with a tapered arc. `bulge` pushes its middle outward.
    private func arc(_ p: CGPoint, _ r: CGFloat, _ bulge: CGFloat, from begin: CGFloat, sweep: CGFloat, half: CGFloat, steps: Int) {
        for i in 0...steps {
            let t = CGFloat(i) / CGFloat(steps), swell: CGFloat = sin(CGFloat.pi * t)
            let angle = begin + sweep * t, far = r * (1 + bulge * swell), thick = half * swell
            line.append(Slice(p: CGPoint(x: p.x + cos(angle) * far, y: p.y + sin(angle) * far), half: thick, core: thick * 0.3))
        }
    }
    private func spike(_ tip: CGPoint, _ foot: CGPoint, _ r: CGFloat, _ band: Int, _ image: Frame) {
        guard r > 0.05 else { return }
        let tube = image.tube(band)
        if !charged { Self.tear(tip, foot, r * 4.2, into: tube.halo); Self.tear(tip, foot, r * 2, into: tube.edge) }
        Self.tear(tip, foot, r, into: tube.body); Self.tear(tip, foot, r * 0.45, into: tube.core)
    }

    // One pass for the sides, then a skin for each width. Everything winds the same way, so
    // light that overlaps joins instead of cutting holes. No arrays are built per strand.
    private func dress(_ band: Int, coat: Int, core: Bool, sharp: Bool = false, in image: Frame) {
        defer { line.removeAll(keepingCapacity: true); cragged = false }
        guard line.count > 1 else { return }
        measure()
        let tube = image.tube(band)
        if charged {
            // One glow and one rim for all the blues, and one of each for the fire, where every
            // colour had its own. Both are soft, so every other slice will do.
            let family = image.tube(elemental && band == 3 ? 3 : (band > 3 ? 4 : 1)), aura = coat > 1 && auras, edge = coat > 0 && rims
            if aura || edge {
                few.removeAll(keepingCapacity: true)
                for i in line.indices where !line[i].spare || i == 0 || i == line.count - 1 { few.append(i) }
                if aura { skin(Self.auraShare, sharp: sharp, soft: true, into: family.halo) }
                if edge { skin(Self.rimShare, sharp: sharp, soft: true, into: family.edge) }
            }
        } else {
            if coat > 1 { skin(5.6, sharp: sharp, into: tube.halo) }
            if coat > 0 { skin(2.25, sharp: sharp, into: tube.edge) }
        }
        if cragged {
            // The glow and the rim above stay smooth. Only the bright filament has the ridge.
            ridge()
            hew(core: false, into: tube.body)
            if core { hew(core: true, into: tube.core) }
            return
        }
        skin(1, sharp: sharp, into: tube.body)
        if core { skin(1, core: true, sharp: sharp, into: tube.core) }
    }
    /// Swaps each fresh slice for two, a quarter of the way to either neighbour, and pushes them to
    /// opposite sides. `skin` draws the same curve from those two points as from the one between
    /// them, so a ridge that has settled leaves the smooth strand behind and nothing pops. At most
    /// two points for each slice, and only while it is fresh. — Claude Opus 5.6
    private func ridge() {
        crags.removeAll(keepingCapacity: true); cragRim.removeAll(keepingCapacity: true)
        let last = line.count - 1
        for i in line.indices {
            let s = line[i], n = rim[i]
            guard s.rough > 0.01, i > 0, i < last else { crags.append(s); cragRim.append(n); continue }
            let a = line[i - 1].p, b = line[i + 1].p, dx = b.x - a.x, dy = b.y - a.y, long = hypot(dx, dy)
            // Slices crowd together at a hairpin. Keep the peaks in proportion, so none folds over.
            let high: CGFloat = min(s.crest, 0.2 * long) * s.rough
            let side: CGFloat = Self.grain(s.mark, 211) < 0.5 ? -1 : 1
            let round: CGFloat = 1 - 0.94 * s.rough * min(1, long / 12)
            for k in 0...1 {
                let near = k == 0 ? i - 1 : i + 1, other = line[near], m = rim[near]
                // V12 always drew a pair at quarter intervals. V13
                // varies both the peak spacing and which bank it jumps to.
                var push: CGFloat = (k == 0 ? side : -side) * high * (0.3 + 0.7 * Self.grain(s.mark, 212 + k))
                if mix.freshTrail {
                    let sign:CGFloat = k == 0 || Self.grain(s.mark, 681)<0.25 ? side : -side
                    push=sign*min(s.crest*1.4,long*0.31)*s.rough*(0.22+Self.grain(s.mark,570+k))
                }
                let slip: CGFloat = (mix.freshTrail ? 0.105 : 0.06) * s.rough * (2 * Self.grain(s.mark, 214 + k) - 1)
                let normal = CGVector(dx: n.dx + (m.dx - n.dx) * 0.25, dy: n.dy + (m.dy - n.dy) * 0.25)
                let x: CGFloat = s.p.x + (other.p.x - s.p.x) * 0.25 + normal.dx * push + dx * slip
                let y: CGFloat = s.p.y + (other.p.y - s.p.y) * 0.25 + normal.dy * push + dy * slip
                var peak = Slice(p: CGPoint(x: x, y: y), half: s.half + (other.half - s.half) * 0.25,
                                 core: s.core + (other.core - s.core) * 0.25)
                peak.round = round
                crags.append(peak); cragRim.append(normal)
            }
        }
        swap(&line, &crags); swap(&rim, &cragRim)
    }
    /// `skin` with its own roundness at every corner: 1 is the usual curve and 0 is a sharp point.
    private func hew(core: Bool, into path: CGMutablePath) {
        let count = line.count, total = count * 2
        guard count > 1 else { return }
        var before = corner(total - 1, 1, core, false), here = corner(0, 1, core, false), prior: CGFloat = 0.5
        for i in 0..<total {
            let next = corner((i + 1) % total, 1, core, false)
            let r: CGFloat = 0.5 * line[i < count ? i : total - 1 - i].round
            let enter = CGPoint(x: here.x + (before.x - here.x) * r, y: here.y + (before.y - here.y) * r)
            let leave = CGPoint(x: here.x + (next.x - here.x) * r, y: here.y + (next.y - here.y) * r)
            if i == 0 { path.move(to: enter) } else if r + prior < 0.999 { path.addLine(to: enter) }
            path.addQuadCurve(to: leave, control: here)
            before = here; here = next; prior = r
        }
        path.closeSubpath()
    }
    private func measure() {
        rim.removeAll(keepingCapacity: true)
        let last = line.count - 1
        for i in line.indices {
            let a = line[max(0, i - 1)].p, b = line[min(last, i + 1)].p
            let dx = b.x - a.x, dy = b.y - a.y, long = max(0.001, hypot(dx, dy))
            // At the tip of a hairpin slices can share one point. With no side of its own, the
            // strand would pinch shut there, so it keeps the last.
            if charged, long < 0.02, let side = rim.last { rim.append(side); continue }
            rim.append(CGVector(dx: -dy / long, dy: dx / long))
        }
    }
    /// Out along one side, then home along the other.
    private func corner(_ i: Int, _ share: CGFloat, _ core: Bool, _ soft: Bool) -> CGPoint {
        let count = soft ? few.count : line.count, out = i < count, k = out ? i : 2 * count - 1 - i
        let at = soft ? few[k] : k, slice = line[at], n = rim[at]
        let h = (core ? slice.core : slice.half) * (out ? share : -share)
        return CGPoint(x: slice.p.x + n.dx * h, y: slice.p.y + n.dy * h)
    }
    private func skin(_ share: CGFloat, core: Bool = false, sharp: Bool = false, soft: Bool = false, into path: CGMutablePath) {
        let total = (soft ? few.count : line.count) * 2
        guard total > 2, share > 0.01 else { return }
        var here = corner(0, share, core, soft)
        if sharp {
            path.move(to: here)
            for i in 1..<total { path.addLine(to: corner(i, share, core, soft)) }
        } else {
            path.move(to: Self.middle(corner(total - 1, share, core, soft), here))
            for i in 1...total {
                let next = corner(i % total, share, core, soft)
                path.addQuadCurve(to: Self.middle(here, next), control: here)
                here = next
            }
        }
        path.closeSubpath()
    }
    /// A slim leaf from `a` to `b`. It winds like all the other light. `cut` winds it backwards,
    /// which opens a hole where it lies on a single layer, so it must stay inside that shape.
    private static func leaf(_ a: CGPoint, _ b: CGPoint, _ r: CGFloat, cut: Bool = false, into path: CGMutablePath) {
        guard r > 0.04 else { return }
        let dx = b.x - a.x, dy = b.y - a.y, long = max(0.1, hypot(dx, dy)), k: CGFloat = (cut ? -2 : 2) * r / long
        let m = middle(a, b)
        path.move(to: a)
        path.addQuadCurve(to: b, control: CGPoint(x: m.x - dy * k, y: m.y + dx * k))
        path.addQuadCurve(to: a, control: CGPoint(x: m.x + dy * k, y: m.y - dx * k))
        path.closeSubpath()
    }
    /// A flame standing on `foot`, fullest low down, with its tip pulled over by `bend`. It winds
    /// like all the other light. — Claude Opus 5.6
    // The flame bends twice as it thins. Use local axes so the shear
    // follows the jet behind a moving hand, even on a vertical pass.
    private func tongue(_ foot: CGPoint, _ tall: CGFloat, _ wide: CGFloat, _ bend: CGFloat,
                        along d: CGVector = CGVector(dx: 0, dy: -1), plume: FlameCurve? = nil, into path: CGMutablePath) {
        guard responsive else { return Self.lash(foot, tall, wide, bend, along: d, into: path) }
        guard wide > 0.05, tall > 0.5 else { return }
        func at(_ rise: CGFloat, _ offset: CGFloat) -> CGPoint {
            let p = CGPoint(x: foot.x + d.dx * tall * rise - d.dy * offset,
                            y: foot.y + d.dy * tall * rise + d.dx * offset)
            return plume?.point(p) ?? p
        }
        let roll = 0.68 * bend
        let base = plume?.point(foot) ?? foot
        path.move(to: base)
        path.addCurve(to: at(0.54, wide * 0.58 - roll),
                      control1: at(0.09, 1.5 * wide), control2: at(0.26, 1.2 * wide - roll))
        path.addCurve(to: at(1, bend), control1: at(0.77, wide * 0.23 - roll),
                      control2: at(0.8, bend + 0.42 * wide))
        path.addCurve(to: at(0.48, -wide * 0.76 - roll), control1: at(0.84, bend - 0.2 * wide),
                      control2: at(0.74, -wide * 0.42 - roll))
        path.addCurve(to: base, control1: at(0.26, -wide * 1.36 - roll), control2: at(0.08, -wide))
        path.closeSubpath()
    }
    private static func lash(_ foot: CGPoint, _ tall: CGFloat, _ wide: CGFloat, _ bend: CGFloat,
                             along d: CGVector = CGVector(dx: 0, dy: -1), into path: CGMutablePath) {
        guard wide > 0.05, tall > 0.5 else { return }
        let tip = CGPoint(x: foot.x + d.dx * tall - d.dy * bend, y: foot.y + d.dy * tall + d.dx * bend)
        let x = foot.x + 0.3 * (d.dx * tall + d.dy * bend), y = foot.y + 0.3 * (d.dy * tall - d.dx * bend)
        path.move(to: foot)
        path.addQuadCurve(to: tip, control: CGPoint(x: x - 2 * d.dy * wide, y: y + 2 * d.dx * wide))
        path.addQuadCurve(to: foot, control: CGPoint(x: x + 2 * d.dy * wide, y: y - 2 * d.dx * wide))
        path.closeSubpath()
    }
    /// A drop with a fine tail at `a` and a round head at `b`.
    private static func tear(_ a: CGPoint, _ b: CGPoint, _ r: CGFloat, into path: CGMutablePath) {
        let dx = b.x - a.x, dy = b.y - a.y, long = max(0.1, hypot(dx, dy)), x = dx / long * r, y = dy / long * r
        path.move(to: a)
        path.addLine(to: CGPoint(x: b.x - y, y: b.y + x))
        path.addQuadCurve(to: CGPoint(x: b.x + y, y: b.y - x), control: CGPoint(x: b.x + x * 2, y: b.y + y * 2))
        path.closeSubpath()
    }
}

// Shared by every spell. The renderer calls draw(_:) once per frame in
// world coordinates, using the same drawing on both sides of a seam.
// Scene entry points: WandStormSpell.draw(_ canvas: WandSpellCanvas) and
// WandNatureSpell.draw(_ canvas: WandSpellCanvas). No windows or timers.
struct WandSpellCanvas {
    let fit: CGAffineTransform   // unit circle to the smoothed footprint
    let minor: CGFloat           // short radius, in screen points
    let progress: CGFloat        // continuous credited laps since this cast began
    let time: CGFloat            // active animation seconds
    let direction: CGFloat       // +1 clockwise, −1 counterclockwise
    let seed: Int                // stable for this cast
    let thread: [CGPoint]        // normalized samples from the opening lap
    let pointer: CGPoint
    let display: CGRect          // containing the centre
    let ending: CGFloat          // 0 when active, 0...1 through the common fade
    let intensity: CGFloat       // 0...1 strongest sustained motion, held through the end
    let simple: Bool
    var book: WandSpellBook? = nil
    let night = CGMutablePath()  // dark background
    let pearl = CGMutablePath()  // light background
    let heat = CGMutablePath()   // accent colour
    let light = CGMutablePath()  // bright colour
    let dark = CGMutablePath()   // foreground silhouettes
    let glint = CGMutablePath()  // white highlights
    func point(_ x: CGFloat, _ y: CGFloat) -> CGPoint { CGPoint(x:x,y:y).applying(fit) }
    func map(_ p: CGPoint) -> CGPoint { p.applying(fit) }
}

// A spell is the story of the loop that made it. One accepted lap earns a
// little more of the journey. The weather's charge can rise and fall without
// taking the viewer back to the beginning. — GPT-6.3 Astra
private extension WandPaintedLight {
    // R diag(major,minor) Rᵀ has no axis sign ambiguity. A nearly round fit
    // can turn by ninety degrees without spinning the whole solar system.
    struct SkyFit {
        var center: CGPoint
        var xx, xy, yy: CGFloat
        init(_ fit: Footprint) {
            let x = fit.axis.dx, y = fit.axis.dy, stretch = fit.major - fit.minor
            center = fit.center
            xx = fit.minor + stretch*x*x; xy = stretch*x*y; yy = fit.minor + stretch*y*y
        }
        mutating func follow(_ next: SkyFit, _ amount: CGFloat) {
            center.x += (next.center.x-center.x)*amount
            center.y += (next.center.y-center.y)*amount
            xx += (next.xx-xx)*amount; xy += (next.xy-xy)*amount; yy += (next.yy-yy)*amount
        }
        func map(_ p: CGPoint) -> CGPoint {
            CGPoint(x: center.x + xx*p.x + xy*p.y, y: center.y + xy*p.x + yy*p.y)
        }
        func local(_ p: CGPoint) -> CGPoint {
            let x = p.x-center.x, y = p.y-center.y, inv = 1/max(1,xx*yy-xy*xy)
            return CGPoint(x: (yy*x-xy*y)*inv, y: (xx*y-xy*x)*inv)
        }
    }
    struct Journey {
        var initialDirection: CGFloat? = nil
        var fit: SkyFit
        var thread: [CGPoint]
        var seed: Int
        var last: Double
        var progress: CGFloat = 0, goal: CGFloat = 1, fade: CGFloat = 0, elapsed: CGFloat = 0
        var running = true, resumable = true
        var quiet: CGFloat = 0
        var intensity: CGFloat = 0, ending: CGFloat = 0
        var mode: WandTrailElement
        /// How long he has to pick the shape up again. An eight takes longer to recognise than a circle.
        var grace = 1.5
        /// 1 while he draws an eight, whose path crosses the middle on purpose.
        var threaded: CGFloat = 0
        var homeDisplay: CGRect?
        // Time governs afterglow, strength governs the shape of the finale.
        var duration: CGFloat { 0.16 + 1.44 * (1 - exp(-elapsed / 6)) }
    }
    func creditLap(_ first: Int, delta: CGPoint, length: CGFloat, drifting: Bool, share: CGFloat = 1) {
        // V14 uses loops to call attention to content, not mask it.
        guard !freestyle else { return }
        let fit = SkyFit(footprint), now = ProcessInfo.processInfo.systemUptime
        if let old = journey, old.resumable, old.mode == material, (old.running || now-old.last <= old.grace),
           hypot(old.fit.center.x-fit.center.x, old.fit.center.y-fit.center.y) < 3.5 * max(footprint.major,old.fit.xx,old.fit.yy) {
            journey?.goal = min(old.progress+2, old.goal+share)
            journey?.last = now; journey?.running = true
            return
        }
        // Ethan often circles something once or twice just to point it out.
        // Keep the trail instant. Only open a new world after three accepted
        // turns (two full eights give four lobes). An interrupted cast can
        // still resume above without having to earn its opening again.
        guard share > 0, !infinite || spell >= (woven ? 2 : 3) else { return }
        let count = min(16, lap.count-first)
        var thread = [CGPoint]()
        thread.reserveCapacity(count)
        for k in 0..<count {
            let sample = lap[first + k*(lap.count-first)/count]
            let shift = drifting ? 1 - (sample.at-lap[first].at)/length : 0
            let q = fit.local(CGPoint(x: sample.p.x-delta.x*shift, y: sample.p.y-delta.y*shift))
            let scale = 0.56/max(1, hypot(q.x,q.y)/1.13)
            thread.append(CGPoint(x: q.x*scale, y: q.y*scale))
        }
        // Odd increment visits every 32-bit seed before repeating, independent of particle draws.
        nextSky &+= 0x9e3779b9
        journey = Journey(fit: fit, thread: thread, seed: Int(nextSky), last: now, mode: material)
        journey?.goal = share
        if mix.elementScroll { journey?.initialDirection = sense }
    }
    func driftSky(_ dt: CGFloat) {
        guard var sky = journey else { return }
        if sky.mode != material { journey = nil; return }
        let active = sky.running && (mix.roaming || tempo > 8) && !beads.isEmpty &&
            (freestyle ? scatterActive : (!footprint.strip && spell > 0 && rest <= 0.3))
        if stroke.keptByPress && (!active || castTravel == 0) {
            // Keep the shape visible even after the last stroke has faded.
            // A stationary hold earns no time, travel or catch-up on resume.
            sky.quiet = 0
            sky.fade += (1-sky.fade)*(1-exp(-dt/0.15))
            sky.ending *= exp(-dt/0.15)
            journey = sky
            return
        }
        // A sample can straddle two display frames. Never bank progress at rest.
        if active && castTravel == 0 && sky.quiet+dt <= (mix.roaming ? 0.32 : 0.075) {
            sky.quiet += dt; journey = sky; return
        }
        if active && castTravel > 0 {
            let interval = min(0.075, sky.quiet + dt)
            sky.quiet = 0
            // A rough lap can resume a half-folded world. Reverse the
            // contraction from its current size, never snap it wide open.
            sky.ending *= exp(-interval/0.15)
            if sky.ending < 0.001 { sky.ending = 0 }
            sky.elapsed += interval
            let force = Self.ease(tempo, 35, 240) * min(1,0.42 + 0.58*might)
            sky.intensity = max(sky.intensity,force)
            sky.fade += (1-sky.fade)*(1-exp(-interval/0.15))
            // An eight pays half a lap at each crossing, less often than quick circles pay. Spread it
            // out, so the world flows and does not go in steps.
            let pace: CGFloat = woven ? min(chapterPace, max(0.45, (sky.goal - sky.progress) / 0.45)) : chapterPace
            sky.progress = min(sky.goal, sky.progress + pace * interval)
            sky.threaded += ((woven ? 1 : 0) - sky.threaded) * (1-exp(-interval/0.2))
            sky.grace = woven ? 2.8 : 1.5
            if mix.modeCasting, let shape = stroke.fit {
                sky.fit.follow(SkyFit(shape),1-exp(-interval/0.09))
            } else if freestyle && mix.loopCasting, let lap = circuitLap, !woven, let live = portrait(),
               lap.box.insetBy(dx: -5, dy: -5).contains(live.center) {
                sky.fit.follow(live, 1-exp(-interval/0.085)); fitted = travel
            } else if freestyle {
                sky.fit.follow(scatteredFit(), 1-exp(-interval/0.15))
            } else if infinite, let live = portrait() {
                sky.fit.follow(live, 1-exp(-interval/0.085)); fitted = travel
            } else if !infinite || travel - fitted > 1.2 * lapLength {
                // The older way, and what is left if a turn is too rough to measure.
                sky.fit.follow(SkyFit(footprint), 1-exp(-interval/0.20))
            }
            // Vines should not jump between screens at each crossing.
            // Keep their home while the centre drifts along a display seam.
            if infinite && sky.mode == .nature {
                let previous = sky.homeDisplay
                if previous == nil || !screens.contains(where: { $0.rect == previous }) ||
                    previous?.insetBy(dx:-22,dy:-22).contains(sky.fit.center) != true {
                    sky.homeDisplay = screens.first(where: { $0.rect.contains(sky.fit.center) })?.rect
                }
            }
            sky.last = ProcessInfo.processInfo.systemUptime
        } else {
            sky.running = false; sky.goal = sky.progress
            let visible = max(0.0001, 1-Self.ease(sky.ending, 0, 1))
            // Keep even a newly lit shape visible through a quick regrip.
            // Position and story time remain frozen. A real stop still fades.
            let resuming = mix.evolvingSpells && !nature && stroke.lit
            let afterglow = resuming ? max(1.1, sky.duration) : sky.duration
            sky.ending = min(1,sky.ending + dt/afterglow)
            sky.fade *= (1-Self.ease(sky.ending, 0, 1))/visible
            if !heldSpell && sky.ending >= 1 && (!sky.resumable || ProcessInfo.processInfo.systemUptime-sky.last > sky.grace) {
                journey = nil; return
            }
        }
        journey = sky
    }

    // The outgoing element gives the new one its impulse. A flame breaks
    // into descending forks, water curls, a vine unwinds. Use only the
    // incoming colour, so a stopped microphone never gets a new red cue.
    static func handoff(_ p: CGPoint, from: WandTrailElement, to: WandTrailElement,
                        age t: CGFloat, in image: inout Frame) {
        guard t >= 0, t < 1, from != to else { return }
        let curl: CGFloat
        switch from {
        case .fire: curl = -0.54
        case .water: curl = 1.7
        case .nature: curl = -1.28
        case .electricity: curl = 0.65
        }
        image.serial = 0
        let open = 1 - (1-t)*(1-t), glow = 1-ease(t,0.28,1)
        for i in 0..<5 {
            let q = CGFloat(i)-2
            func site(_ r: CGFloat, _ offset: CGFloat = 0) -> CGPoint {
                let a = q*0.51 + curl*(1-open)*(r-0.42) + offset
                let d = 16 + (19+9*grain(i,97))*r
                return CGPoint(x:p.x+sin(a)*d,y:p.y-cos(a)*d)
            }
            let tail = open*t, w = (1.2+0.55*grain(i,61))*glow
            let a = site(tail), b = site((open+tail)/2,0.09), c = site(open+0.1)
            switch to {
            case .electricity:
                let joint = site(tail+0.72*(open-tail),-0.06)
                image.filament([(a,w*0.4),(b,w),(joint,w*0.75),(c,0.07*w)],band:i%2,core:0.55)
                tear(b,site(open,0.17),0.52*w,into:image.tube(1).body)
            case .nature:
                image.filament([(a,w*0.45),(b,w),(c,w*0.2)],band:3,core:0.16)
                leaf(b,site(open+0.28,0.18),w*1.7,into:image.tube(3).body)
            case .water:
                image.filament([(a,w*0.2),(b,w),(c,w*0.35)],band:0,core:0.33)
                tear(c,site(open+0.30),w,into:image.tube(0).core)
            case .fire:
                tear(a,c,2.1*w,into:image.tube(4).body)
                tear(a,b,w,into:image.tube(5).body)
            }
        }
    }

    // Short square jaws pinch towards the press, leaving the tip clear.
    // No click rings, selection, sampled cursor, new timer or extra layers.
    static func brackets(_ p: CGPoint, _ t: CGFloat, _ mix: WandTrailMix, in image: inout Frame) {
        guard t >= 0, t < 1, mix.drag > 0 else { return }
        let pinch = ease(t,0,0.4), fade = 1 - ease(t,0.58,1)
        let width = 1.25 * fade * sqrt(gain(mix.drag))
        let span = 17 - 6 * pinch + 1.2 * ease(t,0.4,0.6)
        for side: CGFloat in [-1,1] {
            func q(_ x:CGFloat, _ y:CGFloat) -> CGPoint { CGPoint(x:p.x + side*(span+x), y:p.y+y) }
            let h = 1 + (3.5 + 2 * pinch) * fade
            image.filament([(q(-4,-h),width*0.24),(q(-1,-h),width),
                            (q(0,-h+1),width),(q(0,h-1),width),
                            (q(-1,h),width),(q(-4,h),width*0.24)],band:0,core:0.66)
        }
    }

    // A tiny, tapered glint beside the hotspot. The normal click owns
    // the centre. Use the existing colour, dimming and display layers.
    static func contact(_ p: CGPoint, _ t: CGFloat, _ kind: WandTrailElement, _ mix: WandTrailMix,
                        ember: Bool, in image: inout Frame) {
        let level = kind == .fire ? mix.recording : mix.movement
        let pulse = (0.25 + 0.75 * ease(t,0,0.16)) * (1-ease(t,0.20,1))
        let light = pulse * sqrt(gain(level))
        guard light > 0.025 else { return }
        let lift = ease(t,0,0.9), x = p.x - 9, y = p.y - 3*lift
        if kind == .electricity {
            let flick = lift*1.5, line: [(CGPoint,CGFloat)] = [
                (CGPoint(x:x-2, y:y+6),0.03),
                (CGPoint(x:x+flick, y:y+1),0.78*light),
                (CGPoint(x:x-3, y:y-1),0.70*light),
                (CGPoint(x:x+2, y:y-7),0.03)]
            image.filament(line, band:0, core:0.38)
        } else if kind == .nature {
            let root = CGPoint(x:x+1,y:y+2), bud = CGPoint(x:x-7+3*lift,y:y-3-4*lift)
            let leafSize = light*sqrt(gain(mix.hud))
            leaf(root,bud,2.2*leafSize,into:image.tube(3).body)
            leaf(root,bud,0.34*leafSize,into:image.tube(3).core)
        }
        if kind == .fire || ember {
            let root = CGPoint(x:x,y:y+3), tip = CGPoint(x:x-1+2*lift,y:y-4-5*lift)
            let heat = ember ? light*0.58*sqrt(gain(mix.recording)) : light
            tear(root,tip,2*heat,into:image.tube(4).body)
            tear(root,tip,0.9*heat,into:image.tube(6).body)
        }
    }

    // On confirmed recording start, a few cold filaments rush together just
    // above the pointer, then a staggered fan of sparks peels off the core.
    static func kindling(_ p: CGPoint, _ t: CGFloat, _ level: Int, in image: inout Frame) {
        let power = sqrt(gain(level)), rise = ease(t,0.19,0.92), gather = ease(t,0,0.32)
        let root = CGPoint(x:p.x+1,y:p.y-20)
        for i in 0..<9 {
            let a = CGFloat(i)-4, tilt = a*0.31 + 0.22*sin(4*t+a)
            let h = power*(37+29*grain(i,37))
            func site(_ r: CGFloat) -> CGPoint {
                CGPoint(x:root.x+sin(tilt)*r, y:root.y-cos(tilt)*r)
            }
            let d = (1-gather)*h
            if d>0.2 {
                Self.tear(site(d*1.26),site(d*0.75),1.6*power*(1-gather),into:image.tube(0).body)
            }
            if rise>0 {
                let w = power * sin(.pi*rise) * (1.3+2.1*grain(i,91))
                let head = site(h*rise)
                Self.tear(site(h*rise*rise),head,w,into:image.tube(4).body)
                Self.tear(site(h*rise*0.8),head,0.58*w,into:image.tube(5).body)
                Self.tear(site(h*rise*0.9),head,0.26*w,into:image.heat)
            }
        }
        let flash = power*gather*(1-rise)
        if flash>0.01 && image.blooms.count<7 {
            image.blooms.append((root,28*flash,min(1,flash),6))
        }
    }

    // A shared world-space drawing, independent of panel count. No texture
    // capture, input queries, particles per star or separate display timer.
    func drawJourney(_ sky: Journey, in image: inout Frame) {
        var fit = sky.fit
        let q = fit.local(hearth)
        // Pull the existing scene to a point, then let that point shed
        // a thin, broken corona. Only the light moves. The cursor never does.
        let finale = !mix.openSky && sky.mode == .fire ? sky.intensity * Self.ease(sky.ending,0.03,0.64) : 0
        let scale = 1 - 0.94 * finale
        fit.xx *= scale; fit.xy *= scale; fit.yy *= scale
        // An imperfect lap often crosses the inner rim. Keep the whole world
        // steady through that wobble. Only dim it on a direct pass through the core.
        let clearance = hypot(q.x,q.y) + sky.threaded
        let visibility = sky.fade * (0.48 + 0.52 * Self.ease(clearance,0.04,0.28))
        guard visibility > 0.015 else { return }
        let realm = sky.mode == .fire || (mix.modeCasting && sky.mode == .nature) ? 0 : (sky.mode == .nature ? 0x73293007 : 0x492f8725)
        let book = mix.elementScroll ? WandSpellBook(sky.progress,seed:sky.seed ^ realm) : nil
        let lap = book?.openingLap ?? sky.progress.truncatingRemainder(dividingBy:24)
        let generation = book == nil ? Int(sky.progress/24) : 0
        let seed = sky.seed &+ generation &* 37
        let direction = sky.initialDirection ?? sense
        let spin = direction * gale, phase = Self.grain(0,seed) * Self.circle
        let minor = max(1,(fit.xx+fit.yy-hypot(fit.xx-fit.yy,2*fit.xy))*0.5)
        let small = minor < 40 || strain > 0.4, tiny = minor < 26
        let m = CGAffineTransform(a: fit.xx, b: fit.xy, c: fit.xy, d: fit.yy, tx: fit.center.x, ty: fit.center.y)
        let screen = sky.homeDisplay ?? screens.first(where: { $0.rect.contains(fit.center) })?.rect ?? .zero
        let ink = WandSpellCanvas(fit:m, minor:minor, progress:book?.lap ?? sky.progress, time:sky.elapsed,
                                  direction:direction, seed:sky.seed, thread:sky.thread, pointer:hearth,
                                  display:screen, ending:sky.ending, intensity:sky.intensity, simple:small, book:book)
        if mix.usesParticles(hud:sky.mode == .nature) {
            // Keep the user's desktop behind the trail. All displays share
            // one path simulation in desktop points; each clips its own part.
            guard mix.cinematicSpells else { return }
            let desktop = screens.reduce(CGRect.null) { $0.union($1.rect) }
            let effect = orbitEffects.draw(ink,mode:sky.mode,desktop:desktop,fitted:mix.modeCasting,expanded:mix.expandedOrbit,evolving:mix.evolvingSpells,forms:mix.interactiveSpells,flowing:mix.flowingSpells)
            image.sky = WandLightStreams.Sky(opacity:Float(sky.fade),mode:sky.mode,canvas:ink,effect:effect)
            return
        }
        image.sky = WandLightStreams.Sky(opacity:Float(visibility), mode:sky.mode, canvas:ink)
        // Don't build the old paths under a cinematic world. This used
        // to spend CPU on every portal even when fully covered.
        if mix.cinematicSpells && mix.changingWorlds { return }
        switch sky.mode {
        case .nature:
            WandNatureSpell.draw(ink)
            book?.draw(ink,mode:.nature)
            return
        case .electricity:
            WandStormSpell.draw(ink)
            book?.draw(ink,mode:.storm)
            return
        case .water: return
        case .fire: break
        }
        func ramp(_ a: CGFloat, _ b: CGFloat) -> CGFloat { Self.ease(lap,a,b) }
        func polar(_ angle: CGFloat, _ r: CGFloat) -> CGPoint { CGPoint(x: cos(angle)*r, y: sin(angle)*r) }
        func dot(_ p: CGPoint, _ r: CGFloat, _ path: CGMutablePath) {
            guard r>0.12 else { return }
            let c = fit.map(p)
            path.addEllipse(in: CGRect(x:c.x-r, y:c.y-r, width:2*r, height:2*r))
        }
        func segment(_ p: CGPoint, _ q: CGPoint, _ w: CGFloat, _ path: CGMutablePath) {
            guard w>0.08 else {return}
            Self.leaf(fit.map(p),fit.map(q),w,into:path)
        }
        func disk(_ radius: CGFloat, _ path: CGMutablePath, squash: CGFloat = 1) {
            guard radius>0.002 else {return}
            let m = CGAffineTransform(a:fit.xx, b:fit.xy, c:fit.xy*squash, d:fit.yy*squash,
                                      tx:fit.center.x,ty:fit.center.y)
            path.addEllipse(in:CGRect(x:-radius,y:-radius,width:2*radius,height:2*radius), transform:m)
        }
        // A missing or still warming GPU follows the same passage, with
        // the existing vector palette. Never reset progress on a handover.
        if let book, book.weight > 0 {
            disk(0.94 * book.weight,ink.night)
            book.draw(ink,mode:.fire)
            if book.weight >= 1 { return }
        }
        let px = min(2,max(0.60,minor/95))
        let light = ink.light, dark = ink.dark, heat = ink.heat
        // Alternate negative space with each rebirth. A different seed also
        // changes the sky, orbital spacing, star filaments and number of lenses.
        let inverse = !generation.isMultiple(of: 2)
        let star = inverse ? dark : light, skyFill = inverse ? ink.pearl : ink.night
        let point = max(px,minor*0.045)
        let children = 3 + Int(2*Self.grain(114,seed))
        let pores = 3 + Int(3*Self.grain(552,seed))
        if sky.ending > 0.22 && sky.intensity > 0.10 {
            let pulse = Self.ease(sky.ending,0.22,0.86)
            let r = 0.73 * pulse
            let width = max(0.65,minor*0.018) * sin(pulse * .pi) * sky.intensity
            for i in 0..<16 {
                let a = phase + CGFloat(i) * Self.circle/16
                let a0 = sky.fit.map(polar(a,r))
                let a1 = sky.fit.map(polar(a+0.34,r))
                Self.leaf(a0,a1,width,into:i%3 == 0 ? heat : light)
            }
        }
        if lap < 11 {
            // A luminous knot sheds three bodies. Each keeps its phase as
            // its orbit falls into the disc, innermost first.
            let night = ramp(1.8,4.3), eclipse = ramp(4,6.1), collapse = ramp(9.9,11)
            let zoom = 1-ramp(7.1,9.35)
            disk(0.74*night*(1-collapse), skyFill)
            if night>0 && collapse<1 {
                let count = small ? 8 : 27
                let web = ramp(7.5,9.45)
                func starNode(_ i: Int) -> CGPoint {
                    let scatter = Self.grain(i,seed+1)-0.5
                    let a = phase + CGFloat(i)*2.399963 + 0.36*scatter + spin*0.025
                    let r = (0.13+0.55*sqrt(CGFloat(i+1)/CGFloat(count)))*night*(1-collapse)
                    return polar(a+sense*collapse*1.7,r)
                }
                for i in 0..<count {
                    let scale = (0.53+0.8*Self.grain(i,seed+3))*px*night*(1-collapse)
                    let p = starNode(i)
                    dot(p,scale*(1+web),star)
                    if web>0 && i<count-5 {
                        let width = px*web*(1-collapse)
                        segment(p,starNode(i+5),width,heat)
                        if !small && i%2 == 0 { segment(p,starNode(i+3),0.66*width,star) }
                    }
                }
            }
            let size = minor * (0.055 + 0.15*ramp(0,2)) * zoom
            dot(.zero, size, heat)
            dot(.zero, size*0.71*(1-eclipse),light)
            if lap<7.9 {
                for i in 0..<children {
                    let j = CGFloat(i)*2/CGFloat(children-1)
                    let born = ramp(0.8+j*0.87,1.65+j*0.87)
                    let fall = ramp(4.4+j*0.84,5.85+j*0.84)
                    let radius = (0.31+0.18*j)*born*(1-fall)
                    let a = phase + j*2.09 + Self.grain(i,seed)*0.96 + spin*(1.35-0.32*j) + sense*fall*4
                    let planet = polar(a,radius)
                    dot(planet,minor*(0.085-0.012*j)*born*(1-fall),star)
                    if !tiny && born>0 && fall<1 {
                        for k in 0..<6 {
                            let t = CGFloat(k)/6
                            let p = polar(a-sense*t*1.8,radius+0.12*t*fall)
                            let b = polar(a-sense*(t+1/6)*1.8,radius+0.12*(t+1/6)*fall)
                            segment(p,b,(1-t)*px*(0.75+2*fall)*born*(1-fall),heat)
                        }
                    }
                }
            }
            if eclipse>0 && zoom>0 {
                // The same ring winds into spiral arms as the viewpoint recedes.
                let arms = ramp(6.7,8.4)
                let n = small ? 10 : 26
                for i in 0..<n {
                    func ring(_ index: Int) -> CGPoint {
                        let t = CGFloat(index)/CGFloat(n)
                        let angle = spin + t*Self.circle*(1+arms)
                        return polar(angle,0.215*zoom + 0.47*t*arms*zoom)
                    }
                    segment(ring(i),ring(i+1),px*eclipse*zoom*2,light)
                }
                dot(.zero, size*eclipse*0.88,inverse ? ink.glint : dark)
            }
            dot(.zero,point*ramp(9,10.9),heat)
        } else {
            // A pause at a single point, then pearl grows from it. Make the
            // sky itself turn edge-on before the hand-drawn line reopens.
            let reveal = ramp(11,12.2), chase = ramp(14,16), fold = ramp(16.7,18.4)
            let stitch = ramp(18.45,20.4), pop = ramp(21.4,23.85)
            let squash = 1 - fold*0.99
            disk(0.68*reveal*(1-stitch),inverse ? ink.night : ink.pearl,squash:squash)
            if lap<18.5 {
                let fluid = inverse ? light : dark
                for i in 0..<pores {
                    let j = CGFloat(i), a = phase + spin*(0.4+chase*0.55) + j*Self.circle/CGFloat(pores)
                    let r = (0.42-0.16*chase)*reveal
                    let pos = polar(a,r), center = CGPoint(x:pos.x,y:pos.y*squash)
                    let size = minor * (0.19+0.03*sin(spin+j)) * reveal * (1-fold)
                    dot(center,size,fluid)
                    let lens = ramp(12.7,13.8)*(1-chase)
                    if lens>0 {
                        for k in 0..<(small ? 1 : 5) {
                            let b = spin + Self.circle * Self.grain(k,seed+i)
                            let local = polar(b,0.12*Self.grain(k+3,seed+i))
                            dot(CGPoint(x:center.x+local.x,y:center.y+local.y),lens*px,inverse ? dark : ink.glint)
                        }
                    }
                    if chase>0 {
                        let n = small ? 4 : 9
                        // One continuous ribbon from each liquid lens. The
                        // width grows in the plane of the current ellipse.
                        for k in 0...2*n {
                            let t = CGFloat(min(k,2*n-k))/CGFloat(n)
                            let side: CGFloat = k <= n ? 1 : -1
                            let width = 0.13*chase*(1-t)*(1-fold)*side
                            let p = polar(a-sense*t*chase*3.8,r+0.36*t*chase+width)
                            let q = fit.map(CGPoint(x:p.x,y:p.y*squash))
                            if k == 0 { fluid.move(to:q) } else { fluid.addLine(to:q) }
                        }
                        fluid.closeSubpath()
                    }
                }
            }
            if fold>0 {
                // These are the first loop's real samples, not a canned ring.
                let count = sky.thread.count
                func node(_ k: Int) -> CGPoint {
                    let p = sky.thread[k%count]
                    let x = 0.61*cos(Self.circle*CGFloat(k)/CGFloat(count))
                    return CGPoint(x:(p.x*stitch+x*(1-stitch))*(1-pop),y:p.y*stitch*(1-pop))
                }
                for k in 0..<count {
                    let p = node(k)
                    segment(p,node(k+1),px*2.1*fold*(1-pop),heat)
                    let bloom = ramp(19+CGFloat(k)*0.075,21.3)*(1-ramp(21.4+CGFloat(k)*0.08,23.65))
                    if bloom>0 {
                        let r = (small ? 0.05 : 0.086)*minor*bloom
                        dot(p,r,light); dot(p,r*0.73,dark)
                        if !small {dot(CGPoint(x:p.x+0.04*bloom,y:p.y-0.04*bloom),r*0.45,ink.glint)}
                    }
                }
            }
            dot(.zero,point*(1-reveal)+minor*0.055*pop,heat)
        }
    }
}

// Ethan: "The waveform should get bigger and more crazy and more jittery". The centre line is not
// touched here. Every shape comes from the beads already laid and from `duration`, so nothing is
// stored and every count has a ceiling. Body and core only: the glow and the rim take turns to
// redraw, and anything this restless would leave ghosts in them. — Claude Opus 5.6
private extension WandPaintedLight {
    struct Gust {
        let force: CGFloat, fury: CGFloat, hue: CGFloat, clock: CGFloat, reach: CGFloat
        let infinity: Bool, first: Int
        let opening: CGFloat, growth: CGFloat
    }
    struct Shoot {
        let foot: CGPoint, angle: CGFloat, long: CGFloat, size: CGFloat, age: CGFloat, t: CGFloat
        let seed: Int, band: Int, great: Bool
    }
    /// Electricity, nature, then recording. Bands 4 to 6 are fire, so only recording may use them.
    static let outburstStrands: [[Int]] = [[0, 1, 2, 3, 0], [3, 3, 0, 3, 2], [5, 4, 6, 5, 4]]
    static let outburstRainbow: [[Int]] = [[2, 3, 0, 1], [0, 2, 3, 2], [5, 4, 6, 5]]
    private var outburstMode: Int { recording ? 2 : (nature ? 1 : 0) }

    func drawOutburst(_ image: Frame, energy: CGFloat, duration: CGFloat, infinity: Bool) {
        // Late frames thin it out. They never switch it off.
        let force: CGFloat = min(1, max(0, energy)) * (1 - 0.4 * strain)
        let electric = mix.evolvingSpells && material == .electricity && !previewOnly
        let growing = electric && !mix.interactiveSpells  // V5's wide, spiky wave
        guard force > 0.03, beads.count > (electric ? 2 : 6) else { return }
        let time: CGFloat = max(0, duration), fury: CGFloat = 1 - exp(-time / 12)
        // Ethan wants the spreading electricity to grow, with the same
        // fine centre. Stretch the existing five waves, never their pens.
        // Growth is gradual even after the tempo has reached its limit.
        let first = max(0, beads.count - Int(110 - 45 * strain))
        let growth: CGFloat = growing ? min(1, log1p(time/8)/2.64) : 0
        let opening: CGFloat = growing ? min(74,max(18,(travel-beads[first].travel)*0.62)) : 74
        // Earlier versions limit the whole wave inside a small loop.
        let room: CGFloat = infinity ? 22 + 0.6 * max(20, loop) : 120
        let base: CGFloat = (8 + 62 * force) * (1 + 0.55 * fury)
        var reach = min(room, base)
        if growing {
            let screen = screens.first(where:{ $0.rect.contains(hearth) })?.rect.size
            let short = screen.map { min($0.width,$0.height) } ?? 1024
            let limit = min(350,max(120,short*0.35))
            reach = min(limit,base + 260*growth*sqrt(force))
        }
        let gust = Gust(force: force, fury: fury, hue: Self.ease(time, 2.5, 9), clock: time,
                        reach: reach, infinity: infinity, first: first, opening: opening, growth: growth)
        if electric && mix.flowingSpells { flowingArc(image, gust); return }
        outburstWave(image, gust)
        if electric && mix.interactiveSpells {
            trailingLightning(image, gust)
        } else {
            outburstForks(image, gust)
        }
    }

    // Ethan, on the intense blue: "the whole trail itself as one long electricity
    // arc", "trails start moving off, rotating at an angle, like spreading out",
    // and "fade out the further it is from the center". — Claude Opus 5.6

    /// One place on the arc, from the pointer backwards.
    private struct ArcNode {
        let travel: CGFloat, open: CGFloat, width: CGFloat
    }

    /// The trail lets go of the path and becomes one long, open arc. Light coasts on the
    /// way it was going while it drifts outwards, so a loop uncoils into a wide turning
    /// sweep. Each place moves by its own age and never follows a later turn of the hand.
    /// Two finer strands part from it as the cast goes on. At most 330 slices in all.
    private func flowingArc(_ image: Frame, _ g: Gust) {
        let arrive: CGFloat = Self.ease(g.force, 0.03, 0.2)
        let count = beads.count
        guard arrive > 0.01, g.first >= 0, count - g.first > 3 else { return }
        let grow: CGFloat = Self.ease(g.clock, 0.2, 2.4) * (1 - exp(-g.clock / 7))
        // The smallest display sets the scale, so crossing between two can't resize it.
        let short: CGFloat = screens.map { min($0.rect.width, $0.rect.height) }.min() ?? 900
        let range: CGFloat = min(400, max(150, short * 0.38))
        let throwing: CGFloat = range * grow

        var nodes: [ArcNode] = [], flow: [SIMD4<Double>] = []
        nodes.reserveCapacity(count - g.first)
        flow.reserveCapacity(count - g.first)
        var turned: CGFloat = 0, before: CGVector?

        for i in stride(from: count - 1, through: g.first, by: -1) {
            let b = beads[i]
            guard b.life > 0, b.zest > 0, b.age < b.life else {
                arcStrands(image, g, nodes, flow, range: range, grow: grow, arrive: arrive)
                nodes.removeAll(keepingCapacity: true)
                flow.removeAll(keepingCapacity: true)
                before = nil
                continue
            }
            let n = b.normal
            if let m = before {
                turned += abs(atan2(m.dx * n.dy - m.dy * n.dx, m.dx * n.dx + m.dy * n.dy))
            }
            before = n

            let u: CGFloat = b.age / b.life, s = b.travel, behind: CGFloat = max(0, travel - s)
            // Nothing leaves the pointer, even when the hand stops and the light grows old there.
            let open: CGFloat = Self.ease(u, 0.04, 0.95) * (1 - exp(-behind / 160))
            let pull: CGFloat = b.lift.dx * n.dx + b.lift.dy * n.dy
            let outward: CGFloat = pull / (abs(pull) + 16)
            let breath: CGFloat = 0.10 * sin(s / 240 + 0.8 * g.clock)
            let bow: CGFloat = 0.26 * Self.rough(s / 430, 761) + breath
            let coast: CGFloat = 0.6 * throwing * open
            let away: CGFloat = (0.7 * outward + bow) * throwing * open
            let x: CGFloat = b.p.x + n.dy * coast + n.dx * away
            let y: CGFloat = b.p.y - n.dx * coast + n.dy * away
            flow.append(SIMD4(Double(x), Double(y), Double(n.dx), Double(n.dy)))

            // About a lap and a half shows. Older laps thin out instead of piling up.
            let laps: CGFloat = 1 - Self.ease(turned, 7.5, 11.5)
            let dry: CGFloat = 1 - Self.ease(u, 0.45, 1)
            let wake: CGFloat = Self.ease(behind, 14, 90)
            nodes.append(ArcNode(travel: s, open: open, width: min(1, 3 * b.zest) * laps * dry * wake))

            if b.start {
                arcStrands(image, g, nodes, flow, range: range, grow: grow, arrive: arrive)
                nodes.removeAll(keepingCapacity: true)
                flow.removeAll(keepingCapacity: true)
                before = nil
            }
        }
        arcStrands(image, g, nodes, flow, range: range, grow: grow, arrive: arrive)
    }

    /// One unbroken stretch. A lifted hand leaves two, and nothing is drawn between them.
    private func arcStrands(_ image: Frame, _ g: Gust, _ nodes: [ArcNode], _ flow: [SIMD4<Double>],
                            range: CGFloat, grow: CGFloat, arrive: CGFloat) {
        let n = nodes.count
        guard n > 3 else { return }
        let length: CGFloat = abs(nodes[0].travel - nodes[n - 1].travel)
        let spacing: CGFloat = max(1, length / CGFloat(n - 1))
        let span = Double(min(12, 28 / spacing))
        // Twice, so a sharp corner becomes a bend instead of a spike.
        let soft = Self.arcSoften(Self.arcSoften(flow, span), span)
        let shape = journey?.fit
        let edge: CGFloat = range * 1.9
        let part: CGFloat = (4 + 0.17 * range) * grow

        for k in 0..<3 {
            let joined: CGFloat
            switch k {
            case 0: joined = 1
            case 1: joined = Self.ease(g.clock, 1.5, 4.5)
            default: joined = Self.ease(g.clock, 3, 7) * (1 - min(1, max(0, strain)))
            }
            guard joined > 0.02 else { continue }
            let lane: CGFloat = k == 0 ? 0 : (k == 1 ? 1 : -0.72)
            let pen: CGFloat = (k == 0 ? 1.45 : 0.8) * joined * arrive * (0.55 + 0.45 * g.force)
            let phase: CGFloat = 0.7 * g.clock + 2.1 * CGFloat(k)
            for j in 0..<n {
                let node = nodes[j], q = soft[j]
                let drift: CGFloat = 0.28 * sin(node.travel / 190 + phase)
                let off: CGFloat = part * node.open * (lane + drift)
                let p = CGPoint(x: CGFloat(q.x) + CGFloat(q.z) * off, y: CGFloat(q.y) + CGFloat(q.w) * off)
                let far: CGFloat = 1 - Self.ease(hypot(p.x - hearth.x, p.y - hearth.y), 0.45 * edge, edge)
                let tips: CGFloat = min(1, CGFloat(j) / 6) * min(1, CGFloat(n - 1 - j) / 12)
                // A slow swell of light runs outwards. It changes the width a little and never blinks.
                let swell: CGFloat = 1 + 0.2 * sin(node.travel / 110 + 2 * g.clock)
                var half: CGFloat = pen * node.width * far * tips * swell * pocket(p)
                if let shape {
                    // Keep the spell's own figure clear.
                    let at = shape.local(p)
                    half *= 0.25 + 0.75 * Self.ease(hypot(at.x, at.y), 0.7, 1.15)
                }
                line.append(Slice(p: p, half: half, core: k == 0 ? half * 0.34 : 0))
            }
            dress(k, coat: 0, core: k == 0, in: image)
        }
    }

    /// A moving average of place and normal. It narrows to nothing at both ends, so the arc
    /// stays tied to the pointer.
    private static func arcSoften(_ values: [SIMD4<Double>], _ span: Double) -> [SIMD4<Double>] {
        let n = values.count
        guard n > 2, span > 0 else { return values }
        var sums = [SIMD4<Double>](repeating: .zero, count: n + 1)
        for i in 0..<n { sums[i + 1] = sums[i] + values[i] }
        func total(_ x: Double) -> SIMD4<Double> {
            let i = min(n - 1, max(0, Int(x)))
            return sums[i] + values[i] * (x - Double(i))
        }
        var result = values
        for i in 0..<n {
            let middle = Double(i) + 0.5
            let half = min(span, Double(min(i, n - 1 - i))) + 0.5
            result[i] = (total(middle + half) - total(middle - half)) / (2 * half)
        }
        return result
    }

    /// Ethan: keep the earlier fine wave at the tip. Let older parts of
    /// the stroke branch farther and finer as the cast goes on. The seed
    /// belongs to the place the pen passed, so nothing re-rolls each frame.
    private func trailingLightning(_ image: Frame, _ g: Gust) {
        let maturity = min(1,log1p(g.clock/7)/2.75)
        let rootLimit = 6
        let range = min(255, (screens.first { $0.rect.contains(hearth) }?.rect.height ?? 900)*0.26)
        let power = g.force * (1-0.45*strain)
        let growth = maturity * power
        let shape = journey?.fit
        var roots = 0
        for i in stride(from:beads.count-1,to:g.first,by:-1) {
            let b = beads[i]
            let cell = Int(b.travel/46)
            guard !b.start, b.life > 0, b.zest > 0, b.age > 0.045,
                  cell != Int(beads[i-1].travel/46) else { continue }
            let age = b.age/b.life
            let wake = Self.ease(travel-b.travel,24,78)*Self.ease(b.age,0.045,0.16)
            let dry = (1-Self.ease(age,0.52,0.97))*min(1,CGFloat(i-g.first)/9)
            guard wake*dry > 0.01 else { continue }
            let seed = cell &* 131
            let dir = atan2(b.normal.dy,b.normal.dx)
            let aim: CGFloat
            if let shape {
                // Leave the projected shape legible. Emerge from the outside
                // of its footprint even when he draws across the same waist.
                let radial = atan2(b.p.y-shape.center.y,b.p.x-shape.center.x)
                aim = radial + 0.30*sin(2*(dir-radial))
            } else { aim = dir + (Self.grain(seed,720) < 0.5 ? .pi : 0) }
            let angle = aim + (Self.grain(seed,721)-0.5)*0.82
            let taper = min(1,CGFloat(rootLimit-roots)*0.45)
            let width = min(1,b.zest*3)*power*wake*dry*taper
            let extent = (18+range*growth)*(0.6+0.4*Self.grain(seed,722))
            let unfold = Self.ease(age,0.06,0.59)
            let spread = min(1,growth*1.6)*(1-0.65*strain)
            // Six sites, four levels, at most 90 strokes across the whole
            // frame. Add no independent emitters, halos or white cores.
            func fork(_ start: CGPoint, _ direction: CGFloat, _ length: CGFloat,
                      _ pen: CGFloat, _ key: Int, _ level: Int) {
                let depth = CGFloat(level)
                let grown = Self.ease(unfold,depth*0.18,0.44+depth*0.18)
                let strength: CGFloat = level == 0 ? 1 : Self.ease(spread,depth*0.22-0.16,depth*0.22+0.14)
                let w = pen*grown*strength
                guard w > 0.06 else { return }
                let dx = cos(direction), dy = sin(direction)
                let reach = length*grown
                var tip = start
                for j in 0...5 {
                    let t = CGFloat(j)/5
                    let jag = j == 0 || j == 5 ? 0 : reach*0.19*(Self.grain(key,j+723)-0.5)
                    tip = CGPoint(x:start.x+dx*reach*t-dy*jag,y:start.y+dy*reach*t+dx*jag)
                    var half = w*(1-0.49*t)*pocket(tip)
                    if let shape {
                        let q = shape.local(tip)
                        half *= 0.12+0.88*Self.ease(hypot(q.x,q.y),0.78,1.18)
                    }
                    line.append(Slice(p:tip,half:half,core:0))
                }
                dress(level == 0 ? 1 : 0,coat:0,core:false,sharp:true,in:image)
                guard level < 3 else { return }
                for side in 0...1 {
                    let branch = key &* 2 &+ side &+ 1
                    let bend = (side == 0 ? -1.0 : 1.0)*(0.23+0.74*Self.grain(branch,731))
                    let scale = 0.43+0.14*Self.grain(branch,732)
                    fork(tip,direction+bend,length*scale,w*0.69,branch,level+1)
                }
            }
            fork(b.p,angle,extent,width*0.95,seed,0)
            roots += 1
            if roots >= rootLimit { break }
        }
    }

    /// Where strand `k` passes a bead. The noise is measured along the path, so a shape stays where
    /// it was drawn. It starts at nothing by the pointer and opens out behind it.
    private func outburstPoint(_ b: Bead, _ k: Int, _ g: Gust) -> CGPoint {
        let s = b.travel, u: CGFloat = min(1, b.age / b.life), n = CGFloat(k)
        let side: CGFloat = k.isMultiple(of: 2) ? 1 : -1
        let open: CGFloat = Self.ease(travel - s, 6, g.opening) * (0.6 + 0.4 * Self.ease(u, 0, 0.45))
        var bend: CGFloat
        if outburstMode == 0 {
            // Each place finds a new way on its own clock and then settles, so the crackle runs
            // down the trail. The light itself never blinks.
            let roll = min(5, Int(b.age * 15))
            let snap: CGFloat = 2 * Self.grain(Int(s * 8), 520 + k + 11 * roll) - 1
            bend = 0.55 * Self.shoulder(s / 97, 401 + k) + 0.45 * Self.shoulder(s / 41, 411 + k)
            bend += (0.12 + 0.6 * g.force) * snap
        } else {
            let drift: CGFloat = recording ? 2.6 * b.age : 0
            bend = 0.62 * Self.rough(s / 97 + drift, 401 + k) + 0.5 * Self.rough(s / 41 + drift, 411 + k)
            bend += 0.3 * g.force * sin(7 * b.age + s / 19 + 1.9 * n)
        }
        if g.infinity {
            // An angular swell that runs back along the eight, from the hand to the old end.
            let x: CGFloat = s / 118 + 1.7 * g.clock + 0.2 * n
            let saw: CGFloat = 4 * abs(x - floor(x) - 0.5) - 1
            bend += 0.6 * g.force * saw
        }
        var out: CGFloat = g.reach * (k > 2 ? 0.62 : 0.88) * (0.55 + 0.16 * n) * open * (0.3 * side + 0.8 * bend)
        if g.growth > 0 && g.infinity, let fit = stroke.fit {
            let radial = (b.p.x-fit.center.x)*b.normal.dx + (b.p.y-fit.center.y)*b.normal.dy
            // Leave the hollow inside an eight readable as its outer
            // branches grow, with a soft transition around the waist.
            let inside = Self.ease(-radial*(out < 0 ? -1:1),0,max(10,fit.minor))
            out += (max(-0.4*fit.minor,min(0.4*fit.minor,out))-out)*inside
        }
        let climb: CGFloat = recording ? 26 * g.force * u * u : 0
        return CGPoint(x: b.p.x + b.normal.dx * out, y: b.p.y + b.normal.dy * out - climb)
    }

    /// Two fine strands at first and five at full force. They spread and roughen, but never thicken.
    private func outburstWave(_ image: Frame, _ g: Gust) {
        let mode = outburstMode, bands = Self.outburstStrands[mode], sharp = mode == 0
        let arrive: CGFloat = Self.ease(g.force, 0.03, 0.14)
        for k in 0..<5 {
            let share: CGFloat = min(1, 1.5 + 4.2 * g.force - CGFloat(k))
            guard share > 0.05 else { return }
            let width: CGFloat = (k < 2 ? 1.05 : 0.8) * share * arrive
            for i in g.first..<beads.count {
                let b = beads[i], u: CGFloat = b.age / b.life, dry = b.zest <= 0 || u >= 1
                if b.start || dry { dress(bands[k], coat: 0, core: true, sharp: sharp, in: image) }
                guard !dry else { continue }
                let p = outburstPoint(b, k, g)
                let ramp = g.opening/74
                let ends: CGFloat = Self.ease(travel - b.travel, 10*ramp, 46*ramp) *
                    min(1, CGFloat(i - g.first) / (10*ramp))
                let left: CGFloat = min(1, 3 * b.zest) * (1 - Self.ease(u, 0.5, 1))
                let half: CGFloat = width * ends * left * pocket(p)
                line.append(Slice(p: p, half: half, core: half * 0.42))
            }
            dress(bands[k], coat: 0, core: true, sharp: sharp, in: image)
        }
    }

    /// What the wave throws off: lightning, shoots or flames. Each belongs to one stretch of the
    /// path, which settles its shape, side and colour for its whole short life. At most fourteen
    /// show at once and at most three of those are great ones.
    private func outburstForks(_ image: Frame, _ g: Gust) {
        let mode = outburstMode, cell: CGFloat = 72, limit = g.infinity ? 9 : 14
        let longest: CGFloat = mode == 0 ? 0.34 : (mode == 1 ? 0.6 : 0.44)
        let likely: CGFloat = 0.15 + 0.75 * g.force, wild: CGFloat = Self.ease(g.force, 0.5, 0.95)
        var count = 0, giants = 0
        for i in stride(from: beads.count - 1, to: g.first, by: -1) {
            guard count < limit else { return }
            let b = beads[i], id = Int(b.travel / cell)
            guard !b.start, b.zest > 0, id != Int(beads[i - 1].travel / cell) else { continue }
            let wait: CGFloat = 0.03 + 0.06 * Self.grain(id, 431), age: CGFloat = b.age - wait
            let t: CGFloat = age / min(longest, max(0.1, b.life - wait))
            guard t > 0, t < 1 else { continue }
            let foot = outburstPoint(b, id & 1, g)
            let chosen: CGFloat = Self.ease(likely - Self.grain(id, 432), 0, 0.2)
            // The oldest ones shrink as the ceiling nears, so none is cut off at full size.
            let spare: CGFloat = min(1, CGFloat(limit - count) / 3) * min(1, CGFloat(i - g.first) / 8)
            let size: CGFloat = chosen * spare * min(1, 3 * b.zest) * pocket(foot)
            guard size > 0.05 else { continue }
            count += 1

            let luck = Self.grain(id, 433), great = luck < 0.34
            let chance: CGFloat = (0.12 + 0.22 * g.fury) * wild
            let huge: CGFloat = Self.ease(chance - luck, 0, 0.05) * (1 - CGFloat(giants) / 3)
            if huge > 0 { giants += 1 }
            // On an eight they leave outwards, by the direction settled when the bead was laid.
            let pull: CGFloat = b.lift.dx * b.normal.dx + b.lift.dy * b.normal.dy
            let outward = g.infinity && abs(pull) > 1 ? pull > 0 : Self.grain(id, 434) < 0.5
            let side: CGFloat = outward ? 1 : -1
            let angle: CGFloat = atan2(b.normal.dy * side, b.normal.dx * side) + 1.5 * (Self.grain(id, 435) - 0.5)
            let short: CGFloat = (26 + 104 * g.force) * (0.6 + 0.6 * Self.grain(id, 436))
            let base: CGFloat = short + (130 + 200 * Self.grain(id, 437)) * huge
            // No extra emitters. At most three of the existing forks
            // reach far beyond the wave. Thin them under load.
            let extra = g.growth * (0.76 + 0.88*huge) * (1-strain)
            let long: CGFloat = min(790,base*(1+extra))
            let band = outburstBand(id, g)
            for prong in 0..<(g.infinity ? 2 : 1) {
                // An eight throws a shorter partner the other way, across its own loop.
                let share: CGFloat = prong == 0 ? 1 : 0.55
                let turn: CGFloat = prong == 0 ? angle : angle + CGFloat.pi + 0.9 * (Self.grain(id, 438) - 0.5)
                let shoot = Shoot(foot: foot, angle: turn, long: long * share, size: size, age: age, t: t,
                                  seed: id &* 128 &+ prong &* 64, band: band, great: great && prong == 0)
                switch mode {
                case 0: outburstBolt(shoot, in: image)
                case 1: outburstVine(shoot, in: image)
                default: outburstFlame(shoot, in: image)
                }
                if prong == 0 { outburstFlecks(shoot, id, g, in: image) }
            }
        }
    }
    /// The usual colours first. The rest of the rainbow arrives with time, not with speed, so a
    /// change of pace cannot make a colour flicker.
    private func outburstBand(_ id: Int, _ g: Gust) -> Int {
        let mode = outburstMode, pick = min(3, Int(4 * Self.grain(id, 441)))
        if mode == 2 || Self.grain(id, 442) < 0.75 * g.hue { return Self.outburstRainbow[mode][pick] }
        return mode == 1 ? 3 : pick & 1
    }

    /// Lightning with limbs. It leaps out at once and changes its way a few times as it fades.
    private func outburstBolt(_ s: Shoot, in image: Frame) {
        let roll = min(5, Int(s.age * 14)), seed = s.seed &+ roll &* 8, steps = s.great ? 16 : 7
        let long: CGFloat = s.long * min(1, 0.35 + s.age / 0.045), x = cos(s.angle), y = sin(s.angle)
        let width: CGFloat = (s.great ? 1.5 : 1.05) * s.size * (1 - s.t * s.t)
        func joint(_ i: Int) -> CGPoint {
            let t = CGFloat(i) / CGFloat(steps)
            let jag: CGFloat = i == 0 ? 0 : (2 * Self.grain(i, seed) - 1) * min(22, 0.62 * long / CGFloat(steps))
            let off: CGFloat = jag + 0.3 * long * t * Self.rough(2.4 * t, s.seed &+ 50)
            return CGPoint(x: s.foot.x + x * long * t - y * off, y: s.foot.y + y * long * t + x * off)
        }
        for i in 0...steps {
            let p = joint(i), t = CGFloat(i) / CGFloat(steps)
            let half: CGFloat = width * (1 - 0.9 * t) * pocket(p)
            line.append(Slice(p: p, half: half, core: half * 0.45))
        }
        dress(s.band, coat: 0, core: true, sharp: true, in: image)
        let limbs = s.great ? 4 : 2
        for m in 0..<limbs {
            let root = joint(1 + m * (steps - 2) / limbs), side: CGFloat = m.isMultiple(of: 2) ? 1 : -1
            let lean: CGFloat = s.angle + side * (0.4 + 0.7 * Self.grain(m, s.seed &+ 51))
            let far: CGFloat = long * (0.16 + 0.24 * Self.grain(m, s.seed &+ 52))
            let dx = cos(lean), dy = sin(lean)
            for i in 0...3 {
                let t = CGFloat(i) / 3
                let jag: CGFloat = i == 0 ? 0 : 0.2 * far * (2 * Self.grain(i + 4 * m, seed &+ 1) - 1)
                let p = CGPoint(x: root.x + dx * far * t - dy * jag, y: root.y + dy * far * t + dx * jag)
                let half: CGFloat = 0.6 * width * (1 - t) * pocket(p)
                line.append(Slice(p: p, half: half, core: half * 0.45))
            }
            dress(s.band, coat: 0, core: true, sharp: true, in: image)
        }
    }

    /// A shoot that grows out of the wave, curls at its tip and opens leaves on the way.
    private func outburstVine(_ s: Shoot, in image: Frame) {
        let steps = s.great ? 16 : 8, leaves = image.tube(3)
        let grow: CGFloat = Self.ease(s.t, 0, 0.5), fade: CGFloat = s.size * (1 - Self.ease(s.t, 0.62, 1))
        let hand: CGFloat = Self.grain(1, s.seed) < 0.5 ? -1 : 1
        let curl: CGFloat = hand * (1.2 + 2.2 * Self.grain(2, s.seed)), pace: CGFloat = s.long * grow / CGFloat(steps)
        var at = s.foot
        for i in 0...steps {
            let k = CGFloat(i) / CGFloat(steps), clear: CGFloat = fade * pocket(at)
            let half: CGFloat = (s.great ? 1.5 : 1.1) * clear * (1 - 0.85 * k)
            line.append(Slice(p: at, half: half, core: half * 0.3))
            let turn: CGFloat = s.angle + curl * k * k + 0.22 * sin(6 * s.age + 4 * k)
            if i > 0, i < steps {
                let side: CGFloat = i.isMultiple(of: 2) ? 1 : -1
                let lean: CGFloat = turn + side * (0.6 + 0.6 * Self.grain(i, s.seed &+ 50))
                let size: CGFloat = (9 + 13 * Self.grain(i, s.seed &+ 51)) * (1 - 0.5 * k)
                let open: CGFloat = size * clear * Self.ease(grow, 0.6 * k, 0.6 * k + 0.4)
                let tip = CGPoint(x: at.x + cos(lean) * open, y: at.y + sin(lean) * open)
                Self.leaf(at, tip, 0.2 * open, into: leaves.body)
                Self.leaf(at, tip, 0.03 * open, into: leaves.core)
            }
            at.x += cos(turn) * pace; at.y += sin(turn) * pace
        }
        dress(3, coat: 0, core: true, in: image)
        // Some end in a loose, uneven flower once the colours have arrived.
        guard s.band != 3 else { return }
        let petals = image.tube(s.band), open: CGFloat = fade * Self.ease(s.t, 0.3, 0.6) * pocket(at)
        for i in 0..<5 {
            let a: CGFloat = CGFloat(i) * Self.circle / 5 + 0.7 * Self.grain(i, s.seed &+ 52)
            let r: CGFloat = (6 + 7 * Self.grain(i, s.seed &+ 53)) * open
            Self.leaf(at, CGPoint(x: at.x + cos(a) * r, y: at.y + sin(a) * r), 0.28 * r, into: petals.body)
        }
    }

    /// Recording only. Fire always climbs, whichever way it was thrown. The great ones also raise
    /// an arch of plasma, like the edge of the sun.
    private func outburstFlame(_ s: Shoot, in image: Frame) {
        let x: CGFloat = 0.55 * cos(s.angle), y: CGFloat = 0.55 * sin(s.angle) - 0.75, far: CGFloat = max(0.1, hypot(x, y))
        let d = CGVector(dx: x / far, dy: y / far), left: CGFloat = 1 - s.t, rise: CGFloat = Self.ease(s.t, -0.1, 0.35)
        let tall: CGFloat = min(68, s.long * s.size) * rise, wide: CGFloat = 0.073 * tall * left
        // Keep the whole flame off the pointer, not only its foot.
        let hx: CGFloat = hearth.x - s.foot.x, hy: CGFloat = hearth.y - s.foot.y
        let near: CGFloat = min(tall, max(0, hx * d.dx + hy * d.dy))
        let clear: CGFloat = Self.ease(hypot(hx - d.dx * near, hy - d.dy * near), 10 + 2 * wide, 32 + 2 * wide)
        let sway: CGFloat = 0.26 * tall * sin(9 * s.age + Self.circle * Self.grain(1, s.seed))
        if clear > 0.05 {
            let high: CGFloat = tall * clear, w: CGFloat = wide * clear, lean: CGFloat = sway * clear
            tongue(s.foot, high, w, lean, along: d, into: image.tube(4).body)
            tongue(s.foot, 0.7 * high, 0.56 * w, 0.7 * lean, along: d, into: image.tube(5).body)
            tongue(s.foot, 0.42 * high, 0.3 * w, 0.4 * lean, along: d, into: image.tube(6).body)
        }
        guard s.great else { return }
        let hand: CGFloat = Self.grain(2, s.seed) < 0.5 ? -1 : 1, spread: CGFloat = 0.7 * s.long * hand
        for ring in 0..<2 {
            let high: CGFloat = 0.55 * s.long * rise * (ring == 0 ? 1 : 0.84)
            let width: CGFloat = (ring == 0 ? 1.7 : 0.9) * s.size * left
            for i in 0...14 {
                let k = CGFloat(i) / 14, swell: CGFloat = sin(CGFloat.pi * k), across: CGFloat = spread * k
                let up: CGFloat = swell * (high + 0.08 * s.long * Self.rough(5 * k - 3 * s.age, s.seed &+ 50 + ring))
                let p = CGPoint(x: s.foot.x - d.dy * across + d.dx * up, y: s.foot.y + d.dx * across + d.dy * up)
                let half: CGFloat = width * swell * pocket(p)
                line.append(Slice(p: p, half: half, core: half * 0.35))
            }
            dress(ring == 0 ? 5 : 6, coat: 0, core: true, in: image)
        }
    }

    /// Up to three loose pieces from each root. Sparks drop, leaves tumble and embers climb.
    private func outburstFlecks(_ s: Shoot, _ id: Int, _ g: Gust, in image: Frame) {
        let mode = outburstMode
        let pull: CGFloat = mode == 0 ? 190 : (mode == 1 ? 60 : -150)
        for m in 0..<3 {
            let share: CGFloat = min(1, 3.4 * g.force - CGFloat(m)) * s.size * min(1, 3 * (1 - s.t))
            guard share > 0.05 else { return }
            let a: CGFloat = s.angle + 2.4 * (Self.grain(m, s.seed &+ 54) - 0.5), dx = cos(a), dy = sin(a)
            let speed: CGFloat = (120 + 330 * Self.grain(m, s.seed &+ 55)) * (0.5 + 0.5 * g.force)
            let gone: CGFloat = speed * s.age * (1 - 0.4 * s.t)
            let p = CGPoint(x: s.foot.x + dx * gone, y: s.foot.y + dy * gone + pull * s.age * s.age)
            let clear: CGFloat = share * pocket(p), path = image.tube(outburstBand(id &+ 977 &* (m + 1), g)).body
            if mode == 1 {
                // A tumbling leaf narrows as it turns edge-on.
                let roll: CGFloat = a + 5 * s.age, long: CGFloat = (4 + 4 * Self.grain(m, s.seed &+ 56)) * clear
                let x: CGFloat = cos(roll) * long, y: CGFloat = sin(roll) * long
                let flat: CGFloat = max(0.25, abs(cos(8 * s.age + 2 * CGFloat(m))))
                Self.leaf(CGPoint(x: p.x - x, y: p.y - y), CGPoint(x: p.x + x, y: p.y + y), 0.5 * long * flat, into: path)
            } else if clear > 0.05 {
                let long: CGFloat = (mode == 0 ? 10 : 6) * clear
                Self.tear(CGPoint(x: p.x - dx * long, y: p.y - dy * long), p, 0.9 * clear, into: path)
            }
        }
    }
}
