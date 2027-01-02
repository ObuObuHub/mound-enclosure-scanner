/* The ground of a place, worked out beside the page (a worker). Rows run from north to south.

   Heights. LAKI III (ANCPI, airborne LiDAR): means of 2 m. LAKI II (ANCPI, airborne LiDAR): points of 0.83 m, from Mapterhorn. Elsewhere no heights
   can be read, and the relief is worked back from the shaded pictures of RO-LiDAR GeoQuickView (A. Hegyi, arXiv:2606.08876): it is approximate.
   Detail. The same survey, shaded at 0.86 m in those pictures, gives back what the means of 2 m have lost; each mean stays as it was measured.
   Wide ground, beyond 2 km, comes in coarser cells: means of LAKI III; where it has nothing, LAKI II, and outside both the public model of 30 m.
   Landform and local relief. The landform is a plane fitted around every point to the ground within 60 m (less on broken land, down to 20 m), where what
   stands out of it counts less (Tukey's weights); the local relief is what is left. A plain mean would draw a false ditch around every mound. */
if (typeof stereo === 'undefined') importScripts('stereo.js');
const FOUND = new URLSearchParams(self.location.search);       // where the files of this page lie, if not beside this one; a page that was saved holds them itself (TOLD)
const SQ = Math.SQRT1_2, WORLD = stereo.HALF, STEP = 2, AROUND = 100;             // STEP: m, the cells of the heights; AROUND: m of ground read around the block
const ANCPI = 'wCvLzGFkz06gCfBg', LAKI2 = 'Q2Kmg0bQDn3rySgn', pictured = (owner, name, z, y, x) => `https://tiles.arcgis.com/tiles/${owner}/arcgis/rest/services/${name}/MapServer/tile/${z}/${y}/${x}`;

// ── files of other servers ──
const queue = most => { const line = []; let out = 0; return async job => { if (out < most) out++; else await new Promise(go => line.push(go)); try { return await job(); } finally { line.length ? line.shift()() : out--; } }; };
const lines = {ours: queue(8), heights: queue(8), pictures: queue(6)}, kept = new Map();
async function file(address, line) {                          // null where the server has nothing
  for (let again = 0; ; again++) try {
    return await lines[line](async () => { const r = await fetch(address, {signal: AbortSignal.timeout(30000)}); if (r.ok) return r.blob(); if (r.body) r.body.cancel(); if (r.status === 404 || r.status === 400 || r.status === 422) return null; throw new Error(`${new URL(address).host} ${r.status}`); });
  } catch (e) { if (again === 2) throw e; await new Promise(go => setTimeout(go, 400 * 3 ** again)); }
}
// what was read and worked out of a file is kept; one that did not come is asked for again
function once(key, make, most = 160) {
  const it = kept.get(key) || make(); it.catch(() => kept.delete(key));
  kept.delete(key); kept.set(key, it); if (kept.size > most) kept.delete(kept.keys().next().value);
  return it;
}
async function pixels(blob) {
  const image = await createImageBitmap(blob, {colorSpaceConversion: 'none', premultiplyAlpha: 'none'}), {width: w, height: h} = image, pen = new OffscreenCanvas(w, h).getContext('2d', {willReadFrequently: true});
  pen.globalCompositeOperation = 'copy'; pen.drawImage(image, 0, 0); image.close();
  return {w, h, d: pen.getImageData(0, 0, w, h).data};
}
// heights come packed as colours, and some browsers alter what is read back from a picture (Safari in a private window does)
const honest = (() => { const pen = new OffscreenCanvas(32, 32).getContext('2d', {willReadFrequently: true}), a = pen.createImageData(32, 32); for (let k = 0; k < a.data.length; k++) a.data[k] = k % 4 === 3 ? 255 : k * 73 % 251; pen.putImageData(a, 0, 0); return pen.getImageData(0, 0, 32, 32).data.every((v, k) => v === a.data[k]); })();
const json = name => once(name, async () => typeof TOLD === 'undefined' ? (await fetch(FOUND.get(name) || name)).json() : TOLD[name], 1e9);

