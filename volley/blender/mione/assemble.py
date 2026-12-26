# 第三段（Blender）：組裝、排貼圖、烘焙、輸出
import sys,os;HERE=os.path.dirname(os.path.abspath(__file__));sys.path[:0]=[HERE,os.path.join(HERE,'..')];SC=os.path.join(HERE,'..','sculpt')+'/'
import sys,time;args=sys.argv[sys.argv.index('--')+1:];S=args[0];GEO='--geo' in args;sys.dont_write_bytecode=True
from common import *;from head_shape import *
from glb import Glb
import struct,json,os
V=os.path.normpath(os.path.join(HERE,'..','..')).replace(os.sep,'/');ASSETS=V+'/assets';T0=time.time();say=lambda *a:print(f'[{time.time()-T0:5.1f}]',*a,flush=True)
MO=['blink','happy','focus','sad'];K,PX,HPX=1.19,4096,2048
R=np.load(S+'/rigged.npz');NAMES=list(R['NAMES']);REST=R['REST'];J={n:i for i,n in enumerate(NAMES)}
sst=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))
bpy.ops.wm.read_factory_settings(use_empty=True)
with bpy.data.libraries.load(SC+'mione_head.blend',link=False) as (src_,dst_):dst_.objects=list(src_.objects)
for o_ in dst_.objects:bpy.context.scene.collection.objects.link(o_)
sc=bpy.context.scene
g3=lambda v:np.stack([v[:,0],v[:,2],-v[:,1]],1)
place=lambda v:np.stack([v[:,0]*K,v[:,1]*K,1.3475+(v[:,2]-1.43)*K],1)
def grab(o,keep=None):
    """Blender 物件 → 三角形零件（公分、Y 向上）"""
    me=o.data;apply(o)
    m=o.modifiers.new('t','TRIANGULATE');bpy.context.view_layer.objects.active=o
    for x in bpy.data.objects:x.select_set(x is o)
    bpy.ops.object.modifier_apply(modifier='t');me=o.data
    for p in me.polygons:p.use_smooth=True
    v=place(coords(me));vi=np.empty(len(me.loops),int);me.loops.foreach_get('vertex_index',vi);f=vi.reshape(-1,3);uv=np.empty(len(vi)*2);me.uv_layers['UVMap'].data.foreach_get('uv',uv);uv=uv.reshape(-1,3,2)
    n=np.empty(len(v)*3);me.vertices.foreach_get('normal',n);d={}
    for k in MO:a=np.empty(len(v)*3);me.attributes['m_'+k].data.foreach_get('vector',a);d[k]=g3(a.reshape(-1,3))*K*100
    q=dict(v=g3(v)*100,n=g3(n.reshape(-1,3)),f=f,uv=uv,**d)
    if keep is not None:
        k=keep(q);q['f'],q['uv']=f[k],uv[k]
    return q
O=bpy.data.objects
sh=O['G_EyeShadow'];sv=coords(sh.data);ax=np.abs(sv[:,0])*1000;zz=sv[:,2]*1000;upper=zz-(1511+(ax-14)*.24)>-.5
# 睫毛：眼皮上緣那一圈，內緣往前推出一點厚度
rim=np.zeros(len(sv),bool)
head=grab(O['G_Head'],lambda q:(q['v'][q['f']][:,:,1].mean(1)>130.6))
eyes=grab(O['G_Default_Eye']);teeth=grab(O['G_Teeth_Upper']);lash=grab(sh,lambda q:upper[q['f']].all(1))
used=np.unique(lash['f']);lash['v'][used]+=lash['n'][used]*.05
gate=np.sort(np.concatenate([lash['f'][:,[0,1]],lash['f'][:,[1,2]],lash['f'][:,[2,0]]]),1);u_,c_=np.unique(gate,axis=0,return_counts=True);bd=np.unique(u_[c_==1])
low=np.array([i for i in bd if (lambda s:lash['v'][i,1]<np.median(lash['v'][used][np.abs(lash['v'][used][:,0]-lash['v'][i,0])<.35][:,1]))(0)],int)
lash['v'][low]+=[0,.05,.20]
def solid(v,f):
    n=np.zeros_like(v);c=np.cross(v[f[:,1]]-v[f[:,0]],v[f[:,2]]-v[f[:,0]])
    for k in range(3):np.add.at(n,f[:,k],c)
    return n/(np.linalg.norm(n,axis=1,keepdims=True)+1e-9)
