# @openrollclient/bgs-wasm

Deterministic OpenRollClient board generation kernel (WebAssembly ABI 1). Version 0.1.0.

Download the [release](https://github.com/OpenRollClient/orc-bgs-wasm/releases/tag/v0.1.0) and install the tarball with `npm install ./openrollclient-bgs-wasm-0.1.0.tgz`.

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

