/* What lies under the scans, over the whole country. The relief, as RO-LiDAR GeoQuickView (A. Hegyi, arXiv:2606.08876) shows the
   terrain models that ANCPI has published: at each place the finest, and where it has a gap, the next one. The old military maps that
   geo-spatial.org has put together (eHarta), one over another in the same way. And the names of towns and villages. */
const country = (() => {
  const SIDE = 256, WORLD = 20037508.342789244, MOST = 6, KEPT = 80, LEVEL = 155, CLEAR = 1.8, AFAR = 10, BORDER = 12;      // MOST: pictures asked for at a time; LEVEL: the grey of level ground; CLEAR: how much stronger low forms are drawn; AFAR: below this zoom the country is seen from afar, below BORDER it ends at its border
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
  // `s`: a source: {name, first, last, box, queue, address, clean, lost}
  async function brought(s, {z, x, y}) {
    const r = await fetch(s.address(z, x, y), {signal: AbortSignal.timeout(30000)});
    if (!r.ok) { if (r.body) r.body.cancel(); if (r.status === 404 || r.status === 400) return null; throw new Error(`${s.name} ${r.status}`); }
    const image = await createImageBitmap(await r.blob()), sheet = document.createElement('canvas'), pen = sheet.getContext('2d', {willReadFrequently: true});
    sheet.width = sheet.height = SIDE; pen.drawImage(image, 0, 0); image.close();
    const data = pen.getImageData(0, 0, SIDE, SIDE);
    s.clean(data.data, z < AFAR); pen.putImageData(data, 0, 0);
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
    const box = place(c), afar = c.z < AFAR, N = 9, spots = [...Array(N * N).keys()].map(i => [(i % N + .5) / N, ((i / N | 0) + .5) / N]).filter(([u, v]) => !here || here.some(z => within(z, box[0] + u * (box[2] - box[0]), box[3] - v * (box[3] - box[1]))));
    pen.globalCompositeOperation = 'destination-over';
    for (const s of sources) {
      if (c.z < s.first || !meet(s.box, box)) continue;
      const at = Math.min(s.last, c.z), k = 2 ** (c.z - at), part = SIDE / k, sheet = await picture(s, {z: at, x: Math.floor(c.x / k), y: Math.floor(c.y / k)}, signal);
      if (!sheet) continue;
      pen.drawImage(sheet, (c.x % k) * part, (c.y % k) * part, part, part, 0, 0, SIDE, SIDE);
      const d = pen.getImageData(0, 0, SIDE, SIDE).data, whole = afar ? d.every((v, i) => i % 4 < 3 || v > 250) : spots.every(([u, v]) => d[4 * ((v * SIDE | 0) * SIDE + (u * SIDE | 0)) + 3] > 250);
      if (c.z < BORDER && here) ended(pen, box);
      shown();
      if (whole) return;
    }
  }
  const shape = (rings, box) => { const path = new Path2D(), size = SIDE / (box[2] - box[0]); rings.forEach(r => { r.forEach(([X, Y], i) => path[i ? 'lineTo' : 'moveTo']((X - box[0]) * size, (box[3] - Y) * size)); path.closePath(); }); return path; };
  // the models and the maps reach beyond the border, over the sea too: the country ends where there is something to scan
  function ended(pen, box) {
    const sheet = document.createElement('canvas'), ink = sheet.getContext('2d'), land = shape(zones.flatMap(z => z.rings.map(r => r.line)), box);
    sheet.width = sheet.height = SIDE; ink.lineWidth = 3; ink.fill(land); ink.stroke(land);             // the line closes the seams between one resolution and the next
    pen.save(); pen.globalCompositeOperation = 'destination-in'; pen.drawImage(sheet, 0, 0); pen.restore();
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
        const here = zones && zones.filter(z => reaches(z, box));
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
  // resolution (see resolution.geojson), owner, name, first and last zoom, its own grey of level ground, west, south, east, north on the web map; the finest first
  const LAYERS = [
    ['0.5', ANCPI, 'DJ', 9, 17, 146, 2534429, 5413480, 2702920, 5582776], ['0.5', ANCPI, 'MH', 9, 17, 146, 2419519, 5451858, 2635249, 5667230],
    ['0.5', ANCPI, 'GJ_917', 9, 17, 146, 2506516, 5548137, 2658631, 5681032], ['0.5', ANCPI, 'CS_917', 9, 17, 203, 2363105, 5547032, 2536873, 5734474],
    ['0.5', LAKI2, 'AR', 0, 18, 146, 2300693, 5757244, 2534346, 5893426], ['0.5', LAKI2, 'BH', 0, 18, 146, 2378690, 5837905, 2541349, 6042721],
    ['0.5', LAKI2, 'HD', 0, 18, 146, 2484550, 5657254, 2627692, 5839140], ['0.5', LAKI2, 'AB', 0, 18, 146, 2522469, 5691135, 2651848, 5875678],
    ['1+5', ANCPI, '1m', 0, 16, 162, 2256518, 5471886, 3239565, 6207361], ['2+5', ANCPI, 'Ro2m', 0, 16, 160, 2421523, 5374448, 3257899, 6073643],
    ['3', LAKI2, 'Banat_3_5_H_tif', 0, 17, 146, 2229378, 5510365, 2566688, 5848509], ['5', ANCPI, 'Ro5m', 7, 15, 160, 2185516, 5368437, 3380288, 6133466]
  ].map(([kind, owner, name, first, last, level, ...box]) => ({kind, name, first, last, box, queue: lidar, clean: (d, afar) => evened(d, level, afar), address: (z, x, y) => `https://tiles.arcgis.com/tiles/${owner}/arcgis/rest/services/${name}/MapServer/tile/${z}/${y}/${x}`}));
  const WIDE = LAYERS.filter(l => ['1m', 'Ro2m', 'Ro5m'].includes(l.name));      // together the whole country; from afar they are enough
  // Level ground gets the same grey in all of them, and low forms are drawn stronger. The pictures darken along the edge of a gap, and those from afar are dotted with black.
  function evened(d, level, afar) {
    const n = SIDE * SIDE, known = new Uint8Array(n), grey = new Uint8Array(n), tone = Uint8ClampedArray.from({length: 256}, (_, v) => { const t = v - level, most = t < 0 ? LEVEL - 20 : 95; return LEVEL + most * Math.tanh(CLEAR * t / most); });
    for (let k = 0; k < n; k++) { known[k] = d[4 * k + 3] === 255; grey[k] = d[4 * k]; }
    for (let i = 0, k = 0; i < SIDE; i++) for (let j = 0; j < SIDE; j++, k++) {
      if (!known[k] || i && !known[k - SIDE] || i < SIDE - 1 && !known[k + SIDE] || j && !known[k - 1] || j < SIDE - 1 && !known[k + 1]) { d[4 * k + 3] = 0; continue; }
      let v = grey[k];
      if (afar && Math.abs(v - level) > 40) {
        const near = [];
        for (let a = Math.max(0, i - 1); a < Math.min(SIDE, i + 2); a++) for (let b = Math.max(0, j - 1); b < Math.min(SIDE, j + 2); b++) if (known[a * SIDE + b]) near.push(grey[a * SIDE + b]);
        const usual = near.sort((a, b) => a - b)[near.length >> 1]; if (Math.abs(v - usual) > 40) v = usual;
      }
      d[4 * k] = d[4 * k + 1] = d[4 * k + 2] = tone[v];
    }
  }
  const relief = options => layer({...options, sources: (z, here) => z < AFAR ? WIDE : here ? LAYERS.filter(l => here.some(k => k.kind === l.kind)) : LAYERS});

  // ── the old maps ──
  // `gap`: how wide a black patch is on them only where a sheet is missing; `lost`: where they are blank
  const sheets = (name, last, gap, lost) => ({name, first: 0, last, lost, box: ALL, queue: old, clean: (d, afar) => opened(d, afar, gap), address: (z, x, y) => `https://services.geo-spatial.org/geoserver/gwc/service/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=eharta:${name}&STYLE=&TILEMATRIXSET=EPSG:900913&TILEMATRIX=EPSG:900913:${z}&TILEROW=${y}&TILECOL=${x}&FORMAT=image/jpeg`});
  const square = (w, s, e, n) => [[w, s], [e, s], [e, n], [w, n]];
  const plans = sheets('mozaic_planuri_tragere_20k', 16, 8);
  const soviet = sheets('mozaic_soviet_50k', 15, 8, [[[2925000, 6133610], [3010000, 6131850], [3010000, 6170000], [2925000, 6170000]], [[2800000, 5414000], [2870000, 5413610], [2870000, 5390000], [2800000, 5390000]]]);
  const wide = sheets('mozaic_soviet100k', 14, 8, [square(2448600, 6051100, 2505100, 6107300), square(2726900, 5413500, 2783400, 5465900)]);
  const austrian = sheets('mozaic_austrian_200k', 13, 2, [square(2987370, 6023907, 3100248, 6193804)]);
  const OLD = {plans: [plans, soviet, wide, austrian], soviet: [soviet, wide, austrian], austrian: [austrian, wide]};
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
  return {know, relief, military, names};
})();
