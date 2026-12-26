import sys,os;HERE=os.path.dirname(os.path.abspath(__file__));sys.path[:0]=[HERE,os.path.join(HERE,'..')];SC=os.path.join(HERE,'..','sculpt')+'/'
import sys,numpy as np;S=sys.argv[1];import tools as O
from PIL import Image,ImageFilter;from scipy.spatial import cKDTree;from scipy.ndimage import map_coordinates,gaussian_filter,binary_erosion,distance_transform_edt
import scipy.sparse as sp
ss=O.sstep;d=np.load(S+'/hair_cut.npz');v,f=d['v'],d['f'].astype(int);N=len(v)
w=v*[1,1,1];g=np.stack([v[:,0],v[:,2],-v[:,1]],1)*100          # 公分、Y 向上
n=O.normals(g,f);up=n[(g[:,1]>160)][:,1].mean();print('朝上',up)
if up<0:f=f[:,::-1];n=-n
A=O.adjacency(N,f);D=sp.diags(1/np.maximum(np.asarray(A.sum(1)).ravel(),1))@A
def sm(x,k):
    for _ in range(k):x=D@x
    return x
# 髮夾附近的凸塊壓平（之後放上真正的髮夾）
pin=np.array([9.0,150.6,8.6]);q=np.exp(-((g[:,0]-9.3)/2.6)**4-((g[:,1]-150.8)/4.6)**4)*(g[:,2]>0)
flat=sm(g.copy(),260);g=g*(1-q[:,None])+flat*q[:,None];n=O.normals(g,f)
for _ in range(2):n=D@n
n/=np.maximum(np.linalg.norm(n,axis=1,keepdims=True),1e-9)
P=SC
def art(p,er=3,sharp=70):
    a=Image.open(p).convert('RGBA');al=np.array(a.split()[-1])>200;al=binary_erosion(al,iterations=er);rgb=np.array(a.convert('RGB').filter(ImageFilter.UnsharpMask(3,sharp,2))).astype(float)
    i=distance_transform_edt(~al,return_distances=False,return_indices=True);return rgb[tuple(i)],al
def look(im,al,x,y):
    c=np.stack([map_coordinates(im[...,k],[y,x],order=1,mode='nearest') for k in range(3)],1);return c,map_coordinates(al.astype(float),[y,x],order=1,mode='constant')
F_,fa=art(P+'mione_bust.png',2)
full=np.array(Image.open(P+'mione_bust.png').split()[-1])>128;ys,xs=np.where(full);b=np.load(S+'/bust.npz')['v']
fx=xs.min()+(v[:,0]-b[:,0].min())/np.ptp(b[:,0])*(xs.max()-xs.min());fy=ys.min()+(b[:,2].max()-g[:,1]/100)/np.ptp(b[:,2])*(ys.max()-ys.min())
cf,af=look(F_,fa,fx,fy);cm,am=look(F_,fa,2*np.interp(0,[b[:,0].min(),b[:,0].max()],[xs.min(),xs.max()])-fx,fy)
def hsv(c):
    c=c/255;mx=c.max(1);mn=c.min(1);d=np.maximum(mx-mn,1e-6);r,g_,b_=c.T;h=np.where(mx==r,((g_-b_)/d)%6,np.where(mx==g_,(b_-r)/d+2,(r-g_)/d+4))*60;return h,d/np.maximum(mx,1e-6),mx
