// Replay the actual Debug header gestures through createRoom. Run with
// node --test magic-wand/tests/observatory-star-lava.test.mjs. — GPT-6.3 Astra
import assert from 'node:assert/strict';
import test from 'node:test';
import * as T from '../../docs/lib/three-0.185.1/three.module.min.js';
import {createRoom} from '../hardware/xiao-wand-dashboard/zone-tour.mjs';
import {zones} from '../hardware/xiao-wand-dashboard/zones.mjs';

test('Hungry Star turns three taps into a meal, then the same winding gesture feeds the pulsar', async t => {
  const {mesh, uniform, tap, run, world} = await visit(t, 'Hungry Star', {aspect: 5});
  const trail = mesh('Feeding constellation').geometry;
  const triangle = [[-0.98, 0.31], [0.61, 1.14], [2.19, -0.52]].map(([x, y]) => world(x, y));
  const passive = await visit(t, 'Hungry Star', {aspect: 5, zonePlay: false});
  const feed = () => {
    for (const point of triangle) tap(...point);
    assert.ok(trail.instanceCount > 100);
    run(63);
    assert.equal(trail.instanceCount, 0);
  };
  tap(...triangle[0]);
  const first = trail.instanceCount;
  assert.ok(first > 0);
  tap(...triangle[0]);
  assert.equal(trail.instanceCount, first);
  run(430);
  assert.equal(trail.instanceCount, 0);
  // The little star also sips gas while idle. Match that background growth.
  passive.tap(...triangle[0]);
  passive.tap(...triangle[0]);
  passive.run(430);
  const mass = passive.uniform('uMass');
  assert.equal(uniform('uMass'), mass);
  feed();
  assert.ok(uniform('uMass') > mass + 0.2);
  for (let i = 0; i < 3 && uniform('uMass') < 1; i++) feed();
  run(255);
  assert.ok(uniform('uLightR') > 0);
  assert.ok(uniform('uJetPower') < 0.1);
  feed();
  assert.ok(uniform('uJetPower') > 0.4);
});

test('One Drop shows a curl guide, then releases matching swimmers from either colour of flower', async t => {
  for (const spin of [1, -1]) {
    const {mesh, step, run, tap, world, scene} = await visit(t, 'One Drop', {aspect: spin > 0 ? 1 : 4.7});
    const flower = mesh('Swimmer rosettes');
    const swimmers = scene.children.find(node => node.material?.uniforms?.uKind?.value === 3 && node !== flower);
    for (let i = 0; i <= 48; i++) {
      const angle = spin * Math.PI * i / 24;
      step(...world(0.68 * Math.cos(angle), 0.68 * Math.sin(angle)), true);
      if (i === 24) assert.equal(flower.count, 3);
    }
    step(...world(0.68, 0));
    run(21);
    const pigment = flower.geometry.attributes.aTint;
    assert.ok(flower.count >= 6);
    assert.equal(pigment.getZ(1) > pigment.getX(1), spin > 0);
    const before = swimmers.count, petals = flower.count - 1;
    tap(0.5, 0.5);
    assert.equal(flower.count, 0);
    assert.equal(swimmers.count, before + petals);
  }
});

test('a straight slice still parts the water without creating a colony', async t => {
  const {step, run, mesh, uniform} = await visit(t, 'One Drop');
  for (let i = 0; i <= 7; i++) step(0.5, 0.15 + 0.70 * i / 7, true);
  step(0.5, 0.85);
  run(43);
  assert.ok(uniform('uGap') > 0);
  assert.equal(mesh('Swimmer rosettes').count, 0);
});

test('Cooling River grows flowers under dragged rain and lets a tap on the skyline spread them', async t => {
  const {step, run, tap, mesh, project} = await visit(t, 'Cooling River');
  const {aPlace, aGrow} = mesh('Rain garden').geometry.attributes;
  const grown = () => aGrow.array.filter((v, i) => i % 3 === 0 && v > 0.3).length;
  step(0.28, 0.95, true);
  for (let i = 0; i <= 17; i++) step(0.28, 0.95 - 0.51 * i / 17, true);
  run(6, 0.28, 0.44, true);
  step(0.28, 0.44);
  run(24, 0.28, 0.44);
  const before = grown();
  assert.ok(before > 10);
  const first = aGrow.array.findIndex((v, i) => i % 3 === 0 && v > 0.3) / 3;
  const tip = new T.Vector3().fromBufferAttribute(aPlace, first);
  tip.y += 0.12;
  const point = project(tip);
  tap(point.x, point.y);
  run(40);
  assert.ok(grown() > before + 4);
  run(75);
  assert.ok(aGrow.array.every((v, i) => i % 3 !== 2 || v === 0));
});

