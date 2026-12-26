const $ = (s) => document.querySelector(s), q = $('#q'), MAC = navigator.platform.startsWith('Mac');
if (MAC) for (const b of document.querySelectorAll('b')) b.textContent = b.textContent.replace('Ctrl', 'Cmd');
let info = {}, okTimer;
const span = (sec) => { const m = Math.floor(sec / 60); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60}`; };
api.onMode((m) => { document.body.dataset.m = m; if (m === 'input') setTimeout(() => { q.focus(); q.select(); }, 30); }); // text that was not sent is still here
api.onInfo((i) => {
  info = i; q.placeholder = `Step: ${i.title}`;
  if (i.say) { clearTimeout(okTimer); document.body.classList.add('ok'); $('#txt').textContent = i.say; okTimer = setTimeout(() => { document.body.classList.remove('ok'); $('#txt').textContent = info.title; }, i.ms || 2600); }
  else if (!document.body.classList.contains('ok')) $('#txt').textContent = i.title;
  $('#time').textContent = span(i.today);
});
$('#pill').addEventListener('mouseenter', () => api.islandHover(true));
$('#pill').addEventListener('mouseleave', () => api.islandHover(false));
$('#pill').addEventListener('dblclick', () => api.openMain());
addEventListener('keydown', (e) => {
  if (e.key === 'Escape') { q.value = ''; api.quickClose(); }
  if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); const text = q.value; q.value = ''; if (text.trim()) api.quick({ text, mode: (MAC ? e.metaKey : e.ctrlKey) ? 'step' : e.shiftKey ? 'diary' : '' }); else api.quickClose(); }
});
