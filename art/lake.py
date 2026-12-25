import sys, numpy as np, math, bpy, time
from lib import *
clear(); rng=np.random.default_rng(4)
sc=bpy.context.scene
# ---------- materials ----------
def snow_mat(name,haze=None,scale=1.,bump=.5):
    m=Mat(name,haze); g=m.n('ShaderNodeTexCoord').outputs['Object']
    a=m.n('ShaderNodeTexNoise',{0:g,2:3.5*scale,3:6.,4:.6}); b=m.n('ShaderNodeTexNoise',{0:g,2:60.*scale,3:3.,4:.7})
    h=m.math('ADD',m.math('MULTIPLY',a.outputs[0],.06/scale),m.math('MULTIPLY',b.outputs[0],.006/scale))
    bp=m.n('ShaderNodeBump',{'Strength':bump,'Distance':1.,'Height':h})
    p=m.n('ShaderNodeBsdfPrincipled',{'Base Color':(.86,.9,.95,1),'Roughness':.62,'Normal':bp.outputs[0],'Subsurface Weight':.25,'Subsurface Radius':(.05,.07,.1),'Subsurface Scale':.6,'Sheen Weight':.1})
    return m.surf(p.outputs[0])
M_snow=snow_mat('snow',900.); M_snowb=snow_mat('snowb',900.,4.,.35)
def needle_mat():
    m=Mat('needle',900.); r=m.n('ShaderNodeObjectInfo').outputs['Random']
    c=m.ramp(r,[(0,(.016,.050,.024)),(.6,(.028,.068,.032)),(1,(.042,.078,.030))])
    p=m.n('ShaderNodeBsdfPrincipled',{'Base Color':c,'Roughness':.55}); t=m.n('ShaderNodeBsdfTranslucent',{0:c})
    return m.surf(m.n('ShaderNodeMixShader',{0:.2,1:p.outputs[0],2:t.outputs[0]}).outputs[0])
def bark_mat(name='bark',col=((.035,.022,.016),(.11,.075,.055)),sc_=9.):
    m=Mat(name,900.); g=m.n('ShaderNodeTexCoord').outputs['Object']; mp=m.n('ShaderNodeMapping',{0:g,3:(1,1,.18)}).outputs[0]
    n=m.n('ShaderNodeTexNoise',{0:mp,2:sc_,3:8.,4:.7}).outputs[0]
    b=m.n('ShaderNodeBump',{'Strength':.9,'Distance':.05,'Height':n}).outputs[0]
    return m.surf(m.n('ShaderNodeBsdfPrincipled',{'Base Color':m.ramp(n,[(.35,col[0]),(.68,col[1])]),'Roughness':.9,'Normal':b}).outputs[0])
M_need=needle_mat(); M_bark=bark_mat()
# ---------- firs ----------
def branch(seed,L=1.):
    r=np.random.default_rng(seed); V=[];F=[]; n=15
    def needles(p0,d,ln,cnt,w):
        d=d/np.linalg.norm(d); up=np.array([0,0,1.]); s=np.cross(d,up); s/=np.linalg.norm(s)+1e-9
        t=np.linspace(.02,1,cnt)
        for side in (-1,1):
            for q in t:
                b=p0+d*ln*q; l=.062*(1.15-.5*q)*(.8+.4*r.random()); e=b+(s*side*.78+d*.62+up*(r.random()*.5-.22))*l; k=len(V)
                V.extend([b-d*w,b+d*w,e]); F.append([k,k+1,k+2])
        k=len(V); V.extend([p0-s*.006,p0+s*.006,p0+d*ln]); F.append([k,k+1,k+2])
    ax=lambda t: np.array([t*L,0,-.26*t**1.7*L+.12*t**4*L])
    for i in range(n):
        t=.12+.86*i/(n-1); p=ax(t); dl=ax(min(1,t+.03))-ax(t-.03)
        ln=.40*L*(1-t)**.75*(.8+.4*r.random())+.08
        for side in (-1,1):
            d=np.array([.72,side*(.75+.2*r.random()),-.22-.12*r.random()]); needles(p,d,ln,max(5,int(ln*46)),.0068)
        needles(p,dl,.09,5,.0068)
    # snow caps the branch along its axis
    SV=[];SF=[]; m=13;w=6; k0=0
    for i in range(m):
        t=.16+.8*i/(m-1); p=ax(t); hw=.27*L*(1-t)**.75+.03
        for j in range(w):
            u=j/(w-1)*2-1; z=(1-u*u)*(.055+.05*r.random())-.02-abs(u)*hw*.28
            SV.append([p[0]+(r.random()-.5)*.06,u*hw*(.40+.45*r.random()),p[2]+z*.8+.010])
    gap=r.random(m)<.22
    for i in range(m-1):
        for j in range(w-1):
            if gap[i] or (j in (0,w-2) and r.random()<.35): continue
            a=i*w+j; SF.append([a,a+w,a+w+1,a+1])
    return np.array(V),np.array(F),np.array(SV),np.array(SF)
