# 上色（高模頂點）與切除手、脖子
import sys,os;HERE=os.path.dirname(os.path.abspath(__file__));sys.path[:0]=[HERE,os.path.join(HERE,'..')];SC=os.path.join(HERE,'..','sculpt')+'/'
import sys,time,numpy as np;S=sys.argv[1];import tools as O
from PIL import Image,ImageFilter;from scipy.spatial import cKDTree;from scipy.ndimage import map_coordinates,gaussian_filter
import scipy.sparse as sp
ss=O.sstep;d=np.load(S+'/body_close.npz');v,f=d['v'].astype(float),d['f'].astype(int);C=O.C
c=v[f].mean(1);fn=np.cross(v[f[:,1]]-v[f[:,0]],v[f[:,2]]-v[f[:,0]])
if fn[c[:,2]>7][:,2].mean()<0:f=f[:,::-1];fn=-fn
A=O.adjacency(len(v),f);D=sp.diags(1/np.maximum(np.asarray(A.sum(1)).ravel(),1))@A;ao=d['ao'].astype(float)
for _ in range(16):ao=D@ao
f=f[(ao>.02)[f].all(1)]
t=(np.abs(v[:,0])-13)*np.cos(O.ARM)-(v[:,1]-120)*np.sin(O.ARM);r0=np.hypot(v[:,0],v[:,2]+1)
hand=(t>34.6)&(np.abs(v[:,0])>30)&(v[:,1]>70);nape=(v[:,1]>np.where(r0<5,134.4,135.6))&(r0<7.6);sole=(v[:,1]<12)&(np.abs(v[:,0])<1.0)
split=(v[f][:,:,1].max(1)<45)&(np.ptp(np.sign(v[f][:,:,0]),axis=1)>0)
f=O.drop_islets(f[~(hand|sole|nape)[f].any(1)&~split],len(v),2000);f,v=O.compact(f,v);v=O.smooth_border(v,f,10)
# 兩隻靴子原本黏在一起，切開後內側留下洞：一圈一圈往中心補滿
e=np.concatenate([f[:,[0,1]],f[:,[1,2]],f[:,[2,0]]]);key=e[:,0].astype(np.int64)*len(v)+e[:,1];rv=e[:,1].astype(np.int64)*len(v)+e[:,0];nx=dict(e[~np.isin(key,rv)].tolist());add=[];addf=[];base=len(v);nh=0
while nx:
    s,q=nx.popitem();lp=[s]
    while q!=s and q in nx:lp.append(q);q=nx.pop(q)
    p=v[lp]
    if len(lp)<12 or p[:,1].max()>14 or q!=s:continue
    nh+=1;K_=16;c_=p.mean(0);pr=np.array(lp)
    for k in range(1,K_+1):
        cur=base+np.arange(len(lp));add.append(p+(c_-p)*(k/K_)*.999);base+=len(lp);a_,b_,c2,d_=pr,np.roll(pr,-1),cur,np.roll(cur,-1)
        addf+=[np.stack([b_,a_,c2],1),np.stack([b_,c2,d_],1)];pr=cur
print('補洞',nh)
if nh:v=np.concatenate([v,*add]);f=np.concatenate([f,*addf])
n=O.normals(v,f);N=len(v);A=O.adjacency(N,f);D=sp.diags(1/np.maximum(np.asarray(A.sum(1)).ravel(),1))@A
for _ in range(3):n=D@n
n/=np.maximum(np.linalg.norm(n,axis=1,keepdims=True),1e-9)
def sm(x,k):
    x=x.astype(float)
    for _ in range(k):x=D@x
    return x
