import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { assemblyComponents, sampledPose, selectAssemblyComponent, validateGuide } from '../hardware/carbon-rod-holders/assembly/assembly-data.mjs';
import { AssemblyTimeline } from '../hardware/printed-loop-wand/preview/assembly-timeline.mjs';

const base = new URL('../hardware/carbon-rod-holders/assembly/', import.meta.url);
const read = name => JSON.parse(readFileSync(new URL(name, base)));
const { versions } = read('catalog.json');
const load = version => read(versions.find(row => row.id === version).guide);

test('R146 shows four actual leads on the same carrier in Keys, Wand and keyboard mode', () => {
  const guide = load('r146');
  validateGuide(guide);
  const components = assemblyComponents(guide, true);
  const detail = components.keys.views.wire_clips;
  const target = { component: 'keys', view: 'wire_clips' };
  assert.deepEqual(selectAssemblyComponent(components, 'keys', 'wire_clips', true), target);
  assert.deepEqual(selectAssemblyComponent(components, 'wire_clips', undefined, true), target);
  const leads = Object.keys(detail.actors).filter(name => name.startsWith('lead_'));
  assert.equal(leads.length, 4);
  for (const kind of ['keys', 'whole', 'keyboard']) {
    const { defaultView, views } = components[kind];
    const { actors, steps } = views[defaultView];
    const prefix = kind === 'keys' ? '' : 'keys_';
    const pose = steps.at(-1).samples.at(-1);
    const carrier = prefix + 'carrier';
    assert.equal(actors[carrier].file, detail.actors.carrier.file);
    for (const wire of leads) {
      assert.deepEqual(pose[prefix + wire], pose[carrier]);
      assert.equal(actors[prefix + wire].file, guide.modules.press.actors[wire].file);
    }
  }
  const steps = components.keys.views.dfr.steps;
  const battery = steps.findIndex(step => step.title === 'Slide in the battery');
  assert.ok(battery > 0);
  assert.ok(leads.every(id => steps[battery - 1].samples.at(-1)[id]));
  assert.equal(assemblyComponents(load('r145'), true).keys.views.wire_clips, undefined);
});

test('R146 wire detail plays, seeks, re-seats both pairs and ends with a free click', () => {
  const detail = assemblyComponents(load('r146'), true).keys.views.wire_clips;
  const leads = Object.keys(detail.actors).filter(name => name.startsWith('lead_'));
  let pose;
  const timeline = new AssemblyTimeline(detail.steps, ({ index, fraction }) => {
    pose = sampledPose(detail, index, fraction);
  });
  const [start, takeOut, offer, seat] = detail.steps.map(step => step.duration);
  timeline.seek(start);
  const fitted = pose;
  timeline.play();
  timeline.tick(0);
  timeline.tick(500);
  for (const id of leads) {
    assert.notDeepEqual(fitted.morphs[id], pose.morphs[id]);
    assert.deepEqual(fitted[id], pose[id]);
  }
  timeline.pause();
  const paused = pose;
  timeline.tick(800);
  assert.deepEqual(pose, paused);
  timeline.seek(start + takeOut);
  const loose = pose;
  assert.equal(loose.battery, undefined);
  timeline.seek(start + takeOut + offer + seat - .0001);
  for (const id of leads) {
    assert.equal(loose.morphs[id][0], 1);
    assert.ok(pose.morphs[id].every(v => v < .001));
  }
  timeline.seek(start + takeOut);
  assert.deepEqual(pose, loose);
  timeline.seek(100);
  assert.ok(pose.battery);
  timeline.play();
  assert.equal(timeline.time, 0);
});

for (const id of ['r76', 'r116', 'r117']) {
  test(id + ' underside starts fitted, scrubs the real battery travel and replays', () => {
    const guide = load(id);
    const { finger_rest: original, battery } = guide.modules;
    const before = structuredClone([original, battery]);
    const components = assemblyComponents(guide, true);
    const target = { component: 'keys', view: 'finger_rest' };
    assert.deepEqual(selectAssemblyComponent(components, 'keys', 'finger_rest', true), target);
    assert.deepEqual(selectAssemblyComponent(components, 'finger_rest', undefined, true), target);
    const detail = components.keys.views.finger_rest;
    assert.deepEqual(detail.rotation, original.rotation);
    const [insert, remove] = battery.steps;
    const seated = original.steps[0].samples[0];
    assert.deepEqual(detail.steps[0].samples[0], seated);
    assert.deepEqual(detail.steps.at(-1).samples.at(-1), seated);
    for (const [idx, source] of [remove, insert].entries()) {
      assert.equal(detail.steps[idx].title, source.title);
      assert.deepEqual(detail.steps[idx].samples, source.samples.map(sample => ({ ...seated, battery: sample.battery })));
    }
    let pose;
    const timeline = new AssemblyTimeline(detail.steps, state => {
      pose = sampledPose(detail, state.index, state.fraction);
    });
    timeline.play();
    timeline.tick(0);
    timeline.tick(450);
    assert.notDeepEqual(pose.battery, seated.battery);
    timeline.pause();
    const paused = pose.battery;
    timeline.tick(650);
    assert.deepEqual(pose.battery, paused);
    timeline.seek(remove.duration);
    assert.deepEqual(pose.battery, insert.samples[0].battery);
    timeline.seek(0.45);
    assert.deepEqual(pose.battery, paused);
    timeline.seek(100);
    assert.deepEqual(pose.battery, seated.battery);
    timeline.play();
    assert.equal(timeline.time, 0);
    timeline.setSteps(components.keys.views.dfr.steps);
    assert.equal(timeline.playing, false);
    assert.deepEqual([original, battery], before);
  });
}

test('archived carrier-only detail uses the same underside socket paths', () => {
  const guide = load('r39');
  const view = assemblyComponents(guide, true).keys.views.finger_rest;
  assert.equal(view.steps.length, 3);
  for (const step of view.steps) {
    const source = guide.modules.key.steps.find(s => s.title === step.title);
    for (const [i, sample] of step.samples.entries()) {
      for (const id of Object.keys(view.actors)) assert.deepEqual(sample[id], source.samples[i][id]);
    }
  }
  validateGuide({ ...guide, modules: { view } });
});

test('a different battery or an already moving guide keeps its own steps', () => {
  const guide = load('r117');
  const original = guide.modules.finger_rest;
  const file = original.actors.battery.file;
  original.actors.battery.file = 'different.stl';
  assert.deepEqual(assemblyComponents(guide, true).keys.views.finger_rest.steps, original.steps);
  original.actors.battery.file = file;
  original.steps[0].samples.at(-1).battery[7] += 1;
  assert.deepEqual(assemblyComponents(guide, true).keys.views.finger_rest.steps, original.steps);
});

test('R69 retired the rod collet, R68 still includes both grip steps', () => {
  for (const id of ['r68', 'r69', 'r70']) {
    const { whole } = assemblyComponents(load(id), true);
    const view = whole.views.whole;
    assert.equal(Object.hasOwn(view.actors, 'keys_rod_collet'), id === 'r68');
    assert.equal(view.steps.filter(s => /^(Clip the grip|Seat the rod grip)/.test(s.title)).length,
      id === 'r68' ? 2 : 0);
  }
});
