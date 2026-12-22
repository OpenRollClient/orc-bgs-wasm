// Shared, serializable encounter interaction plans for non-combat final
// encounter rooms and jail cells. The plan is pure data: every node binds to a
// real placement, every action declares predicates and results, and the
// evaluator returns a fresh state without mutating its input or duplicating
// durable consequences.

const NONCOMBAT_OBJECTIVES = new Set(['puzzle', 'rescue', 'treasure', 'special', 'trap'])
const CAPTIVES = ['Mira', 'Tomas', 'Elowen', 'Bram', 'Sefa', 'Niall', 'Yara', 'Oren']
const RELICS = ['Sunlit Reliquary', 'Amber Heart', 'Pale Crown', 'Drowned Idol', 'Ember Chalice', 'Moonlit Shard']
const RUNES = ['Sun', 'Moon', 'Thorn', 'Wave', 'Flame', 'Eye']

function hash(seed, value) {
  let x = ((seed >>> 0) ^ Math.imul((value >>> 0) + 1, 0x9e3779b9)) >>> 0
  x = Math.imul(x ^ (x >>> 16), 0x7feb352d)
  x = Math.imul(x ^ (x >>> 15), 0x846ca68b)
  return (x ^ (x >>> 16)) >>> 0
}

function pick(list, seed, value) {
  return list[hash(seed, value) % list.length]
}

function runeChoices(seed, roomId) {
  const start = hash(seed, roomId * 31 + 11) % RUNES.length
  const step = 1 + (hash(seed, roomId * 37 + 13) % (RUNES.length - 1))
  const choices = []
  for (let i = 0; i < 3; i++) choices.push(RUNES[(start + i * step) % RUNES.length])
  const correctIndex = hash(seed, roomId * 41 + 17) % choices.length
  return { choices, correct: choices[correctIndex] }
}

function clueText(seed, roomId) {
  const { correct } = runeChoices(seed, roomId)
  return `The worn margin reads: “When the bell fades, answer the seal with the ${correct} rune.”`
}

function captiveName(seed, roomId) {
  return pick(CAPTIVES, seed, roomId * 43 + 19)
}

function relicName(seed, roomId) {
  return pick(RELICS, seed, roomId * 47 + 23)
}

function cellKey(cell) {
  return cell.a + ',' + cell.b
}

function choosePlacement(ps, predicate, used) {
  let fallback = null
  for (const p of ps) {
    if (used.has(p)) continue
    if (fallback === null) fallback = p
    if (predicate(p)) { used.add(p); return p }
  }
  if (fallback !== null) { used.add(fallback); return fallback }
  return null
}

function ensureDistinct(ps, preferred, used, fallbackPredicate = () => true) {
  const direct = choosePlacement(ps, preferred, used)
  if (direct !== null) return direct
  return choosePlacement(ps, fallbackPredicate, used)
}

