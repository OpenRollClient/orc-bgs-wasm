import { EBgsCellKind, EBgsProfile } from './bgs/types.js'

// Named final-encounter objectives for the cave role 2 chamber.
// Non-combat objectives never receive a creature or an automatic guard.
const OBJECTIVES = [
  {
    key: 'puzzle',
    title: 'Runed Seal',
    purpose: 'Runed Seal (Puzzle)',
    combat: false,
    props: ['crystal', 'banner', 'book', 'interaction'],
  },
  {
    key: 'rescue',
    title: 'Captive Alcove',
    purpose: 'Captive Alcove (Rescue)',
    combat: false,
    props: ['cage', 'bones', 'key', 'interaction'],
  },
  {
    key: 'treasure',
    title: 'Relic Cache',
    purpose: 'Relic Cache (Treasure)',
    combat: false,
    props: ['chest', 'gold', 'gold', 'interaction'],
  },
  {
    key: 'special',
    title: 'Whispering Sanctum',
    purpose: 'Whispering Sanctum (Special Encounter)',
    combat: false,
    props: ['altar', 'torch', 'banner', 'interaction'],
  },
  {
    key: 'trap',
    title: 'Snare Gallery',
    purpose: 'Snare Gallery (Trap)',
    combat: false,
    props: ['plate', 'snare', 'bones', 'interaction'],
  },
  {
    key: 'creature',
    title: 'Beast Den',
    purpose: 'Beast Den (Creature Group)',
    combat: true,
    props: ['bones', 'crystal', 'interaction'],
    creature: 'beast',
  },
  {
    key: 'boss',
    title: 'Ancient Hollow',
    purpose: 'Ancient Hollow (Boss)',
    combat: true,
    props: ['bones', 'crystal', 'torch', 'interaction'],
    creature: 'beast',
  },
]

function hash(seed, value) {
  let x = (seed ^ Math.imul(value + 1, 0x9e3779b9)) >>> 0
  x = Math.imul(x ^ (x >>> 16), 0x7feb352d)
  x = Math.imul(x ^ (x >>> 15), 0x846ca68b)
  return (x ^ (x >>> 16)) >>> 0
}

export function caveObjective(seed, roomId) {
  const objective = OBJECTIVES[hash(seed >>> 0, roomId) % OBJECTIVES.length]
  return {
    key: objective.key,
    title: objective.title,
    purpose: objective.purpose,
    label: objective.purpose,
    combat: objective.combat,
    props: [...objective.props],
    ...(objective.creature === undefined ? {} : { creature: objective.creature }),
  }
}

function overlap(a, b, gap = 1) {
  return !(a.x + a.w + gap <= b.x || b.x + b.w + gap <= a.x || a.y + a.h + gap <= b.y || b.y + b.h + gap <= a.y)
}

function shuffle(list, pick) {
  for (let i = list.length - 1; i > 0; i--) {
    const j = pick(i + 1)
    const tmp = list[i]
    list[i] = list[j]
    list[j] = tmp
  }
  return list
}

// A folded grid cycle: top row runs across, the right edge drops down, then
// the remaining columns comb back upward/downward. Its closing edge is a
// single short lane, so cutting it leaves the two terminal chambers adjacent
// while the only route between them folds through every lane.
function foldedCycle(cols, rows) {
  const points = []
  for (let x = 0; x < cols; x++) points.push([x, 0])
  for (let y = 1; y < rows; y++) points.push([cols - 1, y])
  for (let x = cols - 2; x >= 0; x--) {
    const up = ((cols - 2 - x) & 1) === 0
    if (up) for (let y = rows - 1; y >= 1; y--) points.push([x, y])
    else for (let y = 1; y <= rows - 1; y++) points.push([x, y])
  }
  return points
}

function drawCaveRooms(n, baseSize, pick, variation, hallExtra) {
  const rooms = []
  for (let i = 0; i < n; i++) {
    const terminal = i === 0 || i === n - 1
    let width = baseSize + (variation > 0 ? pick(variation + 1) : 0)
    let height = baseSize + (variation > 0 ? pick(variation + 1) : 0)
    // A few interior chambers become elongated galleries or broad halls.
    if (!terminal && hallExtra > 0 && pick(100) < 44) {
      const add = 1 + pick(hallExtra)
      if (pick(2) === 0) width += add
      else height += add
    }
    rooms.push({ width, height })
  }
  if (variation > 0 && n >= 3) {
    const signatures = new Set(rooms.map(room => room.width + 'x' + room.height))
    if (signatures.size === 1) rooms[Math.min(1, n - 2)].height += 1
  }
  return rooms
}

function fitsTemplate(template, maxW, maxH, sep, availW, availH) {
  const pitchX = maxW + sep
  const pitchY = maxH + sep
  const spanW = (template.cols - 1) * pitchX + maxW
  const spanH = (template.rows - 1) * pitchY + maxH
  if (spanW > availW || spanH > availH) return null
  return { pitchX, pitchY, spanW, spanH }
}

function caveTemplates(n, maxW, maxH, sep, availW, availH, boardRatio) {
  const collect = minCols => {
    const found = []
    for (let cols = minCols; cols <= 8; cols += 2) {
      for (let rows = 2; rows <= 10; rows++) {
        const nodes = cols * rows
        if (nodes < n || nodes > Math.max(n + 10, n * 2)) continue
        const fit = fitsTemplate({ cols, rows }, maxW, maxH, sep, availW, availH)
        if (fit === null) continue
        const ratio = fit.spanW / fit.spanH
        let score = -Math.abs(Math.log(Math.max(0.01, ratio / boardRatio))) * 9
        score -= (nodes - n) * 2.6
        if (rows < 3) score -= 8
        if (rows >= 4 && cols >= 4) score += 1
        if (nodes === n) score += 5
        found.push({ cols, rows, nodes, ...fit, score })
      }
    }
    return found
  }
  let found = collect(4)
  if (found.length === 0) {
    found = collect(2)
    for (const template of found) template.score -= 12
  }
  found.sort((a, b) => b.score - a.score || b.nodes - a.nodes || a.cols - b.cols)
  return found
}

