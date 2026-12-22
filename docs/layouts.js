import { EBgsProfile, EBgsVillageBuilding } from './bgs/types.js'
import { prepareCave } from './cave.js'
import { planVillageGeography } from './village.js'

export const settings = {
  Dungeon: [
    ['Rooms', 'params.count', 8, 16],
    ['Min. room side', 'params.size', 5, 9],
    ['Min. separation', 'params.gap', 3, 6],
    ['Route loops', 'params.loops', 1, 2]
  ],
  Village: [
    ['Buildings', 'params.buildings', 8, 12],
    ['Workshops', 'params.workshops', 1, 5],
    ['River width', 'village.riverWidth', 0, 4],
    ['Bridge budget', 'village.bridgeBudget', 0, 4]
  ]
}

export function defaults(request) {
  if (request.profile === EBgsProfile.Dungeon || request.profile === EBgsProfile.Cave) {
    return { ...request, params: { count: 12, size: 7, gap: 3, loops: 2 } }
  }
  if (request.profile === EBgsProfile.Village) {
    return { ...request, params: { buildings: 12, workshops: 3 } }
  }
  return request
}

// Mulberry32 accepts the entire uint32 seed range, including zero.
function random(seed) {
  let state = seed
  return n => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = Math.imul(state ^ (state >>> 15), state | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return Math.floor(((t ^ (t >>> 14)) >>> 0) / 4294967296 * n)
  }
}

// Only the inputs are designed here. BGS places buildings and solves all paths.
export function prepare(request) {
  if (![EBgsProfile.Dungeon, EBgsProfile.Cave, EBgsProfile.Village].includes(request.profile)) return request
  const { params, ...raw } = request.params ? request : defaults(request)
  if (raw.profile === EBgsProfile.Cave) return prepareCave(raw, params, random(raw.seed ^ 0xace59ab3))
  const plan = request.profile === EBgsProfile.Village ? village : dungeon
  return plan(raw, params, random(raw.seed))
}

function dungeon(request, { count, size, gap, loops }, pick) {
  if (!Number.isInteger(count) || count<8 || count>16 || ![1,2].includes(loops))
    throw new RangeError('Use 8–16 rooms with one or two loops.')
  const rooms = [], connections = []
  // Grow from a central circuit. Reconnect a branch for a second loop,
  // leaving room for two offshoots for arrival and reward.
  const cave = request.profile === EBgsProfile.Cave
  const side = count > 12 ? 5 : 4
  const nodes = []
  function add(x,y,...parents) {
    const node = {x,y,links:parents}
    for (const parent of parents) parent.links.push(node)
    nodes.push(node)
    return node
  }
  const root = add(1,1)
  add(2,2,add(2,1,root),add(1,2,root))
  let extra = loops-1
  while (nodes.length < count) {
    const frontier = []
    for (let x=0;x<side;x++) for (let y=0;y<side;y++) {
      if (nodes.some(n=>n.x===x && n.y===y)) continue
      const near = nodes.filter(n=>Math.abs(n.x-x)+Math.abs(n.y-y)===1)
      if (near.length) frontier.push({x,y,near})
    }
    const joins = frontier.filter(f => f.near.length >= 2)
    const join = extra && joins.length && (count-nodes.length <= 3 || pick(3) === 0)
    const options = join ? joins : frontier
    const {x,y,near} = options[pick(options.length)]
    const parent = near.splice(pick(near.length),1)[0]
    if (join) {
      add(x,y,parent,near[pick(near.length)])
      extra--
    } else add(x,y,parent)
  }
  function distances(start) {
    const depth = new Map([[start,0]])
    for (const [node,d] of depth)
      for (const n of node.links) if (!depth.has(n)) depth.set(n,d+1)
    return depth
  }
  const leaves = nodes.filter(n=>n.links.length === 1)
  if (extra || leaves.length < 2) return dungeon(request,{count,size,gap,loops},pick)
  let start, goal, longest = -1
  for (const leaf of leaves) {
    const depth = distances(leaf)
    for (const other of leaves) if (depth.get(other)>longest) {
      start=leaf
      goal=other
      longest=depth.get(other)
    }
  }
  // Vary the span of whole rows and columns so larger halls do not
  // require long empty corridors between smaller chambers.
  function bands() {
    let pos=0
    return Array.from({length:side},()=>{
      const span = size+2+pick(cave?6:5)
      const band = {pos,span}
      pos += span+gap
      return band
    })
  }
  const cols=bands(), rows=bands()
  const hub = nodes.find(n=>n.links.length>=3)
  cols[hub.x].span = size+7
  // Stagger whole galleries, preserving at least five cells of
  // transverse overlap for vertical connections.
  let offset=0
  for(const row of rows) {
    offset+=pick(2*Math.max(0,size-5)+1)-Math.max(0,size-5)
    row.shift=offset
  }
  for (let i=1;i<side;i++) cols[i].pos=cols[i-1].pos+cols[i-1].span+gap
  for (const n of distances(start).keys()) {
    const col=cols[n.x], row=rows[n.y]
    const inset=()=> n.links.length>=3 ? pick(2) : pick(3)
    const dx=inset(), dy=inset()
    const position={a:col.pos+pick(dx+1),b:row.pos+pick(dy+1)}
    let width=col.span-dx, height=row.span-dy
    // Recess terminal rooms against the connecting wall, keeping their
    // door nearby while opening up irregular gaps between the wings.
    if(n.links.length===1 && n!==goal){
      const parent=n.links[0]
      width=size
      height=size
      position.a=col.pos+(parent.x===n.x?Math.floor((col.span-size)/2):parent.x>n.x?col.span-size:0)
      position.b=row.pos+(parent.y===n.y?Math.floor((row.span-size)/2):parent.y>n.y?row.span-size:0)
    }
    position.a+=row.shift
    n.id=(rooms.length+1)*10
    rooms.push({id:n.id,role:n===start?1:n===goal?2:0,width,height,position})
    for (const prior of n.links) if (prior.id)
      connections.push({id:connections.length+1,from:prior.id,to:n.id})
  }
  const entry=start.id

  // Crop unoccupied bays, leaving a two-cell rim around the actual rooms.
  const left = Math.min(...rooms.map(r => r.position.a)) - 2
  const top = Math.min(...rooms.map(r => r.position.b)) - 2
  for (const { position } of rooms) {
    position.a -= left
    position.b -= top
  }
  const width = 2 + Math.max(...rooms.map(r => r.position.a + r.width))
  const height = 2 + Math.max(...rooms.map(r => r.position.b + r.height))
  const first = rooms[0]
  const cell = {
    a: first.position.a + Math.floor(first.width / 2),
    b: first.position.b + Math.floor(first.height / 2)
  }
  return { ...request, width, height, rooms, connections, blocked: [], entrance: { room: entry, cell } }
}