// Annotate the placements of a role-2 cave chamber with the objective's
// deterministic data. This keeps the encounter recoverable from placements
// plus rooms even after a consumer has mapped the level.
export function markObjectivePlacements(placements, objective, seed, room, floor = 0) {
  if (!objective || objective.combat || !NONCOMBAT_OBJECTIVES.has(objective.key)) return placements
  const s = seed >>> 0
  const used = new Set()
  for (const p of placements) {
    p.objective = objective.key
    p.objectiveTitle = objective.title
    p.objectiveCombat = false
    p.objectiveSeed = s
  }
  if (objective.key === 'puzzle') {
    const clue = ensureDistinct(placements, p => p.kind === 'book', used, p => p.kind === 'banner' || p.kind === 'interaction')
    const seal = ensureDistinct(placements, p => p.kind === 'crystal', used, p => p.kind === 'interaction' || p.kind === 'banner')
    if (clue) {
      clue.role = 'clue'
      clue.clue = clue.clue ?? clueText(s, room.id)
    }
    if (seal) {
      seal.role = 'seal'
      seal.rune = seal.rune ?? runeChoices(s, room.id).correct
    }
  } else if (objective.key === 'rescue') {
    const key = ensureDistinct(placements, p => p.kind === 'key', used, p => p.category === 'item')
    const cage = ensureDistinct(placements, p => p.kind === 'cage' || p.kind === 'cell-gate', used, p => p.kind === 'bones' || p.category === 'prop')
    const captive = ensureDistinct(placements, p => p.kind === 'interaction', used, p => p.kind === 'bones' || p.kind === 'banner')
    const cellId = `rescue-f${floor}-r${room.id}`
    const lockId = `lock-${cellId}`
    const name = captiveName(s, room.id)
    if (key) {
      key.role = 'keeper-key'
      key.name = "Keeper's key"
      key.unlocks = lockId
      key.cellId = cellId
    }
    if (cage) {
      cage.role = 'cage'
      cage.gate = true
      cage.lockId = lockId
      cage.cellId = cellId
      cage.name = 'Locked cage'
      cage.blocking = false
    }
    if (captive) {
      captive.role = 'captive'
      captive.name = name
      captive.captive = name
      captive.cellId = cellId
      captive.cageLockId = lockId
    }
  } else if (objective.key === 'treasure') {
    const cache = ensureDistinct(placements, p => p.kind === 'chest', used, p => p.kind === 'interaction' || p.category === 'prop')
    const relic = ensureDistinct(placements, p => p.kind === 'gold', used, p => p.kind === 'interaction' || p.kind === 'chest')
    const name = relicName(s, room.id)
    if (cache) {
      cache.role = 'cache'
      cache.name = 'Relic cache'
    }
    if (relic) {
      relic.role = 'relic'
      relic.name = name
      relic.relic = true
    }
  } else if (objective.key === 'special') {
    const offer = ensureDistinct(placements, p => p.kind === 'altar', used, p => p.kind === 'interaction' || p.kind === 'banner')
    if (offer) {
      offer.role = 'offer'
      offer.name = 'Whispering Sanctum'
    }
  } else if (objective.key === 'trap') {
    const trap = ensureDistinct(placements, p => p.kind === 'snare', used, p => p.kind === 'plate' || p.kind === 'interaction')
    if (trap) {
      trap.role = 'snare'
      trap.name = 'Snare'
      if (trap.category !== 'trap') {
        trap.clue = trap.clue ?? 'Taut wire across the path'
        trap.trigger = trap.trigger ?? 'Cross the wire'
        trap.effect = trap.effect ?? 'Drop a net'
        trap.counter = trap.counter ?? 'Cut the wire'
      }
    }
  }
  return placements
}

function placementMeta(ps, role, kinds) {
  return ps.find(p => p.role === role) ?? ps.find(p => kinds.includes(p.kind)) ?? null
}

function objectiveSeedOf(ps, options, roomId) {
  if (typeof options.seed === 'number') return options.seed >>> 0
  for (const p of ps) if (typeof p.objectiveSeed === 'number') return p.objectiveSeed >>> 0
  return hash(roomId, 1)
}

function scopeOf(placements, level, options) {
  if (typeof options.scope === 'string' && options.scope !== '') return options.scope
  if (level && typeof level.scope === 'string' && level.scope !== '') return level.scope
  const stampedScope = placements.find(p => typeof p.objectiveScope === 'string' && p.objectiveScope !== '')
  if (stampedScope) return stampedScope.objectiveScope
  const ids = placements.map(p => p.id).filter(id => typeof id === 'string').sort()
  if (ids.length) {
    const id = ids[0]
    const slash = id.lastIndexOf('/')
    if (slash > 0) return id.slice(0, slash)
  }
  return 'encounter'
}

function nodeBase(planId, objective, roomId, placement, role) {
  return {
    id: placement.id + '/' + role,
    planId,
    objective,
    roomId,
    role,
    kind: placement.kind,
    label: placement.name ?? role,
    placementId: placement.id,
    cell: { a: placement.cell.a, b: placement.cell.b },
    actions: [],
  }
}

