import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {assemblyComponents, selectAssemblyComponent, validateGuide} from '../hardware/carbon-rod-holders/assembly/assembly-data.mjs';

const viewer = new URL('../hardware/carbon-rod-holders/assembly/', import.meta.url);
const catalog = JSON.parse(readFileSync(new URL('catalog.json', viewer)));
function read(id) {
  const path = catalog.versions.find(v => v.id === id).guide;
  return validateGuide(JSON.parse(readFileSync(new URL(path, viewer))));
}

for (const id of new Set(['r134', 'r135', 'r136', catalog.current])) {
  test(id + ' shows the fitted battery and click in Keys, then removes and refits only the pack', () => {
    const guide = read(id);
    const original = JSON.stringify(guide.modules.battery);
    const components = assemblyComponents(guide, true);
    const {keys} = components;
    assert.equal(keys.defaultView, 'press');
    assert.ok(!components.battery && !components.press);
    const {battery, press, dfr} = keys.views;
    const rest = press.steps[0].samples[0];
    assert.ok(rest.keycap_0 && rest.keycap_2 && rest.battery && rest.sensor && rest.hinge_pin);
    assert.deepEqual(battery.steps[0].samples[0], rest);
    assert.deepEqual(battery.steps[1].samples.at(-1), rest);
    assert.deepEqual(battery.steps[0].samples.at(-1), battery.steps[1].samples[0]);
    assert.notDeepEqual(battery.steps[0].samples.at(-1).battery, rest.battery);
    assert.deepEqual(rest.battery, dfr.steps.at(-1).samples.at(-1).battery);
    for (const [i, step] of battery.steps.entries()) {
      const source = guide.modules.battery.steps[1-i];
      assert.equal(step.samples.length, source.samples.length);
      for (const [j, frame] of step.samples.entries())
        assert.deepEqual(frame, {...rest, battery: source.samples[j].battery});
    }
    for (const [c, v, target] of [['battery', null, 'battery'], ['battery','battery_removal','battery'],
        ['battery_removal',null,'battery'], ['press', null, 'press'], ['keys','dfr','dfr'],
        ['keys','key','key'], ['keys', null, 'press']]) {
      assert.deepEqual(selectAssemblyComponent(components, c, v, true), {component:'keys', view:target});
    }
    assert.equal(JSON.stringify(guide.modules.battery), original);
    assert.equal(components.whole.views.whole.steps.at(-1).samples.at(-1).keys_battery.length, 12);
  });
}
test('a separate moving latch keeps its own battery steps', () => {
  const components = assemblyComponents(read('r133'), true);
  assert.ok(components.battery && components.press);
  assert.equal(components.keys.defaultView, 'dfr');
});
