import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { initializeBgs } from './docs/bgs/index.js'
import { initialize, requestFor, describe } from './docs/adventure.js'
import { furnish, position } from './docs/places.js'

const {kernel}=await initializeBgs(readFileSync('docs/bgs/kernel.wasm'))
function generate(type,seed){
  const form=initialize(JSON.parse(readFileSync('docs/fixtures/dungeon-v1.json')),type)
  form.seed=seed
  const request=requestFor(form,type)
  const {layout}=kernel.generate(request)
  return {layout,level:furnish(layout,describe(layout,request,type,form).levels[0],seed,type)}
}

test('A defended treasury, staffed quarters and a hidden shortcut coexist without closing public routes',()=>{
  for(let seed=0;seed<64;seed++){
    const {layout,level}=generate('Dungeon',seed)
    for(const [purpose,kind] of [['Dormitory','bed'],['Jail','bars'],['Headquarters','table'],['Food storage','sack'],['Treasury','plate']]){
      const room=level.rooms.find(r=>r.purpose===purpose)
      assert.ok(level.placements.some(p=>p.roomId===room.id&&p.kind===kind),purpose+' '+seed)
    }
    const w=layout.width
    const key=p=>p.b*w+p.a
    const used=level.placements.map(p=>key(p.cell))
    assert.equal(new Set(used).size,used.length)
    assert.equal(level.secrets.length,1)
    const hidden=key(level.secrets[0].cell)
    assert.equal(layout.cells[hidden],3)
    const closed=new Set([...used,hidden])
    const visited=new Set([key(level.entry)])
    for(const i of visited)for(const j of [i-w,i+w,i-1,i+1]){
      if(!closed.has(j)&&[1,2,3].includes(layout.cells[j]))visited.add(j)
    }
    for(const room of level.rooms){
      const i=key(room.position)+Math.floor(room.width/2)+w*Math.floor(room.height/2)
      assert.ok(visited.has(i))
    }
    for(const p of level.placements.filter(p=>['creature','entity','item','trap'].includes(p.category))){
      const i=key(p.cell)
      assert.ok([i-w,i+w,i-1,i+1].some(n=>visited.has(n)))
    }
    for(const p of level.doors.flatMap(d=>d.doors))if(key(p)!==hidden)assert.ok(visited.has(key(p)))
  }
})

test('Independent generators claim typed room anchors with explicit shortfall and no double occupancy',()=>{
  const {level}=generate('Dungeon',0)
  const request={category:'creature',purpose:'Jail',count:2,seed:13}
  const result=position(level,request)
  assert.equal(result.shortfall,1)
  assert.deepEqual(position(level,request),result)
  assert.equal(position(level,{...request,occupied:[result.placements[0].cell]}).shortfall,2)
  for(const category of ['item','entity','trap','prop','furniture'])assert.equal(position(level,{category}).shortfall,0)
})

test('Natural chambers contain dry cave anchors without manufactured furniture',()=>{
  const {layout,level}=generate('Cave',23)
  assert.ok(level.placements.some(p=>p.kind==='beast'))
  for(const p of level.placements){
    assert.notEqual(p.category,'furniture')
    assert.equal(layout.cells[p.cell.b*layout.width+p.cell.a],1)
  }
})
