import numpy as np, cv2
H,W=4096,3072; M=3071
mir=lambda p:[(M-x,y) for x,y in p][::-1]
lum_of=lambda f:f@np.array([.299,.587,.114],np.float32)
def mask(p):
    m=np.zeros((H,W),np.uint8); cv2.fillPoly(m,[np.round(np.array(p)).astype(np.int32)],1); return m>0
