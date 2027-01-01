/* Stereo 70 (EPSG:3844), the grid of the Romanian maps, to longitude and latitude and to the web map, and back.
   Oblique stereographic projection on the ellipsoid of Krasovsky, then the seven parameters of EPSG:15995 to WGS 84 (good to about 3 m). */
const stereo = (() => {
  const RAD = Math.PI / 180, HALF = 20037508.342789244, {sin, cos, tan, asin, atan, atan2, sqrt, log, exp, hypot, PI} = Math;
  const A = 6378245, E2 = (2 - 1 / 298.3) / 298.3, E = sqrt(E2), LAT = 46 * RAD, LON = 25 * RAD, K = .99975, FALSE = 500000;
  const WA = 6378137, WE2 = (2 - 1 / 298.257223563) / 298.257223563;
  const s0 = sin(LAT), R = sqrt(A * (1 - E2) / (1 - E2 * s0 * s0) ** 1.5 * A / sqrt(1 - E2 * s0 * s0)), N = sqrt(1 + E2 * cos(LAT) ** 4 / (1 - E2));
  const bend = s => ((1 + s) / (1 - s) * ((1 - E * s) / (1 + E * s)) ** E) ** N, w1 = bend(s0), q0 = (w1 - 1) / (w1 + 1), C = (N + s0) * (1 - q0) / (N - s0) / (1 + q0), X0 = asin((C * w1 - 1) / (C * w1 + 1)), D = 2 * R * K;
  const T = [2.329, -147.042, -92.08], S = 1 + 5.69e-6, [RX, RY, RZ] = [.309, -.325, -.497].map(v => v / 3600 * RAD);

  const solid = (lon, lat, a, e2) => { const v = a / sqrt(1 - e2 * sin(lat) ** 2); return [v * cos(lat) * cos(lon), v * cos(lat) * sin(lon), v * (1 - e2) * sin(lat)]; };
  function surface([x, y, z], a, e2) {
    const p = hypot(x, y); let lat = atan2(z, p * (1 - e2));
    for (let i = 0; i < 5; i++) { const v = a / sqrt(1 - e2 * sin(lat) ** 2), h = p / cos(lat) - v; lat = atan2(z, p * (1 - e2 * v / (v + h))); }
    return [atan2(y, x), lat];
  }
  const out = ([x, y, z]) => [T[0] + S * (x + RZ * y - RY * z), T[1] + S * (-RZ * x + y + RX * z), T[2] + S * (RY * x - RX * y + z)];
  // the seven parameters are small: their inverse, found by going back twice
  const back = p => { let q = p; for (let i = 0; i < 4; i++) { const o = out(q); q = q.map((v, k) => v + p[k] - o[k]); } return q; };

  // east, north in m -> longitude, latitude in degrees
  function wgs(e, n) {
    const x = e - FALSE, y = n - FALSE, g = D * tan(PI / 4 - X0 / 2), h = 2 * D * tan(X0) + g, i = atan(x / (h + y)), j = atan(x / (g - y)) - i;
    const chi = X0 + 2 * atan((y - x * tan(j / 2)) / D), lon = (j + 2 * i) / N + LON, psi = .5 * log((1 + sin(chi)) / (C * (1 - sin(chi)))) / N;
    let lat = 2 * atan(exp(psi)) - PI / 2;
    for (let k = 0; k < 6; k++) { const s = E * sin(lat); lat -= (log(tan(lat / 2 + PI / 4) * ((1 - s) / (1 + s)) ** (E / 2)) - psi) * cos(lat) * (1 - s * s) / (1 - E2); }
    return surface(out(solid(lon, lat, A, E2)), WA, WE2).map(v => v / RAD);
  }
  function grid(lon, lat) {
    const [l, f] = surface(back(solid(lon * RAD, lat * RAD, WA, WE2)), A, E2), w = C * bend(sin(f)), chi = asin((w - 1) / (w + 1)), d = N * (l - LON), B = 1 + sin(chi) * sin(X0) + cos(chi) * cos(X0) * cos(d);
    return [FALSE + D * cos(chi) * sin(d) / B, FALSE + D * (sin(chi) * cos(X0) - cos(chi) * sin(X0) * cos(d)) / B];
  }
  // the web map (EPSG:3857), in its metres
  const web = (e, n) => { const [lon, lat] = wgs(e, n); return [lon / 180 * HALF, log(tan(PI / 4 + lat * RAD / 2)) / PI * HALF]; };
  const unweb = (x, y) => grid(x / HALF * 180, (2 * atan(exp(y / HALF * PI)) - PI / 2) / RAD);
  return {wgs, grid, web, unweb, HALF};
})();
