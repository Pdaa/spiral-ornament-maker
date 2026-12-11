/* Spiral ornament ring generator.
   Rings = inward offsets of a mirror-symmetric outline, spaced exactly PITCH apart, so the
   gap between bands is PITCH - W (0.95 mm, as in the original) for any shape and size.
   Each centreline is "opened" by OPEN_R so sharp tips stay printable and band edges never
   fold over. Mirror symmetry + nesting means the rings can twist to any angle without touching. */
(function (root) {
const CL = (typeof ClipperLib !== 'undefined') ? ClipperLib : require('clipper-lib');
const W = 2.2, GAP = 0.95, PITCH = W + GAP, OPEN_R = 1.3, CORE = [5.5, 7.68], SC = 1000;
const HOLE = [[1.05, 3.392], [-1.05, 3.392], [-1.2, 3.4322], [-1.3098, 3.542], [-1.35, 3.692], [-1.35, 5.022], [-1.3098, 5.172], [-1.2, 5.2818], [-1.05, 5.322], [1.05, 5.322], [1.2, 5.2818], [1.3098, 5.172], [1.35, 5.022], [1.35, 3.692], [1.3098, 3.542], [1.2, 3.4322]];   // centre-tab hole, written by tools/make_tabs.py
const CORE_GAP = 0.9, CORE_CLEAR = (CORE[0] + CORE[1]) / 2;  // core centreline at least 6.59 mm from the hub, like the original

/* ---------- outlines: right half or full, height ~1, any position ---------- */
const N = 720, TAU = Math.PI * 2;
const polar = f => Array.from({length: N}, (_, i) => { const t = i / N * TAU, r = f(t); return [r * Math.cos(t), r * Math.sin(t)]; });
const mirror = half => [...half, ...half.slice(1, -1).reverse().map(([x, y]) => [-x, y])]; // half: top->bottom along x>=0
const lerpPath = (pts, n) => { const out = []; for (let i = 0; i < pts.length - 1; i++) for (let k = 0; k < n; k++) { const f = k / n; out.push([pts[i][0] * (1 - f) + pts[i + 1][0] * f, pts[i][1] * (1 - f) + pts[i + 1][1] * f]); } out.push(pts[pts.length - 1]); return out; };
const ngon = (n, rot) => Array.from({length: n}, (_, i) => { const t = rot + i * TAU / n; return [Math.cos(t), Math.sin(t)]; });

const SHAPES = {
  circle:  {label: 'Circle',  pts: () => polar(() => 1)},
  heart:   {label: 'Heart',   pts: () => Array.from({length: N}, (_, i) => { const t = i / N * TAU;
              return [16 * Math.sin(t) ** 3, 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)]; })},
  star:    {label: 'Star',    pts: () => Array.from({length: 10}, (_, i) => { const t = Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 0.5 : 1; return [r * Math.cos(t), r * Math.sin(t)]; })},
  snow:    {label: 'Snowflake', pts: () => {
              const bar = (x0, y0, ang, len, w) => { const c = Math.cos(ang), s = Math.sin(ang), nx = -s * w / 2, ny = c * w / 2, x1 = x0 + c * len, y1 = y0 + s * len;
                return [[x0 + nx, y0 + ny], [x0 - nx, y0 - ny], [x1 - nx, y1 - ny], [x1 + nx, y1 + ny]]; };
              const parts = [ngon(6, 0).map(([x, y]) => [x * 0.27, y * 0.27])];
              for (let k = 0; k < 6; k++) { const a = Math.PI / 2 + k * Math.PI / 3, AW = 0.21;
                parts.push(bar(0, 0, a, 0.5, AW));
                const bx = 0.31 * Math.cos(a), by = 0.31 * Math.sin(a);
                parts.push(bar(bx, by, a + Math.PI / 3, 0.15, AW * 0.8), bar(bx, by, a - Math.PI / 3, 0.15, AW * 0.8)); }
              return {union: parts}; }},
  leaf:    {label: 'Maple leaf', pts: () => {
              // radius vs angle for the right half (degrees from +x); straight segments keep the tips and notches pointed
              const R = [[-90, 0.17], [-72, 0.19], [-57, 0.27], [-42, 0.37], [-34, 0.35], [-22, 0.46], [-13, 0.39], [-6, 0.41], [4, 0.33],
                         [14, 0.46], [21, 0.43], [31, 0.58], [40, 0.48], [47, 0.51], [60, 0.36], [69, 0.47], [76, 0.44], [90, 0.62]];
              const half = [];
              for (let i = 0; i < R.length - 1; i++) { const [a0, r0] = R[i], [a1, r1] = R[i + 1];
                for (let k = 0; k < 12; k++) { const f = k / 12, a = (a0 + (a1 - a0) * f) * Math.PI / 180, r = r0 + (r1 - r0) * f; half.push([r * Math.cos(a), r * Math.sin(a)]); } }
              half.push([0, 0.6]);
              const full = [...half, ...half.slice(0, -1).reverse().map(([x, y]) => [-x, y])];
              return {union: [full, [[-0.03, -0.1], [0.03, -0.1], [0.035, -0.4], [-0.035, -0.4]]]}; }},
  golden:  {label: 'Golden ratio', copiesOnly: true, pts: () => {   // portrait golden rectangle, width : height = 1 : 1.618, rounded corners
              const PHI = (1 + Math.sqrt(5)) / 2, hw = 0.5 / PHI, hh = 0.5, rc = 0.035, out = [];
              for (const [cx, cy, a0] of [[hw - rc, hh - rc, 0], [-hw + rc, hh - rc, 90], [-hw + rc, -hh + rc, 180], [hw - rc, -hh + rc, 270]])
                for (let k = 0; k <= 12; k++) { const a = (a0 + k * 7.5) * Math.PI / 180; out.push([cx + rc * Math.cos(a), cy + rc * Math.sin(a)]); }
              return out; }},
  goldspin:{label: 'Golden spin', spin: true, pts: () => SHAPES.golden.pts()},
  squarespin:{label: 'Square spin', spin: true, pts: () => { const out = [], hw = 0.5, rc = 0.03;
              for (const [cx, cy, a0] of [[hw - rc, hw - rc, 0], [-hw + rc, hw - rc, 90], [-hw + rc, -hw + rc, 180], [hw - rc, -hw + rc, 270]])
                for (let k = 0; k <= 12; k++) { const a = (a0 + k * 7.5) * Math.PI / 180; out.push([cx + rc * Math.cos(a), cy + rc * Math.sin(a)]); }
              return out; }},
  eye:     {label: 'Eye', eye: true, pts: () => {   // almond outline, round pupil: the inner rings become circles
              const hw = 0.5, hh = 0.27, Rc = (hw * hw + hh * hh) / (2 * hh), out = [];
              for (let i = 0; i <= 180; i++) { const x = hw - 2 * hw * i / 180; out.push([x, hh - Rc + Math.sqrt(Rc * Rc - x * x)]); }   // upper lid
              for (let i = 1; i < 180; i++) { const x = -hw + 2 * hw * i / 180; out.push([x, -(hh - Rc + Math.sqrt(Rc * Rc - x * x))]); }   // lower lid
              return out; }},
  drop:    {label: 'Drop',    pts: () => Array.from({length: N}, (_, i) => { const t = i / N * TAU; return [0.85 * Math.sin(t) * Math.pow(Math.sin(t / 2), 1.2), Math.cos(t)]; })},
  bloom:   {label: 'Flower',  pts: () => polar(t => 1 + 0.2 * Math.cos(6 * (t - Math.PI / 2)))},
  ripple:  {label: 'Ripple',  pts: () => polar(t => 1 + 0.025 * Math.cos(18 * (t - Math.PI / 2)))},
  tree:    {label: 'Tree',    pts: () => mirror(lerpPath([[0, 0.5], [0.17, 0.22], [0.09, 0.22], [0.27, -0.06], [0.15, -0.06], [0.37, -0.36], [0.08, -0.36], [0.08, -0.5], [0, -0.5]], 30))},
  spade:   {label: 'Spade',   pts: () => { const h = Array.from({length: N}, (_, i) => { const t = i / N * TAU;
              return [16 * Math.sin(t) ** 3 / 30, -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) / 30 + 0.12]; });
              return {union: [h, [[-0.05, 0.0], [0.05, 0.0], [0.17, -0.5], [-0.17, -0.5]]]}; }},
  bauble:  {label: 'Bauble',  pts: () => ({union: [polar(() => 0.5).map(([x, y]) => [x, y - 0.06]), [[-0.11, 0.38], [0.11, 0.38], [0.11, 0.5], [-0.11, 0.5]]]})},
  plus:    {label: 'Plus',    pts: () => ({union: [[[-0.2, -0.5], [0.2, -0.5], [0.2, 0.5], [-0.2, 0.5]], [[-0.5, -0.2], [0.5, -0.2], [0.5, 0.2], [-0.5, 0.2]]]})},   // equal arms
  bell:    {label: 'Bell',    pts: () => { const h = [];
              for (let i = 0; i <= 40; i++) { const a = Math.PI / 2 - i / 40 * Math.PI / 2; h.push([0.2 * Math.cos(a), 0.27 + 0.2 * Math.sin(a)]); }   // dome
              for (let i = 1; i <= 60; i++) { const s = i / 60, y = 0.27 - s * 0.6; h.push([0.2 + 0.23 * Math.pow(s, 2.6), y]); }            // flared skirt
              h.push([0.45, -0.36], [0.45, -0.38]);                                                                                         // lip
              for (let i = 0; i <= 20; i++) { const a = i / 20 * Math.PI / 2; h.push([0.45 - 0.03 * Math.sin(a), -0.38 - 0.03 * (1 - Math.cos(a))]); }
              h.push([0, -0.41]);
              const clapper = polar(() => 0.075).map(([x, y]) => [x, y - 0.425]);
              const knob = polar(() => 0.045).map(([x, y]) => [x, y + 0.48]);
              return {union: [mirror(h), clapper, knob]}; }},
  egg:     {label: 'Egg',     pts: () => Array.from({length: N}, (_, i) => { const t = i / N * TAU; return [0.72 * Math.sin(t) * (1 - 0.12 * Math.cos(t)), Math.cos(t)]; })},
  triangle:{label: 'Triangle', pts: () => [[0, 0.5], [0.5774, -0.5], [-0.5774, -0.5]]},   // equilateral, point up
  hex:     {label: 'Hexagon', pts: () => ngon(6, Math.PI / 2)},
  octagon: {label: 'Octagon', pts: () => ngon(8, Math.PI / 8)},
  lens:    {label: 'Lens',    pts: () => { const h = []; for (let i = 0; i <= 200; i++) { const s = i / 200, y = 0.5 - s; const Rc = (0.25 + 0.4 * 0.4) / 0.8, c = Rc - 0.4; h.push([Math.max(0, Math.sqrt(Math.max(0, Rc * Rc - y * y)) - c), y]); } return mirror(h); }},
};

