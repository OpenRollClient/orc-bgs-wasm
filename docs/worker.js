import { serveBgsWorker } from './bgs/worker.js'
serveBgsWorker(self, new URL('./bgs/kernel.wasm', import.meta.url))
