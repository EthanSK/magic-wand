// Run node --test tests/observatory-tide-viaduct.test.mjs from the component.
// Exercise the tour's real casts and inspect the geometry and light sent to
// the renderer, including quick taps that arrive in one frame. — GPT-6.3 Astra
import assert from 'node:assert/strict';
import test from 'node:test';
import * as T from '../../docs/lib/three-0.185.1/three.module.min.js';
import {createRoom} from '../hardware/xiao-wand-dashboard/zone-tour.mjs';
import {zones} from '../hardware/xiao-wand-dashboard/zones.mjs';

async function visit(t, index, zonePlay, hz = 30) {
  const zone = zones[index], room = createRoom(zone, (await zone.load()).create, {zonePlay});
  t.after(() => room.dispose());
  const aspect = 1.875, half = Math.max(1.86, 3.78 / aspect);
  const camera = new T.PerspectiveCamera(2 * Math.atan(half / 8) * 180 / Math.PI, aspect, 0.12, 60);
  let time = 0, cast = null;
  function frame(x = 0.5, y = 0.5, held = false) {
    if (held && !cast) cast = {x, y, held: held !== 'tap', age: 0};
    else if (cast) Object.assign(cast, {x, y, held, age: cast.age + 1 / hz});
    const u = 2 * x - 1, v = 2 * y - 1;
    camera.position.set(0.23 * u, 0.14 * v, 8);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld();
    const {target} = room.update(time, u, v, cast, half, camera);
    assert(Number.isFinite(target.lengthSq()));
    if (!cast?.held) cast = null;
    time += 1 / hz;
    return target;
  }
  function wait(seconds, ...args) {
    for (let i = 0; i < Math.round(seconds * hz); i++) frame(...args);
  }
  return {room, frame, wait, camera};
}

const position = (mesh, slot) => new T.Vector3().setFromMatrixPosition(
  new T.Matrix4().fromArray(mesh.instanceMatrix.array, slot * 16));

test('Tide Moon directs skippers between taps, returns the pod home, leaves the eclipse alone', async t => {
  for (const enabled of [false, true]) {
    const {room, frame, wait} = await visit(t, 4, enabled);
    const world = room.scene.children[0];
    const u = world.children[0].material.uniforms;
    const pod = world.children.find(m => m.material?.vertexShader?.includes('float vBig')).geometry;
    const {iA, iB} = pod.attributes;
    frame(0.23, 0.30, 'tap');
    assert.equal(u.uCall.value.w, enabled ? 1 : 0);
    const start = u.uNest.value.clone();
    frame(0.23, 0.30, 'tap');
    assert.equal(pod.instanceCount, 6);
    wait(0.6);
    frame(0.53, 0.17, true);
    frame(0.53, 0.17);
    assert.equal(pod.instanceCount, enabled ? 7 : 6);
    if (enabled) {
      assert(Math.abs(iA.getX(6) - start.x) < 1e-5);
      assert(Math.abs(iA.getX(6) + iB.getX(6) * iB.getW(6) - u.uCall.value.x) < 1e-5);
    }
    wait(0.6);
    frame(0.75, 0.34, 'tap');
    assert.equal(u.uCall.value.w, enabled ? 3 : 0);
    wait(0.6);
    frame(0.23, 0.30, 'tap');
    assert.equal(u.uCall.value.w, enabled ? 1 : 0);
    assert.equal(iA.getW(5), -99);
    if (enabled) {
      assert.equal(pod.instanceCount, 9);
      assert(Math.abs(iA.getX(8) + iB.getX(8) * iB.getW(8) - start.x) < 1e-5);
      assert.equal(u.uCall.value.y, start.y);
    }
    wait(7.2);
    assert.equal(pod.instanceCount, 6);
    assert.equal(u.uCall.value.w, 0);
    frame(0.45, 0.23, true);
    wait(1, 0.7, 0.24, true);
    frame();
    assert.equal(u.uCall.value.w, 0);
  }
});

test('homecoming vents through fresh and broken ice but leaves the frozen border intact', async t => {
  for (const [x, y, opens] of [[0.2, 0.395, true], [0.27, 0.34, true], [0.23, 0.3, false]]) {
    const {room, frame, wait} = await visit(t, 4, true);
    const u = room.scene.children[0].children[0].material.uniforms;
    for (const [px, py] of [[x, y], [0.53, 0.17], [0.75, 0.34], [x, y]]) {
      frame(px, py, 'tap');
      wait(0.6, px, py);
    }
    wait(1, x, y);
    const jets = u.uVents.value.filter((_, i) => i % 4 === 3);
    assert.equal(jets.some(strength => strength > 1.35), opens);
  }
});

