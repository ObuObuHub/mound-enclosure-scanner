/* A place in 3D. Beside the maps it is a small block of its ground, with a profile that turns as the block is turned. Opened in the place of the maps it is a
   table to work at: profiles, outlines and points are drawn on the ground, measured and saved, and the ground is lit, raised and smoothed as it is needed.
   view.js draws it, terrain.js reads the heights, chart.js shows a line from the side, shapes.js measures and writes the files. */

// ── the profile that runs from left to right through the middle of the block, as it is seen now ──
function turningProfile({TEXT, num, el}) {
  const W = 340, LEFT = 38, N = 240, INK = '#1f282d', RAD = Math.PI / 180, box = el('div', {class: 'profile'}), wind = a => TEXT.winds.split(' ')[Math.round(((a % 360) + 360) % 360 / 22.5) % 16];
  let g = null, half = 0, line = null, land = null, chart = null;
  const at = (a, x, y) => { const n = g.size, c = Math.max(0, Math.min(n - 1.001, (x + half) / g.cell - .5)), r = Math.max(0, Math.min(n - 1.001, (half - y) / g.cell - .5)), j = c | 0, i = r | 0, k = i * n + j, u = c - j, v = r - i; return (a[k] * (1 - u) + a[k + 1] * u) * (1 - v) + (a[k + n] * (1 - u) + a[k + n + 1] * u) * v; };
  // above the slope of the ground around, which is taken away: a bank on a hillside reads like one on a plain
  function show(ground) {
    g = ground; const n = g.size, mid = k => (k + .5 - n / 2) * g.cell; half = n * g.cell / 2; let p = 0, q = 0, c = 0, xx = 0, m = 0;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const r = Math.hypot(mid(i), mid(j)) / half, v = g.z[i * n + j]; if (r >= .75 && r <= 1) { p += mid(j) * v; q -= mid(i) * v; c += v; xx += mid(j) ** 2; m++; } }
    p /= xx; q /= xx; c /= m; const level = a => a.map((v, k) => v - c - p * mid(k % n) + q * mid(k / n | 0)); line = level(g.z); land = level(g.land);
    let top = -1e9, low = 1e9; for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (Math.hypot(mid(i), mid(j)) < half) { const v = line[i * n + j]; if (v > top) top = v; if (v < low) low = v; }
    const px = (W - LEFT) / 2 / half, steep = [1, 2, 3, 5, 8, 10, 15, 20, 25, 30, 40, 50].filter(k => (top - low) * px * k <= 100 && px * k <= 60).pop() || 1, tall = px * steep, every = [.2, .5, 1, 2, 5, 10, 20, 50].find(d => d * tall >= 17) || 100, y = v => 10 + (top - v) * tall, H = y(low) + 32;
    let grid = ''; for (let v = Math.ceil(low / every - 1e-6) * every; v <= top + 1e-6; v += every) grid += `<path d="M${LEFT} ${y(v).toFixed(1)}H${W}" fill="none" stroke="#d3d8d8"/><text x="${LEFT - 5}" y="${(y(v) + 4).toFixed(1)}" text-anchor="end">${num(Math.round(v * 10) / 10 || 0, every < 1 ? 1 : 0)} m</text>`;
    chart = {px, y, H, steep}; box.innerHTML = `<svg viewBox="0 0 ${W} ${H.toFixed(1)}">${grid}<path fill="#dcdedb"/><path fill="#eb6841"/><path fill="#4570db"/><path fill="none" stroke="${INK}" stroke-width="1.4"/><g></g></svg>`;
  }
  function turn([e, n]) {
    if (!chart) return; const r = half * .995, [earth, bank, ditch, top, names] = [...box.firstChild.children].slice(-5), {px, y, H} = chart, high = [], around = [];
    for (let i = 0; i <= N; i++) { const t = (i / N * 2 - 1) * r; high.push(at(line, t * e, t * n)); around.push(at(land, t * e, t * n)); }
    const x = i => (LEFT + (W - LEFT) * i / N).toFixed(1), draw = a => a.map((h, i) => (i ? 'L' : 'M') + x(i) + ' ' + y(h).toFixed(1)).join(''), between = pick => draw(high.map((h, i) => pick(h, around[i]))) + around.map((_, i) => `L${x(N - i)} ${y(around[N - i]).toFixed(1)}`).join('') + 'Z', path = draw(high);
    top.setAttribute('d', path); earth.setAttribute('d', path + `V${(H - 22).toFixed(1)}H${LEFT}Z`); bank.setAttribute('d', between(Math.max)); ditch.setAttribute('d', between(Math.min));
    const angle = Math.atan2(e, n) / RAD, m = LEFT + (W - LEFT) / 2, rule = half > 130 ? 100 : 50, b = rule / 2 * px;
    names.innerHTML = `<text x="${LEFT}" y="${H - 5}">${wind(angle + 180)}</text><text x="${W}" y="${H - 5}" text-anchor="end">${wind(angle)}</text><path d="M${m - b} ${H - 18}v4h${2 * b}v-4" fill="none" stroke="#56626a"/><text x="${m}" y="${H - 2}" text-anchor="middle">${rule} m</text>`;
  }
  // the same, in a picture `wide` points across
  function paint(c, wide) {
    const family = getComputedStyle(box).fontFamily; c.save(); c.translate((wide - .62 * wide) / 2, 0); c.scale(.62 * wide / W, .62 * wide / W);
    for (const e of box.querySelectorAll('path, text')) { const s = getComputedStyle(e), of = n => e.getAttribute(n); if (e.tagName === 'text') { c.fillStyle = s.fill; c.font = '12px ' + family; c.textBaseline = 'alphabetic'; c.textAlign = {end: 'right', middle: 'center'}[of('text-anchor')] || 'left'; c.fillText(e.textContent, +of('x'), +of('y')); continue; } const d = new Path2D(of('d') || ''); if (s.fill !== 'none') { c.fillStyle = s.fill; c.fill(d); } if (s.stroke !== 'none') { c.strokeStyle = s.stroke; c.lineWidth = parseFloat(s.strokeWidth); c.stroke(d); } }
    c.restore();
  }
  return {box, show, turn, paint, get shape() { return .62 * chart.H / W; }, get steep() { return chart.steep; }};
}