/* ---------- clipper helpers ---------- */
const toCL = p => p.map(([x, y]) => ({X: Math.round(x * SC), Y: Math.round(y * SC)}));
const fromCL = p => CL.Clipper.CleanPolygon(p, 0.005 * SC).map(q => [q.X / SC, q.Y / SC]);
function offset(paths, d) {
  const co = new CL.ClipperOffset(2, 0.004 * SC), out = new CL.Paths();
  co.AddPaths(paths, CL.JoinType.jtRound, CL.EndType.etClosedPolygon); co.Execute(out, d * SC); return out;
}
function unionAll(polys) {
  const c = new CL.Clipper(), out = new CL.Paths();
  c.AddPaths(polys, CL.PolyType.ptSubject, true); c.Execute(CL.ClipType.ctUnion, out, CL.PolyFillType.pftNonZero, CL.PolyFillType.pftNonZero); return out;
}
function diffArea(a, b) {   // area of a minus b (mm^2)
  const c = new CL.Clipper(), out = new CL.Paths();
  c.AddPaths(a, CL.PolyType.ptSubject, true); c.AddPaths(b, CL.PolyType.ptClip, true);
  c.Execute(CL.ClipType.ctDifference, out, CL.PolyFillType.pftNonZero, CL.PolyFillType.pftNonZero);
  return out.reduce((s, p) => s + Math.abs(CL.Clipper.Area(p)), 0) / (SC * SC);
}
function clipBelow(p, yCut) {   // the part of polygon p below y = yCut, as one path
  const c = new CL.Clipper(), out = new CL.Paths(), big = 1e4;
  c.AddPaths([toCL(p)], CL.PolyType.ptSubject, true);
  c.AddPaths([toCL([[-big, -big], [big, -big], [big, yCut], [-big, yCut]])], CL.PolyType.ptClip, true);
  c.Execute(CL.ClipType.ctIntersection, out, CL.PolyFillType.pftNonZero, CL.PolyFillType.pftNonZero);
  return out.length ? out.reduce((a, b) => Math.abs(CL.Clipper.Area(a)) > Math.abs(CL.Clipper.Area(b)) ? a : b) : null;
}
function halfWidthAt(p, y) {    // widest |x| where the polygon crosses height y
  let m = 0;
  for (let i = 0; i < p.length; i++) { const [x1, y1] = p[i], [x2, y2] = p[(i + 1) % p.length];
    if ((y1 - y) * (y2 - y) <= 0 && y1 !== y2) m = Math.max(m, Math.abs(x1 + (x2 - x1) * (y - y1) / (y2 - y1))); }
  return m;
}
function interArea(a, b) {
  const c = new CL.Clipper(), out = new CL.Paths();
  c.AddPaths(a, CL.PolyType.ptSubject, true); c.AddPaths(b, CL.PolyType.ptClip, true);
  c.Execute(CL.ClipType.ctIntersection, out, CL.PolyFillType.pftNonZero, CL.PolyFillType.pftNonZero);
  return out.reduce((s, p) => s + Math.abs(CL.Clipper.Area(p)), 0) / (SC * SC);
}
/* Place the centre tab: as in the original (hanging from the top of the centre ring), lowered in small
   steps if needed so its mounting hole is fully open, while the tab stays inside and firmly joined to the ring. */
