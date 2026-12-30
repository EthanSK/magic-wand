import Foundation
import ImageIO
import CoreGraphics
enum Key {case circleScreenshot,rainbowScreenshot,screenshotCursor,screenshotPreview}
struct Pause {var paused=false}
struct Held {var active=false}
struct Pointer {var mouseButtonHeld=false}
final class Fixture {
    let screenshot=WandScreenshotGesture()
    let circling=WandCircling()
    var ready=true,restoring=false,actionPause=Pause(),hudSession=false,hudButtonHeld=false
    var scrollActive=false,heldScroll=Held(),pointerRouter=Pointer(),buttons=0,screenshotActive=false
    var senseRoleRouter=WandSenseRoleRouter(firmware:26)
    var selectedReviewMode:String?,debugControlFlags:[Key:Bool]=[.circleScreenshot:true]
    let pointerDisplays=[CGRect(x:-500,y:-400,width:600,height:600)]
    var captured=[CGRect](),ends=0
    var circleOverlay:Fixture {self}
    var cursorChoice:Bool?
    var screenshotLineColor=0xffff
    var senseVirtual:Fixture? {self}
    func drawingLight(_ rgb:Int?){}
    func start(at p:CGPoint,displays:[CGRect],rainbow:Bool,showsCursor:Bool,preview:Bool,rgb:Int,light:@escaping (Int?)->Void)->WandCircleTrace? {
        precondition(preview == (debugControlFlags[.screenshotPreview] != false))
        cursorChoice=showsCursor
        return WandCircleTrace(origin:p,displays:displays){[unowned self] result,_ in
            self.ends+=1
            if let result {self.captured.append(result)}
        }
    }
    func currentPointerOrigin()->CGPoint {CGPoint(x:-150,y:-100)}
    func takeScreenshotPointer(follow:String){}
    func endScreenshot(reason:String,contextActive:Bool){screenshot.end(contextActive:contextActive)}
    /*HANDLER*/
}
for swapped in [true,false] {
    var current=WandSenseRoleRouter(firmware:26,swapped:swapped)
    precondition(current.frame(4)==0 && current.circleDown)
    precondition(current.frame(0)==0 && !current.circleDown)
    var old=WandSenseRoleRouter(firmware:16,swapped:swapped)
    precondition(old.frame(4)==4 && !old.circleDown)
}
// Only the mouse + right chord gets the review exception, never the
// standalone key. Releasing mouse before right must still finish once.
for mode in ["changes","files"] {
    let h=Fixture();h.selectedReviewMode=mode
    precondition(h.senseRoleRouter.frame(4)==0)
    h.circleKey(wasDown:false,down:true,other:0,at:1)
    precondition(!h.screenshot.ownsPointer && h.selectedReviewMode==mode)
}
for trial in ["changes","files","right","left","open","line","cancel","timeout","competing","pause","disabled","parked","held"] {
    let h=Fixture()
    if trial=="changes" || trial=="files" {
        h.selectedReviewMode=trial
        let layout=WandSenseKeyLayout(firmware:31,code:"2735--")!
        h.senseRoleRouter=WandSenseRoleRouter(firmware:31,layout:layout)
        _=h.senseRoleRouter.keySteps("in D3=1:0 D5=1:0",at:0,reviewing:true)
        _=h.senseRoleRouter.frame(1,at:0.2,allowShortcut:true,reviewing:true)
        let pair=h.senseRoleRouter.keySteps("in D5=0:1",at:0.8,heldMouse:true,reviewing:true)
        precondition(pair.last?.circle==true && pair.last?.mask==0)
    }
    if trial=="left" {h.debugControlFlags[.screenshotPreview]=false}
    if trial=="open" {h.debugControlFlags[.screenshotCursor]=true}
    h.hudSession=trial=="parked" || trial=="held"
    h.hudButtonHeld=trial=="held"
    if trial=="disabled" {h.debugControlFlags[.circleScreenshot]=false}
    h.circleKey(wasDown:false,down:true,other:0,at:1)
    if trial=="disabled" || trial=="held" {precondition(!h.screenshot.ownsPointer);continue}
    precondition(h.cursorChoice==(trial=="open"))
    let path=h.screenshot.trace!
    var x=0,y=0
    for i in 1...(trial=="open" ? 42:64) {
        let radians=Double(i)*Double.pi/32
        let dx=Int((50*cos(radians)-50).rounded()),dy=trial=="line" ? dx:Int((40*sin(radians)).rounded())*(trial=="left" ? -1:1)
        path.move(x:dx-x,y:dy-y,now:1+Double(i)/200);x=dx;y=dy
    }
    if let mode=h.selectedReviewMode {
        _=h.senseRoleRouter.frame(0,at:1.33,reviewing:true)
        _=h.senseRoleRouter.keySteps("in D5=1:2",at:1.4,reviewing:true)
        precondition(!h.senseRoleRouter.mouseClaimed && mode==trial)
    }
    if trial=="pause" {h.actionPause.paused=true}
    if trial=="cancel" {h.screenshot.end(contextActive:false)}
    if trial=="competing" {h.circleKey(wasDown:true,down:true,other:1,at:1.35)}
    h.circleKey(wasDown:true,down:false,other:0,at:trial=="timeout" ? 2.5:1.4)
    path.finish(capture:true)
    precondition(h.ends==1 && !h.screenshot.ownsPointer)
    if trial=="parked" {precondition(h.hudSession)}
    if ["right","left","parked","files","changes"].contains(trial) {
        precondition(h.captured==[CGRect(x:-250,y:-140,width:100,height:80)])
    } else if ["open","line"].contains(trial) {
        precondition(h.captured.count==1 && h.captured.first==path.bounds)
    } else {precondition(h.captured.isEmpty)}
}
let long=WandCircleTrace(origin:.zero,displays:[CGRect(x:0,y:0,width:120,height:80)]){_,_ in}
var accepted=0,frames=0,arc=0.0
long.paint={points,start,end in
    frames+=1
    if frames%3==0 {return false}
    precondition(arc==start && end>start)
    arc=end;accepted+=points.count-1;return true
}
for i in 0..<50000 {long.move(x:i%2==0 ? 200:-200,y:2,now:Double(i)/416)}
precondition(accepted+long.points.count-1==50000 && long.points.count<=16 && long.cursor.y==79)
let timing=WandInputTiming()
for second in 1...201 {
    let t=Double(second)
    timing.received(at:t-0.01,started:t)
    timing.frame(sequence:UInt32(second),micros:UInt32(second)*1_000_000,readings:3,
                 age:0.012,elapsed:0.003,touch:true,button:false)
    timing.raw();timing.posted(start:t,end:t+0.001);timing.delivered(seconds:0.004)
}
precondition(timing.history.count==60 && timing.history.first!.second==141)
precondition(timing.history.allSatisfy{$0.readings==3 && $0.raw==1 && $0.posts==1 && $0.queueMS>9.99 && $0.batchMS==4})
precondition(timing.history.allSatisfy{$0.deviceSpanMS==1000 && $0.sequenceGaps==0})
timing.received(at:500,started:500);precondition(timing.history.isEmpty)
timing.reset();precondition(timing.history.isEmpty)

