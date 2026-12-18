# Generating a place for another generator

A treasury can exist long before anyone decides who guards it. Generate the place once, reserve the needed positions, then let each game system interpret them. Run [the example](../docs/place-example.mjs) from a checkout with `bun run docs/place-example.mjs`. It asks for two guards, keeps any excess in reserve and assigns a separate treasure position.

## What the caller controls

1. Choose a fixture, call `initialize`, edit the seed and profile settings and pass the result to `requestFor`. Solve that request with the kernel. Check the result before accessing the layout.
2. Call `describe` once per location with a unique location ID. For a standalone Dwelling pass the building type returned by `useFor`. The resulting levels include room bounds, doors, exits, secret shortcuts and typed placements. The adventure download includes these levels too.
3. Call `position(level, {category, roomId, purpose, count, seed, occupied})`. Only category is required. Room ID and purpose are simultaneous filters. Supply previously claimed cells on this floor in occupied. The function returns matching placements and the unfilled count without changing the map. Record claims before the next call.
4. Treat a shortage as a decision. Keep reinforcements offstage, choose another room explicitly or reduce the encounter. Never silently move a guard into the adjoining kitchen.

| Category | What a match means | Caller decision |
| --- | --- | --- |
| creature | One dry, reserved actor cell | Team, creature, difficulty, activation and behavior |
| entity | Interaction point | NPC, objective or usable object |
| item | Suggested object or supply location | Actual reward, container, possession and collection |
| trap | Prepared trigger with clue, effect and counter | Detection, rules, disarming and reset |
| furniture | Installed furnishing with a footprint | Collision and use |
| prop | Placed scenery, sometimes blocking | Interaction and breakage |

## Integration boundaries

A placement is a one-cell candidate. Check larger footprints and movement abilities separately. A selected chest refers to the installed chest. Putting a second object there needs an explicit containment rule. Keep a reservation set per floor and validate everyone’s choices together before creating actors.

Use the saved adventure identity plus location, floor and placement ID. Convert column and row to game coordinates once. Persist accepted identities, deaths, opened doors, disarmed traps and claimed rewards in the consuming game. Reopening a board must never replay a reward or revive a guard.

The GM switch hides overlay markers for inspection. A complete download includes secrets and encounter details. Keep it private. A multiplayer game must send a filtered projection to players and resolve reveal actions authoritatively.

## What to test

Ask for guards in a nonexistent room and expect full shortfall. Claim the same anchor twice with the first cell occupied and expect no duplicate. Compare a floor before and after a roster change. Its geometry and furnishings must agree. Close the secret door, occupy every blocking object and check the return to the public entrance. Test party arrival, reward collection and saves in the consumer before using this draft in a live campaign.