function placeTab(p, tabPoly) {
  const top = Math.max(...axisCross(p)), C = [toCL(p)], outer = offset(C, W / 2 + 0.35), inner = offset(C, -W / 2), band = offset(C, W / 2);
  for (let dy = top - CORE_CLEAR; dy > top - CORE_CLEAR - 12; dy -= 0.1) {
    if (diffArea([toCL(HOLE.map(([x, y]) => [x, y + dy]))], inner) > 0.002) continue;          // hole must be open
    if (!tabPoly) return dy;
    const tab = [toCL(tabPoly.map(([x, y]) => [x, y + dy]))];
    if (diffArea(tab, outer) > 0.005) continue;                                                  // tab inside the ring
    if (interArea(tab, band) - interArea(tab, inner) < 2.0) return null;                        // too low: no longer joined
    return dy;
  }
  return null;
}
const area = p => { let a = 0; for (let i = 0; i < p.length; i++) { const [x1, y1] = p[i], [x2, y2] = p[(i + 1) % p.length]; a += x1 * y2 - x2 * y1; } return a / 2; };

/* outline scaled to height H, as clipper paths */
function outline(shape, H) {
  let raw = SHAPES[shape].pts(); const parts = raw.union ? raw.union : [raw];
  const ys = parts.flat().map(p => p[1]), xs = parts.flat().map(p => p[0]);
  const y0 = Math.min(...ys), y1 = Math.max(...ys), k = H / Math.max(y1 - y0, Math.max(...xs) - Math.min(...xs)), ym = (y0 + y1) / 2;
  const scaled = parts.map(p => { const q = p.map(([x, y]) => [x * k, (y - ym) * k]); return area(q) < 0 ? q.reverse() : q; });
  const u = unionAll(scaled.map(toCL));
  return u.length === 1 ? u : [u.reduce((a, b) => Math.abs(CL.Clipper.Area(a)) > Math.abs(CL.Clipper.Area(b)) ? a : b)];
}
function segDist(px, py, p) { let m = 1e9; for (let i = 0; i < p.length; i++) { const [ax, ay] = p[i], [bx, by] = p[(i + 1) % p.length];
  const dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / L));
  m = Math.min(m, Math.hypot(ax + t * dx - px, ay + t * dy - py)); } return m; }
function inside(px, py, p) { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const [xi, yi] = p[i], [xj, yj] = p[j];
  if ((yi > py) !== (yj > py) && px < (xj - xi) * (py - yi) / (yj - yi) + xi) c = !c; } return c; }
function axisCross(p) { const ys = []; for (let i = 0; i < p.length; i++) { const [ax, ay] = p[i], [bx, by] = p[(i + 1) % p.length];
  if ((ax < 0) !== (bx < 0)) ys.push(ay + (by - ay) * (0 - ax) / (bx - ax)); } return ys; }
function despike(p) {   // drop points where the outline doubles back (tiny clipper artefacts)
  for (let pass = 0; pass < 3; pass++) {
    const out = [];
    for (let i = 0; i < p.length; i++) { const a = p[(i + p.length - 1) % p.length], b = p[i], c = p[(i + 1) % p.length];
      const ux = b[0] - a[0], uy = b[1] - a[1], vx = c[0] - b[0], vy = c[1] - b[1];
      const cos = (ux * vx + uy * vy) / ((Math.hypot(ux, uy) * Math.hypot(vx, vy)) || 1);
      if (cos > -0.2) out.push(b); }
    if (out.length === p.length) break; p = out; }
  return p;
}
function resample(p, step) { p = despike(p); const n = p.length, L = [0]; for (let i = 0; i < n; i++) { const [ax, ay] = p[i], [bx, by] = p[(i + 1) % n]; L.push(L[i] + Math.hypot(bx - ax, by - ay)); }
  const tot = L[n], m = Math.max(24, Math.round(tot / step)), out = []; let j = 0;
  for (let k = 0; k < m; k++) { const s = k * tot / m; while (L[j + 1] < s) j++; const f = (s - L[j]) / ((L[j + 1] - L[j]) || 1), [ax, ay] = p[j], [bx, by] = p[(j + 1) % n];
    out.push([ax + (bx - ax) * f, ay + (by - ay) * f]); } return out; }


/* ---------- the morph field ----------
   F = distance to the outline near the edge (rings = offsets of the outline), blended towards
   "scaled copy" levels near the hub (rings = small copies of the shape). Rings are level lines of F,
   so they are always nested; the spacing is then checked with real geometry. */
