// Both trials must use the two live switch poses, including on the complete rod.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {assemblyComponents,validateGuide} from '../carbon-rod-holders/assembly/assembly-data.mjs';

const source = JSON.parse(readFileSync(process.argv[2] ?? new URL('./exports/assembly-guide.json', import.meta.url)));
const components = assemblyComponents(validateGuide(source),true);
const service = source.modules.op1_clips;
for (let i=0; i<8; ++i) {
  const offRod = service.steps[i].samples.map(({rod,...rest}) => {
    assert.deepEqual(rod,service.steps[0].samples[0].rod);
    return rest;
  });
  assert.deepEqual(offRod,source.modules.dfr.steps[i].samples);
  assert.deepEqual(service.steps.at(-1-i).samples.slice().reverse(),service.steps[i].samples);
}
const keys = components.keys.views.dfr;
const whole = components.whole.views.whole;
const press = keys.steps.at(-1);
assert.deepEqual(components.press.views.press.steps[0],press);
const [rest] = press.samples;
const loaded = press.samples[Math.floor(press.samples.length/2)];
const rod = whole.steps.at(-1).samples.at(-1);
assert.equal(press.title,'Press and release the touch pad');
assert.deepEqual(press.samples.at(-1),rest);
assert.ok(loaded.plunger[11] < rest.plunger[11]);
assert.notDeepEqual(loaded.sensor,rest.sensor);
assert.deepEqual(loaded.battery,rest.battery);
assert.deepEqual(Object.keys(keys.actors).filter(k=>k.startsWith('keycap_')).sort(),['keycap_0','keycap_2']);
assert.ok(!keys.steps.some(s=>/four sockets|upper sockets|hinge secured/i.test(s.title+' '+s.caption)));
for (const key of Object.keys(rest)) {
  if (key==='morphs' || key==='rod') continue;
  assert.deepEqual(rod['keys_'+key],rest[key],key);
  assert.equal(whole.actors['keys_'+key].file,keys.actors[key].file);
}
for (const view of [keys,whole,components.battery.views.battery,components.battery.views.battery_removal]) {
  for (const step of view.steps) for (const frame of step.samples) {
    for (const [id,m] of Object.entries(frame)) {
      if (id==='morphs') continue;
      assert.ok(id in view.actors && m.length===12 && m.every(Number.isFinite),id);
    }
  }
}
console.log(source.revision,keys.steps.length,whole.steps.length,'key and complete rod poses agree');
