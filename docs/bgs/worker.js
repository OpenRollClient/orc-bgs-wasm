import { initializeBgs } from './index.js';
import { EBgsDenial } from './types.js';
function denial(code, message) {
    return { ok: 0, error: { code, subject: 0, message } };
}
export function serveBgsWorker(scope, artifact) {
    let ready;
    async function load() {
        try {
            const response = await fetch(artifact);
            if (!response.ok)
                return denial(EBgsDenial.Unavailable, 'The Battlegrounds artifact is unavailable.');
            return await initializeBgs(await response.arrayBuffer());
        }
        catch {
            return denial(EBgsDenial.Unavailable, 'The Battlegrounds artifact could not load.');
        }
    }
    scope.addEventListener('message', ({ data }) => {
        const cold = ready === undefined;
        const started = data.measure ? performance.now() : 0;
        ready ?? (ready = load());
        void ready.then(loaded => {
            const loadedAt = data.measure ? performance.now() : 0;
            const kernel = data.measure ? { wasmMs: 0, linearMemoryBytes: 0, outputBytes: 0 } : undefined;
            const result = loaded.ok === 1 ? loaded.kernel.generate(data.request, kernel) : loaded;
            const transfer = result.ok === 1 ? [result.layout.cells.buffer, ...(result.layout.dwelling?.upperFloors.map(floor => floor.cells.buffer) ?? [])] : [];
            const timing = kernel === undefined ? undefined : { ...kernel, cold, loadMs: cold ? loadedAt - started : 0, workerMs: performance.now() - started };
            scope.postMessage({ id: data.id, result, ...(timing === undefined ? {} : { timing }) }, transfer);
        });
    });
}
export class BgsWorkerClient {
    constructor(_create, _observe) {
        this._create = _create;
        this._observe = _observe;
        this._sequence = 0;
    }
    generate(request, signal) {
        if (signal?.aborted)
            return Promise.resolve(this._cancelled());
        if (this._pending !== undefined)
            this.cancel();
        try {
            const startedAt = this._observe === undefined ? 0 : performance.now();
            const worker = this._worker ?? this._open();
            const id = ++this._sequence;
            return new Promise(resolve => {
                const abort = () => this.cancel();
                const detach = () => signal?.removeEventListener('abort', abort);
                this._pending = { id, startedAt, resolve, detach };
                signal?.addEventListener('abort', abort, { once: true });
                try {
                    worker.postMessage({ id, request, ...(this._observe === undefined ? {} : { measure: true }) });
                }
                catch {
                    this._close(denial(EBgsDenial.Unavailable, 'The request could not reach the generation worker.'));
                }
            });
        }
        catch {
            return Promise.resolve(denial(EBgsDenial.Unavailable, 'The Battlegrounds worker could not start.'));
        }
    }
    cancel() {
        this._close(this._cancelled());
    }
    dispose() {
        this.cancel();
    }
    _cancelled() {
        return denial(EBgsDenial.Cancelled, 'Generation was cancelled.');
    }
    _open() {
        const worker = this._create();
        worker.addEventListener('message', (event) => {
            const pending = this._pending;
            if (this._worker !== worker || event.data.id !== pending?.id)
                return;
            const timing = event.data.timing;
            this._finish(event.data.result);
            if (this._observe !== undefined && timing !== undefined) {
                const receivedAtMs = performance.now();
                this._observe({ ...timing, receivedAtMs, roundTripMs: receivedAtMs - pending.startedAt });
            }
        });
        const fail = () => {
            if (this._worker === worker)
                this._close(denial(EBgsDenial.Unavailable, 'The generation worker stopped.'));
        };
        worker.addEventListener('error', fail);
        worker.addEventListener('messageerror', fail);
        this._worker = worker;
        return worker;
    }
    _finish(result) {
        const pending = this._pending;
        this._pending = undefined;
        pending?.detach();
        pending?.resolve(result);
    }
    _close(result) {
        this._worker?.terminate();
        this._worker = undefined;
        this._finish(result);
    }
}
