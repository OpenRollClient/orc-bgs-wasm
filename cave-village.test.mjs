import { test, expect } from 'bun:test'
import { initializeBgs, EBgsCellKind as Tile, EBgsVillageBuilding } from './docs/bgs/index.js'
import {
  initialize, requestFor, describe as describeFloor, options,
  planVillageGeography, resolveVillageGeography, VILLAGE_GEOGRAPHY, VILLAGE_GEOGRAPHY_NAMES,
} from './docs/adventure.js'
import { caveObjective, sculptCave } from './docs/cave.js'
import { caveCellColors, jailBarGeometry, scene, villageTerrainPalette } from './docs/scene.js'

const root = import.meta.dir
const docs = name => Bun.file(new URL('./docs/' + name, import.meta.url))
const dungeonFixture = await docs('fixtures/dungeon-v1.json').json()
const villageFixture = await docs('fixtures/village-v1.json').json()
const { kernel } = await initializeBgs(await docs('bgs/kernel.wasm').arrayBuffer())

function solve(request) {
  const result = kernel.generate(request)
  expect(result.ok).toBe(1)
  return result.layout
}
function dryReachable(layout) {
  const w = layout.width
  const start = layout.entrance.cell.b * w + layout.entrance.cell.a
  const seen = new Set([start])
  for (const i of seen) {
    for (const j of [i - 1, i + 1, i - w, i + w]) {
      if (j < 0 || j >= layout.cells.length) continue
      if (Math.abs((i % w) - (j % w)) > 1) continue
      if ([Tile.Room, Tile.Passage, Tile.Door].includes(layout.cells[j])) seen.add(j)
    }
  }
  return seen
}

test('Cave sculpting is deterministic, organic, dry-safe and carries the FER objective', () => {
  const variants = new Map()
  for (let seed = 0; seed < 8; seed++) {
    for (let id = 1; id <= 16; id++) {
      const objective = caveObjective(seed, id)
      variants.set(objective.key, objective)
    }
  }
  const seedVariants = new Map()
  for (const seed of [0, 23, 73, 1562736246, 4294967295]) {
    const form = initialize(structuredClone(dungeonFixture), 'Cave')
    form.seed = seed
    const request = requestFor(form, 'Cave')
    const raw = solve(request)
    const before = Array.from(raw.cells)
    const sculpted = sculptCave(raw, seed)
    expect(Array.from(raw.cells)).toEqual(before)
    expect(sculptCave(sculpted, seed)).toBe(sculpted)
    const beforeDry = before.filter(k => [Tile.Room, Tile.Passage, Tile.Door].includes(k)).length
    const afterDry = Array.from(sculpted.cells).filter(k => [Tile.Room, Tile.Passage, Tile.Door].includes(k)).length
    expect(afterDry).toBeGreaterThan(beforeDry)
    const reached = dryReachable(sculpted)
    for (const room of sculpted.rooms) {
      const cell = sculpted.cells[(room.position.b + Math.floor(room.height / 2)) * sculpted.width +
        room.position.a + Math.floor(room.width / 2)]
      expect([Tile.Room, Tile.Passage, Tile.Door]).toContain(cell)
      expect(reached.has((room.position.b + Math.floor(room.height / 2)) * sculpted.width +
        room.position.a + Math.floor(room.width / 2))).toBe(true)
    }

    const description = describeFloor(sculpted, request, 'Cave', form)
    const level = description.levels[0]
    const fer = level.finalEncounter
    const finalRoom = level.rooms.find(room => room.id === fer.roomId)
    const expected = caveObjective(request.seed, finalRoom.id)
    expect(finalRoom.role).toBe(2)
    expect(finalRoom.purpose).toBe(expected.purpose)
    expect(finalRoom.objective).toBe(expected.key)
    expect(fer.objective).toBe(expected.key)
    expect(fer.label).toBe(expected.purpose)
    expect(fer.combat).toBe(expected.combat)
    expect(fer.cell).toEqual({
      a: finalRoom.position.a + Math.floor(finalRoom.width / 2),
      b: finalRoom.position.b + Math.floor(finalRoom.height / 2),
    })
    expect(fer.returnCell).toEqual(sculpted.entrance.cell)
    expect(reached.has(fer.cell.b * sculpted.width + fer.cell.a)).toBe(true)
    seedVariants.set(fer.objective, fer)
    const own = level.placements.filter(p => p.roomId === finalRoom.id)
    expect(own.some(p => p.kind === 'interaction')).toBe(true)
    for (const kind of expected.props.filter(k => k !== 'interaction' && k !== expected.creature)) {
      expect(own.some(p => p.kind === kind)).toBe(true)
    }
    expect(own.some(p => p.kind === 'beast')).toBe(expected.combat)
    expect(level.placements.some(p => p.kind === 'interaction' && p.category === 'entity')).toBe(true)
  }
  expect(new Set([...variants.values()].map(v => v.key))).toEqual(new Set([
    'puzzle', 'rescue', 'treasure', 'special', 'trap', 'creature', 'boss',
  ]))
  for (const objective of variants.values()) {
    if (objective.combat) expect(objective.creature).toBeTruthy()
    else expect(objective.creature).toBeUndefined()
  }
  expect(seedVariants.size).toBeGreaterThan(0)
})