h,s,V=hsv(cf);bad=((h>45)&(h<250)&~((h>205)&(V>.6)))|((h>27)&(s>.5)&(V<.85))|((s<.22)&(V>.86)&(g[:,1]<151))|((h>200)&(h<240)&(V<.62))
hp=(np.abs(g[:,0]-10)<4.2)&(np.abs(g[:,1]-151.3)<5.2)&((g[:,0]>7.0))            # 立繪上的髮夾與光束
bad|=hp&((h>24)|(V<.72))
bad=sm(bad.astype(float),3)>.15
mr=sm(np.exp(-((g[:,0]-10)/4.6)**6-((g[:,1]-151.3)/5.6)**6)*(g[:,2]>-2),6)[:,None];cf=cf*(1-mr)+cm*mr;af=af*(1-mr[:,0])+am*mr[:,0];bad&=mr[:,0]<.5
zf,zb=O.depth(g,1,.35),O.depth(g,-1,.35)
wf=ss(.22,.62,n[:,2])*ss(-7,-2,g[:,2])*af*~bad*(g[:,2]>zf-1.0)
k=np.array(Image.open(P+'mione_tress_back.png').size);sc=1525/800;m=.000529;z1=1.617;vs=(z1-1.004)/((700-20)*sc*m)
Bk,ba=art(P+'mione_tress_back.png',14);bx=319.5*sc+(-v[:,0])/m;by=20*sc+(z1-g[:,1]/100)/(m*vs)
cb,ab=look(Bk,ba,bx,by);wb=ss(.10,.60,-n[:,2])*ab*(g[:,2]<zb+1.2)
# 側面：後髮的圖沿著頭的弧度延伸到兩鬢
phi=np.arctan2(np.abs(g[:,0]),-(g[:,2]+1.0));rr=np.hypot(g[:,0],g[:,2]+1.0)
rows=np.arange(ba.shape[0]);half=np.array([np.where(r)[0].max()-319.5*sc if r.any() else 40 for r in ba])*m*100;half=gaussian_filter(half,25);half=np.maximum(half,6)
Wd=np.interp(by,rows,half)*.93;u=np.abs(g[:,0])+rr*np.maximum(0,phi-np.radians(52))*.42;u=np.where(u>Wd,2*Wd-u,u);u=np.clip(u,0,Wd)
cl,al=look(Bk,ba,319.5*sc+u/100/m,by)
odd=lambda c:(lambda h,s,V:sm((((h>38)&(h<215))|(s<.10)|(V<.36)).astype(float),2)>.1)(*hsv(c));wb=wb*~odd(cb)
wl=np.maximum(ss(.25,.75,np.abs(n[:,0])),.5*(g[:,2]<1.5))*(g[:,2]<5.5)*ss(5.5,2.5,g[:,2])*(al>.5)
wb=wb*ss(np.radians(75),np.radians(50),phi)
W=np.stack([wf,wb,wl],1)**3;T=W.sum(1);col=(np.stack([cf,cb,cl],1)*W[...,None]).sum(1)/np.maximum(T,1e-6)[:,None];con=np.clip(np.maximum.reduce([wf,wb,wl]),0,1)
ok=con>.45;tr=cKDTree(g[ok]*[1,1.6,1]);bi=np.where(~ok)[0];dd,ii=tr.query(g[bi]*[1,1.6,1],k=16,workers=8);ww=1/(dd+.2)**2
fill=(col[ok][ii]*ww[...,None]).sum(1)/ww.sum(1)[:,None];k=np.clip(con[bi]/.45,0,1)[:,None];col[bi]=col[bi]*k+fill*(1-k)
s0=np.stack([sm(col[:,q].copy(),8) for q in range(3)],1);kk=(1-np.clip(con/.6,0,1))[:,None];col=col*(1-kk)+s0*kk
# 後髮下緣照立繪的髮尾裁出形狀
tip=ss(.12,.6,-n[:,2])*(np.abs(g[:,0])<19)*(g[:,1]<118)
full=np.array(Image.open(P+'mione_tress_back.png').split()[-1]).astype(float)/255;alpha=map_coordinates(gaussian_filter(full,1.5),[by,bx],order=1,mode='constant')
al_=1-tip*(1-alpha)
# 切掉黏在髮束後面的帽子內裡、貼著衣服的內面、下緣的殘片
bd=np.load(S+'/body_close.npz');bv=bd['v'][bd['ao']>.05];ds,ix=cKDTree(bv).query(g,workers=8)
h,s,V=hsv(np.stack([map_coordinates(F_[...,k],[fy,fx],order=1,mode='nearest') for k in range(3)],1));front=g[:,2]>-2
must=(h>25)&(h<48)&(s>.42)&(g[:,1]<136)&front&(ds<2.6);navy=(h>200)&(h<245)&(V<.6)&(g[:,1]<136)&front&(ds<2.6)
kill=must|navy|((ds<.55)&(g[:,1]<133)&front)|((g[:,1]<103)&(np.abs(g[:,0])<17))
kill=sm(kill.astype(float),10)>.4
rad=g-np.array([0,147.5,-1.]);rad[:,1]*=.5;rad/=np.linalg.norm(rad,axis=1,keepdims=True)+1e-9;fc=sm((n*rad).sum(1),3)
d2,_=cKDTree(g[fc>.15]).query(g,workers=8);inner=(fc<.05)&(g[:,2]>1.5)&(g[:,1]>133)&(d2<1.6);inner=sm(inner.astype(float),4)>.5;print('內層',inner.sum());kill|=inner
f=O.drop_islets(f[~kill[f].any(1)],N,4000);print('切掉',kill.sum())
# 髮絲深處的灰褐與髒色改成珊瑚色的陰影
h,s,V=hsv(col);lv=col.max(1);up=g[:,1]>112;dirt=np.clip(O.sstep(205,165,lv)+O.sstep(.36,.22,s)*(lv<225),0,1)*O.sstep(110,120,g[:,1]);dirt=sm(dirt,3)
deep=np.array([196,112,96.])+(np.array([240,158,128.])-np.array([196,112,96.]))*np.clip((lv-70)/150,0,1)[:,None];col=col*(1-dirt[:,None])+deep*dirt[:,None]
f,g,n,col,al_,v=O.compact(f,g,n,col,al_,v);g=O.smooth_border(g,f,14)
np.savez(S+'/hair_hi.npz',v=np.stack([g[:,0],-g[:,2],g[:,1]],1)/100,g=g,f=f,n=n,col=np.clip(col,0,255),alpha=al_)
print('完成',N,len(f),'可信',ok.mean())
