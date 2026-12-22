import { building } from './wings.js'
import { furnish } from './places.js'
import { defaults, prepare, settings } from './layouts.js'
import { caveObjective, sculptCave } from './cave.js'
import { planVillageGeography, resolveVillageGeography, VILLAGE_GEOGRAPHY, VILLAGE_GEOGRAPHY_NAMES } from './village.js'
import { encounterReservedCells, planEncounters, refreshEncounterPlans } from './objectives.js'
export { planVillageGeography, resolveVillageGeography, VILLAGE_GEOGRAPHY, VILLAGE_GEOGRAPHY_NAMES }

export const programs = {
  Cottage: ['Hearth','Pantry','Bedchamber','Loft'],
  Inn: ['Common room','Kitchen','Taproom','Larder','Guest room','Guest room','Washroom','Suite'],
  Smithy: ['Forge','Quench room','Stockroom','Counter','Apprentice bunk','Master’s room'],
  Shrine: ['Sanctuary','Vestry','Offering hall','Library','Reliquary','Meditation room'],
  Guardhouse: ['Watch room','Armory','Holding cell','Mess','Bunks','Officers’ quarters'],
  Apothecary: ['Dispensary','Stillroom','Herb store','Clinic','Study','Drying room'],
  Guildhall: ['Reception','Council room','Vault','Records','Dining room','Archive','Meeting room','Study'],
  Tower: ['Entry hall','Laboratory','Library','Gallery','Observatory','Study']
}
const kinds=Object.keys(programs)
const functions=['Dormitory','Treasury','Jail','Headquarters','Food storage','Hall','Kitchen','Bedchamber','Vault','Guard post','Library','Sanctuary','Laboratory','Prison','Crypt']
export const materials={
  walls:['Masonry','Oak frame','Basalt','Sandstone','Ice'],
  floor:['Flagstone','Oak boards','Slate','Sand','Marble'],
  ceiling:['Barrel vault','Exposed beams','Rock canopy','Flat plaster','Open sky'],
}
const finishes=Object.entries(materials).map(([key,list])=>[key[0].toUpperCase()+key.slice(1),'finish.'+key,['Automatic',...list]])
export const options={
  ...settings,
  Cave:[...settings.Dungeon,['Flooding %','flooding',0,65]],
  Village:[...settings.Village,['Geography','village.geography',[...VILLAGE_GEOGRAPHY_NAMES]]],
  Dwelling:[['Building use','params.type',kinds],['Floors','params.levels',2,3],['Entrance','dwelling.entryEdge',['North','South']],['Room pairs per floor','params.pairs',1,3]],
  Room:[['Purpose','params.purpose',functions],['Width','params.width',5,18],['Depth','params.depth',5,18],['Exit side','params.exit',['North','East','South']]],
}
export const finishControls=finishes
export function initialize(raw,name){
  const data=defaults(structuredClone(raw))
  if(name==='Room')data.params={purpose:0,width:10,depth:8,exit:1}
  if(name==='Dwelling')data.params={type:1,levels:2,pairs:2}
  if(name==='Cave')data.flooding=20
  if(name==='Village')data.village={...(data.village??{}),geography:0}
  if(data.city)data.city.district=1
  data.finish={walls:0,floor:0,ceiling:0}
  return data
}
function mix(seed,id){
  let x=(seed ^ Math.imul(id+1,0x9e3779b1))>>>0
  x=Math.imul(x^(x>>>16),0x7feb352d)
  x=Math.imul(x^(x>>>15),0x846ca68b)
  return (x^(x>>>16))>>>0
}
export function requestFor(input,name){
  const {finish, ...raw}=structuredClone(input)
  const {params,...base}=raw
  if(name==='Dwelling')return building(base,raw.seed,kinds[params.type],params.levels,params.pairs,base.dwelling.entryEdge)
  if(name==='Room'){
    const {width,depth:height}=params
    return {...base,width:width+4,height:height+4,rooms:[{id:1,role:1,width,height,position:{a:2,b:2}}],
      blocked:[],connections:[],entrance:{room:1,cell:{a:2,b:2+Math.floor(height/2)}}}
  }
  if(name==='Cave')raw.profile=2
  const prepared=prepare(raw)
  return prepared
}
function style(choice,type){
  const def=type==='Cave'?[2,2,2]:['Cottage','Inn','Apothecary'].includes(type)?[1,1,1]:type==='Smithy'?[0,2,1]:type==='Shrine'?[3,4,0]:[0,0,0]
  return Object.fromEntries(Object.entries(materials).map(([key,list],i)=>[key,list[choice[key]?choice[key]-1:def[i]]]))
}
export function sitesFor(layout,seed,template){
  const items=layout.village?.plots || layout.city?.blocks || []
  return items.map(item=>{
    const {id,footprint,door,approach,frontage}=item
    const local=item.interiorSeed??mix(seed,layout.city.district*1000+id)
    const choices=layout.city?kinds:item.kind===2?['Smithy','Apothecary']:['Inn','Cottage','Shrine','Guardhouse','Guildhall']
    const type=choices[local%choices.length]
    const levels=type==='Tower'?3:2
    const edge=(approach??frontage).b<footprint.origin.b?0:1
    return {id:(layout.city?'district-'+layout.city.district+'-':'')+'building-'+id,number:id,type,footprint,door,returnCell:approach??frontage,
      exteriorFacing:item.facing,interiorEdge:edge,
      request:building(template,local,type,levels,0,edge)}
  })
}
function roomExit(r,side){
  const a=r.position.a,b=r.position.b
  return side===1?{a:a+r.width-1,b:b+Math.floor(r.height/2)}:
    {a:a+Math.floor(r.width/2),b:side===0?b:b+r.height-1}
}
export function describe(layout,request,type,form,id='origin'){
  const planLayout=type==='Cave'?sculptCave(layout,request.seed):layout
  const floors=[planLayout,...(planLayout.dwelling?.upperFloors??[])]
  const finish=style(form.finish,type)
  const stairs=planLayout.dwelling?.stairs??[]
  const caveObjectiveMeta=type==='Cave'?caveObjective(request.seed,planLayout.rooms.find(r=>r.role===2)?.id??0):null
  let index=0
  const levels=floors.map((f,i)=>{
    const doors=[]
    const rooms=f.rooms.filter(r=>r.id!==4294967295).map(r=>{
      let purpose=programs[type]?.[index]??(programs[type]?'Storage':functions[mix(request.seed,r.id)%functions.length])
      if(type==='Cave'){
        purpose=r.role===2&&caveObjectiveMeta
          ? caveObjectiveMeta.purpose
          : r.role===1
            ? 'Entrance'
            : ['Grotto','Fossil bed','Crystal pocket','Dripstone gallery','Bat roost'][mix(request.seed,r.id)%5]
      }
      if(type==='Room')purpose=functions[form.params.purpose]
      else if(type!=='Cave'&&!programs[type]&&r.role===1)purpose='Entrance'
      else if(type!=='Cave'&&!programs[type]&&r.role===2)purpose='Objective'
      index++
      const objective=r.role===2&&type==='Cave'&&caveObjectiveMeta
        ? {objective:caveObjectiveMeta.key,objectiveName:caveObjectiveMeta.title,objectiveCombat:caveObjectiveMeta.combat}
        : {}
      return {...r,purpose,...objective}
    })
    for(const path of f.connections){
      const leaves=path.path.filter(p=>f.cells[p.b*layout.width+p.a]===3)
      doors.push({id:path.id,from:path.from===4294967295?'hall':path.from,to:path.to,doors:leaves,path:path.path})
    }
    const entry=i===0?planLayout.entrance.cell:stairs.find(s=>s.upperFloor===i).landing
    const exits=[]
    if(i===0)exits.push({kind:id==='origin'?'entry':'street',cell:entry})
    if(type==='Room')exits.push({kind:'exit',cell:roomExit(rooms[0],form.params.exit)})
    if(planLayout.city?.district===0)exits.push({kind:'gate',cell:planLayout.city.gate.overview})
    for(const stair of stairs){
      if([stair.lowerFloor,stair.upperFloor].includes(i))
        exits.push({kind:'stairs',cell:stair.landing,toFloor:i===stair.lowerFloor?stair.upperFloor:stair.lowerFloor})
    }
    const level=furnish(planLayout,{floor:i,entry,rooms,doors,exits},request.seed,type)
    level.scope=id+'/floor-'+i
    if(i===0&&type==='Cave'&&caveObjectiveMeta){
      const fer=f.rooms.find(r=>r.role===2)
      if(fer){
        const cell={a:fer.position.a+Math.floor(fer.width/2),b:fer.position.b+Math.floor(fer.height/2)}
        level.finalEncounter={roomId:fer.id,cell,objective:caveObjectiveMeta.key,label:caveObjectiveMeta.purpose,combat:caveObjectiveMeta.combat,returnCell:{...planLayout.entrance.cell}}
      }
    }
    for(const item of [...level.placements,...level.secrets])item.id=level.scope+'/'+item.id
    refreshEncounterPlans(level)
    return level
  })
  return {id,type,request,finish,levels}
}
export const useFor=(name,form)=>name==='Dwelling'?kinds[form.params.type]:name

