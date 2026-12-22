import { EBgsCellKind, EBgsRealmSiteKind } from './bgs/index.js'
import { scene, colors, caveCellColors, caveCellNames, villageTerrainPalette } from './scene.js'

const $ = id => document.getElementById(id)
const canvas=$('map'), ctx=canvas.getContext('2d')
let layout, upper, board, pins, zoom=1, panX=0, panY=0, drag
let angle=30, elevation=42, relief=false
let frame=0, meta, actions=[], encounter, press
let objectiveMarkers=[], objectiveGateCells=new Set()
const unit=()=>Math.min((canvas.clientWidth-24)/board.width,(canvas.clientHeight-24)/board.height)*zoom
function paint(){
  if(!board)return
  const w=canvas.clientWidth,h=canvas.clientHeight,r=Math.min(devicePixelRatio,2)
  if(canvas.width!==Math.round(w*r)||canvas.height!==Math.round(h*r)){
    canvas.width=Math.round(w*r)
    canvas.height=Math.round(h*r)
  }
  const k=unit(), a=board.width*k,b=board.height*k
  panX=Math.min(a/2,Math.max(-a/2,panX))
  panY=Math.min(b/2,Math.max(-b/2,panY))
  ctx.setTransform(r,0,0,r,0,0)
  ctx.clearRect(0,0,w,h)
  ctx.translate((w-a)/2+panX,(h-b)/2+panY)
  ctx.imageSmoothingQuality='high'
  ctx.drawImage(board.image,0,0,a,b)
  actions=[]
  const all=[...pins,...objectiveMarkers]
  if($('gm').checked){
    for(const s of meta.level.secrets)all.push({point:s.cell,label:'S',ink:'#61358e'})
    for(const p of meta.level.placements){
      if(p.category==='trap')all.push({point:p.cell,label:'!',ink:'#b63727'})
      if(zoom>1.4&&['creature','entity'].includes(p.category))
        all.push({point:p.cell,label:p.category==='creature'?'C':'◆',ink:'#155650'})
    }
  }
  if(encounter&&$('gm').checked){
    for(const [i,spawn] of encounter.spawns.entries())all.push({point:spawn.cell,label:'C'+(i+1),ink:'#a83047'})
    for(const [i,trap] of encounter.traps.entries())all.push({point:trap.cell,label:'T'+(i+1),ink:'#7d441a'})
  }
  for(const {point,label,ink,action,z} of all){
    const [x,y]=board.project(point.a+.5,point.b+.5,z??.18)
    const base=Math.max(7,Math.min(14,k*.62))
    let radius=base
    if(label.length>1){
      const px=Math.max(8,Math.min(13,base*(label.length>2?.76:.86)))
      ctx.font='bold '+px+'px system-ui'
      const tw=ctx.measureText?ctx.measureText(label).width:label.length*px*.62
      radius=Math.min(24,Math.max(base,label==='FER'?11:10,tw/2+5,px*.72))
    }
    if(action)actions.push({x:x*k+(w-a)/2+panX,y:y*k+(h-b)/2+panY,action})
    if(!$('labels').checked && !ink) continue
    // Keep the marker and its text fully inside the canvas where possible.
    const mx=Math.max(radius+3,Math.min(w-radius-3,x*k))
    const my=Math.max(radius+3,Math.min(h-radius-3,y*k))
    actions[actions.length-1]&&action&&(actions[actions.length-1].x=mx,actions[actions.length-1].y=my)
    ctx.beginPath()
    ctx.arc(mx,my,radius,0,2*Math.PI)
    ctx.fillStyle=ink||'#211735'
    ctx.fill()
    ctx.lineWidth=1.5
    ctx.strokeStyle='#ffda8c'
    ctx.stroke()
    ctx.fillStyle='#ffedbb'
    const px=label.length>1?Math.max(8,Math.min(13,base*(label.length>2?.76:.86))):Math.floor(radius*1.17)
    ctx.font='bold '+px+'px system-ui'
    ctx.textAlign='center'
    ctx.textBaseline='middle'
    ctx.fillText(label,mx,my)
  }
}
function draw(){
  if(!frame)frame=requestAnimationFrame(()=>{frame=0;paint()})
}
function project(){
  if(!layout)return
  board=scene(layout,upper,relief?angle:0,relief?elevation:90,meta.finish,meta.level,meta.terrain,objectiveGateCells)
  $('cell').value=''
  draw()
}
function fit(){
  zoom=1
  panX=panY=0
  $('cell').value=''
  draw()
}
function restoreFocus(){
  const room=meta?.level.rooms.find(r=>String(r.id)===$('room').value)
  focusRoom(room)
}
function view(is3d){
  relief=is3d
  $('flat').setAttribute('aria-pressed',String(!relief))
  $('relief').setAttribute('aria-pressed',String(relief))
  $('camera').hidden=!relief
  project()
  restoreFocus()
}
$('flat').onclick=()=>view(false)
$('relief').onclick=()=>view(true)
$('labels').onchange=draw
$('gm').onchange=()=>{draw();meta?.inspect($('room').value,false)}
export function focusRoom(room){
  if(!room)return fit()
  const [x,y]=board.project(room.position.a+room.width/2,room.position.b+room.height/2,0)
  zoom=1
  zoom=Math.min(9,Math.max(1.55,Math.min(canvas.clientWidth,canvas.clientHeight)/(unit()*(Math.max(room.width,room.height)*1.4+4))))
  panX=(board.width/2-x)*unit()
  panY=(board.height/2-y)*unit()
  draw()
}
export function focusPoint(point){
  if(!board||!point)return fit()
  const [x,y]=board.project(point.a+.5,point.b+.5,.2)
  zoom=Math.min(5,Math.max(1.8,zoom))
  panX=(board.width/2-x)*unit()
  panY=(board.height/2-y)*unit()
  draw()
}
function roomAt(a,b){
  return meta.level.rooms.find(r=>a>=r.position.a&&a<r.position.a+r.width&&b>=r.position.b&&b<r.position.b+r.height)
}
function rotate(step){
  angle=(angle+step+360)%360
  project()
  restoreFocus()
}
$('left').onclick=()=>rotate(-30)
$('right').onclick=()=>rotate(30)
$('tilt').onchange=()=>{
  elevation=Number($('tilt').value)
  project()
  restoreFocus()
}
export function showEncounter(draft){encounter=draft;draw()}
export function setObjectiveMarkers(markers=[],gateCells=[]){
  objectiveMarkers=markers
  objectiveGateCells=new Set(gateCells)
  draw()
}
export function render(next,isUpper,info){
  meta=info
  encounter=null
  objectiveMarkers=[]
  layout=next
  upper=isUpper
  const level=upper?layout.dwelling.upperFloors[upper-1]:layout
  pins=[]
  function pin(point,label,name,action,z){pins.push({point,label,name,action,z})}
  for(const place of info.buildings){
    const {origin,width,height}=place.footprint
    pin({a:origin.a+(width-1)/2,b:origin.b+(height-1)/2},place.number,place.type??null,()=>info.enter(place.id),2.25)
  }
  if(layout.realm){
    for(const site of layout.realm.sites)pin(site.cell,site.id,EBgsRealmSiteKind[site.kind])
  }else if(layout.city?.district===0){
    for(const d of layout.city.districts)pin(d.marker,d.id,'District '+d.id)
    pin(layout.city.gate.overview,'G','Gate')
  }else{
    const fer=layout.profile===2?info.level.finalEncounter:null
    if(!upper)pin(layout.entrance.cell,fer?'R':info.outside?'↩':'E',fer?'Return to entry':info.outside?'Exit':'Entry',
      info.outside??(fer?()=>focusPoint(layout.entrance.cell):null))
    if(info.exit)pin(info.exit,'X','Exit')
    for(const step of info.stairs)pin(step.cell,step.toFloor>upper?'↑':'↓','Floor '+(step.toFloor+1),()=>info.visit(step.toFloor))
    if(fer)pin(fer.cell,'FER',fer.label,()=>{info.inspect(fer.roomId,true);focusPoint(fer.cell)},.85)
    else if([1,2].includes(layout.profile)){
      const room=layout.rooms.find(r=>r.role===2)
      if(room)pin({a:room.position.a+Math.floor(room.width/2),b:room.position.b+Math.floor(room.height/2)},'G','Goal')
    }
  }
  const legend=$('legend')
  legend.replaceChildren()
  const terrain=info.terrain
  const palette=terrain?villageTerrainPalette(terrain.name):null
  function chip(color,name){
    const span=document.createElement('span'), swatch=document.createElement('i')
    swatch.style.background=color
    span.append(swatch,name)
    legend.append(span)
  }
  for(const kind of [...new Set(level.cells)].sort((a,b)=>a-b)){
    if(kind===0)continue
    if(kind===8&&layout.village){
      if(layout.village.plots.some(p=>p.kind===1))chip('#bd5336','House')
      if(layout.village.plots.some(p=>p.kind===2))chip('#516b88','Workshop')
    }else if(kind===4&&layout.village&&palette){
      chip(palette.blocked,palette.blockedName)
    }else if(kind===5&&layout.village&&palette){
      chip(palette.water,palette.waterName)
    }else if(layout.profile===2&&caveCellColors[kind]){
      chip(caveCellColors[kind],caveCellNames[kind])
    }else chip(colors[kind],EBgsCellKind[kind])
  }
  if(layout.dwelling || layout.profile===1)chip('#736d7c','Wall edge')
  if(layout.profile===2){
    chip('#211735','R · Entry / return')
    if(info.level.finalEncounter)chip('#211735','FER · Final encounter')
  }
  if(objectiveMarkers.length)chip('#1f5f8b','Objective interaction (click to focus)')
  const notes=pins.filter(p=>p.name).map(p=>p.label+' · '+p.name)
  if(layout.village){
    notes.push(layout.village.plots.length+' buildings')
    if(terrain)notes.push(terrain.label+(terrain.focal?' · Well at ('+terrain.focal.a+', '+terrain.focal.b+')':''))
  }
  if([1,2].includes(layout.profile))notes.push(layout.rooms.length+' rooms',layout.connections.length+' links')
  $('sites').textContent=notes.join('   /   ')
  project()
  fit()
}
function magnify(factor,u=0,v=0){
  const next=Math.max(.5,Math.min(12,zoom*factor))
  panX=u+(panX-u)*next/zoom
  panY=v+(panY-v)*next/zoom
  zoom=next
  draw()
}
$('fit').onclick=()=>meta?.inspect('',true)
$('in').onclick=()=>magnify(1.4)
$('out').onclick=()=>magnify(1/1.4)
canvas.onwheel=e=>{
  e.preventDefault()
  magnify(e.deltaY<0?1.2:1/1.2,e.offsetX-canvas.clientWidth/2,e.offsetY-canvas.clientHeight/2)
}
canvas.onpointerdown=e=>{
  canvas.setPointerCapture(e.pointerId)
  press=[e.clientX,e.clientY]
  drag=[e.clientX-panX,e.clientY-panY]
}
canvas.onclick=e=>{
  if(!board||!press||Math.hypot(e.clientX-press[0],e.clientY-press[1])>6)return
  const marker=actions.find(p=>Math.hypot(e.offsetX-p.x,e.offsetY-p.y)<14)
  if(marker){marker.action();return}
  const [a,b]=board.ground((e.offsetX-canvas.clientWidth/2-panX)/unit()+board.width/2,(e.offsetY-canvas.clientHeight/2-panY)/unit()+board.height/2)
  const place=meta.buildings.find(({footprint:f})=>a>=f.origin.a&&a<f.origin.a+f.width&&b>=f.origin.b&&b<f.origin.b+f.height)
  if(place)return meta.enter(place.id)
  const room=roomAt(a,b)
  if(room)meta.inspect(room.id,true)
}
canvas.onlostpointercapture=()=>{drag=null}
canvas.onpointerleave=()=>{$('cell').value=''}
canvas.onpointermove=e=>{
  if(!board)return
  if(drag){panX=e.clientX-drag[0];panY=e.clientY-drag[1];draw()}
  const [a,b]=board.ground((e.offsetX-canvas.clientWidth/2-panX)/unit()+board.width/2,(e.offsetY-canvas.clientHeight/2-panY)/unit()+board.height/2)
  const kind=board.at(a,b)
  const placement=meta.level.placements?.find(p=>p.cell.a===a&&p.cell.b===b)
  const palette=meta.terrain?villageTerrainPalette(meta.terrain.name):null
  const terrainName=layout?.village&&palette?(kind===4?palette.blockedName:kind===5?palette.waterName:null):null
  const caveName=layout?.profile===2?(kind===3?'Natural throat':kind===1?'Cave floor':kind===2?'Cave passage':null):null
  const placementName=placement?String(placement.kind).replace(/-/g,' ').replace(/\b\w/g,c=>c.toUpperCase()):null
  $('cell').value=kind<0?'':(relief?'Ground · ':'')+a+', '+b+' · '+(placementName??roomAt(a,b)?.purpose??terrainName??caveName??EBgsCellKind[kind])
}
canvas.onkeydown=e=>{
  if(['+','=','-'].includes(e.key))magnify(e.key==='-'?1/1.4:1.4)
  else if(relief&&['q','e'].includes(e.key))rotate(e.key==='q'?-30:30)
  else if(e.key.startsWith('Arrow')){
    e.preventDefault()
    panX+=e.key==='ArrowLeft'?30:e.key==='ArrowRight'?-30:0
    panY+=e.key==='ArrowUp'?30:e.key==='ArrowDown'?-30:0
    draw()
  }
}
new ResizeObserver(()=>{if(board)restoreFocus()}).observe(canvas)
