import sys, bpy, math, numpy as np, cv2, re
from lib import *
w,spp,out=int(sys.argv[1]),int(sys.argv[2]),sys.argv[3]; clear(); sc=bpy.context.scene
svg=open('/home/claude/savepoint/build/icon.svg').read()
def outline(d):
    tok=re.findall(r'[a-zA-Z]|-?\d*\.?\d+',d); i=0; p=np.zeros(2); P=[]; cmd=''
    def nums(n):
        nonlocal i; v=np.array([float(x) for x in tok[i:i+n]]); i+=n; return v
    last=None
    while i<len(tok):
        if tok[i].isalpha(): cmd=tok[i]; i+=1
        if cmd=='M': p=nums(2); P.append(p.copy())
        elif cmd in 'cs':
            v=nums(6 if cmd=='c' else 4).reshape(-1,2)+p; 
            c1=v[0] if cmd=='c' else (2*p-last if last is not None else p); c2,e=v[-2],v[-1]
            for t in np.linspace(0,1,24)[1:]: P.append((1-t)**3*p+3*(1-t)**2*t*c1+3*(1-t)*t*t*c2+t**3*e)
            last=c2; p=e
        elif cmd in 'zZ': break
    return np.array(P)
fl=[outline(m) for m in re.findall(r'<path fill="#(?:f2502f|ff8b36|ffd061)" d="([^"]+)"',svg)]; assert len(fl)==3
N=820
def puff(P,R,flat,z0,mat,name,s=1.):
    m=np.zeros((N,N),np.uint8); cv2.fillPoly(m,[np.round(P/512*N*16).astype(np.int32)],255,cv2.LINE_AA,4); d=cv2.distanceTransform((m>127).astype(np.uint8),cv2.DIST_L2,5)/N; d=cv2.GaussianBlur(d,(0,0),2.2)
    k=np.clip(d/R,0,1); z=np.sqrt(np.clip(1-(1-k)**2,0,1))*flat; g=np.linspace(-1,1,N); X,Y=np.meshgrid(g,-g); idx=-np.ones((N,N),int); ins=d>.0012; idx[ins]=np.arange(ins.sum()); V=np.stack([X[ins],-(z0+z[ins]),Y[ins]],1)
    a,b,c,e=idx[:-1,:-1],idx[:-1,1:],idx[1:,1:],idx[1:,:-1]; ok=(a>=0)&(b>=0)&(c>=0)&(e>=0); return mesh(name,V,np.stack([a[ok],e[ok],c[ok],b[ok]],1),mat)
def gm(name,lo,hi,em,rough=.28):
    m=Mat(name); z=m.n('ShaderNodeSeparateXYZ',{0:m.n('ShaderNodeTexCoord').outputs['Object']}).outputs[2]; f=m.n('ShaderNodeMapRange',{0:z,1:-.75,2:.65}).outputs[0]; c=m.ramp(f,[(0.,lo),(1.,hi)])
    return m.surf(m.n('ShaderNodeBsdfPrincipled',{'Base Color':c,'Roughness':rough,'Coat Weight':.7,'Coat Roughness':.12,'Emission Color':c,'Emission Strength':em}).outputs[0])
puff(fl[0],.085,.17,.04,gm('a',(1.,.23,.035),(.86,.045,.018),.55),'f1'); puff(fl[1],.075,.13,.17,gm('b',(1.,.46,.05),(1.,.20,.03),.75),'f2'); puff(fl[2],.06,.10,.28,gm('c',(1.,.86,.36),(1.,.55,.09),1.15),'f3')
# rounded base
def squircle(r,n=240,e=5.): t=np.linspace(0,2*math.pi,n,endpoint=False); c,s=np.cos(t),np.sin(t); return np.stack([np.sign(c)*abs(c)**(2/e),np.sign(s)*abs(s)**(2/e)],1)*r
V=[];F=[]; prof=[(.925,.10),(.940,.05),(.940,-.02),(.930,-.055),(.905,-.078),(.86,-.085),(0.,-.085)]; n=240
for r,y in prof: V+=[[x,y,z] for x,z in squircle(max(r,1e-4))]
for i in range(len(prof)-1):
    for j in range(n): F.append([i*n+j,i*n+(j+1)%n,(i+1)*n+(j+1)%n,(i+1)*n+j])
