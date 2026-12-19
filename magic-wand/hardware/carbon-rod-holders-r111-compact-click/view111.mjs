// Exercise the assembly viewer's real composition, including the assembled rod.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {groupKeys, validateGuide} from '../carbon-rod-holders/assembly/assembly-data.mjs'

const guide = JSON.parse(readFileSync(process.argv[2] ?? new URL('./exports/assembly-guide.json', import.meta.url)))
const {modules, views} = groupKeys(validateGuide(guide).modules)
const last = step => step.samples.at(-1)
const finish = view => last(view.steps.at(-1))
const keys = finish(modules.keys)
const rod = finish(modules.whole)
const axle = modules.pin_hinge
const step = (view, title) => {
  const found = view.steps.find(s => s.title === title)
  assert.ok(found, title)
  return found
}
const press = step(axle, 'Press and release the touch pad')
assert.deepEqual(press.samples[0],last(press))
assert.ok(Math.min(...press.samples.map(p=>p.plunger[11])) < press.samples[0].plunger[11] - .80)
assert.ok(!('rounded_locator' in last(step(axle,'Seat the OP1 board'))))
assert.ok('board' in last(step(axle,'Fit the rounded-end post')))
assert.ok(!('rounded_locator' in last(step(axle,'Lift the OP1 board'))))
for (const tag of ['cap','post_bar','rounded_locator','connector_locator','carrier','paddle_stop','hinge_pin']) {
  const actor=views.dfr.actors[tag]
  assert.ok(actor.file)
  assert.equal(actor.file,axle.actors[tag].file)
  assert.deepEqual(keys[tag],last(press)[tag])
  assert.deepEqual(rod['keys_'+tag],keys[tag])
  assert.equal(modules.whole.actors['keys_'+tag].file,actor.file)
}
const mount = guide.modules.whole.rodMounts.find(m => m.id === 'xiao')
const xiao = last(step(modules.xiao, mount.lastStep))
assert.deepEqual(mount.placement,[1,0,0,0,0,1,0,128,0,0,1,0])
for (const tag of ['keeper','holder','lock_left','lock_right','board','top_wiring','battery_wiring']) {
  const placed = [...xiao[tag]]
  placed[7] += mount.placement[7]
  // Multiplying by the rod transform may change the sign of zero.
  assert.ok(placed.every((v,i)=>rod['xiao_'+tag][i]===v),tag)
  assert.equal(modules.whole.actors['xiao_'+tag].file, modules.xiao.actors[tag].file)
  assert.deepEqual(last(step(modules.xiao_latch,mount.lastStep))[tag],xiao[tag])
}
for (const view of [modules.xiao, modules.xiao_latch]) {
  for (const side of ['left','right']) {
    const fit = step(view,'Fit the '+side+' peg')
    const remove = step(view,'Remove the '+side+' peg')
    assert.deepEqual(remove.samples,[...fit.samples].reverse())
    assert.ok(fit.samples[0]['lock_'+side][11]>last(fit)['lock_'+side][11])
    assert.ok(step(view,'Slide the clip back').samples.every(s=>!s['lock_'+side]))
  }
}
for (const view of [modules.whole, modules.keys, modules.xiao, axle,modules.op1_clips,modules.xiao_latch]) {
  for (const frame of view.steps.flatMap(s=>s.samples)) {
    for(const [key,value] of Object.entries(frame)) {
      if(key==='morphs') continue
      assert.ok(view.actors[key],key)
      assert.ok(value.length===12 && value.every(Number.isFinite),key)
    }
  }
}
console.log(guide.revision,'assembly sequence passed',modules.whole.steps.length,'whole rod steps')
