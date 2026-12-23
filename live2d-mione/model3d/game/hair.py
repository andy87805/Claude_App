import sys; sys.path.insert(0,'work')
import numpy as np, json
from PIL import Image
from skimage.measure import marching_cubes
from scipy.ndimage import distance_transform_edt as edt, gaussian_filter, map_coordinates, binary_dilation, label
v=np.load('out/bust.glb.npy').astype('float32'); s=v>0; d=np.load('rig/bustvox.npz'); k,org=d['k'],d['org'].copy(); org[0]+=.9
ax=[np.arange(s.shape[a])*k[a]+org[a] for a in range(3)]; X,Y,Z=np.meshgrid(*ax,indexing='ij',sparse=True)
C=.1567
def mask(ids,grow=0):  # 圖層的 alpha，投影到 (x,y)
    R='/home/user/mione/live2d-mione/character/mione/'; rig={p['id']:p for p in json.load(open(R+'rig.json'))['parts']}; m=np.zeros(s.shape[:2],bool)
    for i in ids:
        p=rig[i]; b=p['bounds']; a=np.array(Image.open(R+p['src'].replace('./','')).convert('RGBA'))[...,3]; cx=X[:,:,0]/C+432; cy=1114-Y[:,:,0]/C
        m|=map_coordinates(a.astype(float),[(cy-b['y'])/b['h']*a.shape[0]*np.ones_like(cx),(cx-b['x'])/b['w']*a.shape[1]*np.ones_like(cy)],order=1,cval=0)>100
    return binary_dilation(m,iterations=grow) if grow else m
side=mask(['hair_side_L','hair_side_R'],2)
yy=Y[0,:,0]; I=lambda a,b:np.interp(yy,a,b)[None,:,None]
a=I([98,104,112,120,128,132,136],[24,23.4,21.4,19.2,17,12,5.6]); b=I([98,104,112,120,128,134],[15,13.8,12.2,8.6,6.6,5.6]); e=((X+.3)/a)**2+((Z-6)/np.where(Z<6,b,9.))**2
top=yy[None,:,None]>134.5
back=s&(e>1)&(Z<9)&~top
frontz=np.where(s,Z,-99).max(2)
lock=s&~top&side[...,None]&(Z>frontz[...,None]-3.2)&(Y>114.5)&(Z>9.)
head=s&top
# 後髮：補縫（半徑 1.3 公分）再抹平；頭頂與兩側補小縫；瀏海只補針孔
def close(m,r):
    p=np.pad(m,int(r)+3); q=edt(~p)<=r; return (edt(q)>r)[tuple([slice(int(r)+3,-int(r)-3)]*3)]
hb=close(back|(head&(Z<9)),5.2)
hb&=~((e<1)&~top)
hf=close(head,2.2)&(Z>=6)
allv=hb|hf|lock|head
f=allv.astype('float32'); soft,fine=gaussian_filter(f,1.6),gaussian_filter(f,.7); w=1/(1+np.exp((Z-7)/.8)); w=np.where(lock,0,w)
f=soft*w+fine*(1-w)
V,F,n,_=marching_cubes(f,.5); F=F[:,::-1]; n=-n
import scipy.sparse as sp; from scipy.sparse.csgraph import connected_components
g=sp.coo_matrix((np.ones(len(F)*3),(F.ravel(),np.roll(F,1,1).ravel())),shape=(len(V),)*2); q,l=connected_components(g,False); c=np.bincount(l); print('塊',sorted(c)[-8:]); keep=(c>700)[l]
F=F[keep[F].all(1)]; u,i=np.unique(F,return_inverse=True); V,F=V[u],i.reshape(-1,3)
P=np.stack([np.interp(V[:,t],np.arange(s.shape[t]),ax[t]) for t in range(3)],1)
print(P.min(0),P.max(0),len(F)); 
fc=(np.abs(P[:,1]-146)<4)&(np.abs(P[:,0])<4); j=np.where(fc)[0][np.argmax(P[fc,2])]; print('鼻尖',P[j])
np.savez('rig/hair_hi.npz',v=P.astype('float32'),f=F.astype('int32'))
import bpy