# 開心時眼睛不要瞇太多
for q in(head,lash):
    a=np.stack([np.abs(q['v'][:,0])-3.77,q['v'][:,1]-145.1],1);q['happy']=q['happy']*(1-.6*np.exp(-(a[:,0]/3.0)**4-(a[:,1]/2.3)**4))[:,None]
# 眼睛拉高後眼皮會闔過頭：收短行程，並往前鼓一點包住眼球
for q in(head,lash):
    m_=np.linalg.norm(q['blink'],axis=1);q['blink']=q['blink']*.70;q['blink'][:,2]+=.26*sst(.4,2.2,m_)
# 睫毛永遠浮在眼皮外面，閉眼時才看得到睫毛線
hu=np.unique(head['f']);print('睫毛',len(used))
for k in(None,*MO):
    hp=head['v']+(head[k] if k else 0);hn_=solid(hp,head['f'])[hu];hp=hp[hu];lp=(lash['v']+(lash[k] if k else 0))[used]
    for _ in range(3):
        d=((lp[:,None]-hp[None])**2).sum(-1);j=np.argsort(d,1)[:,:4];w_=1/(np.take_along_axis(d,j,1)+1e-4);w_/=w_.sum(1,keepdims=True)
        nn=(hn_[j]*w_[...,None]).sum(1);nn/=np.linalg.norm(nn,axis=1,keepdims=True)+1e-9;sd=((lp-(hp[j]*w_[...,None]).sum(1))*nn).sum(1);lp=lp+nn*np.clip((.10 if k=='blink' else .03)-sd,0,.6)[:,None]
    if not k:lash['v'][used]=lp
# 表情時睫毛跟著最近的眼皮邊緣走
hn_=solid(head['v'],head['f'])[hu];ok=hu[(hn_[:,2]>.15)&(np.abs(head['v'][hu][:,1]-145.4)<4)];q=lash['v'][used]
move=np.linalg.norm(head['blink'][ok],axis=1);d=np.sqrt(((q[:,None]-head['v'][ok][None])**2).sum(-1));up_=move>.35*move.max();print('眼皮點',up_.sum(),'最大位移',move.max());d[:,~up_]+=5;jn=np.argsort(d,1)[:,:3];w_=1/(np.take_along_axis(d,jn,1)+.05)**2;w_/=w_.sum(1,keepdims=True)
for k in MO:lash[k][used]=(head[k][ok][jn]*w_[...,None]).sum(1)+(np.array([0,-.03,.20]) if k=='blink' else 0)
def hw(v):
    w=np.zeros((len(v),len(NAMES)));y=v[:,1]+.35*np.clip(v[:,2],0,8);h,n=sst(131.5,135.2,y),sst(122,128,y);w[:,J['Head']],w[:,J['Neck']],w[:,J['Spine2']]=h,n*(1-h),(1-n)*(1-h);return w/w.sum(1,keepdims=True)
def one(b,n):w=np.zeros((n,len(NAMES)));w[:,J[b]]=1;return w
# 鼻樑到臉頰的法線抹順，卡通陰影才不會在鼻子旁邊切出一條硬線
e=np.concatenate([head['f'][:,[0,1]],head['f'][:,[1,2]],head['f'][:,[2,0]]]);e=np.concatenate([e,e[:,::-1]]);hn=head['n'].copy();dg=np.bincount(e[:,0],minlength=len(hn))[:,None]+1e-9
for _ in range(40):
    hn=np.stack([np.bincount(e[:,0],hn[e[:,1],k],minlength=len(hn)) for k in range(3)],1)/dg*.6+hn*.4;hn/=np.linalg.norm(hn,axis=1,keepdims=True)+1e-9
