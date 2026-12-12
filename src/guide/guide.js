// Guide Karl : quêtes construites à partir des données du jeu (© Ankama, via dofusdude).
// Pages : #/ (accueil) · #/cat/<id> · #/q/<id>
'use strict';
const K = window.karl;
const $ = (id) => document.getElementById(id);
let D = null;                 // { categories, quetes, source, version }
// copie modifiable (les objets passés par le pont du preload sont figés)
// store = { aventures: [aventure], active, cimetiere } ; une aventure = un personnage et sa progression :
// { id, nom, profil, quetes: { id: { fait, obj } }, lances: { id: true }, guideActif, derniereQuete, masquerFaites, livreOuvert }
let store = JSON.parse(JSON.stringify(K.initial.prog || {}));
if (!Array.isArray(store.aventures)) {          // progression sans aventures (premières versions) : elle devient la première
  const a = store.quetes ? { ...store, id: 'a' + Date.now().toString(36), nom: '' } : null;
  store = { aventures: a ? [a] : [], active: a ? a.id : null, cimetiere: null };
}
let prog = null;
function activer(id) {
  prog = store.aventures.find((a) => a.id === id) || store.aventures[0];
  if (!prog) { prog = { id: 'a' + Date.now().toString(36), nom: '' }; store.aventures.push(prog); }
  store.active = prog.id;
  prog.quetes = prog.quetes || {}; prog.lances = prog.lances || {};
  cheCache = null; tranchesOuvertes = new Map(); idsCache.clear(); guidesCache = null;
}

