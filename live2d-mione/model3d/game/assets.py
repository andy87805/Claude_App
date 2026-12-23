# 整理成遊戲建模用的素材：減面後的雕刻＋貼圖來源
import sys; sys.path[:0]=['work','/home/user/Claude_App/volley/blender']
import numpy as np, json, os
from PIL import Image
from scipy.ndimage import distance_transform_edt as edt, gaussian_filter, map_coordinates, binary_erosion, binary_dilation
import bpy; bpy.ops.wm.read_factory_settings(use_empty=True)
from sdf import decimate
from scipy.spatial import cKDTree
OUT='/home/user/Claude_App/volley/blender/sculpt/'; os.makedirs(OUT,exist_ok=True)
C=.1567
def taubin(v,f,n=6):
    import scipy.sparse as sp
    e=np.concatenate([f[:,[0,1]],f[:,[1,2]],f[:,[2,0]]]); A=sp.coo_matrix((np.ones(len(e)),(e[:,0],e[:,1])),shape=(len(v),)*2).tocsr(); A=((A+A.T)>0).astype(float); D=sp.diags(1/np.maximum(np.asarray(A.sum(1)).ravel(),1)); L=D@A
    for _ in range(n):
        v=v+.5*(L@v-v); v=v-.53*(L@v-v)
    return v
# 身體
d=np.load('rig/body_hi.npz'); v,f=d['v'].astype(float),d['f']; v[:,0]-=.9; v[:,2]-=1.0
vol=np.load('out/body.glb.npy')>0; occ=gaussian_filter(vol.astype('float32'),3.5); hi=np.load('rig/body_hi.npz')['v']; w=np.where(vol); lo=[a.min() for a in w]; up=[a.max() for a in w]
idx=np.stack([(hi[:,t]-hi[:,t].min())/(hi[:,t].max()-hi[:,t].min())*(up[t]-lo[t]+1)+lo[t]-.5 for t in range(3)]); ao=map_coordinates(occ,idx,order=1)
v=taubin(v,f); rv,rf=decimate(v,f,110000); a=ao[cKDTree(v).query(rv)[1]]
np.savez_compressed(OUT+'mione_body.npz',v=rv.astype('float32'),f=rf.astype('int32'),ao=a.astype('float16')); print('身體',len(rf))
# 正面頭髮
d=np.load('rig/final/hair_raw.npz'); v,xy,f=d['v'].astype(float),d['xy'],d['f']; full=np.c_[v,xy]; v=taubin(v,f,5)
cut=~((full[f][:,:,2]<-3.0).all(1)&(full[f][:,:,1]>135).all(1)&(np.abs(full[f][:,:,0])<11.5).all(1)); f=f[cut]; u,i=np.unique(f,return_inverse=True); v,xy,ao,f=v[u],xy[u],d['ao'][u],i.reshape(-1,3)
rv,rf=decimate(v,f,100000); q=cKDTree(v).query(rv)[1]
np.savez_compressed(OUT+'mione_hair.npz',v=rv.astype('float32'),xy=xy[q].astype('float32'),f=rf.astype('int32'),ao=ao[q].astype('float16'),env=np.load('rig/final/env.npy').astype('float32')); print('頭髮',len(rf))
# ── 貼圖來源 ──
S=2; R='/home/user/mione/live2d-mione/character/mione/'; P={p['id']:p for p in json.load(open(R+'rig.json'))['parts']}
def layer(i,box,size):  # 畫布座標 box=(x,y,寬,高) → size 像素
    p=P[i]; b=p['bounds']; im=Image.open(R+p['src'].replace('./','')).convert('RGBA'); sx=im.width/b['w']; sy=im.height/b['h']; W,H=size
    if box[2]/W*sx>1: k=W/box[2]; im=im.resize((max(1,round(b['w']*k)),max(1,round(b['h']*k))),Image.LANCZOS); sx,sy=im.width/b['w'],im.height/b['h']
    return im.transform(size,Image.AFFINE,(box[2]/W*sx,0,(box[0]-b['x'])*sx,0,box[3]/H*sy,(box[1]-b['y'])*sy),Image.BICUBIC)
def stack(ids,box,size):
    o=Image.new('RGBA',size)
    for i in sorted(ids,key=lambda i:P[i]['zIndex']): o.alpha_composite(layer(i,box,size))
    return np.array(o).astype(float)
def extend(rgb,m):  # 遮罩外用最近的顏色補滿，邊緣再抹平
    ix=edt(~m,return_distances=False,return_indices=True); o=rgb[ix[0],ix[1]]; b=np.stack([gaussian_filter(o[...,c],2.5) for c in range(3)],-1); return np.where(m[...,None],rgb,b)