hv=head['v'];sw=np.exp(-(hv[:,0]/3.2)**4)*sst(139.2,140.6,hv[:,1])*sst(151,148,hv[:,1])*(hv[:,2]>3)*.85;sw=np.maximum(sw,np.exp(-((np.abs(hv[:,0])-4.2)/2.6)**4-((hv[:,1]-141.6)/1.5)**4)*(hv[:,2]>1)*.8);head['n']=head['n']*(1-sw[:,None])+hn*sw[:,None];head['n']/=np.linalg.norm(head['n'],axis=1,keepdims=True)
for q in(head,lash):q['w']=hw(q['v'])
for q in(eyes,teeth):q['w']=one('Head',len(q['v']))
A=lambda t:dict(v=R[t+'_v'],f=R[t+'_f'],w=R[t+'_w'],n=R[t+'_n'])
cloth,hand,nail,cuff=A('c'),A('a'),A('n'),A('k');pz=np.load(SC+'mione_pin.npz');pin=dict(v=pz['v']+[.35,0,.55],f=pz['f'],n=pz['n'],w=one('Head',len(pz['v'])))
skin=(250,221,206);parts=[('cloth',cloth,1.,None),('head',head,2.1,'img'),('lash',lash,.35,(66,38,40)),('teeth',teeth,.3,(255,250,246)),('hand',hand,.45,skin),('nail',nail,.4,(250,188,174)),('cuff',cuff,.8,np.where(R['k_gold'][:,None],(206,152,76),(238,230,222))),('pin',pin,.9,pz['c']),('eyes',eyes,.5,'eye')]
for _,q,*_ in parts:
    q.setdefault('uv',None)
    for k in MO:q.setdefault(k,np.zeros((len(q['v']),3)))
def obj(name,v,f,n=None,uv=None,col=None):
    o=mesh(name,v,f);me=o.data
    if uv is not None:me.uv_layers.new(name='A').data.foreach_set('uv',np.asarray(uv,np.float32).ravel())
    if col is not None:a=me.color_attributes.new('C','FLOAT_COLOR','POINT');a.data.foreach_set('color',np.concatenate([np.asarray(col,float)/255,np.ones((len(v),1))],1).astype(np.float32).ravel())
    if n is not None:me.normals_split_custom_set_from_vertices(np.stack([n[:,0],-n[:,2],n[:,1]],1).tolist())
    return o
def sel(o,*m):
    bpy.ops.object.select_all(action='DESELECT')
    for x in(o,*m):x.select_set(True)
    bpy.context.view_layer.objects.active=o
def split(f,uv,cell):
    """同一塊貼圖裡前後重疊的層拆成不同塊：從大面往外長，碰到別層佔用的格子就留給下一塊"""
    from collections import defaultdict
    f=np.asarray(f);uv=np.asarray(uv,float);n=len(f);ed={};nb=[[] for _ in range(n)];L=f.tolist();U=uv.round(7).tolist()
    for i in range(n):
        for a in range(3):
            b=(a+1)%3;p,q=(L[i][a],*U[i][a]),(L[i][b],*U[i][b]);k=(p,q) if p<q else (q,p);j=ed.get(k)
            if j is None:ed[k]=i
            else:nb[i].append(j);nb[j].append(i)
    e1,e2=uv[:,1]-uv[:,0],uv[:,2]-uv[:,0];ar=np.abs(e1[:,0]*e2[:,1]-e1[:,1]*e2[:,0])/2;le=np.sqrt(np.maximum((e1**2).sum(1),(e2**2).sum(1)));cells=[]
    for i in range(n):
        m=max(2,min(24,int(le[i]/cell*1.3)+1));u,w=np.meshgrid((np.arange(m)+.5)/m,(np.arange(m)+.5)/m);k=u+w<.98;c=np.floor((uv[i,0]+u[k][:,None]*e1[i]+w[k][:,None]*e2[i])/cell).astype(int);cells.append(list(set(map(tuple,c.tolist()))))
    comp=np.full(n,-1);nc=0
    for s in np.argsort(-ar):
        if comp[s]>=0:continue
        own={};todo=[int(s)];seen={int(s)};h=0
        while h<len(todo):
            i=todo[h];h+=1;vs=L[i]
            bad=sum(1 for c in cells[i] if c in own and not any(v in vs for v in L[own[c]]))
            if bad>.12*len(cells[i]) or (bad and len(cells[i])<4):continue
            comp[i]=nc
            for c in cells[i]:own.setdefault(c,i)
            for j in nb[i]:
                if comp[j]<0 and j not in seen:seen.add(j);todo.append(j)
        if comp[s]<0:comp[s]=nc
        nc+=1
    return comp,nc
