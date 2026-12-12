// Images de Karl (icônes d'objets et de succès, © Ankama Games, via dofusdude),
// servies par l'adresse karl-img://item/<icône>.png, karl-img://succes/<icône>.png et karl-img://monstre/<gfx>.png.
const { protocol, net } = require('electron');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

// à appeler avant app.whenReady()
function enregistrer() {
  protocol.registerSchemesAsPrivileged([{ scheme: 'karl-img', privileges: { standard: true, secure: true, supportFetchAPI: true } }]);
}
// Téléchargées à la demande puis gardées en cache, sans laisser le cache grossir :
// 100 Mo au plus (les moins récemment utilisées partent d'abord), rien de plus de 30 jours sans usage,
// et tout est vidé quand la version des données du jeu change.
// Les images permanentes (icônes des Dofus, portraits de classe du personnage) ont leur propre dossier :
// le nettoyage par taille et par ancienneté n'y touche jamais, et Karl les télécharge d'avance.
// Elles sont seulement reprises quand la version du jeu change, car les illustrations peuvent changer.
const CACHE_MAX = 100 * 1024 * 1024, CACHE_GARDE = 80 * 1024 * 1024, CACHE_JOURS = 30;
let dossierDonnees = null, fichierVersion = null;
const cacheDir = () => path.join(dossierDonnees(), 'images');
const permanentDir = () => path.join(dossierDonnees(), 'images-permanentes');
let iconesDofus = null;   // icônes (objets) des Dofus, d'après les guides des données de Karl
function lireIconesDofus() {
  if (iconesDofus) return iconesDofus;
  try { iconesDofus = new Set(JSON.parse(fs.readFileSync(fichierVersion, 'utf8')).guides.filter((g) => g.type === 'dofus' && g.icone).map((g) => String(g.icone))); } catch { iconesDofus = new Set(); }
  return iconesDofus;
}
let versionJeu = null;
function lireVersionJeu() {
  if (versionJeu) return versionJeu;
  try { versionJeu = JSON.parse(fs.readFileSync(fichierVersion, 'utf8')).version; } catch { versionJeu = '?'; }
  return versionJeu;
}
function fichiersCache(dir = cacheDir()) {
  const out = [];
  let noms = [];
  try { noms = fs.readdirSync(dir, { withFileTypes: true }); } catch { return out; }
  for (const n of noms) {
    const f = path.join(dir, n.name);
    if (n.isDirectory()) out.push(...fichiersCache(f));
    else if (n.name.endsWith('.png')) { try { const s = fs.statSync(f); out.push({ f, taille: s.size, vu: s.mtimeMs }); } catch {} }
  }
  return out;
}
function nettoyerCache() {
  const dir = cacheDir();
  try {
    fs.mkdirSync(dir, { recursive: true });
    const marque = path.join(dir, 'version.txt');
    const v = lireVersionJeu();
    if ((fs.existsSync(marque) ? fs.readFileSync(marque, 'utf8') : '') !== v) {   // nouvelle version du jeu : tout repart de zéro, images permanentes comprises
      fs.rmSync(dir, { recursive: true, force: true }); fs.rmSync(permanentDir(), { recursive: true, force: true });
      fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(marque, v);
      return;
    }
    const limite = Date.now() - CACHE_JOURS * 86400000;
    let fichiers = fichiersCache().filter((x) => { if (x.vu < limite) { try { fs.unlinkSync(x.f); } catch {} return false; } return true; });
    let total = fichiers.reduce((s, x) => s + x.taille, 0);
    if (total > CACHE_MAX) {
      for (const x of fichiers.sort((a, b) => a.vu - b.vu)) {
        if (total <= CACHE_GARDE) break;
        try { fs.unlinkSync(x.f); total -= x.taille; } catch {}
      }
    }
  } catch {}
}
const toucher = (f) => { const t = new Date(); try { fs.utimesSync(f, t, t); } catch {} };
const enCours = new Map();
async function telecharger(url) {
  const r = await net.fetch(url);
  if (!r.ok) throw new Error(String(r.status));
  return Buffer.from(await r.arrayBuffer());
}
// Packs d'images (archives .tar.gz publiées avec les données du jeu) : icônes de succès, portraits des boss.
// Pour les monstres (128 px), on ne garde que les boss de donjon (liste « bossGfx » des données de Karl).
const PACKS = {
  succes: { archive: 'achievement_images.tar.gz' },
  classe: { archive: 'class_head_images_64.tar.gz', permanent: true },   // Head_<classe><sexe>-64.png
  monstre: { archive: 'monster_images_128.tar.gz', dossier: 'boss128', garder: () => { try { return new Set(JSON.parse(fs.readFileSync(fichierVersion, 'utf8')).bossGfx.map(String)); } catch { return new Set(); } } },
};
async function pack(type, forcer = false) {
  const dir = path.join(PACKS[type].permanent ? permanentDir() : cacheDir(), PACKS[type].dossier || type);
  if (fs.existsSync(path.join(dir, 'ok')) && !forcer) return dir;
  if (enCours.has(type)) return enCours.get(type);
  const p = (async () => {
    const gz = await telecharger(`https://github.com/dofusdude/dofus3-main/releases/download/${lireVersionJeu()}/${PACKS[type].archive}`);
    const tar = zlib.gunzipSync(gz), ids = [], garder = PACKS[type].garder ? PACKS[type].garder() : null;
    fs.mkdirSync(dir, { recursive: true });
    for (let o = 0; o + 512 <= tar.length;) {                 // lecture d'une archive tar
      const nom = tar.toString('utf8', o, o + 100).replace(/\0.*$/s, '');
      if (!nom) break;
      const taille = parseInt(tar.toString('utf8', o + 124, o + 136).replace(/\0.*$/s, '').trim() || '0', 8);
      const m = nom.match(/(\d+)-\d+\.png$/);
      if (m && (!garder || garder.has(m[1]))) { fs.writeFileSync(path.join(dir, m[1] + '.png'), tar.subarray(o + 512, o + 512 + taille)); ids.push(m[1]); }
      o += 512 + Math.ceil(taille / 512) * 512;
    }
    fs.writeFileSync(path.join(dir, 'ok'), JSON.stringify(ids));   // les images que contient le pack
    return dir;
  })().finally(() => enCours.delete(type));
  enCours.set(type, p);
  return p;
}
async function image(type, id) {
  if (!/^\d+$/.test(id)) throw new Error('id');
  if (PACKS[type]) {
    let f = path.join(await pack(type), id + '.png');
    if (!fs.existsSync(f)) {   // effacée par le nettoyage alors que le pack la contient : on le reprend une fois
      let liste = [];
      try { liste = JSON.parse(fs.readFileSync(path.join(path.dirname(f), 'ok'), 'utf8')); } catch {}
      if (liste.includes(id)) f = path.join(await pack(type, true), id + '.png');
    }
    return f;
  }
  if (type !== 'item') throw new Error('type');
  const f = path.join(lireIconesDofus().has(id) ? permanentDir() : cacheDir(), 'item', id + '.png');
  if (fs.existsSync(f)) return f;
  const cle = 'item' + id;
  if (!enCours.has(cle)) enCours.set(cle, (async () => {
    const buf = await telecharger(`https://api.dofusdu.de/dofus3/v1/img/item/${id}-128.png`);
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, buf);
    return f;
  })().finally(() => enCours.delete(cle)));
  return enCours.get(cle);
}
// les images permanentes déjà présentes dans le cache ordinaire (versions précédentes de Karl) y passent
function migrerPermanentes() {
  const ancien = cacheDir(), neuf = permanentDir();
  const deplacer = (de, vers) => { try { if (fs.existsSync(de) && !fs.existsSync(vers)) { fs.mkdirSync(path.dirname(vers), { recursive: true }); fs.renameSync(de, vers); } } catch {} };
  deplacer(path.join(ancien, 'classe'), path.join(neuf, 'classe'));
  for (const id of lireIconesDofus()) deplacer(path.join(ancien, 'item', id + '.png'), path.join(neuf, 'item', id + '.png'));
}
// téléchargées d'avance, une seule fois : ensuite elles sont là même hors ligne
async function prechargerPermanentes() {
  try { await pack('classe'); } catch {}
  for (const id of lireIconesDofus()) { try { await image('item', id); } catch {} }
}
function installer(dossier, fichier) {
  dossierDonnees = dossier; fichierVersion = fichier;
  migrerPermanentes();
  nettoyerCache();
  setTimeout(prechargerPermanentes, 10000);
  setInterval(nettoyerCache, 24 * 3600 * 1000);
  protocol.handle('karl-img', async (req) => {
    try {
      const u = new URL(req.url);                              // karl-img://item/23040.png
      const f = await image(u.hostname, u.pathname.replace(/^\/|\.png$/g, ''));
      if (!fs.existsSync(f)) return new Response(null, { status: 404 });
      toucher(f);
      return new Response(fs.readFileSync(f), { headers: { 'content-type': 'image/png', 'cache-control': 'max-age=86400' } });
    } catch { return new Response(null, { status: 404 }); }
  });
}


module.exports = { enregistrer, installer };
