"""Checks every layout from tests/build_layouts.js with independent geometry (shapely):
 - each band outline is valid (no folded edges) and nested inside the one outside it
 - bands are at least MIN_GAP apart (outside the spine strip, where the spine joins them anyway)
 - spin shapes: rings far enough apart to twist half a turn relative to each other clear each other's
   mirror image (total twist up to 400 degrees)
 - the centre tab sits inside the centre ring, with its mounting hole fully open
 - rod-fitted layouts: hang-tab hole to centre-tab hole is exactly the original rod's spacing
"""
import json, math, os, sys
import numpy as np
from shapely.geometry import Polygon, box
from shapely import affinity

HERE = os.path.dirname(os.path.abspath(__file__))
W, MIN_GAP = 2.2, 0.85
src = open(os.path.join(HERE, '..', 'web', 'tabs.js')).read()
TABS = json.loads(src.split('const TABS=', 1)[1].split(';\n')[0])
TAB = Polygon(TABS['centre']['ext'], TABS['centre']['holes']); HOLE = Polygon(TABS['centre']['holes'][0])
HANG_HOLE_Y = Polygon(TABS['hang']['holes'][0]).centroid.y      # relative to the outer ring top
FAR = box(-1.6, -1e4, 1.6, 1e4)
SPIN = {'goldspin', 'squarespin'}

def band(p):
    p = np.array(p); q = np.roll(p, -1, 0) - np.roll(p, 1, 0); q /= np.linalg.norm(q, axis=1, keepdims=True)
    n = np.c_[q[:, 1], -q[:, 0]]
    return Polygon(p + n * W / 2, [p - n * W / 2]), Polygon(p - n * W / 2)

def check(name, v):
    errs = []
    B = [band(p) for p in v['rings']]; P = [b for b, _ in B]
    bad = [i for i, x in enumerate(P) if not x.is_valid]
    if bad: return [f'band outline folds over itself (rings {bad})']
    for i in range(len(P) - 1):
        if not Polygon(P[i].interiors[0]).contains(Polygon(P[i + 1].exterior)): errs.append(f'ring {i + 1} not inside ring {i}')
        g = P[i].difference(FAR).distance(P[i + 1].difference(FAR))
        if g < MIN_GAP: errs.append(f'gap {g:.3f} mm between rings {i} and {i + 1}')
    if name.split('@')[0] in SPIN:
        n = len(P); far = math.ceil(n * 180 / 400)
        for i in range(n):
            for j in range(i + far, n):
                if P[i].difference(FAR).distance(affinity.scale(P[j], -1, 1, origin=(0, 0)).difference(FAR)) < MIN_GAP:
                    errs.append(f'ring {i} too close to the mirror image of ring {j}')
    tab = affinity.translate(TAB, 0, v['tabDy']); hole = affinity.translate(HOLE, 0, v['tabDy'])
    if tab.difference(Polygon(P[-1].exterior).buffer(0.36)).area > 0.01: errs.append('centre tab sticks out of the centre ring')
    if hole.difference(B[-1][1]).area > 0.003: errs.append('mounting hole partly covered')
    if tab.intersection(P[-1]).area < 2.0: errs.append('centre tab not firmly joined to the centre ring')
    if v.get('kind') == 'rod':
        span = (v['top'] + v['lift'] + HANG_HOLE_Y) - (HOLE.centroid.y + v['tabDy'])
        if abs(span - v['span']) > 0.01: errs.append(f'holes {span:.3f} mm apart, rod needs {v["span"]:.3f}')
    return errs

if __name__ == '__main__':
    L = json.load(open(os.path.join(HERE, 'out', 'layouts.json')))
    failed = 0
    for name, v in L.items():
        e = check(name, v)
        print(('FAIL ' if e else 'ok   ') + f'{name:22s} {len(v["rings"]):3d} rings' + ('  ' + '; '.join(e) if e else ''))
        failed += bool(e)
    print(f'{len(L) - failed}/{len(L)} layouts pass')
    sys.exit(1 if failed else 0)
