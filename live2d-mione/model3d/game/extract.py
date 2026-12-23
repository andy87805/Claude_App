# 產出組裝用的素材（公分、雕刻時的姿勢）：body.npz、hair.npz（正面細節）、env.npy（後髮外形，極座標半徑）
import sys; sys.path[:0]=['work','/home/user/Claude_App/volley/blender']
import numpy as np, json
src=open('work/hair.py').read().split("# 後髮：")[0]; exec(src)
from sdf import decimate
import bpy, scipy.sparse as sp; from scipy.sparse.csgraph import connected_components
import bpy; bpy.ops.wm.read_factory_settings(use_empty=True)
def clean(V,F,n):
    g=sp.coo_matrix((np.ones(len(F)*3),(F.ravel(),np.roll(F,1,1).ravel())),shape=(len(V),)*2); q,l=connected_components(g,False); c=np.bincount(l); F=F[(c>n)[l][F].all(1)]; u,i=np.unique(F,return_inverse=True); return V[u],i.reshape(-1,3)
def warp(P):  # 頭髮往後移對齊脖子；下半部收近背部，前面兩束推到外套前面
    P=P.copy(); y=P[:,1]; z=P[:,2]-5; fac=np.interp(y,[100,112,125,136,146],[.72,.76,.86,.97,1]); z=np.where(z<0,z*fac,z)
    push=np.interp(y,[112,120,130,139],[4.6,4.2,2.6,0]); w=np.clip((z-3)/4,0,1)*np.clip((15.5-np.abs(P[:,0]))/3,0,1); P[:,2]=z+push*w; return P
# 正面細節：從前面看得到的 3.4 公分厚度＋整個前半頭；不含外套
hairxy=mask(['hair_bangs','hair_side_L','hair_side_R','back_hair','hairpin'],3)
front=s&(Z>frontz[...,None]-3.4)&hairxy[...,None]
keep=(s&top&(Z>1.5))|(front&~top&(e>1)&(np.abs(X)>12.5-np.clip((yy[None,:,None]-128)*.8,0,6))&(Z<14))|lock
def close(m,r):
    k=int(r)+3; p=np.pad(m,k); q=edt(~p)<=r; return (edt(q)>r)[k:-k,k:-k,k:-k]
c=close(keep,3.6).astype('float32'); wy=np.clip((yy[None,:,None]-138)/7,0,1); f=(gaussian_filter(c,1.0)*wy+gaussian_filter(c,1.9)*(1-wy)-np.where(wy<1,.40+.08*wy,.48)).astype('float32')
V,F,_,_=marching_cubes(f,0.0); V,F=clean(V,F[:,::-1],1500); P=np.stack([np.interp(V[:,t],np.arange(s.shape[t]),ax[t]) for t in range(3)],1)
occ=gaussian_filter(s.astype('float32'),3.5); ao=map_coordinates(occ,V.T,order=1)
print('正面頭髮',len(F)); np.savez('rig/final/hair_raw.npz',v=warp(P).astype('float32'),xy=P[:,:2].astype('float32'),f=F.astype('int32'),ao=ao.astype('float32'))
# 後髮外形
d=np.load('rig/hair_hi.npz'); Q=warp(d['v']); th=np.arctan2(Q[:,0],-(Q[:,2]-1.0)); r=np.hypot(Q[:,0],Q[:,2]-1.0)
TH=np.linspace(-2.3,2.3,93); YS=np.arange(98,164.1,1.0); R=np.zeros((len(YS),len(TH))); i=np.rint(Q[:,1]-98).astype(int); j=np.rint((th+2.3)/(TH[1]-TH[0])).astype(int); ok=(i>=0)&(i<len(YS))&(j>=0)&(j<len(TH)); np.maximum.at(R,(i[ok],j[ok]),r[ok])
from scipy.ndimage import grey_closing, median_filter
R=gaussian_filter(median_filter(grey_closing(R,(5,7)),(5,5)),(2.0,1.6)); np.save('rig/final/env.npy',R)
for y in (102,110,120,130,140,150,158,162): print(y,R[y-98][[6,20,33,46,59,72,86]].round(1))