BR=[branch(s) for s in range(9)]
def spruce(seed,H=9.,dens=1.,snow=.75):
    r=np.random.default_rng(seed); nv=[];nf=[];sv=[];sf=[]; a=b=0; z=H*.05; k=0
    while z<H*.985:
        q=z/H; Rm=H*.205*(1-q)**.82+.10; cnt=max(4,int((7+4*(1-q))*dens)); ph=r.random()*6.28
        for i in range(cnt):
            th=ph+i/cnt*6.283+r.normal()*.18; s=Rm*(.78+.34*r.random()); el=math.radians(-13+44*q**1.4+r.normal()*5)
            V,F,S,SFc=BR[r.integers(9)]; ce,se=math.cos(el),math.sin(el); c,si=math.cos(th),math.sin(th)
            def tf(P):
                P=P*np.array([s,s*(.85+.25*(1-q)),s]); x=P[:,0]*ce-P[:,2]*se; zz=P[:,0]*se+P[:,2]*ce; return np.stack([x*c-P[:,1]*si,x*si+P[:,1]*c,zz+z],1)
            nv.append(tf(V)); nf.append(F+a); a+=len(V)
            if r.random()<snow: sv.append(tf(S)); sf.append(SFc+b); b+=len(S)
        z+=H*(.023*(1-q)+.012)*(.8+.4*r.random())/max(.7,dens**.5)
    # trunk
    ns=8; hh=np.linspace(-.05,1,9); tv=[];tf_=[]
    for t in hh:
        rr=H*.0145*(1-t)+.006; tv+= [[rr*math.cos(x),rr*math.sin(x),t*H] for x in np.arange(ns)/ns*6.283]
    for i in range(len(hh)-1):
        for j in range(ns): tf_.append([i*ns+j,i*ns+(j+1)%ns,(i+1)*ns+(j+1)%ns,(i+1)*ns+j])
    V=np.concatenate(nv); F=np.concatenate(nf); n=mesh(f'n{seed}',V,F,M_need,False,link=False)
    S=mesh(f's{seed}',np.concatenate(sv),np.concatenate(sf),M_snowb,True,link=False); T=mesh(f't{seed}',tv,tf_,M_bark,True,link=False)
    return (n,S,T)
def plant(T,x,y,z,s=1.,rot=None):
    rot=rng.random()*6.28 if rot is None else rot; tilt=(rng.normal()*.02,rng.normal()*.02,rot)
    for m in T: inst('tree',m,(x,y,z-.1),tilt,s)
NEAR=[spruce(11,10.5,1.25,.8),spruce(12,8.5,1.2,.85),spruce(13,12.,1.2,.75)]
FAR=[spruce(20+i,9+i,.62,.8) for i in range(4)]
# ---------- terrain ----------
def shore(x): return -4.15+7.9*sm(-1.9,3.4,x)+.35*np.sin(x*1.3+.4)+.18*np.sin(x*3.1)
FIRE=(1.95,-1.15); TENT=(4.75,1.75)
prints=[]
for a,b,n in ((( 4.05,.45),(2.55,-.75),7),((2.05,-2.15),(1.0,-6.2),12),((2.6,-1.9),(5.2,-4.6),9)):
    a=np.array(a);b=np.array(b); d=(b-a)/np.linalg.norm(b-a); pn=np.array([-d[1],d[0]])
    for i in range(n): p=a+(b-a)*i/(n-1)+pn*(.13 if i%2 else -.13)+rng.normal(0,.03,2); prints.append((*p,math.atan2(d[1],d[0])))
