"""Makes the app's own twisting rods (large and small) and writes web/rods.js.

The rods are our own design: a straight 2 mm bar with simple ends. Only the parts that have to fit
keep the original measurements:
  * the hook end: a lip under an open notch, for the centre-tab hole; the hook point is 2.756 mm from the tip
  * the eyelet end: a slot that lines up with the hang-tab hole, with a peg below it
  * hook point to eyelet centre = the hole spacing of the ornament (large 97.395 mm, small 75.181 mm)
The rod prints flat, 2 mm thick, like the original.

    python3 tools/make_rods.py            (writes web/rods.js, and STL copies to tests/out/ for checking)
"""
import base64, json, os, struct
import numpy as np
import mapbox_earcut as earcut
from shapely.geometry import Point, Polygon, box
from shapely.ops import unary_union

HERE = os.path.dirname(os.path.abspath(__file__))
WEB = os.path.join(HERE, '..', 'web')
OUT = os.path.join(HERE, '..', 'tests', 'out')
SPAN = {'large': 97.395, 'small': 75.181}
HOOK = 2.756          # hook point, from the tip of the hook end
THICK = 2.0           # print height


def profile(span):
    E = HOOK + span                                                   # eyelet centre
    parts = [
        box(4.6, -0.65, E - 3.6, 1.36),                               # straight bar, 2 mm wide
        # hook: a lip under an open notch (the notch, above the lip and left of u = 2.5, takes the tab edge)
        Polygon([(0.0, -0.88), (0.7, -1.8), (3.5, -1.8), (3.5, -0.65), (4.6, -0.65), (4.6, 1.36), (2.5, 0.55), (2.5, -0.88)]),
        Polygon([(E - 3.6, -0.65), (E - 3.6, 1.36), (E - 2.2, 1.9), (E + 3.3, 1.9), (E + 3.55, 1.6),
                 (E + 3.55, -0.45), (E + 3.3, -0.7), (E - 2.2, -0.7)]),   # eyelet block
        box(E - 0.85, -3.05, E + 0.85, -0.6),                         # peg
        box(E + 0.8, -3.05, E + 1.35, -2.3),                          # foot on the peg
    ]
    shape = unary_union(parts)
    notch = Polygon([(E + 3.7, 1.5), (E + 2.55, 0.89), (E + 2.55, 0.23), (E + 3.7, -0.35)])   # fork at the end
    slot = unary_union([box(E - 0.37, -0.05, E + 0.37, 1.21), Point(E - 0.37, 0.58).buffer(0.63, 24),
                        Point(E + 0.37, 0.58).buffer(0.63, 24)])      # eyelet, 2.0 x 1.26 mm
    shape = shape.difference(notch).difference(slot).simplify(0.002)
    assert shape.geom_type == 'Polygon' and len(shape.interiors) == 1, shape.geom_type
    return shape


def loops_of(poly):
    ext = list(poly.exterior.coords)[:-1]
    if not poly.exterior.is_ccw:
        ext.reverse()
    holes = []
    for r in poly.interiors:
        h = list(r.coords)[:-1]
        if r.is_ccw:
            h.reverse()
        holes.append(h)
    return ext, holes


def tri_faces(piece, tris):
    ext, holes = loops_of(piece)
    verts = np.array(ext + [p for h in holes for p in h], dtype=np.float64)
    rings = np.array([len(ext)] + [len(ext) + sum(len(h) for h in holes[:i + 1]) for i in range(len(holes))], dtype=np.uint32)
    for a, b, c in earcut.triangulate_float64(verts, rings).reshape(-1, 3):
        A, B, C = verts[a], verts[b], verts[c]
        if (B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0]) < 0:
            B, C = C, B
        tris.append([(*A, THICK), (*B, THICK), (*C, THICK)])          # top, facing up
        tris.append([(*A, 0.0), (*C, 0.0), (*B, 0.0)])                # bottom, facing down
    return ext, holes


