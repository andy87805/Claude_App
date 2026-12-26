# 半身像 → 換成公尺、分出頭髮
import sys,os;HERE=os.path.dirname(os.path.abspath(__file__));sys.path[:0]=[HERE,os.path.join(HERE,'..')];SC=os.path.join(HERE,'..','sculpt')+'/'
import sys;S=sys.argv[sys.argv.index('--')+1];from common import *
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=SC+'mione_bust.glb')
o=next(o for o in bpy.data.objects if o.type=='MESH');me=o.data
n=len(me.vertices);v=np.empty(n*3);me.vertices.foreach_get('co',v);v=v.reshape(-1,3)
M=np.array(o.matrix_world);v=v@M[:3,:3].T+M[:3,3]
a=me.color_attributes['Color'];print('色',a.domain,a.data_type,len(a.data))
c=np.empty(len(a.data)*4,np.float32);a.data.foreach_get('color',c);c=c.reshape(-1,4)[:,:3]
if a.domain=='CORNER':
    li=np.empty(len(me.loops),int);me.loops.foreach_get('vertex_index',li);q=np.zeros((n,3));q[li]=c;c=q
c=np.where(c<=.0031308,c*12.92,1.055*np.maximum(c,1e-6)**(1/2.4)-.055)
f=np.empty(len(me.polygons)*3,int);me.polygons.foreach_get('vertices',f);f=f.reshape(-1,3)
K=.311;P=np.stack([v[:,0]*K,v[:,1]*K,1.3475+(v[:,2]-.134)*K],1)
np.savez(S+'/bust.npz',v=P,f=f,c=c)
print('範圍',P.min(0).round(3),P.max(0).round(3))
mid=(np.abs(P[:,0])<.004)&(P[:,1]<0)
for z in np.arange(1.33,1.56,.01):
    k=mid&(np.abs(P[:,2]-z)<.004)
    if k.any():i=np.where(k)[0][np.argmin(P[k,1])];print(f'z {z:.2f} 前緣 {P[i,1]:.4f} 色 {(c[i]*255).round()}')
