import { caveObjective, sculptCave } from './cave.js'
import { jailInteriorCells, markObjectivePlacements, refreshEncounterPlans } from './objectives.js'

// Semantic room programs are independent of the geometry solver and combat rules.
const natural = {
  'Crystal pocket':'crystal crystal crystal bones',
  'Bat roost':'bones bones mushroom',
  'Fossil bed':'bones bones bones crystal',
  'Dripstone gallery':'crystal mushroom mushroom',
  'Entrance':'mushroom bones',
  'Objective':'crystal crystal bones gold'
}
const categories = {
  furniture:'bed chest bars table desk shelf bench altar forge counter sarcophagus hearth',
  prop:'barrel crate sack torch banner cage crystal bones mushroom cauldron anvil cell-gate',
  item:'gold key book potion weapon food',
  trap:'plate snare',
  creature:'guard resident beast',
  entity:'interaction'
}
const categoryOf = new Map(Object.entries(categories).flatMap(([name,list])=>list.split(' ').map(k=>[k,name])))

function hash(seed,id){
  let x=(seed^Math.imul(id+1,0x9e3779b9))>>>0
  x=Math.imul(x^(x>>>16),0x7feb352d)
  x=Math.imul(x^(x>>>15),0x846ca68b)
  return (x^(x>>>16))>>>0
}

function assignDungeon(level,seed){
  const free=new Set(level.rooms)
  const entry=level.rooms.find(r=>r.role===1)
  const goal=level.rooms.find(r=>r.role===2)
  if(!entry||!goal)return
  const graph=new Map(level.rooms.map(r=>[r.id,[]]))
  for(const d of level.doors){
    graph.get(d.from)?.push(d.to)
    graph.get(d.to)?.push(d.from)
  }
  const depth=new Map([[entry.id,0]])
  for(const [id,n] of depth)for(const next of graph.get(id)??[])if(!depth.has(next))depth.set(next,n+1)
  function assign(room,purpose){room.purpose=purpose;free.delete(room)}
  function choose(purpose,score){
    if(!free.size)return
    const value=r=>score(graph.get(r.id),depth.get(r.id),r)+hash(seed,r.id)/4294967296
    assign([...free].sort((a,b)=>value(b)-value(a))[0],purpose)
  }
  assign(entry,'Guard post')
  assign(goal,'Treasury')
  choose('Headquarters',(links,d)=>links.includes(goal.id)?100+d:d)
  choose('Jail',(links,d)=>links.length===1?100+d:d)
  choose('Dormitory',(links,d,r)=>links.length*10+r.width*r.height/10-d)
  choose('Kitchen',(_,d)=>-d)
  const kitchen=level.rooms.find(r=>r.purpose==='Kitchen')
  choose('Food storage',(links,d)=>links.includes(kitchen.id)?100:-d)
  const extras=['Armory','Library','Sanctuary','Crypt','Laboratory','Watch room','Mess','Storage','Bedchamber']
  for(const room of free)assign(room,extras.splice(hash(seed,room.id)%extras.length,1)[0]??'Storage')
}

