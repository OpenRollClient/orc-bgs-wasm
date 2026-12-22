// Procedural village geography. The solver consumes the explicit water and
// blocked masks; this module only designs terrain and dry road anchors.
export const VILLAGE_GEOGRAPHY = Object.freeze({
  Auto: 0,
  Inland: 1,
  River: 2,
  Lake: 3,
  Coast: 4,
  Beach: 5,
})

export const VILLAGE_GEOGRAPHY_NAMES = Object.freeze(['Auto', 'Inland', 'River', 'Lake', 'Coast', 'Beach'])

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value))
}

function random(seed) {
  let state = seed >>> 0
  return n => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = Math.imul(state ^ (state >>> 15), state | 1)
    t = t + Math.imul(t ^ (t >>> 7), t | 61)
    const value = ((t ^ (t >>> 14)) >>> 0) / 4294967296
    return n === undefined ? value : Math.floor(value * n)
  }
}

function mix(seed, salt) {
  let x = (seed ^ salt) >>> 0
  x = Math.imul(x ^ (x >>> 16), 0x7feb352d) >>> 0
  x = Math.imul(x ^ (x >>> 15), 0x846ca68b) >>> 0
  return (x ^ (x >>> 16)) >>> 0
}

function parseGeography(value, fallback = 0) {
  if (value === undefined || value === null || value === '') return fallback
  if (typeof value === 'number') {
    if (!Number.isInteger(value) || value < 0 || value > 5) throw new RangeError('Use a village geography between Auto and Beach.')
    return value
  }
  if (typeof value !== 'string') throw new RangeError('Use a village geography name or number.')
  const index = VILLAGE_GEOGRAPHY_NAMES.findIndex(name => name.toLowerCase() === value.toLowerCase())
  if (index < 0) throw new RangeError('Use a village geography between Auto and Beach.')
  return index
}

export function resolveVillageGeography(seed, geography = 0) {
  const requested = parseGeography(geography)
  if (requested !== 0) return requested
  // Stable per-seed choice across all five supported settings. Seed 73 chooses
  // a river, matching the historical village fixture's default season.
  return 1 + (mix(seed >>> 0, 0) % 5)
}

function key(a, b) {
  return a + ',' + b
}

function addCell(set, a, b, width, height) {
  if (a < 0 || b < 0 || a >= width || b >= height) return
  set.add(key(a, b))
}

function cellFromKey(value) {
  const [a, b] = value.split(',').map(Number)
  return { a, b }
}

function sortedCells(set, width) {
  return [...set]
    .map(cellFromKey)
    .sort((left, right) => left.b * width + left.a - (right.b * width + right.a))
}

// Correlated multi-scale value noise. Every octave reuses the same lattice hash
// with a shifted seed, so neighbouring cells change gradually and no periodic
// oscillator sets the shoreline rhythm.
function latticeHash(seed, x, y) {
  let h = (seed ^ Math.imul(x | 0, 0x1f123bb5) ^ Math.imul(y | 0, 0x5f356495)) >>> 0
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d) >>> 0
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b) >>> 0
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

function valueNoise(seed, x, y) {
  const xi = Math.floor(x)
  const yi = Math.floor(y)
  const fx = x - xi
  const fy = y - yi
  const u = fx * fx * (3 - 2 * fx)
  const v = fy * fy * (3 - 2 * fy)
  const topLeft = latticeHash(seed, xi, yi)
  const topRight = latticeHash(seed, xi + 1, yi)
  const bottomLeft = latticeHash(seed, xi, yi + 1)
  const bottomRight = latticeHash(seed, xi + 1, yi + 1)
  const top = topLeft + (topRight - topLeft) * u
  const bottom = bottomLeft + (bottomRight - bottomLeft) * u
  return top + (bottom - top) * v
}

function noiseField(seed, x, y, octaves = 3) {
  let total = 0
  let norm = 0
  let amplitude = 1
  let frequency = 1
  let salt = seed >>> 0
  for (let octave = 0; octave < octaves; octave++) {
    total += amplitude * valueNoise(salt, x * frequency, y * frequency)
    norm += amplitude
    amplitude *= 0.5
    frequency *= 2
    salt = mix(salt, 0x9e3779b9 + octave)
  }
  return total / norm
}

class MinHeap {
  constructor() {
    this.items = []
  }

  get size() {
    return this.items.length
  }

  push(item) {
    const items = this.items
    items.push(item)
    let index = items.length - 1
    while (index > 0) {
      const parent = (index - 1) >> 1
      if (this.compare(items[parent], item) <= 0) break
      items[index] = items[parent]
      index = parent
    }
    items[index] = item
  }

  pop() {
    const items = this.items
    const top = items[0]
    const last = items.pop()
    if (items.length > 0 && last !== undefined) {
      let index = 0
      while (true) {
        const left = index * 2 + 1
        const right = left + 1
        let smallest = index
        let candidate = last
        if (left < items.length && this.compare(items[left], candidate) < 0) {
          smallest = left
          candidate = items[left]
        }
        if (right < items.length && this.compare(items[right], candidate) < 0) {
          smallest = right
          candidate = items[right]
        }
        if (smallest === index) break
        items[index] = items[smallest]
        index = smallest
      }
      items[index] = last
    }
    return top
  }

