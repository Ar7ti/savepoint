import bpy, numpy as np, math
def clear():
    bpy.ops.wm.read_factory_settings(use_empty=True)
def mesh(name, v, f, mat=None, smooth=True, midx=None, link=True):
    """v Nx3, f MxK (K=3|4)"""
    v=np.asarray(v,np.float32); f=np.asarray(f,np.int32); m=bpy.data.meshes.new(name)
    m.vertices.add(len(v)); m.vertices.foreach_set('co',v.ravel())
    k=f.shape[1]; m.loops.add(f.size); m.loops.foreach_set('vertex_index',f.ravel())
    m.polygons.add(len(f)); m.polygons.foreach_set('loop_start',np.arange(0,f.size,k,dtype=np.int32))
    m.update(calc_edges=True); m.validate()
    m.polygons.foreach_set('use_smooth',np.full(len(f),smooth))
    for x in (mat if isinstance(mat,(list,tuple)) else [mat]):
        if x: m.materials.append(x)
    if midx is not None: m.polygons.foreach_set('material_index',np.asarray(midx,np.int32))
    if link:
        o=bpy.data.objects.new(name,m); bpy.context.scene.collection.objects.link(o); return o
    return m
def inst(name,m,loc,rot=(0,0,0),s=1):
    o=bpy.data.objects.new(name,m); o.location=loc; o.rotation_euler=rot; o.scale=(s,s,s) if np.isscalar(s) else s
    bpy.context.scene.collection.objects.link(o); return o
def grid(xs,ys,Z):
    X,Y=np.meshgrid(xs,ys); n,m=X.shape; v=np.stack([X,Y,Z],-1).reshape(-1,3); i=np.arange(n*m).reshape(n,m)
    f=np.stack([i[:-1,:-1],i[:-1,1:],i[1:,1:],i[1:,:-1]],-1).reshape(-1,4); return v,f
def vnoise(x,y,seed=0):
    xi=np.floor(x).astype(np.int64); yi=np.floor(y).astype(np.int64); a=x-xi; b=y-yi; a=a*a*(3-2*a); b=b*b*(3-2*b)
    def h(i,j):
        n=(i*374761393+j*668265263+seed*1274126177)&0xffffffff; n=((n^(n>>13))*1274126177)&0xffffffff; return ((n^(n>>16))&0xffffff)/16777216.
    p=h(xi,yi);q=h(xi+1,yi);r=h(xi,yi+1);t=h(xi+1,yi+1); return (p+(q-p)*a)*(1-b)+(r+(t-r)*a)*b
def fbm(x,y,o=5,seed=0):
    v=0;a=.5
    for i in range(o): v=v+a*vnoise(x,y,seed+i); x,y=x*1.6-y*1.2,x*1.2+y*1.6; a*=.5
    return v
def sm(a,b,x): t=np.clip((x-a)/(b-a),0,1); return t*t*(3-2*t)
class Mat:
    """Tiny wrapper around material nodes"""
    def __init__(s,name,haze=False):
        s.m=bpy.data.materials.new(name); s.m.use_nodes=True; s.t=s.m.node_tree; s.t.nodes.clear(); s.out=s.n('ShaderNodeOutputMaterial'); s.haze=haze
    def n(s,typ,inp=None,**kw):
        x=s.t.nodes.new(typ)
        for k,v in kw.items(): setattr(x,k,v)
        for k,v in (inp or {}).items():
            if isinstance(v,bpy.types.NodeSocket): s.t.links.new(v,x.inputs[k])
            else: x.inputs[k].default_value=v
        return x
    def link(s,a,b): s.t.links.new(a,b)
    def math(s,op,a,b=0.): return s.n('ShaderNodeMath',{0:a,1:b},operation=op).outputs[0]
    def ramp(s,fac,stops):
        r=s.n('ShaderNodeValToRGB',{0:fac}); e=r.color_ramp.elements
        while len(e)<len(stops): e.new(.5)
        for x,(p,c) in zip(e,stops): x.position=p; x.color=(*c,1) if len(c)==3 else c
        return r.outputs[0]
    def mix(s,f,a,b): x=s.n('ShaderNodeMix',data_type='RGBA'); [s.link(v,x.inputs[i]) if isinstance(v,bpy.types.NodeSocket) else setattr(x.inputs[i],'default_value',v if i==0 else (*v,1)) for i,v in ((0,f),(6,a),(7,b))]; return x.outputs[2]
    def surf(s,sh):
        if s.haze:
            d=s.n('ShaderNodeCameraData').outputs['View Distance']; f=s.math('SUBTRACT',1.,s.math('EXPONENT',s.math('DIVIDE',d,-s.haze)))
            hz=s.n('ShaderNodeAttribute',attribute_type='VIEW_LAYER',attribute_name='haze'); e=s.n('ShaderNodeEmission',{0:hz.outputs['Color']})
            sh=s.n('ShaderNodeMixShader',{0:f,1:sh,2:e.outputs[0]}).outputs[0]
        s.link(sh,s.out.inputs[0]); return s.m
