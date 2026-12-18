// Board-space coordinates are [column, row, height]. Both projections share one scene.
export const colors = ['#20202c','#c2aa87','#988777','#ed984e','#504959','#2b8398','#b77742','#e3bd80','#c65d39','#8eaa66','#898793','#286552']
const tau = Math.PI * 2
const shade = (hex, amount) => {
  const n = parseInt(hex.slice(1),16)
  const channel = shift => Math.min(255, Math.max(0, Math.round(((n >> shift)&255)*amount)))
  return '#'+[channel(16),channel(8),channel(0)].map(v=>v.toString(16).padStart(2,'0')).join('')
}
function noise(x,y) {
  let h = Math.imul(x+13,374761393) + Math.imul(y+29,668265263)
  h = Math.imul(h ^ (h >>> 13),1274126177)
  return ((h ^ (h >>> 16)) >>> 0)/4294967296
}
export function scene(layout, upper, angle, elevation, finish, level={}) {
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
  // Floor patterns belong to the room. All solid detail is positioned by the plan.
  for(const room of level.rooms??[]){
    const purpose=room.purpose||''
    const x=room.position.a,y=room.position.b,a=room.width,b=room.height
    const silk=/Treasury|Vault|Shrine|Sanctuary|Headquarters|Council|Guild|Library|Suite|Hall|Reception|Officers|Chapel|Guest|Common room|Study/i.test(purpose)
    const cold=/Jail|Prison|Crypt|Holding|Tomb|Dungeon|Cell block/i.test(purpose)
    const wood=/Dorm|Bed|Loft|Pantry|Kitchen|Food|Bunk|Larder|Storage|Barracks|Mess|Stockroom/i.test(purpose)
    if(!silk&&!cold&&!wood)continue
    g.save()
    g.fillStyle=cold?'#18274160':wood?'#aa5a1b44':'#fce5bb2a'
    g.fillRect(x,y,a,b)
    g.strokeStyle=cold?'#29334c':'#664633'
    g.lineWidth=.075
    g.strokeRect(x+.18,y+.18,a-.36,b-.36)
    if(silk){
      const r=a*.23,d=b*.18
      const hue=/Treasury|Vault|Sanctuary|Shrine|Chapel/.test(purpose)?'#912939':'#155362'
      g.fillStyle=hue
      g.fillRect(x+r,y+d,a-2*r,b-2*d)
      g.strokeStyle='#ebb35b'
      g.strokeRect(x+r+.15,y+d+.15,a-2*r-.3,b-2*d-.3)
      g.translate(x+a/2,y+b/2)
      g.rotate(Math.PI/4)
      const side=Math.min(a,b)*.21
      g.strokeRect(-side/2,-side/2,side,side)
      g.rotate(Math.PI/4)
      g.strokeRect(-side/2,-side/2,side,side)
    }
    g.restore()
  }
  function model(kind,x,y){
    const oak='#834428',ash='#bc7750',iron='#384051',brass='#ffbf4e',bone='#fff0ce',dark='#271c25'
    const block=(a,b,w,d,z,col,base=0)=>box(x+a,y+b,w,d,base,z,col)
    function disc(a,b,r,z,col){
      face(Array.from({length:12},(_,i)=>[x+a+r*Math.cos(tau*i/12),y+b+r*Math.sin(tau*i/12),z]),col)
    }
    function drum(radius,z,col){
      if(relief){
        const ring=i=>[x+.5+radius*Math.cos(tau*i/12),y+.5+radius*Math.sin(tau*i/12)]
        for(let i=0;i<12;i++){
          if(Math.sin(theta+(i+.5)*tau/12)<0)continue
          const p=ring(i),q=ring(i+1)
          face([[...p,0],[...q,0],[...q,z],[...p,z]],shade(col,.58+.18*(i%2)))
        }
      }
      disc(.5,.5,radius,z,col)
    }
    switch(kind){
      case 'bed':
        block(.12,.02,.76,.96,.23,oak)
        block(.18,.08,.64,.82,.3,bone,.23)
        block(.25,.1,.5,.19,.38,'#fffdf3',.3)
        block(.16,.36,.68,.56,.36,'#26607c',.3)
        block(.16,.39,.68,.09,.37,'#8ec4cf',.36)
        break
      case 'chest':
        block(.04,.15,.92,.7,.53,oak)
        block(.05,.16,.9,.68,.61,ash,.53)
        for(const a of [.17,.73])block(a,.14,.1,.72,.64,iron)
        block(.4,.66,.2,.2,.66,brass,.48)
        break
      case 'bars':case 'cage':
        for(const b of kind==='bars'?[.43]:[.1,.8]){
          block(.02,b,.96,.12,.08,iron)
          for(let j=0;j<5;j++)block(.04+.206*j,b,.1,.12,1.05,iron)
          block(.02,b,.96,.12,1.13,'#586577',1.05)
        }
        if(kind==='cage')for(let j=0;j<4;j++)block(.05+j*.27,.1,.09,.82,1.2,iron,1.13)
        break
      case 'shelf':
        block(.02,.14,.96,.69,.95,oak)
        for(let j=0;j<6;j++)block(.08+j*.143,.21,.13,.53,1.04,['#9c3235',bone,'#276768',brass][j%4],.95)
        break
      case 'table':case 'desk':case 'bench':case 'counter':
        for(const a of [.12,.78])block(a,.35,.1,.3,.39,oak)
        block(.04,kind==='bench'?.32:.12,.92,kind==='bench'?.36:.76,.54,ash,.39)
        if(kind==='bench')break
        block(.13,.23,.55,.45,.56,bone,.54)
        block(.22,.32,.31,.06,.57,oak,.56)
        disc(.78,.58,.11,.57,brass)
        break
      case 'sarcophagus':case 'altar':
        block(.1,.02,.8,.96,.52,'#676472')
        block(.06,0,.88,1,.62,'#a4a2ab',.52)
        block(.43,.15,.14,.7,.69,brass,.62)
        block(.22,.33,.56,.14,.69,brass,.62)
        break
      case 'crate':
        block(.09,.09,.82,.82,.66,oak)
        for(let j=0;j<4;j++)block(.13+j*.19,.14,.16,.72,.68,ash,.66)
        face([[x+.11,y+.12,.69],[x+.28,y+.12,.69],[x+.89,y+.88,.69],[x+.72,y+.88,.69]],'#dfa56e')
        break
      case 'anvil':
        block(.3,.22,.4,.56,.47,iron)
        block(.08,.3,.84,.4,.61,'#586779',.47)
        break
      case 'hearth':case 'forge':case 'torch':
        drum(kind==='torch'?.16:.48,.42,iron)
        disc(.5,.5,.31,.45,'#f54e16')
        disc(.52,.5,.2,.49,'#ffeb76')
        if(relief)face([[x+.3,y+.4,.48],[x+.64,y+.6,.48],[x+.56,y+.38,1.05]],'#ffac20')
        break
      case 'barrel':case 'cauldron':case 'sack':
        drum(.4,.63,kind==='sack'?'#b58c58':iron)
        disc(.5,.5,kind==='sack'?.14:.32,.64,kind==='cauldron'?'#83c158':ash)
        if(kind==='barrel')block(.23,.47,.54,.06,.65,oak,.64)
        break
      case 'banner':
        block(.44,.4,.1,.1,1.3,oak)
        block(.12,.35,.76,.24,1.18,'#922e40',.4)
        block(.4,.33,.2,.28,1.2,brass,.7)
        break
      case 'crystal':
        for(let j=0;j<5;j++){
          const p=i=>[x+.5+.38*Math.cos(i*tau/5),y+.5+.38*Math.sin(i*tau/5),.14]
          face([p(j),p(j+1),[x+.42,y+.42,1.28]],['#6c50b8','#9a86eb','#72cbff','#b6f6fa','#6590d3'][j])
        }
        break
      case 'gold':case 'food':case 'mushroom':
        for(let j=0;j<7;j++)disc(.5+.25*Math.cos(j*2),.5+.22*Math.sin(j*2),.18,.13+j*.04,kind==='gold'?brass:j%2?'#c53925':'#eda344')
        break
      case 'potion':
        drum(.3,.42,'#3dbea8')
        block(.4,.4,.2,.2,.62,oak,.42)
        break
      case 'book':
        block(.19,.1,.62,.8,.15,'#89313d')
        block(.27,.13,.09,.74,.16,brass,.15)
        break
      case 'bones':case 'weapon':case 'key':
        block(.44,.1,.13,.8,.13,kind==='key'?brass:bone)
        block(.24,.68,.52,.1,.15,kind==='weapon'?iron:bone)
        if(kind!=='weapon')disc(.5,.23,.18,.17,kind==='key'?brass:bone)
        break
    }
  }
  for(const {cell,kind} of level.placements??[]){
    if(['plate','snare','guard','resident','beast','interaction'].includes(kind))continue
    const x=cell.a,y=cell.b
    if(['torch','forge','hearth','crystal'].includes(kind)){
      const light=g.createRadialGradient(x+.5,y+.5,.12,x+.5,y+.5,2)
      light.addColorStop(0,kind==='crystal'?'#96eaffc0':'#ffae29e0')
      light.addColorStop(1,'#ffbf3800')
      g.fillStyle=light
      g.fillRect(x-1.5,y-1.5,4,4)
    }
    shadow(x+.44,y+.44,.52,.45)
    obj(x+.5,y+.5,()=>model(kind,x,y))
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

    const use=layout.village?(house.kind===2?['Smithy','Apothecary']:['Inn','Cottage','Shrine','Guardhouse','Guildhall']):[]
    const style=house.type??(use.length?use[house.interiorSeed%use.length]:undefined)
    const roofsByUse={Smithy:'#465471',Apothecary:'#31796d',Inn:'#af462b',Cottage:'#bd8149',Shrine:'#557f91',Guardhouse:'#636179',Guildhall:'#912f3b'}
    const roof=roofsByUse[style]||['#aa573b','#715b54','#c48c64','#576485'][house.id%4]
    const z=layout.city?1.35+.45*(house.id%4):({Shrine:1.9,Cottage:1.15,Guardhouse:1.85,Guildhall:1.8}[style]??1.5)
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
      if(style==='Smithy'||style==='Inn'){
        box(cx+.2,cy-.54,.62,.68,ridge-.51,ridge+.55,'#905545')
        box(cx+.14,cy-.6,.74,.8,ridge+.55,ridge+.7,'#775a49')
        box(cx+.25,cy-.49,.52,.58,ridge+.7,ridge+.72,'#342a29')
      }
      if(style==='Shrine'){
        box(cx-.46,cy-.46,.92,.92,ridge-.4,ridge+.44,'#ffe6ab')
        const ring=[[cx-.64,cy-.64],[cx+.64,cy-.64],[cx+.64,cy+.64],[cx-.64,cy+.64]]
        for(let i=0;i<4;i++){
          if(relief&&[-c,s,c,-s][i]<0)continue
          face([[...ring[i],ridge+.44],[...ring[(i+1)%4],ridge+.44],[cx,cy,ridge+1.38]],shade(roof,[.8,.68,1.2,1][i]))
        }
        box(cx-.11,cy-.11,.22,.22,ridge+1.38,ridge+1.6,'#ffd778')
      }
      if(style==='Guildhall'||style==='Guardhouse'){
        box(cx-.05,f+.32,.1,.1,ridge,ridge+1.18,'#754530')
        box(cx,f+.31,.82,.12,ridge+.73,ridge+1.18,style==='Guildhall'?'#d4962b':'#932841')
      }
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
