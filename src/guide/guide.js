// Guide Karl : quêtes construites à partir des données du jeu (© Ankama, via dofusdude).
// Pages : #/ (accueil) · #/cat/<id> · #/q/<id>
'use strict';
const K = window.karl;
const $ = (id) => document.getElementById(id);
let D = null;                 // { categories, quetes, source, version }
// copie modifiable (les objets passés par le pont du preload sont figés)
let prog = JSON.parse(JSON.stringify(K.initial.prog || {})); // { quetes: { id: { fait, obj: [indices] } }, masquerFaites }
prog.quetes = prog.quetes || {};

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
function sauver() { clearTimeout(tSave); tSave = setTimeout(() => K.enregistrer(prog), 250); }
const etat = (id) => prog.quetes[id] || { fait: false, obj: [] };
const nbObj = (q) => q.etapes.reduce((n, e) => n + e.obj.length, 0);
const estFaite = (id) => !!(prog.quetes[id] && prog.quetes[id].fait);
const enCours = (id) => { const s = prog.quetes[id]; return !!(s && !s.fait && s.obj && s.obj.length); };
// Une quête terminée implique ses prérequis : on les coche aussi (toute la chaîne)
function faireAvecPrerequis(id) {
  const pile = [+id], vus = new Set();
  let n = 0;
  while (pile.length) {
    const x = pile.pop();
    if (vus.has(x) || !D.quetes[x]) continue;
    vus.add(x);
    if (!estFaite(x)) { prog.quetes[x] = { fait: true, obj: [] }; n++; }
    pile.push(...D.quetes[x].requis);
  }
  sauver();
  if (n > 1) annonce(n === 2 ? '1 prérequis coché aussi' : `${n - 1} prérequis cochés aussi`);
}
let tAnnonce = null;
function annonce(txt) {
  const t = $('copie-ok'); t.textContent = txt; t.classList.add('vu');
  clearTimeout(tAnnonce); tAnnonce = setTimeout(() => t.classList.remove('vu'), 1600);
}
function setQuete(id, s) {
  if (!s.fait && !(s.obj && s.obj.length)) delete prog.quetes[id]; else prog.quetes[id] = s;
  sauver();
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
  const s = suitesDe(id).filter((x) => !estFaite(x));
  if (s.length) return s[0];
  const c = catDe(D.quetes[id]);
  if (!c) return null;
  const o = ordre(c), i = o.indexOf(+id);
  return o.slice(i + 1).concat(o.slice(0, i)).find((x) => x !== +id && !estFaite(x)) || null;
}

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
function tableau() {
  const out = [];
  const cours = Object.keys(prog.quetes).filter((id) => enCours(id) && D.quetes[id]);
  if (cours.length) {
    out.push(h('p', { class: 'libelle', text: 'En cours' }), h('div', { class: 'liste' }, cours.slice(0, 8).map((id) => ligneQuete(+id, true))));
  }
  out.push(h('p', { class: 'libelle', text: 'Livre de quêtes' }));
  out.push(h('div', { class: 'liste' }, D.categories.map((c) => {
    const ids = c.quetes.filter((id) => D.quetes[id]);
    const faites = ids.filter(estFaite).length;
    return h('div', { class: 'ligne', onclick: () => go('#/cat/' + c.id) },
      h('div', { class: 'ligne-txt' }, h('div', { class: 'ligne-nom', text: c.nom })),
      h('div', { class: 'ligne-droite' }, faites ? h('b', { text: faites }) : '0', ' / ' + ids.length),
      faites ? h('div', { class: 'mini-jauge' }, h('i', { style: `width:${(100 * faites / ids.length).toFixed(1)}%` })) : null);
  })));
  out.push(h('p', { class: 'credit', style: 'margin-top:22px;text-align:center', text: 'Données du jeu DOFUS © Ankama Games · extraites par dofusdude' }));
  return out;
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
    h('div', { class: 'liste' }, tous.map((x) => ligneQuete(x.q.id, true)))];
}
function ligneQuete(id, avecCat) {
  const q = D.quetes[id], fait = estFaite(id), cours = enCours(id);
  const manque = q.requis.filter((r) => D.quetes[r] && !estFaite(r));
  const sous = [];
  if (avecCat) { const c = catDe(q); if (c) sous.push(c.nom); }
  if (manque.length) sous.push('après : ' + D.quetes[manque[0]].nom + (manque.length > 1 ? ` (+${manque.length - 1})` : ''));
  else if (q.debut[0]) sous.push(q.debut[0].npc + (q.debut[0].pos ? ` [${q.debut[0].pos}]` : ''));
  const rond = h('span', { class: 'rond', title: fait ? 'Marquer comme non faite' : 'Marquer comme faite', onclick: (e) => {
    e.stopPropagation();
    if (fait) setQuete(id, { fait: false, obj: [] });
    else faireAvecPrerequis(id);
    rendre();
  } });
  return h('div', { class: `ligne${fait ? ' faite' : ''}${cours ? ' encours' : ''}${manque.length ? ' bloquee' : ''}`, onclick: () => go('#/q/' + id) },
    rond,
    h('div', { class: 'ligne-txt' }, h('div', { class: 'ligne-nom' }, q.nom, q.repet ? h('span', { class: 'puce', text: 'répétable' }) : null),
      sous.length ? h('div', { class: 'ligne-sous', text: sous.join(' · ') }) : null),
    h('div', { class: 'ligne-droite', text: 'niv ' + q.niv }));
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
    h('p', { class: 'sur' }, h('span', { text: 'Livre de quêtes' })),
    h('h1', { class: 'titre', text: c.nom }),
    h('div', { class: 'filtre' }, h('button', { class: 'interrupteur', onclick: () => { prog.masquerFaites = !prog.masquerFaites; sauver(); rendre(); } },
      prog.masquerFaites ? `Afficher les terminées (${faites})` : 'Masquer les terminées')),
    visibles.length ? h('div', { class: 'liste' }, visibles.map((x) => ligneQuete(x, false))) : h('div', { class: 'vide', text: 'Toutes les quêtes de cette catégorie sont terminées.' })));
}

