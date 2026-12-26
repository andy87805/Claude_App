# 眼睛貼圖：白底加上原始圖層的虹膜（mione_iris.png 由 live2d-mione/art/face.js 的 iris() 放大輸出，不含反光；反光由遊戲的材質加，才會隨視線動）
import sys,os;HERE=os.path.dirname(os.path.abspath(__file__));SC=os.path.join(HERE,'..','sculpt')+'/'
import numpy as np,cv2
S=sys.argv[1];n=512;R_=.325
im=cv2.imdecode(np.fromfile(SC+'mione_iris.png',np.uint8),cv2.IMREAD_UNCHANGED).astype(np.float32)/255
im[...,:3]*=im[...,3:];d=int(round(2*R_*n));im=cv2.resize(im,(d,d),interpolation=cv2.INTER_AREA);o=np.full((n,n,3),np.float32([251,253,255])/255,np.float32);a=(n-d)//2
o[a:a+d,a:a+d]=o[a:a+d,a:a+d]*(1-im[...,3:])+im[...,:3]
cv2.imwrite(S+'/meye.png',(np.clip(o,0,1)*255).round().astype(np.uint8))