// ── on grids of n x n cells ──
// mean over 2r + 1 cells each way, of those that are there
function mean(a, n, r) {
  const t = new Float32Array(n * n), out = new Float32Array(n * n), sum = new Float64Array(n);
  for (let i = 0; i < n; i++) { const o = i * n; let s = 0; for (let j = 0; j < Math.min(r, n); j++) s += a[o + j]; for (let j = 0; j < n; j++) { if (j + r < n) s += a[o + j + r]; if (j > r) s -= a[o + j - r - 1]; t[o + j] = s / (Math.min(n, j + r + 1) - Math.max(0, j - r)); } }
  for (let i = 0; i < Math.min(r, n); i++) for (let j = 0; j < n; j++) sum[j] += t[i * n + j];
  for (let i = 0; i < n; i++) {
    const o = i * n, add = (i + r) * n, cut = (i - r - 1) * n, m = Math.min(n, i + r + 1) - Math.max(0, i - r);
    if (i + r < n) for (let j = 0; j < n; j++) sum[j] += t[add + j];
    if (i > r) for (let j = 0; j < n; j++) sum[j] -= t[cut + j];
    for (let j = 0; j < n; j++) out[o + j] = sum[j] / m;
  }
  return out;
}
// twice as many cells each way, along a smooth curve through those there are
function finer(a, n) {
  const m = 2 * n, near = [-.0703125, .8671875, .2265625, -.0234375], line = new Float32Array(m * n), out = new Float32Array(m * m), at = i => i < 0 ? 0 : i >= n ? n - 1 : i;
  for (let j = 0; j < m; j++) { const c = j >> 1, s = j & 1 ? 1 : -1, [p, q, r, t] = [-1, 0, 1, 2].map(k => at(c + s * k)); for (let i = 0; i < n; i++) { const o = i * n; line[i * m + j] = near[0] * a[o + p] + near[1] * a[o + q] + near[2] * a[o + r] + near[3] * a[o + t]; } }
  for (let i = 0; i < m; i++) { const c = i >> 1, s = i & 1 ? 1 : -1, [p, q, r, t] = [-1, 0, 1, 2].map(k => at(c + s * k) * m), o = i * m; for (let j = 0; j < m; j++) out[o + j] = near[0] * line[p + j] + near[1] * line[q + j] + near[2] * line[r + j] + near[3] * line[t + j]; }
  return out;
}
const spread = (a, n, by) => { for (; by > 1; by /= 2, n *= 2) a = finer(a, n); return a; };
// means of `by` x `by` cells
function gathered(a, n, by) {
  const m = n / by, out = new Float32Array(m * m);
  for (let i = 0; i < n; i++) { const o = (i / by | 0) * m; for (let j = 0; j < n; j++) out[o + (j / by | 0)] += a[i * n + j]; }
  for (let k = 0; k < out.length; k++) out[k] /= by * by;
  return out;
}
const inner = (a, n, m) => { const k = n - 2 * m, out = new a.constructor(k * k); for (let i = 0; i < k; i++) out.set(a.subarray((i + m) * n + m, (i + m) * n + m + k), i * k); return out; };
// what was not measured is bridged from around it: means of ever larger squares, and back
function bridged(z, gap, n) {
  if (!gap.some(Boolean)) return z;
  const floors = [{n, v: z.map((v, k) => gap[k] ? 0 : v), w: Float32Array.from(gap, v => v ? 0 : 1)}];
  for (let f = floors[0]; f.n > 1; floors.push(f)) {
    const {n, v, w} = f, m = n + 1 >> 1, a = new Float32Array(m * m), b = new Float32Array(m * m);
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const k = i * n + j, o = (i >> 1) * m + (j >> 1); a[o] += v[k] * w[k]; b[o] += w[k]; }
    f = {n: m, v: a.map((s, k) => b[k] ? s / b[k] : 0), w: b.map(s => Math.min(1, s))};
  }
  for (let at = floors.length - 2; at >= 0; at--) {
    const f = floors[at], up = floors[at + 1], most = up.n - 1;
    for (let i = 0; i < f.n; i++) for (let j = 0; j < f.n; j++) {
      const k = i * f.n + j; if (f.w[k] >= 1) continue;
      const y = Math.max(0, Math.min(most, i / 2 - .25)), x = Math.max(0, Math.min(most, j / 2 - .25)), r = y | 0, c = x | 0, v = y - r, u = x - c, d = c < most ? 1 : 0, e = r < most ? up.n : 0, q = r * up.n + c;
      f.v[k] = f.w[k] * f.v[k] + (1 - f.w[k]) * ((up.v[q] * (1 - u) + up.v[q + d] * u) * (1 - v) + (up.v[q + e] * (1 - u) + up.v[q + e + d] * u) * v);
    }
  }
  return floors[0].v;
}
// how far around a point its landform is sought, in m: what stands out within 60 m is, on broken land, the land itself
function reach(z, n, cell) { const r = Math.round(30 / cell), m = mean(mean(z, n, r), n, r), off = Float32Array.from({length: 4096}, (_, i) => { const k = Math.floor((i + .5) * n * n / 4096); return Math.abs(z[k] - m[k]); }).sort()[3686], wide = 60 * Math.sqrt(1.5 / Math.max(off, .01)); return [60, 40, 30].find(w => wide > .85 * w) || 20; }
function landform(z, gap, n, cell, wide) {
  const r = Math.round(wide / cell / 2), known = Float32Array.from(gap, v => v ? 1e-4 : 1), N = n * n, B = a => mean(mean(a, n, r), n, r), side = Float32Array.from({length: n}, (_, j) => (j - (n - 1) / 2) * cell / 100), t = new Float32Array(N);
  let w = known, base = 0; for (let k = 0; k < N; k++) base += z[k] / N;
  const of = f => { const a = new Float32Array(N); for (let i = 0, k = 0; i < n; i++) for (let j = 0; j < n; j++, k++) a[k] = w[k] * f(side[j], side[i], z[k] - base); return B(a); };
  for (let go = 0; go < 6; go++) {
    const s = of(() => 1), sx = of(x => x), sy = of((x, y) => y), sz = of((x, y, z) => z), sxx = of(x => x * x), syy = of((x, y) => y * y), sxy = of((x, y) => x * y), sxz = of((x, y, z) => x * z), syz = of((x, y, z) => y * z), off = new Float32Array(N), next = new Float32Array(N);
    for (let i = 0, k = 0; i < n; i++) for (let j = 0; j < n; j++, k++) {
      const q = 1 / s[k], x = sx[k] * q, y = sy[k] * q, h = sz[k] * q, xx = sxx[k] * q - x * x, yy = syy[k] * q - y * y, xy = sxy[k] * q - x * y, xz = sxz[k] * q - x * h, yz = syz[k] * q - y * h, det = xx * yy - xy * xy + 1e-9;
      t[k] = h + (xz * yy - yz * xy) / det * (side[j] - x) + (yz * xx - xz * xy) / det * (side[i] - y); off[k] = Math.abs(z[k] - base - t[k]) * w[k];
    }
    if (go === 5) break;
    const usual = mean(off, n, 2 * r * 2), all = mean(w, n, 2 * r * 2);
    for (let k = 0; k < N; k++) { const e = (z[k] - base - t[k]) / (3 * Math.max(usual[k] / Math.max(all[k], 1e-6), .01)), v = 1 - e * e; next[k] = ((v > 0 ? v * v : 0) + 1e-4) * known[k]; }
    w = next;
  }
  for (let k = 0; k < N; k++) t[k] += base;
  return t;
}
// share of the sky seen from each cell, in 16 directions up to 30 m away (Zakšek et al. 2011), on what stands out of the landform, made five times steeper
function skyView(z, n, cell) {
  const far = [...new Set([2, 4, 6, 8, 12, 16, 22, 30].map(m => Math.max(1, Math.round(m / cell))))], m = far.length, out = new Float32Array(n * n).fill(1), to = new Int32Array(m), per = new Float32Array(m), di = new Int32Array(m), dj = new Int32Array(m);
  for (let a = 0; a < 16; a++) {
    far.forEach((r, k) => { di[k] = Math.round(r * Math.sin(a * Math.PI / 8)); dj[k] = Math.round(r * Math.cos(a * Math.PI / 8)); to[k] = di[k] * n + dj[k]; per[k] = 5 / cell / Math.hypot(di[k], dj[k]); });
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const p = i * n + j, h = z[p]; let t = 0;
      for (let k = 0; k < m; k++) { const y = i + di[k], x = j + dj[k]; if (y < 0 || x < 0 || y >= n || x >= n) break; const v = (z[p + to[k]] - h) * per[k]; if (v > t) t = v; }
      out[p] -= t / Math.sqrt(1 + t * t) / 16;
    }
  }
  return out;
}
// Smoothing that keeps edges (Lindsay, Francioni, Cockburn 2019): the direction that the ground faces is evened out among neighbours that face nearly
// the same way, then each height is brought to the planes of its neighbours. `turn`: degrees; `most`: m, how far a height may move.
function smoothed(z, n, cell, {reach, turn, times, most}) {
  const N = n * n, gx = new Float32Array(N), gy = new Float32Array(N), ax = new Float32Array(N), ay = new Float32Array(N), limit = Math.cos(turn * Math.PI / 180), at = v => v < 0 ? 0 : v >= n ? n - 1 : v;
  for (let i = 0; i < n; i++) { const u = at(i - 1) * n, o = i * n, d = at(i + 1) * n; for (let j = 0; j < n; j++) { const l = at(j - 1), r = at(j + 1); gx[o + j] = (z[u + r] + 2 * z[o + r] + z[d + r] - z[u + l] - 2 * z[o + l] - z[d + l]) / 8 / cell; gy[o + j] = (z[d + l] + 2 * z[d + j] + z[d + r] - z[u + l] - 2 * z[u + j] - z[u + r]) / 8 / cell; } }
  const long = gx.map((v, k) => 1 / Math.sqrt(1 + v * v + gy[k] * gy[k]));
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const k = i * n + j, x = gx[k], y = gy[k], l = long[k], i1 = Math.min(n - 1, i + reach), j0 = Math.max(0, j - reach), j1 = Math.min(n - 1, j + reach); let s = 0, a = 0, b = 0;
    for (let p = Math.max(0, i - reach); p <= i1; p++) for (let q = p * n + j0, e = p * n + j1; q <= e; q++) { const c = (1 + x * gx[q] + y * gy[q]) * l * long[q] - limit; if (c > 0) { const w = c * c; s += w; a += w * gx[q]; b += w * gy[q]; } }
    ax[k] = a / s; ay[k] = b / s;
  }
  const by = ax.map((v, k) => 1 / Math.sqrt(1 + v * v + ay[k] * ay[k])), near = [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]];
  let now = z;
  for (let go = 0; go < times; go++) {
    const next = new Float32Array(N);
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const k = i * n + j; let s = 0, t = 0;
      for (const [di, dj] of near) { const p = i + di, q = j + dj; if (p < 0 || q < 0 || p >= n || q >= n) continue; const o = p * n + q, c = (1 + ax[k] * ax[o] + ay[k] * ay[o]) * by[k] * by[o] - limit; if (c > 0) { const w = c * c; s += w; t += w * (now[o] - (ax[o] * dj + ay[o] * di) * cell); } }
      const v = s ? t / s : now[k]; next[k] = Math.max(z[k] - most, Math.min(z[k] + most, v));
    }
    now = next;
  }
  return now;
}

