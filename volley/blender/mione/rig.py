# 第二段：蒙皮、手臂轉回水平、手與袖口
import sys,os;HERE=os.path.dirname(os.path.abspath(__file__));sys.path[:0]=[HERE,os.path.join(HERE,'..')];SC=os.path.join(HERE,'..','sculpt')+'/'
import sys,numpy as np;S=sys.argv[1];import tools as O
from scipy.spatial import cKDTree
import scipy.sparse as sp
c=np.load(S+'/cloth_hi.npz');lo=np.load(S+'/cloth_hi_low.npz');ch=c['v'].astype(float);th=cKDTree(ch)
def knn(src,val,q,k=4):
    d,i=cKDTree(src).query(q,k=k,workers=8);w=1/(d+1e-3)**2;w/=w.sum(1,keepdims=True);return (val[i]*w[...,None]).sum(1)
def rig(v,f):
    leg=c['leg'][th.query(v)[1]];w=O.body_weights(v,f,leg);w=np.clip(w,0,None);return w/w.sum(1,keepdims=True)
out={}
v,f=lo['lo_v'].astype(float),lo['lo_f'];w=rig(v,f);r=O.unpose(v,w);out.update(c_v=r,c_f=f,c_w=w,c_n=O.normals(r,f))
wh=knn(v,w,ch);rh=O.unpose(ch,wh);out.update(ch_v=rh,ch_f=c['f'],ch_col=c['col'],ch_n=O.normals(rh,c['f']))
fv,ff=lo['far_v'].astype(float),lo['far_f'];fw=knn(v,w,fv);fr=O.unpose(fv,fw);out.update(cf_v=fr,cf_f=ff,cf_w=fw)
h=np.load(S+'/hair_hi.npz');hl=np.load(S+'/hair_hi_low.npz');g=h['g']
G=lambda p:np.stack([p[:,0],p[:,2],-p[:,1]],1)*100
def lock(v):return O.sstep(1.0,5.5,v[:,2])*(1-O.sstep(12.5,16.5,np.abs(v[:,0])))
for tag,k in(('h','lo'),('hf','far')):
    v=G(hl[k+'_v'].astype(float));out.update({tag+'_v':v,tag+'_f':hl[k+'_f'],tag+'_w':O.hair_weights(v,lock(v)),tag+'_n':O.normals(v,hl[k+'_f'])})
out.update(hh_v=g,hh_f=h['f'],hh_n=h['n'],hh_col=h['col'],hh_a=h['alpha'])
q=O.cuffs();out.update(k_v=q['v'],k_f=q['f'],k_w=q['w'],k_n=q['n'],k_gold=(q['uv'][:,0]<.3))
for p in O.hands():
    t={'Arms':'a','Nails':'n'}[p['name']];out.update({t+'_v':p['v'],t+'_f':p['f'],t+'_w':p['w'],t+'_n':p['n']})
np.savez(S+'/rigged.npz',NAMES=np.array(O.NAMES),REST=O.REST,**out);print({k:v.shape for k,v in out.items() if k.endswith('_f')})
