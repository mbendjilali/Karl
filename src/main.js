// Karl — overlay toujours au premier plan qui affiche Duffus.fr
// et ouvre les quêtes de Dofus pour les Noobs dans un panneau au style Duffus.

const { app, BaseWindow, WebContentsView, ipcMain, globalShortcut, shell, net, screen, clipboard, session, Tray, Menu, nativeImage } = require('electron');
const { execFile, spawn } = require('child_process');
const path = require('path');
const fs = require('fs');

const APP = 'Karl';
const HOME = 'https://duffus.fr/guide-complet';
const BAR_H = 34;
const DPLN_HOST = /(^|\.)dofuspourlesnoobs\.com$/i;
// Hôtes qui restent dans l'app (Duffus + connexion au compte)
const INTERNAL_HOST = /(^|\.)(duffus\.fr|supabase\.co|discord\.com|discordapp\.com|google\.com|googleusercontent\.com|twitch\.tv|ankama\.com)$/i;
// Régies publicitaires bloquées (le guide reste lisible sans les encarts)
const SOUTIEN = { dpln: 'https://ko-fi.com/dofuspourlesnoobs', duffus: 'https://fr.tipeee.com/duff-alexis' };
const AD_HOSTS = /(^|\.)(doubleclick\.net|googlesyndication\.com|googleadservices\.com|adtrafficquality\.google|adnxs\.com|adnxs-simple\.com|rubiconproject\.com|teads\.tv|media\.net|a-mo\.net|4dex\.io|pbstck\.com|sportslocalmedia\.com|amazon-adsystem\.com|criteo\.com|criteo\.net|pubmatic\.com|smartadserver\.com|taboola\.com|outbrain\.com|seedtag\.com|ad-delivery\.net|adsrvr\.org|casalemedia\.com|openx\.net|3lift\.com|sharethrough\.com|onetag-sys\.com|richaudience\.com|adform\.net|improvedigital\.com|akcelo\.io|yieldlove\.com|360yield\.com)$/i;

const isDpln = (u) => { try { return DPLN_HOST.test(new URL(u).hostname); } catch { return false; } };
const isInternal = (u) => { try { return INTERNAL_HOST.test(new URL(u).hostname); } catch { return false; } };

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
let settings = { bounds: null, opacity: 1, zoom: 0.9, pinned: true, lastUrl: HOME, compact: true, panel: null, avecDofus: false, theme: 'nuit' };
function loadSettings() {
  try { settings = { ...settings, ...JSON.parse(fs.readFileSync(settingsFile(), 'utf8')) }; } catch {}
}
let saveTimer = null;
function saveNow() { clearTimeout(saveTimer); try { fs.writeFileSync(settingsFile(), JSON.stringify(settings, null, 2)); } catch {} }
function saveSettings() { clearTimeout(saveTimer); saveTimer = setTimeout(saveNow, 300); }

// Pas d'accélération matérielle : un guide n'en a pas besoin, et ça évite tout le processus GPU
app.disableHardwareAcceleration();

// Google et certains services refusent les navigateurs "Electron" : on présente un UA Chrome standard.
app.userAgentFallback = app.userAgentFallback
  .replace(/\sElectron\/\S+/, '')
  .replace(/\s(Karl|Duffus.?Overlay)\/\S+/i, '');

let win = null, bar = null, view = null, tray = null;
let quitting = false, clickThrough = false, menuOpen = false;
// ancienne entrée de démarrage (avant KarlVeille) : Karl lancé à l'ouverture de session
const startHidden = process.argv.includes('--avec-dofus');
// Sous Windows, l'attente de Dofus est confiée à KarlVeille.exe (petit programme natif, ~1 Mo) :
// Karl lui-même ne tourne que pendant que Dofus est ouvert.
const WIN = process.platform === 'win32';
const VEILLE = path.join(path.dirname(process.execPath), 'KarlVeille.exe');
const ICON = path.join(__dirname, process.platform === 'win32' ? 'icon.ico' : 'icon.png');
const MENU_H = 470; // hauteur du menu "⋯" (la barre s'agrandit par-dessus la page le temps qu'il est ouvert)