// ── a grid of Stereo 70, laid on a web map ──
// `box`: {west, north, n, cell}. Calls `each(k, c, r)` with the point of the web map, in its pixels, under the middle of every cell; exact on a net of 33 x 33 knots, linear between them.
function lay({west, north, n, cell}, zoom, side, each) {
  const K = 32, size = n * cell, one = 2 * WORLD / side / 2 ** zoom, cs = new Float64Array(33 * 33), rs = new Float64Array(33 * 33);
  for (let i = 0; i <= K; i++) for (let j = 0; j <= K; j++) { const [x, y] = stereo.web(west + size * j / K, north - size * i / K); cs[i * 33 + j] = (x + WORLD) / one; rs[i * 33 + j] = (WORLD - y) / one; }
  for (let i = 0; i < n; i++) { const y = (i + .5) / n * K, a = Math.min(K - 1, y | 0), v = y - a; for (let j = 0; j < n; j++) { const x = (j + .5) / n * K, b = Math.min(K - 1, x | 0), u = x - b, k = a * 33 + b, of = f => (f[k] * (1 - u) + f[k + 1] * u) * (1 - v) + (f[k + 33] * (1 - u) + f[k + 34] * u) * v; each(i * n + j, of(cs), of(rs)); } }
}
// the squares of a web map that hold the box, put together: `get(x, y)` gives one as numbers, or null where there is none
async function mosaic(box, zoom, side, get) {
  let c0 = 1e12, c1 = 0, r0 = 1e12, r1 = 0;
  const {west, north, n, cell} = box, one = 2 * WORLD / side / 2 ** zoom, size = n * cell;
  for (const [a, b] of [[0, 0], [0, 1], [1, 0], [1, 1], [.5, 0], [.5, 1]]) { const [x, y] = stereo.web(west + a * size, north - b * size), c = (x + WORLD) / one, r = (WORLD - y) / one; c0 = Math.min(c0, c); c1 = Math.max(c1, c); r0 = Math.min(r0, r); r1 = Math.max(r1, r); }
  const x0 = Math.floor((c0 - 3) / side), x1 = Math.floor((c1 + 3) / side), y0 = Math.floor((r0 - 3) / side), y1 = Math.floor((r1 + 3) / side), w = (x1 - x0 + 1) * side, h = (y1 - y0 + 1) * side, all = new Float32Array(w * h).fill(NaN), jobs = [];
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) jobs.push((async () => { const a = await get(x, y); if (a) for (let i = 0; i < side; i++) all.set(a.subarray(i * side, (i + 1) * side), ((y - y0) * side + i) * w + (x - x0) * side); return !!a; })());
  return {all, w, h, left: x0 * side, top: y0 * side, some: (await Promise.all(jobs)).some(Boolean)};
}
// between the four pixels around a point, or along a smooth curve through the sixteen
function between({all, w, left, top}, c, r) { const x = c - .5 - left, y = r - .5 - top, a = Math.floor(x), b = Math.floor(y), u = x - a, v = y - b, k = b * w + a; return (all[k] * (1 - u) + all[k + 1] * u) * (1 - v) + (all[k + w] * (1 - u) + all[k + w + 1] * u) * v; }
const four = t => [((2 - t) * t - 1) * t / 2, ((3 * t - 5) * t * t + 2) / 2, ((4 - 3 * t) * t + 1) * t / 2, (t - 1) * t * t / 2];
function curved(m, c, r) {
  const {all, w, left, top} = m, x = c - .5 - left, y = r - .5 - top, a = Math.floor(x), b = Math.floor(y), p = four(x - a), q = four(y - b); let t = 0;
  for (let i = 0; i < 4; i++) { const k = (b + i - 1) * w + a - 1; t += q[i] * (p[0] * all[k] + p[1] * all[k + 1] + p[2] * all[k + 2] + p[3] * all[k + 3]); }
  return t === t ? t : between(m, c, r);
}

// ── LAKI III ──
const within = (rows, n, e) => (rows[n] || []).some(([a, b]) => a <= e && e <= b);
async function kilometre(n, e, keep = true) {
  const {parts, step} = await json('heights.json'), part = parts.find(p => within(p.rows, n, e));
  if (!part) return null;
  const key = `${n}_${e}`, read = async () => {
    const blob = await file(`${part.address}${n}_${e}.tile`, 'ours'); if (!blob) return null;
    const from = new DataView(await blob.slice(0, 4).arrayBuffer()).getFloat32(0, true), {w, h, d} = await pixels(blob.slice(4, blob.size, 'image/webp')), z = new Float32Array(w * h), gap = new Uint8Array(w * h), down = new Int32Array(w);
    for (let i = 0, k = 0; i < h; i++) for (let j = 0, run = 0; j < w; j++, k++) { const q = d[4 * k] << 8 | d[4 * k + 1]; down[j] += q >> 1 ^ -(q & 1); run += down[j]; z[k] = from + run * step; gap[k] = d[4 * k + 2] ? 1 : 0; }
    return {z, gap};
  };
  return keep || kept.has(key) ? once(key, read) : read();
}
async function surveyed(box) {                                // in cells of 2 m; NaN where nothing was measured
  const {west, north, n} = box, z = new Float32Array(n * n).fill(NaN), size = n * STEP, jobs = [];
  for (let a = Math.floor((north - size) / 1e3); a <= Math.floor((north - 1) / 1e3); a++) for (let b = Math.floor(west / 1e3); b <= Math.floor((west + size - 1) / 1e3); b++) jobs.push(kilometre(a, b).then(t => {
    if (!t) return;
    const c0 = (b * 1e3 - west) / STEP, r0 = (north - (a + 1) * 1e3) / STEP;
    for (let i = Math.max(0, -r0); i < 500 && r0 + i < n; i++) for (let j = Math.max(0, -c0); j < 500 && c0 + j < n; j++) if (!t.gap[i * 500 + j]) z[(r0 + i) * n + c0 + j] = t.z[i * 500 + j];
  }));
  await Promise.all(jobs); return z;
}

// ── LAKI II ──
// Mapterhorn packs heights in steps of 3 cm at level 16: they are evened out within themselves. Only squares that lie wholly inside the survey are read.
const raised = (x, y) => once(`m${x}/${y}`, async () => {
  if (!within(await json('west.json'), y >> 1, x >> 1)) return null;
  const blob = await file(`https://tiles.mapterhorn.com/16/${x}/${y}.webp`, 'heights'); if (!blob) return null;
  const {w, d} = await pixels(blob), z = Float32Array.from({length: w * w}, (_, k) => d[4 * k] * 256 + d[4 * k + 1] + d[4 * k + 2] / 256 - 32768), t = mean(z, w, 1);
  return t.map((v, k) => Math.max(z[k] - 1 / 64, Math.min(z[k] + 1 / 64, v)));
}, 60);
// On its way from the survey's grid (1 m, UTM zone 34) to that of Stereo 70, every height of LAKI II went to the nearest point: it stands up to half a metre
// from its place, and where the nearest point changes, every 20 m, all slopes show a line. Both grids are known, so each height can go back; only what the
// two datums differ by is read from the ground. `aside`: m, by how much east and north the heights around each cell came from.
const UTM = (() => { const n = 1 / (2 * 298.257223563 - 1), A = 6378137 / (1 + n) * (1 + n * n / 4 + n ** 4 / 64), by = [n / 2 - 2 * n * n / 3 + 5 * n ** 3 / 16, 13 * n * n / 48 - 3 * n ** 3 / 5, 61 * n ** 3 / 240], e = 2 * Math.sqrt(n) / (1 + n); return (lon, lat) => { const s = Math.sin(lat * Math.PI / 180), l = (lon - 21) * Math.PI / 180, t = Math.sinh(Math.atanh(s) - e * Math.atanh(e * s)), x = Math.atan2(t, Math.cos(l)), y = Math.atanh(Math.sin(l) / Math.hypot(1, t)); let E = y, N = x; by.forEach((a, k) => { const q = 2 * (k + 1); E += a * Math.cos(q * x) * Math.sinh(q * y); N += a * Math.sin(q * x) * Math.cosh(q * y); }); return [5e5 + .9996 * A * E, .9996 * A * N]; }; })();
const even = (a, n, m) => m > 0 ? mean(a, n, m) : a, standing = (a, n, r) => { const b = mean(a, n, r).map((v, k) => a[k] - v), c = mean(b, n, r); return b.map((v, k) => v - c[k]); };      // standing: what stands out of its surroundings
function aside(z, {west, north, n, cell, blur = 1.5, place = (u, v) => [west + n * cell * u, north - n * cell * v]}) {
  const K = 32, off = [0, 1].map(() => new Float64Array(33 * 33)), N = n * n, r = Math.max(1, Math.round(2.5 / cell)), Q = 50;
  for (let i = 0; i <= K; i++) for (let j = 0; j <= K; j++) { const [e, m] = place(j / K, i / K), [u, v] = UTM(...stereo.wgs(e, m)); off[0][i * 33 + j] = u - e; off[1][i * 33 + j] = v - m; }
  const phase = off.map(f => { const o = new Float32Array(N), base = Math.floor(f[0]); for (let i = 0; i < n; i++) { const y = (i + .5) / n * K, a = Math.min(K - 1, y | 0), v = y - a; for (let j = 0; j < n; j++) { const x = (j + .5) / n * K, b = Math.min(K - 1, x | 0), u = x - b, k = a * 33 + b, p = (f[k] * (1 - u) + f[k + 1] * u) * (1 - v) + (f[k + 33] * (1 - u) + f[k + 34] * u) * v - base; o[i * n + j] = p - Math.floor(p); } } return o; });
  const soft = mean(mean(z, n, r), n, r), out = standing(z, n, r), at = v => v < 0 ? 0 : v >= n ? n - 1 : v, lean = [new Float32Array(N), new Float32Array(N)];
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const k = i * n + j; lean[0][k] = (soft[i * n + at(j + 1)] - soft[i * n + at(j - 1)]) / 2 / cell; lean[1][k] = (soft[at(i - 1) * n + j] - soft[at(i + 1) * n + j]) / 2 / cell; }
  // what such jumps look like across one period, seen through the same sieve
  const fine = 20, P = Math.round(20 / cell) * fine, wide = m => { const w = Math.max(0, Math.round(m / cell * fine / 2)); return a => w ? Float64Array.from({length: P}, (_, k) => { let t = 0; for (let q = -w; q <= w; q++) t += a[(k + q + 3 * P) % P]; return t / (2 * w + 1); }) : a; }, B = wide((2 * r + 1) * cell), S = wide(blur), less = a => { const b = B(a); return a.map((v, k) => v - b[k]); };
  const shape = S(S(Float64Array.from({length: P}, (_, k) => .5 - (k + .5) / P))), look = less(less(shape)), model = Float64Array.from({length: Q}, (_, b) => look[Math.floor((b + .5) / Q * P)]);
  return phase.map((f, q) => {                                 // how strong the lines are and where they begin differs between parts of the survey
    const num = new Float64Array(Q), den = new Float64Array(Q); for (let k = 0; k < N; k++) { const o = out[k], s = lean[q][k]; if (o > .5 || o < -.5) continue; const b = f[k] * Q | 0; num[b] += o * s; den[b] += s * s; }
    let best = {gain: 0, from: 0, size: 0}; for (let from = 0; from < Q; from++) { let a = 0, c = 0; for (let b = 0; b < Q; b++) { const t = model[(b - from + Q) % Q]; a += num[b] * t; c += den[b] * t * t; } if (a > 0 && a * a / c > best.gain) best = {gain: a * a / c, from: from / Q, size: Math.min(1, a / c)}; }
    return f.map(v => { const p = v - best.from; return best.size * shape[Math.floor((p - Math.floor(p)) * P) % P]; });
  });
}
async function flown(box) {
  const m = await mosaic(box, 16, 512, raised); if (!m.some) return null;
  const z = new Float32Array(box.n ** 2); lay(box, 16, 512, (k, c, r) => { z[k] = curved(m, c, r); });
  const {n, cell, west, north} = box, [de, dn] = aside(bridged(z.map(v => v === v ? v : 0), Uint8Array.from(z, v => v === v ? 0 : 1), n), box), mid = [west + n * cell / 2, north - n * cell / 2], one = 2 * WORLD / 512 / 2 ** 16, [a, b, c, d] = [stereo.web(mid[0] + 1, mid[1]), stereo.web(mid[0] - 1, mid[1]), stereo.web(mid[0], mid[1] + 1), stereo.web(mid[0], mid[1] - 1)], ce = (a[0] - b[0]) / 2 / one, re = (b[1] - a[1]) / 2 / one, cn = (c[0] - d[0]) / 2 / one, rn = (d[1] - c[1]) / 2 / one;
  lay(box, 16, 512, (k, c, r) => { z[k] = curved(m, c - de[k] * ce - dn[k] * cn, r - de[k] * re - dn[k] * rn); }); return z;
}

