# 體積 → 公分座標的高面數網格：prep.py body|head
import sys, json, numpy as np
from PIL import Image
from skimage.measure import marching_cubes, label
from scipy.ndimage import binary_closing, binary_fill_holes, gaussian_filter, generate_binary_structure, iterate_structure
n=sys.argv[1]; v=np.load(f'out/{n}.glb.npy').astype('float32'); N=v.shape[0]-1
if n=='body':
    st=iterate_structure(generate_binary_structure(3,1),5); s=v>0; xs=np.where(s.any((1,2)))[0]; w=np.abs(np.arange(N+1)-N/2)/(N/2); lim=w.max()
    X=(xs[-1]-xs[0])/2
    for sl in (slice(xs[0]+int(X*.17),xs[0]+int(X*.60)), slice(xs[-1]-int(X*.60),xs[-1]-int(X*.17))):
        sub=np.pad(s[sl],8); c=binary_fill_holes(binary_closing(sub,st)); c=c[8:-8,8:-8,8:-8]; add=c&~s[sl]; print('補袖子',add.sum())
        f=v[sl].copy(); f[add]=1; f2=gaussian_filter(f,1.0); near=gaussian_filter(add.astype('float32'),2)>.02; f[near]=f2[near]; v[sl]=f
B=1.01; V,F,_,_=marching_cubes(v,0.0); F=F[:,::-1]; V=V/N*2*B-B
# 丟掉小碎塊
import scipy.sparse as sp; from scipy.sparse.csgraph import connected_components
g=sp.coo_matrix((np.ones(len(F)*3),(F.ravel(),np.roll(F,1,1).ravel())),shape=(len(V),)*2); k,l=connected_components(g,False); c=np.bincount(l); keep=c[l]>(1500 if n=='head' else 3000); print('塊',k,sorted(c)[-6:])
F=F[keep[F].all(1)]; u,i=np.unique(F,return_inverse=True); V,F=V[u],i.reshape(-1,3)
a=np.array(Image.open(f'in/{n}2_rgba.png'))[...,3]>128; ys,xs=np.where(a); J=json.load(open(f'in/{n}.json'))
lo,hi=V.min(0),V.max(0); sx,sy=(xs.max()-xs.min())/(hi[0]-lo[0]),(ys.max()-ys.min())/(hi[1]-lo[1]); print('比例',sx,sy)
px=xs.min()+(V[:,0]-lo[0])*sx; py=ys.min()+(hi[1]-V[:,1])*sy
C=0.1567; cx,cy=px*J['scale']+J['ox'],py*J['scale']+J['oy']
P=np.stack([(cx-432)*C,(1114-cy)*C,V[:,2]*(sx+sy)/2*J['scale']*C],1); print('公分範圍',P.min(0).round(1),P.max(0).round(1))
np.savez(f'rig/{n}_hi.npz',v=P.astype('float32'),f=F.astype('int32'),px=np.stack([px,py],1).astype('float32'))
