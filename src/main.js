// Karl — overlay toujours au premier plan avec son propre guide de quêtes,
// construit à partir des données du jeu (© Ankama, extraites par dofusdude).

const { app, BaseWindow, WebContentsView, ipcMain, globalShortcut, shell, screen, clipboard, session, Tray, Menu, nativeImage } = require('electron');
const { execFile, spawn } = require('child_process');
const path = require('path');
const fs = require('fs');

const APP = 'Karl';
const BAR_H = 34;
const GUIDE = path.join(__dirname, 'guide', 'guide.html');
const DONNEES = path.join(__dirname, 'data', 'quetes-fr.json');
const CHEMIN = path.join(__dirname, 'data', 'progression-fr.json');

// ---------- nom et données ----------
// L'app s'appelait "Duffus Overlay" : on garde son dossier de données (connexion Duffus, étapes cochées, réglages).
app.setName(APP);
if (process.platform === 'win32') app.setAppUserModelId(APP);
{
  const ancien = path.join(app.getPath('appData'), 'Duffus Overlay');
  app.setPath('userData', fs.existsSync(ancien) ? ancien : path.join(app.getPath('appData'), APP));
}

// ---------- réglages persistants ----------
const settingsFile = () => path.join(app.getPath('userData'), 'settings.json');
let settings = { bounds: null, opacity: 1, zoom: 0.9, pinned: true, vue: '', avecDofus: false, theme: 'nuit', replier: true };
function loadSettings() {
  try { settings = { ...settings, ...JSON.parse(fs.readFileSync(settingsFile(), 'utf8')) }; } catch {}
}
let saveTimer = null;
function saveNow() { clearTimeout(saveTimer); try { fs.writeFileSync(settingsFile(), JSON.stringify(settings, null, 2)); } catch {} }
function saveSettings() { clearTimeout(saveTimer); saveTimer = setTimeout(saveNow, 300); }

// ---------- images (icônes d'objets et de succès, © Ankama) : voir images.js ----------
const images = require('./images');
images.enregistrer();

// Pas d'accélération matérielle : un guide n'en a pas besoin, et ça évite tout le processus GPU
app.disableHardwareAcceleration();

// Progression du guide (quêtes et objectifs cochés), dans le dossier de données de Karl
const progFile = () => path.join(app.getPath('userData'), 'progression.json');
let prog = null;
function loadProg() {
  if (prog) return prog;
  try { prog = JSON.parse(fs.readFileSync(progFile(), 'utf8')); } catch { prog = { quetes: {} }; }
  // 1.1 : la progression devient une liste d'aventures ; on garde une copie de l'ancien fichier
  const copie = path.join(app.getPath('userData'), 'progression-avant-1.1.json');
  if (!prog.aventures && fs.existsSync(progFile()) && !fs.existsSync(copie)) try { fs.copyFileSync(progFile(), copie); } catch {}
  return prog;
}
let progTimer = null;
function saveProgNow() { clearTimeout(progTimer); if (prog) try { fs.writeFileSync(progFile(), JSON.stringify(prog)); } catch {} }

let win = null, bar = null, view = null, tray = null;
let quitting = false, clickThrough = false, menuOpen = false;
// ancienne entrée de démarrage (avant KarlVeille) : Karl lancé à l'ouverture de session
const startHidden = process.argv.includes('--avec-dofus');
// Sous Windows, l'attente de Dofus est confiée à KarlVeille.exe (petit programme natif, ~1 Mo) :
// Karl lui-même ne tourne que pendant que Dofus est ouvert.
const WIN = process.platform === 'win32';
const VEILLE = path.join(path.dirname(process.execPath), 'KarlVeille.exe');
const ICON = path.join(__dirname, process.platform === 'win32' ? 'icon.ico' : 'icon.png');
const MENU_H = 520; // hauteur du menu "⋯" (la barre s'agrandit par-dessus la page le temps qu'il est ouvert)

