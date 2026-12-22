import { test, expect } from 'bun:test'
import { initializeBgs, EBgsCellKind as Tile, EBgsProfile, EBgsDenial, EBgsVillageBuilding } from './docs/bgs/index.js'
import { defaults, prepare, settings } from './docs/layouts.js'

const read = name => Bun.file(new URL('./docs/' + name, import.meta.url))
const fixture = async name => defaults(await read('fixtures/' + name + '-v1.json').json())
const dungeon = await fixture('dungeon')
const village = await fixture('village')
const { kernel } = await initializeBgs(await read('bgs/kernel.wasm').arrayBuffer())
const seeds = [0, 1, 73, 1562736246, 0xffffffff, ...Array.from({ length: 96 }, (_, i) => Math.imul(i + 1, 0x9e3779b9) >>> 0)]

function solve(raw) {
  expect('params' in raw).toBe(false)
  const result = kernel.generate(raw)
  expect(result.ok).toBe(1)
  return result.layout
}

// Walk the actual tiles from the entry. A connected request graph alone
// would not detect an isolated corridor, road, or inaccessible door.
function reachable({ cells, width, entrance }, kinds, blocked) {
  const start = entrance.cell.b * width + entrance.cell.a
  const reached = new Set([start])
  for (const i of reached) {
    for (const next of [i - 1, i + 1, i - width, i + width]) {
      if (next === blocked || Math.abs(i % width - next % width) > 1) continue
      if (kinds.includes(cells[next])) reached.add(next)
    }
  }
  return reached
}
function explore(layout, kinds) {
  const reached = reachable(layout, kinds)
  expect(reached.size).toBe(layout.cells.filter(kind => kinds.includes(kind)).length)
  return reached
}

test('Dungeon has short traversable routes, loops and branches at every tested seed', () => {
  for (const seed of seeds) {
    const request = prepare({ ...dungeon, seed })
    const layout = solve(request)
    const { rooms, connections, cells } = layout
    expect(rooms).toEqual(request.rooms)
    expect(rooms.length).toBe(dungeon.params.count)
    expect(connections.length - rooms.length + 1).toBe(dungeon.params.loops)
    const degree = rooms.map(room => connections.filter(c => c.from === room.id || c.to === room.id).length)
    expect(degree.filter(d => d === 1).length >= 2).toBeTruthy()
    expect(degree.some(d => d >= 3)).toBeTruthy()
    expect(connections.every(c => c.path.length <= 9)).toBeTruthy()
    const reached = explore(layout, [Tile.Room, Tile.Passage, Tile.Door])
    expect(reached.size > cells.length * 0.2).toBeTruthy()
  }
})

test('Village roads reach every entrance on both banks through the central bridge', () => {
  for (const seed of seeds) {
    const request = prepare({ ...village, seed })
    const layout = solve(request)
    const { width, height, cells } = layout
    const { plots } = layout.village
    expect(plots.length).toBe(12)
    expect(plots.filter(p => p.kind === EBgsVillageBuilding.Workshop).length).toBe(3)
    expect(new Set(plots.map(p => p.footprint.width)).size > 1).toBeTruthy()
    expect(plots.some(p => p.door.a < width / 2)).toBeTruthy()
    expect(plots.some(p => p.door.a > width / 2)).toBeTruthy()
    const road = explore(layout, [Tile.Road, Tile.Bridge])
    expect(plots.every(p => road.has(p.approach.b * width + p.approach.a))).toBeTruthy()
    expect(cells.filter(k => k === Tile.Bridge).length).toBe(request.village.riverWidth)
    expect(cells.some((k, i) => k === Tile.Bridge && Math.abs(Math.floor(i / width) - height / 2) < 2)).toBeTruthy()
    expect(cells.filter(k => k === Tile.Plot).length >= 120).toBeTruthy()
  }
})

test('Control extremes change the solved layouts and retain the requested counts', () => {
  for (const high of [false, true]) {
    for (const seed of seeds.slice(0, 12)) {
      const d = structuredClone(dungeon)
      const v = structuredClone(village)
      for (const [name, preset] of [['Dungeon', d], ['Village', v]]) {
        for (const [, path, min, max] of settings[name]) {
          const [section, key] = path.split('.')
          preset[section][key] = high ? max : min
        }
      }
      const rooms = solve(prepare({ ...d, seed }))
      expect(rooms.rooms.length).toBe(d.params.count)
      expect(rooms.rooms.every(r => Math.min(r.width, r.height) >= d.params.size)).toBeTruthy()
      expect(rooms.connections.every(c => c.path.length >= d.params.gap)).toBeTruthy()
      expect(rooms.connections.length - rooms.rooms.length + 1).toBe(d.params.loops)
      const town = solve(prepare({ ...v, seed }))
      expect(town.village.plots.length).toBe(v.params.buildings)
      expect(town.village.plots.filter(p => p.kind === EBgsVillageBuilding.Workshop).length).toBe(v.params.workshops)
      expect(town.cells.filter(k => k === Tile.Bridge).length).toBe(v.village.riverWidth)
    }
  }
})

