"""Preview what you see: flat print vs folded ornament seen at a given angle."""
import pickle, sys, numpy as np, shapely, matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
from shapely import affinity
from render import patch
import gen

def folded(g, view_offset=0.0):
    bands = g['bands'] + [gen.core_ring()]
    n = len(bands)
    out = []
    for i, b in enumerate(bands):
        phi = np.radians(g['view'] + view_offset + g['twist'] * i / (n - 1))
        out.append(affinity.scale(b, np.cos(phi), 1, origin=(0, 0)))
    return out

def show(names, outfile, offsets=(0, 45)):
    cols = 1 + len(offsets)
    fig, axs = plt.subplots(len(names), cols, figsize=(5.5 * cols, 5.5 * len(names)), facecolor='k')
    axs = np.atleast_2d(axs)
    for r, n in enumerate(names):
        g = pickle.load(open(n + '.pkl', 'rb'))
        for P in [g['rings'], g['spine'], g['tabs']]:
            patch(axs[r, 0], P, fc='#e8f6f3', ec='none')
        axs[r, 0].set_title(f'{n.split("/")[-1]}: flat print', color='w', fontsize=13)
        for c, off in enumerate(offsets, 1):
            for P in folded(g, off):
                patch(axs[r, c], P, fc='#e8f6f3', ec='none')
            axs[r, c].set_title('folded, design angle' if off == 0 else f'folded, turned {off}°', color='w', fontsize=13)
        for a in axs[r]:
            a.set_xlim(-104, 104); a.set_ylim(-104, 104); a.set_aspect('equal'); a.axis('off')
    plt.tight_layout(); fig.savefig(outfile, dpi=55, facecolor='k')

if __name__ == '__main__':
    show(sys.argv[2:], sys.argv[1])