function assembleCave(request, rooms, template, sep, maxOff, bend, pick, availW, availH, baseSize) {
  const n = rooms.length
  const maxW = Math.max(...rooms.map(room => room.width))
  const maxH = Math.max(...rooms.map(room => room.height))
  const fit = fitsTemplate(template, maxW, maxH, sep, availW, availH)
  if (fit === null) return null
  const { pitchX, pitchY } = fit

  const slackX = availW - fit.spanW
  const slackY = availH - fit.spanH
  const extraX = Math.min(2, Math.max(0, Math.floor(slackX / Math.max(1, template.cols - 1))))
  const extraY = Math.min(2, Math.max(0, Math.floor(slackY / Math.max(1, template.rows - 1))))
  const lanesX = [0]
  for (let i = 1; i < template.cols; i++) lanesX.push(lanesX[i - 1] + pitchX + pick(extraX + 1))
  const lanesY = [0]
  for (let i = 1; i < template.rows; i++) lanesY.push(lanesY[i - 1] + pitchY + pick(extraY + 1))

  const mirrorX = pick(2) === 1
  const mirrorY = pick(2) === 1
  let rowShift = null
  let columnShift = null
  if (bend > 0) {
    if (pick(2) === 0) {
      rowShift = []
      let current = pick(3) - 1
      for (let y = 0; y < template.rows; y++) {
        current = Math.max(-3, Math.min(3, current + pick(5) - 2))
        rowShift.push(current)
      }
    } else {
      columnShift = []
      let current = pick(3) - 1
      for (let x = 0; x < template.cols; x++) {
        current = Math.max(-3, Math.min(3, current + pick(5) - 2))
        columnShift.push(current)
      }
    }
  }
  const grid = foldedCycle(template.cols, template.rows)
  let cycle = grid.map(([gx, gy]) => ({
    x: (mirrorX ? -1 : 1) * lanesX[gx] + (rowShift === null ? 0 : rowShift[gy]),
    y: (mirrorY ? -1 : 1) * lanesY[gy] + (columnShift === null ? 0 : columnShift[gx]),
  }))
  if (pick(2) === 1) cycle = cycle.reverse()
  const turn = pick(cycle.length)
  cycle = [...cycle.slice(turn), ...cycle.slice(0, turn)]

  const nodes = cycle.length
  const intervals = n - 1
  const arc = [0]
  for (let i = 1; i < nodes; i++) {
    arc.push(arc[i - 1] + Math.abs(cycle[i].x - cycle[i - 1].x) + Math.abs(cycle[i].y - cycle[i - 1].y))
  }
  const totalArc = arc[nodes - 1]
  const pointAtArc = distance => {
    let index = 1
    while (index < nodes - 1 && arc[index] < distance) index++
    const startDistance = arc[index - 1]
    const span = arc[index] - startDistance
    const t = span > 0 ? (distance - startDistance) / span : 0
    return {
      x: cycle[index - 1].x + (cycle[index].x - cycle[index - 1].x) * t,
      y: cycle[index - 1].y + (cycle[index].y - cycle[index - 1].y) * t,
    }
  }
  let centers
  if (nodes === n) {
    centers = cycle.slice()
  } else {
    const average = totalArc / intervals
    const slack = Math.max(0, average - Math.max(pitchX, pitchY))
    const weights = Array(intervals).fill(1)
    let totalWeight = intervals
    if (slack > 0.75) {
      const amplitude = Math.min(0.22, (slack / average) * 0.85)
      totalWeight = 0
      for (let i = 0; i < intervals; i++) {
        weights[i] = 1 + ((pick(201) - 100) / 100) * amplitude
        totalWeight += weights[i]
      }
    }
    centers = [cycle[0]]
    let travelled = 0
    for (let i = 0; i < intervals - 1; i++) {
      travelled += (totalArc * weights[i]) / totalWeight
      centers.push(pointAtArc(travelled))
    }
    centers.push(cycle[nodes - 1])
  }
  if (centers.length !== n) return null
  const boxes = centers.map((center, i) => ({
    x: Math.round(center.x - rooms[i].width / 2),
    y: Math.round(center.y - rooms[i].height / 2),
    w: rooms[i].width,
    h: rooms[i].height,
  }))

  const separatedFrom = (candidate, index) => {
    for (let j = 0; j < n; j++) {
      if (j !== index && overlap(candidate, boxes[j], sep)) return false
    }
    return true
  }
  const contentSpan = list => {
    let minA = Infinity
    let minB = Infinity
    let maxA = -Infinity
    let maxB = -Infinity
    for (const box of list) {
      minA = Math.min(minA, box.x)
      minB = Math.min(minB, box.y)
      maxA = Math.max(maxA, box.x + box.w)
      maxB = Math.max(maxB, box.y + box.h)
    }
    return { width: maxA - minA, height: maxB - minB, minA, minB, maxA, maxB }
  }
  if (maxOff > 0 && n > 2) {
    const movable = shuffle(Array.from({ length: n - 2 }, (_, i) => i + 1), pick)
    for (const index of movable) {
      const center = centers[index]
      const options = []
      for (let dx = -maxOff; dx <= maxOff; dx++) {
        for (let dy = -maxOff; dy <= maxOff; dy++) {
          if (dx === 0 && dy === 0) continue
          options.push({ dx, dy })
        }
      }
      shuffle(options, pick)
      for (const option of options) {
        const candidate = {
          x: Math.round(center.x + option.dx - rooms[index].width / 2),
          y: Math.round(center.y + option.dy - rooms[index].height / 2),
          w: rooms[index].width,
          h: rooms[index].height,
        }
        if (!separatedFrom(candidate, index)) continue
        const previous = boxes[index]
        boxes[index] = candidate
        const span = contentSpan(boxes)
        if (span.width <= availW && span.height <= availH) break
        boxes[index] = previous
      }
    }
  }
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) if (overlap(boxes[i], boxes[j], sep)) return null
  }
  const span = contentSpan(boxes)
  if (span.width > availW || span.height > availH) return null
  const shiftA = 2 - span.minA
  const shiftB = 2 - span.minB
  const outRooms = boxes.map((box, i) => ({
    id: i + 1,
    role: i === 0 ? 1 : i === n - 1 ? 2 : 0,
    width: box.w,
    height: box.h,
    position: { a: box.x + shiftA, b: box.y + shiftB },
  }))
  const roomCenter = room => ({
    a: room.position.a + Math.floor(room.width / 2),
    b: room.position.b + Math.floor(room.height / 2),
  })
  const finalCenters = outRooms.map(roomCenter)
  const terminalDistance =
    Math.abs(finalCenters[0].a - finalCenters.at(-1).a) + Math.abs(finalCenters[0].b - finalCenters.at(-1).b)
  const terminalLimit = baseSize <= 6 ? 18 : 20
  if (terminalDistance >= terminalLimit) return null
  let routeEstimate = 0
  for (let i = 1; i < n; i++) {
    routeEstimate +=
      Math.abs(finalCenters[i].a - finalCenters[i - 1].a) +
      Math.abs(finalCenters[i].b - finalCenters[i - 1].b)
  }
  const minimumRoute = n >= 8 ? terminalDistance + 45 : Math.max(40, terminalDistance + 28)
  if (routeEstimate < minimumRoute) return null

  let inside = 0
  const contentW = span.width
  const contentH = span.height
  const insetA = contentW * 0.24
  const insetB = contentH * 0.24
  for (const point of finalCenters) {
    const x = point.a - (span.minA + shiftA)
    const y = point.b - (span.minB + shiftB)
    if (x > insetA && x < contentW - insetA && y > insetB && y < contentH - insetB) inside++
  }
  const distinct = new Set(outRooms.map(room => room.width + 'x' + room.height)).size
  const widths = new Set(outRooms.map(room => room.width)).size
  const heights = new Set(outRooms.map(room => room.height)).size
  const boardRatio = Math.min(1.8, Math.max(0.55, request.width / request.height))
  const aspect = contentW / Math.max(1, contentH)
  let score =
    Math.min(routeEstimate, minimumRoute + 70) * 0.16 +
    inside * 18 +
    distinct * 4 +
    widths * 2 +
    heights * 2 -
    terminalDistance * 2 -
    (template.nodes - n) * 11 -
    Math.abs(Math.log(Math.max(0.01, aspect / boardRatio))) * 12
  if (inside === 0) score -= 45

  const connections = Array.from({ length: n - 1 }, (_, i) => ({ id: i + 1, from: i + 1, to: i + 2 }))
  const first = outRooms[0]
  return {
    score,
    layout: {
      ...request,
      width: contentW + 4,
      height: contentH + 4,
      rooms: outRooms,
      connections,
      blocked: [],
      entrance: {
        room: first.id,
        cell: {
          a: first.position.a + Math.floor(first.width / 2),
          b: first.position.b + Math.floor(first.height / 2),
        },
      },
    },
  }
}