function edt1(f, n, d, v, z) {   // Felzenszwalb squared distance transform, 1D
  let k = 0; v[0] = 0; z[0] = -1e20; z[1] = 1e20;
  for (let q = 1; q < n; q++) {
    let s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    while (s <= z[k]) { k--; s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]); }
    k++; v[k] = q; z[k] = s; z[k + 1] = 1e20;
  }
  k = 0; for (let q = 0; q < n; q++) { while (z[k + 1] < q) k++; d[q] = (q - v[k]) * (q - v[k]) + f[v[k]]; }
}
function buildField(P, Dhub, blend, roundCentre) {
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; for (const [x, y] of P) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  const h = Math.max(0.25, Math.max(x1 - x0, y1 - y0) / 460);
  const hx = Math.ceil((Math.max(-x0, x1) + 3 * h) / h);        // grid mirrored exactly about the spine (x = 0)
  const nx = 2 * hx; x0 = -hx * h; y0 -= 3 * h;
  const ny = Math.ceil((y1 - y0) / h) + 4, N = nx * ny;
  const inside = new Uint8Array(N);
  for (let j = 0; j < ny; j++) {           // scanline fill
    const y = y0 + (j + 0.5) * h, xs = [];
    for (let i = 0; i < P.length; i++) { const [ax, ay] = P[i], [bx, by] = P[(i + 1) % P.length];
      if ((ay > y) !== (by > y)) xs.push(ax + (y - ay) * (bx - ax) / (by - ay)); }
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) { const i0 = Math.max(0, Math.ceil((xs[k] - x0) / h - 0.5)), i1 = Math.min(nx - 1, Math.floor((xs[k + 1] - x0) / h - 0.5));
      for (let i = i0; i <= i1; i++) inside[j * nx + i] = 1; }
  }
  // D: distance (mm) to the outside
  const INF = 1e20, g = new Float64Array(N), m = Math.max(nx, ny), f = new Float64Array(m), d = new Float64Array(m), v = new Int32Array(m), z = new Float64Array(m + 1);
  for (let k = 0; k < N; k++) g[k] = inside[k] ? INF : 0;
  for (let i = 0; i < nx; i++) { for (let j = 0; j < ny; j++) f[j] = g[j * nx + i]; edt1(f, ny, d, v, z); for (let j = 0; j < ny; j++) g[j * nx + i] = d[j]; }
  for (let j = 0; j < ny; j++) { for (let i = 0; i < nx; i++) f[i] = g[j * nx + i]; edt1(f, nx, d, v, z); for (let i = 0; i < nx; i++) g[j * nx + i] = d[i]; }
  const D = new Float32Array(N); for (let k = 0; k < N; k++) D[k] = inside[k] ? Math.sqrt(g[k]) * h - 0.5 * h : -h;
  // r(theta): first exit of a ray from the hub
  const NT = 1440, R = new Float32Array(NT);
  for (let t = 0; t < NT; t++) { const a = t / NT * TAU, c = Math.cos(a), s = Math.sin(a); let r = 0;
    for (;;) { r += h * 0.5; const i = Math.floor((r * c - x0) / h), j = Math.floor((r * s - y0) / h);
      if (i < 0 || j < 0 || i >= nx || j >= ny || !inside[j * nx + i]) break; }
    R[t] = roundCentre ? Dhub : r; }   // round centre: scale levels are circles
  const F = new Float32Array(N), S0 = 0.2, S1 = S0 + 0.05 + 0.75 * blend;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const k = j * nx + i;
    if (!inside[k]) { F[k] = -1; continue; }
    const x = x0 + (i + 0.5) * h, y = y0 + (j + 0.5) * h;
    let a = Math.atan2(y, x); if (a < 0) a += TAU; const ft = a / TAU * NT, t0 = Math.floor(ft) % NT, t1 = (t0 + 1) % NT, fr = ft - Math.floor(ft);
    const r = R[t0] * (1 - fr) + R[t1] * fr, s = Math.hypot(x, y) / r, G = Dhub * (1 - s);
    let w = blend > 2 ? 1 : (S1 - s) / (S1 - S0); w = w < 0 ? 0 : w > 1 ? 1 : w; w = w * w * (3 - 2 * w);   // near the hub: scaled copies; near the edge: offsets
    F[k] = (1 - w) * D[k] + w * G; }
  { // light smoothing inside the shape (removes kinks from the blend), sigma ~1.2 mm
    const rad = Math.max(1, Math.round(1.2 / h)), tmp = new Float32Array(N);
    for (let pass = 0; pass < 2; pass++) {
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const k = j * nx + i; if (!inside[k]) { tmp[k] = F[k]; continue; }
        let s = 0, n = 0; for (let d = -rad; d <= rad; d++) { const ii = i + d; if (ii < 0 || ii >= nx || !inside[j * nx + ii]) continue; s += F[j * nx + ii]; n++; } tmp[k] = s / n; }
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const k = j * nx + i; if (!inside[k]) continue;
        let s = 0, n = 0; for (let d = -rad; d <= rad; d++) { const jj = j + d; if (jj < 0 || jj >= ny || !inside[jj * nx + i]) continue; s += tmp[jj * nx + i]; n++; } F[k] = s / n; }
    }
  }
  // |grad F|
  const Gm = new Float32Array(N);
  for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) { const k = j * nx + i;
    if (!inside[k] || !inside[k - 1] || !inside[k + 1] || !inside[k - nx] || !inside[k + nx]) continue;   // skip edge cells (false steep slope)
    Gm[k] = Math.hypot(F[k + 1] - F[k - 1], F[k + nx] - F[k - nx]) / (2 * h); }
  return {F, Gm, nx, ny, h, x0, y0, inside};
}
function contourLoops(fd, c, bb) {   // marching squares inside box bb (mm) ; returns closed loops in mm
  const {F, nx, ny, h, x0, y0} = fd, nb = new Map(), pt = new Map();
  const I0 = bb ? Math.max(0, Math.floor((bb[0] - x0) / h) - 2) : 0, I1 = bb ? Math.min(nx - 1, Math.ceil((bb[2] - x0) / h) + 2) : nx - 1;
  const J0 = bb ? Math.max(0, Math.floor((bb[1] - y0) / h) - 2) : 0, J1 = bb ? Math.min(ny - 1, Math.ceil((bb[3] - y0) / h) + 2) : ny - 1;
  const P = (i, j) => [x0 + (i + 0.5) * h, y0 + (j + 0.5) * h];
  const ex = (i, j) => { const key = 2 * (j * nx + i); if (!pt.has(key)) { const a = F[j * nx + i], b = F[j * nx + i + 1], t = (c - a) / (b - a), [x, y] = P(i, j); pt.set(key, [x + t * h, y]); } return key; };
  const ey = (i, j) => { const key = 2 * (j * nx + i) + 1; if (!pt.has(key)) { const a = F[j * nx + i], b = F[(j + 1) * nx + i], t = (c - a) / (b - a), [x, y] = P(i, j); pt.set(key, [x, y + t * h]); } return key; };
  const link = (a, b) => { (nb.get(a) || nb.set(a, []).get(a)).push(b); (nb.get(b) || nb.set(b, []).get(b)).push(a); };
  for (let j = J0; j < J1; j++) for (let i = I0; i < I1; i++) {
    const a = F[j * nx + i] >= c, b = F[j * nx + i + 1] >= c, cc = F[(j + 1) * nx + i + 1] >= c, d = F[(j + 1) * nx + i] >= c;
    const code = (a ? 1 : 0) | (b ? 2 : 0) | (cc ? 4 : 0) | (d ? 8 : 0);
    if (code === 0 || code === 15) continue;
    const B = () => ex(i, j), T = () => ex(i, j + 1), L = () => ey(i, j), Rr = () => ey(i + 1, j);
    switch (code) {
      case 1: case 14: link(L(), B()); break;
      case 2: case 13: link(B(), Rr()); break;
      case 3: case 12: link(L(), Rr()); break;
      case 4: case 11: link(T(), Rr()); break;
      case 6: case 9: link(B(), T()); break;
      case 7: case 8: link(L(), T()); break;
      case 5: case 10: { const mid = (F[j * nx + i] + F[j * nx + i + 1] + F[(j + 1) * nx + i + 1] + F[(j + 1) * nx + i]) / 4 >= c;
        if ((code === 5) === mid) { link(L(), T()); link(B(), Rr()); } else { link(L(), B()); link(T(), Rr()); } break; }
    }
  }
  const seen = new Set(), loops = [];
  for (const start of nb.keys()) { if (seen.has(start)) continue;
    const loop = []; let prev = -1, cur = start;
    while (cur !== undefined && !seen.has(cur)) { seen.add(cur); loop.push(pt.get(cur)); const n = nb.get(cur); const nxt = n[0] !== prev ? n[0] : n[1]; prev = cur; cur = nxt; }
    if (loop.length > 8) loops.push(loop); }
  return loops;
}

