import pickle, sys, numpy as np, shapely, matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
from matplotlib.patches import PathPatch
from matplotlib.path import Path
from shapely.geometry import box
from shapely import affinity

def patch(ax, P, **kw):
    for p in getattr(P, 'geoms', [P]):
        if p.is_empty or p.geom_type != 'Polygon': continue
        verts, codes = [], []
        for ring in [p.exterior] + list(p.interiors):
            c = np.asarray(ring.coords)
            verts += c.tolist(); codes += [Path.MOVETO] + [Path.LINETO] * (len(c) - 2) + [Path.CLOSEPOLY]
        ax.add_patch(PathPatch(Path(verts, codes), **kw))

def flat(ax, g, col):
    patch(ax, g['rings'], fc=col, ec='none')
    patch(ax, g['spine'], fc=col, ec='none')
    patch(ax, g['tabs'], fc=col, ec='none')

def twisted(ax, g, cmap, twist=170, view=25):
    bands = g['bands'] + [g['rings'].difference(shapely.unary_union(g['bands']))]
    n = len(bands); halves = []
    for i, b in enumerate(bands):
        f = i / (n - 1)
        phi = np.radians(twist * f ** 1.1 + view)
        for side in (-1, 1):
            h = b.intersection(box(0, -300, 300, 300) if side > 0 else box(-300, -300, 0, 300))
            if h.is_empty: continue
            xm = abs(h.centroid.x)
            depth = side * xm * np.sin(phi)
            proj = affinity.scale(h, np.cos(phi), 1, origin=(0, 0))
            shade = 0.35 + 0.65 * abs(np.cos(phi))
            halves.append((depth, proj, f, shade))
    for depth, P, f, shade in sorted(halves, key=lambda t: t[0]):
        c = np.array(cmap(0.25 + 0.6 * f)); c[:3] *= shade
        patch(ax, P, fc=c, ec=c * 0.6, lw=0.3)
    patch(ax, g['spine'], fc=cmap(0.9), ec='none', alpha=0.6)

if __name__ == '__main__':
    names = sys.argv[1:]
    cm = {'bloom': 'viridis', 'ripple': 'winter', 'lens': 'cool', 'hex': 'GnBu', 'lattice': 'summer'}
    fig, axs = plt.subplots(2, len(names), figsize=(5.2 * len(names), 10.5), facecolor='#0b0b0f')
    axs = np.atleast_2d(axs).reshape(2, -1)
    for j, nm in enumerate(names):
        g = pickle.load(open(nm + '.pkl', 'rb')); d = nm.split('_')[0]
        cmap = plt.get_cmap(cm.get(d, 'viridis'))
        flat(axs[0, j], g, cmap(0.55)); twisted(axs[1, j], g, cmap)
        for a in axs[:, j]:
            a.set_xlim(-112, 112); a.set_ylim(-112, 112); a.set_aspect('equal'); a.axis('off')
        axs[0, j].set_title(f"{d}  ({len(g['bands'])+1} rings)", color='w', fontsize=15)
    plt.tight_layout(); fig.savefig('preview.png', dpi=80, facecolor=fig.get_facecolor())
