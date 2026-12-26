# 把分類轉到補平後的網格、切開、邊緣抹順
import sys,os;HERE=os.path.dirname(os.path.abspath(__file__));sys.path[:0]=[HERE,os.path.join(HERE,'..')];SC=os.path.join(HERE,'..','sculpt')+'/'
import sys,numpy as np,scipy.sparse as sp;from scipy.spatial import cKDTree
S=sys.argv[1];r=np.load(S+'/hair_raw.npz');d=np.load(S+'/hair_close.npz');v,f=d['v'].astype(float),d['f'];n=len(v)
i=cKDTree(r['v']).query(v,k=4,workers=8);w=1/(i[0]+1e-4);w/=w.sum(1,keepdims=True)
s=np.where(r['h'],1.,-1.);s=(s[i[1]]*w).sum(1)
e=np.concatenate([f[:,[0,1]],f[:,[1,2]],f[:,[2,0]]]);A=sp.coo_matrix((np.ones(len(e)),(e[:,0],e[:,1])),(n,n)).tocsr();A=((A+A.T)>0).astype(float);D=sp.diags(1/np.maximum(np.asarray(A.sum(1)).ravel(),1))@A
ao=d['ao'].astype(float)
for _ in range(24):s=D@s;ao=D@ao
h=(s>0.02)&(ao>.035)
def isl(h,m):
    idx=np.where(h)[0];k,l=sp.csgraph.connected_components(A[h][:,h],False);c=np.bincount(l);o=np.zeros(n,bool);o[idx[c[l]>m]]=True;return o
h=isl(h,6000);h=~isl(~h,6000)
F=f[h[f].all(1)];u,q=np.unique(F,return_inverse=True);V=v[u];F=q.reshape(-1,3);S0=s[u]
e=np.sort(np.concatenate([F[:,[0,1]],F[:,[1,2]],F[:,[2,0]]]),1);U,c=np.unique(e,axis=0,return_counts=True);b=U[c==1]
a=sp.coo_matrix((np.ones(len(b)),(b[:,0],b[:,1])),(len(V),)*2).tocsr();a=a+a.T;dg=np.asarray(a.sum(1)).ravel();on=dg>0
for _ in range(25):V[on]=.4*V[on]+.6*(a@V)[on]/dg[on,None]
print('頭髮',len(V),len(F),V.min(0),V.max(0));np.savez(S+'/hair_cut.npz',v=V,f=F)