function minDist(a, b, limit) {   // smallest distance between two closed polylines (spatial hash; stops early below limit)
  const cs = Math.max(limit, 1), H = new Map(), key = (i, j) => i * 100003 + j;
  for (let k = 0; k < b.length; k++) { const [x, y] = b[k], i = Math.floor(x / cs), j = Math.floor(y / cs), K = key(i, j); (H.get(K) || H.set(K, []).get(K)).push(k); }
  let best = 1e9;
  for (const [px, py] of a) { const i = Math.floor(px / cs), j = Math.floor(py / cs);
    for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) { const L = H.get(key(i + di, j + dj)); if (!L) continue;
      for (const k of L) for (const m of [k, (k + b.length - 1) % b.length]) { const [ax, ay] = b[m], [bx, by] = b[(m + 1) % b.length];
        const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2));
        const d = Math.hypot(ax + t * dx - px, ay + t * dy - py); if (d < best) { best = d; if (best < limit * 0.5) return best; } } } }
  return best;
}
function stripOK(p) {   // both band edges run the same way as the centreline everywhere (no folds)
  const n = p.length, N = p.map((_, i) => { const a = p[(i + n - 1) % n], b = p[(i + 1) % n], tx = b[0] - a[0], ty = b[1] - a[1], L = Math.hypot(tx, ty) || 1; return [ty / L, -tx / L]; });
  for (let i = 0; i < n; i++) { const j = (i + 1) % n, cx = p[j][0] - p[i][0], cy = p[j][1] - p[i][1];
    for (const sg of [-1, 1]) { const ex = cx + sg * (N[j][0] - N[i][0]) * W / 2, ey = cy + sg * (N[j][1] - N[i][1]) * W / 2;
      if (ex * cx + ey * cy <= 0.05 * (cx * cx + cy * cy)) return false; } }
  return true;
}
function hubPart(paths) {
  const outer = paths.filter(p => CL.Clipper.Orientation(p)); // holes are not expected; ignore them
  for (const p of outer) if (CL.Clipper.PointInPolygon({X: 0, Y: 0}, p) === 1) return p;
  return null;
}
/* ---------- spinning copies ----------
   Ring k is the outline scaled down and turned k*spin degrees. Rotation breaks mirror symmetry, so the
   safety rule is stricter: each ring AND its mirror image must fit inside the ring before it with the gap.
   Then no two rings can touch at any twist (a ring can only meet another ring's mirror image). */
function buildSpin(shape, H, tabPoly, spinDeg, step, strict = false) {
  const O = outline(shape, H), P = fromCL(O[0]);
  let cx = 0, cy = 0; for (const [x, y] of P) { cx += x; cy += y; } cy /= P.length;   // symmetric shapes: hub at the centre
  const Ph = P.map(([x, y]) => [x, y - cy]), Dh = Math.min(...Ph.map(([x, y]) => Math.hypot(x, y))) || 1;
  const inr = segDist(0, 0, Ph);
  const mk = (sc, deg) => { const a = deg * Math.PI / 180, c = Math.cos(a), sn = Math.sin(a);
    const q = [toCL(Ph.map(([x, y]) => [sc * (x * c - y * sn), sc * (x * sn + y * c)]))];
    let C = hubPart(offset(q, -OPEN_R)); if (!C) return null; C = hubPart(offset([C], OPEN_R)); if (!C) return null;
    C = hubPart(offset([C], OPEN_R)); if (!C) return null; C = hubPart(offset([C], -OPEN_R)); if (!C) return null;
    const p = fromCL(C); if (area(p) < 0) p.reverse();
    return (inside(0, 0, p) && axisCross(p).length === 2 && stripOK(resample(p, 0.7))) ? p : null; };
  const mir = p => p.map(([x, y]) => [-x, y]).reverse();
  const fits = (child, parent) => diffArea(offset(strict ? [toCL(child), toCL(mir(child))] : [toCL(child)], W + CORE_GAP + 0.02), [toCL(parent)]) <= 0.01;
  const rings = [], scales = []; let sc = 1 - (W / 2 + 0.15) / inr, p0 = mk(sc, 0);
  if (!p0) return null;
  rings.push(p0); scales.push(sc);
  for (let k = 1; k < 200; k++) {
    const deg = k * spinDeg, prev = rings[k - 1];
    let hi = sc, lo = sc * 0.4, pl = mk(lo, deg);
    if (!pl || !fits(pl, prev)) break;
    for (let i = 0; i < 14; i++) { const m = (lo + hi) / 2, pm = mk(m, deg); if (pm && fits(pm, prev)) { lo = m; pl = pm; } else hi = m; }
    if (segDist(0, 0, pl) < CORE_CLEAR - 0.01) break;
    rings.push(pl); scales.push(lo); sc = lo;
  }
  // core: the innermost ring that holds the thread tab (and leaves the tab clear of the ring outside it)
  const SPINE_BOX = [toCL([[-1.6, -1e4], [1.6, -1e4], [1.6, 1e4], [-1.6, 1e4]])];
  const tabOK = (p, last) => { const dy = placeTab(p, tabPoly); if (dy === null || !tabPoly) return dy;
    const tab = [toCL(tabPoly.map(([x, y]) => [x, y + dy]))];
    if (!last) return dy;
    const c = new CL.Clipper(), sides = new CL.Paths(); c.AddPaths(tab, CL.PolyType.ptSubject, true); c.AddPaths(SPINE_BOX, CL.PolyType.ptClip, true);
    c.Execute(CL.ClipType.ctDifference, sides, CL.PolyFillType.pftNonZero, CL.PolyFillType.pftNonZero);
    const both = strict ? [...sides, ...sides.map(q => toCL(mir(fromCL(q))))] : sides;
    return diffArea(offset(both, CORE_GAP + 0.08 + W / 2), [toCL(last)]) <= 0.005 ? dy : null; };
  let ci = rings.length - 1, tabDy = null;
  while (ci > 0 && (tabDy = tabOK(rings[ci], rings[ci - 1])) === null) ci--;
  if (ci === 0) { tabDy = tabOK(rings[0], null); if (tabDy === null) tabDy = 0; }
  rings.length = ci + 1;
  // twist between rings i and j is about TWIST*(j-i)/n; they can only meet a mirror image after half a turn.
  // Allow up to 400 degrees of total twist: every pair that far apart must clear each other's mirror image.
  if (!strict) { const n = rings.length, far = Math.max(1, Math.ceil(n * 180 / 400));
    for (let i = 0; i < n; i++) for (let j = i + far; j < n; j++)
      if (diffArea(offset([toCL(mir(rings[j]))], W + CORE_GAP), [toCL(rings[i])]) > 0.01) return buildSpin(shape, H, tabPoly, spinDeg, step, true); }
  const core = rings[ci], cc = axisCross(core), cr = axisCross(rings[0]);
  const out = rings.map((p, i) => resample(p, i === ci ? Math.min(step, 0.5) : step));
  let xs = [], yy = []; for (const [x, y] of out[0]) { xs.push(x); yy.push(y); }
  return {rings: out, top: Math.max(...cr) + W / 2, bot: Math.min(...cr) - W / 2,
    bbox: [Math.min(...xs) - W / 2, Math.min(...yy) - W / 2, Math.max(...xs) + W / 2, Math.max(...yy) + W / 2],
    hubY: cy, nDesign: out.length - 1, coreTop: Math.max(...cc), coreBot: Math.min(...cc), tabDy};
}
/* ---------- eye: lids outside, round iris inside ----------
   Ring at scale s: the outline scaled by s about the hub, with its radius blended toward a circle
   (m = 0 lid shape, m = 1 circle) as s gets small. Radius never grows as s shrinks, so rings nest. */
