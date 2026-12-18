import { BgsWorkerClient } from './bgs/worker.js'
import { render, showEncounter, focusRoom } from './map.js'
import { initialize, options, finishControls, requestFor, sitesFor, describe, stage, useFor } from './adventure.js'

const $ = id => document.getElementById(id)
const client = new BgsWorkerClient(()=>new Worker(new URL('./worker.js',import.meta.url),{type:'module'}))
const form=$('controls')
const controls = {
  ...options,
  Realm:[['Sites','realm.siteCount',3,6],['Water level','realm.waterLevel',0,55],['Region A','realm.regionA',-32,32],['Region B','realm.regionB',-32,32],['Alternate route','realm.alternateRoutes',['Off','On']]],
  City:[['View','city.district',['Overview','District 1','District 2']],['Gate row','city.gateRow',5,17],['Arterials','city.arterialCount',1,3],['District blocks','city.blockCount',2,8]],
}
let preset, template, edition=0, adventure, current, floor=0
const urls=new Map()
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
  preset=null
  $('fields').replaceChildren()
  $('generate').disabled=$('random').disabled=true
  status('Loading '+name+'…')
  try{
    const [raw,home]=await Promise.all([fixture(['Cave','Room'].includes(name)?'dungeon':name.toLowerCase()),fixture('dwelling')])
    if(id!==edition)return
    template=home
    preset=initialize(raw,name)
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
    const root=await solve(request)
    if(id!==edition)return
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
    adventure={layouts,plan:{format:'bgs-adventure-1',solver:'0.1.0',profile:name,locations,links,encounters:[]}}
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
  const link=plan.links.find(l=>l.to===id)
  const name=link?link.number+' · '+link.type:current.type
  $('place').value=id
  $('back').hidden=!link
  $('floor').hidden=current.levels.length<2
  $('floor').replaceChildren(...current.levels.map(l=>new Option('Floor '+(l.floor+1),l.floor)))
  $('floor').selectedIndex=index
  const stairs=level.exits.filter(e=>e.kind==='stairs')
  for(const key of ['room','target']){
    $(key).replaceChildren(new Option('Whole floor',''),...level.rooms.map(r=>new Option(r.purpose+' · '+r.width+' × '+r.height+' (#'+r.id+')',r.id)))
  }
  for(const key of ['roomPicker','targetWrap','gmWrap','inventory'])$(key).hidden=!level.rooms.length
  function inspect(value,focus){
    const room=level.rooms.find(r=>String(r.id)===String(value))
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
      paragraph('inventory',[...counts].map(([k,n])=>n>1?n+' × '+k:k).join(' · '))
      if(gm)for(const p of list.filter(p=>['creature','entity','item'].includes(p.category)))
        paragraph('inventory',p.category+' · '+p.kind+' '+coord(p.cell))
    }
    if(gm){
      for(const s of level.secrets)if(!room||[s.from,s.to].includes(room.id))
        paragraph('inventory','S · Secret door '+coord(s.cell)+' · '+s.clue)
      for(const p of list.filter(p=>p.category==='trap'))paragraph('inventory','! · '+p.kind+' '+coord(p.cell)+' · '+p.clue+' · '+p.trigger+' → '+p.effect+' · '+p.counter)
    }
  }
  $('room').onchange=()=>inspect($('room').value,true)
  render(layout,index,{level,inspect,finish:current.finish,buildings:link?[]:plan.links,enter:visit,visit:i=>visit(id,i),
    exit:level.exits.find(e=>e.kind==='exit')?.cell,stairs,outside:link?()=>visit('origin'):null})
  inspect('',false)
  $('title').textContent=name
  $('stats').textContent=layout.width+' × '+layout.height+' · Seed '+current.request.seed+' · '+layout.work.toLocaleString()+' work'
  $('route').textContent=link?'Street return '+coord(link.returnCell)+' · Entrance '+coord(link.arrival):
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
      paragraph('plan','#'+r.id+'  '+r.purpose+' · '+r.width+' × '+r.height+' at '+coord(r.position)+(exits.length?' → '+exits.join(', '):''))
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
    paragraph('brief',d.title+' · '+d.stakes+' '+d.trigger+'. '+d.alternative+'. '+d.end)
    if(d.shortfall)paragraph('brief','Deferred '+d.shortfall+' placements to keep access clear.')
    d.spawns.forEach((p,i)=>paragraph('brief','C'+(i+1)+' · '+p.creatureSlug+' '+coord(p.cell)))
    d.traps.forEach((p,i)=>paragraph('brief','T'+(i+1)+' · '+p.trigger+' '+coord(p.cell)+'. '+p.clue+' '+coord(p.clueCell)+'. '+p.effect+'. '+p.counter+'.'))
  }else paragraph('brief','Stage a GM draft on this floor. Rerolling changes placements without rebuilding the map.')
  download('bundle',plan,'adventure.json')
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
$('profile').onchange=reset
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
reset()