def atlas(parts,margin,angle=1.2):
    import hashlib;h=hashlib.md5(repr((2,margin,angle,[p[2] for p in parts])).encode())
    for _,q,*_x in parts:h.update(np.asarray(q['v'],np.float32).tobytes());h.update(np.asarray(q['f']).tobytes())
    c=f'{S}/uv_{h.hexdigest()[:12]}.npy';ns=[len(q['f']) for _,q,*_x in parts]
    if os.path.exists(c):a=np.load(c)
    else:a=np.concatenate(atlas_(parts,margin,angle));np.save(c,a)
    return np.split(a,np.cumsum(ns)[:-1])
def sep(q,a,name,k):
    if q['uv'] is not None:return a
    r=a.reshape(-1,3,2).astype(float);c,nc=split(q['f'],r,.0004*k);say(name,'貼圖塊',nc);m=int(np.ceil(np.sqrt(nc)));lo=np.full((nc,2),1e9)
    for d in(0,1):np.minimum.at(lo[:,d],c,r[:,:,d].min(1))
    r+=(np.stack([c%m,c//m],1)*1.5-lo[c])[:,None];return r.astype(np.float32).ravel()
def atlas_(parts,margin,angle):
    obs=[]
    for name,q,k,_ in parts:
        o=obj('u_'+name,q['v'],q['f'],uv=q['uv'] if q['uv'] is not None else np.zeros((len(q['f']),3,2)))
        sel(o)
        if q['uv'] is None:
            bpy.ops.object.mode_set(mode='EDIT');bpy.ops.mesh.select_all(action='SELECT');bpy.ops.uv.smart_project(angle_limit=angle,island_margin=0);bpy.ops.object.mode_set(mode='OBJECT')
        bpy.ops.object.mode_set(mode='EDIT');bpy.ops.mesh.select_all(action='SELECT');bpy.ops.uv.select_all(action='SELECT');bpy.ops.uv.average_islands_scale();bpy.ops.object.mode_set(mode='OBJECT')
        a=np.empty(len(o.data.loops)*2,np.float32);o.data.uv_layers['A'].data.foreach_get('uv',a);t=a.reshape(-1,3,2);e=t[:,1:]-t[:,:1];ua=np.abs(e[:,0,0]*e[:,1,1]-e[:,0,1]*e[:,1,0]).sum();p=q['v'][q['f']];wa=np.linalg.norm(np.cross(p[:,1]-p[:,0],p[:,2]-p[:,0]),axis=1).sum()
        o.data.uv_layers['A'].data.foreach_set('uv',(lambda a:a)(sep(q,a*np.float32(np.sqrt(wa/max(ua,1e-12))*k/200),name,k)));obs.append(o)
    ns=[len(o.data.loops) for o in obs];sel(*obs)
    if len(obs)>1:bpy.ops.object.join()
    o=obs[0];bpy.ops.object.mode_set(mode='EDIT');bpy.ops.mesh.select_all(action='SELECT');bpy.ops.uv.select_all(action='SELECT');bpy.ops.uv.pack_islands(rotate=True,scale=True,margin_method='FRACTION',margin=margin,shape_method='AABB' if len(ns)==1 else 'CONCAVE');bpy.ops.object.mode_set(mode='OBJECT')
    a=np.empty(sum(ns)*2,np.float32);o.data.uv_layers['A'].data.foreach_get('uv',a);a=a.reshape(-1,3,2);e=a[:,1:]-a[:,:1];say('貼圖使用率',np.abs(e[:,0,0]*e[:,1,1]-e[:,0,1]*e[:,1,0]).sum()/2,'範圍',a.min(),a.max());bpy.data.objects.remove(o)
    return np.split(a,np.cumsum([n//3 for n in ns])[:-1])
hair=A('h');hair['uv']=None
for (n,q,*_),u in zip(parts,atlas(parts,.0016)):q['a']=u
hair['a']=atlas([('hair',hair,1.,None)],.0012,1.35)[0]
say('排好貼圖座標')
gpu(1);sc.render.use_persistent_data=True
def emit(src,img=None,uvn=None):
    m=bpy.data.materials.new('m');m.use_nodes=True;nt=m.node_tree;nt.nodes.clear();e=nt.nodes.new('ShaderNodeEmission');o=nt.nodes.new('ShaderNodeOutputMaterial')
    if img:
        t=nt.nodes.new('ShaderNodeTexImage');t.image=bpy.data.images.load(img,check_existing=True);t.image.colorspace_settings.name='Non-Color';u=nt.nodes.new('ShaderNodeUVMap');u.uv_map='SRC';nt.links.new(u.outputs[0],t.inputs[0])
    else:t=nt.nodes.new('ShaderNodeVertexColor');t.layer_name=src
    nt.links.new(t.outputs[0],e.inputs[0]);nt.links.new(e.outputs[0],o.inputs[0]);T=nt.nodes.new('ShaderNodeTexImage');T.name='T';nt.nodes.active=T;return m
def bake(o,im,kind,src=None,samples=1,cage=.0025):
    t=o.data.materials[0].node_tree.nodes['T'];t.image=im;o.data.materials[0].node_tree.nodes.active=t;sc.cycles.samples=samples
    if src:sel(o,src);bpy.context.view_layer.objects.active=o
    else:sel(o)
    bpy.ops.object.bake(type=kind,use_selected_to_active=bool(src),cage_extrusion=cage if src else 0,max_ray_distance=cage*3 if src else 0,margin=6,use_clear=False)
def image(name,px,c):
    im=bpy.data.images.new(name,px,px,alpha=False,float_buffer=True,is_data=True);im.generated_color=(*c,1);return im
def px_(im):
    a=np.empty(im.size[0]*im.size[1]*4,np.float32);im.pixels.foreach_get(a);return a.reshape(im.size[1],im.size[0],4)[...,:3]
def webp(a,name,q):
    h,w,c=a.shape;im=bpy.data.images.new(name,w,h,alpha=c==4);im.colorspace_settings.name='sRGB';full=np.ones((h,w,4),np.float32);full[...,:c]=np.clip(a,0,1);im.alpha_mode='CHANNEL_PACKED';im.pixels.foreach_set(full.ravel());p=f'{ASSETS}/textures/{name}';im.filepath_raw,im.file_format=p,'WEBP';im.save(quality=q);say(name,f'{os.path.getsize(p)/1e6:.2f} MB')
import os
def blur(a,s):
    r=int(3*s)+1;k=np.exp(-np.arange(-r,r+1)**2/(2*s*s));k/=k.sum()
    for ax in(0,1):a=sum(w*np.roll(a,i-r,ax) for i,w in enumerate(k))
    return a
if not GEO:
    for x in list(bpy.data.objects):bpy.data.objects.remove(x)
    low={}
    for name,q,k,c in parts:
        o=obj(name,q['v'],q['f'],q['n'],q['a'],None if c is None or isinstance(c,str) else np.broadcast_to(np.array(c,float),(len(q['v']),3)))
        if isinstance(c,str):o.data.uv_layers.new(name='SRC').data.foreach_set('uv',q['uv'].astype(np.float32).ravel());o.data.uv_layers.active=o.data.uv_layers['A'];m=emit(None,(SC+'mione_face.png' if c=='img' else S+'/meye.png'))
        else:m=emit('C')
        o.data.uv_layers.active_index=0;o.data.materials.append(m);low[name]=o
    hl=obj('hair',hair['v'],hair['f'],hair['n'],hair['a']);hl.data.materials.append(emit('C'))
    hi=obj('chi',R['ch_v'],R['ch_f'],R['ch_n'],None,R['ch_col']);hi.data.materials.append(emit('C'));hh=obj('hhi',R['hh_v'],R['hh_f'],R['hh_n'],None,R['hh_col']);hh.data.materials.append(emit('C'))
    say('物件就緒')
    ci,ni,ai=image('color',PX,(.3,.3,.35)),image('normal',PX//2,(.5,.5,1)),image('ao',PX//2,(1,1,1));hc,ha,ho=image('hc',HPX*2,(.9,.62,.55)),image('ha',HPX,(1,1,1)),image('ho',HPX,(1,1,1))
    solo=lambda *k:[setattr(o,'hide_render',o not in k) for o in bpy.data.objects]
    solo(low['cloth'],hi);bake(low['cloth'],ci,'EMIT',hi,2);bake(low['cloth'],ni,'NORMAL',hi,1);say('衣服')
    solo(hl,hh);bake(hl,hc,'EMIT',hh,2)
    a=hh.data.color_attributes['C'];al=np.repeat(R['hh_a'][:,None],4,1).astype(np.float32);a.data.foreach_set('color',al.ravel());hh.data.update();bake(hl,ha,'EMIT',hh,1);say('頭髮')
    for n,o in low.items():
        if n!='cloth':solo(o);bake(o,ci,'EMIT')
    bpy.data.objects.remove(hi);bpy.data.objects.remove(hh)
    w=bpy.data.worlds.new('w');sc.world=w;w.light_settings.distance=.14
    for o in bpy.data.objects:o.hide_render=False
    for n,o in low.items():bake(o,ai,'AO',None,24)
    bake(hl,ho,'AO',None,24);say('遮蔽')
    col=px_(ci);ao=px_(ai)[...,0];nr=px_(ni).copy()
    # 皮膚與衣服的分區
    kind=np.zeros((PX//2,PX//2),np.uint8)
    im=image('part',PX//2,(0,0,0))
    for i,(n,o) in enumerate(low.items()):
        me=o.data;a=me.color_attributes.get('C') or me.color_attributes.new('C','FLOAT_COLOR','POINT');s={'cloth':0,'head':1,'hand':1,'nail':1,'lash':.0,'teeth':1,'cuff':0,'pin':0,'eyes':0}[n];gl={'cloth':.16,'head':.34,'hand':.3,'nail':.7,'lash':.1,'teeth':.6,'cuff':.16,'pin':.7,'eyes':.8}[n]
        a.data.foreach_set('color',np.tile(np.float32([s,gl,0 if n!='cloth' else 1,1]),len(me.vertices)));me.materials.clear();me.materials.append(emit('C'));solo(o);bake(o,im,'EMIT')
    pt=px_(im);sk=pt[...,0];gl=pt[...,1].copy();cl=pt[...,2]>.5
    half=col.reshape(PX//2,2,PX//2,2,3).mean((1,3));L=half@np.float32([.3,.59,.11])
    # 金屬釦、白靴亮一點
    r,g_,b=half[...,0],half[...,1],half[...,2]
    h=np.clip(blur(L,1.)-blur(L,5.),-.12,.12)*cl;gx=(np.roll(h,-1,1)-np.roll(h,1,1));gy=(np.roll(h,-1,0)-np.roll(h,1,0));k=3.2
    x=(nr[...,0]*2-1)-gx*k;y=(nr[...,1]*2-1)-gy*k;s=np.maximum(1,np.hypot(x,y)/.92);nr=np.stack([x/s*.5+.5,y/s*.5+.5,sk],-1)
    webp(col,'mione_body.webp',90);webp(np.stack([ao,gl,np.zeros_like(ao)],-1),'mione_mask.webp',86);webp(nr,'mione_normal.webp',92)
    c=px_(hc).reshape(HPX,2,HPX,2,3).mean((1,3));o_=px_(ho)[...,:1];k_=np.clip(o_*1.35,0,1)**.7;c=c*(np.float32([.90,.70,.66])*(1-k_)+k_);webp(np.concatenate([c,px_(ha)[...,:1]],-1),'mione_hair.webp',92)
    e=bpy.data.images.load(S+'/meye.png');a=np.empty(e.size[0]*e.size[1]*4,np.float32);e.colorspace_settings.name='Non-Color';e.pixels.foreach_get(a);webp(a.reshape(e.size[1],e.size[0],4)[...,:3],'mione_eye.webp',93)
# ── 輸出 ──
def glbin(path):
    b=open(path,'rb').read();n=struct.unpack('<I',b[12:16])[0];return json.loads(b[20:20+n])
import subprocess
doc=glbin(SC+'mione_rig.glb');jt=doc['skins'][0]['joints'];nodes=[doc['nodes'][j] for j in jt];par=[-1]*len(jt)
for i,n in enumerate(nodes):
    for c in n.get('children',[]):
        if c in jt:par[jt.index(c)]=i
b=open(SC+'mione_rig.glb','rb').read();n0=struct.unpack('<I',b[12:16])[0];a=doc['accessors'][doc['skins'][0]['inverseBindMatrices']];bv=doc['bufferViews'][a['bufferView']];IBM=np.frombuffer(b[28+n0:],'<f4',len(jt)*16,bv.get('byteOffset',0)+a.get('byteOffset',0))
g=Glb();root=g.node(root=True,name='Hero');first=len(g.doc['nodes'])
for n in nodes:g.node(**{k:n[k] for k in('name','translation','rotation') if k in n})
for i,p in enumerate(par):g.doc['nodes'][root if p<0 else first+p].setdefault('children',[]).append(first+i)
g.doc['skins']=[{'joints':[first+i for i in range(len(jt))],'skeleton':first,'inverseBindMatrices':g.accessor(IBM.reshape(-1,16).astype(np.float32))}]
count={}
def stack(ps,uvk):
    o=np.cumsum([0]+[len(p['v']) for p in ps[:-1]]);q={k:np.concatenate([p[k] for p in ps]) for k in('v','n','w',*MO)};q['f']=np.concatenate([p['f']+k for p,k in zip(ps,o)]);q['c']=np.concatenate([p[uvk] for p in ps]);return q
def pack(W):
    j=np.argsort(-W,axis=1)[:,:4];w=np.take_along_axis(W,j,1);w=np.floor(w/w.sum(1,keepdims=True)*255).astype(int);w[:,0]+=255-w.sum(1);j[w==0]=0;return j,w
def put(name,q,morph=False,line=None):
    key=np.concatenate([q['f'].reshape(-1,1),(q['c'].reshape(-1,2)*32768).round()],1);_,i,inv=np.unique(key,axis=0,return_index=True,return_inverse=True);k=q['f'].ravel()[i];j,w=pack(q['w'][k])
    prim=g.primitive(g.material(name),q['v'][k]/100,q['n'][k],inv.reshape(-1,3),uv=q['c'].reshape(-1,2)[i]*[1,-1]+[0,1],joints=j,weights=w,color=None if line is None else np.repeat(line[k][:,None],4,1).astype(float),morph=[q[m][k]/100 for m in MO] if morph else None)
    g.doc['nodes'][root]['children'].append(g.node(name=name,mesh=g.mesh(name,[prim],MO if morph else None),skin=0));count[name]=len(q['f'])
def far(q,n):
    o=obj('far',q['v'],q['f'],q['n'],q['c']);m=o.modifiers.new('d','DECIMATE');m.ratio=n/len(q['f']);m.use_collapse_triangulate=True;sel(o);bpy.ops.object.modifier_apply(modifier='d');me=o.data
    v=g3(coords(me))*100;f=np.empty(len(me.loops),int);me.loops.foreach_get('vertex_index',f);uv=np.empty(len(f)*2,np.float32);me.uv_layers['A'].data.foreach_get('uv',uv);nn=np.empty(len(v)*3);me.vertices.foreach_get('normal',nn)
    near=np.concatenate([np.argmin(((v[i:i+128,None]-q['v'][None])**2).sum(-1),1) for i in range(0,len(v),128)]);bpy.data.objects.remove(o)
    return dict(v=v,n=g3(nn.reshape(-1,3)),f=f.reshape(-1,3),c=uv.reshape(-1,3,2).astype(float),w=q['w'][near],**{m:q[m][near] for m in MO})
# 手放下時外套的肩膀會鼓起來：披在肩上的頭髮先往外讓一點
hv=hair['v'];ax_=np.abs(hv[:,0]);w_=(sst(8.5,11.5,ax_)*(1-sst(19,24,ax_))*sst(104,110,hv[:,1])*(1-sst(124,130,hv[:,1]))*sst(-7,-3,hv[:,2]))[:,None];hair['v']=hv+w_*np.stack([np.sign(hv[:,0])*.5,np.full(len(hv),.9),np.full(len(hv),1.5)],1)
P={n:q for n,q,*_ in parts}
for k in MO:hair[k]=np.zeros((len(hair['v']),3))
put('Head',stack([P['head'],P['lash'],P['teeth']],'a'),True)
of=[P[n] for n in('cloth','hand','nail','cuff','pin')];put('Outfit',stack(of,'a'),line=np.concatenate([np.full(len(p['v']),float(n not in('nail','pin'))) for n,p in zip(('cloth','hand','nail','cuff','pin'),of)]))
put('Eyes',stack([P['eyes']],'uv'));put('Hair',stack([hair],'a'))
put('OutfitFar',far(stack([P[n] for n in('cloth','head','hand','cuff','eyes')],'a'),9500));put('HairFar',far(stack([hair],'a'),4200))
g.save(ASSETS+'/models/hero_mione.glb');say('輸出',os.path.getsize(ASSETS+'/models/hero_mione.glb')/1e6,count)
