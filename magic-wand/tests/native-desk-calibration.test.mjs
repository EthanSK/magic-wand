import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,writeFileSync,readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
const source=name=>fileURLToPath(new URL('../receiver/Sources/'+name+'.swift',import.meta.url));

test('Automatic desk calibration needs fresh three-axis evidence, with bounded sensor power and no aiming samples',()=>{
 const dir=mkdtempSync(join(tmpdir(),'wand-zero-'));
 try {
  const main=join(dir,'main.swift'),out=join(dir,'zero');
  writeFileSync(main,`
import Foundation
typealias V=SIMD3<Double>
let old=V(3.97,1.40,1.85),actual=V(3.94,1.43,1.81)
var test=WandDeskCalibration()
func run(_ mode:String, hz:Int=120)->[V] {
    test=WandDeskCalibration()
    var results=[V]()
    for i in 0...hz*9 {
        let t=Double(i)/Double(hz)
        let noise=sin(2*Double.pi*5*t)
        var g=actual+V(repeating:noise*0.03),a=V(0,0,1)
        if mode=="wobble" {g.y+=0.45*noise}
        if mode=="turn" {g.z+=0.7}
        if mode=="tilt" {a.x+=t*0.012}
        if mode=="change" && t>1.46 {g.x+=0.15}
        let value=test.observe(now:t,time:mode=="late" ? t-1:t,eligible:mode != "touch" && !(mode=="interrupt" && t>=2),
          parked:mode != "air" && mode != "first",gravity:a,rate:mode=="missing" || (mode=="gap" && t>1 && t<2) ? nil:g,
          samples:2,previous:mode=="first" ? nil:old)
        if let value {results.append(value)}
    }
    return results
}
for rate in [26,104,208,416] {
    for kind in ["steady","first"] {
        let result=run(kind,hz:rate)
        precondition(result.count==1 && test.phase=="checked" && !test.sampling)
        let e=result[0]-actual
        precondition((e*e).max()<0.00001)
    }
}
for kind in ["wobble","turn","tilt","change","late","touch","air","missing","gap","interrupt"] {
    precondition(run(kind).isEmpty && !test.sampling,kind)
}
_ = run("steady")
test.interrupt(parked:true)
precondition(test.phase=="checked" && !test.sampling)
test.interrupt(parked:false)
precondition(test.phase=="waiting")
func attempt(_ t:Double){
 _=test.observe(now:t,time:t,eligible:true,parked:true,gravity:V(0,0,1),rate:old,samples:2,previous:old)
}
attempt(10);precondition(test.sampling)
test.timeout(at:12);test.interrupt(parked:true);attempt(23);precondition(!test.sampling)
attempt(24);precondition(test.sampling);test.timeout(at:25);attempt(38);precondition(!test.sampling)
attempt(49);precondition(test.sampling)
test.cancel()
precondition(!test.sampling && test.phase=="waiting")
`);
  execFileSync('swiftc',[source('WandDeskCalibration'),main,'-o',out]);execFileSync(out);
 } finally {rmSync(dir,{recursive:true,force:true});}
});
test('Dock keeps the receiver available across close, reopen, minimise and quiet login',()=>{
 const app=readFileSync(source('WandReceiverApplication'),'utf8'),main=readFileSync(source('main'),'utf8');
 assert.match(main,/application.setActivationPolicy\(\.regular\)/);
 assert.doesNotMatch(app,/setActivationPolicy\(\.accessory/);
 assert.match(app,/if !CommandLine.arguments.contains\("--background"\)/);
 assert.match(app,/applicationShouldHandleReopen/);assert.match(app,/applicationDidBecomeActive/);
 assert.match(app,/deminiaturize/);assert.match(app,/applicationShouldTerminateAfterLastWindowClosed[^\n]+false/);
});
