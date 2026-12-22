# Battlegrounds game design guide

[Open the playground](https://openrollclient.github.io/orc-bgs-wasm/) · [Solver examples](../README.md)

**A party should be able to find a destination, choose how to approach it, discover a complication and get home with the consequences.** Judge a generated place by the decisions it supports. A dozen identical houses behind one impassable bridge fail that test.

| Read | Question at the table | Evidence to keep |
| --- | --- | --- |
| [1 · Spaces and travel](01-spaces.md) | Why take this route? | Entry, objective, alternative routes, crossings and the effect of losing one |
| [2 · Buildings and rooms](02-buildings.md) | Who uses this space and where can I go next? | Building identity, room purpose, materials, thresholds, landings and the return journey |
| [3 · Encounters with a way out](03-encounters.md) | What can I notice and do before trouble starts? | Warning, trigger, occupied cells, counterplay, retreat and aftermath |
| [5 · Caves, rooms and villages](05-caves-villages.md) | What is a FER, how are rooms furnished, and how do village settings differ? | Objective variants, room programs, jail boundary bars, geological setbacks and the inland well |

[4 · Placement API](04-placement.md) explains how other generators can use prepared rooms, reserve positions and handle shortfalls.

## A first session

1. Generate Village with seed **1562736246**. Find the bridge, then a workshop. Ask who needs the crossing open at dawn. Let the players choose between visiting the smith first and approaching the guildhall directly.
2. Enter building 1, the guildhall. On the ground floor ask for permission to inspect the records. Switch to 3D and turn the model to see where the walls break. Follow the stairs and return to the same building. Give the players a reason to return after dark.
3. Stage a parley. Compare the creature positions with the route to the exit. Explain what the witnesses want. If you cannot explain why a trap belongs here, set traps to zero. Download the adventure plan before changing boards.
4. Generate Dungeon with seed **0**. Put the records in objective room 120 and a witness in side chamber 80. Give one approach a noisy guard patrol and the other a visible flood mark. Ask the players to point out their escape route before committing. Compare Cave at the same seed. Its cut ring keeps the entry and final encounter room close across the gap while the dry route walks the long way around. Ask how the chosen FER objective changes where the witness or clue could hide.
5. For a fully scripted example play [The bell under the causeway](03-encounters.md#play-now--the-bell-under-the-causeway). It uses the repository’s small raw fixtures. The interactive presets prepare different solver requests. Save the entire request when sharing a map.
6. Try the direct non-combat presets: `?example=jail`, `?example=puzzle`, `?example=rescue`, `?example=treasure`, `?example=special` and `?example=trap`. Click interaction markers on the 2D/3D board, follow ordered actions in the objective panel, inspect consequences and Reset to replay. The guide records designer findings on paired keys/gates, named captives, rune retries, one relic grant, mutually exclusive offers, snare inspection and blocking completion shortcuts.

## Decisions that changed during review

| First idea | What broke in play | Revised rule |
| --- | --- | --- |
| Spread rooms across the available area | Walking consumed turns without changing the decision | Place neighboring rooms close together. Give long stretches a purpose and measure the longest actual connection. |
| Give every dungeon two parallel galleries | Different seeds repeated the same fork | Grow branching groups around a circuit. Vary hall proportions, stagger the wings and choose distant terminal rooms. |
| Count buildings to measure village quality | A full bank can still be cut off from supplies | Trace every approach from the entry. Identify which crossing is indispensable. |
| Use the street square as a door identifier | Two doors can face each other across one square in Village 0 | Store building identity, exterior door, approach and interior entry together. Check the return direction too. |
| Fill empty squares until the encounter budget is spent | A single guard or plate can seal a necessary exit | Reserve routes first, stage what fits and expose any shortfall. Test with the occupied cells removed. |
| Let each view infer its own doors | A roof or rotated wall can mislead a player about passage | Both views read the same floor and exits. Keep cutaways and labels available. |

## Delivery order and evidence

**Available in the playground.** The 0.1.0 solver supplies geometry. The browser prepares compact layouts, builds separate interior requests, assigns room uses and finishes, projects the same cells into a plan or a rotatable 3D cutaway and exports GM drafts. Room is a one-room dungeon request. Building interiors use a separate scale. A ceiling selection describes the overhead finish while the cutaway keeps rooms visible. Spawn markers assume one cell each. An adventure download records the plan for inspection. The solver takes one request at a time.

**Preparing a place for another generator.** Use [the placement module](../docs/places.js) to find anchors by room and category. A guard at headquarters, a key in a jail and a pressure plate in a treasury serve different goals. A caller can ask for creature positions while retaining control of faction, budget, tactics and rewards. Supply occupied cells, reserve the returned cells and inspect any shortfall before repeating the request. A position is a candidate for the caller to validate against its own movement and visibility rules.

**Before running a linked expedition**, verify every crossing in both directions with a party, including an occupied landing and two people choosing different doors from one square. Require explicit refusal or safe arrival and a stable return after saving. Test real footprints, vertical clearance and access rights. Keep district and realm travel GM-directed until those checks pass.

**Before automating a fight**, validate creature references, sizes, movement and visibility with the game rules. Show a clue before a trap fires. Test retreat, disarm, surrender, interruption and reload. A second activation must respect the recorded result. Keep hidden information out of the player view.

**Before expanding the catalogue**, test a flooded cave, a staffed inn and a defended gate with unfamiliar players. Record the first wrong turn, the clue they acted on and whether a different route changed the outcome. Rework any location where the GM has to invent a missing connection. The chapters give specific acceptance checks and examples for each step.

Run `bun test` from the repository root for the full public suite, including `objectives.test.mjs` for the shared objective plan API and presets. Human playtests and campaign integration remain separate milestones.