function buildJailPlan(room, ps, context) {
  const gates = ps.filter(p => (p.kind === 'cell-gate' || p.gate === true) && typeof p.lockId === 'string' && p.lockId !== '')
  if (!gates.length) return null
  const keys = ps.filter(p => p.kind === 'key')
  const planId = `${context.scope}/jail/${room.id}`
  const nodes = []
  const gateOrder = []
  for (const gate of gates) {
    const lockId = gate.lockId
    const key = keys.find(k => k.unlocks === lockId) ?? keys.find(k => k.cellId === gate.cellId) ?? null
    if (key) {
      const node = nodeBase(planId, 'jail', room.id, key, 'key')
      node.label = 'Cell key'
      node.name = 'Cell key'
      node.lockId = lockId
      node.unlocks = lockId
      node.cellId = key.cellId ?? gate.cellId
      node.actions = [{
        id: 'collect',
        label: 'Collect the cell key',
        requires: [],
        result: {
          sets: { [`key:${lockId}`]: true },
          consequence: `key-collected:${key.id}`,
          consequenceLabel: 'Cell key collected',
          message: 'The cell key is in hand.',
        },
      }]
      nodes.push(node)
    }
    const gateNode = nodeBase(planId, 'jail', room.id, gate, 'gate')
    gateNode.label = 'Cell gate'
    gateNode.name = 'Locked cell gate'
    gateNode.gate = true
    gateNode.lockId = lockId
    gateNode.cellId = gate.cellId
    gateNode.actions = [{
      id: 'unlock',
      label: 'Unlock the cell gate',
      requires: [{ kind: 'flag', key: `key:${lockId}` }],
      result: {
        sets: { [`open:${lockId}`]: true },
        consequence: `gate-unlocked:${lockId}`,
        consequenceLabel: 'Cell gate unlocked',
        message: 'Only the matching cell gate opens.',
      },
    }]
    nodes.push(gateNode)
    gateOrder.push({ lockId, gateNodeId: gateNode.id })
  }
  return {
    id: planId,
    scope: context.scope,
    roomId: room.id,
    objective: 'jail',
    title: 'Jail',
    purpose: room.purpose ?? 'Jail',
    combat: false,
    seed: context.seed,
    nodes,
    completion: {
      kind: 'allFlags',
      keys: gateOrder.map(entry => `open:${entry.lockId}`),
      label: 'Unlock every cell with its matching key',
    },
    retreat: { free: true, label: 'Retreat' },
    ...(context.entry ? { retreatCell: { a: context.entry.a, b: context.entry.b } } : {}),
  }
}

function buildPuzzlePlan(room, ps, context, planId, seed) {
  const clue = placementMeta(ps, 'clue', ['book'])
  const seal = placementMeta(ps, 'seal', ['crystal'])
  if (!clue || !seal) return null
  const runes = runeChoices(seed, room.id)
  const text = clue.clue ?? clueText(seed, room.id)
  const clueNode = nodeBase(planId, 'puzzle', room.id, clue, 'clue')
  clueNode.label = 'Runed clue'
  clueNode.name = 'Worn book'
  clueNode.actions = [{
    id: 'read',
    label: 'Read the clue',
    requires: [],
    result: {
      sets: { 'clue-read': true },
      tell: text,
      message: text,
    },
  }]
  const sealNode = nodeBase(planId, 'puzzle', room.id, seal, 'seal')
  sealNode.label = 'Runed seal'
  sealNode.name = 'Runed seal'
  sealNode.rune = runes.correct
  sealNode.choices = runes.choices.map((rune, index) => ({ id: 'rune-' + index, label: rune }))
  sealNode.actions = [{
    id: 'choose',
    label: 'Choose a rune',
    requires: [{ kind: 'flag', key: 'clue-read' }],
    choices: runes.choices.map((rune, index) => ({
      id: 'rune-' + index,
      label: rune,
      result: rune === runes.correct
        ? {
            completion: true,
            sets: { 'seal-open': true },
            consequence: `seal-opened:${room.id}`,
            consequenceLabel: 'The runed seal opens',
            message: `The ${rune} rune glows and the seal parts.`,
          }
        : {
            retry: true,
            warning: `The ${rune} rune rejects the touch.`,
            message: 'The runes reset. Read the clue and try again.',
          },
    })),
  }]
  return {
    id: planId,
    scope: context.scope,
    roomId: room.id,
    objective: 'puzzle',
    title: room.objectiveName ?? 'Runed Seal',
    purpose: room.purpose,
    combat: false,
    seed,
    nodes: [clueNode, sealNode],
    completion: { kind: 'flag', key: 'seal-open', label: 'Open the runed seal with the correct rune' },
    retreat: context.retreat,
  }
}