// ── wide ground ──  `made`: how many cells each source gave
async function broadly({west, north, n, cell}, gone, keep = false) {
  const by = cell / STEP, size = n * cell, sum = new Float64Array(n * n), count = new Uint16Array(n * n), held = new Uint8Array(n * n), made = {}, jobs = [];
  for (let a = Math.floor((north - size) / 1e3); a <= Math.floor((north - 1) / 1e3); a++) for (let b = Math.floor(west / 1e3); b <= Math.floor((west + size - 1) / 1e3); b++) jobs.push(kilometre(a, b, keep).then(t => {
    if (!t || gone()) return; const c0 = (b * 1e3 - west) / STEP, r0 = (north - (a + 1) * 1e3) / STEP, bare = new Uint8Array(400).fill(1), part = (i, j) => (i / 25 | 0) * 20 + (j / 25 | 0);
    for (let i = 0; i < 500; i++) for (let j = 0; j < 500; j++) if (!t.gap[i * 500 + j]) bare[part(i, j)] = 0;          // a square of 50 m without any height was not surveyed: another source gives it. A smaller gap stays one
    for (let i = Math.max(0, -r0); i < 500 && r0 + i < n * by; i++) for (let j = Math.max(0, -c0), o = ((r0 + i) / by | 0) * n; j < 500 && c0 + j < n * by; j++) { const k = o + ((c0 + j) / by | 0), q = i * 500 + j; if (!t.gap[q]) { sum[k] += t.z[q]; count[k]++; } else if (bare[part(i, j)]) continue; held[k] = 1; }
  }));
  await Promise.all(jobs); const z = Float32Array.from(sum, (v, k) => count[k] ? v / count[k] : NaN); made['LAKI III'] = count.reduce((t, c) => t + (c > 0), 0);
  const open = () => !gone() && z.some((v, k) => v !== v && !held[k]), take = (name, v) => {          // what another source gives is set level with the heights beside it
    const off = z.map((h, k) => h - v[k]), none = Uint8Array.from(off, d => d === d ? 0 : 1), up = none.includes(0) ? bridged(off, none, n) : null; made[name] = 0;
    for (let k = 0; k < z.length; k++) if (z[k] !== z[k] && !held[k] && v[k] === v[k]) { z[k] = v[k] + (up ? up[k] : 0); made[name]++; }
  };
  // Mapterhorn packs its heights in steps that double from level to level, 3 cm at level 16: they are evened out within themselves
  const level = (zoom, has) => async (x, y) => { if (gone() || !has(x, y)) return null; const blob = await file(`https://tiles.mapterhorn.com/${zoom}/${x}/${y}.webp`, 'heights'); if (!blob) return null; const {w, d} = await pixels(blob), half = 2 ** (19 - zoom) / 512, h = Float32Array.from({length: w * w}, (_, k) => d[4 * k] * 256 + d[4 * k + 1] + d[4 * k + 2] / 256 - 32768), t = mean(h, w, 1); return t.map((v, k) => Math.max(h[k] - half, Math.min(h[k] + half, v))); };
  const fill = async (name, zoom, has, soft) => {
    const k2 = cell > STEP ? 2 : 1, fine = {west, north, n: n * k2, cell: cell / k2}, m = await mosaic(fine, zoom, 512, level(zoom, has)); if (!m.some || gone()) return;
    let v = new Float32Array(fine.n ** 2); lay(fine, zoom, 512, (k, c, r) => { v[k] = between(m, c, r); }); if (k2 > 1) v = gathered(v, fine.n, k2); if (soft) { v = bridged(v.map(h => h === h ? h : 0), Uint8Array.from(v, h => h === h ? 0 : 1), n); v = mean(mean(v, n, soft), n, soft); }
    take(name, v);
  };
  const zoom = cell > 8 ? 13 : cell > STEP ? 14 : 15, every = 2 ** (15 - zoom), survey = await json('west.json'); let from = null;
  if (open()) await fill('LAKI II', zoom, (x, y) => { for (let i = 0; i < every; i++) for (let j = 0; j < every; j++) if (!within(survey, y * every + i, x * every + j)) return false; return true; });       // only squares that lie wholly inside the survey
  if (open()) { const got = await guessed({west, north, n, cell}); if (got) { take('RO-LiDAR', got.z); from = got.from; } }
  if (open()) await fill('GLO-30', 12, () => true, Math.max(1, Math.round(22 / cell)));
  return {z, made, from};
}

// ── the rest of the country: relief worked back from the pictures (as in the scanner, shaded.py) ──
const REACH = 400, BLOCK = 1024, SMOOTH = 120, LAYERS = [       // the finest first; level: the grey of level ground; gain: greys for a slope of 1 towards the light; west, south, east, north in degrees
  ['AR', LAKI2, 16, 146.3, 209, 20.67, 45.86, 22.77, 46.70], ['BH', LAKI2, 16, 146.3, 209, 21.37, 46.36, 22.83, 47.61], ['HD', LAKI2, 16, 146.3, 209, 22.32, 45.23, 23.60, 46.37], ['AB', LAKI2, 16, 146.3, 209, 22.66, 45.44, 23.82, 46.59],
  ['1m', ANCPI, 16, 162, 180, 20.27, 44.04, 29.10, 48.60], ['Ro2m', ANCPI, 16, 160, 300, 21.75, 43.41, 29.27, 47.80], ['Banat_3_5_H_tif', LAKI2, 16, 146.3, 209, 20.03, 44.29, 23.06, 46.42], ['Ro5m', ANCPI, 15, 160, 345, 19.63, 43.37, 30.37, 48.16]];