function buildEye(shape, H, tabPoly, blend, step) {
  const P = fromCL(outline(shape, H)[0]);
  let cy = 0; for (const [, y] of P) cy += y; cy /= P.length;
  const Ph = P.map(([x, y]) => [x, y - cy]), NT = 720;
  const R = Array.from({length: NT}, (_, i) => { const a = i / NT * TAU, c = Math.cos(a), sn = Math.sin(a); let best = 1e9;
    for (let k = 0; k < Ph.length; k++) { const [ax, ay] = Ph[k], [bx, by] = Ph[(k + 1) % Ph.length], ex = bx - ax, ey = by - ay, den = c * ey - sn * ex;
      if (Math.abs(den) < 1e-12) continue; const t = (ax * ey - ay * ex) / den, u = (ax * sn - ay * c) / den;   // ray t*(c,s) meets edge at a+u*e
      if (t > 0 && u >= 0 && u <= 1 && t < best) best = t; } return best; });
  const Rin = Math.min(...R), sStart = 0.35 + 0.5 * blend, sEnd = Math.max(0.02, sStart - 0.3);
  const shapeAt = sc => { let m = (sStart - sc) / (sStart - sEnd); m = m < 0 ? 0 : m > 1 ? 1 : m; m = m * m * (3 - 2 * m);
    const q = R.map((r, i) => { const a = i / NT * TAU, rr = sc * ((1 - m) * r + m * Rin); return [rr * Math.cos(a), rr * Math.sin(a)]; });
    let C = hubPart(offset([toCL(q)], -OPEN_R)); if (!C) return null; C = hubPart(offset([C], OPEN_R)); if (!C) return null;
    C = hubPart(offset([C], OPEN_R)); if (!C) return null; C = hubPart(offset([C], -OPEN_R)); if (!C) return null;
    const p = fromCL(C); if (area(p) < 0) p.reverse();
    return (inside(0, 0, p) && axisCross(p).length === 2 && stripOK(resample(p, 0.7))) ? p : null; };
  const clearOf = (a, b) => diffArea(offset([toCL(a)], W + CORE_GAP), [toCL(b)]) <= 0.01;
  const rings = []; let sc = 1 - (W / 2 + 0.15) / Rin, p0 = shapeAt(sc); if (!p0) return null; rings.push(p0);
  for (let k = 1; k < 200; k++) {
    const prev = rings[k - 1]; let hi = sc, lo = sc * 0.6, pl = shapeAt(lo); if (!pl || !clearOf(pl, prev)) { lo = sc * 0.3; pl = shapeAt(lo); }
    if (!pl || !clearOf(pl, prev)) break;
    for (let i = 0; i < 9; i++) { const m = (lo + hi) / 2, pm = shapeAt(m); if (pm && clearOf(pm, prev)) { lo = m; pl = pm; } else hi = m; }
    if (segDist(0, 0, pl) < CORE_CLEAR - 0.01) break;
    rings.push(pl); sc = lo;
  }
  const SPINE_BOX = [toCL([[-1.6, -1e4], [1.6, -1e4], [1.6, 1e4], [-1.6, 1e4]])];
  const tabOK = (p, last) => { const dy = placeTab(p, tabPoly); if (dy === null || !tabPoly || !last) return dy;
    const tab = [toCL(tabPoly.map(([x, y]) => [x, y + dy]))], c = new CL.Clipper(), sides = new CL.Paths();
    c.AddPaths(tab, CL.PolyType.ptSubject, true); c.AddPaths(SPINE_BOX, CL.PolyType.ptClip, true);
    c.Execute(CL.ClipType.ctDifference, sides, CL.PolyFillType.pftNonZero, CL.PolyFillType.pftNonZero);
    return diffArea(offset(sides, CORE_GAP + 0.08 + W / 2), [toCL(last)]) <= 0.005 ? dy : null; };
  let ci = rings.length - 1, tabDy = null;
  while (ci > 0 && (tabDy = tabOK(rings[ci], rings[ci - 1])) === null) ci--;
  if (ci === 0) { tabDy = tabOK(rings[0], null); if (tabDy === null) tabDy = 0; }
  rings.length = ci + 1;
  const core = rings[ci], cc = axisCross(core), cr = axisCross(rings[0]);
  const out = rings.map((p, i) => resample(p, i === ci ? Math.min(step, 0.5) : step));
  let xs = [], yy = []; for (const [x, y] of out[0]) { xs.push(x); yy.push(y); }
  return {rings: out, top: Math.max(...cr) + W / 2, bot: Math.min(...cr) - W / 2,
    bbox: [Math.min(...xs) - W / 2, Math.min(...yy) - W / 2, Math.max(...xs) + W / 2, Math.max(...yy) + W / 2],
    hubY: cy, nDesign: out.length - 1, coreTop: Math.max(...cc), coreBot: Math.min(...cc), tabDy};
}
/* ---------- main: rings for a shape of size H (mm, largest dimension) ---------- */
// tabPoly: the centre tab outline (thread hole tab) in original coordinates, top edge ~ y 7.98
const EYE_IRIS = 0.4;   // iris size of the eye (its rings blend from the almond to the round pupil)
function buildRings(shape, H, tabPoly, blend = 0, step = 0.7, spin = 5) {
  if (SHAPES[shape].spin) { const r = buildSpin(shape, H, tabPoly, spin, step); if (r) return r; }
  if (SHAPES[shape].eye) { const r = buildEye(shape, H, tabPoly, EYE_IRIS, step); if (r) return r; }
  const O = outline(shape, H), P = fromCL(O[0]);
  // hub: point on the spine with the largest clearance (most rings fit around it)
  const ys = P.map(p => p[1]); let best = [-1, 0];
  for (let y = Math.min(...ys); y <= Math.max(...ys); y += 0.25) if (inside(0, y, P)) { const d = segDist(0, y, P); if (d > best[0]) best = [d, y]; }
  { // several points tie for the most clearance (e.g. a rectangle): use the middle of that stretch
    const near = []; for (let y = Math.min(...ys); y <= Math.max(...ys); y += 0.25) if (inside(0, y, P) && segDist(0, y, P) >= best[0] - 0.3) near.push(y);
    if (near.length) { const mid = (near[0] + near[near.length - 1]) / 2; if (inside(0, mid, P) && segDist(0, mid, P) >= best[0] - 0.3) best = [segDist(0, mid, P), mid]; } }
  const hubY = best[1], Ph = P.map(([x, y]) => [x, y - hubY]), shifted = [toCL(Ph)];

  let fdCache = null; const getFd = () => fdCache || (fdCache = buildField(Ph, best[0], SHAPES[shape].copiesOnly ? 99 : blend, !!SHAPES[shape].roundCentre));   // copiesOnly: every ring a scaled copy
  const bbOf = p => { let a = 1e9, b = 1e9, cc = -1e9, d = -1e9; for (const [x, y] of p) { a = Math.min(a, x); b = Math.min(b, y); cc = Math.max(cc, x); d = Math.max(d, y); } return [a, b, cc, d]; };
  const raw = (c, bb) => {   // level line of the field around the hub
    const loops = contourLoops(getFd(), c, bb).filter(l => inside(0, 0, l)); if (!loops.length) return null;
    return loops.reduce((p, q) => Math.abs(area(p)) < Math.abs(area(q)) ? p : q);
  };
  const ring = (c, bb) => { const l = raw(c, bb); return l ? fin(l) : null; };
  const fin = l => {         // opened + closed so both band edges stay clean
    let C = hubPart(offset([toCL(l)], -OPEN_R)); if (!C) return null;
    C = hubPart(offset([C], OPEN_R)); if (!C) return null;
    C = hubPart(offset([C], OPEN_R)); if (!C) return null;
    C = hubPart(offset([C], -OPEN_R)); if (!C) return null;
    const p = fromCL(C); if (area(p) < 0) p.reverse();
    if (!inside(0, 0, p) || axisCross(p).length !== 2) return null;
    const innerEdge = offset([C], -(W / 2 + 0.45)), outerEdge = offset([C], W / 2 + 0.45);   // no narrow necks: the band must not touch itself
    if (innerEdge.length !== 1 || outerEdge.length !== 1) return null;
    if (!stripOK(resample(p, 0.7)) || !stripOK(resample(p, 0.5))) return null;
    return p;
  };
  const gradMax = (c0, c1) => { let g = 0; const {F, Gm} = getFd(); for (let k = 0; k < F.length; k++) if (F[k] >= c0 && F[k] <= c1 && Gm[k] > g) g = Gm[k]; return Math.min(Math.max(g, 0.3), 3); };
  const SPINE_BOX = [toCL([[-1.6, -1e4], [1.6, -1e4], [1.6, 1e4], [-1.6, 1e4]])];
  const tabFits = (p, dy, last) => {   // tab inside the core, and (off the spine) clear of the next ring out
    if (!tabPoly) return true;
    const tab = [toCL(tabPoly.map(([x, y]) => [x, y + dy]))];
    if (!last) return true;
    const c = new CL.Clipper(), sides = new CL.Paths();
    c.AddPaths(tab, CL.PolyType.ptSubject, true); c.AddPaths(SPINE_BOX, CL.PolyType.ptClip, true);
    c.Execute(CL.ClipType.ctDifference, sides, CL.PolyFillType.pftNonZero, CL.PolyFillType.pftNonZero);
    return diffArea(offset(sides, CORE_GAP + 0.08 + W / 2), [toCL(last)]) <= 0.005;
  };
  const clearOf = (a, b) => diffArea(offset([toCL(a)], W + CORE_GAP), [toCL(b)]) <= 0.01;  // band b lies outside band a with the gap
  const coreOK = (p, last) => { if (!p || segDist(0, 0, p) < CORE_CLEAR - 0.01) return null; const dy = placeTab(p, tabPoly); return dy !== null && tabFits(p, dy, last) ? dy : null; };

  const finish = (rings, core, tabDy) => {
    while (rings.length && !tabFits(core, tabDy, rings[rings.length - 1])) rings.pop();
    rings.push(resample(core, Math.min(step, 0.5)));
    const cc = axisCross(core), coreTop = Math.max(...cc), coreBot = Math.min(...cc);
    const cr = rings.length > 1 ? axisCross(rings[0]) : cc;
    const top = Math.max(...cr) + W / 2, bot = Math.min(...cr) - W / 2;
    let xs = [], yy = []; for (const [x, y] of rings[0]) { xs.push(x); yy.push(y); }
    const bbox = [Math.min(...xs) - W / 2, Math.min(...yy) - W / 2, Math.max(...xs) + W / 2, Math.max(...yy) + W / 2];
    return {rings, top, bot, bbox, hubY, nDesign: rings.length - 1, coreTop, coreBot, tabDy};
  };

  /* Packing by offsets (blend 0): every ring is the ring outside it moved in by exactly one pitch (band + gap),
     then rounded only where a band would fold. Each ring follows its nearest neighbour, so the gap is the
     minimum almost everywhere. The innermost ring that can hold the tab becomes the centre ring. */
  const packByOffset = () => {
    const S = [];
    let d0 = W / 2 + 0.15, s0 = null;
    for (let t = 0; t < 12 && !s0; t++, d0 += 0.3) { const C = hubPart(offset(shifted, -d0)); s0 = C && fin(fromCL(C)); }
    if (!s0) return null;
    S.push(s0);
    for (let k = 0; k < 200; k++) {
      const prevP = S[S.length - 1]; let q = null;
      for (let t = 0; t < 12 && !q; t++) { const C = hubPart(offset([toCL(prevP)], -(PITCH + 0.06 + 0.1 * PITCH * t)));
        const p = C && fin(fromCL(C)); if (p && clearOf(p, prevP)) q = p; }
      if (!q || segDist(0, 0, q) < CORE_CLEAR - 0.01) break;
      S.push(q);
    }
    for (let j = S.length - 1; j >= 1; j--) {         // innermost ring that holds the tab = centre ring
      const dy = coreOK(S[j], S[j - 1]);
      if (dy === null) continue;
      // A centre ring that runs up through a neck into the next part of the shape (the tiers of the tree) would put
      // the tab far above the centre: cut it off at the neck so it stays compact around the centre.
      const core = S[j], top = Math.max(...axisCross(core));
      let neck = null, wMin = Infinity;
      for (let y = CORE_CLEAR; y < top - 1; y += 0.5) {
        const w = halfWidthAt(core, y);
        if (w < wMin) { wMin = w; neck = y; }
        else if (neck !== null && w > 1.4 * wMin + 1) break;   // widens clearly again above the narrowest point
      }
      let wAbove = 0; if (neck !== null) for (let y = neck; y < top - 1; y += 0.5) wAbove = Math.max(wAbove, halfWidthAt(core, y));
      if (neck !== null && wAbove > 1.4 * wMin + 1) {
        // cut at the highest point below the neck where the ring is still wide enough for the centre tab
        const need = Math.max(...tabPoly.map(q => Math.abs(q[0]))) + W / 2 + 0.3;
        for (let yc = neck; yc >= CORE_CLEAR; yc -= 0.5) {
          if (halfWidthAt(core, yc) < need) continue;
          const C = clipBelow(core, yc), cut = C && fin(fromCL(C));
          const dy2 = cut && clearOf(cut, S[j - 1]) ? coreOK(cut, S[j - 1]) : null;
          if (dy2 !== null) return {rings: S.slice(0, j).map(p => resample(p, step)), core: cut, tabDy: dy2};
        }
      }
      return {rings: S.slice(0, j).map(p => resample(p, step)), core, tabDy: dy};
    }
    return null;
  };
  if (blend === 0 && !SHAPES[shape].copiesOnly && !SHAPES[shape].roundCentre) { const r = packByOffset(); if (r && r.rings.length) return finish(r.rings, r.core, r.tabDy); }

  // smallest centre ring that leaves the hub space and holds the tab (largest level c that works)
  const Dh = best[0];
  let core = null, tabDy = 0, cCore = 0;
  { let lo = 0, hi = Dh;      // ok(lo) assumed, ok(hi) false
    for (let i = 0; i < 16; i++) { const m = (lo + hi) / 2, p = ring(m, m > Dh * 0.5 ? [-(Dh * 3), -(Dh * 3), Dh * 3, Dh * 3] : null), dy = coreOK(p, null); if (dy !== null) { lo = m; core = p; tabDy = dy; cCore = m; } else hi = m; } }
  if (!core) { core = Array.from({length: 96}, (_, i) => { const t = i / 96 * TAU; return [CORE_CLEAR * Math.cos(t), CORE_CLEAR * Math.sin(t)]; }); tabDy = 0; cCore = Dh; }
  const keep = offset([toCL(core)], W / 2 + CORE_GAP + W / 2);   // a ring's centreline must stay outside this

  // rings from the outline inward, each at the nearest level that keeps the gap to the one before
  const NEED = W + CORE_GAP + 0.06;
  const rings = [], raws = []; let c = W / 2 + 0.15, prev = null, prevRaw = null, dc = PITCH;
  for (let k = 0; k < 200; k++) {
    let p = null, r = null;
    if (!prev) { for (let t = 0; t < 12; t++) { r = raw(c); p = r && fin(r); if (p) break; c += 0.3; } }   // outline too thin somewhere: step inward
    else {
      const bb = bbOf(prevRaw), ok = cc => { const q = raw(cc, bb); return q && minDist(q, prevRaw, NEED) >= NEED ? q : null; };
      let lo = c + dc * 0.6, hi = c + dc * 1.3, rh = ok(hi), tries = 0;
      while (!rh && tries++ < 8) { lo = hi; hi += PITCH * 0.6; rh = ok(hi); }
      if (!rh) break;
      for (let i = 0; i < 4; i++) { const m = (lo + hi) / 2, q = ok(m); if (q) { hi = m; rh = q; } else lo = m; }
      // final shape, verified with the real band geometry
      for (let t = 0; t < 14; t++) { p = fin(rh); if (p && clearOf(p, prev)) break; p = null; hi += 0.1 * PITCH; rh = raw(hi, bb); if (!rh) break; }
      if (!p) break;
      dc = hi - c; c = hi; r = rh;
    }
    if (!p || c >= cCore) break;
    if (diffArea(keep, [toCL(p)]) > 0.01) break;            // would come closer than CORE_GAP to the core
    rings.push(resample(p, step)); prev = p; prevRaw = r;
  }
  // grow the centre ring as large as fits inside the last ring
  if (rings.length) {
    const last = rings[rings.length - 1];
    let lo = c, hi = cCore;   // smaller level = bigger ring
    const bbl = bbOf(last);
    for (let i = 0; i < 12; i++) { const m = (lo + hi) / 2, p = ring(m, bbl);
      const dy = (p && clearOf(p, last)) ? coreOK(p, last) : null;
      if (dy !== null) { hi = m; core = p; tabDy = dy; } else lo = m; }
  }
  return finish(rings, core, tabDy);
}

