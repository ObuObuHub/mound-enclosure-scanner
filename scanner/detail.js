/* The ground from close by. LAKI II and III measured it twice a metre and the scanner reads it in cells of 2 m. The relief pictures that RO-LiDAR
   made of the same measurements, lit from the north-west in points of 0.86 m, give back what is narrower: furrows, paths, the edge of a ditch. */

// mean over the square of 2r + 1 cells; at the border, over the cells that exist
function mean(a, n, r) {
  if (!r) return a;
  const w = n + 1, s = new Float64Array(w * w), out = new Float32Array(n * n);
  for (let i = 0; i < n; i++) for (let j = 0, row = 0; j < n; j++) { row += a[i * n + j]; s[(i + 1) * w + j + 1] = s[i * w + j + 1] + row; }
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const t = Math.max(0, i - r), b = Math.min(n, i + r + 1), l = Math.max(0, j - r), e = Math.min(n, j + r + 1);
    out[i * n + j] = (s[b * w + e] - s[t * w + e] - s[b * w + l] + s[t * w + l]) / (b - t) / (e - l);
  }
  return out;
}

const detail = (() => {
  const SIDE = 256, WORLD = 20037508.342789244, POINT = 2 * WORLD / 2 ** 17 / SIDE, GAIN = 209, LEVEL = 146, MOST = 6, KEPT = 200;      // GAIN: greys for a slope of 1, LEVEL: of level ground; MOST: pictures asked for at a time
  const ANCPI = 'wCvLzGFkz06gCfBg', LAKI2 = 'Q2Kmg0bQDn3rySgn';
  const COUNTIES = {DJ: [ANCPI, 22.767, 43.663, 24.281, 44.753], MH: [ANCPI, 21.735, 43.912, 23.673, 45.29], GJ_917: [ANCPI, 22.516, 44.532, 23.883, 45.377], CS_917: [ANCPI, 21.228, 44.525, 22.789, 45.713],
    AR: [LAKI2, 20.67, 45.86, 22.77, 46.70], BH: [LAKI2, 21.37, 46.36, 22.83, 47.61], HD: [LAKI2, 22.32, 45.23, 23.60, 46.37], AB: [LAKI2, 22.66, 45.44, 23.82, 46.59]};
  const had = new Map(), line = [];
  let asked = 0, west = async () => ({});

  async function picture(address, side) {
    if (asked < MOST) asked++; else await new Promise(go => line.push(go));
    try {
      const r = await fetch(address);
      if (!r.ok) return null;
      const image = await createImageBitmap(await r.blob()), sheet = document.createElement('canvas');
      sheet.width = sheet.height = side;
      const pen = sheet.getContext('2d', {willReadFrequently: true});
      pen.drawImage(image, 0, 0);
      return pen.getImageData(0, 0, side, side).data;
    } finally { line.length ? line.shift()() : asked--; }
  }
  // On its way from the survey's grid (1 m, UTM zone 34) to that of Stereo 70, every height of LAKI II went to the nearest point: it stands up to half a metre from its place, and where
  // the nearest point changes, every 20 m, all slopes show a line. Both grids are known, so each height can go back; only what the two datums differ by is read from the ground.
  // `grids`: how much further east and north, in m, a longitude and latitude (degrees) lie in UTM zone 34 (Krüger's series) than in Stereo 70 (EPSG:3844: an oblique stereographic projection, seven parameters).
  const grids = (() => {
    const {sin, cos, tan, asin, atan, atan2, atanh, sinh, cosh, sqrt, hypot, PI} = Math, RAD = PI / 180, n = 1 / (2 * 298.257223563 - 1), A = 6378137 / (1 + n) * (1 + n * n / 4 + n ** 4 / 64), by = [n / 2 - 2 * n * n / 3 + 5 * n ** 3 / 16, 13 * n * n / 48 - 3 * n ** 3 / 5, 61 * n ** 3 / 240], e = 2 * sqrt(n) / (1 + n);
    const utm = (lon, lat) => { const s = sin(lat), l = lon - 21 * RAD, t = sinh(atanh(s) - e * atanh(e * s)), x = atan2(t, cos(l)), y = atanh(sin(l) / hypot(1, t)); let E = y, N = x; by.forEach((a, k) => { const q = 2 * (k + 1); E += a * cos(q * x) * sinh(q * y); N += a * sin(q * x) * cosh(q * y); }); return [5e5 + .9996 * A * E, .9996 * A * N]; };
    const a = 6378245, f = (2 - 1 / 298.3) / 298.3, E = sqrt(f), LAT = 46 * RAD, LON = 25 * RAD, s0 = sin(LAT), R = sqrt(a * (1 - f) / (1 - f * s0 * s0) ** 1.5 * a / sqrt(1 - f * s0 * s0)), N = sqrt(1 + f * cos(LAT) ** 4 / (1 - f)), D = 2 * R * .99975;
    const bend = s => ((1 + s) / (1 - s) * ((1 - E * s) / (1 + E * s)) ** E) ** N, w1 = bend(s0), q0 = (w1 - 1) / (w1 + 1), C = (N + s0) * (1 - q0) / (N - s0) / (1 + q0), X0 = asin((C * w1 - 1) / (C * w1 + 1)), T = [2.329, -147.042, -92.08], S = 1 + 5.69e-6, [RX, RY, RZ] = [.309, -.325, -.497].map(v => v / 3600 * RAD);
    const out = ([x, y, z]) => [T[0] + S * (x + RZ * y - RY * z), T[1] + S * (-RZ * x + y + RX * z), T[2] + S * (RY * x - RX * y + z)];
    const stereo = (lon, lat) => {
      const g = (2 - 1 / 298.257223563) / 298.257223563, v = 6378137 / sqrt(1 - g * sin(lat) ** 2), p = [v * cos(lat) * cos(lon), v * cos(lat) * sin(lon), v * (1 - g) * sin(lat)]; let q = p; for (let i = 0; i < 4; i++) { const o = out(q); q = q.map((c, k) => c + p[k] - o[k]); }
      const h = hypot(q[0], q[1]); let t = atan2(q[2], h * (1 - f)); for (let i = 0; i < 5; i++) { const v = a / sqrt(1 - f * sin(t) ** 2); t = atan2(q[2], h * (1 - f * v / (h / cos(t)))); }
      const w = C * bend(sin(t)), chi = asin((w - 1) / (w + 1)), d = N * (atan2(q[1], q[0]) - LON), B = 1 + sin(chi) * sin(X0) + cos(chi) * cos(X0) * cos(d); return [5e5 + D * cos(chi) * sin(d) / B, 5e5 + D * (sin(chi) * cos(X0) - cos(chi) * sin(X0) * cos(d)) / B];
    };
    return (lon, lat) => { const u = utm(lon * RAD, lat * RAD), s = stereo(lon * RAD, lat * RAD); return [u[0] - s[0], u[1] - s[1]]; };
  })();
  // The heights, each brought back to where it was measured. cell, blur: m; place: the longitude and latitude of a part of the grid; lines: how strong the lines are, east and north, and where they begin, if that is known already.
  function settled(z, n, cell, blur, place, lines) {
    const K = 32, off = [0, 1].map(() => new Float64Array(33 * 33)), N = n * n, r = Math.max(1, Math.round(2.5 / cell)), Q = 50, standing = a => { const b = mean(a, n, r).map((v, k) => a[k] - v), c = mean(b, n, r); return b.map((v, k) => v - c[k]); };      // standing: what stands out of its surroundings
    for (let i = 0; i <= K; i++) for (let j = 0; j <= K; j++) grids(...place(j / K, i / K)).forEach((v, q) => { off[q][i * 33 + j] = v; });
    const phase = off.map(f => { const o = new Float32Array(N), base = Math.floor(f[0]); for (let i = 0; i < n; i++) { const y = (i + .5) / n * K, a = Math.min(K - 1, y | 0), v = y - a; for (let j = 0; j < n; j++) { const x = (j + .5) / n * K, b = Math.min(K - 1, x | 0), u = x - b, k = a * 33 + b, p = (f[k] * (1 - u) + f[k + 1] * u) * (1 - v) + (f[k + 33] * (1 - u) + f[k + 34] * u) * v - base; o[i * n + j] = p - Math.floor(p); } } return o; });
    const soft = mean(mean(z, n, r), n, r), out = standing(z), at = v => v < 0 ? 0 : v >= n ? n - 1 : v, lean = [new Float32Array(N), new Float32Array(N)];
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const k = i * n + j; lean[0][k] = (soft[i * n + at(j + 1)] - soft[i * n + at(j - 1)]) / 2 / cell; lean[1][k] = (soft[at(i - 1) * n + j] - soft[at(i + 1) * n + j]) / 2 / cell; }
    // what such jumps look like across one period, seen through the same sieve
    const fine = 20, P = Math.round(20 / cell) * fine, wide = m => { const w = Math.max(0, Math.round(m / cell * fine / 2)); return a => w ? Float64Array.from({length: P}, (_, k) => { let t = 0; for (let q = -w; q <= w; q++) t += a[(k + q + 3 * P) % P]; return t / (2 * w + 1); }) : a; }, B = wide((2 * r + 1) * cell), S = wide(blur), less = a => { const b = B(a); return a.map((v, k) => v - b[k]); };
    const shape = S(S(Float64Array.from({length: P}, (_, k) => .5 - (k + .5) / P))), look = less(less(shape)), model = Float64Array.from({length: Q}, (_, b) => look[Math.floor((b + .5) / Q * P)]);
    lines ??= phase.map((f, q) => {
      const num = new Float64Array(Q), den = new Float64Array(Q); for (let k = 0; k < N; k++) { const o = out[k], s = lean[q][k]; if (o > .5 || o < -.5) continue; const b = f[k] * Q | 0; num[b] += o * s; den[b] += s * s; }
      let best = {gain: 0, from: 0, size: 0}; for (let from = 0; from < Q; from++) { let a = 0, c = 0; for (let b = 0; b < Q; b++) { const t = model[(b - from + Q) % Q]; a += num[b] * t; c += den[b] * t * t; } if (a > 0 && a * a / c > best.gain) best = {gain: a * a / c, from: from / Q, size: Math.min(1, a / c)}; }
      return best;
    });
    const s = mean(z, n, 1), [east, north] = phase.map((f, q) => f.map(v => { const p = v - lines[q].from; return lines[q].size * shape[Math.floor((p - Math.floor(p)) * P) % P]; }));
    const inner = v => v < 2 ? 2 : v > n - 3 ? n - 3 : v;      // along the border the slope is that of the cells beside it
    return {z: z.map((v, k) => { const i = k / n | 0, j = k % n, I = inner(i), J = inner(j); return v - (east[k] * (s[i * n + J + 1] - s[i * n + J - 1]) + north[k] * (s[(I - 1) * n + j] - s[(I + 1) * n + j])) / 2 / cell; }), lines};
  }
  // Where LAKI II was flown its heights can be had (see shaded.py), at level 16 in points of 0.83 m and steps of 3 cm. The steps are evened out within
  // themselves and the ground is lit like the pictures, which for these counties are pressed small and show blocks on level fields.
  // Four squares of the map share a file: its slopes towards the lamp, as such pictures show them: less where the land is steep. `as`: 'is' leaves every height where it is, as the scan has it, and every slope.
  const files = new Map();
  function file(x, y, zoom = 16, as = '') {
    const at = [zoom, x, y].join('/'), key = at + as;
    if (!files.has(key)) files.set(key, picture(`https://tiles.mapterhorn.com/${at}.webp`, 2 * SIDE).then(d => {
      if (!d) return null;
      const n = 2 * SIDE, z = Float32Array.from({length: n * n}, (_, k) => d[4 * k] * 256 + d[4 * k + 1] + d[4 * k + 2] / 256 - 32768), out = new Float32Array(n * n);
      for (let k = 1; k < z.length; k++) if (k % n && Math.abs(z[k] - z[k - 1]) > 99) return null;      // private browsing may alter what is read back from a picture: greys bear it, heights do not
      const half = 2 ** (10 - zoom), cell = POINT * 2 ** (16 - zoom) / Math.cosh(Math.PI * (1 - (y + .5) / 2 ** (zoom - 1))), at = v => v < 0 ? 0 : v >= n ? n - 1 : v;
      let t = z; for (let go = as ? 17 : zoom; go < 18; go++) t = mean(t, n, 1).map((v, k) => Math.max(z[k] - half, Math.min(z[k] + half, v)));
      let lines; if (!as) ({z: t, lines} = settled(t, n, cell, Math.max(1.5, cell), (u, v) => [((x + u) / 2 ** zoom * 2 - 1) * 180, Math.atan(Math.sinh(Math.PI * (1 - (y + v) / 2 ** (zoom - 1)))) * 180 / Math.PI]));
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
        const I = as ? i : Math.max(1, Math.min(n - 2, i)), J = as ? j : Math.max(1, Math.min(n - 2, j)), a = Math.max(0, J - 1), b = Math.min(n - 1, J + 1), c = Math.max(0, I - 1), e = Math.min(n - 1, I + 1);      // the map's squares meet: along their border the slope is that of the next row
        const east = (t[I * n + b] - t[I * n + a]) / (b - a) / cell, south = (t[e * n + J] - t[c * n + J]) / (e - c) / cell, lean = (east + south) / Math.SQRT2;
        out[i * n + j] = as ? lean : (lean + LEVEL / GAIN) / Math.sqrt(1 + east * east + south * south) - LEVEL / GAIN;
      }
      return {lean: out, lines};
    }).catch(e => { files.delete(key); throw e; }));
    if (files.size > KEPT / 6) files.delete(files.keys().next().value);
    return files.get(key);
  }
  // the slopes towards the lamp on one square of the map, levels 14 to 17, if it lies wholly inside LAKI II
  async function flown(z, x, y, as) {
    const k = 2 ** (15 - z), rows = await west(), [left, right, top, low] = [x * k, (x + 1) * k, y * k, (y + 1) * k];
    for (let r = Math.floor(top); r < low; r++) if (!(rows[r] || []).some(([a, b]) => a <= left && right <= b + 1)) return null;
    const close = z > 16 || as, all = await (close ? file(x >> 1, y >> 1, z - 1, as) : file(x, y, z)), lean = new Float32Array(SIDE * SIDE), at = (y & 1) * SIDE * 2 * SIDE + (x & 1) * SIDE;
    if (!all) return null;
    if (!close) { for (let k = 0; k < SIDE * SIDE; k++) { const p = (k / SIDE | 0) * 4 * SIDE + k % SIDE * 2; lean[k] = (all.lean[p] + all.lean[p + 1] + all.lean[p + 2 * SIDE] + all.lean[p + 2 * SIDE + 1]) / 4; } return {lean, lines: all.lines}; }
    for (let i = 0; i < SIDE; i++) lean.set(all.lean.subarray(at + i * 2 * SIDE, at + i * 2 * SIDE + SIDE), i * SIDE);
    return {lean, lines: all.lines};
  }
  async function raised(x, y, as) {
    const it = await flown(17, x, y, as);
    return it && {grey: Uint8ClampedArray.from(it.lean, v => LEVEL + GAIN * v), known: new Uint8Array(SIDE * SIDE).fill(1), whole: true, lines: it.lines};
  }
  // one square of the map: its greys, and 1 where there are any
  async function made(x, y, as) {
    const own = await raised(x, y, as);
    if (own) return own;
    const lon = v => (v * SIDE * POINT / WORLD - 1) * 180, lat = v => Math.atan(Math.sinh(Math.PI * (1 - v * SIDE * POINT / WORLD))) * 180 / Math.PI;
    const grey = new Uint8Array(SIDE * SIDE), known = new Uint8Array(SIDE * SIDE);
    let left = SIDE * SIDE;
    for (const [county, [owner, w, s, e, n]] of Object.entries(COUNTIES)) {
      if (!left || lon(x + 1) < w || lon(x) > e || lat(y) < s || lat(y + 1) > n) continue;
      const d = await picture(`https://tiles.arcgis.com/tiles/${owner}/arcgis/rest/services/${county}/MapServer/tile/17/${y}/${x}`, SIDE);
      if (d) for (let k = 0; k < grey.length; k++) if (!known[k] && d[4 * k + 3] > 127) { grey[k] = d[4 * k]; known[k] = 1; left--; }
    }
    return left < SIDE * SIDE ? {grey, known, whole: !left} : null;
  }
  function lit(x, y, as = '') {
    const key = x + ',' + y + as, it = had.get(key) || made(x, y, as).catch(() => { had.delete(key); return null; });      // what did not come is asked for again
    had.delete(key); had.set(key, it);
    if (had.size > KEPT) had.delete(had.keys().next().value);
    return it;
  }

  // The relief of one square of the map, coloured as the scanner colours it (see pictures.py). g: the heights around, in cells of 2 m;
  // inside: whether a point, in metres east and north of the middle of g, was scanned; vivid: not only in greys.
  function paint(g, light, x, y, inside, vivid = true) {
    const {n, gap, map: [X, Y, Xe, Ye, Xn, Yn]} = g, t = mean(light.lines ? settled(g.z, n, 2, 2, (u, v) => { const e = (u - .5) * 2 * n, m = (.5 - v) * 2 * n; return [(X + e * Xe + m * Xn) / WORLD * 180, Math.atan(Math.sinh((Y + e * Ye + m * Yn) / WORLD * Math.PI)) * 180 / Math.PI]; }, light.lines).z : g.z, n, 1), wide = mean(t, n, 15), above = t.map((v, k) => v - wide[k]), usual = mean(above.map(v => v * v), n, 31), slope = new Float32Array(n * n), rough = new Float32Array(n * n);
    for (let i = 1; i < n - 1; i++) for (let j = 1; j < n - 1; j++) { const k = i * n + j, e = (t[k + 1] - t[k - 1]) / 2, s = (t[k + n] - t[k - n]) / 2; slope[k] = e + s; rough[k] = e * e + s * s; }
    const tint = above.map((v, k) => Math.max(-1, Math.min(1, v / (2.2 * Math.sqrt(usual[k] + .0009))))), uneven = mean(rough, n, 31);
    // what the picture shows and the heights, smoothed over 6 m, do not
    const grey = Float32Array.from(light.grey), known = light.known, some = light.whole ? null : mean(Float32Array.from(known), SIDE, 3), dim = mean(some ? grey.map((v, k) => v * known[k]) : grey, SIDE, 3), fine = grey.map((v, k) => known[k] ? (v - dim[k] / (some ? some[k] : 1)) * 1.7 / GAIN : 0), restless = mean(fine.map(v => v * v), SIDE, 31);
    const out = new ImageData(SIDE, SIDE), d = out.data, turn = Xe * Yn - Xn * Ye;
    for (let i = 0; i < SIDE; i++) for (let j = 0; j < SIDE; j++) {
      const p = i * SIDE + j, u = (x * SIDE + j + .5) * POINT - WORLD - X, v = WORLD - (y * SIDE + i + .5) * POINT - Y, east = (u * Yn - v * Xn) / turn, north = (v * Xe - u * Ye) / turn;
      if (!known[p] || !inside(east, north)) continue;
      const c = east / 2 + n / 2 - .5, r = n / 2 - north / 2 - .5, a = c | 0, b = r | 0, k = b * n + a, s = c - a, q = r - b;
      if (gap[Math.round(r) * n + Math.round(c)]) continue;
      const of = f => (f[k] * (1 - s) + f[k + 1] * s) * (1 - q) + (f[k + n] * (1 - s) + f[k + n + 1] * s) * q;
      const colour = vivid ? of(tint) : 0, up = Math.max(0, colour), down = Math.max(0, -colour), lamp = Math.max(.15, Math.min(1, .62 + (of(slope) + fine[p]) * .504 / (2.2 * Math.sqrt(of(uneven) + restless[p] + .0009)))) * 1.25, plain = 200 * (1 - up - down);
      d[4 * p] = (plain + 235 * up + 80 * down) * lamp; d[4 * p + 1] = (plain + 110 * up + 120 * down) * lamp; d[4 * p + 2] = (plain + 70 * up + 215 * down) * lamp; d[4 * p + 3] = 255;
    }
    return out;
  }

  // Heights in cells of 1 m, drawn as a smooth curve through those of 2 m, get the narrow forms that the picture shows: the heights whose
  // slope towards the lamp is what the curve lacks (least squares, by conjugate gradients). `smooth` draws the curve.
  async function sharpen(g, smooth) {
    const {n, cell, map: [X, Y, Xe, Ye, Xn, Yn]} = g, half = n * cell / 2, col = (e, m) => (X + e * Xe + m * Xn + WORLD) / POINT - .5, row = (e, m) => (WORLD - Y - e * Ye - m * Yn) / POINT - .5;
    const ends = [[-half, -half], [half, -half], [-half, half], [half, half]], cols = ends.map(c => col(...c)), rows = ends.map(c => row(...c)), first = v => Math.floor((Math.min(...v) - 1) / SIDE), last = v => Math.floor((Math.max(...v) + 1) / SIDE);
    const [x0, x1, y0, y1] = [first(cols), last(cols), first(rows), last(rows)], w = (x1 - x0 + 1) * SIDE, sheets = [];
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) sheets.push(lit(x, y, 'is').then(s => [x - x0, y - y0, s]));
    const grey = new Float32Array(w * (y1 - y0 + 1) * SIDE), known = new Uint8Array(grey.length);
    for (const [x, y, s] of await Promise.all(sheets)) if (s) for (let i = 0; i < SIDE; i++) { const from = i * SIDE, to = (y * SIDE + i) * w + x * SIDE; grey.set(s.grey.subarray(from, from + SIDE), to); known.set(s.known.subarray(from, from + SIDE), to); }
    const seen = new Float32Array(n * n), sure = new Float32Array(n * n);
    let sum = 0, some = 0;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const e = (j + .5) * cell - half, m = half - (i + .5) * cell, c = col(e, m) - x0 * SIDE, r = row(e, m) - y0 * SIDE, a = c | 0, b = r | 0, k = b * w + a, u = c - a, v = r - b;
      if (!(known[k] && known[k + 1] && known[k + w] && known[k + w + 1])) continue;
      sum += seen[i * n + j] = (grey[k] * (1 - u) + grey[k + 1] * u) * (1 - v) + (grey[k + w] * (1 - u) + grey[k + w + 1] * u) * v; sure[i * n + j] = 1; some++;
    }
    if (some < .2 * n * n) return null;
    for (let k = 0; k < n * n; k++) if (!sure[k]) seen[k] = sum / some;
    const h = n / 2, coarse = new Float32Array(h * h), firm = mean(sure, n, 3);
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) coarse[(i >> 1) * h + (j >> 1)] += seen[i * n + j] / 4;
    const curve = smooth({n: h, z: coarse, gap: new Uint8Array(h * h), cell: 2 * cell}).z, lacks = seen.map((v, k) => firm[k] > .999 ? (v - curve[k]) / GAIN : 0);
    const across = f => { const o = new Float32Array(n * n), s = 1 / (2 * cell * Math.SQRT2); for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const k = i * n + j; o[k] = s * ((j < n - 1 ? f[k + 1] : 0) - (j ? f[k - 1] : 0) + (i < n - 1 ? f[k + n] : 0) - (i ? f[k - n] : 0)); } return o; };
    const HOLD = .6 ** 2, dot = (a, b) => { let t = 0; for (let k = 0; k < a.length; k++) t += a[k] * b[k]; return t; }, more = new Float32Array(n * n), rest = across(lacks).map(v => -v), way = rest.slice();
    for (let go = 0, was = dot(rest, rest); go < 12 && was > 1e-9; go++) {
      const q = across(across(way)); for (let k = 0; k < q.length; k++) q[k] = HOLD * way[k] - q[k];
      const step = was / dot(way, q); for (let k = 0; k < q.length; k++) { more[k] += step * way[k]; rest[k] -= step * q[k]; }
      const now = dot(rest, rest); for (let k = 0; k < q.length; k++) way[k] = rest[k] + now / was * way[k];
      was = now;
    }
    return {...g, z: g.z.map((v, k) => v + more[k])};
  }
  // get: gives the squares of the web map (level 15) that lie wholly inside LAKI II, row by row
  const told = get => { let had; west = () => had ??= get().catch(e => { had = null; throw e; }); };
  return {lit, flown, paint, sharpen, told};
})();
