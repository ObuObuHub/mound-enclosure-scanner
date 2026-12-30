// The scanner in the browser. Python runs here (Pyodide) with the files of this folder; ONNX Runtime answers for the networks, on the
// graphics card where the browser lets it, and circles.wasm counts the votes for circles of ditch.
const PYTHON = 'https://cdn.jsdelivr.net/pyodide/v314.0.8/full/', NETWORKS = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.1/dist/', HOME = new URL('..', import.meta.url).href;
const FILES = '__init__ app enclosures export measure mounds own pictures record relief scan shaded steps tiles'.split(' ').map(n => n + '.py').concat('communes.npz', 'resolution.geojson', 'names.json', 'strips.json', 'west.json', 'index.html', 'leaflet.js', 'leaflet.css', 'words.js', 'detail.js', 'country.js', 'years.js', 'ground.js');
const ENGINE = ['engine.py', 'mounds.json', 'enclosures.json', 'heights.json'];
const wait = ms => new Promise(go => setTimeout(go, ms));
const tell = (what, more) => postMessage({tell: what, ...more});

// ── what is fetched ──
// the files at these addresses, `most` at a time; nothing for one that does not exist
async function files(addresses, most, report) {
  const out = new Array(addresses.length);
  let next = 0, done = 0;
  await Promise.all(Array.from({length: Math.min(most, addresses.length)}, async () => {
    while (next < addresses.length) {
      const i = next++;
      for (let go = 0; ; go++) {
        try {
          const r = await fetch(addresses[i]);
          if (r.ok) out[i] = new Uint8Array(await r.arrayBuffer());
          else if (r.status !== 404) throw new Error(r.status);
          break;
        } catch (e) { if (go === 4) { next = addresses.length; throw new Error(`${addresses[i]}: ${e.message}`); } await wait(500 * 2 ** go); }
      }
      if (report) report(++done / addresses.length);
    }
  }));
  return out;
}
const bytes = async (...names) => { const got = await files(names.map(n => HOME + n), 8); names.forEach((n, i) => { if (!got[i]) throw new Error(n + ' is missing'); }); return got; };
// the register answers other sites only by running a script; the page does that where the script can reach nothing (see index.html)
const asked = new Map();
const register = address => new Promise((yes, no) => { const id = asked.size + 1; asked.set(id, {yes, no}); tell('register', {id, address}); });

// ── what is kept ──
// The scans stay in this browser (IndexedDB), file by file; Python finds them in its own folder. At first it is given only what the list
// of earlier scans needs, the rest of a scan when it is asked for.
const SCANS = '/scans/', NOTES = /(scan|name|own|paces)\.json$/, here = new Set();
const store = new Promise((yes, no) => {
  const r = indexedDB.open('enclosure-scanner', 1); r.onupgradeneeded = () => r.result.createObjectStore('files'); r.onerror = () => no(r.error);
  r.onsuccess = () => { r.result.transaction('files').objectStore('files').count().onsuccess = () => yes(r.result); };
  setTimeout(() => no(new Error('no answer')), 5000);                          // Safari holds it back while a page that was left is still at work on what it wrote
});
store.catch(() => {});
const kept = async (ask, mode = 'readonly') => { const t = (await store).transaction('files', mode), r = ask(t.objectStore('files')); return new Promise((yes, no) => { t.oncomplete = () => yes(r.result); t.onabort = () => no(t.error || r.error); }); };
const lost = e => console.warn('this browser does not keep the scans:', e), folder = (id, ending = '_') => IDBKeyRange.bound(id + ending, id + ending + '\uffff');       // '_model…': of the scanner for enclosures only
async function restore(keys) {
  await Promise.all(keys.map(async key => {
    const f = await kept(s => s.get(key)), path = SCANS + key;
    python.FS.mkdirTree(path.slice(0, path.lastIndexOf('/'))); python.FS.writeFile(path, f.data); python.FS.utime(path, f.when, f.when);
  }));
}
const writing = new Set(), written = async () => { await Promise.race([Promise.all(writing), wait(5000)]); writing.clear(); };
const keep = (path, data) => { const w = kept(s => s.put({data, when: Date.now()}, path.slice(SCANS.length)), 'readwrite').catch(lost).then(() => writing.delete(w)); writing.add(w); };
async function recall(id) { if (here.has(id)) return; here.add(id); try { await restore((await kept(s => s.getAllKeys(folder(id, '_scan')))).filter(k => !NOTES.test(k))); } catch (e) { lost(e); } }
const forget = id => kept(s => s.delete(folder(id)), 'readwrite').catch(lost);