function turned(re, im, n, back) {                              // the Fourier transform of a grid, in place
  const bits = Math.log2(n), rev = Uint32Array.from({length: n}, (_, i) => { let r = 0; for (let b = 0; b < bits; b++) r |= (i >> b & 1) << bits - 1 - b; return r; }), cs = Float64Array.from({length: n / 2}, (_, i) => Math.cos(2 * Math.PI * i / n)), sn = Float64Array.from({length: n / 2}, (_, i) => (back ? 1 : -1) * Math.sin(2 * Math.PI * i / n)), a = new Float64Array(n), b = new Float64Array(n);
  const line = (from, by) => {
    for (let i = 0; i < n; i++) { a[i] = re[from + rev[i] * by]; b[i] = im[from + rev[i] * by]; }
    for (let size = 2; size <= n; size *= 2) { const half = size / 2, every = n / size; for (let s = 0; s < n; s += size) for (let j = 0, t = 0; j < half; j++, t += every) { const p = s + j, q = p + half, x = a[q] * cs[t] - b[q] * sn[t], y = a[q] * sn[t] + b[q] * cs[t]; a[q] = a[p] - x; b[q] = b[p] - y; a[p] += x; b[p] += y; } }
    const k = back ? 1 / n : 1; for (let i = 0; i < n; i++) { re[from + i * by] = a[i] * k; im[from + i * by] = b[i] * k; }
  };
  for (let i = 0; i < n; i++) line(i * n, 1);
  for (let j = 0; j < n; j++) line(j, n);
}
const sieves = new Map();                                       // by cell: the heights that a slope at one point stands for in the ground around it
function weighed(step) {
  if (sieves.has(step)) return sieves.get(step);
  const n = BLOCK, re = new Float64Array(n * n), im = new Float64Array(n * n), f = i => (i < n / 2 ? i : i - n) / n / step;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { if (i === n / 2 || j === n / 2) continue; const kx = f(j), ky = -f(i), k = Math.hypot(kx, ky), along = SQ * (ky - kx); im[i * n + j] = along * (1 - Math.exp(-2 * (Math.PI * SMOOTH * k) ** 2)) / (2 * Math.PI * (along * along + 1.5 * k ** 3 + 1e-11)); }
  turned(re, im, n, true);
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const fade = Math.max(0, Math.min(1, 2 * Math.hypot(f(j) * n * step * step, f(i) * n * step * step) / REACH - 1)); re[i * n + j] *= Math.cos(fade * Math.PI / 2) ** 2; im[i * n + j] = 0; }
  turned(re, im, n, false); sieves.set(step, {re, im}); return sieves.get(step);
}
async function guessed(box, told) {
  const {west, north, n, cell: step} = box, more = Math.ceil(REACH / step), m = n + 2 * more, wide = {west: west - more * step, north: north + more * step, n: m, cell: step}, farther = Math.floor(Math.log2(step / STEP)), lean = new Float32Array(m * m).fill(NaN), made = new Uint8Array(m * m);
  const [[w, s], [e, t]] = [stereo.wgs(wide.west, wide.north - m * step), stereo.wgs(wide.west + m * step, wide.north)];
  for (let at = 0; at < LAYERS.length; at++) {
    const [name, owner, finest, level, gain, lw, ls, le, ln] = LAYERS[at], zoom = finest - farther; if (lw > e || le < w || ls > t || ln < s || !lean.some(v => v !== v)) continue;
    const had = await listed(owner, name, zoom, wide);
    const grey = await mosaic(wide, zoom, 256, (x, y) => had(x, y) ? once([name, zoom, x, y].join(), async () => { const blob = await file(pictured(owner, name, zoom, y, x), 'pictures'); if (!blob) return null; const {d} = await pixels(blob); return Float32Array.from({length: 65536}, (_, k) => d[4 * k + 3] > 250 ? (d[4 * k] + d[4 * k + 1] + d[4 * k + 2]) / 3 : NaN); }) : null);
    if (!grey.some) continue;
    lay(wide, zoom, 256, (k, c, r) => { if (lean[k] === lean[k]) return; const v = between(grey, c, r); if (v === v) { lean[k] = Math.max(-.6, Math.min(.45, (v - level) / gain)); made[k] = at + 1; } });
  }
  const z = new Float32Array(n * n).fill(NaN), {re, im} = weighed(step), land = await broad(box), count = new Map(), by = BLOCK - 2 * more;
  for (let top = 0; top < n; top += by) for (let left = 0; left < n; left += by) {
    const a = new Float64Array(BLOCK * BLOCK), b = new Float64Array(BLOCK * BLOCK);
    for (let i = 0; i < Math.min(BLOCK, m - top); i++) for (let j = 0; j < Math.min(BLOCK, m - left); j++) a[i * BLOCK + j] = lean[(top + i) * m + left + j] || 0;
    turned(a, b, BLOCK, false);
    for (let k = 0; k < a.length; k++) { const x = a[k] * re[k] - b[k] * im[k]; b[k] = a[k] * im[k] + b[k] * re[k]; a[k] = x; }
    turned(a, b, BLOCK, true);
    for (let i = 0; i < Math.min(by, n - top); i++) for (let j = 0; j < Math.min(by, n - left); j++) { const k = (top + i) * n + left + j, o = (top + i + more) * m + left + j + more; if (made[o]) { z[k] = a[(i + more) * BLOCK + j + more] + land[k]; count.set(made[o], (count.get(made[o]) || 0) + 1); } }
  }
  const first = [...count].sort((a, b) => b[1] - a[1])[0];
  return first && {z, from: LAYERS[first[0] - 1][0]};
}
// which squares a web map has: it tells it in one answer for many, so that none is asked for in vain
async function listed(owner, name, zoom, {west, north, n, cell}) {
  const one = 2 * WORLD / 2 ** zoom, size = n * cell, ends = [[0, 0], [1, 0], [0, 1], [1, 1]].map(([a, b]) => stereo.web(west + a * size, north - b * size)), x = ends.map(p => (p[0] + WORLD) / one), y = ends.map(p => (WORLD - p[1]) / one);
  const x0 = Math.floor(Math.min(...x) - .02), y0 = Math.floor(Math.min(...y) - .02), w = Math.floor(Math.max(...x) + .02) - x0 + 1, h = Math.floor(Math.max(...y) + .02) - y0 + 1;
  return there(owner, name, zoom, x0, y0, w, h);
}
async function there(owner, name, zoom, x0, y0, w, h) {
  const d = await once(['list', name, x0, y0, w, h].join(), async () => { const blob = await file(pictured(owner, name, zoom, y0, x0).replace('/tile/', '/tilemap/') + `/${w}/${h}?f=json`, 'pictures'); return blob ? JSON.parse(await blob.text()) : {error: {code: 422}}; });
  if (d.error && d.error.code === 422) return () => false;
  if (!d.data) return () => true;
  const {left, top, width, height} = d.location; return (x, y) => x < left || y < top || x >= left + width || y >= top + height || !!d.data[(y - top) * width + x - left];
}
// the broad shape of the land, from a public elevation model with cells of 30 m (AWS Terrain Tiles), without its small forms
async function broad({west, north, n, cell: step}) {
  const cell = 20, far = Math.ceil(3 * SMOOTH / cell) * cell * 2, m = Math.ceil((n * step + 2 * far) / cell), box = {west: west - far, north: north + far, n: m, cell};
  const map = await mosaic(box, 13, 256, (x, y) => once(`land${x}/${y}`, async () => { const blob = await file(`https://s3.amazonaws.com/elevation-tiles-prod/terrarium/13/${x}/${y}.png`, 'heights'); if (!blob) return null; const {d} = await pixels(blob); return Float32Array.from({length: 65536}, (_, k) => d[4 * k] * 256 + d[4 * k + 1] + d[4 * k + 2] / 256 - 32768); }));
  let z = new Float32Array(m * m); lay(box, 13, 256, (k, c, r) => { z[k] = between(map, c, r); });
  z = bridged(z.map(v => v === v ? v : 0), Uint8Array.from(z, v => v === v ? 0 : 1), m);
  const r = 3 * SMOOTH / cell, bell = Float64Array.from({length: 2 * r + 1}, (_, k) => Math.exp(-.5 * ((k - r) * cell / SMOOTH) ** 2)), all = bell.reduce((a, b) => a + b), at = v => v < 0 ? 0 : v >= m ? m - 1 : v;
  for (const [a, b] of [[1, m], [m, 1]]) { const o = new Float32Array(m * m); for (let i = 0; i < m; i++) for (let j = 0; j < m; j++) { let t = 0; for (let k = -r; k <= r; k++) t += bell[k + r] * z[i * b + at(j + k) * a]; o[i * b + j * a] = t / all; } z = o; }
  const out = new Float32Array(n * n), to = k => ((k + .5) * step + far) / cell - .5;
  for (let i = 0; i < n; i++) { const y = to(i), a = y | 0, v = y - a; for (let j = 0; j < n; j++) { const x = to(j), b = x | 0, u = x - b, k = a * m + b; out[i * n + j] = (z[k] * (1 - u) + z[k + 1] * u) * (1 - v) + (z[k + m] * (1 - u) + z[k + m + 1] * u) * v; } }
  return out;
}

