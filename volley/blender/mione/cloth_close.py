# 衣服雕刻：補平袖子上的坑洞與裙子的裂縫
import sys,os;HERE=os.path.dirname(os.path.abspath(__file__));sys.path[:0]=[HERE,os.path.join(HERE,'..')];SC=os.path.join(HERE,'..','sculpt')+'/'
import sys;S=sys.argv[sys.argv.index('--')+1];from common import *
import openvdb as vdb
d=np.load(SC+'mione_body.npz');v,f=d['v'].astype(float),d['f']
vx=.18;T=vdb.createLinearTransform(vx)
grid=lambda v,f,hw:vdb.FloatGrid.createLevelSetFromPolygons(np.ascontiguousarray(v,np.float32),triangles=np.ascontiguousarray(f,np.int32),transform=T,halfWidth=hw)
def poly(g,iso):p,t,q=g.convertToPolygons(isovalue=iso,adaptivity=0);return p,np.concatenate([t,q[:,[0,1,2]],q[:,[0,2,3]]])
lo=np.floor(v.min(0)/vx).astype(int)-12;hi=np.ceil(v.max(0)/vx).astype(int)+12;sh=tuple(int(k) for k in hi-lo)
def dense(g):a=np.empty(sh,np.float32);g.copyToArray(a,ijk=tuple(int(q) for q in lo));return a
def closed(g,r):
    p,t=poly(g,r);p,t=poly(grid(p,t,int(r/vx)+4),-r);return dense(grid(p,t,6))
g=grid(v,f,11);M=.8
raw=np.clip(dense(g),-M,M);c1=np.clip(closed(g,.35),-M,M);c2=np.clip(closed(g,1.1),-M,M)
X,Y,Z=[(np.arange(sh[k])+lo[k])*vx for k in range(3)]
ss=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))
ax=np.abs(X)[:,None,None];Y=Y[None,:,None];Z=Z[None,None,:]
arm=ss(17,20,ax)*(Y<124)                                   # 袖子與背後補得多一點；前襟、鈕釦、蝴蝶結保持原狀
back=ss(2,-1,Z)*0+ss(-1,-4,-(-Z))*0+(1-ss(-6,-3,Z))*ss(55,58,Y)
w=np.clip(arm+back*(1-arm),0,1)
def sm(a,n):
    for _ in range(n):
        for k in range(3):a=.25*np.roll(a,1,k)+.5*a+.25*np.roll(a,-1,k)
    return a
w=sm(w.astype(np.float32),4);a=(c1*(1-w)+c2*w);a=sm(a,2).astype(np.float32)
q=vdb.FloatGrid(M);q.transform=T;q.copyFromArray(a,ijk=tuple(int(k) for k in lo),tolerance=0);p,t=poly(q,0.)
n=np.cross(p[t[:,1]]-p[t[:,0]],p[t[:,2]]-p[t[:,0]]);top=(p[t[:,0]][:,2]>6);print('BODY',len(p),len(t),'朝外',(n[top,2]>0).mean())


bpy.ops.wm.read_factory_settings(use_empty=True);gpu(16);sc=bpy.context.scene;t=t[:,::1]
P=np.stack([p[:,0],-p[:,2],p[:,1]],1)/100
me=bpy.data.meshes.new('a');me.vertices.add(len(P));me.vertices.foreach_set('co',P.astype(np.float32).ravel());me.loops.add(len(t)*3);me.loops.foreach_set('vertex_index',t.astype(np.int32).ravel());me.polygons.add(len(t));me.polygons.foreach_set('loop_start',np.arange(0,len(t)*3,3));me.update(calc_edges=True)
o=bpy.data.objects.new('a',me);sc.collection.objects.link(o);o.select_set(True);bpy.context.view_layer.objects.active=o
w=bpy.data.worlds.new('w');sc.world=w;w.light_settings.distance=.6;me.materials.append(bpy.data.materials.new('m'))
a=me.color_attributes.new('AO','FLOAT_COLOR','POINT');me.color_attributes.active_color=a;bpy.ops.object.bake(type='AO',target='VERTEX_COLORS')
q=np.empty(len(p)*4,np.float32);a.data.foreach_get('color',q);ao=q.reshape(-1,4)[:,0];print('BODY ao',np.percentile(ao,[5,20,50,80]))
np.savez(S+'/body_close.npz',v=p,f=t,ao=ao)