function randomUnit(pick) {
  return pick(1000000000) / 1000000000
}

function centerOfBox(box) {
  return { a: box.x + Math.floor(box.w / 2), b: box.y + Math.floor(box.h / 2) }
}

function distanceBetween(a, b) {
  return Math.hypot(a.a - b.a, a.b - b.b)
}

// Insertion tour followed by 2-opt uncrossing. The result is a Euclidean cycle
// through every chamber center; rotating or reversing it does not change it.
function buildCaveTour(centers, pick) {
  const n = centers.length
  if (n <= 2) return centers.map((_, i) => i)
  if (n === 3) {
    const order = [0, 1, 2]
    if (pick(2) === 1) order.reverse()
    return order
  }
  const start = pick(n)
  let far = start === 0 ? 1 : 0
  let farDistance = -1
  for (let i = 0; i < n; i++) {
    if (i === start) continue
    const distance = distanceBetween(centers[start], centers[i])
    if (distance > farDistance) {
      farDistance = distance
      far = i
    }
  }
  const tour = [start, far]
  const used = new Set(tour)
  while (tour.length < n) {
    let next = -1
    let nearest = Infinity
    for (let i = 0; i < n; i++) {
      if (used.has(i)) continue
      for (const vertex of tour) {
        const distance = distanceBetween(centers[i], centers[vertex])
        if (distance < nearest) {
          nearest = distance
          next = i
        }
      }
    }
    let insertAt = 1
    let increase = Infinity
    for (let k = 0; k < tour.length; k++) {
      const a = centers[tour[k]]
      const b = centers[tour[(k + 1) % tour.length]]
      const c = centers[next]
      const delta = distanceBetween(a, c) + distanceBetween(c, b) - distanceBetween(a, b)
      if (delta < increase) {
        increase = delta
        insertAt = k + 1
      }
    }
    tour.splice(insertAt, 0, next)
    used.add(next)
  }
  for (let guard = 0; guard < n * n; guard++) {
    let improved = false
    for (let i = 0; i < n - 1; i++) {
      for (let j = i + 1; j < n; j++) {
        if ((i + 1) % n === j || (j + 1) % n === i) continue
        const a = centers[tour[i]]
        const b = centers[tour[(i + 1) % n]]
        const c = centers[tour[j]]
        const d = centers[tour[(j + 1) % n]]
        const current = distanceBetween(a, b) + distanceBetween(c, d)
        const candidate = distanceBetween(a, c) + distanceBetween(b, d)
        if (candidate < current - 1e-7) {
          let left = i + 1
          let right = j
          while (left < right) {
            const swap = tour[left]
            tour[left] = tour[right]
            tour[right] = swap
            left++
            right--
          }
          improved = true
        }
      }
    }
    if (!improved) break
  }
  return tour
}

function cutCaveTour(tour, centers) {
  const n = tour.length
  let cut = 0
  let shortest = Infinity
  for (let k = 0; k < n; k++) {
    const a = centers[tour[k]]
    const b = centers[tour[(k + 1) % n]]
    const distance = Math.abs(a.a - b.a) + Math.abs(a.b - b.b)
    if (distance < shortest) {
      shortest = distance
      cut = k
    }
  }
  const chain = []
  for (let i = 0; i < n; i++) chain.push(tour[(cut + 1 + i) % n])
  return { chain, direct: shortest }
}