  compare(left, right) {
    if (left.cost !== right.cost) return left.cost - right.cost
    return left.id - right.id
  }
}

function setbackCells(width, height, water, setback, corridors, anchors) {
  if (water.size === 0 || setback <= 0) return new Set()
  const kept = new Set(corridors)
  for (const anchor of anchors) kept.add(key(anchor.a, anchor.b))
  const blocked = new Set()
  const distance = new Map()
  const queue = []
  const neighbors = (a, b) => [
    [a - 1, b],
    [a + 1, b],
    [a, b - 1],
    [a, b + 1],
  ]
  for (const value of water) {
    const cell = cellFromKey(value)
    for (const [a, b] of neighbors(cell.a, cell.b)) {
      if (a < 0 || b < 0 || a >= width || b >= height) continue
      const value2 = key(a, b)
      if (water.has(value2) || distance.has(value2)) continue
      distance.set(value2, 1)
      queue.push(value2)
    }
  }
  for (let index = 0; index < queue.length; index++) {
    const value = queue[index]
    const depth = distance.get(value) ?? 0
    if (depth > setback) continue
    if (!kept.has(value)) blocked.add(value)
    if (depth === setback) continue
    const cell = cellFromKey(value)
    for (const [a, b] of neighbors(cell.a, cell.b)) {
      if (a < 0 || b < 0 || a >= width || b >= height) continue
      const next = key(a, b)
      if (water.has(next) || distance.has(next)) continue
      distance.set(next, depth + 1)
      queue.push(next)
    }
  }
  return blocked
}

function edgeCell(edge, coordinate, width, height) {
  if (edge === 'W') return { a: 2, b: clamp(coordinate, 2, height - 3) }
  if (edge === 'E') return { a: width - 3, b: clamp(coordinate, 2, height - 3) }
  if (edge === 'N') return { a: clamp(coordinate, 2, width - 3), b: 2 }
  return { a: clamp(coordinate, 2, width - 3), b: height - 3 }
}

function safeEdge(edge, preferred, width, height, water) {
  const horizontalEdge = edge === 'N' || edge === 'S'
  const limit = horizontalEdge ? width : height
  for (let delta = 0; delta < limit; delta++) {
    for (const coordinate of delta === 0 ? [preferred] : [preferred + delta, preferred - delta]) {
      if (coordinate < 2 || coordinate > (horizontalEdge ? width - 3 : height - 3)) continue
      const cell = edgeCell(edge, coordinate, width, height)
      if (!water.has(key(cell.a, cell.b))) return cell
    }
  }
  return edgeCell(edge, 2, width, height)
}

// A dry, walkable interior cell for a road terminal. It must sit clear of the
// water setback and have at least one clear four-neighbour so the solver can
// actually reach it through the unblocked terrain mask.
function waterWithin(a, b, radius, water) {
  for (let db = -radius; db <= radius; db++) {
    const remaining = radius - Math.abs(db)
    for (let da = -remaining; da <= remaining; da++) {
      if (water.has(key(a + da, b + db))) return true
    }
  }
  return false
}

function dryAnchorCell(a, b, width, height, water, minWaterDistance, margin) {
  if (a < margin || b < margin || a > width - 1 - margin || b > height - 1 - margin) return false
  if (water.has(key(a, b))) return false
  if (minWaterDistance > 0 && waterWithin(a, b, minWaterDistance - 1, water)) return false
  if (water.size === 0) return true
  for (const [da, db] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const x = a + da
    const y = b + db
    if (x < 0 || y < 0 || x >= width || y >= height) continue
    if (!water.has(key(x, y)) && !waterWithin(x, y, minWaterDistance - 1, water)) return true
  }
  return false
}

// Pick deterministic, well-spaced interior anchors. Greedy max-min selection
// after a seeded shuffle keeps roads out of the perimeter while giving each
// neighbourhood room for house frontage.
function reachableDryCells(width, height, water, setback, start) {
  const wet = new Set()
  for (const value of water) {
    const [a, b] = value.split(',').map(Number)
    wet.add(b * width + a)
  }
  const nearWater = (a, b) => {
    for (let db = -setback; db <= setback; db++) {
      const remaining = setback - Math.abs(db)
      const row = b + db
      if (row < 0 || row >= height) continue
      for (let da = -remaining; da <= remaining; da++) {
        const col = a + da
        if (col >= 0 && col < width && wet.has(row * width + col)) return true
      }
    }
    return false
  }
  const passable = new Uint8Array(width * height)
  for (let b = 0; b < height; b++) {
    for (let a = 0; a < width; a++) {
      const index = b * width + a
      if (!wet.has(index) && !nearWater(a, b)) passable[index] = 1
    }
  }
  const seen = new Set()
  if (!start || start.a < 0 || start.b < 0 || start.a >= width || start.b >= height) return seen
  const startIndex = start.b * width + start.a
  if (!passable[startIndex]) return seen
  seen.add(key(start.a, start.b))
  const queue = [startIndex]
  for (let index = 0; index < queue.length; index++) {
    const cell = queue[index]
    const a = cell % width
    const b = (cell - a) / width
    for (const next of [
      b > 0 ? cell - width : -1,
      a + 1 < width ? cell + 1 : -1,
      b + 1 < height ? cell + width : -1,
      a > 0 ? cell - 1 : -1,
    ]) {
      if (next < 0 || !passable[next]) continue
      const nextA = next % width
      const nextB = (next - nextA) / width
      const value = key(nextA, nextB)
      if (seen.has(value)) continue
      seen.add(value)
      queue.push(next)
    }
  }
  return seen
}

