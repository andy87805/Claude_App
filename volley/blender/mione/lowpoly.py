# 第一段：高模減面成低模（Blender 的 Decimate）
import sys,os;HERE=os.path.dirname(os.path.abspath(__file__));sys.path[:0]=[HERE,os.path.join(HERE,'..')];SC=os.path.join(HERE,'..','sculpt')+'/'
import sys;S=sys.argv[sys.argv.index('--')+1];from common import *
def dec(src,n,far):
    d=np.load(f'{S}/{src}.npz');v,f=d['v'],d['f']
    out={}
    for tag,k in(('lo',n),('far',far)):
        bpy.ops.wm.read_factory_settings(use_empty=True)
        me=bpy.data.meshes.new('a');me.vertices.add(len(v));me.vertices.foreach_set('co',v.astype(np.float32).ravel());me.loops.add(len(f)*3);me.loops.foreach_set('vertex_index',f.astype(np.int32).ravel());me.polygons.add(len(f));me.polygons.foreach_set('loop_start',np.arange(0,len(f)*3,3));me.update(calc_edges=True)
        o=bpy.data.objects.new('a',me);bpy.context.scene.collection.objects.link(o);bpy.context.view_layer.objects.active=o;o.select_set(True)
        m=o.modifiers.new('d','DECIMATE');m.ratio=k/len(f);m.use_collapse_triangulate=True;bpy.ops.object.modifier_apply(modifier='d')
        me=o.data;q=np.empty(len(me.vertices)*3,np.float32);me.vertices.foreach_get('co',q);t=np.empty(len(me.loops),np.int32);me.loops.foreach_get('vertex_index',t)
        out[tag+'_v']=q.reshape(-1,3);out[tag+'_f']=t.reshape(-1,3);print('LOW',src,tag,len(me.polygons))
    np.savez(f'{S}/{src}_low.npz',**out)
w=sys.argv[sys.argv.index('--')+2]
dec(*(('cloth_hi',26000,7000) if w=='c' else ('hair_hi',24000,4500)))
