import sys,time,torch,os
sys.path.insert(0,'code'); t=time.time(); torch.set_num_threads(4)
from hy3dgen.shapegen import Hunyuan3DDiTFlowMatchingPipeline as P
from PIL import Image
# 用法：shape.py 去背圖.png 輸出.glb 種子 步數（會寫出 輸出.glb.latent.pt）
inp,out,seed,steps=sys.argv[1],sys.argv[2],int(sys.argv[3]),int(sys.argv[4])
b='w/hunyuan3d-dit-v2-mini-turbo/'; lat=out+'.latent.pt'
p=P.from_single_file(b+'model.fp16.safetensors',b+'config.yaml',device='cpu',dtype=torch.float32,use_safetensors=True)
print('載入',round(time.time()-t),'秒',flush=True)
with torch.inference_mode():
    if os.path.exists(lat): z=torch.load(lat,weights_only=True)
    else:
        z=p(image=Image.open(inp),num_inference_steps=steps,guidance_scale=5.0,generator=torch.manual_seed(seed),output_type='latent'); z=z[0] if isinstance(z,(list,tuple)) else z
        z=z if z.dim()==3 else z[None]; torch.save(z.clone(),lat)
    print('形狀',tuple(z.shape),round(time.time()-t),'秒',flush=True)
# 套件附的解碼器在 CPU 上會失敗，接著請執行 decode.py
