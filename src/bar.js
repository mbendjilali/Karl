const THEMES = ['emeraude', 'pourpre', 'turquoise', 'ocre'];
const $ = (id) => document.getElementById(id);
const send = window.overlay.send;
let state = { opacity: 1 };

$('back').onclick = () => send('back');
$('home').onclick = () => send('home');
$('reload').onclick = () => send('reload');
$('zout').onclick = () => send('zoom', -0.05);
$('zin').onclick = () => send('zoom', 0.05);
$('pin').onclick = () => send('pin');
$('through').onclick = () => send('through');
$('min').onclick = () => send('min');
$('close').onclick = () => send('close');
$('opacity').oninput = (e) => send('opacity', parseFloat(e.target.value));

// Bouton d'opacité (mode étroit) : clic = palier suivant, molette = ±5 %
const PALIERS = [1, 0.85, 0.7, 0.55, 0.4];
$('opbtn').onclick = () => {
  const i = PALIERS.findIndex((p) => p < state.opacity - 0.01);
  send('opacity', i < 0 ? PALIERS[0] : PALIERS[i]);
};
$('opbtn').addEventListener('wheel', (e) => {
  e.preventDefault();
  send('opacity', Math.round((state.opacity + (e.deltaY < 0 ? 0.05 : -0.05)) * 100) / 100);
}, { passive: false });

// Menu ⋯ : la fenêtre agrandit la barre par-dessus la page tant qu'il est ouvert
function setMenu(open) {
  document.body.classList.toggle('menu-open', open);
  $('more').classList.toggle('on', open);
  send('menu', open);
}
$('perso').onclick = () => send('perso');
$('more').onclick = () => setMenu(!document.body.classList.contains('menu-open'));
$('catcher').onclick = () => setMenu(false);
window.overlay.onMenuClose(() => { document.body.classList.remove('menu-open'); $('more').classList.remove('on'); });
document.querySelectorAll('#menu [data-cmd]').forEach((b) => {
  b.onclick = () => { send(b.dataset.cmd, b.dataset.val ? parseFloat(b.dataset.val) : undefined); if (b.dataset.cmd !== 'zoom') setMenu(false); };
});
document.querySelectorAll('#menu [data-op]').forEach((b) => { b.onclick = () => send('opacity', parseFloat(b.dataset.op)); });
document.querySelectorAll('#m-theme [data-theme]').forEach((b) => { b.onclick = () => { if (b.dataset.theme !== state.theme) send('theme', b.dataset.theme); }; });
// "Nourrir le chat" : petit message en plus du wizz
let toastT = null;
$('m-wizz').addEventListener('click', () => {
  const t = $('toast'); t.classList.add('vu'); clearTimeout(toastT);
  toastT = setTimeout(() => t.classList.remove('vu'), 1600);
});
// repasser en mode large referme le menu


window.overlay.onState((s) => {
  state = s;
  $('opacity').value = s.opacity;
  $('oppct').textContent = Math.round(s.opacity * 100) + '%';
  $('pin').classList.toggle('on', s.pinned);
  $('through').classList.toggle('on', s.clickThrough);
  $('m-through').classList.toggle('on', s.clickThrough);
  $('m-dofus').classList.toggle('on', !!s.avecDofus);
  $('m-replier').classList.toggle('on', !!s.replier);
  $('m-flou').classList.toggle('on', !!s.flou);
  // la barre se redéploie : on rejoue la glissade
  if (document.body.classList.contains('repliee') && !s.repliee) { const b = document.querySelector('.bar'); b.style.animation = 'none'; void b.offsetWidth; b.style.animation = ''; }
  document.body.classList.toggle('repliee', !!s.repliee);
  document.querySelectorAll('#menu [data-op]').forEach((b) => b.classList.toggle('on', Math.abs(parseFloat(b.dataset.op) - s.opacity) < 0.01));
  $('back').disabled = !s.canGoBack;
  document.body.classList.toggle('through', s.clickThrough);
  for (const t of THEMES) document.body.classList.toggle('t-' + t, s.theme === t);
  document.body.classList.toggle('jour', s.theme === 'jour');
  // mises à jour
  const m = s.maj || { etat: 'aucune' };
  document.body.classList.toggle('maj-pret', m.etat === 'pret');
  if (m.etat === 'pret') $('m-maj').querySelector('span').textContent = `Mettre à jour → v${m.version}`;
  const v = 'Karl v' + (s.version || '?');
  $('m-version-txt').textContent =
    m.etat === 'recherche' ? v + ' · recherche de mise à jour…' :
    m.etat === 'telechargement' ? `${v} · v${m.version} : ${m.pct || 0} %` :
    m.etat === 'pret' ? `${v} · v${m.version} prête` :
    m.etat === 'ajour' ? v + ' · à jour' :
    m.etat === 'erreur' ? v + ' · mise à jour indisponible' : v + ' · vérifier les mises à jour';
  document.querySelectorAll('#m-theme [data-theme]').forEach((b) => b.classList.toggle('on', b.dataset.theme === (s.theme || 'nuit')));
});
send('ready');