/* Size the design so the hole-to-hole distance (centre-tab hole -> hang-tab hole) fits one of the original
   twisting rods: largest size whose distance is <= the rod's, then the hang tab is lifted by what is left. */
const ROD_SPAN = {large: 97.395, small: 75.181};
function holeSpanOf(r) { return (r.top + 2.562) - (4.357 + r.tabDy); }
function buildForRod(shape, rod, tabPoly, blend = 0, spin = 5) {
  const span = ROD_SPAN[rod] || rod, HMAX = 250, HMIN = 50;   // keep it on a normal print bed
  const key = [shape, span, blend, spin].join('|'); if (CACHE.has(key)) return CACHE.get(key);
  let best = null, H = 198 * span / ROD_SPAN.large;
  const take = (r, h) => { const d = holeSpanOf(r); if (d <= span + 1e-6 && (!best || d > holeSpanOf(best))) { best = r; best.H = h; } return d; };
  let over = Infinity;                          // smallest size found whose holes are too far apart
  for (let it = 0; it < 4; it++) {            // the hole spacing grows almost in proportion to size
    const r = buildRings(shape, H, tabPoly, blend, 0.7, spin), d = take(r, H);
    if (d > span) over = Math.min(over, H);
    if (best && span - holeSpanOf(best) < 0.5) break;
    const next = Math.max(HMIN, Math.min(HMAX, H * span / d * (d > span ? 0.995 : 0.998)));
    if (Math.abs(next - H) < 0.2) break; H = next;
  }
  for (let t = 0; !best && t < 12; t++) { H *= 0.96; take(buildRings(shape, H, tabPoly, blend, 0.7, spin), H); }
  // still a long raise but a bigger size was too big: refine between them (the hub can jump between sizes)
  for (let t = 0; best && t < 3 && span - holeSpanOf(best) > 1.5 && over < Infinity && over - best.H > 0.5; t++) {
    const h = (best.H + over) / 2, r = buildRings(shape, h, tabPoly, blend, 0.7, spin); if (take(r, h) > span) over = h; }
  best.lift = span - holeSpanOf(best); best.holeSpan = span; CACHE.set(key, best);
  return best;
}
/* Free size: build at height H and let the rod follow (web/rods.js makes a rod for any hole spacing). */
function buildForSize(shape, H, tabPoly, blend = 0, spin = 5) {
  const key = [shape, 'H' + H, blend, spin].join('|'); if (CACHE.has(key)) return CACHE.get(key);
  const r = buildRings(shape, H, tabPoly, blend, 0.7, spin);
  r.H = H; r.lift = 0; r.holeSpan = holeSpanOf(r); CACHE.set(key, r);
  return r;
}
const CACHE = new Map();
const API = {SHAPES, buildRings, buildForRod, buildForSize, holeSpanOf, ROD_SPAN, W, GAP, PITCH, CORE, outline: (s, H) => fromCL(outline(s, H)[0])};
if (typeof module !== 'undefined') module.exports = API; else root.Geom = API;
})(this);