function village(request, { buildings, workshops }, pick) {
  // Keep both banks buildable as the river widens. A central high street
  // links the two junctions, with side lanes for additional frontage.
  if (request.village?.geography !== undefined) return geographyVillage(request, { buildings, workshops }, pick)
  return legacyVillage(request, { buildings, workshops }, pick)
}

function drawPlots(buildings, workshops, pick) {
  return Array.from({ length: buildings }, (_, i) => {
    const shop = pick(buildings - i) < workshops
    if (shop) workshops--
    const large = i < buildings - 4
    return {
      id: i + 1,
      kind: shop ? EBgsVillageBuilding.Workshop : EBgsVillageBuilding.House,
      width: large ? 4 + pick(2) : 3,
      height: large ? 3 + pick(3) : 3
    }
  })
}

function legacyVillage(request, { buildings, workshops }, pick) {
  // Keep direct requests without a geography on the original straight river.
  const width = 38 + request.village.riverWidth, height = 25
  const west = 10 + pick(3), east = width - 11 - pick(3)
  const center = 11 + pick(3)
  const arrival = { a: west, b: center }
  const terminals = [
    { a: west, b: 3 + pick(2) },
    { a: 2, b: center },
    { a: east, b: center },
    { a: width - 3, b: center },
    { a: west, b: height - 4 - pick(2) },
    { a: east, b: height - 4 - pick(2) },
    { a: east + 5, b: center + 2 + pick(2) }
  ]
  if(west===11){
    terminals[0].a-=5
    terminals[4].a+=4
    terminals[5].a+=5
  }
  const plots = drawPlots(buildings, workshops, pick)
  return { ...request, width, height, village: { ...request.village, arrival, terminals, plots } }
}

function geographyVillage(request, { buildings, workshops }, pick) {
  const width = Math.max(Number.isInteger(request.width) && request.width >= 12 ? request.width : 0, 40 + buildings)
  const height = Math.max(Number.isInteger(request.height) && request.height >= 12 ? request.height : 0, 32 + buildings)
  const plots = drawPlots(buildings, workshops, pick)
  const plan = planVillageGeography({
    width,
    height,
    seed: request.seed,
    geography: request.village.geography,
    riverWidth: request.village.riverWidth ?? 2,
    bridgeBudget: request.village.bridgeBudget ?? 2
  })
  const blocked = [...(Array.isArray(request.blocked) ? request.blocked : []), ...plan.blocked]
  const seen = new Set()
  const canonicalBlocked = blocked.filter(cell => {
    const key = cell.a + ',' + cell.b
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
  return {
    ...request,
    width,
    height,
    blocked: canonicalBlocked,
    village: {
      arrival: plan.arrival,
      terminals: plan.terminals,
      plots,
      water: plan.water,
      riverWidth: 0,
      bridgeBudget: request.village.bridgeBudget ?? 2,
      ...(request.village.placementSeed === undefined ? {} : { placementSeed: request.village.placementSeed })
    }
  }
}