test('Cave renderer uses natural stone and throats without dungeon doors or rugs', () => {
  const form = initialize(structuredClone(dungeonFixture), 'Cave')
  form.seed = 73
  const request = requestFor(form, 'Cave')
  const layout = sculptCave(solve(request), request.seed)
  const level = describeFloor(layout, request, 'Cave', form).levels[0]
  expect(layout.cells.includes(Tile.Door)).toBe(true)
  const fills = []
  const originalDocument = globalThis.document
  globalThis.document = {
    createElement() {
      const state = {}
      const gradient = { addColorStop() {} }
      const ctx = new Proxy(state, {
        get(target, prop) {
          if (prop in target) return target[prop]
          if (prop === 'createRadialGradient' || prop === 'createLinearGradient') return () => gradient
          if (prop === 'measureText') return text => ({ width: String(text).length * 7 })
          return (...args) => {
            if (['fillRect', 'fill', 'stroke'].includes(prop)) fills.push(target.fillStyle)
          }
        },
        set(target, prop, value) { target[prop] = value; return true },
      })
      return { width: 0, height: 0, getContext: () => ctx }
    },
  }
  try {
    for (const elevation of [90, 42]) {
      fills.length = 0
      const board = scene(layout, 0, 30, elevation, { walls: 'Basalt', floor: 'Slate', ceiling: 'Rock canopy' }, level)
      expect(board.image.width).toBeGreaterThan(0)
      expect(fills).toContain(caveCellColors[1])
      expect(fills).toContain(caveCellColors[3])
      expect(fills).not.toContain('#fcac4c')
      expect(fills).not.toContain('#e0a15c')
      expect(fills).not.toContain('#6b432a')
      // Cave rooms never receive the rug fills used by built rooms.
      expect(fills).not.toContain('#912939')
    }
  } finally {
    if (originalDocument === undefined) delete globalThis.document
    else globalThis.document = originalDocument
  }
})