// A place, `at`, is given by the page: {e, n: Stereo 70, or `plane`, that of a terrain model abroad (see stereo.js), named: the other coordinates of a terrain model (see shapes.js), title(), lines(), file(), places, heights(west, north, n, cell): those of a scan, model(): their name, rough: whether they are
// approximate, open: whether the surveys of the country can be asked for the ground too, fine: whether they know it better than the scan,
// side: that of the whole ground of a scan, in m, and its id, most: the widest block its heights allow, pose: how it was seen before}.
function siteBench({TEXT, fill, num, el, button, called, still, tiles, years, began, give, seen}) {
  const SIDES = [250, 500, 1000, 3000, 5000, 10000], MOST = navigator.maxTouchPoints > 1 ? 1300 : 1500, cellOf = side => side <= 500 ? .5 : side <= 1000 ? 1 : [2, 4, 8, 10, 16].find(c => side / c <= MOST && side % c === 0) || 20, AROUND = 100, KEPT = 'lidar-site-3d-shapes';       // AROUND: m of ground read around the block; MOST: cells along a side
  const icon = (inside, size = 20, wide = 2.2) => { const s = el('span', {style: 'display:contents'}); s.innerHTML = `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${wide}" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">${inside}</svg>`; return s; }, CROSS = '<path d="M6 6l12 12M18 6L6 18"/>';
  const SIGNS = {line: '<path d="M3 18c4 0 5-11 9-11s5 11 9 11"/><path d="M3 21.500h18" stroke-width="1.500"/>', area: '<path d="M5 8l8-4 7 6-3 9-10 1z"/><g fill="currentColor" stroke="none"><circle cx="5" cy="8" r="2"/><circle cx="13" cy="4" r="2"/><circle cx="20" cy="10" r="2"/><circle cx="17" cy="19" r="2"/><circle cx="7" cy="20" r="2"/></g>', point: '<path d="M12 21.500c4-5 6.500-8.300 6.500-11.500a6.500 6.500 0 0 0-13 0c0 3.200 2.500 6.500 6.500 11.500z"/><circle cx="12" cy="10" r="2.200"/>'};
  const thousands = v => String(Math.round(v)).replace(/(\d)(?=(\d{3})+$)/g, '$1\u202f'), reading = at => { if (!here || !here.abroad) return `${TEXT.north} ${thousands(at[1])}  ${TEXT.east} ${thousands(at[0])}`; const [lon, lat] = plane.wgs(...at); return `${num(lat, 5)}°  ${num(lon, 5)}°`; };
  const store = (k, v) => { try { return v === undefined ? localStorage.getItem(k) : localStorage.setItem(k, v); } catch (e) { return null; /* this browser keeps nothing */ } };

  // ── the worker that reads and works out the ground ──
  let worker = null, asked = 0; const open = new Map();
  function ask(what, about, hear = () => {}) {
    if (!worker) { worker = began(); worker.onmessage = ({data}) => { const q = open.get(data.id); if (!q) return; if (data.last) open.delete(data.id); data.error ? q.no(new Error(data.error)) : (q.hear(data), data.last && q.yes(data)); }; worker.onerror = e => { e.preventDefault(); open.forEach(q => q.no(new Error(e.message || 'worker'))); open.clear(); worker = null; }; }
    return new Promise((yes, no) => { const id = ++asked; open.set(id, {yes, no, hear}); worker.postMessage({id, ask: what, ...about}); });
  }

  // ── what stands on the page ──
  const curtain = el('div', {class: 'split', role: 'slider', tabindex: 0, 'aria-valuemin': 0, 'aria-valuemax': 100, hidden: ''}, el('i', {}, icon('<path d="M7 5v14M12 5v14M17 5v14"/>'))), key = el('div', {class: 'key float', hidden: ''}), credit = el('div', {class: 'credit'}), spot = el('div', {class: 'spot float', hidden: ''}), compass = el('i'), bar = el('b'), rule = el('div', {class: 'rule', 'aria-hidden': 'true', hidden: ''}, compass, bar), word = el('div', {class: 'word float', role: 'status', hidden: ''});
  const scene = el('div', {class: 'scene'}, curtain, key, credit, spot, rule, word), dock = el('div', {class: 'dock', hidden: ''}), tools = el('div', {class: 'draw'}), table = el('div', {id: 'bench'}, scene, dock, tools);
  const title = el('div', {class: 'title'}), about = el('div', {class: 'facts'}), sizes = el('div', {class: 'sizes', role: 'radiogroup'}), ground = el('div', {class: 'ground'}), drawn = el('div', {class: 'drawn'}), files = el('details', {class: 'save'}, el('summary'), el('div')), panel = el('div', {id: 'work'}, title, about, sizes, ground, drawn, files);
  compass.innerHTML = '<svg width="26" height="36" viewBox="-13 -20 26 36"><path d="M0-7L7 14 0 9.500-7 14z" fill="currentColor" stroke="#fff" stroke-width="3" paint-order="stroke" stroke-linejoin="round"/><text y="-9" text-anchor="middle" font-size="13" font-weight="600" fill="currentColor" stroke="#fff" stroke-width="3" paint-order="stroke">N</text></svg>';
  function note(text, {wait = false, alarm = false, act = null} = {}) { word.hidden = !text; word.classList.toggle('alarm', alarm); if (text) word.replaceChildren(...[wait && el('i'), el('span', {}, text), act && button(act[1], {}, act[0])].filter(Boolean)); }

  let here = null, plane = stereo, side = 250, large = false, source = '', made = null, last = null, approximate = false, level = 0, smoothing = 0, busy = 0;
  const profile = turningProfile({TEXT, num, el}), chart = profileChart({TEXT, fill, num, el, seen: {at: p => stage.mark(p)}});
  const stage = siteView({TEXT, fill, num, el, still, tiles, web: (e, n) => plane.web(e, n), seen: {
    laid: ok => { note(ok ? '' : TEXT.noMap, {alarm: true}); seen.laid(); }, turned: v => { if (large) { bearings(); nearer(v); } else profile.turn(v.right); }, gone: () => seen.gone(),
    cursor: p => { if (!large) return seen.point(p); const g = p && stage.ground && stage.beneath({at: [p]}), h = g ? shapes.height(g, ...p) : NaN; spot.hidden = !p; if (p) spot.textContent = `${reading(p)}    ${approximate ? '≈ ' : ''}${num(h + g.low, approximate ? 0 : 2)} m`; },
    tool: name => { [...tools.querySelectorAll('[data-tool]')].forEach(b => b.setAttribute('aria-pressed', b.dataset.tool === name)); list(); }, drawing: () => {}, changed: moving => { if (!moving) { store(KEPT, JSON.stringify(carried(stage.shapes, plane, stereo))); seen.drawn(); } if (large) moving ? measure() : list(); },
    places: () => here && here.places ? here.places() : [], visit: p => seen.visit(p)
  }});
  scene.prepend(stage.canvas, stage.notes);

  // what was drawn is kept in Stereo 70; on the ground of a terrain model abroad it lies in the plane of that
  const placed = (to, lon, lat) => { const a = to.grid(lon, lat), b = to.grid(...to.wgs(...a)); return a.map((v, k) => 2 * v - b[k]); };            // the change of datum leaves 1 mm behind, there and back
  const carried = (shapes, from, to) => from === to ? shapes : shapes.map(s => ({...s, at: s.at.map(p => placed(to, ...from.wgs(...p)))}));
  function settle(next) { if (next === plane) return; const moved = carried(stage.shapes, plane, next); plane = next; stage.shapes = moved; }

  // ── the ground of a place ──
  // What a scan holds is shown at once, and without a connection; then the same ground as finely as it was surveyed.
  async function read(at, wide, cell, hear) {
    const step = Math.max(2, cell), around = Math.ceil(AROUND / step) * step, even = v => Math.round((v - wide / 2) / 2) * 2 + wide / 2, half = wide / 2 + around, n = 2 * half / step, own = ++busy, gone = () => own !== busy; let shown = false, known = 0;
    if (at.heights) {
      const z = await at.heights(even(at.e) - half, even(at.n) + half, n, step); if (gone()) return;
      if (z) { const m = around / step; let some = 0; for (let i = m; i < n - m; i++) for (let j = m; j < n - m; j++) if (z[i * n + j] === z[i * n + j]) some++; known = some / (n - 2 * m) ** 2; }
      if (z && known && (known > .98 || !at.open)) { await ask('ground', {e: at.e, n: at.n, side: wide, cell: Math.max(1, cell), given: {z, source: at.rough ? 'RO-LiDAR' : 'scan'}, plane: plane.middle}, g => { if (!gone() && !g.left) { shown = true; hear(g); } }); if (gone()) return; }
    }
    if (at.open && (at.fine && wide <= 2000 || !shown)) try { await ask('ground', {e: at.e, n: at.n, side: wide, cell}, g => { if (!gone() && !g.left && !(g.none && shown)) { shown = true; hear(g); } }); } catch (e) { if (!shown || e.message === 'altered') throw e; console.error(e); }
    if (!shown && !gone()) hear({none: true});
  }
  // Where a cell of a wide block takes more than two points of the screen, the part that is looked at is read again, in the finest cells that still cover the view.
  const MORE = navigator.maxTouchPoints > 1 ? 960 : 1600; let sought = '', resting = 0, ready = null;        // MORE: the most cells along a side of that part
  function nearer(v) {
    const g = stage.ground, had = stage.near, own = here; if (!g || !own || source === 'GLO-30') return;
    const whole = g.size * g.cell, view = 1.1 * Math.max(v.w, v.h), known = own.open && !own.rough && source !== 'RO-LiDAR' ? .5 : 2, m = Math.max(800, Math.min(MORE, Math.round(view / 160) * 160)), cell = [.5, 1, 2, 4, 8].find(c => c >= known && c < g.cell && Number.isInteger(g.cell / c) && c * m < whole && c * m >= view * v.per);
    const ask = key => { if (key !== sought) { sought = key; clearTimeout(resting); if (key) resting = setTimeout(() => closely(own, g, key), 280); } };
    const off = had ? Math.max(Math.abs(stage.pose.aim[0] - had.e + g.e), Math.abs(stage.pose.aim[1] - had.n + g.n)) : 0, span = had ? had.size * had.cell : 0;
    if (!cell) { ask(''); if (had && (span < .8 * view * v.per || off > span / 2)) { stage.near = null; told(); said(); } return; }
    const side = m * cell, even = Math.max(g.cell, 2), around = Math.ceil(40 / even) * even, far = (whole - side) / 2, aim = stage.pose.aim.map(a => Math.max(-far, Math.min(far, a))), drift = Math.max(.1 * side, .42 * side - .45 * view * v.per);
    if (had && had.cell === cell && had.level === smoothing && Math.abs(aim[0] - had.e + g.e) <= drift && Math.abs(aim[1] - had.n + g.n) <= drift) return ask('');
    ask([Math.round((aim[0] + far) / even) * even, Math.round((far - aim[1]) / even) * even, side, cell, around, smoothing].join());
  }
  async function closely(own, g, key, tries = 0) {
    const [left, down, side, cell, around, level] = key.split(',').map(Number), about = {block: [g.e, g.n, g.side], left, down, side, cell, around, level, plane: plane.middle}, whole = g.size * g.cell, step = Math.max(2, cell), wanted = () => key === sought && stage.ground === g && large;
    const scanned = () => own.heights ? own.heights(g.e - whole / 2 + left - around, g.n + whole / 2 - down + around, (side + 2 * around) / step, step) : null, show = q => { if (!wanted() || q.left) return; stage.near = {...q, level}; told(); said(); if (stage.chosen) measure(); };
    try {
      await Promise.allSettled([ready]); const given = own.open ? null : await scanned(); if (!wanted()) return;           // the worker holds the block once that is read
      try { await ask('closer', {...about, given}, show); } catch (e) { const z = given ? null : await scanned(); if (!z || !wanted()) throw e; console.error(e); await ask('closer', {...about, given: z}, show); }       // without a connection, what the scan holds
    } catch (e) { console.error(e); if (tries < 3) setTimeout(() => { if (wanted()) closely(own, g, key, tries + 1); }, 4e3 * 3 ** tries); }
  }
  async function visit(at, wide, kept) {                      // `kept`: the same place, in a block of another size
    const own = here = at, before = at.id && last && last.id === at.id ? last.g : null; let first = true; settle(at.plane || stereo); if (!kept) { scene.classList.add('waiting'); stage.take(null); stage.choose(null); } if (large) { head(); list(); } note(TEXT.loading, {wait: true});
    try {
      const come = g => {
        if (own !== here) return; scene.classList.remove('waiting'); if (g.none) { note(TEXT.nothing, {alarm: true}); return; }
        sought = ''; source = g.source; made = g.made; approximate = (made || [source]).some(k => k === 'RO-LiDAR' || k === 'GLO-30'); note(''); at.alt = at.side || wide > 2000 ? g.z.reduce((r, v) => [Math.min(r[0], v + g.low), Math.max(r[1], v + g.low)], [Infinity, -Infinity]) : g.low + g.z[(g.size >> 1) * g.size + (g.size >> 1)]; at.from = g.from; stage.load(g, !first); if (at.id) last = {id: at.id, g}; if (large && smoothing && g !== before) smooth(smoothing); if (!large) { profile.show(g); steepness(); }
        if (first) { first = false; if (at.pose) { stage.times = at.pose.times; stage.fly(at.pose, 1); setTimeout(flatness, 0); at.pose = null; } else if (!kept) rise(); } if (large) { controls(); head(); list(); dress(); said(); }
      };
      if (before) come(before);               // all the ground of a scan is there at once when it is opened again; the worker reads it for what is asked of it afterwards
      await (ready = read(at, wide, large ? cellOf(wide) : wide > 300 ? 1 : .5, g => { if (!before) come(g); else if (own === here && smoothing) smooth(smoothing); }));
    } catch (e) { console.error(e); if (own === here) { scene.classList.remove('waiting'); note(e.message === 'altered' ? TEXT.altered : TEXT.unloaded, {alarm: true, act: e.message === 'altered' ? null : [TEXT.again, () => visit(at, wide, kept)]}); } }
  }
  // a new place stands up from the map
  function rise() { stage.fly({turn: 0, tilt: 90, zoom: 1, aim: [0, 0]}, 1); setTimeout(() => stage.fly({turn: -24, tilt: 42}, 1100), 60); }

  // ── beside the maps ──
  const slide = el('input', {type: 'range', min: 1, max: 20, step: 1, on: {input: () => { stage.times = +slide.value; steepness(); }}}), times = el('span'), steep = el('label', {class: 'times'}, times, slide);
  const keep = button(() => MAKE.png(), {class: 'keep'}, icon('<path d="M12 3v12M6.500 10l5.500 5.500 5.500-5.500M4 20h16"/>', 22, 2)), larger = button(() => seen.enlarge(), {class: 'larger'}, icon('<path d="M14 4h6v6M10 20H4v-6M20 4l-7 7M4 20l7-7"/>', 22, 2)), corner = el('div', {class: 'tools'}, keep, larger);
  function steepness() { slide.max = stage.steepest(); slide.value = stage.times; times.textContent = fill(TEXT.times, {x: stage.times}); }
  let chosen = null;                                          // what was chosen for the large block, while the small one wears what the page gives it
  function plain() { if (!large) return; chosen = {shade: stage.shade, boost: stage.boost, contours: stage.contours, smoothing}; large = false; smoothing = 0; Object.assign(stage, {small: true, shade: 0, boost: 1, contours: true}); }
  function show(at, wide, view) { plain(); stage.small = true; view.append(scene, steep, corner); visit(at, wide); }
  function leave() { busy++; here = null; plain(); stage.take(null); stage.choose(null); [scene, steep, corner, profile.box].forEach(e => e.remove()); note(''); }

  // ── in the place of the maps ──
  function work(at, {size, again = false} = {}) { const was = large; large = true; stage.small = false; if (!was && chosen) { const {smoothing: s, ...rest} = chosen; smoothing = s; Object.assign(stage, rest); } if (size) side = size === at.side ? size : SIDES.find(s => s >= size) || 10000; table.prepend(scene); [steep, corner].forEach(e => e.remove()); visit(at, side, again); if (!was) flatness(); }
  function dress() {
    curtain.hidden = !large || stage.view !== 'satellite'; if (!curtain.hidden) { curtain.style.left = 100 * stage.share + '%'; curtain.classList.toggle('shut', stage.share > .985); curtain.setAttribute('aria-valuenow', Math.round(100 * stage.share)); } scale();
  }
  curtain.addEventListener('pointerdown', e => { e.preventDefault(); curtain.focus({preventScroll: true}); curtain.setPointerCapture(e.pointerId); });
  curtain.addEventListener('pointermove', e => { if (!curtain.hasPointerCapture(e.pointerId)) return; const r = scene.getBoundingClientRect(); stage.share = (e.clientX - r.left) / r.width; dress(); });
  curtain.addEventListener('keydown', e => { const by = {ArrowLeft: -.03, ArrowRight: .03}[e.key]; if (by) { e.preventDefault(); stage.share += by; dress(); } });
  function toolbox() {
    tools.replaceChildren(el('div', {class: 'float'}, ...Object.keys(SIGNS).map(k => button(() => stage.take(stage.tool === k ? null : k), {'data-tool': k, 'aria-pressed': stage.tool === k}, icon(SIGNS[k], 24), TEXT.tools[k]))),
      el('div', {class: 'float'}, button(() => { stage.fly(stage.flat ? {turn: -24, tilt: 42} : {turn: 0, tilt: 90}); setTimeout(flatness, 0); }, {class: 'flat'})));
    flatness();
  }
  function flatness() { const b = tools.querySelector('.flat'); if (!b) return; called(b, TEXT.seen[stage.flat ? 'solid' : 'flat']); b.replaceChildren(icon(stage.flat ? '<path d="M12 3l8 4.500v9L12 21l-8-4.500v-9z"/><path d="M4 7.500l8 4.500 8-4.500M12 12v9"/>' : '<path d="M4 4h16v16H4z"/><path d="M4 12h16M12 4v16" stroke-width="1.300"/>', 24), stage.flat ? '3D' : '2D'); }
  stage.canvas.addEventListener('pointerup', () => setTimeout(flatness, 0));
  // the scale, where the place is seen from above, and the way to the north, where its mark is out of sight
  function bearings() { const r = stage.rule, lost = !stage.north; compass.hidden = !lost; compass.style.transform = `rotate(${-stage.turn}deg)`; bar.hidden = !r; if (r) { bar.textContent = r.text; bar.style.width = r.wide + 'px'; } rule.hidden = !r && !lost; }
  // the colours of the local relief, in metres
  const SCALES = [.05, .1, .25, .5, 1, 2];
  function scale() {
    key.hidden = !large || !stage.ground || !stage.heat; if (key.hidden) return;
    const s = stage.scale, i = SCALES.indexOf(s), c = el('canvas', {width: 236, height: 1}), pen = c.getContext('2d'); for (let x = 0; x < 236; x++) { const t = x / 117.5 - 1, a = Math.abs(t), p = t > 0 ? [235, 105, 65] : [69, 112, 219]; pen.fillStyle = `rgb(${p.map(v => 212 + (v - 212) * a)})`; pen.fillRect(x, 0, 1, 1); }
    const mark = (v, t) => el('b', {style: `left:${50 + 50 * t}%`}, (v > 0 ? '+' : v < 0 ? '−' : '') + num(Math.abs(v), v && Math.abs(v) < 1 ? Math.abs(v) < .1 || Math.abs(v) === .25 ? 2 : 1 : 0) + (t > .79 ? '\u00a0m' : ''));
    const turn = by => { const b = button(() => { stage.scale = SCALES[i + by]; scale(); }, {}, icon(by < 0 ? '<path d="M12 5v14M5 12h14"/>' : '<path d="M5 12h14"/>', 13)); b.disabled = !SCALES[i + by]; return b; };
    key.replaceChildren(turn(1), el('div', {}, c, el('span', {}, mark(-4 * s, -.8), mark(-s, -.5), mark(0, 0), mark(s, .5), mark(4 * s, .8))), turn(-1)); called(key, fill(TEXT.within, {d: stage.ground.wide}));
  }
  const said = () => { const fine = stage.near && stage.near.detailed && source !== 'scan' && !(made || []).includes('RO-LiDAR'); credit.textContent = [fine ? TEXT.credit['LAKI III'] : (source === 'scan' || source === 'RO-LiDAR') && here && here.credit ? here.credit() : made ? fill(TEXT.terrain, {name: made.map(k => TEXT.broad[k]).join('; ')}) : TEXT.credit[source], stage.view === 'satellite' && tiles.satellite.credit].filter(Boolean).join(' · '); };

  // ── the panel ──
  const altitude = v => (approximate ? '≈ ' : '') + (v.length ? v.map(k => num(k, 0)).join('–') : num(v, approximate ? 0 : 1)) + ' m', model = () => [here.from ? TEXT.source[here.from] : TEXT.source[source] || here.model && here.model(), side > 2000 && stage.ground && source !== 'GLO-30' && (stage.near || stage.ground).cell >= 2 && fill(TEXT.means, {d: (stage.near || stage.ground).cell})].filter(Boolean).join(', ');
  const told = () => about.replaceChildren(...here.lines(here.alt === undefined ? '' : [altitude(here.alt), model()].filter(Boolean).join(', ')));
  function head() {
    title.replaceChildren(...here.title()); told();
    sizes.hidden = !!here.side; sizes.replaceChildren(...SIDES.filter(k => !here.most || k <= here.most).map(k => button(() => { side = k; seen.sized(side); visit(here, side, true); }, {role: 'radio', 'aria-checked': k === side}, k < 1000 ? fill(TEXT.metres, {d: k}) : fill(TEXT.kilometres, {d: num(k / 1000, k % 1000 ? 1 : 0)})))); called(sizes, TEXT.size);
  }
  const BOOSTS = [1, 1.5, 2, 3, 4, 6, 8, 12];
  function controls() {
    if (!stage.ground) return;
    const slide = (id, name, min, max, value, step, said, act) => { const out = el('output', {for: id}, said(value)), input = el('input', {id, type: 'range', min, max, step, value, on: {input: () => { out.textContent = said(+input.value); act(+input.value); }}}); return [el('label', {for: id}, name), input, out]; };
    const by = v => fill(TEXT.by, {x: num(v, v % 1 ? 1 : 0)}), lines = button(() => { stage.contours = !stage.contours; controls(); }, {role: 'switch', 'aria-pressed': stage.contours, 'aria-label': TEXT.contours});
    const held = ground.contains(document.activeElement) && document.activeElement.getAttribute('role') === 'radio', lights = called(el('div', {class: 'lights', role: 'radiogroup'}, ...[TEXT.standard, TEXT.hillshade, TEXT.many].map((name, k) => button(() => { stage.shade = k; controls(); }, {role: 'radio', 'aria-checked': k === stage.shade}, name))), TEXT.hillshade);
    ground.replaceChildren(lights, ...stage.shade === 1 ? slide('azimuth', TEXT.azimuth, 0, 360, stage.azimuth, 5, v => `${wind(v)} ${angle(v)}`, v => { stage.azimuth = v; }) : [], ...stage.shade ? slide('high', TEXT.elevation, 5, 90, stage.high, 1, angle, v => { stage.high = v; }) : [], ...slide('times', TEXT.exaggeration, 1, stage.steepest(), stage.times, 1, by, v => { stage.times = v; }), ...slide('boost', TEXT.boost, 0, BOOSTS.length - 1, BOOSTS.indexOf(stage.boost), 1, v => by(BOOSTS[v]), v => { stage.boost = BOOSTS[v]; }),
      ...slide('smooth', TEXT.smooth, 0, 4, smoothing, 1, v => TEXT.smooths[v], v => smooth(v)), el('label', {}, TEXT.contours), lines, el('output', {}, stage.contours ? fill(TEXT.every, {d: num(stage.step, stage.step < 1 ? 1 : 0)}) : ''));
    if (held) lights.querySelector('[aria-checked=true]').focus();
  }
  function smooth(v) { smoothing = v; const own = ++level; if (!v) return stage.smooth(null); setTimeout(() => { if (own === level) ask('soften', {level: v}).then(r => { if (own === level && stage.ground && r.z.length === stage.ground.z.length) stage.smooth(r.z); }, e => console.error(e)); }, 90); }

  // what is said of a shape, on the page and in the files: [name, text, number, unit]
  const roughly = () => approximate ? '≈ ' : '', wind = a => TEXT.winds.split(' ')[Math.round(a / 22.5) % 16], metres = (v, d = 1) => v < 1000 ? fill(TEXT.metres, {d: num(v, d)}) : fill(TEXT.kilometres, {d: num(v / 1000, 3)}), surface = v => v < 1e4 ? fill(TEXT.squares, {d: num(v, v < 100 ? 1 : 0)}) : fill(TEXT.hectares, {d: num(v / 1e4, 2)}), fine = () => approximate ? 1 : 2, signed = v => { const h = +Math.abs(v).toFixed(fine()); return (h ? v < 0 ? '−' : '+' : '') + num(h, fine()) + ' m'; }, angle = a => fill(TEXT.degrees, {d: num(a, 0)});
  function facts(s) {
    if (!stage.ground || !within(s)) return []; const g = stage.beneath(s), V = TEXT.values, q = roughly();
    if (s.kind === 'point') { const h = shapes.height(g, ...s.at[0]) + g.low; return [[here.abroad ? 'WGS 84' : V.position, reading(s.at[0])], [V.altitude, q + num(h, approximate ? 0 : 2) + ' m', h, 'm']]; }
    if (s.kind === 'line') { const m = shapes.line(g, s.at); return [[V.length, metres(m.length), m.length, 'm'], [V.rise, q + signed(m.rise), m.rise, 'm'], [V.slope, `${q}${num(Math.abs(m.degrees), 1)}° (${fill(TEXT.percent, {d: num(Math.abs(m.slope), 1)})})`, Math.abs(m.degrees), '°'], [V.slant, metres(m.slant), m.slant, 'm'], [V.bearing, `${angle(m.bearing)} ${wind(m.bearing)}`, m.bearing, '°'], m.most && Math.abs(m.most.h) >= .05 && [m.most.h > 0 ? V.most : V.least, `${q}${num(Math.abs(m.most.h), fine())} m`, Math.abs(m.most.h), 'm']].filter(Boolean); }
    const m = shapes.area(g, s.at), out = [[V.area, surface(m.area), m.area, 'm²'], [V.round, metres(m.round), m.round, 'm'], [V.box, `${num(m.long, 1)} × ${num(m.wide, 1)} m`], m.long > 1.15 * m.wide && [V.axis, `${angle(m.bearing)} ${wind(m.bearing)}–${wind(m.bearing + 180)}`, m.bearing, '°']];
    if (m.cells && m.whole) { const up = m.above >= .03 * m.below, down = m.below >= .03 * m.above; out.push([V.altitude, `${q}${num(m.low, approximate ? 0 : 1)}–${num(m.high, approximate ? 0 : 1)} m`], up && [V.top, `${q}${num(m.top, fine())} m`, m.top, 'm'], down && [V.deep, `${q}${num(m.deep, fine())} m`, m.deep, 'm'], up && [V.above, q + fill(TEXT.cubes, {d: num(m.above, 0)}), m.above, 'm³'], down && [V.below, q + fill(TEXT.cubes, {d: num(m.below, 0)}), m.below, 'm³']); }
    return out.filter(Boolean);
  }
  const within = s => { const g = stage.ground, h = g.size * g.cell / 2; return s.at.every(([e, n]) => Math.abs(e - g.e) <= h && Math.abs(n - g.n) <= h); }, values = s => el('dl', {}, ...facts(s).flatMap(([k, v]) => [el('dt', [TEXT.values.top, TEXT.values.deep, TEXT.values.above, TEXT.values.below].includes(k) ? {title: TEXT.basis} : {}, k), el('dd', {}, v)]));
  const middle = at => { const [e, n] = [0, 1].map(k => Math.round((Math.min(...at.map(p => p[k])) + Math.max(...at.map(p => p[k]))) / 2)), wide = Math.max(...[0, 1].map(k => Math.max(...at.map(p => p[k])) - Math.min(...at.map(p => p[k])))); return {e, n, size: SIDES.find(s => s >= wide * 1.15) || 10000}; };
  function list() {
    const on = stage.chosen;
    drawn.replaceChildren(...stage.shapes.map(s => {
      const far = !stage.ground || !within(s), mine = on === s, remove = called(button(() => stage.remove(s.id), {class: 'off'}, icon(CROSS, 15)), TEXT.remove);
      const name = mine ? el('input', {value: s.name, 'aria-label': TEXT.rename, on: {change: e => stage.rename(s.id, e.target.value), keydown: e => { if (e.key === 'Enter') e.target.blur(); }}}) : button(() => { if (far) { const p = middle(carried([s], plane, stereo)[0].at); seen.go({...p, size: Math.max(side, p.size)}); } stage.choose(s.id); }, {class: 'pick'}, icon(SIGNS[s.kind], 19), el('span', {}, s.name));
      return el('div', {class: [mine && 'on', far && 'far'].filter(Boolean).join(' ')}, el('div', {class: 'row'}, name, remove), mine && s.kind !== 'line' ? values(s) : null);
    }), button(() => pick.click(), {class: 'bring'}, icon('<path d="M3 19V5h6l2 3h10v11z"/>', 18, 1.8), TEXT.bring));
    measure();
  }
  function measure() {                                        // the values of the chosen shape, as it is now
    const s = stage.chosen, line = !!s && s.kind === 'line' && s.at.length === 2 && !!stage.ground && within(s); dock.hidden = !line;
    if (line) {
      const m = {...shapes.line(stage.beneath(s), s.at), rough: approximate}; if (!dock.firstChild) dock.append(el('dl'), el('div', {class: 'graph'}, chart.sheet, el('small')), called(button(() => stage.choose(null), {}, icon(CROSS, 18)), TEXT.back));
      dock.firstChild.replaceChildren(...facts(s).map(([k, v]) => el('div', {}, el('dt', {}, k), el('dd', {}, v)))); chart.show(m); dock.querySelector('small').textContent = fill(TEXT.times, {x: chart.steep});
    } else if (s) { const d = drawn.querySelector('.on dl'); if (d) d.replaceWith(values(s)); }
    save();
  }

  // ── files ──  where the heights are approximate, every file says so in its name, and there is no terrain model to take for a measured one
  const stem = () => here.file() + (approximate ? '_' + TEXT.rough : ''), hand = (data, type, end) => give(data instanceof Blob ? data : new Blob([data], {type}), `${stem()}.${end}`);
  const written = () => here.named || (plane === stereo ? {at: (e, n) => [e, n]} : null);           // the coordinates in the files: those of the user's own files, or Stereo 70; else those of the plane, from its middle, where a drawing needs some
  const MAKE = {
    png() {
      const s = large && stage.chosen, line = s && s.kind === 'line' && !dock.hidden, more = line ? {h: 1340 * chart.shape, draw: (c, w) => chart.paint(c, w)} : large ? null : {h: 1340 * profile.shape, draw: (c, w) => profile.paint(c, w)};
      const words = [...here.caption([altitude(here.alt), model()].filter(Boolean).join(', ')), [fill(TEXT.times, {x: stage.times}), stage.boost > 1 && `${TEXT.boost} ${fill(TEXT.by, {x: num(stage.boost, stage.boost % 1 ? 1 : 0)})}`, stage.shade && fill(stage.shade === 1 ? TEXT.lit : TEXT.manifold, {a: angle(stage.azimuth), h: angle(stage.high)}), stage.contours && (stage.view === 'lidar' || stage.share < 1) && `${TEXT.contours} ${fill(TEXT.every, {d: num(stage.step, stage.step < 1 ? 1 : 0)})}`, !large && fill(TEXT.profile, {x: profile.steep})].filter(Boolean).join(' · ')];
      if (s) words.push(`${s.name}: ${facts(s).map(([k, v]) => `${k} ${v}`).join(' · ')}`); said(); words.push(credit.textContent);
      stage.picture(words, more).toBlob(b => hand(b, 'image/png', 'png'), 'image/png');
    },
    geojson: () => hand(shapes.geojson(stage.shapes, s => facts(s).map(([k, text, v, unit]) => [k, text, v, unit && text.startsWith('≈') ? '≈ ' + unit : unit]), plane), 'application/geo+json', 'geojson'), kml: () => hand(shapes.kml(stage.shapes, facts, here.caption('')[0], plane), 'application/vnd.google-earth.kml+xml', 'kml'),
    dxf: () => hand(shapes.dxf(stage.shapes, stage.beneath, TEXT.tools, written() || {at: (e, n) => [e - 5e6, n - 5e6]}), 'application/dxf', 'dxf'), csv: () => hand(shapes.csv(stage.shapes, stage.beneath, TEXT.columns.map((c, i) => approximate && i === 4 ? '≈ ' + c : c), (1.5).toLocaleString(TEXT.locale).includes(','), plane, written()), 'text/csv', 'csv'),
    tif: () => hand(shapes.tif(stage.ground, plane), 'image/tiff', 'tif'), stl: () => hand(shapes.stl(stage.ground, stage.up), 'model/stl', 'stl')
  }, NEEDS = ['geojson', 'kml', 'dxf', 'csv'];
  function save() {
    files.firstElementChild.textContent = TEXT.download;
    files.lastElementChild.replaceChildren(...Object.keys(MAKE).filter(k => k !== 'tif' || !approximate).map(k => { const b = button(() => { files.open = false; MAKE[k](); }, {}, TEXT.files[k]); b.disabled = !stage.ground || NEEDS.includes(k) && !stage.shapes.length; return b; }));
  }
  document.addEventListener('pointerdown', e => { if (!files.contains(e.target)) files.open = false; });
  const pick = el('input', {type: 'file', accept: '.geojson,.json,.kml', multiple: '', on: {change: () => { bring([...pick.files]); pick.value = ''; }}});
  async function bring(all) {
    for (const f of all) try {
      const got = shapes.opened(await f.text(), plane); if (!got.length) throw new Error('empty'); const ids = got.map(s => stage.add({...s, name: s.name || f.name.replace(/\.\w+$/, '')}));
      if (!stage.ground || !got.every(within)) seen.go({...middle(carried(got, plane, stereo).flatMap(s => s.at)), name: got.length === 1 ? got[0].name || '' : ''}); stage.choose(ids[0]);
    } catch (e) { console.error(e); note(fill(TEXT.unread, {file: f.name}), {alarm: true}); }
  }
  table.addEventListener('dragover', e => e.preventDefault()); table.addEventListener('drop', e => { e.preventDefault(); if (e.dataTransfer.files.length) bring([...e.dataTransfer.files]); });

  // how far from the nearest village, and which way; `towns`: [name, lat, lon]
  function near(towns, at) {
    const [lon, lat] = stereo.wgs(...at); let best = null, least = 1e9; for (const t of towns) { const d = Math.hypot((t[1] - lat) * 111.2, (t[2] - lon) * 78); if (d < least) { least = d; best = t; } }
    if (!best) return ''; const from = stereo.grid(best[2], best[1]), km = shapes.gone(from, at) / 1000; return km < .5 ? best[0] : km < 25 ? fill(TEXT.from, {d: num(km, 1), way: wind(shapes.bearing(from, at)), name: best[0]}) : '';
  }

  // ── in another language ──  a name that the page gave, and nobody changed, follows the language
  const named = (s, all) => { for (const w of all) { const [a, b] = w[s.kind].split('{n}'), n = s.name.slice(a.length, s.name.length - b.length); if (/^\d+$/.test(n) && s.name === a + n + b) return fill(TEXT.names[s.kind], {n}); } return s.name; };
  function speak() {
    if (stage.shapes.length) stage.shapes.forEach(s => { s.name = named(s, seen.names); });
    stage.canvas.setAttribute('aria-label', TEXT.turn); called(keep, TEXT.picture); called(larger, TEXT.larger); called(curtain, TEXT.curtain); toolbox(); if (!here) return;
    if (large) { head(); controls(); list(); dress(); said(); } else { steepness(); if (stage.ground) { profile.show(stage.ground); if (stage.frame()) profile.turn(stage.frame().right); } } stage.redraw();
  }
  try { const kept = JSON.parse(store(KEPT) || '[]'); if (kept.length) stage.shapes = kept; } catch (e) { console.error(e); }
  speak();
  return {
    table, panel, profile: profile.box, show, work, leave, speak, near, reading, stage, get plane() { return plane; },
    wear(name, hot) { stage.wear(name === 'satellite' ? 'satellite' : 'lidar'); if (hot !== undefined) stage.heat = hot; if (large) { dress(); said(); } note(''); },
    get large() { return large; }, get side() { return side; }, set side(v) { side = v; },
    // where the mouse is on one of the maps
    point(p) { if (!large) stage.mark(p); },
    // Escape first lets go of what is being drawn or is chosen here; `true` if there was anything
    get held() { return files.open || !!(stage.draft || stage.tool || stage.chosen); }, shut() { files.open = false; }
  };
}