def ground(x,y,near=True):
    e=(shore(x)-y); z=np.where(e>0,.62*(1-np.exp(-e*.55)),e*.45)
    head=1-((x+19)/9.5)**2-((y-19)/13)**2+.35*(fbm(x*.3,y*.3,3,5)-.5); z=np.maximum(z,np.clip(head*1.5,-1.2,1.6))
    right=(x-(8.6+.10*(y-1)+1.6*(fbm(y*.15,x*.02,3,8)-.5)))*.17; z=np.maximum(z,np.where(y>-3,np.clip(right,-1.2,2.6),-1.2))
    z=np.maximum(z,-1.2)+np.clip(z+.1,0,.6)*(.42*(fbm(x*.55,y*.55,4,2)-.47)+.09*(fbm(x*2.6,y*2.6,3,12)-.47))
    if near:
        d=np.hypot(x-FIRE[0],y-FIRE[1]); z=z-.13*np.exp(-(d/.62)**4)+.05*np.exp(-((d-.95)/.22)**2)
        d=np.hypot(x-TENT[0],y-TENT[1]); z=z+.17*np.exp(-((d-1.62)/.2)**2)*(1-np.exp(-(np.hypot(x-TENT[0]+1.35,y-TENT[1]+1.1)/.75)**4))
        for px,py,an in prints:
            u=(x-px)*math.cos(an)+(y-py)*math.sin(an); v=-(x-px)*math.sin(an)+(y-py)*math.cos(an); q=(u/.128)**2+(v/.055)**2; z=z-.085*np.exp(-q**2)+.018*np.exp(-((np.sqrt(q)-1.45)/.3)**2)
    return z
gz=lambda x,y: float(ground(np.array([[float(x)]]),np.array([[float(y)]]))[0,0])
xs=np.arange(-8,12.01,.045); ys=np.arange(-9.2,7.01,.045); X,Y=np.meshgrid(xs,ys); mesh('near',*grid(xs,ys,ground(X,Y)),M_snow)
xs=np.arange(-90,130,.7); ys=np.arange(-10,175,.7); X,Y=np.meshgrid(xs,ys); Z=ground(X,Y,False)-.07; Z[(X>-7.6)&(X<11.6)&(Y<6.6)]-=1.5; mesh('mid',*grid(xs,ys,Z),M_snow)
def farz(x,y):
    s=330+70*(fbm(x*.004+3,x*0,3,31)-.5)*2+22*np.sin(x*.013); e=y-s
    return np.where(e>0,14*(1-np.exp(-e/90))+e*.055+13*(fbm(x*.008,y*.008,4,33)-.45)*sm(0,120,e),e*.1)