test('Village controls expose Auto and every geological setting with distinct terrain', () => {
  const control = options.Village.find(row => row[1] === 'village.geography')
  expect(control).toBeTruthy()
  expect(control[2]).toEqual([...VILLAGE_GEOGRAPHY_NAMES])
  expect(VILLAGE_GEOGRAPHY_NAMES).toEqual(['Auto', 'Inland', 'River', 'Lake', 'Coast', 'Beach'])
  expect(initialize(structuredClone(villageFixture), 'Village').village.geography).toBe(VILLAGE_GEOGRAPHY.Auto)
  expect(resolveVillageGeography(73, VILLAGE_GEOGRAPHY.Auto)).toBe(VILLAGE_GEOGRAPHY.River)

  const layouts = new Map()
  const terrain = new Map()
  for (const name of VILLAGE_GEOGRAPHY_NAMES) {
    const form = initialize(structuredClone(villageFixture), 'Village')
    form.seed = 73
    form.village.geography = VILLAGE_GEOGRAPHY[name]
    const request = requestFor(form, 'Village')
    const layout = solve(request)
    layouts.set(name, layout)
    const plan = planVillageGeography({
      width: layout.width, height: layout.height, seed: request.seed,
      geography: VILLAGE_GEOGRAPHY[name], riverWidth: form.village.riverWidth,
      bridgeBudget: form.village.bridgeBudget,
    })
    terrain.set(name, plan)
    expect(layout.width).toBe(plan.width)
    expect(layout.height).toBe(plan.height)
    expect(plan.requested).toBe(VILLAGE_GEOGRAPHY[name])
    expect(plan.name).toBe(name === 'Auto' ? 'river' : name.toLowerCase())
    expect(layout.village.plots.length).toBe(12)
    expect(layout.village.plots.filter(p => p.kind === EBgsVillageBuilding.Workshop).length).toBe(3)
    for (const plot of layout.village.plots) {
      const approval = layout.cells[plot.approach.b * layout.width + plot.approach.a]
      expect([Tile.Road, Tile.Bridge]).toContain(approval)
    }
  }
  expect(Array.from(layouts.get('Auto').cells)).toEqual(Array.from(layouts.get('River').cells))
  expect(Array.from(layouts.get('Inland').cells)).not.toEqual(Array.from(layouts.get('Lake').cells))

  const inland = layouts.get('Inland')
  expect(inland.cells.includes(Tile.Water)).toBe(false)
  const inlandWells = [...inland.cells].map((kind, i) => kind === Tile.Blocked ? i : -1).filter(i => i >= 0)
  expect(inlandWells.length).toBe(1)
  expect(terrain.get('Inland').focal).toEqual({
    a: inlandWells[0] % inland.width, b: Math.floor(inlandWells[0] / inland.width),
  })

  const river = layouts.get('River')
  expect(river.cells.includes(Tile.Water)).toBe(true)
  expect(river.cells.includes(Tile.Bridge)).toBe(true)
  const riverWater = [...river.cells].filter(k => k === Tile.Water).length
  expect(riverWater).toBeGreaterThan(40)
  const riverTouches = (layout, predicate) => [...layout.cells].some((kind, i) =>
    kind === Tile.Water && predicate(i % layout.width, Math.floor(i / layout.width)))
  expect(riverTouches(river, (a, b) => a === 0) && riverTouches(river, (a, b) => a === river.width - 1) ||
    riverTouches(river, (a, b) => b === 0) && riverTouches(river, (a, b) => b === river.height - 1)).toBe(true)

  const lake = layouts.get('Lake')
  const lakeWater = [...lake.cells].filter(k => k === Tile.Water).length
  expect(lakeWater).toBeGreaterThan(40)
  expect([...lake.cells].some((kind, i) => kind === Tile.Water &&
    (i % lake.width === 0 || i % lake.width === lake.width - 1 ||
      Math.floor(i / lake.width) === 0 || Math.floor(i / lake.width) === lake.height - 1))).toBe(false)
  expect(lake.cells.filter(k => k === Tile.Blocked).length).toBeGreaterThan(0)

  const coast = layouts.get('Coast')
  const beach = layouts.get('Beach')
  expect([...coast.cells].some((kind, i) => kind === Tile.Water &&
    (i % coast.width === 0 || i % coast.width === coast.width - 1 ||
      Math.floor(i / coast.width) === 0 || Math.floor(i / coast.width) === coast.height - 1))).toBe(true)
  expect([...beach.cells].some((kind, i) => kind === Tile.Water &&
    (i % beach.width === 0 || i % beach.width === beach.width - 1 ||
      Math.floor(i / beach.width) === 0 || Math.floor(i / beach.width) === beach.height - 1))).toBe(true)
  expect(beach.cells.filter(k => k === Tile.Blocked).length)
    .toBeGreaterThan(coast.cells.filter(k => k === Tile.Blocked).length)

  const palettes = VILLAGE_GEOGRAPHY_NAMES.slice(1).map(name => villageTerrainPalette(name))
  const expectedNames = ['Well', 'Riverbank', 'Lakeshore', 'Shoreline', 'Sand shoreline']
  expect(new Set(palettes.map(p => p.blocked)).size).toBeGreaterThan(2)
  expect(palettes.map(p => p.blockedName)).toEqual(expectedNames)
  expect(palettes.map(p => p.waterName)).toEqual(['Water', 'Meandering river', 'Lake', 'Coast sea', 'Beach sea'])
})

