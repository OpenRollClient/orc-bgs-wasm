import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {initializeBgs} from './docs/bgs/index.js'
import {initialize, requestFor, describe, sitesFor, stage, useFor} from './docs/adventure.js'

const {kernel}=await initializeBgs(readFileSync('docs/bgs/kernel.wasm'))
const fixture=name=>JSON.parse(readFileSync('docs/fixtures/'+name.toLowerCase()+'-v1.json'))
function solve(request){
  const result=kernel.generate(request)
  assert.equal(result.ok,1,JSON.stringify(result.error))
  return result.layout
}
function verify(layout,plan){
  const w=layout.width
  const index=p=>p.b*w+p.a
  for(const level of plan.levels){
    const cells=level.floor?layout.dwelling.upperFloors[level.floor-1].cells:layout.cells
    const options={scene:0,creature:'goblin',count:6,traps:3}
    const draft=stage(layout,level,0,options)
    assert.deepEqual(draft,stage(layout,level,0,options))
    const busy=new Set([...draft.spawns,...draft.traps].map(item=>index(item.cell)))
    assert.equal(busy.size+draft.shortfall,9)
    for(const i of busy)assert.ok([1,9].includes(cells[i]))
    const reached=new Set([index(level.entry)])
    for(const i of reached){
      for(const j of [i-w,i+w,i%w?i-1:i,i%w<w-1?i+1:i])
        if(!busy.has(j)&&[1,2,3,6,7,9].includes(cells[j]))reached.add(j)
    }
    for(const e of level.exits){
      assert.ok(reached.has(index(e.cell))&&!busy.has(index(e.cell)),plan.type)
      if(e.kind==='stairs')assert.ok(plan.levels[e.toFloor].exits.some(r=>r.toFloor===level.floor&&index(r.cell)===index(e.cell)))
    }
    for(const door of level.doors.flatMap(d=>d.doors))assert.ok(reached.has(index(door)))
  }
}
for(const name of ['Village','Dungeon','Cave','Dwelling','Room','City','Realm']){
  test(name+' keeps access after staging',()=>{
    const form=initialize(fixture(['Room','Cave'].includes(name)?'Dungeon':name),name)
    for(const seed of [0,1562736246,4294967295]){
      form.seed=seed
      const req=requestFor(form,name)
      const layout=solve(req)
      verify(layout,describe(layout,req,useFor(name,form),form))
      const sites=sitesFor(layout,seed,fixture('Dwelling'))
      if(name==='Village')assert.equal(sites.length,12)
      assert.equal(new Set(sites.map(s=>s.id)).size,sites.length)
      for(const site of sites){
        const child=solve(site.request)
        verify(child,describe(child,site.request,site.type,form,site.id))
      }
    }
  })
}
test('The bell under the causeway replays from the raw fixture',()=>{
  const req=fixture('Dungeon')
  req.seed=0
  const layout=solve(req)
  const [level]=describe(layout,req,'Dungeon',{finish:{}}).levels
  // The historical encounter uses bare geometry.
  level.placements=[]
  level.secrets=[]
  const draft=stage(layout,level,35,{scene:2,creature:'watcher',count:2,traps:1})
  assert.deepEqual(draft.spawns.map(s=>s.cell),[{a:46,b:41},{a:45,b:41}])
  assert.deepEqual(draft.traps[0].cell,{a:19,b:57})
  assert.deepEqual(draft.traps[0].clueCell,{a:19,b:56})
})
test('a crowded jail reports missing placements and cannot spill into a neighbor',()=>{
  const form=initialize(fixture('Dungeon'),'Dungeon')
  form.seed=0
  const req=requestFor(form,'Dungeon'), layout=solve(req)
  const [level]=describe(layout,req,'Dungeon',form).levels
  const jail=level.rooms.find(r=>r.purpose==='Jail')
  const options={roomId:jail.id,count:100,traps:5,scene:1,creature:'guard'}
  const draft=stage(layout,level,27,options)
  assert.ok(draft.shortfall>0 && draft.spawns.length>0)
  const occupied=level.placements.filter(p=>p.category!=='creature')
  for(const {cell} of [...draft.spawns,...draft.traps]){
    assert.ok(cell.a>=jail.position.a && cell.a<jail.position.a+jail.width)
    assert.ok(cell.b>=jail.position.b && cell.b<jail.position.b+jail.height)
    assert.ok(!occupied.some(p=>p.cell.a===cell.a&&p.cell.b===cell.b))
  }
  assert.equal(stage(layout,level,27,{...options,roomId:-1}).shortfall,105)
})
