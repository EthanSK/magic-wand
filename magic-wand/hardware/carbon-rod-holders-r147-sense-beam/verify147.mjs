// Check the same components the main Wand viewer constructs.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {assemblyComponents, groupKeys, validateGuide} from '../carbon-rod-holders/assembly/assembly-data.mjs'
const guide=validateGuide(JSON.parse(readFileSync(new URL('./exports/assembly-guide.json',import.meta.url))))
const {modules}=groupKeys(guide.modules)
const menu=assemblyComponents(guide,true)
const view=modules.xiao
const mount=guide.modules.whole.rodMounts.find(m=>m.id==='xiao')
const rest=view.steps.find(s=>s.title===mount.lastStep).samples.at(-1)
const full=modules.whole.steps.at(-1).samples.at(-1)
assert.equal(guide.revision,'R147')
for(const name of ['holder','keeper','board','lock_right','lock_left','top_wiring','battery_wiring']){
  const actor=view.actors[name]
  assert.equal(actor.file,modules.whole.actors['xiao_'+name].file)
  assert.equal(actor.file,modules.xiao_latch.actors[name].file)
  if(['keeper','holder'].includes(name)){
    assert.match(actor.file,/^XIAO_.*-assembly\.stl$/)
    assert.equal(actor.file,guide.modules.keyboard.actors['xiao_'+name].file)
  }
  const target=[...rest[name]]
  target[7]+=mount.placement[7]
  assert.ok(target.every((v,i)=>Math.abs(v-full['xiao_'+name][i])<1e-6))
}
for(const [i,j] of [[0,11],[1,10],[3,9],[4,8],[5,7]]){
  assert.deepEqual(view.steps[i].samples,[...view.steps[j].samples].reverse())
}
assert.ok(view.steps[1].samples.some(f=>f.keeper[8]>.17&&f.keeper[3]<-1.4))
console.log(guide.revision,Object.keys(menu),view.steps.length,view.steps[1].samples.length,mount.lastStep)
