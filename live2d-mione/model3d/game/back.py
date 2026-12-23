# 由正面圖補畫身體背面：外套背片、連帽、靴子後跟
import numpy as np
from PIL import Image, ImageFilter
from scipy.ndimage import gaussian_filter, gaussian_filter1d
exec(open('work/compose.py').read().split("A=35")[0].split("print(")[0]+"\n"+"def layer(i):"+open('work/compose.py').read().split("def layer(i):")[1].split("A=35")[0])
import json
J=json.load(open('in/body.json')); 
def inp(im): # 畫布座標圖層 → 輸入圖座標
    k=1/(J['scale']*S); return im.transform((1400,1400),Image.AFFINE,(1/k,0,J['ox']*S+600,0,1/k,J['oy']*S),Image.BICUBIC)
F=np.array(Image.open('in/body2_rgba.png')).astype(float); O=F.copy(); jac=np.array(inp(layer('jacket_torso')))[...,3]>120
yy,xx=np.mgrid[:1400,:1400]; rng=np.random.default_rng(1)
navy=np.array([58,70,110.]); hem=np.array([232,226,232.]); rows=np.where(jac.any(1))[0]; y0,y1=rows[0],rows[-1]
hemtop=y1-52
for y in range(y0,y1+1):
    xs=np.where(jac[y])[0]; a,b=xs[0],xs[-1]; u=np.linspace(-1,1,b-a+1); sh=1-.20*np.abs(u)**3
    c=navy if y<hemtop else hem; col=c[None]*sh[:,None]
    if y>=hemtop: col*= .97+.03*np.cos(np.arange(b-a+1)/6)[:,None]
    if abs(y-hemtop)<2: col*=.6
    if y<hemtop and y>y0+90: col[np.abs(np.arange(a,b+1)-(a+b)/2)<1.4]*=.72   # 背中縫線
    O[y,a:b+1,:3]=col; O[y,a:b+1,3]=255
neck=(yy<y0+4)&(F[...,3]>100); O[neck]=F[neck]
# 靴子：鞋帶換成鞋面的米白
boot=yy>1165; f=F[...,:3]; lace=boot&(yy<1318)&(F[...,3]>100)&(f.min(-1)<200); band=lace&(yy<1192)
O[lace&~band,:3]=[236,230,222]; O[band,:3]=[62,74,112]
O[...,:3]=np.where((boot&(yy<1318))[...,None],np.stack([gaussian_filter(O[...,i],2) for i in range(3)],-1),O[...,:3])
Image.fromarray(O.clip(0,255).astype('uint8')).save('in/body2_back.png')
# 正面的上臂補色也換成一致的深藍、柔化邊
G=F.copy(); flat=(np.abs(f-np.array([51,63,100])).sum(-1)<22)&(F[...,3]>200); print('平塗',flat.sum()); G[flat,:3]=navy; sleeve=gaussian_filter(flat.astype(float),4)>.15
b=np.stack([gaussian_filter(G[...,i],3) for i in range(3)],-1); G[...,:3]=np.where((sleeve&(F[...,3]>250)&(f.sum(-1)>150))[...,None],b,G[...,:3]); Image.fromarray(G.clip(0,255).astype('uint8')).save('in/body2_front.png')
s=Image.new('RGB',(1800,900))
for i,n in enumerate(('front','back')):
    q=Image.open(f'in/body2_{n}.png'); bg=Image.new('RGBA',q.size,(120,160,120,255)); bg.alpha_composite(q); s.paste(bg.resize((900,900)).convert('RGB'),(900*i,0))
s.save('out/inputs.png')