// Barre repliée : une fine poignée de POIGNEE px ; elle se déplie par-dessus la page quand la souris
// arrive en haut de la fenêtre, et se replie quand la souris s'en va (réglage « Replier la barre »).
const POIGNEE = 6;
let barreOuverte = true, tReplier = null;
const repliable = () => settings.replier && !menuOpen && !clickThrough;
function layout() {
  if (!win) return;
  const [w, h] = win.getContentSize();
  const haut = settings.replier ? POIGNEE : BAR_H;              // la page commence sous la poignée
  const hBarre = menuOpen ? Math.min(h, BAR_H + MENU_H) : (barreOuverte || !repliable()) ? BAR_H : POIGNEE;
  bar.setBounds({ x: 0, y: 0, width: w, height: hBarre });
  view.setBounds({ x: 0, y: haut, width: w, height: Math.max(0, h - haut) });
}
function ouvrirBarre(oui) {
  if (barreOuverte === oui) return;
  barreOuverte = oui; layout(); sendState();
}
// la souris est-elle sur le haut de la fenêtre ? (marche aussi quand Dofus a le focus)
setInterval(() => {
  if (!win || !bar || !win.isVisible() || win.isMinimized()) return;
  { const p = screen.getCursorScreenPoint(), b = win.getContentBounds();
    const dans = p.x >= b.x && p.x < b.x + b.width && p.y >= b.y && p.y < b.y + b.height;
    if (dans || menuOpen) dernierSurvol = Date.now();
    const e = Date.now() - dernierSurvol > 2000;
    if (e !== estompe) { estompe = e; appliquerOpacite(); } }
  if (!repliable()) { clearTimeout(tReplier); tReplier = null; ouvrirBarre(true); return; }
  const p = screen.getCursorScreenPoint(), b = win.getContentBounds();
  const zone = barreOuverte ? BAR_H + 4 : POIGNEE + 6;
  const dessus = p.x >= b.x && p.x < b.x + b.width && p.y >= b.y - 2 && p.y < b.y + zone;
  if (dessus) { clearTimeout(tReplier); tReplier = null; ouvrirBarre(true); }
  else if (barreOuverte && !tReplier) tReplier = setTimeout(() => { tReplier = null; ouvrirBarre(false); }, 700);
}, 120);

function sendState() {
  if (!bar || bar.webContents.isDestroyed()) return;
  bar.webContents.send('state', {
    opacity: settings.opacity, zoom: settings.zoom, pinned: settings.pinned, clickThrough,
    avecDofus: settings.avecDofus, theme: settings.theme, replier: settings.replier, repliee: !barreOuverte && repliable(),
    version: app.getVersion(), maj,
    canGoBack: view.webContents.navigationHistory.canGoBack(),
  });
}