// ---------- outils ----------
function h(tag, attrs, ...enfants) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'text') el.textContent = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v);
  }
  for (const e of enfants.flat(Infinity)) if (e != null && e !== false) el.append(e.nodeType ? e : String(e));
  return el;
}
const sans = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
let tSave = null;
function sauver() { clearTimeout(tSave); tSave = setTimeout(() => K.enregistrer(store), 250); }
const etat = (id) => prog.quetes[id] || { fait: false, obj: [] };
const nbObj = (q) => q.etapes.reduce((n, e) => n + e.obj.length, 0);
const estFaite = (id) => !!(prog.quetes[id] && prog.quetes[id].fait);
const enCours = (id) => { const s = prog.quetes[id]; return !!(s && !s.fait && s.obj && s.obj.length); };
// Une quête terminée implique ses prérequis : on les coche aussi (toute la chaîne)
// compatible avec le personnage (classe, camp) ?
function pourMoi(q) {
  const pf = profil();
  if (!pf) return true;
  if (q.classe && q.classe !== pf.classe) return false;
  if (q.camp && q.camp !== pf.camp) return false;
  return true;
}
function cocherAvecPrerequis(id) {
  const pile = [+id], vus = new Set();
  let n = 0;
  while (pile.length) {
    const x = pile.pop();
    if (vus.has(x) || !D.quetes[x]) continue;
    vus.add(x);
    if (x !== +id && !pourMoi(D.quetes[x])) continue;
    if (!estFaite(x)) { prog.quetes[x] = { fait: true, obj: [] }; n++; }
    pile.push(...D.quetes[x].requis);
  }
  return n;
}
// ---------- récompenses : succès et Dofus terminés, bilan de session ----------
function etatRecompenses() {
  const c = chemin();
  const succes = new Set(D.progression.succes.filter((x) => x.quetes.length && x.quetes.every((q) => estFaite(q) || faiteChemin(q))).map((x) => x.id));
  const dofus = new Set(c ? c.jalons.filter((j) => j.possible && j.quetes.length && j.quetes.every(faiteChemin)).map((j) => j.item) : []);
  return { succes, dofus, faites: new Set(Object.keys(prog.quetes).filter((x) => prog.quetes[x].fait)) };
}
function session() { prog.session = prog.session || { debut: Date.now(), quetes: [], succes: [], dofus: [] }; return prog.session; }
// temps de jeu : Karl s'ouvre et se ferme avec Dofus, on compte les minutes où il est ouvert
const duree = (s) => { const m = Math.round((s || 0) / 60); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ' ' + String(m % 60).padStart(2, '0') : ''}`; };
setInterval(() => { if (!prog) return; const se = session(); se.duree = (se.duree || 0) + 60; prog.tempsJeu = (prog.tempsJeu || 0) + 60; sauver(); }, 60000);
function feter(avant) {
  const apres = etatRecompenses(), se = session();
  for (const x of apres.faites) if (!avant.faites.has(x) && !se.quetes.includes(+x)) se.quetes.push(+x);
  const nouveauxSucces = [...apres.succes].filter((x) => !avant.succes.has(x));
  const nouveauxDofus = [...apres.dofus].filter((x) => !avant.dofus.has(x));
  nouveauxSucces.forEach((x) => { if (!se.succes.includes(x)) se.succes.push(x); });
  nouveauxDofus.forEach((x) => { if (!se.dofus.includes(x)) se.dofus.push(x); });
  sauver();
  nouveauxSucces.forEach((x, i) => setTimeout(() => banniereSucces(D.progression.succes.find((y) => y.id === x)), 300 + i * 1800));
  nouveauxDofus.forEach((x, i) => setTimeout(() => feteDofus(chemin().jalons.find((j) => j.item === x)), 1200 + i * 400));
}
const THEME_DOFUS = { 'Dofus Émeraude': ['emeraude', 'Émeraude'], 'Dofus Pourpre': ['pourpre', 'Pourpre'], 'Dofus Turquoise': ['turquoise', 'Turquoise'],
  'Dofus Ocre': ['ocre', 'Ocre'], 'Dofus Ivoire': ['jour', 'Ivoire'], 'Dofus Ébène': ['nuit', 'Ébène'] };
function banniereSucces(su) {
  if (!su) return;
  const b = h('div', { class: 'banniere', onclick: () => { b.remove(); go('#/succes/' + su.id); } }, iconeSucces(su.icone, 'ico-banniere'),
    h('div', {}, h('small', { text: 'Succès terminé' }), h('b', { text: su.nom })));
  document.body.append(b); eclats(b);
  setTimeout(() => b.classList.add('part'), 3400); setTimeout(() => b.remove(), 3900);
}
function feteDofus(j) {
  if (!j) return;
  const g = D.progression.guides.find((x) => x.item === j.item), th = THEME_DOFUS[j.nom];
  const fermer = () => fond.remove();
  const oeufSvg = SVG(OEUF); oeufSvg.classList.add('fete-repli');
  const oeuf = h('div', { class: 'fete-oeuf' }, h('i', { class: 'fete-rayons' }), oeufSvg, g ? iconeItem(g.icone, 'fete-icone') : null);
  const fond = h('div', { class: 'fete-fond', onclick: (e) => { if (e.target === fond) fermer(); } },
    h('div', { class: 'fete' }, oeuf,
      h('small', { text: 'Toutes ses quêtes sont faites' }), h('h2', { text: j.nom }),
      j.autres && j.autres.length ? h('p', { class: 'meta', text: 'Il reste à faire : ' + j.autres.slice(0, 3).join(' · ') }) : null,
      h('div', { class: 'modale-actions' },
        th ? h('button', { class: 'bouton', onclick: () => { K.theme(th[0]); fermer(); } }, `Porter le thème ${th[1]}`) : null,
        h('button', { class: th ? 'bouton discret' : 'bouton', onclick: fermer }, 'Continuer'))));
  document.body.append(fond);
  for (let k = 0; k < 3; k++) setTimeout(() => eclats(oeuf), k * 350);
}
// bilan de la session précédente, sur l'accueil
function carteSession() {
  const se = prog.derniereSession;
  if (!se || ((!se.quetes || !se.quetes.length) && !se.duree)) return null;
  se.quetes = se.quetes || [];
  const c = chemin();
  const guidesTouches = c ? D.progression.guides.filter((g) => g.type === 'dofus' && se.quetes.some((x) => idsGuide(g.cle).includes(x))).map((g) => {
    const ids = comptees(idsGuide(g.cle)); return [g, Math.round(100 * ids.filter(faiteChemin).length / Math.max(1, ids.length))];
  }).filter(([, p]) => p < 100).sort((a, b) => b[1] - a[1]).slice(0, 3) : [];
  const quand = new Date(se.debut).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
  const dofus = (se.dofus || []).map((x) => (c && c.jalons.find((j) => j.item === x) || {}).nom).filter(Boolean);
  return h('div', { class: 'session' },
    h('div', { class: 'session-tete' }, h('span', { class: 'libelle', text: 'Dernière session · ' + quand }),
      h('button', { class: 'modale-x', title: 'Masquer', onclick: () => { delete prog.derniereSession; sauver(); rendre(); }, text: '×' })),
    h('div', { class: 'session-chiffres' },
      h('div', {}, h('b', { text: se.quetes.length }), h('small', { text: se.quetes.length > 1 ? 'quêtes' : 'quête' })),
      h('div', {}, h('b', { text: (se.succes || []).length }), h('small', { text: (se.succes || []).length > 1 ? 'succès' : 'succès' })),
      h('div', {}, h('b', { text: dofus.length }), h('small', { text: 'Dofus' })),
      se.duree ? h('div', {}, ...(() => { const [n, u] = duree(se.duree).split(/ (?=min$)/);   // « min » va avec « de jeu »
        return [h('b', { text: n }), h('small', { text: (u ? u + ' ' : '') + 'de jeu' })]; })()) : null),
    dofus.length ? h('p', { class: 'session-dofus', text: 'Dofus réunis : ' + dofus.join(', ') }) : null,
    guidesTouches.map(([g, pc]) => h('div', { class: 'session-guide', onclick: () => go(lienGuide(g.cle)) }, iconeItem(g.icone, 'ico-mini'), h('span', { text: g.nom }),
      h('div', { class: 'mini-jauge' }, h('i', { style: `width:${pc}%` })), h('b', { text: pc + ' %' }))));
}
function faireAvecPrerequis(id) {
  const avant = etatRecompenses();
  const n = cocherAvecPrerequis(id);
  feter(avant);
  if (n > 1) annonce(n === 2 ? '1 prérequis coché aussi' : `${n - 1} prérequis cochés aussi`);
}
let tAnnonce = null;
// interrupteur : libellé fixe, une pastille allumée quand il est actif
const interrupteur = (txt, on, clic, titre) => h('button', { class: 'interrupteur' + (on ? ' on' : ''), 'aria-pressed': on ? 'true' : 'false', title: titre || null, onclick: clic },
  h('i', { class: 'interrupteur-pastille' }), txt);
function annonce(txt) {
  const t = $('copie-ok'); t.textContent = txt; t.classList.add('vu');
  clearTimeout(tAnnonce); tAnnonce = setTimeout(() => t.classList.remove('vu'), 1600);
}
function setQuete(id, s) {
  const avant = s.fait && !estFaite(id) && D ? etatRecompenses() : null;
  if (!s.fait && !(s.obj && s.obj.length)) delete prog.quetes[id]; else prog.quetes[id] = s;
  if (avant) feter(avant); else sauver();
}

const SVG = (d) => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'ico'); s.innerHTML = d; return s; };
const ICO = {
  parler: '<path d="M4 5h16v11H9l-5 4z"/><path d="M8 9.5h8M8 12.5h5"/>',
  apporter: '<path d="M6 8h12l-1 12H7z"/><path d="M9 8a3 3 0 0 1 6 0"/>',
  vaincre: '<path d="M4 4l9 9M4 4h4M4 4v4M20 4l-9 9M20 4h-4M20 4v4M7 17l-3 3M17 17l3 3M9 15l-3 3M15 15l3 3"/>',
  decouvrir: '<circle cx="12" cy="12" r="8.5"/><path d="M15.5 8.5l-2 5-5 2 2-5z"/>',
  fabriquer: '<path d="M14 6l4 4-9 9H5v-4z"/><path d="M13 7l2-2 4 4-2 2"/>',
  ame: '<path d="M12 3c4 3 6 6 6 9a6 6 0 0 1-12 0c0-3 2-6 6-9z"/><path d="M12 10v5"/>',
  libre: '<path d="M12 3l2.6 5.6 6 .6-4.5 4 1.3 6L12 16.3 6.6 19.2l1.3-6-4.5-4 6-.6z"/>',
  trophee: '<path d="M7 4h10v5a5 5 0 0 1-10 0z"/><path d="M7 6H4a3 3 0 0 0 3 4M17 6h3a3 3 0 0 1-3 4M12 14v4M8 21h8"/>',
  carte: '<path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2z"/><path d="M9 4v14M15 6v14"/>',
  donjon: '<path d="M4 21V9l8-6 8 6v12"/><path d="M9 21v-6a3 3 0 0 1 6 0v6"/>',
};
function iconeObj(t) {
  if (t === 1 || t === 9) return ICO.parler;
  if (t === 2 || t === 3) return ICO.apporter;
  if (t === 6 || t === 14 || t === 16) return ICO.vaincre;
  if (t === 4 || t === 5) return ICO.decouvrir;
  if (t === 17) return ICO.fabriquer;
  if (t === 12) return ICO.ame;
  return ICO.libre;
}
function texteObj(o) {
  const B = (s) => h('b', { text: s });
  switch (o.t) {
    case 1: case 9: return ['Parler à ', B(o.npc)];
    case 2: case 3: return ['Apporter ', B(`${o.n} × ${o.item}`), ' à ', B(o.npc)];
    case 4: return o.txt ? ['Se rendre à ', B(o.txt)] : ['Découvrir le lieu'];
    case 5: return ['Explorer ', B(o.zone)];
    case 6: return ['Vaincre ', B(`${o.n} × ${o.mob}`)];
    case 14: return ['Vaincre ', B(`${o.n} × ${o.mob}`), ' en un seul combat'];
    case 16: return ['Vaincre ', B(`${o.n} × ${o.mob}`), ' sur cette carte'];
    case 12: return ['Capturer l’âme de ', B(o.mob), ' et l’apporter à ', B(o.npc)];
    case 17: return ['Fabriquer ', B(`${o.n} × ${o.item}`)];
    default: return [o.txt || 'Objectif spécial'];
  }
}
function puce(pos) {
  const txt = `[${pos[0]},${pos[1]}]`;
  return h('span', { class: 'pos', title: 'Copier /travel ' + pos.join(','), onclick: (e) => { e.stopPropagation(); copier(pos); } }, txt);
}
function copier(pos) {
  K.copier(`/travel ${pos[0]},${pos[1]}`);
  annonce(`/travel ${pos[0]},${pos[1]} copié`);
}
const lienQ = (id, extra) => {
  const q = D.quetes[id];
  if (!q) return null;
  return h('span', { class: 'lien-q' }, h('a', { href: '#/q/' + id, text: q.nom }), estFaite(id) ? h('span', { class: 'ok', text: ' ✓' }) : null, extra || null);
};

// ---------- ordre des quêtes ----------
// Dans une catégorie : une quête vient après ses prérequis, puis par niveau.
const ordreCache = new Map();
function ordre(cat) {
  if (ordreCache.has(cat.id)) return ordreCache.get(cat.id);
  const ids = cat.quetes.filter((id) => D.quetes[id]);
  const dans = new Set(ids), vus = new Set(), out = [];
  const tri = [...ids].sort((a, b) => (D.quetes[a].niv - D.quetes[b].niv) || (a - b));
  const visite = (id, pile = new Set()) => {
    if (vus.has(id) || pile.has(id)) return;
    pile.add(id);
    for (const r of D.quetes[id].requis) if (dans.has(r)) visite(r, pile);
    vus.add(id); out.push(id);
  };
  tri.forEach((id) => visite(id));
  ordreCache.set(cat.id, out);
  return out;
}
let suites = null; // quêtes qui demandent chaque quête
function suitesDe(id) {
  if (!suites) {
    suites = new Map();
    for (const q of Object.values(D.quetes)) for (const r of q.requis) { if (!suites.has(r)) suites.set(r, []); suites.get(r).push(q.id); }
  }
  return (suites.get(+id) || []).sort((a, b) => D.quetes[a].niv - D.quetes[b].niv);
}
const catDe = (q) => D.categories.find((c) => c.id === q.cat);
function prochaine(id) {
  if (D.quetes[id] && D.quetes[id].cat === 31) return null;      // Almanax : une offrande par jour, puis retour à l'accueil
  const ch = chemin();
  if (ch && prog.guideActif && idsGuide(prog.guideActif).includes(+id)) return prochaineDuGuide(prog.guideActif, id);
  if (ch && ch.rang.has(+id)) return prochaineDuChemin(id);
  const s = suitesDe(id).filter((x) => !estFaite(x));
  if (s.length) return s[0];
  const c = catDe(D.quetes[id]);
  if (!c) return null;
  const o = ordre(c), i = o.indexOf(+id);
  return o.slice(i + 1).concat(o.slice(0, i)).find((x) => x !== +id && !estFaite(x)) || null;
}

// ---------- chemin de progression ----------
const CAMPS = [[1, 'Bonta'], [2, 'Brâkmar'], [0, 'Neutre']];
const profil = () => prog.profil && prog.profil.classe ? prog.profil : null;
let cheCache = null;
function chemin() {
  const pf = profil();
  if (!pf) return null;
  const ordres = D.progression.ordres[String(pf.camp)] || [];
  const ordre = pf.camp && ordres.length ? (ordres.some((o) => o.id === pf.ordre) ? pf.ordre : ordreDetecte(pf.camp) || ordres[0].id) : 0;
  const cle = `${pf.camp}-${pf.classe}-${ordre}`;
  if (cheCache && cheCache.cle === cle) return cheCache;
  const v = D.progression.variantes[cle];
  if (!v) return null;
  const ids = v.ordre.map((x) => x[0]), niv = new Map(v.ordre), rang = new Map(ids.map((x, i) => [x, i]));
  const essentielles = new Set(v.jalons.filter((j) => j.possible).flatMap((j) => j.quetes));
  const apres = new Map();
  for (const j of v.jalons) if (j.apres) { if (!apres.has(j.apres)) apres.set(j.apres, []); apres.get(j.apres).push(j); }
  const alt = new Map(Object.entries(v.alt || {}).map(([k, l]) => [+k, l]));
  const branche = new Map(Object.entries(v.branche || {}).map(([k, r]) => [+k, r]));
  // quêtes de butin : on la lance avant la quête « lancer[d] », on la rend à sa place
  const lancerDe = new Map(Object.entries(v.lancer || {}).map(([d, y]) => [+d, y])), aLancer = new Map();
  for (const [d, y] of lancerDe) { if (!aLancer.has(y)) aLancer.set(y, []); aLancer.get(y).push(d); }
  cheCache = { cle, ids, niv, rang, essentielles, jalons: v.jalons, apres, alt, branche, ordre, lancerDe, aLancer };
  return cheCache;
}
// ordre d'alignement déjà commencé (quête « Disciple de … » cochée)
function ordreDetecte(camp) {
  const o = (D.progression.ordres[String(camp)] || []).find((x) => estFaite(x.id));
  return o ? o.id : 0;
}
// faite, ou son alternative (quêtes exclusives : l'une ou l'autre)
function faiteChemin(x) {
  if (estFaite(x)) return true;
  const c = chemin(), a = c && c.alt.get(+x);
  return !!(a && a.some(estFaite));
}
// quêtes exclusives : la suite d'un choix n'existe que si ce choix est le tien. Celle du choix proposé
// disparaît si tu as fait l'autre ; celle de l'autre choix n'apparaît que si tu l'as fait.
function horsBranche(x) {
  const c = chemin(), r = c && c.branche.get(+x);
  if (r == null) return false;
  const a = c.alt.get(r);
  return a ? !estFaite(r) && a.some(estFaite) : !estFaite(r);
}
const etatBranches = (c) => [...new Set(c.branche.values())].map((r) => (estFaite(r) ? 1 : 0) + ((c.alt.get(r) || []).some(estFaite) ? 2 : 0)).join('');
const saisonniere = (q) => D.progression.saison.includes(q.cat);
// Prochaine quête du chemin : la première non faite que ton niveau permet ;
// s'il n'y en a plus, la première non faite tout court.
// une quête à attendre déjà lancée (objets des Dopeuls…) et toute sa suite : on ne les propose pas comme prochaine
// quête, sinon on resterait bloqué ; elles restent dans le chapitre et reviennent dès qu'on la rend
function enAttente(x, memo = new Map()) {
  if (memo.has(x)) return memo.get(x);
  memo.set(x, false);
  const q = D.quetes[x];
  const v = !!q && !estFaite(x) && ((q.attente && prog.lances[x]) || q.requis.some((r) => D.quetes[r] && enAttente(r, memo)));
  memo.set(x, v);
  return v;
}
// quêtes optionnelles : lancées par un objet qui peut ne pas tomber. Dans l'aventure, hors des pourcentages ;
// tant qu'elles ne sont pas lancées, elles ne sont jamais « la prochaine »
const optionnelle = (x) => !!(D.quetes[x] && D.quetes[x].optionnel);
const attendObjet = (x) => optionnelle(x) && !faiteChemin(x) && !prog.lances[x] && !(etat(x).obj || []).length;
const comptees = (ids) => ids.filter((x) => !optionnelle(x));
const libre = (x) => !faiteChemin(x) && !enAttente(x) && !attendObjet(x);
function prochaineDuChemin(apresId) {
  const c = chemin();
  if (!c) return null;
  const niv = (profil() && profil().niveau) || 200;
  const debut = apresId != null && c.rang.has(+apresId) ? c.rang.get(+apresId) + 1 : 0;
  const ordre = c.ids.slice(debut).concat(c.ids.slice(0, debut)).filter((x) => !horsBranche(x));
  return ordre.find((x) => libre(x) && c.niv.get(x) <= niv) || ordre.find(libre) || ordre.find((x) => !faiteChemin(x)) || null;
}
// ---------- volets : les quêtes du chemin qui se suivent dans une même région ----------
// Une suite d'au moins VOLET_MIN quêtes de la même catégorie (Sidimote, Sufokia…) forme un volet, nommé d'après elle,
// avec ses lieux principaux. Les petites suites entre deux volets sont réunies en un volet « Détours ».
const VOLET_MIN = 3;
const voletsCache = new WeakMap();
function volets(ids) {
  if (voletsCache.has(ids)) return voletsCache.get(ids);
  const suites = [];
  for (const x of ids) {
    const q = D.quetes[x]; if (!q) continue;
    const cat = (catDe(q) || {}).nom || 'Autres quêtes', der = suites[suites.length - 1];
    if (der && der.cat === cat) der.ids.push(x); else suites.push({ cat, ids: [x] });
  }
  // une courte parenthèse entre deux suites de la même région en fait partie : Sidimote, 1 quête mondiale, Sidimote → Sidimote
  for (let i = 1; i < suites.length - 1; i++) {
    if (comptees(suites[i].ids).length < VOLET_MIN && suites[i - 1].cat === suites[i + 1].cat) {
      suites[i - 1].ids.push(...suites[i].ids, ...suites[i + 1].ids); suites.splice(i, 2); i--;
    }
  }
  const liste = [];
  let detour = null;
  for (const su of suites) {
    if (comptees(su.ids).length >= VOLET_MIN) { detour = null; liste.push({ nom: su.cat, ids: su.ids, cats: [su.cat] }); continue; }
    if (!detour) { detour = { nom: '', ids: [], cats: [], detour: true }; liste.push(detour); }
    detour.ids.push(...su.ids); if (!detour.cats.includes(su.cat)) detour.cats.push(su.cat);
  }
  const de = new Map();
  liste.forEach((v, i) => {
    v.rang = i;
    if (v.detour) v.nom = v.cats.length === 1 ? v.cats[0] : 'Détours';
    const n = new Map();
    for (const x of v.ids) { const l = D.quetes[x].debut[0] && D.quetes[x].debut[0].lieu; if (l) n.set(l, (n.get(l) || 0) + 1); }
    v.lieux = [...n].sort((a, b) => b[1] - a[1]).slice(0, 2).map(([l]) => l);
    for (const x of v.ids) de.set(x, v);
  });
  const r = { liste, de };
  voletsCache.set(ids, r);
  return r;
}
// avancement d'un volet (sans les optionnelles, comme les pourcentages)
function etatVolet(v) { const ids = comptees(v.ids), faites = ids.filter(faiteChemin).length; return { total: ids.length, faites, reste: ids.length - faites }; }
const lieuxVolet = (v) => v.detour && v.cats.length > 1 ? v.cats.slice(0, 3).join(', ') + (v.cats.length > 3 ? '…' : '') : v.lieux.join(', ');
const quetesTxt = (n) => n + (n > 1 ? ' quêtes' : ' quête');
// le volet d'une quête dans le guide en cours (ou « Mon aventure »)
function voletDe(id) {
  if (!chemin()) return null;
  for (const cle of [prog.guideActif, 'progression']) {
    if (!cle || !guideDe(cle)) continue;
    const ids = idsGuide(cle);
    if (ids.includes(+id)) return { v: volets(ids).de.get(+id), r: volets(ids) };
  }
  return null;
}
const nomClasse = (id) => (D.progression.classes.find((c) => c.id === id) || {}).nom || '?';
const nomCamp = (id) => (CAMPS.find((c) => c[0] === id) || [0, '?'])[1];
const nomOrdre = (id) => { for (const l of Object.values(D.progression.ordres)) { const o = l.find((x) => x.id === id); if (o) return o.nom; } return ''; };
const AVENTURE = '<path d="M4 21c3.5 0 4.5-3 7.5-3s4.5-2.5 2-4.5-1-4.5 3-4.5" stroke-dasharray="2.2 2.6"/><circle cx="4" cy="21" r="1.3" fill="currentColor" stroke="none"/><path d="M17 10V2.5"/><path d="M17 3l4.5 1.8L17 6.6"/>';
const OEUF = '<path d="M12 3c3.6 0 6.5 5.2 6.5 10.2A6.5 6.5 0 0 1 5.5 13.2C5.5 8.2 8.4 3 12 3z"/><path d="M8.5 13.5l2 1.5 2.5-3 2.5 2.5"/>';

// ---------- haut de page ----------
function haut(contenu) { $('haut').replaceChildren(...(contenu ? [contenu].flat(Infinity) : [])); }

// ---------- accueil ----------
let requete = '';
function accueil() {
  const champ = h('input', { class: 'recherche', type: 'search', placeholder: 'Quête, PNJ, objet…', value: requete, spellcheck: 'false' });
  const loupe = SVG('<circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5L21 21"/>'); loupe.setAttribute('class', 'loupe');
  loupe.style.cssText = 'fill:none;stroke:currentColor;stroke-width:2.2';
  haut(h('div', { class: 'haut-ligne', style: 'position:relative' }, loupe, champ));
  const zone = h('div');
  const majZone = () => zone.replaceChildren(...(requete.trim().length >= 2 ? resultats(requete) : tableau()));
  champ.addEventListener('input', () => { requete = champ.value; majZone(); });
  majZone();
  page(h('div', {}, zone));
  if (requete) { champ.focus(); champ.setSelectionRange(champ.value.length, champ.value.length); }
}
// ---------- Almanax du jour : offrande et bonus (publiés par dofusdude), quête d'offrande liée ----------
const jourLocal = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
let almanax = null;                                   // { jour, donnees }
function carteAlmanax() {
  const boite = h('div');
  const jour = jourLocal();
  const remplir = (a) => {
    if (!a) return boite.replaceChildren();
    const q = Object.values(D.quetes).find((x) => x.cat === 31 && x.etapes.some((e) => e.obj.some((o) => o.iid === a.item)));
    const o = q && q.etapes.flatMap((e) => e.obj).find((x) => x.iid === a.item);
    const fait = prog.almanax === jour;
    const rond = h('span', { class: 'rond', title: fait ? 'Pas encore faite' : 'Offrande faite aujourd’hui', onclick: (e) => {
      e.stopPropagation(); prog.almanax = fait ? null : jour; sauver(); remplir(a); } });
    const date = new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
    boite.replaceChildren(h('p', { class: 'libelle', text: 'Almanax · ' + date }),
      h('div', { class: 'ligne almanax' + (fait ? ' faite' : ''), onclick: () => q && go('#/q/' + q.id) }, rond,
        h('div', { class: 'ligne-txt' },
          h('div', { class: 'ligne-nom' }, o ? iconeItem(o.ic, 'ico-mini') : null, `${a.n || (o && o.n) || '?'} × ${a.nom || (o && o.item) || 'offrande'}`)),
        q ? h('span', { class: 'fleche', text: '›' }) : null));
  };
  if (almanax && almanax.jour === jour) remplir(almanax.donnees);
  else if (K.almanax) K.almanax(jour).then((a) => { almanax = { jour, donnees: a }; remplir(a); }).catch(() => {});
  return boite;
}
function tableau() {
  const out = [];
  const c = chemin();
  const bilan = carteSession();
  if (bilan) out.push(bilan);
  const r = c && reprise();
  if (r) out.push(h('button', { class: 'bouton reprendre', onclick: () => go('#/q/' + r.quete) },
    h('span', { text: '▶ Reprendre ma progression' }), h('small', { text: `${guideDe(r.guide).nom} · ${D.quetes[r.quete].nom}` })));
  out.push(carteGuide(D.progression.guides[0]));
  out.push(carteAlmanax());
  const cours = Object.keys(prog.quetes).filter((id) => enCours(id) && D.quetes[id]);
  if (cours.length) out.push(h('p', { class: 'libelle', text: 'En cours' }), h('div', { class: 'liste' }, cours.slice(0, 8).map((id) => ligneQuete(+id, true))));
  out.push(h('p', { class: 'libelle', text: 'Dofus' }),
    h('div', { class: 'grille-dofus' }, D.progression.guides.filter((g) => g.type === 'dofus' && (!c || idsGuide(g.cle).length)).map(tuileDofus)));
  out.push(h('p', { class: 'libelle', text: 'Guides thématiques' }),
    h('div', { class: 'liste' }, D.progression.guides.filter((g) => g.type === 'theme' && (!c || idsGuide(g.cle).length)).map(carteGuide)));
  out.push(h('p', { class: 'libelle', text: 'Succès' }),
    h('div', { class: 'ligne', onclick: () => go('#/succes') }, SVG(ICO.trophee), h('div', { class: 'ligne-txt' }, h('div', { class: 'ligne-nom', text: 'Succès de quêtes' }),
      h('div', { class: 'ligne-sous', text: `${D.progression.succes.length} succès, rangés par guide` })), h('span', { class: 'fleche', text: '›' })));
  const livre = h('details', { class: 'livre' }, h('summary', { class: 'libelle', text: 'Livre de quêtes' }),
    h('div', { class: 'liste' }, D.categories.map((cat) => {
      const ids = cat.quetes.filter((id) => D.quetes[id]);
      const faites = ids.filter(estFaite).length;
      return h('div', { class: 'ligne', onclick: () => go('#/cat/' + cat.id) },
        h('div', { class: 'ligne-txt' }, h('div', { class: 'ligne-nom', text: cat.nom })),
        h('div', { class: 'ligne-droite' }, faites ? h('b', { text: faites }) : '0', ' / ' + ids.length),
        faites ? h('div', { class: 'mini-jauge' }, h('i', { style: `width:${(100 * faites / ids.length).toFixed(1)}%` })) : null);
    })));
  if (prog.livreOuvert) livre.open = true;
  livre.addEventListener('toggle', () => { prog.livreOuvert = livre.open; sauver(); });
  out.push(livre);
  out.push(h('p', { class: 'credit', style: 'margin-top:22px;text-align:center', text: 'Données et images du jeu DOFUS © Ankama Games · via dofusdude' }));
  return out;
}

// ---------- guides ----------
const guideDe = (cle) => D.progression.guides.find((g) => g.cle === cle);
const lienGuide = (cle) => '#/guide/' + encodeURIComponent(cle);
// quêtes d'un guide, dans l'ordre du chemin du personnage
const idsCache = new Map();
function idsGuide(cle) {
  const c = chemin();
  if (!c) return [];
  const k = c.cle + '|' + cle + '|' + etatBranches(c);
  if (idsCache.has(k)) return idsCache.get(k);
  const g = guideDe(cle), m = new Set(D.progression.membres[cle] || []);
  if (g && g.type === 'dofus') { const j = c.jalons.find((x) => x.item === g.item); if (j) j.quetes.forEach((x) => m.add(x)); }
  const ids = c.ids.filter((x) => m.has(x) && !horsBranche(x));
  idsCache.set(k, ids);
  return ids;
}
const jalonDe = (g) => { const c = chemin(); return c && g.type === 'dofus' ? c.jalons.find((x) => x.item === g.item) : null; };
function prochaineDuGuide(cle, apresId) {
  const ids = idsGuide(cle), c = chemin();
  if (!ids.length) return null;
  const niv = (profil() && profil().niveau) || 200;
  const i = apresId != null ? ids.indexOf(+apresId) : -1;
  const o = ids.slice(i + 1).concat(ids.slice(0, i + 1));
  return o.find((x) => libre(x) && c.niv.get(x) <= niv) || o.find(libre) || o.find((x) => !faiteChemin(x)) || null;
}
const img = (src, cls, alt) => { const i = h('img', { src, class: cls, alt: alt || '', loading: 'lazy', draggable: 'false' }); i.onerror = () => i.classList.add('sans-image'); return i; };
const iconeItem = (ic, cls = 'ico-item') => ic ? img(`karl-img://item/${ic}.png`, cls) : null;
const iconeSucces = (ic, cls = 'ico-succes') => ic ? img(`karl-img://succes/${ic}.png`, cls) : SVG(ICO.trophee);
function iconeGuide(g) {
  if (g.type === 'dofus') return iconeItem(g.icone, 'ico-guide');
  if (g.type === 'progression') return profil() ? avatar(prog, 'aventure') : SVG(AVENTURE);   // le portrait du personnage, dès qu'il est créé
  return SVG(ICO.carte);
}
function carteGuide(g) {
  const c = chemin();
  const titre = g.nom;
  if (!c) return h('div', { class: 'carte-prog', onclick: () => go(lienGuide(g.cle)) }, iconeGuide(g),
    h('div', { class: 'ligne-txt' }, h('div', { class: 'ligne-nom', text: titre }), h('div', { class: 'ligne-sous', text: 'Indique ta classe pour calculer ton chemin' })), h('span', { class: 'fleche', text: '›' }));
  const ids = comptees(idsGuide(g.cle)), faites = ids.filter(faiteChemin).length, p = prochaineDuGuide(g.cle);
  return h('div', { class: g.type === 'progression' ? 'carte-prog' : 'ligne', onclick: () => go(lienGuide(g.cle)) }, iconeGuide(g),
    h('div', { class: 'ligne-txt' }, h('div', { class: 'ligne-nom' }, titre, g.type === 'progression' && prog.nom ? h('span', { class: 'puce', text: prog.nom }) : null),
      h('div', { class: 'ligne-sous', text: p ? `${g.type === 'progression' && volets(idsGuide(g.cle)).de.get(p) ? volets(idsGuide(g.cle)).de.get(p).nom + ' · ' : ''}Prochaine : ${D.quetes[p].nom} (niv ${c.niv.get(p)})` : 'Terminé !' })),
    h('div', { class: 'ligne-droite' }, h('b', { text: faites }), ` / ${ids.length}`),
    h('div', { class: 'mini-jauge' }, h('i', { style: `width:${(100 * faites / Math.max(1, ids.length)).toFixed(1)}%` })));
}
function tuileDofus(g) {
  const ids = comptees(idsGuide(g.cle)), faites = ids.filter(faiteChemin).length, fini = ids.length && faites === ids.length;
  const j = jalonDe(g);
  return h('div', { class: 'tuile' + (fini ? ' fini' : ''), title: g.nom, onclick: () => go(lienGuide(g.cle)) },
    iconeItem(g.icone, 'ico-tuile'),
    h('div', { class: 'tuile-nom', text: g.nom.replace(/^Dofus /, '') }),
    h('div', { class: 'tuile-sous', text: fini ? '✓ obtenu' : ids.length ? `${faites}/${ids.length} · niv ${j && j.niv || g.equip}` : `niv ${g.equip}` }),
    h('div', { class: 'mini-jauge' }, h('i', { style: `width:${(100 * faites / Math.max(1, ids.length)).toFixed(1)}%` })));
}
function carteJalon(j, g) {
  const fait = j.quetes.length && j.quetes.every(faiteChemin);
  const gd = g || D.progression.guides.find((x) => x.item === j.item);
  return h('div', { class: 'jalon' + (fait ? ' fait' : ''), id: 'jalon-' + j.item, onclick: gd && !g ? () => go(lienGuide(gd.cle)) : null },
    gd ? iconeItem(gd.icone, 'ico-jalon') : SVG(OEUF),
    h('div', { class: 'ligne-txt' },
      h('div', { class: 'ligne-nom' }, g ? j.src : j.nom, fait ? h('span', { class: 'ok', text: ' ✓' }) : null),
      h('div', { class: 'jalon-sous', text: [g ? null : j.src, j.debut && j.niv ? (j.debut < j.niv ? `quêtes niv ${j.debut} → ${j.niv}` : `niv ${j.niv}`) : null, `équipable niv ${j.equip}`].filter(Boolean).join(' · ') }),
      j.saison && j.saison.length ? h('div', { class: 'jalon-saison', text: 'Contenu limité dans le temps : ' + j.saison.join(', ') }) : null));
}
let tranchesOuvertes = new Map(), essentielSeul = false;
function guidePage(cle, focus) {
  const c = chemin();
  if (!c) return reglages(true);
  const g = guideDe(cle);
  if (!g) return go('#/');
  if (prog.guideActif !== cle) { prog.guideActif = cle; sauver(); }
  const tous = idsGuide(cle);
  let ids = g.type === 'progression' && essentielSeul ? tous.filter((x) => c.essentielles.has(x)) : tous;
  const compteIds = comptees(ids), faites = compteIds.filter(faiteChemin).length, p = prochaineDuGuide(cle);
  const titre = g.nom;
  haut([h('div', { class: 'haut-ligne' }, h('div', { class: 'haut-mid' }, h('div', { class: 'haut-titre', text: titre }),
    h('div', { class: 'haut-compte' }, h('b', { text: faites }), ` / ${compteIds.length} quêtes`))),
    h('div', { class: 'jauge' }, h('i', { style: `width:${(100 * faites / Math.max(1, compteIds.length)).toFixed(1)}%` }))]);
  const tranches = D.progression.tranches;
  const trancheDe = (x) => { const n = c.niv.get(x); return tranches.findIndex(([lo, hi]) => n >= lo && n <= hi); };
  const monNiv = profil().niveau || 200;
  if (!tranchesOuvertes.has(cle)) tranchesOuvertes.set(cle, new Set([p ? trancheDe(p) : 0]));
  const ouverts = tranchesOuvertes.get(cle);
  if (focus && ids.includes(focus)) ouverts.add(trancheDe(focus));     // « Voir dans le guide »
  const dansGuide = new Set(ids);
  // carte « Lancer » : devant sa quête d'ancrage, ou devant la première quête du guide qui vient après elle
  const ancres = new Map(), apresAncres = new Map();
  for (const [d, y] of c.lancerDe) {
    if (!dansGuide.has(d) || faiteChemin(d) || prog.lances[d] || etat(d).obj.length) continue;   // déjà commencée : rien à lancer
    const a = dansGuide.has(y) ? y : ids.find((x) => c.rang.get(x) >= c.rang.get(y));
    if (a != null && a !== d) { if (!ancres.has(a)) ancres.set(a, []); ancres.get(a).push(d); continue; }
    // rien entre les deux dans ce guide : juste après la dernière quête du guide qui la précède
    const avant = ids.filter((x) => c.rang.get(x) < c.rang.get(y)).pop();
    if (avant != null) { if (!apresAncres.has(avant)) apresAncres.set(avant, []); apresAncres.get(avant).push(d); }
  }
  const aLancerIci = (x) => ancres.get(x) || [];
  const masquer = !!prog.masquerFaites;
  const vs = volets(ids);
  const blocs = tranches.map(([lo, hi], ti) => {
    const dans = ids.filter((x) => trancheDe(x) === ti);
    if (!dans.length) return null;
    const dansC = comptees(dans), nf = dansC.filter(faiteChemin).length, fini = nf === dansC.length;
    if (fini && masquer) return null;                       // chapitre terminé : caché avec les quêtes faites
    const ouvert = ouverts.has(ti);
    const tete = h('div', { class: 'chapitre' + (ouvert ? ' ouvert' : '') + (fini ? ' fini' : ''), onclick: () => { ouvert ? ouverts.delete(ti) : ouverts.add(ti); rendre(); } },
      h('span', { class: 'chev', text: ouvert ? '▾' : '▸' }),
      h('div', { class: 'ligne-txt' }, h('div', { class: 'ligne-nom', text: lo === hi ? `Niveau ${lo}` : `Niveaux ${lo} – ${hi}` }),
        g.type === 'progression' ? h('div', { class: 'ligne-sous', text: c.jalons.filter((j) => j.possible && !(j.saison && j.saison.length) && j.niv && j.niv >= lo && j.niv <= hi).map((j) => j.nom).join(' · ') }) : null),
      h('div', { class: 'ligne-droite' }, nf ? h('b', { text: nf }) : '0', ` / ${dansC.length}`),
      h('div', { class: 'mini-jauge' }, h('i', { style: `width:${(100 * nf / Math.max(1, dansC.length)).toFixed(1)}%` })));
    if (!ouvert) return tete;
    const lignes = [];
    let voletCourant = null;
    for (const x of dans) {
      for (const d of aLancerIci(x)) lignes.push(carteLancer(d));
      if (masquer && faiteChemin(x) && x !== focus) { for (const d of apresAncres.get(x) || []) lignes.push(carteLancer(d)); continue; }
      const v = vs.de.get(x);
      if (v && v !== voletCourant) { voletCourant = v; lignes.push(enteteVolet(v, trancheDe(v.ids[0]) < ti, p != null && vs.de.get(p) === v)); }
      const l = ligneQuete(x, true, c.niv.get(x));
      if (x === focus) l.classList.add('repere');
      if (g.type === 'dofus') l.querySelectorAll('.puce.dofus').forEach((e) => e.remove());   // tout le guide mène au Dofus
      if (c.niv.get(x) > monNiv && !faiteChemin(x)) l.classList.add('trop-haut');
      if (!estFaite(x) && faiteChemin(x)) l.classList.add('faite');
      lignes.push(l);
      if (g.type === 'progression') for (const j of c.apres.get(x) || []) lignes.push(carteJalon(j));
      for (const d of apresAncres.get(x) || []) lignes.push(carteLancer(d));
    }
    if (g.type === 'progression') c.jalons.filter((j) => j.possible && !j.apres && (j.equip || 0) >= lo && (j.equip || 0) <= hi).forEach((j) => lignes.push(carteJalon(j)));
    return h('div', {}, tete, h('div', { class: 'liste chapitre-corps' }, lignes.length ? lignes : h('div', { class: 'vide', text: 'Tout est fait ici.' })));
  });
  const j = jalonDe(g);
  page(h('div', {},
    j ? carteJalon(j, g) : null,
    p ? h('div', { class: 'fin', style: 'margin:0 0 14px' }, h('button', { class: 'bouton', onclick: () => go('#/q/' + p) },
      h('span', { text: '▶ Prochaine quête' }), h('small', { text: `${D.quetes[p].nom} · niv ${c.niv.get(p)}` })),
      h('button', { class: 'bouton discret preparer', onclick: () => go('#/preparer/' + encodeURIComponent(cle)) }, SVG(SAC), 'Préparer ce chapitre')) : h('div', { class: 'vide', text: 'Toutes les quêtes de ce guide sont faites. Bravo !' }),
    p ? capVolet(vs, p) : null,
    bandeauEnCours(ids),
    h('div', { class: 'filtre' },
      g.type === 'progression' ? interrupteur('Quêtes des Dofus', essentielSeul, () => { essentielSeul = !essentielSeul; rendre(); }, essentielSeul ? `Le chemin complet compte ${tous.length} quêtes` : 'Ne garder que les quêtes qui mènent aux Dofus') : null,
      interrupteur('Masquer les terminées', masquer, () => { prog.masquerFaites = !prog.masquerFaites; sauver(); rendre(); }, masquer ? `${faites} quêtes terminées masquées` : null)),
    h('div', { class: 'liste' }, blocs),
    h('p', { class: 'credit', style: 'margin-top:14px;text-align:center', text: 'Ordre calculé par Karl : prérequis du jeu, niveaux, puis proximité. Données © Ankama Games.' })));
  if (focus) {   // le repère sert une fois : l'adresse redevient celle du guide, ses chapitres se replient normalement
    history.replaceState(null, '', lienGuide(cle));
    requestAnimationFrame(() => { const el = document.querySelector('.repere'); if (el) el.scrollIntoView({ block: 'center' }); });
  }
}
// en-tête d'un volet dans la liste : sa région, ses lieux, combien de quêtes il reste
function enteteVolet(v, suite, actif) {
  const e = etatVolet(v), fini = !e.reste;
  return h('div', { class: 'volet' + (fini ? ' fini' : '') + (actif ? ' actif' : '') },
    h('div', { class: 'volet-nom' }, v.nom, suite ? h('span', { class: 'volet-suite', text: 'suite' }) : null, actif ? h('span', { class: 'puce', text: 'en cours' }) : null),
    h('div', { class: 'volet-sous', text: [lieuxVolet(v), fini ? `${quetesTxt(e.total)} · terminé ✓` : e.faites ? `${e.faites} / ${e.total} quêtes · encore ${e.reste}` : quetesTxt(e.total)].filter(Boolean).join(' · ') }));
}
// le cap : le volet de la prochaine quête, ce qu'il en reste, puis le volet suivant
function capVolet(vs, p) {
  const v = vs.de.get(p);
  if (!v) return null;
  const e = etatVolet(v), suivant = vs.liste.slice(v.rang + 1).find((x) => etatVolet(x).reste);
  return h('div', { class: 'cap-volet' },
    h('div', { class: 'cap-volet-titre' }, h('span', { class: 'cap-volet-lbl', text: v.detour && v.cats.length > 1 ? 'Quelques détours' : 'Tu es en ' }), v.detour && v.cats.length > 1 ? null : h('b', { text: v.nom })),
    h('div', { class: 'cap-volet-txt', text: [lieuxVolet(v), e.reste > 1 ? `encore ${e.reste} quêtes avant de partir` : e.reste === 1 ? 'dernière quête ici' : null].filter(Boolean).join(' · ') }),
    h('div', { class: 'mini-jauge' }, h('i', { style: `width:${(100 * e.faites / Math.max(1, e.total)).toFixed(1)}%` })),
    suivant ? h('div', { class: 'cap-volet-ensuite', text: `Ensuite : ${suivant.detour && suivant.cats.length > 1 ? 'quelques détours (' + lieuxVolet(suivant) + ')' : suivant.nom + (suivant.lieux.length ? ' (' + suivant.lieux.join(', ') + ')' : '')}` }) : null);
}
// ---------- où trouver un objet : récolte, puis butin (meilleurs taux d'abord) ; sa recette ----------
function blocSources(iid, max = 3) {
  const s = iid && D.sources && D.sources[iid];
  if (!s) return null;
  return h('div', { class: 'sources' },
    s.recolte ? h('div', {}, h('span', { class: 'sources-lbl', text: 'Récolte' }), ' ' + s.recolte.slice(0, max).join(' · ')) : null,
    s.butin ? h('div', { class: 'butin-groupes' }, h('span', { class: 'sources-lbl', text: 'Butin' }), groupesButin(s.butin).slice(0, max).map(([mons, zs, dj]) => h('div', { class: 'butin-groupe' },
      h('b', { text: mons.every(([, p]) => p === mons[0][1]) ? `${mons.map(([m]) => m).join(', ')} ${taux(mons[0][1])}` : mons.map(([m, p]) => `${m} ${taux(p)}`).join(', ') }),
      zs && zs.length ? h('span', { class: 'obj-lieu', style: 'display:inline', text: ' · ' + zs.join(', ') }) : null, dj ? h('span', { class: 'obj-lieu', style: 'display:inline', text: ` (donjon ${dj})` }) : null))) : null);
}
const taux = (p) => `${String(Math.round(p * 10) / 10).replace('.', ',')} %`;
// les monstres des mêmes zones sur une seule ligne : les zones ne s'écrivent qu'une fois
function groupesButin(butin) {
  const g = new Map();
  for (const [m, pct, zs, dj] of butin) {
    const k = JSON.stringify([zs || [], dj || '']);
    if (!g.has(k)) g.set(k, [[], zs, dj]);
    g.get(k)[0].push([m, pct]);
  }
  return [...g.values()];
}
function blocRecette(iid, n, ouvert, avecSources, max) {
  const r = iid && D.recettes && D.recettes[iid];
  if (!r) return null;
  return h('details', { class: 'recette', open: ouvert ? 'open' : null, onclick: (e) => e.stopPropagation() },
    h('summary', { text: `Recette · ${r.metier} niv ${r.niv}` }),
    h('div', { class: 'recette-ing' }, r.ing.map(([q2, nom, ic, id]) => h('span', {}, iconeItem(ic, 'ico-ing'), h('b', { text: q2 * (n || 1) + ' ×' }), ' ' + nom,
      avecSources ? blocSources(id, max) : null))));
}

