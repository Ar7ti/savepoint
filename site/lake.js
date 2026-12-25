// The app's live lake in a frame. The slider sets the time of day; phones get still pictures.
const DAY = [[0, 'night'], [6, 'night'], [7.5, 'morning'], [10, 'morning'], [11.5, 'day'], [15, 'day'], [16.5, 'evening'], [20, 'evening'], [21.5, 'night'], [24, 'night']];
const sun = $('#sun'), box = $('#lake'); let scene = null;
const at = (h) => { const i = Math.max(1, DAY.findIndex(([x]) => x >= h)), [a, from] = DAY[i - 1], [b, to] = DAY[i]; return { from, to, k: from === to ? 0 : (h - a) / (b - a) }; };
function set() {
  const h = +sun.value, m = at(h); $('#hour').value = `${String(Math.floor(h) % 24).padStart(2, '0')}:${String(Math.floor(h % 1 * 60)).padStart(2, '0')}`;
  if (scene?.tex[m.from] && scene.tex[m.to]) { scene.ph = m; scene.dirty = true; } else if (!scene) box.style.backgroundImage = `url(stills/${m.k < .5 ? m.from : m.to}.webp)`;
}
sun.oninput = set;
if (!still && matchMedia('(min-width: 761px)').matches) once(box, () => { try {
  Scene.prototype.sync = async function () {}; scene = new Scene($('#cv')); scene.setStars(14); seen(box, (on) => { scene.on = on; });
  Promise.all(['evening', 'night', 'morning', 'day', 'fire', 'tent', 'data'].map((n) => scene.load(n))).then(set);
} catch { scene = null; set(); } });
