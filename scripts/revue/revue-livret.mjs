// Livret de la revue de la semaine : les pages Lettre (8,5 × 11 po) imposées deux par deux sur des feuilles 11 × 17 po,
// dans l'ordre d'un cahier plié au centre (8 pages : [8 | 1] [2 | 7] puis [6 | 3] [4 | 5]). Imprimé recto verso et plié,
// il se lit comme un journal (14 déc. 2026, avis d'imprimeur). Ce sont les lecteurs qui l'impriment (15 déc.) : chaque
// face porte, dans la marge du haut, sa consigne (feuille, recto ou verso, comment assembler et plier) et des repères de
// pli en pointillé au centre, en haut et en bas.
//
// Aucune dépendance : chaque page du PDF de Chromium (xref classique, sans flux d'objets) devient un XObject de
// formulaire, vectoriel, posé sur une nouvelle page ; le tout est ajouté en mise à jour incrémentale (les anciennes pages
// restent dans le fichier, hors de l'arbre). Tout écart à cette forme simple lève une erreur : revue-pdfs.mjs saute
// alors le livret avec un avertissement, sans jamais retenir la publication.
import { deflateSync, inflateSync } from 'node:zlib';

/** Ordre d'un cahier de `n` pages (complété à un multiple de 4 par des pages blanches, null) : [[gauche, droite], …] par face. */
export function bookletOrder(n) {
  const total = Math.max(4, Math.ceil(n / 4) * 4);
  const p = (k) => (k <= n ? k : null);
  const sides = [];
  for (let s = 0; s < total / 4; s++) {
    sides.push([p(total - 2 * s), p(2 * s + 1)]); // recto
    sides.push([p(2 * s + 2), p(total - 2 * s - 1)]); // verso
  }
  return sides;
}

/** Fin d'un objet PDF (dictionnaire, tableau, chaîne) qui commence à `i`. */
function skipValue(s, i) {
  while (/\s/.test(s[i])) i++;
  if (s.startsWith('<<', i)) {
    let depth = 0;
    while (i < s.length) {
      if (s.startsWith('<<', i)) { depth++; i += 2; continue; }
      if (s.startsWith('>>', i)) { depth--; i += 2; if (!depth) return i; continue; }
      if (s[i] === '(') { i = skipString(s, i); continue; }
      i++;
    }
    throw new Error('dictionnaire non fermé');
  }
  if (s[i] === '[') {
    let depth = 0;
    while (i < s.length) {
      if (s[i] === '[') depth++;
      else if (s[i] === ']') { depth--; if (!depth) return i + 1; }
      else if (s[i] === '(') { i = skipString(s, i); continue; }
      i++;
    }
    throw new Error('tableau non fermé');
  }
  if (s[i] === '(') return skipString(s, i);
  const ref = /^\d+\s+\d+\s+R/.exec(s.slice(i, i + 32));
  if (ref) return i + ref[0].length;
  const tok = /^\/[^\s/<>[\]()]*|^[^\s/<>[\]()]+/.exec(s.slice(i, i + 256)) || [''];
  return i + Math.max(1, tok[0].length);
}
function skipString(s, i) {
  let depth = 0;
  for (; i < s.length; i++) {
    if (s[i] === '\\') { i++; continue; }
    if (s[i] === '(') depth++;
    else if (s[i] === ')') { depth--; if (!depth) return i + 1; }
  }
  throw new Error('chaîne non fermée');
}
/** Valeur brute (texte) de la clé `/key` au premier niveau du dictionnaire `dict`, ou null. */
function dictValue(dict, key) {
  let i = dict.indexOf('<<') + 2;
  while (i < dict.length - 2) {
    while (/\s/.test(dict[i])) i++;
    if (dict.startsWith('>>', i)) return null;
    if (dict[i] !== '/') throw new Error(`clé attendue (${dict.slice(i, i + 20)})`);
    const k = /^\/[^\s/<>[\]()]+/.exec(dict.slice(i))[0];
    i += k.length;
    const start = i;
    i = skipValue(dict, i);
    if (k === `/${key}`) return dict.slice(start, i).trim();
  }
  return null;
}