function offGridCaveCandidate(request, rooms, sep, availW, availH, boardRatio, baseSize, pick) {
  const n = rooms.length
  const rand = () => randomUnit(pick)
  const ew = rooms.map(room => room.width + sep)
  const eh = rooms.map(room => room.height + sep)
  let totalArea = 0
  let maxEW = 0
  let maxEH = 0
  for (let i = 0; i < n; i++) {
    totalArea += ew[i] * eh[i]
    maxEW = Math.max(maxEW, ew[i])
    maxEH = Math.max(maxEH, eh[i])
  }
  if (maxEW > availW || maxEH > availH) return null

  // Pick a compact arena matching the board aspect, then trap excess density
  // before wasting work on a random sequential packing that cannot fit.
  const density = 0.4 + rand() * 0.08
  let arenaW = Math.max(maxEW, Math.sqrt((totalArea * boardRatio) / density))
  let arenaH = Math.max(maxEH, Math.sqrt(totalArea / (boardRatio * density)))
  if (arenaW > availW || arenaH > availH) {
    const scale = Math.min(availW / arenaW, availH / arenaH)
    arenaW = arenaW * scale
    arenaH = arenaH * scale
    if (arenaW < maxEW - 1e-6 || arenaH < maxEH - 1e-6) return null
    if (totalArea / (arenaW * arenaH) > 0.52) return null
  }
  arenaW = Math.min(availW, Math.max(maxEW, Math.round(arenaW)))
  arenaH = Math.min(availH, Math.max(maxEH, Math.round(arenaH)))
  if (arenaW < maxEW || arenaH < maxEH) return null

  // Random sequential packing of effective boxes (room plus separation margin).
  const cx = new Array(n).fill(0)
  const cy = new Array(n).fill(0)
  const order = shuffle(Array.from({ length: n }, (_, i) => i), pick)
  const placed = []
  for (const i of order) {
    const hx = ew[i] / 2
    const hy = eh[i] / 2
    const minX = hx
    const maxX = arenaW - hx
    const minY = hy
    const maxY = arenaH - hy
    let accepted = false
    for (let attempt = 0; attempt < 700; attempt++) {
      const x = minX + rand() * (maxX - minX)
      const y = minY + rand() * (maxY - minY)
      let clear = true
      for (const j of placed) {
        if (Math.abs(x - cx[j]) < (ew[i] + ew[j]) / 2 - 1e-4 && Math.abs(y - cy[j]) < (eh[i] + eh[j]) / 2 - 1e-4) {
          clear = false
          break
        }
      }
      if (!clear) continue
      cx[i] = x
      cy[i] = y
      placed.push(i)
      accepted = true
      break
    }
    if (!accepted) return null
  }

  // Rotate the continuous cloud off the cardinal axes before any snapping.
  const angle = ((22 + rand() * 22) * Math.PI) / 180 * (pick(2) === 0 ? 1 : -1)
  const cos = Math.cos(angle)
  const sin = Math.sin(angle)
  let meanX = 0
  let meanY = 0
  for (let i = 0; i < n; i++) {
    meanX += cx[i]
    meanY += cy[i]
  }
  meanX /= n
  meanY /= n
  for (let i = 0; i < n; i++) {
    const dx = cx[i] - meanX
    const dy = cy[i] - meanY
    cx[i] = meanX + dx * cos - dy * sin
    cy[i] = meanY + dx * sin + dy * cos
  }
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (let i = 0; i < n; i++) {
    minX = Math.min(minX, cx[i] - ew[i] / 2)
    maxX = Math.max(maxX, cx[i] + ew[i] / 2)
    minY = Math.min(minY, cy[i] - eh[i] / 2)
    maxY = Math.max(maxY, cy[i] + eh[i] / 2)
  }
  const spanX = maxX - minX
  const spanY = maxY - minY
  const fitScale = Math.min(1, arenaW / Math.max(1, spanX), arenaH / Math.max(1, spanY))
  const cloudX = (minX + maxX) / 2
  const cloudY = (minY + maxY) / 2
  for (let i = 0; i < n; i++) {
    cx[i] = arenaW / 2 + (cx[i] - cloudX) * fitScale
    cy[i] = arenaH / 2 + (cy[i] - cloudY) * fitScale
  }

  const clampAll = () => {
    for (let i = 0; i < n; i++) {
      const hx = ew[i] / 2
      const hy = eh[i] / 2
      cx[i] = Math.min(arenaW - hx, Math.max(hx, cx[i]))
      cy[i] = Math.min(arenaH - hy, Math.max(hy, cy[i]))
    }
  }
  const separate = (passes, attraction) => {
    for (let pass = 0; pass < passes; pass++) {
      if (attraction > 0) {
        for (let i = 0; i < n; i++) {
          cx[i] += (arenaW / 2 - cx[i]) * attraction
          cy[i] += (arenaH / 2 - cy[i]) * attraction
        }
        clampAll()
      }
      let moved = false
      for (let i = 0; i < n; i++) {
        for (let j = i + 1; j < n; j++) {
          const dx = cx[j] - cx[i]
          const dy = cy[j] - cy[i]
          const needX = (ew[i] + ew[j]) / 2
          const needY = (eh[i] + eh[j]) / 2
          const overlapX = needX - Math.abs(dx)
          const overlapY = needY - Math.abs(dy)
          if (overlapX <= 1e-6 || overlapY <= 1e-6) continue
          moved = true
          if (overlapX < overlapY) {
            const direction = dx === 0 ? (rand() < 0.5 ? -1 : 1) : Math.sign(dx)
            const push = overlapX / 2 + 0.01
            cx[i] -= direction * push
            cx[j] += direction * push
          } else {
            const direction = dy === 0 ? (rand() < 0.5 ? -1 : 1) : Math.sign(dy)
            const push = overlapY / 2 + 0.01
            cy[i] -= direction * push
            cy[j] += direction * push
          }
        }
      }
      clampAll()
      if (!moved && attraction === 0) break
    }
  }
  // Pack inward with repeated attraction, then push apart until clear.
  separate(26, 0.012 + rand() * 0.006)
  separate(180, 0)
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const overlapX = (ew[i] + ew[j]) / 2 - Math.abs(cx[j] - cx[i])
      const overlapY = (eh[i] + eh[j]) / 2 - Math.abs(cy[j] - cy[i])
      if (overlapX > 0.08 && overlapY > 0.08) return null
    }
  }

  // Snap to integer cells, then repair any rounding collision by pushing
  // boxes apart along their minimum-penetration axis.
  const boxes = rooms.map((room, i) => ({
    x: Math.min(arenaW - room.width, Math.max(0, Math.round(cx[i] - room.width / 2))),
    y: Math.min(arenaH - room.height, Math.max(0, Math.round(cy[i] - room.height / 2))),
    w: room.width,
    h: room.height,
  }))
  const clampBox = (box, x, y) => ({
    x: Math.min(arenaW - box.w, Math.max(0, x)),
    y: Math.min(arenaH - box.h, Math.max(0, y)),
  })
  for (let iteration = 0; iteration < 300; iteration++) {
    let collided = null
    for (let i = 0; i < n && collided === null; i++) {
      for (let j = i + 1; j < n; j++) {
        if (!overlap(boxes[i], boxes[j], sep)) continue
        const overlapX = Math.min(
          boxes[i].x + boxes[i].w + sep - boxes[j].x,
          boxes[j].x + boxes[j].w + sep - boxes[i].x,
        )
        const overlapY = Math.min(
          boxes[i].y + boxes[i].h + sep - boxes[j].y,
          boxes[j].y + boxes[j].h + sep - boxes[i].y,
        )
        if (overlapX > 0 && overlapY > 0) {
          collided = { i, j, overlapX, overlapY }
          break
        }
      }
    }
    if (collided === null) break
    const { i, j, overlapX, overlapY } = collided
    const a = boxes[i]
    const b = boxes[j]
    if (overlapX < overlapY || (overlapX === overlapY && (i + j) % 2 === 0)) {
      const total = Math.max(1, Math.ceil(overlapX))
      const half = Math.floor(total / 2)
      const direction = a.x <= b.x ? -1 : 1
      const nextA = clampBox(a, a.x + direction * half, a.y)
      const nextB = clampBox(b, b.x - direction * (total - half), b.y)
      a.x = nextA.x
      b.x = nextB.x
    } else {
      const total = Math.max(1, Math.ceil(overlapY))
      const half = Math.floor(total / 2)
      const direction = a.y <= b.y ? -1 : 1
      const nextA = clampBox(a, a.x, a.y + direction * half)
      const nextB = clampBox(b, b.x, b.y - direction * (total - half))
      a.y = nextA.y
      b.y = nextB.y
    }
  }
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) if (overlap(boxes[i], boxes[j], sep)) return null
  }

  const centers = boxes.map(centerOfBox)
  const tour = buildCaveTour(centers, pick)
  const { chain, direct } = cutCaveTour(tour, centers)
  if (direct >= 20) return null
  if (pick(2) === 1) chain.reverse()
  const orderedCenters = chain.map(index => centers[index])
  const orderedBoxes = chain.map(index => boxes[index])
  const orderedRooms = chain.map(index => rooms[index])

  const linkCount = n
  let nearAxis = 0
  const chainLinks = []
  for (let i = 0; i < n; i++) {
    const p = orderedCenters[i]
    const q = orderedCenters[(i + 1) % n]
    const dx = q.a - p.a
    const dy = q.b - p.b
    if (Math.min(Math.abs(dx), Math.abs(dy)) <= 2) nearAxis++
    if (i < n - 1) chainLinks.push({ dx, dy, length: Math.hypot(dx, dy) })
  }
  if (n >= 5 && nearAxis / linkCount > 0.4) return null

  let maxRun = 1
  let currentRun = 1
  for (let i = 1; i < chainLinks.length; i++) {
    const p = chainLinks[i - 1]
    const q = chainLinks[i]
    const denom = Math.max(1, p.length * q.length)
    const cross = Math.abs(p.dx * q.dy - p.dy * q.dx) / denom
    const dot = p.dx * q.dx + p.dy * q.dy
    if (dot > 0 && cross <= 0.12) {
      currentRun++
      if (currentRun > maxRun) maxRun = currentRun
    } else {
      currentRun = 1
    }
  }
  if (n >= 5 && maxRun >= 2) return null

  const rowCounts = new Map()
  const colCounts = new Map()
  let minCX = Infinity
  let maxCX = -Infinity
  let minCY = Infinity
  let maxCY = -Infinity
  for (const point of orderedCenters) {
    rowCounts.set(point.b, (rowCounts.get(point.b) ?? 0) + 1)
    colCounts.set(point.a, (colCounts.get(point.a) ?? 0) + 1)
    minCX = Math.min(minCX, point.a)
    maxCX = Math.max(maxCX, point.a)
    minCY = Math.min(minCY, point.b)
    maxCY = Math.max(maxCY, point.b)
  }
  const maxRow = Math.max(...rowCounts.values())
  const maxCol = Math.max(...colCounts.values())
  if (n >= 6 && (maxRow >= 3 || maxCol >= 3)) return null
  if (n >= 8 && (rowCounts.size < Math.ceil(n * 0.55) || colCounts.size < Math.ceil(n * 0.55))) return null

  let inside = 0
  const centerSpanX = maxCX - minCX
  const centerSpanY = maxCY - minCY
  for (const point of orderedCenters) {
    const fx = (point.a - minCX) / Math.max(1, centerSpanX)
    const fy = (point.b - minCY) / Math.max(1, centerSpanY)
    if (fx > 0.2 && fx < 0.8 && fy > 0.2 && fy < 0.8) inside++
  }
  if (n >= 6 && inside < 2) return null

  let boxMinX = Infinity
  let boxMinY = Infinity
  let boxMaxX = -Infinity
  let boxMaxY = -Infinity
  let effectiveArea = 0
  for (const box of boxes) {
    boxMinX = Math.min(boxMinX, box.x)
    boxMinY = Math.min(boxMinY, box.y)
    boxMaxX = Math.max(boxMaxX, box.x + box.w)
    boxMaxY = Math.max(boxMaxY, box.y + box.h)
    effectiveArea += (box.w + sep) * (box.h + sep)
  }
  const spanW = boxMaxX - boxMinX
  const spanH = boxMaxY - boxMinY
  const spanArea = Math.max(1, spanW * spanH)
  const densityUsed = effectiveArea / spanArea
  if (n >= 6 && densityUsed < 0.24) return null
  let maxVoid = 0
  for (let sy = 0; sy < 5; sy++) {
    for (let sx = 0; sx < 5; sx++) {
      const px = boxMinX + ((sx + 0.5) / 5) * spanW
      const py = boxMinY + ((sy + 0.5) / 5) * spanH
      let nearest = Infinity
      for (const point of orderedCenters) {
        const distance = Math.hypot(point.a - px, point.b - py)
        if (distance < nearest) nearest = distance
      }
      if (nearest > maxVoid) maxVoid = nearest
    }
  }
  const voidRatio = maxVoid / Math.max(1, Math.hypot(spanW, spanH))
  if (n >= 6 && voidRatio > 0.36) return null

  let routeEstimate = 0
  for (let i = 1; i < n; i++) {
    const p = orderedCenters[i - 1]
    const q = orderedCenters[i]
    routeEstimate += Math.abs(p.a - q.a) + Math.abs(p.b - q.b)
  }
  if (n >= 8 && routeEstimate < direct + 58) return null

  const distinct = new Set(orderedRooms.map(room => room.width + 'x' + room.height)).size
  const widths = new Set(orderedRooms.map(room => room.width)).size
  const heights = new Set(orderedRooms.map(room => room.height)).size
  const aspect = spanW / Math.max(1, spanH)
  let score = 0
  score -= (nearAxis / linkCount) * 130
  score -= maxRun * 28
  score -= voidRatio * 70
  score -= Math.max(0, maxRow - 2) * 10 + Math.max(0, maxCol - 2) * 10
  score -= direct * 2.2
  score += Math.min(routeEstimate, direct + 100) * 0.15
  score += Math.min(inside, 5) * 5
  score += distinct * 4 + widths * 2 + heights * 2
  score -= Math.abs(Math.log(Math.max(0.01, aspect / boardRatio))) * 14
  score -= Math.abs(densityUsed - 0.5) * 20

  const shiftA = 2 - boxMinX
  const shiftB = 2 - boxMinY
  const outRooms = orderedBoxes.map((box, i) => ({
    id: i + 1,
    role: i === 0 ? 1 : i === n - 1 ? 2 : 0,
    width: box.w,
    height: box.h,
    position: { a: box.x + shiftA, b: box.y + shiftB },
  }))
  const connections = Array.from({ length: n - 1 }, (_, i) => ({ id: i + 1, from: i + 1, to: i + 2 }))
  const first = outRooms[0]
  return {
    score,
    layout: {
      ...request,
      width: spanW + 4,
      height: spanH + 4,
      rooms: outRooms,
      connections,
      blocked: [],
      entrance: {
        room: first.id,
        cell: {
          a: first.position.a + Math.floor(first.width / 2),
          b: first.position.b + Math.floor(first.height / 2),
        },
      },
    },
  }
}