function layout() {
  if (!win) return;
  const [w, h] = win.getContentSize();
  bar.setBounds({ x: 0, y: 0, width: w, height: menuOpen ? Math.min(h, BAR_H + MENU_H) : BAR_H });
  view.setBounds({ x: 0, y: BAR_H, width: w, height: Math.max(0, h - BAR_H) });
}

function sendState() {
  if (!bar || bar.webContents.isDestroyed()) return;
  bar.webContents.send('state', {
    opacity: settings.opacity, zoom: settings.zoom, pinned: settings.pinned, clickThrough,
    compact: settings.compact, avecDofus: settings.avecDofus, theme: settings.theme,
    version: app.getVersion(), maj,
    canGoBack: view.webContents.navigationHistory.canGoBack(),
  });
}

function setOpacity(v) { settings.opacity = Math.min(1, Math.max(0.25, v)); win && win.setOpacity(settings.opacity); saveSettings(); sendState(); }
function setZoom(v) { settings.zoom = Math.min(1.5, Math.max(0.5, Math.round(v * 100) / 100)); view && view.webContents.setZoomFactor(settings.zoom); saveSettings(); sendState(); }
function setPinned(p) { settings.pinned = p; win && win.setAlwaysOnTop(p, 'screen-saver'); saveSettings(); sendState(); }
function setClickThrough(on) { clickThrough = on; win && win.setIgnoreMouseEvents(on, { forward: true }); sendState(); }
function setCompact(on) { settings.compact = on; view && view.webContents.send('compact', on); saveSettings(); sendState(); }
function openDplnInPanel(url) { view && view.webContents.send('dpln-open', url); }
const FOND = { nuit: '#1c1d1a', jour: '#f6f1e2' };
function setTheme(t) {
  settings.theme = t === 'jour' ? 'jour' : 'nuit';
  if (win) win.setBackgroundColor(FOND[settings.theme]);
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
  win = new BaseWindow({ ...b, minWidth: 220, minHeight: 260, frame: false, backgroundColor: FOND[settings.theme] || FOND.nuit, title: APP, icon: ICON, show: false });
  bar = new WebContentsView({ webPreferences: { preload: path.join(__dirname, 'bar-preload.js'), contextIsolation: true, sandbox: true } });
  view = new WebContentsView({ webPreferences: { preload: path.join(__dirname, 'duffus-preload.js'), contextIsolation: true, sandbox: true, spellcheck: false } });
  // la barre est ajoutée en dernier : elle passe au-dessus de la page quand son menu est ouvert
  win.contentView.addChildView(view);
  win.contentView.addChildView(bar);
  bar.setBackgroundColor('#00000000');
  layout();

  bar.webContents.loadFile(path.join(__dirname, 'bar.html'));
  view.webContents.loadURL(settings.lastUrl && settings.lastUrl.startsWith('https://duffus.fr') ? settings.lastUrl : HOME);
  win.setOpacity(settings.opacity);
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

  // ---- navigation ----
  const wc = view.webContents;
  wc.setWindowOpenHandler(({ url }) => {
    if (isDpln(url)) { openDplnInPanel(url); return { action: 'deny' }; }
    // Les pages Duffus (quêtes, donjons…) s'ouvrent dans l'overlay, pas dans une nouvelle fenêtre
    if (/^https:\/\/(www\.)?duffus\.fr\//i.test(url)) { wc.loadURL(url); return { action: 'deny' }; }
    if (isInternal(url)) return { action: 'allow', overrideBrowserWindowOptions: { alwaysOnTop: true, autoHideMenuBar: true, width: 520, height: 700, icon: ICON } };
    shell.openExternal(url);
    return { action: 'deny' };
  });
  wc.on('will-navigate', (e, url) => {
    if (isDpln(url)) { e.preventDefault(); openDplnInPanel(url); }
    else if (!isInternal(url)) { e.preventDefault(); shell.openExternal(url); }
  });
  const track = () => { const u = wc.getURL(); if (u.startsWith('https://duffus.fr')) { settings.lastUrl = u; saveSettings(); } sendState(); };
  wc.on('did-navigate', track);
  wc.on('did-navigate-in-page', track);
}

// Veille : on ferme vraiment la fenêtre et ses pages (leurs processus Chromium s'arrêtent).
// Il ne reste que le processus principal, qui surveille l'arrivée de Dofus.
function dormir() {
  if (!win) return;
  saveNow();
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
const cache = new Map();
ipcMain.handle('dpln-fetch', async (_e, url) => {
  if (!isDpln(url)) throw new Error('URL non autorisée');
  const u = new URL(url); u.hash = ''; u.protocol = 'https:';
  if (!u.hostname.startsWith('www.')) u.hostname = 'www.' + u.hostname;
  const key = u.href;
  if (cache.has(key)) return cache.get(key);
  const res = await net.fetch(key, { headers: { 'Accept-Language': 'fr-FR,fr;q=0.9' } });
  if (!res.ok) throw new Error(`DPLN a répondu ${res.status}`);
  const out = { url: res.url || key, html: await res.text() };
  if (cache.size > 30) cache.delete(cache.keys().next().value);
  cache.set(key, out);
  return out;
});
// Réglages lus par la page au chargement ; la dernière quête n'est rouverte qu'à l'ouverture de la fenêtre
let restorePending = true;
ipcMain.on('qd-initial', (e) => {
  e.returnValue = { compact: settings.compact, theme: settings.theme, panel: restorePending ? settings.panel : null };
  restorePending = false;
});
ipcMain.on('panel-state', (_e, s) => { settings.panel = s && s.url ? { url: s.url, scroll: Math.round(s.scroll || 0) } : null; saveSettings(); });
ipcMain.handle('copy', (_e, text) => { clipboard.writeText(String(text).slice(0, 500)); return true; });
ipcMain.on('open-external', (_e, url) => { if (/^https:\/\//.test(url)) shell.openExternal(url); });

ipcMain.on('bar', (_e, { cmd, value }) => {
  if (!win) return;
  const wc = view.webContents;
  switch (cmd) {
    case 'back': if (wc.navigationHistory.canGoBack()) wc.navigationHistory.goBack(); break;
    case 'home': wc.loadURL(HOME); break;
    case 'reload': wc.reload(); break;
    case 'zoom': setZoom(settings.zoom + value); break;
    case 'opacity': setOpacity(value); break;
    case 'pin': setPinned(!settings.pinned); break;
    case 'through': setClickThrough(!clickThrough); break;
    case 'compact': setCompact(!settings.compact); break;
    case 'avecdofus': setAvecDofus(!settings.avecDofus); break;
    case 'theme': setTheme(settings.theme === 'jour' ? 'nuit' : 'jour'); break;
    case 'wizz': wizz(); break;
    case 'soutenir-dpln': shell.openExternal(SOUTIEN.dpln); break;
    case 'soutenir-duffus': shell.openExternal(SOUTIEN.duffus); break;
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
  session.defaultSession.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*'] }, (details, cb) => {
    let block = false;
    // Pubs bloquées seulement dans le guide compact (illisibles dans un overlay en jeu) ;
    // en mode "site Duffus complet", les pubs s'affichent normalement pour soutenir le site.
    try { block = settings.compact && AD_HOSTS.test(new URL(details.url).hostname); } catch {}
    cb({ cancel: block });
  });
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

app.on('before-quit', () => { quitting = true; saveNow(); });
app.on('will-quit', () => { globalShortcut.unregisterAll(); saveNow(); });
app.on('window-all-closed', () => { if (!settings.avecDofus || quitting) app.quit(); });
