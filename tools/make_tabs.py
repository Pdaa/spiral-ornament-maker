"""Makes the ornament's two mounting tabs and writes web/tabs.js.

Our own design: flat plates 0.44 mm thick. Only the holes keep the original fit, because the twisting rod
uses them: the rod's peg goes in the hang-tab hole and its hook in the centre-tab hole.
  * hang tab:   a round badge (r 3.0) around a 2.62 mm square hole (rounded corners) centred 2.56 mm
                above the top of the outer ring, on a bar that joins it to the outer ring
  * centre tab: an oval washer (2.6 x 2.4) around a 2.70 x 1.93 mm hole (rounded corners)
y = 0 is the top of the outer ring (hang tab) and the tab origin used by placeTab in web/geom.js (centre tab).

    python3 tools/make_tabs.py
"""
import base64, json, os
import numpy as np
import mapbox_earcut as earcut
from shapely import affinity
from shapely.geometry import Point, box
from shapely.ops import unary_union

HERE = os.path.dirname(os.path.abspath(__file__))
WEB = os.path.join(HERE, '..', 'web')
TAB_H = 0.44


def rrect(x0, y0, x1, y1, r, segs=8):
    return box(x0 + r, y0 + r, x1 - r, y1 - r).buffer(r, quad_segs=segs)


HANG_HOLE = rrect(-1.31, 1.25, 1.31, 3.87, 0.25)
# centre hole: its middle (y 4.357) is the rod's hook point that web/geom.js sizes every design to; web/geom.js
# checks that this exact outline (HOLE, written below) is never covered by a ring
CENTRE_HOLE = rrect(-1.35, 3.392, 1.35, 5.322, 0.30, segs=3)

hang = unary_union([Point(0, 2.56).buffer(3.0, quad_segs=12), rrect(-4.2, -1.3, 4.2, 0.5, 0.4)]).difference(HANG_HOLE)
centre = affinity.scale(Point(0, 4.2).buffer(1, quad_segs=12), 2.6, 2.4).difference(CENTRE_HOLE)


def loops_of(poly):
    poly = poly.simplify(0.002)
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


def mesh(ext, holes, H):
    verts = np.array(ext + [p for h in holes for p in h], dtype=np.float64)
    rings = np.array([len(ext)] + [len(ext) + sum(len(h) for h in holes[:i + 1]) for i in range(len(holes))], dtype=np.uint32)
    tris = []
    for a, b, c in earcut.triangulate_float64(verts, rings).reshape(-1, 3):
        A, B, C = verts[a], verts[b], verts[c]
        if (B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0]) < 0:
            B, C = C, B
        tris += [[(*A, H), (*B, H), (*C, H)], [(*A, 0.0), (*C, 0.0), (*B, 0.0)]]
    for loop in [ext] + holes:
        for k in range(len(loop)):
            p, q = loop[k], loop[(k + 1) % len(loop)]
            tris += [[(*p, 0.0), (*q, 0.0), (*q, H)], [(*p, 0.0), (*q, H), (*p, H)]]
    return np.array(tris, dtype=np.float32)


def watertight(tris):
    from collections import Counter
    e = Counter()
    for t in tris.round(5):
        for i in range(3):
            e[(tuple(t[i]), tuple(t[(i + 1) % 3]))] += 1
    return all(v == 1 and e.get((k[1], k[0]), 0) == 1 for k, v in e.items())


out = {}
for name, poly in [('hang', hang), ('centre', centre)]:
    assert poly.geom_type == 'Polygon' and len(poly.interiors) == 1
    ext, holes = loops_of(poly)
    tris = mesh(ext, holes, TAB_H)
    assert watertight(tris), name
    out[name] = {'tri': base64.b64encode(tris.astype('<f4').tobytes()).decode(),
                 'ext': [[round(x, 4), round(y, 4)] for x, y in ext],
                 'holes': [[[round(x, 4), round(y, 4)] for x, y in h] for h in holes]}
    print(f'{name:6} {len(tris)} triangles, area {poly.area:.1f} mm2, hole centre y {poly.interiors[0].centroid.y:.3f}, watertight')

with open(os.path.join(WEB, 'tabs.js'), 'w') as f:
    f.write('// The ornament\'s mounting tabs, made by tools/make_tabs.py (our own design; the holes keep the rod fit).\n')
    f.write('const TABS=' + json.dumps(out, separators=(',', ':')) + ';\n')
    f.write('if(typeof module!=="undefined"){module.exports=TABS;}\n')
print('wrote web/tabs.js')

import re
hole = [[round(x, 4), round(y, 4)] for x, y in list(CENTRE_HOLE.exterior.coords)[:-1]]
g = os.path.join(WEB, 'geom.js'); src = open(g).read()
src = re.sub(r"const HOLE = \[.*?\];[^\n]*", "const HOLE = " + json.dumps(hole) + ";   // centre-tab hole, written by tools/make_tabs.py", src, count=1)
open(g, 'w').write(src)
print('wrote HOLE in web/geom.js, centre hole middle y %.3f' % CENTRE_HOLE.centroid.y)
