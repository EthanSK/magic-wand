// Exercise the three new games through the actual tour and inspect the meshes, water
// and crops they send to the GPU. Run node --test tests/observatory-country-builders.test.mjs
// from the Wand component. — GPT-6.3 Astra
import assert from 'node:assert/strict';
import test from 'node:test';
import * as T from '../../docs/lib/three-0.185.1/three.module.min.js';
import {createRoom} from '../hardware/xiao-wand-dashboard/zone-tour.mjs';
import {zones} from '../hardware/xiao-wand-dashboard/zones.mjs';

async function visit(t, title, zonePlay, hz = 30, aspect = 2.4) {
  const zone = zones.find(entry => entry.title === title);
  const room = createRoom(zone, (await zone.load()).create, {zonePlay});
  t.after(() => room.dispose());
  const half = Math.max(1.86, 3.78 / aspect);
  const camera = new T.PerspectiveCamera(2 * Math.atan(half / 8) * 180 / Math.PI, aspect, 0.12, 60);
  camera.position.z = 8;
  camera.updateMatrixWorld();
  let now = 0;
  function frame(x = 0.5, y = 0.5, cast = null) {
    const {target} = room.update(now, x * 2 - 1, y * 2 - 1, cast, half, camera);
    assert(Number.isFinite(target.lengthSq()));
    now += 1 / hz;
  }
  const tap = (x, y) => frame(x, y, {held: false, age: 0, x, y});
  const wait = seconds => {
    for (let i = 0; i < Math.round(seconds * hz); i++) frame();
  };
  function drag(x, y, end, seconds = 1) {
    const cast = {held: true, x, y, age: 0};
    const count = Math.round(hz * seconds);
    for (let i = 0; i <= count; i++) {
      cast.x = x + (end - x) * i / count;
      cast.age = i / hz;
      frame(cast.x, y, cast);
    }
    return () => { cast.held = false; frame(end, y, cast); };
  }
  function uniforms(key) {
    let found;
    room.scene.traverse(node => {
      if (node.material?.uniforms?.[key]) found = node.material.uniforms;
    });
    assert(found, key);
    return found;
  }
  frame();
  return {scene: room.scene, camera, half, wait, tap, drag, uniforms};
}

test('three different village taps close a real flight path and bring the crops to harvest', async t => {
  for (const enabled of [false, true]) {
    const {scene, tap, wait, uniforms, drag} = await visit(t, 'Inside-Out Country', enabled);
    const relay = scene.getObjectByName('Village lantern relay');
    const fields = uniforms('uSeason');
    const harvested = () => fields.uSeason.value.image.data.filter((v, i) => i % 4 === 1 && v >= 197 && v <= 207).length;
    tap(0.25, 0.3);
    assert(fields.uBell.value.z > 0.9);
    tap(0.25, 0.3);
    if (enabled) assert(!relay.children[0].visible);
    else assert(!relay);
    tap(0.7, 0.3);
    wait(1.6);
    const thread = relay?.children[0];
    if (enabled) {
      assert(thread.visible);
      assert(thread.geometry.drawRange.count < thread.geometry.attributes.position.count);
    }
    tap(0.6, 0.9);
    wait(5.8);
    if (enabled) {
      const path = thread.geometry.attributes.position;
      assert.equal(thread.geometry.drawRange.count, path.count);
      assert.deepEqual(path.array.slice(0, 3), path.array.slice(-3));
      assert(harvested() > 15);
      wait(1);
      assert(!thread.visible);
      tap(0.6, 0.9);
      tap(0.25, 0.3);
      wait(0.4);
      assert(thread.visible && thread.geometry.drawRange.count < path.count / 3);
    } else assert(harvested() < 10);
    const before = fields.uNight.value.slice();
    drag(0.4, 0.22, 0.74)();
    assert.notDeepEqual(fields.uNight.value, before);
  }
});

