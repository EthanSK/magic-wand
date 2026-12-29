import test, {describe} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {assemblyComponents, selectAssemblyComponent, validateGuide} from '../hardware/carbon-rod-holders/assembly/assembly-data.mjs';
import {stockLength, stockRodUrl} from '../hardware/carbon-rod-holders/assembly/stock-rod.mjs';

const catalogUrl = new URL('../hardware/carbon-rod-holders/assembly/catalog.json', import.meta.url);
const read = url => JSON.parse(readFileSync(url));
const hash = url => createHash('sha256').update(readFileSync(url)).digest('hex');
for (const number of [143, 144, 145]) describe('R' + number, () => {
  const version = read(catalogUrl).versions.find(entry => entry.id === 'r' + number);
  const guideUrl = new URL(version.guide, catalogUrl);
  const guide = validateGuide(read(guideUrl));

  test('an optional keyboard mount on the existing two-key Wand', () => {
    const components = assemblyComponents(guide, version.groupKeys);
    const {component, view} = selectAssemblyComponent(components, 'keyboard', null, version.groupKeys);
    assert.equal(component, 'keyboard');
    const mount = components[component].views[view];
    assert.equal(guide.physical_fit_verified, false);
    assert.ok(components.keys.views.press && components.whole.views.whole);
    assert.equal(new URL(mount.actors.rod.file, guideUrl).href, stockRodUrl.href);
    const headings = new Set();
    for (const {samples} of mount.steps) {
      for (const frame of samples) {
        const rod = frame.rod;
        if (!rod) continue;
        const axis = [rod[1], rod[5], rod[9]];
        assert.ok(Math.abs(stockLength * Math.hypot(...axis) - 500) < .001);
        headings.add(axis.map(value => value.toFixed(3)).join(','));
      }
    }
    assert.ok(headings.size > 2, 'The mounted Wand must actually turn');
  });

  test('the plate and both native slicing checks belong to this assembly', () => {
    const frameUrl = new URL('plate/layout.frame.json', guideUrl);
    const frame = read(frameUrl);
    const report = read(new URL('checks.json', frameUrl));
    assert.equal(report.guide, hash(guideUrl));
    assert.equal(report.layout, hash(new URL('layout.3mf', frameUrl)));
    assert.equal(report.layout, frame.layout_sha256);
    assert.equal(report.physical_fit_verified, false);
    // The keyboard is a separate print choice for an existing Wand. — GPT-6.3 Astra
    assert.deepEqual(frame.names, guide.print_components.keyboard);
    assert.deepEqual(Object.keys(frame.parts), frame.names);
    for (const name of frame.names) {
      const part = frame.parts[name];
      assert.equal(part.source_sha256, hash(new URL(part.source, frameUrl)));
      for (const pass of [report.primary, report.reopened]) {
        assert.equal(pass.native.return_code, 0);
        assert.ok(pass.footprint[name].contact_mm2 > 0);
        assert.deepEqual(pass.footprint[name].floating, []);
        assert.ok(pass.sections[name].least_previous_layer_overlap.area_mm2 > 0);
      }
    }
  });

  test('the guide shows both complete poses and the checked motion clears the reference keys', () => {
    const model = read(new URL('geometry' + number + '.json', guideUrl));
    const checks = read(new URL('plate/checks.json', guideUrl));
    const {stills, actors, steps} = guide.modules.keyboard;
    assert.equal(model.guide, hash(guideUrl));
    assert.equal(model.physical_fit_verified, false);
    assert.deepEqual(model.wand_hits, {});
    assert.ok(model.cap_clearance_mm > 0 && model.lead_clearance_mm > 0);
    assert.ok(model.lowest_part_while_typing_mm > model.caps_top_mm);
    assert.ok(model.viewer.wand_parts > 1 && model.viewer.poses > 1);
    assert.equal(checks.assembly.slide_samples, steps[0].samples.length);
    assert.equal(checks.assembly.lift_samples, steps.at(-1).samples.length);
    assert.ok(checks.assembly.peak_slide_overlap_mm3.case < .05);
    assert.equal(checks.assembly.peak_slide_overlap_mm3.keys, 0);
    assert.deepEqual(guide.print_components.keyboard, Object.keys(model.parts));
    for (const {file} of Object.values(actors)) {
      if (file) assert.equal(guide.sources.meshes_sha256[file], hash(new URL(file, guideUrl)), file);
    }
    const view = ([step, sample]) => steps[step].samples[sample];
    const park = view(stills.park), aim = view(stills.aim);
    // Stock mesh +Y runs from the controls to the tail. Parking must be level along
    // the keyboard's X axis, with the retaining hook over the opposite end.
    const side = number === 143 ? 1 : -1;
    assert.deepEqual([park.rod[1], park.rod[5], park.rod[9]], [-side, 0, 0]);
    const hook = guide.modules.keyboard.annotations.find(a => a.title === 'Hook holds the tail');
    assert.ok(side * hook.point[0] < 0);
    assert.ok(side * aim.rod[5] < 0 && Math.abs(aim.rod[1]) < 1);
    assert.ok(side * (park.keys_carrier[3] - park.ball[3]) > 0);
    assert.ok(side * (park.rod[3] - park.ball[3]) > 0);
    if (number === 143) {
      assert.ok(side * (park.plug_end[3] - park.ball[3]) < 0);
      assert.notDeepEqual(park.plug_end, aim.plug_end);
    }
    for (const id of ['case', 'mount', 'caps_near']) assert.deepEqual(park[id], aim[id]);
    for (const id of ['ball', 'rod', 'keys_carrier', 'xiao_board']) assert.notDeepEqual(park[id], aim[id]);
  });

  if (number !== 143) test('the two keys face the user and the XIAO points away during aiming', () => {
    const {steps, stills} = guide.modules.keyboard;
    const [turn, end] = stills.aim;
    // The case leans on the lap. Measure along its front-to-back axis,
    // independent of camera position or the upward tilt of the Wand.
    const depth = (pose, id) => [0, 4, 8].reduce((sum, i) =>
      sum + (pose[id][i + 3] - pose.ball[i + 3]) * pose.case[i + 1], 0);
    const away = pose => {
      for (const id of ['keys_carrier', 'keys_keycap_0', 'keys_keycap_2']) assert.ok(depth(pose, id) < 0, id);
      for (const id of ['xiao_holder', 'xiao_board']) assert.ok(depth(pose, id) > 0, id);
    };
    const poses = steps[turn].samples;
    const parked = poses[0];
    const aim = poses[end];
    assert.ok(Math.abs(depth(parked, 'xiao_board')) < .01);
    assert.ok(depth(aim, 'keys_carrier') < -100 && depth(aim, 'xiao_board') > 90);
    // Allow the small movement needed to get out from under the hook.
    const clear = poses.findIndex(pose => depth(pose, 'xiao_board') > 50);
    assert.ok(clear >= 0 && clear < end);
    for (const pose of poses.slice(clear)) away(pose);
    for (const pose of steps[turn + 1].samples) away(pose);
    for (const pose of poses) {
      const shift = Math.hypot(...[3, 7, 11].map(i => pose.ball[i] - parked.ball[i]));
      assert.ok(shift <= (number === 144 ? 2.01 : .01), 'keep the ball captured while clearing the rest');
      // R145's hook opens the way the XIAO swings, so it never has to go back
      // towards the user or over the top first. — Claude Opus 5.6
      if (number === 145) assert.ok(depth(pose, 'xiao_board') > -.01, 'leave the rest in the pointing direction');
    }
    assert.deepEqual(aim.morphs.mount, parked.morphs.mount);
    for (const i of [3, 7, 11]) assert.equal(aim.ball[i], parked.ball[i]);
  });

  if (number !== 143) test('the joint separates the keys from the XIAO, leaving the rest and both ends bare', () => {
    const {actors, steps, stills, annotations} = guide.modules.keyboard;
    const [step, sample] = stills.park;
    const park = steps[step].samples[sample];
    const hook = annotations.find(a => a.title === 'Hook holds the tail').point[0];
    assert.ok(park.keys_carrier[3] < park.ball[3] && park.ball[3] < hook);
    assert.ok(hook < park.cable_clip[3] && park.cable_clip[3] < park.xiao_holder[3]);
    const {holder, clip, xiao} = read(new URL('geometry' + number + '.json', guideUrl)).axial_extents_from_ball_mm;
    assert.ok(holder[1] < 0 && clip[0] > hook && clip[1] < xiao[0]);
    const bare = ['grip_sleeve', 'plug_end'];
    for (const id of bare) assert.ok(!(id in actors));
    // Project onto the moving rod. A whole-Wand rotation could pass a rigidity
    // check even with every module on the wrong side of the ball.
    const along = (pose, id, origin) => [0, 4, 8].reduce((sum, i) =>
      sum + (pose[id][i + 3] - pose[origin][i + 3]) * pose.rod[i + 1], 0);
    const fit = steps.find(s => s.title === 'Fit the Wand');
    for (const frame of fit.samples) {
      assert.ok(along(frame, 'cable_clip', 'ball') > 20);
      assert.ok(along(frame, 'xiao_holder', 'cable_clip') > 30);
    }
    for (const {samples} of steps.slice(steps.indexOf(fit) + 1)) {
      for (const frame of samples) {
        for (const id of bare) assert.ok(!(id in frame));
        for (const id of ['keys_carrier', 'keys_keycap_0', 'keys_keycap_2', 'cable_clip', 'xiao_holder', 'xiao_board']) {
          const distance = along(frame, id, 'ball');
          assert.ok(id.startsWith('keys_') ? distance < 0 : distance > hook, id);
          assert.ok(Math.abs(distance - along(park, id, 'ball')) < .01, id);
        }
      }
    }
  });

  // The mount prints as a kit of its own, checked on the exact file. The longer
  // leads may need extending on the existing Wand. — Claude Opus 5.6
  if (number === 145) test('the print kit holds the clip and ball, and the guide warns about the longer leads', () => {
    const kitUrl = new URL('plate/kit.json', guideUrl);
    const kit = read(kitUrl);
    assert.equal(kit.guide, hash(guideUrl));
    assert.equal(kit.scope, 'keyboard');
    assert.deepEqual(kit.requested, guide.print_components.keyboard);
    const [plate] = kit.plates;
    assert.equal(plate.sha256, hash(new URL(plate.file, kitUrl)));
    const geometry = read(new URL('geometry145.json', guideUrl));
    const lead = geometry.extra_lead_mm;
    assert.equal(geometry.fork_sweep.configurations, 42);
    assert.ok(geometry.fork_sweep.minimum_gap_mm > .2);
    assert.equal(plate.gcode, read(new URL('checks.json', kitUrl)).primary.gcode);
    const fit = guide.modules.keyboard.steps.find(s => s.title === 'Fit the Wand');
    assert.ok(lead > 0 && fit.caption.includes(lead + ' mm'));
  });

  test('both published illustrations were rendered from the current assembly', () => {
    const receipt = read(new URL('illustrations.json', guideUrl));
    assert.equal(receipt.guide, hash(guideUrl));
    for (const tag of Object.keys(guide.modules.keyboard.stills)) {
      const image = new URL('../../docs/extensions/' + (number === 143 ? '' : version.id + '/') + tag + '.webp', import.meta.url);
      assert.equal(receipt.images[tag], hash(image));
    }
  });
});
