/* The ground from close by. LAKI III was measured twice a metre and the scanner reads it in cells of 2 m. The relief pictures that RO-LiDAR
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
  const SIDE = 256, WORLD = 20037508.342789244, POINT = 2 * WORLD / 2 ** 17 / SIDE, GAIN = 209, MOST = 6, KEPT = 200;      // GAIN: greys for a slope of 1; MOST: pictures asked for at a time
  const COUNTIES = {DJ: [22.767, 43.663, 24.281, 44.753], MH: [21.735, 43.912, 23.673, 45.29], GJ_917: [22.516, 44.532, 23.883, 45.377], CS_917: [21.228, 44.525, 22.789, 45.713]};
  const had = new Map(), line = [];
  let asked = 0;

  async function picture(county, x, y) {
    if (asked < MOST) asked++; else await new Promise(go => line.push(go));
    try {
      const r = await fetch(`https://tiles.arcgis.com/tiles/wCvLzGFkz06gCfBg/arcgis/rest/services/${county}/MapServer/tile/17/${y}/${x}`);
      if (!r.ok) return null;
      const image = await createImageBitmap(await r.blob()), sheet = document.createElement('canvas');
      sheet.width = sheet.height = SIDE;
      const pen = sheet.getContext('2d', {willReadFrequently: true});
      pen.drawImage(image, 0, 0);
      return pen.getImageData(0, 0, SIDE, SIDE).data;
    } finally { line.length ? line.shift()() : asked--; }
  }
  // one square of the map: its greys, and 1 where there are any
  async function made(x, y) {
    const lon = v => (v * SIDE * POINT / WORLD - 1) * 180, lat = v => Math.atan(Math.sinh(Math.PI * (1 - v * SIDE * POINT / WORLD))) * 180 / Math.PI;
    const grey = new Uint8Array(SIDE * SIDE), known = new Uint8Array(SIDE * SIDE);
    let left = SIDE * SIDE;
    for (const [county, [w, s, e, n]] of Object.entries(COUNTIES)) {
      if (!left || lon(x + 1) < w || lon(x) > e || lat(y) < s || lat(y + 1) > n) continue;
      const d = await picture(county, x, y);
      if (d) for (let k = 0; k < grey.length; k++) if (!known[k] && d[4 * k + 3] > 127) { grey[k] = d[4 * k]; known[k] = 1; left--; }
    }
    return left < SIDE * SIDE ? {grey, known, whole: !left} : null;
  }
  function lit(x, y) {
    const key = x + ',' + y, it = had.get(key) || made(x, y).catch(() => { had.delete(key); return null; });      // what did not come is asked for again
    had.delete(key); had.set(key, it);
    if (had.size > KEPT) had.delete(had.keys().next().value);
    return it;
  }

  // The relief of one square of the map, coloured as the scanner colours it (see pictures.py). g: the heights around, in cells of 2 m;
  // inside: whether a point, in metres east and north of the middle of g, was scanned.
  function paint(g, light, x, y, inside) {
    const {n, z, gap, map: [X, Y, Xe, Ye, Xn, Yn]} = g, t = mean(z, n, 1), wide = mean(t, n, 15), above = t.map((v, k) => v - wide[k]), usual = mean(above.map(v => v * v), n, 31), slope = new Float32Array(n * n), rough = new Float32Array(n * n);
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
      const colour = of(tint), up = Math.max(0, colour), down = Math.max(0, -colour), lamp = Math.max(.15, Math.min(1, .62 + (of(slope) + fine[p]) * .504 / (2.2 * Math.sqrt(of(uneven) + restless[p] + .0009)))) * 1.25, plain = 200 * (1 - up - down);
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
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) sheets.push(lit(x, y).then(s => [x - x0, y - y0, s]));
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
  return {lit, paint, sharpen};
})();
