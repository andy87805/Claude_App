import numpy as np, math
from PIL import Image, ImageDraw, ImageFilter
k=1400/900
# 身體：清掉紫色殘邊，補平腋下與肩線
im=Image.open('in/body_rgba.png'); A=np.array(im).astype(int); r,g,b,a=[A[...,i] for i in range(4)]
yy,xx=np.mgrid[:1400,:1400]; z=(a>60)&(yy<420*1)&((xx<530)|(xx>860))&(r>g+14)&(b>g+18)&(r<235); z=np.array(Image.fromarray((z*255).astype('uint8')).filter(ImageFilter.MaxFilter(7)))>0
A[z&(yy<400)]=[52,64,102,255]; im=Image.fromarray(A.astype('uint8'))
SS=3; o=Image.new('RGBA',(1400*SS,1400*SS)); d=ImageDraw.Draw(o)
for m in (0,1):
    f=lambda x,y:((900-x if m else x)*k*SS,y*k*SS)
    q=[(536,120),(556,136),(600,166),(640,196),(660,240),(642,270),(606,250),(575,232),(551,226),(545,200)]
    d.polygon([f(*p) for p in q],fill=(51,63,100,255)); d.line([f(*p) for p in q[5:9]],fill=(24,28,48,255),width=7); d.line([f(*p) for p in q[:4]],fill=(24,28,48,255),width=7)
o=o.resize((1400,1400),Image.LANCZOS); new=im.copy(); new.alpha_composite(o); new.save('in/body2_rgba.png')
# 頭髮：後髮往下補成一束一束、尾端捲起
h=Image.open('in/head_rgba.png'); o=Image.new('RGBA',(2800,2800)); d=ImageDraw.Draw(o); rng=np.random.default_rng(4); K=k*2
stops=[(560,(196,120,122)),(640,(205,128,140)),(720,(180,135,175)),(800,(158,150,205)),(840,(168,166,222))]
def colr(y,s): return tuple(int(np.interp(y,[t[0] for t in stops],[t[1][i] for t in stops])*s) for i in range(3))+(255,)
order=list(range(12)); rng.shuffle(order)
for j in order:
    x0=1140-900+ (j+.5)*(1570-1140)/12; L=790+rng.uniform(-22,30); ph=rng.uniform(0,6.28); w0=27; s=rng.uniform(.9,1.05); cx=[]; ys=np.linspace(545,L,90)
    for y in ys: t=(y-545)/(L-545); cx.append((x0+(x0-455)*.10*t+math.sin(ph+t*5.2)*9*t, w0*(1-max(0,(t-.45)/.55)**1.7)+1))
    for pad,dark in ((2.2,1),(0,0)):
        for (c,w),y in zip(cx,ys):
            R=(w+pad)*K; d.ellipse([c*K-R,y*K-R*.6,c*K+R,y*K+R*.6],fill=(110,58,84,255) if dark else colr(y,s))
o=o.resize((1400,1400),Image.LANCZOS); o.alpha_composite(h); o.save('in/head2_rgba.png')
s=Image.new('RGB',(1800,900))
for i,n in enumerate(('body2','head2')):
    q=Image.open(f'in/{n}_rgba.png'); bg=Image.new('RGBA',q.size,(120,160,120,255)); bg.alpha_composite(q); s.paste(bg.resize((900,900)).convert('RGB'),(900*i,0))
s.save('out/inputs.png')
