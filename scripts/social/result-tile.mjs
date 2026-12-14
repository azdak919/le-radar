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


const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function cssUrl(src) {
  return encodeURI(String(src || ''));
}

/** Date courte de tuile : « 26 nov. », sans jour de la semaine. */
export function tileDate(iso) {
  const [y, m, d] = String(iso).split('-').map(Number);
  if (!y || !m || !d) return '';
  const dt = new Date(Date.UTC(y, m - 1, d, 12));
  return new Intl.DateTimeFormat('fr-CA', { timeZone: 'UTC', day: 'numeric', month: 'short' }).format(dt);
}

/**
 * Tuile v3 : aplat de l’institution gagnante, ou photo du même match + voile et crédit 📸.
 * Les libellés (gagnant, sigle, ligne « contre ») sont fournis déjà composés, jamais inventés ici.
 */
export function resultTileHtml({
  visual, score, winnerName, winnerSigle, against, date, sportLabel, emoji, extraClass = '',
} = {}) {
  const vis = visual || {};
  const src = vis.photo?.imageUrl || vis.photo?.src || '';
  const isPhoto = vis.kind === 'photo' && src;
  const fill = vis.fill || INK;
  const fg = vis.fg || PAPER;
  const muted = vis.muted || (fg === PAPER ? 'rgba(250,248,244,0.82)' : 'rgba(10,10,11,0.72)');
  const bg = isPhoto ? photoTileBackground(cssUrl(src), fill) : `background:${fill};`;
  const credit = vis.credit || '';
  const cls = ['tile', extraClass, isPhoto ? 'photo' : ''].filter(Boolean).join(' ');
  const day = date ? `<span class="vs-date">·\u00A0${esc(date)}</span>` : '';
  return `<article class="${cls}" style="${bg}color:${fg}">
    ${emoji ? `<p class="emo">${esc(emoji)}</p>` : ''}
    ${sportLabel ? `<p class="sp">${esc(sportLabel)}</p>` : ''}
    <p class="sc">${esc(score)}</p>
    <p class="win">${esc(winnerName)}</p>
    ${winnerSigle ? `<p class="sg" style="color:${muted}">${esc(winnerSigle)}</p>` : ''}
    <p class="vs" style="color:${muted}">contre ${esc(against)} ${day}</p>
    ${credit ? `<p class="ph-credit">${esc(credit)}</p>` : ''}
  </article>`;
}

export function resultTilePageCss(w, h) {
  const compact = h <= 1350;
  const headH = compact ? 200 : 220;
  const footH = compact ? 180 : 200;
  const heroSc = compact ? 168 : 200;
  return `
.tile-page { background: ${PAPER}; color: ${INK}; }
.tile-page .head { position: absolute; top: 0; left: 0; right: 0; height: ${headH}px; padding: 36px 56px 20px; background: ${PAPER}; z-index: 2; box-sizing: border-box; }
.tile-page .head .row { display: flex; align-items: center; justify-content: space-between; }
.tile-page .head .kicker { margin-top: 18px; font: 700 22px/1.2 Inter, sans-serif; letter-spacing: 0.08em; text-transform: uppercase; color: #b3478f; }
.tile-page .head h1 { margin: 10px 0 0; font: 700 44px/1.2 'Source Serif 4', Georgia, serif; letter-spacing: -0.02em; display: flex; align-items: baseline; gap: 0; }
.tile-page .head h1 .sport-emo { font-family: 'Noto Color Emoji', 'Apple Color Emoji', 'Segoe UI Emoji', sans-serif; font-weight: 400; font-size: 38px; line-height: 1; flex: none; padding-inline-end: 0.2em; }
.tile-page .head .when { margin: 0; font: 700 24px/1.2 Inter, sans-serif; color: ${INK}; text-align: right; max-width: 640px; }
.tile-page .grid { position: absolute; top: ${headH}px; left: 0; right: 0; bottom: ${footH}px; display: grid; gap: 0; }
.g-hero { grid-template-columns: 1fr 1fr; grid-template-rows: 1.2fr 1fr; }
.g-hero .hero { grid-column: 1 / 3; }
.g-22 { grid-template-columns: 1fr 1fr; grid-template-rows: 1fr 1fr; }
.g-23 { grid-template-columns: 1fr 1fr; grid-template-rows: 1fr 1fr 1fr; }
.g-23b { grid-template-columns: repeat(6, 1fr); grid-template-rows: 1.15fr 1fr; }
.g-23b .tile:nth-child(1) { grid-column: 1 / 4; }
.g-23b .tile:nth-child(2) { grid-column: 4 / 7; }
.g-23b .tile:nth-child(3) { grid-column: 1 / 3; }
.g-23b .tile:nth-child(4) { grid-column: 3 / 5; }
.g-23b .tile:nth-child(5) { grid-column: 5 / 7; }
.g-12 { grid-template-columns: 1fr 1fr; grid-template-rows: 1fr; }
.g-full { grid-template-columns: 1fr; grid-template-rows: 1fr; }
.tile { padding: 12px 16px; display: flex; flex-direction: column; justify-content: center; align-items: center; text-align: center; overflow: hidden; box-sizing: border-box; min-width: 0; container-type: inline-size; }
.tile p { margin: 0; max-width: 100%; }
.tile .emo { font-family: 'Noto Color Emoji', 'Apple Color Emoji', 'Segoe UI Emoji', sans-serif; font-size: 40px; line-height: 1; margin: 0 0 4px; }
.tile .sp { font: 700 22px/1.15 Inter, sans-serif; letter-spacing: 0.02em; margin: 0 0 2px; }
.tile .sc { margin: 6px 0 2px; font: 700 108px/0.82 'Source Serif 4', Georgia, serif; letter-spacing: -0.05em; }
.tile .win { font: 700 40px/1.05 'Source Serif 4', Georgia, serif; letter-spacing: -0.02em; }
.tile .sg { margin-top: 2px; font: 600 22px/1.15 Inter, sans-serif; }
.tile .vs { margin-top: 6px; font: 600 22px/1.25 Inter, sans-serif; max-width: 100%; padding: 0 8px; box-sizing: border-box; overflow-wrap: anywhere; font-size: clamp(15px, 4.2cqi, 22px); }
.tile .vs-date { white-space: nowrap; }
.tile .ph-credit { margin-top: 8px; font: 600 16px/1.3 Inter, sans-serif; color: ${PAPER}; text-shadow: 0 1px 4px ${INK}; }
.g-23 .vs, .g-23b .vs { font-size: clamp(15px, 4.4cqi, 20px); }
.g-hero .hero .sc, .g-full .sc { font-size: ${heroSc}px; }
.g-hero .hero .win, .g-full .win { font-size: 56px; }
.g-hero .hero .sp, .g-full .sp { font-size: 26px; }
.g-23 .emo { font-size: 26px; margin-bottom: 2px; }
.g-23 .sp { font-size: 18px; }
.g-23 .sc { font-size: 72px; margin: 4px 0 2px; }
.g-23 .win { font-size: 30px; }
.g-23 .sg { font-size: 18px; }
.g-23b .sc { font-size: 92px; }
.g-23 .ph-credit, .g-23b .ph-credit { font-size: 14px; }
.tile-page .ms-foot { height: ${footH}px; box-sizing: border-box; justify-content: center; padding: 12px 56px 16px; }
`.trim();
}

export { PAPER, INK };