function buildRescuePlan(room, ps, context, planId, seed) {
  const key = placementMeta(ps, 'keeper-key', ['key'])
  const cage = placementMeta(ps, 'cage', ['cage'])
  const captive = placementMeta(ps, 'captive', ['interaction'])
  if (!key || !cage || !captive) return null
  const cellId = cage.cellId ?? key.cellId ?? `rescue-f${context.floor ?? 0}-r${room.id}`
  const lockId = cage.lockId ?? key.unlocks ?? `lock-${cellId}`
  const name = captive.captive ?? captive.name ?? captiveName(seed, room.id)
  const keyNode = nodeBase(planId, 'rescue', room.id, key, 'keeper-key')
  keyNode.label = "Keeper's key"
  keyNode.name = "Keeper's key"
  keyNode.keeper = true
  keyNode.lockId = lockId
  keyNode.unlocks = lockId
  keyNode.cellId = cellId
  keyNode.actions = [{
    id: 'collect',
    label: "Collect the keeper's key",
    requires: [],
    result: {
      sets: { [`key:${lockId}`]: true },
      consequence: `keeper-key-collected:${room.id}`,
      consequenceLabel: "Keeper's key collected",
      message: "The keeper's key is in hand.",
    },
  }]
  const cageNode = nodeBase(planId, 'rescue', room.id, cage, 'cage')
  cageNode.label = 'Locked cage'
  cageNode.name = 'Locked cage'
  cageNode.gate = true
  cageNode.lockId = lockId
  cageNode.cellId = cellId
  cageNode.actions = [{
    id: 'unlock',
    label: 'Unlock the cage',
    requires: [{ kind: 'flag', key: `key:${lockId}` }],
    result: {
      sets: { [`open:${lockId}`]: true },
      consequence: `cage-unlocked:${room.id}`,
      consequenceLabel: 'The cage unlocks',
      message: "The keeper's key turns; only this cage opens.",
    },
  }]
  const captiveNode = nodeBase(planId, 'rescue', room.id, captive, 'captive')
  captiveNode.label = `Release ${name}`
  captiveNode.name = name
  captiveNode.captive = name
  captiveNode.cellId = cellId
  captiveNode.cageLockId = lockId
  captiveNode.safety = 'safe'
  captiveNode.actions = [{
    id: 'release',
    label: `Release ${name} to safety`,
    requires: [
      { kind: 'flag', key: `open:${lockId}` },
      { kind: 'notFlag', key: `safe:${name}` },
    ],
    result: {
      completion: true,
      sets: { [`safe:${name}`]: true },
      consequence: `captive-safe:${room.id}:${name}`,
      consequenceLabel: `${name} reaches safety`,
      message: `${name} slips free and reaches safety.`,
    },
  }]
  return {
    id: planId,
    scope: context.scope,
    roomId: room.id,
    objective: 'rescue',
    title: room.objectiveName ?? 'Captive Alcove',
    purpose: room.purpose,
    combat: false,
    seed,
    captive: { name, safety: 'safe', cellId, lockId },
    nodes: [keyNode, cageNode, captiveNode],
    completion: { kind: 'flag', key: `safe:${name}`, label: `Release ${name} to safety` },
    retreat: context.retreat,
  }
}

function buildTreasurePlan(room, ps, context, planId, seed) {
  const cache = placementMeta(ps, 'cache', ['chest'])
  const relic = placementMeta(ps, 'relic', ['gold'])
  if (!cache || !relic) return null
  const name = relic.name ?? relicName(seed, room.id)
  const cacheNode = nodeBase(planId, 'treasure', room.id, cache, 'cache')
  cacheNode.label = 'Relic cache'
  cacheNode.name = 'Relic cache'
  cacheNode.actions = [{
    id: 'open',
    label: 'Open the relic cache',
    requires: [],
    result: {
      sets: { 'cache-open': true },
      consequence: `cache-opened:${room.id}`,
      consequenceLabel: 'The relic cache opens',
      message: `The cache opens, revealing the ${name}.`,
    },
  }]
  const relicNode = nodeBase(planId, 'treasure', room.id, relic, 'relic')
  relicNode.label = name
  relicNode.name = name
  relicNode.relic = name
  relicNode.actions = [{
    id: 'collect',
    label: `Collect the ${name}`,
    requires: [{ kind: 'flag', key: 'cache-open' }],
    result: {
      completion: true,
      sets: { 'relic-collected': true },
      consequence: `relic-collected:${room.id}:${name}`,
      consequenceLabel: `${name} recovered`,
      message: `You take the ${name} once.`,
    },
  }]
  return {
    id: planId,
    scope: context.scope,
    roomId: room.id,
    objective: 'treasure',
    title: room.objectiveName ?? 'Relic Cache',
    purpose: room.purpose,
    combat: false,
    seed,
    relic: name,
    nodes: [cacheNode, relicNode],
    completion: { kind: 'flag', key: 'relic-collected', label: `Open the cache and collect the ${name}` },
    retreat: context.retreat,
  }
}

