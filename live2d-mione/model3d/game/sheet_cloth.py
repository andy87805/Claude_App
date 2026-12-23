# 四視圖的背面布料 → mione_body.png 中間那一格（背面）
# python sheet_cloth.py 原本的 mione_body.png 輸出.png
import os,sys,numpy as np
from PIL import Image
from scipy.ndimage import label,distance_transform_edt,gaussian_filter,map_coordinates
from scipy.interpolate import PchipInterpolator
HERE=os.path.dirname(os.path.abspath(__file__)); src=open(os.path.join(HERE,'sheet_hair.py')).read(); i=src.index('def comb('); j=src.index('def save(',i); exec(src[i:j])
S=os.path.join(HERE,'..','..','art','turnaround.jpg'); ORIG,OUT=sys.argv[1:3]
C,P=.1567,.2395; a=np.array(Image.open(S).convert('RGB')).astype(float)[:, 1000:1290]; H,W=a.shape[:2]; lum=a.mean(2); sat=a.max(2)-a.min(2)
l,_=label((lum>188)&(sat<20)); bg=np.isin(l,[l[y,x-1000] for y,x in ((560,1150),(560,1050),(560,1250),(700,1149),(700,1050),(700,1250),(520,1149),(600,1149)) if l[y,x-1000]>0])
Y,X=np.mgrid[0:H,0:W]; hw=np.interp(Y,[335,424,428,449,455,490,498,500],[76,83,85,85,79,83,83,60]); ok=~bg&(np.abs(X+1000-1147.5)<hw)&(Y>338)&(Y<720)
ok=distance_transform_edt(ok)>2.0
# 每一列左右延伸，不沾到描線與背景
f=a.copy(); idx=distance_transform_edt(~ok,sampling=(6,1),return_indices=True)[1]; f=a[idx[0],idx[1]]
for y0,y1,sg in ((338,404,9),(499,636,14)):  # 輪廓以外是延伸出去的顏色，上下抹平才不會有橫紋
    soft=np.stack([gaussian_filter(f[y0:y1,:,c],(sg,.1),mode='nearest') for c in range(3)],-1); q=gaussian_filter((~ok[y0:y1]).astype(float),1.5)[...,None]; f[y0:y1]=f[y0:y1]*(1-q)+soft*q
K=3; big=np.array(Image.fromarray(f.astype('uint8')).resize((W*K,H*K),3)).astype(float); big=comb(big,7,1); big+= (big-np.stack([gaussian_filter(big[...,c],2.5) for c in range(3)],-1))*.6
o=np.array(Image.open(ORIG).convert('RGB')).astype(float); h_,w_=1380,960; py,px=np.mgrid[0:h_,0:w_]; x=(px/1.5+112-432)*C-.9; h=(1114-(py/1.5+205))*C
h=h+2.0*np.clip(np.abs(x)/21,0,1)**2*np.interp(h,[52,58,72,84],[0,1,1,0])      # 兩側的衣擺比正後方低一點
rows=PchipInterpolator([-6,0,3.4,12,17.5,52,57.2,69,74.5,96],[735,720,704,660,639,506,498,451.5,429.5,340]); r=rows(h)
new=np.stack([map_coordinates(big[...,c],[r*K,(1147.5-(x+.0)/P-1000)*K],order=1,mode='nearest') for c in range(3)],-1)
back=o[:,960:1920]; front=o[:,:960]
def match(sel,ref):  # 顏色對齊正面的布料
    g=np.median(ref,0)/np.maximum(np.median(new[sel],0),1); new[sel]*=g; print(g.round(2))
match((h>74.6),np.array([[50.,60,86]]))
sk=front[(np.abs(x)<6)&(h>56)&(h<66)]; match((h<=69)&(h>57.4),sk)
dark=front[int(((1114-51/C)-205)*1.5),int(((7+.9)/C+432-112)*1.5)]; t=np.clip((h-43)/7,0,1)[...,None]*(h<56.5)[...,None]; new=new*(1-t)+dark*t  # 大腿往裙子裡漸暗
k=np.clip((95-h)/12,0,1)[...,None]; o[:,960:1920]=back*(1-k)+new*k
Image.fromarray(o.clip(0,255).astype('uint8')).save(OUT)
