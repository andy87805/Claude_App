import sys, torch, numpy as np, torch.nn as nn, torch.nn.functional as F, time
from PIL import Image
class RDB(nn.Module):
    def __init__(s,f=64,g=32):
        super().__init__()
        for i in range(5): setattr(s,f'conv{i+1}',nn.Conv2d(f+i*g,g if i<4 else f,3,1,1))
    def forward(s,x):
        o=[x]
        for i in range(4): o.append(F.leaky_relu(getattr(s,f'conv{i+1}')(torch.cat(o,1)),0.2))
        return s.conv5(torch.cat(o,1))*0.2+x
class RRDB(nn.Module):
    def __init__(s): super().__init__(); s.rdb1,s.rdb2,s.rdb3=RDB(),RDB(),RDB()
    def forward(s,x): return s.rdb3(s.rdb2(s.rdb1(x)))*0.2+x
class Net(nn.Module):
    def __init__(s):
        super().__init__(); c=lambda a,b: nn.Conv2d(a,b,3,1,1)
        s.conv_first=c(3,64); s.body=nn.Sequential(*[RRDB() for _ in range(6)]); s.conv_body=c(64,64); s.conv_up1=c(64,64); s.conv_up2=c(64,64); s.conv_hr=c(64,64); s.conv_last=c(64,3)
    def forward(s,x):
        l=lambda t:F.leaky_relu(t,0.2); f=s.conv_first(x); f=f+s.conv_body(s.body(f))
        f=l(s.conv_up1(F.interpolate(f,scale_factor=2))); f=l(s.conv_up2(F.interpolate(f,scale_factor=2))); return s.conv_last(l(s.conv_hr(f)))
torch.set_num_threads(4); n=Net(); w=torch.load(sys.argv[1],map_location='cpu',weights_only=True); n.load_state_dict(w.get('params_ema',w.get('params',w)),strict=True); n.eval()
im=np.asarray(Image.open(sys.argv[2]).convert('RGB')).astype('float32')/255; H,W,_=im.shape; out=np.zeros((H*4,W*4,3),'float32'); T,P=192,16; t0=time.time()
pad=np.pad(im,((P,P),(P,P),(0,0)),mode='edge')
with torch.inference_mode():
    for y in range(0,H,T):
        for x in range(0,W,T):
            t=pad[y:y+T+2*P,x:x+T+2*P]
            h,w_=min(T,H-y),min(T,W-x)
            if t.min()>0.97: out[y*4:(y+h)*4,x*4:(x+w_)*4]=1; continue
            r=n(torch.from_numpy(t.transpose(2,0,1).copy())[None])[0].numpy().transpose(1,2,0); out[y*4:(y+h)*4,x*4:(x+w_)*4]=r[P*4:(P+h)*4,P*4:(P+w_)*4]
Image.fromarray((out.clip(0,1)*255+.5).astype('uint8')).save(sys.argv[3]); print(round(time.time()-t0),'s')
