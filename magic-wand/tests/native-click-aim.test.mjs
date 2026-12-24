import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';

test('OP1 comparison only counts confirmed taps and keeps coalesced and missing contacts distinct',{skip:process.platform!=='darwin'},()=>{
 const dir=mkdtempSync(join(tmpdir(),'op1-aim-'));
 try{
  writeFileSync(join(dir,'main.swift'),`import AppKit
func sample(_ aim:WandClickAim,at t:Double){
 aim.frame(mask:1,synthetic:false,at:t){CGPoint(x:100,y:200)}
 aim.frame(mask:1,synthetic:false,at:t+0.01){fatalError("repeated position read")}
 aim.frame(mask:0,synthetic:false,at:t+0.05){nil}
 precondition(aim.posted(CGPoint(x:103,y:204),at:t+0.06)?.contains("moved 5.0 pt") == true)
}
let aim=WandClickAim()
aim.frame(mask:0,synthetic:false,at:0){nil}
aim.report("in D7=0:0 D0=1:0",at:0.01){fatalError("new D7 is a corner key")}
sample(aim,at:0.1)
precondition(aim.status["samples"] as? Int==1 && aim.status["mean"] as? Double==5 && aim.status["early"]==nil)
precondition(aim.posted(CGPoint(x:0,y:0),at:0.17)==nil)
aim.frame(mask:1,synthetic:true,at:1){fatalError()}
aim.posted(CGPoint(x:0,y:0),at:1.01)
aim.frame(mask:0,synthetic:false,at:2){nil}
aim.frame(mask:1,synthetic:false,at:2.1){CGPoint(x:0,y:0)}
aim.interrupt();aim.posted(CGPoint(x:0,y:0),at:2.2)
precondition(aim.status["samples"] as? Int==1)
for (i,row) in ["in D7=1:1 D0=1:0","in D7=1:1 D0=0:1","in D7=1:3 D0=1:0","in D7=1:1 D7=1:1 D0=1:0"].enumerated(){
 let old=WandClickAim(legacyContacts:("D0","D7"))
 old.frame(mask:0,synthetic:false,at:0){nil}
 old.report("in D7=0:0 D0=1:0",at:0){nil}
 old.report(row,at:0.02){CGPoint(x:103,y:202)}
 sample(old,at:0.08)
 if i==0 {precondition(old.status["early"] as? Double==2)}
 else {precondition(old.status["early"]==nil)}
 sample(old,at:2)
 precondition(old.status["early"]==nil && old.status["samples"] as? Int==2)
}
`);
  const source=new URL('../receiver/Sources/WandClickAim.swift',import.meta.url).pathname;
  const result=spawnSync('swiftc',[source,join(dir,'main.swift'),'-o',join(dir,'test')],{encoding:'utf8'});
  assert.equal(result.status,0,result.stderr);
  const run=spawnSync(join(dir,'test'),[],{encoding:'utf8'});
  assert.equal(run.status,0,run.stderr);
 }finally{rmSync(dir,{recursive:true,force:true});}
});
