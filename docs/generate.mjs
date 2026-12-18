import { readFile } from 'node:fs/promises'
import { initializeBgs } from '@openrollclient/bgs'
const bytes = await readFile(new URL(import.meta.resolve('@openrollclient/bgs/kernel.wasm')))
const loaded = await initializeBgs(bytes)
if (!loaded.ok) throw Error(loaded.error.message)
const request = JSON.parse(await readFile(process.argv[2] ?? 'request.json', 'utf8'))
const result = loaded.kernel.generate(request)
if (!result.ok) throw Error(result.error.message)
console.log(JSON.stringify(result.layout, (_, v) => v instanceof Uint8Array ? Array.from(v) : v))
