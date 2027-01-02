/* What is drawn on the ground: lines, outlines and points in Stereo 70, or in the plane of a terrain model abroad, their measures, and the files they are kept in.
   g: the ground as terrain.js gives it {e, n: the middle; size: cells a side; cell: m; low: m; z: heights above low, rows from north to south}. */
const shapes = (() => {
  // height above low at a point, between the four cells around it; NaN outside the block
  function height(g, e, n, a = g.z) {
    const m = g.size, half = m * g.cell / 2, c = (e - g.e + half) / g.cell - .5, r = (g.n + half - n) / g.cell - .5;
    if (!(c >= -.5 && r >= -.5 && c <= m - .5 && r <= m - .5)) return NaN;
    const x = Math.max(0, Math.min(m - 1.0001, c)), y = Math.max(0, Math.min(m - 1.0001, r)), j = x | 0, i = y | 0, k = i * m + j, u = x - j, v = y - i;
    return (a[k] * (1 - u) + a[k + 1] * u) * (1 - v) + (a[k + m] * (1 - u) + a[k + m + 1] * u) * v;
  }
  const gone = ([a, b], [c, d]) => Math.hypot(c - a, d - b), bearing = ([a, b], [c, d]) => (Math.atan2(c - a, d - b) * 180 / Math.PI + 360) % 360;
  // points along a way, at most `step` m apart: [east, north, metres from its start]
  function along(at, step, closed = false) {
    const out = [], way = closed ? [...at, at[0]] : at; let from = 0;
    for (let i = 1; i < way.length; i++) { const [a, b] = way[i - 1], [c, d] = way[i], l = gone(way[i - 1], way[i]), m = Math.max(1, Math.ceil(l / step)); for (let k = 0; k < m; k++) out.push([a + (c - a) * k / m, b + (d - b) * k / m, from + l * k / m]); from += l; }
    const last = way[way.length - 1]; if (!closed) out.push([last[0], last[1], from]);
    return out;
  }
  // a line: its two measures, across and up, and the ground under it
  function line(g, at) {
    const points = along(at, Math.max(g.cell / 2, gone(at[0], at[1]) / 1500)), d = points.map(p => p[2]), z = points.map(p => height(g, p[0], p[1]) + g.low), land = points.map(p => height(g, p[0], p[1], g.land) + g.low), length = d[d.length - 1], rise = z[z.length - 1] - z[0];
    let most = null; z.forEach((v, i) => { const h = v - z[0] - rise * d[i] / (length || 1); if (v === v && (!most || Math.abs(h) > Math.abs(most.h))) most = {h, d: d[i], i}; });
    return {length, rise, slope: 100 * rise / (length || 1), degrees: Math.atan2(rise, length) * 180 / Math.PI, slant: Math.hypot(length, rise), bearing: bearing(at[0], at[at.length - 1]), from: z[0], to: z[z.length - 1], most, points, d, z, land};
  }
  const inside = (at, x, y) => { let t = false; for (let i = 0, j = at.length - 1; i < at.length; j = i++) { const [a, b] = at[i], [c, d] = at[j]; if (b > y !== d > y && x < a + (y - b) / (d - b) * (c - a)) t = !t; } return t; };
  // the smallest rectangle around it: length, width and the direction of its length
  function box(at) {
    const p = [...at].sort((a, b) => a[0] - b[0] || a[1] - b[1]), turn = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]), half = q => { const h = []; for (const v of q) { while (h.length > 1 && turn(h[h.length - 2], h[h.length - 1], v) <= 0) h.pop(); h.push(v); } h.pop(); return h; };
    const hull = [...half(p), ...half(p.reverse())]; let best = null;
    hull.forEach((a, i) => { const b = hull[(i + 1) % hull.length], l = gone(a, b); if (!l) return; const x = (b[0] - a[0]) / l, y = (b[1] - a[1]) / l, s = hull.map(q => q[0] * x + q[1] * y), t = hull.map(q => q[1] * x - q[0] * y), w = Math.max(...s) - Math.min(...s), h = Math.max(...t) - Math.min(...t); if (!best || w * h < best.long * best.wide) best = w >= h ? {long: w, wide: h, bearing: (Math.atan2(x, y) * 180 / Math.PI + 360) % 180} : {long: h, wide: w, bearing: (Math.atan2(-y, x) * 180 / Math.PI + 360) % 180}; });
    return best || {long: 0, wide: 0, bearing: 0};
  }
  // an outline: its size, and how much ground stands above and below the plane laid through the ground along it
  function area(g, at) {
    let twice = 0, round = 0; at.forEach(([a, b], i) => { const [c, d] = at[(i + 1) % at.length]; twice += (a - at[0][0]) * (d - at[0][1]) - (c - at[0][0]) * (b - at[0][1]); round += Math.hypot(c - a, d - b); });
    const out = {area: Math.abs(twice) / 2, round, ...box(at)}, edge = along(at, g.cell, true).map(([e, n]) => [(e - g.e) / 100, (n - g.n) / 100, height(g, e, n)]).filter(p => p[2] === p[2]);
    // least squares: z = a x + b y + c along the outline
    let S = 0, x = 0, y = 0, z = 0, xx = 0, yy = 0, xy = 0, xz = 0, yz = 0; for (const [u, v, h] of edge) { S++; x += u; y += v; z += h; xx += u * u; yy += v * v; xy += u * v; xz += u * h; yz += v * h; }
    const X = xx / S - x * x / S / S, Y = yy / S - y * y / S / S, XY = xy / S - x * y / S / S, XZ = xz / S - x * z / S / S, YZ = yz / S - y * z / S / S, det = X * Y - XY * XY; if (!(det > 1e-12)) return {...out, cells: 0};
    const a = (XZ * Y - YZ * XY) / det, b = (YZ * X - XZ * XY) / det, c = (z - a * x - b * y) / S, half = g.size * g.cell / 2, es = at.map(p => p[0]), ns = at.map(p => p[1]), at0 = (v, o) => Math.max(0, Math.min(g.size - 1, Math.floor((v - o) / g.cell)));
    let cells = 0, sum = 0, low = Infinity, high = -Infinity, above = 0, below = 0, top = -Infinity, deep = Infinity, gap = 0;
    for (let i = at0(g.n + half, Math.max(...ns)), i1 = at0(g.n + half, Math.min(...ns)); i <= i1; i++) {
      const n = g.n + half - (i + .5) * g.cell, cross = []; for (let p = 0, q = at.length - 1; p < at.length; q = p++) { const [u, v] = at[p], [s, t] = at[q]; if (v > n !== t > n) cross.push(u + (n - v) / (t - v) * (s - u)); }
      cross.sort((p, q) => p - q);
      for (let p = 0; p + 1 < cross.length; p += 2) for (let j = Math.max(0, Math.ceil((cross[p] - g.e + half) / g.cell - .5)); j < g.size; j++) {
        const e = g.e - half + (j + .5) * g.cell; if (e >= cross[p + 1]) break;
        const k = i * g.size + j, h = g.z[k], d = h - a * (e - g.e) / 100 - b * (n - g.n) / 100 - c; cells++; gap += g.gap[k]; sum += h; if (h < low) low = h; if (h > high) high = h; if (d > top) top = d; if (d < deep) deep = d; d > 0 ? above += d : below -= d;
      }
    }
    const one = g.cell * g.cell, whole = at.every(([e, n]) => Math.abs(e - g.e) <= half && Math.abs(n - g.n) <= half);
    return {...out, cells, whole, gap: cells ? gap / cells : 0, low: low + g.low, high: high + g.low, mean: sum / cells + g.low, above: above * one, below: below * one, top: Math.max(0, top), deep: Math.max(0, -deep), tilt: Math.hypot(a, b)};
  }

  // ── files ──  `plane`: that of the ground (see stereo.js); `named`: {system, at(e, n)}, the coordinates that are written, where there are others than longitude and latitude
  const safe = s => String(s).replace(/[<>&"']/g, c => `&#${c.charCodeAt(0)};`), plain = s => s.normalize('NFD').replace(/[^\x20-\x7e]/g, ''), fixed = (v, d) => v === v ? v.toFixed(d) : '';
  const degrees = (at, plane) => at.map(p => plane.wgs(...p).map(v => +v.toFixed(7)));
  // `told`: what is said of a shape, [[name, text, number, unit], ...]; a table of a GIS gets the number where there is one
  function geojson(all, told, plane) {
    return JSON.stringify({type: 'FeatureCollection', features: all.map(s => { const p = degrees(s.at, plane); if (s.kind === 'area') p.push(p[0]); return {type: 'Feature', properties: {name: s.name, ...Object.fromEntries(told(s).map(([k, text, v, unit]) => unit ? [`${k} (${unit})`, +v.toFixed(2)] : [k, text])), ...plane === stereo && {stereo70: s.at.map(q => q.map(v => v.toFixed(2)).join(' ')).join(', ')}}, geometry: s.kind === 'point' ? {type: 'Point', coordinates: p[0]} : s.kind === 'line' ? {type: 'LineString', coordinates: p} : {type: 'Polygon', coordinates: [p.reduce((t, [a, b], i) => { const [c, d] = p[(i + 1) % p.length]; return t + a * d - c * b; }, 0) < 0 ? p.reverse() : p]}}; })}, null, 1);
  }
  const kml = (all, told, title, plane) => `<?xml version="1.0" encoding="UTF-8"?>\n<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>${safe(title)}</name><Style id="s"><LineStyle><color>ff00e1ff</color><width>3</width></LineStyle><PolyStyle><color>3300e1ff</color></PolyStyle></Style>\n${all.map(s => {
    const p = degrees(s.at, plane), text = (s.kind === 'area' ? [...p, p[0]] : p).map(q => q.join(',')).join(' ');
    return `<Placemark><name>${safe(s.name)}</name><description>${safe(told(s).map(([k, v]) => `${k}: ${v}`).join('\n'))}</description><styleUrl>#s</styleUrl>${s.kind === 'point' ? `<Point><coordinates>${text}</coordinates></Point>` : s.kind === 'line' ? `<LineString><tessellate>1</tessellate><coordinates>${text}</coordinates></LineString>` : `<Polygon><outerBoundaryIs><LinearRing><coordinates>${text}</coordinates></LinearRing></outerBoundaryIs></Polygon>`}</Placemark>`; }).join('\n')}\n</Document></kml>\n`;
  // AutoCAD R12, which every drawing program reads: lines in space, each kind on its layer. `beneath(s)`: the ground that a shape is measured on
  function dxf(all, beneath, layers, named) {
    let g = null; const put = (...pairs) => pairs.map(([c, v]) => `${String(c).padStart(3)}\r\n${v}\r\n`).join(''), high = (e, n) => { const z = height(g, e, n); return (z === z ? z + g.low : 0).toFixed(3); }, xyz = (e, n) => { const [x, y] = named.at(e, n); return [[10, x.toFixed(3)], [20, y.toFixed(3)], [30, high(e, n)]]; };
    let out = put([0, 'SECTION'], [2, 'ENTITIES']);
    for (const s of all) {
      const on = [8, plain(layers[s.kind])]; g = beneath(s);
      if (s.kind !== 'point') out += put([0, 'POLYLINE'], on, [66, 1], [10, '0.0'], [20, '0.0'], [30, '0.0'], [70, s.kind === 'area' ? 9 : 8]) + s.at.map(p => put([0, 'VERTEX'], on, ...xyz(...p), [70, 32])).join('') + put([0, 'SEQEND'], on);
      s.at.forEach((p, i) => { const [x, y] = named.at(...p); out += put([0, 'POINT'], on, ...xyz(...p)) + put([0, 'TEXT'], on, [10, (x + .5).toFixed(3)], [20, (y + .5).toFixed(3)], [30, high(...p)], [40, '1.0'], [1, plain(s.kind === 'point' ? s.name : i ? String(i + 1) : `${s.name} - 1`)]); });
    }
    return out + put([0, 'ENDSEC'], [0, 'EOF']);
  }
  // a table of points, as surveys give them: number, north, east, height
  function csv(all, beneath, columns, comma, plane, named) {
    const sep = comma ? ';' : ',', n = (v, d) => fixed(v, d).replace('.', comma ? ',' : '.'), q = s => /[";,\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    const other = named && named.system, head = named ? columns.map((c, i) => q(other && (i === 2 || i === 3) ? `${c}, ${other}` : c)) : columns.filter((c, i) => i !== 2 && i !== 3);
    return '\ufeff' + [head, ...all.flatMap(s => s.at.map(([e, m], i) => { const g = beneath(s), [lon, lat] = plane.wgs(e, m), [x, y] = named ? named.at(e, m) : []; return [q(s.name), i + 1, ...named ? [n(y, 2), n(x, 2)] : [], n(height(g, e, m) + g.low, g.source === 'RO-LiDAR' ? 1 : 2), n(lat, 7), n(lon, 7)]; }))].map(r => r.join(sep)).join('\r\n') + '\r\n';
  }
  // the heights themselves, for GIS: GeoTIFF in Stereo 70, or in a plane of its own, which the file then describes
  function tif(g, {middle}) {
    const n = g.size, data = new Float32Array(n * n); for (let k = 0; k < data.length; k++) data[k] = g.gap[k] ? -9999 : g.z[k] + g.low;
    const half = n * g.cell / 2, tags = [[256, 4, [n]], [257, 4, [n]], [258, 3, [32]], [259, 3, [1]], [262, 3, [1]], [273, 4, [0]], [277, 3, [1]], [278, 4, [n]], [279, 4, [data.byteLength]], [339, 3, [3]], [33550, 12, [g.cell, g.cell, 0]], [33922, 12, [0, 0, 0, g.e - half, g.n + half, 0]], ...middle ? [[34735, 3, [1, 1, 0, 11, 1024, 0, 1, 1, 1025, 0, 1, 1, 2048, 0, 1, 4326, 3072, 0, 1, 32767, 3074, 0, 1, 32767, 3075, 0, 1, 16, 3076, 0, 1, 9001, ...[3080, 3081, 3082, 3083].flatMap((k, i) => [k, 34736, 1, i])]], [34736, 12, [middle[1], middle[0], 5e6, 5e6]]] : [[34735, 3, [1, 1, 0, 3, 1024, 0, 1, 1, 1025, 0, 1, 1, 3072, 0, 1, 3844]]], [42113, 2, [...'-9999\0'].map(c => c.charCodeAt(0))]], size = {2: 1, 3: 2, 4: 4, 12: 8};
    const head = 8 + 2 + tags.length * 12 + 4; let more = head; const places = tags.map(([, t, v]) => { const b = v.length * size[t]; if (b <= 4) return 0; const at = more; more += b + 7 & ~7; return at; }), start = more + 7 & ~7, file = new ArrayBuffer(start + data.byteLength), d = new DataView(file);
    d.setUint16(0, 0x4949); d.setUint16(2, 42, true); d.setUint32(4, 8, true); d.setUint16(8, tags.length, true); tags[5][2][0] = start;
    tags.forEach(([tag, type, v], i) => { const at = 10 + i * 12, put = (o, x) => type === 12 ? d.setFloat64(o, x, true) : type === 4 ? d.setUint32(o, x, true) : type === 3 ? d.setUint16(o, x, true) : d.setUint8(o, x); d.setUint16(at, tag, true); d.setUint16(at + 2, type, true); d.setUint32(at + 4, v.length, true); if (places[i]) d.setUint32(at + 8, places[i], true); v.forEach((x, k) => put((places[i] || at + 8) + k * size[type], x)); });
    new Float32Array(file, start).set(data); return file;
  }
  // the block as a solid body for a 3D printer, 150 mm wide, as steep as it is seen: `up(k)` gives the height seen at a cell, in m
  function stl(g, up) {
    const by = Math.max(1, Math.ceil(g.size / 340)), m = Math.floor((g.size - 1) / by) + 1, s = 150 / ((m - 1) * by * g.cell), h = new Float32Array(m * m); let low = Infinity;
    for (let i = 0; i < m; i++) for (let j = 0; j < m; j++) { const v = up(i * by * g.size + j * by) * s; h[i * m + j] = v; if (v < low) low = v; }
    const one = by * g.cell * s, P = (i, j, foot) => [j * one, (m - 1 - i) * one, foot ? 0 : h[i * m + j] - low + 4], faces = 4 * (m - 1) * (m - 1) + 8 * (m - 1), file = new ArrayBuffer(84 + 50 * faces), d = new DataView(file); let at = 84; d.setUint32(80, faces, true);
    const face = (a, b, c) => { const u = b.map((v, k) => v - a[k]), w = c.map((v, k) => v - a[k]), x = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(...x) || 1; [...x.map(v => v / l), ...a, ...b, ...c].forEach((v, k) => d.setFloat32(at + 4 * k, v, true)); at += 50; }, four = (a, b, c, e) => { face(a, b, c); face(a, c, e); };
    for (let i = 0; i < m - 1; i++) for (let j = 0; j < m - 1; j++) { four(P(i + 1, j), P(i + 1, j + 1), P(i, j + 1), P(i, j)); four(P(i, j, 1), P(i, j + 1, 1), P(i + 1, j + 1, 1), P(i + 1, j, 1)); }
    for (let k = 0; k < m - 1; k++) { const l = m - 1; four(P(l, k, 1), P(l, k + 1, 1), P(l, k + 1), P(l, k)); four(P(0, k + 1, 1), P(0, k, 1), P(0, k), P(0, k + 1)); four(P(k, 0, 1), P(k + 1, 0, 1), P(k + 1, 0), P(k, 0)); four(P(k + 1, l, 1), P(k, l, 1), P(k, l), P(k + 1, l)); }
    return file;
  }
  // outlines, lines and points from a GeoJSON or a KML file
  function opened(text, plane) {
    const out = [], add = (kind, name, p) => { const at = p.map(([x, y]) => Math.abs(x) <= 180 && Math.abs(y) <= 90 ? plane.grid(x, y) : plane === stereo ? [x, y] : plane.grid(...stereo.wgs(x, y))); if (kind === 'area' && at.length > 1 && gone(at[0], at[at.length - 1]) < .01) at.pop(); if (at.length >= {point: 1, line: 2, area: 3}[kind] && at.every(q => q.every(Number.isFinite))) out.push({kind, name: name || '', at}); };
    if (/^\s*[{[]/.test(text)) {
      const walk = (g, name) => { if (!g) return; const c = g.coordinates, t = g.type; if (t === 'GeometryCollection') g.geometries.forEach(q => walk(q, name)); else if (t === 'Point') add('point', name, [c]); else if (t === 'MultiPoint') c.forEach(q => add('point', name, [q])); else if (t === 'LineString') add('line', name, c); else if (t === 'MultiLineString') c.forEach(q => add('line', name, q)); else if (t === 'Polygon') add('area', name, c[0]); else if (t === 'MultiPolygon') c.forEach(q => add('area', name, q[0])); };
      const d = JSON.parse(text); (d.features || [d]).forEach(f => { const p = f.properties || {}; walk(f.geometry || f, String(p.name || p.Name || p.NAME || p.denumire || '')); });
    } else {
      const d = new DOMParser().parseFromString(text, 'text/xml'), all = (e, n) => [...e.getElementsByTagNameNS('*', n)], read = e => e.textContent.trim().split(/\s+/).map(q => q.split(',').map(Number));
      if (all(d, 'parsererror').length) throw new Error('xml');
      all(d, 'Placemark').forEach(p => { const name = (all(p, 'name')[0] || {textContent: ''}).textContent.trim(), at = e => read(all(e, 'coordinates')[0]); all(p, 'Point').forEach(e => add('point', name, at(e))); all(p, 'LineString').forEach(e => add('line', name, at(e))); all(p, 'Polygon').forEach(e => add('area', name, at(all(e, 'outerBoundaryIs')[0] || e))); });
    }
    return out;
  }
  return {height, along, line, area, inside, gone, bearing, geojson, kml, dxf, csv, tif, stl, opened};
})();
