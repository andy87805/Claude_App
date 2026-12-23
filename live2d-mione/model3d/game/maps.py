import numpy as np
from PIL import Image
R=.25; X0,X1,Y0,Y1=-34,34,50,166; W,H=int((X1-X0)/R),int((Y1-Y0)/R)
def load(n):
    d=np.load(f'rig/{n}_hi.npz'); v=d['v'].copy(); v[:,0]-=(.9 if n=='body' else 0); return v,d['f']
def zmap(v,sign,sel=None):
    """每格最靠外的 z；sign=+1 最前、-1 最後"""
    m=np.full((H,W),-1e3); q=v if sel is None else v[sel]; i=((Y1-q[:,1])/R).astype(int); j=((q[:,0]-X0)/R).astype(int); ok=(i>=0)&(i<H)&(j>=0)&(j<W)
    np.maximum.at(m,(i[ok],j[ok]),sign*q[ok,2]); m[m<-999]=np.nan; return m*sign