// ---------- « Préparer » : ce qu'il faut réunir pour le prochain chapitre d'un guide ----------
const SAC = '<path d="M5 9h14l-1 11H6z"/><path d="M9 9V7a3 3 0 0 1 6 0v2"/><path d="M9 13h6"/>';
function prepPage(cle) {
  const c = chemin(), g = guideDe(cle);
  if (!c || !g) return go('#/');
  const ids = idsGuide(cle), p = prochaineDuGuide(cle);
  const tranches = D.progression.tranches;
  const ti = p ? tranches.findIndex(([lo, hi]) => c.niv.get(p) >= lo && c.niv.get(p) <= hi) : -1;
  const [lo, hi] = ti >= 0 ? tranches[ti] : [0, 0];
  const quetes = ti < 0 ? [] : ids.filter((x) => !faiteChemin(x) && c.niv.get(x) >= lo && c.niv.get(x) <= hi);
  haut(h('div', { class: 'haut-ligne' }, h('div', { class: 'haut-mid' }, h('div', { class: 'haut-titre', text: 'Préparer · ' + g.nom }),
    h('div', { class: 'haut-compte', text: ti < 0 ? 'Guide terminé' : `${lo === hi ? 'Niveau ' + lo : `Niveaux ${lo} – ${hi}`} · ${quetes.length} quêtes` }))));
  // objets à réunir, quête par quête
  const aReunir = [];
  for (const id of quetes) {
    const q = D.quetes[id], lignes = aReunirQuete(id);
    if (lignes.length) aReunir.push(h('div', { class: 'prep-quete' }, h('a', { class: 'prep-titre', onclick: () => go('#/q/' + id) }, q.nom, h('span', { class: 'obj-lieu', style: 'display:inline;margin-left:6px', text: 'niv ' + c.niv.get(id) })), lignes));
  }
  // donjons de ces quêtes, avec leurs clés
  const dj = new Map();
  for (const id of quetes) for (const o of D.quetes[id].etapes.flatMap((e) => e.obj)) if (o.donjon && D.donjons[o.donjon] && !dj.has(o.donjon)) dj.set(o.donjon, [o, id]);
  const donjons = [...dj.values()].map(([o, id]) => {
    const d = D.donjons[o.donjon], b = (d.boss || []).find(([n]) => n === o.mob) || (d.boss || [])[0];
    return h('div', { class: 'prep-donjon' },
      h('div', { class: 'boss-tete' }, h('div', { class: 'boss-portrait petit' }, SVG(ICO.donjon), b && b[1] ? img(`karl-img://monstre/${b[1]}.png`, 'portrait', o.mob) : null),
        h('div', { class: 'boss-txt' }, h('div', { class: 'boss-donjon', text: d.nom }), h('div', { class: 'boss-sous', text: `Donjon niv ${d.niv}` + (o.mob ? ` · ${o.mob}` : '') }),
          d.pos ? h('div', { class: 'boss-sous' }, 'Entrée ', puce(d.pos), d.lieu && d.lieu !== d.nom ? ' · ' + d.lieu : '') : null,
          h('a', { class: 'obj-lieu', onclick: () => go('#/q/' + id), text: 'Pour ' + D.quetes[id].nom }))),
      blocAussi(cleCible(o), id), rappelOptionnelles(o),
      (d.cles || []).map(([n, nom, ic, kid]) => h('div', { class: 'prep-objet' }, iconeItem(ic, 'ico-mini'), h('b', { text: `${n} × ${nom}` }),
        blocRecette(kid, n, false, true, 2) || blocSources(kid, 2))));
  });
  // conditions : métiers (le plus haut niveau demandé), objets à posséder, succès
  const metiers = new Map(), objets = [], succes = new Map();
  for (const id of quetes) for (const cd of D.quetes[id].conds || []) {
    if (cd.t === 'metier') metiers.set(cd.nom, Math.max(metiers.get(cd.nom) || 0, cd.niv));
    else if (cd.t === 'objet') objets.push([cd, id]);
    else succes.set(cd.id, cd.nom);
  }
  const conditions = [
    ...[...metiers].map(([nom, niv]) => h('div', { class: 'cond' }, 'Métier ', h('b', { text: nom }), ` niveau ${niv}`)),
    ...objets.map(([cd, id]) => h('div', { class: 'cond' }, iconeItem(cd.ic, 'ico-mini'), 'Avoir ', h('b', { text: `${cd.n} × ${cd.item}` }), ' pour ', h('a', { onclick: () => go('#/q/' + id), text: D.quetes[id].nom }),
      cd.via ? h('span', { class: 'obj-lieu' }, 'Avec la quête ', lienQ(cd.via)) : null)),
    ...[...succes].map(([sid, nom]) => h('div', { class: 'cond' }, 'Succès ', D.progression.succes.some((x) => x.id === sid) ? h('a', { onclick: () => go('#/succes/' + sid), text: nom }) : h('b', { text: nom }))),
  ];
  const section = (titre, sous, contenu, vide) => [h('p', { class: 'libelle', text: titre }), sous ? h('p', { class: 'meta', text: sous }) : null,
    contenu.length ? h('div', { class: 'liste' }, contenu) : h('div', { class: 'vide', text: vide })];
  page(h('div', {},
    h('p', { class: 'sur' }, h('a', { onclick: () => go(lienGuide(cle)), text: g.nom })),
    ti < 0 ? h('div', { class: 'vide', text: 'Toutes les quêtes de ce guide sont faites.' }) : [
      section('À rassembler', null, aReunir, 'Rien à rassembler : ces quêtes donnent ce qu’il faut en route.'),
      section('Donjons', null, donjons, 'Aucun donjon dans ce chapitre.'),
      section('Conditions', null, conditions.length ? [h('div', { class: 'infos' }, conditions)] : [], 'Aucune condition particulière.')]));
}

