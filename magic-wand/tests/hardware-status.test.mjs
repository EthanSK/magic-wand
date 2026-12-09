import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
test('receiver hardware observations are bounded, deduplicated and contain no device identity',()=>{
 const file=fileURLToPath(new URL('../hardware/xiao-wand-dashboard/bridge.py',import.meta.url));
 const code=`import importlib.util,sys
s=importlib.util.spec_from_file_location('bridge',sys.argv[1]);m=importlib.util.module_from_spec(s);s.loader.exec_module(m)
now=[0.0];store=m.Store(clock=lambda:now[0])
state={'usb':'bootloader','bluetooth':'disconnected','firmware':'','transport':'','privateID':'do-not-forward'}
store.record_hardware(state);now[0]=1;store.record_hardware(state)
x=store.snapshot()['hardware'];assert len(x['history'])==1 and 'privateID' not in x['state'] and x['age_ms']==0
state['usb']='invalid';store.record_hardware(state);assert store.snapshot()['hardware']['state']['usb']=='bootloader'
for i in range(40):
 state['usb']='firmware' if i%2 else 'absent';now[0]+=1;store.record_hardware(state)
assert len(store.snapshot()['hardware']['history'])==24
now[0]+=3;assert store.snapshot()['hardware']['age_ms']==3000
print('PASS')`;
 const run=spawnSync('python3',['-c',code,file],{encoding:'utf8'});
 assert.equal(run.status,0,run.stderr+run.stdout);assert.match(run.stdout,/PASS/);
});
