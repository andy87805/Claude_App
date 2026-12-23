import bpy,sys
src,out,n=sys.argv[1],sys.argv[2],int(sys.argv[3]); bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=src)
o=[o for o in bpy.context.scene.objects if o.type=='MESH'][0]; bpy.context.view_layer.objects.active=o; o.select_set(True)
m=o.modifiers.new('d','DECIMATE'); m.ratio=n/len(o.data.polygons); bpy.ops.object.modifier_apply(modifier='d'); o.data.polygons.foreach_set('use_smooth',[True]*len(o.data.polygons)); o.name=o.data.name='mione_bust'
print('面',len(o.data.polygons),[a.name for a in o.data.color_attributes]); bpy.ops.export_scene.gltf(filepath=out,export_vertex_color='ACTIVE',export_all_vertex_colors=True)