y=v[:,1];ax=np.abs(v[:,0]);zf,zb=O.depth(v,1,.6),O.depth(v,-1,.6)
outw=v[:,0]*n[:,0]+v[:,2]*n[:,2]>0
im=Image.open(SC+'mione_body.png').convert('RGB')
im=np.array(im.filter(ImageFilter.UnsharpMask(2.2,90,2))).astype(float)
px,py=(v[:,0]+.9)/C+432,1114-y/C
neck=ss(126,128,y)*(1-ss(6,7.5,np.hypot(v[:,0],v[:,2]+2)));px=px-(px-432)*.45*neck
BB=O.BB
def tile(k):return np.stack([map_coordinates(im[...,q],[(py-BB[1])/BB[3]*1380-.5,np.clip((px-BB[0])/BB[2],.002,.998)*960+k*960-.5],order=1,mode='nearest') for q in range(3)],1)
F,K,U=tile(0),tile(1),tile(2)
cx=np.interp(y,[0,15,30,50,90],[5,6.3,7.4,7.2,7.]);leg=((y<54)|((y<84)&(np.hypot(ax-cx,v[:,2]+.3)<np.interp(y,[54,84],[6.4,7.4]))))&(ax<16)
lapel=(ax<13.5)&(v[:,2]>3.5)&(y>88)&(y<131)
nz=n[:,2]
wf=ss(.12,.55,nz);wb=ss(.12,.55,-nz)
vis_f=v[:,2]>zf-np.where(y<74,1.,2.2);vis_b=v[:,2]<zb+np.where(y<74,1.,2.2)
# 裙子被外套蓋住的部分、內側
low=(y>50)&(y<98)&(ax<23);ang,rad=np.arctan2(v[:,0],v[:,2]),np.hypot(v[:,0],v[:,2])
i,j=np.clip(y-48,0,51).astype(int),((ang+np.pi)/(2*np.pi)*60).astype(int)%60;far=np.zeros((52,60));np.maximum.at(far,(i[low],j[low]),rad[low]);under=sm(low&(rad<far[i,j]-1.0),6)>.5
hid=sm(np.where(nz>0,~vis_f,~vis_b)&outw&(ax<np.where(y<74,17,10.5))&(y>54)&(y<124),12)>.5
col=np.zeros((N,3));con=np.zeros(N)
def put(m,c_,w):
    col[m]=c_[m];con[m]=w[m] if hasattr(w,'__len__') else w
