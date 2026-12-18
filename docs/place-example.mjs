// Run with node docs/place-example.mjs from the repository root.
import {readFileSync} from 'node:fs'
import {initializeBgs} from './bgs/index.js'
import {initialize,requestFor,describe} from './adventure.js'
import {position} from './places.js'

const read=path=>readFileSync(new URL(path,import.meta.url))
const engine=await initializeBgs(read('./bgs/kernel.wasm'))
if(!engine.ok)throw Error(engine.error.message)
const form=initialize(JSON.parse(read('./fixtures/dungeon-v1.json')),'Dungeon')
form.seed=0
const request=requestFor(form,'Dungeon')
const result=engine.kernel.generate(request)
if(!result.ok)throw Error(result.error.message)
const [level]=describe(result.layout,request,'Dungeon',form).levels

// The caller owns its roster and can request fewer actors on a cramped floor.
const occupied=[]
function claim(category,purpose,count){
  const selection=position(level,{category,purpose,count,seed:27,occupied})
  occupied.push(...selection.placements.map(p=>p.cell))
  return selection
}
const guards=claim('creature','Treasury',2)
const treasure=claim('item','Treasury',1)
console.log(JSON.stringify({
  scope:level.scope,
  roster:guards.placements.map(p=>({anchorId:p.id,cell:p.cell,role:'vault sentry'})),
  reserve:guards.shortfall,
  loot:treasure.placements.map(p=>({anchorId:p.id,cell:p.cell,kind:p.kind}))
},null,2))
