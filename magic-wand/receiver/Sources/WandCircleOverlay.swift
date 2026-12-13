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
            guard let trace=circleOverlay.start(at:currentPointerOrigin(),displays:pointerDisplays,rainbow:debugControlFlags[.rainbowScreenshot] ?? true) else{return}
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
    static let maxPieces=32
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
    static func midpoint(_ a:CGPoint,_ b:CGPoint)->CGPoint {
        CGPoint(x:(a.x+b.x)/2,y:(a.y+b.y)/2)
    }
    func color(_ i:Int)->NSColor {
        guard let start else{return .cyan}
        let span=max(1,points.count-1)
        return Self.colors[(start+min(300,span*2)+i*Self.paletteSize/span)%Self.paletteSize]
    }
}

private final class WandTraceView:NSView {
    let origin:CGPoint
    var ink=WandStroke.empty
    override var isFlipped:Bool {true}
    init(screen:NSScreen,top:CGFloat) {
        origin=CGPoint(x:screen.frame.minX,y:top-screen.frame.maxY)
        super.init(frame:CGRect(origin:.zero,size:screen.frame.size))
        wantsLayer=true
    }
    required init?(coder:NSCoder){nil}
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
    /// Fixed bounds, local rotation only. Core Animation does the finite
    /// finish; there is no display link, animation timer or per-frame Swift work.
    func finish(_ shot:WandCaptureQueue.Shot,success:Bool,reduced:Bool) {
        let box=shot.rect.offsetBy(dx:-origin.x,dy:-origin.y)
        guard bounds.intersects(box),let layer else{return}
        func add(_ shape:CAShapeLayer,duration:Double,angle:CGFloat=0) {
            shape.fillColor=nil;shape.lineWidth=2;shape.lineCap = .round;shape.lineJoin = .round
            shape.shadowColor=NSColor.black.cgColor;shape.shadowOpacity=0.8
            shape.shadowRadius=1;shape.shadowOffset = .zero
            shape.opacity=0;layer.addSublayer(shape)
            let fade=CABasicAnimation(keyPath:"opacity")
            fade.fromValue=1;fade.toValue=0;fade.duration=duration
            shape.add(fade,forKey:"fade")
            if angle != 0 {
                let spin=CABasicAnimation(keyPath:"transform.rotation.z")
                spin.fromValue=0;spin.toValue=angle;spin.duration=duration
                shape.add(spin,forKey:"turn")
            }
            DispatchQueue.main.asyncAfter(deadline:.now()+duration) {shape.removeFromSuperlayer()}
        }
        CATransaction.begin();CATransaction.setDisableActions(true)
        defer {CATransaction.commit()}
        if !reduced {
            let points=shot.ink.points
            for (a,b) in WandStroke.pieces(points,limit:WandStroke.maxPieces) {
                let centre=WandStroke.midpoint(local(points[a]),local(points[b]))
                let shape=CAShapeLayer(),path=CGMutablePath()
                for i in a...b {
                    let p=local(points[i]),d=CGPoint(x:p.x-centre.x,y:p.y-centre.y)
                    if i==a {path.move(to:d)}else{path.addLine(to:d)}
                }
                shape.path=path;shape.position=centre;shape.strokeColor=shot.ink.color(a).cgColor
                add(shape,duration:0.19,angle:0.82)
            }
        }
        let outline=CAShapeLayer(),path=CGMutablePath()
        path.addRect(box.insetBy(dx:1,dy:1))
        if !success {path.move(to:box.origin);path.addLine(to:CGPoint(x:box.maxX,y:box.maxY))}
        outline.path=path;outline.strokeColor=(success ? NSColor.systemGreen:NSColor.systemOrange).cgColor
        add(outline,duration:0.55)
    }
}

