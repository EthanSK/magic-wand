// Only synthetic schedules. Nothing here reads, changes or speaks the user's saved times.
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {featureHint,switchHint,receiverFeatures,pinnedOrder} from '../hardware/xiao-wand-dashboard/model.mjs';

const source=name=>fileURLToPath(new URL('../receiver/Sources/'+name+'.swift',import.meta.url));

test('bedtime dims only the trail through midnight, stays dim until wake and ignores missing settings',
     {skip:process.platform!=='darwin'},()=>{
  const dir=mkdtempSync(join(tmpdir(),'wand-bedtime-'));
  try {
    const program=join(dir,'main.swift'), bin=join(dir,'check');
    writeFileSync(program, String.raw`import Foundation
func window(_ json: String) -> WandBedtimeWindow? {
  WandBedtimeWindow(schedule: Data(json.utf8))
}
let sample = #"{"configured":true,"start":"2026-05-02T00:30:00+01:00","end":"2026-05-02T08:00:00+01:00"}"#
let span = window(sample)!
func light(_ when: String) -> Float {span.intensity(at: ISO8601DateFormatter().date(from: when)!)}
precondition(light("2026-05-01T21:30:00+01:00")==1)
precondition(light("2026-05-01T22:30:00+01:00")==1)
precondition(abs(light("2026-05-01T23:30:00+01:00")-0.65)<0.0001)
precondition(light("2026-05-02T00:30:00+01:00")==0.30)
precondition(light("2026-05-02T07:59:59+01:00")==0.30)
precondition(light("2026-05-02T08:00:00+01:00")==1)
var last:Float = 1
for step in 0...120 {
  let value = span.intensity(at: span.start.addingTimeInterval(Double(step-120)*60))
  precondition(value <= last && last-value < 0.01 && value >= 0.3)
  last = value
}
// The schedule owner resolves the missing and repeated local hours. Respect its offsets.
let shift = window(#"{"configured":true,"start":"2026-10-24T23:30:00+01:00","end":"2026-10-25T08:00:00+00:00"}"#)!
precondition(shift.wake.timeIntervalSince(shift.start)==9.5*3600)
for bad in ["", "{}", #"{"configured":false}"#, sample.replacingOccurrences(of:"true",with:"false"),
            sample.replacingOccurrences(of:"08:00:00",with:"00:20:00"), sample.replacingOccurrences(of:"2026",with:"oops")] {
  precondition(window(bad)==nil)
}
let home=URL(fileURLWithPath: CommandLine.arguments[1])
let monitor=WandTrailBedtime(home:home){_ in}
precondition(monitor.load()==nil)
let script=home.appendingPathComponent(".codex/skills/speak-action-reminder/scripts/quiet_hours.py")
try FileManager.default.createDirectory(at:script.deletingLastPathComponent(),withIntermediateDirectories:true)
func stub(_ code:String) throws {try code.write(to:script,atomically:true,encoding:.utf8)}
try stub("import sys\nassert sys.argv[1:]==['schedule']\nprint('"+sample+"')\n")
precondition(monitor.load()==span)
try stub("print('no schedule')")
precondition(monitor.load()==nil)
try stub("raise SystemExit(3)")
precondition(monitor.load()==nil)
`);
    const built=spawnSync('swiftc',[source('WandTrailBedtime'),program,'-o',bin],{encoding:'utf8'});
    assert.equal(built.status,0,built.stderr);
    const result=spawnSync(bin,[dir],{encoding:'utf8',timeout:20000});
    assert.equal(result.status,0,result.stderr);
  } finally {rmSync(dir,{recursive:true,force:true});}
});

test('bedtime mode stays with the Magic Trail controls in Main and keeps the choice with no schedule',()=>{
  const key='bedtimeTrail',id='bedtime-trail';
  const settings={values:{pointerTrail:true,bedtimeTrail:true},defaults:{bedtimeTrail:true},sessionSupported:[key],sessionSelectable:[key]};
  const actions={available:true,ready:true,connected:true,features:{device:'sense',controlVersion:3,settings,bedtimeTrailPercent:65}};
  const pins=()=>receiverFeatures(actions).flags.filter(f=>f.large).map(f=>f.id);
  const card=()=>receiverFeatures(actions).flags.find(f=>f.id===id);
  const recent=pins().slice(0,pins().indexOf(id)+1);
  assert.deepEqual(recent,['app-gestures','hud-backgrounds','on-pad-double','held-shortcuts','better-taps','pointer-trail','debug-shortcut','relative-brake','pulse-speed','calibration-notice','wand-animations','calm-hud','flow-circling','header-drag','move-hud','nature-trail','cinematic-spells','recording-preview','notification-drag','spell-stats',id]);
  const prior=pins().slice(recent.length).reverse();
  assert.deepEqual(pinnedOrder(pins(),prior),[...recent,...prior]);
  assert.deepEqual(card().impact,['Visual']);
  assert(card().experiment && card().defaultValue && card().canToggle);
  assert.equal(card().state,'on');
  assert.match(card().note,/65%/);
  for(const help of [featureHint(card()),switchHint(card())]){
    for(const expression of [/two hours/i,/30%/,/wake-up/i,/Agent Flow/,/without a saved/i])assert.match(help.join(' '),expression);
  }
  settings.values.bedtimeTrail=false;
  assert.equal(card().state,'off');
  assert.doesNotMatch(card().note,/65%/);
  settings.values.bedtimeTrail=true;
  delete actions.features.bedtimeTrailPercent;
  assert.equal(card().state,'inactive');
  assert.match(card().reason,/Agent Flow/);
  actions.features.bedtimeTrailPercent=30;
  settings.values.pointerTrail=false;
  assert.match(card().reason,/Magic Trail/);
  assert.equal(settings.values.bedtimeTrail,true);
  const window=readFileSync(source('WandSettingsView'),'utf8');
  assert.match(window,/toggle\(\.bedtimeTrail, "It’s your bedtime",\s*"[^"]*two hours[^"]*30%[^"]*wake-up/);
});
