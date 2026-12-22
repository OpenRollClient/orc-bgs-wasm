# Spaces and travel

[Buildings and rooms](02-buildings.md) · [Encounters](03-encounters.md) · [Playground](https://openrollclient.github.io/orc-bgs-wasm/)

**Design goal** — A party should be able to point out a destination, explain the risk of taking one route over another and find its way home. Each map answers a different travel question.

**Playable example** — A courier has disappeared with an order from the apothecary. On the regional map, choose whether to visit the village or investigate the ruin first. In the expanded Village preset at seed 73, cross the bridge to workshop 2. A conversation with the keeper or a look at [the ledger upstairs](02-buildings.md#the-workshop-after-the-bell) can reveal the seal on the order. In the ruin, decide between the upper gallery with visible sentries and the lower gallery where a bell might sound. A side chamber holds the courier’s testimony. The party can return with the order alone or spend more time finding out who sent it.

The order, sentries and testimony are a tabletop scenario for testing these spaces. The [playground](https://openrollclient.github.io/orc-bgs-wasm/) generates the maps. The proposed campaign rules below describe how to join and play them.

## What the maps have to do

| Scale | Player decision | Evidence in the generated layout | Campaign target |
| --- | --- | --- | --- |
| Realm | Which site first, and where can we turn back? | Numbered sites, site seeds and paths between them | A party marker moves between landmarks. Show the next junction, cost and any shared crossing before committing to a detour. |
| City | Which district and which street? | An overview, a gate, district markers, paired street edges and block frontages | Select a district on the overview. At street scale cross a seam into the matching street and return along the same seam. Keep the chosen destination visible after crossing. |
| Village | Where is the workshop and what lies beyond the bridge? | One high street, side lanes, house and workshop plots with doors and approaches | A recognizable crossing anchors the settlement. Give each public destination a visible approach and a way back to the street. |
| Dungeon | Which way around the watch, and which branch is worth exploring? | A broad hall, branching wings, one or two loops and separate terminal chambers for arrival and the objective | Reveal a difference in risk or reward at the fork. Let a player scout a branch and return before choosing the objective route. |
| Cave | Do we risk the flooded edge or take the dry route? | Cave shaping and water applied by BGS to the prepared room and connection request | Keep a dry route to required objectives for ordinary walkers. Put optional shortcuts, clues or rewards along the water only when their requirements are visible. |

Scale changes the unit of play. The Realm marker represents everyone travelling together. A route can take a journey turn even when it crosses many cells. A City overview selects a district. Within a district, village or tactical scene, a cell is a local step for the baseline traveller. A doorway leads to its own [building and floor plan](02-buildings.md#crossing-a-threshold). Stretching the exterior footprint into an interior would make a workshop’s playable space depend on the street map’s resolution.

## How the presets shape a decision

[The preset builder](../docs/layouts.js) expands the controls before generation. The exported request contains the exact solver inputs, including pinned positions, with no preset-only fields. BGS resolves corridors, terrain, streets and plot placement. The same profiles also accept other requests. These design bounds apply to the playground presets.

**Dungeon** — Grow a cluster around four connected chambers. Add a branch on a free side at each step. A second loop, when requested, joins a new chamber to two neighbours. Measure the shortest route between every pair of dead ends in room transitions. Choose a pair separated by the most transitions for arrival and objective. This rewards exploring the wings while leaving a direct return possible.

Stagger the rows and vary their depths and column widths. Give a junction a broad hall. Pull small terminal rooms up to their connecting walls to keep the gaps short. The underlying arrangement remains orthogonal. A room beside another may have no connecting door. Use the solved paths to establish access.

**Dungeon 0 walkthrough** — Enter room 10, a 7 × 7 chamber. The 14 × 9 hall in room 20 offers three onward doors. Sentries in 30 watch the direct way to 60. Passing through 40 avoids them. The third door leads to 50 and through 70 back to 30. Give the courier a hiding place in 80 off 30, and put evidence in 100 off 90. The routes converge at 60. From there the party needs 90 and 110 to reach the 13 × 11 objective in 120. Closing the 60–90 connection cuts off the objective even with both loops intact.

**Cave** — Select the Cave profile before preparing the request. `prepareCave` lays chambers on a cut perimeter ring: the entry (role 1) and final encounter room (role 2) are physically adjacent across the cut, but the only room-to-room route walks the long way around the ring. BGS solves the prepared boxes and connections under the flooding control, then `sculptCave` grows organic dry floor into empty cells without bridging separate endpoints. At seed 0 and flooding 20 the cave is a compact horseshoe rather than a wing cluster. Check actual dry cells after sculpting before promising a bypass; the flooding setting is a solver input, not a percentage guarantee for the full map. See [the FER and cave guide](05-caves-villages.md#organic-cave-shaping).

**Village** — The Village fixture without a `geography` field keeps the original straight river for historical walkthroughs. The playground sets `geography: 0` (Auto), which resolves deterministically from the seed to Inland, River, Lake, Coast or Beach. `planVillageGeography` returns explicit water and blocked setback cells; the board is sized from the building count, larger plots receive first choice of frontage, and the workshop count is exact. At seed 73 Auto resolves to River. Inland places a focal well, Beach uses a two-cell sand setback, and Coast/Lake/River use narrower banks; see [the village guide](05-caves-villages.md#villages-and-geological-settings).

## Which routes survive

Use the following **campaign acceptance rules** before promising travel. The [executable examples](../layouts.test.mjs) check the listed public layouts. A passing example does not establish campaign movement, saved state, multiplayer reservations or encounter execution.

1. **Name the endpoints.** Scope a local identifier to the campaign location and its saved map revision. Use the Realm site or route ID, City district plus block or seam ID, Village plot ID, floor plus room or stair ID, or the dungeon connection ID. Reproducing a preset requires its seed, settings and version. Save the exact request, the solver version and subsequent play changes. Switching view or returning to a place keeps its identity.
2. **Walk the tiles.** For the baseline check, use one cell and four orthogonal neighbours. Follow Road and Bridge outdoors and Room, Passage and usable Door indoors. A public road route must work without cutting through a field. Water, solid walls and locked doors are unavailable unless the advertised traveller can use them, so keep an ordinary route clear around locked cells: collect keys from the keeper side, never route ordinary travel through a cell interior, and require a matched key for its own gate only. A larger party footprint needs its own clearance check across each step and landing. A single marker proves regional access only.
3. **Prove the outward and return trips.** Start from each promised arrival. Verify every required street approach, stair landing, seam, objective and return under the applicable movement and door states. Pair each transition with a real destination landing. A City block currently supplies a frontage. A building preview can use it, while playable entry requires an explicit threshold. A missing landing leaves the traveller at the source.
4. **Challenge the proposed obstruction.** Temporarily remove the union of occupied cells, active hazards, closures and immediate effects. Repeat the walk in both directions. If a mandatory destination disappears, move the obstruction off the route or defer the encounter. For a claimed bypass, remove the contested crossing itself and check for a viable alternative. Count paths that share a bridge as one option at that bridge.
5. **Check again when state changes.** Opening a shortcut can introduce a new direction of approach. Closing a door can remove the last exit. Recheck affected destinations and whether danger is visible before commitment from each side. See [Encounter placement](03-encounters.md#placement-and-refusals).

## Decisions after review

| First proposal | Counterexample | Decision |
| --- | --- | --- |
| Count loops to certify route choice. | Realm 2024 has a triangle of sites, yet paths 2 and 9 share 63 cells. Closing (46, 35) isolates site 2. | Keep the room graph for planning. Test the actual cells for any claim of independent access. |
| Use the street cell to identify the building and reserve it for one door. | Village 0 puts a workshop and a house on opposite sides of (23, 11). | Identify each link by plot and direction. Present both choices. Serialize simultaneous crossings on the shared landing. Allow ordinary passage and keep permanent spawns clear. |
| Protect one shortest route from the entry. | A return from the objective or a newly opened shortcut may approach a trap from its blind side. Multiple small obstructions can jointly close both galleries. | Test all promised approaches and the union of effects. Let the bridge keeper offer a bargain from beside the bridge. Declining the bargain leaves the crossing clear. |
| Make all rooms and streets denser. | Short links reduce empty movement, but identical galleries can turn a fork into a cosmetic choice. Crowded plots can hide the crossing. | Keep the compact geometry. Require a legible landmark and a visible reason to choose each route in playtests. Use the next revision to change the layout when staged clues cannot distinguish the paths. |

## When to accept, revise or stop

- **On generation**, reject an impossible crossing, disconnected required destination or exhausted work limit. Name the failed constraint and preserve the previous successful board and export. A river two cells wide needs at least two bridge cells. Let the author choose a different budget, width or seed.
- **Before an encounter**, retain valid geometry if the cast cannot fit safely. Move optional content, reduce the cast with a visible shortfall or leave an off-map clue. A missing required route is a geometry failure.
- **At a crossing**, recheck both landings before moving. If one is occupied, indicate which landing is busy, keep the traveller at source and allow another attempt after it clears. A second traveller waits without sealing the street.
- **When revisiting**, restore the saved map and changes. A new seed or structurally edited request creates a candidate revision. Revalidate links and obtain the author’s decision before replacing a played location.

## Run the playtests

From a checkout with Bun, run the bundled WASM checks.

```sh
bun test layouts.test.mjs playground.test.mjs
```

The spatial tests use 101 seeds per default Dungeon, Cave and Village, including zero and 4294967295. They check actual reachability, loop count, branches, walkable coverage above 20% for the default Dungeon, connections of at most nine cells, village frontages, control extremes, refusal and replay. For these examples, load [the versioned fixtures](../docs/fixtures/). For Village and Dungeon use `prepare(defaults({ ...fixture, seed }))`; the raw Village fixture omits geography and keeps the legacy straight crossing, while the playground defaults to Auto. For Cave use `prepare(defaults({ ...fixture, seed, profile: 2, flooding: 20 }))` with the Dungeon fixture; the Cave request uses the cut-ring planner. The tests also replay the same Dungeon plan under flooding to isolate the effect of the terrain. Dungeon variety requires more than 100 distinct connection lists and a junction at least twice the area of a smaller terminal chamber. Cave plans use the ring of chambers and the sculpt pass. City and Realm use their raw fixtures with the specified view. Coordinates are zero-based, measured from the top left.

| Rehearsal | Action | Pass condition |
| --- | --- | --- |
| Dungeon 0 and Cave 0 | Block room 30 in the dungeon and take the route through 40. Restore 30 and close the link from 60 to 90. In the cave, trace the dry route around the cut ring to FER and back to R. | The first dungeon detour succeeds, the second closure isolates the objective. In the cave the FER marker is physically near the entry across the cut while the only dry route walks the long way around. |
| Village 1562736246 | Follow the road from the entry to each door. Reduce bridge budget to 1, then restore 2. | All 12 approaches are reachable. The invalid crossing is refused. Restoring the budget reproduces the original map. |
| Village 0 | Stand at (23, 11). Choose the north door, return and choose the south door. | North points to workshop 5 at (23, 10). South points to house 7 at (23, 12). Each has its own interior seed. Rehearse simultaneous entry with tokens using the shared-landing rule. |
| City 127 | Compare overview and districts 1 and 2. Trace both street seams. | Rows 11 and 18 meet from column 25 in district 1 to column 0 in district 2. Each district’s entry reaches every block frontage. |
| Realm 2024 | Cover (46, 35) on the road network. Trace the remaining connections from the entry. | Sites 1 and 3 remain connected. Site 2 becomes inaccessible despite the extra route. Remove the obstruction before offering passage. |

**Human playtest target** — Hand an unfamiliar player the village and ask them to find the crossing and a workshop within 30 seconds without coaching. Then show the two gallery risks and ask which route they prefer and where they could turn back. Record the first wrong turn and the reason for the choice. If the bridge is hard to spot, revise the landmark. If neither route has a describable advantage, revise the clues or consequences before adding more rooms.