// One delayed host second can contain little device time even while every
// packet arrives. Measure actual post cost on both immediate and drag lanes.
do {
    let t=WandInputTiming()
    func frame(_ seq:UInt32,_ us:UInt32) {
        t.frame(sequence:seq,micros:us,readings:3,age:0,elapsed:0,touch:true,button:false)
    }
    t.received(at:0,started:0)
    frame(.max-1,.max-1999);frame(.max,.max-999);frame(0,0)
    frame(3,3000);frame(4,2900);frame(5,4000)
    t.interruptFrameTiming()
    frame(800,800_000);frame(801,801_000)
    t.posted(start:0,end:0.007,immediate:true)
    t.posted(start:0.1,end:0.109)
    t.posted(start:0.2,end:0.217)
    t.posted(start:0.3,end:0.453)
    t.delivered(seconds:0.454)
    t.received(at:1,started:1)
    let first=t.history[0]
    precondition(first.deviceSpanMS==7 && first.sequenceGaps==1 && first.sequencesMissing==2)
    precondition(first.frames==8 && first.readings==24 && first.posts==4)
    precondition(abs(first.totalPostMS-186)<0.001 && abs(first.postMS-153)<0.001)
    precondition(first.postsOver8MS==3 && first.postsOver16MS==2 && first.postsOver50MS==1)
    precondition(first.immediate==1 && t.delay(at:1)?["post"]==7)
    let bytes=try JSONEncoder().encode(t.history)
    let decoded=try JSONDecoder().decode([WandInputTiming.Window].self,from:bytes)
    precondition(decoded[0].postsOver50MS==1 && decoded[0].sequencesMissing==2)
    t.reset()
    t.received(at:2,started:2);frame(900,950_000)
    t.received(at:3,started:3)
    precondition(t.history[0].deviceSpanMS==0 && t.history[0].sequencesMissing==0)
}

// A “normal screenshot” needs the marker read by the recording watcher.
// Use an offscreen image and a private directory. No display or input access.
let folder=URL(fileURLWithPath:CommandLine.arguments[0]).deletingLastPathComponent().appendingPathComponent("screens")
let fm=FileManager.default
try fm.createDirectory(at:folder,withIntermediateDirectories:false)
let pixels=CGContext(data:nil,width:60,height:40,bitsPerComponent:8,bytesPerRow:0,space:CGColorSpaceCreateDeviceRGB(),bitmapInfo:CGImageAlphaInfo.premultipliedLast.rawValue)!.makeImage()!
let captureBounds=CGRect(x:-30,y:10,width:30,height:20)
let now=Date()
func saveCapture()->URL {
    WandScreenshotFile.write(pixels,bounds:captureBounds,in:folder,at:now)!
}
let first=saveCapture()
precondition(first.lastPathComponent.hasPrefix("Screenshot ") && first.pathExtension=="png")
let second=saveCapture()
precondition(second.deletingPathExtension().lastPathComponent==first.deletingPathExtension().lastPathComponent+" (2)")
let names=try fm.contentsOfDirectory(atPath:folder.path)
precondition(names.count==2)
func metadata(_ key:String) -> Any {
    let attribute="com.apple.metadata:"+key
    let size=getxattr(first.path,attribute,nil,0,0,0)
    precondition(size>0 && size<1024)
    var buffer=Data(count:size)
    let count=buffer.withUnsafeMutableBytes {getxattr(first.path,attribute,$0.baseAddress,size,0,0)}
    precondition(count==size)
    return try! PropertyListSerialization.propertyList(from:buffer,format:nil)
}
precondition(metadata("kMDItemIsScreenCapture") as? Bool == true)
precondition(metadata("kMDItemScreenCaptureType") as? String == "selection")
precondition(metadata("kMDItemScreenCaptureGlobalRect") as? [Double] == [-30,10,30,20])
let source=CGImageSourceCreateWithURL(second as CFURL,nil)!
let props=CGImageSourceCopyPropertiesAtIndex(source,0,nil) as! [CFString:Any]
let exif=props[kCGImagePropertyExifDictionary] as! [CFString:Any]
precondition(exif[kCGImagePropertyExifUserComment] as? String == "Screenshot")
precondition(WandScreenshotFile.write(pixels,bounds:captureBounds,in:first,at:now)==nil)

