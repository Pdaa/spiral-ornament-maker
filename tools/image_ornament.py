"""Apply a picture to a spiral ring ornament.

usage: python image_ornament.py DESIGN SIZE IMAGE OUT.stl [--threshold 0.5]
          [--invert] [--wmin 0.8] [--gamma 1.0] [--fit cover|contain]

DESIGN: bloom ripple lens hex lattice   SIZE: large small
The picture is cut into the rings: bright = full-width band, dark = thin band.
Flat 0.55 mm like the original - no relief. --threshold makes a hard silhouette.

Safety: every modified band is a subset of the validated, mirror-symmetric band,
so rings still can't touch each other when twisted - whatever the picture is.
"""
import argparse, pickle, os, numpy as np, shapely, trimesh, manifold3d as mf
from shapely.geometry import Polygon, LineString, box
from PIL import Image
import gen

HERE = os.path.dirname(os.path.abspath(__file__))
SPINE_KEEP = 3.5   # keep full band width this close to the spine (strength)

class Picture:
    def __init__(self, path, R, invert=False, gamma=1.0, fit='cover', threshold=None):
        im = Image.open(path); im.seek(0)
        a = np.asarray(im.convert('L'), np.float32) / 255.0
        lo, hi = np.percentile(a, [1, 99.5])
        a = np.clip((a - lo) / max(hi - lo, 1e-6), 0, 1)  # auto contrast
        if invert: a = 1 - a
        a = a ** gamma
        if threshold is not None:   # silhouette: hard pattern with a short soft edge
            a = np.clip((a - threshold) / 0.08 + 0.5, 0, 1)
        self.a = a
        h, w = a.shape
        span = 2 * R
        s = (min if fit == 'cover' else max)(w / span, h / span)  # px per mm
        self.s, self.w, self.h = s, w, h
    def __call__(self, x, y):
        px = np.clip(self.w / 2 + x * self.s, 0, self.w - 1)
        py = np.clip(self.h / 2 - y * self.s, 0, self.h - 1)
        x0, y0 = np.floor(px).astype(int), np.floor(py).astype(int)
        x1, y1 = np.minimum(x0 + 1, self.w - 1), np.minimum(y0 + 1, self.h - 1)
        fx, fy = px - x0, py - y0
        a = self.a
        return (a[y0, x0] * (1 - fx) * (1 - fy) + a[y0, x1] * fx * (1 - fy)
                + a[y1, x0] * (1 - fx) * fy + a[y1, x1] * fx * fy)

def centerline(band):
    outer = Polygon(band.exterior)
    c = outer.buffer(-gen.W / 2, join_style=1)
    c = max(getattr(c, 'geoms', [c]), key=lambda g: g.area)
    return np.asarray(c.exterior.segmentize(0.4).coords)

def width_band(band, pic, wmin, phi=None, wv=None, pts=None):
    pts = centerline(band) if pts is None else pts
    a, b = pts[:-1], pts[1:]
    mid = (a + b) / 2
    if wv is None:
        sx = 1.0 if phi is None else np.cos(phi)   # fold mode: where this point lands on screen
        wv = wmin + (gen.W - wmin) * pic(mid[:, 0] * sx, mid[:, 1])
    wv = np.where(np.abs(mid[:, 0]) < SPINE_KEEP, gen.W, wv)
    segs = shapely.linestrings(np.stack([a, b], 1))
    var = shapely.unary_union(shapely.buffer(segs, wv / 2 + 0.02, quad_segs=4))
    keep = band.intersection(box(-SPINE_KEEP, -500, SPINE_KEEP, 500))
    return shapely.unary_union([band.intersection(var), keep]).buffer(0)

def relief_mesh(P, pic, base, depth):
    """extrude polygon(s) with a top surface height = base + depth*picture"""
    meshes = []
    for p in getattr(P, 'geoms', [P]):
        if p.area < 0.05: continue
        p = shapely.segmentize(shapely.orient_polygons(p), 0.3) if hasattr(shapely, 'orient_polygons') else shapely.segmentize(shapely.geometry.polygon.orient(p), 0.3)
        m2 = trimesh.creation.extrude_polygon(p, 1.0)
        v = m2.vertices.copy()
        top = v[:, 2] > 0.5
        v[top, 2] = base + depth * pic(v[top, 0], v[top, 1])
        v[~top, 2] = 0
        meshes.append(trimesh.Trimesh(v, m2.faces, process=False))
    return trimesh.util.concatenate(meshes)

def to_manifold(m):
    return mf.Manifold(mf.Mesh(vert_properties=np.asarray(m.vertices, np.float32),
                               tri_verts=np.asarray(m.faces, np.uint32)))

