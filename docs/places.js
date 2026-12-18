// Semantic room programs are independent of the geometry solver and combat rules.
const sets = [
  [/Dorm|Bed|Loft|Suite|Bunk|Guest|Officers/i, 'bed bed bed bed chest torch'],
  [/Treasury|Vault|Reliquary/i, 'chest chest gold plate chest gold banner'],
  [/Jail|Prison|Holding/i, 'bars bars bars cage key bed torch'],
  [/Headquarters|Council|Meeting|Study|Officers/i, 'table desk bench bench banner book'],
  [/Food storage|Larder|Pantry/i, 'barrel barrel sack sack shelf food crate'],
  [/Kitchen|Hearth|Mess|Taproom|Common room/i, 'hearth table bench bench food barrel'],
  [/Library|Records|Archive/i, 'shelf shelf shelf desk book book'],
  [/Crypt/i, 'sarcophagus sarcophagus bones altar snare'],
  [/Shrine|Sanctuary|Vestry|Offering|Meditation/i, 'altar bench bench banner torch'],
  [/Laboratory|Dispensary|Herb|Clinic|Stillroom|Drying/i, 'cauldron shelf potion counter book'],
  [/Forge|Quench/i, 'forge anvil barrel weapon'],
  [/Watch|Guard|Armory|Entrance/i, 'counter weapon chest banner torch'],
  [/Stock|Storage/i, 'crate crate barrel shelf sack'],
  [/Observatory/i, 'desk crystal shelf book'],
  [/Reception|Counter/i, 'counter desk book torch'],
  [/Dining/i, 'table bench bench barrel food'],
]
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
  prop:'barrel crate sack torch banner cage crystal bones mushroom cauldron anvil',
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
  const {width:w,height:h}=layout
  const cells=level.floor?layout.dwelling.upperFloors[level.floor-1].cells:layout.cells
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
  // A hidden shortcut can be closed without losing any reachable square except the door.
  if(type==='Dungeon'||type==='Cave'){
    const doors=level.doors.filter(d=>d.doors.length).sort((a,b)=>hash(seed,a.id)-hash(seed,b.id))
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
    const program=cave?(natural[room.purpose]??'mushroom mushroom crystal'):
      (sets.find(([test])=>test.test(room.purpose))?.[1]??'table bench torch')

    const X=room.width-1,Y=room.height-1
    const cx=Math.floor(X/2),cy=Math.floor(Y/2)
    const anchors=[]
    const put=(kind,x,y)=>anchors.push({kind,x:salt&1?X-x:x,y:salt&2?Y-y:y})
    const kit=program.split(' ')
    // Start from the function of a room. The spacing between rows leaves aisles.
    if(kit[0]==='bed'){
      for(let y=0;y<=Y;y+=3)for(const x of [0,X]){
        put('bed',x,y)
        put('chest',x,y+1)
      }
      if(X>=10)for(let y=1;y<Y;y+=3)for(const x of [3,X-3])put('bed',x,y)
    }else if(kit[0]==='bars'){
      for(let y=1;y<=Y;y+=4){
        for(let x=0;x<cx;x++)put('bars',x,y)
        put('cage',0,y-1)
        put('bed',1,y-1)
        put('torch',X,y)
      }
    }else if(kit[0]==='shelf'||kit[0]==='barrel'||kit[0]==='chest'){
      const stock=kit[0]==='shelf'?['shelf']:kit[0]==='barrel'?['barrel','sack','crate','shelf']:['chest','chest','banner']
      for(let x=0;x<=X;x+=3)for(let y=0;y<=Y;y++){
        if(y%4===2||x===cx)continue
        put(stock[(Math.floor(y/3)+x/3)%stock.length],x,y)
      }
    }else if(kit.includes('table')||kit.includes('altar')){
      for(let y=cy%5;y<=Y;y+=5){
        const row=Math.max(1,Math.min(Y-1,y))
        for(let x=cx-Math.floor(X/4);x<=cx+Math.floor(X/4);x++){
          put(kit.includes('altar')?'bench':'table',x,row)
          if(!kit.includes('altar')&&x%2===0){
            put('bench',x,row-1)
            put('bench',x,row+1)
          }
        }
      }
    }else{
      for(let y=0;y<=Y;y+=4)for(let x=0;x<=X;x+=4){
        put(kit[0],x,y)
        put(kit[1],x+1,y)
      }
    }
    // Reserve the first examples of each feature, then grow the repeating pattern.
    const core=[...new Set(kit)]
    const extras=[]
    const focus=core.map((kind,j)=>{
      const at=anchors.findIndex(p=>p.kind===kind)
      if(at>=0)return anchors.splice(at,1)[0]
      return {kind,x:j%2?X:0,y:j%4<2?Y:0}
    })
    focus.push({kind:cave?'beast':type==='Dungeon'?'guard':'resident',x:cx,y:cy},{kind:'interaction',x:cx,y:cy})
    const budget=Math.min(anchors.length,Math.max(0,Math.floor(slots.length*(cave ? .14 : .34))-core.length))
    for(let j=0;j<budget;j++)extras.push(anchors[Math.floor(j*anchors.length/budget)])
    for(const {kind,x,y} of [...focus,...extras]){
      if(!slots.length)break
      const category=categoryOf.get(kind)
      const socket=['creature','entity','item','trap'].includes(category)
      let index=-1,best=Infinity
      for(const [n,s] of slots.entries()){
        const score=Math.abs(s.x-x)+Math.abs(s.y-y)+s.rank/4294967296
        if(score>=best||socket&&!near(s.i).some(k=>safe.has(k)))continue
        index=n
        best=score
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
  }
  return level
}

// Select distinct anchors. Encounter composition and creature identity stay with the caller.
export function position(level,{category,roomId,purpose,count=1,seed=0,occupied=[]}){
  const taken=new Set(occupied.map(p=>p.a+','+p.b))
  const rooms=new Set(level.rooms.filter(r=>purpose===undefined||purpose===r.purpose).map(r=>r.id))
  const matches=level.placements.filter(p=>p.category===category&&rooms.has(p.roomId)&&
    (roomId===undefined||p.roomId===roomId)&&!taken.has(p.cell.a+','+p.cell.b))
  const rank=p=>hash(seed,p.cell.b*65536+p.cell.a)
  const placements=matches.sort((a,b)=>rank(a)-rank(b)).slice(0,Math.max(0,count))
  return {placements,shortfall:Math.max(0,count-placements.length)}
}