test('a cooled bridge carries the bloom to otherwise untouched rock', async t => {
  const {step, run, tap, mesh} = await visit(t, 'Cooling River', {hz: 24});
  const flowers = mesh('Rain garden');
  const {aTo, aGlass} = flowers.parent.children.find(node => node.geometry?.attributes.aGlass).geometry.attributes;
  const {aPlace, aGrow} = flowers.geometry.attributes;
  const farBloom = () => {
    for (let i = 0; i < aGrow.count; i++) {
      if (aGrow.getX(i) > 0.3 && Math.hypot(aPlace.getX(i) - aTo.getX(0), aPlace.getZ(i) - aTo.getZ(0)) < 0.25) return true;
    }
    return false;
  };
  // Raise a pier, draw the glass from it, then wait for the actual stone to cool.
  run(34, 0.391, 0.63, true);
  step(0.391, 0.63);
  for (let i = 0; i <= 18; i++) step(0.391 + 0.12 * i / 18, 0.63, true);
  run(6, 0.511, 0.63, true);
  step(0.511, 0.63);
  run(370);
  assert.ok(aGlass.getX(0) < 0.3 && aGlass.getY(0) > 0);
  for (let i = 0; i <= 11; i++) step(0.391, 0.95 - 0.32 * i / 11, true);
  run(3, 0.391, 0.63, true);
  step(0.391, 0.63);
  run(24, 0.391, 0.63);
  assert.equal(farBloom(), false);
  tap(0.427, 0.701);
  const pulse = [];
  for (let i = 0; i < 30; i++) {
    step(0.427, 0.701);
    if (aTo.getW(0) >= 0 && aTo.getW(0) <= 1) pulse.push(aTo.getW(0));
  }
  assert.ok(pulse.length > 4 && pulse[0] < 0.2 && pulse.at(-1) > 0.8);
  assert.equal(farBloom(), true);
});

test('turning off the extra interactions preserves gas, cuts and conventional rain', async t => {
  const star = await visit(t, 'Hungry Star', {zonePlay: false});
  assert.equal(star.mesh('Feeding constellation'), undefined);
  star.run(36, 0.18, 0.51, true);
  assert.ok(star.uniform('uPull').w > 0);
  const drop = await visit(t, 'One Drop', {zonePlay: false});
  assert.equal(drop.mesh('Swimmer rosettes'), undefined);
  for (let i = 0; i <= 7; i++) drop.step(0.5, 0.15 + 0.70 * i / 7, true);
  drop.step(0.5, 0.85);
  drop.run(43);
  assert.ok(drop.uniform('uGap') > 0);
  const river = await visit(t, 'Cooling River', {zonePlay: false});
  river.step(0.28, 0.95, true);
  river.run(24, 0.28, 0.44, true);
  assert.ok(river.uniform('uRain').z > 0.5);
  assert.equal(river.uniform('uRain').y, -1.4);
  assert.ok(river.mesh('Rain garden').geometry.attributes.aGrow.array.every((v, i) => i % 3 !== 2 || v === 0));
});

// Match the moving camera and held/released beam in lair.mjs, including a
// release frame before a fresh press. Inspect actual render data. — GPT-6.3 Astra
async function visit(t, title, {aspect = 1.875, hz = 30, zonePlay = true} = {}) {
  const zone = zones.find(entry => entry.title === title);
  const {create} = await zone.load();
  const room = createRoom(zone, create, {zonePlay});
  t.after(() => {
    room.scene.traverse(node => {
      if (node.instanceMatrix) assert.ok(node.instanceMatrix.array.every(Number.isFinite));
      for (const attr of Object.values(node.geometry?.attributes ?? {})) assert.ok(attr.array.every(Number.isFinite));
    });
    room.dispose();
    assert.equal(room.scene.children.length, 0);
  });
  const half = Math.max(1.86, 3.78 / aspect);
  const camera = new T.PerspectiveCamera(Math.atan(half / 8) * 360 / Math.PI, aspect, 0.12, 60);
  let time = 0, beam = null;
  function step(x = 0.5, y = 0.5, down = false) {
    const xx = 2 * x - 1, yy = 2 * y - 1;
    camera.position.set(0.23 * xx, 0.14 * yy, 8);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld();
    if (down) beam ??= {age: 0, startX: x, startY: y};
    if (beam) Object.assign(beam, {x, y, held: down});
    const {target} = room.update(time, xx, yy, beam, half, camera);
    assert.ok(Number.isFinite(target.lengthSq()));
    if (down) beam.age += 1 / hz;
    else beam = null;
    time += 1 / hz;
  }
  step();
  return {
    scene: room.scene, step,
    run(n, ...args) { for (let i = 0; i < n; i++) step(...args); },
    tap(x, y) { step(x, y, true); step(x, y); },
    mesh: name => room.scene.getObjectByName(name),
    uniform(name) {
      let value;
      room.scene.traverse(node => { value ??= node.material?.uniforms?.[name]?.value; });
      return value;
    },
    world: (x, y) => [0.5 + x / (2 * half * aspect), 0.5 + y / (2 * half)],
    project: p => p.applyAxisAngle(new T.Vector3(1, 0, 0), 0.25).project(camera).multiplyScalar(0.5).addScalar(0.5),
  };
}