xs=np.linspace(-1100,1100,420); ys=np.linspace(240,1250,220); X,Y=np.meshgrid(xs,ys); mesh('far',*grid(xs,ys,np.maximum(farz(X,Y),-3)),snow_mat('snowfar',900.,.03,.3))
# mountains
m=Mat('fell',4200.); g=m.n('ShaderNodeNewGeometry'); nz=m.n('ShaderNodeSeparateXYZ',{0:g.outputs['Normal']}).outputs[2]
tx=m.n('ShaderNodeTexNoise',{0:m.n('ShaderNodeTexCoord').outputs['Object'],2:.02,3:9.,4:.68}).outputs[0]
f=m.math('ADD',nz,m.math('MULTIPLY',m.math('SUBTRACT',tx,.5),.55)); c=m.ramp(f,[(.60,(.045,.05,.062)),(.76,(.80,.85,.92))])
M_fell=m.surf(m.n('ShaderNodeBsdfPrincipled',{'Base Color':c,'Roughness':.8,'Normal':m.n('ShaderNodeBump',{'Strength':.6,'Distance':14.,'Height':tx}).outputs[0]}).outputs[0])
H=np.fromfile('range.f32',np.float32).reshape(1024,1024)
xs=np.linspace(-3300,3300,1024); ys=np.linspace(900,5200,1024); mesh('fells',*grid(xs,ys,H*760-25),M_fell)
# water
m=Mat('water'); tc=m.n('ShaderNodeTexCoord').outputs['Object']; w=m.n('ShaderNodeTexNoise',{0:m.n('ShaderNodeMapping',{0:tc,3:(1,.45,1)}).outputs[0],2:1.6,3:3.,4:.5}).outputs[0]
bp=m.n('ShaderNodeBump',{'Strength':.022,'Distance':1.,'Height':w}).outputs[0]
M_water=m.surf(m.n('ShaderNodeBsdfPrincipled',{'Base Color':(.004,.012,.016,1),'Roughness':.03,'IOR':1.333,'Normal':bp}).outputs[0])
wat=mesh('water',[[-3000,-12,0],[3000,-12,0],[3000,900,0],[-3000,900,0]],[[0,1,2,3]],M_water); wat.pass_index=1
# ---------- forest ----------
for T,x,y,s in ((0,8.35,3.6,1.),(2,10.6,6.8,1.05),(1,7.35,7.0,.95),(1,12.4,3.4,1.),(0,13.2,9.8,1.1),(1,9.4,10.5,.8),(0,6.9,-2.6,.42),(1,-6.4,-5.6,.36)):
    plant(NEAR[T],x,y,gz(x,y),s)
r=np.random.default_rng(8)
for _ in range(34):
    x=-19+r.normal()*5.2; y=19+r.normal()*6.5; z=gz(x,y)
    if z>.25: plant(FAR[r.integers(4)],x,y,z,.55+.5*r.random())
n=0
while n<130:
    y=8+r.random()**1.5*150; x=10+.10*y+abs(r.normal())*(9+.25*y); z=float(ground(np.array([[x]]),np.array([[y]]),False)[0,0])
    if z>.3: plant(FAR[r.integers(4)],x,y,z,.7+.6*r.random()); n+=1
n=0; FX=r.uniform(-900,900,6000); FY=330+r.random(6000)**1.7*620; FZ=farz(FX,FY); dn=fbm(FX*.011,FY*.011,3,44)
for x,y,z,q in zip(FX,FY,FZ,dn):
    if z>.6 and q>.40-(.12 if z<12 else 0) and abs(x)<y*.85: plant(FAR[r.integers(4)],x,y,z,1.+1.*r.random()); n+=1
    if n>1900: break
# reeds by the shore
V=[];F=[]
for _ in range(300):
    c=(-3.6+r.normal()*1.5,0); x=c[0]; y=float(shore(np.array(x)))+r.normal()*.35+.12; h=.22+.42*r.random(); a=r.random()*6.28; b=r.normal(0,.16,2); k=len(V)
    V+= [[x-.0032*math.cos(a),y-.0032*math.sin(a),-.05],[x+.0032*math.cos(a),y+.0032*math.sin(a),-.05],[x+b[0]*.4+.004,y+b[1]*.4,h*.6],[x+b[0],y+b[1],h]]; F+=[[k,k+1,k+2],[k,k+2,k+3]]
m=Mat('reed'); mesh('reed',V,F,m.surf(m.n('ShaderNodeBsdfPrincipled',{'Base Color':(.13,.10,.065,1),'Roughness':.8}).outputs[0]),False)
# ---------- tent ----------
np_=14; HT=3.15; RT=1.62; zt=gz(TENT[0],TENT[1]-1.9)-.16; door=math.radians(238); V=[];F=[]; nt=np_*12; nh=46
for i in range(nh):
    t=i/(nh-1); 
    dw=.52*(1-t/.60)**.75 if t<.60 else 0.; cols=[(math.pi*2*j/nt) for j in range(nt)]
    if dw>.012:
        for sgn in (-1,1):
            tgt=(door+sgn*dw)%(2*math.pi); jn=min(range(nt),key=lambda j:abs((cols[j]-tgt+math.pi)%(2*math.pi)-math.pi)); cols[jn]=tgt
    for j in range(nt):
        th=cols[j]; sag=(1-abs(math.sin(th*np_/2)))**1.0; rr=RT*(1-t*.955)*(1-.055*(1-sag)*math.sin(math.pi*min(1,t*1.05)))-.10*math.sin(math.pi*t)*(1-t)
        rr+=.012*math.sin(th*37+t*9)*(1-t); V.append([rr*math.cos(th),rr*math.sin(th),t*HT])
