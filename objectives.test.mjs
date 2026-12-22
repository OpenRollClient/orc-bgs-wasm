import { test, expect } from 'bun:test'
import { initializeBgs } from './docs/bgs/index.js'
import { initialize, requestFor, describe, stage, useFor } from './docs/adventure.js'
import {
  applyEncounterAction, encounterPlan, initialEncounterState, planEncounters,
} from './docs/objectives.js'
import { furnish } from './docs/places.js'

const { kernel } = await initializeBgs(await Bun.file(new URL('./docs/bgs/kernel.wasm', import.meta.url)).arrayBuffer())
const fixture = async name => await Bun.file(new URL('./docs/fixtures/' + name + '-v1.json', import.meta.url)).json()
const solve = request => {
  const result = kernel.generate(request)
  expect(result.ok).toBe(1)
  return result.layout
}
export const PRESETS = {
  jail: { profile: 'Room', seed: 0, fields: { purpose: 2, width: 10, depth: 10, exit: 1 } },
  puzzle: { profile: 'Cave', seed: 173 },
  rescue: { profile: 'Cave', seed: 21 },
  treasure: { profile: 'Cave', seed: 108 },
  special: { profile: 'Cave', seed: 83 },
  trap: { profile: 'Cave', seed: 3 },
}
async function buildExample(name) {
  const example = PRESETS[name]
  const profile = example.profile
  const form = initialize(await fixture(['Cave', 'Room'].includes(profile) ? 'Dungeon' : profile), profile)
  form.seed = example.seed
  for (const [key, value] of Object.entries(example.fields ?? {})) form.params[key] = value
  const request = requestFor(form, profile)
  const layout = solve(request)
  const described = describe(layout, request, useFor(profile, form), form)
  const level = furnish(layout, described.levels[0], form.seed, useFor(profile, form))
  return { profile, form, request, layout, described, level }
}
function act(plan, state, node, action, choice) {
  const result = applyEncounterAction(plan, state, node.id, action, choice)
  return result
}
function keyOf(cell) { return cell.a + ',' + cell.b }
function findRole(plan, role) { return plan.nodes.find(node => node.role === role) }

for (const [name, objective] of Object.entries({
  puzzle: 'puzzle', rescue: 'rescue', treasure: 'treasure', special: 'special', trap: 'trap',
})) {
  test(`Direct example ${name} opens a spacious multi-cell cave FER with its non-combat plan`, async () => {
    const ex = await buildExample(name)
    const fer = ex.level.rooms.find(room => room.role === 2)
    expect(fer).toBeTruthy()
    expect(fer.objective).toBe(objective)
    expect(fer.objectiveCombat).toBe(false)
    expect(fer.width >= 9 && fer.height >= 9).toBe(true)
    expect(ex.level.finalEncounter.objective).toBe(objective)
    expect(ex.level.finalEncounter.combat).toBe(false)
    const plan = encounterPlan(ex.level.placements, ex.level.rooms)
    expect(plan.objective).toBe(objective)
    expect(plan.combat).toBe(false)
    expect(ex.level.encounters.some(entry => entry.id === plan.id)).toBeTruthy()
    expect(planEncounters(ex.level.placements, ex.level.rooms)).toEqual(ex.level.encounters)
    expect(ex.level.placements.some(p => p.roomId === fer.id && p.category === 'creature')).toBe(false)
    if (objective !== 'trap') expect(ex.level.placements.filter(p => p.roomId === fer.id && p.category === 'trap').length).toBe(0)
    expect(plan.nodes.every(node => ex.level.placements.some(p => p.id === node.placementId && keyOf(p.cell) === keyOf(node.cell)))).toBeTruthy()
    const draft = stage(ex.layout, ex.level, ex.form.seed + 1, { target: 'fer', count: 10, traps: 5, creature: 'goblin', scene: 0 })
    expect(draft.objective).toBe(objective)
    expect(draft.combat).toBe(false)
    expect(draft.spawns.length).toBe(0)
    expect(draft.traps.length).toBe(0)
    expect(draft.shortfall).toBe(0)
    expect(draft.nodes).toEqual(plan.nodes)
  })
}