a=nz>0;put(a,F,wf*vis_f);put(~a,K,wb*vis_b)
put(lapel&(nz>-.1),F,np.maximum(wf,.55)*vis_f)
put(low&outw&under&(nz>0),U,wf);put(hid&(nz>0),U,wf)
ring=np.hypot(v[:,0],v[:,2]+2);put((y>126)&(ring<7.2),F,.8)
coat=np.array([44,58,92.]);tights=np.median(K[(y>30)&(y<48)&(nz<-.8)],0);skirt=np.median(U[(y>62)&(y<70)&(nz>.6)&(ax<6)],0)*.72;mm=(F[:,0]>170)&(F[:,0]-F[:,2]>75)&(F[:,1]>F[:,2]+30)&(F[:,0]-F[:,1]>25)&(y>108)&(y<130)&(nz>.3);must=np.median(F[mm],0);print('內裡',must,mm.sum())
cream=np.array([226,216,212.])
print('褲襪',tights,'裙',skirt)
inside=~outw&(y>52)
put(inside&(y>70)&(y<122)&(v[:,2]<3.5)&(ax<24),np.tile(coat*.8,(N,1)),1.)
put(inside&(y<=70)&~leg,np.tile(skirt,(N,1)),1.);put(leg&(y>52),np.tile(tights*.8,(N,1)),1.)
hood=(y>121)&(ring>7.2)&(ax<12.5)&(y<134)&(~outw|((n[:,1]>.4)&(v[:,2]<2)))&~(wf*vis_f>.5);put(hood,np.tile(must,(N,1)),1.)
# 靴子的側面用四視圖的側視圖
tr=np.array(Image.open(SC+'mione_turnaround.jpg').convert('RGB').filter(ImageFilter.UnsharpMask(1.2,80,1))).astype(float)
b=y<20;print('靴子 z',v[b,2].min(),v[b,2].max(),'x',ax[b].min(),ax[b].max())
z0,z1=v[y<4,2].min(),v[y<4,2].max()
sx=778+(z1-v[:,2])/(z1-z0)*(866-778);sy=721-y*(721-641)/20.0
side=np.stack([map_coordinates(tr[...,q],[sy,sx],order=1,mode='nearest') for q in range(3)],1)
outer=n[:,0]*np.sign(v[:,0]);inner=-outer
wsid=ss(.35,.75,np.abs(n[:,0]))*(y<19.6)*(side.min(1)<246)
m=(y<19.6)&(wsid>con);k=wsid/(wsid+con+1e-6);bl=(y<19.6)[:,None]*k[:,None];col=col*(1-bl)+side*bl;con=np.maximum(con,wsid)
# 信心不足的地方（側面、貼圖拉長）用附近的顏色補
ok=con>.5;tree=cKDTree(v[ok]*[1,2.2,1]);bad=np.where(~ok)[0];dd,ii=tree.query(v[bad]*[1,2.2,1],k=12,workers=8)
ww=1/(dd+.15)**2;fill=(col[ok][ii]*ww[...,None]).sum(1)/ww.sum(1)[:,None];k=np.clip(con[bad]/.5,0,1)[:,None];col[bad]=col[bad]*k+fill*(1-k)
skn=np.clip(con/.6,0,1)
hem=~under&outw&(y>68.9)&(y<75.8)&(con<.75)&(ax>8);kk=(ss(68.9,69.4,y)*(1-ss(75.3,75.8,y))*hem*(1-ss(.45,.75,con)))[:,None];col=col*(1-kk)+cream*kk
ab=~under&outw&(y>75.8)&(y<82)&(con<.6)&(ax>12);kk=(ab*(1-ss(.3,.6,con)))[:,None];col=col*(1-kk)+coat*kk
tg=leg&(y>20.2)&(y<30);kk=(ss(4,14,col[:,2]-col[:,0])*tg)[:,None];col=col*(1-kk)+tights*kk
arm=((ax>14.5)&(y>84)&(y<122))|((ax>12.8)&(y>108)&(y<128));dv=np.abs(col-coat).max(1);kk=(sm(ss(26,48,dv)*arm,6)*arm)[:,None];kk=np.clip(kk*1.6,0,1);col=col*(1-kk)+coat*kk
sc=np.stack([sm(col[:,q],5) for q in range(3)],1);g=ss(.55,.2,con)[:,None] if False else (1-np.clip(con/.6,0,1))[:,None];col=col*(1-g)+sc*g
# 比例：小腿和靴子縮細、靴筒降低，裙襬與外套下襬往上移，腿看起來才修長
at=lambda x,k,q:np.interp(x,k,q);sgn=np.sign(v[:,0]);w=v.copy();ky=[0,10,18,26,34,42,54,84]
cx_,cz_=at(y,ky,[6,6.1,6.3,7.1,7.5,7.1,6.8,7]),at(y,ky,[-1,-1,-1,-1.2,-1.9,-.9,.6,.6]);sc_=at(y,ky,[.88,.86,.80,.74,.71,.74,.80,.90])
w[leg,0]=(sgn*(cx_+(ax-cx_)*sc_))[leg];w[leg,2]=(cz_+(v[:,2]-cz_)*sc_)[leg];w[leg,1]=at(y,[0,3,12,22,54,84],[0,2.7,9.4,16.2,54,84])[leg]
k=~leg&(y<96)&(ax<27);w[k,1]=at(y,[54,69,76,96],[61,74,80,96])[k]
dv=np.stack([sm((w-v)[:,q],24) for q in range(3)],1);v=v+dv;v[:,1]-=v[:,1].min();n=O.normals(v,f)
np.savez(S+'/cloth_hi.npz',v=v,f=f,n=n,col=np.clip(col,0,255),leg=leg)
print('高模',len(v),len(f))
