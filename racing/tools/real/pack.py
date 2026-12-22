# 把 bake/ 的植物貼片、天空與地面實拍貼圖打包成網頁用的圖檔。在放素材的工作資料夾裡執行，見 README.md
import sys,os,numpy as np
import bpy
from PIL import Image
K=2.5
O=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','..','web','assets','real'); os.makedirs(O,exist_ok=True)
def load(p):
    im=bpy.data.images.load(os.path.abspath(p)); im.colorspace_settings.name='Non-Color'; w,h=im.size; a=np.array(im.pixels[:],np.float32).reshape(h,w,4)[::-1]; bpy.data.images.remove(im); return a
def down(a): h,w=a.shape[:2]; h2,w2=h//2*2,w//2*2; a=a[:h2,:w2]; return (a[::2,::2]+a[1::2,::2]+a[::2,1::2]+a[1::2,1::2])/4
def bleed(t):
    # t: premultiplied → 直通色＋把顏色往透明處擴散，避免邊緣發黑
    lv=[t]
    while min(lv[-1].shape[:2])>2: lv.append(down(lv[-1]))
    cur=lv[-1][...,:3]/np.maximum(lv[-1][...,3:],1e-4)
    for l in lv[-2::-1]:
        up=np.repeat(np.repeat(cur,2,0),2,1); h,w=l.shape[:2]
        up=np.pad(up,((0,max(0,h-up.shape[0])),(0,max(0,w-up.shape[1])),(0,0)),'edge')[:h,:w]
        a=l[...,3:]; k=np.clip(a*4,0,1); cur=(l[...,:3]/np.maximum(a,1e-4))*k+up*(1-k)
    return cur
def tile(n,v):
    p=f'bake/{n}_{v:02d}.exr'
    if not os.path.exists(p): p='bake/'+('grassA_00.exr' if n[0]=='g' else 'bushA_00.exr' if n[:2]=='bu' else 'broadA_00.exr' if n[:2]=='br' else 'firA_04.exr')
    t=load(p); c=bleed(t)
    s=np.clip(c/K,0,1); s=np.where(s<=.0031308,12.92*s,1.055*s**(1/2.4)-.055)
    o=np.concatenate([s,np.clip(t[...,3:],0,1)],2); o[0]*=np.array([1,1,1,0]); o[:,0,3]=0; o[:,-1,3]=0
    return o
def save(a,p,q=88): Image.fromarray((np.clip(a,0,1)*255+.5).astype('uint8')).save(f'{O}/{p}',quality=q,method=6,exact=True); print(p,a.shape,os.path.getsize(f'{O}/{p}')//1024,'KB')
if 'veg' in sys.argv:
    A=np.zeros((2560,4096,4),np.float32)
    for r,n in enumerate(['firA','firB','firC','firS']):
        for v in range(16): A[r*640:(r+1)*640,v*256:(v+1)*256]=tile(n,v)
    save(A,'trees1.webp',84)
    B=np.zeros((2048+256+170*2,4096,4),np.float32)
    for r,n in enumerate(['broadA','broadB']):
        for v in range(16): B[r*1024+(v//8)*512:r*1024+(v//8)*512+512,(v%8)*512:(v%8+1)*512]=tile(n,v)
    y=2048
    for n,h in(('bushA',256),('grassA',170),('grassB',170)):
        for v in range(8): B[y:y+h,v*512:(v+1)*512]=tile(n,v)
        y+=h
    save(B,'trees2.webp',84)
if 'sky' in sys.argv:
    a=load('dl/hdri/kloofendal_48d_partly_cloudy_puresky.hdr')[:1040,:,:3]
    save(np.clip(a/12,0,1)**(1/3),'sky.webp',92)
if 'tex' in sys.argv:
    def J(src,dst,size,q=86,gray=False):
        im=Image.open(src).convert('L' if gray else 'RGB').resize((size,size),Image.LANCZOS); im.save(f'{O}/{dst}',quality=q); print(dst,os.path.getsize(f'{O}/{dst}')//1024,'KB')
    T='dl/tex/'; G='dl/acg/Grass004/Grass004_2K-JPG_'
    J(T+'asphalt_track_Diffuse.jpg','asphalt_d.jpg',1024); J(T+'asphalt_track_nor_gl.jpg','asphalt_n.jpg',1024); J(T+'asphalt_04_Diffuse.jpg','asphalt2_d.jpg',1024)
    J(G+'Color.jpg','grass_d.jpg',1024,88); J(G+'NormalGL.jpg','grass_n.jpg',1024)
    J(T+'leafy_grass_Diffuse.jpg','meadow_d.jpg',1024)
    J(T+'gravel_stones_Diffuse.jpg','gravel_d.jpg',1024); J(T+'gravel_stones_nor_gl.jpg','gravel_n.jpg',1024)
    J(T+'concrete_wall_008_Diffuse.jpg','concrete_d.jpg',1024); J(T+'concrete_wall_008_nor_gl.jpg','concrete_n.jpg',1024)
    for n in ('asphalt_d','asphalt2_d','grass_d','meadow_d','gravel_d','concrete_d'):
        x=np.asarray(Image.open(f'{O}/{n}.jpg'),np.float32)/255; print(n,'mean linear',(x**2.2).mean((0,1)).round(3))