test('Exported JSON replays after a work or bridge refusal and other profiles pass through', async () => {
  for (const preset of [dungeon, village]) {
    const request = prepare(preset)
    const layout = solve(request)
    expect(kernel.generate({ ...request, workLimit: 1 }).error.code).toBe(EBgsDenial.WorkLimit)
    expect(solve(JSON.parse(JSON.stringify(request)))).toEqual(layout)
    expect(prepare(structuredClone(preset))).toEqual(request)
    expect(solve(prepare({ ...preset, seed: 1 })).cells).not.toEqual(layout.cells)
  }
  const narrow = structuredClone(village)
  narrow.village.bridgeBudget = 1
  expect(kernel.generate(prepare(narrow)).ok).toBe(0)
  expect(solve(prepare(village)).village).toBeTruthy()
  const realm = await fixture('realm')
  expect(prepare(realm)).toBe(realm)
  expect(defaults(realm)).toBe(realm)
})

test('The same prepared rooms support the flooded Cave profile', () => {
  for (const seed of seeds) {
    const raw = { ...prepare({ ...dungeon, seed }), profile: EBgsProfile.Cave, flooding: 20 }
    const layout = solve(raw)
    expect(layout.cells.includes(Tile.Water)).toBeTruthy()
    const dry = explore(layout, [Tile.Room, Tile.Passage, Tile.Door])
    for (const { position, width, height } of layout.rooms) {
      const a = position.a + Math.floor(width / 2), b = position.b + Math.floor(height / 2)
      expect(dry.has(b * layout.width + a)).toBeTruthy()
    }
  }
})

test('Village 0 has two distinct doors sharing one approach', () => {
  const { plots } = solve(prepare({ ...village, seed: 0 })).village
  const shared = plots.filter(p => p.approach.a === 23 && p.approach.b === 11)
  expect(shared.map(p => [p.id, p.door.a, p.door.b])).toEqual([[5, 23, 10], [7, 23, 12]])
  expect(shared[0].interiorSeed).not.toBe(shared[1].interiorSeed)
})

test('City 127 connects its overview, district streets and both ends of each seam', async () => {
  const raw = await fixture('city')
  const overview = solve(raw)
  const roads = explore(overview, [Tile.Road])
  const index = (layout, cell) => cell.b * layout.width + cell.a
  const districts = new Map()
  for (const { id, marker, arrival } of overview.city.districts) {
    expect(roads.has(index(overview, marker))).toBeTruthy()
    const local = solve({ ...raw, city: { ...raw.city, district: id } })
    const street = explore(local, [Tile.Road])
    expect(local.city.seams).toEqual(overview.city.seams)
    expect(street.has(index(local, arrival))).toBeTruthy()
    expect(local.city.blocks.every(block => street.has(index(local, block.frontage)))).toBeTruthy()
    districts.set(id, cell => street.has(index(local, cell)))
  }
  for (const seam of overview.city.seams) {
    expect(districts.get(seam.west)(seam.westCell)).toBeTruthy()
    expect(districts.get(seam.east)(seam.eastCell)).toBeTruthy()
  }
})

test('Realm 2024 has a shared bottleneck even with alternate routes enabled', async () => {
  const realm = solve(await fixture('realm'))
  const index = cell => cell.b * realm.width + cell.a
  const kinds = [Tile.Road, Tile.Bridge]
  const roads = explore(realm, kinds)
  expect(realm.realm.sites.every(s => roads.has(index(s.cell)))).toBeTruthy()
  const cut = index({ a: 46, b: 35 })
  const routes = realm.realm.routes.filter(r => r.path.some(p => index(p) === cut))
  expect(routes.map(r => r.id)).toEqual([2, 9])
  const open = reachable(realm, kinds, cut)
  expect(realm.realm.sites.filter(s => !open.has(index(s.cell))).map(s => s.id)).toEqual([2])
})

test('Dungeon grows wings around a hall while Cave cuts a distinct ring',()=>{
  const shapes=new Set()
  for (const seed of seeds) {
    const dungeonPlan=prepare({...dungeon,seed})
    const cavePlan=prepare({...dungeon,seed,profile:EBgsProfile.Cave,flooding:20})
    expect(dungeonPlan.rooms).not.toEqual(cavePlan.rooms)
    const dungeonLayout=solve(dungeonPlan)
    const {rooms,connections}=dungeonLayout
    const degree=r=>connections.filter(c=>c.from===r.id||c.to===r.id).length
    expect(degree(rooms.find(r=>r.role===1))).toBe(1)
    expect(degree(rooms.find(r=>r.role===2))).toBe(1)
    const hall=rooms.find(r=>degree(r)>=3 && r.width>=13)
    expect(hall).toBeTruthy()
    expect(rooms.some(r=>degree(r)===1 && r.width*r.height*2<=hall.width*hall.height)).toBeTruthy()
    const caveLayout=solve(cavePlan)
    expect(caveLayout.rooms.length).toBe(cavePlan.rooms.length)
    expect(caveLayout.connections.length).toBe(caveLayout.rooms.length-1)
    expect(caveLayout.connections.filter(c=>c.from===caveLayout.rooms[0].id||c.to===caveLayout.rooms[0].id).length).toBe(1)
    expect(caveLayout.connections.filter(c=>c.from===caveLayout.rooms.at(-1).id||c.to===caveLayout.rooms.at(-1).id).length).toBe(1)
    shapes.add(connections.map(c=>c.from+'-'+c.to).join(','))
    shapes.add('cave:'+caveLayout.connections.map(c=>c.from+'-'+c.to).join(','))
  }
  expect(shapes.size>100).toBeTruthy()
})