// Opacité : la fenêtre entière suit le réglage (cadres et texte) ; le fond de la page est 5 points plus
// transparent. Sans la souris depuis 2 s, le fond seul baisse encore de 10 points (« estompé »).
let estompe = false, dernierSurvol = Date.now();
function appliquerOpacite() {
  if (!win) return;
  // estompé : seul le fond de la page baisse (10 points de plus), en douceur ; cadres et barres ne bougent pas
  const op = settings.opacity, fond = op - 0.05 - (estompe ? 0.10 : 0);
  win.setOpacity(op);
  if (view && !view.webContents.isDestroyed()) view.webContents.send('guide-fond', Math.max(0, Math.min(1, fond / op)));
}
function setOpacity(v) { settings.opacity = Math.min(1, Math.max(0.25, v)); appliquerOpacite(); saveSettings(); sendState(); }
function setZoom(v) { settings.zoom = Math.min(1.5, Math.max(0.5, Math.round(v * 100) / 100)); view && view.webContents.setZoomFactor(settings.zoom); saveSettings(); sendState(); }
function setPinned(p) { settings.pinned = p; win && win.setAlwaysOnTop(p, 'screen-saver'); saveSettings(); sendState(); }
function setClickThrough(on) { clickThrough = on; win && win.setIgnoreMouseEvents(on, { forward: true }); sendState(); }
const FOND = { nuit: '#1b1b1b', jour: '#e8e1d1', emeraude: '#161c0b', pourpre: '#1a100e', turquoise: '#0e1a19', ocre: '#201b0c' };
function setTheme(t) {
  settings.theme = FOND[t] ? t : 'nuit';

  view && view.webContents.send('theme', settings.theme);
  saveSettings(); sendState();
}
// "Nourrir le chat" : la fenêtre tremble (wizz)
function wizz() {
  if (!win) return;
  if (!win.isVisible()) win.show();
  const [x0, y0] = win.getPosition();
  const pas = [[-9, 3], [8, -4], [-7, -5], [9, 4], [-6, 6], [7, -3], [-8, -2], [6, 5], [-4, -4], [5, 3], [-3, 2], [2, -2], [0, 0]];
  let i = 0;
  const t = setInterval(() => {
    if (!win || i >= pas.length) { clearInterval(t); if (win) win.setPosition(x0, y0); return; }
    win.setPosition(x0 + pas[i][0], y0 + pas[i][1]); i++;
  }, 28);
}

