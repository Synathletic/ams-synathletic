/* Export général de l'équipe : un seul fichier Excel (.xlsx, plusieurs feuilles) ou CSV. Sans bibliothèque, fonctionne sur téléphone. */
const FEUILLES_EXPORT = [["seances", "Séances"], ["bien_etre", "Bien-être"], ["tests", "Tests"], ["cycle_menstruel", "Cycle (partagé)"]];
const LIB_NIVEAU = { rouge: "Rouge", orange: "Orange", jaune: "Jaune", ok: "Vert" };

async function donneesGenerales(athletes) {
  const parId = new Map(athletes.map((a) => [a.id, a]));
  const colonnesAthlete = [[(l) => parId.get(l.athlete_id).nom, "Athlète"], [(l) => parId.get(l.athlete_id).groupe, "Groupe"]];
  const feuilles = [];
  for (const [table, titre] of FEUILLES_EXPORT) {
    const cols = table === "tests" ? "athlete_id, date, type_test, valeur, valeur2, details, commentaire" : ["athlete_id", ...COLONNES_EXPORT[table].map(([c]) => c)].join(", ");
    const lignes = (await lireTout(table, cols, null, null)).filter((l) => parId.has(l.athlete_id));
    lignes.sort((x, y) => String(parId.get(x.athlete_id).nom).localeCompare(String(parId.get(y.athlete_id).nom), "fr") || (x.date < y.date ? -1 : x.date > y.date ? 1 : 0));
    if (lignes.length) feuilles.push({ titre, lignes, colonnes: [...colonnesAthlete, ...COLONNES_EXPORT[table]] });
  }
  return feuilles;
}
const valeurDe = (ligne, cle) => (typeof cle === "function" ? cle(ligne) : ligne[cle]);

// CSV unique : une ligne par saisie, la colonne « Type de donnée » dit de quoi il s'agit.
function csvGeneral(feuilles) {
  const titres = ["Athlète", "Groupe", "Type de donnée"];
  for (const f of feuilles) for (const [, t] of f.colonnes) if (!titres.includes(t)) titres.push(t);
  const lignes = [];
  for (const f of feuilles) for (const l of f.lignes) {
    const o = { "Type de donnée": f.titre };
    for (const [cle, t] of f.colonnes) o[t] = valeurDe(l, cle);
    lignes.push(o);
  }
  return construireCsv(lignes, titres.map((t) => [t, t]));
}

