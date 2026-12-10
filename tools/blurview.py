import pickle, sys, numpy as np, cv2, matplotlib; matplotlib.use('Agg'); import matplotlib.pyplot as plt
from foldview import folded
from render import patch
import image_ornament as io
names=sys.argv[2:]
fig,axs=plt.subplots(len(names),5,figsize=(27.5,5.5*len(names)),facecolor='k'); axs=np.atleast_2d(axs)
for r,n in enumerate(names):
    g=pickle.load(open(n+'.pkl','rb'))
    def rast(polys,res=0.3,R=105):
        N=int(2*R/res); cv=np.zeros((N,N),np.uint8)
        for P in polys:
            for p in getattr(P,'geoms',[P]):
                if p.is_empty or p.geom_type!='Polygon': continue
                m=np.zeros_like(cv)
                tf=lambda c:((np.asarray(c)*[1,-1]+R)/res*4).astype(np.int32)
                cv2.fillPoly(m,[tf(p.exterior.coords)],1,shift=2)
                for h in p.interiors: cv2.fillPoly(m,[tf(h.coords)],0,shift=2)
                cv|=m
        return cv
    pic=io.Picture(g['image'],g['R'],fit=g['fit'],threshold=g['threshold'])
    gx=np.linspace(-105,105,500); X,Y=np.meshgrid(gx,-gx)
    axs[r,4].imshow(pic(X,Y)*(np.hypot(X,Y)<g['R']),cmap='gray'); axs[r,4].axis('off'); axs[r,4].set_title('target picture',color='w',fontsize=13)
    flat=rast([g['rings']]); fo=rast(folded(g)); off=rast(folded(g,45))
    for c,(im,t) in enumerate([(flat,'flat print'),(fo,'folded, sharp'),(cv2.GaussianBlur(fo.astype(np.float32),(0,0),12),'folded, seen from a distance'),(cv2.GaussianBlur(off.astype(np.float32),(0,0),12),'turned 45°, from a distance')]):
        axs[r,c].imshow(im,cmap='gray'); axs[r,c].axis('off'); axs[r,c].set_title(f'{n.split("/")[-1]}: {t}',color='w',fontsize=13)
plt.tight_layout(); fig.savefig(sys.argv[1],dpi=55,facecolor='k')
