import bpy,sys,os,math,numpy as np,random
from mathutils import Vector,noise
B='/home/user/Claude_App/racing/blender'; sys.path.insert(0,B); sys.dont_write_bytecode=True
bpy.ops.wm.read_factory_settings(use_empty=True)
def mat(n,c):
    m=bpy.data.materials.new(n); m.use_nodes=True; m.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value=(*c,1); return m
M={k:mat(k,c) for k,c in dict(GloveBack=(.03,.04,.08),GlovePalm=(.45,.42,.37),GloveTrim=(.7,.22,.03),Suit=(.02,.03,.07)).items()}
def catmull(P,n=10):
    P=[Vector(p[:3]).to_4d()*0+Vector((*p[:3],p[3])) for p in P]; P=[P[0]*2-P[1]]+P+[P[-1]*2-P[-2]]; o=[]
    for i in range(1,len(P)-2):
        for k in range(n):
            t=k/n; a,b,c,d=P[i-1:i+3]; o.append(.5*((2*b)+(c-a)*t+(2*a-5*b+4*c-d)*t*t+(3*b-a-3*c+d)*t**3))
    o.append(P[-2]); return o
def tube(P,name,seg=20,flat=1.0,cap=True,n=10):
    pts=catmull(P,n); V=[];F=[]; up=Vector((0,0,1)); prev=None
    for i,p in enumerate(pts):
        q=pts[min(i+1,len(pts)-1)]-pts[max(i-1,0)]; t=Vector(q[:3]).normalized()
        a=(prev-t*prev.dot(t)) if prev else (up-t*up.dot(t) if abs(t.z)<.9 else Vector((1,0,0))-t*t.x); a.normalize(); prev=a; b=t.cross(a)
        for k in range(seg):
            g=2*math.pi*k/seg; V.append(Vector(p[:3])+(a*math.cos(g)*flat+b*math.sin(g))*p[3])
    for i in range(len(pts)-1):
        for k in range(seg): F.append((i*seg+k,i*seg+(k+1)%seg,(i+1)*seg+(k+1)%seg,(i+1)*seg+k))
    n0=len(pts)
    for e,sg in ((0,-1),(n0-1,1)): # 半球端蓋
        p=pts[e]; q=(pts[1]-pts[0]) if e==0 else (pts[-1]-pts[-2]); t=Vector(q[:3]).normalized()*sg; V.append(Vector(p[:3])+t*p[3]*.8); c=len(V)-1
        for k in range(seg): F.append((e*seg+k,e*seg+(k+1)%seg,c) if sg>0 else (e*seg+(k+1)%seg,e*seg+k,c))
    me=bpy.data.meshes.new(name); me.from_pydata(V,[],F); o=bpy.data.objects.new(name,me); bpy.context.scene.collection.objects.link(o); return o
def join(L,n):
    bpy.ops.object.select_all(action='DESELECT')
    for o in L: o.select_set(True)
    bpy.context.view_layer.objects.active=L[0]; bpy.ops.object.join(); L[0].name=n; return L[0]
def mod(o,t,**k):
    m=o.modifiers.new(t,t)
    for a,b in k.items(): setattr(m,a,b)
    bpy.context.view_layer.objects.active=o; bpy.ops.object.modifier_apply(modifier=m.name)