for i in range(nh-1):
    t=i/(nh-1)
    for j in range(nt):
        q=[np.array(V[k]) for k in (i*nt+j,i*nt+(j+1)%nt)]; mid=(q[0]+q[1])/2; th=math.atan2(mid[1],mid[0]); d=abs((th-door+math.pi)%(2*math.pi)-math.pi)
        if t<.60 and d<.52*(1-t/.60)**.75: continue
        F.append([i*nt+j,i*nt+(j+1)%nt,(i+1)*nt+(j+1)%nt,(i+1)*nt+j])
m=Mat('canvas'); g=m.n('ShaderNodeTexCoord').outputs['Object']; n1=m.n('ShaderNodeTexNoise',{0:g,2:2.2,3:6.,4:.6}).outputs[0]; wv=m.n('ShaderNodeTexNoise',{0:m.n('ShaderNodeMapping',{0:g,3:(1,1,.25)}).outputs[0],2:14.,3:4.}).outputs[0]
col=m.ramp(n1,[(.3,(.38,.29,.19)),(.7,(.66,.55,.40))]); b=m.n('ShaderNodeBump',{'Strength':.35,'Distance':.05,'Height':wv}).outputs[0]
p=m.n('ShaderNodeBsdfPrincipled',{'Base Color':col,'Roughness':.9,'Normal':b}); t=m.n('ShaderNodeBsdfTranslucent',{0:col,1:b})
tent=mesh('tent',V,F,m.surf(m.n('ShaderNodeMixShader',{0:.30,1:p.outputs[0],2:t.outputs[0]}).outputs[0])); tent.location=(TENT[0],TENT[1],zt)
def rod(p,q,r0,r1,mat,seg=10,name='rod',wob=0.):
    p=np.array(p,float);q=np.array(q,float); d=q-p; L=np.linalg.norm(d); d/=L; a=np.cross(d,[0,0,1.] if abs(d[2])<.95 else [1.,0,0]); a/=np.linalg.norm(a); b=np.cross(d,a); V=[];F=[]; ns=7
    for i in range(ns):
        t=i/(ns-1); rr=r0+(r1-r0)*t; o=(rng.normal(0,1,3)*wob if 0<i<ns-1 else 0)
        V+= [list(p+d*L*t+o+(a*math.cos(x)+b*math.sin(x))*rr*(1+rng.normal()*.04)) for x in np.arange(seg)/seg*6.283]
    for i in range(ns-1):
        for j in range(seg): F.append([i*seg+j,i*seg+(j+1)%seg,(i+1)*seg+(j+1)%seg,(i+1)*seg+j])
    n=len(V); V+=[list(p),list(q)]
    for j in range(seg): F.append([n,(j+1)%seg,j,j]); F.append([n+1,(ns-1)*seg+j,(ns-1)*seg+(j+1)%seg,(ns-1)*seg+(j+1)%seg])
    return mesh(name,V,F,mat)