// ce qu'une quête demande d'apporter et qu'on peut réunir avant de partir : tout, sauf ce que la quête donne en route
// ou ce qui ne tombe que pendant la quête
// « 3 × Bol », ou le nom seul quand la quantité n'est pas précisée (0)
const qteObjet = (o) => o.n ? `${o.n} × ${o.item}` : o.item;
function aReunirQuete(id, max = 2, compact = false) {
  const q = D.quetes[id], objs = q.etapes.flatMap((e) => e.obj), donnes = new Set(q.donnes || []);
  const fab = new Set(objs.filter((o) => o.t === 17).map((o) => o.iid)), vus = new Map();
  // objets à prévoir ajoutés à la main (étapes dont les données du jeu ne nomment pas les objets) : toujours listés
  for (const o of objs) for (const p of o.prevoir || []) vus.set(p.iid, vus.has(p.iid) ? { ...p, t: 3, n: Math.max(p.n, vus.get(p.iid).n) } : { ...p, t: 3 });
  for (const o of objs) {
    if (!o.iid || donnes.has(o.iid) || !(o.t === 17 || ((o.t === 2 || o.t === 3) && !fab.has(o.iid)))) continue;
    const rec = D.recettes && D.recettes[o.iid], src = D.sources && D.sources[o.iid];
    if (!rec && src && src.lie) continue;                        // ne tombe que pendant la quête
    if (!rec && !(src && !src.lie) && o.oq) continue;            // objet de quête sans autre source : donné en route
    vus.set(o.iid, vus.has(o.iid) ? { ...o, n: Math.max(o.n, vus.get(o.iid).n) } : o);   // un même objet apporté deux fois : une ligne
  }
  if (compact) return [...vus.values()].map((o) => h('span', { class: 'reunir-objet' }, iconeItem(o.ic, 'ico-mini'), qteObjet(o)));
  return [...vus.values()].map((o) => h('div', { class: 'prep-objet' }, iconeItem(o.ic, 'ico-mini'), h('b', { text: qteObjet(o) }), o.t === 17 ? h('span', { class: 'puce', text: 'à fabriquer' }) : null,
    D.recettes && D.recettes[o.iid] ? blocRecette(o.iid, o.n, false, true, max)
      : blocSources(o.iid, max)));      // source inconnue : rien à afficher
}

// ---------- quêtes de butin : « Lancer » puis « Rendre » ----------
const objetsButin = (q) => q.etapes.flatMap((e) => e.obj).filter((o) => o.item || o.mob).map((o) => `${o.n} × ${o.item || o.mob}`);
// lancée avant une quête du même donjon : le lieu du donjon partagé
function donjonPartage(d) {
  const y = chemin() && chemin().lancerDe.get(d);
  if (y == null || !D.quetes[y]) return null;
  const dj = new Map(D.quetes[y].etapes.flatMap((e) => e.obj).filter((o) => o.donjon).map((o) => [o.donjon, o.lieu]));
  const o = D.quetes[d].etapes.flatMap((e) => e.obj).find((x) => x.donjon && dj.has(x.donjon));
  return o ? { lieu: dj.get(o.donjon) || o.lieu, avec: D.quetes[y].nom } : null;
}
function carteLancer(d) {
  const q = D.quetes[d], dp = !q.attente && !q.longue && !q.butin ? donjonPartage(d) : null;
  // pas un rond de quête : un bouton à part, pour ne pas le cocher en descendant la liste
  const bouton = h('button', { class: 'bouton-lancer', title: 'Je l’ai lancée', onclick: (e) => { e.stopPropagation(); lancer(d, true); } }, '▶');
  return h('div', { class: 'ligne lancer', onclick: () => go('#/q/' + d) }, bouton,
    h('div', { class: 'ligne-txt' }, h('div', { class: 'ligne-nom' }, h('span', { class: 'puce butin', text: 'Lancer' }), q.nom),
      h('div', { class: 'ligne-sous', text: dp ? `${q.debut[0] ? q.debut[0].npc + ' · ' : ''}Même donjon que « ${dp.avec} » (${dp.lieu}) : lance-la avant, elle avancera dans le même passage`
        : q.attente ? `${q.debut[0] ? q.debut[0].npc + ' · ' : ''}Ses objets tombent sur les Dopeuls, un combat par jour : lance-la maintenant, tu la rendras plus tard`
        : q.longue ? `${q.debut[0] ? q.debut[0].npc + ' · ' : ''}Quête longue : commence-la maintenant, tu la termineras vers le niveau ${q.longue[1]}`
        : `${q.debut[0] ? q.debut[0].npc + ' · ' : ''}${q.chasse ? 'Tu vaincras' : 'Tu ramasseras'} ${objetsButin(q).join(', ')} en faisant la suite` })),
    h('div', { class: 'ligne-droite', text: 'niv ' + (q.attente ? q.attente.niv : q.longue ? q.longue[0] : chemin().niv.get(d)) }));
}
// ---------- mutualiser : un passage dans un donjon, ou contre un monstre, fait avancer plusieurs quêtes ----------
// Un combat ne compte que pour les quêtes lancées dont l'étape en cours le demande.
const cleCible = (o) => o.donjon ? 'd' + o.donjon : o.mid && (o.t === 6 || o.t === 14 || o.t === 16) ? 'm' + o.mid : null;
let indexCibles = null;
function quetesDeCible(cle) {
  if (!indexCibles) {
    indexCibles = new Map();
    for (const q of Object.values(D.quetes)) {
      let n = 0;
      q.etapes.forEach((e, ei) => e.obj.forEach((o) => {
        const k = cleCible(o);
        if (k) { if (!indexCibles.has(k)) indexCibles.set(k, []); indexCibles.get(k).push([q.id, ei, n]); }
        n++;
      }));
    }
  }
  return indexCibles.get(cle) || [];
}
function etapeEnCours(id) {                       // la première étape qui a un objectif non coché
  const q = D.quetes[id], faits = new Set(etat(id).obj);
  let n = 0;
  for (let ei = 0; ei < q.etapes.length; ei++) {
    if (q.etapes[ei].obj.some((_, j) => !faits.has(n + j))) return ei;
    n += q.etapes[ei].obj.length;
  }
  return q.etapes.length;
}
function aussiPour(cle, sauf) {
  const c = chemin(), niv = (profil() && profil().niveau) || 200;
  const maintenant = new Map(), plusTard = new Set();
  if (!c || !cle) return { maintenant: [], plusTard: 0 };
  for (const [qid, ei, n] of quetesDeCible(cle)) {
    if (qid === +sauf || maintenant.has(qid) || estFaite(qid) || !c.niv.has(qid) || horsBranche(qid)) continue;
    const q = D.quetes[qid], s = etat(qid);
    if (prog.lances[qid] || s.obj.length) {                                       // déjà commencée
      if (etapeEnCours(qid) === ei && !s.obj.includes(n)) maintenant.set(qid, 'encours'); else plusTard.add(qid);
    } else if (ei === 0 && (q.nivMin || 0) <= niv && q.requis.filter((r) => D.quetes[r]).every(faiteChemin)) {
      maintenant.set(qid, 'lancer');                                               // à lancer avant d'y aller
    } else plusTard.add(qid);
  }
  for (const x of maintenant.keys()) plusTard.delete(x);
  return { maintenant: [...maintenant], plusTard: plusTard.size };
}
function blocAussi(cle, sauf) {
  const { maintenant, plusTard } = aussiPour(cle, sauf);
  if (!maintenant.length) return null;                     // rien à faire maintenant : pas de bruit
  const autres = (n) => `${n} autre${n > 1 ? 's' : ''} quête${n > 1 ? 's' : ''} le demande${n > 1 ? 'nt' : ''} plus tard`;
  return h('div', { class: 'aussi', onclick: (e) => e.stopPropagation() },
    h('div', { class: 'aussi-titre', text: 'Fais avancer aussi, dans le même combat' }),
    maintenant.map(([qid, k]) => {
      const q = D.quetes[qid], lancee = k === 'encours';
      return h('div', { class: 'aussi-q' + (lancee ? ' lancee' : '') },
        lancee ? h('span', { class: 'puce', text: 'en cours' })
          : h('button', { class: 'bouton-lancer', title: 'Je l’ai lancée', onclick: () => lancer(qid, true) }, '▶'),
        h('div', {}, lienQ(qid), lancee ? null : h('span', { class: 'obj-lieu' }, 'À lancer avant d’y aller',
          q.debut[0] ? [' · ', q.debut[0].npc, q.debut[0].pos ? [' ', puce(q.debut[0].pos)] : null] : null)));
    }),
    plusTard ? h('div', { class: 'obj-lieu', text: 'Et ' + autres(plusTard) }) : null);
}
// « Peut tomber ici » : sur un monstre ou un donjon, les quêtes optionnelles que son butin peut lancer
let indexOpt = null;
function rappelOptionnelles(o) {
  const c = chemin();
  if (!c) return null;
  if (!indexOpt) {
    indexOpt = new Map();
    for (const q of Object.values(D.quetes)) for (const [, mid, t] of (q.optionnel && q.optionnel.monstres) || []) {
      if (!indexOpt.has(mid)) indexOpt.set(mid, []); indexOpt.get(mid).push([q.id, t]);
    }
  }
  const d = o.donjon && D.donjons && D.donjons[o.donjon];
  const l = (d && d.opt) || (o.mid && (o.t === 6 || o.t === 14 || o.t === 16) ? indexOpt.get(o.mid) : null) || [];
  const vus = new Set();
  const qs = l.filter(([qid]) => !vus.has(qid) && vus.add(qid) && D.quetes[qid] && c.niv.has(qid) && !horsBranche(qid) && attendObjet(qid));
  if (!qs.length) return null;
  return h('div', { class: 'aussi', onclick: (e) => e.stopPropagation() },
    h('div', { class: 'aussi-titre', text: 'Peut tomber ici' }),
    qs.map(([qid, t]) => { const op = D.quetes[qid].optionnel;
      return h('div', { class: 'aussi-q' }, h('button', { class: 'bouton-lancer', title: 'L’objet est tombé : je l’ai lancée', onclick: () => lancer(qid, true) }, '▶'),
        h('div', {}, iconeItem(op.ic, 'ico-mini'), h('b', { text: op.objet }), t ? ` · ${String(t).replace('.', ',')} %` : '',
          h('span', { class: 'obj-lieu' }, 'Lance ', lienQ(qid), ' (optionnelle)'))); }));
}
function lancer(d, oui) {
  if (oui) prog.lances[d] = true; else delete prog.lances[d];
  sauver(); annonce(oui ? 'Quête lancée : à rendre plus tard' : 'Quête plus lancée'); rendre();
}
function bandeauEnCours(ids) {
  const l = ids.filter((d) => prog.lances[d] && !faiteChemin(d));
  if (!l.length) return null;
  return h('div', { class: 'en-cours' }, h('span', { class: 'libelle', text: 'En cours' }),
    l.map((d) => h('span', { class: 'en-cours-q' }, h('a', { onclick: () => go('#/q/' + d), title: objetsButin(D.quetes[d]).join(', ') }, D.quetes[d].nom),
      h('button', { class: 'en-cours-x', title: 'Pas encore lancée', onclick: () => lancer(d, false) }, '×'))));
}
// guides qui contiennent chaque quête (Mon aventure d'abord)
let guidesCache = null;
function guidesDe(id) {
  const c = chemin();
  if (!c) return [];
  if (!guidesCache || guidesCache.cle !== c.cle) {
    const m = new Map();
    for (const g of D.progression.guides) for (const x of idsGuide(g.cle)) { if (!m.has(x)) m.set(x, []); m.get(x).push(g.cle); }
    guidesCache = { cle: c.cle, m };
  }
  return guidesCache.m.get(+id) || [];
}
// où reprendre : la quête ouverte en dernier dans le dernier guide, sinon la suivante de ce guide
function reprise() {
  const g = prog.guideActif && guideDe(prog.guideActif) ? prog.guideActif : 'progression';
  const ids = idsGuide(g), d = prog.derniereQuete;
  const q = d && ids.includes(d) && libre(d) ? d : prochaineDuGuide(g, d && ids.includes(d) ? d : null);
  return q ? { guide: g, quete: q } : null;
}

