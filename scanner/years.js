/* The satellite pictures of a place, from year to year. Esri keeps the earlier versions of its World Imagery (Wayback). Those in which the place changed are found
   from the newest back, each is asked for the day of its picture, and a day counts once, in its sharpest version. Nothing is asked before a place is open. */
function satelliteYears({TEXT, el, drawer, tiles: {archive, list, deepest}, told}) {
  const WORLD = 20037508.342789244, tabs = [], wait = (ms, off) => new Promise((go, no) => { setTimeout(go, ms); if (off) off.addEventListener('abort', () => no(off.reason)); }), quiet = p => p.then(() => {}, () => {});
  let versions = null, stop = new AbortController(), here = null, newest = null;
  const years = {
    days: [], at: null, wide: false, busy: false, lost: false,             // the days known so far, oldest first; the chosen one, or none: the ground as it is now; whether the years are drawn out; whether more are looked for; whether some could not be had
    open, close, tab, refresh,
    written: day => new Date(day.on).toLocaleDateString(TEXT.locale, {day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC'})
  };
  function tell() { refresh(); told(); }
  function pick(day) { years.at = day; tell(); }

  // the days come slowly, and one question in five gets no answer at all: it is put again beside the first, and whichever is answered counts
  function ask(address, off) {
    const all = new AbortController(), end = () => all.abort();
    if (off.aborted) end();
    off.addEventListener('abort', end);
    return Promise.any([0, 2, 4, 7, 11, 16, 23, 32].map(async (after, i) => {
      if (all.signal.aborted) throw all.signal.reason;
      if (after) await wait(after * 1e3, all.signal);         // given up as soon as one is answered
      const r = await fetch(address, {signal: all.signal, cache: i ? 'no-store' : 'default'}), d = r.ok && await r.json();       // one that went through the cache would wait there for the first
      if (!d || d.error) throw new Error(r.status);
      return d;
    })).catch(() => { throw new Error('no answer from ' + new URL(address).host); }).finally(() => { end(); off.removeEventListener('abort', end); });
  }

  const pictures = [];                                        // those asked about so far, with their outlines: a place inside one of them needs no other question
  const within = (rings, x, y) => rings.reduce((odd, ring) => ring.reduce((odd, [c, d], i) => { const [a, b] = ring[i ? i - 1 : ring.length - 1]; return b > y !== d > y && x < a + (y - b) / (d - b) * (c - a) ? !odd : odd; }, odd), false);
  const same = at => !!here && !!at && at.x === here.x && at.y === here.y;
  function close(next) {                                      // unless the next place is the one that is open
    if (same(next)) return;
    stop.abort(); here = newest = null; Object.assign(years, {days: [], at: null, busy: false, lost: false}); tell();
  }
  async function open(at) {                                   // the place on the map of the web, in its metres
    if (same(at)) return;
    close(); here = at; years.busy = true; refresh();
    const off = (stop = new AbortController()).signal, asked = [], jobs = [], lost = [], {x: X, y: Y} = at;
    await new Promise(go => requestAnimationFrame(() => requestAnimationFrame(go))); await wait(300);       // the place is drawn first, and who only passes to the next one asks for nothing
    if (off.aborted) return;
    const minute = new AbortController(), enough = () => minute.abort(), late = setTimeout(enough, 60e3); off.addEventListener('abort', enough);
    async function day(v, z) {
      const layer = `${v.days}/${23 - z}`, known = pictures.filter(p => p.layer === layer).find(p => within(p.rings, X, Y)); if (known) return known.on;
      const where = {f: 'json', where: '1=1', outFields: 'SRC_DATE2', outSR: 102100, geometryPrecision: 0, geometryType: 'esriGeometryPoint', spatialRel: 'esriSpatialRelIntersects', geometry: JSON.stringify({x: X, y: Y, spatialReference: {wkid: 102100}})};
      const {features: [one]} = await ask(`${layer}/query?${new URLSearchParams(where)}`, minute.signal);
      if (!one || !one.attributes.SRC_DATE2) throw new Error('no day for version ' + v.n);
      const on = new Date(one.attributes.SRC_DATE2).toISOString().slice(0, 10); pictures.push({layer, on, rings: one.geometry.rings});
      return on;
    }
    function found(v, z, on, last) {
      if (off.aborted) return;
      const had = years.days.find(d => d.on === on), day = had && had.z >= z ? had : {on, z, early: v.out < '2022-06-08', address: (z, x, y) => `${archive}/WMTS/1.0.0/default028mm/MapServer/tile/${v.n}/${z}/${y}/${x}`};
      // `early`: from then on Esri names fewer sources
      if (day !== had) years.days = years.days.filter(d => d !== had).concat(day).sort((a, b) => a.on < b.on ? -1 : 1);
      if (last || had && newest === had) newest = day;
      if (years.at ? years.at === had : last && years.wide) years.at = day;
      tell();
    }
    try {
      if (!versions) versions = Object.entries(await ask(list, minute.signal)).map(([n, v]) => ({n, out: /\d{4}-\d\d-\d\d/.exec(v.itemTitle)[0], days: v.metadataLayerUrl})).sort((a, b) => a.out < b.out ? 1 : -1);
      for (let i = 0, z = deepest, bytes = 0; i < versions.length;) {
        const m = 2 * WORLD / 2 ** z, d = await ask(`${archive}/MapServer/tilemap/${versions[i].n}/${z}/${Math.floor((WORLD - Y) / m)}/${Math.floor((X + WORLD) / m)}`, minute.signal);
        if (!d.data[0]) { if (z < deepest) break; z--; bytes = 0; continue; }       // the earlier versions end one level sooner
        const at = d.select ? versions.findIndex(v => v.n === String(d.select[0])) : i, v = versions[at], level = z, last = !asked.length;
        if (at < i) throw new Error('version out of order: ' + d.select);
        if (d.size[0] !== bytes) {                            // otherwise the same picture, published again
          const on = quiet(asked.length > 2 ? asked[asked.length - 3] : Promise.resolve()).then(() => day(v, level));       // three questions at a time
          asked.push(on); jobs.push(on.then(on => found(v, level, on, last)));
        }
        bytes = d.size[0]; i = at + 1;
      }
    } catch (e) { lost.push(e.message); }
    (await Promise.allSettled(jobs)).forEach(r => { if (r.status === 'rejected') lost.push(r.reason.message); }); clearTimeout(late);
    if (off.aborted) return;
    if (lost.length) { console.warn('satellite:', lost.join('; ')); years.lost = true; }
    years.busy = false; tell();
  }

  // the years behind the title of a view (see `drawer`); `worn` tells whether it shows the picture of a day already
  function tab(worn) {
    const year = d => d.on.slice(0, 4), twice = d => years.days.filter(k => year(k) === year(d)).length > 1, short = d => twice(d) ? new Date(d.on).toLocaleDateString(TEXT.locale, {month: 'short', year: 'numeric', timeZone: 'UTC'}) : year(d);
    const t = drawer({name: () => TEXT.years, open: years, all: () => years.days, at: () => years.at, pick, worn, words: d => [short(d), years.written(d)], rest: d => [el('i', {}, years.written(d).slice(0, -4)), el('b', {}, year(d))],
      end: () => years.busy ? '…' : years.lost ? TEXT.noYears : '', told: () => { if (years.wide && !years.at) years.at = newest; tell(); }});
    tabs.push(t); return t.box;
  }
  function refresh() { tabs.forEach(t => t.refresh()); }
  return years;
}
