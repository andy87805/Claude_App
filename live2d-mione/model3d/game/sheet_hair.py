# 四視圖與立繪圖層 → 遊戲頭髮素材
# python sheet_hair.py 遊戲的 blender/sculpt 資料夾
import json,os,sys,numpy as np
from PIL import Image,ImageDraw
from scipy.ndimage import binary_closing,binary_opening,label,distance_transform_edt,gaussian_filter
ROOT=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','..'); S=os.path.join(ROOT,'art','turnaround.jpg'); OUT=os.path.join(sys.argv[1],''); K=5
a=np.array(Image.open(S).convert('RGB')).astype(float); H,W=a.shape[:2]; o=np.array(Image.open(os.path.join(ROOT,'art','turnaround_bg.png')))>127
r,g,b=a[...,0],a[...,1],a[...,2]; lum=a.mean(2); sat=a.max(2)-a.min(2)
bg=(lum>232)&(sat<22); fg=~(o|bg)
for y in (163,164,186,187): fg[y]=fg[y]&((sat[y]>24)|(lum[y]<150))
navy=(b>r+4)&(lum<118)
def big(m,n=60):
    l,_=label(m); s=np.bincount(l.ravel()); return m&(s[l]>n)
def comb(c,n=11,times=2):
    # 沿著髮絲方向抹平：低解析圖放大後的鋸齒會消失，線條保持清楚
    from scipy.ndimage import map_coordinates
    h,w=c.shape[:2]; Y,X=np.mgrid[0:h,0:w].astype(float)
    for _ in range(times):
        g=gaussian_filter(c.mean(2),2.0); gy,gx=np.gradient(g); jxx,jyy,jxy=[gaussian_filter(q,6) for q in (gx*gx,gy*gy,gx*gy)]
        th=.5*np.arctan2(2*jxy,jxx-jyy)+np.pi/2; dx,dy=np.cos(th),np.sin(th); acc=c.copy(); tot=1.
        for sg in (1,-1):
            x,y,px,py=X.copy(),Y.copy(),dx*sg,dy*sg
            for k in range(1,n+1):
                x+=px; y+=py; vx,vy=[map_coordinates(q,[y,x],order=1,mode='nearest') for q in (dx,dy)]; f=np.where(vx*px+vy*py<0,-1,1); px,py=vx*f,vy*f
                wt=np.exp(-(k/n)**2*2); acc+=wt*np.stack([map_coordinates(c[...,i],[y,x],order=1,mode='nearest') for i in range(3)],-1); tot+=wt
        c=acc/tot
    return c
def save(name,x0,y0,x1,y1,m,img=None):
    img=a if img is None else img; im=img[y0:y1,x0:x1]; q=m[y0:y1,x0:x1]
    core=(distance_transform_edt(q)>1.3)|(q&~binary_opening(distance_transform_edt(q)>1.3,np.ones((2,2)))&(lum[y0:y1,x0:x1]>120)&(lum[y0:y1,x0:x1]<215)); idx=distance_transform_edt(~core,return_indices=True)[1]; im=im[idx[0],idx[1]]  # 邊緣外面填髮色，縮放才不會沾白
    h,w=q.shape; c=np.array(Image.fromarray(im.astype('uint8')).resize((w*K,h*K),3)).astype(float)
    c=comb(c); c=c+(c-np.stack([gaussian_filter(c[...,i],K*.9) for i in range(3)],-1))*.6
    al=np.array(Image.fromarray((gaussian_filter(q.astype(float),.7)*255).astype('uint8')).resize((w*K,h*K),3))
    Image.fromarray(np.dstack([c.clip(0,255).astype('uint8'),al])).save(OUT+name); print(name,(w*K,h*K),q.mean().round(2))
# 背面
m=fg&~navy; m[:, :1012]=0; m[:,1284:]=0; m[342:]=0; m=big(binary_closing(m,np.ones((2,2)))); save('mione_tress_back.png',1012,40,1284,345,m)
# 側面（她的左側）：排除皮膚、衣領、外套；髮夾與光束補掉
P=Image.new('1',(W,H)); d=ImageDraw.Draw(P)
d.polygon([(765,40),(960,40),(960,340),(884,340),(880,300),(879,262),(876,243),(886,238),(893,220),(886,203),(870,186),(862,176),(850,168),(841,150),(839,162),(828,178),(818,150),(812,145),(820,132),(822,118),(812,112),(806,106),(796,106),(790,121),(776,121),(768,100)],fill=1)
poly=np.array(P); skin=(r>236)&(g>196)&(b>165)&(np.arange(H)[:,None]>98)
ear=np.zeros((H,W),bool); ear[112:142,838:852]=1
im=a.copy(); hole=np.zeros((H,W),bool); D=Image.new('1',(W,H)); q=ImageDraw.Draw(D); q.polygon([(817,86),(828,84),(856,80),(862,98),(838,99),(839,112),(815,113)],fill=1); hole=np.array(D)
ys,xs=np.where(hole)
for y in np.unique(ys):   # 髮絲大致直向：同一欄往下、往上找最近的頭髮，再依距離混合
    for x in xs[ys==y]:
        u=y
        while hole[u,x]: u-=1
        v=y
        while hole[v,x]: v+=1
        u-=2; v+=2; t=(y-u)/(v-u); im[y,x]=a[u,x]*(1-t)+a[v,x]*t
soft=np.stack([gaussian_filter(im[...,i],(2.0,2.6)) for i in range(3)],-1); im[hole]=soft[hole]
pen=Image.fromarray(im.astype('uint8')).resize((W*4,H*4),3); d=ImageDraw.Draw(pen)
for pts,c,w in (([(819,82),(820.5,92),(820,102),(818.5,114)],(176,92,88),4),([(836,82),(839,92),(841,104),(841.5,116)],(176,92,88),4),([(828,88),(830,98),(829.5,108)],(222,132,108),4),([(850,80),(853,90),(856,100)],(222,132,108),4)):
    d.line([(x*4,y*4) for x,y in pts],fill=c,width=w,joint='curve')
fix=np.array(pen.resize((W,H),1)).astype(float); im[hole]=fix[hole]
m=fg&poly&(~navy|hole); m&=~(skin&~ear); m=big(binary_opening(m,np.ones((2,2)))); save('mione_tress_left.png',760,40,965,345,m,im)
# 立繪圖層
R=os.path.join(ROOT,'character','mione',''); rig={p['id']:p for p in json.load(open(R+'rig.json'))['parts']}
for k,n in (('back_hair','inner'),('hair_side_R','sideR'),('hair_side_L','sideL')):
    p=rig[k]; i=np.array(Image.open(R+p['src'].replace('./','')).convert('RGBA')); al=i[...,3]>140; idx=distance_transform_edt(~al,return_indices=True)[1]; i[...,:3]=i[...,:3][idx[0],idx[1]]; Image.fromarray(i).save(OUT+f'mione_tress_{n}.png'); print(n,i.shape,p['bounds'])
