import sys,os;HERE=os.path.dirname(os.path.abspath(__file__));sys.path[:0]=[HERE,os.path.join(HERE,'..')];SC=os.path.join(HERE,'..','sculpt')+'/'
import sys;S=sys.argv[sys.argv.index('--')+1];from common import *
import openvdb as vdb
d=np.load(S+'/hair_raw.npz');v,f=d['v'],d['f']
vx=.0016;T=vdb.createLinearTransform(vx)
def grid(v,f,hw):return vdb.FloatGrid.createLevelSetFromPolygons(np.ascontiguousarray(v,np.float32),triangles=np.ascontiguousarray(f,np.int32),transform=T,halfWidth=hw)
def poly(g,iso):
    p,t,q=g.convertToPolygons(isovalue=iso,adaptivity=0);return p,np.concatenate([t,q[:,[0,1,2]],q[:,[0,2,3]]])
lo=np.floor(v.min(0)/vx).astype(int)-10;hi=np.ceil(v.max(0)/vx).astype(int)+10;sh=tuple(hi-lo)
def dense(g):a=np.empty(sh,np.float32);g.copyToArray(a,ijk=tuple(int(q) for q in lo));return a
def closed(g,r):
    p,t=poly(g,r);t=t;g2=grid(p,t,int(r/vx)+4);p,t=poly(g2,-r);return grid(p,t,6)
def smooth(a,n):
    for _ in range(n):
        for k in range(3):a=.25*np.roll(a,1,k)+.5*a+.25*np.roll(a,-1,k)
    return a
g=grid(v,f,13);raw=dense(g);c2=dense(closed(g,.0022));c5=dense(closed(g,.0150))
print('範圍',raw.min(),c5.min(),sh)
y=((np.arange(sh[1])+lo[1])*vx)[None,:,None];z=((np.arange(sh[2])+lo[2])*vx)[None,None,:]
ss=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))
x=np.abs((np.arange(sh[0])+lo[0])*vx)[:,None,None];w=ss(.05,.095,y)*(1-ss(.17,.22,x)*(1-ss(1.18,1.3,z)))
c5=smooth(np.clip(c5,-.008,.008),10)
a=(np.clip(c2,-.008,.008)*(1-w)+c5*w).astype(np.float32)
q=vdb.FloatGrid(.008);q.transform=T;q.copyFromArray(a,ijk=tuple(int(k) for k in lo),tolerance=0)
p,t=poly(q,0.);print('完成',len(p),len(t));np.savez(S+'/hair_close.npz',v=p,f=t)

# 完全被遮住的內面：烘焙遮蔽到頂點
bpy.ops.wm.read_factory_settings(use_empty=True);gpu(24);sc=bpy.context.scene
me=bpy.data.meshes.new('a');me.vertices.add(len(p));me.vertices.foreach_set('co',p.astype(np.float32).ravel());me.loops.add(len(t)*3);me.loops.foreach_set('vertex_index',t.astype(np.int32).ravel());me.polygons.add(len(t));me.polygons.foreach_set('loop_start',np.arange(0,len(t)*3,3));me.update(calc_edges=True)
o=bpy.data.objects.new('a',me);sc.collection.objects.link(o);o.select_set(True);bpy.context.view_layer.objects.active=o
vs=np.empty(len(t)*3);me.polygons.foreach_get('normal',vs);print('朝外',(vs.reshape(-1,3)[:,2][p[t[:,0]][:,2]>1.6]).mean())
bpy.ops.mesh.primitive_plane_add(size=6,location=(0,0,1.008));pl=bpy.context.object;pl.select_set(False);o.select_set(True);bpy.context.view_layer.objects.active=o
w=bpy.data.worlds.new('w');sc.world=w;w.light_settings.distance=1.0;me.materials.append(bpy.data.materials.new('m'))
a=me.color_attributes.new('AO','FLOAT_COLOR','POINT');me.color_attributes.active_color=a;bpy.ops.object.bake(type='AO',target='VERTEX_COLORS')
q=np.empty(len(p)*4,np.float32);a.data.foreach_get('color',q);ao=q.reshape(-1,4)[:,0];print('ao',np.percentile(ao,[5,20,50,80]));np.savez(S+'/hair_close.npz',v=p,f=t,ao=ao)
