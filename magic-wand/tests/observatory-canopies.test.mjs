import assert from 'node:assert/strict';
import test from 'node:test';
import * as T from '../../docs/lib/three-0.185.1/three.module.min.js';
import {createRoom} from '../hardware/xiao-wand-dashboard/zone-tour.mjs';
import {zones} from '../hardware/xiao-wand-dashboard/zones.mjs';

// Follow the moving camera in lair.mjs. Replay screen positions from the
// upper left and inspect the actual instance data sent to the renderer.
// No simulation shortcuts or input on the desktop. — GPT-6.3 Astra
async function visit(t, index, zonePlay = true, fps = 30) {
  const zone = zones[index], {create} = await zone.load();
  const room = createRoom(zone, create, {zonePlay});
  const aspect = 1.875, half = Math.max(1.86, 3.78 / aspect);
  const camera = new T.PerspectiveCamera(2 * Math.atan(half / 8) * 180 / Math.PI, aspect, .12, 60);
  const meshes = [];
  room.scene.traverse(o => { if (o.geometry) meshes.push(o); });
  t.after(() => {
    for (const mesh of meshes) {
      if (mesh.instanceMatrix) assert(mesh.instanceMatrix.array.every(Number.isFinite));
      for (const attribute of Object.values(mesh.geometry.attributes)) assert(attribute.array.every(Number.isFinite));
    }
    room.dispose();
    assert.equal(room.scene.children.length, 0);
  });
  let tick = 0, cast = null, started = 0;
  function frame(x = .5, y = .5, action) {
    const u = x * 2 - 1, v = 1 - y * 2;
    camera.position.set(.23 * u, .14 * v, 8);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld();
    if (action === 'press') { cast = {held: true}; started = tick; }
    if (cast) Object.assign(cast, {x, y: 1 - y, age: (tick - started) / fps, held: action !== 'release'});
    const contact = room.update(tick++ / fps, u, v, cast, half, camera);
    assert(Number.isFinite(contact.target.lengthSq()));
    if (action === 'release') cast = null;
  }
  function rest(seconds, x, y) {
    for (let i = 0; i < Math.round(fps * seconds); i++) frame(x, y);
  }
  function drag(x, y, endX, endY, seconds = 1) {
    const frames = Math.round(seconds * fps);
    frame(x, y, 'press');
    for (let i = 1; i < frames; i++) frame(x + (endX - x) * i / frames, y + (endY - y) * i / frames);
    frame(endX, endY, 'release');
  }
  const mesh = key => meshes.find(m => m.geometry.attributes[key]);
  const attribute = key => mesh(key).geometry.attributes[key];
  return {mesh, attribute, frame, rest, drag};
}

test('Kelp Sky carries colour on the rays, opens flowers, then carries a different colour back', async t => {
  const {mesh, attribute, frame, rest, drag} = await visit(t, 1);
  const pollen = mesh('aOpen').material.uniforms.uPollination.value;
  const {aOpen, aRoot} = mesh('aOpen').geometry.attributes;
  const open = island => aOpen.array.filter((v, i) => v > .7 && aRoot.getW(i) === island).length;
  rest(1 / 3);
  const before = open(1);
  frame(.375, .56, 'press');
  assert.equal(pollen[0], 1);
  assert.equal(pollen[4], 0);
  for (let i = 1; i < 30; i++) frame(.375 + .325 * i / 30, .56 - .08 * i / 30);
  frame(.70, .48, 'release');
  assert(attribute('aFlap').array.some((v, i) => i % 4 === 3 && v === 1));
  rest(3, .70, .48);
  assert.equal(pollen[4], 1);
  assert(open(1) > before + 20);
  drag(.73, .52, .445, .6);
  rest(4);
  assert.equal(pollen[0], 2);
  assert.equal(pollen[4], 2);
});

test('The Daylight Cave can be steered into the far chamber and switched back, with free dragging preserved', async t => {
  const {mesh, attribute, frame, rest, drag} = await visit(t, 2);
  const {uB, uWake, uTurned} = mesh('iPrism').material.uniforms;
  const tap = () => { frame(.31, .64, 'press'); frame(.31, .64, 'release'); };
  rest(1.8);
  assert(attribute('iPrism').getW(3) >= 1);
  assert.equal(uWake.value, 0);
  const landing = uB.value[2].clone();
  tap();
  rest(6);
  assert(uTurned.value.x > .99);
  assert(uB.value[2].distanceTo(landing) > 2);
  assert(uWake.value > .8);
  tap();
  rest(2.5);
  assert(uB.value[2].distanceTo(landing) < .1);
  drag(.31, .64, .75, .82);
  rest(1);
  assert(attribute('iFacet').getY(3) < .01);
  assert(uB.value[0].x > 1);
});

test('Rain Canopy rolls the berry across leaves, tips real water and regrows the fruit', async t => {
  for (const fps of [24, 60]) {
    const {mesh, attribute, rest, drag} = await visit(t, 3, true, fps);
    const {instanceMatrix} = mesh('aFruit'), water = mesh('aLeaf').material.uniforms.uLC.value;
    rest(.1);
    const before = water[4].w, below = water[5].w;
    drag(.785, .218, .552, .061, .8);
    assert(instanceMatrix.array[12] < .5 && instanceMatrix.array[13] > 1.6);
    rest(1, .55, .061);
    assert(water[4].w < before - .18);
    assert(water[5].w > below + .18);
    rest(2, .55, .061);
    assert(instanceMatrix.array[13] < 1);
    rest(4, .55, .061);
    assert(attribute('aFruit').getY(0) < .25);
    rest(5, .55, .061);
    assert.equal(attribute('aFruit').getY(0), 1);
    assert(Math.abs(instanceMatrix.array[12] - 2.12) < .05);
  }
});

test('Rain Canopy lets a player catch a dropped berry and replant it by hand', async t => {
  const {mesh, attribute, frame, rest} = await visit(t, 3);
  const position = mesh('aFruit').instanceMatrix.array;
  rest(.1);
  frame(.785, .218, 'press');
  rest(.45, .84, .4);
  frame(.84, .4, 'release');
  rest(.2, .84, .4);
  frame(.84, .433, 'press');
  rest(.4, .824, .58);
  assert(Math.abs(position[13] + .32) < .05);
  frame(.824, .58, 'release');
  rest(1, .824, .58);
  assert(attribute('aFruit').getY(0) < .5);
  const flowers = attribute('aBloom');
  assert(flowers.array.some((v, i) => i % 4 === 3 && v > .6 && mesh('aBloom').instanceMatrix.array[16 * Math.floor(i / 4) + 12] > 2));
});

test('disabling the new interactions preserves wind, the original reflection and hanging fruit', async t => {
  const sky = await visit(t, 1, false);
  sky.drag(.375, .56, .70, .48);
  sky.rest(1);
  const wind = sky.mesh('aOpen').material.uniforms;
  assert(wind.uCount.value.some(n => n > 2));
  assert(wind.uPollination.value.every(n => n === 0));
  const cave = await visit(t, 2, false);
  cave.rest(1.8);
  cave.frame(.31, .64, 'press');
  cave.frame(.31, .64, 'release');
  cave.rest(1);
  assert.equal(cave.mesh('iPrism'), undefined);
  assert.equal(cave.mesh('iFly').material.uniforms.uTurned.value.lengthSq(), 0);
  const rain = await visit(t, 3, false);
  rain.drag(.785, .218, .552, .061, .8);
  assert(rain.mesh('aFruit').instanceMatrix.array[12] > 2);
  assert.equal(rain.attribute('aFruit').getX(0), 0);
});
