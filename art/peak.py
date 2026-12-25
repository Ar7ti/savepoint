import sys, bpy, math, json, time, numpy as np
from lib import *
w,spp,out=int(sys.argv[1]),int(sys.argv[2]),sys.argv[3]
clear(); sc=bpy.context.scene; sc['haze']=(.10,.15,.24,1.)
H=np.fromfile('peak.f32',np.float32).reshape(1024,1024); S=3000.; K=1180.
hx=lambda x,y: None
def hz(x,y):
    i=np.clip((np.asarray(x)/S+.5)*1023,0,1022); j=np.clip((np.asarray(y)/S+.5)*1023,0,1022); a=i.astype(int);b=j.astype(int);u=i-a;v=j-b
    return (H[b,a]*(1-u)*(1-v)+H[b,a+1]*u*(1-v)+H[b+1,a]*(1-u)*v+H[b+1,a+1]*u*v)*K
m=Mat('rock',9000.); tc=m.n('ShaderNodeTexCoord').outputs['Object']; geo=m.n('ShaderNodeNewGeometry'); nz=m.n('ShaderNodeSeparateXYZ',{0:geo.outputs['Normal']}).outputs[2]
n1=m.n('ShaderNodeTexNoise',{0:tc,2:.012,3:12.,4:.7}).outputs[0]; st=m.n('ShaderNodeTexNoise',{0:m.n('ShaderNodeMapping',{0:tc,3:(1,1,7.)}).outputs[0],2:.006,3:8.,4:.65}).outputs[0]
f=m.math('ADD',nz,m.math('MULTIPLY',m.math('SUBTRACT',n1,.5),.62)); k=m.n('ShaderNodeMapRange',{0:f,1:.60,2:.74},interpolation_type='SMOOTHSTEP').outputs[0]
rock=m.ramp(st,[(.35,(.028,.030,.038)),(.52,(.085,.082,.088)),(.70,(.16,.145,.135))])
b1=m.n('ShaderNodeBump',{'Strength':.9,'Distance':16.,'Height':n1}); b2=m.n('ShaderNodeBump',{'Strength':m.mix(k,(1,1,1),(.12,.12,.12)),'Distance':9.,'Height':st,'Normal':b1.outputs[0]}).outputs[0]
p1=m.n('ShaderNodeBsdfPrincipled',{'Base Color':rock,'Roughness':.9,'Normal':b2}); p2=m.n('ShaderNodeBsdfPrincipled',{'Base Color':(.84,.88,.95,1),'Roughness':.55,'Normal':m.n('ShaderNodeBump',{'Strength':.30,'Distance':10.,'Height':n1}).outputs[0]})
M=m.surf(m.n('ShaderNodeMixShader',{0:k,1:p1.outputs[0],2:p2.outputs[0]}).outputs[0])
xs=np.linspace(-S/2,S/2,1600); X,Y=np.meshgrid(xs,xs); Z=hz(X,Y)+7*(fbm(X*.02,Y*.02,5,3)-.47)+2.2*(fbm(X*.09,Y*.09,4,9)-.47); mesh('peak',*grid(xs,xs,Z),M)
# sea of clouds at the foot
R=np.fromfile('range.f32',np.float32).reshape(1024,1024); xs=np.linspace(-9000,9000,700); ys=np.linspace(2200,12000,700); X,Y=np.meshgrid(xs,ys); ii=np.linspace(0,1023,700).astype(int); mesh('back',*grid(xs,ys,R[np.ix_(ii,ii)]*1500-60),M)
xs=np.linspace(-9000,9000,500); ys=np.linspace(-3300,3000,260); X,Y=np.meshgrid(xs,ys); inside=(abs(X)<S/2-30)&(abs(Y)<S/2-30); mesh('valley',*grid(xs,ys,np.where(inside,-300,18+150*np.clip(fbm(X*.0016,Y*.0016,6,70)-.42,0,1))),M)
W=bpy.data.worlds.new('w'); sc.world=W; W.use_nodes=True; m=Mat.__new__(Mat); m.t=W.node_tree; m.t.nodes.clear(); m.haze=None; O=m.n('ShaderNodeOutputWorld')
g=m.n('ShaderNodeTexCoord').outputs['Generated']; s=m.n('ShaderNodeSeparateXYZ',{0:g})
col=m.ramp(s.outputs[2],[(0,(.30,.30,.42)),(.10,(.17,.22,.36)),(.32,(.05,.085,.17)),(1,(.012,.022,.055))])
m.link(m.n('ShaderNodeBackground',{0:col,1:1.}).outputs[0],O.inputs[0])
L=bpy.data.lights.new('sun','SUN'); L.energy=4.6; L.color=(1.,.50,.27); L.angle=.012; o=bpy.data.objects.new('sun',L); o.rotation_euler=(math.radians(77),0,math.radians(-66)); sc.collection.objects.link(o)
cam=bpy.data.cameras.new('c'); co=bpy.data.objects.new('cam',cam); sc.collection.objects.link(co); sc.camera=co; cam.lens=46; cam.clip_end=30000; cam.shift_x=float(sys.argv[4]) if len(sys.argv)>4 else 0
iy,ix=np.unravel_index(H.argmax(),H.shape); top=np.array([(ix/1023-.5)*S,(iy/1023-.5)*S,H.max()*K]); print('top',top)
from mathutils import Vector
co.location=(top[0]-420,-3350,640); d=Vector((top[0]-430,top[1],top[2]*.50))-co.location; co.rotation_euler=d.to_track_quat('-Z','Y').to_euler()
r=sc.render; r.engine='CYCLES'; r.resolution_x=w; r.resolution_y=int(w*.6); c=sc.cycles; c.samples=spp; c.use_adaptive_sampling=True; c.adaptive_threshold=.02; c.use_denoising=True; c.denoiser='OPENIMAGEDENOISE'; c.max_bounces=3; c.diffuse_bounces=2
bpy.context.view_layer.update()
# trail: cheapest way from the foot to the summit along the visible slope
from bpy_extras.object_utils import world_to_camera_view as w2c
import heapq
n=220; gx=np.linspace(-S/2,S/2,n); GX,GY=np.meshgrid(gx,gx); GZ=hz(GX,GY); st_=S/(n-1)
cp=np.array(co.location); vis=np.zeros((n,n),bool); T=np.linspace(.02,.985,160)
P=np.stack([GX,GY,GZ+6],-1).reshape(-1,3); ok=np.ones(len(P),bool)
for t in T: q=P+(cp-P)*t; ins=(abs(q[:,0])<S/2)&(abs(q[:,1])<S/2); ok&=~(ins&(hz(q[:,0],q[:,1])>q[:,2]))
vis=ok.reshape(n,n)
ti=np.unravel_index(GZ.argmax(),GZ.shape); start=None; best=1e18
for j in range(n):
    for i in range(n):
        if not vis[j,i]: continue
        q=w2c(sc,co,Vector((GX[j,i],GY[j,i],GZ[j,i]))); e=abs(q.x-.56)*3+abs((1-q.y)-.93)
        if e<best and 0<q.x<1 and 0<q.y<1: best=e; start=(j,i)