function chooseInteriorAnchors(width, height, seed, salt, water, setback, count, options = {}) {
  const exclude = options.exclude ?? []
  const filter = options.filter ?? null
  const reachable = options.reachable ?? null
  const excluded = new Set(exclude.map(cell => key(cell.a, cell.b)))
  const rnd = random(mix(seed, salt))
  const minWaterDistance = (options.minWaterDistance ?? (setback + 1))
  const build = margin => {
    const list = []
    for (let b = margin; b <= height - 1 - margin; b++) {
      for (let a = margin; a <= width - 1 - margin; a++) {
        if (excluded.has(key(a, b))) continue
        if (reachable && !reachable.has(key(a, b))) continue
        if (!dryAnchorCell(a, b, width, height, water, minWaterDistance, margin)) continue
        const cell = { a, b }
        if (filter && !filter(cell)) continue
        list.push(cell)
      }
    }
    for (let i = list.length - 1; i > 0; i--) {
      const j = rnd(i + 1)
      const swap = list[i]
      list[i] = list[j]
      list[j] = swap
    }
    return list
  }
  let candidates = build(options.margin ?? 4)
  if (candidates.length < count) candidates = build(Math.min(2, options.margin ?? 4))
  if (candidates.length < count && minWaterDistance > 1) {
    const relaxed = []
    for (let b = 2; b <= height - 3; b++) {
      for (let a = 2; a <= width - 3; a++) {
        if (excluded.has(key(a, b)) || water.has(key(a, b))) continue
        if (reachable && !reachable.has(key(a, b))) continue
        const cell = { a, b }
        if (filter && !filter(cell)) continue
        relaxed.push(cell)
      }
    }
    candidates = candidates.concat(relaxed.filter(cell => !candidates.some(c => c.a === cell.a && c.b === cell.b)))
  }
  const chosen = []
  const pool = candidates.slice()
  const centerA = (width - 1) / 2
  const centerB = (height - 1) / 2
  const firstFrom = options.firstFrom ?? null
  while (chosen.length < count && pool.length > 0) {
    let bestIndex = 0
    if (chosen.length === 0) {
      if (firstFrom) {
        let bestFar = -1
        for (let index = 0; index < pool.length; index++) {
          const cell = pool[index]
          const distance = Math.abs(cell.a - firstFrom.a) + Math.abs(cell.b - firstFrom.b)
          if (distance > bestFar) {
            bestFar = distance
            bestIndex = index
          }
        }
      } else {
        let bestCenter = Infinity
        for (let index = 0; index < pool.length; index++) {
          const cell = pool[index]
          const distance = (cell.a - centerA) * (cell.a - centerA) + (cell.b - centerB) * (cell.b - centerB)
          if (distance < bestCenter) {
            bestCenter = distance
            bestIndex = index
          }
        }
      }
    } else {
      let bestDistance = -1
      for (let index = 0; index < pool.length; index++) {
        const cell = pool[index]
        let nearest = Infinity
        for (const picked of chosen) {
          const distance = Math.abs(cell.a - picked.a) + Math.abs(cell.b - picked.b)
          if (distance < nearest) nearest = distance
        }
        if (nearest > bestDistance) {
          bestDistance = nearest
          bestIndex = index
        }
      }
    }
    chosen.push(pool.splice(bestIndex, 1)[0])
  }
  return chosen
}

