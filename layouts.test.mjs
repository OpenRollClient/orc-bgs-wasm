import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { initializeBgs, EBgsCellKind as Tile, EBgsProfile, EBgsDenial, EBgsVillageBuilding } from './docs/bgs/index.js'
import { defaults, prepare, settings } from './docs/layouts.js'

const read = name => readFile(new URL('./docs/' + name, import.meta.url))
const fixture = async name => defaults(JSON.parse(await read('fixtures/' + name + '-v1.json')))
const dungeon = await fixture('dungeon')
const village = await fixture('village')
const { kernel } = await initializeBgs(await read('bgs/kernel.wasm'))
const seeds = [0, 1, 73, 1562736246, 0xffffffff, ...Array.from({ length: 96 }, (_, i) => Math.imul(i + 1, 0x9e3779b9) >>> 0)]

function solve(raw) {
  assert.ok(!('params' in raw))
  const result = kernel.generate(raw)
  assert.equal(result.ok, 1, 'Seed ' + raw.seed + ' ' + result.error?.message)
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
  assert.equal(reached.size, layout.cells.filter(kind => kinds.includes(kind)).length)
  return reached
}

test('Dungeon has short traversable routes, loops and branches at every tested seed', () => {
  for (const seed of seeds) {
    const request = prepare({ ...dungeon, seed })
    const layout = solve(request)
    const { rooms, connections, cells } = layout
    assert.deepEqual(rooms, request.rooms)
    assert.equal(rooms.length, dungeon.params.count)
    assert.equal(connections.length - rooms.length + 1, dungeon.params.loops)
    const degree = rooms.map(room => connections.filter(c => c.from === room.id || c.to === room.id).length)
    assert.ok(degree.filter(d => d === 1).length >= 2)
    assert.ok(degree.some(d => d >= 3))
    assert.ok(connections.every(c => c.path.length <= 9))
    const reached = explore(layout, [Tile.Room, Tile.Passage, Tile.Door])
    assert.ok(reached.size > cells.length * 0.2)
  }
})

test('Village roads reach every entrance on both banks through the central bridge', () => {
  for (const seed of seeds) {
    const request = prepare({ ...village, seed })
    const layout = solve(request)
    const { width, height, cells } = layout
    const { plots } = layout.village
    assert.equal(plots.length, 12)
    assert.equal(plots.filter(p => p.kind === EBgsVillageBuilding.Workshop).length, 3)
    assert.ok(new Set(plots.map(p => p.footprint.width)).size > 1)
    assert.ok(plots.some(p => p.door.a < width / 2))
    assert.ok(plots.some(p => p.door.a > width / 2))
    const road = explore(layout, [Tile.Road, Tile.Bridge])
    assert.ok(plots.every(p => road.has(p.approach.b * width + p.approach.a)))
    assert.equal(cells.filter(k => k === Tile.Bridge).length, request.village.riverWidth)
    assert.ok(cells.some((k, i) => k === Tile.Bridge && Math.abs(Math.floor(i / width) - height / 2) < 2))
    assert.ok(cells.filter(k => k === Tile.Plot).length >= 120)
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
      assert.equal(rooms.rooms.length, d.params.count)
      assert.ok(rooms.rooms.every(r => Math.min(r.width, r.height) >= d.params.size))
      assert.ok(rooms.connections.every(c => c.path.length >= d.params.gap))
      assert.equal(rooms.connections.length - rooms.rooms.length + 1, d.params.loops)
      const town = solve(prepare({ ...v, seed }))
      assert.equal(town.village.plots.length, v.params.buildings)
      assert.equal(town.village.plots.filter(p => p.kind === EBgsVillageBuilding.Workshop).length, v.params.workshops)
      assert.equal(town.cells.filter(k => k === Tile.Bridge).length, v.village.riverWidth)
    }
  }
})

test('Exported JSON replays after a work or bridge refusal and other profiles pass through', async () => {
  for (const preset of [dungeon, village]) {
    const request = prepare(preset)
    const layout = solve(request)
    assert.equal(kernel.generate({ ...request, workLimit: 1 }).error.code, EBgsDenial.WorkLimit)
    assert.deepEqual(solve(JSON.parse(JSON.stringify(request))), layout)
    assert.deepEqual(prepare(structuredClone(preset)), request)
    assert.notDeepEqual(solve(prepare({ ...preset, seed: 1 })).cells, layout.cells)
  }
  const narrow = structuredClone(village)
  narrow.village.bridgeBudget = 1
  assert.equal(kernel.generate(prepare(narrow)).ok, 0)
  assert.ok(solve(prepare(village)).village)
  const realm = await fixture('realm')
  assert.equal(prepare(realm), realm)
  assert.equal(defaults(realm), realm)
})