// ── the networks ──
const PIECE = {phone: 2000, tablet: 3000}[self.name] || 5000;                    // m: the ground is scanned in parts of at most this size
let card = false, helper, spare = [];                                         // the numbers go through the same memory every time
const loaded = {}, light = new Set(['raised', 'ditch', 'shape']);                        // the light ones are not worth a trip to the graphics card
const model = name => loaded[name] = loaded[name] || bytes(`browser/${name}.onnx`);
const library = () => NETWORKS + (self.name === 'phone' ? 'ort.wasm.min.mjs' : 'ort.webgpu.min.mjs');
function started() {
  const worker = new Worker(new URL('networks.js', import.meta.url), {type: 'module'}), open = new Map(), given = new Set();
  const fail = e => { for (const w of open.values()) w.no(new Error(e.message || 'the networks stopped')); open.clear(); if (helper && helper.worker === worker) helper = null; worker.terminate(); };
  worker.onmessage = ({data}) => { const w = open.get(data.id); open.delete(data.id); w.yes(data); };
  worker.onerror = e => { e.preventDefault(); fail(e); };
  return {worker, open, given};
}
// gives all the memory of the graphics card back
function rest() { if (!helper) return; helper.worker.postMessage({rest: true}); for (const key of [...helper.given]) if (key.endsWith('webgpu')) helper.given.delete(key); }
let turn = 0;
async function network(name, numbers, dims) {
  const view = numbers.getBuffer('f32'), count = view.shape.reduce((a, b) => a * b, 1), old = spare.pop();
  let room = old && old.length >= count ? old : new Float32Array(count);
  room.set(view.data.subarray(view.offset, view.offset + count)); view.release();
  const run = async where => {
    const [b] = await model(name), h = helper = helper || started(), key = name + where, id = ++turn;
    const got = await new Promise((yes, no) => { h.open.set(id, {yes, no}); h.worker.postMessage({id, key, where, model: h.given.has(key) ? null : b, data: room, count, dims, library: library(), folder: NETWORKS}, [room.buffer]); h.given.add(key); });
    room = got.room;
    if (got.error) throw new Error(got.error);
    return {data: got.data, dims: got.dims};
  };
  try {
    if (!card || light.has(name)) return await run('wasm');
    try { return await run('webgpu'); }
    catch (e) {
      if (!room.length) throw e;                                              // the worker itself ended, and the numbers with it
      console.warn('the graphics card gave up; going on without it', e); card = false; rest(); return await run('wasm');
    }
  } finally { spare = room.length ? [room] : []; }
}

// ── the search for circles ──
let voting;
const RADII = Array.from({length: 23}, (_, k) => 30 * 1.1 ** k), WIDTHS = [4, 8, 16], WAYS = 24, APART = 4;
const even = v => { const r = Math.round(v); return Math.abs(v - Math.trunc(v)) === .5 ? 2 * Math.round(v / 2) : r; };
async function circles(z, h, w, report) {
  rest();                                                               // the large networks are done with this part
  const c = await (voting = voting || bytes('browser/circles.wasm').then(async ([b]) => (await WebAssembly.instantiate(b, {})).instance.exports)), reach = Math.trunc(RADII[22] * 1.07 / 2 + 2.3 * 16 / 2) + 2;
  const up = v => Math.ceil(v / APART), high = up(h - 2), wide = up(w - 2), rows = Math.floor((h + 2 * reach) / APART) + 1, cols = Math.floor((w + 2 * reach) / APART) + 1, plane = rows * cols;
  let end = c.__heap_base.value + 15 & ~15;
  const room = n => { const at = end; end = at + 4 * n + 15 & ~15; return at; };
  const pz = room(h * w), kernels = room(3 * 57), planes = room(48 * plane), work = room(6 * h * w + 4 * (w + 60)), turn = room(3), table = room(2 * 23 * 10), along = room(16 * plane), votes = room(23 * high * wide);
  c.memory.grow(Math.ceil(Math.max(0, end - c.memory.buffer.byteLength) / 65536));
  const floats = (at, n) => new Float32Array(c.memory.buffer, at, n), best = new Float32Array(23 * high * wide).fill(-Infinity);
  floats(pz, h * w).set(z);
  for (const [i, width] of WIDTHS.entries()) {
    const s = width / 2, half = Math.ceil(3.5 * s), x = Array.from({length: 2 * half + 1}, (_, k) => k - half), bell = x.map(v => Math.exp(-v * v / 2 / s / s)), sum = bell.reduce((a, b) => a + b), g = bell.map(v => v / sum);
    const twice = x.map((v, k) => (v * v / s ** 4 - 1 / s / s) * g[k]), lift = twice.reduce((a, b) => a + b);       // level ground has no curvature, however high it lies
    floats(kernels, 3 * x.length).set([...g, ...x.map((v, k) => -v / s / s * g[k]), ...twice.map((v, k) => v - lift * g[k])]);
    c.curvature(pz, h, w, kernels, half, s * s, Math.trunc(Math.trunc(Math.min(121, 32 * s + 1)) / 2) * 2 + 1, reach, rows, cols, planes, work);
    const radii = RADII.map((r, j) => [r, j]).filter(([r]) => width <= r / 5), total = floats(votes, radii.length * high * wide).fill(0);
    for (let n = 0; n < WAYS / 2; n++) {
      report((WIDTHS.slice(0, i).reduce((a, b) => a + b, 0) + width * (.3 + 1.4 * n / WAYS)) / 28);
      const u = n * 2 * Math.PI / WAYS, places = [];
      floats(turn, 3).set([Math.cos(u) ** 2, -2 * Math.cos(u) * Math.sin(u), Math.sin(u) ** 2]);
      for (const m of [n, n + WAYS / 2]) for (const [r] of radii) {
        const a = m * 2 * Math.PI / WAYS;
        for (const d of [r * .93, r, r * 1.07, Math.max(0, r - 2.3 * width), r + 2.3 * width]) {
          const y = reach + 2 - even(d * Math.sin(a) / 2), v = reach + 2 + even(d * Math.cos(a) / 2);
          places.push((y & 3) * 4 + (v & 3), (y >> 2) * cols + (v >> 2));
        }
      }
      new Int32Array(c.memory.buffer, table, places.length).set(places);
      c.votes(planes, rows, cols, high, wide, turn, table, radii.length, along, votes);
    }
    radii.forEach(([, j], k) => { for (let a = k * high * wide, b = j * high * wide, n = 0; n < high * wide; n++, a++, b++) { const v = total[a] / WAYS; if (v > best[b]) best[b] = v; } });
  }
  return {data: best, dims: [23, high, wide]};
}