function inlandPlan(width, height, seed) {
  const rnd = random(mix(seed, 0x1a2b3c4d))
  const horizontal = rnd(2) === 0
  const jitter = rnd(3) - 1
  const well = {
    a: clamp(Math.floor(width / 2) + (rnd(3) - 1), 4, width - 5),
    b: clamp(Math.floor(height / 2) + (rnd(3) - 1), 4, height - 5),
  }
  // One terminal is always the dry walkable cell directly beside the well;
  // the other terminals are seeded interior neighbourhood anchors rather than
  // perimeter exits, so roads reach the centre instead of ringing the board.
  const wellDirection = [
    { a: 1, b: 0 },
    { a: 0, b: 1 },
    { a: -1, b: 0 },
    { a: 0, b: -1 },
  ][rnd(4)]
  const wellTerminal = { a: well.a + wellDirection.a, b: well.b + wellDirection.b }
  let arrival
  if (horizontal) {
    const row = clamp(Math.round(height / 2) + jitter, 4, height - 5)
    arrival = { a: 2, b: row }
  } else {
    const column = clamp(Math.round(width / 2) + jitter, 4, width - 5)
    arrival = { a: column, b: 2 }
  }
  const anchors = chooseInteriorAnchors(width, height, seed, 0x1a2b3c4e, new Set(), 0, 2, {
    margin: 5,
    exclude: [well, wellTerminal, arrival],
    filter: cell =>
      (horizontal ? cell.a >= Math.floor(width * 0.55) : cell.b >= Math.floor(height * 0.55)) &&
      Math.abs(cell.a - well.a) + Math.abs(cell.b - well.b) >= 6 &&
      Math.abs(cell.a - wellTerminal.a) + Math.abs(cell.b - wellTerminal.b) >= 6,
  })
  const terminals = [wellTerminal, ...anchors].slice(0, 3)
  while (terminals.length < 3) terminals.push({ ...wellTerminal })
  return {
    water: new Set(),
    blocked: new Set([key(well.a, well.b)]),
    arrival,
    terminals,
    focal: well,
  }
}

// Drain a river across the board through a seeded elevation field. The path is
// a weighted row-to-row route with a curvature charge, so long bends form where
// the terrain is cheap and short kinks appear only when the terrain pays for
// them. Endpoints sit at different points on opposite edges.
function drainagePath(length, span, seed, startP, endP) {
  const dirs = [-1, 0, 1]
  const stateCount = span * 3
  let previous = new Float64Array(stateCount).fill(Infinity)
  const back = new Int8Array(length * stateCount)
  const startIndex = (startP - 0) * 3 + 1
  previous[startIndex] = 0
  const curvature = 0.4
  let next = new Float64Array(stateCount).fill(Infinity)
  for (let t = 1; t < length; t++) {
    next.fill(Infinity)
    for (let xi = 0; xi < span; xi++) {
      const elevation = noiseField(seed ^ 0x51a7c3d9, xi * 0.24 + 0.37, t * 0.1 + 0.61, 4)
      const enterCost = 0.45 + elevation * 4.8
      for (let di = 0; di < 3; di++) {
        const dx = dirs[di]
        const prevXi = xi - dx
        if (prevXi < 0 || prevXi >= span) continue
        let best = Infinity
        let bestPrevDi = 0
        for (let pdi = 0; pdi < 3; pdi++) {
          const base = previous[prevXi * 3 + pdi]
          if (!Number.isFinite(base)) continue
          const turn = pdi === di ? 0 : curvature * (1 + Math.abs(dirs[pdi] - dx) * 0.35)
          const candidate = base + turn
          if (candidate < best) {
            best = candidate
            bestPrevDi = pdi
          }
        }
        if (!Number.isFinite(best)) continue
        next[xi * 3 + di] = best + enterCost
        back[t * stateCount + xi * 3 + di] = bestPrevDi
      }
    }
    const swap = previous
    previous = next
    next = swap
  }
  const endXi = endP
  let bestDi = 0
  let bestCost = Infinity
  for (let di = 0; di < 3; di++) {
    const cost = previous[endXi * 3 + di]
    if (cost < bestCost) {
      bestCost = cost
      bestDi = di
    }
  }
  const path = new Int16Array(length)
  let x = endP
  let di = bestDi
  for (let t = length - 1; t >= 1; t--) {
    path[t] = x
    const prevDi = back[t * stateCount + x * 3 + di]
    x -= dirs[di]
    di = prevDi
  }
  path[0] = x
  return path
}