function buildSpecialPlan(room, ps, context, planId, seed) {
  const offer = placementMeta(ps, 'offer', ['altar'])
  if (!offer) return null
  const offerText = 'A whisper offers a share of its sight in exchange for a promise never to return.'
  const offerNode = nodeBase(planId, 'special', room.id, offer, 'offer')
  offerNode.label = 'Whispering Sanctum'
  offerNode.name = 'Whispering Sanctum'
  offerNode.offer = offerText
  offerNode.actions = [
    {
      id: 'hear',
      label: 'Hear the offer',
      requires: [],
      result: {
        sets: { 'offer-heard': true },
        tell: offerText,
        message: offerText,
      },
    },
    {
      id: 'accept',
      label: 'Accept the offer',
      requires: [
        { kind: 'flag', key: 'offer-heard' },
        { kind: 'notFlag', key: 'sanctum-accepted' },
        { kind: 'notFlag', key: 'sanctum-refused' },
      ],
      result: {
        completion: true,
        sets: { 'sanctum-accepted': true },
        consequence: `sanctum-accepted:${room.id}`,
        consequenceLabel: "Accept the whisper's offer",
        message: 'The whisper settles into you; the offer is spent.',
      },
    },
    {
      id: 'refuse',
      label: 'Refuse the offer',
      requires: [
        { kind: 'flag', key: 'offer-heard' },
        { kind: 'notFlag', key: 'sanctum-accepted' },
        { kind: 'notFlag', key: 'sanctum-refused' },
      ],
      result: {
        completion: true,
        sets: { 'sanctum-refused': true },
        consequence: `sanctum-refused:${room.id}`,
        consequenceLabel: "Refuse the whisper's offer",
        message: 'You turn away; the whisper is silent.',
      },
    },
  ]
  return {
    id: planId,
    scope: context.scope,
    roomId: room.id,
    objective: 'special',
    title: room.objectiveName ?? 'Whispering Sanctum',
    purpose: room.purpose,
    combat: false,
    seed,
    nodes: [offerNode],
    consequences: [`sanctum-accepted:${room.id}`, `sanctum-refused:${room.id}`],
    completion: { kind: 'anyFlags', keys: ['sanctum-accepted', 'sanctum-refused'], label: 'Answer the offer once' },
    retreat: context.retreat,
  }
}

function buildTrapPlan(room, ps, context, planId, seed) {
  const trap = placementMeta(ps, 'snare', ['snare', 'plate'])
  if (!trap) return null
  const tell = trap.clue ?? 'Taut wire across the path'
  const trigger = trap.trigger ?? 'Cross the wire'
  const effect = trap.effect ?? 'Drop a net'
  const counter = trap.counter ?? 'Cut the wire'
  const node = nodeBase(planId, 'trap', room.id, trap, 'snare')
  node.label = 'Snare'
  node.name = 'Snare'
  node.tell = tell
  node.triggerText = trigger
  node.effectText = effect
  node.actions = [
    {
      id: 'inspect',
      label: 'Inspect the snare',
      requires: [],
      result: {
        sets: { 'snare-inspected': true },
        tell: `${tell}. ${trigger} would ${effect.toLowerCase()}.`,
        message: `You find the tell: ${tell}. ${counter} before crossing.`,
      },
    },
    {
      id: 'disarm',
      label: 'Disarm the snare',
      requires: [{ kind: 'flag', key: 'snare-inspected' }],
      result: {
        completion: true,
        sets: { 'snare-disarmed': true },
        consequence: `snare-disarmed:${room.id}`,
        consequenceLabel: 'Snare disarmed',
        message: `${counter}. The snare goes slack.`,
      },
      onFailure: {
        sets: { 'snare-triggered': true },
        consequence: `snare-triggered:${room.id}`,
        consequenceLabel: effect,
        warning: 'The snare is still armed; inspect the tell before disarming.',
        trigger,
        message: `Unsafe: ${trigger} — ${effect}.`,
      },
    },
    {
      id: 'interact',
      label: 'Cross the snare without disarming',
      requires: [{ kind: 'notFlag', key: 'snare-disarmed' }],
      result: {
        sets: { 'snare-triggered': true },
        consequence: `snare-triggered:${room.id}`,
        consequenceLabel: effect,
        warning: 'The snare is armed; interaction before disarm is unsafe.',
        trigger,
        message: `Unsafe: ${trigger} — ${effect}.`,
      },
      onFailure: {
        message: 'The snare is already disarmed.',
      },
    },
  ]
  return {
    id: planId,
    scope: context.scope,
    roomId: room.id,
    objective: 'trap',
    title: room.objectiveName ?? 'Snare Gallery',
    purpose: room.purpose,
    combat: false,
    seed,
    nodes: [node],
    completion: { kind: 'flag', key: 'snare-disarmed', label: 'Inspect the tell and disarm the snare' },
    retreat: context.retreat,
  }
}