def from_input(name,js,box,size):
    J=json.load(open(js)); im=Image.open(name).convert('RGBA'); W,H=size; return np.array(im.transform(size,Image.AFFINE,(box[2]/W/J['scale'],0,(box[0]-J['ox'])/J['scale'],0,box[3]/H/J['scale'],(box[1]-J['oy'])/J['scale']),Image.BICUBIC)).astype(float)
BB=(112,205,640,920); BS=(960,1380)
er=lambda m,n: binary_erosion(m,iterations=n)
def tone(o,k): return o
navy=np.array([60,70,98.])
fr=from_input('in/body2_front.png','in/body.json',BB,BS); bk=from_input('in/body2_back.png','in/body.json',BB,BS)
for o in (fr,bk):  # 補色的深藍統一成原圖外套的顏色
    c=o[...,:3]; m=(np.abs(c/np.maximum(c.sum(-1,keepdims=True),1)-np.array([58,70,110])/238).sum(-1)<.045)&(c.sum(-1)>90)&(c.sum(-1)<300); o[...,:3]=np.where(m[...,None],c*(navy/np.array([58,70,110.])),c); print('深藍',m.mean())
un=stack(['skirt_pleated','body_inner','collar_bow','ribbon_neck'],BB,BS)
imgs=[extend(o[...,:3],er(o[...,3]>235,k)) for o,k in ((fr,8),(bk,8),(un,5))]
Image.fromarray(np.hstack(imgs).clip(0,255).astype('uint8')).save(OUT+'mione_body.png')
HB=(214,64,436,436); HS=(1100,1100)
ph=from_input('in/bust2_rgba.png','in/bust.json',HB,HS)
order=sorted(P,key=lambda i:P[i]['zIndex']); vis=np.zeros(HS[::-1],bool); skin=np.zeros(HS[::-1],bool)
for i in order:
    if i.startswith(('eye_L_closed','eye_R_closed','eye_L_starry','eye_R_starry','mouth_')) or i=='blush': continue
    m=np.array(layer(i,HB,HS))[...,3]>128; h=i.startswith('hair_') or i in('back_hair','hairpin'); sk=i in('face_base','ear_L','ear_R') or i.startswith(('eye','brow','nose')); vis[m]=h; skin[m]=sk
KY=[(163.5,(240,156,126)),(158,(246,176,138)),(153,(243,168,134)),(148,(233,150,128)),(142,(228,143,128)),(134,(228,143,131)),(127,(222,140,134)),(121,(204,138,144)),(115,(190,146,166)),(109,(170,150,184)),(103,(170,166,204)),(97.5,(176,178,214))]
hy=(1114-(HB[1]+np.arange(HS[1])/HS[1]*HB[3]))*C; grad=np.stack([np.interp(hy,[k[0] for k in KY][::-1],[k[1][c] for k in KY][::-1]) for c in range(3)],1)[:,None]*np.ones((1,HS[0],1))
def fill(rgb,m):  # 遮罩外：邊緣附近延伸原色，再遠就用該高度的髮色，不會出現臉或背景的顏色
    d=edt(~m); e=extend(rgb,m); w=np.clip((d-2)/9,0,1)[...,None]; return e*(1-w)+grad*w
cl=stack(['hair_side_L','hair_side_R','hair_bangs'],HB,HS); mb=er(cl[...,3]>235,7); A2=fill(cl[...,:3],mb); A1=fill(cl[...,:3],er(cl[...,3]>200,1)); A1[174:192,680:700]=A1[174:192,705:725]; A1=np.maximum(A1,grad*np.array([.80,.64,.66])); A2=np.maximum(A2,grad*np.array([.84,.70,.72]))  # 線條太黑的地方淡一點
Image.fromarray(np.hstack([A1,A2]).clip(0,255).astype('uint8')).save(OUT+'mione_hair.png'); Image.fromarray((skin*255).astype('uint8')).save(OUT+'mione_skin.png')
bg=np.array(stack(['hair_bangs','hair_side_L','hair_side_R'],HB,HS))[...,3]>128; Image.fromarray((bg*255).astype('uint8')).save(OUT+'mione_bangs.png')
j=np.array(Image.open('/home/user/mione/live2d-mione/art/source.jpg').convert('RGB'))
s=Image.new('RGB',(1900,620)); s.paste(Image.open(OUT+'mione_body.png').resize((1240,594)),(0,0)); s.paste(Image.open(OUT+'mione_hair.png').resize((660,330)),(1240,0)); s.paste(Image.open(OUT+'mione_skin.png').resize((280,280)),(1240,335)); s.save('out/tex.png')
