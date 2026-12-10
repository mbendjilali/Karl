// electron-builder : après l'assemblage de l'app et avant la création de l'installateur,
// on pose l'icône de Karl (et son nom) dans Karl.exe et KarlVeille.exe.
const path = require('path');
const { execFileSync } = require('child_process');

exports.default = async function afterPack(context) {
  if (context.electronPlatformName !== 'win32') return;
  const dir = context.appOutDir;
  const ico = path.join(__dirname, '..', 'src', 'icon.ico');
  const script = path.join(__dirname, 'set-icon.mjs');
  execFileSync(process.execPath, [script, path.join(dir, 'Karl.exe'), ico, 'Karl'], { stdio: 'inherit' });
  execFileSync(process.execPath, [script, path.join(dir, 'KarlVeille.exe'), ico, 'Karl — attente de Dofus'], { stdio: 'inherit' });
};