export function furnish(layout,level,seed,type){
  const planLayout=type==='Cave'?sculptCave(layout,seed):layout
  const {width:w,height:h}=planLayout
  const cells=level.floor?layout.dwelling.upperFloors[level.floor-1].cells:planLayout.cells
  level.placements=[]
  level.secrets=[]
  if(!level.rooms.length)return level
  if(type==='Dungeon')assignDungeon(level,seed)
  const key=p=>p.b*w+p.a
  const point=i=>({a:i%w,b:Math.floor(i/w)})
  const near=i=>[i-w,i+w,i%w?i-1:-1,i%w<w-1?i+1:-1].filter(n=>n>=0&&n<w*h)
  const center=r=>key({a:r.position.a+Math.floor(r.width/2),b:r.position.b+Math.floor(r.height/2)})
  function route(closed){
    const tree=new Map([[key(level.entry),-1]])
    for(const i of tree.keys())for(const j of near(i)){
      if(!tree.has(j)&&j!==closed&&[1,2,3].includes(cells[j]))tree.set(j,i)
    }
    return tree
  }
  let tree=route(-1)
  const finalRoom=level.rooms.find(r=>r.role===2)
  const padKeys=new Set([key(level.entry)])
  if(finalRoom)padKeys.add(key({a:finalRoom.position.a+Math.floor(finalRoom.width/2),b:finalRoom.position.b+Math.floor(finalRoom.height/2)}))
  // A hidden shortcut can be closed without losing any reachable square except the door.
  if(type==='Dungeon'||type==='Cave'){
    const doors=level.doors.filter(d=>d.doors.length&&!d.doors.some(cell=>padKeys.has(key(cell)))).sort((a,b)=>hash(seed,a.id)-hash(seed,b.id))
    for(const d of doors){
      const cell=d.doors[0]
      const closed=route(key(cell))
      if(!tree.has(key(cell))||closed.size!==tree.size-1)continue
      tree=closed
      level.secrets.push({id:'secret-'+d.id,cell,from:d.from,to:d.to,path:d.path,
        clue:type==='Cave'?'Cold air through the scree':'A clean arc across the dusty floor'})
      break
    }
  }
  const safe=new Set()
  function protect(i){
    while(tree.has(i)&&!safe.has(i)){safe.add(i);i=tree.get(i)}
  }
  for(const r of level.rooms)protect(center(r))
  for(const p of [...level.exits.map(e=>e.cell),...level.doors.flatMap(d=>d.doors)]){
    protect(key(p))
    for(const i of near(key(p)))protect(i)
  }
  const blockingKind=kind=>{
    const category=categoryOf.get(kind)
    return category==='furniture'||['crate','barrel','cage','anvil','cauldron','crystal'].includes(kind)
  }
  const occupiedBlocking=new Set()
  for(const p of level.placements)if(p.blocking)occupiedBlocking.add(p.cell.b*w+p.cell.a)
  const secretCells=new Set(level.secrets.map(s=>key(s.cell)))
  const hardProtected=new Set()
  hardProtected.add(key(level.entry))
  for(const r of level.rooms)hardProtected.add(key({a:r.position.a+Math.floor(r.width/2),b:r.position.b+Math.floor(r.height/2)}))
  for(const e of level.exits)hardProtected.add(key(e.cell))
  for(const d of level.doors){
    for(const p of d.path)hardProtected.add(key(p))
    for(const p of d.doors)hardProtected.add(key(p))
  }
  function accessOk(extra){
    const closed=new Set([...occupiedBlocking,...extra,...secretCells])
    const reached=new Set()
    const start=key(level.entry)
    if(!closed.has(start)&&[1,2,3].includes(cells[start])){
      reached.add(start)
      const queue=[start]
      for(const i of queue){
        for(const j of near(i)){
          if(reached.has(j)||closed.has(j)||![1,2,3].includes(cells[j]))continue
          reached.add(j);queue.push(j)
        }
      }
    }
    for(const r of level.rooms){
      const c=key({a:r.position.a+Math.floor(r.width/2),b:r.position.b+Math.floor(r.height/2)})
      if(!reached.has(c))return false
    }
    for(const e of [...level.exits.map(e=>e.cell),...level.doors.flatMap(d=>d.doors)]){
      const k=key(e)
      if(secretCells.has(k))continue
      if(!reached.has(k))return false
    }
    for(const p of level.placements){
      if(!['creature','entity','item','trap'].includes(p.category))continue
      if(!near(key(p.cell)).some(k=>reached.has(k)))return false
    }
    return true
  }
  for(const room of level.rooms){
    const {a,b}=room.position
    const slots=[]
    const salt=hash(seed,room.id)
    for(let x=0;x<room.width;x++)for(let y=0;y<room.height;y++){
      const i=(b+y)*w+a+x
      if(cells[i]!==1||safe.has(i)||!tree.has(i))continue
      const edge=Math.min(x,y,room.width-1-x,room.height-1-y)
      slots.push({i,edge,x,y,rank:hash(salt,i)})
    }
    const cave=type==='Cave'
    if(cave){
      const isFinal=room.role===2
      const objective=isFinal?caveObjective(seed,room.id):null
      const program=objective?objective.props.join(' '):(natural[room.purpose]??'mushroom mushroom crystal')
      const X=room.width-1,Y=room.height-1
      const cx=Math.floor(X/2),cy=Math.floor(Y/2)
      const anchors=[]
      const put=(kind,x,y)=>anchors.push({kind,x:salt&1?X-x:x,y:salt&2?Y-y:y})
      const kit=program.split(' ')
      for(let y=0;y<=Y;y+=4)for(let x=0;x<=X;x+=4){put(kit[0],x,y);put(kit[1],x+1,y)}
      const core=[...new Set(kit)]
      const extras=[]
      const focus=core.map((kind,j)=>{
        const at=anchors.findIndex(p=>p.kind===kind)
        if(at>=0)return anchors.splice(at,1)[0]
        return {kind,x:j%2?X:0,y:j%4<2?Y:0}
      })
      if(objective){
        if(objective.combat&&objective.creature)focus.push({kind:objective.creature,x:cx,y:cy})
        if(!core.includes('interaction'))focus.push({kind:'interaction',x:cx,y:cy})
      }else{
        focus.push({kind:'beast',x:cx,y:cy},{kind:'interaction',x:cx,y:cy})
      }
      const budget=Math.min(anchors.length,Math.max(0,Math.floor(slots.length*.14)-core.length))
      for(let j=0;j<budget;j++)extras.push(anchors[Math.floor(j*anchors.length/budget)])
      const roomStart=level.placements.length
      for(const {kind,x,y} of [...focus,...extras]){
        if(!slots.length)break
        const category=categoryOf.get(kind)
        const socket=['creature','entity','item','trap'].includes(category)
        let index=-1,best=Infinity
        for(const [n,s] of slots.entries()){
          const score=Math.abs(s.x-x)+Math.abs(s.y-y)+s.rank/4294967296
          if(score>=best||socket&&!near(s.i).some(k=>safe.has(k)))continue
          index=n;best=score
        }
        // Never drop a required objective prop on a cramped natural chamber:
        // fall back to the nearest real floor cell even if it is not on a safe socket.
        if(index<0&&objective&&focus.some(entry=>entry.kind===kind)){
          for(const [n,s] of slots.entries()){
            const score=Math.abs(s.x-x)+Math.abs(s.y-y)+s.rank/4294967296
            if(score<best){index=n;best=score}
          }
        }
        if(index<0)continue
        const [{i}]=slots.splice(index,1)
        const item={id:'r'+room.id+'-'+(level.placements.length+1),roomId:room.id,cell:point(i),kind,category,
          blocking:category==='furniture'||['crate','barrel','cage','anvil','cauldron','crystal'].includes(kind)}
        if(category==='trap')Object.assign(item,kind==='plate'?
          {clue:'Raised corner',trigger:'Weight on tile',counter:'Wedge the plate',effect:'Ring the watch bell'}:
          {clue:'Taut wire',trigger:'Cross the wire',counter:'Cut the wire',effect:'Drop a net'})
        level.placements.push(item)
      }
      if(objective)markObjectivePlacements(level.placements.slice(roomStart),objective,seed,room,level.floor??0)
      continue
    }
    const W=room.width,H=room.height
    const cx=Math.floor((W-1)/2),cy=Math.floor((H-1)/2)
    const remaining=new Map()
    for(const s of slots)remaining.set(s.x+','+s.y,s)
    const chosen=[]
    const budget=Math.max(0,Math.floor(slots.length*.34))
    const can=()=>chosen.length<budget
    const inRoom=(x,y)=>x>=0&&x<W&&y>=0&&y<H
    const gi=(x,y)=>(b+y)*w+a+x
    const cellOk=(x,y)=>inRoom(x,y)&&cells[gi(x,y)]===1&&tree.has(gi(x,y))
    const isSocket=kind=>['creature','entity','item','trap'].includes(categoryOf.get(kind))
    const socketOk=i=>near(i).some(k=>safe.has(k)&&!occupiedBlocking.has(k))
    function claim(kind,x,y){
      if(!can()||!cellOk(x,y))return false
      const k=x+','+y,s=remaining.get(k)
      if(!s||isSocket(kind)&&!socketOk(s.i))return false
      remaining.delete(k)
      chosen.push({kind,x,y,i:s.i})
      if(blockingKind(kind))occupiedBlocking.add(s.i)
      return true
    }
    function claimNear(kind,x,y,filter){
      if(!can()||!remaining.size)return false
      let bestK=null,bestS=null,bestScore=Infinity
      for(const [k,s] of remaining){
        if(filter&&!filter(s))continue
        if(isSocket(kind)&&!socketOk(s.i))continue
        const score=Math.abs(s.x-x)+Math.abs(s.y-y)+s.rank/4294967296
        if(score<bestScore){bestScore=score;bestK=k;bestS=s}
      }
      if(bestS===null)return false
      remaining.delete(bestK)
      chosen.push({kind,x:bestS.x,y:bestS.y,i:bestS.i})
      if(blockingKind(kind))occupiedBlocking.add(bestS.i)
      return true
    }
    function claimWall(kind,filter){
      if(!can()||!remaining.size)return false
      let bestK=null,bestS=null
      for(const [k,s] of remaining){
        if(filter&&!filter(s))continue
        if(isSocket(kind)&&!socketOk(s.i))continue
        if(bestS===null||s.edge<bestS.edge||(s.edge===bestS.edge&&s.rank<bestS.rank)){bestK=k;bestS=s}
      }
      if(bestS===null)return false
      remaining.delete(bestK)
      chosen.push({kind,x:bestS.x,y:bestS.y,i:bestS.i})
      if(blockingKind(kind))occupiedBlocking.add(bestS.i)
      return true
    }
    function takeNear(kind,x,y,filter){
      if(!remaining.size)return false
      let bestK=null,bestS=null,bestScore=Infinity
      for(const [k,s] of remaining){
        if(filter&&!filter(s))continue
        if(isSocket(kind)&&!socketOk(s.i))continue
        const score=Math.abs(s.x-x)+Math.abs(s.y-y)+s.rank/4294967296
        if(score<bestScore){bestScore=score;bestK=k;bestS=s}
      }
      if(bestS===null)return false
      remaining.delete(bestK)
      chosen.push({kind,x:bestS.x,y:bestS.y,i:bestS.i})
      if(blockingKind(kind))occupiedBlocking.add(bestS.i)
      return true
    }
    function tableWithBenches(maxBenches){
      if(!claimNear('table',cx,cy))return
      const t=chosen[chosen.length-1]
      let n=0
      for(const [dx,dy] of [[0,-1],[0,1],[-1,0],[1,0],[0,-2],[0,2],[-2,0],[2,0]]){
        if(n>=maxBenches||!can())break
        if(claim('bench',t.x+dx,t.y+dy))n++
      }
    }
    const p=room.purpose||''
    const test=re=>re.test(p)
    let jailInside=new Set()
    function tryJail(){
      const dims=[[2,2],[3,2],[2,3],[3,3],[2,1],[1,2],[3,1],[1,3]]
      const inInterior=(ix0,ix1,iy0,iy1,x,y)=>x>=ix0&&x<=ix1&&y>=iy0&&y<=iy1
      const maxCells=Math.max(1,Math.min(4,Math.floor(Math.min(W,H)/4)))
      const floor=level.floor??0
      const plans=[]
      const claimed=new Set()
      const nearClaimed=(x,y)=>{
        for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++)if(claimed.has((x+dx)+','+(y+dy)))return true
        return false
      }
      const closedFor=list=>{
        const closed=new Set()
        for(const plan of list){
          for(const q of plan.interior)closed.add(gi(q.x,q.y))
          for(const q of plan.boundary)closed.add(gi(q.x,q.y))
          closed.add(gi(plan.bed.x,plan.bed.y))
          closed.add(gi(plan.gate.x,plan.gate.y))
        }
        return closed
      }
      const reachedFor=extra=>{
        const closed=new Set([...occupiedBlocking,...extra,...secretCells])
        const reached=new Set()
        const start=key(level.entry)
        if(!closed.has(start)&&[1,2,3].includes(cells[start])){
          reached.add(start)
          const queue=[start]
          for(const i of queue)for(const j of near(i)){
            if(reached.has(j)||closed.has(j)||![1,2,3].includes(cells[j]))continue
            reached.add(j);queue.push(j)
          }
        }
        return reached
      }
      const costFor=list=>list.reduce((sum,plan)=>sum+plan.boundary.length+2,0)
      for(let n=0;n<maxCells;n++){
        let found=null
        for(const [cw,ch] of dims){
          if(found)break
          if(cw>W||ch>H)continue
          const positions=[]
          for(let ix0=0;ix0+cw<=W;ix0++)for(let iy0=0;iy0+ch<=H;iy0++){
            const ix1=ix0+cw-1,iy1=iy0+ch-1
            const sides=(ix0>0?1:0)+(ix1<W-1?1:0)+(iy0>0?1:0)+(iy1<H-1?1:0)
            if(sides<2)continue
            positions.push({ix0,iy0,sides})
          }
          positions.sort((p1,p2)=>p1.sides-p2.sides||p2.iy0-p1.iy0||p2.ix0-p1.ix0)
          for(const {ix0,iy0} of positions){
            if(found)break
            const ix1=ix0+cw-1,iy1=iy0+ch-1
            const interior=[]
            let ok=true
            for(let y=iy0;y<=iy1&&ok;y++)for(let x=ix0;x<=ix1;x++){
              const cellKey=x+','+y
              if(!cellOk(x,y)||safe.has(gi(x,y))||!remaining.has(cellKey)||claimed.has(cellKey)||nearClaimed(x,y)){ok=false;break}
              interior.push({x,y})
            }
            if(!ok||interior.length<2)continue
            const boundary=[]
            const addBoundary=(x,y)=>{
              if(!inRoom(x,y)||inInterior(ix0,ix1,iy0,iy1,x,y)||boundary.some(q=>q.x===x&&q.y===y))return
              boundary.push({x,y})
            }
            if(ix0>0)for(let y=iy0;y<=iy1;y++)addBoundary(ix0-1,y)
            if(ix1<W-1)for(let y=iy0;y<=iy1;y++)addBoundary(ix1+1,y)
            if(iy0>0)for(let x=ix0;x<=ix1;x++)addBoundary(x,iy0-1)
            if(iy1<H-1)for(let x=ix0;x<=ix1;x++)addBoundary(x,iy1+1)
            for(const [x,y] of [[ix0-1,iy0-1],[ix1+1,iy0-1],[ix0-1,iy1+1],[ix1+1,iy1+1]])addBoundary(x,y)
            if(boundary.length<2||boundary.some(q=>!cellOk(q.x,q.y)||!remaining.has(q.x+','+q.y)||hardProtected.has(gi(q.x,q.y))||claimed.has(q.x+','+q.y)||nearClaimed(q.x,q.y)))continue
            const gateAdjacent=q=>[[1,0],[-1,0],[0,1],[0,-1]].some(([dx,dy])=>inInterior(ix0,ix1,iy0,iy1,q.x+dx,q.y+dy))
            const gates=boundary.filter(gateAdjacent).sort((g1,g2)=>hash(salt,g1.y*W+g1.x)-hash(salt,g2.y*W+g2.x))
            for(const gate of gates){
              if(!cellOk(gate.x,gate.y)||!tree.has(gi(gate.x,gate.y))||hardProtected.has(gi(gate.x,gate.y)))continue
              if(claimed.has(gate.x+','+gate.y)||nearClaimed(gate.x,gate.y))continue
              const otherBoundary=boundary.filter(q=>q.x!==gate.x||q.y!==gate.y)
              const adjOutside=[[1,0],[-1,0],[0,1],[0,-1]].filter(([dx,dy])=>{
                const nx=gate.x+dx,ny=gate.y+dy
                return inRoom(nx,ny)&&!inInterior(ix0,ix1,iy0,iy1,nx,ny)&&!boundary.some(q=>q.x===nx&&q.y===ny)&&cellOk(nx,ny)
              }).map(([dx,dy])=>({x:gate.x+dx,y:gate.y+dy}))
              const adjInside=[[1,0],[-1,0],[0,1],[0,-1]].filter(([dx,dy])=>inInterior(ix0,ix1,iy0,iy1,gate.x+dx,gate.y+dy))
              if(!adjOutside.length||!adjInside.length)continue
              const bedCell=interior.slice().sort((q1,q2)=>{
                const d1=Math.abs(q1.x-gate.x)+Math.abs(q1.y-gate.y)
                const d2=Math.abs(q2.x-gate.x)+Math.abs(q2.y-gate.y)
                return d2-d1||q2.y-q1.y||q2.x-q1.x
              })[0]
              const cellId='jail-f'+floor+'-r'+room.id+'-'+ix0+'-'+iy0
              const plan={ix0,ix1,iy0,iy1,interior,boundary,otherBoundary,gate,bed:bedCell,adjOutside,cellId,lockId:'lock-'+cellId}
              const nextPlans=[...plans,plan]
              if(chosen.length+costFor(nextPlans)>budget)continue
              const closed=closedFor(nextPlans)
              if(!accessOk(closed))continue
              const reached=reachedFor(closed)
              if(!adjOutside.some(q=>reached.has(gi(q.x,q.y))))continue
              found=plan
              break
            }
          }
        }
        if(!found)break
        plans.push(found)
        for(const q of found.interior)claimed.add(q.x+','+q.y)
        for(const q of found.boundary)claimed.add(q.x+','+q.y)
      }
      if(!plans.length)return false
      let keys=null
      while(plans.length){
        const activeKeys=new Set()
        for(const plan of plans){
          for(const q of plan.interior)activeKeys.add(q.x+','+q.y)
          for(const q of plan.boundary)activeKeys.add(q.x+','+q.y)
          activeKeys.add(plan.bed.x+','+plan.bed.y)
        }
        const reached=reachedFor(closedFor(plans))
        const usedKeys=new Set()
        const choices=[]
        let all=true
        for(const plan of plans){
          let bestK=null,bestS=null,bestScore=Infinity
          for(const [k,s] of remaining){
            if(activeKeys.has(k)||usedKeys.has(k)||!reached.has(s.i))continue
            if(plans.some(p=>p.adjOutside.some(q=>q.x===s.x&&q.y===s.y)))continue
            const score=Math.abs(s.x-plan.gate.x)+Math.abs(s.y-plan.gate.y)+s.rank/4294967296
            if(score<bestScore){bestScore=score;bestK=k;bestS=s}
          }
          if(bestS===null){all=false;break}
          usedKeys.add(bestK)
          choices.push({plan,slot:bestS})
        }
        if(all){keys=choices;break}
        plans.pop()
      }
      if(!keys)return false
      jailInside=new Set()
      for(const plan of plans){
        const {interior,boundary,otherBoundary,gate,bed,cellId,lockId}=plan
        for(const q of otherBoundary){
          const k=q.x+','+q.y
          if(remaining.has(k))remaining.delete(k)
          const qi=gi(q.x,q.y)
          occupiedBlocking.add(qi)
          chosen.push({kind:'bars',x:q.x,y:q.y,i:qi,cellId})
          jailInside.add(k)
        }
        const bi=gi(bed.x,bed.y)
        const bk=bed.x+','+bed.y
        remaining.delete(bk)
        occupiedBlocking.add(bi)
        chosen.push({kind:'bed',x:bed.x,y:bed.y,i:bi,cellId})
        jailInside.add(bk)
        const protectedCells=new Set()
        protectedCells.add(gate.x+','+gate.y)
        for(const q of interior)protectedCells.add(q.x+','+q.y)
        for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]){
          const nx=gate.x+dx,ny=gate.y+dy
          if(inRoom(nx,ny)&&!inInterior(plan.ix0,plan.ix1,plan.iy0,plan.iy1,nx,ny))protectedCells.add(nx+','+ny)
        }
        for(const pid of protectedCells){remaining.delete(pid);jailInside.add(pid)}
        for(const q of boundary)jailInside.add(q.x+','+q.y)
        chosen.push({kind:'cell-gate',x:gate.x,y:gate.y,i:gi(gate.x,gate.y),gate:true,lockId,cellId})
      }
      for(const {plan,slot} of keys){
        const k=slot.x+','+slot.y
        remaining.delete(k)
        jailInside.add(k)
        chosen.push({kind:'key',x:slot.x,y:slot.y,i:slot.i,unlocks:plan.lockId,cellId:plan.cellId})
      }
      return true
    }

    if(test(/Jail|Prison|Holding cell|\bCells?\b/i)){
      if(!tryJail()){
        room.purpose='Storage'
        claimWall('crate');claimWall('barrel');claimWall('shelf');claimWall('sack')
      }
    }else if(test(/Bedchamber|Bedroom|Guest room|\bSuite\b|Master.s room|Officers. quarters|Officer.s quarters/i)){
      claimWall('bed')
      claimWall('chest')
      claimWall('desk')
      claimWall('torch')
      claimWall('banner')
      claimWall('shelf')
      claimWall('book')
    }else if(test(/Dormitory|Bunks|Barracks|Apprentice bunk/i)){
      const barracks=test(/Barracks/i),bunks=test(/Bunks|Apprentice bunk/i)
      const beds=Math.max(1,Math.floor(budget/2))
      let placedBeds=0
      for(let n=0;n<beds;n++){
        const prior=chosen.filter(c=>c.kind==='bed')
        const got=claimWall('bed',s=>prior.every(q=>Math.abs(q.x-s.x)+Math.abs(q.y-s.y)>=2))
        if(!got)break
        placedBeds++
      }
      if(!placedBeds)claimWall('bed')
      if(barracks){claimWall('weapon');claimWall('chest');claimWall('banner')}
      else if(bunks){claimWall('chest');claimWall('banner');claimWall('torch')}
      else{claimWall('chest');claimWall('barrel');claimWall('torch')}
    }else if(test(/Treasury|Vault|Reliquary/i)){
      if(claimWall('chest')){
        const c=chosen[chosen.length-1]
        claimNear('gold',c.x,c.y)
      }
      claimNear('plate',cx,cy)
      claimWall('chest')
      claimWall('banner')
      claimWall('gold')
    }else if(test(/Food storage|Larder|Pantry|Herb store|Stockroom|Storage|\bStock\b/i)){
      const food=test(/Food storage|Larder|Pantry|Herb store/i)
      if(food){
        claimWall('shelf');claimWall('sack');claimWall('barrel');claimWall('sack');claimWall('crate');claimWall('shelf')
      }else{
        claimWall('crate');claimWall('barrel');claimWall('shelf');claimWall('sack');claimWall('crate');claimWall('barrel')
      }
    }else if(test(/Kitchen|Hearth/i)){
      claimWall('hearth')
      claimNear('table',cx,cy)
      claimWall('counter')
      claimWall('barrel')
      claimWall('shelf')
      claimWall('food')
    }else if(test(/Dining|Mess|Common room|Taproom/i)){
      if(test(/Common room|Taproom/i)){
        claimWall('counter')
        tableWithBenches(2)
        claimWall('hearth')
        claimWall('barrel')
        claimWall('banner')
      }else{
        tableWithBenches(4)
        claimWall('food')
        claimWall('barrel')
        claimWall('bench')
      }
    }else if(test(/Shrine|Sanctuary|Vestry|Offering|Meditation/i)){
      claimNear('altar',cx,cy)
      claimWall('bench')
      claimNear('bench',cx,cy)
      claimWall('torch')
      claimWall('banner')
      claimWall('bench')
    }else if(test(/Crypt/i)){
      claimWall('sarcophagus');claimWall('sarcophagus');claimWall('bones');claimNear('snare',cx,cy);claimWall('torch')
    }else if(test(/Library|Archive|Records/i)){
      claimWall('shelf');claimWall('shelf');claimNear('desk',cx,cy);claimWall('shelf');claimWall('book');claimWall('bench')
    }else if(test(/Laboratory|Dispensary|Stillroom|Clinic|Drying/i)){
      if(test(/Clinic/i)){
        claimNear('table',cx,cy);claimWall('shelf');claimWall('bed');claimWall('potion');claimWall('counter')
      }else if(test(/Drying/i)){
        claimWall('shelf');claimWall('barrel');claimWall('sack');claimWall('shelf')
      }else{
        claimWall('cauldron');claimWall('shelf');claimNear('counter',cx,cy);claimWall('potion');claimWall('book')
      }
    }else if(test(/Forge|Quench/i)){
      if(claimWall('forge')){
        const f=chosen[chosen.length-1]
        claimNear('anvil',f.x,f.y)
      }
      claimWall('barrel');claimWall('weapon');claimWall('counter')
    }else if(test(/Observatory|Gallery/i)){
      if(test(/Observatory/i)){
        claimNear('desk',cx,cy);claimWall('shelf');claimNear('crystal',cx,cy);claimWall('book')
      }else{
        claimWall('banner');claimWall('bench');claimWall('torch');claimWall('shelf')
      }
    }else if(test(/Wash/i)){
      claimWall('barrel');claimWall('counter');claimWall('shelf');claimWall('torch')
    }else if(test(/Armory/i)){
      claimWall('weapon');claimWall('weapon');claimWall('chest');claimWall('banner');claimWall('torch')
    }else if(test(/Watch|Guard|Entrance|Entry/i)){
      if(test(/Entrance|Entry/i)){
        claimWall('torch');claimWall('banner');claimWall('bench');claimWall('chest');claimWall('table')
      }else{
        claimWall('counter');claimWall('weapon');claimWall('chest');claimWall('torch');claimWall('banner')
      }
    }else if(test(/Headquarters|Council|Meeting|Study|Reception|Counter/i)){
      if(test(/Study/i)){
        claimNear('desk',cx,cy);claimWall('shelf');claimWall('book');claimWall('bench');claimWall('torch')
      }else if(test(/Reception|Counter/i)){
        claimNear('counter',cx,cy);claimWall('desk');claimWall('book');claimWall('torch')
      }else{
        tableWithBenches(test(/Headquarters/i)?2:4)
        claimWall('desk');claimWall('banner');claimWall('book');claimWall('torch')
      }
    }else{
      claimNear('table',cx,cy)
      claimNear('bench',cx,cy)
      claimWall('torch')
      claimWall('chest')
      claimWall('banner')
    }

    const jailSet=jailInside
    takeNear(type==='Dungeon'?'guard':'resident',cx,cy,jailSet.size?s=>!jailSet.has(s.x+','+s.y):undefined)
    takeNear('interaction',cx,cy,jailSet.size?s=>!jailSet.has(s.x+','+s.y):undefined)
    for(const {kind,i,gate,lockId,unlocks,cellId} of chosen){
      const category=categoryOf.get(kind)
      const item={id:'r'+room.id+'-'+(level.placements.length+1),roomId:room.id,cell:point(i),kind,category,
        blocking:category==='furniture'||['crate','barrel','cage','anvil','cauldron','crystal'].includes(kind)}
      if(gate)Object.assign(item,{gate:true})
      if(lockId!==undefined)item.lockId=lockId
      if(unlocks!==undefined)item.unlocks=unlocks
      if(cellId!==undefined)item.cellId=cellId
      if(category==='trap')Object.assign(item,kind==='plate'?
        {clue:'Raised corner',trigger:'Weight on tile',counter:'Wedge the plate',effect:'Ring the watch bell'}:
        {clue:'Taut wire',trigger:'Cross the wire',counter:'Cut the wire',effect:'Drop a net'})
      level.placements.push(item)
    }
  }
  refreshEncounterPlans(level)
  return level
}
// Select distinct anchors. Encounter composition and creature identity stay with the caller.
export function position(level,{category,roomId,purpose,count=1,seed=0,occupied=[]}){
  const taken=new Set(occupied.map(p=>p.a+','+p.b))
  // Structural cells stay clear of ordinary positioning: entry, FER/retreat
  // pads, routes and enclosed jail interiors. Keys and gates remain selectable
  // as the jail's own objective anchors.
  if(level.entry)taken.add(level.entry.a+','+level.entry.b)
  if(level.finalEncounter){
    taken.add(level.finalEncounter.cell.a+','+level.finalEncounter.cell.b)
    taken.add(level.finalEncounter.returnCell.a+','+level.finalEncounter.returnCell.b)
  }
  for(const cell of jailInteriorCells(level.placements,level.rooms))taken.add(cell)
  for(const d of level.doors??[]){
    for(const cell of d.path??[])taken.add(cell.a+','+cell.b)
    for(const cell of d.doors??[])taken.add(cell.a+','+cell.b)
  }
  for(const e of level.exits??[])taken.add(e.cell.a+','+e.cell.b)
  const rooms=new Set(level.rooms.filter(r=>purpose===undefined||purpose===r.purpose).map(r=>r.id))
  const matches=level.placements.filter(p=>p.category===category&&rooms.has(p.roomId)&&
    (roomId===undefined||p.roomId===roomId)&&!taken.has(p.cell.a+','+p.cell.b))
  const rank=p=>hash(seed,p.cell.b*65536+p.cell.a)
  const placements=matches.sort((a,b)=>rank(a)-rank(b)).slice(0,Math.max(0,count))
  return {placements,shortfall:Math.max(0,count-placements.length)}
}
