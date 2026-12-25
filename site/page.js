// Scrolling takes the scene through a day: evening, night, morning, day and evening again.
{
  const parts = [...document.querySelectorAll('[data-mood]')], moods = parts.map((s) => s.dataset.mood), bg = document.querySelector('#bg');
  const lite = matchMedia('(max-width: 760px), (prefers-reduced-motion: reduce)').matches;
  let scene = null;
  if (!lite) try {
    Scene.prototype.sync = async function () {}; // here scrolling sets the time, not the clock
    scene = new Scene(document.querySelector('#cv')); scene.setStars(14);
    Promise.all(['evening', 'fire', 'tent', 'data'].map((n) => scene.load(n))).then(() => { place(); bg.classList.add('on'); return Promise.all(['night', 'morning', 'day'].map((n) => scene.load(n))); }).then(place);
  } catch { scene = null; }
  function place() {
    const h = innerHeight; let i = 0, k = 0;
    for (let n = 1; n < parts.length; n++) { const t = parts[n].getBoundingClientRect().top; if (t < h) { i = n - 1; k = Math.min(1, Math.max(0, (h - t) / (h * .75))); } }
    bg.style.setProperty('--dim', Math.min(1, scrollY / (h * .8)));
    if (!scene?.tex.evening) return;
    const from = moods[i], to = moods[Math.min(i + 1, moods.length - 1)];
    scene.ph = scene.tex[from] && scene.tex[to] ? { from, to, k } : { from: 'evening', to: 'evening', k: 0 }; scene.dirty = true;
  }
  addEventListener('scroll', place, { passive: true }); addEventListener('resize', place); place();
}
// The quick line types things that really work in it.
if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
  const say = [['done', 'Closes the step and lines up the next one'], ['The client picked the theme herself', 'Enter: goes to your diary'], ['Send the bakery a quote', 'Ctrl + Enter: adds a step to the goal']];
  const out = document.querySelector('#typed'), hint = document.querySelector('#hint'), wait = (ms) => new Promise((r) => setTimeout(r, ms));
  let seen = false; new IntersectionObserver(([e]) => { seen = e.isIntersecting; }).observe(out);
  (async () => { for (let i = 0; ; i = (i + 1) % say.length) { const [text, tip] = say[i]; hint.textContent = tip; for (let n = 1; n <= text.length; n++) { out.textContent = text.slice(0, n); await wait(55); } await wait(2600); while (!seen) await wait(400); } })();
}
