import { EBgsProfile, EBgsVillageBuilding } from './bgs/types.js'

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
  if (request.profile === EBgsProfile.Dungeon) {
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
  if (request.profile !== EBgsProfile.Dungeon && request.profile !== EBgsProfile.Village) return request
  const { params, ...raw } = request.params ? request : defaults(request)
  const plan = request.profile === EBgsProfile.Dungeon ? dungeon : village
  return plan(raw, params, random(raw.seed))
}

function dungeon(request, { count, size, gap, loops }, pick) {
  const rooms = [], connections = []
  // A bay reserves the largest possible room plus the selected clear space.
  // Even the smallest rooms overlap on the transverse axis of each link.
  const pitch = size + 3 + gap
  function room(col, row, role = 0) {
    const width = size + pick(4), height = size + pick(4)
    const position = {
      a: col * pitch + pick(size + 4 - width),
      b: row * pitch + pick(size + 4 - height)
    }
    const id = (rooms.length + 1) * 10
    rooms.push({ id, role, width, height, position })
    return id
  }
  function link(a, b) {
    connections.push({ id: connections.length + 1, from: Math.min(a, b), to: Math.max(a, b) })
  }

  // Two galleries joined in two or three places. Reserve opposite wings
  // for the entry and objective so both are always distinct branches.
  const start = pick(2)
  const entry = room(0, start, 1)
  const rows = [0, 1].map(row => {
    const ids = [1, 2, 3].map(col => room(col, row))
    link(ids[0], ids[1])
    link(ids[1], ids[2])
    return ids
  })
  const omitted = loops === 1 ? pick(3) : -1
  for (let col = 0; col < 3; col++) {
    if (col !== omitted) link(rows[0][col], rows[1][col])
  }
  link(entry, rows[start][0])
  link(rows[1 - start][2], room(4, 1 - start, 2))
  const wings = [
    [0, 1 - start, rows[1 - start][0]], [4, start, rows[start][2]],
    ...rows[0].map((id, col) => [col + 1, -1, id]),
    ...rows[1].map((id, col) => [col + 1, 2, id])
  ]
  while (rooms.length < count) {
    const [col, row, anchor] = wings.splice(pick(wings.length), 1)[0]
    link(anchor, room(col, row))
  }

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
  // Draw the requested mix without replacement. Give the larger buildings
  // first choice of frontage, leaving compact plots to fill the gaps.
  const plots = Array.from({ length: buildings }, (_, i) => {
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
  return { ...request, width, height, village: { ...request.village, arrival, terminals, plots } }
}