// ---------- fenêtre : création et mise en veille ----------
function createWindow(show = true) {
  restorePending = true; // la dernière quête est rouverte à chaque réveil
  const wa = screen.getPrimaryDisplay().workArea;
  const b = settings.bounds || { width: 520, height: 820, x: wa.x + wa.width - 540, y: wa.y + 40 };

  // BaseWindow : pas de page interne inutilisée (une BrowserWindow en crée une, soit un processus de plus)
  win = new BaseWindow({ ...b, minWidth: 220, minHeight: 260, frame: false, transparent: true, backgroundColor: '#00000000', title: APP, icon: ICON, show: false });
  bar = new WebContentsView({ webPreferences: { preload: path.join(__dirname, 'bar-preload.js'), contextIsolation: true, sandbox: true } });
  view = new WebContentsView({ webPreferences: { preload: path.join(__dirname, 'guide-preload.js'), contextIsolation: true, sandbox: true, spellcheck: false } });
  // la barre est ajoutée en dernier : elle passe au-dessus de la page quand son menu est ouvert
  win.contentView.addChildView(view);
  win.contentView.addChildView(bar);
  bar.setBackgroundColor('#00000000');
  layout();

  bar.webContents.loadFile(path.join(__dirname, 'bar.html'));
  view.webContents.loadFile(GUIDE);
  view.setBackgroundColor('#00000000');
  view.webContents.on('did-finish-load', appliquerOpacite);
  appliquerOpacite();
  win.setAlwaysOnTop(settings.pinned, 'screen-saver'); // reste au-dessus de Dofus en fenêtré / plein écran fenêtré
  view.webContents.on('did-finish-load', () => view && view.webContents.setZoomFactor(settings.zoom));
  bar.webContents.once('did-finish-load', () => { if (show && win) win.show(); });

  // avec "Ouvrir avec Dofus", le ✕ met l'overlay en veille au lieu de quitter (il revient au prochain lancement de Dofus)
  win.on('close', (e) => { if (settings.avecDofus && !quitting && !WIN) { e.preventDefault(); setImmediate(dormir); } });
  win.on('closed', () => { win = bar = view = null; menuOpen = false; });
  win.on('blur', () => { if (menuOpen) { menuOpen = false; layout(); bar.webContents.send('menu-close'); } });
  win.on('resize', () => { layout(); remember(); });
  win.on('move', remember);
  function remember() { if (win && !win.isMinimized() && !win.isMaximized()) { settings.bounds = win.getBounds(); saveSettings(); } }

  // ---- navigation : le guide est une page locale ; tout lien externe s'ouvre dans le navigateur ----
  const wc = view.webContents;
  wc.setWindowOpenHandler(({ url }) => { if (/^https:\/\//.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  wc.on('will-navigate', (e, url) => { if (!url.startsWith('file:')) { e.preventDefault(); if (/^https:\/\//.test(url)) shell.openExternal(url); } });
  wc.on('did-navigate-in-page', sendState);
}

// Veille : on ferme vraiment la fenêtre et ses pages (leurs processus Chromium s'arrêtent).
// Il ne reste que le processus principal, qui surveille l'arrivée de Dofus.
function dormir() {
  if (!win) return;
  saveNow(); saveProgNow();
  for (const v of [bar, view]) { try { if (v && !v.webContents.isDestroyed()) v.webContents.close(); } catch {} }
  const w = win;
  win = bar = view = null; menuOpen = false;
  w.destroy();
  session.defaultSession.clearCache().catch(() => {});
}
function reveiller() {
  if (win) { win.show(); win.restore(); win.focus(); return; }
  createWindow(true);
}
const afficherMasquer = () => { if (win && win.isVisible() && !win.isMinimized()) { settings.avecDofus ? dormir() : win.hide(); } else reveiller(); };

// ---------- "Ouvrir avec Dofus" ----------
// Karl démarre avec Windows (en veille) et regarde toutes les 4 s si Dofus tourne : Dofus s'ouvre -> l'overlay
// apparaît ; Dofus se ferme -> veille. Seuls les changements comptent : fermer l'overlay pendant une session
// ne le fait pas revenir avant le prochain lancement de Dofus.
let watcher = null, dofusAvant = null;
function dofusLance(cb) {
  if (process.platform !== 'win32') return cb(process.env.QD_FAKE_DOFUS ? fs.existsSync(process.env.QD_FAKE_DOFUS) : false);
  execFile('tasklist', ['/FI', 'IMAGENAME eq Dofus*', '/FO', 'CSV', '/NH'], { windowsHide: true }, (err, out) => {
    if (err) return cb(null);
    cb(/^"dofus[^"]*\.exe"/im.test(out));
  });
}
function surveille() {
  dofusLance((lance) => {
    if (lance === null) return;
    if (lance && dofusAvant !== true) reveiller();
    else if (!lance && dofusAvant === true) { if (WIN) { quitting = true; app.quit(); } else dormir(); }
    dofusAvant = lance;
  });
}
function setAvecDofus(on) {
  settings.avecDofus = on;
  try {
    // anciennes entrées de démarrage ("Duffus Overlay", puis Karl lui-même)
    app.setLoginItemSettings({ openAtLogin: false, name: 'electron.app.Duffus Overlay' });
    app.setLoginItemSettings({ openAtLogin: false, path: process.execPath, args: ['--avec-dofus'] });
    if (WIN && fs.existsSync(VEILLE)) {
      app.setLoginItemSettings({ openAtLogin: on, path: VEILLE, args: [], name: 'KarlVeille' });
      if (on) spawn(VEILLE, [], { detached: true, stdio: 'ignore', windowsHide: true }).unref(); // ne démarre qu'une fois (verrou)
      else execFile('taskkill', ['/IM', 'KarlVeille.exe', '/F'], { windowsHide: true }, () => {});
    } else {
      app.setLoginItemSettings({ openAtLogin: on, path: process.execPath, args: ['--avec-dofus'] });
    }
  } catch {}
  clearInterval(watcher); watcher = null; dofusAvant = null;
  if (on) { watcher = setInterval(surveille, 4000); surveille(); }
  majTray(); saveSettings(); sendState();
}

// Icône de notification (à côté de l'horloge)
function majTray() {
  if (!tray) return;
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Afficher Karl', click: reveiller },
    { label: 'Ouvrir avec Dofus', type: 'checkbox', checked: settings.avecDofus, click: (i) => setAvecDofus(i.checked) },
    ...(maj.etat === 'pret' ? [{ label: `Redémarrer pour mettre à jour (v${maj.version})`, click: installerMaj }] : []),
    { type: 'separator' },
    { label: settings.avecDofus ? 'Quitter Karl (il reviendra avec Dofus)' : 'Quitter Karl', click: () => { quitting = true; app.quit(); } },
  ]));
  tray.setToolTip(settings.avecDofus ? 'Karl — s’ouvre avec Dofus' : 'Karl');
}
function creeTray() {
  tray = new Tray(nativeImage.createFromPath(ICON));
  tray.on('click', afficherMasquer);
  majTray();
}