def mesh(poly, cuts):
    """Top and bottom are triangulated in three pieces cut at u = cuts[0] and cuts[1], so the middle piece is
    the plain bar (a rectangle). Moving every point at u >= cuts[1] then stretches only that bar: the rod can
    be made for any hole spacing (rodFor in web/rods.js) and stays watertight."""
    L1, R1 = cuts
    tris = []
    pieces = [poly.intersection(box(-10, -10, L1, 10)), poly.intersection(box(L1, -10, R1, 10)), poly.intersection(box(R1, -10, 1e4, 10))]
    assert all(p.geom_type == 'Polygon' for p in pieces)
    mid = pieces[1]; assert len(mid.exterior.coords) == 5, 'the middle piece must be a plain rectangle'
    seam = lambda p, q: (abs(p[0] - L1) < 1e-6 and abs(q[0] - L1) < 1e-6) or (abs(p[0] - R1) < 1e-6 and abs(q[0] - R1) < 1e-6)
    for piece in pieces:
        ext, holes = tri_faces(piece, tris)
        for loop in [ext] + holes:                                    # walls: ext ccw, holes cw -> outward normals
            n = len(loop)
            for k in range(n):
                p, q = loop[k], loop[(k + 1) % n]
                if seam(p, q):
                    continue                                          # inside the rod, between two pieces
                tris.append([(*p, 0.0), (*q, 0.0), (*q, THICK)])
                tris.append([(*p, 0.0), (*q, THICK), (*p, THICK)])
    ext, holes = loops_of(unary_union(pieces).buffer(0))
    return np.array(tris, dtype=np.float32), ext, holes


def stl_bytes(tris, head):
    out = bytearray(head.encode()[:80].ljust(80, b' ')) + struct.pack('<I', len(tris))
    for t in tris:
        a, b, c = t
        n = np.cross(b - a, c - a); n = n / (np.linalg.norm(n) or 1)
        out += struct.pack('<12fH', *n, *a, *b, *c, 0)
    return bytes(out)


def check(tris):
    """watertight: every edge used exactly twice, once in each direction"""
    from collections import Counter
    e = Counter()
    for t in tris.round(5):
        for i in range(3):
            e[(tuple(t[i]), tuple(t[(i + 1) % 3]))] += 1
    bad = [k for k, v in e.items() if v != 1 or e.get((k[1], k[0]), 0) != 1]
    return len(bad) == 0


os.makedirs(OUT, exist_ok=True)
BASE = SPAN['large']
poly = profile(BASE)
E = HOOK + BASE
cuts = (5.0, E - 4.0)                     # the bar between these is what stretches
tris, ext, holes = mesh(poly, cuts)
assert check(tris), 'rod is not watertight'
data = {'span': BASE, 'hook': HOOK, 'eyelet': round(E, 4), 'split': round(cuts[1], 4), 'minSpan': round(cuts[1] - cuts[0] - BASE, 4) * -1 + 1,
        'len': round(poly.bounds[2], 4), 'thick': THICK,
        'loops': [[[round(x, 4), round(y, 4)] for x, y in l] for l in [ext] + holes],
        'tri': base64.b64encode(tris.astype('<f4').tobytes()).decode()}
for rod, span in SPAN.items():           # STL copies for checking, stretched the same way the app does it
    t = tris.copy(); d = span - BASE
    t[..., 0] = np.where(t[..., 0] >= cuts[1] - 1e-4, t[..., 0] + d, t[..., 0])
    assert check(t), rod
    with open(os.path.join(OUT, f'rod_{rod}.stl'), 'wb') as f:
        f.write(stl_bytes(t, f'Spiral ornament maker {rod} rod'))
print(f'base rod: hook-to-eyelet {BASE} mm, length {poly.bounds[2]:.2f} mm, {len(tris)} triangles, watertight; '
      f'stretches for any spacing above {data["minSpan"]:.1f} mm')

with open(os.path.join(WEB, 'rods.js'), 'w') as f:
    f.write("""// The app's own twisting rod, made by tools/make_rods.py. rodFor(span) gives the rod for any hole spacing:
// only the straight bar between the two ends gets longer or shorter, so the hook and eyelet ends stay exact.
const ROD_BASE = """ + json.dumps(data, separators=(',', ':')) + """;
function rodFor(span) {
  const B = ROD_BASE, d = span - B.span, cut = B.split - 1e-4;
  const raw = typeof atob === 'function' ? Uint8Array.from(atob(B.tri), c => c.charCodeAt(0)) : Uint8Array.from(Buffer.from(B.tri, 'base64'));
  const tri = new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength));
  for (let i = 0; i < tri.length; i += 3) if (tri[i] >= cut) tri[i] += d;
  const loops = B.loops.map(l => l.map(([u, v]) => [u >= cut ? u + d : u, v]));
  return {span, hook: B.hook, eyelet: B.eyelet + d, len: B.len + d, thick: B.thick, tri, loops};
}
if (typeof module !== "undefined") module.exports = {ROD_BASE, rodFor};
""")
print('wrote web/rods.js', os.path.getsize(os.path.join(WEB, 'rods.js')) // 1024, 'KB')
