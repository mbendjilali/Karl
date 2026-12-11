// Pont entre le guide Karl (page locale) et le processus principal.
const { contextBridge, ipcRenderer } = require('electron');

const initial = ipcRenderer.sendSync('guide-initial'); // { theme, prog, reprendre }

contextBridge.exposeInMainWorld('karl', {
  initial,
  donnees: () => ipcRenderer.invoke('guide-donnees'),
  enregistrer: (prog) => ipcRenderer.send('guide-prog', prog),
  vue: (hash, peutRetour) => ipcRenderer.send('guide-vue', hash, peutRetour),
  onRetour: (cb) => ipcRenderer.on('guide-retour', () => cb()),
  copier: (texte) => ipcRenderer.invoke('copy', texte),
  codeImport: () => ipcRenderer.invoke('guide-code-import'),
  almanax: (jour) => ipcRenderer.invoke('guide-almanax', jour),
  onTheme: (cb) => ipcRenderer.on('theme', (_e, t) => cb(t)),
  onAccueil: (cb) => ipcRenderer.on('guide-accueil', () => cb()),
  theme: (t) => ipcRenderer.send('guide-theme', t),
  onFond: (cb) => ipcRenderer.on('guide-fond', (_e, v) => cb(v)),
  onRaccourci: (cb) => ipcRenderer.on('guide-raccourci', (_e, c) => cb(c)),
  onPerso: (cb) => ipcRenderer.on('guide-perso', () => cb()),
});
