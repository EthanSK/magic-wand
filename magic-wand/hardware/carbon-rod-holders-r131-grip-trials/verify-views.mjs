// Verify the animated assembly poses, including changing view mid-sequence.
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { assemblyComponents, groupKeys, validateGuide, selectAssemblyComponent } from '../carbon-rod-holders/assembly/assembly-data.mjs';
import { rodFrame } from '../carbon-rod-holders/assembly/rod-transitions.mjs';

const read = file => validateGuide(JSON.parse(readFileSync(file)));
const parent = read(process.argv[2]), guide = read(process.argv[3]);
const previous = groupKeys(parent.modules).modules.whole;
const components = assemblyComponents(guide, true);
const finish = m => m.steps.at(-1).samples.at(-1);
const rest = m => {
  const {grip_sleeve,...other} = finish(m);
  // Later battery positions must be the same on all six complete rods.
  if (['--open-end','--reposition-cell'].includes(process.argv[4])) {
    const noStop = process.argv[4] === '--open-end';
    if (noStop) {
      if (m === previous) delete other.keys_gate;
      assert.ok(!('keys_gate' in other));
    }
    const current = finish(components.whole.views.whole);
    for (const part of noStop ? ['keys_battery'] : ['keys_battery','keys_gate']) {
      assert.ok(current[part] && other[part]);
      if (m === previous) other[part] = current[part];
    }
  }
  return other;
};
const check = (component,view) => {
  assert.deepEqual(selectAssemblyComponent(components,component,view,true),{component,view});
  return components[component].views[view];
};
const old = assemblyComponents(parent,true).grip.views;
const first = parent.gripTrials?.[0]?.id ?? 'original';
assert.ok(old['hold-'+first] && old.grip);
assert.equal(components.grip.defaultView,'hold-'+guide.gripTrials[0].id);
const seen = new Set();
for (const [i,spec] of guide.gripTrials.entries()) {
  const whole = check('whole', i ? 'grip-'+spec.id : 'whole');
  const grip = check('grip',i ? 'fit-'+spec.id : 'grip');
  const hand = check('grip','hold-'+spec.id);
  const path = grip.actors.sleeve.file;
  assert.ok(!seen.has(path)); seen.add(path);
  assert.equal(whole.actors.grip_sleeve.file,path);
  assert.equal(hand.actors.sleeve.file,path);
  assert.deepEqual(rest(whole),rest(previous));
  assert.deepEqual(finish(grip).sleeve,finish(whole).grip_sleeve);
  assert.deepEqual(finish(hand).sleeve,finish(grip).sleeve);
  assert.equal(finish(hand).sleeve[0],-1);
  assert.ok(!whole.actors.hand);
  let last = -Infinity;
  for (const local of grip.steps) {
    const joined = whole.steps.find(s=>s.title===local.title && !s.transitionTo);
    assert.ok(joined);
    for(let j=0;j<=100;j++) {
      const a=rodFrame(local,j/100,grip.frameBounds).pose;
      const b=rodFrame(joined,j/100,whole.frameBounds).pose;
      assert.deepEqual(b.grip_sleeve,a.sleeve);
      assert.deepEqual(b.rod,a.rod);
      assert.deepEqual(b.keys_carrier,finish(whole).keys_carrier);
      assert.ok(a.sleeve[7]>=last-1e-6);
      last=a.sleeve[7];
    }
  }
  const actor=hand.actors.hand;
  validateGuide({...guide,modules:{hand}});
  for (const g of [actor.geometry,...actor.morphGeometries]) {
    assert.equal(g.vertices.length,actor.geometry.vertices.length);
    assert.ok(g.vertices.every(Number.isFinite));
  }
  let before;
  for (const step of hand.steps) {
    if (before) assert.deepEqual(before,step.samples[0]);
    before=step.samples.at(-1);
    for (const f of [0,1,.63,.1,.33,1,0]) {
      const pose=rodFrame(step,f,hand.frameBounds).pose;
      assert.deepEqual(pose.sleeve,finish(grip).sleeve);
      assert.ok(pose.morphs.hand.reduce((a,b)=>a+b,0)<=1.000001);
    }
  }
}
assert.deepEqual(guide.print_components.grip,guide.gripTrials.map(s=>s.name));
const whole = components.whole.views.whole;
console.log(JSON.stringify({actors:whole.actors,sample:finish(whole),steps:whole.steps.length}));
