// Verify the actual menu, slider and complete rod, including each fitted grip.
// The end plug must be removable before another grip slides onto the tube.
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {assemblyComponents, validateGuide, selectAssemblyComponent} from '../carbon-rod-holders/assembly/assembly-data.mjs';
import {rodFrame} from '../carbon-rod-holders/assembly/rod-transitions.mjs';

const read = path => validateGuide(JSON.parse(readFileSync(path)));
const [parent, guide] = process.argv.slice(2).map(read);
const before = assemblyComponents(parent, true);
const now = assemblyComponents(guide, true);
const view = (menu, name, id) => menu[name].views[id];
const last = m => m.steps.at(-1).samples.at(-1);
assert.deepEqual(selectAssemblyComponent(now, 'plug', null, true), {component: 'plug', view: 'plug'});
assert.deepEqual(Object.keys(now), [...Object.keys(before), 'plug']);
const close = view(now, 'plug', 'plug');
const pin = close.actors.end.file;
const installed = last(close);
assert.ok(pin);
assert.ok(close.steps[0].samples[0].end[7] < installed.end[7]);
let samples = 0;
for (const [i,trial] of guide.gripTrials.entries()) {
  const id = i ? 'grip-'+trial.id : 'whole';
  const whole = view(now, 'whole', id);
  assert.equal(whole.actors.plug_end.file, pin);
  const {plug_end, ...mounted} = last(whole);
  assert.deepEqual(mounted, last(view(before,'whole',id)));
  assert.deepEqual(plug_end, installed.end);
  assert.deepEqual(mounted.rod, installed.rod);
  const endSteps = whole.steps.filter(step=>step.samples.at(-1).plug_end && !step.transitionTo);
  assert.equal(endSteps.length, close.steps.length + 1);
  // Jump forwards and backwards as well as playing. Framing can change,
  // but the component and the complete Wand must show the same position.
  for (const [j, detail] of close.steps.entries()) {
    const full = endSteps[j];
    assert.equal(detail.title, full.title);
    if (j) assert.deepEqual(detail.samples[0],close.steps[j-1].samples.at(-1));
    for (const index of [0,100,3,97,42,...Array.from({length:101},(_,k)=>k)]) {
      const t = index / 100;
      const a = rodFrame(detail,t,close.frameBounds).pose;
      const b = rodFrame(full,t,whole.frameBounds).pose;
      assert.deepEqual(b.plug_end,a.end);
      assert.deepEqual(b.rod,a.rod);
      assert.deepEqual(b.grip_sleeve,mounted.grip_sleeve);
      samples++;
    }
  }
  assert.ok(whole.steps.slice(0,whole.steps.findIndex(s=>s.title===close.steps[0].title)-1)
      .every(step=>step.samples.every(s=>!s.plug_end)));
}
console.log(JSON.stringify({grips:guide.gripTrials.length,poses:samples,seat:installed.end}));