function riverPlan(width, height, seed, riverWidth) {
  const rnd = random(mix(seed, 0x2b3c4d5e))
  const vertical = rnd(2) === 0
  const length = vertical ? height : width
  const perpendicular = vertical ? width : height
  const widthCells = Math.max(0, riverWidth)
  const minWidth = Math.max(1, widthCells)
  const totalPoolExtra = minWidth <= 2 ? 2 : 1
  const reach = Math.ceil(minWidth / 2) + totalPoolExtra
  const margin = Math.max(2, Math.min(8, Math.floor(perpendicular * 0.12))) + reach
  let lo = Math.min(margin, Math.max(1, Math.floor(perpendicular / 2) - 1))
  let hi = Math.max(lo, perpendicular - 1 - margin)
  if (hi - lo < 1) {
    lo = Math.max(1, Math.floor(perpendicular / 2) - 1)
    hi = Math.min(perpendicular - 2, lo + 2)
  }
  const span = hi - lo + 1
  const startP = lo + rnd(span)
  let endP = lo + rnd(span)
  if (endP === startP && span > 1) endP = startP < hi ? startP + 1 : startP - 1
  const rawPath = drainagePath(length, span, mix(seed, 0x2b3c4d5e), startP - lo, endP - lo)
  const center = new Int16Array(length)
  for (let t = 0; t < length; t++) center[t] = rawPath[t] + lo

  const water = new Set()
  const extraLeft = new Uint8Array(length)
  const extraRight = new Uint8Array(length)
  const interiorLo = Math.min(4, Math.max(2, length - 2))
  const interiorHi = Math.max(length - 5, interiorLo)
  const targetIndex = clamp(Math.round(length * (0.38 + rnd() * 0.22)), interiorLo, interiorHi)
  let fordIndex = targetIndex

  if (widthCells > 0) {
    const poolRnd = random(mix(seed, 0x6d5e4f3c))
    const poolCount = 1 + poolRnd(length >= 44 ? 3 : 2)
    const addPool = (left, right, side, amount) => {
      for (let t = left; t <= right; t++) {
        if (t < 1 || t >= length - 1) continue
        const total = extraLeft[t] + extraRight[t]
        if (total >= totalPoolExtra) continue
        if (side !== 1 && extraLeft[t] < amount && total < totalPoolExtra) extraLeft[t] += 1
        if (side !== 0 && extraRight[t] < amount && extraLeft[t] + extraRight[t] < totalPoolExtra) extraRight[t] += 1
      }
    }
    for (let index = 0; index < poolCount; index++) {
      const centerT = 3 + poolRnd(Math.max(1, length - 6))
      const before = 1 + poolRnd(3)
      const after = 1 + poolRnd(3)
      let side = poolRnd(3)
      if (totalPoolExtra < 2 && side === 2) side = poolRnd(2)
      addPool(centerT - before, centerT + after, side, 1)
    }
    const bankSeed = mix(seed, 0x7e6d5c4b)
    for (let t = 2; t < length - 2; t++) {
      const leftBank = noiseField(bankSeed, t * 0.19 + 0.3, 0.7, 3)
      const rightBank = noiseField(mix(bankSeed, 0x1234abcd), t * 0.23 + 1.1, 2.3, 3)
      const total = extraLeft[t] + extraRight[t]
      if (total < totalPoolExtra && leftBank > 0.69) extraLeft[t] += 1
      if (extraLeft[t] + extraRight[t] < totalPoolExtra && rightBank > 0.71) extraRight[t] += 1
    }
    const candidates = []
    for (let t = interiorLo; t <= interiorHi; t++) {
      if (extraLeft[t] + extraRight[t] === 0) candidates.push(t)
    }
    if (candidates.length === 0) {
      extraLeft[targetIndex] = 0
      extraRight[targetIndex] = 0
      fordIndex = targetIndex
    } else {
      fordIndex = candidates.reduce((best, t) => (Math.abs(t - targetIndex) < Math.abs(best - targetIndex) ? t : best), candidates[0])
    }

    const addRow = (t, p, extraL, extraR) => {
      const baseLeft = p - Math.floor(minWidth / 2)
      const left = baseLeft - extraL
      const right = baseLeft + minWidth - 1 + extraR
      for (let q = left; q <= right; q++) {
        if (vertical) addCell(water, q, t, width, height)
        else addCell(water, t, q, width, height)
      }
    }
    for (let t = 0; t < length; t++) {
      addRow(t, center[t], extraLeft[t], extraRight[t])
      if (minWidth === 1 && t > 0 && center[t] !== center[t - 1]) {
        // A one-cell channel needs a horizontal connector between diagonal
        // steps, but keep the chosen ford row free of that extra cell.
        if (t - 1 === fordIndex) {
          if (vertical) addCell(water, center[t - 1], t, width, height)
          else addCell(water, t, center[t - 1], width, height)
        } else {
          if (vertical) addCell(water, center[t], t - 1, width, height)
          else addCell(water, t - 1, center[t], width, height)
        }
      }
    }
  }

  const rowBounds = (t) => {
    let min = Infinity
    let max = -Infinity
    for (let q = 0; q < perpendicular; q++) {
      const a = vertical ? q : t
      const b = vertical ? t : q
      if (!water.has(key(a, b))) continue
      if (q < min) min = q
      if (q > max) max = q
    }
    if (min === Infinity) {
      const fallback = center[clamp(t, 0, length - 1)]
      min = fallback
      max = fallback
    }
    return { min, max }
  }

  const corridors = new Set()
  let arrival
  let terminals
  if (vertical) {
    arrival = { a: 2, b: fordIndex }
    terminals = [
      { a: width - 3, b: fordIndex },
      null,
      null,
    ]
    const topBounds = rowBounds(2)
    const bottomBounds = rowBounds(height - 3)
    const leftTop = clamp(topBounds.min - 4, 2, width - 3)
    const rightBottom = clamp(bottomBounds.max + 4, 2, width - 3)
    const westReach = reachableDryCells(width, height, water, 1, arrival)
    const eastReach = reachableDryCells(width, height, water, 1, terminals[0])
    const westAnchor = chooseInteriorAnchors(width, height, seed, 0x2b3c4d61, water, 1, 1, {
      margin: 4,
      exclude: [arrival, terminals[0]],
      reachable: westReach,
      filter: cell => cell.a <= rowBounds(cell.b).min - 2,
    })[0]
    const eastAnchor = chooseInteriorAnchors(width, height, seed, 0x2b3c4d62, water, 1, 1, {
      margin: 4,
      exclude: [arrival, terminals[0], ...(westAnchor ? [westAnchor] : [])],
      reachable: eastReach,
      filter: cell => cell.a >= rowBounds(cell.b).max + 2,
    })[0]
    terminals[1] =
      westAnchor ??
      (!water.has(key(leftTop, 2))
        ? { a: leftTop, b: 2 }
        : safeEdge('N', leftTop, width, height, water))
    terminals[2] =
      eastAnchor ??
      (!water.has(key(rightBottom, height - 3))
        ? { a: rightBottom, b: height - 3 }
        : safeEdge('S', rightBottom, width, height, water))
    if (widthCells > 0) {
      for (let a = 0; a < width; a++) {
        if (!water.has(key(a, fordIndex))) addCell(corridors, a, fordIndex, width, height)
      }
    }
  } else {
    arrival = { a: fordIndex, b: 2 }
    terminals = [
      { a: fordIndex, b: height - 3 },
      null,
      null,
    ]
    const leftBounds = rowBounds(2)
    const rightBounds = rowBounds(width - 3)
    const topLeft = clamp(leftBounds.min - 4, 2, height - 3)
    const bottomRight = clamp(rightBounds.max + 4, 2, height - 3)
    const northReach = reachableDryCells(width, height, water, 1, arrival)
    const southReach = reachableDryCells(width, height, water, 1, terminals[0])
    const northAnchor = chooseInteriorAnchors(width, height, seed, 0x2b3c4d63, water, 1, 1, {
      margin: 4,
      exclude: [arrival, terminals[0]],
      reachable: northReach,
      filter: cell => cell.b <= rowBounds(cell.a).min - 2,
    })[0]
    const southAnchor = chooseInteriorAnchors(width, height, seed, 0x2b3c4d64, water, 1, 1, {
      margin: 4,
      exclude: [arrival, terminals[0], ...(northAnchor ? [northAnchor] : [])],
      reachable: southReach,
      filter: cell => cell.b >= rowBounds(cell.a).max + 2,
    })[0]
    terminals[1] =
      northAnchor ??
      (!water.has(key(2, topLeft))
        ? { a: 2, b: topLeft }
        : safeEdge('W', topLeft, width, height, water))
    terminals[2] =
      southAnchor ??
      (!water.has(key(width - 3, bottomRight))
        ? { a: width - 3, b: bottomRight }
        : safeEdge('E', bottomRight, width, height, water))
    if (widthCells > 0) {
      for (let b = 0; b < height; b++) {
        if (!water.has(key(fordIndex, b))) addCell(corridors, fordIndex, b, width, height)
      }
    }
  }
  return { water, corridors, blocked: new Set(), arrival, terminals, focal: null, setback: 1 }
}