test('Direct example jail is a 10x10 room with paired keys and separate closed cells', async () => {
  const ex = await buildExample('jail')
  const room = ex.level.rooms[0]
  expect(room.purpose).toBe('Jail')
  expect(room.width >= 9 && room.height >= 9 && room.width === 10 && room.height === 10).toBeTruthy()
  const gates = ex.level.placements.filter(p => p.kind === 'cell-gate')
  const keys = ex.level.placements.filter(p => p.kind === 'key')
  expect(gates.length >= 2).toBeTruthy()
  expect(keys.length).toBe(gates.length)
  const plan = ex.level.encounters.find(entry => entry.objective === 'jail')
  expect(plan).toBeTruthy()
  let state = initialEncounterState(plan)
  const gateNodes = plan.nodes.filter(node => node.role === 'gate')
  for (const gate of gateNodes) {
    const key = plan.nodes.find(node => node.role === 'key' && node.lockId === gate.lockId)
    expect(key).toBeTruthy()
    // Gate cannot open before its own key exists.
    expect(act(plan, state, gate, 'unlock').ok).toBe(false)
    const wrong = { ...state, flags: { [`key:wrong-lock`]: true } }
    expect(act(plan, wrong, gate, 'unlock').ok).toBe(false)
    const collected = act(plan, state, key, 'collect')
    expect(collected.ok).toBe(true)
    state = collected.state
    expect(act(plan, state, key, 'collect').ok).toBe(false)
    const nearest = gateNodes.find(other => other.id !== gate.id)
    expect(act(plan, state, nearest, 'unlock').ok).toBe(false)
    const unlocked = act(plan, state, gate, 'unlock')
    expect(unlocked.ok).toBe(true)
    state = unlocked.state
    expect(act(plan, state, gate, 'unlock').ok).toBe(false)
  }
  expect(state.completed).toBe(true)
  expect(plan.nodes.filter(node => node.role === 'gate').length).toBe(gates.length)
  expect(act(plan, initialEncounterState(plan), gateNodes[0], 'unlock').ok).toBe(false)
})

test('Puzzle retries wrong runes without spoiling before the clue; treasure grants one relic', async () => {
  const puzzle = await buildExample('puzzle')
  const puzzlePlan = encounterPlan(puzzle.level.placements, puzzle.level.rooms)
  let state = initialEncounterState(puzzlePlan)
  const clue = findRole(puzzlePlan, 'clue')
  const seal = findRole(puzzlePlan, 'seal')
  expect(act(puzzlePlan, state, seal, 'choose', 'rune-0').ok).toBe(false)
  state = act(puzzlePlan, state, clue, 'read').state
  const wrong = seal.choices.find(choice => choice.label !== seal.rune)
  const failed = act(puzzlePlan, state, seal, 'choose', wrong.id)
  expect(failed.ok).toBe(false)
  expect(failed.retry).toBe(true)
  expect(failed.completed).toBe(false)
  expect(failed.state).toEqual(state)
  const right = seal.choices.find(choice => choice.label === seal.rune)
  const opened = act(puzzlePlan, state, seal, 'choose', right.id)
  expect(opened.ok).toBe(true)
  expect(opened.completed).toBe(true)
  expect(act(puzzlePlan, opened.state, seal, 'choose', right.id).ok).toBe(false)

  const treasure = await buildExample('treasure')
  const treasurePlan = encounterPlan(treasure.level.placements, treasure.level.rooms)
  let t = initialEncounterState(treasurePlan)
  const cache = findRole(treasurePlan, 'cache')
  const relic = findRole(treasurePlan, 'relic')
  expect(act(treasurePlan, t, relic, 'collect').ok).toBe(false)
  t = act(treasurePlan, t, cache, 'open').state
  const took = act(treasurePlan, t, relic, 'collect')
  expect(took.ok).toBe(true)
  expect(took.completed).toBe(true)
  expect(took.consequence).toMatch(new RegExp(relic.name))
  const twice = act(treasurePlan, took.state, relic, 'collect')
  expect(twice.ok).toBe(false)
  expect(twice.completed).toBe(true)
})

