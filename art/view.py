import cv2, numpy as np, sys, OpenEXR
def rda(p):
    with OpenEXR.File(p) as f:
        ch=f.channels(); k=list(ch)[0]; a=ch[k].pixels
        if a.ndim==2: a=np.stack([ch[c].pixels for c in ('R','G','B')],-1)
        return a[...,:3].astype(np.float32)
rd=rda
def tm(x): x=np.maximum(x,0); x=(x*(2.51*x+.03))/(x*(2.43*x+.59)+.14); return np.clip(x,0,1)**(1/2.2)
