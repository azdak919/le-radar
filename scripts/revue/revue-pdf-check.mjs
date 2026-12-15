// Contrôle de prépresse des PDF de la revue : des mots imprimés les uns sur les autres. Le 12 au 14 déc. 2026, le
// calibrage fit-2 du Tabloïd et de l'A3 mettait la météo en 4 colonnes et faisait se chevaucher les lignes des villes ;
// rien ne le voyait (le contrôle de remplissage ne regarde que les pixels). Lecture des boîtes de mots par
// `pdftotext -bbox` (poppler-utils, déjà requis pour pdftoppm). Facultatif : sans pdftotext, aucun contrôle (null),
// jamais un blocage de la publication.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const unescape = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
// Pictogrammes, QR et logo : jamais du texte courant (le logo LE-RADAR.ca est posé sur son filet).
const SKIP = (w) => w === 'LE-RADAR.ca' || [...w].some((ch) => ch.codePointAt(0) > 0x2000 && !'’‘«»–—…“”'.includes(ch));

/**
 * Chevauchements dans la sortie de `pdftotext -bbox` (XHTML). Deux mots se chevauchent quand ils ont presque la même
 * hauteur (rapport < 1,6 : une lettrine ou un titre posé sur du texte n'en est pas un), et que leurs boîtes se
 * recouvrent sur plus de 60 % de la plus petite hauteur et 30 % de la plus petite largeur. Réglé sur les revues du
 * 13 et du 14 déc. 2026 : aucun faux positif sur les PDF justes, tous les chevauchements de météo trouvés.
 * Retourne [{ page, y, a, b }].
 */
export function overlappingWords(bbox) {
  const out = [];
  const pages = String(bbox || '').split(/<page\b/).slice(1);
  pages.forEach((pg, pi) => {
    const words = [];
    for (const m of pg.matchAll(/<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">(.*?)<\/word>/g)) {
      const [x0, y0, x1, y1] = m.slice(1, 5).map(Number);
      const w = unescape(m[5]);
      if (x1 - x0 < 2 || y1 - y0 < 2 || SKIP(w)) continue;
      words.push({ x0, y0, x1, y1, w });
    }
    words.sort((a, b) => a.y0 - b.y0);
    for (let i = 0; i < words.length; i++) {
      const a = words[i];
      for (let j = i + 1; j < words.length && words[j].y0 < a.y1; j++) {
        const b = words[j];
        const ix = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);
        const iy = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0);
        if (ix <= 1.5 || iy <= 2) continue;
        const ha = a.y1 - a.y0, hb = b.y1 - b.y0;
        const hmin = Math.min(ha, hb), hmax = Math.max(ha, hb), wmin = Math.min(a.x1 - a.x0, b.x1 - b.x0);
        if (hmax / hmin < 1.6 && iy / hmin > 0.6 && ix / wmin > 0.3) out.push({ page: pi + 1, y: Math.round(a.y0), a: a.w, b: b.w });
      }
    }
  });
  return out;
}

/** Chevauchements d'un PDF (Buffer) ; null si pdftotext est absent ou échoue (contrôle sauté, jamais bloquant). */
export function pdfOverlaps(buf) {
  const dir = mkdtempSync(join(tmpdir(), 'revue-bbox-'));
  try {
    const f = join(dir, 'p.pdf');
    writeFileSync(f, buf);
    return overlappingWords(execFileSync('pdftotext', ['-bbox', f, '-'], { maxBuffer: 64 << 20, stdio: ['ignore', 'pipe', 'ignore'] }).toString('utf8'));
  } catch {
    return null;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
