import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { initializeBgs } from './docs/bgs/index.js'

const bytes = await readFile(new URL('./docs/bgs/kernel.wasm', import.meta.url))
assert.deepEqual(bytes, await readFile(new URL('./kernel.wasm', import.meta.url)))
const engine = await initializeBgs(bytes)
assert.equal(engine.ok, 1)
const generate = request => engine.kernel.generate(request)

const edits = {
  realm: r => { r.realm.waterLevel = 15 },
  city: r => { r.city.blockCount = 3 },
  village: r => { r.village.plots[0].width = 4 },
  dwelling: r => { r.dwelling.entryEdge = 1 },
  dungeon: r => { r.width = 80 }
}
for (const [name, edit] of Object.entries(edits)) {
  test(name + ' reproduces seeds and recovers after exhausting work', async () => {
    const request = JSON.parse(await readFile(new URL('./docs/fixtures/' + name + '-v1.json', import.meta.url)))
    if (request.city) {
      assert.equal(generate(request).ok, 1)
      request.city.district = 1
    }
    const preset = generate(request)
    assert.equal(preset.ok, 1)
    const zero = generate({ ...request, seed: 0 })
    assert.equal(zero.ok, 1)
    const changed = generate({ ...request, seed: 1 })
    assert.equal(changed.ok, 1)
    assert.notDeepEqual(zero.layout.cells, changed.layout.cells)
    assert.equal(generate({ ...request, seed: 4294967295 }).ok, 1)
    assert.equal(generate({ ...request, workLimit: 1 }).ok, 0)
    assert.deepEqual(generate({ ...request, seed: 0 }), zero)
    edit(request)
    const edited = generate(request)
    assert.equal(edited.ok, 1)
    assert.notDeepEqual(edited.layout.cells, preset.layout.cells)
  })
}
