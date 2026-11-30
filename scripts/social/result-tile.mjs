// Tuile d’un résultat : couleur de l’institution gagnante, ou photo du même match
// (média étudiant, auteur cité). Aucun logo d’université. Contraste AA sur l’aplat.
import { createRequire } from 'node:module';
import { matchPhotoForGame, photoCreditLine } from './student-sport-photos.mjs';
import { winnerBlipPaint, contrastRatio } from './winner-blip.mjs';

const require = createRequire(import.meta.url);
let BRAND = {};
try { BRAND = require('../../brand-colors.json'); } catch {}

const PAPER = '#faf8f4';
const INK = '#0A0A0B';

/** Voile sous l’en-tête (bas de tuile) : plus dense pour garder scores et crédits lisibles sur la photo. */
export const PHOTO_TILE_VEIL = 'linear-gradient(to top, rgba(10,10,11,0.90) 0%, rgba(10,10,11,0.62) 28%, rgba(10,10,11,0.22) 52%, rgba(10,10,11,0.00) 78%)';
export function photoTileBackground(src, fill = INK) {
  return `background-color:${fill};background-image:${PHOTO_TILE_VEIL}, url("${src}");background-size:cover;background-position:center;`;
}

// Couleurs publiques sourcées pour des établissements absents de brand-colors.json.
// Jamais d’alias de ville ou de surnom partagé (Sherbrooke ≠ Cégep de Sherbrooke ;
// Dynamiques de Brébeuf ≠ Sainte-Foy).
export const EXTRA_INSTITUTION_COLORS = {
  'Champlain College Saint-Lambert': { color: '#002756', source: 'champlainsaintlambert.ca --primary-color' },
  'Vanier College': { color: '#D31733', official: '#E51937', source: 'logo Vanier ; teinte AA #D31733' },
  'Collège Ahuntsic': { color: '#EE3324', source: 'logo officiel collegeahuntsic.qc.ca' },
  'Cégep de Thetford': { color: '#C8B884', source: 'logo officiel 2015' },
  'Cégep Édouard-Montpetit': { color: '#0C3455', source: 'logo-dark SVG cegepmontpetit.ca' },
  'Cégep André-Laurendeau': { color: '#2357EB', source: 'claurendeau.qc.ca --secondary' },
  'Cégep Saint-Jean-sur-Richelieu': { color: '#0072B9', source: 'logo officiel' },
  'Cégep de Sherbrooke': { color: '#005F50', source: 'logo officiel, distinct de l’UdeS #00A759' },
  'Collège Jean-de-Brébeuf': { color: '#79242E', source: 'logo officiel, distinct de Sainte-Foy' },
};

function instKey(side = {}) {
  return String(side.full || side.fullName || side.instName || side.institution || '').trim();
}

/** Correspondance stricte : clé exacte ou alias d’établissement complet, jamais une ville seule. */
export function brandColorFor(full) {
  const inst = BRAND.institutions || {};
  const raw = String(full || '').trim();
  const stripped = raw.replace(/\s+[—–-]\s+.*$/, '').trim();
  const candidates = [...new Set([raw, stripped].filter(Boolean))];
  const isAuto = (e) => String(e.source || '').startsWith('auto');
  for (const name of candidates) {
    const direct = inst[name];
    if (direct && direct.color && !isAuto(direct)) {
      return { color: direct.color, source: direct.source, key: name, via: 'brand-colors.json' };
    }
  }
  for (const [key, entry] of Object.entries(inst)) {
    if (!entry?.color || isAuto(entry)) continue;
    const aliases = Array.isArray(entry.aliases) ? entry.aliases : [];
    for (const name of candidates) {
      if (aliases.includes(name)) {
        return { color: entry.color, source: entry.source, key, via: 'brand-colors.json (alias d’établissement)' };
      }
    }
  }
  const extra = EXTRA_INSTITUTION_COLORS[raw];
  if (extra) return { color: extra.color, official: extra.official || extra.color, source: extra.source, key: raw, via: 'source publique documentée' };
  return null;
}

export function institutionHex(name) {
  return brandColorFor(name)?.color || '';
}

/** Couleur de tuile du gagnant (score le plus élevé). */
export function winnerPaint(game, { paper = PAPER, ink = INK } = {}) {
  const side = !game?.tie && game?.A && game?.B
    ? (game.A.score >= game.B.score ? game.A : game.B)
    : (game?.winner || game?.A || {});
  const hex = institutionHex(instKey(side));
  if (!hex) return { fill: '', official: '', fg: paper, muted: 'rgba(250,248,244,0.82)', ratio: 0, missing: true };
  const fill = hex;
  const onPaper = contrastRatio(fill, paper);
  const onInk = contrastRatio(fill, ink);
  const fg = onPaper >= onInk ? paper : ink;
  const muted = fg === paper ? 'rgba(250,248,244,0.82)' : 'rgba(10,10,11,0.72)';
  return { fill, official: hex, fg, muted, ratio: Math.max(onPaper, onInk), missing: false };
}

export function winnerBlipForGame(game) {
  const paint = winnerPaint(game);
  if (paint.missing) return { ...winnerBlipPaint('#FFAC33'), missing: true };
  return { ...winnerBlipPaint(paint.fill), missing: false };
}

/**
 * Choix de visuel : photo du même match si elle passe la récolte (auteur cité),
 * sinon aplat de l’institution gagnante.
 */
export function tileVisual(game, { photos = [] } = {}) {
  const paint = winnerPaint(game);
  const photo = matchPhotoForGame(game, photos);
  if (photo) {
    return {
      kind: 'photo',
      fill: paint.fill,
      fg: PAPER,
      muted: 'rgba(250,248,244,0.9)',
      photo,
      credit: photoCreditLine(photo),
      veil: true,
      veilCss: PHOTO_TILE_VEIL,
    };
  }
  return { kind: 'color', fill: paint.fill, fg: paint.fg, muted: paint.muted, photo: null, credit: '', veil: false, missing: paint.missing };
}

export { PAPER, INK };