/** Lecture d'un PDF simple (xref classique, une seule section) : objets par numéro. */
function readPdf(buf) {
  const s = buf.toString('latin1');
  const sx = s.lastIndexOf('startxref');
  if (sx < 0) throw new Error('startxref absent');
  const xrefAt = Number(/startxref\s+(\d+)/.exec(s.slice(sx))[1]);
  if (!s.startsWith('xref', xrefAt)) throw new Error('flux xref non pris en charge');
  const offsets = new Map();
  const lines = s.slice(xrefAt, s.indexOf('trailer', xrefAt)).split(/\r?\n|\r/).slice(1);
  let num = 0;
  for (const line of lines) {
    const head = /^(\d+)\s+(\d+)\s*$/.exec(line.trim());
    if (head) { num = Number(head[1]); continue; }
    const e = /^(\d{10})\s+(\d{5})\s+([nf])/.exec(line.trim());
    if (e) { if (e[3] === 'n') offsets.set(num, Number(e[1])); num++; }
  }
  const tStart = s.indexOf('trailer', xrefAt) + 'trailer'.length;
  const trailer = s.slice(tStart, skipValue(s, tStart));
  if (dictValue(trailer, 'Prev')) throw new Error('mises à jour incrémentales non prises en charge');
  const obj = (n) => {
    const at = offsets.get(n);
    if (at == null) throw new Error(`objet ${n} absent`);
    const head = new RegExp(`^${n}\\s+0\\s+obj`).exec(s.slice(at, at + 32));
    if (!head) throw new Error(`objet ${n} mal placé`);
    let i = at + head[0].length;
    while (/\s/.test(s[i])) i++;
    const end = skipValue(s, i);
    const value = s.slice(i, end);
    let j = end;
    while (/\s/.test(s[j])) j++;
    if (!s.startsWith('stream', j)) return { value };
    j += 'stream'.length;
    if (s[j] === '\r') j++;
    if (s[j] === '\n') j++;
    const len = resolve(dictValue(value, 'Length'));
    return { value, data: buf.subarray(j, j + Number(len)) };
  };
  const resolve = (v) => {
    const r = /^(\d+)\s+0\s+R$/.exec(String(v || '').trim());
    return r ? obj(Number(r[1])).value.trim() : v;
  };
  const refNum = (v) => Number(/^(\d+)\s+0\s+R$/.exec(String(v || '').trim())?.[1] || NaN);
  return { s, xrefAt, trailer, size: Number(dictValue(trailer, 'Size')), obj, resolve, refNum };
}

/** Pages (numéros d'objets) dans l'ordre de lecture, avec les attributs hérités (Resources, MediaBox). */
function pageList(pdf) {
  const root = pdf.obj(pdf.refNum(dictValue(pdf.trailer, 'Root'))).value;
  const out = [];
  const walk = (n, inherited) => {
    const d = pdf.obj(n).value;
    const type = dictValue(d, 'Type');
    const inh = { Resources: dictValue(d, 'Resources') ?? inherited.Resources, MediaBox: dictValue(d, 'MediaBox') ?? inherited.MediaBox };
    if (type === '/Pages') {
      const kids = pdf.resolve(dictValue(d, 'Kids'));
      for (const m of kids.matchAll(/(\d+)\s+0\s+R/g)) walk(Number(m[1]), inh);
    } else out.push({ n, dict: d, ...inh });
  };
  walk(pdf.refNum(dictValue(root, 'Pages')), {});
  return out;
}

/** Contenu décompressé d'une page (un flux ou un tableau de flux). */
function pageContent(pdf, dict) {
  const v = String(pdf.resolve(dictValue(dict, 'Contents')) || '').trim();
  const refs = v.startsWith('[') ? [...v.matchAll(/(\d+)\s+0\s+R/g)].map((m) => Number(m[1])) : [pdf.refNum(dictValue(dict, 'Contents'))];
  const parts = refs.filter(Number.isFinite).map((n) => {
    const { value, data } = pdf.obj(n);
    const filter = String(pdf.resolve(dictValue(value, 'Filter')) || '').trim();
    if (!filter) return data;
    if (filter === '/FlateDecode' || filter === '[/FlateDecode]') return inflateSync(data);
    throw new Error(`filtre ${filter} non pris en charge`);
  });
  return Buffer.concat(parts.flatMap((p) => [p, Buffer.from('\n')]));
}

/** Consigne de chaque face, dans l'ordre des faces de bookletOrder (recto, verso, recto…). */
export function foldNotes(nSheets) {
  const stack = nSheets === 1 ? '' : nSheets === 2 ? 'Glissez la feuille 2 dans la feuille 1, puis pliez' : `Emboîtez les feuilles (la feuille ${nSheets} au centre), puis pliez`;
  const out = [];
  for (let s = 1; s <= nSheets; s++) {
    out.push(`Livret · feuille ${s} sur ${nSheets} · recto. Imprimez recto verso en retournant la feuille sur le bord court.`);
    out.push(`Livret · feuille ${s} sur ${nSheets} · verso. ${stack || 'Pliez'} au centre, sur les repères en pointillé, et agrafez au pli.`);
  }
  return out;
}
const pdfString = (s) => `(${s.replace(/[\\()]/g, (c) => `\\${c}`)})`;

/**
 * Livret imposé (Buffer PDF) à partir du PDF Lettre `buf` : feuilles de deux pages côte à côte, dans l'ordre de
 * bookletOrder, avec consignes et repères de pli (notes: false pour s'en passer). Les liens cliquables des pages ne
 * suivent pas (papier). Lève une erreur sur un PDF hors de la forme simple.
 */
