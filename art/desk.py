import sys, bpy, math, json, time, numpy as np
from lib import *
w,spp,out=int(sys.argv[1]),int(sys.argv[2]),sys.argv[3]
clear(); sc=bpy.context.scene; rng=np.random.default_rng(2)
CX=6.6; PW,PH=17.6,25.4   # cm
# desk
m=Mat('wood'); tc=m.n('ShaderNodeTexCoord').outputs['Object']; sep=m.n('ShaderNodeSeparateXYZ',{0:tc})
pl=m.math('FLOOR',m.math('DIVIDE',m.math('ADD',sep.outputs[1],3.2),11.5)); rnd=m.n('ShaderNodeTexWhiteNoise',{1:pl},noise_dimensions='1D').outputs[0]
off=m.n('ShaderNodeCombineXYZ',{0:m.math('MULTIPLY',rnd,300.),1:0.,2:m.math('MULTIPLY',rnd,40.)}).outputs[0]; p0=m.n('ShaderNodeVectorMath',{0:tc,1:off},operation='ADD').outputs[0]
big=m.n('ShaderNodeTexNoise',{0:m.n('ShaderNodeMapping',{0:p0,3:(.035,.22,1)}).outputs[0],2:1.,3:3.,4:.5,8:1.2}).outputs[0]
rings=m.n('ShaderNodeTexWave',{0:m.n('ShaderNodeMapping',{0:p0,3:(.03,.42,1)}).outputs[0],1:1.6,2:7.,3:3.,4:1.4},wave_type='BANDS',bands_direction='Y').outputs[0]
fine=m.n('ShaderNodeTexNoise',{0:m.n('ShaderNodeMapping',{0:p0,3:(.16,9.,1)}).outputs[0],2:1.,3:6.,4:.7}).outputs[0]
g=m.math('ADD',m.math('MULTIPLY',rings,.13),m.math('ADD',m.math('MULTIPLY',big,.62),m.math('MULTIPLY',fine,.30)))
col=m.ramp(g,[(.28,(.020,.011,.007)),(.50,(.062,.032,.018)),(.74,(.135,.072,.040))])
fr=m.math('FRACT',m.math('DIVIDE',m.math('ADD',sep.outputs[1],3.2),11.5)); gap=m.n('ShaderNodeMapRange',{0:m.math('ABSOLUTE',m.math('SUBTRACT',fr,.5)),1:.485,2:.497}).outputs[0]
col=m.mix(gap,col,(.004,.002,.0015)); hgt=m.math('SUBTRACT',m.math('MULTIPLY',fine,.05),m.math('MULTIPLY',gap,.5))
M_w=m.surf(m.n('ShaderNodeBsdfPrincipled',{'Base Color':col,'Roughness':m.n('ShaderNodeMapRange',{0:fine,3:.34,4:.58}).outputs[0],'Normal':m.n('ShaderNodeBump',{'Strength':.8,'Distance':.6,'Height':hgt}).outputs[0]}).outputs[0])
mesh('table',[[-60,-45,0],[60,-45,0],[60,45,0],[-60,45,0]],[[0,1,2,3]],M_w,False)
# notebook
m=Mat('paper'); tc=m.n('ShaderNodeTexCoord').outputs['Object']; n=m.n('ShaderNodeTexNoise',{0:tc,2:.35,3:5.,4:.6}).outputs[0]; fb=m.n('ShaderNodeTexNoise',{0:tc,2:14.,3:4.,4:.7}).outputs[0]
M_p=m.surf(m.n('ShaderNodeBsdfPrincipled',{'Base Color':m.ramp(n,[(.2,(.76,.71,.62)),(.8,(.80,.755,.67))]),'Roughness':.85,'Normal':m.n('ShaderNodeBump',{'Strength':.10,'Distance':.05,'Height':fb}).outputs[0]}).outputs[0])
m=Mat('edge'); y=m.n('ShaderNodeSeparateXYZ',{0:m.n('ShaderNodeTexCoord').outputs['Object']}).outputs[2]; ln=m.math('FRACT',m.math('MULTIPLY',y,16.)); M_e=m.surf(m.n('ShaderNodeBsdfPrincipled',{'Base Color':m.mix(ln,(.45,.40,.32),(.74,.68,.58)),'Roughness':.9}).outputs[0])
m=Mat('leather'); tc=m.n('ShaderNodeTexCoord').outputs['Object']; v=m.n('ShaderNodeTexVoronoi',{0:tc,2:5.5},feature='SMOOTH_F1').outputs[0]; M_l=m.surf(m.n('ShaderNodeBsdfPrincipled',{'Base Color':(.115,.040,.020,1),'Roughness':.48,'Normal':m.n('ShaderNodeBump',{'Strength':.35,'Distance':.08,'Height':v}).outputs[0]}).outputs[0])
def rbox(x0,x1,y0,y1,z0,z1,r,mat,name):
    pts=[]; 
    for cx,cy,a in ((x1-r,y1-r,0),(x0+r,y1-r,90),(x0+r,y0+r,180),(x1-r,y0+r,270)):
        for t in np.linspace(0,90,9): pts.append((cx+r*math.cos(math.radians(a+t)),cy+r*math.sin(math.radians(a+t))))
    n=len(pts); b=.10; V=[(x,y,z0) for x,y in pts]+[(x,y,z1-b) for x,y in pts]+[(x*(1-0)+(b if x<(x0+x1)/2 else -b),y+(b if y<(y0+y1)/2 else -b),z1) for x,y in pts]; F=[]
    for k in (0,1):
        for i in range(n): F.append([k*n+i,k*n+(i+1)%n,(k+1)*n+(i+1)%n,(k+1)*n+i])
    c=len(V); V.append(((x0+x1)/2,(y0+y1)/2,z1)); F+= [[2*n+i,2*n+(i+1)%n,c,c] for i in range(n)]
    return mesh(name,V,F,mat,False)
