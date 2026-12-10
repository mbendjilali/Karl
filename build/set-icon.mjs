// Met l'icône de l'app dans un exécutable Windows (et son nom dans ses propriétés).
// Usage : node build/set-icon.mjs "<exe>" <icône .ico> "<description>"
import fs from 'node:fs';
import path from 'node:path';
import * as ResEdit from 'resedit';

const [exePath, icoPath, description = 'Karl'] = process.argv.slice(2);
const exe = ResEdit.NtExecutable.from(fs.readFileSync(exePath), { ignoreCert: true });
const res = ResEdit.NtExecutableResource.from(exe);
const ico = ResEdit.Data.IconFile.from(fs.readFileSync(icoPath));
const images = ico.icons.map((i) => i.data);

const groupes = ResEdit.Resource.IconGroupEntry.fromEntries(res.entries);
if (groupes.length) for (const g of groupes) ResEdit.Resource.IconGroupEntry.replaceIconsForResource(res.entries, g.id, g.lang, images);
else ResEdit.Resource.IconGroupEntry.replaceIconsForResource(res.entries, 1, 1033, images); // exe sans icône : on en ajoute une

let vi = ResEdit.Resource.VersionInfo.fromEntries(res.entries)[0];
if (!vi) { vi = ResEdit.Resource.VersionInfo.createEmpty(); vi.setFileVersion(2, 0, 0, 0); vi.setProductVersion(2, 0, 0, 0); }
const lang = vi.getAllLanguagesForStringValues()[0] || { lang: 1033, codepage: 1200 };
vi.setStringValues(lang, { FileDescription: description, ProductName: 'Karl', CompanyName: 'Moussa', OriginalFilename: path.basename(exePath) });
vi.outputToResourceEntries(res.entries);

res.outputResource(exe);
fs.writeFileSync(exePath, Buffer.from(exe.generate()));
console.log(`${path.basename(exePath)} : icône (${images.length} tailles) et description « ${description} »`);