export function imposeBooklet(buf, { notes = true } = {}) {
  const pdf = readPdf(buf);
  const pages = pageList(pdf);
  if (!pages.length) throw new Error('aucune page');
  const box = (p) => String(pdf.resolve(p.MediaBox) || '').match(/-?[\d.]+/g)?.map(Number) || [];
  const [x0, y0, x1, y1] = box(pages[0]);
  const W = x1 - x0, H = y1 - y0;
  if (!(W > 0 && H > 0)) throw new Error('MediaBox illisible');
  if (pages.some((p) => { const b = box(p); return Math.abs(b[2] - b[0] - W) > 0.5 || Math.abs(b[3] - b[1] - H) > 0.5; })) throw new Error('pages de tailles différentes');

  let next = pdf.size;
  const chunks = [];
  const offsets = [];
  let pos = buf.length + 1;
  const add = (body, stream = null) => {
    const n = next++;
    const head = Buffer.from(`${n} 0 obj\n${body}\n${stream ? 'stream\n' : ''}`, 'latin1');
    const tail = Buffer.from(stream ? '\nendstream\nendobj\n' : 'endobj\n', 'latin1');
    const parts = stream ? [head, stream, tail] : [head, tail];
    offsets.push([n, pos]);
    for (const p of parts) { chunks.push(p); pos += p.length; }
    return n;
  };
  const forms = new Map();
  const formOf = (k) => {
    if (forms.has(k)) return forms.get(k);
    const p = pages[k - 1];
    const data = deflateSync(pageContent(pdf, p.dict));
    const res = p.Resources ? String(p.Resources) : '<<>>';
    const group = dictValue(p.dict, 'Group');
    const n = add(`<</Type /XObject /Subtype /Form /BBox [${x0} ${y0} ${x1} ${y1}] /Resources ${res}${group ? ` /Group ${group}` : ''} /Filter /FlateDecode /Length ${data.length}>>`, data);
    forms.set(k, n);
    return n;
  };
  const sheetRefs = [];
  const sheets = bookletOrder(pages.length);
  const texts = notes ? foldNotes(sheets.length / 2) : [];
  // Helvetica, police standard du PDF (non incorporée), encodage WinAnsi : accents et « · » en un octet (latin1).
  const font = notes ? add('<</Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding>>') : 0;
  const pending = [];
  for (const [si, side] of sheets.entries()) {
    const xo = [], ops = [];
    side.forEach((k, i) => {
      if (!k) return;
      const name = `/P${k}`;
      xo.push(`${name} ${formOf(k)} 0 R`);
      ops.push(`q 1 0 0 1 ${i * W - x0} ${-y0} cm ${name} Do Q`);
    });
    if (notes) {
      // Repères de pli (pointillés gris au centre, 22 pt en haut et en bas) et consigne à 20 pt du haut, dans la marge
      // de 11 mm des pages, au-dessus de la zone non imprimable des imprimantes de bureau (environ 4 mm).
      ops.push(`q 0.45 G 0.6 w [3 3] 0 d ${W} ${H} m ${W} ${H - 22} l S ${W} 0 m ${W} 22 l S Q`);
      ops.push(`BT /LvF 6.5 Tf 0.25 g 36 ${H - 20} Td ${pdfString(texts[si])} Tj ET`);
    }
    const content = deflateSync(Buffer.from(ops.join('\n') + '\n', 'latin1'));
    const c = add(`<</Filter /FlateDecode /Length ${content.length}>>`, content);
    pending.push({ xo, c });
  }
  const pagesObj = next + pending.length;
  for (const { xo, c } of pending) {
    sheetRefs.push(add(`<</Type /Page /Parent ${pagesObj} 0 R /MediaBox [0 0 ${2 * W} ${H}] /Resources <</XObject <<${xo.join(' ')}>>${font ? ` /Font <</LvF ${font} 0 R>>` : ''}>> /Contents ${c} 0 R>>`));
  }
  if (add(`<</Type /Pages /Kids [${sheetRefs.map((r) => `${r} 0 R`).join(' ')}] /Count ${sheetRefs.length}>>`) !== pagesObj) throw new Error('numérotation');
  const catalog = add(`<</Type /Catalog /Pages ${pagesObj} 0 R>>`);
  const info = dictValue(pdf.trailer, 'Info');
  const xref = [`xref\n${pdf.size} ${next - pdf.size}\n`, ...offsets.sort((a, b) => a[0] - b[0]).map(([, o]) => `${String(o).padStart(10, '0')} 00000 n \n`)].join('');
  const trailer = `trailer\n<</Size ${next} /Root ${catalog} 0 R${info ? ` /Info ${info}` : ''} /Prev ${pdf.xrefAt}>>\nstartxref\n${pos}\n%%EOF\n`;
  return Buffer.concat([buf, Buffer.from('\n', 'latin1'), ...chunks, Buffer.from(xref + trailer, 'latin1')]);
}
