"""Generator for flat-printed twisting ring ornaments (Spirify-style).

Every design = a family of nested bands, mirror-symmetric about the spine (x=0),
each crossing the spine exactly twice. Under that rule the bands can be twisted
to any angles about the spine without touching each other.
Spine, core ring, centre tab and hang tab are copied 1:1 from the originals so the
existing stand / holder / thread routine still works.
"""
import numpy as np, pickle, shapely, sys, os
from shapely.geometry import Polygon, Point, LineString, box, MultiPolygon
from shapely import affinity

_d = os.path.dirname(os.path.abspath(__file__))
_p = os.path.join(_d, 'orig.pkl')
ORIG = pickle.load(open(_p if os.path.exists(_p) else os.path.join(_d, '..', 'orig.pkl'), 'rb'))

W = 2.2          # plain band width (original)
GAP = 0.95       # target gap between bands (original 0.95)
RING_H = 0.55    # ring thickness
SPINE_H = 0.40   # spine thickness (thin = torsion hinge between bands)
TAB_H = 0.44
SPINE_HW = 1.34
CORE = (5.5, 7.68)
NSEG = 1440

def ring_from_curve(xy, w=W):
    P = Polygon(xy).buffer(0)
    return P.buffer(w / 2, join_style=1).difference(P.buffer(-w / 2, join_style=1))

def polar_curve(rfun):
    t = np.linspace(0, 2 * np.pi, NSEG, endpoint=False)
    r = rfun(t)
    return np.c_[r * np.cos(t), r * np.sin(t)]

def core_ring():
    return Point(0, 0).buffer(CORE[1], 256).difference(Point(0, 0).buffer(CORE[0], 256))

def keepout():  # area the innermost design band must enclose, with a gap
    return Point(0, 0).buffer(CORE[1] + GAP, 128)

# ---------------------------------------------------------------- solver
def solve(family, t0, t_min, max_step):
    """family(t) -> band polygon; t decreases inward. Greedy closest packing."""
    bands, ts = [family(t0)], [t0]
    t = t0
    ko = keepout()
    while True:
        lo, hi = 0.05, max_step
        if family(t - hi).distance(bands[-1]) < GAP:  # need bigger step
            hi *= 2
        for _ in range(30):
            mid = (lo + hi) / 2
            if family(t - mid).distance(bands[-1]) >= GAP: hi = mid
            else: lo = mid
        tn = t - hi
        if tn < t_min: break
        b = family(tn)
        if b.is_empty: break
        hole = Polygon(max(b.interiors, key=lambda r: Polygon(r).area)) if b.geom_type == 'Polygon' and b.interiors else None
        if hole is None or not hole.contains(ko):
            break
        bands.append(b); ts.append(tn); t = tn
    return bands, ts

# ---------------------------------------------------------------- designs
def d_bloom(R):
    k = 6
    def fam(rho):
        A = 0.14 * rho * np.clip((rho - 12) / 26, 0, 1)
        A2 = 0.25 * A
        return ring_from_curve(polar_curve(lambda t: rho + A * np.cos(k * (t - np.pi / 2))
                                            + A2 * np.cos(2 * k * (t - np.pi / 2))))
    # outer extent = rho*(1+0.085*1.25) -> pick rho0 so tips land on R
    rho0 = (R - W / 2) / (1 + 0.14 * 1.25)
    return fam, rho0, 9.0, 6.0

def d_ripple(R):
    k = 18; a = 0.026
    def fam(rho):
        A = a * rho
        return ring_from_curve(polar_curve(lambda t: rho + A * np.cos(k * (t - np.pi / 2))))
    rho0 = (R - W / 2) / (1 + a)
    return fam, rho0, 9.0, 6.0

def d_lens(R):
    # pointed oval = intersection of two disks; inward offsets stay exact lenses
    half_h, half_w = R, 0.80 * R
    Rc = (half_h ** 2 + half_w ** 2) / (2 * half_w)
    c = Rc - half_w
    S = Point(-c, 0).buffer(Rc, 720).intersection(Point(c, 0).buffer(Rc, 720))
    def fam(d):
        d = R - d   # parameter t = "size", offset d inward from the outer
        o = S.buffer(-d, join_style=2, mitre_limit=10)
        i = S.buffer(-d - W, join_style=2, mitre_limit=10)
        return o.difference(i)
    return fam, R, 12.0, 6.0

def d_hex(R):
    # nested rounded hexagons, vertex on the spine top & bottom
    ang = np.pi / 2 + np.arange(6) * np.pi / 3
    S = Polygon(np.c_[R * np.cos(ang), R * np.sin(ang)])
    rc = 3.0
    def fam(t):
        d = R - t
        o = S.buffer(-d - rc, join_style=2).buffer(rc, 64)
        i = S.buffer(-d - W - rc, join_style=2).buffer(rc, 64) if (t - W - rc) > 1 else Polygon()
        return o.difference(i)
    return fam, R, 12.0, 6.0