// ---------- mises à jour (GitHub Releases de mbendjilali/karl) ----------
// Karl vérifie au démarrage puis toutes les 6 h, télécharge en arrière-plan, puis propose de redémarrer.
// Sans action de ta part, la mise à jour s'installe à la prochaine fermeture de Karl.
let maj = { etat: 'aucune' }; // aucune | recherche | telechargement | pret | erreur | ajour
let updater = null;
function initMisesAJour() {
  if (!app.isPackaged || !WIN) return;
  try { ({ autoUpdater: updater } = require('electron-updater')); } catch { return; }
  updater.autoDownload = true;
  updater.autoInstallOnAppQuit = true;
  updater.on('checking-for-update', () => { if (maj.etat !== 'pret') { maj = { etat: 'recherche' }; sendState(); } });
  updater.on('update-available', (i) => { maj = { etat: 'telechargement', version: i.version, pct: 0 }; sendState(); });
  updater.on('download-progress', (p) => { maj = { ...maj, etat: 'telechargement', pct: Math.round(p.percent || 0) }; sendState(); });
  updater.on('update-downloaded', (i) => { maj = { etat: 'pret', version: i.version }; sendState(); majTray(); });
  updater.on('update-not-available', () => { if (maj.etat !== 'pret') { maj = { etat: 'ajour' }; sendState(); } });
  updater.on('error', () => { if (maj.etat !== 'pret') { maj = { etat: 'erreur' }; sendState(); } });
  const verifier = () => updater.checkForUpdates().catch(() => {});
  setTimeout(verifier, 8000);
  setInterval(verifier, 6 * 3600 * 1000);
}
function installerMaj() {
  if (!updater || maj.etat !== 'pret') return;
  quitting = true;
  updater.quitAndInstall(true, true); // installation silencieuse puis relance de Karl
}