test('a missed skip or the same bell twice cannot raise the gate, and the tide can be called again', async t => {
  const {scene, tap, wait, uniforms, drag} = await visit(t, 'The Held Sea', true, 24);
  const {uGate, uTongue, uCol} = uniforms('uGate');
  const bells = scene.getObjectByName('Tide bells');
  const lit = () => bells.children.slice(0, 3).filter(b => b.visible && b.children[0].material.opacity > 0.8).length;
  tap(0.03, 0.5);
  wait(1.2);
  assert.equal(lit(), 0);
  for (const x of [0.32, 0.32, 0.68]) { tap(x, 0.5); wait(0.35); }
  wait(1.1);
  assert.equal(lit(), 2);
  assert.equal(uGate.value.z, 0);
  tap(0.5, 0.5);
  wait(1.15);
  assert.equal(lit(), 3);
  wait(7.6);
  assert(uGate.value.z > 0.9);
  wait(2.7);
  assert(uTongue.value.z > 2);
  wait(6);
  assert.equal(lit(), 0);
  tap(0.5, 0.5);
  wait(1.3);
  assert.equal(lit(), 1);
  const release = drag(0.5, 0.5, 0.5, 3);
  assert(uCol.value[15].x < -3);
  release();
  wait(4);
  assert(uCol.value[15].x > 0);
});

test('with new play off, taps still launch swells and a held pull exposes the sea bed', async t => {
  const {scene, tap, wait, uniforms, drag} = await visit(t, 'The Held Sea', false, 20);
  const {uSwell, uGate, uCol} = uniforms('uSwell');
  assert(!scene.getObjectByName('Tide bells'));
  for (const x of [0.32, 0.5, 0.68]) { tap(x, 0.5); wait(0.35); }
  assert(uSwell.value.some(s => s.z > 0.1));
  wait(8);
  assert.equal(uGate.value.z, 0);
  const release = drag(0.5, 0.5, 0.5, 3);
  assert(uCol.value[15].x < -3);
  release();
});

test('a bell still takes a stone at low tide during the opening automatic pull', async t => {
  const {scene, wait, tap, uniforms} = await visit(t, 'The Held Sea', true, 30);
  const fleet = scene.getObjectByName('Tide bells');
  const bell = fleet.children[0];
  wait(4);
  assert(bell.visible && uniforms('uCol').uCol.value[15].x < 0);
  tap(0.32, 0.5);
  assert(fleet.children[3].visible);
  wait(2);
  assert(bell.children[0].material.opacity > 0.8);
});

test('build a working cable car, call it back with a tap and take down its anchor', async t => {
  for (const [hz, aspect, enabled] of [[20, 2.4, false], [24, 2.4, true], [48, 3.8, true]]) {
    const {scene, tap, drag, wait, camera, half, uniforms} = await visit(t, 'The Builders', enabled, hz, aspect);
    const span = scene.getObjectByName('Builders cableway');
    const left = 0.5 - 2.23 / (2 * half * aspect), right = 0.5 + 1.79 / (2 * half * aspect);
    const release = drag(left, 0.3, right);
    if (!enabled) {
      release();
      assert(!span);
      assert(uniforms('uHand').uHand.value.w > 0.6);
      continue;
    }
    const car = span.getObjectByName('Cable car');
    assert(span.visible && !car.visible);
    release();
    assert(car.visible);
    wait(1.1);
    const x = car.position.x;
    assert(x > -1 && x < 0);
    const point = car.position.clone();
    point.y -= 0.19;
    point.project(camera);
    tap(point.x / 2 + 0.5, point.y / 2 + 0.5);
    wait(0.6);
    assert(car.position.x < x - 0.5);
    wait(4.2);
    assert(car.position.x > 1.4);
    const end = new T.Vector3().fromBufferAttribute(span.children[0].geometry.attributes.position, 0).project(camera);
    tap(end.x / 2 + 0.5, end.y / 2 + 0.5);
    wait(0.1);
    assert(!span.visible);
  }
});
