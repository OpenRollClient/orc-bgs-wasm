// Board-space coordinates are [column, row, height]. Both projections share one scene.
export const colors = ['#20202c','#c2aa87','#988777','#ed984e','#504959','#2b8398','#b77742','#e3bd80','#c65d39','#8eaa66','#898793','#286552']
const tau = Math.PI * 2
const shade = (hex, amount) => {
  const n = parseInt(hex.slice(1),16)
  const channel = shift => Math.min(255, Math.max(0, Math.round(((n >> shift)&255)*amount)))
  return 'rgb('+[channel(16),channel(8),channel(0)].join(',')+')'
}
function noise(x,y) {
  let h = Math.imul(x+13,374761393) + Math.imul(y+29,668265263)
  h = Math.imul(h ^ (h >>> 13),1274126177)
  return ((h ^ (h >>> 16)) >>> 0)/4294967296
}
export function scene(layout, upper, angle, elevation, finish) {
  const {width:w,height:h} = layout
  const floor = upper ? layout.dwelling.upperFloors[upper-1] : layout
  const cells = floor.cells
  const indoor = !!layout.dwelling || [1,2].includes(layout.profile)
  const houses = layout.village?.plots || layout.city?.blocks || []
  const relief = elevation < 90
  const theta = angle*Math.PI/180, tilt = elevation*Math.PI/180
  const c = Math.cos(theta), s = Math.sin(theta), t = Math.sin(tilt), u = Math.cos(tilt)
  const margin = relief ? 1.2 : .3
  const top = relief ? 3.5 : margin
  const width = Math.abs(w*c)+Math.abs(h*s)+margin*2
  const height = (Math.abs(w*s)+Math.abs(h*c))*t+top+margin
  const scale = Math.min(52,2400/Math.max(width,height))
  const image = document.createElement('canvas')
  image.width=Math.ceil(width*scale)
  image.height=Math.ceil(height*scale)
  const g=image.getContext('2d')
  const ox=width/2, oy=(height+top-margin)/2
  const project = (x,y,z=0)=>[ox+c*(x-w/2)-s*(y-h/2),oy+(s*(x-w/2)+c*(y-h/2))*t-u*z]
  const ground=(x,y)=>{
    const dx=x-ox,dy=(y-oy)/t
    return [Math.floor(w/2+dx*c+dy*s),Math.floor(h/2-dx*s+dy*c)]
  }
  const at=(x,y)=>x<0||y<0||x>=w||y>=h ? -1 : cells[y*w+x]
  const near=(x,y)=>[at(x-1,y),at(x+1,y),at(x,y-1),at(x,y+1)]
  const objects=[]
  function polygon(points,fill,stroke){
    g.beginPath()
    for(const p of points) g.lineTo(...p)
    g.closePath()
    g.fillStyle=fill
    g.fill()
    if(stroke){g.strokeStyle=stroke;g.lineWidth=.025;g.stroke()}
  }
  function face(points,color,edge='#20192d42'){
    polygon(points.map(p=>project(...p)),color,edge)
  }
  function box(x,y,a,b,base,z,color) {
    const p=[[x,y],[x+a,y],[x+a,y+b],[x,y+b]]
    if(relief)for(let i=0;i<4;i++){
      const A=p[i],B=p[(i+1)%4]
      if((B[1]-A[1])*s-(B[0]-A[0])*c<=0)continue
      face([[...A,base],[...B,base],[...B,z],[...A,z]],shade(color,[.68,.54,.77,.63][i]))
    }
    face(p.map(v=>[...v,z]),color)
  }
  function obj(x,y,draw){
    objects.push({depth:x*s+y*c,draw})
  }
  function shadow(x,y,a,b){
    g.fillStyle='#14132642'
    g.beginPath()
    g.ellipse(x+.12,y+.13,a,b,0,0,tau)
    g.fill()
  }
  function tree(x,y,r,n) {
    shadow(x,y,r*1.25,r)
    obj(x,y,()=>{
      const color=n>.5?'#39745a':'#265e50'
      if(relief)box(x-.07,y-.07,.14,.14,0,.68,'#83573c')
      for(let j=0;j<2;j++){
        const radius=r*(1-j*.3)
        const base=.32+j*r, apex=[x,y,base+r*2.35]
        const ring=Array.from({length:6},(_,i)=>[x+radius*Math.cos(i*tau/6),y+radius*Math.sin(i*tau/6),base])
        for(let i=0;i<6;i++){
          const a=(i+.5)*tau/6
          if(relief && Math.sin(a+theta)<-.5)continue
          face([ring[i],ring[(i+1)%6],apex],shade(color,1.05-.32*Math.sin(a+.7)+.18*j),null)
        }
      }
    })
  }
  g.scale(scale,scale)
  if(relief)box(0,0,w,h,-.68,-.01,'#5a5354')
  g.save()
  g.transform(c,s*t,-s,c*t,...project(0,0))
  const walls=[]
  const water=[]
  for(let y=0;y<h;y++) for(let x=0;x<w;x++){
    const k=at(x,y), n=noise(x,y), around=near(x,y)
    const wall=indoor && (k===0||k===4) && around.some(q=>q>=1&&q<=3)
    const floorColor={'Oak boards':'#c58a4e',Slate:'#8892a1',Sand:'#e1bb79',Marble:'#dbdad3'}[finish.floor]
    const base=wall?'#656071':k===1&&floorColor?floorColor:colors[k]
    g.fillStyle=shade(base,.96+n*.08)
    g.fillRect(x,y,1.03,1.03)
    if(wall)walls.push([x,y,n])
    if(k===5)water.push([x,y])
    if(k===1||k===2||k===4||k===3) {
      g.strokeStyle='#231d3540';g.lineWidth=.035
      g.strokeRect(x,y,1,1)
      g.fillStyle='#fff2cb40';g.fillRect(x+.06,y+.06,.88,.045)
      if(k===1 && finish.floor==='Oak boards'){
        g.fillStyle='#59382255'
        for(let j=1;j<=3;j++)g.fillRect(x,y+j*.25,1,.026)
      }
      if(k===1&&n>.8){g.fillStyle='#5c47383d';g.fillRect(x+.22,y+.57,.18,.08)}
    }
    if(k===9||k===7){
      for(let j=0;j<4;j++){
        g.fillStyle=j%2?'#ffedaa50':'#38452a33'
        g.fillRect(x+noise(x+j,y)*.88,y+noise(y+j,x)*.91,.09,.05)
      }
    }
    if(k===6||k===3){
      g.save()
      g.translate(x+.5,y+.5)
      if(k===6 ? around[0]===5 : [1,2,7].includes(around[2]))g.rotate(Math.PI/2)
      g.fillStyle='#6b432a'
      g.fillRect(-.5,-.48,1,.96)
      for(let j=0;j<4;j++){
        g.fillStyle=k===6?'#e0a15c':'#fcac4c'
        g.fillRect(-.47+j*.25,-.38,.2,.76)
      }
      g.restore()
    }
  }
  for(const [x,y] of water){
    g.strokeStyle='#8dd9d999';g.lineWidth=.05
    g.beginPath();g.moveTo(x+.1,y+.4);g.bezierCurveTo(x+.4,y+.18,x+.6,y+.65,x+.9,y+.4);g.stroke()
    g.fillStyle='#adeada90'
    if(at(x-1,y)===9)g.fillRect(x,y,.12,1)
    if(at(x+1,y)===9)g.fillRect(x+.88,y,.12,1)
  }
  for(const [x,y,n] of walls) {
    g.fillStyle='#19162455';g.fillRect(x+.17,y+.2,1,1)
    const rock=layout.profile===2
    const paint={'Oak frame':'#85502d',Basalt:'#565262',Sandstone:'#b68454',Ice:'#90cde2'}[finish.walls]||'#7d7986'
    obj(x+.5,y+.5,()=>box(x+.015,y+.015,.97,.97,0,rock?.55+n*.6:.55,shade(paint,.87+.23*n)))
  }
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const k=at(x,y),n=noise(x,y)
    if(k===11 || (k===9 && !layout.realm && n>.68 && Math.min(x,y,w-1-x,h-1-y)<3 && near(x,y).every(q=>q===9||q===-1))){
      tree(x+.4+n*.2,y+.5,.34+.2*n,noise(y,x))
    }
    if(k===10){
      const z=.65+n*1.8
      obj(x+.5,y+.5,()=>{
        const p=[[x,y,0],[x+1,y,0],[x+1,y+1,0],[x,y+1,0]]
        const peak=[x+.35+n*.3,y+.45,z]
        for(let j=0;j<4;j++){
          if(relief&&[-c,s,c,-s][j]<-.45)continue
          const a=p[j], b=p[(j+1)%4]
          face([a,b,peak],['#aaa8a2','#676379','#868297','#cbc3ae'][j],null)
          if(n>.35)face([a.map((v,i)=>.34*v+.66*peak[i]),b.map((v,i)=>.34*v+.66*peak[i]),peak],'#ebe5d8',null)
        }
      })
    }
    if(k===3&&indoor){
      const light=g.createRadialGradient(x+.5,y+.5,.15,x+.5,y+.5,1.65)
      light.addColorStop(0,'#ffca5bb0');light.addColorStop(1,'#ffad3800')
      g.fillStyle=light;g.fillRect(x-1.2,y-1.2,3.4,3.4)
    }
  }
  for(const house of houses){
    const {origin,width:a,height:b}=house.footprint
    const x=origin.a,y=origin.b, cx=x+a/2,cy=y+b/2
    const roof=layout.village && house.kind===2?'#516b88':['#bd5336','#a44330','#ca6c3a'][house.id%3]
    const z=layout.city?1.35+.45*(house.id%4):1.5
    g.fillStyle='#b99c70';g.fillRect(x,y,a,b)
    g.fillStyle='#2c223c52';g.fillRect(x+.55,y+.65,a-.3,b-.3)
    const door=house.door
    if(door){g.fillStyle='#ffb849';g.fillRect(door.a,door.b,1,1)}
    obj(cx,cy,()=>{
      box(x+.4,y+.4,a-.8,b-.8,0,z,'#f2d19a')
      const l=x+.22,r=x+a-.22,f=y+.22,d=y+b-.22
      const ridge=z+Math.min(1.3,a*.28)
      const ends=[[[l,f,z],[r,f,z],[cx,f,ridge]],[[r,d,z],[l,d,z],[cx,d,ridge]]]
      if(relief){
        face(ends[c>0?1:0],'#ddb778')
        for(const side of [0,1]){
          const sx=side?x+a-.39:x+.39,sy=side?y+b-.39:y+.39
          if(side===(c>0?1:0)) for(let j=1;j<a;j++){
            const isDoor=door && door.b===(side?y+b-1:y) && door.a===x+j
            const start=x+j+.08
            face([[start,sy,isDoor?0:.5],[start+.48,sy,isDoor?0:.5],[start+.48,sy,1.16],[start,sy,1.16]],isDoor?'#573124':'#674535')
          }
          if(side===(s>0?1:0)) for(let j=1;j<b;j++){
            const start=y+j+.08
            face([[sx,start,.52],[sx,start+.46,.52],[sx,start+.46,1.14],[sx,start,1.14]],'#694536')
          }
        }
      }
      const roofs=[l,r].sort((a,b)=>(a-b)*s)
      for(const edge of roofs){
        const factor=edge===l?1.14:.8
        for(let j=0;j<5;j++){
          const strip=k=>[edge+(cx-edge)*k/5,z+(ridge-z)*k/5]
          const [x1,h1]=strip(j),[x2,h2]=strip(j+1)
          face([[x1,f,h1],[x1,d,h1],[x2,d,h2],[x2,f,h2]],shade(roof,factor+(j%2)*.07))
        }
      }
      box(cx-.09,f,.18,d-f,ridge,ridge+.06,'#efba77')
      if(house.kind===2)box(cx+.22,cy-.5,.5,.5,ridge-.4,ridge+.65,'#8d8175')
    })
  }
  for(const stair of layout.dwelling?.stairs??[]){
    if(stair.upperFloor!==upper&&stair.lowerFloor!==upper)continue
    const {a,b}=stair.landing
    for(let j=0;j<6;j++)obj(a+.5,b+j/6,()=>box(a,b+j/6,.99,.16,0,(6-j)*.09,'#e9bf79'))
  }
  g.restore()
  objects.sort((a,b)=>a.depth-b.depth)
  for(const object of objects)object.draw()
  return {image,width,height,ground,project,at}
}
