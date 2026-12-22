# Buildings and rooms

[Spaces and routes](01-spaces.md) · [Encounters](03-encounters.md) · [Playground](https://openrollclient.github.io/orc-bgs-wasm/)

A customer can enter the apothecary, speak to the keeper and leave. A thief can slip upstairs looking for the same keeper’s ledger. The difference between those two games starts with the floor plan. The player should be able to point to the counter, the way upstairs and the way back to the street before deciding how far to intrude.

## What works today

| Layer | What it supplies |
| --- | --- |
| [BGS 0.1.0](../docs/bgs/types.js) | Village plots are House or Workshop. The result includes a footprint, a door, a road approach, a facing and an interior seed. City districts supply blocks with street frontage. Dwelling accepts a north or south entry and solves rooms, passages, doors and linked floors. |
| [Playground](../docs/adventure.js) | The browser prepares requests, assigns building uses and room names, previews interiors from plots or blocks, and describes finishes and encounters. The Dwelling controls offer two or three floors with one to three pairs of rooms per floor. Room is a single-room request with an additional exit marker. |
| Playable design below | Room requirements, operational locks, passage rights, persistent changes, party movement and structural checks are targets for a game using these maps. A preview can be explored before these rules exist. |

Keep the original request alongside the prepared request for each map. Replaying a street also needs the chosen interior requests and their links. Replaying a game additionally needs its saved changes. The seed by itself answers none of those questions reliably.

## The workshop after the bell

Here is a repeatable paper playtest using two public requests. Coordinates are zero-based, with east increasing the first number and south increasing the second.

1. Generate [Village](../docs/fixtures/village-v1.json) unchanged with seed 73. Follow the road from (2,17) to (2,3), across to (38,3) and down to (38,9). Those 56 steps on roads and bridges bring you to the east side of Workshop 2. Its door is one step west at (37,9).
2. Copy [Dwelling](../docs/fixtures/dwelling-v1.json) and change only its seed to the plot’s `interiorSeed`, **896831629**. Use the existing north entrance. The door at (14,2) leads to the clear passage at (14,3). Treat the left room through (13,6) as a dispensary. A warning from the keeper gives the player a choice to stop, bargain or press on.
3. For the intruder, follow the hall to (14,22). Take the stairs to the same coordinates on floor 1. Walk north to (14,6), then east through (15,6) into room 202. Search for the ledger. Three households appear twice. Bring the discrepancy to the keeper or leave quietly. Both choices need a legible way back.
4. Descend the same stair, leave through the original door and return to (38,9) facing east. Revisit the shop. A corrected entry stays corrected and a keeper who heard the bell remembers it. See [the encounter](03-encounters.md#the-workshop-after-the-bell) for the consequences.

The two solver runs supply the geography. The link, room use, choice and persistent consequences in this exercise are the game design.

**Try the playground separately.** Generate a [Village](../docs/layouts.js), look for an Apothecary in Location and inspect its upstairs Study. Use that room for the ledger. If the village has only smithies, choose Dwelling, set Apothecary, two floors and two room pairs per floor. Use the resulting doors and stair landings. The street and interior coordinates in the paper exercise belong to the raw fixtures.

## How the floor plan changes

The [wing planner](../docs/wings.js) sizes the footprint by use, seed and room count. The entrance edge determines the direction of the hall. Public rooms come first along that approach. On a four-room ground floor the Inn gives its common room a whole wing facing kitchen, taproom and larder. The Shrine, Smithy and Guildhall reserve that space for the sanctuary, forge and council room respectively. The Guardhouse and Apothecary divide both wings. Stairs occupy the common hall and line up across floors.

Try the same seed and four rooms per floor in an Inn and Guardhouse. Hide labels. Find where people gather, which door a guard can watch and how someone leaves without passing through the main activity. Varying room count can truncate a use’s room list or add storage. Check for the specific rooms your adventure requires.

## Read the room before placing occupants

The [placement pass](../docs/places.js) uses room purpose to arrange objects around access paths. Try these five standalone Room presets with equal dimensions. Dungeon also assigns these uses from its route graph.

| Purpose | What to look for | Question for the GM |
| --- | --- | --- |
| Dormitory | Beds grouped along a wall, a chest and a light | Can someone search the chest without waking the sleepers? |
| Treasury | Chests, gold and an alarm plate at the objective | Can the party notice the raised tile before gathering the gold? |
| Jail | One or more separated barred cells, a distinct gate and matched key per cell, and a clear keeper aisle | Which key opens which gate, and who can reach the keeper side before a guard arrives? |
| Headquarters | A table, desk, benches and orders near the treasury | Which records reveal the route to the objective? |
| Food storage | Barrels, sacks, shelves and food near the kitchen when possible | Can the party divert supplies without closing the kitchen route? |

A small room may fit only part of a set. Larger jails now contain multiple separated barred cells with a distinct gate and matching key per cell; each matching key opens only its gate and the demos show open versus closed gates. The keeper aisle must stay clear outside the cells so every key and gate remains usable. The game still decides which boundaries actually lock and whether a rejected layout becomes Storage. Caves use natural props such as crystal, bone and mushrooms, plus the final encounter room objective kit. A secret door can conceal an existing shortcut in a dungeon or cave only if closing that doorway leaves the rest of the reachable floor connected. See [rooms, caves and villages](05-caves-villages.md) and [encounter placement](03-encounters.md#draft-contract).

## Generate for a purpose

Choose the building’s use before placing rooms. A smith needs a route from stock to forge without walking through a customer. A guard needs to reach the cell without taking a prisoner through the armory. Use these tests to judge the plan.

| Use | First public destination | Required relationship | Choice it creates |
| --- | --- | --- | --- |
| Cottage | Hearth | Pantry opens near the hearth. Bedchamber stays beyond the public space. | Ask at the hearth or search the loft. |
| Inn | Common room | Kitchen connects to service space. Guests can reach beds without crossing it. | Follow a guest upstairs or question staff. |
| Smithy | Counter | Forge and quench room share a work route to stock. Keep heat off the customer path. | Watch a delivery or risk the hot aisle. |
| Shrine | Sanctuary | Offerings are reachable from the nave. The reliquary has its own threshold. | Leave a gift or seek restricted access. |
| Guardhouse | Watch room | Separate the cell route from the armory. A guard can supervise the public door. | Request a visit or distract the watch. |
| Apothecary | Dispensary | Clinic has public access. The stillroom connects to supplies behind the counter. | Seek treatment or investigate a preparation. |
| Guildhall | Reception | Meeting space is public. Records and vault can close separately. | Negotiate for a record or follow the clerk. |
| Tower | Entry hall | The stair reaches each occupied level without crossing the laboratory. | Skip a dangerous experiment or investigate it. |

These are **target relationships**. The preview’s ordered room names are a starting point. A room called Counter deep behind a forge would fail the Smithy test.

1. **Reserve access first.** Place the street entry, circulation, stair landings and required exits. Set aside one clear adjacent step at each endpoint. Give each required room a floor, minimum clear area, access rule and a task people can perform there.
2. **Fit the program.** Put public rooms on the entry level. Measure routes along traversable cells. For a direct connection, require a shared opening. For “near”, allow a hall with at most one intervening junction. Use stable room order to break ties. Add optional storage or sleeping spaces only after the required relationships hold.
3. **Furnish and walk it.** Reserve the furniture footprint and a reachable interaction square. A counter needs a customer side and a staff side. A bed needs an accessible long side. A forge needs a work square clear of the quench route. Remove a decorative barrel before narrowing an exit. Recheck the public and staff journeys independently.
4. **Fail visibly when space runs out.** If a guardhouse has no separate cell route, report which rooms conflict and suggest another pair of rooms or a larger plan. Preserve the previous valid preview. Never substitute a different use silently.

For a standalone **Room**, try a 10 × 8 library with west entry, east exit, shelves on the north wall and a desk facing the door. A visitor must reach a readable shelf and the exit without moving the desk. Change the purpose to Prison. The barred cell now needs a keeper’s side, an operable gate and a visitor route outside the cell. If the new room cannot fit both routes, keep it in preview. An exit marker becomes travel only after a destination has been paired.

## Crossing a threshold

Use a separate local grid for each building. A five-square plot on a village map can represent a two-storey workshop. Scaling the interior into five squares would collapse its doorways. Preserve street identity and orientation across the change of scale.

| Record | Required information and invariant |
| --- | --- |
| Site | Settlement, district when present, plot or block number, revision and prepared child request. Two districts may both have a block 1. A shared seed never merges their occupants. |
| Endpoint | Map, floor, opening, walkable landing, clear approach and outward direction. Coordinates alone cannot name a destination. |
| Link | Stable identity, both endpoints, allowed directions and optional shared barrier. Both ends refer to the same latch and open state. |
| Visit | Traveler, chosen link, origin and destination. Restore changes by site and floor, including moving residents and spent hazards. Switching cameras creates no visit. |

**Village.** Prove a four-neighbour path from the settlement entry over Road or Bridge to the plot’s Road approach. The adjacent Door belongs to that plot. Pair it with the dwelling’s ground entrance and first inward passage. Derive street outward direction from door to approach. Store the quarter-turn that maps the local outward normal onto the street normal. In the paper exercise, local north points east on the street. The local solver still receives North. Keep both coordinate systems intact.

**City.** An overview gate, a district seam and a block frontage serve different trips. Keep their destinations separate. A frontage supports an interior preview. To enable travel, designate a specific boundary opening, prove its street approach and pair its return with the same district and block. A return from a shop in District 2 must never land at the city gate in District 1.

**Door or gate.** Both expose the same actions when supported. Inspect reveals the state and available remedies. Unlock checks authority or a key. Open changes the barrier. Cross changes the traveler’s location. A double gate may require two free cells. Both leaves share one state. A barred gate can admit sight while blocking passage. An iron texture grants neither a lock nor a sight rule. Keep an inside release or a proven alternative exit when a lock guards the only public entrance.

**Commit one crossing.** Validate the selected link, access, target capacity and a usable return. Reserve the landings together and recheck occupancy before moving the declared traveler or group. Transfer each traveler exactly once. Leave companions behind unless included. On failure keep everyone at source, release reservations and explain the problem. An already opened door stays open. No repeated arrival, damage or automatic bounce on standing at a landing.

A transit square allows ordinary road traffic. Keep it clear of permanent props, spawn points and forced attacks. For the expanded Village preset at seed 0, the Smithy door at (23,10) and Cottage door at (23,12) share (23,11). Offer both destinations by name and direction. If two travelers would arrive there together, one crosses and the other waits at source. The second may retry when the square clears. A resident can call out while the player still has room to retreat.

## One plan in two views

Give both views the same floor cells, boundary segments, openings, stair pairs and occupied footprints. Use a top-down plan for precision and a cutaway for height and atmosphere. A camera change must preserve the selected room, route, floor and current action.

| Element | Readable plan | Fantasy cutaway and physical rule |
| --- | --- | --- |
| Floor | Trace the walkable outline, surface and any holes. | Oak boards, worn slate or veined marble follow the same footprint. A missing floor cannot receive a pawn. |
| Wall | Draw each boundary once and leave the opening clear. | Set masonry, basalt or timber framing on that boundary. Fade the near wall for inspection while keeping its collision and sight rules. |
| Ceiling and roof | Mark covered rooms, shafts and open sky. | Lift the roof and upper storeys above the active floor. Keep beam ends or the spring of a vault visible. A shaft must stay clear through the slab. |
| Stairs | Show up and down separately with destination floor. | Join the recorded landings. Reserve tread space and headroom for a physical flight. When only a landing is known, show a stair symbol and floor change. |
| Door and gate | Show the opening span, facing, lock and allowed direction. | Hinge leaves on the same jambs, including east and west walls. A closed gate blocks its whole span. |
| Entry and exit | Label the destination and offer a return. | Light the same threshold with a lantern or arch. A painted arch has no travel action. |

Use symbols and names alongside color. Selecting a visible door in either view must report the same link even when its roof overhangs another square. Changing Ice to Sandstone may change the image. Adding slippery footing requires an explicit gameplay rule and another route check.

## Delivery and playtest gates

1. **Reproduce the maps.** Run the paper exercise and expanded preset separately. Verify both stair endpoints are Passage cells. Compare all selectable doors and floors from above and after four quarter-turns. Changing finishes leaves the walkable graph unchanged.
2. **Prove the building.** Walk the public and restricted routes for each row in the building table. Remove the approach to a landing and expect “No safe arrival”. Lock the sole exit from both sides and expect “No usable return”. Reject the invalid link before anyone crosses.
3. **Prove the visit.** Test the shared street square, an occupied arrival, an undersized party landing and two districts with the same block number. Return through the correct link. Save upstairs and resume with exactly one keeper and the same latch state.
4. **Stage the encounter last.** Require space to notice danger and choose a response. If the shop cannot fit the confrontation, retain the shop and its conversation. Report “Encounter deferred — no safe staging”. Verify that leaving and returning never creates another ledger or repeats a spent trap.

## Where the first design failed

| First idea | Failure case | Revision |
| --- | --- | --- |
| Give each door an exclusive patch of street. | Two opposite doors share a road square in Village 0. Permanently reserving the square could seal the road. | Reserve only while crossing. If two people are face to face, let one step back into the clear approach, then retry. Never swap their locations silently. |
| Make the entire arrival silent. | In a one-room shop the keeper disappeared from the scene until the player advanced. | Allow a hail from the keeper’s actual location. Keep the first decision free of forced effects and permit retreat. |
| Fill every available room slot in sequence. | A smith could send customers through the forge. A minimum-size room could have an unreachable desk. | Test the customer and staff routes with furnishings in place. Defer an encounter before compromising the building’s purpose. |

**Blind playtest.** Give a new player the expanded apothecary and ask them to point out the public counter, the private stair and the return street. Switch views halfway through. Record any wrong door or mistaken floor. Ask the player where they could turn back before risking the ledger search. If they cannot answer, change the sight line or threshold cue and repeat the test with a fresh player.
