/* The search for circles of ditch, for the browser: the two loops of _circles in scanner/networks.py that take most of the time.
   zig cc -target wasm32-freestanding -O3 -ffast-math -msimd128 -nostdlib -Wl,--no-entry -Wl,--export=curvature -Wl,--export=votes -Wl,--export=__heap_base -o circles.wasm circles.c */

#define PLANES 16           /* cells 4 apart lie side by side: 4 x 4 planes */

static inline int within(int v, int most) { return v < 0 ? 0 : v > most ? most : v; }

/* one direction of a blur: `row` holds w cells and `half` more on both sides */
static void across(const float *restrict row, float *restrict out, int w, const float *k, int half) {
    for (int x = 0; x < w; x++) out[x] = k[half] * row[half + x];
    for (int i = 1; i <= half; i++) {
        const float a = k[half - i], b = k[half + i], *restrict p = row + half - i, *restrict q = row + half + i;
        for (int x = 0; x < w; x++) out[x] += a * p[x] + b * q[x];
    }
}

static void down(const float *restrict from, float *restrict out, int y, int h, int w, const float *k, int half) {
    const float *restrict mid = from + (long)y * w;
    for (int x = 0; x < w; x++) out[x] = k[half] * mid[x];
    for (int i = 1; i <= half; i++) {
        const float a = k[half - i], b = k[half + i], *restrict p = from + (long)within(y - i, h - 1) * w, *restrict q = from + (long)within(y + i, h - 1) * w;
        for (int x = 0; x < w; x++) out[x] += a * p[x] + b * q[x];
    }
}

/* Curvature of the ground (xx, xy, yy) for one width of ditch, divided by what is usual around, with `reach` cells more on every side,
   sorted into planes. `k` holds the three kernels (the bell, its first and its second derivative), `work` 6 h w + 4 (w + 2 half) floats. */
void curvature(const float *z, int h, int w, const float *k, int half, float scale, int box, int reach, int rows, int cols, float *planes, float *work) {
    const long n = (long)h * w;
    const float *bell = k, *once = k + 2 * half + 1, *twice = once + 2 * half + 1;
    float *t[3] = {work, work + n, work + 2 * n}, *m[3] = {work + 3 * n, work + 4 * n, work + 5 * n}, *line = work + 6 * n;
    for (int y = 0; y < h; y++) {
        for (int x = -half; x < w + half; x++) line[x + half] = z[(long)y * w + within(x, w - 1)];
        across(line, t[0] + (long)y * w, w, twice, half);
        across(line, t[1] + (long)y * w, w, once, half);
        across(line, t[2] + (long)y * w, w, bell, half);
    }
    for (int y = 0; y < h; y++) {
        down(t[0], m[0] + (long)y * w, y, h, w, bell, half);
        down(t[1], m[1] + (long)y * w, y, h, w, once, half);
        down(t[2], m[2] + (long)y * w, y, h, w, twice, half);
    }
    float *e = t[0], *up = t[1];
    for (long i = 0; i < n; i++) {
        const float a = m[0][i] *= scale, b = m[1][i] *= scale, c = m[2][i] *= scale;
        e[i] = (3 * a * a + 3 * c * c + 2 * a * c + 4 * b * b) / 8;
    }
    const int side = box / 2;
    double *sum = (double *)t[2];
    for (int x = 0; x < w; x++) sum[x] = 0;
    for (int i = -side; i <= side; i++) for (int x = 0; x < w; x++) sum[x] += e[(long)within(i, h - 1) * w + x];
    for (int y = 0; y < h; y++) {
        const float *in = e + (long)within(y + side + 1, h - 1) * w, *out = e + (long)within(y - side, h - 1) * w;
        for (int x = 0; x < w; x++) { up[(long)y * w + x] = sum[x] / box; sum[x] += (double)in[x] - out[x]; }
    }
    for (int y = 0; y < h; y++) {
        const float *row = up + (long)y * w;
        double s = 0;
        for (int i = -side; i <= side; i++) s += row[within(i, w - 1)];
        for (int x = 0; x < w; x++) { line[x] = 1 / (__builtin_sqrtf(s > 0 ? s / box : 0) + 0.012f); s += (double)row[within(x + side + 1, w - 1)] - row[within(x - side, w - 1)]; }
        for (int i = 0; i < 3; i++) { float *restrict p = m[i] + (long)y * w; for (int x = 0; x < w; x++) p[x] *= line[x]; }
    }
    const long size = (long)rows * cols;
    for (int i = 0; i < 3; i++) for (int y = 0; y < 4 * rows; y++) {
        const float *row = m[i] + (long)within(y - reach, h - 1) * w;
        for (int s = 0; s < 4; s++) {
            float *out = planes + ((long)i * PLANES + (y & 3) * 4 + s) * size + (long)(y >> 2) * cols;
            for (int x = 0; x < cols; x++) out[x] = row[within(4 * x + s - reach, w - 1)];
        }
    }
}

/* Two opposite directions: adds to `total` (radii x high x wide) how clearly a ditch runs across the radius at that distance.
   `turn` holds cos cos, -2 cos sin, sin sin; `at` for each direction and radius five places: plane, then first cell in it. */
void votes(const float *planes, int rows, int cols, int high, int wide, const float *turn, const int *at, int radii, float *along, float *total) {
    const long size = (long)rows * cols, all = size * PLANES;
    const float *xx = planes, *xy = planes + all, *yy = planes + 2 * all, a = turn[0], b = turn[1], c = turn[2];
    for (long i = 0; i < all; i++) along[i] = -(a * xx[i] + b * xy[i] + c * yy[i]);
    for (int d = 0; d < 2; d++) for (int j = 0; j < radii; j++, at += 10) {
        const float *p[5];
        for (int i = 0; i < 5; i++) p[i] = along + at[2 * i] * size + at[2 * i + 1];
        for (int y = 0; y < high; y++) {
            const float *restrict p0 = p[0] + (long)y * cols, *restrict p1 = p[1] + (long)y * cols, *restrict p2 = p[2] + (long)y * cols, *restrict p3 = p[3] + (long)y * cols, *restrict p4 = p[4] + (long)y * cols;
            float *restrict out = total + ((long)j * high + y) * wide;
            for (int x = 0; x < wide; x++) {
                float low = p0[x] < p1[x] ? p0[x] : p1[x];
                low = -(low < p2[x] ? low : p2[x]);
                low = low < -0.5f ? -0.5f : low; low = low > 1.5f ? 1.5f : low;
                float in = -p3[x], off = -p4[x];
                in = in < 0 ? 0 : in; in = in > 1 ? 1 : in;
                off = off < 0 ? 0 : off; off = off > 1 ? 1 : off;
                out[x] += low - 0.5f * (in + off);
            }
        }
    }
}
