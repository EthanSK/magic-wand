import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { validateGuide } from '../hardware/carbon-rod-holders/assembly/assembly-data.mjs';

const root = new URL('../hardware/carbon-rod-holders-r82-click-retainer/exports/', import.meta.url);
const bytes = name => readFileSync(new URL(name, root));
const read = name => JSON.parse(bytes(name));
const hash = name => createHash('sha256').update(bytes(name)).digest('hex');
const guide = validateGuide(read('assembly-guide.json'));

test('the fitting instructions and animation keep the paddle at rest while the retainer moves', () => {
  for (const name of ['dfr', 'pin_hinge']) {
    const steps = guide.modules[name].steps;
    const press = steps.find(s => s.title === 'Press the lower half of the pad').samples;
    for (const step of steps.filter(s => ['Fit the OP1 retainer', 'Remove the OP1 retainer'].includes(s.title))) {
      assert.match(step.caption, /Let the paddle rest/);
      assert.notDeepEqual(step.samples[0].lid, step.samples.at(-1).lid);
      for (const sample of step.samples) assert.deepEqual(sample.cap, press[0].cap);
    }
    assert.equal(press.length, 121);
    for (const i of [40, 80, 120]) {
      assert.ok(press[i].cap.every((x, j) => Math.abs(x - press[0].cap[j]) < 1e-7));
    }
    assert.notDeepEqual(press[20].cap, press[60].cap);
    assert.notDeepEqual(press[60].cap, press[100].cap);
  }
});

test('both native fits and the supplied repair meshes are bound to the fitted guide', () => {
  const parts = read('layout.frame.json').parts;
  const checks = read('review.json');
  const pkg = read('print-only.json');
  assert.deepEqual(Object.keys(parts).sort(), ['OP1_Lid_Stop', 'Pin_Clip', 'Pin_Clip_Spare']);
  assert.deepEqual(pkg.parts, Object.keys(parts).sort());
  assert.equal(hash(pkg.file), pkg.sha256);
  assert.equal(pkg.gcode_sha256, checks.native_gcode_sha256);
  for (const [name, row] of Object.entries(parts)) {
    assert.equal(hash(row.source), row.source_sha256, name);
    assert.equal(checks.source_meshes_sha256[name], row.source_sha256);
  }
  for (const [label, prefix] of [['primary', ''], ['reopened', 'reopened-']]) {
    const fit = read(prefix + 'fit.json');
    assert.equal(fit.archive_sha256, checks.slices[label]);
    assert.equal(fit.assembly_guide_sha256, hash('assembly-guide.json'));
    for (const routes of Object.values(fit.parts)) {
      for (const route of Object.values(routes)) assert.deepEqual(route.obstructed_poses, []);
    }
  }
});
