import sys,math,bpy,numpy as np;from mathutils import Vector
def gpu(samples=24):
    sc=bpy.context.scene;sc.render.engine='CYCLES';pr=bpy.context.preferences.addons['cycles'].preferences;pr.compute_device_type='OPTIX';pr.get_devices()
    for d in pr.devices:d.use=d.type=='OPTIX'
    sc.cycles.device='GPU';sc.cycles.samples=samples;sc.cycles.use_denoising=True;sc.view_settings.view_transform='Standard'
def mesh(name,v,f):
    """v：公分、Y 向上 → Blender 公尺、Z 向上"""
    me=bpy.data.meshes.new(name);v=np.asarray(v,float)/100;v=np.stack([v[:,0],-v[:,2],v[:,1]],1)
    me.from_pydata(v.tolist(),[],np.asarray(f).tolist());me.polygons.foreach_set('use_smooth',np.ones(len(f),bool));o=bpy.data.objects.new(name,me);bpy.context.scene.collection.objects.link(o);return o