function lakePlan(width, height, seed, riverWidth) {
  const rnd = random(mix(seed, 0x3c4d5e6f))
  const scale = riverWidth <= 0 ? 0 : 0.62 + riverWidth * 0.19
  const setback = 1
  const margin = Math.max(2, Math.min(4, Math.floor(Math.min(width, height) * 0.1)))
  const innerLeft = margin
  const innerTop = margin
  const innerRight = width - 1 - margin
  const innerBottom = height - 1 - margin
  const innerWidth = Math.max(0, innerRight - innerLeft + 1)
  const innerHeight = Math.max(0, innerBottom - innerTop + 1)
  const innerArea = innerWidth * innerHeight
  const water = new Set()

  if (riverWidth > 0 && innerArea > 0) {
    const centerA = clamp(Math.round(width / 2 + ((rnd(31) - 15) / 100) * width * 0.2), innerLeft, innerRight)
    const centerB = clamp(Math.round(height / 2 + ((rnd(31) - 15) / 100) * height * 0.16), innerTop, innerBottom)
    const scaleA = 0.13 + rnd() * 0.07
    const scaleB = 0.13 + rnd() * 0.07
    const shear = ((rnd(41) - 20) / 100) * 0.7
    const elevationSeed = mix(seed, 0x4e3d2c1b)
    const elevationAt = (a, b) => {
      const u = a * scaleA + b * shear * scaleA
      const v = b * scaleB - a * shear * scaleB
      const broad = noiseField(elevationSeed, u + 3.7, v + 1.9, 4)
      const detail = noiseField(mix(elevationSeed, 0x77aa5511), u * 2.6 + 8.3, v * 2.6 + 2.7, 2)
      return broad * 0.78 + detail * 0.22
    }
    let seedA = centerA
    let seedB = centerB
    let lowest = Infinity
    const searchRadius = Math.max(2, Math.floor(Math.min(innerWidth, innerHeight) / 5))
    for (let b = Math.max(innerTop, centerB - searchRadius); b <= Math.min(innerBottom, centerB + searchRadius); b++) {
      for (let a = Math.max(innerLeft, centerA - searchRadius); a <= Math.min(innerRight, centerA + searchRadius); a++) {
        const heightValue = elevationAt(a, b)
        if (heightValue < lowest) {
          lowest = heightValue
          seedA = a
          seedB = b
        }
      }
    }
    const targetRaw = Math.round(width * height * (0.052 + rnd() * 0.034) * scale)
    const target = clamp(targetRaw, Math.min(30, Math.floor(innerArea * 0.5)), Math.max(1, Math.floor(innerArea * 0.5)))
    const heap = new MinHeap()
    const queued = new Set()
    const push = (a, b) => {
      if (a < innerLeft || b < innerTop || a > innerRight || b > innerBottom) return
      const value = key(a, b)
      if (water.has(value) || queued.has(value)) return
      queued.add(value)
      heap.push({ cost: elevationAt(a, b), id: b * width + a, a, b })
    }
    push(seedA, seedB)
    while (water.size < target && heap.size > 0) {
      const cell = heap.pop()
      const value = key(cell.a, cell.b)
      queued.delete(value)
      if (water.has(value)) continue
      water.add(value)
      push(cell.a - 1, cell.b)
      push(cell.a + 1, cell.b)
      push(cell.a, cell.b - 1)
      push(cell.a, cell.b + 1)
    }
  }

  const arrival = safeEdge(
    'W',
    clamp(Math.round(height * (0.43 + rnd() * 0.14)), 3, height - 4),
    width,
    height,
    water,
  )
  const fallback = [
    safeEdge('E', clamp(Math.round(height * (0.43 + rnd() * 0.14)), 3, height - 4), width, height, water),
    safeEdge('N', clamp(Math.round(width * (0.34 + rnd() * 0.12)), 3, width - 4), width, height, water),
    safeEdge('S', clamp(Math.round(width * (0.54 + rnd() * 0.12)), 3, width - 4), width, height, water),
  ]
  const anchors = chooseInteriorAnchors(width, height, seed, 0x3c4d5e71, water, setback, 3, {
    margin: 5,
    exclude: [arrival, ...fallback],
    reachable: reachableDryCells(width, height, water, setback, arrival),
    firstFrom: arrival,
  })
  const terminals = fallback.map((cell, index) => anchors[index] ?? cell)
  return { water, corridors: new Set(), blocked: new Set(), arrival, terminals, focal: null, setback }
}