def optimise_fold(bands, phis, pic, wmin, R, iters=40, res=0.3, blur=4.0, log=print):
    """Choose every band segment's width so the folded, overlapping rings together
    reproduce the picture (seen from the design angle)."""
    import cv2
    N = int(2 * (R + 6) / res)
    def px(x, y): return np.stack([(x + R + 6) / res, (R + 6 - y) / res], -1)
    rings = []
    for b, phi in zip(bands, phis):
        pts = centerline(b); a, c = pts[:-1], pts[1:]
        t = c - a; t /= np.linalg.norm(t, axis=1, keepdims=True) + 1e-9
        nrm = np.c_[-t[:, 1], t[:, 0]]
        mid = (a + c) / 2
        fixed = np.abs(mid[:, 0]) < SPINE_KEEP
        rings.append(dict(pts=pts, a=a, c=c, n=nrm, mid=mid, cos=np.cos(phi), fixed=fixed))
    def coverage(ws):
        cv = np.zeros((N, N), np.uint8)
        for r, w in zip(rings, ws):
            h = (w / 2)[:, None] * r['n']
            q = np.stack([r['a'] + h, r['c'] + h, r['c'] - h, r['a'] - h], 1)
            q[..., 0] *= r['cos']
            cv2.fillPoly(cv, list(np.round(px(q[..., 0], q[..., 1]) * 4).astype(np.int32)), 1, shift=2)
        return cv2.GaussianBlur(cv.astype(np.float32), (0, 0), blur / res)
    lo = coverage([np.full(len(r['mid']), wmin) for r in rings])
    hi = coverage([np.full(len(r['mid']), gen.W) for r in rings])
    gx = (np.arange(N) + 0.5) * res - R - 6
    X, Y = np.meshgrid(gx, -gx)
    T = cv2.GaussianBlur(pic(X, Y).astype(np.float32), (0, 0), blur / res)
    target = lo + (hi - lo) * T          # picture scaled to what each spot can reach
    ws = [np.clip(wmin + (gen.W - wmin) * pic(r['mid'][:, 0] * r['cos'], r['mid'][:, 1]), wmin, gen.W) for r in rings]
    for r, w in zip(rings, ws): w[r['fixed']] = gen.W
    mask = hi > 0.02
    for it in range(iters):
        C = coverage(ws)
        E = np.where(mask, C - target, 0)
        if it % 5 == 0 or it == iters - 1:
            log(f'  fold optimise {it:2d}: error {np.abs(E[mask]).mean():.4f}')
        for r, w in zip(rings, ws):
            p = px(r['mid'][:, 0] * r['cos'], r['mid'][:, 1])
            e = E[np.clip(p[:, 1].astype(int), 0, N - 1), np.clip(p[:, 0].astype(int), 0, N - 1)]
            w -= 6.0 * e
            np.clip(w, wmin, gen.W, out=w); w[r['fixed']] = gen.W
    return [(r['pts'], w) for r, w in zip(rings, ws)]

def ring_angles(n, twist, view):
    """angle of each ring when folded: outer ring = view, twist grows evenly to the hub"""
    return np.radians(view + twist * np.arange(n) / (n - 1))

def build(design, size, image, mode='width', invert=False, depth=0.6, wmin=0.8, gamma=1.0, fit='cover', threshold=None,
          fold=False, twist=270.0, view=0.0):
    g = pickle.load(open(os.path.join(HERE, f'{design}_{size}.pkl'), 'rb'))
    pic = Picture(image, g['R'], invert, gamma, fit, threshold)
    bands = g['bands'] + [gen.core_ring()]
    if mode in ('width', 'both'):
        if design == 'lattice':
            raise SystemExit('lattice has no solid bands to cut a picture into - use another design')
        if fold:
            phis = ring_angles(len(bands), twist, view)
            opt = optimise_fold(bands[:-1], phis[:-1], pic, wmin, g['R'])
            bands = [width_band(b, pic, wmin, wv=w, pts=p) for b, (p, w) in zip(bands[:-1], opt)] + [bands[-1]]
        else:
            bands = [width_band(b, pic, wmin) for b in bands[:-1]] + [bands[-1]]
    rings = shapely.unary_union(bands)
    if mode in ('relief', 'both'):
        rm = relief_mesh(rings, pic, gen.RING_H, depth)
    else:
        rm = trimesh.creation.extrude_polygon(rings.simplify(0.01), gen.RING_H) if rings.geom_type == 'Polygon' else \
            trimesh.util.concatenate([trimesh.creation.extrude_polygon(p.simplify(0.01), gen.RING_H) for p in rings.geoms])
    M = to_manifold(rm)
    for P, h in [(g['spine'], gen.SPINE_H), (g['tabs'], gen.TAB_H)]:
        for p in getattr(P, 'geoms', [P]):
            M = M + to_manifold(trimesh.creation.extrude_polygon(p, h))
    o = M.to_mesh()
    return trimesh.Trimesh(o.vert_properties[:, :3], o.tri_verts), dict(g, rings=rings, bands=bands[:-1])

if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('design'); ap.add_argument('size'); ap.add_argument('image'); ap.add_argument('out')
    ap.add_argument('--threshold', type=float, default=None, help='0-1: turn picture into a hard silhouette pattern')
    ap.add_argument('--invert', action='store_true')
    ap.add_argument('--wmin', type=float, default=0.8)
    ap.add_argument('--gamma', type=float, default=1.0)
    ap.add_argument('--fit', default='cover', choices=['cover', 'contain'])
    ap.add_argument('--fold', action='store_true', help='picture only lines up when the ornament is twisted')
    ap.add_argument('--twist', type=float, default=270.0, help='total twist outer ring -> hub, degrees')
    ap.add_argument('--view', type=float, default=0.0, help='viewing angle relative to the outer ring, degrees')
    a = ap.parse_args()
    m, g = build(a.design, a.size, a.image, 'width', a.invert, 0, a.wmin, a.gamma, a.fit, a.threshold, a.fold, a.twist, a.view)
    g.update(fold=a.fold, twist=a.twist, view=a.view, image=os.path.abspath(a.image), fit=a.fit, threshold=a.threshold)
    m.export(a.out)
    pickle.dump(g, open(a.out.replace('.stl', '.pkl'), 'wb'))
    print(a.out, 'watertight', m.is_watertight, 'bodies', len(m.split()), 'size', m.extents.round(2))
