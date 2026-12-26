# 眼睛：虹膜取自立繪。左眼和鏡射的右眼逐點取較暗的一邊，畫上去的反光就會消失（反光由遊戲的材質加，才會隨視線動）
import sys,os;HERE=os.path.dirname(os.path.abspath(__file__));sys.path[:0]=[HERE,os.path.join(HERE,'..')];SC=os.path.join(HERE,'..','sculpt')+'/'
import numpy as np,cv2
S=sys.argv[1];ss=lambda a_,b,x:(lambda t:t*t*(3-2*t))(np.clip((x-a_)/(b-a_),0,1))
im=cv2.imdecode(np.fromfile(SC+'mione_bust.png',np.uint8),cv2.IMREAD_COLOR)[...,2::-1].astype(np.float32)/255
n=512;R_=.325;yy,xx=np.mgrid[:n,:n].astype(np.float32);u=((xx+.5)/n-.5)/R_;w_=((yy+.5)/n-.5)/R_;r=np.hypot(u,w_)
# 立繪的虹膜：中心（像素）、半寬、半高
def grab(cx,cy,rx,ry,flip):
    k=np.minimum(1,.93/np.maximum(r,1e-6));return cv2.remap(im,(cx+(-1 if flip else 1)*u*k*rx).astype(np.float32),(cy+w_*k*ry).astype(np.float32),cv2.INTER_CUBIC)
a_,b_=grab(609.6,448.5,26,34.5,False),grab(784.2,448.5,26,34.5,True);la,lb=a_.mean(2),b_.mean(2);mx=ss(-.06,.06,la-lb)[...,None];o=a_*(1-mx)+b_*mx
# 上緣被睫毛蓋住的部分用同欄下面的深藍綠補
top=ss(-.42,-.62,w_)[...,None];o=o*(1-top)+np.array([38,84,108],np.float32)/255*top
# 解析度低：顏色用每一列的中位數（立繪由上到下的漸層），只留一點原圖的筆觸
rows=np.array([np.median(o[y,(np.abs(u[y])<.6)&(r[y]<.85)],0) if ((np.abs(u[y])<.6)&(r[y]<.85)).any() else [np.nan]*3 for y in range(n)],np.float32)
ok=~np.isnan(rows[:,0])
for k in range(3):rows[:,k]=cv2.GaussianBlur(np.interp(np.arange(n),np.where(ok)[0],rows[ok,k]).astype(np.float32)[:,None],(1,0) if False else (1,61),14)[:,0]
o=np.clip(rows[:,None]*.86+cv2.GaussianBlur(o,(0,0),5)*.14,0,1);o=np.minimum(o,np.array([150,222,204],np.float32)/255)
low_=(ss(.15,.75,w_)*(1-ss(.55,.95,np.hypot(u*.9,(w_-.35)*1.1))))[...,None];o=np.clip(o*(1+low_*.12),0,1)
ray=np.sin(np.arctan2(w_,u)*26)*.035*ss(.25,.6,r);o=np.clip(o*(1+ray[...,None]),0,1)
pu=(1-ss(.20,.30,np.hypot(u,w_*.85)))[...,None]*.92;o=o*(1-pu)+np.array([16,46,64],np.float32)/255*pu
rim=(ss(.80,.95,r)*.75)[...,None];o=o*(1-rim)+np.array([26,66,84],np.float32)/255*rim
wh=np.array([252,249,247],np.float32)/255;iris=(1-ss(.97,1.03,r))[...,None];o=wh*(1-iris)+o*iris
cv2.imwrite(S+'/meye.png',(np.clip(o,0,1)*255).astype(np.uint8)[...,::-1])
