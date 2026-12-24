// The same samples flow from the Swift writer to the chart. — GPT-6.3 Astra
import test from 'node:test';
import assert from 'node:assert/strict';
import {copyFileSync,mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
import {batteryTimeline,describeReading} from '../hardware/xiao-wand-dashboard/battery-history.mjs';

test('three-day history is bounded, per Wand, persistent and paused across a restart',{skip:process.platform!=='darwin'},()=>{
  const dir=mkdtempSync(join(tmpdir(),'wand-history-'));
  try{
    const main=join(dir,'main.swift'),check=join(dir,'check');
    copyFileSync(new URL('./fixtures/battery-history-main.swift',import.meta.url),main);
    execFileSync('swiftc',[fileURLToPath(new URL('../receiver/Sources/WandBatteryHistory.swift',import.meta.url)),main,'-o',check]);
    const entries=JSON.parse(execFileSync(check,{encoding:'utf8'}));
    const view=batteryTimeline(entries,20000,24);
    assert.deepEqual(view.pauses,[[19142,19601]]);
    assert.deepEqual(view.standbys,[[366,19000]]);
    assert.match(view.standby,/3\.900 V.*first after wake.*3\.850 V/);
    assert.deepEqual(view.runs.map(run=>run.map(r=>r.time)),[[1,301,321],[331],[341,351,361],[19005,19015],[19120],[19130],[19140],[19610]]);
    assert.match(describeReading(view.samples[4]),/Desk sleep · Bluetooth · Not charging .*until/);
    assert.match(describeReading(view.samples[10]),/≈65% · 3\.850 V · Active · USB · Charging/);
    assert.match(describeReading(view.samples[11]),/USB · Not charging/);
  }finally{rmSync(dir,{recursive:true,force:true});}
});

test('never infer sleep from lost reports, a sticky wake bit or a failed sleep request',()=>{
  const point=time=>({time,kind:'sample',mode:'active',millivolts:4020,percent:85});
  const standby={kind:'standby',time:10},wake={kind:'connected',time:100,wake:true};
  for(const events of [[wake],[standby,{...wake,wake:false}],[standby,wake,wake],[standby,point(11),wake],
    [standby,{kind:'gap',time:50},wake],[standby,{kind:'offline',time:11},wake]]){
    const view=batteryTimeline([point(1),...events,point(101)],102,24);
    assert.doesNotMatch(view.standby,/first after wake/);
    assert.deepEqual(view.standbys,[]);
    assert(view.runs.every(run=>run.length===1));
  }
  const entries=[point(1),point(500),point(86430),{kind:'paused',time:86450}];
  assert.equal(batteryTimeline(entries,86440,72).runs.length,3);
  assert.equal(batteryTimeline(entries,87000,24).samples.length,1);
  assert.deepEqual(batteryTimeline(entries,87000,24).pauses,[[86450,87000]]);
});
