import sys; sys.path.insert(0,'/home/claude/art')
from view import *
import os, shutil
OUT='/home/claude/savepoint/ui/art'; os.makedirs(OUT,exist_ok=True); W,H=2560,1522
EXP={'night':1.55,'morning':.60,'day':.47,'evening':.95,'fire':.9,'tent':.42}
MAX={'fire':2.,'tent':2.}
def up(a,w,h):
    if a.shape[1]==w: return a
    b=cv2.resize(a,(w,h),interpolation=cv2.INTER_LANCZOS4 if a.shape[1]<w else cv2.INTER_AREA); g=cv2.GaussianBlur(b,(0,0),1.3); return np.maximum(b+(b-g)*.55,0)
def patched(src,name):
    a=rd(src); p=f'/home/claude/art/patch/{name}.exr'
    if not os.path.exists(p): return a
    b=rd(p); h,w=a.shape[:2]; x0,x1,y0,y1=int(.705*w)+3,int(.985*w)-3,int(.28*h)+3,int(.80*h)-3; m=np.zeros((h,w),np.float32); m[y0+14:y1-14,x0+14:x1-14]=1; m=cv2.GaussianBlur(m,(0,0),4)[...,None]; return a*(1-m)+b*m
def enc(src,name,q=93):
    a=up(patched(src,name)*EXP[name],W,H); a=np.maximum(a.mean(-1,keepdims=True)+(a-a.mean(-1,keepdims=True))*(1.55 if name=='day' else 1.12),0)*(np.array([.95,1.,1.08],np.float32) if name=='day' else 1.); v=np.clip(a/2.,0,1)**(1/2.2); v=v+(np.random.default_rng(1).random(v.shape[:2])[...,None]-.5)/255
    cv2.imwrite(f'{OUT}/{name}.webp',(np.clip(v,0,1)*255+.5).astype(np.uint8)[...,::-1],[cv2.IMWRITE_WEBP_QUALITY,q])
src=lambda n: f'/home/claude/art/final/{n}.exr' if os.path.exists(f'/home/claude/art/final/{n}.exr') else f'/tmp/{n}.exr'
for n in EXP: enc(src(n),n)
d=patched(src('data'),'data'); d=cv2.resize(d,(1280,761),interpolation=cv2.INTER_AREA); cv2.imwrite(f'{OUT}/data.webp',(np.clip(d,0,1)*255+.5).astype(np.uint8)[...,::-1],[cv2.IMWRITE_WEBP_QUALITY,100])
def flat(n,e,w,q=88):
    a=rd(src(n)); a=a[2:-2,2:-2]; h=int(w*a.shape[0]/a.shape[1]); v=np.clip(tm(up(a*e,w,h)),0,1); v+=(np.random.default_rng(2).normal(0,.5,v.shape[:2])[...,None])/255*1.6; return v
def save(v,n,q=88): cv2.imwrite(f'{OUT}/{n}.webp',(np.clip(v,0,1)*255+.5).astype(np.uint8)[...,::-1],[cv2.IMWRITE_WEBP_QUALITY,q])
if os.path.exists(src('peak')):
    v=flat('peak',.80,2400); h,w=v.shape[:2]; y=np.linspace(0,1,h)[:,None,None]; x=np.linspace(0,1,w)[None,:,None]
    cool=np.array([.40,.56,.82]); k=np.clip((y-.42)/.58,0,1)**1.2*.72; v=v*(1-k+k*cool*.62)   # the bottom falls into blue shadow
    v=v*(1-.55*np.clip((.52-x)/.52,0,1)**1.1); save(v,'peak')
if os.path.exists(src('desk')): save(flat('desk',.60,2400),'desk')
print({f:os.path.getsize(f'{OUT}/{f}')//1024 for f in sorted(os.listdir(OUT))})
