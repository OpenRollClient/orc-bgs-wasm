# @openrollclient/bgs-wasm

Deterministic OpenRollClient board generation kernel (WebAssembly ABI 1). Version 0.1.0.

Download the [release](https://github.com/OpenRollClient/orc-bgs-wasm/releases/tag/v0.1.0) and install the tarball with `npm install ./openrollclient-bgs-wasm-0.1.0.tgz`.

## JavaScript wrapper

Install the [public bgs wrapper](https://github.com/OpenRollClient/bgs/releases/tag/v0.1.0) with the following command. It includes the compiled kernel.

```sh
npm install https://github.com/OpenRollClient/bgs/releases/download/v0.1.0/openrollclient-bgs-0.1.0.tgz
```

Save this example as example.mjs and run it with Node.js 22.17 or newer.

```js
import { readFile } from 'node:fs/promises'
import { initializeBgs } from '@openrollclient/bgs'

const bytes = await readFile(new URL(import.meta.resolve('@openrollclient/bgs/kernel.wasm')))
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

No JavaScript wrapper or Rust source is included. The module has no imports. In Node.js, resolve the packaged binary as a file.

```js
import { readFile } from 'node:fs/promises'
const bytes = await readFile(new URL(import.meta.resolve('@openrollclient/bgs-wasm/kernel.wasm')))
const { instance } = await WebAssembly.instantiate(bytes, {})
const wasm = instance.exports
console.log(Object.keys(wasm))
```

Check bgs_abi_version() equals 1. Encode the request as UTF-8 JSON. Call bgs_prepare(byteLength), then write the bytes at the returned address in memory. Call bgs_generate() to obtain the output address. Read bgs_result_len() bytes of UTF-8 JSON and call bgs_release_result() when finished.

Example request

```json
{"abiVersion":1,"solverVersion":1,"profile":1,"grid":1,"seed":0,"width":32,"height":32,"workLimit":1500000,"rooms":[{"id":1,"role":1,"width":5,"height":5,"position":{"a":8,"b":8}},{"id":2,"role":0,"width":5,"height":5}],"connections":[{"id":1,"from":1,"to":2}],"blocked":[],"entrance":{"room":1,"cell":{"a":9,"b":9}}}
```