test('The Living Dark keeps the initial silence, then the fish trace and reverse a closed drawing', async t => {
  for (const hz of [20, 60]) {
    const {room, frame, wait} = await visit(t, 5, true, hz);
    const fish = room.scene.getObjectByName('Lantern fish'), guide = room.scene.getObjectByName('Lamp scales');
    const shine = () => fish.geometry.attributes.aState.getW(0);
    for (let i = 0; i <= hz * 2; i++) {
      const angle = i / hz * Math.PI;
      frame(0.5 + 0.21 * Math.cos(angle), 0.5 + 0.26 * Math.sin(angle), true);
    }
    assert(guide.visible);
    assert.equal(guide.material.color.getHex(), 0xffcc62);
    wait(1, 0.71, 0.5);
    assert(!guide.visible);
    assert.equal(shine(), 0);
    wait(1.95, 0.71, 0.5);
    assert(shine() > 0.3);
    for (let i = 0; i < fish.count; i++) {
      const p = position(fish, i);
      const radius = Math.hypot(p.x / 1.59, p.y / 1.05) * 8 / (8 - p.z);
      assert(Math.abs(1 - radius) < 0.16);
    }
    const before = position(fish, 0);
    frame(0.71, 0.5, 'tap');
    wait(1.2, 0.71, 0.5);
    const after = position(fish, 0);
    assert(after.x * before.y - after.y * before.x > 0.3);
    wait(5);
    assert.equal(shine(), 0);
    wait(1.25, 0.5, 0.5, true);
    wait(3);
    assert.equal(shine(), 0);
  }
});

test('a long open lamp stroke leaves a lit line, the old setting keeps free swimming', async t => {
  for (const enabled of [false, true]) {
    const {room, frame, wait} = await visit(t, 5, enabled);
    const guide = room.scene.getObjectByName('Lamp scales');
    const fish = room.scene.children.find(n => n.isInstancedMesh && n.count === 34);
    for (let i = 0; i <= 180; i++) frame(0.18 + 0.64 * (i % 60) / 59, 0.5, true);
    if (enabled) assert(guide.visible && guide.count <= fish.count);
    else assert(!guide);
    wait(3);
    const state = fish.geometry.attributes.aState;
    for (let i = 0; i < fish.count; i++) {
      assert.equal(state.getW(i) > 0, enabled);
      if (enabled) assert(Math.abs(position(fish, i).y) < 0.25);
    }
    assert(fish.instanceMatrix.array.every(Number.isFinite));
  }
});

test('Viaduct lanterns detach, can be caught over a ruin, and return without retaining the beam', async t => {
  const original = await visit(t, 6, false);
  assert(!original.room.scene.getObjectByName('Viaduct lanterns'));
  const {room, frame, wait, camera} = await visit(t, 6, true);
  const lanterns = room.scene.getObjectByName('Viaduct lanterns');
  const state = lanterns.geometry.attributes.aOwn, light = lanterns.material.uniforms.uLantern.value;
  wait(0.7);
  assert.equal(state.getX(1), 0);
  const start = position(lanterns, 7);
  frame(0.77, 0.49, 'tap');
  wait(1);
  const flying = position(lanterns, 7);
  assert(flying.y > start.y && flying.z > start.z + 0.5);
  const projected = flying.project(camera);
  frame(0.5 + projected.x / 2, 0.5 + projected.y / 2, true);
  wait(0.65, 0.60, 0.66, true);
  assert.equal(light.w, 1);
  assert(position(lanterns, 7).distanceTo(new T.Vector3(light.x, light.y, light.z)) < 1e-5);
  wait(6);
  assert.equal(light.w, 0);
  assert(position(lanterns, 7).distanceTo(start) < 1e-5);
  assert.equal(state.getW(7), 0);
});

test('lighting a rebuilt tier launches its lanterns in the order touched', async t => {
  const {room, frame, wait} = await visit(t, 6, true);
  const lanterns = room.scene.getObjectByName('Viaduct lanterns');
  const state = lanterns.geometry.attributes.aOwn;
  for (let i = 0; i < 19 * 30; i++) {
    const time = i / 30;
    frame(0.46 + 0.232 * Math.sin(time * 1.37), 0.35 + 0.29 * Math.sin(time * 0.75), true);
  }
  frame();
  assert(lanterns.material.uniforms.uCrest.value > 0.98);
  const lightRow = xs => {
    for (const x of xs) frame(x, 0.49, 'tap');
  };
  lightRow([0.30, 0.47, 0.62]);
  wait(8);
  for (const i of [3, 4, 5]) assert(state.getX(i) > 0.95 && state.getW(i) === 0);
  lightRow([0.62, 0.30]);
  wait(0.75);
  assert.equal(state.getW(5), 0);
  lightRow([0.47]);
  wait(0.78);
  assert(state.getW(5) > state.getW(3) && state.getW(3) > state.getW(4));
  wait(1);
  assert(position(lanterns, 5).y > position(lanterns, 3).y);
  assert(position(lanterns, 3).y > position(lanterns, 4).y);
});
