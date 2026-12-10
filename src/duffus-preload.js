// Injecté dans Duffus.fr : intercepte les liens vers Dofus pour les Noobs et affiche
// la quête dans un panneau au style Duffus, par-dessus le guide (qui garde son état).

const { ipcRenderer } = require('electron');

// <renderer>
const QD = (() => {
  const ICONS = {
    dialogue: 'https://duffus.fr/icons/dialogue.png',
    combat: 'https://duffus.fr/icons/epee.png',
    clique: 'https://duffus.fr/icons/clique.png',
    marche: 'https://duffus.fr/icons/deplacement.png',
    zaap: 'https://duffus.fr/icons/zaap.png',
    info: 'https://duffus.fr/icons/info.png',
  };
  const isDpln = (u) => { try { return /(^|\.)dofuspourlesnoobs\.com$/i.test(new URL(u, location.href).hostname); } catch { return false; } };
  const h = (tag, attrs = {}, ...kids) => {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'text') el.textContent = v;
      else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v);
    }
    for (const k of kids.flat()) if (k != null) el.append(k);
    return el;
  };

  // ---------- couleurs DPLN -> lisibles sur fond sombre ----------
  const ctx = document.createElement('canvas').getContext('2d');
  function lighten(color) {
    ctx.fillStyle = '#000'; ctx.fillStyle = color;
    const hex = ctx.fillStyle;
    if (!/^#[0-9a-f]{6}$/i.test(hex)) return null;
    let r = parseInt(hex.slice(1, 3), 16) / 255, g = parseInt(hex.slice(3, 5), 16) / 255, b = parseInt(hex.slice(5, 7), 16) / 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    let hh = 0, s = 0, l = (max + min) / 2;
    if (max !== min) {
      const d = max - min;
      s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
      hh = (max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4) * 60;
    }
    if (s < 0.12) return null; // gris/noir : on laisse la couleur du thème
    return `hsl(${Math.round(hh)} ${Math.round(Math.min(s, 0.72) * 100)}% ${Math.round(Math.max(l, 0.68) * 100)}%)`;
  }

  // ---------- nettoyage (liste blanche) ----------
  const DROP = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'IFRAME', 'FORM', 'INPUT', 'BUTTON', 'SELECT', 'TEXTAREA', 'SVG', 'OBJECT', 'EMBED', 'VIDEO', 'AUDIO', 'CANVAS', 'LINK', 'META']);

  function makeChip(cmd, label, zaap) {
    return h('button', { class: 'qd-pos' + (zaap ? ' qd-pos-zaap' : ''), type: 'button', 'data-copy': cmd, title: 'Copier : ' + cmd },
      zaap ? h('img', { src: ICONS.zaap, alt: '' }) : null,
      h('span', { text: label }),
      h('i', { class: 'qd-pos-ok', text: 'Copié !' }));
  }

  // Coordonnées écrites en texte brut ("[-4,-2]") -> positions copiables
  const COORD = /\[\s*(-?\d{1,3})\s*[,;]\s*(-?\d{1,3})\s*\]/g;
  function textWithChips(txt) {
    COORD.lastIndex = 0;
    if (!COORD.test(txt)) return document.createTextNode(txt);
    COORD.lastIndex = 0;
    const frag = document.createDocumentFragment();
    let last = 0, m;
    while ((m = COORD.exec(txt))) {
      if (m.index > last) frag.append(txt.slice(last, m.index));
      frag.append(makeChip(`/travel ${m[1]},${m[2]}`, `[${m[1]},${m[2]}]`));
      last = m.index + m[0].length;
    }
    if (last < txt.length) frag.append(txt.slice(last));
    return frag;
  }

  function cleanChildren(src, base) {
    const frag = document.createDocumentFragment();
    for (const c of src.childNodes) { const n = cleanNode(c, base); if (n) frag.append(n); }
    return frag;
  }

  function cleanNode(n, base) {
    if (n.nodeType === 3) return textWithChips(n.nodeValue);
    if (n.nodeType !== 1) return null;
    const tag = n.tagName;
    if (DROP.has(tag)) return null;
    const cls = n.classList;
    if (cls.contains('fast-travel-coord')) {
      const t = n.textContent.trim();
      return makeChip(n.getAttribute('data-travel') || '/travel ' + t.replace(/[[\]\s]/g, ''), t);
    }
    if (cls.contains('fast-travel-zaap')) return makeChip(n.getAttribute('data-travel') || '', 'Zaap', true);

    switch (tag) {
      case 'SPAN': case 'FONT': {
        const kids = cleanChildren(n, base);
        const col = n.getAttribute('color') || n.style.color;
        const light = col && lighten(col);
        if (light) { const s = h('span', { class: 'qd-c' }); s.style.color = light; s.append(kids); return s; }
        return kids;
      }
      case 'STRONG': case 'B': return h('strong', {}, cleanChildren(n, base));
      case 'EM': case 'I': return h('em', {}, cleanChildren(n, base));
      case 'U': return h('u', {}, cleanChildren(n, base));
      case 'BR': return h('br');
      case 'UL': case 'OL': case 'LI': case 'P': return h(tag.toLowerCase(), {}, cleanChildren(n, base));
      case 'DIV': return h('div', {}, cleanChildren(n, base));
      case 'H1': case 'H2': case 'H3': case 'H4': case 'H5': case 'H6':
        return h('p', { class: 'qd-souspartie' }, h('strong', {}, cleanChildren(n, base)));
      case 'A': {
        const href = n.getAttribute('href');
        let abs = null; try { abs = new URL(href, base).href; } catch {}
        const img = n.querySelector('img');
        if (img && abs && /\.(jpe?g|png|gif|webp)(\?|$)/i.test(abs)) {
          const i = cleanNode(img, base); if (i && i.tagName === 'IMG') i.dataset.full = abs; return i;
        }
        if (!abs || !/^https?:/.test(abs)) return cleanChildren(n, base);
        return h('a', { href: abs, class: isDpln(abs) ? 'qd-lien-dpln' : 'qd-lien-ext' }, cleanChildren(n, base));
      }
      case 'IMG': {
        let src = n.getAttribute('src') || n.getAttribute('data-src');
        try { src = new URL(src, base).href; } catch { return null; }
        if (!/^https:/.test(src)) return null;
        const w = parseInt(n.getAttribute('width') || '0', 10);
        const inline = (w && w <= 48) || /icon|picto/i.test(src);
        return h('img', { src, alt: n.getAttribute('alt') || '', loading: 'lazy', class: inline ? 'qd-ico-inline' : 'img-lg' });
      }
      default: return cleanChildren(n, base);
    }
  }

  // ---------- découpage du contenu Weebly en blocs ----------
  function collect(el, out) {
    for (const c of el.children) {
      if (DROP.has(c.tagName)) continue;
      if (c.matches('.wcustomhtml, [class*="akcelo"], .wsite-spacer, hr, .wsite-youtube, .wsite-video, .wsite-button, .wsite-social, #disqus_thread, .wsite-form')) continue;
      if (c.matches('.wsite-content-title')) continue;
      if (c.matches('.paragraph, h2, h3, h4, blockquote, ul, ol, p')) { out.push({ t: 'text', el: c }); continue; }
      if (c.matches('.wsite-image') || c.tagName === 'IMG') {
        const img = c.tagName === 'IMG' ? c : c.querySelector('img');
        if (img) out.push({ t: 'img', el: img, link: c.querySelector('a[href]') });
        continue;
      }
      if (c.matches('.imageGallery, .wsite-gallery')) {
        c.querySelectorAll('img').forEach((img) => out.push({ t: 'img', el: img, link: img.closest('a[href]') }));
        continue;
      }
      collect(c, out);
    }
  }

  function splitChunks(frag) {
    // Coupe un paragraphe en étapes aux doubles sauts de ligne
    const chunks = []; let cur = []; let brs = 0;
    const flush = () => { if (cur.some((n) => (n.textContent || '').trim() || n.nodeName === 'IMG' || (n.querySelector && n.querySelector('img')))) chunks.push(cur); cur = []; };
    for (const n of [...frag.childNodes]) {
      if (n.nodeName === 'BR') { brs++; if (brs >= 2) { flush(); brs = 0; continue; } cur.push(n); continue; }
      if (n.nodeType === 3 && !n.nodeValue.trim()) { cur.push(n); continue; }
      if (n.nodeName === 'UL' || n.nodeName === 'OL') { cur.push(n); brs = 0; continue; }
      brs = 0; cur.push(n);
    }
    flush();
    return chunks.map((nodes) => {
      while (nodes.length && (nodes[0].nodeName === 'BR' || (nodes[0].nodeType === 3 && !nodes[0].nodeValue.trim()))) nodes.shift();
      while (nodes.length && (nodes.at(-1).nodeName === 'BR' || (nodes.at(-1).nodeType === 3 && !nodes.at(-1).nodeValue.trim()))) nodes.pop();
      return nodes;
    }).filter((n) => n.length);
  }

  // Un conseil explique (mécanique de combat, mise en garde) ; une étape demande une action.
  const DEBUT_CONSEIL = /^(attention|astuce|conseil|note|remarque|info\b|à noter|a noter|n\.?\s?b\b|important|pour info|sachez|il est |il faut savoir|il n'est|le but|si jamais|en cas|à savoir|bon à savoir|petite astuce|pensez|n'hésitez|vous pouvez|vous pourrez|lors du combat|pendant le combat|durant le combat|pour (ce|le) combat|les? monstres?|ce combat|le combat|chaque|à chaque|sachant|de plus|par ailleurs|ps\b)/i;
  const PAS_IMPERATIF = new Set(['chez', 'assez', 'nez', 'rez', 'lez']);
  function hasImperative(text) {
    const mots = text.toLowerCase().replace(/[’']/g, "'").split(/[^a-zàâçéèêëîïôûùüÿœ'-]+/).filter(Boolean);
    for (let i = 0; i < mots.length; i++) {
      const m = mots[i].replace(/^.*'/, '').replace(/-(?:vous|y|en|lui|leur|le|la|les|moi|nous)$/, '');
      if (m.length > 3 && /ez$/.test(m) && !/iez$/.test(m) && !PAS_IMPERATIF.has(m) && mots[i - 1] !== 'vous' && mots[i - 1] !== 'si' && mots[i - 2] !== 'vous') return true;
    }
    return false;
  }
  function isConseil(text, nodes) {
    const t = text.replace(/^[\s•\-–]+/, '');
    if (/^si /i.test(t)) {
      // "Si vous avez X, parlez à Y" reste une étape
      const apres = t.slice(t.indexOf(',') + 1);
      return t.indexOf(',') < 0 || !hasImperative(apres);
    }
    if (DEBUT_CONSEIL.test(t)) {
      // "Chaque…", "Lors du combat, placez-vous…" : une consigne reste une étape ; seuls les vrais avertissements vont en conseils
      return /^(attention|astuce|conseil|note|remarque|info\b|à noter|a noter|n\.?\s?b\b|important|pour info|bon à savoir|petite astuce|ps\b)/i.test(t) || !hasImperative(t);
    }
    const hasPos = nodes.some((n) => n.nodeType === 1 && (n.matches?.('.qd-pos') || n.querySelector?.('.qd-pos')));
    if (hasPos) return false;
    // liste d'explications sans aucune consigne
    const liste = nodes.some((n) => n.nodeName === 'UL' || n.nodeName === 'OL');
    return liste && !hasImperative(t);
  }

  function classify(text, nodes) {
    const t = text.toLowerCase();
    if (/\b(re)?parle[rz]?\b|\bdiscute[rz]\b|\bdialogue/.test(t)) return 'dialogue';
    if (/\bcombat|\baffronte[rz]|\bvain(cre|quez)|\bbatte[rz]\b|\btue[rz]\b|\bélimine[rz]|\bmonstres?\b.*\b(bat|tue|vain)/.test(t)) return 'combat';
    if (/\bclique[rz]|\binteragi|\brécolte[rz]|\butilise[rz]|\bramasse[rz]|\bouvre[zr]|\bactive[rz]|\bexamine[rz]|\bfouille[rz]|\bdéposez|\binspecte[rz]|\bfabrique[rz]|\bcraft/.test(t)) return 'clique';
    const hasPos = nodes.some((n) => n.nodeType === 1 && (n.matches?.('.qd-pos') || n.querySelector?.('.qd-pos')));
    if (hasPos || /\b(rendez-vous|allez|dirigez|descendez|montez|entrez|sortez|empruntez|retournez|rejoignez|déplacez|traversez|avancez|prenez (le|la|les))\b/.test(t)) return 'marche';
    return null;
  }

  // ---------- condensation des étapes ----------
  // Une étape DPLN mêle consignes et récit. On découpe en phrases et on garde ce qui sert en jeu :
  // une consigne (impératif, "vous devez", "il faut"…), une position, une quantité, un choix de dialogue.
  // Le reste (résumé de la conversation, contexte) est masqué ; le texte complet reste accessible via "…".
  const DIRECTIVE = /^(?:[^,]{0,60},\s*)?(?:(?:puis|ensuite|alors|donc|maintenant|enfin)\s+)?(?:vous devez|vous devrez|il (?:vous )?faut|il faudra|il vous faudra|il va (?:donc )?falloir|il (?:ne )?vous reste (?:donc )?(?:plus )?qu|il suffit d|n['’]oubliez pas|pensez à|la quête se lance|rendez-vous|faites)/i;
  const QTE = /\b\d+\s?x\s/i;
  const CITATION = /«[^»]{2,}»/g;
  // fin de phrase : ponctuation (+ guillemet/parenthèse fermante) suivie d'un espace puis d'un début de phrase
  const FIN = /[.!?…]+[»"”)]?\s+(?=[A-ZÀ-ÖØ-ÞŒ«"(¤])/g;
  // queue narrative à couper : "Parlez à X qui avoue…", "Allez voir Y afin d'en apprendre…"
  const QUEUE = /(?<!\b(?:ce|celui|celle|ceux|celles|ici|là))\s(?:qui\s|afin d['’]en\s|afin d['’]apprendre|afin qu|(?:et\s)?vous (?:annonce|apprend|explique|informe|propose|confie|raconte|montre|recommande)\s)/i;

  function directive(t) { return DIRECTIVE.test(t.replace(/^[\s¤]+/, '')); }

  function condense(box) {
    // 1) texte "à plat" de l'étape, avec une correspondance vers le DOM
    const marks = []; let str = '';
    (function walk(node) {
      for (const c of node.childNodes) {
        if (c.nodeType === 3) { marks.push({ t: 'txt', n: c, s: str.length, l: c.nodeValue.length }); str += c.nodeValue; }
        else if (c.nodeType === 1) {
          if (c.matches('.qd-pos')) { marks.push({ t: 'el', n: c, s: str.length, l: 1 }); str += '¤'; }
          else if (c.nodeName === 'BR') { marks.push({ t: 'el', n: c, s: str.length, l: 1 }); str += '\n'; }
          else if (c.nodeName === 'UL' || c.nodeName === 'OL') { marks.push({ t: 'el', n: c, s: str.length, l: 1 }); str += ''; }
          else if (c.nodeName === 'IMG') { marks.push({ t: 'el', n: c, s: str.length, l: 1 }); str += ' '; }
          else walk(c);
        }
      }
    })(box);
    const point = (i) => {
      for (const m of marks) {
        if (i >= m.s && i < m.s + m.l) return m.t === 'txt' ? [m.n, i - m.s] : ['before', m.n];
      }
      return ['end', box];
    };
    const range = (a, b) => {
      const r = document.createRange();
      const pa = point(a), pb = point(b);
      pa[0] === 'before' ? r.setStartBefore(pa[1]) : pa[0] === 'end' ? r.setStart(box, box.childNodes.length) : r.setStart(pa[0], pa[1]);
      pb[0] === 'before' ? r.setEndBefore(pb[1]) : pb[0] === 'end' ? r.setEnd(box, box.childNodes.length) : r.setEnd(pb[0], pb[1]);
      return r;
    };

    // 2) découpage en segments : phrases, lignes (<br>) et listes
    const cuts = new Set([0, str.length]);
    let m; FIN.lastIndex = 0;
    while ((m = FIN.exec(str))) cuts.add(m.index + m[0].length);
    for (let i = 0; i < str.length; i++) if (str[i] === '\n' || str[i] === '') { cuts.add(i); cuts.add(i + 1); }
    const bornes = [...cuts].sort((x, y) => x - y);
    const segs = [];
    for (let k = 0; k < bornes.length - 1; k++) {
      const a = bornes[k], b = bornes[k + 1], t = str.slice(a, b);
      if (!t.trim() || t === '\n') continue;
      segs.push({ a, b, t });
    }
    if (segs.length === 0) return { changed: false };

    // 3) tri des segments
    let changed = false;
    const out = [];
    segs.forEach((s, idx) => {
      const t = s.t.trim();
      if (t === '') {
        // liste : chaque élément est condensé à son tour
        const f = range(s.a, s.b).cloneContents();
        f.querySelectorAll('li').forEach((li) => {
          if (li.textContent.length < 70 || li.querySelector('li')) return;
          const r = condense(li);
          if (r.changed && r.frag.textContent.trim()) { li.replaceChildren(r.frag); changed = true; }
        });
        out.push(f); return;
      }
      // "Vous obtenez / recevez …" : simple compte rendu de ce qui s'est passé
      const t0 = t.replace(/^[\s¤]+/, '');
      if (/^vous (?:obtenez|recevez|récupérez|apprenez|découvrez|remarquez|vous réveillez)\b/i.test(t0)
        || (/^[\wÀ-ÿ'’-]+(?:\s[\wÀ-ÿ'’-]+)?\s+vous\s+(?:annonce|apprend|explique|informe|raconte|remercie|confie|demande|propose|montre|avoue)\b/i.test(t0) && !/[¤«]/.test(t0))) { changed = true; return; }
      if (/^(?:attention|important|note\s*:|nb\b|n\.b\.)/i.test(t0)) { out.push(range(s.a, s.b).cloneContents()); return; }
      const pos = t.includes('¤'), qte = QTE.test(t), imp = hasImperative(t), dir = directive(t);
      const cites = t.match(CITATION);
      const utile = pos || qte || imp || dir;
      if (!utile && !cites) { changed = true; return; }
      if (!utile && cites) {
        // phrase gardée seulement pour son choix de dialogue -> on ne garde que le choix
        out.push(h('span', { class: 'qd-choix', text: cites.map((c) => c.replace(/\s+/g, ' ').replace(/«\s*/, '« ').replace(/\s*»/, ' »')).join(' · ') }));
        changed = true; return;
      }
      // coupe la queue narrative si elle ne contient rien d'utile
      const q = s.t.search(QUEUE);
      if (q > 8) {
        const queue = s.t.slice(q), tete = s.t.slice(0, q);
        const queueUtile = /[¤«\d]/.test(queue) || hasImperative(queue) || [...range(s.a + q, s.b).cloneContents().querySelectorAll('strong')].some((b) => b.textContent.trim().length > 2);
        const teteUtile = tete.includes('¤') || hasImperative(tete) || directive(tete) || QTE.test(tete);
        if (!queueUtile && teteUtile) {
          let fin = q; while (fin > 0 && /[\s,;:–-]/.test(s.t[fin - 1])) fin--;
          const f = range(s.a, s.a + fin).cloneContents();
          f.append('.');
          out.push(f); changed = true; return;
        }
      }
      out.push(range(s.a, s.b).cloneContents());
    });
    if (!out.length) { out.push(range(segs[0].a, segs[0].b).cloneContents()); }
    const frag = document.createDocumentFragment();
    out.forEach((f, i) => { if (i && frag.lastChild && !/^(UL|OL)$/.test(frag.lastChild.nodeName)) frag.append(' '); frag.append(f); });
    // nettoyage : <br> en tête/queue, espaces doublés
    frag.querySelectorAll?.('br');
    return { changed, frag };
  }

  function makeTexte(nodes) {
    const full = h('div', { class: 'qd-long' }, nodes);
    let res = { changed: false };
    try { res = condense(full); } catch (err) { console.error('[condense]', err); }
    if (!res.changed) return h('div', { class: 'qd-texte' }, [...full.childNodes]);
    full.append(' ', h('button', { class: 'qd-voir', type: 'button', title: 'Réduire' }, 'Réduire'));
    return h('div', { class: 'qd-texte condense' },
      h('div', { class: 'qd-court' }, res.frag, ' ', h('button', { class: 'qd-voir', type: 'button', title: 'Afficher le texte complet de DPLN' }, '…')),
      full);
  }

  // Rubriques de l'intro toujours visibles ; les autres vont dans "Plus d'infos"
  const PREP_PRINCIPAL = /position|prévoir|nécessaire|objets? requis|à apporter/i;

  function convert(html, url) {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const root = doc.querySelector('#wsite-content') || doc.querySelector('#main-wrap') || doc.body;

    // Titre "Alignement 77 : Vol du Temps" -> titre + sur-titre
    const rawTitle = (root.querySelector('.wsite-content-title')?.textContent || doc.title || '').replace(/\s+/g, ' ').trim();
    let title = rawTitle, surtitre = '';
    const m = rawTitle.match(/^(.{2,40}?)\s*:\s*(.+)$/);
    if (m) { surtitre = m[1]; title = m[2]; }

    const blocks = []; collect(root, blocks);

    // Bloc d'intro (Prérequis / Position / Récompenses / À prévoir) + carte
    let prep = null, carte = null, meta = '';
    const introIdx = blocks.findIndex((b, i) => i < 5 && b.t === 'text' && /Prérequis|Position de lancement|Récompenses/i.test(b.el.textContent));
    if (introIdx >= 0) {
      const tmp = h('div', {}, cleanChildren(blocks[introIdx].el, url));
      [...tmp.querySelectorAll('em')].forEach((em) => {
        if (/mis en ligne|mise à jour/i.test(em.textContent)) { meta += (meta ? ' · ' : '') + em.textContent.replace(/\s+/g, ' ').trim(); em.remove(); }
      });
      const sections = []; let cur = null;
      for (const n of [...tmp.childNodes]) {
        const txt = (n.textContent || '').replace(/ /g, ' ').trim();
        if (n.nodeName === 'STRONG' && /:\s*$/.test(txt) && txt.length < 45) {
          cur = { label: txt.replace(/\s*:\s*$/, ''), nodes: [] }; sections.push(cur); continue;
        }
        if (cur) cur.nodes.push(n);
      }
      if (sections.length) {
        prep = sections.map((s) => {
          const val = h('div', { class: 'qd-val' }, s.nodes);
          trim(val);
          return { label: s.label, val, principal: PREP_PRINCIPAL.test(s.label) };
        });
        if (!prep.some((p) => p.principal)) prep.forEach((p) => { p.principal = true; });
        blocks.splice(introIdx, 1);
        const prev = blocks[introIdx - 1];
        if (prev && prev.t === 'img') {
          carte = cleanNode(prev.el, url);
          if (carte && prev.link?.getAttribute('href')) { try { carte.dataset.full = new URL(prev.link.getAttribute('href'), url).href; } catch {} }
          blocks.splice(introIdx - 1, 1);
        }
      }
    }

    // Corps : étapes. Les images sont rattachées à l'étape qu'elles illustrent (en vignettes).
    const content = document.createDocumentFragment();
    let nSteps = 0, lastStep = null, pending = [];
    const attach = (imgs) => {
      if (!imgs.length) return;
      if (lastStep) {
        let v = lastStep.querySelector('.qd-vignettes');
        if (!v) { v = h('div', { class: 'qd-vignettes' }); lastStep.querySelector('.cell-right').append(v); }
        imgs.forEach((i) => { i.className = 'qd-vignette'; v.append(i); });
      } else pending.push(...imgs);
    };
    const imgFrom = (el, link) => {
      const img = cleanNode(el, url);
      if (!img || img.tagName !== 'IMG') return null;
      const full = link?.getAttribute('href');
      if (full && /\.(jpe?g|png|gif|webp)(\?|$)/i.test(full)) { try { img.dataset.full = new URL(full, url).href; } catch {} }
      return img;
    };

    for (const b of blocks) {
      if (b.t === 'img') { const i = imgFrom(b.el, b.link); if (i) attach([i]); continue; }
      const wrapper = h('div', {}, cleanChildren(b.el, url));
      // aplatit les <div> d'enrobage pour que les <br> soient au premier niveau
      wrapper.querySelectorAll(':scope > div').forEach((d) => d.replaceWith(...d.childNodes, h('br'), h('br')));
      for (const nodes of splitChunks(wrapper)) {
        // images isolées dans le texte -> vignettes de l'étape
        const looseImgs = [];
        nodes.forEach((n) => {
          if (n.nodeName === 'IMG' && n.classList.contains('img-lg')) looseImgs.push(n);
          else if (n.querySelectorAll) n.querySelectorAll('img.img-lg').forEach((i) => looseImgs.push(i));
        });
        looseImgs.forEach((i) => i.remove());
        const kept = nodes.filter((n) => !looseImgs.includes(n));
        const text = kept.map((n) => n.textContent || '').join(' ').replace(/\s+/g, ' ').trim();
        if (!text) { attach(looseImgs); continue; }
        if (/^(mis en ligne|dernière mise à jour)/i.test(text)) { meta += (meta ? ' · ' : '') + text; continue; }
        if (text.length < 70 && kept.every((n) => n.nodeName === 'STRONG' || (n.nodeType === 3 && !n.nodeValue.trim()) || n.nodeName === 'BR' || (n.nodeName === 'SPAN' && n.querySelector('strong')))) {
          content.append(h('h3', { class: 'qd-intertitre', text })); attach(looseImgs); continue;
        }
        if (isConseil(text, kept)) {
          let box = content.lastChild;
          if (!box || !box.classList?.contains('qd-conseils')) {
            box = h('details', { class: 'qd-conseils' }, h('summary', {}, h('img', { src: ICONS.info, alt: '' }), h('span', { class: 'qd-conseils-txt', text: 'Conseils' })), h('div', { class: 'qd-conseils-corps' }));
            content.append(box);
          }
          box.querySelector('.qd-conseils-corps').append(h('div', { class: 'qd-conseil' }, kept));
          const n = box.querySelectorAll('.qd-conseil').length;
          box.querySelector('.qd-conseils-txt').textContent = n > 1 ? `Conseils (${n})` : 'Conseils';
          attach(looseImgs); continue;
        }
        const action = hasImperative(text) || /^(la quête se lance|vous (devez|devrez|allez|aurez à|aurez a))\b/i.test(text) || text.split(/(?<=[.!?…])\s+/).some(directive)
          || kept.some((n) => n.nodeType === 1 && (n.matches?.('.qd-pos') || n.querySelector?.('.qd-pos')));
        const kind = action ? (classify(text, kept) || 'marche') : null;
        if (!kind) {
          content.append(h('p', { class: 'qd-recit replie', title: 'Cliquer pour déplier' }, kept));
          attach(looseImgs); continue;
        }
        nSteps++;
        const step = h('div', { class: `qstep ${kind} qd-etape`, 'data-i': String(nSteps - 1) },
          h('div', { class: 'cell-left' }, h('img', { class: 'ico', src: ICONS[kind], alt: '' })),
          h('div', { class: 'cell-right' }, makeTexte(kept)),
          h('span', { class: 'qd-coche', 'aria-hidden': 'true', title: 'Marquer comme faite' }));
        content.append(step);
        lastStep = step;
        if (pending.length) { const p = pending; pending = []; attach(p); }
        attach(looseImgs);
      }
    }
    if (pending.length) content.append(h('div', { class: 'qd-vignettes qd-vignettes-seules' }, pending.map((i) => { i.className = 'qd-vignette'; return i; })));
    return { title, surtitre, prep, carte, meta, content, nSteps };
  }

  function trim(el) {
    const blank = (n) => n && (n.nodeName === 'BR' || (n.nodeType === 3 && !n.nodeValue.trim()));
    while (blank(el.firstChild)) el.firstChild.remove();
    while (blank(el.lastChild)) el.lastChild.remove();
  }

  // ---------- styles (isolés dans un Shadow DOM) ----------
  const CSS = `
:host { all: initial;
  --ink: 255,255,255; --fond: radial-gradient(120% 60% at 50% 0%, #262823 0%, #1b1c19 55%, #151613 100%);
  --barre: rgba(20,21,18,.92); --accent-txt: #b4dc64; --coche-bg: rgba(0,0,0,.25);
  --conseil-txt: rgba(190,215,240,.8); --conseil-txt2: rgba(190,215,240,.6); }
/* Mode jour : ivoire */
:host(.jour) {
  --ink: 40,37,30; --fond: radial-gradient(120% 60% at 50% 0%, #fdfaf2 0%, #f6f1e2 60%, #eee6d1 100%);
  --barre: rgba(247,242,228,.96); --accent-txt: #4f7a12; --coche-bg: rgba(255,255,255,.85);
  --conseil-txt: #2c5c88; --conseil-txt2: rgba(44,92,136,.7); }
:host(.jour) .qd-conseils { background: rgba(60,120,180,.07); border-color: rgba(60,120,180,.18); }
:host(.jour) .qd-etape.courante { background: rgba(140,190,60,.18); box-shadow: 0 0 0 2px #7aa83a, 0 0 18px rgba(120,170,50,.25); }
:host(.jour) .qd-etape.courante::before { background: #7aa83a; color: #fff; }
:host(.jour) .qd-content .qstep .ico { filter: brightness(.55) saturate(1.2); }
.qd-panel { position: fixed; inset: 0; z-index: 2147483000; display: none; flex-direction: column;
  background: var(--fond);
  color: rgb(var(--ink)); font-family: Barlow, 'Segoe UI', sans-serif; font-size: 15px; line-height: 1.5; }
:host(.open) .qd-panel { display: flex; animation: qd-in .16s ease-out; }
@keyframes qd-in { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: none; } }
.qd-panel *, .qd-panel *::before, .qd-panel *::after { box-sizing: border-box; }

/* Barre du haut : retour, titre, progression (toujours visible) */
.qd-top { position: relative; display: flex; align-items: center; gap: 8px; padding: 8px 10px 10px; background: var(--barre); border-bottom: 1px solid rgba(var(--ink),.06); }
.qd-top button { font: inherit; cursor: pointer; border: 0; border-radius: 999px; padding: 5px 12px; font-weight: 700; font-size: 13px; }
.qd-retour { background: rgba(var(--ink),.07); color: rgb(var(--ink)); display: flex; gap: 5px; align-items: center; flex: 0 0 auto; }
.qd-retour:hover { background: rgba(var(--ink),.13); }
.qd-src { background: transparent; color: rgba(var(--ink),.45); flex: 0 0 auto; }
.qd-src:hover { color: var(--accent-txt); }
.qd-top-mid { flex: 1; min-width: 0; text-align: center; line-height: 1.2; }
.qd-top-titre { font-weight: 800; font-size: 14px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.qd-compte { font-size: 11.5px; font-weight: 700; color: rgba(var(--ink),.5); letter-spacing: .5px; }
.qd-compte b { color: var(--accent-txt); }
.qd-barre { position: absolute; left: 0; right: 0; bottom: 0; height: 3px; background: rgba(var(--ink),.06); }
.qd-barre i { display: block; height: 100%; width: 0; background: #b4dc64; transition: width .25s; box-shadow: 0 0 8px #b4dc6488; }

.qd-scroll { flex: 1; overflow-y: auto; scrollbar-width: none; }
.qd-scroll::-webkit-scrollbar { display: none; }
.qd-wrap { max-width: 860px; margin: 0 auto; padding: 16px 14px 50px; }
.qd-sur { margin: 0 0 2px; font-size: 11px; font-weight: 700; letter-spacing: 1.5px; text-transform: uppercase; color: rgba(var(--ink),.42); }
.qd-sur span { color: var(--accent-txt); }
.qd-titre { margin: 0 0 14px; font-size: clamp(22px, 6vw, 32px); line-height: 1.1; font-weight: 800; letter-spacing: -.02em; }
.qd-libelle { margin: 0 0 4px; font-size: 10.5px; font-weight: 700; letter-spacing: 1.5px; text-transform: uppercase; color: rgba(var(--ink),.42); }

/* Infos rapides compactes */
.qd-prep { display: grid; gap: 10px; padding: 14px 16px; border-radius: 16px; background: rgba(var(--ink),.04); margin-bottom: 14px; }
.qd-prep-ligne { display: flex; gap: 12px; align-items: flex-start; }
.qd-prep-ligne > div { flex: 1; min-width: 0; }
.qd-carte-mini { flex: 0 0 auto; width: 74px; height: 56px; object-fit: cover; border-radius: 8px; cursor: zoom-in; }
.qd-val { color: rgba(var(--ink),.9); }
.qd-val ul, .qd-texte ul, .qd-texte ol { margin: 2px 0; padding-left: 18px; }
.qd-val li::marker, .qd-texte li::marker { color: var(--accent-txt); }
.qd-plus summary { cursor: pointer; list-style: none; font-size: 12.5px; font-weight: 700; color: rgba(var(--ink),.55); }
.qd-plus summary::-webkit-details-marker { display: none; }
.qd-plus summary::before { content: '▸ '; color: var(--accent-txt); }
.qd-plus[open] summary::before { content: '▾ '; }
.qd-plus[open] summary { margin-bottom: 8px; }
.qd-plus .qd-prep-bloc + .qd-prep-bloc { margin-top: 10px; }

/* Étapes */
.qd-content { display: flex; flex-direction: column; gap: 8px; }
.qd-content .qstep { position: relative; display: flex; align-items: flex-start; gap: 12px; margin: 0; padding: 12px 40px 12px 14px;
  border-radius: 14px; background: rgba(var(--ink),.045); cursor: pointer; transition: background .15s, opacity .2s; }
.qd-content .qstep:hover { background: rgba(var(--ink),.075); }
.qd-content .qstep .cell-left { flex: 0 0 auto; }
.qd-content .qstep .cell-right { flex: 1; min-width: 0; }
.qd-content .qstep .ico { width: 28px; height: 28px; object-fit: contain; display: block; }
.qd-coche { position: absolute; top: 13px; right: 12px; width: 19px; height: 19px; border-radius: 6px; border: 1px solid rgba(var(--ink),.2); background: var(--coche-bg); }
.qd-etape.faite { opacity: .4; }
.qd-etape.faite .qd-vignettes { display: none; }
.qd-etape.faite .qd-coche { background: #b4dc64; border-color: #b4dc64; }
.qd-etape.faite .qd-coche::after { content: ''; position: absolute; left: 6px; top: 2px; width: 5px; height: 10px; border: solid #1b1c19; border-width: 0 2.5px 2.5px 0; transform: rotate(45deg); }
.qd-etape.courante { background: rgba(180,220,100,.16); box-shadow: 0 0 0 2px #b4dc64, 0 0 22px rgba(180,220,100,.28); margin-top: 8px; }
.qd-etape.courante::before { content: 'EN COURS'; position: absolute; top: -9px; left: 12px; padding: 1px 7px; border-radius: 99px;
  background: #b4dc64; color: #1b1c19; font: 800 9.5px Barlow, sans-serif; letter-spacing: 1px; }
.qd-vignettes { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }
.qd-vignette { height: 54px; width: auto; max-width: 96px; object-fit: cover; border-radius: 8px; cursor: zoom-in; border: 1px solid rgba(var(--ink),.08); transition: transform .12s; }
.qd-vignette:hover { transform: scale(1.05); border-color: rgba(180,220,100,.5); }
.qd-vignettes-seules { padding: 4px 2px; }
.qd-recit { margin: 0 4px; font-size: 13.5px; color: rgba(var(--ink),.55); cursor: pointer; }
.qd-recit.replie { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.qd-intertitre { margin: 10px 4px 0; font-size: 15px; font-weight: 800; color: rgb(var(--ink)); }
.qd-ico-inline { height: 1.4em; width: auto; vertical-align: -0.3em; }
.qd-panel a { color: var(--accent-txt); text-decoration: none; border-bottom: 1px solid rgba(180,220,100,.35); }
.qd-panel a:hover { border-bottom-color: #b4dc64; }

/* Étapes condensées */
.qd-texte.condense .qd-long { display: none; }
.qd-texte.condense.ouvert .qd-long { display: block; }
.qd-texte.condense.ouvert .qd-court { display: none; }
.qd-voir { display: inline-flex; align-items: center; height: 17px; padding: 0 7px; margin-left: 2px; vertical-align: 1px; border: 0; border-radius: 99px; cursor: pointer;
  background: rgba(var(--ink),.08); color: rgba(var(--ink),.6); font: 800 11px Barlow, sans-serif; line-height: 1; }
.qd-voir:hover { background: rgba(180,220,100,.2); color: rgb(var(--ink)); }
.qd-long { color: rgba(var(--ink),.82); }
.qd-choix { display: inline-block; margin: 1px 0; padding: 1px 8px; border-radius: 8px; background: rgba(var(--ink),.07); border-left: 2px solid #b4dc64; font-style: italic; font-weight: 600; }
/* Conseils repliés */
.qd-conseils { margin: 0 2px; border-radius: 12px; background: rgba(120,170,220,.06); border: 1px solid rgba(120,170,220,.12); }
.qd-conseils summary { display: flex; align-items: center; gap: 8px; padding: 7px 12px; cursor: pointer; list-style: none; font-size: 12.5px; font-weight: 700; color: var(--conseil-txt); }
.qd-conseils summary::-webkit-details-marker { display: none; }
.qd-conseils summary img { width: 16px; height: 16px; }
.qd-conseils summary::after { content: '▸'; margin-left: auto; color: var(--conseil-txt2); }
.qd-conseils[open] summary::after { content: '▾'; }
.qd-conseils-corps { padding: 0 14px 10px; font-size: 13.5px; color: rgba(var(--ink),.75); }
.qd-conseil + .qd-conseil { margin-top: 8px; padding-top: 8px; border-top: 1px solid rgba(var(--ink),.06); }
.qd-conseils-corps ul { margin: 2px 0; padding-left: 18px; }

/* Positions copiables */
.qd-pos { position: relative; display: inline-flex; align-items: center; gap: 4px; margin: 0 1px; padding: 0 7px; vertical-align: 1px;
  font: 600 13px Barlow, sans-serif; color: rgba(var(--ink),.88); background: rgba(var(--ink),.08); border: 1px solid rgba(var(--ink),.1);
  border-radius: 7px; cursor: copy; }
.qd-pos:hover { background: rgba(180,220,100,.16); border-color: rgba(180,220,100,.4); color: rgb(var(--ink)); }
.qd-pos img { width: 14px; height: 14px; }
.qd-pos-ok { display: none; position: absolute; left: 50%; bottom: calc(100% + 5px); transform: translateX(-50%); padding: 1px 7px; border-radius: 6px;
  background: #b4dc64; color: #1b1c19; font-style: normal; font-size: 11.5px; font-weight: 800; white-space: nowrap; pointer-events: none; }
.qd-pos.copie .qd-pos-ok { display: block; }

.qd-fin { margin-top: 22px; display: grid; gap: 10px; justify-items: center; text-align: center; }
.qd-terminer, .qd-bouton { font: 800 14px Barlow, sans-serif; cursor: pointer; border: 0; border-radius: 999px; padding: 10px 22px; background: #b4dc64; color: #1b1c19; }
.qd-terminer:hover, .qd-bouton:hover { filter: brightness(1.08); }
.qd-terminer { display: grid; gap: 2px; max-width: 100%; }
.qd-suivante { font-size: 12px; font-weight: 700; opacity: .75; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.qd-credit { margin: 0; font-size: 11.5px; color: rgba(var(--ink),.4); }
.qd-credit .qd-soutenir { white-space: nowrap; }
.qd-chargement, .qd-erreur { padding: 70px 10px; text-align: center; color: rgba(var(--ink),.6); }
.qd-spin { width: 30px; height: 30px; margin: 0 auto 12px; border-radius: 50%; border: 3px solid rgba(var(--ink),.1); border-top-color: #b4dc64; animation: qd-spin .8s linear infinite; }
@keyframes qd-spin { to { transform: rotate(360deg); } }
.qd-erreur-titre { font-size: 18px; font-weight: 800; color: rgb(var(--ink)); }

/* Visionneuse d'images */
.qd-lightbox { position: fixed; inset: 0; z-index: 2147483001; background: rgba(8,8,7,.92); display: flex; align-items: center; justify-content: center; padding: 12px; cursor: zoom-out; }
.qd-lightbox img { max-width: 100%; max-height: 100%; border-radius: 8px; }
.qd-lb-nav { position: absolute; top: 50%; transform: translateY(-50%); width: 38px; height: 54px; border: 0; border-radius: 10px; cursor: pointer;
  background: rgba(var(--ink),.1); color: rgb(var(--ink)); font: 700 22px Barlow, sans-serif; }
.qd-lb-nav:hover { background: rgba(180,220,100,.3); }
.qd-lb-prev { left: 8px; } .qd-lb-next { right: 8px; }
.qd-lb-num { position: absolute; bottom: 10px; left: 50%; transform: translateX(-50%); font: 700 12px Barlow, sans-serif; color: rgba(var(--ink),.6); }

/* Overlay très étroit */
@media (max-width: 300px) {
  .qd-panel { font-size: 13.5px; }
  .qd-top { padding: 6px 6px 8px; gap: 4px; }
  .qd-top button { padding: 4px 8px; font-size: 12px; }
  .qd-retour-txt { display: none; }
  .qd-src { font-size: 0 !important; padding: 4px 6px !important; }
  .qd-src::after { content: '↗'; font-size: 13px; }
  .qd-top-titre { font-size: 12.5px; }
  .qd-compte { font-size: 10.5px; }
  .qd-wrap { padding: 10px 6px 40px; }
  .qd-titre { font-size: 20px; margin-bottom: 10px; }
  .qd-prep { padding: 10px; border-radius: 12px; }
  .qd-carte-mini { width: 56px; height: 44px; }
  .qd-content .qstep { gap: 8px; padding: 9px 28px 9px 9px; border-radius: 11px; }
  .qd-content .qstep .ico { width: 20px; height: 20px; }
  .qd-coche { top: 10px; right: 8px; width: 16px; height: 16px; }
  .qd-etape.faite .qd-coche::after { left: 5px; top: 1px; width: 4px; height: 9px; }
  .qd-vignette { height: 42px; max-width: 74px; }
  .qd-pos { font-size: 12px; padding: 0 5px; }
  .qd-conseils summary { padding: 6px 9px; }
  .qd-conseils-corps { padding: 0 9px 8px; }
}

.qd-lightbox .qd-lb-nav { background: rgba(255,255,255,.12); color: #fff; }
.qd-lightbox .qd-lb-num { color: rgba(255,255,255,.65); }
`;

  // ---------- panneau ----------
  let host = null, shadow = null, panel = null, stack = [], current = null, opts = {}, lb = null;

  function storeKey(u) { return 'qd-etapes:' + u.replace(/^https?:\/\/(www\.)?/, ''); }
  function loadDone(u) { try { return new Set(JSON.parse(localStorage.getItem(storeKey(u)) || '[]')); } catch { return new Set(); } }
  function saveDone(u, set) { try { localStorage.setItem(storeKey(u), JSON.stringify([...set])); } catch {} }

  function ensurePanel() {
    if (panel) return panel;
    panel = h('div', { class: 'qd-panel', role: 'dialog', 'aria-modal': 'true' },
      h('div', { class: 'qd-top' },
        h('button', { class: 'qd-retour', type: 'button', onclick: back }, h('span', { text: '←' }), h('span', { class: 'qd-retour-txt', text: 'Guide' })),
        h('div', { class: 'qd-top-mid' }, h('div', { class: 'qd-top-titre' }), h('div', { class: 'qd-compte' })),
        h('button', { class: 'qd-src', type: 'button', title: 'Ouvrir la page sur Dofus pour les Noobs', onclick: () => current && opts.openExternal(current.url) }, 'DPLN ↗'),
        h('div', { class: 'qd-barre' }, h('i'))),
      h('div', { class: 'qd-scroll' }, h('div', { class: 'qd-wrap' })));
    panel.addEventListener('click', onPanelClick);
    let t = null;
    const sc = panel.querySelector('.qd-scroll');
    sc.addEventListener('scroll', () => {
      clearTimeout(t);
      t = setTimeout(() => current && report(sc.scrollTop), 400);
    }, { passive: true });
    host = h('div', { id: 'qd-host', class: jour ? 'jour' : null });
    shadow = host.attachShadow({ mode: 'open' });
    shadow.append(h('style', { text: CSS }), panel);
    document.body.append(host);
    return panel;
  }

  const report = (scroll = 0) => opts.onState && opts.onState(current ? { url: current.url, scroll } : null);

  function onPanelClick(e) {
    const chip = e.target.closest('.qd-pos');
    if (chip) {
      e.preventDefault(); e.stopPropagation();
      Promise.resolve(opts.copy ? opts.copy(chip.dataset.copy) : navigator.clipboard.writeText(chip.dataset.copy)).then(() => {
        chip.classList.add('copie'); setTimeout(() => chip.classList.remove('copie'), 1200);
      });
      return;
    }
    const img = e.target.closest('.qd-vignette, .qd-carte-mini');
    if (img) {
      e.stopPropagation();
      const group = [...(img.closest('.qd-vignettes')?.querySelectorAll('.qd-vignette') || [img])];
      openLightbox(group, group.indexOf(img));
      return;
    }
    const voir = e.target.closest('.qd-voir');
    if (voir) { e.stopPropagation(); voir.closest('.qd-texte').classList.toggle('ouvert'); return; }
    const recit = e.target.closest('.qd-recit');
    if (recit && !e.target.closest('a')) { recit.classList.toggle('replie'); return; }
    const step = e.target.closest('.qd-etape');
    if (step && !e.target.closest('a')) {
      step.classList.toggle('faite');
      const done = loadDone(current.url);
      const i = +step.dataset.i;
      if (step.classList.contains('faite')) {
        // cocher une étape coche aussi toutes celles d'avant
        panel.querySelectorAll('.qd-etape').forEach((s) => { if (+s.dataset.i <= i) { s.classList.add('faite'); done.add(+s.dataset.i); } });
      } else done.delete(i);
      saveDone(current.url, done); updateCount();
      if (step.classList.contains('faite')) {
        // amène la prochaine étape non faite tout en haut
        const steps = [...panel.querySelectorAll('.qd-etape')];
        const next = steps.slice(steps.indexOf(step) + 1).find((s) => !s.classList.contains('faite')) || steps.find((s) => !s.classList.contains('faite'));
        if (next) scrollToStep(next, true);
      }
    }
  }

  function scrollToStep(step, smooth) {
    const sc = panel.querySelector('.qd-scroll');
    const top = sc.scrollTop + step.getBoundingClientRect().top - sc.getBoundingClientRect().top - 8;
    sc.scrollTo({ top: Math.max(0, top), behavior: smooth ? 'smooth' : 'auto' });
  }

  function openLightbox(imgs, idx) {
    closeLightbox();
    const big = h('img', { alt: '' });
    const num = h('div', { class: 'qd-lb-num' });
    const go = (d) => { idx = (idx + d + imgs.length) % imgs.length; big.src = imgs[idx].dataset.full || imgs[idx].src; num.textContent = imgs.length > 1 ? `${idx + 1} / ${imgs.length}` : ''; };
    lb = h('div', { class: 'qd-lightbox', onclick: closeLightbox }, big, num,
      imgs.length > 1 ? h('button', { class: 'qd-lb-nav qd-lb-prev', type: 'button', onclick: (e) => { e.stopPropagation(); go(-1); } }, '‹') : null,
      imgs.length > 1 ? h('button', { class: 'qd-lb-nav qd-lb-next', type: 'button', onclick: (e) => { e.stopPropagation(); go(1); } }, '›') : null);
    lb.go = go;
    go(0);
    shadow.append(lb);
  }
  function closeLightbox() { if (lb) { lb.remove(); lb = null; } }

  function updateCount() {
    const steps = [...panel.querySelectorAll('.qd-etape')];
    const done = steps.filter((s) => s.classList.contains('faite')).length;
    const pos = steps.findIndex((s) => !s.classList.contains('faite'));
    panel.querySelector('.qd-compte').innerHTML = steps.length ? (pos < 0 ? `<b>TERMINÉ</b> · ${steps.length} / ${steps.length}` : `ÉTAPE <b>${pos + 1}</b> / ${steps.length}`) : '';
    panel.querySelector('.qd-barre i').style.width = (steps.length ? (100 * done) / steps.length : 0) + '%';
    steps.forEach((s) => s.classList.remove('courante'));
    const next = steps.find((s) => !s.classList.contains('faite'));
    if (next) next.classList.add('courante');
  }

  function findRow(url) {
    const norm = (u) => u.replace(/^https?:\/\/(www\.)?/, '').replace(/#.*$/, '');
    for (const a of document.querySelectorAll('.qb-row a[href]')) if (norm(a.href) === norm(url)) return a.closest('.qb-row');
    return null;
  }
  // Prochaine quête non cochée du guide, après la ligne donnée
  function nextQuest(row) {
    const card = row && row.closest('.qb-card');
    if (!card) return null;
    const cards = [...document.querySelectorAll('.qb-card')];
    for (const c of cards.slice(cards.indexOf(card) + 1)) {
      const box = c.querySelector('[role="checkbox"]');
      if (box && box.getAttribute('aria-checked') === 'true') continue;
      const a = c.querySelector('.qb-title a[href]') || c.querySelector('a[href]');
      const name = (c.querySelector('.qb-title')?.textContent || a?.textContent || '').replace(/\s+/g, ' ').trim();
      return { card: c, href: a ? a.href : null, name };
    }
    return null;
  }
  function goNext(n) {
    if (!n) { close(); return; }
    document.querySelectorAll('.qd-derniere').forEach((c) => c.classList.remove('qd-derniere'));
    n.card.classList.add('qd-derniere');
    if (n.href && isDpln(n.href)) { stack = [n.href]; show(n.href); return; }      // quête DPLN : dans le panneau
    close();
    if (n.href && /^https:\/\/(www\.)?duffus\.fr\//.test(n.href)) { location.href = n.href; return; } // page quête Duffus
    n.card.scrollIntoView({ block: 'center', behavior: 'smooth' });                   // pas de guide : on la montre dans la liste
  }

  function rowChecked(row) {
    const box = row && row.querySelector('[role="checkbox"]');
    return box ? box.getAttribute('aria-checked') === 'true' : null;
  }

  async function show(url, restoreScroll = 0) {
    ensurePanel();
    if (!host.isConnected) document.body.append(host); // si le site a remplacé le <body>
    setOpen(true);
    closeLightbox();
    const wrap = panel.querySelector('.qd-wrap');
    panel.querySelector('.qd-retour-txt').textContent = stack.length > 1 ? 'Retour' : 'Guide';
    panel.querySelector('.qd-top-titre').textContent = '';
    panel.querySelector('.qd-compte').textContent = '';
    panel.querySelector('.qd-barre i').style.width = '0';
    wrap.replaceChildren(h('div', { class: 'qd-chargement' }, h('div', { class: 'qd-spin' }), h('p', { text: 'Chargement de la quête…' })));
    panel.querySelector('.qd-scroll').scrollTop = 0;
    current = { url };
    report(restoreScroll);
    try {
      const { html, url: finalUrl } = await opts.fetch(url);
      if (!current || current.url !== url) return; // une autre quête a été ouverte entre-temps
      render(convert(html, finalUrl || url), url);
      requestAnimationFrame(() => {
        if (restoreScroll) { panel.querySelector('.qd-scroll').scrollTop = restoreScroll; return; }
        const cur = panel.querySelector('.qd-etape.courante');
        if (cur && panel.querySelector('.qd-etape.faite')) scrollToStep(cur, false);
      });
    } catch (err) {
      wrap.replaceChildren(h('div', { class: 'qd-erreur' },
        h('p', { class: 'qd-erreur-titre', text: 'Impossible de charger cette quête' }),
        h('p', { text: String(err && err.message || err) }),
        h('button', { class: 'qd-bouton', type: 'button', onclick: () => opts.openExternal(url) }, 'Ouvrir sur Dofus pour les Noobs ↗')));
    }
  }

  function render(q, url) {
    const wrap = panel.querySelector('.qd-wrap');
    panel.querySelector('.qd-top-titre').textContent = q.title;

    let prep = null;
    if (q.prep) {
      const bloc = (s, withMap) => h('div', { class: 'qd-prep-bloc' + (withMap ? ' qd-prep-ligne' : '') },
        h('div', {}, h('h3', { class: 'qd-libelle', text: s.label }), s.val),
        withMap ? withMap : null);
      const princ = q.prep.filter((s) => s.principal), autres = q.prep.filter((s) => !s.principal);
      let mapUsed = false;
      const mini = () => { if (!q.carte || mapUsed) return null; mapUsed = true; q.carte.className = 'qd-carte-mini'; q.carte.title = 'Voir la carte'; return q.carte; };
      prep = h('section', { class: 'qd-prep' },
        princ.map((s) => bloc(s, /position/i.test(s.label) ? mini() : null)),
        autres.length ? h('details', { class: 'qd-plus' }, h('summary', { text: 'Plus d’infos · ' + autres.map((s) => s.label).join(', ') }), autres.map((s) => bloc(s))) : null);
      if (q.carte && !mapUsed) prep.prepend(h('div', { class: 'qd-prep-ligne' }, h('div', {}), mini()));
    }

    const row = findRow(url);
    const checked = rowChecked(row);
    const suivante = nextQuest(row);
    const fin = h('div', { class: 'qd-fin' },
      h('button', {
        class: 'qd-terminer', type: 'button',
        onclick: () => {
          const r = findRow(url);
          const box = r && r.querySelector('[role="checkbox"]');
          if (box && box.getAttribute('aria-checked') !== 'true') box.click();
          goNext(nextQuest(r));
        },
      }, h('span', { text: checked ? '✓ Déjà cochée' : row ? '✓ Quête terminée' : '✓ Terminée' }),
        suivante ? h('small', { class: 'qd-suivante', text: 'Suivante : ' + suivante.name + ' →' }) : null),
      h('p', { class: 'qd-credit' },
        'Guide rédigé par ', h('a', { href: url, class: 'qd-lien-ext-src' }, 'Dofus pour les Noobs'),
        q.meta ? ' · ' + q.meta : '',
        ' · ', h('a', { href: 'https://ko-fi.com/dofuspourlesnoobs', class: 'qd-lien-ext-src qd-soutenir' }, 'Soutenir ☕')));

    wrap.replaceChildren(
      h('p', { class: 'qd-sur' }, h('span', { text: 'Quête' }), q.surtitre ? ' · ' + q.surtitre : ''),
      h('h1', { class: 'qd-titre', text: q.title }),
      prep,
      h('article', { class: 'quest-content qd-content' }, q.content),
      fin);

    const done = loadDone(url);
    wrap.querySelectorAll('.qd-etape').forEach((s) => { if (done.has(+s.dataset.i)) s.classList.add('faite'); });
    updateCount();
  }

  function open(url, o = {}) {
    if (isOpen()) stack.push(url);
    else stack = [url];
    show(url, o.scroll || 0);
  }
  function back() {
    if (lb) { closeLightbox(); return; }
    if (stack.length > 1) { stack.pop(); show(stack.at(-1)); }
    else close();
  }
  function setOpen(on) {
    host.classList.toggle('open', on);
    document.documentElement.classList.toggle('qd-ouvert', on); // bloque le défilement du guide derrière
  }
  function close() {
    if (host) setOpen(false);
    closeLightbox();
    stack = []; current = null;
    report();
  }
  const isOpen = () => !!host && host.classList.contains('open');
  const onKey = (e) => {
    if (!isOpen()) return false;
    if (lb && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) { lb.go(e.key === 'ArrowRight' ? 1 : -1); return true; }
    if (e.key === 'Escape') { back(); return true; }
    return false;
  };

  let jour = false;
  function setJour(on) { jour = !!on; if (host) host.classList.toggle('jour', jour); }
  return { convert, open, close, back, isOpen, isDpln, onKey, setJour, setup: (o) => { opts = { ...opts, ...o }; } };
})();
// </renderer>

// ---------- mode guide compact (masque le site autour du guide) ----------
const COMPACT_CSS = `
html.qd-compact header.nv, html.qd-compact .nvm, html.qd-compact .nvs,
html.qd-compact .gce-perso-place, html.qd-compact .guide-complet-hero, html.qd-compact .gce-overlay-ligne,
html.qd-compact .gce-pub, html.qd-compact .akcelo-wrapper, html.qd-compact [id^="slm_"], html.qd-compact .slm_sticky,
html.qd-compact ins.adsbygoogle, html.qd-compact .gc-chapter-illu, html.qd-compact .qb-left,
html.qd-compact .range-item-tip-icon, html.qd-compact .support-block-btn, html.qd-compact .scroll-to-top-btn,
html.qd-compact .qd-pub-cachee { display: none !important; }
html.qd-compact main.flex-1 { margin-top: 0 !important; }
html.qd-compact .guide-complet-shell { padding-top: 6px !important; }
html.qd-compact .gc-3col { display: flex !important; flex-direction: column; gap: 12px; margin-top: 0 !important; }
html.qd-compact .gce-bandeau-haut { order: 1; padding: 10px 14px !important; row-gap: 8px !important; }
html.qd-compact .gce-col-gauche { order: 2; }
html.qd-compact .gce-col-detail { order: 3; }
html.qd-compact .gc-chapter-item { padding-top: 8px !important; padding-bottom: 8px !important; }
html.qd-compact .gc-quests-head { flex-wrap: wrap !important; row-gap: 8px !important; }
html.qd-compact .gc-quests-title { flex: 1 1 100% !important; width: auto !important; max-width: none !important; font-size: 20px !important; line-height: 1.15 !important; }
html.qd-compact .gc-quests-actions { margin-left: auto; }
html.qd-compact .qb-card { padding: 4px 0 !important; }
html.qd-compact .qb-row { gap: 10px !important; align-items: flex-start !important; padding: 10px 12px !important; }
html.qd-compact .qb-check-side { align-self: flex-start; margin-top: 6px; }
html.qd-compact .qb-right { flex: 1 1 auto !important; min-width: 0 !important; width: auto !important; max-width: none !important; }
html.qd-compact .qb-title h3 { flex: 1 1 auto !important; width: auto !important; }
html.qd-compact .qb-title a { word-break: normal !important; overflow-wrap: anywhere; }
html.qd-compact .qb-chips { gap: 6px !important; }
html.qd-compact .qb-note { font-size: 13px !important; opacity: .8; }
html.qd-compact .range-item-tip-content { width: auto !important; flex: 1; }
html.qd-compact .qb-card.qd-derniere .qb-row { box-shadow: inset 3px 0 0 #b4dc64; }
html.qd-ouvert, html.qd-ouvert body { overflow: hidden !important; }
button.qi-prep-overlay, .gce-overlay-ligne { display: none !important; }
html.qd-dq .quest-content .qstep.qd-dstep { cursor: pointer; transition: opacity .2s, box-shadow .2s, background .2s; scroll-margin-top: 44px; }
html.qd-dq .quest-content .qstep.qd-dstep.qd-faite { opacity: .38; }
html.qd-dq .quest-content .qstep.qd-dstep.qd-courante { background: rgba(180,220,100,.16) !important; box-shadow: 0 0 0 2px #b4dc64, 0 0 22px rgba(180,220,100,.28) !important; }
.qd-dbadge { display: none; position: absolute; top: -9px; left: 12px; z-index: 3; padding: 1px 7px; border-radius: 99px;
  background: #b4dc64; color: #1b1c19; font: 800 9.5px Barlow, sans-serif; letter-spacing: 1px; pointer-events: none; }
.qd-courante > .qd-dbadge { display: block; }
html.qd-dq .quest-content .qstep.qd-dstep { padding-right: 40px !important; }
html.qd-dq .quest-content .qstep.qd-dstep.qd-courante { margin-top: 8px; }
.qd-dcoche { position: absolute; top: 12px; right: 12px; z-index: 2; width: 19px; height: 19px; border-radius: 6px; border: 1px solid rgba(255,255,255,.25); background: rgba(0,0,0,.3); pointer-events: none; }
.qd-faite > .qd-dcoche { background: #b4dc64; border-color: #b4dc64; }
.qd-faite > .qd-dcoche::after { content: ''; position: absolute; left: 6px; top: 2px; width: 5px; height: 10px; border: solid #1b1c19; border-width: 0 2.5px 2.5px 0; transform: rotate(45deg); }
#qd-dprog { position: fixed; top: 0; left: 0; right: 0; z-index: 9999; display: none; align-items: center; justify-content: center; height: 30px;
  background: rgba(20,21,18,.94); border-bottom: 1px solid rgba(255,255,255,.06); font: 700 11.5px Barlow, sans-serif; letter-spacing: .5px; color: rgba(255,255,255,.6); }
#qd-dprog b { color: #b4dc64; margin: 0 3px; }
#qd-dprog i { position: absolute; left: 0; bottom: 0; height: 3px; background: #b4dc64; box-shadow: 0 0 8px #b4dc6488; transition: width .25s; }
html.qd-dq #qd-dprog { display: flex; }
html.qd-dq.qd-compact main.flex-1 { padding-top: 30px !important; }
html.qd-ouvert #qd-dprog { display: none !important; }
/* pages quête Duffus en fenêtre étroite : moins de marges, dialogues lisibles */
html.qd-compact .quest-page-inner { padding-left: 4px !important; padding-right: 4px !important; }
html.qd-compact .quest-bloc-etapes.qi-etapes { padding-left: 4px !important; padding-right: 4px !important; margin-left: 0 !important; }
html.qd-compact .qi-etapes.etapes-v2 .quest-content { padding-left: 40px !important; }
html.qd-dq.qd-compact .quest-content .qstep.qd-dstep { padding-right: 32px !important; }
html.qd-compact .qd-dcoche { right: 8px; }
html.qd-compact .qi-dialogue { grid-template-columns: 44px minmax(0,1fr) !important; gap: 8px !important; }
html.qd-compact .qi-dialogue-pnj { width: 44px !important; min-width: 0 !important; }
html.qd-compact .qi-dialogue-pnj img { width: 44px !important; height: auto !important; }
html.qd-compact .qi-dialogue-texte { min-width: 0 !important; width: auto !important; }
html.qd-compact .qi-dialogue-bulle { margin-left: 0 !important; }
/* Mode jour sur Duffus : on inverse les couleurs du site (les images gardent les leurs) sur un fond ivoire */
html.qd-jour { background: #f6f1e2 !important; }
html.qd-jour .calque-site, html.qd-jour .gc-calque, html.qd-jour .gi-calque, html.qd-jour .qi-calque, html.qd-jour .gce-fond-map,
html.qd-jour canvas.etoiles-filantes, html.qd-jour .voile-arrivee { display: none !important; }
html.qd-jour body::before, html.qd-jour body::after { display: none !important; }
html.qd-jour .gc-quests-col { background: transparent !important; }
html.qd-jour #root { filter: invert(1) hue-rotate(180deg); }
html.qd-jour #root img, html.qd-jour #root video, html.qd-jour #root picture, html.qd-jour #root canvas,
html.qd-jour #root [style*="background-image"], html.qd-jour #root .icone-jeu,
html.qd-jour #root .qd-dcoche, html.qd-jour #root .qd-dbadge { filter: invert(1) hue-rotate(180deg); }
html.qd-jour #qd-dprog { background: rgba(247,242,228,.96); color: rgba(40,37,30,.6); border-bottom-color: rgba(0,0,0,.08); }
html.qd-jour #qd-dprog b { color: #4f7a12; }
html { scrollbar-width: none !important; }
::-webkit-scrollbar { width: 0 !important; height: 0 !important; background: transparent !important; }
html.qd-compact .guide-complet-shell { padding-left: 6px !important; padding-right: 6px !important; }
`;

function inject() {
  if (document.getElementById('qd-style')) return;
  const st = document.createElement('style'); st.id = 'qd-style'; st.textContent = COMPACT_CSS;
  (document.head || document.documentElement).append(st);
}

const initial = ipcRenderer.sendSync('qd-initial') || {};
let jourOn = initial.theme === 'jour';
let compactOn = initial.compact !== false;
function setCompact(on) {
  compactOn = !!on;
  const root = document.documentElement; // peut ne pas exister encore au tout début du chargement
  if (root) { root.classList.toggle('qd-compact', compactOn); root.classList.toggle('qd-jour', jourOn); }
}
function setJour(on) { jourOn = !!on; setCompact(compactOn); QD.setJour(jourOn); }
ipcRenderer.on('theme', (_e, t) => setJour(t === 'jour'));
setCompact(compactOn);
QD.setJour(jourOn);
// applique la classe dès que <html> existe (avant l'affichage, pour éviter un flash du site complet)
if (!document.documentElement) {
  const mo = new MutationObserver(() => { if (document.documentElement) { setCompact(compactOn); inject(); mo.disconnect(); } });
  mo.observe(document, { childList: true });
}
ipcRenderer.on('compact', (_e, on) => setCompact(on));

// Emplacements publicitaires restants (bandeaux fixes en bas d'écran, iframes de pub)
function hideAds() {
  if (!document.documentElement.classList.contains('qd-compact') || !document.body) return;
  for (const el of document.body.querySelectorAll('div, aside, section')) {
    if (el.id === 'qd-host' || el.classList.contains('qd-pub-cachee')) continue;
    const cs = getComputedStyle(el);
    if (cs.position !== 'fixed' && cs.position !== 'sticky') continue;
    const r = el.getBoundingClientRect();
    if (r.height > 40 && r.height < 320 && r.bottom > innerHeight - 12 && (el.querySelector('iframe') || /pub|ad|sticky/i.test(el.className + el.id) || !el.className)) {
      el.classList.add('qd-pub-cachee');
    }
  }
}

QD.setup({
  fetch: (url) => ipcRenderer.invoke('dpln-fetch', url),
  openExternal: (url) => ipcRenderer.send('open-external', url),
  copy: (text) => ipcRenderer.invoke('copy', text),
  onState: (s) => ipcRenderer.send('panel-state', s),
});

// Tout clic sur un lien DPLN (guide Duffus ou panneau) ouvre la quête dans le panneau
const onClick = (e) => {
  if (e.button > 1) return;
  const t = e.composedPath()[0];
  const a = t && t.closest && t.closest('a[href]');
  if (!a) return;
  if (a.classList.contains('qd-lien-ext-src') || a.classList.contains('qd-lien-ext')) {
    e.preventDefault(); e.stopPropagation(); ipcRenderer.send('open-external', a.href); return;
  }
  if (!QD.isDpln(a.href)) return;
  e.preventDefault(); e.stopImmediatePropagation();
  inject();
  // repère la quête dans le guide pour la mettre en évidence au retour
  document.querySelectorAll('.qd-derniere').forEach((c) => c.classList.remove('qd-derniere'));
  a.closest('.qb-card')?.classList.add('qd-derniere');
  QD.open(a.href);
};
window.addEventListener('click', onClick, true);
window.addEventListener('auxclick', onClick, true);
window.addEventListener('keydown', (e) => { if (QD.onKey(e)) { e.preventDefault(); e.stopPropagation(); } }, true);


// ---------- pages quête Duffus : cocher les étapes, surligner et remonter la suivante ----------
const DQ = (() => {
  let slug = null, bar = null;
  const key = () => 'qd-duffus:' + slug;
  const load = () => { try { return new Set(JSON.parse(localStorage.getItem(key()) || '[]')); } catch { return new Set(); } };
  const save = (set) => { try { localStorage.setItem(key(), JSON.stringify([...set])); } catch {} };
  const steps = () => [...document.querySelectorAll('.quest-content .qstep')];

  function ensureBar() {
    if (bar && bar.isConnected) return bar;
    bar = document.createElement('div'); bar.id = 'qd-dprog';
    bar.innerHTML = '<span></span><i></i>';
    document.body.append(bar);
    return bar;
  }
  function refresh() {
    const all = steps().filter((s) => s.classList.contains('qd-dstep'));
    const done = all.filter((s) => s.classList.contains('qd-faite')).length;
    all.forEach((s) => s.classList.remove('qd-courante'));
    const next = all.find((s) => !s.classList.contains('qd-faite'));
    if (next) next.classList.add('qd-courante');
    const b = ensureBar();
    const pos = all.findIndex((s) => !s.classList.contains('qd-faite'));
    b.querySelector('span').innerHTML = all.length ? (pos < 0 ? `<b>TERMINÉ</b> · ${all.length} / ${all.length}` : `ÉTAPE <b>${pos + 1}</b> / ${all.length}`) : '';
    b.querySelector('i').style.width = (all.length ? (100 * done) / all.length : 0) + '%';
  }
  function scrollTo(step, smooth) {
    const top = step.getBoundingClientRect().top + window.scrollY - 44;
    window.scrollTo({ top: Math.max(0, top), behavior: smooth ? 'smooth' : 'auto' });
  }
  // décore les étapes (aussi celles ajoutées après coup par le site)
  function decorate() {
    const m = location.pathname.match(/^\/(?:[a-z]{2}\/)?quete\/([^/?#]+)/);
    const root = document.documentElement;
    if (!m) { if (root.classList.contains('qd-dq')) root.classList.remove('qd-dq'); slug = null; return; }
    const list = steps();
    if (!list.length) return;
    const firstTime = slug !== m[1];
    slug = m[1];
    root.classList.add('qd-dq');
    const done = load();
    let changed = false;
    list.forEach((s, i) => {
      if (s.classList.contains('qd-dstep') && s.dataset.qdi === String(i)) return;
      s.classList.add('qd-dstep'); s.dataset.qdi = String(i);
      if (!s.querySelector(':scope > .qd-dcoche')) {
        const c = document.createElement('span'); c.className = 'qd-dcoche'; s.append(c);
        const b = document.createElement('span'); b.className = 'qd-dbadge'; b.textContent = 'EN COURS'; s.append(b);
      }
      s.classList.toggle('qd-faite', done.has(i));
      changed = true;
    });
    if (changed) refresh();
    // quête déjà entamée : on se place sur l'étape en cours
    if (firstTime && done.size) {
      const cur = document.querySelector('.qd-courante');
      if (cur) setTimeout(() => scrollTo(cur, false), 150);
    }
  }
  function onClick(e) {
    if (!slug) return;
    const t = e.composedPath()[0];
    if (!t || !t.closest) return;
    const step = t.closest('.quest-content .qstep.qd-dstep');
    if (!step) return;
    if (t.closest('a, button, input, select, textarea, [role="button"], [class*="coord"], [data-copy]')) return;
    if (String(window.getSelection && window.getSelection()) .length) return; // sélection de texte : pas de cochage
    step.classList.toggle('qd-faite');
    const done = load(); const i = +step.dataset.qdi;
    if (step.classList.contains('qd-faite')) {
      // cocher une étape coche aussi toutes celles d'avant
      steps().forEach((s) => { if (s.classList.contains('qd-dstep') && +s.dataset.qdi <= i) { s.classList.add('qd-faite'); done.add(+s.dataset.qdi); } });
    } else done.delete(i);
    save(done); refresh();
    if (step.classList.contains('qd-faite')) {
      const all = steps().filter((s) => s.classList.contains('qd-dstep'));
      const next = all.slice(all.indexOf(step) + 1).find((s) => !s.classList.contains('qd-faite')) || all.find((s) => !s.classList.contains('qd-faite'));
      if (next) scrollTo(next, true);
    }
  }
  return { decorate, onClick };
})();
window.addEventListener('click', (e) => DQ.onClick(e));

// Liens DPLN ouverts par script (window.open) : relayés par le processus principal
ipcRenderer.on('dpln-open', (_e, url) => { inject(); QD.open(url); });

document.addEventListener('DOMContentLoaded', () => {
  setCompact(compactOn);
  inject();
  hideAds();
  let pending = null;
  let pendingDq = null;
  new MutationObserver(() => {
    if (!pending) pending = setTimeout(() => { pending = null; hideAds(); }, 800);
    if (!pendingDq) pendingDq = setTimeout(() => { pendingDq = null; DQ.decorate(); }, 120);
  }).observe(document.body, { childList: true, subtree: true });
  DQ.decorate();
  // Reprise : rouvre la dernière quête consultée (une fois le guide affiché, pour retrouver sa ligne)
  if (initial.panel && initial.panel.url) {
    const p = initial.panel;
    const waitGuide = (tries = 0) => {
      if (document.querySelector('.qb-row') || tries > 20) QD.open(p.url, { scroll: p.scroll });
      else setTimeout(() => waitGuide(tries + 1), 250);
    };
    waitGuide();
  }
});
