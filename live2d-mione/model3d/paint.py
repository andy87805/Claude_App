# 把原圖顏色投影到模型：正面看得到的取原圖，看不到的取最近的可見色，背後頭髮依高度取髮色漸層
import numpy as np, trimesh
from PIL import Image
from scipy.spatial import cKDTree
from scipy.ndimage import distance_transform_edt, map_coordinates, binary_erosion, minimum_filter
m=trimesh.load('out/bust.glb',force='mesh'); V=np.array(m.vertices); N=np.array(m.vertex_normals)
A=np.array(Image.open('in/bust2_rgba.png')).astype(float); al=A[...,3]>200; ys,xs=np.where(al)
x0,x1=V[:,0].min(),V[:,0].max(); y0,y1=V[:,1].min(),V[:,1].max()
px=xs.min()+(V[:,0]-x0)/(x1-x0)*(xs.max()-xs.min()); py=ys.min()+(y1-V[:,1])/(y1-y0)*(ys.max()-ys.min())
print('比例差',(xs.max()-xs.min())/(x1-x0),(ys.max()-ys.min())/(y1-y0))
ins=binary_erosion(al,iterations=4); idx=distance_transform_edt(~ins,return_distances=False,return_indices=True); R=A[...,:3][idx[0],idx[1]]
col=np.stack([map_coordinates(R[...,i],[py,px],order=1,mode='nearest') for i in range(3)],1)
g=2.6; gx,gy=(px/g).astype(int),(py/g).astype(int); Z=np.full((560,560),-9.); np.maximum.at(Z,(gy.clip(0,559),gx.clip(0,559)),V[:,2]); Z=-minimum_filter(-Z,3)
vis=(V[:,2]>Z[gy.clip(0,559),gx.clip(0,559)]-.035)&(N[:,2]>.12)
# 髮色漸層：取原圖外側頭髮每個高度的中位數
def hair(c): r,g_,b=c.T; return (r>150)&(r-g_>28)
h=vis&hair(col)&(np.abs(V[:,0])>.28)&(col[:,2]>95); bins=np.linspace(y0,y1,25); k=np.digitize(V[h,1],bins); P=[(bins[i-1],np.median(col[h][k==i],0)) for i in range(1,26) if (k==i).sum()>200]
gy_=np.array([p[0] for p in P]); gc=np.array([p[1] for p in P]); grad=np.stack([np.interp(V[:,1],gy_,gc[:,i]) for i in range(3)],1)
d,i=cKDTree(V[vis]).query(V[~vis],workers=4); hc=col[vis][i].copy(); hv=V[~vis]
# 頭髮區（頭部側後方、背後）：離正面越遠越改用髮色漸層，加上淡淡的髮絲明暗
ang=np.arctan2(hv[:,0],hv[:,2]+.1); strand=1+.05*np.sin(ang*46+3*np.sin(hv[:,1]*5))
G=grad[~vis]*strand[:,None]
like=np.abs(hc-grad[~vis]).sum(1)<190
zone=((hv[:,1]>.12)&(hv[:,2]<.12))|(hv[:,2]<-.12)|like
w=np.where(zone,np.clip((d-.012)/.05,0,1),0)[:,None]; hc=hc*(1-w)+G*w
C=col.copy(); C[~vis]=hc; q=C.clip(0,255)/255; C=np.where(q<=.04045,q/12.92,((q+.055)/1.055)**2.4)*255; print('正面可見',vis.mean().round(2))
m.visual=trimesh.visual.ColorVisuals(m,vertex_colors=np.c_[C.clip(0,255),np.full(len(C),255)].astype('uint8')); m.export('out/bust_color.glb')