// Any open path counts. Mid-stroke extrema and tiny final points survive decimation.
let displays=[CGRect(x:0,y:0,width:500,height:500)]
var selections=[CGRect]()
func stroke(_ moves:[(Int,Int)],cancel:Bool=false) {
    let trace=WandCircleTrace(origin:CGPoint(x:55,y:55),displays:displays){rect,points in
        if let rect {selections.append(rect)}
        precondition(!points.isEmpty)
    }
    for (x,y) in moves {trace.move(x:x,y:y,now:0)}
    trace.finish(capture:!cancel);trace.finish(capture:true)
}
stroke([]);stroke([(80,0)]);stroke([(1,1)]);stroke([(25,25)],cancel:true)
precondition(selections.isEmpty)
stroke([(40,-50),(-80,95),(42,-52),(15,4)])
stroke([(40,-50),(-80,95),(42,-52),(-2,7)])
precondition(selections==Array(repeating:CGRect(x:15,y:5,width:80,height:95),count:2))
stroke([(-300,-300),(600,600)])
precondition(selections.last==CGRect(x:0,y:0,width:499,height:499))
let shots=WandCaptureQueue()
var callbacks=[(Bool)->Void](),receipts=[Int]()
shots.capture={shot,done in precondition(shot.showsCursor==Int(shot.rect.width).isMultiple(of:2)); precondition(shots.taking && callbacks.isEmpty);callbacks.append(done)}
shots.report={shot,ok in receipts.append(Int(shot.rect.width)*(ok ? 1:-1))}
for i in 20...39 {shots.submit(.init(rect:CGRect(x:0,y:0,width:i,height:30),showsCursor:i.isMultiple(of:2)))}
for i in 20...39 {
    precondition(callbacks.count==1 && shots.taking)
    callbacks.removeFirst()(i != 24)
}
precondition(!shots.taking && receipts==(20...39).map{$0==24 ? -24:$0})
precondition(WandStroke.hue(137,720)==137)
precondition(WandStroke.lamp(180,0)==0x00ffff)
precondition(WandStroke.lamp(0,0) != 0xff0000)
precondition(WandStroke(points:long.points,start:nil).color(2).greenComponent==1)
precondition(WandStroke(points:long.points,start:8).color(2) != WandStroke(points:long.points,start:104).color(2))

// Deliberately open, with both extrema in the middle. A later capture or
// cancellation must never replace an earlier result, even on a second screen.
func verifyPreview() {
    let origin=CGPoint(x:-200,y:90)
    let frame=CGRect(x:0,y:0,width:400,height:240)
    let view=WandTraceView(frame:frame,origin:origin)
    func guides()->[CAShapeLayer] {(view.layer!.sublayers ?? []).compactMap{$0 as? CAShapeLayer}.filter{$0.opacity>0}}
    let start=CGPoint(x:-180,y:100)
    var captured:CGRect?
    let trace=WandCircleTrace(origin:start,displays:[frame.offsetBy(dx:origin.x,dy:origin.y)]) {r,_ in captured=r}
    func paint(){
        view.paint(WandStroke(points:trace.points,start:nil,selection:trace.bounds))
    }
    paint();precondition(guides().isEmpty)
    trace.move(x:110,y:35,now:1);paint()
    let guide=guides()[0]
    precondition(guide.opacity>0 && guide.opacity<0.5 && guide.fillColor==nil && guide.strokeColor==NSColor.systemGreen.cgColor)
    trace.move(x:-90,y:60,now:2);paint()
    trace.move(x:10,y:-40,now:3);paint()
    trace.finish(capture:true)
    precondition(captured==CGRect(x:-180,y:100,width:110,height:95))
    let geometry=guide.path!.boundingBox
    precondition(guides()==[guide] && geometry==CGRect(x:21,y:11,width:108,height:93))
    let shot=WandCaptureQueue.Shot(rect:captured!)
    view.releaseInk(for:shot)
    paint();precondition(guides().count==2)
    view.releaseInk(for:nil);precondition(guides()==[guide])
    view.finish(shot,success:true)
    precondition(guides().isEmpty && guide.superlayer==nil)
    let result=view.layer!.sublayers!.compactMap{$0 as? CAShapeLayer}.last!
    precondition(result.path!.boundingBox==geometry && result.strokeColor==NSColor.systemGreen.cgColor)
}
verifyPreview()