/// Main-thread ownership. Capture only with all ink and prior feedback hidden.
/// The next press and drawing never wait on the previous save or fade.
final class WandCaptureQueue {
    struct Shot {let rect:CGRect;let ink:WandStroke}
    private var waiting=[Shot]()
    private(set) var taking=false
    private(set) var hidden=false
    var show:()->Void={}
    func readFinished(){
        guard hidden else{return}
        hidden=false
        show()
    }
    var hide:()->Void={}
    var capture:((Shot,@escaping (Bool)->Void)->Void)?
    var report:(Shot,Bool)->Void={_,_ in}
    func submit(_ shot:Shot){
        waiting.append(shot)
        next()
    }
    private func next(){
        guard !taking,!waiting.isEmpty,let capture else{return}
        let shot=waiting.removeFirst()
        taking=true;hidden=true
        hide()
        capture(shot){[weak self] success in
            guard let self else{return}
            self.readFinished()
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
        queue.hide={ [weak self] in
            for (panel,_) in self?.panels ?? [] {panel.orderOut(nil)}
            CATransaction.flush()
        }
        queue.show={ [weak self] in self?.render() }
        queue.capture={ [weak queue] shot,complete in
            DispatchQueue.main.async {
                guard #available(macOS 15.2,*) else{complete(false);return}
                SCScreenshotManager.captureImage(in:shot.rect) {image,_ in
                    // Repaint the next stroke as soon as macOS has the image.
                    // Disk writes never hold the ink hidden.
                    DispatchQueue.main.async {queue?.readFinished()}
                    DispatchQueue.global(qos:.utility).async {
                        let success=image.map {WandScreenshotFile.save($0,bounds:shot.rect)} ?? false
                        DispatchQueue.main.async {complete(success)}
                    }
                }
            }
        }
        queue.report={ [weak self] shot,success in
            log("CIRCLE_SCREENSHOT",success ? "saved":"capture or save failed")
            self?.results.append((shot,success))
            // Let a queued capture hide its panels before presenting results.
            DispatchQueue.main.async {self?.presentNext()}
        }
        return queue
    }()
    func start(at origin:CGPoint,displays:[CGRect],rainbow:Bool)->WandCircleTrace? {
        let hue=rainbow ? Int.random(in:0..<WandStroke.paletteSize):nil
        let path=WandCircleTrace(origin:origin,displays:displays) { [self] bounds,points in
            let final=WandStroke(points:points,start:hue)
            DispatchQueue.main.async {
                self.ink = .empty
                if let bounds {self.shots.submit(.init(rect:bounds,ink:final))}
                else {self.render()}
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
        guard !shots.hidden else{return}
        if ink.points.isEmpty && fading==0 {
            for (panel,_) in panels {panel.orderOut(nil)}
            panels.removeAll();return
        }
        if panels.isEmpty,let first=NSScreen.screens.first {
            for screen in NSScreen.screens {
                let view=WandTraceView(screen:screen,top:first.frame.maxY)
                let p=NSPanel(contentRect:screen.frame,styleMask:[.borderless,.nonactivatingPanel],
                              backing:.buffered,defer:false,screen:nil)
                p.backgroundColor = .clear;p.isOpaque=false;p.hasShadow=false;p.ignoresMouseEvents=true
                p.hidesOnDeactivate=false;p.collectionBehavior=[.canJoinAllSpaces,.fullScreenAuxiliary,.ignoresCycle]
                p.level = .screenSaver;p.contentView=view;p.setFrame(screen.frame,display:false)
                panels.append((p,view))
            }
        }
        for (panel,view) in panels {
            view.ink=ink;view.needsDisplay=true
            if !panel.isVisible {view.displayIfNeeded();panel.orderFrontRegardless()}
        }
    }
    private func presentNext() {
        guard !showingResult,!shots.hidden,!results.isEmpty else{return}
        showingResult=true
        let (shot,success)=results.removeFirst()
        // A fast batch can finish together. Give each result its own onset.
        DispatchQueue.main.asyncAfter(deadline:.now()+0.20) { [weak self] in
            self?.showingResult=false;self?.presentNext()
        }
        fading+=1;render()
        let reduced=NSWorkspace.shared.accessibilityDisplayShouldReduceMotion
        for (_,view) in panels {view.finish(shot,success:success,reduced:reduced)}
        DispatchQueue.main.asyncAfter(deadline:.now()+0.56){[weak self] in
            guard let self else{return}
            self.fading-=1;self.render()
        }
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
