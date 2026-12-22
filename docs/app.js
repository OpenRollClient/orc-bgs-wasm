import { BgsWorkerClient } from './bgs/worker.js'
import { render, showEncounter, focusRoom, focusPoint, setObjectiveMarkers } from './map.js'
import { initialize, options, finishControls, requestFor, sitesFor, describe, stage, useFor, planVillageGeography, resolveVillageGeography } from './adventure.js'
import { planEncounters, initialEncounterState, applyEncounterAction } from './objectives.js'
import { sculptCave } from './cave.js'

const $ = id => document.getElementById(id)
const client = new BgsWorkerClient(()=>new Worker(new URL('./worker.js',import.meta.url),{type:'module'}))
const form=$('controls')
const controls = {
  ...options,
  Realm:[['Sites','realm.siteCount',3,6],['Water level','realm.waterLevel',0,55],['Region A','realm.regionA',-32,32],['Region B','realm.regionB',-32,32],['Alternate route','realm.alternateRoutes',['Off','On']]],
  City:[['View','city.district',['Overview','District 1','District 2']],['Gate row','city.gateRow',5,17],['Arterials','city.arterialCount',1,3],['District blocks','city.blockCount',2,8]],
}
const EXAMPLES={
  jail:{profile:'Room',seed:0,fields:{purpose:2,width:10,depth:10,exit:1}},
  puzzle:{profile:'Cave',seed:173},
  rescue:{profile:'Cave',seed:21},
  treasure:{profile:'Cave',seed:108},
  special:{profile:'Cave',seed:83},
  trap:{profile:'Cave',seed:3},
}
const requestedExample=new URLSearchParams(location.search).get('example')
let pendingExample=requestedExample&&Object.hasOwn(EXAMPLES,requestedExample)?EXAMPLES[requestedExample]:null
let preset, template, edition=0, adventure, current, floor=0, currentLevel
let activePlan=null, selectedNode=null, feedback=null, inspectedRoomId=''
const urls=new Map()
const terrainByLocation=new Map()
if(matchMedia('(max-width:820px)').matches)$('options').open=false
function status(text,error=false){
  $('status').classList.toggle('error',error)
  $('status').textContent=text
}
function property(object,path){
  const parts=path.split('.'),key=parts.pop()
  return [parts.reduce((o,p)=>o[p],object),key]
}
function fields(container,definitions){
  container.replaceChildren()
  for(const [text,path,min,max] of definitions){
    const label=document.createElement('label')
    label.textContent=text
    const choices=Array.isArray(min)
    const input=document.createElement(choices?'select':'input')
    const [target,key]=property(preset,path)
    if(choices)min.forEach((title,i)=>input.add(new Option(title,i)))
    else Object.assign(input,{type:'number',min,max,step:1,required:true,title:min+' to '+max})
    input.dataset.path=path
    input.value=target[key]??0
    label.append(input)
    container.append(label)
  }
}
async function fixture(name){
  const response=await fetch('./fixtures/'+name+'-v1.json')
  if(!response.ok)throw Error('Missing preset')
  return response.json()
}
async function reset(){
  const id=++edition
  client.cancel()
  const name=$('profile').value
  const example=pendingExample?.profile===name?pendingExample:null
  if(example)pendingExample=null
  preset=null
  $('fields').replaceChildren()
  $('generate').disabled=$('random').disabled=true
  status('Loading '+name+'…')
  try{
    const [raw,home]=await Promise.all([fixture(['Cave','Room'].includes(name)?'dungeon':name.toLowerCase()),fixture('dwelling')])
    if(id!==edition)return
    template=home
    preset=initialize(raw,name)
    if(example){
      preset.seed=example.seed
      for(const [key,value] of Object.entries(example.fields??{}))preset.params[key]=value
    }
    $('seed').value=preset.seed
    $('work').value=preset.workLimit
    fields($('fields'),controls[name])
    fields($('finishes'),finishControls)
    $('random').disabled=false
    await generate()
  }catch{
    if(id===edition)status('Could not load the preset. Press Reset to retry.',true)
  }
}
async function solve(request){
  const result=await client.generate(request)
  if(!result.ok)throw Error(result.error.message)
  return result.layout
}
async function generate(){
  if(!preset||!form.reportValidity())return
  const id=++edition
  const data=structuredClone(preset)
  const name=$('profile').value
  data.seed=$('seed').valueAsNumber
  data.workLimit=$('work').valueAsNumber
  for(const input of form.querySelectorAll('[data-path]')){
    const [target,key]=property(data,input.dataset.path)
    target[key]=Number(input.value)
  }
  $('generate').disabled=true
  status('Generating…')
  const timer=setTimeout(()=>{if(id===edition)client.cancel()},15000)
  try{
    const request=requestFor(data,name)
    let root=await solve(request)
    if(id!==edition)return
    root=sculptCave(root,request.seed)
    terrainByLocation.clear()
    if(name==='Village'){
      const geography=resolveVillageGeography(request.seed,data.village?.geography??0)
      const plan=planVillageGeography({width:root.width,height:root.height,seed:request.seed,geography,
        riverWidth:data.village.riverWidth,bridgeBudget:data.village.bridgeBudget})
      terrainByLocation.set('origin',{geography,name:plan.name,label:plan.name[0].toUpperCase()+plan.name.slice(1),
        focal:plan.focal,water:plan.water.length,blocked:plan.blocked.length})
    }
    const locations=[describe(root,request,useFor(name,data),data)]
    const buildings=sitesFor(root,request.seed,template)
    const layouts=[root],links=[]
    for(const site of buildings){
      const interior=await solve(site.request)
      if(id!==edition)return
      layouts.push(interior)
      locations.push(describe(interior,site.request,site.type,data,site.id))
      const {request:_,...anchor}=site
      links.push({...anchor,from:'origin',to:site.id,arrival:interior.entrance.cell})
    }
    adventure={layouts,plan:{format:'bgs-adventure-1',solver:'0.1.0',profile:name,locations,links,encounters:[],objectiveStates:{}}}
    $('place').replaceChildren(new Option(name==='City'&&request.city.district?'District '+request.city.district:name,'origin'))
    for(const site of buildings)$('place').add(new Option(site.number+' · '+site.type,site.id))
    $('places').hidden=buildings.length===0
    visit('origin')
    const total=locations.reduce((n,l)=>n+l.levels.reduce((sum,f)=>sum+f.rooms.length,0),0)
    status(buildings.length?buildings.length+' buildings · '+total+' interior rooms':root.cells.length.toLocaleString()+' cells · Generated locally')
  }catch(error){
    if(id!==edition)return
    const hint=name==='Village'&&data.village.bridgeBudget<data.village.riverWidth?'Increase the bridge budget or narrow the river.':
      data.workLimit<preset.workLimit?'Restore the work limit to '+preset.workLimit+'.':'Try another seed or reset the preset.'
    status(error.message+' '+hint+(adventure?' Previous board retained.':''),true)
  }finally{
    clearTimeout(timer)
    if(id===edition)$('generate').disabled=false
  }
}
function download(id,data,file){
  const text=JSON.stringify(data,null,2)
  if(urls.has(id))URL.revokeObjectURL(urls.get(id))
  const url=URL.createObjectURL(new Blob([text],{type:'application/json'}))
  urls.set(id,url)
  $(id).href=url
  $(id).download=file
  return text
}
function visit(id,index=0){
  const {plan,layouts}=adventure
  current=plan.locations.find(l=>l.id===id)
  const layout=layouts[plan.locations.indexOf(current)]
  floor=index
  const level=current.levels[index]
  currentLevel=level
  activePlan=null
  selectedNode=null
  feedback=null
  inspectedRoomId=''
  const link=plan.links.find(l=>l.to===id)
  const name=link?link.number+' · '+link.type:current.type
  const terrain=terrainByLocation.get(id)
  $('place').value=id
  $('back').hidden=!link
  $('floor').hidden=current.levels.length<2
  $('floor').replaceChildren(...current.levels.map(l=>new Option('Floor '+(l.floor+1),l.floor)))
  $('floor').selectedIndex=index
  const stairs=level.exits.filter(e=>e.kind==='stairs')
  for(const key of ['room','target']){
    $(key).replaceChildren(new Option('Whole floor',''),...level.rooms.map(r=>new Option(r.purpose+' · '+r.width+' × '+r.height,r.id)))
  }
  for(const key of ['roomPicker','targetWrap','gmWrap','inventory'])$(key).hidden=!level.rooms.length
  function inspect(value,focus){
    const room=level.rooms.find(r=>String(r.id)===String(value))
    inspectedRoomId=room?String(room.id):''
    $('room').value=room?room.id:''
    if(focus){focusRoom(room);$('target').value=$('room').value}
    const list=level.placements.filter(p=>!room||p.roomId===room.id)
    const gm=$('gm').checked
    const summary=$('inventory')
    summary.textContent=room?room.purpose+' · '+room.width+' × '+room.height+' · '+coord(room.position):
      level.rooms.length+' rooms · Select a room to zoom in and aim the encounter.'
    if(room){
      const counts=new Map()
      for(const p of list)if(['furniture','prop','item'].includes(p.category))counts.set(p.kind,(counts.get(p.kind)||0)+1)
      paragraph('inventory',[...counts].map(([k,n])=>n>1?n+' × '+kindName(k):kindName(k)).join(' · '))
      if(gm)for(const p of list.filter(p=>['creature','entity','item'].includes(p.category)))
        paragraph('inventory',kindName(p.category)+' · '+kindName(p.kind)+' '+coord(p.cell))
    }
    if(gm){
      for(const s of level.secrets)if(!room||[s.from,s.to].includes(room.id))
        paragraph('inventory','S · Secret door '+coord(s.cell)+' · '+s.clue)
      for(const p of list.filter(p=>p.category==='trap'))paragraph('inventory','! · '+p.kind+' '+coord(p.cell)+' · '+p.clue+' · '+p.trigger+' → '+p.effect+' · '+p.counter)
    }
    updateObjectivePanel()
  }
  $('room').onchange=()=>inspect($('room').value,true)
  render(layout,index,{level,inspect,finish:current.finish,buildings:link?[]:plan.links,enter:visit,visit:i=>visit(id,i),
    exit:level.exits.find(e=>e.kind==='exit')?.cell,stairs,outside:link?()=>visit('origin'):null,terrain})
  inspect('',false)
  $('title').textContent=name+(terrain?' · '+terrain.label:'')
  $('stats').textContent=layout.width+' × '+layout.height+' · Seed '+current.request.seed+' · '+layout.work.toLocaleString()+' work'
  $('route').textContent=link?'Street return '+coord(link.returnCell)+' · Entrance '+coord(link.arrival):
    terrain?terrain.label+(terrain.focal?' · Well at '+coord(terrain.focal):'')+' · '+terrain.water+' water cells · '+terrain.blocked+' setback cells':
    plan.links.length?'Select a numbered building to explore its rooms.':layout.profile===1&&layout.connections.length?
    'Longest link · '+Math.max(...layout.connections.map(c=>c.path.length))+' cells':''
  $('json').textContent=download('download',current.request,'request.json')
  $('caption').textContent=name+' · Seed '+current.request.seed+' · View exact request'
  $('copy').disabled=false
  $('plan').replaceChildren()
  if(level.rooms.length){
    const {walls,floor:surface,ceiling}=current.finish
    paragraph('plan',walls+' walls · '+surface+' floor · '+ceiling+' ceiling')
    for(const r of level.rooms){
      const exits=level.doors.filter(d=>d.from===r.id||d.to===r.id).map(d=>d.from===r.id?d.to:d.from)
      paragraph('plan',r.purpose+' · '+r.width+' × '+r.height+' at '+coord(r.position)+(exits.length?' · '+exits.length+' doors':''))
    }
    for(const s of stairs)paragraph('plan','Stair '+coord(s.cell)+' ↔ Floor '+(s.toFloor+1))
  }else if(plan.links.length){
    for(const l of plan.links){
      const btn=document.createElement('button')
      btn.textContent=l.number+' · '+l.type+' ↗'
      btn.onclick=()=>visit(l.id)
      $('plan').append(btn)
    }
  }else if(layout.realm){
    for(const site of layout.realm.sites)paragraph('plan','Site '+site.id+' · '+coord(site.cell)+' · Board seed '+site.seed)
  }else paragraph('plan','Select a district in Profile settings to explore individual blocks.')
  displayEncounter()
}
function coord(p){return '('+p.a+', '+p.b+')'}
function kindName(kind){
  return String(kind??'').replace(/-/g,' ').replace(/\b\w/g,c=>c.toUpperCase())
    .replace(/^Cell Gate$/,'Cell gate').replace(/^Cell-gate$/,'Cell gate')
}
function paragraph(id,text){
  const p=document.createElement('p')
  p.textContent=text
  $(id).append(p)
}
function active(e){return e.location===current.id&&e.floor===floor}
function displayEncounter(){
  const {plan}=adventure
  const item=plan.encounters.find(active)
  showEncounter(item?.draft)
  $('brief').replaceChildren()
  $('stage').disabled=false
  $('reroll').disabled=false
  $('clear').hidden=!item
  if(item){
    const {draft:d}=item
    $('target').value=d.requested.roomId??''
    $('roll').value=d.seed
    $('event').selectedIndex=item.scene
    $('count').value=d.requested.count
    $('traps').value=d.requested.traps
    $('slug').value=item.creature
    if(d.objective&&d.nodes){
      paragraph('brief',d.title+' · Non-combat objective. '+d.stakes+' '+d.trigger+' '+d.alternative+' '+d.end)
      paragraph('brief','No automatic hostiles or traps were added. Reroll changes only the staging seed: objective progress stays intact and objective cells remain reserved.')
    }else{
      paragraph('brief',d.title+' · '+d.stakes+' '+d.trigger+'. '+d.alternative+'. '+d.end)
      if(d.shortfall)paragraph('brief','Deferred '+d.shortfall+' placements to keep access clear.')
    }
    d.spawns.forEach((p,i)=>paragraph('brief',kindName(p.creatureSlug)+' '+(i+1)+' · '+coord(p.cell)))
    d.traps.forEach((p,i)=>paragraph('brief','Trap '+(i+1)+' · '+p.trigger+' '+coord(p.cell)+'. Tell: '+p.clue+' '+coord(p.clueCell)+'. Effect: '+p.effect+'. Counter: '+p.counter+'.'))
  }else paragraph('brief','Stage a GM draft on this floor. Rerolling changes placements without rebuilding the map. Non-combat objectives stay reserved and keep their progress.')
  download('bundle',plan,'adventure.json')
}
function levelPlans(){
  if(!currentLevel)return []
  if(Array.isArray(currentLevel.encounters))return currentLevel.encounters
  currentLevel.encounters=planEncounters(currentLevel)
  return currentLevel.encounters
}
function activeLevelPlan(){
  if(!currentLevel)return null
  const plans=levelPlans()
  const fer=currentLevel.finalEncounter
  const ferPlan=fer&&plans.find(p=>p.objective!=='jail'&&p.roomId===fer.roomId)
  if(ferPlan)return ferPlan
  if(inspectedRoomId){
    const found=plans.find(p=>String(p.roomId)===inspectedRoomId)
    if(found)return found
  }
  if(currentLevel.rooms.length===1){
    const found=plans.find(p=>p.roomId===currentLevel.rooms[0].id)
    if(found)return found
  }
  return null
}
function stateFor(plan){
  const states=adventure.plan.objectiveStates??=(adventure.plan.objectiveStates={})
  const state=states[plan.id]
  if(state)return state
  const fresh=initialEncounterState(plan)
  states[plan.id]=fresh
  return fresh
}
function jailPairing(plan){
  const pairing=new Map()
  const gates=plan.nodes.filter(n=>n.role==='gate')
  const keys=plan.nodes.filter(n=>n.role==='key')
  gates.forEach((gate,index)=>{
    const pair=index+1
    pairing.set(gate.id,{pair,tag:'G'+pair})
    const key=keys.find(k=>k.lockId===gate.lockId)
    if(key)pairing.set(key.id,{pair,tag:'K'+pair})
  })
  return pairing
}
function setFeedback(text,tone='info'){feedback={text,tone}}
function actionDone(plan,state,node,action){
  if(action.choices)return action.choices.some(choice=>{
    const key=node.id+'/'+action.id
    if(choice.result?.completion||choice.result?.consequence)return state.done.includes(key)
    return false
  })
  return !action.repeatable&&state.done.includes(node.id+'/'+action.id)
}
function predicateHolds(predicate,state){
  if(!predicate)return true
  if(predicate.kind==='flag')return predicate.value===undefined?Boolean(state.flags[predicate.key]):state.flags[predicate.key]===predicate.value
  if(predicate.kind==='notFlag')return !state.flags[predicate.key]
  if(predicate.kind==='consequence')return state.consequences.includes(predicate.id)
  if(predicate.kind==='notConsequence')return !state.consequences.includes(predicate.id)
  return false
}
function milestoneText(plan,state,tag,text){
  const result=applyEncounterAction(plan,state,tag.node.id,tag.action.id,tag.choice?.id)
  return result
}
function consequenceLabel(plan,state,id,pairing){
  for(const node of plan.nodes){
    for(const action of [...(node.actions??[]),...(node.actions??[]).flatMap(a=>a.choices??[])]){}
    const specs=[]
    for(const action of node.actions??[]){
      if(action.result)specs.push({spec:action.result,node,action})
      if(action.onFailure)specs.push({spec:action.onFailure,node,action})
      for(const choice of action.choices??[])if(choice.result)specs.push({spec:choice.result,node,action,choice})
    }
    for(const {spec,node,action} of specs){
      if(spec.consequence!==id)continue
      const paired=pairing?.get(node.id)
      if(plan.objective==='jail'&&paired)return (node.role==='gate'?'Gate ':'Key ')+paired.pair+(node.role==='gate'?' unlocked':' collected')
      if(plan.objective==='trap'&&spec.consequenceLabel)return spec.consequenceLabel
      if(spec.consequenceLabel)return spec.consequenceLabel
    }
  }
  return 'Recorded consequence'
}
function trapSpec(node,actionId){
  const action=node.actions.find(a=>a.id===actionId)
  return action
}
function renderObjectivePanel(plan){
  const box=$('objective')
  const state=stateFor(plan)
  const flags=state.flags??{}
  const pairing=plan.objective==='jail'?jailPairing(plan):null
  const nodes=plan.nodes
  box.hidden=false
  box.replaceChildren()

  const markers=[]
  const gateCells=[]
  for(const node of nodes){
    const info=objectiveNodeInfo(plan,node,state,pairing)
    markers.push({point:node.cell,label:info.marker,ink:info.ink,z:.95,
      action:()=>{selectObjectiveNode(plan.id,node.id)}})
    if(plan.objective==='jail'&&node.role==='gate'&&flags['open:'+node.lockId])gateCells.push(node.cell.a+','+node.cell.b)
  }
  setObjectiveMarkers(markers,gateCells)

  const head=document.createElement('div'); head.className='objHead'
  const heading=document.createElement('div')
  const eyebrow=document.createElement('small')
  eyebrow.textContent=plan.objective==='jail'?'NON-COMBAT · CELL BLOCK':'NON-COMBAT · FINAL ENCOUNTER'
  const title=document.createElement('h3')
  title.textContent=plan.objective==='jail'?'Jail · paired cell gates':plan.title
  heading.append(eyebrow,title)
  const reset=document.createElement('button'); reset.type='button'; reset.className='objReset'; reset.textContent='Reset objective'
  reset.onclick=()=>resetObjective(plan)
  head.append(heading,reset)
  box.append(head)

  const context=document.createElement('p'); context.className='objContext'
  context.textContent=plan.objective==='jail'
    ?'Inspect the paired keys and gates. Each key opens only its matching gate, and closed cells stay separate. Choose the collection and unlock order.'
    :'Resolve this objective at the final encounter room (FER), then return to the entry marker R. Non-combat objectives never add an automatic guard.'
  box.append(context)

  const progress=progressFor(plan,state,pairing)
  const bar=document.createElement('div'); bar.className='objProgress'
  const track=document.createElement('div'); track.className='objTrack'
  const fill=document.createElement('i'); fill.style.width=(progress.total?Math.round(progress.done/progress.total*100):0)+'%'
  track.append(fill)
  const label=document.createElement('span'); label.textContent='Progress '+progress.done+' / '+progress.total
  bar.append(label,track)
  box.append(bar)

  if(state.completed){
    const banner=document.createElement('div'); banner.className='objResolved'; banner.setAttribute('role','status')
    banner.textContent='Resolved · '+resolutionText(plan,state,flags)
    box.append(banner)
  }

  const fb=document.createElement('div'); fb.className='objFeedback'; fb.setAttribute('role','status'); fb.setAttribute('aria-live','polite')
  fb.dataset.tone=feedback?.tone??'info'
  fb.textContent=feedback?.text??''
  if(!feedback?.text)fb.hidden=true
  box.append(fb)

  const list=document.createElement('div'); list.className='objNodes'
  for(const node of nodes){
    const info=objectiveNodeInfo(plan,node,state,pairing)
    const card=document.createElement('section')
    card.className='objNode'+(selectedNode===node.id?' selected':'')+(info.done?' done':'')
    card.dataset.node=node.id
    card.tabIndex=0
    card.onclick=()=>selectObjectiveNode(plan.id,node.id)
    card.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();selectObjectiveNode(plan.id,node.id)}}
    const row=document.createElement('div'); row.className='objNodeHead'
    const badge=document.createElement('span'); badge.className='objBadge'; badge.style.background=info.badgeInk??info.ink; badge.textContent=info.marker
    const name=document.createElement('strong'); name.textContent=info.title
    const chip=document.createElement('span'); chip.className='objState'+(info.done?' done':''); chip.textContent=info.status
    row.append(badge,name,chip)
    card.append(row)
    const detail=document.createElement('p'); detail.className='objDetail'; detail.textContent=info.detail
    card.append(detail)
    if(info.tell){const tell=document.createElement('p');tell.className='objTell';tell.textContent=info.tell;card.append(tell)}
    const controls=document.createElement('div'); controls.className='objActions'
    renderNodeActions(plan,node,state,controls,pairing)
    card.append(controls)
    list.append(card)
  }
  box.append(list)

  if(state.consequences?.length){
    const wrap=document.createElement('div'); wrap.className='objConsequences'
    const h=document.createElement('strong'); h.textContent='Recorded consequences'
    wrap.append(h)
    const ul=document.createElement('ul')
    const seen=new Set()
    for(const id of state.consequences){
      const text=consequenceLabel(plan,state,id,pairing)
      if(seen.has(text))continue
      seen.add(text)
      const li=document.createElement('li'); li.textContent=text; ul.append(li)
    }
    wrap.append(ul); box.append(wrap)
  }
  const foot=document.createElement('p'); foot.className='objFoot'
  foot.textContent=plan.retreat?.free?'Retreat is always free. Reset replays the objective from the beginning.':'Reset replays the objective from the beginning.'
  box.append(foot)
  if(selectedNode){
    const card=[...box.querySelectorAll('.objNode')].find(el=>el.dataset.node===selectedNode)
    if(card)card.scrollIntoView({block:'nearest'})
  }
}
function objectiveNodeInfo(plan,node,state,pairing){
  const flags=state.flags??{}
  if(plan.objective==='jail'){
    const pair=pairing.get(node.id)??{pair:1,tag:node.role==='gate'?'G1':'K1'}
    if(node.role==='key'){
      const collected=Boolean(flags['key:'+node.lockId])
      return {marker:pair.tag+(collected?'✓':''),ink:collected?'#2f6b5a':'#1f5f8b',badgeInk:collected?'#2f6b5a':'#1f5f8b',
        title:'Key '+pair.pair,status:collected?'Collected':'Available',done:collected,
        detail:'Matches Gate '+pair.pair+'. Collect it before trying that gate.'}
    }
    const open=Boolean(flags['open:'+node.lockId])
    return {marker:pair.tag+(open?'✓':''),ink:open?'#1d7a5f':'#a2352c',badgeInk:open?'#1d7a5f':'#a2352c',
      title:'Gate '+pair.pair,status:open?'Open':'Closed',done:open,
      detail:open?'Open — this cell is no longer sealed.':`Closed — opens only with Key ${pair.pair}.`}
  }
  if(plan.objective==='puzzle'){
    if(node.role==='clue'){
      const read=Boolean(flags['clue-read'])
      const tell=node.actions?.find(a=>a.id==='read')?.result?.tell
      return {marker:read?'C✓':'C',ink:read?'#2f6b5a':'#995f18',title:'Runed clue',status:read?'Read':'Unread',done:read,
        detail:read?'The clue has been read.':'A worn book lies here. Read it to learn the seal answer.',
        tell:read?tell:null}
    }
    const open=Boolean(flags['seal-open'])
    const read=Boolean(flags['clue-read'])
    return {marker:open?'S✓':'S',ink:open?'#1d7a5f':'#6b3fa0',title:'Runed seal',
      status:open?'Open':read?'Ready':'Waiting',done:open,
      detail:open?`The seal parted with the ${node.rune} rune.`:read?'Choose the rune named in the clue. A wrong rune can be retried.':'The seal waits. Read the clue before choosing a rune.',
      tell:null}
  }
  if(plan.objective==='rescue'){
    if(node.role==='keeper-key'){
      const collected=Boolean(flags['key:'+node.lockId])
      return {marker:collected?'K✓':'K',ink:collected?'#2f6b5a':'#1f5f8b',title:"Keeper's key",status:collected?'Collected':'Available',done:collected,
        detail:'Matches the locked cage. Collect it before unlocking.'}
    }
    if(node.role==='cage'){
      const open=Boolean(flags['open:'+node.lockId])
      return {marker:open?'G✓':'G',ink:open?'#1d7a5f':'#a2352c',title:'Locked cage',status:open?'Open':'Closed',done:open,
        detail:open?'Unlocked — the captive can now be released.':'Locked — requires the keeper’s key.'}
    }
    const safe=Boolean(flags['safe:'+node.captive])
    const cageOpen=Boolean(flags['open:'+node.cageLockId])
    return {marker:safe?'P✓':cageOpen?'P!':'P',ink:safe?'#1d7a5f':cageOpen?'#995f18':'#6b3fa0',title:'Captive · '+node.name,
      status:safe?'Safe':cageOpen?'Ready':'Trapped',done:safe,
      detail:safe?`${node.name} reached safety.`:cageOpen?`${node.name} waits inside the open cage.`:`${node.name} remains locked inside the cage.`}
  }
  if(plan.objective==='treasure'){
    if(node.role==='cache'){
      const open=Boolean(flags['cache-open'])
      return {marker:open?'C✓':'C',ink:open?'#2f6b5a':'#995f18',title:'Relic cache',status:open?'Open':'Sealed',done:open,
        detail:open?'Open. The treasure inside is revealed.':'Sealed shut. Open it to see what it holds.'}
    }
    const open=Boolean(flags['cache-open'])
    const collected=Boolean(flags['relic-collected'])
    return {marker:collected?'R✓':'R',ink:collected?'#1d7a5f':open?'#995f18':'#6b687f',title:open?node.name:'Relic inside the cache',
      status:collected?'Recovered':open?'Ready':'Hidden',done:collected,
      detail:collected?`The ${node.name} has been recovered once.`:open?`Collect the ${node.name} once.`:'Still hidden inside the sealed cache.'}
  }
  if(plan.objective==='special'){
    const heard=Boolean(flags['offer-heard'])
    const accepted=Boolean(flags['sanctum-accepted'])
    const refused=Boolean(flags['sanctum-refused'])
    const done=accepted||refused
    return {marker:done?'O✓':heard?'O!':'O',ink:done?'#2f6b5a':heard?'#995f18':'#6b3fa0',title:'Whispering Sanctum',
      status:done?'Resolved':heard?'Offer heard':'Quiet',done,
      detail:done?(accepted?'You accepted the offer. The whisper is spent.':'You refused the offer. The whisper is silent.'):heard?(node.offer??'The offer hangs in the air.'):'Something waits to speak. Listen before choosing.',
      tell:!heard?'Listen before deciding; the offer is made once.':null}
  }
  if(plan.objective==='trap'){
    const inspected=Boolean(flags['snare-inspected'])
    const disarmed=Boolean(flags['snare-disarmed'])
    const triggered=Boolean(flags['snare-triggered'])
    return {marker:disarmed?'!✓':'!',ink:disarmed?'#1d7a5f':triggered?'#a2352c':'#995f18',title:'Snare',
      status:disarmed?'Disarmed':triggered?'Triggered':'Armed',done:disarmed,
      detail:disarmed?'Disarmed. The path is safe.':inspected?`Crossing would ${node.triggerText?.toLowerCase?.()??'trigger the snare'} — ${node.effectText?.toLowerCase?.()??'danger'}.`:'A taut line crosses the path. Its tell has not been inspected.',
      tell:inspected?`Tell: ${node.tell}. Counter: inspect the tell and disarm before crossing.`:null}
  }
  return {marker:'?',ink:'#1f5f8b',title:node.label??'Interaction',status:'',done:false,detail:''}
}
function renderNodeActions(plan,node,state,controls,pairing){
  const flags=state.flags??{}
  function button(text,action,{disabled=false,hint='',choiceId}={}){
    const b=document.createElement('button'); b.type='button'; b.textContent=text; b.disabled=disabled
    if(hint)b.title=hint
    if(disabled)b.setAttribute('aria-disabled','true')
    b.onclick=e=>{e.stopPropagation();performObjectiveAction(plan,node,action,choiceId)}
    controls.append(b)
    if(disabled&&hint){const s=document.createElement('small');s.className='objHint';s.textContent=hint;controls.append(s)}
  }
  const action=id=>node.actions.find(a=>a.id===id)
  if(plan.objective==='jail'){
    const pair=pairing.get(node.id)??{pair:1,tag:node.role==='gate'?'G1':'K1'}
    if(node.role==='key'){
      const a=action('collect'),collected=Boolean(flags['key:'+node.lockId])
      button(collected?'Key collected':`Collect Key ${pair.pair}`,a,{disabled:collected||actionDone(plan,state,node,a)})
    }else{
      const a=action('unlock'),open=Boolean(flags['open:'+node.lockId]),hasKey=Boolean(flags['key:'+node.lockId])
      button(open?'Gate open':`Unlock Gate ${pair.pair} with Key ${pair.pair}`,a,
        {disabled:open||!hasKey||actionDone(plan,state,node,a),hint:!hasKey?`Collect Key ${pair.pair} first.`:''})
    }
    return
  }
  if(plan.objective==='puzzle'){
    if(node.role==='clue'){
      const a=action('read'),read=Boolean(flags['clue-read'])
      button(read?'Clue read':'Read the runed clue',a,{disabled:read||actionDone(plan,state,node,a)})
    }else{
      const open=Boolean(flags['seal-open'])
      if(open)return
      if(!flags['clue-read']){const s=document.createElement('small');s.className='objHint';s.textContent='Read the clue first. No rune is guessed for you.';controls.append(s);return}
      const a=action('choose')
      for(const choice of a.choices??[]){
        const b=document.createElement('button'); b.type='button'; b.className='objChoice'; b.textContent=choice.label
        b.disabled=actionDone(plan,state,node,a)
        b.onclick=e=>{e.stopPropagation();performObjectiveAction(plan,node,a,choice.id)}
        controls.append(b)
      }
    }
    return
  }
  if(plan.objective==='rescue'){
    if(node.role==='keeper-key'){
      const a=action('collect'),collected=Boolean(flags['key:'+node.lockId])
      button(collected?"Keeper's key collected":"Collect the keeper's key",a,{disabled:collected||actionDone(plan,state,node,a)})
    }else if(node.role==='cage'){
      const a=action('unlock'),open=Boolean(flags['open:'+node.lockId]),hasKey=Boolean(flags['key:'+node.lockId])
      button(open?'Cage unlocked':'Unlock the cage',a,{disabled:open||!hasKey||actionDone(plan,state,node,a),hint:!hasKey?"Collect the keeper's key first.":''})
    }else{
      const a=action('release'),safe=Boolean(flags['safe:'+node.captive]),cageOpen=Boolean(flags['open:'+node.cageLockId])
      button(safe?`${node.name} is safe`:`Release ${node.name} to safety`,a,{disabled:safe||!cageOpen||actionDone(plan,state,node,a),hint:!cageOpen?'Unlock the cage first.':''})
    }
    return
  }
  if(plan.objective==='treasure'){
    if(node.role==='cache'){
      const a=action('open'),open=Boolean(flags['cache-open'])
      button(open?'Cache open':'Open the relic cache',a,{disabled:open||actionDone(plan,state,node,a)})
    }else{
      const a=action('collect'),open=Boolean(flags['cache-open']),collected=Boolean(flags['relic-collected'])
      button(collected?'Relic recovered':`Collect the ${node.name}`,a,{disabled:collected||!open||actionDone(plan,state,node,a),hint:!open?'Open the relic cache first.':''})
    }
    return
  }
  if(plan.objective==='special'){
    const heard=Boolean(flags['offer-heard']),accepted=Boolean(flags['sanctum-accepted']),refused=Boolean(flags['sanctum-refused'])
    if(!heard){button('Hear the offer',action('hear'),{disabled:actionDone(plan,state,node,action('hear'))});return}
    if(accepted||refused)return
    button('Accept the offer',action('accept'))
    button('Refuse the offer',action('refuse'))
    return
  }
  if(plan.objective==='trap'){
    const inspected=Boolean(flags['snare-inspected']),disarmed=Boolean(flags['snare-disarmed']),triggered=Boolean(flags['snare-triggered'])
    if(disarmed)return
    if(!inspected)button('Inspect the snare',action('inspect'))
    else button('Inspect the snare again',action('inspect'),{disabled:actionDone(plan,state,node,action('inspect'))})
    button('Disarm the snare',action('disarm'),{disabled:actionDone(plan,state,node,action('disarm')),hint:!inspected?'Inspect the tell first; trying early can trigger the snare.':''})
    button('Cross without disarming',action('interact'),{disabled:triggered||actionDone(plan,state,node,action('interact')),hint:!inspected?'Unsafe without checking the tell.':''})
  }
}
function progressFor(plan,state,pairing){
  const flags=state.flags??{}
  if(plan.objective==='jail'){
    const total=plan.nodes.filter(n=>n.role==='key'||n.role==='gate').length
    const done=plan.nodes.filter(n=>n.role==='key'?flags['key:'+n.lockId]:n.role==='gate'?flags['open:'+n.lockId]:false).length
    return {done,total}
  }
  if(plan.objective==='puzzle')return {done:[flags['clue-read'],flags['seal-open']].filter(Boolean).length,total:2}
  if(plan.objective==='rescue'){
    const key=plan.nodes.find(n=>n.role==='keeper-key'),cage=plan.nodes.find(n=>n.role==='cage'),cap=plan.nodes.find(n=>n.role==='captive')
    return {done:[key&&flags['key:'+key.lockId],cage&&flags['open:'+cage.lockId],cap&&flags['safe:'+cap.captive]].filter(Boolean).length,total:3}
  }
  if(plan.objective==='treasure')return {done:[flags['cache-open'],flags['relic-collected']].filter(Boolean).length,total:2}
  if(plan.objective==='special')return {done:[flags['offer-heard'],Boolean(flags['sanctum-accepted']||flags['sanctum-refused'])].filter(Boolean).length,total:2}
  if(plan.objective==='trap')return {done:[flags['snare-inspected'],flags['snare-disarmed']].filter(Boolean).length,total:2}
  return {done:0,total:1}
}
function resolutionText(plan,state,flags){
  if(plan.objective==='jail'){
    const gates=plan.nodes.filter(n=>n.role==='gate').length
    return `all ${gates} cell ${gates===1?'gate is':'gates are'} open`
  }
  if(plan.objective==='puzzle'){
    const seal=plan.nodes.find(n=>n.role==='seal')
    return `the ${seal?.rune??'correct'} rune opens the seal`
  }
  if(plan.objective==='rescue'){
    const cap=plan.nodes.find(n=>n.role==='captive')
    return `${cap?.name??'The captive'} reached safety`
  }
  if(plan.objective==='treasure'){
    const relic=plan.nodes.find(n=>n.role==='relic')
    return `${relic?.name??'The relic'} recovered once`
  }
  if(plan.objective==='special')return flags['sanctum-accepted']?'the offer was accepted':'the offer was refused'
  if(plan.objective==='trap')return 'the snare is disarmed and safe to cross'
  return plan.completion?.label??'objective complete'
}
function selectObjectiveNode(planId,nodeId){
  if(!activePlan||activePlan.id!==planId)return
  const node=activePlan.nodes.find(n=>n.id===nodeId)
  if(!node)return
  selectedNode=nodeId
  focusPoint(node.cell)
  renderObjectivePanel(activePlan)
}
function friendlyFailure(plan,node,action,result){
  if(result.code==='already-done')return 'That step has already been completed.'
  if(result.code==='choice-required')return 'Choose one of the available options.'
  if(action.id==='unlock')return node.role==='gate'&&plan.objective==='jail'?'Collect the matching cell key first.':"Collect the keeper's key first."
  if(action.id==='release')return 'Unlock the cage before releasing the captive.'
  if(action.id==='collect'&&plan.objective==='treasure')return 'Open the relic cache first.'
  if(action.id==='disarm')return 'Inspect the tell before disarming.'
  if(action.id==='choose')return 'Read the runed clue first.'
  return 'That action cannot be taken right now.'
}
function performObjectiveAction(plan,node,action,choiceId){
  const state=stateFor(plan)
  const result=applyEncounterAction(plan,state,node.id,action.id,choiceId)
  if(result.state)adventure.plan.objectiveStates[plan.id]=result.state
  selectedNode=node.id
  if(result.ok){
    const body=[result.message,result.tell&&result.tell!==result.message?result.tell:null].filter(Boolean).join(' ')
    const outcome=result.consequenceLabel&&!result.completion&&!body.includes(result.consequenceLabel)?result.consequenceLabel+'. ':''
    const text=(outcome+body).trim()
    let tone=result.completion?'done':result.warning?'warn':'ok'
    if(plan.objective==='special'&&action.id==='accept')tone='done'
    if(plan.objective==='special'&&action.id==='refuse')tone='ok'
    setFeedback(text||`${action.label} complete.`,tone)
    if(result.completed&&result.completion)setTimeout(()=>{},0)
  }else if(result.retry||result.code==='wrong-choice'||result.code==='predicate'||result.code==='choice-required'){
    const parts=[result.warning,result.message].filter(Boolean)
    const text=parts.length?[...new Set(parts)].join(' '):friendlyFailure(plan,node,action,result)
    setFeedback(text,'warn')
    if(result.completed===false&&action.id==='unlock')setFeedback(friendlyFailure(plan,node,action,result),'warn')
  }else setFeedback(friendlyFailure(plan,node,action,result),'warn')
  if(result.completed&&!result.completion&&!state.completed){/* no-op */}
  if(result.completion)feedback.tone='done'
  download('bundle',adventure.plan,'adventure.json')
  renderObjectivePanel(plan)
}
function resetObjective(plan){
  if(!adventure?.plan)return
  const states=adventure.plan.objectiveStates??=(adventure.plan.objectiveStates={})
  states[plan.id]=initialEncounterState(plan)
  selectedNode=null
  feedback={text:'Objective reset. Replay from the beginning.',tone:'info'}
  download('bundle',adventure.plan,'adventure.json')
  renderObjectivePanel(plan)
}
function updateObjectivePanel(){
  const plan=activeLevelPlan()
  if(!plan){
    activePlan=null
    selectedNode=null
    $('objective').hidden=true
    $('objective').replaceChildren()
    setObjectiveMarkers([],[])
    return
  }
  if(activePlan?.id!==plan.id){
    activePlan=plan
    selectedNode=null
    feedback=null
  }else activePlan=plan
  if(plan.objective!=='jail'&&!$('target').value&&currentLevel?.rooms.some(r=>r.id===plan.roomId))$('target').value=plan.roomId
  renderObjectivePanel(plan)
}
function stageHere(){
  if(!current)return
  for(const input of $('party').querySelectorAll('input'))if(!input.reportValidity())return
  const {plan,layouts}=adventure
  const scene=$('event').selectedIndex,creature=$('slug').value
  const draft=stage(layouts[plan.locations.indexOf(current)],current.levels[floor],$('roll').valueAsNumber,
    {roomId:$('target').value?Number($('target').value):undefined,count:$('count').valueAsNumber,traps:$('traps').valueAsNumber,creature,scene})
  plan.encounters=plan.encounters.filter(e=>!active(e))
  plan.encounters.push({location:current.id,floor,scene,creature,draft})
  displayEncounter()
}
$('stage').onclick=stageHere
$('clear').onclick=()=>{adventure.plan.encounters=adventure.plan.encounters.filter(e=>!active(e));displayEncounter()}
$('reroll').onclick=()=>{$('roll').value=crypto.getRandomValues(new Uint32Array(1))[0];stageHere()}
$('profile').onchange=()=>{pendingExample=null;reset()}
$('reset').onclick=reset
$('floor').onchange=()=>visit(current.id,$('floor').selectedIndex)
$('place').onchange=()=>visit($('place').value)
$('back').onclick=()=>visit('origin')
form.oninput=e=>{
  if(preset && e.target!==$('profile')){
    edition++
    client.cancel()
    $('generate').disabled=false
    status('Generate to apply changes. Download any staged scenes first.')
  }
}
form.onsubmit=e=>{e.preventDefault();generate()}
$('random').onclick=()=>{
  $('seed').value=crypto.getRandomValues(new Uint32Array(1))[0]
  generate()
}
for(const id of ['copy','stage','reroll'])$(id).disabled=true
$('copy').onclick=async()=>{
  try{
    await navigator.clipboard.writeText($('json').textContent)
    $('copy').textContent='Copied'
    setTimeout(()=>$('copy').textContent='Copy',1500)
  }catch{
    $('caption').parentElement.open=true
    const range=document.createRange()
    range.selectNodeContents($('json'))
    getSelection().removeAllRanges()
    range.selectNodeContents($('json'))
    getSelection().addRange(range)
    $('copy').textContent='Selected'
  }
}
if(pendingExample)$('profile').value=pendingExample.profile
reset()
