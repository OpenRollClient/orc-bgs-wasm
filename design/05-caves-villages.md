# Caves, rooms and villages

[Spaces and routes](01-spaces.md) · [Buildings and rooms](02-buildings.md) · [Playground](https://openrollclient.github.io/orc-bgs-wasm/)

This guide names the current public behaviours shared by the browser preview, the Bun examples and the tests. The mirrored modules in `docs/` are `cave.js`, `village.js`, `layouts.js`, `places.js`, `adventure.js` and `objectives.js`; they keep the same algorithms as the generation source and only rewrite the type import to `./bgs/types.js`.

## FER — final encounter room

**FER** means the **final encounter room**: the cave chamber with `role: 2`. It is separated from the entry chamber (`role: 1`) by the long way around the sculpted cave ring, even though the two terminals sit close together across the cut. `describe()` exposes the choice twice:

- on the room as `objective`, `objectiveName` and `objectiveCombat`; its `purpose` already carries the labelled variant;
- on the ground floor as `level.finalEncounter`, with `roomId`, `cell`, `objective`, `label`, `combat` and `returnCell` (the entry cell).

The variant is deterministic from the cave seed and the room ID. `caveObjective(seed, roomId)` returns one of seven variants:

| Key | Title | Purpose label | Combat | Objective props |
| --- | --- | --- | --- | --- |
| `puzzle` | Runed Seal | Runed Seal (Puzzle) | No | crystal, banner, book, interaction |
| `rescue` | Captive Alcove | Captive Alcove (Rescue) | No | cage, bones, key, interaction |
| `treasure` | Relic Cache | Relic Cache (Treasure) | No | chest, gold, gold, interaction |
| `special` | Whispering Sanctum | Whispering Sanctum (Special Encounter) | No | altar, torch, banner, interaction |
| `trap` | Snare Gallery | Snare Gallery (Trap) | No | plate, snare, bones, interaction |
| `creature` | Beast Den | Beast Den (Creature Group) | Yes | bones, crystal, interaction, beast |
| `boss` | Ancient Hollow | Ancient Hollow (Boss) | Yes | bones, crystal, torch, interaction, beast |

Non-combat variants never receive an automatic creature. Combat variants place a `beast` in the FER. The preview marks the room with **FER**, shows the objective panel and offers a shortcut back to the **R** entry/return marker. Raw request JSON stays the solver input; `docs/generate.mjs` applies `sculptCave(layout, seed)` before printing so a cave layout matches the preview.

### Organic cave shaping

`sculptCave(layout, seed)` is a deterministic, idempotent pass over Cave layouts. It grows connected dry Room/Passage tiles into adjacent Empty cells in three rounds, never entering water, blocked cells, original dry floor, room centres, entries, door approaches or connection paths. A carved cell can only join tiles sharing the same room endpoint, so separate corridors cannot be bridged into an unintended shortcut. Prepared cave requests use the cut-ring planner in `prepareCave`; the sculpt pass runs after BGS solves that request and before `describe` or rendering.

Rendering is presentation-only: it never changes cells, reachability, collision or the solver input. The cave preview draws seeded rough stone rims, irregular rock walls in 3D, natural passage throats instead of dungeon doors, and no dungeon grid, brick walls or room rugs. Cave door cells remain ordinary dry, navigable `Door` cells. Both projections share the same cave palette shown in the legend, and the **R** entry/return and **FER** markers use fitted circular labels so their text is not clipped. The **Show return point** action and the **R** marker recenter the camera on the entry cell.

Water and shoreline margins are drawn inside real `Water` cells from their actual neighbouring cells: the margin follows non-water edges and cuts shared corners with seeded curves, with ripple and foam bands in 2D and the same ground plane in 3D. It is purely visual; the logical water cells and blocked setback cells remain exactly what the planner and solver produce.

## Rooms and programs

Building interiors use the ordered `programs` table in `adventure.js`:

| Use | Ordered rooms |
| --- | --- |
| Cottage | Hearth, Pantry, Bedchamber, Loft |
| Inn | Common room, Kitchen, Taproom, Larder, Guest room, Guest room, Washroom, Suite |
| Smithy | Forge, Quench room, Stockroom, Counter, Apprentice bunk, Master’s room |
| Shrine | Sanctuary, Vestry, Offering hall, Library, Reliquary, Meditation room |
| Guardhouse | Watch room, Armory, Holding cell, Mess, Bunks, Officers’ quarters |
| Apothecary | Dispensary, Stillroom, Herb store, Clinic, Study, Drying room |
| Guildhall | Reception, Council room, Vault, Records, Dining room, Archive, Meeting room, Study |
| Tower | Entry hall, Laboratory, Library, Gallery, Observatory, Study |

Dungeon rooms take functional purposes from the route graph; caves use natural purposes and the FER objective. `furnish()` places room-appropriate kits: beds and chests in sleeping rooms, tables with benches in halls, beds along walls in dormitories/barracks, shelves and stores in larders, altar/benches in shrines, sarcophagi in crypts, and so on. Caves use only natural props and the objective kit, with a `beast` in ordinary chambers.

Jails (`Jail`, `Prison`, `Holding cell`) place one or more separated barred cells, each bounded by `bars` and a `cell-gate` (`gate: true`) with a bed inside and a matched key outside on the keeper side. Each matching key records its lock identity and can open only its own cell gate; cell interiors and objective nodes are reserved from ordinary staging. The placement pass checks that keeper routes and interiors remain reachable after blocking furniture; if no valid cell layout fits, the room becomes Storage rather than leaving a broken cell. The renderer derives each barred cell's fence from its own `cellId` and enclosed interior, drawing a continuous fence along the wall edge in both 2D and 3D, with L-shaped segments and a corner post at diagonal corners that join the adjacent wall runs. Each gate keeps the orientation of the wall opening it replaces; an opened gate uses a distinct green frame with folded leaves and a clear centre in both projections while closed cells stay separate and their fences stay gap-free. Beds render with frame, mattress, pillow and blanket throughout.

**Current vs future — caves and villages.** *Current behaviour:* caves use an off-grid cut-ring plan (`prepareCave`) whose entry and FER are physically close across the cut but only connect by walking the long dry way around; sculpting grows organic dry floor without bridging separate endpoints. Villages use one high street with side lanes and straightened plot frontages; the five geological settings add noise-shaped water and real setback cells. *Future improvements (targets, not current generator guarantees):* caves should add an explicit branching bridgehead lane from the entry so the party chooses a branch before committing to the ring, and village growth should support linear hamlets along several lanes instead of a single street, keeping a keeper aisle clear through jails and adding greater chamber diversity across seeds. These remain design targets until backed by geometry checks and presets.

## Villages and geological settings

`VILLAGE_GEOGRAPHY_NAMES` is `Auto`, `Inland`, `River`, `Lake`, `Coast`, `Beach`. `initialize()` defaults a Village form to `village.geography = 0` (Auto). `resolveVillageGeography(seed, setting)` resolves Auto reproducibly to one of the five explicit settings (seed 73 resolves to River); an explicit setting is kept. `planVillageGeography()` returns the width, height, seed, requested/resolved setting, water cells, blocked cells, arrival, terminals, focal landmark (the inland well) and bridge budget.

| Setting | Terrain | Blocked setback | Visible landmark |
| --- | --- | --- | --- |
| Inland | No water | The single focal cell | Stone well model in 2D and 3D |
| River | Noise-drained winding band between unequal edge points, with long bends, kinks, pools and width-matched fords | 1-cell banks around the water | Riverbank fill and flowing water |
| Lake | Irregular flood-filled lake away from edges, with coves and lobes | 1-cell lakeshore | Lake fill and shoreline |
| Coast | Noise-profiled sea along one edge with headlands and coves | 1-cell coast setback | Coastal water with irregular shingle/sand shoreline |
| Beach | Headland-and-cove sea along one edge with wider beach | 2-cell sand setback | Wide irregular sand shoreline and lighter beach water |

Water shapes come from seeded correlated multi-scale value noise rather than sine waves or geometric ellipses. River centre-lines are weighted drainage paths through that noise with a curvature penalty, and each has pools plus a full-width ford for the bridge budget. Lakes grow by priority flood fill over the same kind of noise field, and coast/beach depth profiles are normalized noise with at least one headland and cove so their shorelines and setback bands stay uneven.

Setback cells are real blocked cells returned by the planner and solved as `Blocked` cells, not empty decoration. Planning keeps arrival, terminal anchors and crossing corridors clear, deletes anchors/water from blocked, and preserves user blocked cells when expanding the prepared request. The renderer uses a physical terrain fill for these setback cells (sand for Beach, shingle/sand for Coast/Lake, bank for River, stone for the inland well) in both projections. River width 0 removes water for River/Lake/Coast/Beach; bridge budget must cover the river span on River. Village building plots, doors, approaches and interiors continue to come from the normal Village/Dwelling pipeline.

## Reproducing a board

A seed alone is not enough. Save the exact request JSON, solver version and any staged encounter data. The request contains the seed, dimensions, prepared rooms/connections or village masks, and work limit. From the `docs` folder run `bun run generate.mjs request.json`; it uses the local browser kernel and `sculptCave`, and prints the same layout cells the preview renders. `bun test` exercises the public fixtures, cave/village variants, room programs, renderer geometry and generated-request replay.