// Encounter drafts use a separate random stream. Reserve shortest access routes
// before selecting any occupied or hazardous square.
export function stage(layout,level,seed,options={}){
  const {count=0,traps=0,creature='',scene=0,roomId,target:targetMode,objective:objectiveRequest,fer}=options
  const {width:w,height:h}=layout
  const cells=level.floor?layout.dwelling.upperFloors[level.floor-1].cells:layout.cells
  const key=p=>p.b*w+p.a
  const point=i=>({a:i%w,b:Math.floor(i/w)})
  const neighbors=i=>[i%w?i-1:-1,i%w<w-1?i+1:-1,i-w,i+w].filter(j=>j>=0&&j<w*h)
  const encounterPlans=planEncounters(level.placements,level.rooms,{scope:level.scope,finalEncounter:level.finalEncounter,entry:level.entry})
  const ferRoom=level.finalEncounter
    ? level.rooms.find(r=>r.id===level.finalEncounter.roomId)
    : level.rooms.find(r=>r.role===2&&r.objective)
  const ferPlan=encounterPlans.find(plan=>plan.objective!=='jail'&&ferRoom&&plan.roomId===ferRoom.id)??null
  const explicitFer=targetMode==='fer'||targetMode==='objective'||fer===true||Boolean(objectiveRequest)
  const targetsFer=Boolean(ferRoom&&(
    explicitFer||
    (level.finalEncounter&&roomId!==undefined&&roomId===level.finalEncounter.roomId)||
    (roomId!==undefined&&roomId===ferRoom.id)
  ))
  if(targetsFer&&ferPlan&&!ferPlan.combat&&level.finalEncounter?.combat!==true){
    return {
      title:ferPlan.title,
      stakes:'A lingering presence guards the way onward.',
      trigger:`Enter the ${ferPlan.title}.`,
      alternative:'Study each tell and choose every step in the room.',
      end:`Complete: ${ferPlan.completion.label}. Retreat remains free.`,
      seed,
      spawns:[],
      traps:[],
      requested:{count,traps,...(roomId===undefined?{}:{roomId})},
      shortfall:0,
      objective:ferPlan.objective,
      combat:false,
      nodes:ferPlan.nodes,
      encounter:ferPlan,
      retreat:ferPlan.retreat,
    }
  }
  const closed=new Set(level.secrets.map(s=>key(s.cell)))
  const reserved=new Set()
  const sockets=new Set()
  for(const p of level.placements){
    if(p.blocking||p.category==='trap')closed.add(key(p.cell))
    if(p.category==='creature')sockets.add(key(p.cell))
    reserved.add(key(p.cell))
  }
  const reservedInfo=encounterReservedCells(level)
  const reserveKey=cell=>{
    const [a,b]=cell.split(',').map(Number)
    if(!Number.isInteger(a)||!Number.isInteger(b))return -1
    return b*w+a
  }
  for(const entry of reservedInfo.entry){const index=reserveKey(entry);if(index>=0)reserved.add(index)}
  for(const cell of reservedInfo.retreat){const index=reserveKey(cell);if(index>=0)reserved.add(index)}
  for(const cell of reservedInfo.fer){const index=reserveKey(cell);if(index>=0)reserved.add(index)}
  for(const cell of reservedInfo.objective){const index=reserveKey(cell);if(index>=0)reserved.add(index)}
  for(const cell of reservedInfo.jail){
    const index=reserveKey(cell)
    if(index>=0&&index!==key(level.entry)){
      closed.add(index)
      reserved.add(index)
    }
  }
  for(const p of level.placements){
    if(p.kind==='cell-gate'||p.kind==='bars'||p.kind==='bed')closed.add(key(p.cell))
  }
  const effectiveRoomId=roomId??(explicitFer&&ferRoom?ferRoom.id:undefined)
  const targetRoom=level.rooms.find(r=>r.id===effectiveRoomId)
  const inside=i=>effectiveRoomId===undefined || !!targetRoom && (i%w>=targetRoom.position.a && i%w<targetRoom.position.a+targetRoom.width &&
    Math.floor(i/w)>=targetRoom.position.b && Math.floor(i/w)<targetRoom.position.b+targetRoom.height)
  const start=key(level.entry)
  const prev=new Map([[start,-1]]),dist=new Map([[start,0]]),queue=[start]
  for(const i of queue){
    for(const next of neighbors(i)){
      if(closed.has(next)||prev.has(next)||![1,2,3,6,7,9].includes(cells[next]))continue
      prev.set(next,i)
      dist.set(next,dist.get(i)+1)
      queue.push(next)
    }
  }
  const safe=new Set()
  function protect(i){
    while(prev.has(i)&&!safe.has(i)){safe.add(i);i=prev.get(i)}
  }
  for(const e of level.exits){
    protect(key(e.cell))
    for(const adjacent of neighbors(key(e.cell)))if(prev.has(adjacent))protect(adjacent)
  }
  for(const i of queue)if(cells[i]===3||cells[i]===6)protect(i)
  for(const room of level.rooms){
    const center=key({a:room.position.a+Math.floor(room.width/2),b:room.position.b+Math.floor(room.height/2)})
    if(prev.has(center))protect(center)
  }
  for(const p of layout.realm?.sites??[])protect(key(p.cell))
  for(const p of layout.city?.district===0?layout.city.districts:[])protect(key(p.marker))
  for(const p of layout.village?.plots??[])protect(key(p.approach))
  for(const p of layout.city?.blocks??[])protect(key(p.frontage))
  for(const p of layout.village?.terminals??[])protect(key(p))
  if(level.finalEncounter){
    const pad=key(level.finalEncounter.cell)
    if(prev.has(pad))protect(pad)
    const back=key(level.finalEncounter.returnCell)
    if(prev.has(back))protect(back)
  }
  for(const cell of reservedInfo.retreat){
    const [a,b]=cell.split(',').map(Number)
    const index=b*w+a
    if(prev.has(index))protect(index)
  }
  for(const plan of encounterPlans){
    for(const node of plan.nodes){
      const index=key(node.cell)
      if(prev.has(index))protect(index)
      else for(const adjacent of neighbors(index))if(prev.has(adjacent)&&!closed.has(adjacent))protect(adjacent)
    }
  }
  const candidates=queue.filter(i=>inside(i)&&!reserved.has(i)&&dist.get(i)>=4 && [1,9].includes(cells[i]) && !safe.has(i) &&
    neighbors(i).every(j=>![3,6].includes(cells[j])))
  candidates.sort((a,b)=>Number(sockets.has(b))-Number(sockets.has(a))||mix(seed,a)-mix(seed,b))
  const chosen=new Set()
  const origin=candidates[0]
  const adjacent=i=>Math.abs(i%w-origin%w)+Math.abs(Math.floor(i/w)-Math.floor(origin/w))
  const group=origin===undefined?[]:candidates.filter(i=>adjacent(i)<=5)
  const spawns=group.slice(0,count).map((i,j)=>{
    chosen.add(i)
    return {id:level.scope+'/spawn-'+(j+1),anchorId:'',cell:point(i),creatureSlug:creature,count:1,flags:2048,brain:'',type:'',facing:0}
  })
  const hazards=[]
  for(const i of candidates){
    if(hazards.length>=traps)break
    if(sockets.has(i)||chosen.has(i)||neighbors(i).some(j=>chosen.has(j)))continue
    const clue=neighbors(i).find(j=>prev.has(j)&&!reserved.has(j)&&!chosen.has(j)&&dist.get(j)<dist.get(i))
    if(clue===undefined)continue
    chosen.add(i); chosen.add(clue)
    const outside=cells[i]===9
    hazards.push({id:level.scope+'/trap-'+(hazards.length+1),cell:point(i),clueCell:point(clue),
      clue:outside?'Bent stems and a taut cord':'Scratches around a raised tile',
      trigger:outside?'Snare line pulled':'Weight on the plate',
      effect:outside?'A net holds the traveller':'A bell alerts the watch',
      counter:outside?'Cut the cord or walk around it':'Wedge the plate or step around it'})
  }
  const plans=[
    ['Ambush','The lookouts want the route closed.','Cross their sight line','Negotiate passage or slip away','They retreat when isolated.'],
    ['Rescue','A captive has the key to the next crossing.','Approach the guards','Distract them or offer an exchange','Free the captive and reach the entry.'],
    ['Parley','Rivals want a guarantee of safe passage.','Signal from a distance','Trade information or agree a truce','They leave once an agreement is struck.']
  ]
  const [title,stakes,trigger,alternative,end]=plans[scene]
  return {title,stakes,trigger,alternative,end,seed,spawns,traps:hazards,
    requested:{count,traps,roomId},shortfall:count-spawns.length+traps-hazards.length}
}
