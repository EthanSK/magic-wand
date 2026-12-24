import Foundation

/// Ethan's OP1 aim comparison. Measure the Mac pointer once per observed
/// switch edge and compare with the actual tap sent to macOS. This observer
/// never changes pointer state, timing or click targeting. No screen locations
/// leave this instance, and only relative distances survive a completed tap.
final class WandClickAim {
    private let legacyContacts: (press:String, rest:String)?
    private var lastRest: (level:Bool, count:UInt32)?
    private var early: (time:Double, point:CGPoint)?
    private var press: (time:Double, point:CGPoint, early:CGPoint?)?
    private var lastDown: Bool?
    private var released: Double?
    private var count=0, total=0.0, last=0.0, separate=0
    private var earlyShift: Double?
    init(legacyContacts: (String,String)? = nil) { self.legacyContacts=legacyContacts }

    func interrupt() {
        lastRest=nil;early=nil;press=nil;lastDown=nil;released=nil
    }

    // Older three-wire assemblies can report the rest contact leaving ground
    // before the press contact closes. A floating HIGH, an initial sample, a
    // skipped transition or both changes in one report cannot show that gap.
    func report(_ text:String, at now:Double, location:()->CGPoint?) {
        guard let pins=legacyContacts, text.hasPrefix("in ") else{return}
        let fields=text.dropFirst(3).split(separator:" ")
        func read(_ pin:String)->(level:Bool,count:UInt32)? {
            let values=fields.filter{$0.hasPrefix(pin+"=")}
            guard values.count==1 else{return nil}
            let pair=values[0].dropFirst(pin.count+1).split(separator:":",omittingEmptySubsequences:false)
            guard pair.count==2, pair[0]=="0" || pair[0]=="1",let n=UInt32(pair[1]) else{return nil}
            return (pair[0]=="1",n)
        }
        guard let rest=read(pins.rest),let button=read(pins.press) else{lastRest=nil;early=nil;return}
        defer {lastRest=rest}
        if let old=lastRest, old==rest {return}
        early=nil
        guard let old=lastRest,!old.level,rest.level,rest.count &- old.count==1,
              button.level,lastDown==false,let point=location() else{return}
        early=(now,point)
    }

    func frame(mask:Int, synthetic:Bool, at now:Double, location:()->CGPoint?) {
        guard !synthetic, mask==0 || mask==1 else {interrupt();return}
        let down=mask==1
        defer {lastDown=down}
        guard let wasDown=lastDown, wasDown != down else {
            if let p=press,now-p.time>0.65 {press=nil;released=nil}
            if let e=early,now-e.time>0.15 {early=nil}
            return
        }
        if down {
            press=nil;released=nil
            defer {early=nil}
            guard let point=location() else{return}
            let prior=early.flatMap{(0...0.15).contains(now-$0.time) ? $0.point:nil}
            press=(now,point,prior)
        } else if let p=press,(0...0.50).contains(now-p.time) {
            released=now
        } else {press=nil}
    }

    @discardableResult func posted(_ point:CGPoint, at now:Double) -> String? {
        defer {press=nil;released=nil;early=nil}
        guard let p=press,let up=released,(0...0.15).contains(now-up) else{return nil}
        func distance(_ from:CGPoint)->Double {hypot(point.x-from.x,point.y-from.y)}
        let shift=distance(p.point)
        guard shift.isFinite,shift<=100000 else{return nil}
        last=shift;total+=shift;count+=1
        earlyShift=p.early.map(distance).flatMap{$0.isFinite && $0<=100000 ? $0:nil}
        if earlyShift != nil {separate+=1}
        return String(format:"Click %d moved %.1f pt · Average %.1f pt",count,last,total/Double(count))
    }
    var status:[String:Any] {
        var result:[String:Any]=["samples":count,"separate":separate,"legacy":legacyContacts != nil]
        if count>0 {result["last"]=last;result["mean"]=total/Double(count)}
        if let earlyShift {result["early"]=earlyShift}
        return result
    }
}