// ── detail finer than the cells of 2 m ──
const SHADED = {DJ: [22.767, 43.663, 24.281, 44.753], MH: [21.735, 43.912, 23.673, 45.29], GJ_917: [22.516, 44.532, 23.883, 45.377], CS_917: [21.228, 44.525, 22.789, 45.713]};
const lit = (x, y) => once(`lit${x}/${y}`, async () => {        // one square of the pictures, from the counties that have it
  const lon = v => v / 2 ** 17 * 360 - 180, lat = v => Math.atan(Math.sinh(Math.PI * (1 - 2 * v / 2 ** 17))) * 180 / Math.PI, out = new Float32Array(65536).fill(NaN); let left = 65536;
  for (const [county, [w, s, e, n]] of Object.entries(SHADED)) {
    if (!left || lon(x + 1) < w || lon(x) > e || lat(y) < s || lat(y + 1) > n) continue;
    const blob = await file(pictured(ANCPI, county, 17, y, x), 'pictures'); if (!blob) continue;
    const {d} = await pixels(blob); for (let k = 0; k < 65536; k++) if (out[k] !== out[k] && d[4 * k + 3] > 127) { out[k] = d[4 * k]; left--; }
  }
  return left < 65536 ? out : null;
});
// The heights `z` (cells of 2 m / `by`), drawn through the means `known` of 2 m, get the forms whose slope towards the light is what the picture shows and the curve
// lacks: least squares, by conjugate gradients. The pictures are lit from 315 degrees, 35 above the horizon; level and contrast are fitted to the block.
// Every mean of 2 m keeps its height, within the centimetre to which it is known.
function held(z, known, n, by, slack) {
  for (let go = 0; go < 3; go++) { const off = gathered(z, n, by).map((v, k) => { const d = known[k] - v; return d > slack ? d - slack : d < -slack ? d + slack : 0; }), more = spread(off, n / by, by); z = z.map((v, k) => v + more[k]); }
  return z;
}
async function sharpened(z, known, box, by) {
  const {n, cell} = box, m = await mosaic(box, 17, 256, lit); if (!m.some) return null;
  const N = n * n, grey = new Float32Array(N), sure = new Float32Array(N), low = Math.sin(35 * Math.PI / 180), side = Math.cos(35 * Math.PI / 180), per = SQ / 2 / cell;
  let some = 0; lay(box, 17, 256, (k, c, r) => { const v = between(m, c, r); if (v === v) { grey[k] = v; sure[k] = 1; some++; } });
  if (some < .2 * N) return null;
  const firm = mean(sure, n, Math.ceil(3 / cell)), lean = new Float32Array(N), long = new Float32Array(N), seen = new Float32Array(N), at = v => v < 0 ? 0 : v >= n ? n - 1 : v;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const k = i * n + j, e = (z[i * n + at(j + 1)] - z[i * n + at(j - 1)]) / 2 / cell, s = (z[at(i + 1) * n + j] - z[at(i - 1) * n + j]) / 2 / cell; lean[k] = (e + s) * SQ; long[k] = Math.sqrt(1 + e * e + s * s); seen[k] = 255 * (low + side * lean[k]) / long[k]; }
  const a = gathered(seen, n, 2 * by), b = gathered(grey, n, 2 * by), c = gathered(sure, n, 2 * by); let S = 0, x = 0, y = 0, xx = 0, xy = 0;
  a.forEach((u, k) => { const v = b[k]; if (c[k] < 1 || v < 6 || v > 249) return; S++; x += u; y += v; xx += u * u; xy += u * v; });
  const gain = Math.max(.5, Math.min(2, (S * xy - x * y) / (S * xx - x * x))), level = (y - gain * x) / S; if (!(S > 50)) return null;
  const lacks = lean.map((v, k) => firm[k] > .999 && grey[k] >= 4 && grey[k] <= 251 ? ((grey[k] - level) / gain / 255 * long[k] - low) / side - v : 0);
  const across = f => { const o = new Float32Array(N); for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const k = i * n + j; o[k] = per * ((j < n - 1 ? f[k + 1] : 0) - (j ? f[k - 1] : 0) + (i < n - 1 ? f[k + n] : 0) - (i ? f[k - n] : 0)); } return o; };
  const dot = (a, b) => { let t = 0; for (let k = 0; k < N; k++) t += a[k] * b[k]; return t; }, more = new Float32Array(N), rest = across(lacks).map(v => -v), way = rest.slice();
  for (let go = 0, was = dot(rest, rest); go < 14 && was > 1e-9; go++) {
    const q = across(across(way)); for (let k = 0; k < N; k++) q[k] = .15 * way[k] - q[k];
    const step = was / dot(way, q); for (let k = 0; k < N; k++) { more[k] += step * way[k]; rest[k] -= step * q[k]; }
    const now = dot(rest, rest); for (let k = 0; k < N; k++) way[k] = rest[k] + now / was * way[k];
    was = now;
  }
  return held(z.map((v, k) => v + more[k]), known, n, by, .01);
}