test('The same prepared rooms support the flooded Cave profile', () => {
  for (const seed of seeds) {
    const raw = { ...prepare({ ...dungeon, seed }), profile: EBgsProfile.Cave, flooding: 20 }
    const layout = solve(raw)
    assert.ok(layout.cells.includes(Tile.Water))
    const dry = explore(layout, [Tile.Room, Tile.Passage, Tile.Door])
    for (const { position, width, height } of layout.rooms) {
      const a = position.a + Math.floor(width / 2), b = position.b + Math.floor(height / 2)
      assert.ok(dry.has(b * layout.width + a))
    }
  }
})

test('Village 0 has two distinct doors sharing one approach', () => {
  const { plots } = solve(prepare({ ...village, seed: 0 })).village
  const shared = plots.filter(p => p.approach.a === 23 && p.approach.b === 11)
  assert.deepEqual(shared.map(p => [p.id, p.door.a, p.door.b]), [[5, 23, 10], [7, 23, 12]])
  assert.notEqual(shared[0].interiorSeed, shared[1].interiorSeed)
})

test('City 127 connects its overview, district streets and both ends of each seam', async () => {
  const raw = await fixture('city')
  const overview = solve(raw)
  const roads = explore(overview, [Tile.Road])
  const index = (layout, cell) => cell.b * layout.width + cell.a
  const districts = new Map()
  for (const { id, marker, arrival } of overview.city.districts) {
    assert.ok(roads.has(index(overview, marker)))
    const local = solve({ ...raw, city: { ...raw.city, district: id } })
    const street = explore(local, [Tile.Road])
    assert.deepEqual(local.city.seams, overview.city.seams)
    assert.ok(street.has(index(local, arrival)))
    assert.ok(local.city.blocks.every(block => street.has(index(local, block.frontage))))
    districts.set(id, cell => street.has(index(local, cell)))
  }
  for (const seam of overview.city.seams) {
    assert.ok(districts.get(seam.west)(seam.westCell))
    assert.ok(districts.get(seam.east)(seam.eastCell))
  }
})

test('Realm 2024 has a shared bottleneck even with alternate routes enabled', async () => {
  const realm = solve(await fixture('realm'))
  const index = cell => cell.b * realm.width + cell.a
  const kinds = [Tile.Road, Tile.Bridge]
  const roads = explore(realm, kinds)
  assert.ok(realm.realm.sites.every(s => roads.has(index(s.cell))))
  const cut = index({ a: 46, b: 35 })
  const routes = realm.realm.routes.filter(r => r.path.some(p => index(p) === cut))
  assert.deepEqual(routes.map(r => r.id), [2, 9])
  const open = reachable(realm, kinds, cut)
  assert.deepEqual(realm.realm.sites.filter(s => !open.has(index(s.cell))).map(s => s.id), [2])
})

test('Dungeon and Cave grow distinct wings around halls with smaller terminal chambers',()=>{
  const shapes=new Set()
  for (const seed of seeds) {
    const dungeonPlan=prepare({...dungeon,seed})
    const cavePlan=prepare({...dungeon,seed,profile:EBgsProfile.Cave,flooding:20})
    assert.notDeepEqual(dungeonPlan.rooms,cavePlan.rooms)
    for (const plan of [dungeonPlan,cavePlan]) {
      const {rooms,connections}=solve(plan)
      const degree=r=>connections.filter(c=>c.from===r.id||c.to===r.id).length
      assert.equal(degree(rooms.find(r=>r.role===1)),1)
      assert.equal(degree(rooms.find(r=>r.role===2)),1)
      const hall=rooms.find(r=>degree(r)>=3 && r.width>=13)
      assert.ok(hall)
      assert.ok(rooms.some(r=>degree(r)===1 && r.width*r.height*2<=hall.width*hall.height))
      shapes.add(connections.map(c=>c.from+'-'+c.to).join(','))
    }
  }
  assert.ok(shapes.size>100)
})