dist={start:0.}; prev={}; hq=[(0.,start)]
while hq:
    d0,u=heapq.heappop(hq)
    if u==ti: break
    if d0>dist[u]: continue
    for dj in (-2,-1,0,1,2):
        for di in (-2,-1,0,1,2):
            v=(u[0]+dj,u[1]+di)
            if (dj==0 and di==0) or not(0<=v[0]<n and 0<=v[1]<n): continue
            L_=math.hypot(dj,di)*st_; sl=(GZ[v]-GZ[u])/L_; cst=L_*(1+ (abs(sl)/.75)**2 +(0 if vis[v] else 9))
            if d0+cst<dist.get(v,1e18): dist[v]=d0+cst; prev[v]=u; heapq.heappush(hq,(d0+cst,v))
path=[ti]
while path[-1] in prev: path.append(prev[path[-1]])
path=path[::-1]; pts=[]
for v in path:
    q=w2c(sc,co,Vector((GX[v],GY[v],GZ[v]+4))); pts.append([round(q.x,4),round(1-q.y,4)])
A=np.array(pts); 
for _ in range(14): A[1:-1]=(A[:-2]+2*A[1:-1]+A[2:])/4
pts=[[round(float(a),4),round(float(b),4)] for a,b in A[np.linspace(0,len(A)-1,64).astype(int)]]
json.dump(pts,open('peak.json','w')); print(len(pts),pts[0],pts[-1])
r.image_settings.file_format='OPEN_EXR'; r.filepath=out; t0=time.time(); bpy.ops.render.render(write_still=True); print('sec',time.time()-t0)
