import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {initializeBgs} from './docs/bgs/index.js'
import {building} from './docs/wings.js'
import {programs} from './docs/adventure.js'
const {kernel}=await initializeBgs(readFileSync('docs/bgs/kernel.wasm'))
const template=JSON.parse(readFileSync('docs/fixtures/dwelling-v1.json'))
for(const type of Object.keys(programs)){
  test(type+' wings meet the hall on both entrance edges',()=>{
    for(const seed of [0,1,73,1562736246,4294967295])
    for(const levels of [2,3])
    for(const pairs of [0,1,2,3])
    for(const edge of [0,1]){
      const request=building(template,seed,type,levels,pairs,edge)
      const result=kernel.generate(request)
      assert.equal(result.ok,1,JSON.stringify({type,seed,levels,pairs,edge,error:result.error}))
      const {layout}=result
      const footprint=request.dwelling.footprint
      assert.equal(layout.entrance.cell.b,footprint.origin.b+(edge?footprint.height-1:0))
      assert.equal(layout.dwelling.stairs.length,levels-1)
      for(const [i,floor] of [layout,...layout.dwelling.upperFloors].entries()){
        assert.equal(floor.connections.length,request.dwelling.floors[i].rooms.length)
        if(pairs)assert.equal(floor.connections.length,pairs*2)
      }
    }
  })
}
