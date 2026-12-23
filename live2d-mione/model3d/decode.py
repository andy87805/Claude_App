# 由粗到細解碼：decode.py latent 輸出.glb 最細格數(64的2次方倍) [種子格]
import sys,time,torch,numpy as np,trimesh
sys.path.insert(0,'code'); torch.set_num_threads(4); t=time.time()
from hy3dgen.shapegen import Hunyuan3DDiTFlowMatchingPipeline as P
from scipy.ndimage import binary_dilation, zoom
from skimage.measure import marching_cubes
lat,out,fin=sys.argv[1],sys.argv[2],int(sys.argv[3]); B=1.01
b='w/hunyuan3d-dit-v2-mini-turbo/'; p=P.from_single_file(b+'model.fp16.safetensors',b+'config.yaml',device='cpu',dtype=torch.float32,use_safetensors=True)
vae=p.vae; del p.model,p.conditioner
with torch.inference_mode():
    L=vae(torch.load(lat,weights_only=True)/vae.scale_factor)
    def ev(ix,n):
        q=torch.from_numpy((ix/n*2*B-B).astype('float32')); return torch.cat([vae.geo_decoder(queries=q[None,i:i+8000],latents=L)[0,:,0] for i in range(0,len(q),8000)]).numpy()
    n=64; ix=np.stack(np.meshgrid(*[np.arange(n+1)]*3,indexing='ij'),-1).reshape(-1,3); v=ev(ix,n).reshape(n+1,n+1,n+1); print('粗',n,round(time.time()-t),'秒',flush=True)
    while n<fin:
        s=v>0; near=(binary_dilation(s)&~s)|(binary_dilation(~s)&s)|(np.abs(v)<.95)
        m=2*n; c=np.zeros((m+1,)*3,bool); c[::2,::2,::2]=near; c=binary_dilation(c,np.ones((3,3,3)))
        u=zoom(v,(m+1)/(n+1),order=1); ix=np.argwhere(c); print('細',m,len(ix),'點',flush=True); u[c]=ev(ix,m); v=u; n=m; print('  ',round(time.time()-t),'秒',flush=True)
np.save(out+'.npy',v.astype('float16'))
V,F,_,_=marching_cubes(v,0.0); V=V/n*2*B-B; m=trimesh.Trimesh(V,F[:,::-1]); 
parts=m.split(only_watertight=False); parts=[q for q in parts if len(q.faces)>400]; m=trimesh.util.concatenate(parts); m.export(out); print('完成',len(m.vertices),'點',len(m.faces),'面',len(parts),'塊',round(time.time()-t),'秒')
