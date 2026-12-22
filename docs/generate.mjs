// Run with bun run docs/generate.mjs request.json from the repository root,
// or with bun run generate.mjs request.json beside a copy of the docs folder.
import { sculptCave } from './cave.js'

async function loadEngine() {
  try {
    const { initializeBgs } = await import('./bgs/index.js')
    const bytes = await Bun.file(new URL('./bgs/kernel.wasm', import.meta.url)).arrayBuffer()
    return initializeBgs(bytes)
  } catch {
    const { initializeBgs } = await import('@openrollclient/bgs')
    const bytes = await Bun.file(new URL(import.meta.resolve('@openrollclient/bgs/kernel.wasm'))).arrayBuffer()
    return initializeBgs(bytes)
  }
}

const loaded = await loadEngine()
if (!loaded.ok) throw Error(loaded.error.message)
const request = await Bun.file(Bun.argv[2] ?? 'request.json').json()
const result = loaded.kernel.generate(request)
if (!result.ok) throw Error(result.error.message)
const layout = sculptCave(result.layout, request.seed ?? result.layout.seed ?? 0)
console.log(JSON.stringify(layout, (_, v) => v instanceof Uint8Array ? Array.from(v) : v))