test('Jail bars and cell-gate form one continuous boundary in both projections', () => {
  const form = initialize(structuredClone(dungeonFixture), 'Room')
  form.seed = 0
  form.params = { purpose: 2, width: 12, depth: 10, exit: 1 }
  const request = requestFor(form, 'Room')
  const layout = solve(request)
  const level = describeFloor(layout, request, 'Room', form).levels[0]
  const bars = level.placements.filter(p => p.kind === 'bars')
  const gates = level.placements.filter(p => p.kind === 'cell-gate')
  expect(bars.length).toBeGreaterThanOrEqual(2)
  expect(gates.length).toBeGreaterThanOrEqual(1)
  expect(gates.every(gate => gate.gate === true)).toBe(true)
  expect(level.placements.some(p => p.kind === 'bed')).toBe(true)
  expect(level.placements.filter(p => p.kind === 'key').length).toBe(gates.length)
  const plan = level.encounters.find(entry => entry.objective === 'jail')
  expect(plan.nodes.filter(node => node.role === 'gate').length).toBe(gates.length)
  expect(plan.nodes.filter(node => node.role === 'key').length).toBe(gates.length)

  const geometry = jailBarGeometry(level)
  expect(geometry.size).toBe(bars.length + gates.length)
  const segments = []
  for (const p of [...bars, ...gates]) {
    const info = geometry.get(p.cell.a + ',' + p.cell.b)
    expect(info).toBeTruthy()
    expect(['h', 'v']).toContain(info.axis)
    if (info.axis === 'h') {
      const y = p.cell.b + (info.side === 'bottom' ? 1 : 0)
      segments.push([[p.cell.a, y], [p.cell.a + 1, y]])
    } else {
      const x = p.cell.a + (info.side === 'right' ? 1 : 0)
      segments.push([[x, p.cell.b], [x, p.cell.b + 1]])
    }
  }
  const key = ([a, b]) => a + ',' + b
  const groups = new Map()
  for (const p of [...bars, ...gates]) {
    const id = p.cellId ?? 'cell'
    if (!groups.has(id)) groups.set(id, [])
    groups.get(id).push(p)
  }
  expect(groups.size).toBeGreaterThanOrEqual(2)
  for (const group of groups.values()) {
    const groupSegments = group.map(p => {
      const info = geometry.get(p.cell.a + ',' + p.cell.b)
      if (info.axis === 'h') {
        const y = p.cell.b + (info.side === 'bottom' ? 1 : 0)
        return [[p.cell.a, y], [p.cell.a + 1, y]]
      }
      const x = p.cell.a + (info.side === 'right' ? 1 : 0)
      return [[x, p.cell.b], [x, p.cell.b + 1]]
    })
    const graph = new Map()
    for (const [start, end] of groupSegments) {
      const a = key(start), b = key(end)
      if (!graph.has(a)) graph.set(a, new Set())
      if (!graph.has(b)) graph.set(b, new Set())
      graph.get(a).add(b)
      graph.get(b).add(a)
    }
    expect(graph.size).toBeGreaterThanOrEqual(4)
    expect(groupSegments.length).toBe(group.length)
    for (const p of group) expect(geometry.get(p.cell.a + ',' + p.cell.b).gate).toBe(p.kind === 'cell-gate' || !!p.gate)
  }
  expect(new Set(segments.map(([[a, b], [c, d]]) => a === c ? 'v' : 'h')).size).toBe(2)

  const captures = []
  const originalDocument = globalThis.document
  globalThis.document = {
    createElement() {
      const state = {}
      const gradient = { addColorStop() {} }
      const ctx = new Proxy(state, {
        get(target, prop) {
          if (prop in target) return target[prop]
          if (prop === 'createRadialGradient') return () => gradient
          if (prop === 'createLinearGradient') return () => gradient
          return (...args) => {
            if (prop === 'fillRect') captures.push(target.fillStyle)
          }
        },
        set(target, prop, value) { target[prop] = value; return true },
      })
      return { width: 0, height: 0, getContext: () => ctx }
    },
  }
  try {
    for (const elevation of [90, 42]) {
      const board = scene(layout, 0, 30, elevation, { walls: 'Masonry', floor: 'Flagstone', ceiling: 'Flat plaster' }, level)
      expect(board.image.width).toBeGreaterThan(0)
      expect(board.image.height).toBeGreaterThan(0)
      expect(board.at(level.entry.a, level.entry.b)).toBe(Tile.Room)
    }
    for (const name of VILLAGE_GEOGRAPHY_NAMES) {
      const formV = initialize(structuredClone(villageFixture), 'Village')
      formV.seed = 73
      formV.village.geography = VILLAGE_GEOGRAPHY[name]
      const req = requestFor(formV, 'Village')
      const lay = solve(req)
      const plan = planVillageGeography({
        width: lay.width, height: lay.height, seed: req.seed, geography: VILLAGE_GEOGRAPHY[name],
        riverWidth: formV.village.riverWidth, bridgeBudget: formV.village.bridgeBudget,
      })
      const info = { name: plan.name, focal: plan.focal }
      for (const elevation of [90, 42]) {
        captures.length = 0
        const board = scene(lay, 0, 30, elevation, { walls: 'Masonry', floor: 'Flagstone', ceiling: 'Flat plaster' },
          { rooms: [], placements: [] }, info)
        expect(board.image.width).toBeGreaterThan(0)
        if (name === 'Inland') expect(captures).toContain('#8a8076')
        else expect(captures).toContain(villageTerrainPalette(name).blocked)
      }
    }
  } finally {
    if (originalDocument === undefined) delete globalThis.document
    else globalThis.document = originalDocument
  }
})