// ---------- quête ----------
function quete(id) {
  const q = D.quetes[id];
  if (!q) return go('#/');
  const c = catDe(q), total = nbObj(q);
  const compte = h('div', { class: 'haut-compte' });
  const jauge = h('i');
  haut([h('div', { class: 'haut-ligne' }, h('div', { class: 'haut-mid' }, h('div', { class: 'haut-titre', text: q.nom }), compte)), h('div', { class: 'jauge' }, jauge)]);

  const infos = [];
  if (q.debut.length) infos.push(h('div', {}, h('p', { class: 'libelle', text: 'Début' }),
    h('div', { class: 'infos-val' }, q.debut.map((d, i) => h('div', {}, h('b', { text: d.npc }), d.pos ? [' ', puce(d.pos)] : '', d.lieu ? h('span', { class: 'obj-lieu', style: 'display:inline;margin-left:6px', text: d.lieu }) : '')))));
  const req = q.requis.filter((r) => D.quetes[r]);
  if (req.length) infos.push(h('div', {}, h('p', { class: 'libelle', text: 'Prérequis' }), h('div', { class: 'infos-val' }, req.map((r) => lienQ(r)))));
  if (q.nivMin > 1) infos.push(h('div', {}, h('p', { class: 'libelle', text: 'Niveau requis' }), h('div', { class: 'infos-val', text: String(q.nivMin) })));

  // objectifs à plat, numérotés dans l'ordre du jeu
  const s = etat(id), faits = new Set(s.fait ? [...Array(total).keys()] : s.obj);
  let n = 0;
  const lignes = [];
  const corps = q.etapes.map((e, ei) => {
    const bloc = [];
    if (q.etapes.length > 1 || (e.nom && e.nom !== q.nom)) bloc.push(h('h2', { class: 'etape-titre' }, q.etapes.length > 1 ? h('small', { text: `Étape ${ei + 1}` }) : null, e.nom));
    if (e.desc) { const r = h('p', { class: 'recit replie', title: 'Cliquer pour tout lire', text: e.desc }); r.onclick = () => r.classList.toggle('replie'); bloc.push(r); }
    bloc.push(h('div', { class: 'objectifs' }, e.obj.map((o) => {
      const i = n++;
      const el = h('div', { class: 'obj' + (faits.has(i) ? ' faite' : ''), 'data-i': i, onclick: () => cocher(i) },
        SVG(iconeObj(o.t)),
        h('div', { class: 'obj-txt' }, texteObj(o), o.pos ? [' ', puce(o.pos)] : null, o.lieu ? h('span', { class: 'obj-lieu', text: o.lieu }) : null),
        h('span', { class: 'coche', title: 'Marquer comme fait' }));
      lignes.push(el);
      return el;
    })));
    return bloc;
  });

  const suite = suitesDe(id).filter((x) => D.quetes[x]);
  const proch = prochaine(id);
  const fin = h('div', { class: 'fin' },
    h('button', { class: 'bouton', onclick: terminer }, h('span', { text: estFaite(id) ? '✓ Déjà terminée' : '✓ Quête terminée' }),
      proch ? h('small', { text: 'Suivante : ' + D.quetes[proch].nom + ' →' }) : null),
    estFaite(id) ? h('button', { class: 'bouton discret', onclick: () => { setQuete(id, { fait: false, obj: [] }); rendre(); } }, 'Recommencer cette quête') : null,
    suite.length ? h('div', { class: 'infos-val', style: 'font-size:13px' }, h('span', { class: 'libelle', style: 'margin:0 6px 0 0', text: 'Débloque' }), suite.slice(0, 6).map((x) => lienQ(x))) : null,
    h('p', { class: 'credit', text: 'Données du jeu DOFUS © Ankama Games · extraites par dofusdude' }));

  page(h('div', {},
    h('p', { class: 'sur' }, h('span', { text: 'Quête' }), c ? ' · ' + c.nom : '', ' · niv ' + q.niv, q.repet ? ' · répétable' : ''),
    h('h1', { class: 'titre', text: q.nom }),
    infos.length ? h('div', { class: 'infos' }, infos) : null,
    corps, fin));

  function maj(defiler) {
    const nf = lignes.filter((l) => l.classList.contains('faite')).length;
    const cour = lignes.find((l) => !l.classList.contains('faite'));
    lignes.forEach((l) => l.classList.toggle('courante', l === cour));
    const pos = cour ? +cour.dataset.i + 1 : total;
    compte.replaceChildren(...(total ? ['Objectif ', h('b', { text: pos }), ` / ${total}`] : ['Aucun objectif']));
    jauge.style.width = `${total ? (100 * nf / total).toFixed(1) : 100}%`;
    if (defiler && cour) {
      const top = cour.getBoundingClientRect().top - $('defile').getBoundingClientRect().top + $('defile').scrollTop - 14;
      $('defile').scrollTo({ top, behavior: 'smooth' });
    }
  }
  function enregistrer() {
    const obj = lignes.filter((l) => l.classList.contains('faite')).map((l) => +l.dataset.i);
    setQuete(id, { fait: obj.length === total && total > 0, obj: obj.length === total ? [] : obj });
  }
  function cocher(i) {
    const el = lignes[i];
    if (el.classList.contains('faite')) el.classList.remove('faite');
    else for (let k = 0; k <= i; k++) lignes[k].classList.add('faite'); // les objectifs d'avant sont faits aussi
    enregistrer(); maj(!lignes[i].classList.contains('faite') ? false : true);
  }
  function terminer() {
    faireAvecPrerequis(id);
    const p = prochaine(id);
    go(p ? '#/q/' + p : (c ? '#/cat/' + c.id : '#/'));
  }
  maj(false);
  const cour = lignes.find((l) => !l.classList.contains('faite'));
  if (cour && lignes.indexOf(cour) > 0) requestAnimationFrame(() => maj(true));
}

