# 用法：prev.py 模型 輸出.png [縮放] [中心高度偏移比例]；四個方向的素模
import bpy,sys,math,mathutils
a=sys.argv[1:]; src,out=a[:2]; Z=float(a[2]) if len(a)>2 else 1; H=float(a[3]) if len(a)>3 else 0
bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=src)
S=bpy.context.scene; S.render.engine='CYCLES'; S.cycles.device='CPU'; S.cycles.samples=24; S.cycles.use_denoising=True; S.cycles.max_bounces=2; S.render.resolution_x=S.render.resolution_y=700; S.render.threads_mode='FIXED'; S.render.threads=4; S.view_settings.view_transform='Standard'
W=bpy.data.worlds.new('w'); S.world=W; W.use_nodes=True; W.node_tree.nodes['Background'].inputs[0].default_value=(.72,.74,.78,1)
ms=[o for o in S.objects if o.type=='MESH']; mt=bpy.data.materials.new('m'); mt.use_nodes=True; (lambda n,t:(setattr(n,'attribute_name','Color') if False else None, t.links.new(n.outputs['Color'],t.nodes['Principled BSDF'].inputs['Base Color'])))(mt.node_tree.nodes.new('ShaderNodeVertexColor'),mt.node_tree); mt.node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value=.6
for o in ms: o.data.materials.clear(); o.data.materials.append(mt); o.data.polygons.foreach_set('use_smooth',[True]*len(o.data.polygons))
P=[o.matrix_world@mathutils.Vector(c) for o in ms for c in o.bound_box]
lo=mathutils.Vector([min(p[i] for p in P) for i in range(3)]); hi=mathutils.Vector([max(p[i] for p in P) for i in range(3)]); c=(lo+hi)/2; r=max(hi-lo); c.z+=H*r
cam=bpy.data.objects.new('c',bpy.data.cameras.new('c')); S.collection.objects.link(cam); S.camera=cam; cam.data.type='ORTHO'; cam.data.ortho_scale=r*1.05/Z
L=bpy.data.objects.new('l',bpy.data.lights.new('l','SUN')); L.data.energy=1.5; L.data.angle=.1; S.collection.objects.link(L)
for i,g in enumerate((0,40,90,180)):
    g=math.radians(g); d=mathutils.Vector((math.sin(g),-math.cos(g),0.05)); cam.location=c+d*r*3; cam.rotation_euler=(-d).to_track_quat('-Z','Y').to_euler()
    e=mathutils.Vector((math.sin(g-.7),-math.cos(g-.7),.8)); L.rotation_euler=(-e).to_track_quat('-Z','Y').to_euler(); S.render.filepath=f'{out}.{i}.png'; bpy.ops.render.render(write_still=True)
from PIL import Image
o=Image.new('RGB',(2800,700))
for i in range(4): o.paste(Image.open(f'{out}.{i}.png').convert('RGB'),(700*i,0))
o.save(out)
