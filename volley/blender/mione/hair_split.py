# 頭髮：分類 → 平滑分界 → 取出（系統 Python 做稀疏矩陣）
import sys,os;HERE=os.path.dirname(os.path.abspath(__file__));sys.path[:0]=[HERE,os.path.join(HERE,'..')];SC=os.path.join(HERE,'..','sculpt')+'/'
import sys,numpy as np,scipy.sparse as sp,colorsys
S=sys.argv[1];d=np.load(S+'/bust.npz');v,f,c=d['v']+[0,.060,0],d['f'],d['c'];n=len(v)
R,G,B=c.T;mx=c.max(1);mn=c.min(1);sat=(mx-mn)/np.maximum(mx,1e-6);dd=np.maximum(mx-mn,1e-6)
hue=np.where(mx==R,((G-B)/dd)%6,np.where(mx==G,(B-R)/dd+2,(R-G)/dd+4))*60
x,y,z=v.T;ax=np.abs(x)
e=np.concatenate([f[:,[0,1]],f[:,[1,2]],f[:,[2,0]]]);A=sp.coo_matrix((np.ones(len(e)),(e[:,0],e[:,1])),(n,n)).tocsr();A=((A+A.T)>0).astype(float);D=sp.diags(1/np.asarray(A.sum(1)).ravel())@A
s=np.zeros(n)                                  # +1 頭髮、-1 不是
coral=((hue<27)|(hue>325))&(sat>.24)&(mx>.5);lav=(hue>222)&(hue<=325)&(mx>.45)&(R>B*.70)&(sat<.6)
must=((hue>195)&(hue<236)&(mx<.46))|((hue>28)&(hue<46)&(sat>.42)&(z<1.36))|((sat<.24)&(mx>.80)&(y<.0))
s[coral|lav]=1;s[must]=-1
s[(ax<.060)&(z<1.338)&(z>1.08)&(y<-.02)]=-1    # 蝴蝶結
s[(ax<.085)&(z<1.30)&(y<.02)&(y>-.2)&(z<1.33)&(ax<.05)]=-1
s[z>1.53]=1;s[(z>1.45)&(y>-.03)]=1;s[(y>.115)&(z>1.05)]=1
face=(ax<.080)&(z<1.475)&(z>1.32)&(y<-.03);s[face&(sat<.30)&(mx>.75)]=-1
s[(ax<.055)&(z<1.44)&(z>1.33)&(y<.09)]=-1      # 臉的下半與脖子
hood=(((hue>30)&(hue<48)&(sat>.45)&(mx<.93))|((hue>200)&(hue<240)&(mx<.55)))&(z<1.37)&(y<.10)
s[hood]=-1.6
s0=s.copy()
for _ in range(14):s=.5*s+.5*(D@s);s=np.clip(s+.06*s0,-1,1)
h=s>0
k,l=sp.csgraph.connected_components(A[h][:,h],False);cnt=np.bincount(l);print('塊',sorted(cnt)[-8:])
idx=np.where(h)[0];h[:]=False;h[idx[cnt[l]>400]]=True
# 沒選到的小孤島補回來
k,l=sp.csgraph.connected_components(A[~h][:,~h],False);cnt=np.bincount(l);idx=np.where(~h)[0];h[idx[cnt[l]<900]]=True
np.savez(S+'/hair_raw.npz',v=v,f=f,c=c,h=h,s=s)
print('頭髮頂點',h.sum())
