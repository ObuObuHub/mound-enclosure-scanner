/* What lies under the scans, over the whole country. The relief, as RO-LiDAR GeoQuickView (A. Hegyi, arXiv:2606.08876) shows the
   terrain models that ANCPI has published: at each place the finest, and where it has a gap, the next one. The old military maps of
   geo-spatial.org (eHarta) and Culturalia, one over another in the same way, and the map of Wallachia of 1864. And the names of towns and villages. */
const country = (() => {
  const SIDE = 256, WORLD = 20037508.342789244, MOST = 6, KEPT = 80, LEVEL = 155, CLEAR = 1.8, STRONG = 56, LEAST = .0025, AFAR = 10, BORDER = 12;      // MOST: pictures asked for at a time; LEVEL: the grey of level ground; CLEAR, STRONG, LEAST: see `strength`; AFAR: below this zoom the country is seen from afar, below BORDER it ends at its border
  const ALL = [-WORLD, -WORLD, WORLD, WORLD], meet = (a, b) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1], place = ({z, x, y}) => { const s = 2 * WORLD / 2 ** z; return [x * s - WORLD, WORLD - (y + 1) * s, (x + 1) * s - WORLD, WORLD - y * s]; };

  // ── where each resolution is ──
  let zones = null;
  function know(all) {
    zones = all.features.map(f => ({kind: f.properties.lidar, rings: f.geometry.coordinates.flat().map(r => {
      const line = r.map(([lon, lat]) => [lon / 180 * WORLD, Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360)) / Math.PI * WORLD]), xs = line.map(p => p[0]), ys = line.map(p => p[1]);
      return {line, box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]};
    })}));
  }
  const within = (zone, x, y) => zone.rings.reduce((t, {line, box}) => {
    if (y > box[1] && y < box[3] && x < box[2]) for (let i = 0, j = line.length - 1; i < line.length; j = i++) if (line[i][1] > y !== line[j][1] > y && x < line[i][0] + (y - line[i][1]) * (line[j][0] - line[i][0]) / (line[j][1] - line[i][1])) t = !t;
    return t;
  }, false);
  const reaches = (zone, box) => within(zone, (box[0] + box[2]) / 2, (box[1] + box[3]) / 2) || zone.rings.some(r => meet(r.box, box) && r.line.some((p, i) => { const q = r.line[i ? i - 1 : r.line.length - 1]; return meet([Math.min(p[0], q[0]), Math.min(p[1], q[1]), Math.max(p[0], q[0]) + 1, Math.max(p[1], q[1]) + 1], box); }));

  // ── the pictures of other servers ──
  // from each server only a few at a time, first what was asked for last: that is what the map shows now
  const queue = () => { const line = []; let asked = 0; return async job => { if (asked < MOST) asked++; else await new Promise(go => line.push(go)); try { return await job(); } finally { line.length ? line.pop()() : asked--; } }; };
  const had = new Map(), lidar = queue(), old = queue();
  const blank = () => { const sheet = document.createElement('canvas'), pen = sheet.getContext('2d', {willReadFrequently: true}); sheet.width = sheet.height = SIDE; return {sheet, pen}; };
  async function read(s, {z, x, y}) {
    const r = await fetch(s.address(z, x, y), {signal: AbortSignal.timeout(30000)});
    if (!r.ok) { if (r.body) r.body.cancel(); if (r.status === 404 || r.status === 400) return null; throw new Error(`${s.name} ${r.status}`); }
    const image = await createImageBitmap(await r.blob()), {sheet, pen} = blank(); pen.drawImage(image, 0, 0); image.close();
    return {sheet, pen, data: pen.getImageData(0, 0, SIDE, SIDE)};
  }
  // `s`: a source: {name, first, last, box, queue, address, clean, lost}, or with `drawn` in place of the last three, one that draws its squares itself; `gain` and `flown`: see LAYERS
  async function brought(s, {z, x, y}) {
    if (s.drawn) return s.drawn({z, x, y});
    const missed = e => { console.warn(s.name, e.message); return null; }, steepness = s.gain ? strength(s.gain, {z, x, y}).catch(missed) : null, own = s.flown && z > 13 ? await detail.flown(z, x, y).catch(missed) : null;
    if (own) { const {sheet, pen} = blank(), {lean} = own, data = new ImageData(SIDE, SIDE), d = data.data, strong = await steepness; for (let k = 0; k < lean.length; k++) { d[4 * k] = d[4 * k + 1] = d[4 * k + 2] = tone(lean[k] * (strong ? strong[k] : CLEAR * s.gain)); d[4 * k + 3] = 255; } pen.putImageData(data, 0, 0); return sheet; }
    const [it, strong] = await Promise.all([read(s, {z, x, y}), steepness]); if (!it) return null;
    const {sheet, pen, data} = it; s.clean(data.data, z < AFAR, strong); pen.putImageData(data, 0, 0);
    if (s.lost) { pen.globalCompositeOperation = 'destination-out'; pen.fill(shape(s.lost, place({z, x, y}))); pen.globalCompositeOperation = 'source-over'; }
    return sheet;
  }
  function picture(s, c, signal) {
    signal.throwIfAborted();                              // the map has moved on
    const key = [s.name, c.z, c.x, c.y].join(), before = had.get(key), it = before || {wanted: []};
    it.wanted.push(signal);
    if (!before) {
      it.sheet = s.queue(async () => {
        if (it.wanted.every(w => w.aborted)) { had.delete(key); signal.throwIfAborted(); }
        try { return await brought(s, c); } catch (e) { return brought(s, c); }          // a second time, if the network has failed
      });
      it.sheet.catch(() => had.delete(key));
    }
    had.delete(key); had.set(key, it);
    if (had.size > KEPT) had.delete(had.keys().next().value);
    return it.sheet;
  }
  // Sources drawn on one square of the map, each under those before it, until no gap is left; closer than the last pictures of one, a part of them.
  async function draw(pen, c, sources, here, signal, shown) {
    const box = place(c), afar = c.z < AFAR, N = 64, spots = [...Array(N * N).keys()].map(i => [(i % N + .5) / N, ((i / N | 0) + .5) / N]), land = here && ground(box), inland = here && land.getContext('2d').getImageData(0, 0, SIDE, SIDE).data, dot = ([u, v]) => 4 * ((v * SIDE | 0) * SIDE + (u * SIDE | 0)) + 3;
    pen.globalCompositeOperation = 'destination-over';
    for (const s of sources) {
      if (c.z < s.first || !meet(s.box, box)) continue;
      const at = Math.min(s.last, c.z), k = 2 ** (c.z - at), part = SIDE / k, sheet = await picture(s, {z: at, x: Math.floor(c.x / k), y: Math.floor(c.y / k)}, signal);
      if (!sheet) continue;
      pen.drawImage(sheet, (c.x % k) * part, (c.y % k) * part, part, part, 0, 0, SIDE, SIDE);
      const d = pen.getImageData(0, 0, SIDE, SIDE).data, whole = afar ? d.every((v, i) => i % 4 < 3 || v > 250) : !spots.some(s => d[dot(s)] <= 250 && (!here || inland[dot(s)] > 128));
      if (c.z < BORDER && here) { pen.globalCompositeOperation = 'destination-in'; pen.drawImage(land, 0, 0); pen.globalCompositeOperation = 'destination-over'; }
      shown();
      if (whole) return;
    }
  }
  const shape = (rings, box) => { const path = new Path2D(), size = SIDE / (box[2] - box[0]); rings.forEach(r => { r.forEach(([X, Y], i) => path[i ? 'lineTo' : 'moveTo']((X - box[0]) * size, (box[3] - Y) * size)); path.closePath(); }); return path; };
  // the country in one square: the models and the maps reach beyond the border, over the sea too, but it ends where there is something to scan
  function ground(box) {
    const sheet = document.createElement('canvas'), ink = sheet.getContext('2d', {willReadFrequently: true});
    sheet.width = sheet.height = SIDE; ink.lineWidth = Math.max(3, 500 * SIDE / (box[2] - box[0]));
    zones.forEach(z => { const land = shape(z.rings.map(r => r.line), box); ink.fill(land, 'evenodd'); ink.stroke(land); });             // each by itself, for some lie over others; the line closes the seams between them, up to 500 m of the web map
    return sheet;
  }
  // A layer of the map. `sources`: those of one square, given its zoom and the zones it meets; `hidden`: whether something lies over it, so that nothing of it would be seen.
  const Layer = L.GridLayer.extend({
    // the pictures as dense as the screen can show, but never many more
    _setView(centre, zoom, ...more) { this._aim = zoom; L.GridLayer.prototype._setView.call(this, centre, zoom, ...more); this._aim = null; },
    _clampZoom(zoom) { return Math.max(7, Math.min(17, Math.round((this._aim ?? zoom) + Math.log2(Math.max(1, Math.min(2, devicePixelRatio))) - .25))); },
    createTile(c, done) {
      const {ready, hidden, sources} = this.options, tile = document.createElement('canvas'), stop = tile.stop = new AbortController(), box = place(c);
      let told = false; const tell = e => { if (!told) { told = true; done(e, tile); } };
      tile.width = tile.height = SIDE;
      ready.then(() => {
        const here = zones && zones.filter(z => reaches(z, [box[0] - 250, box[1] - 250, box[2] + 250, box[3] + 250]));       // with the seam beside it
        tile.covered = !!hidden && hidden(box);
        if (tile.covered || here && !here.length && c.z < AFAR) return;
        return draw(tile.getContext('2d', {willReadFrequently: true}), c, sources(c.z, here), here, stop.signal, () => tell(null));
      }).then(() => tell(null), e => { if (!stop.signal.aborted) { console.error(e); tell(e); } });
      return tile;
    },
    uncover() { Object.keys(this._tiles).forEach(k => { if (this._tiles[k].el.covered) this._removeTile(k); }); this._update(); },        // what lay over them is gone
    _initTile(tile) { L.GridLayer.prototype._initTile.call(this, tile); tile.style.width = tile.style.height = SIDE + 1 + 'px'; }        // they overlap by a pixel: no lines between them at any zoom
  });
  const layer = options => new Layer({maxZoom: 20, ...options}).on('tileunload', e => e.tile.stop.abort());

  // ── the relief ──
  const ANCPI = 'wCvLzGFkz06gCfBg', LAKI2 = 'Q2Kmg0bQDn3rySgn';
  // resolution (see resolution.geojson), owner, name, first and last zoom, its own grey of level ground, how many greys a slope of 1 towards the lamp adds, west, south, east, north on the web map; the finest first
  const LAYERS = [
    ['0.5', ANCPI, 'DJ', 9, 17, 146, 209, 2534429, 5413480, 2702920, 5582776], ['0.5', ANCPI, 'MH', 9, 17, 146, 209, 2419519, 5451858, 2635249, 5667230],
    ['0.5', ANCPI, 'GJ_917', 9, 17, 146, 209, 2506516, 5548137, 2658631, 5681032], ['0.5', ANCPI, 'CS_917', 9, 17, 203, 209, 2363105, 5547032, 2536873, 5734474],
    ['0.5', LAKI2, 'AR', 0, 18, 146, 153, 2300693, 5757244, 2534346, 5893426], ['0.5', LAKI2, 'BH', 0, 18, 146, 153, 2378690, 5837905, 2541349, 6042721],
    ['0.5', LAKI2, 'HD', 0, 18, 146, 153, 2484550, 5657254, 2627692, 5839140], ['0.5', LAKI2, 'AB', 0, 18, 146, 153, 2522469, 5691135, 2651848, 5875678],
    ['1+5', ANCPI, '1m', 0, 16, 162, 223, 2256518, 5471886, 3239565, 6207361], ['2+5', ANCPI, 'Ro2m', 0, 16, 160, 319, 2421523, 5374448, 3257899, 6073643],
    ['3', LAKI2, 'Banat_3_5_H_tif', 0, 17, 146, 209, 2229378, 5510365, 2566688, 5848509], ['5', ANCPI, 'Ro5m', 7, 15, 160, 364, 2185516, 5368437, 3380288, 6133466]
  ].map(([kind, owner, name, first, last, level, gain, ...box]) => ({kind, name, first, last, box, queue: lidar, level, gain, flown: owner === LAKI2 && kind === '0.5', clean: (d, afar, strong) => evened(d, level, gain, afar, strong), address: (z, x, y) => `https://tiles.arcgis.com/tiles/${owner}/arcgis/rest/services/${name}/MapServer/tile/${z}/${y}/${x}`}));
  const WIDE = LAYERS.filter(l => ['1m', 'Ro2m', 'Ro5m'].includes(l.name));      // together the whole country; from afar they are enough
  const tone = t => { const most = t < 0 ? LEVEL - 20 : 95; return LEVEL + most * Math.tanh(t / most); };
  // How strong the relief is drawn: at each point of a square, the greys for a slope of 1 towards the lamp. From afar everywhere the same, CLEAR times what the picture has; from zoom 11 to 13
  // it comes to follow how steep the land around is (`steep`), so that a low mound shows on a plain and no mountain side is burnt. STRONG: greys for a slope as steep as is usual there; LEAST: what a plain still counts as.
  async function strength(gain, {z, x, y}) {
    const by = Math.min(1, (z - 11) / 2); if (by <= 0) return null;
    const at = Math.max(10, Math.min(12, z - 3)), k = 2 ** (z - at), r = Math.max(3, Math.round(24 / k)), left = Math.floor(x * SIDE / k) - 2 * r - 1, top = Math.floor(y * SIDE / k) - 2 * r - 1, n = Math.ceil(SIDE / k) + 4 * r + 3, sum = new Float32Array(n * n), some = new Float32Array(n * n), jobs = [];
    for (let b = Math.floor(top / SIDE); b * SIDE < top + n; b++) for (let a = Math.floor(left / SIDE); a * SIDE < left + n; a++) jobs.push(steep(at, a, b).then(t => {
      for (let i = Math.max(0, b * SIDE - top); i < Math.min(n, (b + 1) * SIDE - top); i++) for (let j = Math.max(0, a * SIDE - left); j < Math.min(n, (a + 1) * SIDE - left); j++) { const v = t[(top + i - b * SIDE) * SIDE + left + j - a * SIDE]; if (v >= 0) { sum[i * n + j] = v; some[i * n + j] = 1; } }
    }));
    await Promise.all(jobs);
    const [u, v] = [sum, some].map(f => mean(mean(f, n, r), n, r)), f = u.map((t, q) => (STRONG / Math.sqrt((v[q] > 1e-6 ? t / v[q] : 0) + LEAST)) ** by * (CLEAR * gain) ** (1 - by)), out = new Float32Array(SIDE * SIDE);
    for (let i = 0, o = 0; i < SIDE; i++) { const c = (y * SIDE + i + .5) / k - .5 - top, a = c | 0, q = c - a; for (let j = 0; j < SIDE; j++, o++) { const d = (x * SIDE + j + .5) / k - .5 - left, b = d | 0, p = d - b, m = a * n + b; out[o] = (f[m] * (1 - p) + f[m + 1] * p) * (1 - q) + (f[m + n] * (1 - p) + f[m + n + 1] * p) * q; } }
    return out;
  }
  // the slopes towards the lamp, squared, on one square of the three models that have the whole country together; -1 where there are none. At these zooms a slope of 1 adds about as much in all three: BROAD.
  const steeps = new Map(), broad = queue(), BROAD = 370;
  function steep(z, x, y) {
    const key = [z, x, y].join(), it = steeps.get(key) || broad(async () => {
      const box = place({z, x, y}), here = zones && zones.filter(q => reaches(q, box)), out = new Float32Array(SIDE * SIDE).fill(-1);
      for (const s of WIDE) {
        if (!meet(s.box, box) || here && s.kind !== '5' && !here.some(q => q.kind === s.kind || q.kind === '0.5')) continue;
        const got = await read(s, {z, x, y}).catch(() => read(s, {z, x, y})); if (!got) continue;
        const d = got.data.data, has = k => d[4 * k + 3] === 255; let left = 0;
        for (let i = 0, k = 0; i < SIDE; i++) for (let j = 0; j < SIDE; j++, k++) if (out[k] < 0) { if (!has(k) || i && !has(k - SIDE) || i < SIDE - 1 && !has(k + SIDE) || j && !has(k - 1) || j < SIDE - 1 && !has(k + 1)) left++; else out[k] = ((d[4 * k] - s.level) / BROAD) ** 2; }
        if (!left) break;
      }
      return out;
    });
    if (!steeps.has(key)) it.catch(() => steeps.delete(key));
    steeps.delete(key); steeps.set(key, it); if (steeps.size > 40) steeps.delete(steeps.keys().next().value);
    return it;
  }
  // Level ground gets the same grey in all of them. The pictures darken along the edge of a gap, and those from afar are dotted with black.
  function evened(d, level, gain, afar, strong) {
    const n = SIDE * SIDE, known = new Uint8Array(n), grey = new Uint8Array(n), same = Uint8ClampedArray.from({length: 256}, (_, v) => tone(CLEAR * (v - level)));
    for (let k = 0; k < n; k++) { known[k] = d[4 * k + 3] === 255; grey[k] = d[4 * k]; }
    for (let i = 0, k = 0; i < SIDE; i++) for (let j = 0; j < SIDE; j++, k++) {
      if (!known[k] || i && !known[k - SIDE] || i < SIDE - 1 && !known[k + SIDE] || j && !known[k - 1] || j < SIDE - 1 && !known[k + 1]) { d[4 * k + 3] = 0; continue; }
      let v = grey[k];
      if (afar && Math.abs(v - level) > 40) {
        const near = [];
        for (let a = Math.max(0, i - 1); a < Math.min(SIDE, i + 2); a++) for (let b = Math.max(0, j - 1); b < Math.min(SIDE, j + 2); b++) if (known[a * SIDE + b]) near.push(grey[a * SIDE + b]);
        const usual = near.sort((a, b) => a - b)[near.length >> 1]; if (Math.abs(v - usual) > 40) v = usual;
      }
      d[4 * k] = d[4 * k + 1] = d[4 * k + 2] = strong ? tone((v - level) / gain * strong[k]) : same[v];
    }
  }
  const relief = options => layer({...options, sources: (z, here) => z < AFAR ? WIDE : here ? LAYERS.filter(l => here.some(k => k.kind === l.kind || l.kind === '5')) : LAYERS});       // the 5 m model has the whole country, the seams too

  // ── the old maps ──
  // `gap`: how wide a black patch is on them only where a sheet is missing; `lost`: where they are blank
  const sheets = (name, last, gap, lost) => ({name, first: 0, last, lost, box: ALL, queue: old, clean: (d, afar) => opened(d, afar, gap), address: (z, x, y) => `https://services.geo-spatial.org/geoserver/gwc/service/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=eharta:${name}&STYLE=&TILEMATRIXSET=EPSG:900913&TILEMATRIX=EPSG:900913:${z}&TILEROW=${y}&TILECOL=${x}&FORMAT=image/jpeg`});
  const square = (w, s, e, n) => [[w, s], [e, s], [e, n], [w, n]];
  // one of the large pictures in which some maps are kept; null where there is none
  function part(url) {
    const it = cut.get(url) || fetch(url, {signal: AbortSignal.timeout(30000)}).then(async r => { if (r.ok) return createImageBitmap(await r.blob()); if (r.body) r.body.cancel(); if (r.status === 404) return null; throw new Error(`${url} ${r.status}`); });
    if (!cut.has(url)) it.catch(() => cut.delete(url));
    cut.delete(url); cut.set(url, it); if (cut.size > 20) cut.delete(cut.keys().next().value);
    return it;
  }
  // Two maps are kept whole, each sheet cut at its frame and all of them joined: the Romanian plans 1:20,000 (from the sheets of eHarta) and the topographic map 1:25,000 (from those of Culturalia). Squares of 1024 dots at zooms 14,
  // 12, 10, 8 and 6, as fine as those of 256 two zooms closer. Each lies in several places, from west to east: `from`, the column of zoom 14 where each begins. `bits`: the squares of zoom 12 that have something on them, a bit each, row by
  // row; `grid`: the first column and row, how many columns and rows.
  function joined(name, tiles, from, grid, bits) {
    const have = atob(bits), kept = (at, X, Y) => {
      const s = 2 ** (12 - at), n = Math.max(1, s), a = Math.floor(X * s) - grid[0], b = Math.floor(Y * s) - grid[1];
      for (let j = Math.max(0, b); j < Math.min(grid[3], b + n); j++) for (let i = Math.max(0, a); i < Math.min(grid[2], a + n); i++) { const q = j * grid[2] + i; if (have.charCodeAt(q >> 3) >> (q & 7) & 1) return true; }
      return false;
    };
    return {name, first: 0, last: 16, box: ALL, queue: job => job(), async drawn({z, x, y}) {
      const at = 2 * Math.ceil(z / 2) - 2, k = 2 ** (at + 2 - z), X = x * k >> 2, Y = y * k >> 2;
      if (!kept(at, X, Y)) return null;
      const image = await part(`https://obuobuhub.github.io/${tiles}-${Math.max(1, from.filter(v => v <= X * 2 ** (14 - at)).length)}/${at}/${X}/${Y}.avif`); if (!image) return null;
      const {sheet, pen} = blank(); pen.imageSmoothingQuality = 'high'; pen.drawImage(image, x * k % 4 * SIDE, y * k % 4 * SIDE, k * SIDE, k * SIDE, 0, 0, SIDE, SIDE);
      return sheet;
    }};
  }
  const plans = joined('1:20,000', 'romania-20k-tiles', [9108, 9212, 9248, 9284, 9324, 9360, 9404, 9456], [2277, 1418, 111, 79], 'AAAAAAAAAAAAHwAAAAAAAAAAAAAAAIAPAAAAAAAAAAAAAAAA+B8AAAAAAAAAwAcAAAD/fwAAAAAAAAD8fwAAgP8/AAAAAAAAAP4/AADA/x8AAAAAAADA////8P//DwAAAAAAAOD//3////8HAAAAAAAA////v////wMAAAAAAPD/////////AQAAAAAA+P////////8DAAAAAAD8/////////wEAAAAAAP7/////////AAAAAAAA//////////8BAAAAAOD//////////wAAAAAA8P////////9/AAAAAAD4//////f//z8AAAAAAP//////////HwAAAACA//////////8PAAAAAMD//////////38AAAAA+P//////////PwAAAAD8//////////9/AAAAAP7//////////z8AAAAA////////////BwAAAID///////////8PAAAA8P//9////////wcAAAD4////////////AwAAAPz///////////8HAAAA/v///////////wMAAMD/////////////AQAA4P////////////8AAADw////////////fwAAAPj///////////8/AAAA/P///////////x8AAPz/////////////DwAA/v////////////8BAPD//////////////wAA+P////////////9/AAD8/////////////z8AAP7/////////////HwAA//////////////8HAAD+/////////////x8AAPj/////////gf//DwAA/P/////////A//8HAAD+////////f+D//wEAAP//////////8///AACA/////wfv///5/38AAMD/////A8D/+///PwAA4P////8B4P/9//8f+APw//9/AAD8//v//z//AeD//wMAAP7z3f///88fwP//AQD+/////////w8A//8AAP//////////B4D/fwCA3/////////8BwP+//8Hv/////////wDg/9////////////9/APD/4////////////z8A+P/x////////////HwD8//v///////////8DAP7//f///7//////fwAA/P////////////8/AAD4/////////////wMAAID///////////9/AAAAwP///////////z8AAADg////////////HwAAAAD///////////8DAAAAgP///////////wEAAADA////////////AAAAAID//////////38AAAAAAP//////////PwAAAACA////7/////8fAAAAAMD//////w/+/w8AAAAA4P////9/APj/BwAAAADw/////T8AwP8BAAAAAPj/////BwCA/wAAAAAA4Pv///8AAMB/AAAAAAAAAL//PwAAAD4AAAAAAAAAgP8fAAAAAAAAAAAAAAAA+AAAAAAAAAA=');
  const topo = joined('1:25,000', 'romania-25k-tiles', [9112, 9208, 9240, 9272, 9304, 9340, 9376, 9412, 9460], [2278, 1418, 109, 78], 'AAAAAAAAAAAADwAAAAAAAAAAAAAAAP4HAAAAAAAAADgAAADA/wEAAAAAAAAABwAAAPg/AAAAAAAAAPwfAACA/x8AAAAAAADg//8f/P//AwAAAAAAAPz//4P//38AAAAAAADA/////f//DwAAAAAAgP////////8DAAAAAADw////////fwAAAAAAgP////////8PAAAAAADw/////////wMAAAAAAP////////9/AAAAAADg/////////w8AAAAAAPz/////////BwAAAADg//////////8AAAAAAPz/////////HwAAAADA//////////8fAAAAAPj//////////wMAAACA////////////AAAAAPD//////////x8AAAAA/v//////////BwAAAPD///////////8AAAAA/v//////////HwAAAMD///////////8DAAAA/P///////////wEAAID///////////8/AAAA8P///////////wcAAID/////////////AAAA8P///////////x8AAAD+////////////BwAAwP////////////8AAAD8////////////HwAA+P////////////8BAAD/////////////PwCA//////////////8HAPD//////////////wAA/v////////////8fAMD//////////////wAA+P////////////8fAAD//////////////wcAAP//////////////AQDA/////////////z8AAPj/////////////BwAA/P////////////8AAID///////8A/P//HwAA8P//////H4D///8DAAD+//////8D+P///wB/wP//////D8D///8f/h/w/////z8A+P///8P/A/7/////////////+3+A////////////////D8D///////////////8BwP//////////////PwD+//////////////8HwP///////////////wD4//////////////8fAP///////////////wHg//////////////8/APz//////////////wcA/P////////////8DAAD+////////////HwAAwP////////////8DAACA////////////fwAAAPD///////////8HAAAAwP//////////fwAAAAD4//////////8PAAAAAP///////////wEAAACA//////////8/AAAAAOD//////////wcAAAAA/P//////////AAAAAAD+/////3/4/x8AAAAA8P////8fAPD/AwAAAAD+/////wEA8B8AAAAAwP////8/AAD+AwAAAADg8////wEAgH8AAAAAAADg//8fAACADwAAAAAAAAAAfAAAAAAAAA==');
  const soviet = sheets('mozaic_soviet_50k', 15, 8, [[[2925000, 6133610], [3010000, 6131850], [3010000, 6170000], [2925000, 6170000]], [[2800000, 5414000], [2870000, 5413610], [2870000, 5390000], [2800000, 5390000]]]);
  const wide = sheets('mozaic_soviet100k', 14, 8, [square(2448600, 6051100, 2505100, 6107300), square(2726900, 5413500, 2783400, 5465900)]);
  const austrian = sheets('mozaic_austrian_200k', 13, 2, [square(2987370, 6023907, 3100248, 6193804)]);
  // Wallachia, printed by C. Szathmári in 1864 from the Austrian survey of 1855-1859. Mihai Ilie has put its sheets together and cut them into tiles, at the closest of 8 levels one of PART dots. FIT: where a point of the web map
  // lies on it, in dots, within 2 m of what its own projection gives (Cassini-Soldner from the observatory of Sibiu: Timar, Bartos-Elekes). EDGE: where its drawing ends, in 64 dots; around it the paper is empty.
  const PART = [919, 614], CLOSEST = 7, FIT = [[47587.03, 27588.27], [-596.07, -43141.83], [-0.38, 706.15], [0.45, 0.34], [43190.89, -599.46], [-1421.99, -0.6], [-0.85, 1.36], [-9.93, -715.3], [-0.35, -0.67], [-7.88, -0.46]];
  const EDGE = '40,397 81,430 111,439 117,452 114,458 105,459 81,445 62,469 40,474 56,527 67,540 92,550 91,570 98,578 116,581 159,616 184,618 172,635 149,644 135,668 132,689 149,709 194,723 217,716 230,703 284,703 323,724 386,733 458,757 465,766 525,762 536,756 544,767 640,767 664,758 685,767 686,767 698,755 712,761 724,782 739,784 748,794 767,788 827,789 846,770 895,757 896,743 914,728 926,732 941,722 953,700 951,688 978,654 1037,635 1078,637 1154,602 1170,606 1203,592 1223,590 1254,604 1277,599 1311,608 1323,587 1348,586 1355,569 1391,564 1407,549 1421,548 1445,522 1471,472 1467,444 1454,426 1450,395 1431,380 1424,365 1429,360 1445,365 1468,351 1478,330 1483,285 1472,271 1468,248 1482,235 1468,202 1479,187 1458,155 1458,139 1435,120 1401,123 1344,97 1323,102 1313,90 1298,89 1278,56 1250,51 1226,22 1206,22 1175,3 1155,1 1131,1 1101,47 1064,58 1035,14 1024,12 1013,30 1019,46 1006,67 981,68 971,78 958,78 938,107 903,102 889,127 861,119 850,104 835,100 830,108 804,113 769,151 761,132 748,128 738,104 726,100 720,86 650,82 645,77 615,77 528,85 460,110 431,102 413,126 386,123 375,130 357,111 325,110 328,130 320,142 328,157 325,164 270,171 262,182 245,181 235,188 139,189 96,199 79,213 70,239 91,257 50,296 43,340 27,358'.split(' ').map(p => p.split(',').map(v => v * 64)), drawing = {rings: [{line: EDGE, box: [0, 1].flatMap(k => EDGE.map(p => p[k])).reduce((b, v, i) => { const k = i < EDGE.length ? 0 : 1; b[k] = Math.min(b[k], v); b[k + 2] = Math.max(b[k + 2], v); return b; }, [Infinity, Infinity, 0, 0])}]}, cut = new Map();
  const dots = (x, y) => { const a = (x - 2.81e6) / 3e5, b = (y - 5.56e6) / 3e5, by = [1, b, b * b, b ** 3, a, a * b, a * b * b, a * a, a * a * b, a ** 3]; return [0, 1].map(k => by.reduce((t, v, i) => t + v * FIT[i][k], 0)); };
  function piece(level, i, j) {
    const k = 2 ** (CLOSEST - level), at = [i * PART[0] * k, j * PART[1] * k];
    if (!reaches(drawing, [...at, at[0] + PART[0] * k, at[1] + PART[1] * k])) return null;
    return part(`https://iliemihai.github.io/harta-1864/t/${level}/${i}_${j}.webp`).then(image => image && {image, at, k});
  }
  async function drawn(c) {
    const [w, s, e, n] = place(c), o = dots(w, n), p = dots(e, n), q = dots(w, s), r = dots(e, s), sheet = document.createElement('canvas'), pen = sheet.getContext('2d', {willReadFrequently: true});
    const [a, b, d, f] = [p[0] - o[0], p[1] - o[1], q[0] - o[0], q[1] - o[1]].map(v => v / SIDE), whole = a * f - b * d, level = Math.max(0, CLOSEST - Math.max(0, Math.round(Math.log2(a)))), jobs = [];
    const [from, to] = [Math.min, Math.max].map(most => [0, 1].map(k => Math.floor(most(o[k], p[k], q[k], r[k]) / PART[k] / 2 ** (CLOSEST - level))));
    for (let i = from[0]; i <= to[0]; i++) for (let j = from[1]; j <= to[1]; j++) jobs.push(piece(level, i, j));
    sheet.width = sheet.height = SIDE; pen.imageSmoothingQuality = 'high';
    pen.setTransform(f / whole, -b / whole, -d / whole, a / whole, (d * o[1] - f * o[0]) / whole, (b * o[0] - a * o[1]) / whole); pen.clip(new Path2D(`M${EDGE.join('L')}Z`));
    const came = await Promise.all(jobs); if (!came.some(Boolean) && within(drawing, ...dots((w + e) / 2, (s + n) / 2))) throw new Error('1864: no tile');
    came.forEach(t => { if (t) pen.drawImage(t.image, ...t.at, (t.image.width + .5) * t.k, (t.image.height + .5) * t.k); });       // half a dot over the next one: no lines between them
    return sheet;
  }
  const szathmari = {name: '1864', first: 7, last: 15, box: [2459151, 5357088, 3169060, 5765261], queue: old, drawn}, wallachian = ({x, y}) => within(drawing, ...dots(x, y));
  const OLD = {plans: [plans, soviet, wide, austrian], topo: [topo, plans, soviet, wide, austrian], soviet: [soviet, wide, austrian], szathmari: [szathmari, soviet, wide, austrian]};
  function opened(d, afar, gap) {
    const n = SIDE * SIDE, ink = new Uint16Array(n), clear = near => { for (let k = 0; k < n; k++) if (near[k] > 0) d[4 * k + 3] = 0; };
    let some = 0;
    for (let k = 0; k < n; k++) { ink[k] = d[4 * k] + d[4 * k + 1] + d[4 * k + 2]; if (ink[k] < 40) some++; }
    if (!afar) { if (some > 200) clear(mean(mean(ink.map(v => v < 40), SIDE, gap).map(v => v > .985), SIDE, gap + 2)); return; }
    // from afar the strips left between sheets are thin, but longer than anything that is drawn
    const long = new Uint8Array(n);
    for (const [step, next] of [[1, SIDE], [SIDE, 1]]) for (const [least, black] of [[6, k => ink[k] < 80], [20, (k, i) => i > 2 && i < SIDE - 3 && ink[k] < 330 && Math.min(ink[k - 3 * next], ink[k + 3 * next]) > ink[k] + 200]])
      for (let i = 0; i < SIDE; i++) for (let j = 0, run = 0; j <= SIDE; j++) {
        const k = i * next + j * step;
        if (j < SIDE && black(k, i)) { run++; continue; }
        if (run > least) for (let b = 1; b <= run; b++) long[k - b * step] = 1;
        run = 0;
      }
    clear(mean(long, SIDE, 2));
  }
  const military = (which, options) => layer({...options, sources: () => OLD[which]});

  // ── the names: the larger places first, as many as have room ──
  function names(map, {counts, places}, pane) {
    const up = new Map(), all = places.split(';').map(p => { const [name, lat, lon] = p.split(','); return [name, 43 + lat / 1e3, 20 + lon / 1e3]; });
    function lay() {
      const zoom = map.getZoom(), most = zoom < 7.75 ? counts[0] : zoom < 9.75 ? counts[1] : all.length, view = map.getBounds().pad(.05), taken = [], want = new Map();
      for (let i = 0; i < most && taken.length < 80; i++) {
        const [name, lat, lon] = all[i];
        if (!view.contains([lat, lon])) continue;
        const {x, y} = map.latLngToLayerPoint([lat, lon]), w = 14 + 4 * name.length;
        if (taken.some(([a, b, v]) => Math.abs(a - x) < v + w && Math.abs(b - y) < 30)) continue;
        taken.push([x, y, w]); want.set(i, name);
      }
      up.forEach((m, i) => { if (!want.has(i)) { m.remove(); up.delete(i); } });
      want.forEach((name, i) => { if (up.has(i)) return; const text = document.createElement('span'); text.textContent = name; up.set(i, L.marker(all[i].slice(1), {pane, interactive: false, keyboard: false, icon: L.divIcon({className: 'name ' + (i < counts[0] ? 'seat' : i < counts[1] ? 'town' : 'village'), iconSize: [0, 0], html: text})}).addTo(map)); });
    }
    map.on('moveend', lay); lay();
  }
  return {know, relief, military, names, wallachian};
})();
