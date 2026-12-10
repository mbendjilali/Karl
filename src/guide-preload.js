// Pont entre le guide Karl (page locale) et le processus principal.
const { contextBridge, ipcRenderer } = require('electron');

const initial = ipcRenderer.sendSync('guide-initial'); // { theme, prog, reprendre }

contextBridge.exposeInMainWorld('karl', {
  initial,
  donnees: () => ipcRenderer.invoke('guide-donnees'),
  enregistrer: (prog) => ipcRenderer.send('guide-prog', prog),
  vue: (hash) => ipcRenderer.send('guide-vue', hash),
  copier: (texte) => ipcRenderer.invoke('copy', texte),
  codeImport: () => ipcRenderer.invoke('guide-code-import'),
  onTheme: (cb) => ipcRenderer.on('theme', (_e, t) => cb(t)),
  onAccueil: (cb) => ipcRenderer.on('guide-accueil', () => cb()),
  onPerso: (cb) => ipcRenderer.on('guide-perso', () => cb()),
});