/* ---------- Fichier Excel ---------- */
const xmlTexte = (v) => String(v).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
function refColonne(i) { let s = ""; for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s; return s; }
function celluleXlsx(v, ref, style) {
  if (v === null || v === undefined || v === "" || (typeof v === "number" && !Number.isFinite(v))) return "";
  if (typeof v === "number") return '<c r="' + ref + '"><v>' + v + "</v></c>";
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return '<c r="' + ref + '" s="1"><v>' + ((Date.parse(v + "T00:00:00Z") - Date.UTC(1899, 11, 30)) / 864e5) + "</v></c>";
  return '<c r="' + ref + '" t="inlineStr"' + (style ? ' s="' + style + '"' : "") + '><is><t xml:space="preserve">' + xmlTexte(String(v).slice(0, 32000)) + "</t></is></c>";
}
function feuilleXml(f) {
  const rangee = (valeurs, n, style) => '<row r="' + n + '">' + valeurs.map((v, i) => celluleXlsx(v, refColonne(i) + n, style)).join("") + "</row>";
  const rangees = [rangee(f.colonnes.map(([, t]) => t), 1, 2), ...f.lignes.map((l, k) => rangee(f.colonnes.map(([cle]) => valeurDe(l, cle)), k + 2))];
  return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>' +
    '<cols>' + f.colonnes.map((c, i) => '<col min="' + (i + 1) + '" max="' + (i + 1) + '" width="' + (i === 0 ? 26 : 18) + '" customWidth="1"/>').join("") + "</cols>" +
    "<sheetData>" + rangees.join("") + "</sheetData>" +
    '<autoFilter ref="A1:' + refColonne(f.colonnes.length - 1) + (f.lignes.length + 1) + '"/></worksheet>';
}
// Archive ZIP sans compression (suffisant pour quelques milliers de lignes)
function zipper(fichiers) {
  const table = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (d) => { let c = 0xffffffff; for (const o of d) c = table[(c ^ o) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const enc = new TextEncoder(), morceaux = [], index = [];
  const entier = (v, n) => Array.from({ length: n }, (_, i) => (v >>> (8 * i)) & 255);
  let position = 0;
  for (const [nom, texte] of fichiers) {
    const n = enc.encode(nom), d = enc.encode(texte), somme = crc(d);
    const commun = [...entier(20, 2), ...entier(0x0800, 2), ...entier(0, 2), ...entier(0, 2), ...entier(0x21, 2), ...entier(somme, 4), ...entier(d.length, 4), ...entier(d.length, 4), ...entier(n.length, 2), ...entier(0, 2)];
    const local = new Uint8Array([0x50, 0x4b, 3, 4, ...commun]);
    index.push(new Uint8Array([0x50, 0x4b, 1, 2, ...entier(20, 2), ...commun, ...entier(0, 2), ...entier(0, 2), ...entier(0, 2), ...entier(0, 4), ...entier(position, 4)]), n);
    morceaux.push(local, n, d);
    position += local.length + n.length + d.length;
  }
  const taille = index.reduce((t, x) => t + x.length, 0);
  const fin = new Uint8Array([0x50, 0x4b, 5, 6, 0, 0, 0, 0, ...entier(fichiers.length, 2), ...entier(fichiers.length, 2), ...entier(taille, 4), ...entier(position, 4), 0, 0]);
  return new Blob([...morceaux, ...index, fin], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
}
function classeurXlsx(feuilles) {
  const tete = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships", M = "http://schemas.openxmlformats.org/spreadsheetml/2006/main", P = "http://schemas.openxmlformats.org/package/2006/relationships";
  const type = "application/vnd.openxmlformats-officedocument.spreadsheetml.";
  return zipper([
    ["[Content_Types].xml", tete + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="' + type + 'sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="' + type + 'styles+xml"/>' +
      feuilles.map((f, i) => '<Override PartName="/xl/worksheets/sheet' + (i + 1) + '.xml" ContentType="' + type + 'worksheet+xml"/>').join("") + "</Types>"],
    ["_rels/.rels", tete + '<Relationships xmlns="' + P + '"><Relationship Id="rId1" Type="' + R + '/officeDocument" Target="xl/workbook.xml"/></Relationships>'],
    ["xl/workbook.xml", tete + '<workbook xmlns="' + M + '" xmlns:r="' + R + '"><sheets>' + feuilles.map((f, i) => '<sheet name="' + xmlTexte(f.titre) + '" sheetId="' + (i + 1) + '" r:id="rId' + (i + 1) + '"/>').join("") + "</sheets></workbook>"],
    ["xl/_rels/workbook.xml.rels", tete + '<Relationships xmlns="' + P + '">' + feuilles.map((f, i) => '<Relationship Id="rId' + (i + 1) + '" Type="' + R + '/worksheet" Target="worksheets/sheet' + (i + 1) + '.xml"/>').join("") + '<Relationship Id="rId' + (feuilles.length + 1) + '" Type="' + R + '/styles" Target="styles.xml"/></Relationships>'],
    ["xl/styles.xml", tete + '<styleSheet xmlns="' + M + '"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="3"><xf xfId="0"/><xf numFmtId="14" xfId="0" applyNumberFormat="1"/><xf fontId="1" xfId="0" applyFont="1"/></cellXfs></styleSheet>'],
    ...feuilles.map((f, i) => ["xl/worksheets/sheet" + (i + 1) + ".xml", feuilleXml(f)])
  ]);
}
function telechargerBlob(nom, blob) {
  const url = URL.createObjectURL(blob);
  const a = el("a", { href: url, download: nom });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 15000);
}
