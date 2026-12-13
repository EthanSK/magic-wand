import Foundation
import ImageIO
import CoreGraphics
enum Key {case circleScreenshot,rainbowScreenshot}
struct Pause {var paused=false}
struct Held {var active=false}
struct Pointer {var mouseButtonHeld=false}
final class Fixture {
    let screenshot=WandScreenshotGesture()
    var ready=true,restoring=false,actionPause=Pause(),hudSession=false,hudButtonHeld=false
    var scrollActive=false,heldScroll=Held(),pointerRouter=Pointer(),buttons=0,screenshotActive=false
    var selectedReviewMode:String?,debugControlFlags:[Key:Bool]=[.circleScreenshot:true]
    let pointerDisplays=[CGRect(x:-500,y:-400,width:600,height:600)]
    var captured=[CGRect](),ends=0
    var circleOverlay:Fixture {self}
    func start(at p:CGPoint,displays:[CGRect],rainbow:Bool)->WandCircleTrace? {
        WandCircleTrace(origin:p,displays:displays){[unowned self] result,_ in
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
for trial in ["right","left","open","line","cancel","timeout","competing","pause","disabled"] {
    let h=Fixture()
    if trial=="disabled" {h.debugControlFlags[.circleScreenshot]=false}
    h.circleKey(wasDown:false,down:true,other:0,at:1)
    if trial=="disabled" {precondition(!h.screenshot.ownsPointer);continue}
    let path=h.screenshot.trace!
    var x=0,y=0
    for i in 1...(trial=="open" ? 42:64) {
        let radians=Double(i)*Double.pi/32
        let dx=Int((50*cos(radians)-50).rounded()),dy=trial=="line" ? dx:Int((40*sin(radians)).rounded())*(trial=="left" ? -1:1)
        path.move(x:dx-x,y:dy-y,now:1+Double(i)/200);x=dx;y=dy
    }
    if trial=="pause" {h.actionPause.paused=true}
    if trial=="cancel" {h.screenshot.end(contextActive:false)}
    if trial=="competing" {h.circleKey(wasDown:true,down:true,other:1,at:1.35)}
    h.circleKey(wasDown:true,down:false,other:0,at:trial=="timeout" ? 2.5:1.4)
    path.finish(capture:true)
    precondition(h.ends==1 && !h.screenshot.ownsPointer)
    if ["right","left"].contains(trial) {
        precondition(h.captured==[CGRect(x:-250,y:-140,width:100,height:80)])
    } else if ["open","line"].contains(trial) {
        precondition(h.captured.count==1 && h.captured.first==path.bounds)
    } else {precondition(h.captured.isEmpty)}
}
let long=WandCircleTrace(origin:.zero,displays:[CGRect(x:0,y:0,width:120,height:80)]){_,_ in}
for i in 0..<50000 {long.move(x:i%2==0 ? 200:-200,y:2,now:Double(i)/416)}
precondition(long.points.count<=1024 && long.cursor.y==79)
let timing=WandInputTiming()
for second in 1...201 {
    let t=Double(second)
    timing.received(at:t-0.01,started:t)
    timing.frame(readings:3,age:0.012,elapsed:0.003,touch:true,button:false)
    timing.raw();timing.posted(start:t,end:t+0.001);timing.delivered(seconds:0.004)
}
precondition(timing.history.count==60 && timing.history.first!.second==141)
precondition(timing.history.allSatisfy{$0.readings==3 && $0.raw==1 && $0.posts==1 && $0.queueMS>9.99 && $0.batchMS==4})
timing.received(at:500,started:500);precondition(timing.history.isEmpty)
timing.reset();precondition(timing.history.isEmpty)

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
shots.capture={_,done in precondition(shots.taking && callbacks.isEmpty);callbacks.append(done)}
shots.report={shot,ok in receipts.append(Int(shot.rect.width)*(ok ? 1:-1))}
for i in 20...39 {shots.submit(.init(rect:CGRect(x:0,y:0,width:i,height:30)))}
for i in 20...39 {
    precondition(callbacks.count==1 && shots.taking)
    callbacks.removeFirst()(i != 24)
}
precondition(!shots.taking && receipts==(20...39).map{$0==24 ? -24:$0})
precondition(WandStroke.pieces(long.points,limit:32).count<=32)
precondition(WandStroke(points:long.points,start:nil).color(2)==NSColor.cyan)
precondition(WandStroke(points:long.points,start:8).color(2) != WandStroke(points:long.points,start:104).color(2))

// Exercise the actual views off screen with synthetic pixels. No desktop read.
func testInkAndResult() {
    let rect=CGRect(x:0,y:0,width:80,height:80)
    let view=WandTraceView(frame:rect,origin:.zero)
    let ink=WandStroke(points:[.zero,CGPoint(x:50,y:55)],start:nil)
    view.paint(ink)
    let first=view.subviews.first!
    view.paint(ink)
    precondition(first===view.subviews.first)
    view.releaseInk(duration:0.08)
    view.paint(ink)
    let second=view.subviews.last!
    precondition(first !== second && second.alphaValue==1)
    let shot=WandCaptureQueue.Shot(rect:rect)
    for success in [true,false] {
        view.finish(shot,success:success)
        let result=view.layer!.sublayers!.compactMap{$0 as? CAShapeLayer}.last!
        precondition(result.animation(forKey:"turn")==nil && result.animation(forKey:"fade") != nil)
        precondition(result.strokeColor==(success ? NSColor.systemGreen:NSColor.systemOrange).cgColor)
    }
    RunLoop.main.run(until:Date().addingTimeInterval(0.65))
    precondition(first.superview==nil && view.subviews==[second])
    precondition((view.layer!.sublayers ?? []).allSatisfy{!($0 is CAShapeLayer)})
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