test('Generated cave and village requests replay through docs/generate.mjs', async () => {
  const runId = crypto.randomUUID()
  const requestPaths = []
  try {
    const cases = [
      ['cave', (() => {
        const form = initialize(structuredClone(dungeonFixture), 'Cave')
        form.seed = 73
        return requestFor(form, 'Cave')
      })()],
      ['village', (() => {
        const form = initialize(structuredClone(villageFixture), 'Village')
        form.seed = 73
        form.village.geography = VILLAGE_GEOGRAPHY.Beach
        return requestFor(form, 'Village')
      })()],
    ]
    for (const [name, request] of cases) {
      const path = root + '/.replay-' + runId + '-' + name + '.json'
      requestPaths.push(path)
      await Bun.write(path, JSON.stringify(request))
      const expected = sculptCave(solve(request), request.seed)
      const expectedJson = JSON.parse(JSON.stringify(expected, (_, v) => v instanceof Uint8Array ? Array.from(v) : v))
      const proc = Bun.spawnSync({
        cmd: ['bun', 'docs/generate.mjs', path],
        cwd: root, stdout: 'pipe', stderr: 'pipe',
      })
      expect(proc.exitCode).toBe(0)
      const replayed = JSON.parse(proc.stdout.toString())
      expect(replayed).toEqual(expectedJson)
      expect(replayed.width).toBe(expected.width)
      expect(JSON.stringify(sculptCave(solve(request), request.seed))).toBe(JSON.stringify(expected))
    }
  } finally {
    for (const path of requestPaths) {
      const file = Bun.file(path)
      if (await file.exists()) await file.delete()
    }
  }
})

