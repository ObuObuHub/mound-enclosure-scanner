/* The ground under a line, seen from the side: its height, what stands out of the landform (in the colours of the relief) and the straight line between its
   ends. Pointing at it marks the place on the ground; drawing across it measures between two places, along and up. */
function profileChart({TEXT, fill, num, el, seen}) {
  const svg = (tag, attrs, ...kids) => { const e = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const k in attrs) e.setAttribute(k, attrs[k]); e.append(...kids); return e; };
  const LEFT = 58, RIGHT = 30, TOP = 22, FOOT = 24, still = svg('g', {}), live = svg('g', {class: 'live'}), sheet = svg('svg', {class: 'sheet', tabindex: 0, role: 'img'}, still, live);
  let m = null, W = 0, H = 0, px = 1, tall = 1, steep = 1, low = 0, high = 0, held = null, over = null; const rise = v => `${m.rough ? '≈\u00a0' : ''}${v < 0 ? '−' : '+'}${num(Math.abs(v), m.rough ? 1 : 2)}\u00a0m`;      // rough: the heights are approximate
  const x = d => LEFT + d * px, y = h => TOP + (high - h) * tall, clean = (v, list) => list.find(d => d >= v) || list[list.length - 1], STEPS = [.1, .2, .5, 1, 2, 5, 10, 20, 50, 100, 200, 500, 1000];
  const at = d => { const i = Math.max(0, Math.min(m.d.length - 2, m.d.findIndex(v => v > d) - 1)), t = (d - m.d[i]) / (m.d[i + 1] - m.d[i] || 1), mix = a => a[i] + (a[i + 1] - a[i]) * t; return {d, z: mix(m.z), e: m.points[i][0] + (m.points[i + 1][0] - m.points[i][0]) * t, n: m.points[i][1] + (m.points[i + 1][1] - m.points[i][1]) * t}; };
  const text = (s, attrs) => { const e = svg('text', attrs); e.textContent = s; return e; };
  function draw() {
    const r = sheet.getBoundingClientRect(); W = Math.round(r.width); H = Math.round(r.height); if (!m || !W || !H) return;
    const known = [...m.z, ...m.land].filter(v => v === v); low = Math.min(...known); high = Math.max(...known); const range = Math.max(high - low, .05), room = H - TOP - FOOT - 6;
    px = Math.min((W - LEFT - RIGHT) / m.length, room / range); steep = [1, 2, 3, 4, 5, 6, 8, 10, 15, 20, 25, 30, 40, 50].filter(k => range * px * k <= room).pop() || 1; tall = px * steep;
    sheet.setAttribute('viewBox', `0 0 ${W} ${H}`); const foot = H - FOOT, up = clean(24 / tall, STEPS), along = clean(88 / px, STEPS), end = x(m.length), kids = [];
    for (let v = Math.ceil(low / up - 1e-6) * up; v <= high + 1e-6; v += up) kids.push(svg('path', {d: `M${LEFT} ${y(v).toFixed(1)}H${end.toFixed(1)}`, class: 'rule'}), text(num(Math.round(v * 10) / 10 || 0, up < 1 ? 1 : 0), {x: LEFT - 8, y: (y(v) + 4).toFixed(1), 'text-anchor': 'end'}));
    for (let d = 0; d <= m.length + 1e-6; d += along) if (d === 0 || m.length - d > 50 / px || m.length - d < 1e-6) kids.push(svg('path', {d: `M${x(d).toFixed(1)} ${foot}v4`, class: 'tick'}), text(num(d, along < 1 ? 1 : 0), {x: x(d).toFixed(1), y: foot + 17, 'text-anchor': 'middle'}));
    kids.push(svg('path', {d: `M${end.toFixed(1)} ${foot}v4`, class: 'tick'}), text(num(m.length, 1) + '\u00a0m', {x: Math.min(end, W - 30).toFixed(1), y: foot + 17, 'text-anchor': 'middle'}));
    const line = (a, from = 'M') => a.map((h, i) => `${i ? 'L' : from}${x(m.d[i]).toFixed(1)} ${y(h === h ? h : low).toFixed(1)}`).join(''), back = m.land.map((_, i) => { const k = m.land.length - 1 - i; return `L${x(m.d[k]).toFixed(1)} ${y(m.land[k]).toFixed(1)}`; }).join(''), between = pick => line(m.z.map((h, i) => pick(h, m.land[i]))) + back + 'Z';
    kids.push(svg('path', {d: `${line(m.z)}V${foot}H${LEFT}Z`, class: 'earth'}), svg('path', {d: between(Math.max), class: 'bank'}), svg('path', {d: between(Math.min), class: 'ditch'}), svg('path', {d: `M${LEFT} ${y(m.from).toFixed(1)}L${end.toFixed(1)} ${y(m.to).toFixed(1)}`, class: 'chord'}), svg('path', {d: line(m.z), class: 'top'}), svg('path', {d: `M${LEFT} ${foot}H${end.toFixed(1)}`, class: 'foot'}));
    if (m.most && Math.abs(m.most.h) * tall > 9) { const h = m.z[m.most.i], a = x(m.most.d), b = y(h), c = y(h - m.most.h), side = a > W - 90 ? -1 : 1; kids.push(svg('path', {d: `M${a.toFixed(1)} ${b.toFixed(1)}V${c.toFixed(1)}`, class: 'most'}), text(rise(m.most.h), {x: a + side * 7, y: ((b + c) / 2 + 4).toFixed(1), 'text-anchor': side < 0 ? 'end' : 'start', class: 'said'})); }
    still.replaceChildren(...kids); hover();
  }
  function hover() {
    const kids = []; if (m && over !== null) {
      const p = at(over), q = held !== null && Math.abs(held - over) * px > 3 ? at(held) : null, tag = (s, cx, cy, anchor = 'middle') => { const w = s.length * 7 + 12, left = Math.max(LEFT, Math.min(W - w, anchor === 'start' ? cx : anchor === 'end' ? cx - w : cx - w / 2)); kids.push(svg('rect', {x: left, y: cy - 11, width: w, height: 21, rx: 4}), text(s, {x: left + w / 2, y: cy + 4, 'text-anchor': 'middle', class: 'said'})); };
      if (q) {                                                // from one place to another: along at the height of the first, then up or down
        const a = x(q.d), b = x(p.d), c = y(q.z), d = y(p.z), up = p.z - q.z; kids.push(svg('path', {d: `M${a} ${c}H${b}V${d}`, class: 'legs'}), svg('circle', {cx: a, cy: c, r: 4.5}), svg('circle', {cx: b, cy: d, r: 4.5}));
        tag(`${num(Math.abs(p.d - q.d), 1)}\u00a0m`, (a + b) / 2, c + (up > 0 ? 15 : -14)); if (Math.abs(up) >= .005) tag(rise(up), b + (b >= a ? 8 : -8), (c + d) / 2, b >= a ? 'start' : 'end');
      } else { kids.push(svg('path', {d: `M${x(p.d)} ${TOP}V${H - FOOT}`, class: 'cross'}), svg('circle', {cx: x(p.d), cy: y(p.z), r: 4.5})); tag(`${num(p.d, 1)}\u00a0m  ·  ${m.rough ? '≈\u00a0' : ''}${num(p.z, m.rough ? 0 : 2)}\u00a0m`, x(p.d), Math.max(12, y(p.z) - 20)); }
    }
    live.replaceChildren(...kids); sheet.classList.toggle('busy', kids.length > 0);
  }
  const from = e => Math.max(0, Math.min(m.length, (e.clientX - sheet.getBoundingClientRect().left - LEFT) / px));
  const tell = () => { hover(); const p = over === null ? null : at(over); seen.at(p && [p.e, p.n]); };
  sheet.addEventListener('pointerdown', e => { if (!m) return; sheet.setPointerCapture(e.pointerId); held = over = from(e); tell(); e.preventDefault(); });
  sheet.addEventListener('pointermove', e => { if (!m) return; over = from(e); tell(); });
  sheet.addEventListener('pointerup', () => { held = null; }); sheet.addEventListener('pointercancel', () => { held = null; });
  sheet.addEventListener('pointerleave', () => { if (held === null) { over = null; tell(); } });
  sheet.addEventListener('keydown', e => { const by = {ArrowLeft: -1, ArrowRight: 1}[e.key]; if (!m || !by) return; e.preventDefault(); over = Math.max(0, Math.min(m.length, (over === null ? 0 : over) + by * (e.shiftKey ? 10 : 1) * m.length / 200)); tell(); });
  sheet.addEventListener('blur', () => { over = null; if (m) tell(); });
  new ResizeObserver(draw).observe(sheet);
  return {
    sheet, show(line) { m = line; over = held = null; draw(); }, get steep() { return steep; },
    // the same, in a picture `wide` points across
    paint(c, wide) {
      const k = wide / W, family = getComputedStyle(sheet).fontFamily; c.save(); c.scale(k, k);
      for (const e of still.querySelectorAll('path, text')) { const s = getComputedStyle(e), of = n => e.getAttribute(n); if (e.tagName === 'text') { c.fillStyle = s.fill; c.font = `${s.fontWeight} ${s.fontSize} ${family}`; c.textBaseline = 'alphabetic'; c.textAlign = {end: 'right', middle: 'center'}[of('text-anchor')] || 'left'; if (s.stroke !== 'none') { c.strokeStyle = s.stroke; c.lineWidth = parseFloat(s.strokeWidth); c.lineJoin = 'round'; c.strokeText(e.textContent, +of('x'), +of('y')); } c.fillText(e.textContent, +of('x'), +of('y')); continue; } const d = new Path2D(of('d')); c.globalAlpha = +s.opacity; if (s.fill !== 'none') { c.fillStyle = s.fill; c.fill(d); } if (s.stroke !== 'none') { c.setLineDash(s.strokeDasharray === 'none' ? [] : s.strokeDasharray.split(/[ ,]+/).map(parseFloat)); c.strokeStyle = s.stroke; c.lineWidth = parseFloat(s.strokeWidth); c.stroke(d); } c.globalAlpha = 1; }
      c.setLineDash([]); c.restore();
    }, get shape() { return H / W; }
  };
}
