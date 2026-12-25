// Living scene: a 3D render of a lake with firelight, water, aurora, snow and flames animated on the GPU.
{
  const HZ = .559, FIRE = [.6918, .815], AR = 2560 / 1522;
  const AURORA = `vec3 aurora(vec2 u,float t){
  vec3 c=vec3(0); float x=u.x*AR;
  for(int i=0;i<3;i++){
    float k=float(i), w=fbm(vec2(x*1.1+k*3.7+t*.016,t*.02+k*9.))-.5, y0=.405-k*.085+w*.42+.05*sin(x*2.3+k*2.+t*.05);
    float d=y0-u.y, ray=.45+.75*pow(vn(vec2(x*26.+w*30.+k*11.,t*.22+k)),1.6)*(.55+.45*vn(vec2(x*70.+w*60.,t*.5)));
    float I=smoothstep(-.014,.012,d)*exp(-max(d,0.)*(8.5-k*1.6))*ray*smoothstep(.22,.62,fbm(vec2(x*.85-k*2.+t*.012,k*5.+t*.017)));
    vec3 col=mix(vec3(.10,1.,.52),vec3(.10,.62,.86),smoothstep(.02,.16,d)); col=mix(col,vec3(.52,.20,.86),smoothstep(.13,.34,d)); c+=col*I*(.62-.13*k);
  } return c; }`;
  const LIB = `#version 300 es
precision highp float;
float h1(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*f*(f*(f*6.-15.)+10.); return mix(mix(h1(i),h1(i+vec2(1,0)),f.x),mix(h1(i+vec2(0,1)),h1(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ float a=.5,v=0.; for(int i=0;i<5;i++){ v+=a*vn(p); p=mat2(1.6,1.2,-1.2,1.6)*p; a*=.5; } return v; }`;
  // the flicker is the same for the whole picture, so it is counted once per frame
  const VS = LIB + `
layout(location=0) in vec2 p; out vec2 s; flat out vec3 fk; uniform float t;
void main(){ s=p*.5+.5; s.y=1.-s.y; gl_Position=vec4(p,0,1); fk=vec3(.80+.16*vn(vec2(t*5.2,1.))+.12*vn(vec2(t*11.,7.))+.08*sin(t*2.3),.94+.06*vn(vec2(t*1.3,3.)),.6+.4*vn(vec2(t*.1,2.))); }`;
  // The aurora is soft and slow: it is painted small, twenty times a second, and stretched over the sky and the water.
  const SKY = [1024, 192, .67], AF = LIB + `
in vec2 s; out vec4 o; uniform float t; const float AR=${AR.toFixed(5)};
AURORA
void main(){ vec3 c=aurora(vec2(s.x,s.y*${SKY[2]}),t); o=vec4(sqrt(c*.5)+(h1(gl_FragCoord.xy+fract(t))-.5)/255.,1); }`.replace('AURORA', () => AURORA);
  const FS = LIB + `
in vec2 s; flat in vec3 fk; out vec4 o;
uniform sampler2D A,B,F,T,D,N; uniform vec4 fit; uniform vec2 px,mouse; uniform float t,mixAB,fireI,night,mist,shade,fade; uniform vec3 fogc;
const float HZ=${HZ}; const vec2 FP=vec2(${FIRE[0]},${FIRE[1]}); const float AR=${AR.toFixed(5)};
vec3 dec(vec3 c){ return pow(c,vec3(2.2))*2.; }
vec3 aurora(vec2 u){ vec3 c=textureLod(N,vec2(u.x,1.-u.y/${SKY[2]}),0.).rgb; return c*c*2.; }
float fl(vec2 q,float t,float I){ // flame tongues, q.y: 0 at the logs, 1 at the top
  float up=clamp(q.y,0.,1.6); vec2 n=vec2(fbm(vec2(q.x*2.2+3.,q.y*1.5-t*1.55)),fbm(vec2(q.x*2.2-7.,q.y*1.5-t*1.7+4.)))-.48;
  q.x+=n.x*(.16+.75*up)+.10*sin(t*2.1+up*3.)*up; q.y+=n.y*.34;
  float w=.50*pow(clamp(1.-q.y/(.86+.32*I),0.,1.),.72)*(.72+.45*smoothstep(-.12,.16,q.y));
  float b=1.-smoothstep(w*.12,w+.012,abs(q.x)), e=fbm(vec2(q.x*5.,q.y*2.6-t*2.6)); return b*smoothstep(-.10,.02,q.y)*smoothstep(1.02+.3*I,.72,up)*(1.28-e*(.55+1.25*up)); }
void main(){
  vec2 u=fit.xy+s*fit.zw; vec4 d0=textureLod(D,u,0.); u+=mouse*(d0.r-.30)*.011; vec4 d=textureLod(D,u,0.); float water=d.g, sky=1.-smoothstep(.2,.8,d.b);
  vec2 q=u;
  // ripples on the water and hot air above the fire
  float dy=max(u.y-HZ,.0015), wv=0.; if(water>.01){ float pr=1./dy; vec2 w=vec2((u.x-.5)*AR*pr*1.5,pr*.55);
    float n1=vn(w*vec2(1.6,3.4)+vec2(t*.22,t*.55))-.5, n2=vn(w*vec2(3.9,8.)-vec2(t*.35,-t*.8))-.5; wv=(n1+n2*.55)*smoothstep(.0,.05,dy);
    vec2 qw=u+vec2(wv*.0035,wv*.027*min(1.,dy*9.+.10)); if(water>.5&&textureLod(D,qw,0.).g>.5) q=qw; }
  vec2 fr=(u-FP)*vec2(AR,1.); float heat=exp(-fr.x*fr.x*900.)*smoothstep(.0,-.05,fr.y)*smoothstep(-.34,-.06,fr.y); if(heat>.004) q.x+=(vn(vec2(u.x*90.,u.y*60.+t*3.))-.5)*.0034*heat*fireI;
  vec3 env=mix(dec(texture(A,q).rgb),dec(texture(B,q).rgb),mixAB);
  // flickering firelight on the snow, firs and tent fabric
  vec3 c=env+dec(texture(F,q).rgb)*fk.x*fireI+dec(texture(T,q).rgb)*fk.y;
  if(night>.01){
    vec3 a=vec3(0); if(sky>.01) a=aurora(u)*sky; if(water>.01){ vec2 m=vec2(q.x,2.*HZ-q.y+wv*.05); a+=aurora(m)*water*(1.-textureLod(D,m,0.).b)*.42*smoothstep(0.,.05,dy); } c+=a*night*.62;
    c+=vec3(.05,.42,.30)*night*(1.-sky)*(1.-water)*env*1.1*fk.z;
    if(sky>.01){ vec2 g=u*vec2(AR,1.)*170.,id=floor(g); float r=h1(id); vec2 sp=fract(g)-.5-(vec2(h1(id+3.),h1(id+9.))-.5)*.7; float st=step(.915,r)*exp(-dot(sp,sp)*(90.+260.*h1(id+5.)))*(.5+.5*sin(t*(1.+3.*h1(id+2.))+r*90.)); c+=vec3(.85,.93,1.)*st*sky*night*pow((r-.915)/.085,3.)*1.6*smoothstep(.45,.1,u.y); }
    vec2 mp=(u-vec2(.515,.135))*vec2(AR,1.); float md=length(mp), disc=smoothstep(.0215,.0200,md)*sky; if(disc>0.) c=mix(c,vec3(1.35,1.30,1.12)*(.80+.28*fbm(mp*95.+4.)),disc*smoothstep(.35,1.,night)); c+=vec3(.62,.76,.80)*night*sky*(.11*exp(-md*20.)+.028*exp(-md*5.));
    c+=vec3(.75,.85,.85)*night*water*exp(-pow((u.x-.515)*AR*9.,2.))*pow(clamp(.46+wv*1.5,0.,1.),7.)*.95*smoothstep(0.,.02,dy)*smoothstep(.15,.03,dy);
  }
  // mist over the lake
  float far=1.-smoothstep(.012,.22,d.r); float band=exp(-pow((u.y-HZ-.006)/.050,2.))*mist*far*(1.-sky*.8); if(band>.002) c=mix(c,fogc*1.1,clamp(band*smoothstep(.30,.78,fbm(vec2(u.x*AR*2.6-t*.020,(u.y-HZ)*15.+t*.012))),0.,.85));
  // flames
  vec2 fq=(FP-u)*vec2(AR,1.)/(.150*(.80+.26*fireI)); fq.x=-fq.x*1.45; if(abs(fq.x)<1.2&&fq.y>-.2&&fq.y<1.7){
    float f=max(fl(fq,t,fireI),fl(fq*vec2(1.5,1.32)+vec2(.20,.0),t*1.13+20.,fireI)*.92); f=clamp(f,0.,1.35);
    vec3 fc=vec3(1.7,.30,.035)*smoothstep(.05,.42,f)+vec3(1.5,1.02,.16)*smoothstep(.36,.80,f)+vec3(.9,1.2,.85)*smoothstep(.80,1.25,f); float al=smoothstep(.04,.40,f); c=c*(1.-al*.80)+fc*al*(.92+.25*fireI); }
  float gd=length(fr+vec2(0.,.050)); c+=vec3(1.,.40,.12)*fireI*fk.x*(.16*exp(-gd*15.)+.050*exp(-gd*4.6));
  // room for text and a light vignette
  float sh=smoothstep(.62,.0,s.x+(.35-s.y)*.12)*smoothstep(-.35,1.,s.y); c*=1.-shade*sh*.80; c*=1.-shade*.30*smoothstep(.25,.0,s.y)*smoothstep(.7,.0,s.x);
  vec2 v=s-.5; c*=1.-dot(v,v)*.62; c*=fade;
  c=clamp((c*(2.51*c+.03))/(c*(2.43*c+.59)+.14),0.,1.); c=pow(c,vec3(1./2.2)); c+=(h1(s*px+fract(t))-.5)*.018; o=vec4(c,1);
}`;
  const PV = `#version 300 es
layout(location=0) in vec4 a; layout(location=1) in vec4 b; uniform float dpr; out vec4 k; void main(){ gl_Position=vec4(a.x*2.-1.,1.-a.y*2.,0,1); gl_PointSize=a.z*dpr; k=vec4(b.rgb,a.w); }`;
  const PF = `#version 300 es
precision mediump float; in vec4 k; out vec4 o; void main(){ vec2 q=gl_PointCoord*2.-1.; float d=length(q),i=fract(k.a), typ=floor(k.a); float g=typ<.5?smoothstep(1.,.15,d):(exp(-d*d*9.)+max(0.,1.-abs(q.x*q.y)*44.)*exp(-d*3.6)*.55)*smoothstep(1.,.7,d); o=vec4(k.rgb*g*i,0.); }`;

  const MOOD = {
    night: { fire: 1, night: 1, mist: .75, fog: [.050, .110, .125], shade: .72, snow: .55, star: 1, ui: '#0b161c' },
    morning: { fire: .55, night: 0, mist: .85, fog: [.46, .33, .31], shade: 1, snow: .45, star: .22, ui: '#1a1a22' },
    day: { fire: .42, night: 0, mist: .5, fog: [.33, .41, .47], shade: 1, snow: .8, star: 0, ui: '#10202b' },
    evening: { fire: .85, night: .10, mist: .8, fog: [.36, .15, .17], shade: .95, snow: .4, star: .62, ui: '#1b1320' },
  };
  // Around each boundary one lighting fades into the next over an hour.
  const DAY = [[0, 'night'], [6, 'night'], [7.5, 'morning'], [10, 'morning'], [11.5, 'day'], [15, 'day'], [16.5, 'evening'], [20, 'evening'], [21.5, 'night'], [24, 'night']];
  function phase(h) {
    const i = Math.max(1, DAY.findIndex(([x]) => x > h)), [a, from] = DAY[i - 1], [b, to] = DAY[i];
    return { from, to, k: from === to ? 0 : (h - a) / (b - a) };
  }
  const rng = (s) => () => { s = (s + 0x6d2b79f5) | 0; let x = Math.imul(s ^ (s >>> 15), 1 | s); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return ((x ^ (x >>> 14)) >>> 0) / 4294967296; };

  class Scene {
    constructor(cv) {
      Object.assign(this, { cv, stars: 0, level: 1, heat: 1, on: true, woke: 0, q: 1, lag: 0, m: [0, 0], mt: [0, 0], fade: 0, tex: {}, sparks: [] });
      this.still = matchMedia('(prefers-reduced-motion: reduce)').matches;
      const g = this.g = cv.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance' });
      const r = rng(5); this.flakes = Array.from({ length: 420 }, () => ({ x: r(), y: r(), z: r() ** 2.2, p: r() * 6.28, v: .7 + r() * .6 }));
      this.sky = []; this.still ||= !g;
      new ResizeObserver(() => this.resize()).observe(cv); this.resize();
      addEventListener('pointermove', (e) => { this.mt = [(e.clientX / innerWidth - .5) * 2, (e.clientY / innerHeight - .5) * 2]; });
      for (const n of ['pointermove', 'pointerdown', 'keydown', 'wheel', 'focus']) addEventListener(n, () => { this.woke = performance.now(); }, { passive: true });
      setInterval(() => this.sync(), 60_000);
      if (!g) return void (this.ready = this.sync()); // no WebGL on this computer: a still picture
      // a driver update or sleep can take the graphics away: build everything again
      cv.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.live = false; });
      cv.addEventListener('webglcontextrestored', () => { this.tex = {}; this.ph = null; this.drawn = NaN; this.setup(); this.sync(); });
      this.setup(); this.ready = this.sync();
      this.tick = this.tick.bind(this); requestAnimationFrame(this.tick);
    }
    setup() {
      const g = this.g; this.fast = g.getExtension('KHR_parallel_shader_compile'); this.main = this.prog(VS, FS); this.pts = this.prog(PV, PF); this.aur = this.prog(VS, AF);
      const n = this.tex.sky = g.createTexture(); g.bindTexture(g.TEXTURE_2D, n); g.texStorage2D(g.TEXTURE_2D, 1, g.RGBA8, SKY[0], SKY[1]); this.soft(); this.fb = g.createFramebuffer(); g.bindFramebuffer(g.FRAMEBUFFER, this.fb); g.framebufferTexture2D(g.FRAMEBUFFER, g.COLOR_ATTACHMENT0, g.TEXTURE_2D, n, 0); g.bindFramebuffer(g.FRAMEBUFFER, null);
      const quad = g.createBuffer(); g.bindBuffer(g.ARRAY_BUFFER, quad); g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), g.STATIC_DRAW);
      this.va = g.createVertexArray(); g.bindVertexArray(this.va); g.enableVertexAttribArray(0); g.vertexAttribPointer(0, 2, g.FLOAT, false, 0, 0);
      this.vp = g.createVertexArray(); g.bindVertexArray(this.vp); this.buf = g.createBuffer(); g.bindBuffer(g.ARRAY_BUFFER, this.buf);
      for (const l of [0, 1]) { g.enableVertexAttribArray(l); g.vertexAttribPointer(l, 4, g.FLOAT, false, 32, l * 16); }
    }
    prog(v, f) {
      const g = this.g, p = g.createProgram();
      for (const [t, s] of [[g.VERTEX_SHADER, v], [g.FRAGMENT_SHADER, f]]) { const x = g.createShader(t); g.shaderSource(x, s); g.compileShader(x); g.attachShader(p, x); }
      g.linkProgram(p); return { p, u: {} };
    }
    // The programs are built in the background; until then the screen is already usable without the scene.
    built() {
      const g = this.g, all = [this.main, this.pts, this.aur]; if (g.isContextLost() || this.fast && !all.every(({ p }) => g.getProgramParameter(p, this.fast.COMPLETION_STATUS_KHR))) return false;
      for (const { p, u } of all) { if (!g.getProgramParameter(p, g.LINK_STATUS)) throw new Error(g.getProgramInfoLog(p) || g.getAttachedShaders(p).map((s) => g.getShaderInfoLog(s)).join('\n')); for (let i = 0; i < g.getProgramParameter(p, g.ACTIVE_UNIFORMS); i++) { const n = g.getActiveUniform(p, i).name; u[n] = g.getUniformLocation(p, n); } }
      return (this.live = true);
    }
    soft() { const g = this.g; for (const k of [g.TEXTURE_WRAP_S, g.TEXTURE_WRAP_T]) g.texParameteri(g.TEXTURE_2D, k, g.CLAMP_TO_EDGE); for (const k of [g.TEXTURE_MIN_FILTER, g.TEXTURE_MAG_FILTER]) g.texParameteri(g.TEXTURE_2D, k, g.LINEAR); }
    async load(name) {
      if (this.tex[name]) return this.tex[name];
      const img = new Image(); img.src = `art/${name}.webp`; await img.decode();
      const g = this.g, t = g.createTexture(); g.bindTexture(g.TEXTURE_2D, t); g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, g.RGBA, g.UNSIGNED_BYTE, img);
      this.soft(); if (name === 'data') this.chart(img); return (this.tex[name] = t);
    }
    // One star per written day: most are faint dust along a band, a few are bright. They stand only where the picture has open sky.
    chart(img) {
      const w = 320, h = 190, c = Object.assign(document.createElement('canvas'), { width: w, height: h }).getContext('2d', { willReadFrequently: true }); c.drawImage(img, 0, 0, w, h);
      const d = c.getImageData(0, 0, w, h).data, open = (x, y) => [[0, 0], [.012, 0], [-.012, 0], [0, .014]].every(([i, j]) => { const X = Math.round((x + i) * w), Y = Math.round((y + j) * h); return X >= 0 && X < w && d[(Math.max(0, Y) * w + X) * 4 + 2] < 60; });
      const q = rng(1204); this.sky = [];
      while (this.sky.length < 366) {
        const x = q(), band = q() < .62, y = band ? .245 - x * .19 + (q() + q() + q() - 1.5) * .085 : q() * .31, s = q(), p = q() * 6.28;
        if (y > .012 && open(x, y) && Math.hypot((x - .515) * AR, y - .135) > .055) this.sky.push({ x, y, s: s ** 4, p });
      }
    }
    async sync() {
      const now = new Date(), ph = this.force ? { from: this.force, to: this.force, k: 0 } : phase(now.getHours() + now.getMinutes() / 60);
      if (this.g) await Promise.all([ph.from, ph.to, 'fire', 'tent', 'data'].map((n) => this.load(n)));
      this.ph = ph;
      for (const n of Object.keys(MOOD)) if (this.tex[n] && n !== ph.from && n !== ph.to) { this.g.deleteTexture(this.tex[n]); delete this.tex[n]; }
      const near = ph.k < .5 ? ph.from : ph.to;
      document.documentElement.style.setProperty('--ground', MOOD[near].ui); document.documentElement.dataset.mood = near; if (!this.g) this.cv.style.background = `url(art/${near}.webp) 82% 50%/cover`;
      this.dirty = true;
    }
    setStars(n) { this.stars = Math.min(n, 366); this.dirty = true; }
    resize() {
      const d = this.d = Math.min(devicePixelRatio || 1, 1.5) * this.q, W = this.W = this.cv.clientWidth, H = this.H = this.cv.clientHeight; if (!W || !H) return;
      this.cv.width = Math.round(W * d); this.cv.height = Math.round(H * d);
      // the image covers the whole window; in a narrow one the campfire and tent on the right stay visible
      const a = W / H; this.fit = a > AR ? [0, (1 - AR / a) * .72, 1, AR / a] : [(1 - a / AR) * .82, 0, a / AR, 1]; this.dirty = true;
      if (this.live && this.ph) this.frame(this.last || 0); // a resized canvas is empty until it is drawn
    }
    toScreen(x, y) { const f = this.fit; return [(x - f[0]) / f[2], (y - f[1]) / f[3]]; }
    frame(ms) {
      const g = this.g, { from, to, k } = this.ph, a = MOOD[from], b = MOOD[to], L = (x) => a[x] + (b[x] - a[x]) * k, t = this.still ? 12 : ms / 1000 % 7200, dt = Math.min(.05, (ms - (this.prev || ms)) / 1000); this.prev = ms;
      this.heat += (this.level - this.heat) * Math.min(1, dt * 1.1 + (this.still ? 1 : 0)); this.fade = this.still ? 1 : Math.min(1, this.fade + dt * 1.6);
      for (const i of [0, 1]) this.m[i] += ((this.still ? 0 : this.mt[i]) - this.m[i]) * Math.min(1, dt * 2.2);
      const fire = L('fire') * this.heat, M = this.main, u = M.u;
      g.disable(g.BLEND); g.bindVertexArray(this.va);
      if (L('night') > .01 && !(Math.abs(t - this.drawn) < .045)) { this.drawn = t; g.bindFramebuffer(g.FRAMEBUFFER, this.fb); g.viewport(0, 0, SKY[0], SKY[1]); g.useProgram(this.aur.p); g.uniform1f(this.aur.u.t, t); g.drawArrays(g.TRIANGLES, 0, 3); g.bindFramebuffer(g.FRAMEBUFFER, null); }
      g.viewport(0, 0, this.cv.width, this.cv.height); g.useProgram(M.p);
      [from, to, 'fire', 'tent', 'data', 'sky'].forEach((n, i) => { g.activeTexture(g.TEXTURE0 + i); g.bindTexture(g.TEXTURE_2D, this.tex[n]); g.uniform1i(u['ABFTDN'[i]], i); });
      g.uniform4fv(u.fit, this.fit); g.uniform2f(u.px, this.cv.width, this.cv.height); g.uniform2fv(u.mouse, this.m); g.uniform1f(u.t, t); g.uniform1f(u.mixAB, k); g.uniform1f(u.fireI, fire); g.uniform1f(u.night, L('night'));
      g.uniform1f(u.mist, L('mist')); g.uniform1f(u.shade, L('shade')); g.uniform1f(u.fade, this.fade * this.fade * (3 - 2 * this.fade)); g.uniform3fv(u.fogc, a.fog.map((v, i) => v + (b.fog[i] - v) * k));
      g.drawArrays(g.TRIANGLES, 0, 3);

      const v = [], [fx, fy] = this.toScreen(...FIRE), un = this.H / 820 / this.fit[3], put = (x, y, s, i, kind, c) => v.push(x, y, s, Math.min(.99, i * this.fade) + kind, c[0], c[1], c[2], 0);
      const nite = L('night');
      const star = L('star');
      if (star > .01) for (let i = 0; i < this.stars; i++) {
        const s = this.sky[i], [x, y] = this.toScreen(s.x, s.y), far = nite + (1 - nite) * Math.max(0, 1 - s.y / .24), warm = Math.sin(s.p * 7) * .5 + .5, lit = s.s > .66;
        put(x, y, (lit ? 11 + 15 * s.s : 3.4 + 5 * s.s) * un, star * far * (lit ? .8 : .55 + .6 * s.s) * (.78 + .22 * Math.sin(t * (.5 + warm) + s.p)), lit ? 1 : 0, [.86 + .14 * warm, .92, 1 - .28 * warm]);
      }
      const sn = L('snow');
      for (const f of this.flakes) {
        if (!this.still) { f.y += dt * f.v * (.018 + .085 * f.z); f.x += dt * (.006 + .018 * f.z) * Math.sin(t * .55 * f.v + f.p) - dt * .008 * f.z; if (f.y > 1.03) { f.y = -.03; f.x = Math.random(); } if (f.x < -.03) f.x = 1.03; }
        const w = Math.exp(-(((f.x - fx) * this.W / this.H) ** 2 + (f.y - fy) ** 2) * 22) * fire, i = sn * (.20 + .5 * f.z); put(f.x - this.m[0] * .012 * f.z, f.y - this.m[1] * .010 * f.z, (1.7 + 7.5 * f.z ** 1.6) * un, Math.min(.95, i * (1 + w * 1.5)), 0, [.72 + .5 * w, .80 + .02 * w, .92 - .5 * w]);
      }
      if (!this.still) {
        if (Math.random() < dt * (5 + 13 * fire)) this.sparks.push({ x: (Math.random() - .5) * .022, y: -.05, vx: (Math.random() - .5) * .02, vy: -.07 - Math.random() * .10, a: 1, p: Math.random() * 6 });
        this.sparks = this.sparks.filter((s) => (s.a -= dt * .42) > 0);
        for (const s of this.sparks) { s.vx += Math.sin(t * 3 + s.p) * dt * .06; s.vy += (s.g || 0) * dt; s.x += s.vx * dt; s.y += s.vy * dt; put(fx + s.x * this.H / this.W, fy + s.y, (2.4 + 2.2 * s.a) * (s.s || 1) * un, s.a * .95, 0, [1.9, .85 * s.a + .15, .22 * s.a]); }
      }
      g.useProgram(this.pts.p); g.bindVertexArray(this.vp); g.bindBuffer(g.ARRAY_BUFFER, this.buf); g.bufferData(g.ARRAY_BUFFER, new Float32Array(v), g.DYNAMIC_DRAW); g.uniform1f(this.pts.u.dpr, this.d);
      g.enable(g.BLEND); g.blendFunc(g.ONE, g.ONE); g.drawArrays(g.POINTS, 0, v.length / 8); this.dirty = false;
    }
    // Full speed while the person is doing something, half of it when they only look, a third behind other windows.
    tick(ms) {
      const gap = !document.hasFocus() ? (ms - this.woke > 60_000 ? 62 : 45) : ms - this.woke < 6000 ? 13 : 31, dt = ms - (this.last || 0), off = !this.on || !this.ph || document.hidden || (this.still && !this.dirty), next = () => requestAnimationFrame(this.tick);
      if (off) return void setTimeout(next, 100); if (dt < gap || !this.live && !this.built()) return void next();
      gap > 13 ? setTimeout(next, gap - 12) : next();
      // weak GPU: lower the scene resolution until it runs smoothly
      if (gap === 13 && dt < 400) { this.lag = this.lag * .97 + Math.min(dt, 50) * .03; if (this.lag > 25 && this.q > .5 && !this.fixed) { this.q *= .82; this.lag = 12; this.resize(); } }
      this.last = ms; this.frame(ms);
    }
  }
  globalThis.Scene = Scene;
}