// ── the block ──
let open = null;
const SMOOTHER = [null, {reach: 1, turn: 20, times: 2, most: .1}, {reach: 2, turn: 20, times: 3, most: .2}, {reach: 3, turn: 25, times: 5, most: .4}, {reach: 5, turn: 30, times: 8, most: .8}];
// e, north: the middle; side: m; cell: m. Tells of the ground twice where there is more to come: as the heights give it, then with its detail.
// `given`: {z, source, from}, heights that the page has already, in cells of 2 m, rows from the north, with what lies around the block; NaN where nothing was measured.
// `plane`: the middle of the plane they lie in, if that is not Stereo 70.
async function ground({e, n: north, side, cell, given, plane}, tell, gone) {
  const step = Math.max(STEP, cell), around = Math.ceil(AROUND / step) * step, even = v => Math.round((v - side / 2) / STEP) * STEP + side / 2, E = even(e), N = even(north), half = side / 2 + around, by = step / cell, n2 = 2 * half / step, box = {west: E - half, north: N + half, n: n2, cell: step}, share = z => { const m = around / step, q = inner(z, n2, m); let t = 0; for (const v of q) if (v === v) t++; return t / q.length; };
  const wide = !given && side > 2000 ? await broadly(box, gone) : null, made = wide && Object.keys(wide.made).filter(k => wide.made[k]).sort((a, b) => wide.made[b] - wide.made[a]); if (gone()) return;
  let z2 = given ? given.z : wide ? wide.z : await surveyed(box), source = given ? given.source : wide ? made[0] : 'LAKI III', native = null, a = share(z2), from = given ? given.from : wide && source === 'RO-LiDAR' ? wide.from : null; if (gone()) return; if (wide && !a) return tell({none: true});
  if (!given && !wide && a < .98) {                                                // at the border of a survey the one that holds more of the block is read, never two in one block
    const fine = {...box, n: 2 * half / cell, cell}, z = await flown(fine), other = z && gathered(z, fine.n, by), b = other ? share(other) : 0; if (gone()) return;
    if (b > a) { z2 = other; native = z; source = 'LAKI II'; a = b; }
  }
  if (!given && !wide && a < .5) { const got = await guessed(box); if (gone()) return; if (got && share(got.z) > a) { z2 = got.z; from = got.from; native = null; source = 'RO-LiDAR'; } else if (!a) return tell({none: true}); }
  const gap2 = Uint8Array.from(z2, v => v === v ? 0 : 1); let low = Infinity; for (const v of z2) if (v < low) low = v; low = Math.floor(low);
  const full = bridged(z2.map(v => v === v ? v - low : 0), gap2, n2), n = n2 * by, m = around / cell, {web} = stereo.around(plane), [X, Y] = web(E, N), [p, q, r, s] = [web(E + 500, N), web(E - 500, N), web(E, N + 500), web(E, N - 500)];
  const unknown = Uint8Array.from({length: n * n}, (_, k) => gap2[((k / n | 0) / by | 0) * n2 + (k % n / by | 0)]);
  let z = native ? bridged(native.map(v => v === v ? v - low : 0), Uint8Array.from(native, v => v === v ? 0 : 1), n) : by > 1 ? held(spread(full, n2, by), full, n, by, from ? 1e9 : 0) : full;
  const about = {e: E, n: N, side, cell, size: side / cell, low, source, made, from, map: [X, Y, (p[0] - q[0]) / 1e3, (p[1] - q[1]) / 1e3, (r[0] - s[0]) / 1e3, (r[1] - s[1]) / 1e3]};
  const finest = Math.max(1, cell), shade = z => { const k = finest / cell; return inner(skyView(k > 1 ? gathered(z, n, k) : z, n / k, finest), n / k, around / finest); };
  about.wide = reach(full, n2, step); const land = spread(landform(full, gap2, n2, step, about.wide), n2, by), more = source === 'LAKI III' && cell < STEP, give = last => { const sky = shade(z.map((v, k) => v - land[k])); open = {z, land, gap: unknown, n, cell, m, about}; tell({...about, last, z: inner(z, n, m), land: inner(land, n, m), sky, gap: inner(unknown, n, m)}); };
  if (gone()) return;
  give(!more); if (!more) return;
  await null; const fine = await sharpened(z, full, {...box, n, cell}, by); if (gone()) return;
  if (fine) z = fine; give(true);
}
// ── a part of the open block, for who looks at it from near ──
const stretched = (a, n, by) => {                             // `by` times as many cells each way, along a smooth curve through those there are
  const m = n * by, line = new Float32Array(m * n), out = new Float32Array(m * m), to = Array.from({length: m}, (_, k) => { const p = (k + .5) / by - .5, c = Math.floor(p); return [four(p - c), ...[-1, 0, 1, 2].map(i => Math.max(0, Math.min(n - 1, c + i)))]; });
  for (let i = 0; i < n; i++) { const o = i * n; for (let j = 0; j < m; j++) { const [w, p, q, r, t] = to[j]; line[i * m + j] = w[0] * a[o + p] + w[1] * a[o + q] + w[2] * a[o + r] + w[3] * a[o + t]; } }
  for (let i = 0; i < m; i++) { const [[a, b, c, d], ...at] = to[i], [p, q, r, t] = at.map(k => k * m), o = i * m; for (let j = 0; j < m; j++) out[o + j] = a * line[p + j] + b * line[q + j] + c * line[r + j] + d * line[t + j]; }
  return out;
};
// It has the cells of a smaller block, and seen from afar nothing changes: every cell of the block keeps its height, and the landform is that of the block. Tells of it twice where there
// is more to come. `block`: the middle and the side of the block, as it was told of; `left`, `down`: m from the north-western corner of the block; `around`: m of ground read around it; `level`: how much it is smoothed as it is shown, which is what `rise` tells; `detailed`: whether it has the detail of the pictures; `given`: as in ground().
async function closer({block, left, down, side, cell, around, level, given}, tell, gone) {
  if (!open || [open.about.e, open.about.n, open.about.side].some((v, k) => v !== block[k])) throw new Error('another block is open');
  const {z: whole, land: broad, gap: bare, n: wide, cell: C, m: rim, about} = open, by = C / cell, N = (side + 2 * around) / C, n = N * by, m = around / cell, west = about.e - about.side / 2 + left, north = about.n + about.side / 2 - down, low = about.low;
  const r0 = (down - around) / C + rim, c0 = (left - around) / C + rim, part = a => { const o = new a.constructor(N * N); for (let i = 0; i < N; i++) o.set(a.subarray((r0 + i) * wide + c0, (r0 + i) * wide + c0 + N), i * N); return o; }, known = part(whole), none = part(bare), land = stretched(part(broad), N, by), rough = stretched(known, N, by);
  const step = Math.max(STEP, cell), k2 = step / cell, n2 = n / k2, box = {west: west - around, north: north + around, n: n2, cell: step}, fine = {...box, n, cell}, share = z => { let t = 0; for (const v of z) if (v === v) t++; return t / z.length; };
  let z2 = given || (cell < STEP ? await surveyed(box) : (await broadly(box, gone, cell === STEP)).z), native = null, lidar = !given && cell < STEP; if (gone()) return;
  if (lidar && share(z2) < .98) {                             // the survey that holds more of it, as for a small block; where there is none, what a wide block has
    const z = await flown(fine), other = z && gathered(z, n, k2); if (gone()) return;
    if (other && share(other) > share(z2)) { z2 = other; native = z; lidar = false; }
    if (share(z2) < .5) { const w = await broadly(box, gone); if (gone()) return; z2 = w.z; native = null; lidar = false; }
  }
  const settled = z => { for (let go = 0; go < 3; go++) { const off = gathered(z, n, by).map((v, k) => known[k] - v); if (off.every(v => Math.abs(v) < .002)) break; const more = stretched(off, N, by); for (let k = 0; k < z.length; k++) z[k] += more[k]; } return z; };
  const read = native || z2, k1 = native ? 1 : k2, gap = Uint8Array.from({length: n * n}, (_, k) => { const i = k / n | 0, j = k % n, v = read[(i / k1 | 0) * (n / k1) + (j / k1 | 0)]; return v !== v && none[(i / by | 0) * N + (j / by | 0)]; });
  const mid = k2 > 1 ? gathered(rough, n, k2) : rough, full = z2.map((v, k) => v === v ? v - low : mid[k]), z = settled(native ? native.map((v, k) => v === v ? v - low : rough[k]) : k2 > 1 ? held(spread(full, n2, k2), full, n, k2, 0) : full);
  const finest = Math.max(1, cell), over = finest / cell, how = SMOOTHER[level || 0];
  const less = z => z.map((v, k) => v - land[k]), give = (z, last, detailed = false) => { const out = less(z); tell({last, detailed, e: west + side / 2, n: north - side / 2, side, cell, size: side / cell, low, source: about.source, z: inner(z, n, m), land: inner(land, n, m), gap: inner(gap, n, m), sky: inner(skyView(over > 1 ? gathered(out, n, over) : out, n / over, finest), n / over, around / finest), rise: inner(how ? less(smoothed(z, n, cell, {...how, reach: Math.max(1, Math.round(how.reach / Math.sqrt(cell)))})) : out, n, m)}); };
  give(z, !lidar); if (!lidar) return;
  await null; const more = gone() ? null : await sharpened(z, full, fine, k2); if (!gone()) give(more ? settled(more) : z, true, !!more);
}
function soften(level) { const {z, n, cell, m} = open, how = SMOOTHER[level]; return inner(how ? smoothed(z, n, cell, {...how, reach: Math.max(1, Math.round(how.reach / Math.sqrt(cell)))}) : z, n, m); }