def glove(s,name):
    X=lambda P:[(x*s,y,z,r) for x,y,z,r in P]; L=[]
    # 四指：從掌指關節繞過外側、包到方向盤後面
    for i,(z,l,r) in enumerate(((.040,1.0,.0118),(.014,1.08,.0124),(-.012,1.03,.012),(-.036,.88,.0108))):
        L.append(tube(X([(.168,-.052,z*.92,r*1.15),(.184,-.022,z*1.02,r*1.14),(.182,.012,z,r*1.02),(.160,.036,z*.98,r),(.160-.045*l,.040,z*.95,r*.88)]),'f'))
    # 拇指：扣在朝駕駛的一面
    L.append(tube(X([(.158,-.075,-.012,.017),(.146,-.066,.020,.0155),(.128,-.046,.046,.0135),(.106,-.036,.060,.0115)]),'t'))
    # 手掌、掌背與手腕
    L.append(tube(X([(.176,-.120,-.070,.030),(.170,-.094,-.040,.034),(.164,-.068,-.008,.036),(.166,-.052,.020,.028)]),'p',flat=.86))
    L.append(tube(X([(.168,-.072,-.030,.028),(.169,-.058,.004,.029),(.169,-.054,.034,.022)]),'p2'))
    # 袖口
    L.append(tube(X([(.186,-.158,-.098,.041),(.181,-.138,-.084,.0405),(.177,-.121,-.071,.036)]),'c',flat=.9))
    o=join(L,name); mod(o,'REMESH',mode='VOXEL',voxel_size=.0026); mod(o,'SMOOTH',factor=.5,iterations=7)
    me=o.data; me.update()
    for v in me.vertices:
        p=v.co; q=Vector((p.x*s,p.y,p.z)); n=v.normal
        d=noise.noise(p*55)*.0011+noise.noise(p*130+Vector((3,1,7)))*.0007
        d+=-.0016*max(0,1-abs(math.sin((q.y+q.z*.35)*150+noise.noise(p*30)*2.2))*3)*(1 if q.y<-.045 else .35)     # 皺褶
        for yy in (-.030,.022): d-=.0013*max(0,1-abs(q.y-yy)/.0022) if q.x>.17 else 0                 # 指節縫線
        v.co=p+n*d
    mod(o,'DECIMATE',ratio=min(1,15000/len(me.polygons)))
    for k in ('GloveBack','GlovePalm','GloveTrim'): o.data.materials.append(M[k])
    for p in o.data.polygons:
        c=p.center; x=c.x*s; n=p.normal
        d=c.y+c.z*.6
        p.material_index=2 if -.199<d<-.187 or (x>.177 and -.05<c.y<.004 and -.02<c.z<.03 and False) else 1 if (c.y>.0 and x<.176) or (c.y>-.05 and x<.135) else 0; p.use_smooth=True
    return o
def arm(name):
    # 前臂：沿 +Y 從手腕 (0) 到手肘 (0.36)，遊戲裡再用 IK 對準
    o=tube([(0,-.02,0,.041),(0,.03,0,.044),(0,.12,0,.053),(0,.24,0,.060),(0,.36,0,.064),(0,.44,0,.066)],name,seg=72,n=26)
    me=o.data; me.update()
    for v in me.vertices:
        p=v.co; a=math.atan2(p.z,p.x); y=p.y
        w=noise.noise(Vector((math.cos(a)*1.3,y*13,math.sin(a)*1.3)))
        d=.0065*w+.0042*(1-abs(math.sin(y*62+2.4*math.sin(a*1.0+y*9)+w*3)))**2*(0.35+0.65*max(0,noise.noise(Vector((math.cos(a),y*5,math.sin(a)+4)))+.5))
        d+=.0016*noise.noise(p*70)
        v.co=p+v.normal*d
    me.materials.append(M['Suit'])
    for p in me.polygons: p.use_smooth=True
    return o
glove(1,'Glove_R'); glove(-1,'Glove_L'); arm('Forearm')
print({o.name:len(o.data.polygons) for o in bpy.data.objects})
out=os.path.abspath('web/assets/real/hands.glb')
bpy.ops.export_scene.gltf(filepath=out,export_format='GLB',export_apply=True,export_yup=True,export_materials='EXPORT',export_draco_mesh_compression_enable=True,export_draco_position_quantization=16,export_draco_normal_quantization=10)
sys.argv=['x','--convert','/dev/null']
src=open(B+'/export_web.py').read(); src=src[src.index('def glb_to_json'):src.index('if __name__')]; exec(src); print(glb_to_json(out)); os.remove(out)
# 預覽
s=bpy.context.scene; w=bpy.data.worlds.new('w'); s.world=w; w.use_nodes=True; w.node_tree.nodes['Background'].inputs[0].default_value=(.6,.7,.9,1)
l=bpy.data.lights.new('s','SUN'); l.energy=4; lo=bpy.data.objects.new('s',l); lo.rotation_euler=(.7,.5,0); s.collection.objects.link(lo)
bpy.data.objects['Forearm'].hide_render=True
wh=tube([(.125,0,-.07,.022),(.14,0,0,.022),(.13,0,.07,.022)],'wh'); c=bpy.data.cameras.new('c'); c.lens=60; co=bpy.data.objects.new('c',c); co.location=(0,-.55,.22); co.rotation_euler=(Vector((0,-.02,0))-co.location).to_track_quat('-Z','Y').to_euler(); s.collection.objects.link(co); s.camera=co
s.render.engine='CYCLES'; s.cycles.samples=24; s.render.resolution_x=900; s.render.resolution_y=500; s.render.filepath=os.path.abspath('look/hands.png'); bpy.ops.render.render(write_still=True)