// ── Python ──
let python, engine;
// a terrain model of the user's own is read from their disk as needed; the library that knows its format is fetched only then
async function open(brought) {
  await python.loadPackage('rasterio');
  python.FS.mkdirTree('/brought'); try { python.FS.unmount('/brought'); } catch (e) { /* nothing was open */ }
  python.FS.mount(python.FS.filesystems.WORKERFS, {files: brought}, '/brought');
}
async function begin() {
  const steps = 5; let done = 0;
  const step = async work => { const r = await work; tell('loading', {share: ++done / steps}); return r; };
  const [py, , parts, code] = await Promise.all([
    step(import(PYTHON + 'pyodide.mjs').then(m => m.loadPyodide({indexURL: PYTHON, packages: ['numpy', 'pillow', 'pyproj']}))), step(fetch(library()).then(r => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); })), step(bytes(...FILES)), step(bytes(...ENGINE.map(n => 'browser/' + n)))]);
  python = py;
  card = self.name !== 'phone' && !!(navigator.gpu && await navigator.gpu.requestAdapter().catch(() => null));
  const fs = python.FS;
  fs.mkdirTree('/home/scanner'); parts.forEach((b, i) => fs.writeFile('/home/scanner/' + FILES[i], b)); ENGINE.forEach((n, i) => fs.writeFile('/home/' + n, code[i])); fs.mkdirTree(SCANS);
  try { await restore((await kept(s => s.getAllKeys())).filter(k => NOTES.test(k))); } catch (e) { lost(e); }
  python.runPython('import sys; sys.path.insert(0, "/home")');
  engine = python.pyimport('engine').begin({network, circles, rest, files, register, keep, writing, written, recall, forget, open, piece: PIECE, cutting: share => tell('cutting', {share})});
  await step();
  tell('ready');
}
const ahead = kinds => { if (kinds.includes('enclosures')) ['search', 'judge', 'look'].forEach(name => model(name).catch(() => {})); };       // fetched while the terrain is read
const beginning = new Promise((yes, no) => { begin().catch(e => { console.error(e); if (!engine) tell('broken', {error: String(e.message || e).slice(0, 300)}); no(e); }); (async () => { while (!engine) await wait(50); yes(); })(); });
beginning.catch(() => {});
onmessage = async ({data}) => {
  if (data.told) { const w = asked.get(data.id); return data.error ? w.no(new Error(data.error)) : w.yes(data.text); }
  if (data.name === 'start') ahead(data.args.kinds);
  try { await beginning; postMessage({id: data.id, answer: JSON.parse(await engine.call(data.name, JSON.stringify(data.args), data.files))}); }
  catch (e) { console.error(e); postMessage({id: data.id, answer: {error: String(e.message || e).slice(0, 300)}}); }
};
