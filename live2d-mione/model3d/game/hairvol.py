# 從半身體積分出頭髮：封閉的空腔（軀幹、袖子、頭）往外長一層就是衣服與皮膚
import numpy as np, json
from PIL import Image
from scipy.ndimage import label, binary_dilation, binary_closing, generate_binary_structure, gaussian_filter, distance_transform_edt
v=np.load('out/bust.glb.npy').astype('float32'); s=v>0; N=s.shape[0]-1
hi=np.load('rig/bust_hi.npz'); V=hi['v']; print(V.min(0),V.max(0))
# 體素索引 → 公分（由已算好的網格範圍反推線性關係）
i=np.where(s); lo=np.array([a.min() for a in i]); up=np.array([a.max() for a in i]); k=(V.max(0)-V.min(0))/(up-lo+1); org=V.min(0)-(lo-.5)*k; org[0]-=.9; print('每格公分',k)
air=np.pad(~s,1,constant_values=True); air[:,0,:]=air[:,1,:]
L,n=label(air); L=L[1:-1,1:-1,1:-1]; c=np.bincount(L.ravel()); o=np.argsort(-c)[:9]; 
for j in o:
    if j==0: continue
    q=np.where(L==j); print(j,c[j],'x',[round(float(q[0].min()*k[0]+org[0]),1),round(float(q[0].max()*k[0]+org[0]),1)],'y',[round(float(q[1].min()*k[1]+org[1]),1),round(float(q[1].max()*k[1]+org[1]),1)],'z',[round(float(q[2].min()*k[2]+org[2]),1),round(float(q[2].max()*k[2]+org[2]),1)])
np.savez('rig/bustvox.npz',k=k,org=org,L=L.astype('int16'))