LAT_W, LAT_RAIL, LAT_STRUT = 5.6, 0.95, 0.85
def lattice_band(rc):
    """circular truss band centred on radius rc: two rails + zigzag struts"""
    ro, ri = rc + LAT_W / 2, rc - LAT_W / 2
    outer = Point(0, 0).buffer(ro, 720).difference(Point(0, 0).buffer(ro - LAT_RAIL, 720))
    inner = Point(0, 0).buffer(ri + LAT_RAIL, 720).difference(Point(0, 0).buffer(ri, 720))
    n = max(6, int(round(2 * np.pi * rc / 7.0 / 2)) * 2)  # even -> mirror symmetric
    th = np.pi / 2 + np.arange(n + 1) * 2 * np.pi / n
    rr = np.where(np.arange(n + 1) % 2 == 0, ro - LAT_RAIL / 2, ri + LAT_RAIL / 2)
    zig = LineString(np.c_[rr * np.cos(th), rr * np.sin(th)]).buffer(LAT_STRUT / 2, cap_style=1, join_style=1)
    return shapely.unary_union([outer, inner, zig]).intersection(
        Point(0, 0).buffer(ro, 720)).difference(Point(0, 0).buffer(ri, 720))

def d_lattice(R):
    def fam(rc):
        if rc < 12.5:  # inner rings too small for a truss -> plain band
            return Point(0, 0).buffer(rc + W / 2, 360).difference(Point(0, 0).buffer(rc - W / 2, 360))
        return lattice_band(rc)
    return fam, R - LAT_W / 2, 9.0, 9.0

def d_circle(R):
    def fam(rho):
        return Point(0, 0).buffer(rho + W / 2, 720).difference(Point(0, 0).buffer(rho - W / 2, 720))
    return fam, R - W / 2, 9.0, 4.0

DESIGNS = {'circle': d_circle, 'bloom': d_bloom, 'ripple': d_ripple, 'lens': d_lens, 'hex': d_hex, 'lattice': d_lattice}

# ---------------------------------------------------------------- assembly
def build(design, size):
    o = ORIG[size]
    R = o['rings'][-1][1]
    fam, t0, tmin, step = DESIGNS[design](R)
    bands, ts = solve(fam, t0, tmin, step)
    top = max(b.bounds[3] for b in bands[:1]); bot = bands[0].bounds[1]
    # copy tabs, hang tab positioned relative to the outer top like the original
    hang = [P for P, z in o['tabs'] if P.bounds[1] > 20][0]
    centre = [P for P, z in o['tabs'] if P.bounds[1] < 20][0]
    hang = affinity.translate(hang, 0, top - R)
    spine = shapely.unary_union([box(-SPINE_HW, CORE[0] - 0.19, SPINE_HW, top - 0.72),
                                 box(-SPINE_HW, bot + 0.43, SPINE_HW, -CORE[0] - 0.22)])
    rings = shapely.unary_union(bands + [core_ring()])
    return dict(bands=bands, rings=rings, spine=spine, tabs=shapely.unary_union([hang, centre]), R=R)

def validate(g):
    bands = g['bands'] + [core_ring()]
    mind = min(bands[i].distance(bands[i + 1]) for i in range(len(bands) - 1))
    sym = max(b.symmetric_difference(affinity.scale(b, -1, 1, origin=(0, 0))).area for b in bands)
    axis = LineString([(0, -300), (0, 300)])
    cross = [len(getattr(b.intersection(axis), 'geoms', [b.intersection(axis)])) for b in bands]
    rmax = max(np.hypot(*np.array(b.exterior.coords).T).max() if b.geom_type == 'Polygon' else 0 for b in bands)
    return dict(n=len(bands), min_gap=round(mind, 3), asym_area=round(sym, 4),
                axis_crossings=sorted(set(cross)), max_radius=round(rmax, 2), limit=round(g['R'], 2))

def to_mesh(g):
    import trimesh, manifold3d as mf
    def ext(P, h):
        parts = []
        for p in getattr(P, 'geoms', [P]):
            if p.area < 1e-4: continue
            parts.append(trimesh.creation.extrude_polygon(p.simplify(0.01), h))
        return trimesh.util.concatenate(parts)
    ms = [ext(g['rings'], RING_H), ext(g['spine'], SPINE_H), ext(g['tabs'], TAB_H)]
    M = None
    for m in ms:
        mm = mf.Manifold(mf.Mesh(vert_properties=np.asarray(m.vertices, np.float32), tri_verts=np.asarray(m.faces, np.uint32)))
        M = mm if M is None else M + mm
    out = M.to_mesh()
    return trimesh.Trimesh(out.vert_properties[:, :3], out.tri_verts)

if __name__ == '__main__':
    d, s = sys.argv[1], sys.argv[2]
    g = build(d, s)
    print(d, s, validate(g))
    pickle.dump(g, open(os.path.join(_d, f'{d}_{s}.pkl'), 'wb'))
