# Encounters with a way out

[Spaces and travel](01-spaces.md) · [Buildings and rooms](02-buildings.md) · [Playground](https://openrollclient.github.io/orc-bgs-wasm/)

**The player should notice something, predict a consequence and make a choice before the danger resolves.** A good encounter changes what the party knows, who trusts them or which route they prefer. An empty room can give that choice space to matter.

BGS 0.1.0 solves geometry. The [playground](../docs/adventure.js) stages a deterministic **GM draft** on top of a solved floor. Its markers and prompts are useful for preparation. A GM still adjudicates movement, discovery, actions and lasting consequences. The first scene below is playable by hand. The draft contract below describes current placement. Rules and live-play requirements remain design targets.

## Play now · The bell under the causeway

A flood has cut the village off from its apothecary. Two night watch volunteers have found the last case of fever medicine in the dry store. They fear the crowd above will take it before it reaches the sick. The party needs the case and a way back.

> A linen strip tied to the door is wet to the knot. Beyond it, two parallel scratches run across the dust. Somewhere ahead, a voice asks, “Who gets the first bottle?”

**GM setup.** Use the raw [six-room Dungeon fixture](../docs/fixtures/dungeon-v1.json) at board seed `0`. The playground's configurable room plan can produce a different map. To reproduce this particular draft, run the following as an ES module from the repository root with Bun.

```js
import { initializeBgs } from './docs/bgs/index.js'
import { describe, stage } from './docs/adventure.js'

const request = await Bun.file('docs/fixtures/dungeon-v1.json').json()
const loaded = await initializeBgs(await Bun.file('kernel.wasm').arrayBuffer())
if (!loaded.ok) throw Error(JSON.stringify(loaded.error))
const result = loaded.kernel.generate(request)
if (!result.ok) throw Error(JSON.stringify(result.error))
const { layout } = result
const form = { finish: { walls: 0, floor: 0, ceiling: 0 } }
const [level] = describe(layout, request, 'Dungeon', form).levels
// Reproduce this historical bare floor only. Keep both arrays for furnished play.
level.placements = []
level.secrets = []
const draft = stage(layout, level, 35, { scene: 2, creature: 'watcher', count: 2, traps: 1 })
console.log(JSON.stringify(draft, null, 2))
```

The two volunteers, plate and first clue use the draft coordinates below. `watcher` is an illustrative creature slug. Give it a suitable local stat block if combat is possible. The medicine, dialogue, extra warning signs and consequences are GM additions. Coordinates are zero-based `(a, b)`, column then row.

| Beat | What the GM does | What changes |
| --- | --- | --- |
| Arrive | Start at (9,9) in room 10. Let the party examine the linen and choose either gallery. | The flood mark explains why dry storage matters. Neither exit starts combat. |
| Hear the warning | In room 20, show the scratches at (19,56) before anyone steps on (19,57). From the east or south show the same raised edge at (20,57) or (19,58). | A careful look reveals a bell wire. Give this information freely. |
| Cross | Step east from (19,56) to (20,56), turn south and follow row 57 east to the door at (24,57). Alternatively wedge the plate, or ring it on purpose. | The detour is quiet. A wedge makes the return safe. The bell sounds once and the watch asks for an escort before handing over the case. |
| Negotiate | The volunteers at (46,41) and (45,41) guard the case at (45,42) in room 50. They ask for a public record of who receives it. | Promise a signed receipt and they share the case. Escort them instead and they show the party a ledger discrepancy. After an alarm, a receipt alone will no longer do. |
| Break contact | The party may withdraw, distract the watch with news of the rising water or seize the case. A lone volunteer surrenders and asks to leave. | A distraction gets the medicine out quickly but costs the volunteers' trust. Violence sends a surviving witness to warn the village. The volunteers never seal the only way out. |

**End the scene** when the party returns with the case, secures an escort or withdraws. Record the case holder, any promise, the bell state and who witnessed the decision. On withdrawal, returning players find the same situation until someone acts. A GM can run the entire negotiation without a die roll.

**Why the door matters.** Treat rooms, passages and doors as dry, orthogonal, one-cell movement. Excluding both volunteers and the plate leaves a shortest path of **99 steps each way** between entry and case. Also exclude (24,57) and the case becomes unreachable. Keep the encounter off that doorway even though the galleries form a loop.

### The workshop after the bell

Continue at [Workshop 2](02-buildings.md#the-workshop-after-the-bell) in the raw Village fixture, seed `73`. The apothecary can sign the receipt at the ground-floor counter. An escorted volunteer points out that three households appear twice in the upstairs ledger. The party can correct it openly and risk a quarrel, or deliver quietly and leave the discrepancy for tomorrow. A witness to violence asks for a public count. The street stays open in every outcome.

For the linked example, use the raw [Dwelling fixture](../docs/fixtures/dwelling-v1.json) with seed `896831629`. Protect the street approach (38,9), shop door (37,9), indoor entry (14,2), first passage (14,3) and stair landing (14,22) on both floors. The ledger is in room 202 upstairs. These coordinates belong to this fixture pair. Use the actual returned doors and rooms for a generated apothecary.


## Playable non-combat objectives in the playground

The GitHub Pages demo now runs the shared pure plan API from [objectives.js](../docs/objectives.js): `planEncounters`, `initialEncounterState` and `applyEncounterAction`. These are the same functions used by the Bun tests. The plan is serializable data bound to real placements; applying an action returns a new state without mutating the old one.

Direct presets use safe query parameters and tested seeds: [`?example=jail`](../docs/index.html?example=jail) (Room seed 0, 10 × 10, two cells), [`?example=puzzle`](../docs/index.html?example=puzzle) (Cave seed 173), [`?example=rescue`](../docs/index.html?example=rescue) (Cave seed 21), [`?example=treasure`](../docs/index.html?example=treasure) (Cave seed 108), [`?example=special`](../docs/index.html?example=special) (Cave seed 83) and [`?example=trap`](../docs/index.html?example=trap) (Cave seed 3). Each Cave preset has a multi-cell FER at least 9 × 9.

The contextual objective panel opens automatically at a non-combat FER or when a Jail is inspected. Interaction markers sit on the actual 2D and 3D board cells; clicking a marker focuses that cell and selects its card in the panel. Open gates render differently from closed gates, resolved markers gain a check, and the panel reports progress, feedback, recorded consequences and a Reset button for replay. Raw internal ids and flags never appear in the interface, and the correct rune, relic name and trap tell stay hidden until the matching clue is read, cache opened or snare inspected.

**Staging rules.** Choosing a non-combat FER in the encounter workshop yields the objective plan with no automatic hostiles or traps. Rerolling changes only the staging seed: visited objective progress stays in `plan.objectiveStates`, and objective cells remain reserved. Download adventure includes those states; the raw Request JSON remains the exact solver input.

**Designer findings that shaped this pass**

- **No scenery-only objectives.** Every objective node must support a real action and change state; decorative props are not listed as objective cards.
- **No identical rooms.** Vary chamber dimensions and kits across the seed matrix rather than repeating one template; the tested Cave presets each have a distinct purpose and room layout.
- **Keep an ordinary route around locked cells.** A jail key and keeper side must stay reachable while the cell interior is closed; closed cells remain separate from the ordinary circulation route.
- **Closed cells stay separated.** Multiple cells do not merge into one sealed blob; each contributes its own boundary, gate and interior reservation.
- **Each matching key opens only one gate.** Keys carry a lock identity and cannot open another cell; collecting a key is a one-time consequence.
- **Rescue uses a keeper key and releases a named captive.** Unlocking the cage is only a step; completion requires the named captive’s release and a safe outcome.
- **A wrong rune retries without progress loss.** Wrong choices return `retry` with an unchanged state; the clue must be read first and no rune is spoiled before it.
- **One relic grant only.** The cache opens first, the named relic is collected once, and repeated collection is refused even after reload.
- **A mutually exclusive offer.** Accept and refuse both complete the sanctum, but accepting blocks refusing and vice versa; the chosen consequence persists.
- **A snare must be inspected and disarmed.** The tell is hidden until inspection; disarming early or crossing without disarming triggers a durable warning consequence, and a disarmed snare cannot fire again.
- **No completion by shortcut.** Skip predicates reject out-of-order actions, duplicate effects are not recorded twice, and failed evaluation never mutates saved state.
- **Retreat remains free.** Reset is an explicit replay, not an automatic wipe when the board is revisited.

## Draft contract

Keep the solved request intact. Call `stage(layout, level, seed, options)` separately for each level. Changing the staging seed changes candidate ordering without rebuilding the board. Preserve the exact board request, site and floor, staging seed, options and draft algorithm revision together for replay.

| Draft input or output | Meaning in the playground |
| --- | --- |
| `seed`, `scene` | An unsigned 32-bit staging seed including zero. Scene indices are 0 Ambush, 1 Rescue and 2 Parley. |
| `creature`, `count`, `traps` | A slug, zero to six creature placements and zero to four traps requested. Both counts may be zero. |
| `roomId` | Optionally select a room on this floor. Use its numeric ID. Check that it exists first, since an unmatched ID leaves the whole floor available. |
| `title`, `stakes`, `trigger`, `alternative`, `end` | A scene prompt. The GM supplies any named captive, key, reward or other dependency. |
| `spawns[]` | Each entry carries `id`, `anchorId`, `cell`, `creatureSlug`, `count` of one, `flags`, `brain`, `type` and `facing`. The consumer must resolve the slug and validate the footprint. |
| `traps[]` | Each entry carries `id`, `cell`, `clueCell`, `clue`, `trigger`, `effect` and `counter`. A clue square suggests a place to reveal information. |
| `requested`, `shortfall` | Compare requested counts to each returned array. Shortfall totals the unplaced creatures and traps. Accept fewer, revise the brief or try a new staging seed. |
| `objective`, `combat`, `nodes`, `encounter`, `retreat` | Present when the non-combat FER is targeted. Spawns and traps are empty; nodes are the shared objective plan and progress is stored separately in the adventure plan. |

Use the [positioner](../docs/places.js) when a different generator chooses who appears and why. On a furnished Dungeon floor, a rescue generator can request one guard position and choose its own guard profile.

```js
import { position } from './docs/places.js'

const guard = position(level, {
  category: 'creature', purpose: 'Jail', count: 1, seed: 35, occupied: []
})
const occupied = guard.placements.map(p => p.cell)
const prisoner = position(level, {
  category: 'entity', purpose: 'Jail', count: 1, seed: 36, occupied
})
```

Run this example on a freshly described floor, before clearing anything. Check both shortfalls. If either position is missing, revise the scene. Carry claimed cells forward between calls. A creature or entity position is an available anchor. Furniture, props, items and traps identify existing placements. The selection step leaves the underlying room intact. The game resolves identities, sizes and actions.

The playground treats secret doors as closed and routes around blocking furnishings and built-in traps. Staged creatures prefer eligible creature anchors. Extra traps avoid creature anchors and existing placements. Asking for zero additional traps leaves a treasury’s built-in plate in place. The draft reserves paths from one entry to reachable landmarks, samples room or field squares at least four steps away and groups creatures near an initial candidate. A nearby square might be across a wall. A clue on the way in can be missed on the way back. Treat both as review items before play.

## Placement and refusals

The following rules govern a future encounter generator and serve as a GM review checklist today.

1. **Decide what is at stake.** Choose an objective, a competing need, a visible sign, a nonviolent offer and a condition for ending pursuit. Ambush needs a sight line and a fallback. Rescue needs a captive, a release action and room to bring them back. Parley needs a party capable of keeping the bargain. If a role is missing, offer a lead instead of claiming a playable rescue.
2. **Prove access first.** Use the [movement rules for this scale](01-spaces.md#which-routes-survive). Reserve each arrival footprint, both landings and a usable approach on each side of a threshold. Check one traveler by default, the declared group for group travel. Shared approaches remain reserved for every door using them. Reject an invalid link with **No safe arrival** or **No usable return**.
3. **Choose inhabitants by need.** Match habitat, food or supplies, refuge, movement and faction. Trace a passable route between each creature's station and refuge with its whole footprint. Lookouts need actual sight, pack members need a route to one another and reinforcements need a source. Keep a quiet stretch after a major confrontation. A single encounter can span several rooms.
4. **Give fair warning.** For every legal approach, including a newly opened shortcut, show a sign before commitment and allow one decision outside the effect. Mark the trigger, affected area, owner, consequence, bypass and reset condition. A check can improve the outcome. The first usable warning is free. If a net can hold a lone traveler, provide a reachable release or a finite escape time.
5. **Test the combined result.** Remove the union of occupied footprints, dangerous areas and immediate closures. Prove paths from every promised arrival to each required destination and back. Repeat for any automatic response, including an alarm. Validate a rescued companion's return too. Keep a sole crossing usable by putting a keeper beside it who offers terms and lets a refusal pass.
6. **Degrade visibly.** Try another legal position, drop optional lookouts or traps, then leave a distant voice, tracks or an invitation. If no safe position remains, report **Encounter deferred — no safe staging** and keep the board. Bound the search and distinguish exhausted work from impossible placement. Never reroll the layout to conceal a shortfall.

## Change the situation with the scale

| Board | A reason to be here | Choice that changes play |
| --- | --- | --- |
| Room | A shrine attendant guards the last clean water. | Help ration it or trade a favor. In a tiny shrine use a voice through the screen and keep the exit open. |
| Dwelling | An apprentice hides a falsified account upstairs. | Promise anonymity or call the owner. A raised voice can carry through an open stairwell. |
| Dungeon | The watch protects medicine from a crowd. | Ring the alarm to request an escort or arrive quietly and negotiate a receipt. |
| Cave | A colony nests on dry shelves beside a pool. Claw marks end above the flood line. | Douse lanterns and take the dry shelf, or lure the colony away with food. Recheck the route after flooding. Without a dry return, defer the encounter for walkers. |
| Village | A ferryman needs help repairing the only bridge. | Lend a hand for local information or cross noisily in front of witnesses. Keep both approaches clear. |
| City | Two guild patrols contest a market permit. | Present evidence in the district or take the service lane. A district rumor on the overview points to the same incident. |
| Realm | A caravan reports missing couriers along a mountain pass. | Spend travel time investigating or warn the next site. Use one traveling marker. Place individual creatures only on the local board. |

For a ship, reserve the gangway and check whether a boarding party can actually reach the deck. In a vertical ruin, require a supported climb between elevations. Until movement and fall rules are available, keep those encounters as prompts.

## From draft to live play

**Rules adapters.** The generator describes intent and spatial facts. An adapter resolves each slug, party capabilities, footprints, senses, action costs, opposition budget and effect duration for a named ruleset and version. Revalidate after binding. Two volunteers may be one social obstacle in a narrative game and two independently acting opponents in tactical play. Count alarm reinforcements and traps that can act in the same round against the same budget. If a required profile is missing or a large creature no longer fits, keep the draft editable and explain which binding failed. A creature count alone conveys no difficulty rating.

**Discovery and response.** A player first sees a sign, then chooses to investigate, avoid, bargain or commit. Track discovery per observer separately from the trap's shared state. An armed plate can be disarmed or spent. Only an explicit reset arms it again. Apply a trigger once per action, including after save and reload. An alarm crosses an open link once per event and link. A resident moves only after a legal crossing succeeds. A failed crossing leaves them where they were.

**Returning to a site.** Qualify local draft IDs by site, floor and draft revision before binding persistent actors. Keep a single identity when a resident moves. Save positions, promises, custody, alert status and spent hazards independently of generation. Reopening a room restores its state. Restaging is an explicit GM edit with a preview of displaced actors and unresolved links.

**2D and 3D.** Both views select the same floor and board cells. Use distinct outlines and text for a clue, hazard area, creature and exit. Let the GM inspect routes, facing and warning coverage. Players receive only discovered details and perceptible occupants. Rotation, roof removal and floor changes reveal no additional facts. Provide a keyboard-accessible list with the same visible labels. Treat the local draft, download and reproducible seeds as GM material. A player-facing game must filter the data before sending it.

## What changed under review

- **One safe path from the entrance was too weak.** A returning traveler can approach the plate from the opposite side. Test every approach and the combined effect of all hazards. Two routes on a diagram can share a single vulnerable tile.
- **A silent landing made small shops feel abandoned.** Preserve the arrival and the choice to retreat. A resident may greet the party from beyond the threshold without occupying it or appearing twice.
- **Filling every requested slot rewarded crowding.** Prioritize a coherent group with a motive and room to act. Report the unused budget and preserve quiet space.

## Acceptance by stage

| Stage | Evidence required before advancing |
| --- | --- |
| 1 · Reproducible draft | Replay the fixture above. Expect two volunteers, one plate and zero shortfall. Repeat with staging seed zero and the maximum unsigned seed. Identical inputs reproduce the same draft. Restaging leaves every source cell unchanged. Test zero counts and cramped rooms. |
| 2 · Playable placement | Reproduce the 99-step path and reject the blocked doorway. Approach the plate from all three sides. Exercise a flooded dry route, two doors sharing one approach, an oversized creature, a missing captive and a party too large to land. Each produces a legal placement or a specific refusal. |
| 3 · Linked play | Ring the bell, leave, reopen the shop and restore a save. Expect one alarm, one case holder and no duplicate resident. Test a failed crossing and a successful return. Verify the same visible selections in both projections and inspect player data for unrevealed traps. |
| 4 · Table test | Run the same setup once with a negotiation and once with an alarm. Before adjudication, ask players to name the warning and an alternative. Both groups must be able to retreat, and their later conversations at the counter must differ for a reason they can explain. |