// Mirrors the kernel's single-contact router so a scattered candidate is only
// returned when every chamber pair can actually be joined without pinching a
// passage between neighboring rooms.
function caveRoutesReachable(layout) {
  const { width, height, rooms, connections } = layout
  const area = width * height
  const owners = new Int16Array(area)
  const blocked = new Uint8Array(area)
  for (const room of rooms) {
    const { a, b } = room.position
    for (let y = b; y < b + room.height; y++) {
      for (let x = a; x < a + room.width; x++) {
        if (x < 0 || y < 0 || x >= width || y >= height) return false
        owners[y * width + x] = room.id
      }
    }
  }
  const byId = new Map(rooms.map(room => [room.id, room]))
  const neighbors = index => {
    const x = index % width
    const y = Math.floor(index / width)
    const list = []
    if (x > 0) list.push(index - 1)
    if (x + 1 < width) list.push(index + 1)
    if (y > 0) list.push(index - width)
    if (y + 1 < height) list.push(index + width)
    return list
  }
  const contactAt = index => {
    if (owners[index] !== 0 || blocked[index] !== 0) return -2
    let contact = 0
    for (const next of neighbors(index)) {
      if (owners[next] !== 0) {
        if (contact !== 0 && contact !== owners[next]) return -1
        contact = owners[next]
      } else if (blocked[next] !== 0) {
        return -1
      }
    }
    return contact
  }
  const previous = new Int32Array(area)
  const queue = new Int32Array(area)
  for (const connection of connections) {
    const from = byId.get(connection.from)
    const to = byId.get(connection.to)
    if (from === undefined || to === undefined) return false
    previous.fill(-1)
    let head = 0
    let tail = 0
    const a = from.position.a
    const b = from.position.b
    const right = a + from.width
    const bottom = b + from.height
    const perimeter = []
    for (let x = a; x < right; x++) {
      if (b - 1 >= 0) perimeter.push((b - 1) * width + x)
      if (bottom < height) perimeter.push(bottom * width + x)
    }
    for (let y = b; y < bottom; y++) {
      if (a - 1 >= 0) perimeter.push(y * width + a - 1)
      if (right < width) perimeter.push(y * width + right)
    }
    for (const index of perimeter) {
      if (contactAt(index) !== from.id) continue
      previous[index] = index
      queue[tail++] = index
    }
    let reached = -1
    let via = -1
    while (head < tail && reached < 0) {
      const current = queue[head++]
      for (const next of neighbors(current)) {
        if (previous[next] !== -1) continue
        const contact = contactAt(next)
        if (contact === to.id) {
          reached = next
          via = current
          break
        }
        if (contact === 0) {
          previous[next] = current
          queue[tail++] = next
        }
      }
    }
    if (reached < 0) return false
    blocked[reached] = 1
    let step = via
    for (;;) {
      blocked[step] = 1
      const parent = previous[step]
      if (parent === step) break
      step = parent
    }
  }
  return true
}

