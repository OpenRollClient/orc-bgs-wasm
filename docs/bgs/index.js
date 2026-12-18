import { EBgsCellKind, EBgsDenial, EBgsProfile, EBgsRealmSiteKind, EBgsVillageBuilding } from './types.js';
export * from './types.js';
export const BGS_ABI_VERSION = 1;
export const BGS_SOLVER_VERSION = 1;
const MAX_REQUEST_BYTES = 128 * 1024;
const MAX_OUTPUT_BYTES = 512 * 1024;
const MAX_BOARD_AREA = 200 * 200;
function hasKernel(value) {
    return (value['memory'] instanceof WebAssembly.Memory &&
        typeof value['bgs_abi_version'] === 'function' &&
        typeof value['bgs_prepare'] === 'function' &&
        typeof value['bgs_generate'] === 'function' &&
        typeof value['bgs_result_len'] === 'function' &&
        typeof value['bgs_release_result'] === 'function');
}
function record(value) {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function natural(value) {
    return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}
function cell(value) {
    return record(value) && natural(value['a']) && natural(value['b']);
}
function room(value) {
    return record(value) && natural(value['id']) && natural(value['role']) && natural(value['width']) && natural(value['height']) && cell(value['position']);
}
function connection(value) {
    return record(value) && natural(value['id']) && natural(value['from']) && natural(value['to']) && Array.isArray(value['path']) && value['path'].every(cell);
}
function entrance(value) {
    return record(value) && natural(value['room']) && cell(value['cell']);
}
function diagnostic(value) {
    return record(value) && natural(value['code']) && value['code'] in EBgsDenial && natural(value['subject']) && typeof value['message'] === 'string';
}
function fail(code, message) {
    return { ok: 0, error: { code, subject: 0, message } };
}
function readCells(value, area, maxKind = EBgsCellKind.Blocked) {
    if (!Array.isArray(value) || value.length !== area || !value.every(kind => natural(kind) && kind <= maxKind))
        return undefined;
    return Uint8Array.from(value);
}
function readDwelling(value, width, height, ground) {
    if (!record(value))
        return undefined;
    const { upperFloors, stairs } = value;
    if (!Array.isArray(upperFloors) || upperFloors.length < 1 || upperFloors.length > 3 || !Array.isArray(stairs) || stairs.length !== upperFloors.length)
        return undefined;
    const floors = [];
    for (const floor of upperFloors) {
        if (!record(floor))
            return undefined;
        const { id, cells, rooms, connections } = floor;
        const tiles = readCells(cells, width * height);
        if (id !== floors.length + 1 || tiles === undefined || !Array.isArray(rooms) || !rooms.every(room) || !Array.isArray(connections) || !connections.every(connection))
            return undefined;
        floors.push({ id, cells: tiles, rooms, connections });
    }
    const links = [];
    const layers = [ground, ...floors.map(floor => floor.cells)];
    const landingKeys = new Set();
    for (const link of stairs) {
        if (!record(link))
            return undefined;
        const { id, lowerFloor, upperFloor, landing } = link;
        const ordinal = links.length;
        if (id !== ordinal + 1 || lowerFloor !== ordinal || upperFloor !== ordinal + 1 || !cell(landing) || landing.a >= width || landing.b >= height)
            return undefined;
        const key = landing.b * width + landing.a;
        if (landingKeys.has(key) || layers[lowerFloor]?.[key] !== EBgsCellKind.Passage || layers[upperFloor]?.[key] !== EBgsCellKind.Passage)
            return undefined;
        landingKeys.add(key);
        links.push({ id, lowerFloor, upperFloor, landing });
    }
    return { upperFloors: floors, stairs: links };
}
function readVillage(value, width, height, tiles) {
    if (!record(value))
        return undefined;
    const { terminals, plots } = value;
    const located = (position) => cell(position) && position.a < width && position.b < height;
    const tileAt = (position) => tiles[position.b * width + position.a];
    if (!Array.isArray(terminals) || !terminals.every(point => located(point) && tileAt(point) === EBgsCellKind.Road) || !Array.isArray(plots) || plots.length === 0 || plots.length > 12)
        return undefined;
    const buildings = [];
    for (const plot of plots) {
        if (!record(plot))
            return undefined;
        const { id, kind, footprint, approach, door, facing, interiorSeed } = plot;
        if (!natural(id) || id <= (buildings[buildings.length - 1]?.id ?? 0) || (kind !== EBgsVillageBuilding.House && kind !== EBgsVillageBuilding.Workshop) ||
            !record(footprint) || !located(approach) || !located(door) || !natural(facing) || facing > 3 || !natural(interiorSeed) || interiorSeed > 0xffffffff)
            return undefined;
        const { origin, width: cols, height: rows } = footprint;
        if (!located(origin) || !natural(cols) || !natural(rows) || cols < 3 || rows < 3 || origin.a + cols > width || origin.b + rows > height ||
            door.a < origin.a || door.a >= origin.a + cols || door.b < origin.b || door.b >= origin.b + rows ||
            Math.abs(door.a - approach.a) + Math.abs(door.b - approach.b) !== 1 || tileAt(approach) !== EBgsCellKind.Road || tileAt(door) !== EBgsCellKind.Door)
            return undefined;
        buildings.push({ id, kind, footprint: { origin, width: cols, height: rows }, door, approach, facing, interiorSeed });
    }
    return { terminals: terminals.filter(located), plots: buildings };
}
function readCity(value, width, height, tiles) {
    if (!record(value))
        return undefined;
    const { district, districtWidth, districtHeight, gate, streetRows, districts, seams, blocks } = value;
    if (!natural(district) || !natural(districtWidth) || !natural(districtHeight) || districtWidth < 20 || districtHeight < 20 ||
        !record(gate) || !Array.isArray(streetRows) || streetRows.length < 1 || streetRows.length > 3 ||
        !Array.isArray(districts) || districts.length < 2 || districts.length > 4 || district > districts.length ||
        !Array.isArray(seams) || seams.length !== (districts.length - 1) * streetRows.length ||
        !Array.isArray(blocks) || (district === 0 ? blocks.length !== 0 : blocks.length < 2 || blocks.length > 8))
        return undefined;
    if (district !== 0 && (width !== districtWidth || height !== districtHeight))
        return undefined;
    const localRoad = (position) => position.a < width && position.b < height && tiles[position.b * width + position.a] === EBgsCellKind.Road;
    const { overview, district: westGate } = gate;
    if (!cell(overview) || !cell(westGate) || westGate.a !== 0 || !streetRows.includes(westGate.b) ||
        (district === 0 && !localRoad(overview)) || (district === 1 && !localRoad(westGate)))
        return undefined;
    const rows = [];
    for (const row of streetRows) {
        if (!natural(row) || row < 4 || row >= districtHeight - 4 || (rows.length > 0 && row - (rows[rows.length - 1] ?? 0) < 4))
            return undefined;
        rows.push(row);
    }
    const wards = [];
    for (const item of districts) {
        if (!record(item))
            return undefined;
        const { id, kind, marker, arrival } = item;
        if (id !== wards.length + 1 || kind !== id || !cell(marker) || !cell(arrival) ||
            arrival.a >= districtWidth || arrival.b !== westGate.b ||
            (district === 0 && !localRoad(marker)) || (district === id && !localRoad(arrival)))
            return undefined;
        wards.push({ id, kind, marker, arrival });
    }
    const links = [];
    for (const item of seams) {
        if (!record(item))
            return undefined;
        const { id, west, east, westCell, eastCell } = item;
        const left = 1 + Math.floor(links.length / rows.length);
        const street = rows[links.length % rows.length];
        if (id !== links.length + 1 || west !== left || east !== left + 1 ||
            !cell(westCell) || !cell(eastCell) || westCell.a !== districtWidth - 1 || eastCell.a !== 0 ||
            westCell.b !== street || eastCell.b !== street ||
            (district === west && !localRoad(westCell)) || (district === east && !localRoad(eastCell)))
            return undefined;
        links.push({ id, west, east, westCell, eastCell });
    }
    const buildings = [];
    for (const item of blocks) {
        if (!record(item))
            return undefined;
        const { id, kind, footprint, frontage } = item;
        if (id !== buildings.length + 1 || kind !== (id === 1 ? district : 0) ||
            !record(footprint) || !cell(frontage) || !localRoad(frontage) || !rows.includes(frontage.b))
            return undefined;
        const { origin, width: cols, height: rowsCount } = footprint;
        if (!cell(origin) || cols !== 3 || rowsCount !== 3 || origin.a + cols > width || origin.b + rowsCount > height ||
            frontage.a !== origin.a + 1 || (frontage.b !== origin.b - 1 && frontage.b !== origin.b + rowsCount))
            return undefined;
        buildings.push({ id, kind, footprint: { origin, width: cols, height: rowsCount }, frontage });
    }
    return { district, districtWidth, districtHeight, gate: { overview, district: westGate }, streetRows: rows, districts: wards, seams: links, blocks: buildings };
}
function realmRegion(value) {
    return typeof value === 'number' && Number.isInteger(value) && Math.abs(value) <= 128;
}
function readRealm(value, width, height, tiles) {
    if (!record(value))
        return undefined;
    const { regionA, regionB, sites, routes } = value;
    if (!realmRegion(regionA) || !realmRegion(regionB) || !Array.isArray(sites) || sites.length < 3 || sites.length > 6 ||
        !Array.isArray(routes) || routes.length < sites.length - 1 || routes.length > sites.length)
        return undefined;
    const passable = (point) => {
        if (!cell(point) || point.a >= width || point.b >= height)
            return false;
        const terrain = tiles[point.b * width + point.a];
        return terrain === EBgsCellKind.Road || terrain === EBgsCellKind.Bridge;
    };
    const locations = [];
    const keys = new Set();
    for (const site of sites) {
        if (!record(site))
            return undefined;
        const { id, kind, cell: position, seed } = site;
        if (id !== locations.length + 1 || !natural(kind) || kind < EBgsRealmSiteKind.Village || kind > EBgsRealmSiteKind.Dwelling ||
            !passable(position) || !natural(seed) || seed > 0xffffffff)
            return undefined;
        const key = position.b * width + position.a;
        if (keys.has(key))
            return undefined;
        keys.add(key);
        locations.push({ id, kind, cell: position, seed });
    }
    const links = [];
    for (const route of routes) {
        if (!record(route))
            return undefined;
        const { id, from, to, path } = route;
        if (!natural(from) || !natural(to) || from < 1 || to <= from || to > locations.length ||
            id !== (from - 1) * 6 + to || id <= (links[links.length - 1]?.id ?? 0) ||
            !Array.isArray(path) || path.length < 2 || path.length > width * height || !path.every(passable))
            return undefined;
        const start = locations[from - 1]?.cell;
        const end = locations[to - 1]?.cell;
        const first = path[0];
        const last = path[path.length - 1];
        if (first?.a !== start?.a || first?.b !== start?.b || last?.a !== end?.a || last?.b !== end?.b)
            return undefined;
        if (path.some((point, index) => {
            const prior = path[index - 1];
            return prior !== undefined && Math.abs(point.a - prior.a) + Math.abs(point.b - prior.b) !== 1;
        }))
            return undefined;
        links.push({ id, from, to, path });
    }
    const connected = new Set([1]);
    for (let pass = 1; pass < locations.length; pass++) {
        for (const link of links) {
            if (connected.has(link.from) || connected.has(link.to)) {
                connected.add(link.from);
                connected.add(link.to);
            }
        }
    }
    if (connected.size !== locations.length)
        return undefined;
    return { regionA, regionB, sites: locations, routes: links };
}
function readResult(value) {
    if (!record(value))
        return fail(EBgsDenial.Unavailable, 'The generator returned an invalid result.');
    if (value['ok'] === 'error' && diagnostic(value['error']))
        return { ok: 0, error: value['error'] };
    const layout = value['layout'];
    if (value['ok'] !== 'layout' || !record(layout))
        return fail(EBgsDenial.Unavailable, 'The generator returned an invalid result.');
    const { width, height, profile, cells, rooms, connections, entrance: arrival, work } = layout;
    if (!natural(width) ||
        !natural(height) ||
        width * height > MAX_BOARD_AREA ||
        (profile !== EBgsProfile.Dungeon && profile !== EBgsProfile.Cave && profile !== EBgsProfile.Dwelling && profile !== EBgsProfile.Village && profile !== EBgsProfile.City && profile !== EBgsProfile.Realm) ||
        !Array.isArray(rooms) ||
        !rooms.every(room) ||
        !Array.isArray(connections) ||
        !connections.every(connection) ||
        !entrance(arrival) ||
        !natural(work))
        return fail(EBgsDenial.Unavailable, 'The generator returned an invalid layout.');
    const maxKind = profile === EBgsProfile.Realm
        ? EBgsCellKind.Woods
        : profile === EBgsProfile.Village || profile === EBgsProfile.City
            ? EBgsCellKind.Field
            : profile === EBgsProfile.Cave
                ? EBgsCellKind.Water
                : EBgsCellKind.Blocked;
    const tiles = readCells(cells, width * height, maxKind);
    if (tiles === undefined)
        return fail(EBgsDenial.Unavailable, 'The generator returned invalid terrain cells.');
    const dwelling = profile === EBgsProfile.Dwelling ? readDwelling(layout['dwelling'], width, height, tiles) : undefined;
    if (profile === EBgsProfile.Dwelling && dwelling === undefined)
        return fail(EBgsDenial.Unavailable, 'The generator returned invalid dwelling floors.');
    const village = profile === EBgsProfile.Village ? readVillage(layout['village'], width, height, tiles) : undefined;
    if (profile === EBgsProfile.Village && village === undefined)
        return fail(EBgsDenial.Unavailable, 'The generator returned invalid village roads or plots.');
    const city = profile === EBgsProfile.City ? readCity(layout['city'], width, height, tiles) : undefined;
    if (profile === EBgsProfile.City && city === undefined)
        return fail(EBgsDenial.Unavailable, 'The generator returned invalid city districts or streets.');
    const realm = profile === EBgsProfile.Realm ? readRealm(layout['realm'], width, height, tiles) : undefined;
    if (profile === EBgsProfile.Realm && realm === undefined)
        return fail(EBgsDenial.Unavailable, 'The generator returned invalid realm sites or routes.');
    return { ok: 1, layout: { width, height, profile, cells: tiles, rooms, connections, entrance: arrival, work, ...(dwelling === undefined ? {} : { dwelling }), ...(village === undefined ? {} : { village }), ...(city === undefined ? {} : { city }), ...(realm === undefined ? {} : { realm }) } };
}
export async function initializeBgs(bytes) {
    try {
        const { instance } = await WebAssembly.instantiate(bytes);
        const wasm = instance.exports;
        if (!hasKernel(wasm) || wasm.bgs_abi_version() !== BGS_ABI_VERSION)
            return fail(EBgsDenial.UnsupportedVersion, 'The generator artifact has an incompatible ABI.');
        const encoder = new TextEncoder();
        const decoder = new TextDecoder('utf-8', { fatal: true });
        return {
            ok: 1,
            kernel: {
                generate(request, timing) {
                    let input;
                    try {
                        input = encoder.encode(JSON.stringify(request));
                    }
                    catch {
                        return fail(EBgsDenial.InvalidRequest, 'The request cannot be serialized.');
                    }
                    if (input.byteLength > MAX_REQUEST_BYTES)
                        return fail(EBgsDenial.Capacity, 'The request exceeds the input limit.');
                    try {
                        const start = wasm.bgs_prepare(input.byteLength);
                        if (start <= 0 || start + input.byteLength > wasm.memory.buffer.byteLength)
                            return fail(EBgsDenial.Unavailable, 'The request buffer is unavailable.');
                        new Uint8Array(wasm.memory.buffer, start, input.byteLength).set(input);
                        const started = timing === undefined ? 0 : performance.now();
                        const offset = wasm.bgs_generate();
                        const elapsed = timing === undefined ? 0 : performance.now() - started;
                        const length = wasm.bgs_result_len();
                        if (timing !== undefined) {
                            timing.wasmMs = elapsed;
                            timing.linearMemoryBytes = wasm.memory.buffer.byteLength;
                            timing.outputBytes = length;
                        }
                        try {
                            if (offset <= 0 || length <= 0 || length > MAX_OUTPUT_BYTES || offset + length > wasm.memory.buffer.byteLength) {
                                return fail(EBgsDenial.Unavailable, 'The result buffer is unavailable.');
                            }
                            const result = JSON.parse(decoder.decode(new Uint8Array(wasm.memory.buffer, offset, length)));
                            return readResult(result);
                        }
                        finally {
                            wasm.bgs_release_result();
                        }
                    }
                    catch {
                        return fail(EBgsDenial.Unavailable, 'The generator failed to return a result.');
                    }
                },
            },
        };
    }
    catch {
        return fail(EBgsDenial.Unavailable, 'The generator artifact could not load.');
    }
}