// ---------- succès ----------
function listeSucces() {
  haut(h('div', { class: 'haut-ligne' }, h('div', { class: 'haut-mid' }, h('div', { class: 'haut-titre', text: 'Succès de quêtes' }))));
  const parGuide = new Map();
  for (const s of D.progression.succes) { const k = s.guide || 'autres'; if (!parGuide.has(k)) parGuide.set(k, []); parGuide.get(k).push(s); }
  const ordreGuides = D.progression.guides.map((g) => g.cle).filter((k) => parGuide.has(k));
  page(h('div', {},
    h('p', { class: 'meta', text: 'Un succès est fait quand toutes ses quêtes le sont.' }),
    ordreGuides.map((k) => {
      const g = guideDe(k), l = parGuide.get(k);
      const nf = l.filter((s) => s.quetes.every(faiteSucces)).length;
      return h('details', { class: 'groupe-succes', open: k === prog.guideActif ? 'open' : null },
        h('summary', {}, h('span', { text: g.nom }), h('span', { class: 'ligne-droite' }, h('b', { text: nf }), ` / ${l.length}`)),
        h('div', { class: 'liste' }, l.map(ligneSucces)));
    })));
}
const faiteSucces = (x) => estFaite(x) || faiteChemin(x);
function ligneSucces(s) {
  const nf = s.quetes.filter(faiteSucces).length, fini = nf === s.quetes.length;
  return h('div', { class: 'ligne' + (fini ? ' faite' : ''), onclick: () => go('#/succes/' + s.id) },
    iconeSucces(s.icone),
    h('div', { class: 'ligne-txt' }, h('div', { class: 'ligne-nom', text: s.nom }), h('div', { class: 'ligne-sous', text: s.cat })),
    h('div', { class: 'ligne-droite' }, fini ? h('span', { class: 'ok', text: '✓' }) : [h('b', { text: nf }), ` / ${s.quetes.length}`]),
    h('div', { class: 'mini-jauge' }, h('i', { style: `width:${(100 * nf / s.quetes.length).toFixed(1)}%` })));
}
function pageSucces(id) {
  const s = D.progression.succes.find((x) => x.id === +id);
  if (!s) return go('#/succes');
  const nf = s.quetes.filter(faiteSucces).length, g = s.guide && guideDe(s.guide);
  haut([h('div', { class: 'haut-ligne' }, h('div', { class: 'haut-mid' }, h('div', { class: 'haut-titre', text: s.nom }), h('div', { class: 'haut-compte' }, h('b', { text: nf }), ` / ${s.quetes.length} quêtes`))),
    h('div', { class: 'jauge' }, h('i', { style: `width:${(100 * nf / s.quetes.length).toFixed(1)}%` }))]);
  const c = chemin();
  const ids = c ? [...s.quetes].sort((a, b) => (c.rang.has(a) ? c.rang.get(a) : 1e6) - (c.rang.has(b) ? c.rang.get(b) : 1e6)) : s.quetes;
  page(h('div', {},
    h('p', { class: 'sur sur-icone' }, iconeSucces(s.icone, 'ico-sur'), h('span', { text: 'Succès' }), ' · ' + s.cat, g ? [' · ', h('a', { onclick: () => go(lienGuide(g.cle)), text: g.nom })] : ''),
    h('div', { class: 'liste' }, ids.filter((x) => D.quetes[x]).map((x) => ligneQuete(x, true, c && c.niv.get(x))))));
}

// ---------- personnage : création (étape 1), puis import (étape 2) ----------
// portrait de la classe (tête officielle, homme ou femme) ; l'initiale si l'image manque
function avatar(a, cls) {
  const pf = a.profil, lettre = (a.nom || '?').slice(0, 1).toUpperCase();
  const el = h('div', { class: 'perso-avatar' + (cls ? ' ' + cls : '') }, h('span', { text: lettre }));
  if (pf && pf.classe) { const i = img(`karl-img://classe/${pf.classe}${pf.sexe ? 1 : 0}.png`, 'tete'); i.onload = () => el.classList.add('avec-tete'); el.append(i); }
  return el;
}
function champsPerso(pf, nom) {
  const champNom = h('input', { class: 'choix', type: 'text', maxlength: '40', value: nom || '', placeholder: 'Nom du personnage', spellcheck: 'false' });
  const selClasse = h('select', { class: 'choix' }, h('option', { value: '0', text: 'Choisir…' }), D.progression.classes.map((c) => { const o = h('option', { value: c.id, text: c.nom }); if (c.id === pf.classe) o.selected = true; return o; }));
  const selCamp = h('select', { class: 'choix' }, CAMPS.map(([id, nom]) => { const o = h('option', { value: id, text: nom }); if (id === pf.camp) o.selected = true; return o; }));
  const champNiv = h('input', { class: 'choix', type: 'number', min: '1', max: '200', value: String(pf.niveau || ''), placeholder: '1 à 200' });
  const selSexe = h('select', { class: 'choix' }, [[0, 'Homme'], [1, 'Femme']].map(([v, t]) => { const o = h('option', { value: v, text: t }); if (v === (pf.sexe || 0)) o.selected = true; return o; }));
  const selOrdre = h('select', { class: 'choix' });
  const blocOrdre = h('label', {}, h('p', { class: 'libelle', text: 'Ordre (quêtes d’apprentissage)' }), selOrdre,
    h('span', { class: 'obj-lieu', text: 'Les ordres s’excluent : Karl ne garde que la suite de celui que tu choisis.' }));
  const majOrdres = () => {
    const camp = +selCamp.value, l = D.progression.ordres[String(camp)] || [];
    blocOrdre.style.display = l.length ? '' : 'none';
    const voulu = pf.camp === camp && pf.ordre ? pf.ordre : ordreDetecte(camp) || (l[0] && l[0].id);
    selOrdre.replaceChildren(...l.map((o) => { const op = h('option', { value: o.id, text: o.nom }); if (o.id === voulu) op.selected = true; return op; }));
  };
  selCamp.addEventListener('change', majOrdres); majOrdres();
  const el = h('div', { class: 'infos' },
    h('label', {}, h('p', { class: 'libelle', text: 'Nom' }), champNom),
    h('div', { class: 'deux' }, h('label', {}, h('p', { class: 'libelle', text: 'Classe' }), selClasse), h('label', {}, h('p', { class: 'libelle', text: 'Apparence' }), selSexe)),
    h('label', {}, h('p', { class: 'libelle', text: 'Alignement' }), selCamp),
    blocOrdre,
    h('label', {}, h('p', { class: 'libelle', text: 'Niveau' }), champNiv));
  const lire = () => {
    if (+selClasse.value === 0) { selClasse.focus(); return null; }
    return { nom: champNom.value.trim() || 'Mon personnage',
      profil: { classe: +selClasse.value, sexe: +selSexe.value, camp: +selCamp.value, niveau: Math.min(200, Math.max(1, Math.round(+champNiv.value) || 1)), ordre: +selOrdre.value || 0 } };
  };
  return { el, lire };
}
function appliquerPerso(v) {
  prog.nom = v.nom; prog.profil = v.profil;
  cheCache = null; tranchesOuvertes = new Map(); guidesCache = null; sauver();
}
function reglages() {
  const precedente = store.precedente && store.aventures.find((a) => a.id === store.precedente);
  haut(h('div', { class: 'haut-ligne' }, h('div', { class: 'haut-mid' }, h('div', { class: 'haut-titre', text: 'Nouveau personnage' }))));
  const f = champsPerso(prog.profil || { camp: 1, classe: 0 }, prog.nom);
  page(h('div', {},
    h('p', { class: 'sur' }, h('span', { text: 'Étape 1 sur 2' })),
    h('p', { class: 'meta', text: 'Certaines quêtes dépendent de ta classe et de ton alignement : Karl calcule ton chemin en conséquence.' }),
    f.el,
    h('div', { class: 'fin' }, h('button', { class: 'bouton', onclick: () => { const v = f.lire(); if (!v) return; appliquerPerso(v); go('#/importer/nouveau'); } }, 'Continuer'),
      precedente && !profil() ? h('button', { class: 'bouton discret', onclick: () => {
        store.aventures = store.aventures.filter((a) => a !== prog); activer(precedente.id); delete store.precedente; sauver(); go('#/');
      } }, `Annuler et revenir à ${precedente.nom || 'l’aventure précédente'}`) : null)));
}

// ---------- fenêtre « Mon personnage » (bouton de la barre) ----------
function basculerPerso() { if (document.querySelector('.modale-fond')) fermerPerso(); else ouvrirPerso(); }
function fermerPerso() { const m = document.querySelector('.modale-fond'); if (m) m.remove(); }
function ouvrirPerso(vue) {
  if (!D) return;
  fermerPerso();
  const corps = h('div', { class: 'modale-corps' });
  const fond = h('div', { class: 'modale-fond', onclick: (e) => { if (e.target === fond) fermerPerso(); } },
    h('div', { class: 'modale', role: 'dialog' },
      h('div', { class: 'modale-tete' }, h('b', { text: 'Mon personnage' }), h('button', { class: 'modale-x', title: 'Fermer', onclick: fermerPerso, text: '×' })), corps));
  const nomAv = (a) => a.nom || 'Personnage sans nom';
  const resume = (a) => a.profil && a.profil.classe ? [nomClasse(a.profil.classe), nomCamp(a.profil.camp), 'niv ' + (a.profil.niveau || '?'), a.tempsJeu >= 60 ? duree(a.tempsJeu) : null].filter(Boolean).join(' · ') : 'pas encore créé';
  const nb = (a) => Object.values(a.quetes || {}).filter((x) => x.fait).length;
  const nouvelle = () => {
    const a = { id: 'a' + Date.now().toString(36), nom: '', quetes: {}, lances: {} };
    store.precedente = prog.id; store.aventures.push(a); activer(a.id); sauver(); fermerPerso(); go('#/nouveau');
  };
  const dessiner = () => {
    const pf = profil();
    const blocs = [];
    if (vue === 'modifier' || !pf) {
      const f = champsPerso(pf || { camp: 1, classe: 0 }, prog.nom);
      blocs.push(f.el, h('div', { class: 'modale-actions' },
        h('button', { class: 'bouton', onclick: () => { const v = f.lire(); if (!v) return; appliquerPerso(v); vue = null; dessiner(); rendre(); annonce('Personnage enregistré'); } }, 'Enregistrer'),
        pf ? h('button', { class: 'bouton discret', onclick: () => { vue = null; dessiner(); } }, 'Annuler') : null));
    } else {
      blocs.push(h('div', { class: 'perso' }, avatar(prog),
        h('div', { class: 'ligne-txt' }, h('div', { class: 'perso-nom', text: nomAv(prog) }),
          h('div', { class: 'ligne-sous', text: `${nomClasse(pf.classe)} · niveau ${pf.niveau || '?'}` }),
          h('div', { class: 'ligne-sous', text: nomCamp(pf.camp) + (chemin() && chemin().ordre ? ' · ' + nomOrdre(chemin().ordre) : '') }),
          prog.tempsJeu >= 60 ? h('div', { class: 'ligne-sous', text: 'Temps de jeu : ' + duree(prog.tempsJeu) }) : null),
        h('button', { class: 'bouton discret', onclick: () => { vue = 'modifier'; dessiner(); } }, 'Modifier')),
        h('div', { class: 'modale-liens' }, h('a', { onclick: () => { fermerPerso(); go('#/importer'); }, text: 'Réimporter ma progression depuis Duffus' })));
    }
    const autres = store.aventures.filter((a) => a !== prog);
    blocs.push(h('p', { class: 'libelle', text: 'Mes aventures' }),
      h('div', { class: 'liste' }, autres.map((a) => h('div', { class: 'ligne', onclick: () => { activer(a.id); sauver(); fermerPerso(); go('#/'); } },
        avatar(a, 'petit'),
        h('div', { class: 'ligne-txt' }, h('div', { class: 'ligne-nom', text: nomAv(a) }), h('div', { class: 'ligne-sous', text: `${resume(a)} · ${nb(a)} quêtes faites` })),
        h('span', { class: 'fleche', text: 'Jouer ›' }))),
        h('div', { class: 'ligne', onclick: nouvelle }, h('div', { class: 'perso-avatar petit plus', text: '+' }),
          h('div', { class: 'ligne-txt' }, h('div', { class: 'ligne-nom', text: 'Nouvelle aventure' }), h('div', { class: 'ligne-sous', text: 'Un autre personnage, avec sa propre progression' })))));
    // zone de danger, puis le cimetière (la dernière aventure supprimée)
    const confirmer = h('input', { class: 'choix', type: 'text', placeholder: nomAv(prog), spellcheck: 'false' });
    const btSuppr = h('button', { class: 'bouton danger', disabled: 'disabled', onclick: () => {
      if (confirmer.value.trim() !== nomAv(prog)) return;
      const morte = prog;
      store.cimetiere = { ...JSON.parse(JSON.stringify(morte)), supprimee: new Date().toISOString() };
      store.aventures = store.aventures.filter((a) => a !== morte);
      activer(store.aventures[0] ? store.aventures[0].id : null);
      sauver(); fermerPerso(); annonce(`${nomAv(morte)} est au cimetière`);
      go(profil() ? '#/' : '#/nouveau');
    } }, 'Supprimer cette aventure');
    confirmer.addEventListener('input', () => { btSuppr.disabled = confirmer.value.trim() !== nomAv(prog); });
    blocs.push(h('details', { class: 'danger-zone' }, h('summary', { text: 'Zone de danger' }),
      h('p', { class: 'obj-lieu', text: `Supprimer « ${nomAv(prog)} » efface son personnage et sa progression (${nb(prog)} quêtes faites). Tape son nom pour confirmer.` }),
      confirmer, btSuppr,
      h('p', { class: 'obj-lieu', text: 'La dernière aventure supprimée reste au cimetière : tu peux la ramener tant que tu n’en supprimes pas une autre.' })));
    const c = store.cimetiere;
    if (c) blocs.push(h('div', { class: 'cimetiere' }, h('span', { class: 'cimetiere-ico', text: '✝' }),
      h('div', { class: 'ligne-txt' }, h('div', { class: 'ligne-nom', text: nomAv(c) }),
        h('div', { class: 'ligne-sous', text: `${resume(c)} · supprimée le ${new Date(c.supprimee).toLocaleDateString('fr-FR')}` })),
      h('button', { class: 'bouton discret', onclick: () => {
        const a = { ...c }; delete a.supprimee;
        if (store.aventures.some((x) => x.id === a.id)) a.id = 'a' + Date.now().toString(36);
        // une aventure vide (création abandonnée) cède sa place
        store.aventures = store.aventures.filter((x) => x.profil || Object.keys(x.quetes || {}).length);
        store.aventures.push(a); store.cimetiere = null; activer(a.id); sauver(); fermerPerso(); annonce(`${nomAv(a)} est de retour`); go('#/');
      } }, 'Ramener')));
    corps.replaceChildren(...blocs);
  };
  dessiner();
  document.body.append(fond);
}
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') fermerPerso(); });