// ── the relief of one square of the map, for choosing a place ──
// Where no heights can be read, the pictures of RO-LiDAR GeoQuickView, the finest first. Their greys are turned back into slopes towards the light, so that all of them, and the heights beside them, are shaded alike.
const SHEETS = [...Object.entries(SHADED).map(([name, box]) => [name, ANCPI, 17, ...name === 'CS_917' ? [203, 154] : [146.3, 209], ...box]), ...LAYERS];
async function shown({z, x, y}) {
  const n = 2 ** z, lon = v => v / n * 360 - 180, lat = v => Math.atan(Math.sinh(Math.PI * (1 - 2 * v / n))) * 180 / Math.PI, out = new Float32Array(65536).fill(NaN); let left = 65536;
  for (const [name, owner, last, level, gain, w, s, e, t] of SHEETS) {
    if (!left || lon(x + 1) < w || lon(x) > e || lat(y) < s || lat(y + 1) > t) continue;
    const by = 2 ** Math.max(0, z - last), at = Math.min(z, last), X = Math.floor(x / by), Y = Math.floor(y / by); if (!(await there(owner, name, at, X & ~7, Y & ~7, 8, 8))(X, Y)) continue;
    const lean = await once(['lean', name, at, X, Y].join(), async () => {
      const blob = await file(pictured(owner, name, at, Y, X), 'pictures'); if (!blob) return null; const {d} = await pixels(blob), has = k => d[4 * k + 3] > 250;
      return Float32Array.from({length: 65536}, (_, k) => { const i = k >> 8, j = k & 255; if (!has(k) || i && !has(k - 256) || i < 255 && !has(k + 256) || j && !has(k - 1) || j < 255 && !has(k + 1)) return NaN; return (d[4 * k] - level) / gain; });
    });
    if (!lean) continue;
    for (let i = 0, k = 0; i < 256; i++) for (let j = 0; j < 256; j++, k++) {
      if (out[k] === out[k]) continue; let v;
      if (by === 1) v = lean[k]; else { const c = Math.min(254.999, Math.max(0, ((x % by) * 256 + j + .5) / by - .5)), r = Math.min(254.999, Math.max(0, ((y % by) * 256 + i + .5) / by - .5)), a = c | 0, b = r | 0, p = c - a, q = r - b, o = b * 256 + a; v = (lean[o] * (1 - p) + lean[o + 1] * p) * (1 - q) + (lean[o + 256] * (1 - p) + lean[o + 257] * p) * q; }
      if (v === v) { out[k] = v; left--; }
    }
  }
  return left < 65536 ? out : null;
}
async function square({z, x, y}) {
  const M = 24, n = 256 + 2 * M, size = 2 * WORLD / 2 ** z, one = size / 256, west = x * size - WORLD, north = WORLD - y * size, metres = one / Math.cosh(Math.PI * (1 - 2 * (y + .5) / 2 ** z)), h = new Float32Array(n * n).fill(NaN), at = (i, j) => [west + (j - M + .5) * one, north - (i - M + .5) * one];
  const sheet = async (zoom, get, from = 0) => {                // heights of a web map with squares of 512 points
    const k = 2 * WORLD / 2 ** zoom / 512, c0 = (west - M * one + WORLD) / k, r0 = (WORLD - north - M * one) / k, span = n * one / k, x0 = Math.floor((c0 - 2) / 512), x1 = Math.floor((c0 + span + 2) / 512), y0 = Math.floor((r0 - 2) / 512), y1 = Math.floor((r0 + span + 2) / 512), w = (x1 - x0 + 1) * 512, all = new Float32Array(w * (y1 - y0 + 1) * 512).fill(NaN);
    const got = await Promise.all([...Array((x1 - x0 + 1) * (y1 - y0 + 1)).keys()].map(async i => { const a = x0 + i % (x1 - x0 + 1), b = y0 + (i / (x1 - x0 + 1) | 0), t = await get(a, b); if (t) for (let r = 0; r < 512; r++) all.set(t.subarray(r * 512, r * 512 + 512), ((b - y0) * 512 + r) * w + (a - x0) * 512); return !!t; }));
    if (!got.some(Boolean)) return false;
    const m = {all, w, left: x0 * 512, top: y0 * 512}; for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (h[i * n + j] !== h[i * n + j]) h[i * n + j] = (one < k ? curved : between)(m, c0 + (j + .5) * one / k, r0 + (i + .5) * one / k); return true;
  };
  const far = zoom => (a, b) => once(`w${zoom}/${a}/${b}`, async () => { const blob = await file(`https://tiles.mapterhorn.com/${zoom}/${a}/${b}.webp`, 'heights'); if (!blob) return null; const {w, d} = await pixels(blob); return Float32Array.from({length: w * w}, (_, k) => d[4 * k] * 256 + d[4 * k + 1] + d[4 * k + 2] / 256 - 32768); }, 90);
  let fine = false, broadly = false;
  if (z >= 15) {                                                // from the kilometres of LAKI III
    const ends = [[-M, -M], [-M, n - M], [n - M, -M], [n - M, n - M]].map(([i, j]) => stereo.unweb(west + j * one, north - i * one)), es = ends.map(p => p[0] / 1e3), ns = ends.map(p => p[1] / 1e3), some = new Map(), jobs = [];
    for (let a = Math.floor(Math.min(...ns)); a <= Math.floor(Math.max(...ns)); a++) for (let b = Math.floor(Math.min(...es)); b <= Math.floor(Math.max(...es)); b++) jobs.push(kilometre(a, b).then(t => t && some.set(a * 1e4 + b, t)));
    await Promise.all(jobs);
    if (some.size) { const [p, q, r] = [at(0, 0), at(0, n), at(n, 0)].map(c => stereo.unweb(...c)), value = (e, m) => { const a = Math.floor(m / 1e3), b = Math.floor(e / 1e3), t = some.get(a * 1e4 + b); if (!t) return NaN; const k = (499 - Math.floor((m - a * 1e3) / 2)) * 500 + Math.floor((e - b * 1e3) / 2); return t.gap[k] ? NaN : t.z[k]; };
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const e = p[0] + (q[0] - p[0]) * j / n + (r[0] - p[0]) * i / n - 1, m = p[1] + (q[1] - p[1]) * j / n + (r[1] - p[1]) * i / n - 1, a = Math.floor(e / 2) * 2, b = Math.floor(m / 2) * 2, u = (e - a) / 2, v = (m - b) / 2; h[i * n + j] = (value(a + .5, b + .5) * (1 - u) + value(a + 2.5, b + .5) * u) * (1 - v) + (value(a + .5, b + 2.5) * (1 - u) + value(a + 2.5, b + 2.5) * u) * v; }
      fine = true; }
  }
  if (h.some(v => v !== v) && z > 13) { const zoom = Math.min(16, z - 1), west = await json('west.json'), all = []; for (const [i, j] of [[0, 0], [0, n], [n, 0], [n, n]]) { const [a, b] = at(i, j), s = 2 * WORLD / 2 ** 15; all.push(within(west, Math.floor((WORLD - b) / s), Math.floor((a + WORLD) / s))); } if (all.every(Boolean)) {
      const before = Uint8Array.from(h, v => v === v ? 1 : 0);
      if (await sheet(zoom, far(zoom))) {                      // without its lines, as in the block
        fine = true; const raw = bridged(h.map(v => v === v ? v : 0), Uint8Array.from(h, v => v === v ? 0 : 1), n), s = mean(raw, n, 1), [de, dn] = aside(raw, {n, cell: metres, blur: Math.max(1.5, metres), place: (u, v) => stereo.unweb(...at(v * n - .5, u * n - .5))}), edge = v => v < 0 ? 0 : v >= n ? n - 1 : v;
        for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const k = i * n + j; if (!before[k]) h[k] -= (de[k] * (s[i * n + edge(j + 1)] - s[i * n + edge(j - 1)]) + dn[k] * (s[edge(i - 1) * n + j] - s[edge(i + 1) * n + j])) / 2 / metres; }
      }
    } }
  const had = Uint8Array.from(h, v => v === v ? 1 : 0), seen = z > 12 && had.some(v => !v) ? await shown({z, x, y}) : null, bare = !had.some(Boolean);
  if (had.some(v => !v)) { broadly = bare; await sheet(Math.max(0, Math.min(12, z - 1)), far(Math.max(0, Math.min(12, z - 1)))); }
  const gap = Uint8Array.from(h, v => v === v ? 0 : 1), t = bridged(h.map(v => v === v ? v : 0), gap, n), r = Math.min(M / 2 - 1, Math.round(22 / metres)), soft = broadly && r ? mean(mean(t, n, r), n, r) : metres < 2 ? mean(t, n, 1) : t,       // the public model of the whole country has points of 30 m and steps of a metre: they are evened out
     out = new Uint8ClampedArray(256 * 256 * 4), wide = mean(soft, n, Math.min(M - 1, Math.max(2, Math.round(31 / metres)))), lean = new Float32Array(n * n), rough = new Float32Array(n * n);
  for (let i = 1; i < n - 1; i++) for (let j = 1; j < n - 1; j++) { const k = i * n + j, e = (soft[k + 1] - soft[k - 1]) / 2 / metres, s = (soft[k + n] - soft[k - n]) / 2 / metres; lean[k] = (e + s) * SQ; rough[k] = e * e + s * s; }
  const usual = mean(rough, n, M - 2);
  for (let i = 0; i < 256; i++) for (let j = 0; j < 256; j++) { const k = (i + M) * n + j + M, p = 4 * (i * 256 + j), g = had[k] || !seen ? NaN : seen[i * 256 + j]; if (g === g) { out[p] = out[p + 1] = out[p + 2] = 214 * Math.max(.25, Math.min(1.19, .86 + .34 * g / Math.sqrt(usual[k] + .004))); out[p + 3] = 255; continue; } const v = 214 * Math.max(.25, Math.min(1.19, .86 + .34 * lean[k] / Math.sqrt(usual[k] + .0016))), d = metres < 12 ? (soft[k] - wide[k]) / .9 : 0, c = d / (1 + Math.abs(d)) * .34, up = Math.max(0, c), down = Math.max(0, -c); out[p] = v * (1 + .16 * up - .62 * down); out[p + 1] = v * (1 - .5 * up - .42 * down); out[p + 2] = v * (1 - .68 * up + .1 * down); out[p + 3] = 255; }
  return {picture: out, fine};
}

// ── what the page asks ──
let turn = 0, glance = 0;
const shelf = o => Object.values(o).filter(ArrayBuffer.isView).map(a => a.buffer);
self.onmessage = async ({data: {id, ask, ...about}}) => {
  const tell = (o, last = true) => self.postMessage({id, last, ...o}, shelf(o));
  try {
    if (!honest) throw new Error('altered');
    if (ask === 'ground') { const mine = ++turn; await ground(about, o => mine === turn && tell(o, o.last !== false), () => mine !== turn); if (mine !== turn) tell({left: true}); }
    else if (ask === 'closer') { const mine = ++glance, was = turn, block = open, gone = () => mine !== glance || was !== turn || block !== open; await closer(about, o => !gone() && tell(o, o.last), gone); if (gone()) tell({left: true}); }
    else if (ask === 'soften') tell({z: soften(about.level)});
    else if (ask === 'square') tell(await square(about));
  } catch (e) { console.error(e); self.postMessage({id, last: true, error: e.message}); }
};