// Exercise the actual views off screen with synthetic pixels. No desktop read.
func testInkAndResult() {
    let area=CGRect(x:0,y:0,width:400,height:240)
    let rect=CGRect(x:-180,y:110,width:80,height:80)
    let view=WandTraceView(frame:area,origin:CGPoint(x:-200,y:90))
    let ink=WandStroke(points:[rect.origin,CGPoint(x:rect.maxX,y:rect.maxY)],start:nil)
    let queue=WandCaptureQueue()
    var callbacks=[(Bool)->Void](),results=[(WandCaptureQueue.Shot,Bool)]()
    queue.capture={_,done in callbacks.append(done)}
    queue.report={shot,ok in results.append((shot,ok))}
    func outlines()->[CAShapeLayer] {(view.layer!.sublayers ?? []).compactMap{$0 as? CAShapeLayer}}
    func release()->NSView {
        view.paint(ink)
        let drawn=view.subviews.last!
        view.paint(ink)
        let shot=WandCaptureQueue.Shot(rect:rect)
        view.releaseInk(for:shot)
        queue.submit(shot)
        precondition(drawn.frame==CGRect(x:13,y:13,width:94,height:94))
        precondition(drawn.convert(CGPoint(x:20,y:20),to:view)==CGPoint(x:20,y:20))
        return drawn
    }
    // A slow save used to leave a blank screen after the 160 ms fade.
    let first=release(),second=release()
    view.paint(ink)
    let live=view.subviews.last!
    precondition(first !== second && live !== second && callbacks.count==1)
    RunLoop.main.run(until:Date().addingTimeInterval(0.25))
    func visible(_ v:NSView)->Bool {v.superview===view && v.alphaValue==1}
    precondition(visible(first) && visible(second) && visible(live) && outlines().isEmpty)
    callbacks.removeFirst()(true);callbacks.removeFirst()(false)
    // The second receipt is ready but has not appeared yet.
    let success=results.removeFirst()
    // Inspect the same display transaction before Core Animation strips
    // animations from these offscreen layers at commit.
    CATransaction.begin()
    view.finish(success.0,success:success.1)
    precondition(outlines().count==1 && outlines()[0].strokeColor==NSColor.systemGreen.cgColor)
    precondition(outlines()[0].animation(forKey:"turn")==nil && outlines()[0].animation(forKey:"fade") != nil)
    precondition(first.layer?.animation(forKey:"fade")?.duration==WandTraceView.fadeDuration)
    precondition(second.layer?.animation(forKey:"fade")==nil && live.layer?.animation(forKey:"fade")==nil)
    CATransaction.commit()
    RunLoop.main.run(until:Date().addingTimeInterval(0.23))
    precondition(first.superview==nil && visible(second) && visible(live))
    let failure=results.removeFirst()
    view.finish(failure.0,success:failure.1)
    precondition(outlines().last!.strokeColor==NSColor.systemOrange.cgColor && visible(live))
    view.releaseInk(for:nil)
    RunLoop.main.run(until:Date().addingTimeInterval(0.65))
    precondition(view.subviews.isEmpty && outlines().isEmpty && callbacks.isEmpty)
    // No full-screen backing store on a display that the stroke never crossed.
    view.paint(ink)
    view.releaseInk(for:.init(rect:rect.offsetBy(dx:1000,dy:0)))
    precondition(view.subviews.isEmpty)
}
testInkAndResult()
if #available(macOS 15.2,*) {
    func solid(_ red:CGFloat)->CGImage {
        let c=CGContext(data:nil,width:2,height:2,bitsPerComponent:8,bytesPerRow:0,space:CGColorSpaceCreateDeviceRGB(),bitmapInfo:CGImageAlphaInfo.premultipliedLast.rawValue)!
        c.setFillColor(red:red,green:1-red,blue:0,alpha:1);c.fill(CGRect(x:0,y:0,width:2,height:2))
        return c.makeImage()!
    }
    let box=CGRect(x:-4,y:-10,width:8,height:10)
    let tiles=[(CGRect(x:-4,y:-10,width:8,height:4),solid(1)),(CGRect(x:-4,y:-6,width:8,height:6),solid(0))]
    let assembled=WandScreenRegion.composite(tiles,rect:box,scale:2)!
    let pixels=NSBitmapImageRep(cgImage:assembled)
    precondition(pixels.pixelsWide==16 && pixels.pixelsHigh==20)
    precondition(pixels.colorAt(x:7,y:2)!.redComponent>0.9 && pixels.colorAt(x:7,y:16)!.greenComponent>0.9)
    precondition(WandScreenRegion.composite([],rect:box,scale:1)==nil)
}
// A short bend drawn near the top stays there, including across a tile seam.
// Extending a distant part of the path must not resample the existing pixels.
func originalInkStaysFixed(start:Int?){
    let view=WandInkView(frame:CGRect(x:0,y:0,width:512,height:384))
    view.append(WandStroke(points:[CGPoint(x:40,y:50),CGPoint(x:260,y:50),CGPoint(x:320,y:140)],start:start))
    func snapshot(_ surface:WandInkView?=nil)->[UInt8]{
        let c=CGContext(data:nil,width:512,height:384,bitsPerComponent:8,bytesPerRow:2048,
                        space:CGColorSpaceCreateDeviceRGB(),bitmapInfo:CGImageAlphaInfo.premultipliedLast.rawValue)!
        c.translateBy(x:0,y:384);c.scaleBy(x:1,y:-1)
        NSGraphicsContext.saveGraphicsState()
        NSGraphicsContext.current=NSGraphicsContext(cgContext:c,flipped:true)
        (surface ?? view).draw(view.bounds)
        // Reference marker at the expected height in the same flipped view.
        c.setFillColor(gray:1,alpha:1);c.fill(CGRect(x:4,y:49,width:4,height:3))
        NSGraphicsContext.restoreGraphicsState()
        return Array(UnsafeBufferPointer(start:c.data!.assumingMemoryBound(to:UInt8.self),count:512*384*4))
    }
    let first=snapshot()
    // A right-angle bend uses a rounded join even across separate input
    // batches. Its former square corner must stay empty on the tiled bitmap.
    let bend=WandInkView(frame:view.bounds)
    bend.append(WandStroke(points:[CGPoint(x:205,y:80),CGPoint(x:256,y:80)],start:start))
    bend.append(WandStroke(points:[CGPoint(x:256,y:80),CGPoint(x:256,y:140)],start:start,offset:51))
    let rounded=snapshot(bend)
    precondition(rounded[(80*512+256)*4+3]<64 && rounded[(82*512+254)*4+3]>100,"sharp or broken join")
    func alpha(_ x:Int,_ y:Int)->UInt8 {first[(y*512+x)*4+3]}
    precondition(alpha(5,50)>120 && alpha(90,50)>120 && alpha(90,205)==0 && alpha(256,50)>120,"ink orientation or seam \(alpha(90,50)) \(alpha(90,205)) \(alpha(256,50)) \((0..<384).filter{alpha(90,$0)>10})")
    // Include the tip and partially covered edges. On a transparent surface
    // cyan and rainbow ink both keep a bright channel after premultiplication.
    precondition(alpha(324,140)>120 && alpha(90,52)==0 && alpha(325,140)==0)
    for i in stride(from:0,to:first.count,by:4) where first[i+3]>16 {
        let peak=max(first[i],first[i+1],first[i+2])
        precondition(Int(peak)*10>=Int(first[i+3])*9,"Dark outline on the screenshot line or tip")
    }
    let more=(0...2100).map {n in CGPoint(x:335+Double(n%120),y:220+20*sin(Double(n)/8))}
    view.append(WandStroke(points:more,start:start,offset:340))
    precondition(first.prefix(100*512*4).elementsEqual(snapshot().prefix(100*512*4)))
}
originalInkStaysFixed(start:nil)
originalInkStaysFixed(start:25)

