# 由 2D 圖層組出兩張 3D 輸入圖：身體（手臂張開）與頭髮
import json, numpy as np
from PIL import Image, ImageDraw, ImageFilter
R='/home/user/mione/live2d-mione/character/mione/'; rig=json.load(open(R+'rig.json')); S=2; W,H=864*S,1152*S
P={p['id']:p for p in rig['parts']}
print({k:(P[k]['zIndex'],P[k]['bounds'],P[k]['pivot']) for k in ('arm_L','arm_R','back_hair','face_base','jacket_torso','skirt_pleated','body_inner','hair_side_L','hairpin','ear_L')})
def layer(i):
    p=P[i]; b=p['bounds']; im=Image.open(R+p['src'].replace('./','')).convert('RGBA').resize((round(b['w']*S),round(b['h']*S)),Image.LANCZOS); c=Image.new('RGBA',(W+1200,H)); c.paste(im,(round(b['x']*S)+600,round(b['y']*S))); return c
def stack(ids,mod={}):
    o=Image.new('RGBA',(W+1200,H))
    for i in sorted(ids,key=lambda i:P[i]['zIndex']): o.alpha_composite(mod.get(i,lambda x:x)(layer(i)))
    return o
A=35
def rot(cx,cy,a): return lambda im: im.rotate(a,Image.BICUBIC,center=(cx*S+600,cy*S))
al,ar=P['arm_L']['bounds'],P['arm_R']['bounds']
body=stack(['skirt_pleated','body_inner','jacket_torso','collar_bow','ribbon_neck','arm_L','arm_R'],{'arm_L':rot(al['x']+al['w']*.14,al['y']+al['h']*.09,A),'arm_R':rot(ar['x']+ar['w']*.86,ar['y']+ar['h']*.09,-A)})
hid=[i for i in P if i.startswith(('hair','back_hair','face_base','nose','brow','blush','ear')) or i=='mouth_closed' or (i.startswith('eye') and not any(k in i for k in('closed','starry')))]
head=stack(hid)
def save(o,n,pad=60):
    bb=o.getchannel('A').point(lambda v:255*(v>40)).getbbox(); c=o.crop(bb); m=max(c.size)+2*pad; q=Image.new('RGBA',(m,m)); at=((m-c.width)//2,(m-c.height)//2); q.paste(c,at); k=1400/m; q.resize((1400,1400),Image.LANCZOS).save(f'in/{n}_rgba.png')
    # 輸入圖像素 → 畫布座標： canvas = px/k/S + off
    json.dump(dict(scale=1/k/S,ox=(bb[0]-600-at[0])/S,oy=(bb[1]-at[1])/S),open(f'in/{n}.json','w'))
    bg=Image.new('RGBA',(1400,1400),(120,160,120,255)); bg.alpha_composite(q.resize((1400,1400))); return bg.resize((900,900)).convert('RGB')
o=Image.new('RGB',(1800,900)); o.paste(save(body,'body'),(0,0)); o.paste(save(head,'head'),(900,0)); o.save('out/inputs.png')