test('Village water is organic, connected and keeps full-width river fords', () => {
  const connected = cells => {
    if (cells.length === 0) return true
    const set = new Set(cells.map(c => c.a + ',' + c.b))
    const start = cells[0].a + ',' + cells[0].b
    const seen = new Set([start])
    const queue = [start]
    for (const key of queue) {
      const [a, b] = key.split(',').map(Number)
      for (const [x, y] of [[a + 1, b], [a - 1, b], [a, b + 1], [a, b - 1]]) {
        const next = x + ',' + y
        if (set.has(next) && !seen.has(next)) {
          seen.add(next)
          queue.push(next)
        }
      }
    }
    return seen.size === set.size
  }

  for (const seed of [0, 73]) {
    const river = planVillageGeography({ width: 52, height: 44, seed, geography: VILLAGE_GEOGRAPHY.River, riverWidth: 2, bridgeBudget: 2 })
    expect(connected(river.water)).toBe(true)
    const water = new Set(river.water.map(c => c.a + ',' + c.b))
    const vertical = river.water.some(c => c.b === 0) && river.water.some(c => c.b === 43)
    const length = vertical ? 44 : 52
    const perpendicular = vertical ? 52 : 44
    const widths = []
    for (let t = 0; t < length; t++) {
      let min = Infinity
      let max = -Infinity
      for (let q = 0; q < perpendicular; q++) {
        const a = vertical ? q : t
        const b = vertical ? t : q
        if (!water.has(a + ',' + b)) continue
        min = Math.min(min, q)
        max = Math.max(max, q)
      }
      widths.push(max - min + 1)
    }
    expect(Math.min(...widths)).toBe(2)
    expect(Math.max(...widths)).toBeGreaterThan(2)

    const lake = planVillageGeography({ width: 52, height: 44, seed, geography: VILLAGE_GEOGRAPHY.Lake, riverWidth: 2, bridgeBudget: 2 })
    expect(connected(lake.water)).toBe(true)
    expect(lake.water.some(c => c.a === 0 || c.b === 0 || c.a === 51 || c.b === 43)).toBe(false)
    const lakeWater = new Set(lake.water.map(c => c.a + ',' + c.b))
    const minA = Math.min(...lake.water.map(c => c.a))
    const maxA = Math.max(...lake.water.map(c => c.a))
    const minB = Math.min(...lake.water.map(c => c.b))
    const maxB = Math.max(...lake.water.map(c => c.b))
    let symmetric = true
    for (const cell of lake.water) if (!lakeWater.has(minA + maxA - cell.a + ',' + (minB + maxB - cell.b))) symmetric = false
    expect(symmetric).toBe(false)

    for (const beachName of ['Coast', 'Beach']) {
      const coast = planVillageGeography({ width: 52, height: 44, seed, geography: VILLAGE_GEOGRAPHY[beachName], riverWidth: 2, bridgeBudget: 2 })
      expect(connected(coast.water)).toBe(true)
      expect(coast.water.some(c => c.a === 0 || c.b === 0 || c.a === 51 || c.b === 43)).toBe(true)
      const counts = [0, 0, 0, 0]
      for (const cell of coast.water) {
        if (cell.b === 0) counts[0]++
        if (cell.a === 51) counts[1]++
        if (cell.b === 43) counts[2]++
        if (cell.a === 0) counts[3]++
      }
      const side = counts.indexOf(Math.max(...counts))
      const seaWater = new Set(coast.water.map(c => c.a + ',' + c.b))
      const parallel = side === 0 || side === 2 ? 52 : 44
      const depthLimit = side === 0 || side === 2 ? 44 : 52
      const depths = []
      for (let t = 0; t < parallel; t++) {
        let depth = 0
        while (depth < depthLimit) {
          const [a, b] = side === 0 ? [t, depth] : side === 1 ? [51 - depth, t] : side === 2 ? [t, 43 - depth] : [depth, t]
          if (!seaWater.has(a + ',' + b)) break
          depth++
        }
        depths.push(depth)
      }
      expect(Math.min(...depths)).toBe(1)
      expect(Math.max(...depths)).toBeGreaterThan(1)
      let extrema = 0
      for (let i = 1; i < depths.length - 1; i++) {
        if ((depths[i] > depths[i - 1] && depths[i] >= depths[i + 1]) ||
            (depths[i] < depths[i - 1] && depths[i] <= depths[i + 1])) extrema++
      }
      expect(extrema).toBeGreaterThanOrEqual(4)
    }
  }
})