for visible in [true,false] {
    for success in [true,false] {
        var hidden=0,restored=0
        let cursor=WandInkCursor(visible:visible,hide:{hidden+=1;return success},show:{restored+=1})
        precondition(hidden == (visible ? 0:1) && restored==0)
        cursor.finish();cursor.finish()
        precondition(restored == (visible || !success ? 0:1))
    }
}

// Capture takes ownership until pixels arrive. Failure, overlapping captures
// and later save callbacks must not release another stroke or double-show.
do {
 let q=WandCaptureQueue()
 var holds=2
 var callbacks=[(Bool)->Void]()
 q.capture={_,done in callbacks.append(done)}
 let a=WandInkCursor(visible:true),b=WandInkCursor(visible:true)
 a.imageTaken={holds-=1};b.imageTaken={holds-=1}
 q.submit(.init(rect:.zero,cursor:a));q.submit(.init(rect:.zero,cursor:b))
 precondition(holds==2 && callbacks.count==1)
 a.finish();precondition(holds==1)
 callbacks[0](true);precondition(holds==1 && callbacks.count==2)
 callbacks[1](false);precondition(holds==0)
}
// Per-event total, never the sum of peaks from different pointer moves.
timing.received(at:100,started:100.009)
timing.posted(start:100.010,end:100.011,immediate:true)
timing.delivered(seconds:0.002)
timing.posted(start:100.040,end:100.060,immediate:true) // outside the callback
timing.received(at:101,started:101.001)
timing.posted(start:101.010,end:101.011,immediate:true)
timing.posted(start:101.020,end:101.040) // buffered step
timing.delivered(seconds:0.040)
let report=timing.delay(at:102)!
precondition(report["events"]==2)
for (key,ms) in ["queue":5.0,"process":5.0,"post":1.0,"max":11.0] {
    precondition(abs(report[key]!-ms)<0.001)
}
precondition(timing.delay(at:110)?["events"]==1 && timing.delay(at:111)==nil)
timing.reset();precondition(timing.delay(at:102)==nil)
timing.received(at:120,started:120)
precondition(timing.delay(at:120)==nil)
timing.aim(still:true,tap:true,subpixel:true)
timing.aim(still:true,tap:false,subpixel:false)
timing.aim(still:false,tap:false,subpixel:true)
timing.aim(still:false,tap:false,subpixel:false)
timing.droppedJolt()
let heldOnly=timing.delay(at:121)!
precondition(heldOnly==["events":0,"stillnessHeld":1,"tapHeld":1,"belowPixel":1,"otherZero":1,"joltDrops":1])
timing.posted(start:120.003,end:120.004,immediate:true)
let mixedDelay=timing.delay(at:121)!
precondition(mixedDelay["events"]==1 && mixedDelay["tapHeld"]==1 && abs(mixedDelay["max"]!-4)<0.001)
precondition(timing.delay(at:130)==nil)

