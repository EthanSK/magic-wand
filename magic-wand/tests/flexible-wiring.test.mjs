import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {physicalWiring,rawGPIO,PinReports,liveContacts,buttonPin,clickState} from '../hardware/xiao-wand-dashboard/model.mjs';

test('Debug keeps all eleven D numbers and never substitutes the old layout',()=>{
 const map={mouse:'D4',touch:'D10','bottom-left':'D0','bottom-right':'D3','top-right':'D7'};
 const levels=Object.fromEntries(Array.from({length:11},(_,i)=>['D'+i,{level:1,changes:0}]));
 const raw=m=>rawGPIO(levels,31,true,null,null,m);
 for(const invalid of [null,{}, {...map,touch:'D4'}, {...map,touch:'D11'}]){
  assert.equal(physicalWiring(31,invalid).mouse,null);
  assert.ok(raw(invalid).every(r=>r.active===null && r.level==='HIGH (1)'));
 }
 assert.equal(raw(map)[4].active,true);
 assert.equal(raw(map)[10].meaning,'Touched');
 assert.equal(raw(map)[2].active,null);
 assert.equal(raw(map)[0].active,false);
 assert.equal(clickState(1,null,31),'Pressed');
 assert.equal(liveContacts(31,null,map).touch,'D10');
 assert.equal(buttonPin({key:'thumb'},31,map),'D4');
 assert.equal(buttonPin({key:'thumb'},29),'D2');
 const pins=new PinReports(31);pins.calibration=map;
 assert.deepEqual(pins.accept(levels,10),[]);
 const next={...levels,D4:{level:0,changes:1},D1:{level:0,changes:1},D10:{level:0,changes:1}};
 assert.deepEqual(new Set(pins.accept(next,20).map(x=>x.pin)),new Set(['D1','D4','D10']));
 assert.equal(pins.contactHistory[0].state,'Released');
});

test('observer passes D10 touch timestamps and projects only complete, unique layouts',()=>{
 const check=spawnSync('python3',['-B','-c',`
import bridge
line='2026-12-28T00:00:00Z SENSE_EVENT in '+' '.join('D%d=1:4294967295'%i for i in range(11))
for i in range(11):
 assert len(bridge.parse_input_report(line+' t%d=4294967295'%i)[0])==11
assert not bridge.parse_input_report(line+' t11=0')
assert not bridge.parse_input_report(line.replace('D5=', 'D6='))
assert not bridge.parse_input_report(line.replace('4294967295','4294967296'))
status=dict(updatedAt='2026-12-28T00:00:00Z',connected=True,ready=True,actionsPaused=True)
a=bridge.ActionControl()
mapping={'bottom-left':'D0','bottom-right':'D7','mouse':'D4','touch':'D10'}
for config in (mapping,dict(mapping,**{'top-right':'D8'}),dict(mapping,**{'top-left':'D8'})):
 assert a.features(dict(status,wiring=config))['wiring']==config
for bad in (dict(mapping,touch='D4'),dict(mapping,mouse='D11'),dict(mapping,other='D3'),{}):
 assert 'wiring' not in a.features(dict(status,wiring=bad))
`],{cwd:fileURLToPath(new URL('../hardware/xiao-wand-dashboard',import.meta.url)),encoding:'utf8'});
 assert.equal(check.status,0,check.stderr);
});