// ---------- IPC ----------
// La vue est rouverte où on l'a laissée, seulement à l'ouverture de la fenêtre
let restorePending = true;
ipcMain.on('guide-initial', (e) => {
  e.returnValue = { theme: settings.theme, prog: loadProg(), reprendre: restorePending && settings.vue ? settings.vue : '' };
  restorePending = false;
});
ipcMain.handle('guide-donnees', async () => {
  const [q, p] = await Promise.all([DONNEES, CHEMIN].map((f) => fs.promises.readFile(f, 'utf8')));
  return { ...JSON.parse(q), progression: JSON.parse(p) };
});
ipcMain.handle('guide-code-import', () => fs.promises.readFile(path.join(__dirname, 'guide', 'import-duffus.js'), 'utf8'));
ipcMain.on('guide-prog', (_e, p) => {
  if (!p || typeof p !== 'object') return;
  prog = p; clearTimeout(progTimer); progTimer = setTimeout(saveProgNow, 400);
});
ipcMain.on('guide-vue', (_e, hash) => { if (typeof hash === 'string' && /^#\/[\w/%.-]*$/.test(hash)) { settings.vue = hash; saveSettings(); } sendState(); });
ipcMain.on('guide-theme', (_e, t) => { if (typeof t === 'string') setTheme(t); });
ipcMain.handle('copy', (_e, text) => { clipboard.writeText(String(text).slice(0, 20000)); return true; });
ipcMain.on('open-external', (_e, url) => { if (/^https:\/\//.test(url)) shell.openExternal(url); });

ipcMain.on('bar', (_e, { cmd, value }) => {
  if (!win) return;
  const wc = view.webContents;
  switch (cmd) {
    case 'back': if (wc.navigationHistory.canGoBack()) wc.navigationHistory.goBack(); break;
    case 'home': wc.send('guide-accueil'); break;
    case 'reload': wc.reload(); break;
    case 'zoom': setZoom(settings.zoom + value); break;
    case 'opacity': setOpacity(value); break;
    case 'pin': setPinned(!settings.pinned); break;
    case 'through': setClickThrough(!clickThrough); break;
    case 'contribuer': shell.openExternal('https://github.com/mbendjilali/karl/issues/new/choose'); break;
    case 'avecdofus': setAvecDofus(!settings.avecDofus); break;
    case 'replier': settings.replier = !settings.replier; saveSettings(); barreOuverte = true; layout(); sendState(); break;
    case 'theme': setTheme(value || (settings.theme === 'jour' ? 'nuit' : 'jour')); break;
    case 'perso': wc.send('guide-perso'); break;
    case 'wizz': wizz(); break;
    case 'maj': if (maj.etat === 'pret') installerMaj(); else if (updater) updater.checkForUpdates().catch(() => {}); break;
    case 'min': win.minimize(); break;
    case 'close': win.close(); break;
    case 'menu': menuOpen = !!value; layout(); break;
    case 'ready': sendState(); break;
  }
});

// ---------- démarrage ----------
if (!app.requestSingleInstanceLock()) app.quit();
app.on('second-instance', reveiller);

app.whenReady().then(() => {
  loadSettings();
  images.installer(() => app.getPath('userData'), CHEMIN);
  // ancienne entrée de démarrage : sous Windows on passe la main à KarlVeille et on quitte
  if (startHidden && settings.avecDofus && WIN && fs.existsSync(VEILLE)) { setAvecDofus(true); quitting = true; app.quit(); return; }
  // sinon (hors Windows) : pas de fenêtre au démarrage de session, Karl attend Dofus en veille
  if (!(startHidden && settings.avecDofus)) createWindow(true);
  creeTray();
  if (settings.avecDofus) setAvecDofus(true);
  initMisesAJour();

  // Raccourcis globaux (fonctionnent même quand Dofus a le focus)
  globalShortcut.register('Control+Alt+D', afficherMasquer);
  globalShortcut.register('Control+Alt+T', () => setClickThrough(!clickThrough));
  globalShortcut.register('Control+Alt+Up', () => setOpacity(settings.opacity + 0.1));
  globalShortcut.register('Control+Alt+Down', () => setOpacity(settings.opacity - 0.1));
  // depuis le jeu : cocher l'objectif en cours, copier le prochain /travel
  const raccourci = (cmd) => { if (view && !view.webContents.isDestroyed()) view.webContents.send('guide-raccourci', cmd); };
  globalShortcut.register('Control+Alt+Space', () => raccourci('cocher'));
  globalShortcut.register('Control+Alt+C', () => raccourci('travel'));
});

// Diagnostic mémoire : QD_METRICS=<ms> affiche la mémoire par processus puis quitte
if (process.env.QD_METRICS) {
  app.whenReady().then(() => setTimeout(() => {
    let total = 0;
    for (const p of app.getAppMetrics()) { total += p.memory.workingSetSize; console.log('PROC', p.type.padEnd(12), Math.round(p.memory.workingSetSize / 1024), 'Mo'); }
    console.log('TOTAL', Math.round(total / 1024), 'Mo');
    quitting = true; app.quit();
  }, +process.env.QD_METRICS || 8000));
}

app.on('before-quit', () => { quitting = true; saveNow(); saveProgNow(); });
app.on('will-quit', () => { globalShortcut.unregisterAll(); saveNow(); });
app.on('window-all-closed', () => { if (!settings.avecDofus || quitting) app.quit(); });
