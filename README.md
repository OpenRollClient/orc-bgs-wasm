# @openrollclient/bgs-wasm

[**Open the interactive board generator**](https://openrollclient.github.io/orc-bgs-wasm/) · [JavaScript wrapper](https://github.com/OpenRollClient/bgs) · [Browser and Bun examples](https://openrollclient.github.io/orc-bgs-wasm/#examples)

Choose a board, enter an integer seed from 0 through 4294967295, then select **Generate board**. **Shuffle** picks a new seed and generates immediately. **Reset** restores the current profile. The published 0.1.0 wrapper and kernel solve each request in a browser worker. The [game design guide](design/README.md) explains how the playground builds requests, links interiors and stages encounters.

| Board | Try this |
| --- | --- |
| Realm | Change the water level, site count or regional coordinates. Follow the numbered sites. |
| City | Compare two seeds in District 1. Switch to Overview to inspect the shared street plan. |
| Village | Try seed 1562736246. Choose Auto or an explicit geological setting, open a numbered building, change floors and return to the street. |
| Dwelling | Change the entrance edge and compare stair locations on both floors. |
| Dungeon | Compare seed 0 with and without extra route loops. |
| Cave | Increase flooding and check the remaining dry route. Find the FER marker, resolve its non-combat objective in the contextual panel by clicking board markers, then return to R. Direct presets: `?example=puzzle` (173), `?example=rescue` (21), `?example=treasure` (108), `?example=special` (83), `?example=trap` (3). |
| Room | Set Jail or Prison for separated barred cells, matched keys and gates (`?example=jail`, seed 0, 10 × 10). Open a gate with its matching key and try other purposes to compare room programs. |

Drag to pan, scroll to zoom and select **Fit** to recenter. The keyboard also supports arrows and +/− while the map has focus. Download the last successful request to reproduce the board with the same solver version. If a layout fails, try a larger work limit or adjust the constraints. The previous preview remains available.

Switch between 2D and 3D to inspect the same locations. The contextual objective panel opens automatically at a non-combat cave FER or an inspected Jail; click interaction markers on the board to focus a point and use the panel for ordered actions, progress, feedback, consequences and Reset. Stage an ambush, rescue or parley on the current floor; targeting a non-combat FER adds no hostiles or traps, and rerolling keeps objective progress while reserving objective cells. Download the adventure plan to keep linked locations, GM drafts and objective state before regenerating. The Bun example takes the individual solver request only.

Select a room to focus the map and target the encounter workshop. GM markers show secret doors (S), installed traps (!), creature candidates (C) and interactions (◆). The [placement API guide](design/04-placement.md) and [example](docs/place-example.mjs) show how to use the same places in independent generators.

## Reproduce a board in Bun

Save [generate.mjs](docs/generate.mjs) beside your downloaded request in a copy of the [docs](docs) directory (it uses the neighbouring `cave.js`, `bgs/index.js` and `bgs/kernel.wasm`). With Bun, run

```sh
bun run generate.mjs request.json > layout.json
```

The script applies the same `sculptCave` pass as the preview, so generated Cave requests replay consistently. If you prefer the published wrapper, install `@openrollclient/bgs@0.1.0` and keep `cave.js` beside the script.

For a local browser preview, serve the [docs](docs) directory over HTTP. Run `bun test playground.test.mjs` from this repository to check the bundled examples.

Deterministic OpenRollClient board generation kernel (WebAssembly ABI 1). Version 0.1.0.

Download the [release](https://github.com/OpenRollClient/orc-bgs-wasm/releases/tag/v0.1.0) and install the tarball with `bun add ./openrollclient-bgs-wasm-0.1.0.tgz`.

## JavaScript wrapper

Install the [public bgs wrapper](https://github.com/OpenRollClient/bgs/releases/tag/v0.1.0) with the following command. It includes the compiled kernel.

```sh
bun add https://github.com/OpenRollClient/bgs/releases/download/v0.1.0/openrollclient-bgs-0.1.0.tgz
```

Save this example as example.mjs and run it with Bun.

```js
import { initializeBgs } from '@openrollclient/bgs'

const bytes = await Bun.file(new URL(import.meta.resolve('@openrollclient/bgs/kernel.wasm'))).arrayBuffer()
const loaded = await initializeBgs(bytes)
if (!loaded.ok) throw Error(JSON.stringify(loaded.error))
for (const name of ['dungeon']) {
  const request = {
  "abiVersion": 1,
  "solverVersion": 1,
  "profile": 1,
  "grid": 1,
  "seed": 0,
  "width": 64,
  "height": 64,
  "workLimit": 1500000,
  "rooms": [
    { "id": 10, "role": 1, "width": 5, "height": 5, "position": { "a": 8, "b": 8 } },
    { "id": 20, "role": 0, "width": 5, "height": 5 },
    { "id": 30, "role": 0, "width": 5, "height": 6 },
    { "id": 40, "role": 0, "width": 5, "height": 5 },
    { "id": 50, "role": 2, "width": 6, "height": 5 },
    { "id": 60, "role": 0, "width": 5, "height": 5 }
  ],
  "connections": [
    { "id": 1, "from": 10, "to": 20 },
    { "id": 2, "from": 20, "to": 30 },
    { "id": 3, "from": 30, "to": 40 },
    { "id": 4, "from": 10, "to": 40 },
    { "id": 5, "from": 20, "to": 50 },
    { "id": 6, "from": 40, "to": 60 }
  ],
  "blocked": [{ "a": 7, "b": 6 }, { "a": 8, "b": 6 }, { "a": 9, "b": 6 }],
  "entrance": { "room": 10, "cell": { "a": 9, "b": 9 } }
}

  const result = loaded.kernel.generate(request)
  if (!result.ok) throw Error(JSON.stringify(result.error))
  const { width, height, cells, rooms } = result.layout
  console.log(name, { width, height, cells: cells.length, rooms: rooms.length })
}
```

## Load the binary

No JavaScript wrapper or Rust source is included. The module has no imports. In Bun, resolve the packaged binary as a file.

```js
const bytes = await Bun.file(new URL(import.meta.resolve('@openrollclient/bgs-wasm/kernel.wasm'))).arrayBuffer()
const { instance } = await WebAssembly.instantiate(bytes, {})
const wasm = instance.exports
console.log(Object.keys(wasm))
```

Check bgs_abi_version() equals 1. Encode the request as UTF-8 JSON. Call bgs_prepare(byteLength), then write the bytes at the returned address in memory. Call bgs_generate() to obtain the output address. Read bgs_result_len() bytes of UTF-8 JSON and call bgs_release_result() when finished.

Example request

```json
{"abiVersion":1,"solverVersion":1,"profile":1,"grid":1,"seed":0,"width":32,"height":32,"workLimit":1500000,"rooms":[{"id":1,"role":1,"width":5,"height":5,"position":{"a":8,"b":8}},{"id":2,"role":0,"width":5,"height":5}],"connections":[{"id":1,"from":1,"to":2}],"blocked":[],"entrance":{"room":1,"cell":{"a":9,"b":9}}}
```
