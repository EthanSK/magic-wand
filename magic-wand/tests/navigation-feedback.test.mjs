// Tests gesture acknowledgement without posting any real keyboard/mouse input.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';

test('navigation acknowledgement follows completed sideways gestures and fades without queuing input', {skip:process.platform!=='darwin'},()=>{
 const root=new URL('../receiver/Sources/',import.meta.url);
 const source=readFileSync(new URL('main.swift',root),'utf8');
 const start=source.indexOf('struct WandNativeScrollGesture {'),end=source.indexOf('\nfinal class WandReceiver',start);
 const callback=source.slice(source.indexOf('nativeScroll.onCompletedHorizontal ='),source.indexOf('        refreshPointerDisplays()',source.indexOf('nativeScroll.onCompletedHorizontal =')));
 assert.match(callback,/WandInputLane\.shared\.async/,'feedback runs after the current native posting call returns');
 assert.match(callback,/"nativePixels",delta\*10,"anchorX",point\.x,"anchorY",point\.y,"frontmostBundle",frontmost/,'the acknowledgement records sent native pixels and fixed anchor without claiming app navigation');
 assert.match(callback,/let frontmost=NSWorkspace\.shared\.frontmostApplication/,'the app field describes foreground state rather than an unverified hit-test target');
 const finish=source.slice(source.indexOf('    func finishNativeScroll('),source.indexOf('    func postScroll(',source.indexOf('    func finishNativeScroll(')));
 assert(finish.indexOf('event.post(tap:.cghidEventTap)')<finish.indexOf('log(cancelled ?'),'the actual end event is posted before completion logging');

 assert(start>=0 && end>start);
 const dir=mkdtempSync(join(tmpdir(),'wand-navigation-feedback-'));
 try {
  writeFileSync(join(dir,'gesture.swift'),'import Cocoa\n'+source.slice(start,end));
  writeFileSync(join(dir,'main.swift'),`import Cocoa
let notice=WandNavigationFeedback()
precondition(WandNavigationFeedback.calibrationTitle=="Wand calibrated" && WandNavigationFeedback.calibrationDuration==3)
notice.scheduleDismissal()
let first=notice.timer!
precondition(first.isValid && (2.5...3.1).contains(first.fireDate.timeIntervalSinceNow))
notice.scheduleDismissal()
precondition(!first.isValid && notice.timer!.isValid)
first.fire()
precondition(notice.timer!.isValid)
notice.timer!.fire()
precondition(notice.timer==nil)
notice.scheduleDismissal();notice.dismiss()
precondition(notice.timer==nil)
// Each notice's animated background: finite, shorter than its notice, clipped,
// moving the right way, reused on a repeat, and still under Reduce Motion.
let art=WandPulseBackdrop()
let pill=CGSize(width:220,height:44)
func keys()->Int {art.marks.reduce(0){$0+($1.animationKeys()?.count ?? 0)}}
func travel(_ mark:CAShapeLayer)->CGFloat {
 let move=mark.animation(forKey:"transform.translation.x") as! CAKeyframeAnimation
 let values=move.values as! [CGFloat]
 return values.last!-values.first!
}
let notices:[(WandPulseBackdrop.Motif,CGFloat,TimeInterval)]=[
 (.back,-1,WandNavigationPulse.duration),(.forward,1,WandNavigationPulse.duration),
 (.calibration,0,WandNavigationFeedback.calibrationDuration)]
for (motif,sign,limit) in notices {
 art.play(motif,size:pill,scale:2,reduceMotion:false)
 precondition(art.motif==motif && !art.marks.isEmpty && keys()>0)
 precondition(art.settlesAfter>0 && art.settlesAfter<limit)
 precondition(art.layer.masksToBounds && art.layer.cornerRadius==22 && art.layer.frame.size==pill)
 precondition(art.marks.allSatisfy{$0.contentsScale==2})
 for mark in art.marks {for key in mark.animationKeys() ?? [] {precondition(mark.animation(forKey:key)!.repeatCount==0)}}
 if sign != 0 {precondition(art.marks.allSatisfy{travel($0)*sign>0})}
 let first=art.marks[0]
 art.play(motif,size:pill,scale:2,reduceMotion:false)
 precondition(art.marks[0]===first)
 art.play(motif,size:pill,scale:2,reduceMotion:true)
 precondition(keys()==0 && art.settlesAfter==0 && art.marks.contains{$0.opacity>0})
 art.play(motif,size:pill,scale:2,reduceMotion:false);art.stop()
 precondition(keys()==0 && art.motif==nil)
}
var gesture=WandNativeScrollGesture()
var completed:[Int64]=[]
let point=CGPoint(x:20,y:40)
gesture.onCompletedHorizontal = { delta,anchor in
 precondition(anchor==point);completed.append(delta)
}
_ = gesture.update(x:5,y:0,at:point)
_ = gesture.update(x:2,y:0,at:.zero)
precondition(completed.isEmpty)
_ = gesture.finish(cancelled:false)
precondition(completed == [7])
_ = gesture.finish(cancelled:false)
precondition(completed == [7])
_ = gesture.update(x:-3,y:0,at:point)
_ = gesture.finish(cancelled:true)
precondition(completed == [7])
_ = gesture.update(x:8,y:1,at:point)
_ = gesture.finish(cancelled:false)
precondition(completed == [7])
_ = gesture.update(x:3,y:0,at:point)
_ = gesture.update(x:-3,y:0,at:point)
_ = gesture.finish(cancelled:false)
precondition(completed == [7])
_ = gesture.update(x:-4,y:0,at:point)
_ = gesture.finish(cancelled:false)
precondition(completed == [7,-4])
precondition(WandNavigationDirection(horizontalDelta:7) == .back)
precondition(WandNavigationDirection(horizontalDelta:-4) == .forward)
precondition(WandNavigationDirection(horizontalDelta:0) == nil)
precondition(WandNavigationDirection.back.title == "Back")
precondition(WandNavigationDirection.forward.title == "Forward")
precondition(WandNavigationDirection.back.symbolName == "arrow.left")
precondition(WandNavigationDirection.forward.symbolName == "arrow.right")
let shell=CALayer(), size=CGSize(width:268,height:44)
for duration in [WandNavigationPulse.duration,WandNavigationFeedback.calibrationDuration] {
 WandNoticeReveal.show(on:shell,size:size,duration:duration,reduceMotion:false)
 let mask=shell.mask!
 let open=mask.animation(forKey:WandNoticeReveal.key) as! CAKeyframeAnimation
 let frames=open.values as! [NSValue]
 precondition(open.duration==duration && open.repeatCount==0)
 precondition(frames.first!.rectValue.width<10 && frames.last!.rectValue == .zero)
 precondition(frames[3].rectValue.size==size && frames[4].rectValue.size==size)
 precondition(open.keyTimes!.count==frames.count && !open.isRemovedOnCompletion)
 precondition(mask.position==CGPoint(x:size.width/2,y:size.height/2))
 WandNoticeReveal.show(on:shell,size:size,duration:duration,reduceMotion:false)
 precondition(shell.mask !== mask)
 WandNoticeReveal.show(on:shell,size:size,duration:duration,reduceMotion:true)
 precondition(shell.mask==nil)
}
let visible=CGRect(x:-1200,y:80,width:1100,height:800)
precondition(visible.contains(WandNavigationPulse.frame(in:visible)))
precondition(WandNavigationPulse.frame(in:visible).size == CGSize(width:220,height:44))
print("Direction, completion, cancellation, reset and fade checks passed")
`);
  const build=spawnSync('swiftc',[new URL('WandRunLoop.swift',root).pathname,new URL('WandNavigationFeedback.swift',root).pathname,join(dir,'gesture.swift'),join(dir,'main.swift'),'-o',join(dir,'check')],{encoding:'utf8'});
  assert.equal(build.status,0,build.stderr);
  const run=spawnSync(join(dir,'check'),[],{encoding:'utf8'});
  assert.equal(run.status,0,run.stdout+run.stderr);
 } finally {rmSync(dir,{recursive:true,force:true});}
});
