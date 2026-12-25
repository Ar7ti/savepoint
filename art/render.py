import sys, bpy, math, time, json, numpy as np
from lib import *
job,w,spp=sys.argv[1],int(sys.argv[2]),int(sys.argv[3]); out=sys.argv[4]
bpy.ops.wm.open_mainfile(filepath='/home/claude/art/lake.blend')
sc=bpy.context.scene; bpy.context.view_layer.update(); D=bpy.data.objects
r=sc.render; r.engine='CYCLES'; r.resolution_x=w; r.resolution_y=int(w*1332/2240); r.resolution_percentage=100
c=sc.cycles; c.samples=spp; c.use_adaptive_sampling=True; c.adaptive_threshold=.02; c.use_denoising=True; c.denoiser='OPENIMAGEDENOISE'; c.max_bounces=6; c.diffuse_bounces=2; c.glossy_bounces=3; c.transmission_bounces=4; c.caustics_reflective=False; c.caustics_refractive=False; c.sample_clamp_indirect=4; c.use_light_tree=True
r.use_persistent_data=False; sc.view_settings.view_transform='Raw' if False else 'Standard'
r.image_settings.file_format='OPEN_EXR'; r.image_settings.color_depth='16'; r.image_settings.color_mode='RGBA'; r.film_transparent=False
from bpy_extras.object_utils import world_to_camera_view as w2c
from mathutils import Vector
f1=D['f1'].location; t=D['tent'].location
P=lambda v:[round(q,4) for q in (lambda q:(q.x,1-q.y))(w2c(sc,D['cam'],Vector(v)))]
json.dump({'fire':P((f1.x,f1.y,f1.z-.52)),'fireTop':P((f1.x,f1.y,f1.z+.48)),'horizon':P((0,5000,0)),'tent':P((t.x,t.y,t.z+1)),'lamp':P(D['t2'].location)},open('lake.json','w'))
W=sc.world or bpy.data.worlds.new('w'); sc.world=W; W.use_nodes=True; nt=W.node_tree; nt.nodes.clear()
m=Mat.__new__(Mat); m.t=nt; m.haze=None
O=m.n('ShaderNodeOutputWorld'); 
def sun(el,az,e,col,ang=.009):
    s=D['sun']; s['e']=e; s.data.color=col; s.data.angle=ang; s.rotation_euler=(math.radians(90-el),0,math.radians(180-az)); s['on']=1
def dirs():
    g=m.n('ShaderNodeTexCoord').outputs['Generated']; s=m.n('ShaderNodeSeparateXYZ',{0:g}); return g,s
def clouds(g,s,scale,lo,hi,seed=0.):
    z=m.math('ADD',m.math('MAXIMUM',s.outputs[2],0.),.09); uv=m.n('ShaderNodeCombineXYZ',{0:m.math('DIVIDE',s.outputs[0],z),1:m.math('DIVIDE',s.outputs[1],z),2:seed}).outputs[0]
    mp=m.n('ShaderNodeMapping',{0:uv,3:(1.,.42,1.),2:(0,0,.5)}).outputs[0]; n=m.n('ShaderNodeTexNoise',{0:mp,2:scale,3:9.,4:.62,8:1.1}).outputs[0]
    k=m.n('ShaderNodeMapRange',{0:n,1:lo,2:hi},interpolation_type='SMOOTHSTEP').outputs[0]; return m.math('MULTIPLY',k,m.n('ShaderNodeMapRange',{0:s.outputs[2],1:.0,2:.10}).outputs[0])
def glow(g,el,az,p):
    d=(math.sin(math.radians(az))*math.cos(math.radians(el)),math.cos(math.radians(az))*math.cos(math.radians(el)),math.sin(math.radians(el)))
    x=m.n('ShaderNodeVectorMath',{0:g,1:d},operation='DOT_PRODUCT').outputs['Value']; return m.math('POWER',m.math('MAXIMUM',x,0.),p)
