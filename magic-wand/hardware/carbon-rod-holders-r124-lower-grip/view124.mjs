// Reuse the grip guide in the complete rod and check all other installed poses. — GPT-6.3 Astra
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { groupKeys, validateGuide } from '../carbon-rod-holders/assembly/assembly-data.mjs';
import { rodFrame } from '../carbon-rod-holders/assembly/rod-transitions.mjs';

const load = path => groupKeys(validateGuide(JSON.parse(readFileSync(path))).modules).modules;
const old = load(process.argv[2]).whole;
const { whole, grip } = load(process.argv[3]);
const finish = m => m.steps.at(-1).samples.at(-1);
const { grip_sleeve, ...rest } = finish(whole);
assert.deepEqual(rest, finish(old));
assert.deepEqual(grip_sleeve, finish(grip).sleeve);
assert.equal(whole.actors.grip_sleeve.file, grip.actors.sleeve.file);
for (const local of grip.steps) {
  const joined = whole.steps.find(step => step.title === local.title && !step.transitionTo);
  assert.ok(joined);
  for (let i = 0; i <= 100; i++) {
    const a = rodFrame(local,i/100,grip.frameBounds).pose;
    const b = rodFrame(joined,i/100,whole.frameBounds).pose;
    assert.deepEqual(b.grip_sleeve, a.sleeve);
    assert.deepEqual(b.rod,a.rod);
    assert.deepEqual(b.keys_carrier,rest.keys_carrier);
  }
}
console.log(JSON.stringify({actors:whole.actors, sample:finish(whole), steps:whole.steps.length}));