export function planEncounters(input, roomsArg, optionsArg = {}) {
  let placements
  let rooms
  let options = optionsArg ?? {}
  let level = null
  if (input && !Array.isArray(input) && Array.isArray(input.placements)) {
    level = input
    placements = input.placements
    rooms = Array.isArray(input.rooms) ? input.rooms : []
    options = {
      ...options,
      ...(input.scope !== undefined ? { scope: input.scope } : {}),
      ...(input.finalEncounter !== undefined ? { finalEncounter: input.finalEncounter } : {}),
      ...(input.entry !== undefined ? { entry: input.entry } : {}),
    }
  } else {
    placements = Array.isArray(input) ? input : []
    rooms = Array.isArray(roomsArg) ? roomsArg : []
  }
  const scope = scopeOf(placements, level, options)
  const finalEncounter = options.finalEncounter ?? (level && level.finalEncounter) ?? null
  let entry = options.entry ?? (level && level.entry) ?? null
  if (!entry) {
    const stamped = placements.find(p => p.objectiveEntry && typeof p.objectiveEntry.a === 'number' && typeof p.objectiveEntry.b === 'number')
    if (stamped) entry = stamped.objectiveEntry
  }
  const retreatCell = finalEncounter && finalEncounter.returnCell
    ? { a: finalEncounter.returnCell.a, b: finalEncounter.returnCell.b }
    : entry ? { a: entry.a, b: entry.b } : undefined
  const retreat = retreatCell
    ? { free: true, label: 'Retreat', cell: retreatCell }
    : { free: true, label: 'Retreat' }
  const plans = []
  const orderedRooms = rooms.slice().sort((a, b) => a.id - b.id)
  for (const room of orderedRooms) {
    const ps = placements.filter(p => p.roomId === room.id)
    if (!ps.length) continue
    const context = { scope, seed: 0, entry, retreat, floor: 0 }
    if (/Jail|Prison|Holding cell|\bCells?\b/i.test(room.purpose ?? '')) {
      const plan = buildJailPlan(room, ps, { ...context, seed: options.seed ?? 0 })
      if (plan) { plans.push(plan); continue }
    }
    const meta = ps.find(p => typeof p.objective === 'string')
    const objectiveKey = room.objective ?? meta?.objective
    const combat = room.objectiveCombat ?? meta?.objectiveCombat
    if (!objectiveKey || !NONCOMBAT_OBJECTIVES.has(objectiveKey) || combat === true) continue
    const seed = objectiveSeedOf(ps, options, room.id)
    const planId = `${scope}/encounter/${objectiveKey}/${room.id}`
    const localContext = { ...context, seed, floor: options.floor ?? 0 }
    let plan = null
    if (objectiveKey === 'puzzle') plan = buildPuzzlePlan(room, ps, localContext, planId, seed)
    else if (objectiveKey === 'rescue') plan = buildRescuePlan(room, ps, localContext, planId, seed)
    else if (objectiveKey === 'treasure') plan = buildTreasurePlan(room, ps, localContext, planId, seed)
    else if (objectiveKey === 'special') plan = buildSpecialPlan(room, ps, localContext, planId, seed)
    else if (objectiveKey === 'trap') plan = buildTrapPlan(room, ps, localContext, planId, seed)
    if (plan) plans.push(plan)
  }
  return plans
}

export function encounterPlan(input, roomsArg, optionsArg) {
  const plans = planEncounters(input, roomsArg, optionsArg)
  return plans.find(plan => plan.objective !== 'jail') ?? plans[0]
}

export function refreshEncounterPlans(level) {
  const plans = planEncounters(level)
  level.encounters = plans
  const byPlacement = new Map()
  for (const plan of plans) {
    for (const node of plan.nodes) {
      if (!byPlacement.has(node.placementId)) byPlacement.set(node.placementId, [])
      byPlacement.get(node.placementId).push(node)
    }
  }
  for (const placement of level.placements ?? []) {
    delete placement.encounter
    if (level.entry) placement.objectiveEntry = { a: level.entry.a, b: level.entry.b }
    if (typeof level.scope === 'string' && level.scope !== '') placement.objectiveScope = level.scope
    const nodes = byPlacement.get(placement.id)
    if (nodes && nodes.length) placement.encounter = nodes[0]
  }
  if (level.finalEncounter) {
    const match = plans.find(plan => plan.roomId === level.finalEncounter.roomId && plan.objective !== 'jail') ??
      plans.find(plan => plan.roomId === level.finalEncounter.roomId)
    if (match) level.finalEncounter.encounter = match
  }
  return plans
}

export function initialEncounterState(plan) {
  return {
    version: 1,
    planId: plan.id,
    done: [],
    flags: {},
    consequences: [],
    completed: false,
  }
}