function coastPlan(width, height, seed, riverWidth, beach) {
  const rnd = random(mix(seed, beach ? 0x5e6f7081 : 0x4d5e6f70))
  const side = Math.floor(rnd() * 4)
  const verticalSea = side === 0 || side === 2
  const perpendicular = verticalSea ? height : width
  const parallel = verticalSea ? width : height
  const scale = riverWidth <= 0 ? 0 : 0.62 + riverWidth * 0.19
  const maxDepthRaw = Math.max(2, Math.round(perpendicular * (beach ? 0.108 : 0.12) * scale))
  const maxDepth = clamp(maxDepthRaw, 2, Math.max(2, Math.floor(perpendicular * 0.24)))
  const water = new Set()
  if (riverWidth > 0) {
    const raw = new Float64Array(parallel)
    let low = Infinity
    let high = -Infinity
    const profileSeed = mix(seed, 0x7d6e5f4a)
    const detailSeed = mix(seed, 0x2a3b4c5d)
    for (let t = 0; t < parallel; t++) {
      const broad = noiseField(profileSeed, t * 0.14 + 0.6, 0.42, 4)
      const detail = noiseField(detailSeed, t * 0.43 + 2.1, 1.73, 2)
      const value = broad * 0.74 + detail * 0.26
      raw[t] = value
      if (value < low) low = value
      if (value > high) high = value
    }
    const range = high - low > 1e-9 ? high - low : 1
    for (let t = 0; t < parallel; t++) {
      const normalized = (raw[t] - low) / range
      const shaped = Math.pow(normalized, 1.08)
      const depth = 1 + Math.round(shaped * (maxDepth - 1))
      for (let k = 0; k < depth; k++) {
        if (side === 0) addCell(water, t, k, width, height)
        else if (side === 2) addCell(water, t, height - 1 - k, width, height)
        else if (side === 3) addCell(water, k, t, width, height)
        else addCell(water, width - 1 - k, t, width, height)
      }
    }
  }
  const setback = beach ? 2 : 1
  let arrival
  let fallback
  if (side === 0) {
    arrival = safeEdge('W', Math.round(height * (0.5 + rnd() * 0.12)), width, height, water)
    fallback = [
      safeEdge('E', Math.round(height * (0.3 + rnd() * 0.1)), width, height, water),
      safeEdge('E', Math.round(height * (0.48 + rnd() * 0.08)), width, height, water),
      safeEdge('E', Math.round(height * (0.66 + rnd() * 0.1)), width, height, water),
      safeEdge('S', Math.round(width * (0.3 + rnd() * 0.1)), width, height, water),
      safeEdge('S', Math.round(width * (0.62 + rnd() * 0.1)), width, height, water),
    ]
  } else if (side === 2) {
    arrival = safeEdge('W', Math.round(height * (0.32 + rnd() * 0.12)), width, height, water)
    fallback = [
      safeEdge('E', Math.round(height * (0.32 + rnd() * 0.1)), width, height, water),
      safeEdge('E', Math.round(height * (0.48 + rnd() * 0.08)), width, height, water),
      safeEdge('E', Math.round(height * (0.66 + rnd() * 0.1)), width, height, water),
      safeEdge('N', Math.round(width * (0.3 + rnd() * 0.1)), width, height, water),
      safeEdge('N', Math.round(width * (0.62 + rnd() * 0.1)), width, height, water),
    ]
  } else if (side === 3) {
    arrival = safeEdge('N', Math.round(width * (0.5 + rnd() * 0.12)), width, height, water)
    fallback = [
      safeEdge('S', Math.round(width * (0.3 + rnd() * 0.1)), width, height, water),
      safeEdge('S', Math.round(width * (0.48 + rnd() * 0.08)), width, height, water),
      safeEdge('S', Math.round(width * (0.66 + rnd() * 0.1)), width, height, water),
      safeEdge('E', Math.round(height * (0.3 + rnd() * 0.1)), width, height, water),
      safeEdge('E', Math.round(height * (0.62 + rnd() * 0.1)), width, height, water),
    ]
  } else {
    arrival = safeEdge('N', Math.round(width * (0.32 + rnd() * 0.12)), width, height, water)
    fallback = [
      safeEdge('S', Math.round(width * (0.32 + rnd() * 0.1)), width, height, water),
      safeEdge('S', Math.round(width * (0.48 + rnd() * 0.08)), width, height, water),
      safeEdge('S', Math.round(width * (0.66 + rnd() * 0.1)), width, height, water),
      safeEdge('W', Math.round(height * (0.3 + rnd() * 0.1)), width, height, water),
      safeEdge('W', Math.round(height * (0.62 + rnd() * 0.1)), width, height, water),
    ]
  }
  const anchors = chooseInteriorAnchors(width, height, seed, beach ? 0x5e6f7082 : 0x4d5e6f71, water, setback, 5, {
    margin: 4,
    exclude: [arrival, ...fallback],
    reachable: reachableDryCells(width, height, water, setback, arrival),
  })
  const terminals = fallback.map((cell, index) => anchors[index] ?? cell)
  return {
    water,
    corridors: new Set(),
    blocked: new Set(),
    arrival,
    terminals,
    focal: null,
    setback,
  }
}