// Only real release-to-post pairs count. Neither a hand's press time nor
// time spent moving the pointer contributes to the Mac's click delay.
timing.reset()
timing.received(at:140,started:140.0002)
timing.recognisedTap(duration:nil,at:140.001);timing.postedTap(at:140.002)
timing.recognisedTap(duration:0,at:140.001);timing.postedTap(at:140.002)
timing.recognisedTap(duration:0.1,at:140.001);timing.postedTap(at:140.0005)
timing.recognisedTap(duration:0.1,at:140.001) // failed event creation
timing.delivered(seconds:0.002)
timing.postedTap(at:140.004)
precondition(timing.delay(at:141)==nil)
timing.received(at:141,started:141.0002)
timing.recognisedTap(duration:0.13,at:141.001);timing.postedTap(at:141.0015)
timing.postedTap(at:141.002) // duplicate
timing.delivered(seconds:0.003)
let clickOnly=timing.delay(at:142)!
precondition(clickOnly["events"]==0 && clickOnly["max"]==nil && clickOnly["clicks"]==1)
timing.received(at:142,started:142.001)
timing.recognisedTap(duration:0.17,at:142.003);timing.postedTap(at:142.0045)
timing.posted(start:142.006,end:142.007,immediate:true)
timing.delivered(seconds:0.008)
let withClicks=timing.delay(at:143)!
precondition(withClicks["events"]==1 && withClicks["clicks"]==2)
for (key,ms) in ["press":150.0,"recognise":2.0,"dispatch":1.0,"max":7.0] {
    precondition(abs(withClicks[key]!-ms)<0.001)
}
precondition(timing.delay(at:151)?["clicks"]==1 && timing.delay(at:152)==nil)
timing.reset();precondition(timing.delay(at:143)==nil)

// Reproduce Ethan's Settings + Debug hang: if AppKit cannot even start
// capture, drawing must never keep the pointer hidden on the input lane.
do {
    let released=DispatchSemaphore(value:0), shown=DispatchSemaphore(value:0)
    let pen=WandInkCursor(visible:false,hide:{true},show:{shown.signal()})
    pen.imageTaken={released.signal()}
    pen.releaseIfStalled(after:0.02){}
    // Block the fixture's main thread. The release cannot depend on it.
    precondition(released.wait(timeout:.now()+1) == .success)
    precondition(shown.wait(timeout:.now()+1) == .success)
    precondition(!pen.finish() && shown.wait(timeout:.now()) == .timedOut)
    let q=WandCaptureQueue()
    let first=WandCaptureQueue.Shot(rect:.zero,deadline:WandShotDeadline(seconds:0.05))
    let second=WandCaptureQueue.Shot(rect:.zero)
    var replies=[(Bool)->Void](), results=[Bool]()
    q.capture={_,done in replies.append(done)}
    q.report={_,ok in results.append(ok)}
    q.submit(first);q.submit(second)
    RunLoop.main.run(until:Date().addingTimeInterval(0.1))
    precondition(results == [false] && replies.count==2 && q.taking)
    replies[0](true)
    precondition(q.taking && !first.deadline.publish {fatalError("late save")})
    replies[1](true);replies[1](false)
    precondition(results == [false,true] && !q.taking)
    q.submit(.init(rect:.zero,deadline:WandShotDeadline(seconds:0)))
    precondition(results == [false,true,false] && replies.count==2)
}

// No real screenshot or socket. Replay committed points in global coordinates
// across a display seam, with jitter, mirrored turns and imperfect ovals.
var soundTag: UInt8 = 0
precondition(getxattr(first.path,"com.ethansk.wand.manualScreenshot",&soundTag,1,0,XATTR_NOFOLLOW)==1 && soundTag==49)
func regionTest(_ hz: Int, _ shape: Int, version: Int = 0) -> [WandSubjectLoops.Region] {
    var pen = WandSubjectLoops(version:version), results = [WandSubjectLoops.Region]()
    for i in 0..<(hz*6) {
        let t=Double(i)/Double(hz), a=t*2*Double.pi*(shape==2 ? -1:1)
        var x=150*cos(a), y=48*sin(a)
        if shape==1 { x+=t*5+4*sin(6*a); y+=3*sin(4*a) }
        if shape==3 { y=70*sin(2*a) }
        if shape==4 { y=8*sin(a) }
        if shape==5 { y=38*sin(3.1*a) }
        if shape==6 { x=20*cos(a); y=13*sin(a) }
        if shape==7 { x=70*cos(a); y=90*sin(a) }
        // A change of display or a cancelled gesture halfway through must
        // never join two partial arcs into one screenshot.
        if shape==8 { x+=Double(i/(hz/2))*1200 }
        if shape==9 && i%(hz/2)==0 { pen = WandSubjectLoops(version:version) }
        if let result = pen.move(CGPoint(x:x-20,y:y-500),at:t) { results.append(result) }
    }
    return results
}
for hz in [60,120,180] {
    for kind in 0...9 {
        let shots = regionTest(hz,kind), older = regionTest(hz,kind,version:1)
        if [0,1,2,6,7].contains(kind) {
            precondition(shots.count==1 && (kind==6 ? (1.8...2.2) : (1.0...1.4)).contains(shots[0].end))
            let first = regionTest(hz,kind,version:3)
            precondition(first.count==1 && (0.90...1.10).contains(first[0].end))
            precondition(shots[0].box.contains(CGPoint(x:-20,y:-500)))
            precondition(older.count==1 && (2.35...2.85).contains(older[0].end))
        } else if kind == 4 {
            precondition(shots.count == 1 && shots[0].end >= 1.5 && older.isEmpty)
            precondition(regionTest(hz,kind,version:2).isEmpty)
        } else { precondition(shots.isEmpty && older.isEmpty) }
    }
}

