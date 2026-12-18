import { initializeBgs } from '@openrollclient/bgs'
const bytes = await Bun.file(new URL(import.meta.resolve('@openrollclient/bgs/kernel.wasm'))).arrayBuffer()
const loaded = await initializeBgs(bytes)
if (!loaded.ok) throw Error(loaded.error.message)
const request = await Bun.file(Bun.argv[2] ?? 'request.json').json()
const result = loaded.kernel.generate(request)
if (!result.ok) throw Error(result.error.message)
console.log(JSON.stringify(result.layout, (_, v) => v instanceof Uint8Array ? Array.from(v) : v))
