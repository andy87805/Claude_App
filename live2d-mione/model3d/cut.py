from PIL import Image, ImageDraw, ImageFilter
import numpy as np
for n in ('bust','full'):
    im=Image.open(f'in/{n}.png').convert('RGB'); f=im.copy()
    for p in ((0,0),(1399,0),(0,1399),(1399,1399)): ImageDraw.floodfill(f,p,(255,0,255),thresh=26)
    a=np.where((np.array(f)==[255,0,255]).all(-1),0,255).astype('uint8')
    a=Image.fromarray(a).filter(ImageFilter.MedianFilter(5)).filter(ImageFilter.GaussianBlur(1)); im.putalpha(a); im.save(f'in/{n}_rgba.png')
    bg=Image.new('RGBA',im.size,(120,160,120,255)); bg.alpha_composite(im); bg.resize((700,700)).save(f'out/{n}_chk.png')
a,b=[Image.open(f'out/{n}_chk.png').convert('RGB') for n in ('bust','full')]; o=Image.new('RGB',(1400,700)); o.paste(a,(0,0)); o.paste(b,(700,0)); o.save('out/chk.png')
# 髮絲圈起來的白色空隙：只在頭髮外圍（不含毛衣、外套白邊、鞋子）挖掉
from skimage.measure import label, regionprops
im=Image.open('in/bust_rgba.png'); A=np.array(im); rgb=A[...,:3].astype(int); w=(rgb.min(-1)>246)&(A[...,3]>200); L=label(w); a=A[...,3].copy()
for r in regionprops(L):
    y,x=r.centroid
    if r.area>250 and (x<470 or x>930) and y>300: a[L==r.label]=0; print('挖空',int(x),int(y),int(r.area))
A[...,3]=np.array(Image.fromarray(a).filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(1))); Image.fromarray(A).save('in/bust2_rgba.png')
bg=Image.new('RGBA',im.size,(120,160,120,255)); bg.alpha_composite(Image.fromarray(A)); bg.resize((700,700)).convert('RGB').save('out/bust2_chk.png')