// A deliberate underline during recording. A single pass and an out-and-back
// remain ordinary pointing. Slim oscillations never cast the third-loop spell.
do {
    let live = WandCircling()
    for version in [0,1,2,3,0] {
        live.configure(enabled:true,version:version)
        precondition(live.acceptsHUDPointer == (version == 0 || version == 3))
    }
    for hz in [30,60,120,208,416] {
        for angle in [0.0,0.63,Double.pi/2] {
            for kind in 0..<7 {
                var pen = WandSubjectLoops(), casts = WandRoughLoops(), prior = WandSubjectLoops(version:2)
                var hits = [WandSubjectLoops.Region]()
                for i in 0...4*hz {
                    let t = Double(i)/Double(hz), a = t*2*Double.pi
                    var x = 125*cos(a), y = 0.0
                    if kind == 1 { x += 2*t; y = 6*sin(a)+t }
                    if kind == 2 { y = 13*sin(2*a) } // shallow eight
                    if kind == 3 { x = 8*cos(a) }    // jitter
                    if kind == 4 { x = t*210 }       // one pass
                    if kind == 5 { x = 125*cos(min(t,1)*2*Double.pi) }
                    if kind == 6 && i%hz == 0 { pen = WandSubjectLoops() }
                    let point = CGPoint(x:-530+x*cos(angle)-y*sin(angle),y:207+x*sin(angle)+y*cos(angle))
                    precondition(casts.move(point,at:t) == nil && prior.move(point,at:t) == nil)
                    if let region = pen.move(point,at:t) { hits.append(region); pen.confirmed(region) }
                }
                if kind <= 1 {
                    precondition(hits.count == 1 && hits[0].end >= 1.5 && hits[0].end < 2.1)
                    precondition(hits[0].box.contains(CGPoint(x:-530,y:207)))
                    precondition(min(hits[0].box.width,hits[0].box.height) >= 38)
                } else { precondition(hits.isEmpty) }
            }
        }
    }
}

// The same rough, tilting, drifting loop should offer a crop on lap one
// and signal lap three without taking repeated pictures of this subject.
for hz in [30,60,104,120,208,416] {
    for sign in [-1.0,1.0] {
        var loops = WandRoughLoops(), pen = WandSubjectLoops()
        var laps: [WandRoughLoops.Lap] = [], shots: [WandSubjectLoops.Region] = []
        for i in 0...Int(3.4*Double(hz)) {
            let t = Double(i)/Double(hz), angle = t*sign*2*Double.pi+1.3
            let u = 100*cos(angle) + 5*sin(4*angle)
            let v = 56*sin(angle) + 4*cos(6*angle)
            let p = CGPoint(x:-55 + 18*t + 0.8*u - 0.6*v, y:-120 + 10*t + 0.6*u + 0.8*v)
            if let lap = loops.move(p,at:t) { laps.append(lap) }
            if let frame = pen.move(p,at:t) { shots.append(frame) }
        }
        precondition(laps.map(\.count) == [1,2,3], "Drifting oval, \(hz) Hz, \(sign): \(laps)")
        precondition(laps.allSatisfy { $0.sign == sign })
        precondition((2.8...3.3).contains(laps[2].end))
        precondition(shots.count == 1 && shots[0].end > laps[0].end && shots[0].end <= 1.4)
        precondition(shots[0].box.contains(CGPoint(x:-55,y:-120)))
    }
}

// At the crossing a wobbling eight can momentarily join its own ends.
// Reject the false first lap without delaying a very small, fast oval.
for sign in [-1.0,1.0] {
    for eight in [true,false] {
        var pen = WandSubjectLoops(), times: [Double] = []
        let tilt = 14*Double.pi/16
        for i in 0...360 {
            let t = Double(i)/120
            let a = t*(eight ? 0.8 : 3)*2*Double.pi + 4*Double.pi/13
            let x = eight ? 40*cos(a)+5*sin(9*a) : 20*cos(a)+sin(6*a)
            let y = eight ? 44*sin(2*a)+4*cos(8*a) : 13*sin(a)
            let p = CGPoint(x:x*cos(tilt)-y*sin(tilt), y:sign*(x*sin(tilt)+y*cos(tilt)))
            if let shot = pen.move(p,at:t) { times.append(shot.end) }
        }
        if eight { precondition(times.isEmpty) }
        else { precondition(times.count == 1 && (0.5...0.8).contains(times[0])) }
    }
}

// A pause or a different subject starts a new spell. Only the new subject
// can offer another shot. No crop from a partial loop or its mirror image.
do {
    var loops = WandRoughLoops(), pen = WandSubjectLoops(version:3)
    var laps: [WandRoughLoops.Lap] = [], shots: [WandSubjectLoops.Region] = []
    func arc(_ start: Double, centre: Double, turns: Double, sign: Double = 1, size: Double = 1) {
        for i in 0...Int(120*turns) {
            let t = Double(i)/120, a = t*sign*2*Double.pi
            let p = CGPoint(x:centre + 89*size*cos(a), y:50*size*sin(a))
            if let lap = loops.move(p,at:start+t) { laps.append(lap) }
            if let frame = pen.move(p,at:start+t) { shots.append(frame) }
        }
    }
    arc(0,centre:-210,turns:0.75)
    precondition(laps.isEmpty && shots.isEmpty)
    arc(1.2,centre:-210,turns:2)
    arc(3.8,centre:-210,turns:2,sign:-1,size:1.3)
    arc(6.4,centre:130,turns:1)
    precondition(laps.map(\.count) == [1,2,1,2,1])
    precondition(shots.count == 2 && shots.allSatisfy { $0.replacing == nil })
    precondition(shots[0].box.midX<0 && shots[1].box.midX>0)
    pen.skipped(shots[1])
    arc(7.4,centre:130,turns:0.5)
    precondition(shots.count == 2)
    arc(7.9,centre:130,turns:1)
    precondition(shots.count == 3 && shots[2].replacing == nil && shots[2].end > 8.6)
}