function predicateHolds(predicate, state) {
  if (!predicate) return true
  if (predicate.kind === 'flag') {
    return predicate.value === undefined ? Boolean(state.flags[predicate.key]) : state.flags[predicate.key] === predicate.value
  }
  if (predicate.kind === 'notFlag') return !state.flags[predicate.key]
  if (predicate.kind === 'consequence') return state.consequences.includes(predicate.id)
  if (predicate.kind === 'notConsequence') return !state.consequences.includes(predicate.id)
  return false
}

function predicateReason(predicate) {
  if (!predicate) return 'predicate not met'
  if (predicate.kind === 'flag') return `requires flag ${predicate.key}`
  if (predicate.kind === 'notFlag') return `requires ${predicate.key} to be unset`
  if (predicate.kind === 'consequence') return `requires consequence ${predicate.id}`
  if (predicate.kind === 'notConsequence') return `requires no consequence ${predicate.id}`
  return 'predicate not met'
}

function completionHolds(plan, state) {
  const completion = plan.completion
  if (!completion) return false
  if (completion.kind === 'flag') return Boolean(state.flags[completion.key])
  if (completion.kind === 'allFlags') return completion.keys.every(key => Boolean(state.flags[key]))
  if (completion.kind === 'anyFlags') return completion.keys.some(key => Boolean(state.flags[key]))
  if (completion.kind === 'consequence') return state.consequences.includes(completion.id)
  if (completion.kind === 'allConsequences') return completion.ids.every(id => state.consequences.includes(id))
  return false
}

function applySpec(plan, state, spec, actionKey, markDone, node, action, choice) {
  const next = {
    version: state.version ?? 1,
    planId: plan.id,
    done: [...state.done],
    flags: { ...state.flags },
    consequences: [...state.consequences],
    completed: Boolean(state.completed),
  }
  if (spec && spec.sets) {
    for (const [key, value] of Object.entries(spec.sets)) next.flags[key] = value
  }
  const added = []
  const addConsequence = id => {
    if (typeof id !== 'string' || id === '') return false
    if (next.consequences.includes(id)) return false
    next.consequences.push(id)
    added.push(id)
    return true
  }
  if (spec && typeof spec.consequence === 'string') addConsequence(spec.consequence)
  if (spec && Array.isArray(spec.consequences)) for (const id of spec.consequences) addConsequence(id)
  if (markDone && !next.done.includes(actionKey)) next.done.push(actionKey)
  const wasCompleted = Boolean(state.completed)
  if (spec && spec.completion) next.completed = true
  if (completionHolds(plan, next)) next.completed = true
  const completionNow = !wasCompleted && next.completed
  return {
    ok: true,
    code: 'ok',
    state: next,
    completed: next.completed,
    completion: completionNow,
    consequence: spec && typeof spec.consequence === 'string' ? spec.consequence : undefined,
    consequenceLabel: spec && typeof spec.consequenceLabel === 'string' ? spec.consequenceLabel : undefined,
    addedConsequences: added,
    consequences: [...next.consequences],
    warning: spec && typeof spec.warning === 'string' ? spec.warning : undefined,
    trigger: spec && typeof spec.trigger === 'string' ? spec.trigger : undefined,
    tell: spec && typeof spec.tell === 'string' ? spec.tell : undefined,
    message: spec && typeof spec.message === 'string' ? spec.message : undefined,
    retry: Boolean(spec && spec.retry),
    nodeId: node.id,
    actionId: action.id,
    ...(choice ? { choiceId: choice.id, choiceLabel: choice.label } : {}),
    result: spec ?? null,
  }
}

