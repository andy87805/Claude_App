# 把掃描植物用 Cycles 在固定太陽＋HDRI 天空下，從 N 個方位角算成「已打光」的貼片（線性 RGBA，預乘）
import bpy,sys,os,math,random,time,numpy as np
from mathutils import Vector
R=os.getcwd()
SUN_AZ,SUN_EL=62.0,36.0      # three.js: x=cosEl*sinAz, z=cosEl*cosAz
HDR='kloofendal_48d_partly_cloudy_puresky'; U_SUN=0.595; SUN_E=11.0; SUN_COL=(1.0,0.95,0.86)
a,e=math.radians(SUN_AZ),math.radians(SUN_EL)
S3=(math.cos(e)*math.sin(a),math.sin(e),math.cos(e)*math.cos(a)); SB=Vector((S3[0],-S3[2],S3[1]))
SPEC={ # name:(file, objs, scale, W, H, cw, ch, camElevDeg, mode)
 'firA':('fir_tree_01',['fir_tree_01_a_LOD0'],1,7.2,19.6,256,640,2),
 'firB':('fir_tree_01',['fir_tree_01_b_LOD0'],1,7.2,19.6,256,640,2),
 'firC':('fir_tree_01',['fir_tree_01_c_LOD0'],1,7.2,19.6,256,640,2),
 'firS':('fir_sapling_medium',['fir_sapling_medium_a_LOD0'],1.55,8.6,14.4,256,640,2),
 'broadA':('tree_small_02',['tree_small_02_LOD0'],2.2,10.6,10.6,512,512,2),
 'broadB':('island_tree_01',['island_tree_01_LOD0'],2.0,11.4,11.4,512,512,2),
 'bushA':('shrub_02',['shrub_02_a_LOD0','shrub_02_b_LOD0','shrub_02_c_LOD0','shrub_02_d_LOD0'],1.25,4.2,2.1,512,256,5),
 'grassA':('grass_medium_01',['grass_medium_01_mid_a_LOD0','grass_medium_01_mid_b_LOD0','grass_medium_01_tall_a_LOD0','grass_medium_01_tall_b_LOD0','grass_medium_01_tall_c_LOD0','grass_medium_01_large_b_LOD1'],1.5,2.4,0.8,512,170,8),
 'grassB':('grass_medium_02',['grass_medium_02_a','grass_medium_02_b','grass_medium_02_c','grass_medium_02_d','grass_medium_02_e'],1.3,2.4,0.8,512,170,8),
}
def run(name,views,spp,only=None):
    f,objs,sc,W,H,cw,ch,ce=SPEC[name]
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s=bpy.context.scene
    with bpy.data.libraries.load(f'{R}/dl/{f}/{f}.blend') as (src,dst): dst.objects=[o for o in objs]
    srcs=[o for o in dst.objects if o]
    rng=random.Random(5); inst=[]
    if name.startswith('grass'):
        for i in range(420):
            r=1.0*math.sqrt(rng.random()); t=rng.random()*6.283
            o=rng.choice(srcs); q=bpy.data.objects.new('i',o.data); q.location=(r*math.cos(t),r*math.sin(t)*0.55,0)
            q.rotation_euler=(rng.uniform(-.15,.15),rng.uniform(-.15,.15),rng.random()*6.283); k=sc*rng.uniform(.75,1.25)*(1.15-0.5*r); q.scale=(k,)*3; inst.append(q)
    elif name.startswith('bush'):
        for i in range(9):
            o=srcs[i%len(srcs)]; q=bpy.data.objects.new('i',o.data); q.location=(rng.uniform(-1.25,1.25),rng.uniform(-.8,.8),0); q.rotation_euler=(0,0,rng.random()*6.283); k=sc*rng.uniform(.75,1.15); q.scale=(k,)*3; inst.append(q)
    else:
        o=srcs[0]; q=bpy.data.objects.new('i',o.data); q.scale=(sc,)*3; inst.append(q)
        if name=='firB': q.rotation_euler=(0,0,1.7)
        if name=='firC': q.rotation_euler=(0,0,3.4)
    for q in inst: s.collection.objects.link(q)
    # 地面（只提供反射光，鏡頭看不到）
    bpy.ops.mesh.primitive_plane_add(size=300); g=bpy.context.object; g.visible_camera=False
    m=bpy.data.materials.new('g'); m.use_nodes=True; m.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value=(.09,.11,.045,1); m.node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value=1; g.data.materials.append(m)
    # 太陽與天空
    L=bpy.data.lights.new('sun','SUN'); L.energy=SUN_E; L.color=SUN_COL; L.angle=math.radians(.7); lo=bpy.data.objects.new('sun',L); s.collection.objects.link(lo)
    lo.rotation_mode='QUATERNION'; lo.rotation_quaternion=SB.to_track_quat('Z','Y')
    w=bpy.data.worlds.new('w'); s.world=w; w.use_nodes=True; nt=w.node_tree; bg=nt.nodes['Background']
    env=nt.nodes.new('ShaderNodeTexEnvironment'); env.image=bpy.data.images.load(f'{R}/dl/hdri/{HDR}.hdr')
    mp=nt.nodes.new('ShaderNodeMapping'); tc=nt.nodes.new('ShaderNodeTexCoord'); th=math.atan2(SB.y,SB.x)
    mp.inputs['Rotation'].default_value=(0,0,2*math.pi*(1-U_SUN)-th)
    # 太陽另外算：把天空貼圖裡的太陽夾到 6
    cl=nt.nodes.new('ShaderNodeVectorMath'); cl.operation='MINIMUM'; cl.inputs[1].default_value=(6,6,6)
    nt.links.new(tc.outputs['Generated'],mp.inputs[0]); nt.links.new(mp.outputs[0],env.inputs[0]); nt.links.new(env.outputs[0],cl.inputs[0]); nt.links.new(cl.outputs[0],bg.inputs[0])
    c=bpy.data.cameras.new('c'); c.type='ORTHO'; cam=bpy.data.objects.new('c',c); s.collection.objects.link(cam); s.camera=cam
    c.ortho_scale=max(W,H); c.clip_end=500; s.render.resolution_x=cw; s.render.resolution_y=ch; s.render.pixel_aspect_x=(W/cw)/(H/ch) if (W/cw)>(H/ch) else 1; s.render.pixel_aspect_y=(H/ch)/(W/cw) if (H/ch)>(W/cw) else 1
    s.render.engine='CYCLES'; cy=s.cycles; cy.samples=spp; cy.use_denoising=True; cy.max_bounces=6; cy.transparent_max_bounces=24; cy.diffuse_bounces=3; cy.transmission_bounces=4; cy.sample_clamp_indirect=4
    s.render.film_transparent=True; s.render.use_persistent_data=True; s.render.image_settings.file_format='OPEN_EXR'; s.render.image_settings.color_mode='RGBA'; s.render.image_settings.color_depth='16'; s.view_settings.view_transform='Raw' if False else 'Standard'
    for v in (only if only is not None else range(views)):
        ph=2*math.pi*v/views; el=math.radians(ce); d=Vector((math.sin(ph)*math.cos(el),-math.cos(ph)*math.cos(el),math.sin(el)))
        cam.location=Vector((0,0,H/2-0.01*H))+d*100; cam.rotation_mode='QUATERNION'; cam.rotation_quaternion=d.to_track_quat('Z','Y')
        s.render.filepath=f'{R}/bake/{name}_{v:02d}.exr'; t=time.time(); bpy.ops.render.render(write_still=True); print('TILE',name,v,round(time.time()-t,1),flush=True)
if __name__=='__main__':
    n=sys.argv[1].split(','); V=int(sys.argv[2]); spp=int(sys.argv[3]); only=[int(x) for x in sys.argv[4].split(',')] if len(sys.argv)>4 else None
    for x in n: run(x,V,spp,only)