// Seed-driven chambers scattered in continuous space, compacted and relaxed
// off-grid, then threaded by a short non-crossing tour whose shortest edge is
// cut so the entrance and final encounter sit next to each other. The old
// folded template is retained only as a constrained fallback for cramped boards.
export function prepareCave(request, { count, size, gap }, pick) {
  if (!Number.isInteger(count) || count < 3 || count > 16) throw new RangeError('Use 3–16 cave chambers.')
  if (!Number.isInteger(size) || size < 3) throw new RangeError('Use a cave room side of at least three cells.')
  if (!Number.isInteger(gap) || gap < 1) throw new RangeError('Use a positive cave separation.')

  const n = count
  const baseSize = size
  const requestedGap = Math.max(1, gap)
  const safeSep = Math.max(2, requestedGap)
  const margin = 2
  const compactCap = baseSize <= 6 ? 54 : Infinity
  const availW = Math.max(4, Math.min(request.width - margin * 2, compactCap))
  const availH = Math.max(4, Math.min(request.height - margin * 2, compactCap))
  const boardRatio = Math.min(1.8, Math.max(0.55, request.width / request.height))
  const stages = [
    { sep: safeSep, variation: 3, hall: 2 },
    { sep: 2, variation: 3, hall: 2 },
    { sep: 2, variation: 2, hall: 1 },
    { sep: 2, variation: 1, hall: 0 },
    { sep: 2, variation: 0, hall: 0 },
  ]

  const search = (sep, variation, hall, attempts, target, minDistinct) => {
    const candidates = []
    for (let attempt = 0; attempt < attempts && candidates.length < target; attempt++) {
      const rooms = drawCaveRooms(n, baseSize, pick, variation, hall)
      if (minDistinct > 0 && n >= 8) {
        const signatures = new Set(rooms.map(room => room.width + 'x' + room.height)).size
        if (signatures < minDistinct) continue
      }
      const candidate = offGridCaveCandidate(request, rooms, sep, availW, availH, boardRatio, baseSize, pick)
      if (candidate !== null) candidates.push(candidate)
    }
    if (candidates.length === 0) return null
    candidates.sort((a, b) => b.score - a.score)
    for (const candidate of candidates) {
      if (caveRoutesReachable(candidate.layout)) return candidate
    }
    return null
  }

  for (const stage of stages) {
    const minDistinct = stage.variation >= 2 ? 4 : 1
    const result = search(stage.sep, stage.variation, stage.hall, 40, 8, minDistinct)
    if (result !== null) return result.layout
  }

  // Constrained legacy fallback: a folded grid cycle, used only if continuous
  // packing cannot satisfy the board at all.
  const foldedStages = [
    { sep: safeSep, variation: 3, hall: 2, off: 2, bend: 2 },
    { sep: 2, variation: 3, hall: 2, off: 2, bend: 2 },
    { sep: 2, variation: 2, hall: 1, off: 1, bend: 1 },
    { sep: 2, variation: 1, hall: 0, off: 0, bend: 1 },
    { sep: 2, variation: 0, hall: 0, off: 0, bend: 0 },
  ]
  for (const stage of foldedStages) {
    const candidates = []
    for (let attempt = 0; attempt < 6 && candidates.length < 7; attempt++) {
      const rooms = drawCaveRooms(n, baseSize, pick, stage.variation, stage.hall)
      const maxW = Math.max(...rooms.map(room => room.width))
      const maxH = Math.max(...rooms.map(room => room.height))
      const templates = caveTemplates(n, maxW, maxH, stage.sep, availW, availH, boardRatio)
      if (templates.length === 0) continue
      for (const template of templates.slice(0, Math.min(3, templates.length))) {
        if (candidates.length >= 7) break
        for (let retry = 0; retry < 2 && candidates.length < 7; retry++) {
          const candidate = assembleCave(request, rooms, template, stage.sep, stage.off, stage.bend, pick, availW, availH, baseSize)
          if (candidate !== null) candidates.push(candidate)
        }
      }
    }
    if (candidates.length > 0) {
      candidates.sort((a, b) => b.score - a.score)
      return candidates[0].layout
    }
  }
  for (let side = baseSize; side >= 5; side--) {
    const rooms = Array.from({ length: n }, () => ({ width: side, height: side }))
    const templates = caveTemplates(n, side, side, 2, availW, availH, boardRatio)
    for (const template of templates.slice(0, 4)) {
      const candidate = assembleCave(request, rooms, template, 2, 0, 0, pick, availW, availH, baseSize)
      if (candidate !== null) return candidate.layout
    }
  }
  throw new RangeError('The cave chambers do not fit on this board.')
}