export function applyEncounterAction(plan, state, nodeId, actionId, choiceId) {
  const current = state ?? initialEncounterState(plan)
  const unchanged = (code, reason, extra = {}) => ({
    ok: false,
    code,
    reason,
    state: current,
    completed: Boolean(current.completed),
    completion: false,
    consequences: [...current.consequences],
    nodeId,
    actionId,
    ...extra,
  })
  const node = plan.nodes.find(entry => entry.id === nodeId)
  if (!node) return unchanged('unknown-node', `Unknown encounter node ${String(nodeId)}.`)
  const action = node.actions.find(entry => entry.id === actionId)
  if (!action) return unchanged('unknown-action', `Unknown encounter action ${String(actionId)}.`)
  const actionKey = node.id + '/' + action.id
  if (!action.repeatable && current.done.includes(actionKey)) {
    return unchanged('already-done', 'That step has already been completed.')
  }
  const failed = (action.requires ?? []).find(predicate => !predicateHolds(predicate, current))
  if (failed) {
    const reason = predicateReason(failed)
    if (action.onFailure) {
      const applied = applySpec(plan, current, action.onFailure, actionKey, false, node, action, null)
      return {
        ...applied,
        ok: false,
        code: 'predicate',
        reason,
        completion: false,
      }
    }
    return unchanged('predicate', reason)
  }
  let spec = action.result ?? {}
  let choice = null
  if (Array.isArray(action.choices)) {
    if (choiceId === undefined || choiceId === null || choiceId === '') {
      return unchanged('choice-required', 'Choose one of the available options.')
    }
    choice = action.choices.find(entry => entry.id === choiceId)
    if (!choice) return unchanged('unknown-choice', `Unknown choice ${String(choiceId)}.`)
    spec = choice.result ?? {}
    if (spec.retry) {
      return {
        ok: false,
        code: 'wrong-choice',
        retry: true,
        reason: spec.warning ?? 'The choice was wrong; try again.',
        state: current,
        completed: Boolean(current.completed),
        completion: false,
        warning: spec.warning,
        tell: spec.tell,
        message: spec.message,
        choiceId: choice.id,
        choiceLabel: choice.label,
        consequences: [...current.consequences],
        nodeId: node.id,
        actionId: action.id,
        result: spec,
      }
    }
  }
  const applied = applySpec(plan, current, spec, actionKey, true, node, action, choice)
  return { ...applied, ok: true }
}

export function jailInteriorCells(placements, rooms) {
  const cells = new Set()
  const groups = new Map()
  for (const p of placements) {
    if (typeof p.cellId !== 'string') continue
    if (!['bars', 'cell-gate', 'bed'].includes(p.kind)) continue
    if (!groups.has(p.cellId)) groups.set(p.cellId, [])
    groups.get(p.cellId).push(p)
  }
  for (const group of groups.values()) {
    const gate = group.find(p => p.kind === 'cell-gate') ?? group.find(p => p.kind === 'bars')
    const bed = group.find(p => p.kind === 'bed')
    if (!gate || !bed) continue
    const room = rooms.find(r => r.id === gate.roomId) ?? rooms.find(r => r.id === bed.roomId)
    if (!room) continue
    const ox = room.position.a
    const oy = room.position.b
    const boundary = new Set()
    for (const p of group) if (p.kind === 'bars' || p.kind === 'cell-gate') boundary.add((p.cell.a - ox) + ',' + (p.cell.b - oy))
    const start = (bed.cell.a - ox) + ',' + (bed.cell.b - oy)
    if (boundary.has(start)) continue
    const seen = new Set([start])
    const queue = [start]
    for (const key of queue) {
      const [x, y] = key.split(',').map(Number)
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx
        const ny = y + dy
        if (nx < 0 || nx >= room.width || ny < 0 || ny >= room.height) continue
        const next = nx + ',' + ny
        if (seen.has(next) || boundary.has(next)) continue
        seen.add(next)
        queue.push(next)
      }
    }
    for (const key of seen) {
      const [x, y] = key.split(',').map(Number)
      cells.add((ox + x) + ',' + (oy + y))
    }
  }
  return cells
}

export function encounterReservedCells(level) {
  const placements = level.placements ?? []
  const rooms = level.rooms ?? []
  const objective = new Set()
  const fer = new Set()
  const retreat = new Set()
  const jail = new Set(jailInteriorCells(placements, rooms))
  const entry = new Set()
  if (level.entry) entry.add(cellKey(level.entry))
  if (level.finalEncounter) {
    fer.add(cellKey(level.finalEncounter.cell))
    retreat.add(cellKey(level.finalEncounter.returnCell))
  }
  const plans = planEncounters(level)
  for (const plan of plans) {
    for (const node of plan.nodes) {
      objective.add(cellKey(node.cell))
      if (plan.objective !== 'jail') fer.add(cellKey(node.cell))
    }
    if (plan.retreat && plan.retreat.cell) retreat.add(cellKey(plan.retreat.cell))
    if (plan.objective !== 'jail' && !plan.combat) {
      const room = rooms.find(r => r.id === plan.roomId)
      if (room) {
        for (let y = 0; y < room.height; y++) for (let x = 0; x < room.width; x++) {
          fer.add((room.position.a + x) + ',' + (room.position.b + y))
        }
      }
    }
  }
  // Jail cage/gate/bed cells are reserved along with the enclosed interiors.
  for (const p of placements) {
    if (p.kind === 'cell-gate' || p.kind === 'bars' || p.kind === 'bed') jail.add(cellKey(p.cell))
  }
  return { objective, fer, retreat, jail, entry }
}
