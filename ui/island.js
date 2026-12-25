const $ = (s) => document.querySelector(s), q = $('#q');
let info = {}, okTimer;
const span = (sec) => { const m = Math.floor(sec / 60); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60}`; };
api.onMode((m) => { document.body.dataset.m = m; if (m === 'input') { q.value = ''; setTimeout(() => q.focus(), 30); } });
api.onInfo((i) => {
  info = i; q.placeholder = `Step: ${i.title}`;
  if (i.say) { clearTimeout(okTimer); document.body.classList.add('ok'); $('#txt').textContent = i.say; okTimer = setTimeout(() => { document.body.classList.remove('ok'); $('#txt').textContent = info.title; }, 2600); }
  else if (!document.body.classList.contains('ok')) $('#txt').textContent = i.title;
  $('#time').textContent = span(i.today);
});
$('#pill').addEventListener('mouseenter', () => api.islandHover(true));
$('#pill').addEventListener('mouseleave', () => api.islandHover(false));
$('#pill').addEventListener('dblclick', () => api.openMain());
addEventListener('keydown', (e) => {
  if (e.key === 'Escape') api.quickClose();
  if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); if (q.value.trim()) api.quick({ text: q.value, step: e.ctrlKey }); else api.quickClose(); }
});