hem=Mat('hem'); M_hem=hem.surf(hem.n('ShaderNodeBsdfPrincipled',{'Base Color':(.20,.115,.06,1),'Roughness':.85}).outputs[0])
for sgn in (-1,1):
    pt=[]
    for t in np.linspace(.0,.592,34):
        th=door+sgn*.52*(1-t/.60)**.75; sag=(1-abs(math.sin(th*np_/2))); rr=RT*(1-t*.955)*(1-.055*(1-sag)*math.sin(math.pi*min(1,t*1.05)))-.10*math.sin(math.pi*t)*(1-t)+.012; pt.append(np.array([TENT[0]+rr*math.cos(th),TENT[1]+rr*math.sin(th),zt+t*HT]))
    V=[];F=[]; ns=8
    for k,p in enumerate(pt):
        dv=pt[min(k+1,33)]-pt[max(k-1,0)]; dv/=np.linalg.norm(dv); aa=np.cross(dv,[0,1.,.2]); aa/=np.linalg.norm(aa); bb=np.cross(dv,aa); V+=[list(p+(aa*math.cos(x)+bb*math.sin(x))*.021) for x in np.arange(ns)/ns*6.283]
    for k in range(33):
        for j in range(ns): F.append([k*ns+j,k*ns+(j+1)%ns,(k+1)*ns+(j+1)%ns,(k+1)*ns+j])
    mesh('hem',V,F,M_hem)
M_wood=bark_mat('wood',((.16,.09,.045),(.36,.23,.13)),16.)
for i in range(np_):
    th=i/np_*6.283+.05; d=np.array([math.cos(th),math.sin(th)]); T=np.array(TENT); a=T+d*RT*1.0; e=T-d*(.20+.12*rng.random()); rod((*a,zt-.1),(*e,zt+HT+.42+.25*rng.random()),.028,.016,M_wood,8)
# snow cap on the fabric, leeward side
# ---------- campfire ----------
fx,fy=FIRE; fz=gz(fx,fy)
m=Mat('char'); g=m.n('ShaderNodeTexCoord').outputs['Object']; n1=m.n('ShaderNodeTexNoise',{0:g,2:16.,3:8.,4:.7}).outputs[0]; vo=m.n('ShaderNodeTexVoronoi',{0:g,2:22.},feature='DISTANCE_TO_EDGE').outputs[0]
glow=m.math('MULTIPLY',m.math('LESS_THAN',vo,.05),m.ramp(n1,[(.48,(0,0,0)),(.62,(1,1,1))])); 
M_char=m.surf(m.n('ShaderNodeBsdfPrincipled',{'Base Color':m.ramp(n1,[(.35,(.012,.010,.009)),(.75,(.10,.075,.06))]),'Roughness':.95,'Normal':m.n('ShaderNodeBump',{'Strength':1.,'Distance':.03,'Height':vo}).outputs[0]}).outputs[0])
for a,l,h in ((.3,.62,.05),(1.35,.58,.09),(2.4,.6,.07),(3.4,.55,.12),(4.5,.6,.06),(5.5,.57,.1)):
    c=np.array([fx,fy]); d=np.array([math.cos(a),math.sin(a)]); rod((*(c+d*l),fz+.03),(*(c-d*.07),fz+.30+h),.055,.042,M_char,12,wob=.006)
rod((fx-.55,fy-.28,fz+.05),(fx+.42,fy-.34,fz+.07),.07,.062,M_char,14,wob=.008)
M_stone=bark_mat('stone',((.07,.072,.078),(.22,.22,.225)),5.)
def rock(x,y,z,s,seed):
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=4,location=(x,y,z)); o=bpy.context.object; me=o.data; n=len(me.vertices); co=np.zeros(n*3,np.float32); me.vertices.foreach_get('co',co); P=co.reshape(-1,3); q=np.random.default_rng(seed)
    P*=1+.42*(fbm(P[:,0]*1.4+P[:,2]*.9+seed,P[:,1]*1.4-P[:,2]*.7,4,seed)-.47)[:,None]*1.6; P*=np.array([1.15,.9,.72])*s*(1+q.normal(0,.12,3)); me.vertices.foreach_set('co',P.ravel()); me.materials.append(M_stone); me.shade_smooth(); o.rotation_euler=(0,0,q.random()*6.28); return o
for i in range(12):
    a=i/12*6.283+rng.normal()*.07; s=.088+.035*rng.random(); X_,Y_=fx+.76*math.cos(a),fy+.76*math.sin(a); rock(X_,Y_,gz(X_,Y_)+.045,s,60+i)
