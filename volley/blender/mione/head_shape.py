# 比例編輯：單位＝公尺（原始頭的座標），左右對稱
from common import *
from mathutils import Matrix
def G(p,c,r):return np.exp(-(((p-np.array(c))/np.array(r))**2).sum(1))
def warp(p,part=''):
    p=p.copy();s=np.where(p[:,0]<0,-1.,1.);q=p.copy();q[:,0]*=s
    def scale(c,r,k,mode=1):
        w=(mode if isinstance(mode,np.ndarray) else G(q,c,r))[:,None];q[:]=q+(q-np.array(c))*(np.array(k)-1)*w
    def shift(c,r,d):q[:]=q+np.array(d)*G(q,c,r)[:,None]
    # 眼睛：整組（眼皮、眼球）一起放大
    e=(.0275,-.052,1.5175);d=np.sqrt((((q-np.array(e))/np.array((.026,.05,.021)))**2).sum(1));w=1/(1+np.maximum(d,0)**4)
    t_=np.clip(q[:,0]/.011,0,1);w=w*t_*t_*(3-2*t_)
    if part=='eye':w=np.full(len(q),.98)
    scale(e,None,(1.10,1.0,1.62) if part=='eye' else (1.10,1.0,2.02),w)
    if part!='eye':q[:,2]-=.27*(q[:,0]-e[0])*w                       # 原模型眼尾上揚，照立繪放平
    q[:,0]+=.0042*w;q[:,1]+=.0012*w                                  # 兩眼距離照立繪拉開
    scale((0,-.062,1.489),(.017,.026,.018),(.74,.62,.80))            # 鼻子
    shift((0,-.075,1.489),(.013,.02,.012),(0,.0008,.0022))
    scale((0,-.064,1.4635),(.022,.03,.013),(.80,.86,.80))            # 嘴
    shift((.040,-.045,1.478),(.022,.03,.022),(.0015,-.001,.001))     # 臉頰圓一點
    shift((0,-.058,1.442),(.028,.03,.012),(0,.0025,.0035))           # 下巴短一點
    scale((0,-.050,1.445),(.032,.04,.018),(.86,1,1))
    if part!='eye':
        shift((.030,-.060,1.548),(.030,.03,.007),(0,0,-.0022))       # 眉毛放低一點
    shift((.0165,-.055,1.464),(.008,.03,.007),(.0004,0,.0014))       # 嘴角微微上揚
    q[:,0]*=s;return q
def coords(me):
    v=np.empty(len(me.vertices)*3);me.vertices.foreach_get('co',v);return v.reshape(-1,3)
def apply(o):
    me=o.data;v=coords(me);part='eye' if 'Eye' in o.name and 'Default_Eye' in o.name else ''
    n=warp(v,part);
    for m in('blink','happy','focus','sad'):
        a=me.attributes['m_'+m];d=np.empty(len(v)*3);a.data.foreach_get('vector',d);d=d.reshape(-1,3);a.data.foreach_set('vector',(warp(v+d,part)-n).ravel())
    if 'EyeShadow' in o.name:
        near,k=thin(me,n)
        for m in('blink','happy','focus','sad'):
            a=me.attributes['m_'+m];d=np.empty(len(v)*3);a.data.foreach_get('vector',d);p=n+d.reshape(-1,3);p=p+(p[near]-p)*k;a.data.foreach_set('vector',(p-(n+(n[near]-n)*k)).ravel())
        n=n+(n[near]-n)*k
    me.vertices.foreach_set('co',n.ravel());me.update()
def thin(me,v):
    """原模型的眼線是一圈寬帶子：往外緣收成細線，上面留粗一點當睫毛"""
    from collections import defaultdict
    c=defaultdict(int)
    for p in me.polygons:
        for e in p.edge_keys:c[e]+=1
    adj=defaultdict(list)
    for(a,b),q in c.items():
        if q==1:adj[a].append(b);adj[b].append(a)
    seen=set();loops=[]
    for s in adj:
        if s in seen:continue
        st=[s];seen.add(s);lp=[]
        while st:
            i=st.pop();lp.append(i)
            for j in adj[i]:
                if j not in seen:seen.add(j);st.append(j)
        loops.append(lp)
    outer=[]
    for sg in(1,-1):
        L=[l for l in loops if v[l][:,0].mean()*sg>0];L.sort(key=lambda l:-np.ptp(v[l][:,0])*np.ptp(v[l][:,2]));print('眼線圈',[len(l) for l in L]);outer+=L[0]
    outer=np.array(outer);near=outer[((v[:,None]-v[outer][None])**2).sum(-1).argmin(1)];k=np.zeros((len(v),1));inn=np.setdiff1d(np.arange(len(v)),outer)
    mid=[np.median(v[outer][v[outer][:,0]*sg>0][:,2]) for sg in(1,-1)];up=v[inn][:,2]>np.where(v[inn][:,0]>0,*mid);k[inn,0]=np.where(up,.50,.80);return near,k
