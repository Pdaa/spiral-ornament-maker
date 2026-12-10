import pickle, json, base64, numpy as np, shapely, gen
from shapely.geometry import Polygon, box
from shapely import affinity
W=gen.W
def centerline(b, round_r=None):
    c=Polygon(b.exterior).buffer(-W/2, join_style=1)
    c=max(getattr(c,'geoms',[c]),key=lambda g:g.area)
    if round_r: c=c.buffer(-round_r).buffer(round_r, quad_segs=16)
    c=shapely.geometry.polygon.orient(c,1.0)
    ring=c.exterior; L=ring.length; n=max(24,int(L/0.7))
    return shapely.get_coordinates(shapely.line_interpolate_point(ring, np.linspace(0,L,n,endpoint=False)))
def strip(p,w):
    q=np.roll(p,-1,0)-np.roll(p,1,0); q/=np.linalg.norm(q,axis=1,keepdims=True)
    n=np.c_[q[:,1],-q[:,0]]                     # outward for CCW
    return Polygon(p+n*w/2, [p-n*w/2])
out={}
for d in ['circle','bloom','ripple','lens','hex']:
    for s in ['large','small']:
        g=pickle.load(open(f'{d}_{s}.pkl','rb'))
        bands=g['bands']+[gen.core_ring()]
        cls=[centerline(b, 1.3 if d=='lens' else None) for b in bands]
        # verify the exact geometry the browser builds (full width = worst case)
        polys=[strip(p,W) for p in cls]
        ok=all(P.is_valid for P in polys)
        far=box(-1.6,-500,1.6,500)
        gaps=[polys[i].difference(far).distance(polys[i+1].difference(far)) for i in range(len(polys)-1)]
        rmax=max(np.hypot(*np.asarray(P.exterior.coords).T).max() for P in polys)
        print(d,s,'valid',ok,'min gap',round(min(gaps),3),'rmax',round(rmax,2),'R',round(g['R'],2),'pts',sum(len(p) for p in cls))
        enc=lambda a: base64.b64encode(np.round(a*100).astype('<i2').tobytes()).decode()
        hang=[P for P,z in gen.ORIG[s]['tabs'] if P.bounds[1]>20][0]
        tabs=shapely.unary_union([affinity.translate(hang,0,g['bands'][0].bounds[3]-g['R']),
                                  [P for P,z in gen.ORIG[s]['tabs'] if P.bounds[1]<20][0]])
        tabs=[shapely.segmentize(t,0.5) if False else t for t in getattr(tabs,'geoms',[tabs])]
        top=g['bands'][0].bounds[3]; bot=g['bands'][0].bounds[1]
        out[f'{d}_{s}']=dict(R=round(g['R'],3), bands=[enc(p) for p in cls],
            spine=[[-1.34,gen.CORE[0]-0.19,1.34,round(top-0.72,3)],[-1.34,round(bot+0.43,3),1.34,-gen.CORE[0]-0.22]],
            tabs=[dict(ext=np.round(np.asarray(t.exterior.coords)[:-1],3).tolist(),holes=[np.round(np.asarray(h.coords)[:-1],3).tolist() for h in t.interiors]) for t in tabs])
import trimesh
for k,v in out.items():
    ms=[]
    for t in v['tabs']:
        P=Polygon(t['ext'],t['holes']).buffer(0).simplify(0.01)
        ms.append(trimesh.creation.extrude_polygon(P,gen.TAB_H))
    for b in v['spine']:
        ms.append(trimesh.creation.box(bounds=[[b[0],b[1],0],[b[2],b[3],gen.SPINE_H]]))
    assert all(x.is_watertight for x in ms), k
    m=trimesh.util.concatenate(ms)
    v['fixed']=base64.b64encode(np.asarray(m.triangles,'<f4').tobytes()).decode()
js=json.dumps(out,separators=(',',':'))
import os; os.makedirs('web',exist_ok=True)
open('web/designs.json','w').write(js); print('bytes',len(js))