# snowy log bench and firewood
bx,by=fx-1.72,fy-.98; bz=gz(bx,by)-.05
rod((bx-.75,by-.25,bz+.17),(bx+.80,by+.30,bz+.19),.165,.15,bark_mat('bark2',((.030,.026,.023),(.105,.088,.074)),11.),20,wob=.004)
sv=[];sf=[]
for i in range(26):
    t=i/25
    for j in range(9):
        u=j/8*2-1; sv.append([bx-.72+1.48*t,by-.24+.53*t+u*.135,bz+.175+math.sqrt(max(0,1-u*u*.75))*.155+(1-u*u)*(.05+.035*rng.random())*min(1,8*t,8*(1-t))])
for i in range(25):
    for j in range(8): a=i*9+j; sf.append([a,a+9,a+10,a+1])
mesh('benchsnow',sv,sf,M_snowb)
px,py=6.35,.15; pz=gz(px,py)
for row in range(4):
    for k in range(6-row): y0=py+(k+row*.5)*.17; rod((px-.02,y0,pz+.07+row*.145),(px+.62+rng.normal()*.03,y0+.02,pz+.07+row*.145),.078,.074,M_wood,12)
# lantern by the tent
lx,ly=3.35,.95; lz=gz(lx,ly); M_metal=Mat('metal'); M_metal=M_metal.surf(M_metal.n('ShaderNodeBsdfPrincipled',{'Base Color':(.05,.05,.055,1),'Metallic':.9,'Roughness':.4}).outputs[0])
rod((lx,ly,lz),(lx,ly,lz+.045),.085,.085,M_metal,18); rod((lx,ly,lz+.24),(lx,ly,lz+.30),.085,.03,M_metal,18)
for i in range(4): a=i*1.571+.4; rod((lx+.07*math.cos(a),ly+.07*math.sin(a),lz+.04),(lx+.07*math.cos(a),ly+.07*math.sin(a),lz+.25),.006,.006,M_metal,6)
m=Mat('flamebulb'); fb=rod((lx,ly,lz+.07),(lx,ly,lz+.17),.022,.008,m.surf(m.n('ShaderNodeEmission',{0:(1,.55,.2,1),1:0.}).outputs[0]),10,name='bulb')
# ---------- light ----------
def light(name,typ,loc,e,col,size=.1,group=None,rot=None):
    d=bpy.data.lights.new(name,typ); d.energy=e; d.color=col
    if typ=='SUN': d.angle=size
    else: d.shadow_soft_size=size
    o=bpy.data.objects.new(name,d); o.location=loc; o['g']=group or 'env'; o['e']=e
    if rot: o.rotation_euler=rot
    sc.collection.objects.link(o); return o
light('f1','POINT',(fx,fy,fz+.62),230,(1,.40,.12),.17,'fire'); light('f2','POINT',(fx+.05,fy-.03,fz+.24),60,(1,.27,.06),.12,'fire')
light('t1','POINT',(TENT[0],TENT[1]+.1,zt+.55),105,(1,.52,.20),.16,'tent'); light('t2','POINT',(lx,ly,lz+.13),11,(1,.50,.18),.03,'tent')
light('sun','SUN',(0,0,50),1,(1,1,1),.01,'env')
cam=bpy.data.cameras.new('c'); co=bpy.data.objects.new('cam',cam); sc.collection.objects.link(co); sc.camera=co; cam.lens=27.5; cam.sensor_width=36; cam.clip_end=9000
co.location=(0,-9,gz(0,-9)+1.52); co.rotation_euler=(math.radians(92.6),0,0); print('cam z',co.location.z)
from bpy_extras.object_utils import world_to_camera_view as w2c
from mathutils import Vector
sc.render.resolution_x=2240; sc.render.resolution_y=1332
import json; P=lambda *a:[round(v,4) for v in (lambda q:(q.x,1-q.y))(w2c(sc,co,Vector(a)))]
json.dump({'fire':P(fx,fy,fz+.10),'fireTop':P(fx,fy,fz+1.10),'horizon':P(0,3000,0),'tent':P(*TENT,zt+1)},open('lake.json','w')); print(open('lake.json').read())
bpy.ops.wm.save_as_mainfile(filepath='/home/claude/art/lake.blend',compress=False)
