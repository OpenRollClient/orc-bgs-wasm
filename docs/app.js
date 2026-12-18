import { BgsWorkerClient } from './bgs/worker.js'
import { render } from './map.js'

const $ = id => document.getElementById(id)
const client = new BgsWorkerClient(()=>new Worker(new URL('./worker.js',import.meta.url),{type:'module'}))
if(matchMedia('(max-width:820px)').matches)document.querySelector('#options').open=false
const controls = {
  Realm:[['Sites','realm.siteCount',3,6],['Water level','realm.waterLevel',0,55],['Region A','realm.regionA',-32,32],['Region B','realm.regionB',-32,32],['Alternate route','realm.alternateRoutes',['Off','On']]],
  City:[['View','city.district',['Overview','District 1','District 2']],['Gate row','city.gateRow',5,17],['Arterials','city.arterialCount',1,3],['District blocks','city.blockCount',2,8]],
  Village:[['River width','village.riverWidth',0,4],['Bridge budget','village.bridgeBudget',0,10],['Plot 1 width','village.plots.0.width',3,9],['Plot 2 width','village.plots.1.width',3,9]],
  Dwelling:[['Entrance','dwelling.entryEdge',['North','South']],['Stair row','dwelling.stairLandings.0.b',17,25],['Room 102 width','dwelling.floors.0.rooms.1.width',4,8],['Room 201 width','dwelling.floors.1.rooms.0.width',4,9]],
  Dungeon:[['Width','width',48,96],['Height','height',48,96],['Room 20 width','rooms.1.width',3,9],['Room 20 height','rooms.1.height',3,9]]
}
let preset, layout, revision=0, url
const form=$('controls')
function status(text,error=false){
  $('status').classList.toggle('error',error)
  $('status').textContent=text
}
function property(object,path){
  const parts=path.split('.'), key=parts.pop()
  return [parts.reduce((o,p)=>o[p],object),key]
}
function edit(){
  revision++
  $('generate').disabled=false
  status('Generate to apply your changes.')
}
async function reset(){
  const id=++revision
  client.cancel()
  const name=$('profile').value
  preset=null
  $('fields').replaceChildren()
  $('generate').disabled=$('random').disabled=true
  status('Loading '+name+'…')
  try{
    const response=await fetch('./fixtures/'+name.toLowerCase()+'-v1.json')
    if(!response.ok) throw Error()
    const data=await response.json()
    if(id!==revision)return
    if(data.city)data.city.district=1
    preset=data
    $('seed').value=data.seed
    $('work').value=data.workLimit
    for(const [text,path,min,max] of controls[name]){
      const label=document.createElement('label')
      label.textContent=text
      const choices=Array.isArray(min)
      const input=document.createElement(choices?'select':'input')
      const [target,key]=property(data,path)
      if(choices) min.forEach((title,i)=>input.add(new Option(title,i)))
      else {
        Object.assign(input,{type:'number',min,max,step:1,required:true})
        input.title=min+' to '+max
      }
      input.dataset.path=path
      input.value=target[key]??0
      label.append(input)
      $('fields').append(label)
    }
    $('random').disabled=false
    await generate()
  }catch{
    if(id===revision)status('Could not load the preset. Press Reset to retry.',true)
  }
}
async function generate(){
  if(!preset || !form.reportValidity())return
  const id=++revision
  const request=structuredClone(preset)
  const name=$('profile').value
  request.seed=$('seed').valueAsNumber
  request.workLimit=$('work').valueAsNumber
  for(const input of $('fields').querySelectorAll('[data-path]')){
    const [target,key]=property(request,input.dataset.path)
    target[key]=Number(input.value)
  }
  $('generate').disabled=true
  status('Generating…')
  const timer=setTimeout(()=>{if(id===revision)client.cancel()},15000)
  try{
    const result=await client.generate(request)
    if(id!==revision)return
    if(!result.ok){
      const hint=name==='Village'&&request.village.bridgeBudget<request.village.riverWidth
        ?'Increase the bridge budget or narrow the river.'
        :request.workLimit<preset.workLimit?'Restore the work limit to '+preset.workLimit+'.':'Try another seed or reset the preset.'
      status(result.error.message+' '+hint+(layout?' Previous board retained.':''),true)
      return
    }
    layout=result.layout
    $('floor').hidden=!layout.dwelling
    $('floor').selectedIndex=0
    render(layout,false)
    $('title').textContent=name+(request.city?.district?' · District '+request.city.district:'')
    $('stats').textContent=layout.width+' × '+layout.height+'  ·  Seed '+request.seed+'  ·  '+layout.work.toLocaleString()+' work'
    const json=JSON.stringify(request,null,2)
    $('json').textContent=json
    $('caption').textContent=name+' · Seed '+request.seed+' · View exact request'
    if(url)URL.revokeObjectURL(url)
    url=URL.createObjectURL(new Blob([json],{type:'application/json'}))
    $('download').href=url
    $('download').download='request.json'
    $('copy').disabled=false
    status('Generated locally · '+layout.cells.length.toLocaleString()+' cells')
  }catch{
    if(id===revision)status('Generation failed. Reset the preset and try again.',true)
  }finally{
    clearTimeout(timer)
    if(id===revision)$('generate').disabled=false
  }
}
$('profile').onchange=reset
$('reset').onclick=reset
$('floor').onchange=()=>render(layout,$('floor').selectedIndex===1)
form.oninput=e=>{if(preset && e.target!==$('profile'))edit()}
form.onsubmit=e=>{e.preventDefault();generate()}
$('random').onclick=()=>{
  $('seed').value=crypto.getRandomValues(new Uint32Array(1))[0]
  generate()
}
$('copy').disabled=true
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
    getSelection().addRange(range)
    $('copy').textContent='Selected'
  }
}
reset()
