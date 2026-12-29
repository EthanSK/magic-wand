// Every earlier component must be untouched. The keyboard view must carry the whole
// selected layout and move it as one rigid piece after the parts slide on.
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {assemblyComponents, validateGuide, selectAssemblyComponent} from '../carbon-rod-holders/assembly/assembly-data.mjs';
import {rodFrame} from '../carbon-rod-holders/assembly/rod-transitions.mjs';

const read = path => validateGuide(JSON.parse(readFileSync(path)));
const [parent, guide] = process.argv.slice(2, 4).map(read);
const before = assemblyComponents(parent, true);
const now = assemblyComponents(guide, true);
assert.deepEqual(Object.keys(now), [...Object.keys(before), 'keyboard']);
assert.deepEqual(selectAssemblyComponent(now, 'keyboard', null, true), {component: 'keyboard', view: 'keyboard'});
for (const [id, component] of Object.entries(before)) {
  for (const [name, old] of Object.entries(component.views)) {
    const view = now[id].views[name];
    assert.deepEqual(view.steps, old.steps, id + '/' + name);
    assert.deepEqual(Object.keys(view.actors), Object.keys(old.actors));
  }
}
const {actors, steps, stills} = now.keyboard.views.keyboard;
const fitted = now.whole.views.whole.steps.at(-1).samples.at(-1);
const split = process.argv[4] === 'split';
const omitted = split ? ['grip_sleeve', 'plug_end'] : [];
const wandParts = Object.keys(fitted).filter(id => id !== 'morphs' && !omitted.includes(id));
for (const id of omitted) assert.ok(!(id in actors), id);
const slidesOn = id => split ? /^(xiao|cable)_/.test(id) : id === 'plug_end';
assert.ok(wandParts.every(id => actors[id]), 'The keyboard view needs every fitted module');

const place = (m, p) => [0, 4, 8].map(r => m[r] * p[0] + m[r + 1] * p[1] + m[r + 2] * p[2] + m[r + 3]);
const spread = pose => wandParts.map(id => Math.hypot(...place(pose[id], [0, 0, 0]).map((v, i) => v - place(pose.rod, [0, 0, 0])[i])));
const [restStep, restFrame] = stills.park;
const parked = steps[restStep].samples[restFrame];
const want = spread(split ? parked : fitted);
let poses = 0, slack = 0;
for (const step of steps) {
  for (let i = 0; i <= 100; i++) {
    const {pose} = rodFrame(step, i / 100, step.frameBounds);
    if (!pose.rod || step.title.startsWith('Up next')) continue;
    spread(pose).forEach((distance, k) => {
      if (!slidesOn(wandParts[k]) || !step.title.startsWith('Fit')) slack = Math.max(slack, Math.abs(distance - want[k]));
    });
    poses++;
  }
}
assert.ok(slack < .08, 'The Wand must move as one piece: ' + slack);
for (const [index, step] of steps.entries()) {
  if (index) assert.deepEqual(step.samples[0].mount, steps[index - 1].samples.at(-1).mount);
  if (index > 2) for (const id of wandParts) for (let k = 0; k < 12; k++) {
    assert.ok(Math.abs(step.samples[0][id][k] - steps[index - 1].samples.at(-1)[id][k]) < 2e-4, step.title + ' jumps at ' + id);
  }
}
for (const [step, sample] of Object.values(stills)) assert.ok(steps[step].samples[sample].rod);
console.log(JSON.stringify({components: Object.keys(now).length, wand_parts: wandParts.length, poses, slack_mm: +slack.toFixed(4)}));