// A real square may start anywhere, on either side of a display seam.
// The bigger outline replaces only the same continuing subject.
for hz in [60,120,180] {
    for sign in [-1.0,1.0] {
        for corners in [false,true] {
            var pen = WandSubjectLoops()
            var results = [WandSubjectLoops.Region]()
            for i in 0..<(hz*11) {
                let t = Double(i)/Double(hz)
                let a = t*sign*2*Double.pi+0.53
                var scale = t<4 ? 1.0 : (t<7 ? 1.34:1.37)
                scale += 0.015*sin(3*a)
                if corners {scale /= max(abs(sin(a)),abs(cos(a)))}
                let p = CGPoint(x:130*scale*cos(a)+sin(t), y:-200+55*scale*sin(a))
                if let r = pen.move(p,at:t) {
                    results.append(r)
                    pen.confirmed(r)
                }
            }
            precondition(results.count==2, "Expected one initial crop and one revision: \(hz) \(sign) \(corners) \(results)")
            precondition(results[0].replacing == nil && (1.0...1.4).contains(results[0].end))
            precondition(results[1].replacing == results[0].end && (4.85...6.3).contains(results[1].end))
        }
    }
}

// This is a genuine qualifying stroke on a display left of the main one.
// Only the live path may feed it to screenshot recognition.
do {
    let panel = CGRect(x:-710,y:201,width:592,height:244)
    WandPointerEffects.sampleBounds = panel
    defer { WandPointerEffects.sampleBounds = .null }
    for hz in [60,120,208,416] {
        for rate in [1.0,1.5,2.0] {
            var sample = WandSubjectLoops(), desktop = WandSubjectLoops()
            var accepted = false
            for i in 0..<(hz*6) {
                let t = Double(i)/Double(hz), a = 2 * Double.pi * t * rate
                let p = CGPoint(x:panel.midX + 114*cos(a), y:panel.midY + 76*sin(a))
                let q = CGPoint(x:p.x + 800, y:p.y)
                precondition(WandPointerEffects.inPreview(p) && !WandPointerEffects.inPreview(q))
                if !WandPointerEffects.inPreview(p) { precondition(sample.move(p,at:t) == nil) }
                if desktop.move(q,at:t) != nil { accepted = true }
            }
            precondition(accepted)
        }
    }
}

// V4. The returned boxes use screen points, including negative coordinates.
// A tiny accidental loop must not attach on first contact. Only a completed
// outline can set bounds. An open line leaving it cannot stretch them.
for hz in [30,60,120,208,416] {
    for sign in [-1.0,1.0] {
        func draw(_ kind: Int, version: Int = 0) -> [WandSubjectLoops.Region] {
            var pen = WandSubjectLoops(version:version)
            var shots: [WandSubjectLoops.Region] = []
            for i in 0...6*hz {
                let t = Double(i)/Double(hz), a = sign*t*2*Double.pi
                let grow = max(0.0,min(1.0,(t-1)*1.5))
                var x = 110*cos(a), y = 80*sin(a)
                switch kind {
                case 1: x = 16*cos(a); y = 24*sin(a)
                case 2: x = (16+95*grow)*cos(a); y = (24+85*grow)*sin(a)
                case 3: x = x*(1+0.45*grow)+43*grow; y *= (1-0.1*grow)
                case 4: x += 11*t; y += 4*t
                case 5: if t>=2 { x += 420 }
                case 6: x *= 1+0.6*grow; y *= 1+0.7*grow
                case 7: if t>=1 { x += (t-1)*540; y = 0 }
                case 8: x = 16*cos(a); y = 24*sin(a); if t>1.04 { return shots }
                case 9: if t>=2 { x *= 1.65; y *= 1.28 }
                default: break
                }
                let now = 100+t+(kind==9 && t>=2 ? 1.0 : 0)
                if let r = pen.move(CGPoint(x:x-410,y:y-54),at:now) {
                    shots.append(r)
                    pen.confirmed(r)
                }
            }
            return shots
        }
        let regular = draw(0), tiny = draw(1), bigger = draw(2)
        precondition(regular.count == 1 && (101.03...101.3).contains(regular[0].end))
        precondition(tiny.count == 1 && tiny[0].end > 101.8)
        precondition(draw(8).isEmpty && draw(8,version:3).count == 1)
        precondition(bigger.count == 1 && bigger[0].box.width > 195 && bigger[0].box.height > 185)
        precondition(draw(4).count == 1 && draw(5).count == 2 && draw(9).count == 1)
        precondition(draw(7).isEmpty)
        for kind in [3,6] {
            let enlarged = draw(kind)
            precondition(enlarged.count == 2 && enlarged[1].replacing == enlarged[0].end)
            precondition(enlarged[1].box.contains(enlarged[0].box) && enlarged[1].box.width > 310)
        }
    }
}
