import { EBgsCellKind, EBgsRealmSiteKind } from './bgs/index.js'

const colors = ['#24253d','#d9af7a','#a98062','#ff8463','#686579','#316d9f','#e49653','#eac584','#bb745b','#729b72','#8c8c9d','#32675c']
const canvas = document.querySelector('#map')
const cell = document.querySelector('#cell')
const ctx = canvas.getContext('2d')
const atlas = document.createElement('canvas')
const g = atlas.getContext('2d')
const size = 24
let width, height, cells, zoom = 1, x = 0, y = 0, drag
function scale() {
  return Math.min((canvas.clientWidth-24)/width,(canvas.clientHeight-24)/height)*zoom
}
function draw() {
  if (!cells) return
  const w = canvas.clientWidth, h = canvas.clientHeight
  const dpr = Math.min(devicePixelRatio,3)
  canvas.width = Math.round(w*dpr)
  canvas.height = Math.round(h*dpr)
  const a = width*scale(), b = height*scale()
  x = Math.max(-a/2,Math.min(x,a/2))
  y = Math.max(-b/2,Math.min(y,b/2))
  ctx.setTransform(dpr,0,0,dpr,w/2+x,h/2+y)
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(atlas,-a/2,-b/2,a,b)
}
function polygon(points,fill) {
  g.fillStyle=fill
  g.beginPath()
  for(const [u,v] of points) g.lineTo(u,v)
  g.closePath()
  g.fill()
}
function tile(kind,a,b) {
  g.setTransform(1,0,0,1,a*size,b*size)
  g.fillStyle=colors[kind]
  g.fillRect(0,0,size,size)
  const noise = ((a*113+b*71+a*b*7)%17)
  g.fillStyle='rgba(255,255,230,'+noise/220+')'
  g.fillRect(0,0,size,size)
  g.lineWidth=1
  g.strokeStyle='#10162b20'
  g.strokeRect(.5,.5,23,23)
  if(kind===10) {
    polygon([[1,21],[12,2],[23,21]],'#55566b')
    polygon([[1,21],[12,2],[13,18]],'#bab8c3')
    polygon([[7,11],[12,2],[17,11],[12,9],[10,12]],'#eeeae1')
  } else if(kind===11) {
    g.fillStyle='#163e40'
    g.fillRect(10,13,4,9)
    polygon([[2,18],[12,1],[22,18]],'#163e40')
    polygon([[4,13],[12,1],[18,13]],'#71a886')
  } else if(kind===5) {
    g.strokeStyle='#87c8dc88'
    g.lineWidth=1.6
    g.beginPath()
    g.moveTo(3,10+noise%6)
    g.bezierCurveTo(9,4+noise%6,15,17+noise%6,21,10+noise%6)
    g.stroke()
    g.lineWidth=1
  } else if(kind===9) {
    g.fillStyle='#a3bc7a'
    g.fillRect(noise+2,7,3,3)
    g.fillRect(17-noise,15,3,3)
  } else if(kind===6 || kind===3) {
    g.fillStyle='#4b2a32aa'
    for(let i=4;i<24;i+=7)g.fillRect(i,1,2,22)
  }
}
export function render(layout,upper) {
  width=layout.width
  height=layout.height
  cells=upper ? layout.dwelling.upperFloors[0].cells : layout.cells
  atlas.width=width*size
  atlas.height=height*size
  cells.forEach((kind,i)=>tile(kind,i%width,Math.floor(i/width)))
  const notes=[]
  function marker(point,label,name) {
    g.setTransform(1,0,0,1,(point.a+.5)*size,(point.b+.5)*size)
    const radius=Math.max(18,width*.5)
    g.beginPath()
    g.arc(0,0,radius,0,Math.PI*2)
    g.fillStyle='#221c3e'
    g.fill()
    g.strokeStyle='#ffdd92'
    g.lineWidth=radius*.13
    g.stroke()
    g.fillStyle='#ffe7af'
    g.font='bold '+Math.floor(radius*1.22)+'px system-ui'
    g.textAlign='center'
    g.textBaseline='middle'
    g.fillText(label,0,0)
    notes.push(label+' · '+name)
  }
  if(layout.realm) {
    for(const site of layout.realm.sites) marker(site.cell,site.id,EBgsRealmSiteKind[site.kind])
  } else if(layout.city?.district===0) {
    for(const d of layout.city.districts) marker(d.marker,d.id,'District '+d.id)
    marker(layout.city.gate.overview,'G','Gate')
  } else {
    if(!upper) marker(layout.entrance.cell,'E','Entry')
    if(layout.dwelling) marker(layout.dwelling.stairs[0].landing,'S','Stairs')
  }
  const legend=document.querySelector('#legend')
  legend.replaceChildren()
  for(const kind of [...new Set(cells)].sort((a,b)=>a-b)) {
    const span=document.createElement('span'), chip=document.createElement('i')
    chip.style.background=colors[kind]
    span.append(chip,EBgsCellKind[kind])
    legend.append(span)
  }
  document.querySelector('#sites').textContent=notes.join('     /     ')
  fit()
}
function fit(){x=y=0;zoom=1;cell.value='';draw()}
function magnify(factor,u=0,v=0) {
  const next=Math.max(.5,Math.min(12,zoom*factor))
  x=u+(x-u)*next/zoom
  y=v+(y-v)*next/zoom
  zoom=next
  draw()
}
document.querySelector('#fit').onclick=fit
document.querySelector('#in').onclick=()=>magnify(1.4)
document.querySelector('#out').onclick=()=>magnify(1/1.4)
canvas.onwheel=e=>{
  e.preventDefault()
  magnify(e.deltaY<0?1.2:1/1.2,e.offsetX-canvas.clientWidth/2,e.offsetY-canvas.clientHeight/2)
}
canvas.onpointerdown=e=>{
  canvas.setPointerCapture(e.pointerId)
  drag=[e.clientX-x,e.clientY-y]
}
canvas.onlostpointercapture=()=>{drag=null}
canvas.onpointerleave=()=>{cell.value=''}
canvas.onpointermove=e=>{
  if(!cells)return
  if(drag){x=e.clientX-drag[0];y=e.clientY-drag[1];draw()}
  const a=Math.floor((e.offsetX-canvas.clientWidth/2-x)/scale()+width/2)
  const b=Math.floor((e.offsetY-canvas.clientHeight/2-y)/scale()+height/2)
  cell.value=a>=0&&a<width&&b>=0&&b<height ? a+', '+b+' · '+EBgsCellKind[cells[b*width+a]] : ''
}
canvas.onkeydown=e=>{
  if(['+','=','-'].includes(e.key)) magnify(e.key==='-'?1/1.4:1.4)
  else if(e.key.startsWith('Arrow')){
    e.preventDefault()
    x+=e.key==='ArrowLeft'?30:e.key==='ArrowRight'?-30:0
    y+=e.key==='ArrowUp'?30:e.key==='ArrowDown'?-30:0
    draw()
  }
}
new ResizeObserver(fit).observe(canvas)