rbox(CX-PW-.55,CX+PW+.55,-PH/2-.5,PH/2+.5,0,.42,.9,M_l,'cover')
def page(side,lay,inset,z,mat):
    xs=np.concatenate([np.linspace(0,3,26)**1.0,np.linspace(3,PW-inset,40)[1:]]); ys=np.linspace(-PH/2+inset*.25,PH/2-inset*.25,50); X,Y=np.meshgrid(xs,ys)
    Z=z+.95*np.sin(math.pi*np.clip(X/PW,0,1)**.52)-.75*np.exp(-X/.40)+.05*fbm(X*.18+side*9,Y*.16,3,lay+3)+np.where(X>PW-2.5,(X-PW+2.5)**2*.018,0)
    xx=CX+side*(X+.02); v,f=grid(xs,ys,Z); v[:,0]=xx.ravel(); f=f if side>0 else f[:,::-1]; return mesh(f'page{side}{lay}',v,f,mat)
for side in (-1,1):
    for lay in range(7): page(side,lay,.10+.075*lay+.05*rng.random(),1.02-.075*lay,M_p)
    rbox(*( (CX+.3,CX+PW-.7) if side>0 else (CX-PW+.7,CX-.3) ),-PH/2+.18,PH/2-.18,.42,.92,.3,M_e,'block')
# ribbon
xs=np.linspace(0,1,40); V=[];F=[]
for i,t in enumerate(xs): x=CX+.15+1.7*t**2.2; y=PH/2-1-(PH+3.6)*t; z=1.30+.45*math.sin(min(1,t*1.1)*2.2)-(0 if t<.86 else (t-.86)/.14*1.5); V+=[[x-.28,y,z],[x+.28,y+.05,z+.02]]
for i in range(39): F.append([2*i,2*i+1,2*i+3,2*i+2])
m=Mat('rib'); mesh('ribbon',V,F,m.surf(m.n('ShaderNodeBsdfPrincipled',{'Base Color':(.62,.10,.035,1),'Roughness':.42,'Sheen Weight':.4}).outputs[0]))
# pen and mug
def lathe(prof,mat,name,seg=72):
    V=[];F=[]
    for r_,z in prof: V+=[[r_*math.cos(a),r_*math.sin(a),z] for a in np.arange(seg)/seg*6.28319]
    for i in range(len(prof)-1):
        for j in range(seg): F.append([i*seg+j,i*seg+(j+1)%seg,(i+1)*seg+(j+1)%seg,(i+1)*seg+j])
    return mesh(name,V,F,mat)