// ---------- navigation ----------
function page(el) { $('page').replaceChildren(el); }
function go(hash) { if (location.hash === hash) rendre(); else location.hash = hash; }
const defil = new Map(); // position de défilement par page
let courant = null;
function rendre() {
  if (!D) return;
  if (courant) defil.set(courant, $('defile').scrollTop);
  const hsh = location.hash || '#/';
  const m = hsh.match(/^#\/(cat|q)\/(\d+)/);
  if (m && m[1] === 'cat') categorie(m[2]);
  else if (m && m[1] === 'q') quete(+m[2]);
  else accueil();
  const memo = defil.get(hsh);
  if (courant !== hsh) $('defile').scrollTop = m && m[1] === 'q' ? $('defile').scrollTop : 0;
  if (courant !== hsh && memo != null && !(m && m[1] === 'q')) $('defile').scrollTop = memo;
  if (courant !== hsh && m && m[1] === 'q' && !(etat(+m[2]).obj || []).length) $('defile').scrollTop = 0;
  courant = hsh;
  K.vue(hsh);
}
window.addEventListener('hashchange', rendre);

// ---------- démarrage ----------
const appliquerTheme = (t) => document.body.classList.toggle('jour', t === 'jour');
appliquerTheme(K.initial.theme);
K.onTheme(appliquerTheme);
K.onAccueil(() => { requete = ''; go('#/'); });
K.donnees().then((d) => {
  D = d;
  for (const q of Object.values(D.quetes)) q.id = +q.id;
  if (K.initial.reprendre && !location.hash) location.replace(K.initial.reprendre);
  rendre();
}).catch((e) => page(h('div', { class: 'chargement', text: 'Impossible de charger le guide : ' + e.message })));
