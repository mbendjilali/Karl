// Export de TA progression Duffus vers Karl — à coller dans la console (F12) sur duffus.fr/guide-complet,
// connecté à ton compte. Le script parcourt les tranches et les chapitres du guide, lit seulement
// les quêtes que tu as cochées (leur nom) et copie la liste dans le presse-papiers. Il ne coche rien.
(async () => {
  const pause = (ms) => new Promise((r) => setTimeout(r, ms));
  const attendre = async (test, max = 4000) => { for (let t = 0; t < max; t += 100) { if (test()) return true; await pause(100); } return false; };
  const nom = (row) => { const a = row.querySelector('.qb-title a') || row.querySelector('.qb-title'); return a ? (a.firstChild && a.firstChild.nodeType === 3 ? a.firstChild.nodeValue : a.textContent).trim() : ''; };
  const faites = new Set(); let lues = 0, chapitres = 0;
  const etat = { range: localStorage.getItem('duffus.guideComplet.selectedRange.v1'), chap: localStorage.getItem('duffus.guideComplet.selectedChapter.v1') };
  const ouvrirTranches = async () => { document.querySelector('.gce-bandeau-niv').click(); await attendre(() => document.querySelector('.gc-tranche-opt')); return [...document.querySelectorAll('.gc-tranche-opt')]; };
  const n = (await ouvrirTranches()).length;
  for (let i = 0; i < n; i++) {
    const opts = document.querySelector('.gc-tranche-opt') ? [...document.querySelectorAll('.gc-tranche-opt')] : await ouvrirTranches();
    opts[i].click();
    await attendre(() => !document.querySelector('.gc-tranche-modal-overlay')); await pause(400);
    const nbChap = document.querySelectorAll('.gc-chapter-item').length;
    for (let c = 0; c < nbChap; c++) {
      const item = document.querySelectorAll('.gc-chapter-item')[c];
      if (!item) break;
      item.click(); chapitres++;
      await attendre(() => item.classList.contains('is-active')); await pause(250);
      const oeil = document.querySelector('.range-category-eye-btn');
      const cache = oeil && /^Afficher/i.test(oeil.title || '');
      if (cache) { oeil.click(); await pause(250); }          // montrer les quêtes terminées le temps de lire
      for (const row of document.querySelectorAll('.gc-quests-list .qb-row')) {
        lues++;
        const box = row.querySelector('[role=checkbox]');
        if (box && box.getAttribute('aria-checked') === 'true') { const x = nom(row); if (x) faites.add(x); }
      }
      if (cache) { oeil.click(); await pause(150); }          // remettre comme avant
    }
    console.log(`Karl : tranche ${i + 1}/${n} lue — ${faites.size} quêtes cochées jusqu'ici`);
  }
  if (etat.range) localStorage.setItem('duffus.guideComplet.selectedRange.v1', etat.range);
  if (etat.chap) localStorage.setItem('duffus.guideComplet.selectedChapter.v1', etat.chap);
  const texte = 'KARL-IMPORT v1 (Duffus)\n' + [...faites].join('\n');
  try { await navigator.clipboard.writeText(texte); } catch { prompt('Copie ce texte (Ctrl+C) :', texte); }
  console.log(`Karl : ${faites.size} quêtes cochées sur ${lues} lues (${chapitres} chapitres). Liste copiée : colle-la dans Karl › Progression › Importer.`);
  return { cochees: faites.size, lues, chapitres };
})();
