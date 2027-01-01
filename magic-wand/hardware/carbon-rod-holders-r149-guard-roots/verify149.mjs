// Exercise the actual viewer composition, including the whole rod and the keyboard.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {assemblyComponents,groupKeys,validateGuide} from '../carbon-rod-holders/assembly/assembly-data.mjs'
const guide=validateGuide(JSON.parse(readFileSync(new URL('./exports/assembly-guide.json',import.meta.url))))
const {modules}=groupKeys(guide.modules)
const menu=assemblyComponents(guide,true)
const detail=menu.keys.views.finger_rest
const motion=detail.steps.at(-1).samples
const key=menu.keys.views.key
assert.equal(guide.revision,'R149')
assert.equal(motion.length,66)
for(const role of ['guard_left','guard_right']){
  const path=role+'.stl'
  for(const view of [detail,key,menu.keys.views.press,modules.keys,modules.battery]){
    assert.equal(view.actors[role].file,path)
    assert.deepEqual(view.steps.at(-1).samples.at(-1)[role],view.steps.at(-1).samples.at(-1).carrier)
  }
  for(const view of [modules.whole,modules.keyboard]){
    assert.equal(view.actors['keys_'+role].file,path)
    const last=view.steps.at(-1).samples.at(-1)
    assert.ok(last['keys_'+role])
    assert.deepEqual(last['keys_'+role],last.keys_carrier)
  }
  assert.ok(key.steps.slice(0,6).every(s=>s.samples.every(f=>!f[role])))
  assert.equal(motion[0][role][11],-13)
  assert.equal(motion.at(-1)[role][11],0)
  assert.ok(motion.some(f=>f.morphs[role]===1))
  assert.equal(motion.at(-1).morphs[role],0)
}
console.log(guide.revision,menu.keys.defaultView,detail.steps.map(s=>s.title))