MOOD={
 # zenith, middle, horizon, strength, sun(height, azimuth, strength, colour), clouds, haze
 'night':  dict(sky=[(0,(.050,.135,.150)),(.09,(.030,.092,.118)),(.30,(.010,.034,.060)),(1,(.003,.009,.022))],sun=(21,2,.42,(.62,.78,1.)),cloud=((.09,.15,.18),.52,.80,.25),haze=(.030,.082,.100)),
 'morning':dict(sky=[(0,(1.0,.52,.34)),(.07,(.86,.50,.42)),(.22,(.36,.36,.48)),(1,(.07,.13,.27))],sun=(5,17,2.2,(1.,.62,.40)),cloud=((1.15,.52,.42),.46,.72,.9),haze=(.62,.42,.40),glow=(3,17,(1.6,.80,.38),14)),
 'day':    dict(sky=[(0,(.62,.74,.82)),(.08,(.42,.58,.72)),(.28,(.17,.32,.52)),(1,(.045,.12,.27))],sun=(17,24,3.0,(1.,.88,.72)),cloud=((1.05,1.0,.98),.50,.78,.85),haze=(.46,.58,.68),glow=(15,24,(.9,.75,.55),9)),
 'evening':dict(sky=[(0,(1.0,.36,.13)),(.05,(.80,.27,.19)),(.17,(.27,.13,.25)),(.42,(.065,.06,.155)),(1,(.014,.022,.07))],sun=(3,-5,1.1,(1.,.45,.22)),cloud=((1.25,.38,.24),.45,.74,.9),haze=(.27,.115,.145),glow=(1,-5,(2.2,.72,.20),22)),
}
def env(name):
    q=MOOD[name]; g,s=dirs(); col=m.ramp(s.outputs[2],q['sky'])
    if 'glow' in q:
        e,a,gc,p=q['glow']; col=m.n('ShaderNodeVectorMath',{0:col,1:m.n('ShaderNodeVectorMath',{0:gc,'Scale':glow(g,e,a,p)},operation='SCALE').outputs[0]},operation='ADD').outputs[0]
    cc,lo,hi,k=q['cloud']; cl=m.math('MULTIPLY',clouds(g,s,1.15,lo,hi),k)
    # clouds are brighter near the sun and darker towards the zenith
    shade=m.n('ShaderNodeMapRange',{0:s.outputs[2],1:0.,2:.6,3:1.,4:.32}).outputs[0]; ccol=m.n('ShaderNodeVectorMath',{0:cc,'Scale':shade},operation='SCALE').outputs[0]
    col=m.mix(cl,col,ccol)
    if name=='night': # soft aurora green, so the snow and water catch its light
        a=m.math('MULTIPLY',glow(g,30,-20,5.),.035); col=m.n('ShaderNodeVectorMath',{0:col,1:m.n('ShaderNodeVectorMath',{0:(.10,.9,.55),'Scale':a},operation='SCALE').outputs[0]},operation='ADD').outputs[0]
    m.link(m.n('ShaderNodeBackground',{0:col,1:1.}).outputs[0],O.inputs[0]); sc['haze']=(*q['haze'],1.); sun(*q['sun'])
def black(): sc['haze']=(0.,0.,0.,1.); m.link(m.n('ShaderNodeBackground',{0:(0,0,0,1)}).outputs[0],O.inputs[0])
def groups(on):
    for o in D:
        if o.type=='LIGHT': o.hide_render=o['g']!=on; o.data.energy=o['e'] if o['g']==on else 0
black()
if job in MOOD: env(job); groups('env')
elif job=='fire': groups('fire')
elif job=='tent': groups('tent')
elif job=='data':
    groups('none'); mt=Mat('data'); d=mt.n('ShaderNodeCameraData').outputs['View Distance']; ix=mt.n('ShaderNodeObjectInfo').outputs['Object Index']
    dep=mt.math('DIVIDE',6.,mt.math('ADD',d,6.)); cc=mt.n('ShaderNodeCombineColor',{0:dep,1:ix,2:1.}).outputs[0]; mt.surf(mt.n('ShaderNodeEmission',{0:cc}).outputs[0]); bpy.context.view_layer.material_override=mt.m; c.use_denoising=False; c.max_bounces=0
r.filepath=out; t0=time.time(); bpy.ops.render.render(write_still=True); print(job,'sec',round(time.time()-t0,1))
