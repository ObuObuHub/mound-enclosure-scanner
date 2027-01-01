/* A site in 3D. Its ground wears the LiDAR relief or the satellite picture, each with the local relief in colours; lines, outlines and points are drawn
   on it, and measured on the heights as they were read, however the ground is shown. */
function siteView({TEXT, fill, num, el, still, tiles, seen}) {
  const RAD = Math.PI / 180, INK = '#1f282d', MARK = '#ffe100', WORLD = stereo.HALF, LIGHT = [-.612, .612];       // LIGHT: from the upper left, about 30 degrees above the horizon; it stays with the viewer
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const canvas = el('canvas', {tabindex: 0, role: 'img'}), notes = el('canvas', {class: 'notes', 'aria-hidden': 'true'}), pen = notes.getContext('2d'), gl = canvas.getContext('webgl2', {antialias: devicePixelRatio >= 1.5});
  if (!gl) throw new Error('no WebGL 2 here');

  // ── drawing ──
  const exact = '#version 300 es\n precision highp float; precision highp int; precision highp sampler2D;';
  const shared = `uniform sampler2D ground; uniform mat4 see; uniform int n; uniform float cell, times, boost;
    float cellHigh(ivec2 k) { vec2 h = texelFetch(ground, k, 0).rg; return (h.r + h.g * (1. + (boost - 1.) / (1. + abs(h.g) / 2.5))) * times; }      // the same as raised() below
    float high(vec2 at) { vec2 p = clamp(vec2(at.x, -at.y) / cell + .5 * float(n) - .5, vec2(0.), vec2(float(n) - 1.001)); ivec2 k = ivec2(p); vec2 f = p - vec2(k); return mix(mix(cellHigh(k), cellHigh(k + ivec2(1, 0)), f.x), mix(cellHigh(k + ivec2(0, 1)), cellHigh(k + ivec2(1, 1)), f.x), f.y); }`;
  function program(vertex, fragment) {
    const p = gl.createProgram();
    [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]].forEach(([kind, text]) => { const s = gl.createShader(kind); gl.shaderSource(s, exact + text); gl.compileShader(s); gl.attachShader(p, s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s)); });
    gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(p));
    return {p, at: new Proxy({}, {get: (kept, k) => k in kept ? kept[k] : kept[k] = gl.getUniformLocation(p, k)})};
  }
  const land = program(`${shared}
    uniform int part, skip; uniform float low; out vec2 at;
    void main() {                                             // part 0: the ground, strip by strip; part 1: the four sides of the block
      int along = min((gl_VertexID >> 1) * skip, n - 1), foot = gl_VertexID & 1, last = n - 1;
      ivec2 k = part == 0 ? ivec2(along, min((gl_InstanceID + foot) * skip, last)) : gl_InstanceID == 0 ? ivec2(along, 0) : gl_InstanceID == 1 ? ivec2(along, last) : gl_InstanceID == 2 ? ivec2(0, along) : ivec2(last, along);
      at = vec2(k.x, last - k.y) * cell - .5 * float(last) * cell;
      gl_Position = see * vec4(at, part == 1 && foot == 1 ? low : cellHigh(k), 1.);
    }`, `
    in vec2 at; out vec4 ink;
    uniform sampler2D lean, form, sky, drape; uniform int part, steps; uniform float times, boost, photo, shade, heat, half0, every, from, size, top, cell, split, cut; uniform vec2 right; uniform vec3 lamp;
    vec2 sheet(vec2 at) { return vec2(at.x, -at.y) / size + .5; }
    float up(vec2 at, float level) { return textureLod(form, sheet(at), level).g * times; }
    float sun() {                                             // 1 where the lamp is seen past what stands out of the landform, 0 in full shadow; the ray climbs until nothing is higher
      float side = length(lamp.xy), rise = lamp.z / side, here = up(at, 0.), far = min((top - here) / rise, .25 * size), clear = 1.;
      if (far < cell || steps == 0) return 1.;
      vec2 way = lamp.xy / side; float all = float(steps);
      for (int i = 1; i <= steps; i++) {                      // small steps near the point, where small things stand, longer ones farther away
        float s = float(i) / all, t = far * s * s; vec2 q = at + way * t;
        if (max(abs(q.x), abs(q.y)) > .5 * size) break;
        clear = min(clear, 1. + (here + rise * t - up(q, log2(max(1., 2. * far * s / all / cell)))) / (.3 * rise * t + .03 * times));
      }
      return smoothstep(0., 1., clear);
    }
    // The landform is lit softly, by one lamp; what stands out of it is lit as if its own slope were level, so that a bank shows as well on a mountain side as on a plain
    // and no side goes black. What is steep is darker whichever way it faces, as a lamp alone hides the banks that run towards it. Where the micro-relief is raised, the
    // faint forms gain almost all of it in the light, the strong ones less, and the shadows stay as they were: a mound keeps its shaded side beside clearer furrows.
    float shaded(vec2 slope) {                                // the hillshade of the surface itself, as GIS programs draw it; level ground gets .86 whatever the elevation of the light
      float rise = max(lamp.z, .34), side = sqrt(1. - rise * rise), give = 0.; vec3 skin = normalize(vec3(-slope, 1.));      // lit as from 20 degrees at least, or a low light would leave every furrow white on one side and black on the other
      if (shade < 1.5) give = max(0., dot(skin, vec3(normalize(lamp.xy) * side, rise))) * mix(.3, 1., sun());
      else for (int i = 0; i < 4; i++) {                      // azimuths of 225, 270, 315 and 360 degrees (Mark 1992), weighted by the way the slope faces as QGIS and GDAL do
        float a = radians(225. + 45. * float(i)), s = dot(slope, slope), c; vec2 way = vec2(sin(a), cos(a)); c = dot(slope, way); give += .5 * (s > 0. ? c * c / s : .5) * max(0., dot(skin, vec3(way * side, rise)));
      }
      give /= rise; return give < 1. ? .12 + .74 * give : 1.18 - .32 * exp((1. - give) * .74 / .32);
    }
    float lit(vec4 l) {
      vec2 broad = l.xy * times, fine = l.zw * boost * times, way = normalize(lamp.xy); fine /= 1. + (1. - 1. / boost) * length(fine) / 1.2; float side = length(lamp.xy), steep = length(fine);
      if (shade > .5) return shaded(broad + fine);
      vec3 plane = normalize(vec3(-broad, 1.)), along = normalize(vec3(way, dot(broad, way)));
      float whole = mix(1., clamp(dot(plane, lamp) / lamp.z, 0., 1.7), .5), part = clamp(dot(normalize(vec3(-broad - fine, 1.)), along * side + plane * lamp.z) / lamp.z, 0., 1.9);
      return whole * (.34 * mix(.3, 1., texture(sky, sheet(at)).r) + .66 * part * mix(.25, 1., sun())) * (1. - .3 * steep / (steep + .4));
    }
    void main() {
      if (part == 1) { ink = vec4(vec3(.66, .675, .665) * (.86 + .14 * abs(dot(abs(at.x) > abs(at.y) ? vec2(1., 0.) : vec2(0., 1.), right))), 1.); return; }
      vec4 l = texture(lean, sheet(at)), f = texture(form, sheet(at));
      bool dressed = photo > .5 && gl_FragCoord.x < split;
      float t = f.g / (abs(f.g) + half0), much = abs(t) * heat; vec3 pole = t > 0. ? vec3(.92, .41, .255) : vec3(.27, .44, .86), c;
      if (dressed) c = mix(texture(drape, sheet(at)).rgb, pole, much * .7) * (shade > .5 ? mix(1., lit(l) / .86, .85) : 1.);
      else {
        c = mix(vec3(.84), pole, much) * lit(l);
        vec2 even = textureLod(form, sheet(at), log2(4. / cell)).rg; float v = (even.r + even.g + from) / every, w = fwidth(v), fifth = step(mod(floor(v + .5), 5.), .5);      // contours of the real height, every fifth heavier
        if (every > 0.) c = mix(c, vec3(.12, .15, .17), (1. - smoothstep(0., 1., abs(fract(v - .5) - .5) / w - .3 - .3 * fifth)) * .3 * (1. - smoothstep(.25, .5, w)));
      }
      c = mix(c, vec3(.55), .8 * f.b);                        // nothing was measured here
      if (cut > .5) { float s = dot(at, vec2(right.y, -right.x)); c = mix(c, vec3(.12, .15, .17), (1. - smoothstep(.3, 1.3, abs(s) / fwidth(s))) * .55); }      // where the profile beside a small picture runs
      ink = vec4(c, 1.);
    }`);
  // lines on the ground: every piece a strip of even width on the screen, a little nearer to the eye than the ground it lies on
  const ways = program(`${shared}
    in vec3 a, b; uniform vec2 screen; uniform float wide, laid, near;
    void main() {
      vec4 A = see * vec4(a.xy, laid > .5 ? high(a.xy) : a.z, 1.), B = see * vec4(b.xy, laid > .5 ? high(b.xy) : b.z, 1.);
      if (A.w < near || B.w < near) { gl_Position = vec4(2., 2., 2., 1.); return; }
      vec2 d = (B.xy / B.w - A.xy / A.w) * screen; d = length(d) > 1e-4 ? normalize(d) : vec2(1., 0.);
      bool end = (gl_VertexID & 1) == 1; float side = (gl_VertexID & 2) == 2 ? 1. : -1.; vec4 P = end ? B : A;
      P.xy += (vec2(-d.y, d.x) * side + d * (end ? .5 : -.5)) * wide / screen * P.w; P.z -= .0016 * P.w; gl_Position = P;
    }`, `uniform vec4 colour; out vec4 ink; void main() { ink = colour; }`);
  gl.enable(gl.DEPTH_TEST);
  const [ground, lean, form, sky, drape] = [0, 1, 2, 3, 4].map(() => gl.createTexture()), finer = gl.getExtension('EXT_texture_filter_anisotropic');
  gl.useProgram(land.p); ['ground', 'lean', 'form', 'sky', 'drape'].forEach((k, i) => gl.uniform1i(land.at[k], i)); gl.useProgram(ways.p); gl.uniform1i(ways.at.ground, 0);
  const nothing = gl.createVertexArray(), strings = gl.createVertexArray(), pieces = gl.createBuffer();
  gl.bindVertexArray(strings); gl.bindBuffer(gl.ARRAY_BUFFER, pieces); ['a', 'b'].forEach((k, i) => { const at = gl.getAttribLocation(ways.p, k); gl.enableVertexAttribArray(at); gl.vertexAttribPointer(at, 3, gl.FLOAT, false, 24, 12 * i); gl.vertexAttribDivisor(at, 1); });
  function bind(i, texture, min, mag) {
    gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, texture); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    [[gl.TEXTURE_MIN_FILTER, min], [gl.TEXTURE_MAG_FILTER, mag], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]].forEach(([k, v]) => gl.texParameteri(gl.TEXTURE_2D, k, v));
    if (finer && min !== gl.NEAREST) gl.texParameterf(gl.TEXTURE_2D, finer.TEXTURE_MAX_ANISOTROPY_EXT, 8);
  }
  // up to four numbers per cell, with ever coarser copies, so that furrows fade into their mean instead of flickering when seen small
  function layers(i, texture, n, parts) {
    bind(i, texture, gl.LINEAR_MIPMAP_LINEAR, gl.LINEAR);
    let a = new Float32Array(n * n * 4), level = 0; parts.forEach((v, c) => { for (let k = 0; k < n * n; k++) a[k * 4 + c] = v[k]; });
    for (;; level++) {
      gl.texImage2D(gl.TEXTURE_2D, level, gl.RGBA16F, n, n, 0, gl.RGBA, gl.FLOAT, a); if (n === 1) break;
      const m = n >> 1, b = new Float32Array(m * m * 4); for (let y = 0; y < m; y++) for (let x = 0; x < m; x++) for (let c = 0; c < 4; c++) { const k = (y * 2 * n + x * 2) * 4 + c; b[(y * m + x) * 4 + c] = (a[k] + a[k + 4] + a[k + n * 4] + a[k + n * 4 + 4]) / 4; }
      a = b; n = m;
    }
  }

  // ── the ground ──
  let g = null, rise = null, half = 0, base = 0, span = [0, 0], top = 0, bottom = 0, lines = 1, tallest = 0;        // tallest: the most that anything stands out of the landform; rise: what stands out of the landform, as it is shown; base: the height, above g.low, that the picture stands on
  let times = 1, boost = 1, heat = true, heatOn = {lidar: true, satellite: false}, scale = .25, contours = true, view = 'lidar', share = 1;      // scale: m, the local relief drawn in half colour; share: how much of the picture the satellite takes, beside the relief
  function slopes(a, n, cell) {
    const e = new Float32Array(n * n), s = new Float32Array(n * n);
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const k = i * n + j, l = j ? k - 1 : k, r = j < n - 1 ? k + 1 : k, u = i ? k - n : k, d = i < n - 1 ? k + n : k; e[k] = (a[r] - a[l]) / (r - l) / cell; s[k] = (a[u] - a[d]) / ((d - u) / n) / cell; }
    return [e, s];
  }
  function dressGround() {                                    // everything that is read from the heights as they are shown
    const n = g.size, flat = g.land.map(v => v - base), both = new Float32Array(2 * n * n); for (let k = 0; k < n * n; k++) { both[2 * k] = flat[k]; both[2 * k + 1] = rise[k]; }
    bind(0, ground, gl.NEAREST, gl.NEAREST); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG32F, n, n, 0, gl.RG, gl.FLOAT, both);
    layers(1, lean, n, [...slopes(flat, n, g.cell), ...slopes(rise, n, g.cell)]); layers(2, form, n, [flat, rise, g.gap]); tallest = rise.reduce((a, v) => v > a ? v : a, 0);
  }
  // The micro-relief: faint forms are raised by all of `boost`, those of metres by less (2.5 m by half of it), so that a bank shows on a mountain side before its ravines turn to spikes.
  const raised = v => v * (1 + (boost - 1) / (1 + Math.abs(v) / 2.5));
  const part = (a, q) => { const s = Float32Array.from({length: 4096}, (_, i) => a[Math.floor((i + .5) * a.length / 4096)]).sort(); return s[clamp(Math.round(q * 4095), 0, 4095)]; };
  function bounds() {                                         // how high and how low the picture goes
    top = -Infinity; bottom = Infinity; const {land} = g;
    for (let k = 0; k < land.length; k++) { const v = (land[k] - base + raised(rise[k])) * times; if (v > top) top = v; if (v < bottom) bottom = v; }
  }
  function load(next, keep) {
    g = next; half = g.size * g.cell / 2; rise = g.z.map((v, k) => v - g.land[k]); base = part(g.z, .5); span = [part(g.z, .01), part(g.z, .99)];
    lines = [.2, .5, 1, 2, 5, 10].find(d => (span[1] - span[0]) / d <= 16) || 20;
    dressGround(); const m = Math.round(Math.sqrt(g.sky.length)); bind(3, sky, gl.LINEAR, gl.LINEAR); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, m, m, 0, gl.RED, gl.FLOAT, g.sky);
    if (!keep) { const usual = part(rise.map(Math.abs), .9); scale = [.1, .25, .5, 1].find(s => s >= .55 * usual) || 2; if (half > 1000) scale = Math.min(scale, .5); times = clamp(Math.round(.16 * half / Math.max(span[1] - span[0], .1)), 1, 8); zoom = 1; aim = [0, 0]; }
    bounds(); string();
  }
  const steepest = () => g ? clamp(Math.round(1.2 * half / Math.max(span[1] - span[0], .1)), 3, 20) : 20;
  const shown = (x, y) => { const e = g.e + x, n = g.n + y; return (shapes.height(g, e, n, g.land) - base + raised(shapes.height(g, e, n, rise))) * times; };
  const inBlock = (x, y) => Math.abs(x) <= half && Math.abs(y) <= half;

  // ── the satellite picture, laid along the grid of the ground ──
  const sheet = document.createElement('canvas'), brush = sheet.getContext('2d'); let laid = null, blank = true;
  function lay({address, deepest, side}) {
    const S = Math.min(half > 200 ? 4096 : 2048, gl.getParameter(gl.MAX_TEXTURE_SIZE)), [X, Y, Xe, Ye, Xn, Yn] = g.map, turn = Xe * Yn - Xn * Ye, mine = {address, e: g.e, n: g.n, half, there: false}; laid = mine;
    const finest = 2 * half * Math.hypot(Xe, Ye) / S, z = Math.min(deepest, Math[half > 1000 ? 'floor' : 'ceil'](Math.log2(2 * WORLD / side / finest))), m = 2 * WORLD / side / 2 ** z, s = S / 2 / half, wide = half * 1.03 * (Math.abs(Xe) + Math.abs(Xn)), first = v => Math.floor(v / m / side);
    sheet.width = sheet.height = S; brush.fillStyle = '#d9dbd9'; brush.fillRect(0, 0, S, S); if (blank) put();
    let left = 0, came = 0;
    for (let x = first(X - wide + WORLD); x <= first(X + wide + WORLD); x++) for (let y = first(WORLD - Y - wide); y <= first(WORLD - Y + wide); y++) {
      const picture = new Image(), u = x * side * m - WORLD - X, v = WORLD - y * side * m - Y; left++;
      const done = ok => {
        if (mine !== laid) return;
        if (ok) { came++; brush.setTransform(s * m * Yn / turn, s * m * Ye / turn, s * m * Xn / turn, s * m * Xe / turn, S / 2 + s * (u * Yn - v * Xn) / turn, S / 2 - s * (v * Xe - u * Ye) / turn); brush.drawImage(picture, 0, 0, side + .6, side + .6); brush.setTransform(1, 0, 0, 1, 0, 0); }
        if (--left) return;
        mine.there = true; if (came) put(); blank = !came; seen.laid(came > 0);
      };
      picture.crossOrigin = 'anonymous'; picture.onload = () => done(true); picture.onerror = () => done(false); picture.src = address(z, x, y);
    }
  }
  function put() { bind(4, drape, gl.LINEAR_MIPMAP_LINEAR, gl.LINEAR); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, sheet); gl.generateMipmap(gl.TEXTURE_2D); draw(); }
  function wear(name) {
    view = name; heat = heatOn[view]; if (!g) return;
    if (view === 'satellite') { const t = tiles.satellite; if (!laid || laid.address !== t.address || laid.e !== g.e || laid.n !== g.n || laid.half !== half) { if (!laid || laid.e !== g.e || laid.n !== g.n || laid.half !== half) blank = true; lay(t); } }
    draw();
  }

  // ── the camera ──
  let turn = 0, tilt = 90, zoom = 1, aim = [0, 0], frame = null, flat = false;
  const foot = () => bottom - .05 * half;
  const ROOM = {top: 66, foot: 40}, CORNER = {top: 26, foot: 44};       // px kept free for what floats over the scene
  let small = false;                                          // beside the maps, where it is only turned and brought closer
  function look(w, h, room = small ? CORNER : ROOM) {
    const up90 = clamp((tilt - 62) / 28, 0, 1), f = 1 / Math.tan((14 - 13.6 * up90 * up90 * (3 - 2 * up90)) * RAD), [ct, st, cp, sp] = [Math.cos(turn * RAD), Math.sin(turn * RAD), Math.sin(tilt * RAD), Math.cos(tilt * RAD)], near = clamp(zoom - 1, 0, 1), az = near * (g ? (shapes.height(g, g.e + aim[0], g.n + aim[1], g.land) - base) * times : 0);
    const X = [ct, -st, 0, 0], Y = [cp * st, cp * ct, sp, 0], Z = [-sp * st, -sp * ct, cp, 0], on = (R, c) => R[0] * c[0] + R[1] * c[1] + R[2] * c[2] + R[3];
    // stand back until the whole block fits whichever way it is turned, and keep it in the middle
    const outer = corners(); let away = 1.3 * half * f, middle = 0;
    for (let i = 0; i < 6; i++) { const at = outer.map(c => { const d = away - on(Z, c); return [Math.abs(on(X, c)) * f * h / w / d, on(Y, c) * f / d]; }), up = Math.max(...at.map(s => s[1])), down = Math.min(...at.map(s => s[1])); middle = (up + down) / 2 + (room.top - room.foot) / h; away *= Math.max(...at.map(s => s[0]), (up - down) / 2 * h / (h - room.top - room.foot)) / .97; }
    away /= zoom; middle *= (1 - near) / zoom;
    for (const R of [X, Y, Z]) R[3] = -(R[0] * aim[0] + R[1] * aim[1] + R[2] * az); Z[3] -= away;
    const front = Math.max(away * .06, away - 4 * half), back = away + 6 * half;
    return {w, h, f, ct, st, X, Y, Z, away, middle, front, right: [ct, -st], per: away / f / h * 2, eye: [0, 1, 2].map(k => (k < 2 ? aim[k] : az) + Z[k] * away),
      see: [0, 1, 2, 3].flatMap(j => [f * h / w * X[j], f * Y[j] + middle * Z[j], (back + front) / (front - back) * Z[j] + (j === 3 ? 2 * back * front / (front - back) : 0), -Z[j]])};
  }
  const corners = () => [...[[-1, 1], [1, 1], [-1, -1], [1, -1]].flatMap(([a, b]) => [[a * half, b * half, shown(a * half * .999, b * half * .999)], [a * half, b * half, foot()]]), [0, 0, shown(0, 0)], [0, half * 1.1, shown(0, half * .999)], ...[[0, -1.1], [1.1, 0], [0, 1.1], [-1.1, 0]].map(([a, b]) => [a * half, b * half, foot()])];
  function spot(v, x, y, z) { const p = [0, 1, 3].map(k => v.see[k] * x + v.see[k + 4] * y + v.see[k + 8] * z + v.see[k + 12]); return p[2] > v.front * .5 ? [(p[0] / p[2] + 1) * v.w / 2, (1 - p[1] / p[2]) * v.h / 2] : null; }
  const on = (v, [e, n]) => inBlock(e - g.e, n - g.n) ? spot(v, e - g.e, n - g.n, shown(e - g.e, n - g.n)) : null;
  // the ground under a point of the picture: along the ray from the eye, first in steps of a cell, then ever closer
  function under(px, py) {
    const v = frame; if (!g || !v) return null;
    const a = (px / v.w * 2 - 1) * v.w / v.h / v.f, b = (1 - py / v.h * 2 + v.middle) / v.f, d = [0, 1, 2].map(k => v.X[k] * a + v.Y[k] * b - v.Z[k]), o = v.eye; let t0 = 0, t1 = 1e9;
    for (const [k, lo, hi] of [[0, -half, half], [1, -half, half], [2, bottom - 1, top + 1]]) { if (Math.abs(d[k]) < 1e-9) { if (o[k] < lo || o[k] > hi) return null; continue; } const p = (lo - o[k]) / d[k], q = (hi - o[k]) / d[k]; t0 = Math.max(t0, Math.min(p, q)); t1 = Math.min(t1, Math.max(p, q)); }
    if (t0 >= t1) return null;
    const over = t => o[2] + d[2] * t - shown(clamp(o[0] + d[0] * t, -half, half), clamp(o[1] + d[1] * t, -half, half)), steps = clamp(Math.ceil((t1 - t0) * Math.hypot(d[0], d[1]) / g.cell), 48, 3000), one = (t1 - t0) / steps;
    if (over(t0) < 0) return null;                            // a side of the block
    for (let i = 1; i <= steps; i++) if (over(t0 + one * i) <= 0) { let lo = t0 + one * (i - 1), hi = lo + one; for (let k = 0; k < 14; k++) { const m = (lo + hi) / 2; over(m) > 0 ? lo = m : hi = m; } return [g.e + clamp(o[0] + d[0] * hi, -half, half), g.n + clamp(o[1] + d[1] * hi, -half, half)]; }
    return null;
  }

  // ── what is drawn on the ground ──
  let all = [], chosen = null, tool = null, draft = null, tip = null, mark = null, strung = [], counts = 0;       // all: {id, kind, name, at}; draft: the one being drawn; tip: where the pointer is on the ground; mark: a point shown by the profile
  const find = id => all.find(s => s.id === id), undone = [];
  const keep = () => { undone.push(JSON.stringify(all)); if (undone.length > 60) undone.shift(); };
  function string() {                                         // the pieces of every line, for the graphics card
    strung = []; if (!g) return; const data = [], loc = ([e, n]) => [e - g.e, n - g.n];
    const add = (style, at, closed) => { const from = data.length / 6, p = shapes.along(at, Math.max(g.cell, half / 500), closed).map(loc); if (closed) p.push(p[0]); for (let i = 1; i < p.length; i++) if (inBlock(...p[i - 1]) && inBlock(...p[i])) data.push(...p[i - 1], 0, ...p[i], 0); const count = data.length / 6 - from; if (count) strung.push({...style, from, count, laid: true}); };
    const raw = (style, a, b) => { strung.push({...style, from: data.length / 6, count: 1, laid: false}); data.push(...a, ...b); };
    for (const s of all) { if (s.kind === 'point') continue; add({on: s.id === chosen, id: s.id}, s.at, s.kind === 'area'); }
    if (draft) { const at = tip && draft.at.length ? [...draft.at, tip] : draft.at; if (at.length > 1) add({on: true}, at, false); if (draft.kind === 'area' && at.length > 2) add({on: true, faint: true}, [at[at.length - 1], at[0]], false); }
    // across and up: the two sides that a line stands on
    const s = draft && draft.kind === 'line' && draft.at.length && tip ? {at: [draft.at[0], tip]} : find(chosen); if (s && (s.kind || 'line') === 'line' && s.at.length === 2) { const [a, b] = s.at.map(loc); if (inBlock(...a) && inBlock(...b)) { const p = shown(...a), q = shown(...b), c = p < q ? [...b, p] : [...a, q]; raw({leg: true}, p < q ? [...a, p] : [...b, q], c); raw({leg: true}, c, p < q ? [...b, q] : [...a, p]); } }
    gl.bindBuffer(gl.ARRAY_BUFFER, pieces); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.DYNAMIC_DRAW); counts = data.length / 6;
  }

  let shade = 0, azimuth = 315, high = 35;                    // 0: the light of the page, which stays with the viewer, so turning the ground moves its shadows and brings out faint forms; 1: a light of chosen azimuth and elevation, fixed to the ground; 2: four of them
  const lampOver = v => { const a = azimuth * RAD, h = high * RAD, c = Math.max(.01, Math.cos(h)); return shade ? [Math.sin(a) * c, Math.cos(a) * c, Math.sin(h)] : [LIGHT[0] * v.ct + LIGHT[1] * v.st, -LIGHT[0] * v.st + LIGHT[1] * v.ct, Math.sqrt(1 - LIGHT[0] ** 2 - LIGHT[1] ** 2)]; };
  const colours = {casing: [.12, .157, .176], on: [1, .882, 0], off: [1, 1, 1]};
  function render(v, width, height, skip = 1, steps = 40) {
    if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; }
    gl.viewport(0, 0, width, height); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.disable(gl.BLEND); gl.depthFunc(gl.LEQUAL); gl.depthMask(true);
    gl.useProgram(land.p); gl.bindVertexArray(nothing); const u = land.at, dot = width / v.w;
    gl.uniformMatrix4fv(u.see, false, v.see); gl.uniform1i(u.n, g.size); gl.uniform1i(u.skip, skip); gl.uniform1i(u.steps, steps); gl.uniform2fv(u.right, v.right); gl.uniform3fv(u.lamp, lampOver(v));
    Object.entries({photo: +(view === 'satellite'), shade, split: view === 'satellite' ? share * width : 0, heat: +heat, half0: scale, cell: g.cell, times, boost, low: foot(), cut: +small, every: contours ? lines : 0, top: tallest * times, size: 2 * half, from: (g.low + base) % (5 * lines)}).forEach(([k, x]) => gl.uniform1f(u[k], x));
    const m = Math.ceil((g.size - 1) / skip) + 1;
    gl.uniform1i(u.part, 0); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 2 * m, m - 1); gl.uniform1i(u.part, 1); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 2 * m, 4);
    if (!counts) return;
    gl.useProgram(ways.p); gl.bindVertexArray(strings); gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
    const w = ways.at; gl.uniformMatrix4fv(w.see, false, v.see); gl.uniform1i(w.n, g.size); Object.entries({cell: g.cell, times, boost, near: v.front}).forEach(([k, x]) => gl.uniform1f(w[k], x)); gl.uniform2f(w.screen, width, height);
    gl.bindBuffer(gl.ARRAY_BUFFER, pieces); const at = ['a', 'b'].map(k => gl.getAttribLocation(ways.p, k));
    const stroke = (s, wide, [r, g, b], a) => { at.forEach((p, i) => gl.vertexAttribPointer(p, 3, gl.FLOAT, false, 24, 24 * s.from + 12 * i)); gl.uniform1f(w.laid, +s.laid); gl.uniform1f(w.wide, wide * dot); gl.uniform4f(w.colour, r, g, b, a); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, s.count); };
    for (const hidden of [true, false]) {                     // behind a rise a line shows through, faintly
      gl.depthFunc(hidden ? gl.GREATER : gl.LEQUAL); const a = hidden ? .28 : 1;
      for (const s of strung) if (s.leg) { stroke(s, 3.4, colours.casing, .8 * a); stroke(s, 1.5, colours.off, a); } else if (!hidden || s.on) { stroke(s, s.on ? 5 : 4, colours.casing, (s.faint ? .35 : .85) * a); }
      for (const s of strung) if (!s.leg && (!hidden || s.on)) stroke(s, s.on ? 2.4 : 1.8, s.on ? colours.on : colours.off, (s.faint ? .5 : 1) * a);
    }
    gl.depthMask(true); gl.disable(gl.BLEND);
  }

  // ── what is written and marked over the picture ──
  const font = size => `600 ${size}px "Barlow Semi Condensed", system-ui, sans-serif`;
  let pins = [], taken = [];                                             // the places of the labels written so far: a name that would cover one moves below, or stays out
  function label(c, text, x, y, {small = false, strong = false, name = false} = {}) {
    c.font = font(small ? 13 : 14.5); const w = c.measureText(text).width + 12, h = small ? 20 : 23, free = y => !taken.some(t => Math.abs(t[0] - x) < (t[2] + w) / 2 && Math.abs(t[1] - y) < (t[3] + h) / 2);
    if (name && !free(y)) { const other = [26, -26, 46].map(d => y + d).find(free); if (other === undefined) return; y = other; } taken.push([x, y, w, h]); c.beginPath(); c.roundRect(x - w / 2, y - h / 2, w, h, 4); c.fillStyle = strong ? INK : 'rgba(255,255,255,.94)'; c.fill(); c.fillStyle = strong ? '#fff' : INK; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(text, x, y + .5);
  }
  function dot(c, p, r, inside, edge = INK) { c.beginPath(); c.arc(p[0], p[1], r, 0, 7); c.fillStyle = inside; c.fill(); c.lineWidth = 1.6; c.strokeStyle = edge; c.stroke(); }
  const metres = v => v < 1000 ? fill(TEXT.metres, {d: num(v, v < 100 ? 1 : 0)}) : fill(TEXT.kilometres, {d: num(v / 1000, 2)}), signed = (v, d = 2) => { const h = +Math.abs(v).toFixed(d); return (h ? v < 0 ? '−' : '+' : '') + num(h, d); };
  // the scale, where the site is seen from above and the picture is a true map: [metres, px]
  const ruler = v => { if (tilt < 90) return null; const most = 130 * v.per, unit = 10 ** Math.floor(Math.log10(most)), d = [5, 2, 1].find(k => k * unit <= most) * unit; return [d, d / v.per]; };
  const inSight = (v, p) => !!p && p[0] > 10 && p[1] > 10 && p[0] < v.w - 10 && p[1] < v.h - 10;
  // on a picture to keep: the scale and the way to the north, in its lower right corner
  function legend(c, v) {
    const s = ruler(v), y = v.h - 16; let x = v.w - 18; c.save(); c.strokeStyle = c.fillStyle = INK; c.textAlign = 'center'; c.textBaseline = 'alphabetic';
    if (s) { const [d, w] = s; c.fillStyle = 'rgba(255,255,255,.86)'; c.fillRect(x - w - 5, y - 23, w + 10, 28); c.fillStyle = INK; c.lineWidth = 2; c.beginPath(); c.moveTo(x - w, y - 6); c.lineTo(x - w, y); c.lineTo(x, y); c.lineTo(x, y - 6); c.stroke(); c.font = font(14); c.fillText(span1(d), x - w / 2, y - 6); x -= w + 30; }
    if (!inSight(v, sides(v).north)) { c.translate(x - 4, y - 14); c.rotate(-turn * RAD); c.lineJoin = 'round'; c.lineWidth = 3; c.strokeStyle = '#fff'; c.beginPath(); c.moveTo(0, -6); c.lineTo(7, 16); c.lineTo(0, 11); c.lineTo(-7, 16); c.closePath(); c.stroke(); c.fill(); c.font = font(13); c.strokeText('N', 0, -9); c.fillText('N', 0, -9); }
    c.restore();
  }
  const span1 = d => d < 1000 ? fill(TEXT.metres, {d: num(d, d < 1 ? 1 : 0)}) : fill(TEXT.kilometres, {d: num(d / 1000)});
  function annotate(c, v, live = true) {
    taken = []; const names = sides(v), plain = (t, [x, y], size, ink) => { c.font = font(size); c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineWidth = 3; c.strokeStyle = '#f3f5f4'; c.strokeText(t, x, y); c.fillStyle = ink; c.fillText(t, x, y); };
    if (names.north) plain('N', names.north, 16, INK); if (zoom < 1.05 && names.side) plain(half < 500 ? metres(2 * half) : fill(TEXT.kilometres, {d: num(half / 500, half % 500 ? 1 : 0)}), names.side, 14, '#56626a');
    signs(c, v); const now = draft && draft.kind === 'line' && draft.at.length && tip ? {kind: 'line', at: [draft.at[0], tip]} : find(chosen), ends = s => s.at.map(p => on(v, p));
    if (now && now.kind === 'line' && now.at.length === 2) {
      const [a, b] = now.at, q = at => shown(at[0] - g.e, at[1] - g.n), [p, r] = [a, b].map(k => on(v, k));
      if (p && r) {
        const up = q(a) < q(b), lo = up ? a : b, hi = up ? b : a, corner = spot(v, hi[0] - g.e, hi[1] - g.n, q(lo)), L = up ? p : r, H = up ? r : p, d = shapes.gone(a, b), h = shapes.height(g, ...b) - shapes.height(g, ...a);
        if (corner) { const x = Math.hypot(corner[0] - L[0], corner[1] - L[1]), y = Math.hypot(corner[0] - H[0], corner[1] - H[1]); if (x > 24) label(c, metres(d), (corner[0] + L[0]) / 2, (corner[1] + L[1]) / 2 + 17); const s = corner[0] >= L[0] ? 1 : -1; label(c, (g.source === 'RO-LiDAR' ? '≈\u00a0' + signed(h, 1) : signed(h)) + '\u00a0m', H[0] + s * 42, y > 30 ? (corner[1] + H[1]) / 2 : H[1] - 20); }
      }
    }
    for (const s of all) {
      if (s.kind === 'point') { const p = on(v, s.at[0]); if (!p) continue; dot(c, p, s.id === chosen ? 6.5 : 5.5, s.id === chosen ? MARK : '#fff'); label(c, s.name, p[0], p[1] - 19, {small: true, strong: s.id === chosen, name: true}); }
      else if (s.id !== chosen && s.kind === 'area') { const p = ends(s).filter(Boolean); if (p.length === s.at.length) label(c, s.name, p.reduce((t, q) => t + q[0], 0) / p.length, p.reduce((t, q) => t + q[1], 0) / p.length, {small: true, name: true}); }
    }
    if (!live) return legend(c, v);
    const open = draft || (find(chosen) && find(chosen).kind !== 'point' && find(chosen));
    if (open) { const p = ends(open); if (!draft && open.kind === 'area') middles(v, open).forEach(m => m && dot(c, m, 3.2, 'rgba(255,255,255,.85)', 'rgba(31,40,45,.6)')); p.forEach((q, i) => q && dot(c, q, draft && open.kind === 'area' && !i && open.at.length > 2 ? 7 : 5, open === draft ? '#fff' : MARK)); }
    if (draft && draft.kind === 'area' && draft.at.length && tip) { const p = on(v, tip); if (p) label(c, metres(shapes.gone(draft.at[draft.at.length - 1], tip)), p[0], p[1] - 22); }
    if (mark) { const p = on(v, mark); if (p) dot(c, p, 6, '#fff'); }
  }
  // the places that were found on this ground, with their signs from the map; a click on one opens it
  const pinned = (x, y) => { const p = pins.find(p => Math.abs(p.x - x) < p.w / 2 + 2 && Math.abs(p.y - y) < 15); return p && p.of; };
  function signs(c, v) {
    pins = []; if (small || tool) return;
    // on wide ground a name that has no room is a point, under the names
    const order = ['medium', 'strong'], all = seen.places().map(q => ({...q, p: on(v, q.at)})).filter(q => q.p), held = [], points = []; c.font = font(14.5);
    for (const q of half > 1000 ? all.sort((a, b) => b.on - a.on || order.indexOf(b.level) - order.indexOf(a.level)) : all) {
      const {p, text, level, of} = q, w = c.measureText(text).width + 18, y = p[1] - 34;
      if (half > 1000 && !q.on && held.some(o => Math.abs(o.p[0] - p[0]) < (o.w + w) / 2 + 3 && Math.abs(o.y - y) < 27)) { dot(c, p, 5, level === 'strong' ? MARK : '#fff'); points.push({x: p[0], y: p[1], w: 14, of}); } else held.push({...q, w, y});
    }
    for (const {p, text, level, on: here, of, w, y} of held) {
      const [back, ink] = level === 'strong' ? [INK, MARK] : level === 'weak' ? ['rgba(255,255,255,.82)', '#56626a'] : ['#fff', INK];
      c.lineWidth = 1.6; c.strokeStyle = INK; c.beginPath(); c.moveTo(p[0], p[1]); c.lineTo(p[0], y + 12); c.stroke(); c.beginPath(); c.roundRect(p[0] - w / 2, y - 12, w, 24, 12); if (here) { c.lineWidth = 6; c.strokeStyle = MARK; c.stroke(); } c.fillStyle = back; c.fill(); c.lineWidth = 1; c.strokeStyle = level === 'weak' ? '#98a3a8' : INK; c.stroke();
      c.fillStyle = ink; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(text, p[0], y + .5); pins.push({x: p[0], y, w, of}); taken.push([p[0], y, w, 26]);
    }
    pins.push(...points);
  }
  const middles = (v, s) => s.at.map((p, i) => { const q = s.at[(i + 1) % s.at.length], a = on(v, p), b = on(v, q); return a && b && Math.hypot(a[0] - b[0], a[1] - b[1]) > 46 ? on(v, [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]) : null; });
  function sides(v) { const h = half, all = [[0, -h], [h, 0], [0, h], [-h, 0]].map(([e, n]) => spot(v, e * 1.06, n * 1.06, foot())).filter(Boolean); return {north: spot(v, 0, h * 1.07, shown(0, h * .999)), side: all.length ? all.reduce((a, b) => b[1] > a[1] + .5 ? b : a) : null}; }

  // ── frame by frame ──
  let waiting = 0, rest = 0, asked = 0, slow = 0, ease = 1;     // ease: 1 on a fast device, less where frames come late
  function draw() { clearTimeout(rest); if (!waiting) { asked = performance.now(); waiting = requestAnimationFrame(() => paint(false)); } }
  function paint(resting) {
    waiting = 0; const w = canvas.clientWidth, h = canvas.clientHeight; if (!w || !h || !g) return;
    // moving, a slow device draws fewer points; standing still, every device draws all that its screen can show
    const most = Math.min(clamp(devicePixelRatio || 1, 2, 3), Math.sqrt(9e6 / w / h));
    if (!resting) { const late = performance.now() - asked; if (late > 45) { slow += late > 250 ? 3 : 1; if (slow > 2) { slow = 0; ease = Math.max(.25, ease * (late > 250 ? .4 : .75)); } } else slow = 0; }
    const sharp = resting ? most : most * ease, v = frame = look(w, h);
    render(v, Math.round(w * sharp), Math.round(h * sharp), resting ? 1 : ease < .5 ? g.size > 1100 ? 5 : 3 : ease === 1 && g.size <= 600 ? 1 : g.size > 1100 ? 3 : 2, resting || ease === 1 ? 40 : ease < .5 ? 0 : 16);
    if (sharp < most || !resting && !(ease === 1 && g.size <= 600)) rest = setTimeout(() => requestAnimationFrame(() => { if (!waiting) paint(true); }), ease < .5 ? 400 : 160);
    const k = Math.min(3, Math.max(1, devicePixelRatio || 1)); if (notes.width !== Math.round(w * k) || notes.height !== Math.round(h * k)) { notes.width = Math.round(w * k); notes.height = Math.round(h * k); }
    pen.setTransform(k, 0, 0, k, 0, 0); pen.clearRect(0, 0, w, h); annotate(pen, v); seen.turned(v);
  }

  // ── turning, coming closer ──
  const move = (a, b) => { turn = (turn + a) % 360; tilt = clamp(tilt + b, 8, 90); flat = tilt === 90; draw(); };
  const limit = () => { const m = half * 1.05 * (1 - 1 / Math.max(1, zoom)); aim = aim.map(v => clamp(v, -m, m)); };
  function slip(dx, dy) { if (!frame) return; const m = frame.per, c = Math.max(.3, Math.sin(tilt * RAD)); aim = [aim[0] - m * (dx * frame.ct - dy / c * frame.st), aim[1] - m * (-dx * frame.st - dy / c * frame.ct)]; limit(); }
  function closer(k, px, py) {                                // what is under the pointer stays there
    const w = canvas.clientWidth, h = canvas.clientHeight, p = px === undefined ? null : under(px, py); zoom = clamp(zoom * k, .75, 40); limit();
    if (p) for (let i = 0; i < 3; i++) { frame = look(w, h); const q = on(frame, p); if (q) slip(px - q[0], py - q[1]); }
    draw();
  }
  let flight = 0;
  function fly(to, long = 700) {                              // to another side, or closer, smoothly
    const from = {turn: ((turn + 540) % 360) - 180, tilt, zoom, aim: [...aim], boost, times}, goal = {...from, ...to}, t0 = performance.now(), mine = ++flight; flat = goal.tilt === 90;
    (function step(now) { if (mine !== flight || !g) return; const t = still() ? 1 : clamp((now - t0) / long, 0, 1), k = t * t * (3 - 2 * t), mix = (a, b) => a + (b - a) * k; turn = mix(from.turn, goal.turn); tilt = mix(from.tilt, goal.tilt); zoom = from.zoom * (goal.zoom / from.zoom) ** k; aim = from.aim.map((v, i) => mix(v, goal.aim[i])); draw(); if (t < 1) requestAnimationFrame(step); })(t0);
  }
  const held = new Map(), place = e => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  const spreadOf = () => { const [a, b] = [...held.values()]; return [Math.hypot(a.x - b.x, a.y - b.y), (a.x + b.x) / 2, (a.y + b.y) / 2]; };
  let grip = null, moved = 0;                                 // grip: the corner being moved; moved: how far the pointer went since it was pressed
  // what of the chosen shape is under the pointer: one of its corners, or the middle of a side, where a new corner starts
  function corner(x, y, wide) {
    const s = find(chosen); if (!s || !frame || draft) return null; const d = p => p ? Math.hypot(p[0] - x, p[1] - y) : 1e9, near = (list, r) => { let best = null; list.forEach((p, i) => { const k = d(p); if (k < r && (!best || k < best.k)) best = {k, i}; }); return best; };
    const a = near(s.at.map(p => on(frame, p)), wide); if (a) return {id: s.id, i: a.i, fresh: false};
    const b = s.kind === 'area' && near(middles(frame, s), wide * .8); return b ? {id: s.id, i: b.i + 1, fresh: true} : null;
  }
  function touched(x, y, wide) {                              // the shape under the pointer
    let best = null; const near = (id, k) => { if (k < wide && (!best || k < best.k)) best = {id, k}; };
    for (const s of all) { if (s.kind === 'point') { const p = on(frame, s.at[0]); if (p) near(s.id, Math.hypot(p[0] - x, p[1] - y) - 4); continue; }
      const p = shapes.along(s.at, 2 * half / 120, s.kind === 'area').map(q => on(frame, q)); if (s.kind === 'area') p.push(p[0]);
      for (let i = 1; i < p.length; i++) { const a = p[i - 1], b = p[i]; if (!a || !b) continue; const dx = b[0] - a[0], dy = b[1] - a[1], t = clamp(((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1), 0, 1); near(s.id, Math.hypot(a[0] + t * dx - x, a[1] + t * dy - y)); } }
    return best && best.id;
  }
  canvas.addEventListener('pointerdown', e => {
    canvas.classList.add('held'); flight++; if (e.isPrimary) { held.clear(); moved = 0; } canvas.setPointerCapture(e.pointerId); held.set(e.pointerId, {x: e.clientX, y: e.clientY, pan: e.button > 0 || e.shiftKey, touch: e.pointerType === 'touch'});
    if (held.size > 1) { grip = null; return; }
    if (e.button || e.shiftKey) return;
    grip = small ? null : corner(...place(e), e.pointerType === 'touch' ? 24 : 11);
  });
  canvas.addEventListener('contextmenu', e => e.preventDefault()); canvas.addEventListener('blur', () => canvas.classList.remove('held'));
  canvas.addEventListener('pointermove', e => {
    const old = held.get(e.pointerId), [x, y] = place(e);
    if (!old) return hover(x, y);
    const before = held.size === 2 && spreadOf(); moved += Math.hypot(e.clientX - old.x, e.clientY - old.y); held.set(e.pointerId, {...old, x: e.clientX, y: e.clientY});
    if (before) { const now = spreadOf(), r = canvas.getBoundingClientRect(); slip(now[1] - before[1], now[2] - before[2]); closer(now[0] / before[0], now[1] - r.left, now[2] - r.top); }
    else if (held.size === 1) {
      if (moved < (old.touch ? 7 : 4)) return;
      if (grip) { const p = under(x, y), s = find(grip.id); if (!p || !s) return; if (!grip.kept) { keep(); grip.kept = true; if (grip.fresh) s.at.splice(grip.i, 0, p); } s.at[grip.i] = p; string(); draw(); seen.cursor(p); seen.changed(true); }
      else if (old.pan) { slip(e.clientX - old.x, e.clientY - old.y); draw(); } else move((e.clientX - old.x) * .35, (e.clientY - old.y) * .28);
    }
  });
  canvas.addEventListener('pointerup', e => {
    const was = held.get(e.pointerId), many = held.size > 1; held.delete(e.pointerId); if (!was || many) return;
    const had = grip; grip = null; if (had && had.kept) { seen.changed(); return; }
    if (moved >= (was.touch ? 7 : 4) || was.pan) return;
    const [x, y] = place(e), p = under(x, y);
    if (tool) { if (p) set(p, x, y, was.touch); return; }
    if (small) return; const spot = pinned(x, y); if (spot) return seen.visit(spot);
    choose(touched(x, y, was.touch ? 22 : 9));
  });
  canvas.addEventListener('pointercancel', e => { held.delete(e.pointerId); grip = null; });
  canvas.addEventListener('pointerleave', () => { if (!held.size) { tip = null; if (draft) { string(); draw(); } seen.cursor(null); } });
  function hover(x, y) {
    const p = under(x, y); seen.cursor(p); if (small) return;
    if (tool) { tip = p; if (draft) { string(); draw(); } canvas.style.cursor = 'crosshair'; return; }
    canvas.style.cursor = corner(x, y, 11) ? 'move' : pinned(x, y) || all.length && touched(x, y, 9) ? 'pointer' : '';
  }
  // a point of the shape being drawn
  function set(p, x, y, touch) {
    if (tool === 'point') return add({kind: 'point', at: [p]});
    if (!draft) draft = {kind: tool, at: []};
    if (tool === 'area' && draft.at.length > 2) { const first = on(frame, draft.at[0]), end = on(frame, draft.at[draft.at.length - 1]), close = (q, r) => q && Math.hypot(q[0] - x, q[1] - y) < r; if (close(first, touch ? 22 : 11) || close(end, touch ? 14 : 4)) return finish(); }
    else if (draft.at.length && shapes.gone(draft.at[draft.at.length - 1], p) < 1e-6) return;
    draft.at.push(p); tip = p; if (tool === 'line' && draft.at.length === 2) return finish();
    string(); draw(); seen.drawing(draft);
  }
  function finish() { const d = draft; if (!d || d.at.length < (d.kind === 'area' ? 3 : 2)) return; draft = null; add(d); }
  function add(s) { keep(); const id = 1 + Math.max(0, ...all.map(t => t.id)), kind = s.kind, count = 1 + Math.max(0, ...all.filter(t => t.kind === kind).map(t => t.nr || 0)); all.push({id, nr: count, name: s.name || fill(TEXT.names[kind], {n: count}), kind, at: s.at}); chosen = id; take(null); string(); draw(); seen.changed(); return id; }
  function take(name) { tool = name; draft = null; tip = null; canvas.style.cursor = name ? 'crosshair' : ''; if (name && chosen) chosen = null; string(); draw(); seen.tool(tool); }
  function choose(id) { if (id === chosen) return; chosen = id || null; mark = null; string(); draw(); seen.changed(); }
  function remove(id) { if (!find(id)) return; keep(); all = all.filter(s => s.id !== id); if (chosen === id) chosen = null; string(); draw(); seen.changed(); }
  function undo() { if (draft) { draft.at.pop(); if (!draft.at.length) draft = null; string(); draw(); return; } if (!undone.length) return; all = JSON.parse(undone.pop()); if (!find(chosen)) chosen = null; string(); draw(); seen.changed(); }
  canvas.addEventListener('wheel', e => { e.preventDefault(); flight++; closer(Math.exp(-e.deltaY * (e.ctrlKey ? .01 : .0016) * (e.deltaMode ? 24 : 1)), ...place(e)); }, {passive: false});
  let apart = 1;                                              // Safari's own events for two fingers on a trackpad
  ['gesturestart', 'gesturechange', 'gestureend'].forEach(k => canvas.addEventListener(k, e => { e.preventDefault(); const now = k === 'gesturechange' ? e.scale : 1; if (now !== 1 && !held.size) closer(now / apart, ...place(e)); apart = now; }));
  canvas.addEventListener('dblclick', e => { if (tool || draft) return; const p = under(...place(e)); if (p && zoom < 1.05) fly({zoom: 3, aim: [p[0] - g.e, p[1] - g.n].map(v => clamp(v, -half * .7, half * .7))}); else fly({zoom: 1, aim: [0, 0]}); });
  function key(e) {
    const arrows = {ArrowLeft: [-6, 0], ArrowRight: [6, 0], ArrowUp: [0, 4], ArrowDown: [0, -4]}[e.key];
    if (arrows && document.activeElement === canvas) { e.preventDefault(); move(...arrows); }
    else if ((e.key === '+' || e.key === '-') && document.activeElement === canvas) closer(e.key === '+' ? 1.25 : .8);
    else if (small) return;
    else if (e.key === 'Escape') { if (draft) { draft = null; string(); draw(); } else if (tool) take(null); else if (chosen) choose(null); }
    else if (e.key === 'Enter' && draft && draft.kind === 'area') finish();
    else if ((e.key === 'Backspace' || e.key === 'Delete') && draft) undo();
    else if ((e.key === 'Backspace' || e.key === 'Delete') && chosen) remove(chosen);
    else if (e.key === 'z' && (e.ctrlKey || e.metaKey) && !e.shiftKey) undo(); else return;
    if (e.key !== 'Escape') e.preventDefault();
  }
  window.addEventListener('keydown', e => { if (!g || !canvas.isConnected || /^(INPUT|TEXTAREA|SELECT)$/.test((document.activeElement || {}).tagName) && document.activeElement.type !== 'range') return; key(e); });
  new ResizeObserver(draw).observe(canvas);
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); g = null; seen.gone(); });

  // ── a picture to keep: the ground as it is seen now, with what is drawn on it ──
  function picture(words, more) {
    const w = 1400, h = Math.round(w * clamp(canvas.clientHeight / canvas.clientWidth, .45, .8)), k = 2, high = more ? more.h + 16 : 0, page = el('canvas', {width: w * k, height: (h + high + 30 + 25 * words.length) * k}), c = page.getContext('2d'), v = look(w, h, {top: 24, foot: 24}), kept = share;
    render(v, w * k, h * k); c.fillStyle = '#fff'; c.fillRect(0, 0, page.width, page.height); c.drawImage(canvas, 0, 0); share = kept; c.scale(k, k); annotate(c, v, false);
    if (more) { c.save(); c.translate(30, h + 8); more.draw(c, w - 60); c.restore(); }
    c.textAlign = 'left'; c.textBaseline = 'alphabetic'; words.forEach((t, i) => { c.font = `${i ? 400 : 600} ${i ? 17 : 20}px "Barlow Semi Condensed", system-ui, sans-serif`; c.fillStyle = i ? '#56626a' : INK; c.fillText(t, 30, h + high + 26 + 25 * i, w - 60); });
    draw(); return page;
  }
  return {
    canvas, notes, wear, load: (next, keep) => { load(next, keep); if (!keep) { laid = null; blank = true; } wear(view); }, draw, take, choose, remove, undo, add, finish, picture, steepest, fly,
    get ground() { return g; }, get shapes() { return all; }, set shapes(list) { all = list; chosen = null; undone.length = 0; if (g) { string(); draw(); } seen.changed(); }, get chosen() { return find(chosen) || null; }, get tool() { return tool; }, get view() { return view; }, get draft() { return draft; },
    get shade() { return shade; }, set shade(v) { shade = v; draw(); }, get azimuth() { return azimuth; }, set azimuth(v) { azimuth = v; draw(); }, get high() { return high; }, set high(v) { high = v; draw(); },
    get times() { return times; }, set times(v) { times = v; bounds(); string(); draw(); }, get boost() { return boost; }, set boost(v) { boost = v; bounds(); string(); draw(); },
    get heat() { return heat; }, set heat(v) { heat = heatOn[view] = v; draw(); }, get scale() { return scale; }, set scale(v) { scale = v; draw(); }, get contours() { return contours; }, set contours(v) { contours = v; draw(); }, get step() { return lines; },
    get share() { return share; }, set share(v) { share = clamp(v, 0, 1); draw(); }, get flat() { return flat; }, get turn() { return turn; }, get tilt() { return tilt; },
    smooth(z) { rise = (z || g.z).map((v, k) => v - g.land[k]); dressGround(); bounds(); string(); draw(); },       // the ground is shown smoother; it is measured as before
    mark(p) { mark = p; draw(); }, rename(id, name) { const s = find(id); if (s && name.trim()) { keep(); s.name = name.trim(); draw(); seen.changed(); } },
    up: k => (g.land[k] - base + raised(rise[k])) * times, redraw() { string(); draw(); }, under, laid: () => !!laid && laid.there, shows: address => !!laid && laid.there && laid.address === address,
    get small() { return small; }, set small(v) { small = v; if (v) { tool = draft = tip = mark = chosen = null; share = 1; canvas.style.cursor = ''; string(); } draw(); }, where: p => frame && on(frame, p), frame: () => frame,
    get pose() { return {turn, tilt, zoom, aim: [...aim], times}; },
    get rule() { const s = frame && ruler(frame); return s && {text: span1(s[0]), wide: s[1]}; }, get north() { return !!frame && inSight(frame, sides(frame).north); }
  };
}