m=Mat('base'); tc=m.n('ShaderNodeSeparateXYZ',{0:m.n('ShaderNodeTexCoord').outputs['Object']}); f=m.n('ShaderNodeMapRange',{0:tc.outputs[2],1:-.95,2:.95}).outputs[0]
c=m.ramp(f,[(0.,(.010,.030,.045)),(.42,(.025,.16,.17)),(.62,(.018,.095,.125)),(1.,(.008,.024,.055))]); mesh('tile',V,F,m.surf(m.n('ShaderNodeBsdfPrincipled',{'Base Color':c,'Roughness':.36,'Coat Weight':1.,'Coat Roughness':.08,'Emission Color':c,'Emission Strength':.35}).outputs[0]))
# snow and logs
g=np.linspace(-.93,.93,400); h=np.linspace(0,1,160); X,H=np.meshgrid(g,h); top=-.50+.09*np.exp(-(X/.55)**2)-.03*np.sin(X*3.3); B=-.915; Zz=B+(top-B)*H; edge=.920*(1-np.clip(abs(Zz)/.920,0,1)**5)**.2; X=np.clip(X,-edge,edge)
Yy=-(.09+.20*np.sin(np.clip(H,0,1)*math.pi)**.6*np.clip((edge-abs(X))/.10,0,1)**.5+.012*fbm(X*5,Zz*5,3,2)); idx=np.arange(X.size).reshape(X.shape)
sn=Mat('snow'); mesh('snow',np.stack([X,Yy,Zz],-1).reshape(-1,3),np.stack([idx[:-1,:-1],idx[:-1,1:],idx[1:,1:],idx[1:,:-1]],-1).reshape(-1,4),sn.surf(sn.n('ShaderNodeBsdfPrincipled',{'Base Color':(.80,.88,.96,1),'Roughness':.55,'Subsurface Weight':.4,'Subsurface Radius':(.1,.12,.16),'Subsurface Scale':.5}).outputs[0]))
wd=Mat('wood'); wm=wd.surf(wd.n('ShaderNodeBsdfPrincipled',{'Base Color':(.16,.060,.028,1),'Roughness':.5,'Coat Weight':.3}).outputs[0]); en=Mat('end'); em=en.surf(en.n('ShaderNodeBsdfPrincipled',{'Base Color':(.72,.42,.20,1),'Roughness':.6}).outputs[0])
for s,y in ((1,-.42),(-1,-.36)):
    bpy.ops.mesh.primitive_cylinder_add(vertices=64,radius=.082,depth=1.02,location=(0,y,-.585),rotation=(0,math.radians(90-s*11),0)); o=bpy.context.object; o.data.materials.append(wm); o.data.materials.append(em)
    for p in o.data.polygons:
        if len(p.vertices)>4: p.material_index=1
    b=o.modifiers.new('b','BEVEL'); b.width=.022; b.segments=5; o.data.shade_smooth()
def area(loc,e,col,sz):
    from mathutils import Vector
    L=bpy.data.lights.new('a','AREA'); L.energy=e; L.color=col; L.size=sz; o=bpy.data.objects.new('a',L); o.location=loc; o.rotation_euler=(-Vector(loc)).to_track_quat('-Z','Y').to_euler(); sc.collection.objects.link(o)
area((-2.4,-3.2,3.4),150,(1.,.95,.9),1.6); area((3.,-2.6,-.6),45,(.45,.75,1.),2.2); L=bpy.data.lights.new('p','POINT'); L.energy=16; L.color=(1.,.42,.12); L.shadow_soft_size=.25; o=bpy.data.objects.new('p',L); o.location=(0,-.75,-.12); sc.collection.objects.link(o)
W=bpy.data.worlds.new('w'); sc.world=W; W.use_nodes=True; W.node_tree.nodes['Background'].inputs[0].default_value=(.12,.16,.2,1)
cam=bpy.data.cameras.new('c'); co=bpy.data.objects.new('cam',cam); sc.collection.objects.link(co); sc.camera=co; cam.type='ORTHO'; cam.ortho_scale=1.98; co.location=(0,-6,0); co.rotation_euler=(math.radians(90),0,0)
r=sc.render; r.engine='CYCLES'; r.resolution_x=r.resolution_y=w; r.film_transparent=True; c=sc.cycles; c.samples=spp; c.use_denoising=True; c.denoiser='OPENIMAGEDENOISE'; sc.view_settings.view_transform='AgX'; sc.view_settings.look='AgX - Punchy'; r.image_settings.file_format='PNG'; r.image_settings.color_mode='RGBA'; r.filepath=out; bpy.ops.render.render(write_still=True)