// ---------- import d'une progression ----------
const normNom = (s) => s.replace(/[’'`´]/g, ' ').replace(/œ/g, 'oe').replace(/Œ/g, 'oe').replace(/æ/g, 'ae')
  .normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const CONSIGNE = /^(étape|etape|lancez|avancez|continuez|refaites|faites|donjon\s+'|terminez|karl-import)/i;
let indexNoms = null;
function analyser(texte) {
  if (!indexNoms) { indexNoms = new Map(); for (const q of Object.values(D.quetes)) { const k = normNom(q.nom); if (!indexNoms.has(k)) indexNoms.set(k, []); indexNoms.get(k).push(q.id); } }
  const lignes = texte.split(/\r?\n|\s*\|\|\s*/).map((l) => l.trim()).filter(Boolean);
  const trouvees = new Set(), inconnues = [];
  let consignes = 0;
  for (const l of lignes) {
    const ids = indexNoms.get(normNom(l)) || alias(normNom(l));
    if (ids) ids.filter((x) => pourMoi(D.quetes[x])).forEach((x) => trouvees.add(x));
    else if (CONSIGNE.test(l)) consignes++;
    else inconnues.push(l);
  }
  return { trouvees, inconnues, consignes, lignes: lignes.length };
}
// Noms propres à Duffus qui désignent une quête du jeu
function alias(k) {
  if (k === 'un bon gros par dix neuf') return indexNoms.get(normNom('Un bon gros par vingt'));
  // « Quête de classe » : la quête de classe d'Astrub du personnage
  if (k === 'quete de classe' && profil()) return Object.values(D.quetes).filter((q) => q.cat === 3 && q.classe === profil().classe).map((q) => q.id);
  return null;
}
let texteImport = '';
function importer(creation) {
  if (!profil()) return go('#/nouveau');
  haut(h('div', { class: 'haut-ligne' }, h('div', { class: 'haut-mid' }, h('div', { class: 'haut-titre', text: 'Importer ma progression' }))));
  const zone = h('textarea', { class: 'import-zone', placeholder: 'Colle ici la liste copiée depuis Duffus, ou des noms de quêtes (une par ligne)…', spellcheck: 'false' });
  zone.value = texteImport;
  const resultat = h('div');
  const avecPrereq = h('input', { type: 'checkbox', checked: 'checked' });
  const majResultat = () => {
    texteImport = zone.value;
    if (!zone.value.trim()) { resultat.replaceChildren(); return; }
    const r = analyser(zone.value);
    const nouvelles = [...r.trouvees].filter((x) => !estFaite(x));
    resultat.replaceChildren(
      h('div', { class: 'infos' },
        h('div', { class: 'infos-val' }, h('b', { text: r.trouvees.size }), ' quêtes reconnues', nouvelles.length < r.trouvees.size ? ` (${r.trouvees.size - nouvelles.length} déjà cochées)` : '',
          r.consignes ? h('span', { class: 'obj-lieu', text: `${r.consignes} lignes d'instructions ignorées (« Étape… », « Lancez… »)` }) : null),
        r.inconnues.length ? h('details', { class: 'plus' }, h('summary', { text: `${r.inconnues.length} non reconnues` }), h('div', { class: 'obj-lieu', text: r.inconnues.slice(0, 80).join(' · ') + (r.inconnues.length > 80 ? ' …' : '') })) : null,
        h('label', { class: 'case' }, avecPrereq, ' Cocher aussi leurs prérequis')),
      h('div', { class: 'fin' }, h('button', { class: 'bouton', disabled: nouvelles.length ? null : 'disabled', onclick: () => {
        let n = 0;
        // le tutoriel guidé est forcément fait au-delà du niveau 10 (Duffus ne le liste pas)
        if (profil() && profil().niveau >= 10) for (const q of Object.values(D.quetes)) if (q.cat === 24 && !estFaite(q.id)) { prog.quetes[q.id] = { fait: true, obj: [] }; n++; }
        for (const x of r.trouvees) {
          if (avecPrereq.checked) n += cocherAvecPrerequis(x);
          else if (!estFaite(x)) { prog.quetes[x] = { fait: true, obj: [] }; n++; }
        }
        if (profil() && !profil().ordre && ordreDetecte(profil().camp)) prog.profil.ordre = ordreDetecte(profil().camp);
        sauver(); texteImport = ''; cheCache = null; tranchesOuvertes = null;
        annonce(`${n} quêtes cochées`);
        delete store.precedente; sauver();
        go('#/prog');
      } }, h('span', { text: nouvelles.length ? `Importer ${nouvelles.length} quêtes` : 'Rien de nouveau à importer' }))));
  };
  zone.addEventListener('input', majResultat);
  const copierCode = h('button', { class: 'bouton discret', onclick: async () => { await K.copier(await K.codeImport()); annonce('Code copié'); } }, 'Copier le code pour Duffus');
  page(h('div', {},
    h('p', { class: 'sur' }, h('span', { text: creation ? 'Étape 2 sur 2 · facultatif' : prog.nom || 'Mon personnage' })),
    creation ? h('p', { class: 'meta' }, 'Tu as déjà avancé sur Duffus ? Récupère tes quêtes cochées. Sinon, ',
      h('a', { onclick: () => { delete store.precedente; sauver(); go('#/prog'); }, text: 'passe cette étape' }), '.') : null,
    h('div', { class: 'infos' },
      h('p', { class: 'libelle', text: 'Depuis Duffus (1 à 2 minutes)' }),
      h('ol', { class: 'etapes-import' },
        h('li', {}, 'Dans ton navigateur, ouvre ', h('b', { text: 'duffus.fr/guide-complet' }), ' en étant connecté.'),
        h('li', {}, 'Appuie sur ', h('b', { text: 'F12' }), ', onglet ', h('b', { text: 'Console' }), '.'),
        h('li', {}, copierCode, ' puis colle-le dans la console et appuie sur Entrée. (Si la console refuse le collage, tape d’abord ', h('b', { text: 'allow pasting' }), '.)'),
        h('li', {}, 'Le code parcourt ton guide et ', h('b', { text: 'ne fait que lire' }), ' les quêtes que tu as cochées. Quand il affiche « Liste copiée », reviens ici et colle-la ci-dessous.'))),
    zone, resultat));
  if (zone.value) majResultat();
}

let index = null;
function resultats(r) {
  if (!index) index = Object.values(D.quetes).map((q) => ({ q, nom: sans(q.nom), tout: sans([q.nom, ...q.etapes.flatMap((e) => e.obj.map((o) => [o.npc, o.item, o.mob, o.txt].join(' '))), ...q.debut.map((d) => d.npc)].join(' ')) }));
  const s = sans(r.trim());
  const parNom = index.filter((x) => x.nom.includes(s));
  const parAutre = index.filter((x) => !x.nom.includes(s) && x.tout.includes(s));
  const tous = [...parNom.sort((a, b) => a.nom.indexOf(s) - b.nom.indexOf(s) || a.q.niv - b.q.niv), ...parAutre].slice(0, 60);
  if (!tous.length) return [h('div', { class: 'vide', text: 'Aucune quête trouvée.' })];
  return [h('p', { class: 'libelle', text: `${parNom.length + parAutre.length} résultat${parNom.length + parAutre.length > 1 ? 's' : ''}` }),
    h('div', { class: 'liste' }, tous.map((x) => ligneQuete(x.q.id, true, null, true)))];
}
function ligneQuete(id, avecCat, nivChemin, avecGuide) {
  const q = D.quetes[id], fait = estFaite(id), cours = enCours(id);
  // dans le chemin, l'ordre suffit : pas de « après : … »
  const manque = nivChemin ? [] : q.requis.filter((r) => D.quetes[r] && !estFaite(r));
  const sous = [];
  if (avecGuide) { const gs = guidesDe(id); if (gs.length) sous.push(guideDe(gs[0]).nom); }
  if (avecCat) { const c = catDe(q); if (c) sous.push(c.nom); }
  if (manque.length) sous.push('après : ' + D.quetes[manque[0]].nom + (manque.length > 1 ? ` (+${manque.length - 1})` : ''));
  else if (q.debut[0]) sous.push(q.debut[0].npc + (q.debut[0].pos ? ` [${q.debut[0].pos}]` : ''));
  const rond = h('span', { class: 'rond', title: fait ? 'Marquer comme non faite' : 'Marquer comme faite', onclick: (e) => {
    e.stopPropagation();
    if (fait) setQuete(id, { fait: false, obj: [] });
    else faireAvecPrerequis(id);
    rendre();
  } });
  const aRendre = nivChemin && prog.lances[id] && !fait;
  return h('div', { class: `ligne${fait ? ' faite' : ''}${cours ? ' encours' : ''}${manque.length ? ' bloquee' : ''}`, 'data-q': id, onclick: () => go('#/q/' + id) },
    rond,
    h('div', { class: 'ligne-txt' }, h('div', { class: 'ligne-nom' }, aRendre ? h('span', { class: 'puce butin', text: 'Rendre' }) : null, q.nom, q.repet && !q.butin ? h('span', { class: 'puce', text: 'répétable' }) : null,
      saisonniere(q) ? h('span', { class: 'puce saison', text: 'saisonnière' }) : null,
      q.optionnel ? h('span', { class: 'puce', title: 'Se lance avec un objet qui peut ne pas tomber ; ne compte pas dans les pourcentages', text: 'optionnelle' }) : null,
      (D.progression.horsGuide || []).includes(q.cat) ? h('span', { class: 'puce', text: 'avis de recherche' }) : null, chemin() && chemin().essentielles.has(id) && nivChemin ? h('span', { class: 'puce dofus', text: 'Dofus' }) : null),
      sous.length ? h('div', { class: 'ligne-sous', text: sous.join(' · ') }) : null),
    h('div', { class: 'ligne-droite', text: 'niv ' + (nivChemin || q.niv) }));
}

// ---------- catégorie ----------
function categorie(id) {
  const c = D.categories.find((x) => x.id === +id);
  if (!c) return go('#/');
  const ids = ordre(c), faites = ids.filter(estFaite).length;
  haut([h('div', { class: 'haut-ligne' }, h('div', { class: 'haut-mid' },
    h('div', { class: 'haut-titre', text: c.nom }), h('div', { class: 'haut-compte' }, h('b', { text: faites }), ` / ${ids.length} quêtes`))),
    h('div', { class: 'jauge' }, h('i', { style: `width:${(100 * faites / Math.max(1, ids.length)).toFixed(1)}%` }))]);
  const visibles = prog.masquerFaites ? ids.filter((x) => !estFaite(x)) : ids;
  page(h('div', {},
    h('div', { class: 'filtre' }, interrupteur('Masquer les terminées', !!prog.masquerFaites, () => { prog.masquerFaites = !prog.masquerFaites; sauver(); rendre(); }, prog.masquerFaites ? `${faites} quêtes terminées masquées` : null)),
    visibles.length ? h('div', { class: 'liste' }, visibles.map((x) => ligneQuete(x, false))) : h('div', { class: 'vide', text: 'Toutes les quêtes de cette catégorie sont terminées.' })));
}

// ---------- quête ----------
function quete(id) {
  const q = D.quetes[id];
  if (!q) return go('#/');
  const c = catDe(q), total = nbObj(q);
  const voletQ = (() => { const r = voletDe(id); return r && r.v && r.v.ids.length > 1 ? r : null; })();
  const compte = h('div', { class: 'haut-compte' });
  const jauge = h('i');
  // ‹ › : quête précédente / suivante du guide suivi (ou du premier guide qui la contient)
  const gNav = [prog.guideActif, ...D.progression.guides.map((g) => g.cle)].find((k) => k && guideDe(k) && idsGuide(k).includes(id));
  const lNav = gNav ? idsGuide(gNav) : [], iNav = lNav.indexOf(id);
  const fleche = (sens, cible) => h('button', { class: 'nav-quete', disabled: cible ? null : 'disabled', title: cible ? (sens < 0 ? 'Quête précédente : ' : 'Quête suivante : ') + D.quetes[cible].nom : '',
    onclick: () => { if (!cible) return; prog.guideActif = gNav; go('#/q/' + cible, true); } }, SVG(sens < 0 ? '<path d="M14.5 5.5L8 12l6.5 6.5"/>' : '<path d="M9.5 5.5L16 12l-6.5 6.5"/>'));
  haut([h('div', { class: 'haut-ligne' }, gNav ? fleche(-1, lNav[iNav - 1]) : null,
    h('div', { class: 'haut-mid' }, voletQ ? h('div', { class: 'haut-volet', title: voletQ.v.lieux.join(', ') }, h('b', { text: voletQ.v.detour && voletQ.v.cats.length > 1 ? 'Détours' : voletQ.v.nom }), ` · ${voletQ.v.ids.indexOf(+id) + 1} / ${voletQ.v.ids.length}`) : null,
      h('div', { class: 'haut-titre titre-quete', text: q.nom }), compte),
    gNav ? fleche(1, lNav[iNav + 1]) : null), h('div', { class: 'jauge' }, jauge)]);

  const infos = [];
  if (q.debut.length) infos.push(h('div', {}, h('p', { class: 'libelle', text: 'Début' }),
    h('div', { class: 'infos-val' }, q.debut.map((d, i) => h('div', {}, h('b', { text: d.npc }), d.pos ? [' ', puce(d.pos)] : '', d.lieu ? h('span', { class: 'obj-lieu', text: d.lieu }) : '')))));
  if (q.optionnel) {
    const op = q.optionnel, m = op.monstres || [];
    infos.push(h('div', {}, h('p', { class: 'libelle', text: 'Optionnelle' }), h('div', { class: 'infos-val' },
      op.objet ? h('div', { class: 'cond' }, iconeItem(op.ic, 'ico-mini'), 'Se lance avec ', h('b', { text: op.objet }), m.length ? ', qui peut tomber sur ' : '',
        m.slice(0, 6).map(([nom, , t], i) => [i ? ', ' : '', h('b', { text: nom }), t ? ` (${String(t).replace('.', ',')} %)` : '']), m.length > 6 ? ` et ${m.length - 6} autres` : '')
        : h('div', { class: 'cond', text: 'Se lance avec un objet qui peut ne pas tomber' }),
      h('span', { class: 'obj-lieu', text: 'Elle ne compte pas dans les pourcentages, et Karl ne la propose qu’une fois lancée.' }),
      estFaite(id) ? null : h('button', { class: 'bouton discret', onclick: () => lancer(id, !prog.lances[id]) }, prog.lances[id] ? 'Pas encore lancée' : 'L’objet est tombé : je l’ai lancée'))));
  }
  const req = q.requis.filter((r) => D.quetes[r]);
  if (req.length) infos.push(h('div', {}, h('p', { class: 'libelle', text: 'Prérequis' }), h('div', { class: 'infos-val' }, req.map((r) => lienQ(r)))));
  if (q.conds && q.conds.length) infos.push(h('div', {}, h('p', { class: 'libelle', text: 'Conditions' }), h('div', { class: 'infos-val' }, q.conds.map((c) => {
    if (c.t === 'objet') {
      const gd = D.progression.guides.find((g) => g.item === c.iid);
      const fois = c.via && c.par ? Math.ceil(c.n / c.par) : 0;
      return h('div', { class: 'cond' }, iconeItem(c.ic, 'ico-mini'), 'Avoir ', h('b', { text: `${c.n} × ${c.item}` }),
        c.via ? h('span', { class: 'obj-lieu' }, 'Avec la quête ', lienQ(c.via), fois > 1 ? ` (${c.par} par quête : à faire ${fois} fois)` : '') : null,
        gd ? h('span', { class: 'obj-lieu' }, h('a', { onclick: () => go(lienGuide(gd.cle)), text: 'Guide ' + gd.nom })) : null);
    }
    if (c.t === 'metier') return h('div', { class: 'cond' }, 'Métier ', h('b', { text: c.nom }), ` niveau ${c.niv}`);
    const su = D.progression.succes.find((x) => x.id === c.id);
    return h('div', { class: 'cond' }, 'Succès ', su ? h('a', { onclick: () => go('#/succes/' + c.id), text: c.nom }) : h('b', { text: c.nom }));
  }))));
  // ce qu'il faut réunir : un résumé (recettes et sources sont sous chaque objectif), dès le premier objet
  const prep = aReunirQuete(id, 2, true);
  if (prep.length && !estFaite(id)) infos.push(h('div', {}, h('details', { class: 'a-reunir', open: 'open', onclick: (e) => e.stopPropagation() },
    h('summary', { class: 'libelle', text: `À réunir avant de partir · ${prep.length} objet${prep.length > 1 ? 's' : ''}` }), h('div', { class: 'infos-val recompenses' }, prep))));
  if (q.recompenses && q.recompenses.length) infos.push(h('div', {}, h('p', { class: 'libelle', text: 'Récompenses' }),
    h('div', { class: 'infos-val recompenses' }, q.recompenses.map(([n, nom, ic]) => h('span', { class: 'recompense' }, iconeItem(ic, 'ico-mini'), n > 1 ? `${n} × ${nom}` : nom)))));
  const altDe = chemin() ? (chemin().alt.get(id) || []).filter((x) => D.quetes[x]) : [];
  if (altDe.length) infos.push(h('div', {}, h('p', { class: 'libelle', text: 'Au choix avec' }), h('div', { class: 'infos-val' }, altDe.map((x) => lienQ(x)),
    h('span', { class: 'obj-lieu', text: 'Ces quêtes s’excluent : tu n’en feras qu’une, et chacune a sa propre suite. Karl suit celle que tu fais.' }))));

  // objectifs à plat, numérotés dans l'ordre du jeu ; les actions répétées qui se suivent
  // (fabriquer…, apporter au même PNJ…, vaincre…) forment une seule carte
  const s = etat(id), faits = new Set(s.fait ? [...Array(total).keys()] : s.obj);
  let n = 0;
  const lignes = [];
  const cleGroupe = (o) => o.t === 17 ? 'fab' : (o.t === 2 || o.t === 3) ? 'app:' + o.npc : (o.t === 6 || o.t === 14 || o.t === 16) ? 'vai:' + o.t + ':' + (o.pos || '') : null;
  const fabriquesIci = new Set(q.etapes.flatMap((e) => e.obj.filter((o) => o.t === 17).map((o) => o.iid)));
  const recette = (o) => (o.t !== 17 && fabriquesIci.has(o.iid)) ? null : blocRecette(o.iid, o.n);   // déjà détaillée sur « Fabriquer »
  // où trouver un objet à apporter : récolte, puis butin (meilleurs taux d'abord)
  const ouTrouver = (o) => (fabriquesIci.has(o.iid) || (D.recettes && D.recettes[o.iid])) ? null : blocSources(o.iid);
  const carteDonjon = (o) => {
    const d = o.donjon && D.donjons && D.donjons[o.donjon];
    if (!d) return null;
    const portrait = h('div', { class: 'donjon-boss' }, SVG(ICO.donjon),
      (d.boss || []).filter(([, g]) => g).slice(0, 1).map(([n, g]) => { const i = img(`karl-img://monstre/${g}.png`, 'portrait', n); i.title = n; return i; }));
    return h('div', { class: 'donjon' }, portrait,
      h('div', { class: 'donjon-txt' },
        h('div', { class: 'donjon-nom', text: d.nom }),
        h('div', { class: 'donjon-sous' }, `Donjon niv ${d.niv}`, d.pos ? [' · entrée ', puce(d.pos)] : null),
        d.lieu && d.lieu !== d.nom ? h('span', { class: 'obj-lieu', text: d.lieu }) : null,
        d.cles && d.cles.length ? h('div', { class: 'donjon-cle' }, d.cles.map(([n, c, ic]) => h('span', {}, iconeItem(ic, 'ico-mini'), `${n} × ${c}`))) : null));
  };
  // objectif « vaincre le boss d'un donjon » : l'étape entière devient la carte du donjon
  // un passage dans un donjon déjà montré plus haut dans la quête (« Sortie du … » après le boss) reste une ligne simple
  const objsQ = q.etapes.flatMap((e) => e.obj);
  const dejaMontre = (o) => o.visite && objsQ.slice(0, objsQ.indexOf(o)).some((x) => x.donjon === o.donjon);
  const estBoss = (g) => g.objs.length === 1 && g.objs[0][0].donjon && D.donjons && D.donjons[g.objs[0][0].donjon] && !dejaMontre(g.objs[0][0]);
  const carteBoss = (o) => {
    const d = D.donjons[o.donjon];
    const b = (d.boss || []).find(([n]) => n === o.mob) || (d.boss || [])[0];
    const portrait = h('div', { class: 'boss-portrait' }, SVG(ICO.donjon), b && b[1] ? img(`karl-img://monstre/${b[1]}.png`, 'portrait', o.mob) : null);
    return [h('div', { class: 'boss-tete' }, portrait,
      h('div', { class: 'boss-txt' },
        h('span', { class: 'boss-lbl', text: o.visite ? 'Donjon' : 'Boss' }),
        h('div', { class: 'boss-nom', text: o.visite ? d.nom : (o.n > 1 ? `${o.n} × ` : '') + o.mob }),
        o.t === 14 ? h('div', { class: 'boss-note', text: 'en un seul combat' }) : null,
        o.visite ? null : h('div', { class: 'boss-donjon', text: d.nom }),
        h('div', { class: 'boss-sous', text: `Donjon niv ${d.niv}` }),
        d.pos ? h('div', { class: 'boss-sous' }, 'Entrée ', puce(d.pos)) : null,
        d.lieu && d.lieu !== d.nom ? h('span', { class: 'obj-lieu', text: d.lieu }) : null)),
      d.cles && d.cles.length ? h('div', { class: 'boss-cle' }, d.cles.map(([n, c, ic]) => h('span', {}, iconeItem(ic, 'ico-mini'), `${n} × ${c}`))) : null,
      estFaite(id) ? null : blocAussi(cleCible(o), id), estFaite(id) ? null : rappelOptionnelles(o)];
  };
  const sousLigne = (o) => {
    const it = `${o.n} × ${o.item || o.mob}`;
    return h('div', { class: 'sous-obj' }, iconeItem(o.ic, 'ico-mini'), h('b', { text: it }), o.pos && !o.donjon ? [' ', puce(o.pos)] : null, o.lieu && !o.donjon ? h('span', { class: 'obj-lieu', text: o.lieu }) : null, recette(o), ouTrouver(o), carteDonjon(o));
  };
  const titreGroupe = (o) => o.t === 17 ? ['Fabriquer'] : (o.t === 2 || o.t === 3) ? ['Apporter à ', h('b', { text: o.npc })] : ['Vaincre', o.t === 14 ? ' en un seul combat' : o.t === 16 ? ' sur cette carte' : ''];
  const corps = q.etapes.map((e, ei) => {
    const bloc = [];
    if (q.etapes.length > 1 || (e.nom && e.nom !== q.nom)) bloc.push(h('h2', { class: 'etape-titre' }, q.etapes.length > 1 ? h('small', { text: `Étape ${ei + 1}` }) : null, e.nom));
    if (e.desc) { const r = h('p', { class: 'recit replie', title: 'Cliquer pour tout lire', text: e.desc }); r.onclick = () => r.classList.toggle('replie'); bloc.push(r); }
    // regroupe les objectifs consécutifs de même action
    const groupes = [];
    for (const o of e.obj) {
      const k = cleGroupe(o), der = groupes[groupes.length - 1];
      if (k && der && der.k === k) der.objs.push([o, n++]); else groupes.push({ k, objs: [[o, n++]] });
    }
    bloc.push(h('div', { class: 'objectifs' }, groupes.map((g) => {
      const idx = g.objs.map(([, i]) => i), o = g.objs[0][0];
      const fait = idx.every((i) => faits.has(i));
      const boss = estBoss(g);
      const consigne = boss && o.visite ? (o.sous ? sousEtapes(o, idx[0], fait)
        : /^(sortie|fin|sommet)\b|\bsortie\.?$/i.test(o.txt || '') ? null : h('div', { class: 'obj-lieu', text: o.txt })) : null;
      const contenu = boss ? [carteBoss(o), consigne] : g.objs.length === 1
        ? [iconeItem(o.ic, 'ico-mini'), texteObj(o), o.pos && !o.donjon ? [' ', puce(o.pos)] : null, o.lieu && !o.donjon ? h('span', { class: 'obj-lieu', text: o.lieu }) : null, recette(o), ouTrouver(o), dejaMontre(o) ? null : carteDonjon(o),
           o.prevoir ? h('div', { class: 'sous-liste prevoir' }, h('span', { class: 'sources-lbl', text: 'À prévoir' }),
             o.prevoir.map((p) => h('div', { class: 'sous-obj' }, iconeItem(p.ic, 'ico-mini'), h('b', { text: qteObjet(p) }), blocRecette(p.iid, p.n || 1), ouTrouver(p)))) : null,
           o.sous ? sousEtapes(o, idx[0], fait) : null, !o.donjon && cleCible(o) && !fait ? blocAussi(cleCible(o), id) : null,
           !o.donjon && !fait ? rappelOptionnelles(o) : null]
        : [titreGroupe(o), (o.t === 2 || o.t === 3) && o.pos ? [' ', puce(o.pos)] : null, (o.t === 2 || o.t === 3) && o.lieu ? h('span', { class: 'obj-lieu', text: o.lieu }) : null,
           h('div', { class: 'sous-liste' }, g.objs.map(([x]) => (x.t === 2 || x.t === 3) ? h('div', { class: 'sous-obj' }, iconeItem(x.ic, 'ico-mini'), h('b', { text: `${x.n} × ${x.item}` }), recette(x), ouTrouver(x)) : sousLigne(x)))];
      const el = h('div', { class: 'obj' + (boss ? ' obj-boss' : '') + (fait ? ' faite' : ''), 'data-i': idx[0], 'data-is': idx.join(','), onclick: () => cocher(lignes.indexOf(el)) },
        boss ? null : SVG(iconeObj(o.t)), h('div', { class: 'obj-txt' }, contenu), h('span', { class: 'coche', title: 'Marquer comme fait' }));
      lignes.push(el);
      return el;
    })));
    return bloc;
  });

  const suite = suitesDe(id).filter((x) => D.quetes[x]);
  const proch = prochaine(id);
  // bouton de fin : se remplit avec les objectifs, s'allume quand tout est fait, fête la quête au clic
  const clTitre = h('b'), clSous = h('small');
  const COCHE = '<path class="c-ombre" d="M5 12.5l4.5 4.5L19 7.5"/><path class="c-trait" d="M5 12.5l4.5 4.5L19 7.5"/>';   // coche cernée sur la pièce
  const coche = SVG(COCHE); coche.setAttribute('class', 'cloture-coche');
  const cloture = h('button', { class: 'cloture', onclick: () => terminer() },
    h('span', { class: 'cloture-fond' }), h('span', { class: 'cloture-rond' }, coche),
    h('span', { class: 'cloture-txt' }, clTitre, clSous), h('span', { class: 'cloture-fleche', text: '→' }));
  const suivTxt = proch ? D.quetes[proch].nom : null;
  const dejaFaite = estFaite(id);   // terminée avant d'ouvrir la page : pas de fête

  function majCloture(nf, total) {
    const deja = dejaFaite && nf === total, pret = deja || (total > 0 && nf === total), reste = total - nf;
    cloture.className = 'cloture ' + (deja ? 'deja' : pret ? 'pret' : 'reste');
    cloture.style.setProperty('--p', total ? nf / total : 1);
    clTitre.textContent = deja ? 'Quête terminée' : pret ? 'Valider la quête !' : 'Terminer la quête';
    clSous.textContent = [deja || pret ? null : `${reste} objectif${reste > 1 ? 's' : ''} restant${reste > 1 ? 's' : ''}`,
      suivTxt ? 'Suivante : ' + suivTxt : null].filter(Boolean).join(' · ');
  }
  const fin = h('div', { class: 'fin' },
    cloture,
    estFaite(id) ? h('a', { class: 'recommencer', onclick: () => { setQuete(id, { fait: false, obj: [] }); rendre(); }, text: 'Recommencer cette quête' }) : null,
    suite.length ? h('div', { class: 'infos-val', style: 'font-size:13px' }, h('span', { class: 'libelle', style: 'margin:0 6px 0 0', text: 'Débloque' }), suite.slice(0, 6).map((x) => lienQ(x))) : null,
    h('p', { class: 'credit', text: 'Données du jeu DOFUS © Ankama Games · extraites par dofusdude' }));

  page(h('div', {},
    h('p', { class: 'sur' }, h('span', { text: 'Quête' }), c ? ' · ' + c.nom : '', ' · niv ' + Math.max(q.niv, q.nivMin || 0, chemin() && chemin().niv.get(id) || 0), q.repet ? ' · répétable' : '', saisonniere(q) ? ' · saisonnière' : ''),
    (() => {   // place dans le guide d'où l'on vient (sinon le premier qui la contient)
      if (!chemin()) return null;
      const gs = guidesDe(id);
      const cle = prog.guideActif && gs.includes(prog.guideActif) ? prog.guideActif : gs[0];
      if (!cle) return h('p', { class: 'meta', text: 'Cette quête n’est dans aucun de tes guides.' });
      if (cle === prog.guideActif && prog.derniereQuete !== id) { prog.derniereQuete = id; sauver(); }
      const g = guideDe(cle), l = idsGuide(cle);
      return h('p', { class: 'meta' }, h('a', { title: 'Voir dans le guide', onclick: () => { prog.guideActif = cle; go(lienGuide(cle) + '/' + id); }, text: `${g.nom} · quête ${l.indexOf(id) + 1} / ${l.length}` }),
        (chemin().apres.get(id) || []).length ? h('span', { class: 'ok', text: ' · débloque ' + chemin().apres.get(id).map((j) => j.nom).join(', ') }) : null);
    })(),
    q.attente && !estFaite(id) ? h('div', { class: 'butin-info' + (prog.lances[id] ? ' lancee' : '') },
      h('div', {}, h('b', { text: prog.lances[id] ? 'Quête lancée : à rendre plus tard' : 'Quête à lancer tôt' }),
        h('span', { class: 'obj-lieu', text: `Ses objets tombent sur ${q.attente.monstres} Dopeuls, seulement quand elle est en cours, et chaque Dopeul ne se combat qu’une fois par jour : il faut souvent plusieurs jours. Lance-la tôt, combats les Dopeuls au fil de tes journées, et continue ton aventure en attendant : Karl te la fera rendre un chapitre plus tard, avec sa suite.` })),
      h('button', { class: 'bouton discret', onclick: () => lancer(id, !prog.lances[id]) }, prog.lances[id] ? 'Pas encore lancée' : 'Marquer comme lancée')) :
    q.longue && !estFaite(id) ? h('div', { class: 'butin-info' + (prog.lances[id] ? ' lancee' : '') },
      h('div', {}, h('b', { text: prog.lances[id] ? 'Quête longue lancée' : 'Quête longue' }),
        h('span', { class: 'obj-lieu', text: `Elle se commence au niveau ${q.longue[0]} et ses dernières étapes demandent le niveau ${q.longue[1]} : avance-la au fil de ta progression.` })),
      h('button', { class: 'bouton discret', onclick: () => lancer(id, !prog.lances[id]) }, prog.lances[id] ? 'Pas encore lancée' : 'Marquer comme lancée')) :
    q.butin && !estFaite(id) ? h('div', { class: 'butin-info' + (prog.lances[id] ? ' lancee' : '') },
      h('div', {}, h('b', { text: prog.lances[id] ? 'Quête lancée : à rendre' : q.chasse ? 'Quête de chasse' : 'Quête de butin' }),
        h('span', { class: 'obj-lieu', text: prog.lances[id] ? (q.chasse ? 'Rends-la quand tu as vaincu les monstres.' : 'Rends-la quand tu as ramassé les objets.')
          : q.chasse ? 'Lance-la maintenant : les combats ne comptent qu’une fois la quête lancée.' : 'Lance-la maintenant : tu ramasseras les objets en avançant, puis tu la rendras.' })),
      h('button', { class: 'bouton discret', onclick: () => lancer(id, !prog.lances[id]) }, prog.lances[id] ? 'Pas encore lancée' : 'Marquer comme lancée')) : null,
    infos.length ? h('div', { class: 'infos' }, infos) : null,
    corps, fin));

  function maj(defiler) {
    const nf = lignes.filter((l) => l.classList.contains('faite')).length;
    const cour = lignes.find((l) => !l.classList.contains('faite'));
    lignes.forEach((l) => l.classList.toggle('courante', l === cour));
    const pos = cour ? lignes.indexOf(cour) + 1 : lignes.length;
    compte.replaceChildren(...(lignes.length ? ['Objectif ', h('b', { text: pos }), ` / ${lignes.length}`] : ['Aucun objectif']));
    jauge.style.width = `${lignes.length ? (100 * nf / lignes.length).toFixed(1) : 100}%`;
    majCloture(nf, lignes.length);
    if (defiler && cour) {
      const top = cour.getBoundingClientRect().top - $('defile').getBoundingClientRect().top + $('defile').scrollTop - 14;
      $('defile').scrollTo({ top, behavior: 'smooth' });
    }
  }
  // sous-étapes ajoutées à la main : chacune se coche ; toutes cochées, l'objectif l'est aussi
  function sousEtapes(o, i, objFait) {
    const faites = new Set((prog.sous && prog.sous[id]) || []);
    return h('div', { class: 'sous-etapes' }, o.sous.map((se, k) => {
      const cle = `${i}:${k}`, ok = objFait || faites.has(cle);
      const el = h('div', { class: 'sous-etape' + (ok ? ' faite' : ''), onclick: (e) => {
        e.stopPropagation();
        prog.sous = prog.sous || {}; const l = new Set(prog.sous[id] || []);
        if (l.has(cle)) l.delete(cle); else l.add(cle);
        prog.sous[id] = [...l]; if (!prog.sous[id].length) delete prog.sous[id];
        el.classList.toggle('faite', l.has(cle));
        const ligne = el.closest('.obj'), toutes = o.sous.every((_, j) => l.has(`${i}:${j}`));
        if (toutes && ligne && !ligne.classList.contains('faite')) cocher(lignes.indexOf(ligne));
        else { sauver(); if (l.has(cle)) copierSuivante(el); }
      } }, h('span', { class: 'coche' }), h('span', {}, se.txt, se.pos ? [' ', puce(se.pos)] : null, se.lieu ? h('span', { class: 'obj-lieu', text: se.lieu }) : null));
      return el;
    }));
  }
  function enregistrer() {
    const obj = lignes.filter((l) => l.classList.contains('faite')).flatMap((l) => l.dataset.is.split(',').map(Number));
    setQuete(id, { fait: obj.length === total && total > 0, obj: obj.length === total ? [] : obj });
  }
  function cocher(i) {
    const el = lignes[i];
    if (el.classList.contains('faite')) el.classList.remove('faite');
    else for (let k = 0; k <= i; k++) lignes[k].classList.add('faite'); // les objectifs d'avant sont faits aussi
    enregistrer(); maj(!lignes[i].classList.contains('faite') ? false : true);
    if (lignes[i].classList.contains('faite')) copierSuivante(el);
  }
  // après une étape cochée : la position de l'étape qui la suit est copiée (/travel), si elle en a une.
  // Les étapes, dans l'ordre : les sous-étapes d'un objectif, sinon l'objectif lui-même.
  function copierSuivante(depuis) {
    const etapes = lignes.flatMap((l) => { const ss = [...l.querySelectorAll('.sous-etape')]; return ss.length ? ss : [l]; });
    const faite = (e) => e.classList.contains('faite') || !!(e.closest('.obj') && e.closest('.obj').classList.contains('faite'));
    let i = depuis ? etapes.indexOf(depuis) : -1;
    if (i < 0 && depuis) { const ss = depuis.querySelectorAll('.sous-etape'); i = ss.length ? etapes.indexOf(ss[ss.length - 1]) : -1; }
    const suivante = etapes.slice(i + 1).find((e) => !faite(e)) || etapes.find((e) => !faite(e));
    if (!suivante) return;
    const pos = suivante.classList.contains('sous-etape') ? suivante.querySelector('.pos')
      : suivante.querySelector('.obj-txt > .pos, .boss-tete .pos, .donjon-sous .pos');
    if (pos) pos.click();
  }
  function terminer() {
    if (cloture.classList.contains('fete')) return;
    const deja = dejaFaite;
    faireAvecPrerequis(id);
    const almanaxQ = q.cat === 31;
    if (almanaxQ) { prog.almanax = jourLocal(); sauver(); }   // l'offrande du jour est faite
    const p = prochaine(id);
    const suite = () => go(p ? '#/q/' + p : almanaxQ ? '#/' : (c ? '#/cat/' + c.id : '#/'));
    if (deja || matchMedia('(prefers-reduced-motion: reduce)').matches) return transition(suite);
    lignes.forEach((l) => l.classList.add('faite')); jauge.style.width = '100%';
    cloture.className = 'cloture pret fete'; cloture.style.setProperty('--p', 1);
    const vq = voletDe(id), finVolet = vq && vq.v && !etatVolet(vq.v).reste;
    clTitre.textContent = finVolet ? `${vq.v.detour && vq.v.cats.length > 1 ? 'Détours' : vq.v.nom} : terminé !` : 'Quête terminée !';
    clSous.textContent = p ? (finVolet && vq.r.de.get(p) && vq.r.de.get(p) !== vq.v ? `Cap sur ${vq.r.de.get(p).nom} : ` : 'En route : ') + D.quetes[p].nom : 'Bravo !';
    eclats(cloture);
    setTimeout(() => transition(suite), 900);
  }
  maj(false);
  pageQuete = { id, cocherCourant: () => { const i = lignes.findIndex((l) => !l.classList.contains('faite')); if (i >= 0) { cocher(i); return true; } return false; } };
  const cour = lignes.find((l) => !l.classList.contains('faite'));
  if (cour && lignes.indexOf(cour) > 0) requestAnimationFrame(() => maj(true));
}

// ---------- navigation ----------
function page(el) { pageQuete = null; $('page').replaceChildren(el); }
// ---------- raccourcis depuis le jeu ----------
let pageQuete = null;   // { id, cocherCourant } quand une quête est affichée
function queteVisee() { return pageQuete ? pageQuete.id : (chemin() && reprise() ? reprise().quete : null); }
function prochainTravel(id) {
  const q = D.quetes[id];
  if (!q) return null;
  const s = etat(id), faits = new Set(s.fait ? [] : s.obj);
  const objs = q.etapes.flatMap((e) => e.obj);
  const sf = new Set((prog.sous && prog.sous[id]) || []);
  for (const [i, x] of objs.entries()) {            // dans l'ordre : la prochaine sous-étape non cochée, sinon l'objectif
    if (faits.has(i)) continue;
    if (x.sous) { const k = x.sous.findIndex((z, j) => z.pos && !sf.has(`${i}:${j}`)); if (k >= 0) return x.sous[k].pos; }
    if (x.pos && !x.donjon) return x.pos;
  }
  const o = objs.find((x, i) => !faits.has(i) && x.pos && !x.donjon) || objs.find((x, i) => !faits.has(i) && x.donjon && D.donjons[x.donjon] && D.donjons[x.donjon].pos);
  if (o) return o.pos || D.donjons[o.donjon].pos;
  return q.debut[0] && q.debut[0].pos;
}
K.onRaccourci((cmd) => {
  if (!D) return;
  if (cmd === 'cocher') {
    if (pageQuete) { if (!pageQuete.cocherCourant()) annonce('Tout est déjà coché'); return; }
    const id = queteVisee();
    if (id) { go('#/q/' + id); annonce('Ctrl+Alt+Espace pour cocher'); }
  } else if (cmd === 'travel') {
    const id = queteVisee(), pos = id && prochainTravel(id);
    if (pos) copier(pos); else annonce('Pas de coordonnées à copier');
  }
});
// passage d'une page à l'autre : la page sort à gauche, la suivante arrive de la droite
let entree = false;
function transition(suite) {
  const pg = $('page');
  pg.classList.add('sortie'); entree = true;
  setTimeout(() => { pg.classList.remove('sortie'); suite(); }, 220);
}
// gerbe d'éclats aux couleurs du thème
function eclats(el) {
  const r = el.getBoundingClientRect(), cx = r.left + 34, cy = r.top + r.height / 2;
  for (let i = 0; i < 26; i++) {
    const a = Math.PI * 2 * Math.random(), d = 50 + Math.random() * 110;
    const e = h('i', { class: 'eclat' + (i % 3 === 0 ? ' etoile' : '') });
    e.style.cssText = `left:${cx}px;top:${cy}px;--dx:${Math.cos(a) * d}px;--dy:${Math.sin(a) * d - 30}px;--r:${Math.random() * 360}deg;--c:var(${['--accent', '--hi', '--halo'][i % 3]});animation-delay:${Math.random() * 80}ms`;
    document.body.append(e);
    setTimeout(() => e.remove(), 1100);
  }
}
function go(hash, remplacer) { remplacerPage = !!remplacer; if (location.hash === hash) rendre(); else if (remplacer) location.replace(hash); else location.hash = hash; }
// bouton retour d'app : il remonte le chemin suivi, et rouvrir une page déjà dans le chemin y revient (la suite
// est oubliée). Un guide ouvert sur une quête reste le guide ; les flèches ‹ › entre quêtes remplacent la page.
const clePage = (hsh) => { if (!hsh || hsh === '#' || hsh === '#/') return '#/'; if (hsh === '#/prog') return '#/guide/progression';
  const m = hsh.match(/^#\/guide\/([^/]+)/); return m ? '#/guide/' + m[1] : hsh; };
let pile = [], remplacerPage = false;
function empiler(hsh) {
  const k = clePage(hsh), i = pile.findIndex((x) => clePage(x) === k);
  if (i >= 0) { pile.length = i + 1; pile[i] = hsh; }
  else if (remplacerPage && pile.length > 1) pile[pile.length - 1] = hsh;
  else pile.push(hsh);
  if (clePage(pile[0]) !== '#/') pile.unshift('#/');
  remplacerPage = false;
}
function retour() { if (pile.length > 1) go(pile[pile.length - 2]); }
const defil = new Map(); // position de défilement par page
let courant = null;
function rendre() {
  if (!D) return;
  if (courant) defil.set(courant, $('defile').scrollTop);
  const hsh = location.hash || '#/';
  const m = hsh.match(/^#\/(cat|q)\/(\d+)/);
  const mg = hsh.match(/^#\/guide\/([^/]+)(?:\/(\d+))?$/), ms = hsh.match(/^#\/succes\/(\d+)$/);
  if (hsh === '#/prog') guidePage('progression');
  else if (mg) guidePage(decodeURIComponent(mg[1]), mg[2] ? +mg[2] : null);
  else if (hsh === '#/succes') listeSucces();
  else if (hsh.startsWith('#/preparer/')) prepPage(decodeURIComponent(hsh.slice(11)));
  else if (ms) pageSucces(ms[1]);
  else if (hsh === '#/reglages' || hsh === '#/nouveau') reglages(true);
  else if (hsh === '#/importer') importer(false);
  else if (hsh === '#/importer/nouveau') importer(true);
  else if (m && m[1] === 'cat') categorie(m[2]);
  else if (m && m[1] === 'q') quete(+m[2]);
  else accueil();
  const memo = defil.get(hsh);
  if (courant !== hsh) $('defile').scrollTop = m && m[1] === 'q' ? $('defile').scrollTop : 0;
  if (courant !== hsh && memo != null && !(m && m[1] === 'q')) $('defile').scrollTop = memo;
  if (courant !== hsh && m && m[1] === 'q' && !(etat(+m[2]).obj || []).length) $('defile').scrollTop = 0;
  courant = location.hash || '#/';
  if (entree) { entree = false; const pg = $('page'); pg.classList.remove('entree'); void pg.offsetWidth; pg.classList.add('entree'); }
  empiler(location.hash || '#/');
  K.vue(location.hash || '#/', pile.length > 1);
}
window.addEventListener('hashchange', rendre);

// ---------- démarrage ----------
const THEMES = ['emeraude', 'pourpre', 'turquoise', 'ocre'];
const appliquerTheme = (t) => { document.body.classList.toggle('jour', t === 'jour'); for (const x of THEMES) document.body.classList.toggle('t-' + x, t === x); };
appliquerTheme(K.initial.theme);
K.onTheme(appliquerTheme);
K.onAccueil(() => { requete = ''; go('#/'); });
K.onPerso(() => basculerPerso());
K.onRetour(retour);
// transparence en couches : opacité du fond de la page, réglée par Karl
K.onFond((v) => document.documentElement.style.setProperty('--a-fond', String(v)));
for (const a of store.aventures) if (a.session) { if ((a.session.quetes && a.session.quetes.length) || (a.session.duree || 0) >= 600) a.derniereSession = a.session; delete a.session; }
activer(store.active);
K.donnees().then((d) => {
  D = d;
  for (const q of Object.values(D.quetes)) q.id = +q.id;
  if (K.initial.reprendre && !location.hash) location.replace(K.initial.reprendre);
  rendre();
}).catch((e) => page(h('div', { class: 'chargement', text: 'Impossible de charger le guide : ' + e.message })));