export function planVillageGeography(input) {
  const width = input?.width
  const height = input?.height
  const seed = (input?.seed ?? 0) >>> 0
  const riverWidth = input?.riverWidth ?? 2
  const bridgeBudget = input?.bridgeBudget ?? 2
  if (!Number.isInteger(width) || width < 12 || !Number.isInteger(height) || height < 12)
    throw new RangeError('Use a village board of at least 12 by 12.')
  if (!Number.isInteger(riverWidth) || riverWidth < 0 || riverWidth > 4)
    throw new RangeError('Use a river width between 0 and 4.')
  if (!Number.isInteger(bridgeBudget) || bridgeBudget < 0 || bridgeBudget > 8)
    throw new RangeError('Use a bridge budget between 0 and 8.')
  const requested = parseGeography(input?.geography, 0)
  const geography = resolveVillageGeography(seed, requested)
  let plan
  if (geography === VILLAGE_GEOGRAPHY.Inland) plan = inlandPlan(width, height, seed)
  else if (geography === VILLAGE_GEOGRAPHY.River) plan = riverPlan(width, height, seed, riverWidth)
  else if (geography === VILLAGE_GEOGRAPHY.Lake) plan = lakePlan(width, height, seed, riverWidth)
  else if (geography === VILLAGE_GEOGRAPHY.Coast) plan = coastPlan(width, height, seed, riverWidth, false)
  else plan = coastPlan(width, height, seed, riverWidth, true)
  const anchors = [plan.arrival, ...plan.terminals]
  const blocked =
    geography === VILLAGE_GEOGRAPHY.Inland
      ? plan.blocked
      : setbackCells(width, height, plan.water, plan.setback ?? 1, plan.corridors ?? new Set(), anchors)
  for (const anchor of anchors) blocked.delete(key(anchor.a, anchor.b))
  for (const value of plan.water) blocked.delete(value)
  return {
    width,
    height,
    seed,
    requested,
    geography,
    name: VILLAGE_GEOGRAPHY_NAMES[geography].toLowerCase(),
    water: sortedCells(plan.water, width),
    blocked: sortedCells(blocked, width),
    arrival: plan.arrival,
    terminals: plan.terminals,
    focal: plan.focal,
    bridgeBudget,
  }
}