test('Jail geometry uses each cell boundary, L corners, connected walls and oriented open gates', () => {
  const form = initialize(structuredClone(dungeonFixture), 'Room')
  form.seed = 0
  form.params = { purpose: 2, width: 10, depth: 10, exit: 1 }
  const request = requestFor(form, 'Room')
  const layout = solve(request)
  const level = describeFloor(layout, request, 'Room', form).levels[0]
  const geometry = jailBarGeometry(level)
  const barriers = level.placements.filter(p => p.kind === 'bars' || p.kind === 'cell-gate')
  const gate = barriers.find(p => p.kind === 'cell-gate')
  const openGeometry = jailBarGeometry(level, new Set([gate.cell.a + ',' + gate.cell.b]))
  expect(openGeometry.get(gate.cell.a + ',' + gate.cell.b).open).toBe(true)
  expect([...openGeometry.values()].filter(info => info.open).length).toBe(1)

  const groups = new Map()
  for (const p of barriers) {
    const info = geometry.get(p.cell.a + ',' + p.cell.b)
    expect(info.segments.length).toBeGreaterThanOrEqual(1)
    expect(info.segments.length).toBe(info.corner ? 2 : 1)
    if (!groups.has(p.cellId)) groups.set(p.cellId, [])
    groups.get(p.cellId).push({ p, info })
  }
  expect(groups.size).toBeGreaterThanOrEqual(2)
  for (const [cellId, items] of groups) {
    const edges = []
    let corners = 0
    for (const { p, info } of items) {
      if (info.corner) corners++
      if (info.gate) expect(info.segments.length).toBe(1)
      for (const { axis, side } of info.segments) {
        if (axis === 'h') {
          const y = p.cell.b + (side === 'bottom' ? 1 : 0)
          edges.push([[p.cell.a, y], [p.cell.a + 1, y]])
        } else {
          const x = p.cell.a + (side === 'right' ? 1 : 0)
          edges.push([[x, p.cell.b], [x, p.cell.b + 1]])
        }
      }
    }
    expect(corners).toBeGreaterThanOrEqual(1)
    expect(edges.length).toBe(items.length + corners)
    const adj = new Map()
    const key = ([a, b]) => a + ',' + b
    for (const [a, b] of edges) {
      const ka = key(a), kb = key(b)
      if (!adj.has(ka)) adj.set(ka, new Set())
      if (!adj.has(kb)) adj.set(kb, new Set())
      adj.get(ka).add(kb); adj.get(kb).add(ka)
    }
    // Every fence segment in one cell joins the next at shared endpoints.
    const seen = new Set()
    const queue = [key(edges[0][0])]
    seen.add(queue[0])
    while (queue.length) {
      const cur = queue.shift()
      for (const next of adj.get(cur) ?? []) if (!seen.has(next)) { seen.add(next); queue.push(next) }
    }
    expect(seen.size).toBe(adj.size)
    expect(adj.size).toBeGreaterThanOrEqual(7)
    // Closed gate keeps the wall line; open gate records open only for that cell.
    expect(items.filter(({ info }) => info.gate).length).toBe(1)
  }
})
