// Campfire sound without files: steady rumble, gusts and crackling logs.
{
  let ctx, out, timer;
  function noise(sec, brown) {
    const b = ctx.createBuffer(1, ctx.sampleRate * sec, ctx.sampleRate), d = b.getChannelData(0); let l = 0;
    for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; if (brown) { l = (l + .02 * w) / 1.02; d[i] = l * 3.2; } else d[i] = w; }
    return b;
  }
  function crackle() {
    const t = ctx.currentTime, n = Math.random() < .16 ? 4 + Math.random() * 6 : 1;
    for (let i = 0; i < n; i++) {
      const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(), p = ctx.createStereoPanner(), at = t + i * (.015 + Math.random() * .06), v = .05 + Math.random() ** 3 * .42;
      s.buffer = out.white; s.loopStart = Math.random(); f.type = 'bandpass'; f.frequency.value = 900 + Math.random() * 4200; f.Q.value = 1.2 + Math.random() * 4; p.pan.value = .1 + Math.random() * .5;
      g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(v, at + .001); g.gain.exponentialRampToValueAtTime(.0004, at + .012 + Math.random() * .05);
      s.connect(f).connect(g).connect(p).connect(out.gain); s.start(at, Math.random()); s.stop(at + .12);
    }
    timer = setTimeout(crackle, 40 + Math.random() ** 2 * 620);
  }
  globalThis.Fire = {
    on: false,
    start() {
      if (this.on) return; this.on = true;
      if (!ctx) {
        ctx = new AudioContext(); const gain = ctx.createGain(); gain.gain.value = 0; gain.connect(ctx.destination); out = { gain, white: noise(2) };
        const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(), lfo = ctx.createOscillator(), lg = ctx.createGain();
        s.buffer = noise(9, true); s.loop = true; f.type = 'lowpass'; f.frequency.value = 520; g.gain.value = .55; lfo.frequency.value = .13; lg.gain.value = .16; lfo.connect(lg).connect(g.gain); lfo.start(); s.connect(f).connect(g).connect(gain); s.start();
      }
      ctx.resume(); out.gain.gain.setTargetAtTime(.5, ctx.currentTime, .8); crackle();
    },
    stop() { if (!this.on) return; this.on = false; clearTimeout(timer); out.gain.gain.setTargetAtTime(0, ctx.currentTime, .35); setTimeout(() => { if (!this.on) ctx.suspend(); }, 1500); },
  };
}