test('Rescue uses the keeper key then the named captive; special is one mutually exclusive answer', async () => {
  const ex = await buildExample('rescue')
  const rescue = encounterPlan(ex.level.placements, ex.level.rooms)
  let state = initialEncounterState(rescue)
  const key = findRole(rescue, 'keeper-key')
  const cage = findRole(rescue, 'cage')
  const captive = findRole(rescue, 'captive')
  expect(captive.name && captive.name.length > 0).toBeTruthy()
  expect(act(rescue, state, cage, 'unlock').ok).toBe(false)
  expect(act(rescue, state, captive, 'release').ok).toBe(false)
  state = act(rescue, state, key, 'collect').state
  const unlocked = act(rescue, state, cage, 'unlock')
  expect(unlocked.ok).toBe(true)
  expect(unlocked.completed).toBe(false)
  state = unlocked.state
  const freed = act(rescue, state, captive, 'release')
  expect(freed.ok).toBe(true)
  expect(freed.completed).toBe(true)
  expect(freed.consequence).toMatch(new RegExp(captive.name))

  const specialEx = await buildExample('special')
  const special = encounterPlan(specialEx.level.placements, specialEx.level.rooms)
  let s = initialEncounterState(special)
  const offer = findRole(special, 'offer')
  expect(act(special, s, offer, 'accept').ok).toBe(false)
  s = act(special, s, offer, 'hear').state
  const accepted = act(special, s, offer, 'accept')
  const refused = act(special, s, offer, 'refuse')
  expect(accepted.completed).toBe(true)
  expect(refused.completed).toBe(true)
  expect(accepted.consequence).not.toBe(refused.consequence)
  expect(act(special, accepted.state, offer, 'refuse').ok).toBe(false)
  expect(act(special, refused.state, offer, 'accept').ok).toBe(false)
})

test('Trap warns before the tell and requires inspect then disarm; staged drafts reserve cells and keep progress', async () => {
  const ex = await buildExample('trap')
  const trap = encounterPlan(ex.level.placements, ex.level.rooms)
  const snare = findRole(trap, 'snare')
  const fresh = initialEncounterState(trap)
  const early = act(trap, fresh, snare, 'disarm')
  expect(early.ok).toBe(false)
  expect(early.warning && early.trigger).toBeTruthy()
  expect(early.completed).toBe(false)
  expect(early.state.consequences.length).toBe(1)
  const inspected = act(trap, fresh, snare, 'inspect')
  expect(inspected.ok).toBe(true)
  expect(inspected.tell).toBeTruthy()
  let state = inspected.state
  const disarmed = act(trap, state, snare, 'disarm')
  expect(disarmed.ok).toBe(true)
  expect(disarmed.completed).toBe(true)
  expect(act(trap, disarmed.state, snare, 'interact').ok).toBe(false)

  // Staging an ordinary or rerolled draft keeps every objective cell clear.
  for (const seed of [ex.form.seed, ex.form.seed + 1, 99]) {
    const draft = stage(ex.layout, ex.level, seed, { count: 12, traps: 6, creature: 'goblin', scene: 0 })
    const busy = new Set([...draft.spawns, ...draft.traps].map(item => keyOf(item.cell)))
    for (const node of trap.nodes) expect(busy.has(keyOf(node.cell))).toBe(false)
    for (const cell of [ex.level.entry, ex.level.finalEncounter.cell, ex.level.finalEncounter.returnCell]) {
      expect(busy.has(keyOf(cell))).toBe(false)
    }
  }
  // A reroll only replaces the GM draft; objective state is independent of staging seed.
  const planId = trap.id
  const progress = { [planId]: disarmed.state }
  const reroll = stage(ex.layout, ex.level, 99, { target: 'fer', count: 4, traps: 2, creature: 'goblin', scene: 0 })
  expect(reroll.spawns.length).toBe(0)
  expect(reroll.traps.length).toBe(0)
  expect(progress[planId].completed).toBe(true)
})

test('A reopened jail plan cannot complete by skipping steps and evaluator never mutates input state', async () => {
  const ex = await buildExample('jail')
  const plan = ex.level.encounters.find(entry => entry.objective === 'jail')
  const state = initialEncounterState(plan)
  const frozen = structuredClone(state)
  for (const node of plan.nodes) {
    for (const action of node.actions) {
      const result = applyEncounterAction(plan, state, node.id, action.id)
      if (action.id === 'unlock') expect(result.ok).toBe(false)
    }
  }
  expect(state).toEqual(frozen)
  expect(planEncounters(ex.level.placements, ex.level.rooms)).toEqual(ex.level.encounters)
})