const sculpted = new WeakSet()

// Organic contour growth controlled by the walkable skeleton. Original dry
// cells, water, blocked rock, doors, paths, centers and the drawn boundary are
// untouched. New floor can only join dry cells that belong to the same room
// or connection, so separate folds or non-incident corridors never bridge into
// a shortcut.
export function sculptCave(layout, seed) {
  if (layout === null || typeof layout !== 'object' || layout.profile !== EBgsProfile.Cave) return layout
  if (sculpted.has(layout)) return layout
  const width = layout.width
  const height = layout.height
  const original = layout.cells
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1 || !original || original.length !== width * height) return layout
  const cells = Uint8Array.from(original)
  const size = width * height
  const dry = kind => kind === EBgsCellKind.Room || kind === EBgsCellKind.Passage || kind === EBgsCellKind.Door
  const endpoints = new Array(size).fill(null)
  const connectionAt = new Int32Array(size)
  const insideRoom = new Uint8Array(size)

  for (const room of layout.rooms) {
    const { a, b } = room.position
    for (let y = b; y < b + room.height; y++) {
      for (let x = a; x < a + room.width; x++) {
        if (x < 0 || y < 0 || x >= width || y >= height) continue
        const index = y * width + x
        insideRoom[index] = 1
        if (dry(cells[index]) && endpoints[index] === null) endpoints[index] = [room.id]
      }
    }
  }
  for (const connection of layout.connections) {
    const pair = [connection.from, connection.to]
    for (const cell of connection.path) {
      if (cell.a < 0 || cell.b < 0 || cell.a >= width || cell.b >= height) continue
      const index = cell.b * width + cell.a
      if (!dry(cells[index])) continue
      endpoints[index] = pair
      connectionAt[index] = connection.id
    }
  }

  const neighbors = index => {
    const x = index % width
    const y = Math.floor(index / width)
    const list = []
    if (x > 0) list.push(index - 1)
    if (x + 1 < width) list.push(index + 1)
    if (y > 0) list.push(index - width)
    if (y + 1 < height) list.push(index + width)
    return list
  }
  const diagonals = index => {
    const x = index % width
    const y = Math.floor(index / width)
    const list = []
    if (x > 0 && y > 0) list.push(index - width - 1)
    if (x + 1 < width && y > 0) list.push(index - width + 1)
    if (x > 0 && y + 1 < height) list.push(index + width - 1)
    if (x + 1 < width && y + 1 < height) list.push(index + width + 1)
    return list
  }

  const labelCell = index => {
    const around = neighbors(index).filter(next => dry(cells[next]) && endpoints[next] !== null)
    if (around.length === 0) return null
    let linked = endpoints[around[0]]
    for (let i = 1; i < around.length; i++) {
      const other = endpoints[around[i]]
      const nextLinked = linked.filter(id => other.includes(id))
      if (nextLinked.length === 0) return null
      linked = nextLinked
    }
    let connection = 0
    for (const next of around) {
      const id = connectionAt[next]
      if (id === 0) continue
      if (connection !== 0 && connection !== id) return null
      connection = id
    }
    const touchesRoom = around.some(next => cells[next] === EBgsCellKind.Room)
    return { around, linked, connection, touchesRoom }
  }

  const added = new Uint8Array(size)
  const routeLength = array => {
    const first = layout.rooms[0]
    const last = layout.rooms[layout.rooms.length - 1]
    if (first === undefined || last === undefined) return -1
    const startCell = {
      a: first.position.a + Math.floor(first.width / 2),
      b: first.position.b + Math.floor(first.height / 2),
    }
    const goalCell = {
      a: last.position.a + Math.floor(last.width / 2),
      b: last.position.b + Math.floor(last.height / 2),
    }
    if (!dry(array[startCell.b * width + startCell.a]) || !dry(array[goalCell.b * width + goalCell.a])) return -1
    const start = startCell.b * width + startCell.a
    const goal = goalCell.b * width + goalCell.a
    const distance = new Int32Array(size).fill(-1)
    const queue = new Int32Array(size)
    let head = 0
    let tail = 0
    queue[tail++] = start
    distance[start] = 0
    while (head < tail) {
      const current = queue[head++]
      if (current === goal) return distance[current]
      for (const next of neighbors(current)) {
        if (distance[next] !== -1 || !dry(array[next])) continue
        distance[next] = distance[current] + 1
        queue[tail++] = next
      }
    }
    return -1
  }
  const firstCenter = {
    a: layout.rooms[0].position.a + Math.floor(layout.rooms[0].width / 2),
    b: layout.rooms[0].position.b + Math.floor(layout.rooms[0].height / 2),
  }
  const lastRoom = layout.rooms[layout.rooms.length - 1]
  const lastCenter = {
    a: lastRoom.position.a + Math.floor(lastRoom.width / 2),
    b: lastRoom.position.b + Math.floor(lastRoom.height / 2),
  }
  const direct =
    Math.abs(firstCenter.a - lastCenter.a) + Math.abs(firstCenter.b - lastCenter.b)
  const beforeRoute = routeLength(cells)
  const routeOkay = () => {
    const after = routeLength(cells)
    if (after < 0) return false
    if (beforeRoute >= 0 && after <= Math.floor(beforeRoute * 0.8)) return false
    if (after <= direct + 30) return false
    return true
  }

  const rounds = 5
  const snapshot = () => ({
    cells: cells.slice(),
    endpoints: endpoints.slice(),
    connectionAt: connectionAt.slice(),
    added: added.slice(),
  })
  const restore = state => {
    cells.set(state.cells)
    for (let i = 0; i < size; i++) {
      endpoints[i] = state.endpoints[i]
      connectionAt[i] = state.connectionAt[i]
      added[i] = state.added[i]
    }
  }
  const history = []
  for (let round = 0; round < rounds; round++) {
    const additions = []
    for (let index = 0; index < size; index++) {
      if (cells[index] !== EBgsCellKind.Empty || insideRoom[index] === 1) continue
      const label = labelCell(index)
      if (label === null) continue
      const support4 = label.around.length
      const diagonalDry = diagonals(index).filter(next => dry(cells[next])).length
      const roll = hash(seed ^ (0x6d2b79f5 + round * 0x45d9f3b), index) % 100
      let chance
      if (round === 0) chance = 48 + support4 * 12 + diagonalDry * 4
      else if (round === 1) chance = 26 + support4 * 10 + diagonalDry * 5
      else if (round === 2) chance = 13 + support4 * 8 + diagonalDry * 5
      else if (round === 3) chance = 7 + support4 * 6 + diagonalDry * 5
      else chance = 3 + support4 * 5 + diagonalDry * 4
      if (support4 === 1 && diagonalDry < 2) chance -= 38
      if (support4 === 1 && diagonalDry >= 2) chance += 12
      if (support4 >= 2) chance += 20
      if (diagonalDry >= 5) chance += 16
      if (roll >= chance) continue
      additions.push({ index, label, roll })
    }
    if (additions.length === 0) break
    for (const { index, label, roll } of additions) {
      cells[index] =
        label.touchesRoom && (roll & 3) !== 0 ? EBgsCellKind.Room : EBgsCellKind.Passage
      endpoints[index] = label.linked
      connectionAt[index] = label.connection
      added[index] = 1
    }
    history.push(snapshot())
  }

  const smoothAndPrune = (withSmooth, withPrune) => {
    if (withSmooth) {
      const smooth = []
      for (let index = 0; index < size; index++) {
        if (cells[index] !== EBgsCellKind.Empty || insideRoom[index] === 1) continue
        const label = labelCell(index)
        if (label === null) continue
        const support4 = label.around.length
        const diagonalDry = diagonals(index).filter(next => dry(cells[next])).length
        if (support4 >= 3 || (support4 >= 2 && diagonalDry >= 4) || (support4 >= 1 && diagonalDry >= 6)) {
          smooth.push({ index, label })
        }
      }
      for (const { index, label } of smooth) {
        cells[index] =
          label.touchesRoom && (hash(seed ^ 0x2f9e, index) & 1) === 0
            ? EBgsCellKind.Room
            : EBgsCellKind.Passage
        endpoints[index] = label.linked
        connectionAt[index] = label.connection
        added[index] = 1
      }
    }
    if (withPrune) {
      for (let pass = 0; pass < 2; pass++) {
        for (let index = 0; index < size; index++) {
          if (added[index] === 0 || cells[index] === EBgsCellKind.Empty) continue
          const card = neighbors(index).filter(next => dry(cells[next])).length
          const diag = diagonals(index).filter(next => dry(cells[next])).length
          if (card <= 1 && diag <= 1) {
            cells[index] = EBgsCellKind.Empty
            endpoints[index] = null
            connectionAt[index] = 0
          }
        }
      }
    }
  }

  let accepted = false
  for (let level = history.length; level >= 1; level--) {
    restore(history[level - 1])
    const preSmooth = snapshot()
    smoothAndPrune(true, true)
    if (routeOkay()) {
      accepted = true
      break
    }
    restore(preSmooth)
    smoothAndPrune(false, true)
    if (routeOkay()) {
      accepted = true
      break
    }
  }
  if (!accepted) {
    // Leave the dry skeleton untouched rather than introduce a bypass.
    cells.set(original)
    for (let i = 0; i < size; i++) {
      endpoints[i] = null
      connectionAt[i] = 0
      added[i] = 0
    }
  }

  const result = { ...layout, cells }
  sculpted.add(result)
  return result
}