m=Mat('black'); M_k=m.surf(m.n('ShaderNodeBsdfPrincipled',{'Base Color':(.012,.02,.022,1),'Roughness':.16,'Coat Weight':1.}).outputs[0]); m=Mat('brass'); M_b=m.surf(m.n('ShaderNodeBsdfPrincipled',{'Base Color':(.80,.52,.24,1),'Metallic':1.,'Roughness':.24}).outputs[0])
pen=[lathe([(0,-6.9),(.36,-6.8),(.47,-6.2),(.52,-3),(.53,.2)],M_k,'p1'),lathe([(.56,.2),(.57,.3),(.57,.55),(.56,.6)],M_b,'p2'),lathe([(.56,.6),(.59,1.2),(.58,5.6),(.50,6.5),(.30,6.85),(0,6.9)],M_k,'p3'),lathe([(.60,5.5),(.61,5.55),(.61,5.75),(.6,5.8)],M_b,'p4')]
clip=mesh('clip',[[-.12,.60,5.7],[.12,.60,5.7],[.12,.74,5.5],[-.12,.74,5.5],[-.09,.68,1.9],[.09,.68,1.9]],[[0,1,2,3],[3,2,5,4]],M_b,False); pen.append(clip)
for o in pen: o.rotation_euler=(math.radians(90),0,math.radians(9)); o.location=(27.6,4.6,.62)
m=Mat('enamel'); sp=m.n('ShaderNodeTexNoise',{0:m.n('ShaderNodeTexCoord').outputs['Object'],2:3.2,3:2.}).outputs[0]; M_en=m.surf(m.n('ShaderNodeBsdfPrincipled',{'Base Color':m.ramp(sp,[(.66,(.030,.085,.088)),(.70,(.42,.50,.48))]),'Roughness':.20,'Coat Weight':.7}).outputs[0])
mug=lathe([(0,.3),(3.7,.3),(4.05,.6),(4.1,1.2),(4.1,7.6),(4.26,7.85),(4.2,8.02),(4.0,7.85),(3.92,7.4),(3.9,1.),(0,.9)],M_en,'mug',96); m=Mat('coffee'); cof=lathe([(3.92,6.6),(3.5,6.56),(0,6.55)],m.surf(m.n('ShaderNodeBsdfPrincipled',{'Base Color':(.030,.012,.005,1),'Roughness':.05}).outputs[0]),'coffee',96)
hd=[];hf=[]; 
for i in range(25):
    a=math.radians(-90+180*i/24); c=np.array([4.0+2.5*math.cos(a),0,4.4+2.5*math.sin(a)]); nr=np.array([math.cos(a),0,math.sin(a)])
    hd+=[list(c+nr*.30*math.cos(b)+np.array([0,1,0])*.55*math.sin(b)) for b in np.arange(12)/12*6.283]
for i in range(24):
    for j in range(12): hf.append([i*12+j,i*12+(j+1)%12,(i+1)*12+(j+1)%12,(i+1)*12+j])
han=mesh('handle',hd,hf,M_en)
for o in (mug,cof,han): o.location=(28.4,-13.6,0); o.rotation_euler=(0,0,math.radians(215))
# light
def area(loc,tgt,e,col,sz):
    L=bpy.data.lights.new('a','AREA'); L.energy=e; L.color=col; L.size=sz; o=bpy.data.objects.new('a',L); o.location=loc
    from mathutils import Vector
    o.rotation_euler=(Vector(tgt)-Vector(loc)).to_track_quat('-Z','Y').to_euler(); sc.collection.objects.link(o)
area((36,30,24),(6,0,0),30000,(1.,.52,.22),6); area((-46,18,34),(4,0,0),16000,(.40,.62,1.),22); area((6,-10,60),(6,0,0),5200,(1.,.80,.62),40)
W=bpy.data.worlds.new('w'); sc.world=W; W.use_nodes=True; W.node_tree.nodes['Background'].inputs[0].default_value=(.02,.03,.04,1)
cam=bpy.data.cameras.new('c'); co=bpy.data.objects.new('cam',cam); sc.collection.objects.link(co); sc.camera=co; cam.type='ORTHO'; cam.ortho_scale=64; co.location=(0,0,80); cam.clip_end=300
json.dump({'left':[.5+(CX-PW)/64,.5+CX/64],'right':[.5+CX/64,.5+(CX+PW)/64],'top':.5-(PH/2)/(64*.6),'bottom':.5+(PH/2)/(64*.6)},open('desk.json','w')); print(open('desk.json').read())
r=sc.render; r.engine='CYCLES'; r.resolution_x=w; r.resolution_y=int(w*.6); c=sc.cycles; c.samples=spp; c.use_denoising=True; c.denoiser='OPENIMAGEDENOISE'; c.max_bounces=5; c.use_adaptive_sampling=True; c.adaptive_threshold=.02
r.image_settings.file_format='OPEN_EXR'; r.filepath=out; t0=time.time(); bpy.ops.render.render(write_still=True); print('sec',time.time()-t0)
