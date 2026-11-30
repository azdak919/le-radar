// Couverture radar du carrousel des résultats : ondes fines depuis l’émetteur,
// antenne et cornet conservés, sans les barres grasses du logo.
import { createRequire } from 'node:module';
import { SPORT_EMOJI, SPORT_WEIGHT, sportTitle, shortCollege } from './formats.mjs';
import { socialFootHtml, socialFootCss, RESULTS_SOURCE } from './social-foot.mjs';
import { winnerBlipForGame } from './result-tile.mjs';

const require = createRequire(import.meta.url);
const { buildAcronymMap } = require('../institution-labels-lib.js');
const ACRONYMS = buildAcronymMap();

const ORANGE = '#FFAC33';
const INK = '#0A0A0B';
const PAPER = '#faf8f4';
const RESULTS_TITLE = 'Résultats de la semaine';

const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Retire les deux barres orange du pictogramme, garde l’antenne et le cornet. */
export function antennaMarkSvg(raw) {
  return String(raw || '')
    .replace(/<\?xml[^>]*>/, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<path[^>]*fill="#FFAC33"[^>]*>/gi, '')
    .replace('<svg ', '<svg class="antenna-mark" ');
}

function tighter(a, b) {
  return a.margin - b.margin
    || Number(b.uni) - Number(a.uni)
    || b.total - a.total
    || String(b.date).localeCompare(String(a.date));
}

function flagship(list) {
  return [...list].sort(tighter)[0];
}

function enrich(g) {
  return {
    ...g,
    margin: Math.abs(g.A.score - g.B.score),
    total: g.A.score + g.B.score,
    uni: g.sector === 'universitaire',
    sportLabel: sportTitle(g.sport, g.sex),
    emoji: SPORT_EMOJI[g.sport] || '🏅',
  };
}

/** Contacts de la couverture : plus petit écart, universitaire d’abord, plus grande somme, date la plus tardive. */
export function computeCoverContacts(games = []) {
  const all = games.filter(g => g && g.A && g.B && Number.isFinite(g.A.score) && Number.isFinite(g.B.score) && !g.tie).map(enrich);
  const bySport = new Map();
  for (const g of all) {
    if (!bySport.has(g.sport)) bySport.set(g.sport, []);
    bySport.get(g.sport).push(g);
  }
  const sports = [...bySport.keys()].sort((a, b) => (SPORT_WEIGHT[b] ?? 0) - (SPORT_WEIGHT[a] ?? 0));
  const contacts = [];
  for (const sport of sports) {
    const list = bySport.get(sport);
    const min = Math.min(...list.map(g => g.margin));
    const atMin = list.filter(g => g.margin === min);
    const sexesAtMin = [...new Set(atMin.map(g => g.sex))];
    if (sexesAtMin.length > 1 && atMin.length >= 2) {
      for (const sex of ['F', 'M', 'H'].filter(s => sexesAtMin.includes(s))) {
        contacts.push(flagship(list.filter(g => g.sex === sex)));
      }
    } else {
      contacts.push(flagship(list));
    }
  }
  return contacts.slice(0, 4);
}


function coverSector(g) {
  return g.sector || (g.uni ? 'universitaire' : 'collegial');
}

/** « Martlets (McGill) » : sigle officiel à l’université, nom court déjà connu au collégial. Rien n’est inventé. */
function coverSideLabel(side, sector) {
  const name = side?.name || side?.nick || '';
  if (sector === 'universitaire') {
    const full = side.full || side.instName || side.fullName || '';
    const stripped = String(full).replace(/\s+[—–-]\s+.*$/, '').replace(/\s*\([^)]*\)\s*$/, '').trim();
    const sig = ACRONYMS[full] || ACRONYMS[stripped] || side.sigle || '';
    if (sig && name && sig.toLowerCase() !== name.toLowerCase()) return `${name} (${sig})`;
    return name;
  }
  const school = (side.sigle && ![name].filter(Boolean).map(s => s.toLowerCase()).includes(String(side.sigle).toLowerCase()) ? side.sigle : '')
    || shortCollege(side.full || side.instName || side.fullName || '')
    || '';
  if (school && name && school.toLowerCase() !== name.toLowerCase()) return `${name} (${school})`;
  return name;
}


/** Métriques de couverture : un seul contrat pour le HTML, le point et les tests. */
export const COVER_METRICS = {
  inset: 56,
  blipOuterR: 26,
  blipInnerR: 13,
  blipGap: 20,
  maskPad: 16,
  scoreSize: 124,
  scoreLh: 0.84,
  kickerSize: 22,
  kickerLh: 1.1,
  nameSize: 24,
  nameLh: 1.2,
  nameLines: 2,
  nameGap: 6,
  emoReserve: 40,
  footerReserve: 200,
  titleGap: 28,
};

export function estimateTextWidth(text, fontPx, em = 0.62) {
  return Math.ceil(String(text || '').length * fontPx * em + fontPx * 0.2);
}

export function boxesOverlap(a, b, pad = 0) {
  return a.x < b.x + b.w + pad && a.x + a.w + pad > b.x
    && a.y < b.y + b.h + pad && a.y + a.h + pad > b.y;
}

export function contactMetrics(g) {
  const sector = coverSector(g);
  const aLab = coverSideLabel(g.A, sector);
  const bLab = coverSideLabel(g.B, sector);
  const score = `${g.A.score}–${g.B.score}`;
  const kicker = g.sportLabel || sportTitle(g.sport, g.sex) || '';
  const m = COVER_METRICS;
  const kickerH = m.kickerSize * m.kickerLh;
  const scoreH = m.scoreSize * m.scoreLh;
  const namesH = m.nameGap + m.nameSize * m.nameLh * m.nameLines;
  const w = Math.max(
    estimateTextWidth(score, m.scoreSize, 0.68),
    m.emoReserve + estimateTextWidth(kicker, m.kickerSize, 0.58),
    estimateTextWidth(aLab, m.nameSize, 0.58),
    estimateTextWidth(bLab, m.nameSize, 0.58),
  );
  return { w, h: kickerH + scoreH + namesH, kickerH, scoreH, namesH, aLab, bLab, score, kicker };
}

/**
 * Place les blocs à droite, empilés dans des créneaux égaux (indépendant des scores).
 * Le point est toujours à gauche du bloc, à blipGap du bord du texte.
 */
export function layoutCoverClusters(contacts = [], w = 1080, h = 1440) {
  const m = COVER_METRICS;
  const n = contacts.length;
  const titleTop = h === 1350 ? 108 : 118;
  const line = h === 1350 ? 66 : 72;
  const titleH = line * 0.95 * 3 + 22 + 28;
  const contentTop = titleTop + titleH + m.titleGap;
  const contentBottom = h - m.footerReserve;
  const slots = Math.max(n, 1);
  const slotH = (contentBottom - contentTop) / slots;
  const clusters = [];
  for (let i = 0; i < n; i++) {
    const g = contacts[i];
    const met = contactMetrics(g);
    const ty = contentTop + i * slotH + Math.max(0, (slotH - met.h) / 2);
    const textRight = w - m.inset;
    const textLeft = textRight - met.w;
    const text = { kind: 'text', x: textLeft, y: ty, w: met.w, h: met.h, i };
    const blipSize = m.blipOuterR * 2;
    const blipCx = textLeft - m.blipGap - m.blipOuterR;
    const blipCy = ty + met.kickerH + met.scoreH / 2;
    const blip = {
      kind: 'blip',
      x: blipCx - m.blipOuterR,
      y: blipCy - m.blipOuterR,
      w: blipSize,
      h: blipSize,
      cx: blipCx,
      cy: blipCy,
      i,
    };
    clusters.push({ g, met, text, blip, ty, textRight });
  }
  return { clusters, contentTop, contentBottom, slotH, w, h };
}

/** Lève si une boîte de texte croise un point ou un autre bloc. */
export function assertCoverLayoutClear(layout) {
  const { clusters } = layout;
  const texts = clusters.map(c => c.text);
  const blips = clusters.map(c => c.blip);
  for (let i = 0; i < texts.length; i++) {
    for (let j = i + 1; j < texts.length; j++) {
      if (boxesOverlap(texts[i], texts[j])) {
        throw new Error(`bloc de texte ${i} croise le bloc ${j}`);
      }
    }
    for (let j = 0; j < blips.length; j++) {
      if (boxesOverlap(texts[i], blips[j])) {
        throw new Error(`bloc de texte ${i} croise le point ${j}`);
      }
    }
    const gap = clusters[i].text.x - (clusters[i].blip.x + clusters[i].blip.w);
    if (gap < COVER_METRICS.blipGap - 0.51) {
      throw new Error(`écart point–texte ${i} trop petit : ${gap}`);
    }
  }
  return true;
}

export function radarCoverCss(w, h) {
  const inset = 56;
  return `
${socialFootCss({ align: 'start', inset })}
.radar-cover { background: ${INK}; color: ${PAPER}; }
.radar-cover .top { position: absolute; top: 36px; left: ${inset}px; right: ${inset}px; display: flex; align-items: center; justify-content: space-between; z-index: 5; }
.radar-cover .top .brand { display: flex; align-items: center; gap: 14px; }
.radar-cover .top .brand img { width: 44px; height: 44px; border-radius: 10px; background: #1c1c1e; box-shadow: 0 0 0 2px rgba(250,248,244,0.45); }
.radar-cover .top .brand span { font-family: 'Source Serif 4', Georgia, serif; font-weight: 700; font-size: 30px; letter-spacing: -0.02em; color: ${PAPER}; }
.radar-cover .when-top { font: 700 26px/1.2 Inter, sans-serif; color: ${PAPER}; letter-spacing: 0; text-align: right; text-shadow: 0 1px 0 ${INK}, 0 0 14px ${INK}; max-width: 640px; margin: 0; }
.radar-cover .title { position: absolute; left: ${inset}px; top: ${h === 1350 ? 108 : 118}px; z-index: 5; width: 500px; }
.radar-cover .title h1 { margin: 0; font: 700 ${h === 1350 ? 66 : 72}px/0.95 'Source Serif 4', Georgia, serif; letter-spacing: -0.03em; color: ${PAPER}; }
.radar-cover .title .glide { margin-top: 22px; font: 700 28px/1 Inter, sans-serif; color: ${ORANGE}; }
.radar-cover .radar { position: absolute; inset: 0; z-index: 1; }
.radar-cover .antenna { position: absolute; z-index: 2; pointer-events: none; }
.radar-cover .antenna-mark { width: 100%; height: 100%; display: block; overflow: visible; }
.radar-cover .ms-foot { padding-bottom: 20px; }
.radar-cover .title { background: ${INK}; box-shadow: 0 0 0 12px ${INK}; border-radius: 8px; }
.radar-cover .when-top { background: ${INK}; box-shadow: 0 0 0 10px ${INK}; border-radius: 6px; }
.radar-cover .contact { position: absolute; z-index: 4; display: flex; flex-direction: row; align-items: flex-start; column-gap: 20px; width: auto; max-width: 560px; }
.radar-cover .contact .blip { flex: none; display: block; }
.radar-cover .contact-text { background: ${INK}; box-shadow: 0 0 0 16px ${INK}; border-radius: 10px; }
.radar-cover .contact p { margin: 0; }
.radar-cover .contact .k { display: flex; align-items: baseline; justify-content: flex-end; gap: 10px; font: 700 22px/1.1 Inter, sans-serif; color: ${ORANGE}; text-shadow: 0 1px 0 ${INK}, 0 0 16px ${INK}, 0 0 28px ${INK}; }
.radar-cover .contact .k .k-emo { font-family: 'Noto Color Emoji', 'Apple Color Emoji', 'Segoe UI Emoji', sans-serif; font-weight: 400; font-size: 22px; line-height: 1; flex: none; padding-inline-end: 10px; }
.radar-cover .contact .s { margin-top: 0; font: 700 124px/0.84 'Source Serif 4', Georgia, serif; letter-spacing: -0.05em; color: ${PAPER}; text-shadow: 0 3px 0 ${INK}, 0 0 18px ${INK}, 0 0 36px ${INK}; }
.radar-cover .contact .n { margin-top: 6px; font: 600 24px/1.2 Inter, sans-serif; color: #f0ebe3; text-shadow: 0 1px 0 ${INK}, 0 0 16px ${INK}, 0 0 28px ${INK}; }
.radar-cover .contact .n span { display: block; }
`.trim();
}

export function radarCoverHtml(model, w, h, { title = RESULTS_TITLE, when = '', glide = 'glissez →' } = {}) {
  const sy = h / 1440;
  const ant = 500;
  const antLeft = -18;
  const antBottom = Math.max(132, Math.round(148 * sy));
  const antTop = h - antBottom - ant;
  const hornX = 711.416, hornY = 377.96;
  const ox = antLeft + hornX / 1024 * ant;
  const oy = antTop + hornY / 1024 * ant;
  const aStart = -8, aEnd = 100;

  const toXY = (ang, r) => {
    const rad = (ang - 90) * Math.PI / 180;
    return [ox + r * Math.cos(rad), oy + r * Math.sin(rad)];
  };
  const arcPath = (r, a1, a2) => {
    const [x1, y1] = toXY(a1, r);
    const [x2, y2] = toXY(a2, r);
    return `M ${x1.toFixed(1)} ${y1.toFixed(1)} A ${r.toFixed(1)} ${r.toFixed(1)} 0 0 1 ${x2.toFixed(1)} ${y2.toFixed(1)}`;
  };

  const radii = [36, 100, 200, 360, 520, 700, 900, 1120, 1360, 1620];
  const rings = radii.map((r, i) => {
    const t = i / (radii.length - 1);
    return { r, sw: 6 - t * 4.5, op: 0.92 - t * 0.32 };
  });
  const arcs = rings.map(({ r, sw, op }) =>
    `<path d="${arcPath(r, aStart, aEnd)}" fill="none" stroke="${ORANGE}" stroke-width="${sw.toFixed(2)}" stroke-opacity="${op.toFixed(3)}" stroke-linecap="round"/>`
  ).join('');

  const games = [...(model.uni || []), ...(model.coll || []), ...(model.games || [])];
  const pool = (model.uni || model.coll)
    ? [...(model.uni || []), ...(model.coll || [])]
    : games;
  const contacts = computeCoverContacts(pool);
  const layout = layoutCoverClusters(contacts, w, h);
  const m = COVER_METRICS;

  const cards = layout.clusters.map(({ g, met, ty }) => {
    const bp = winnerBlipForGame(g);
    const blipMt = met.kickerH + met.scoreH / 2 - m.blipOuterR;
    return `<div class="contact" style="right:${m.inset}px;top:${ty.toFixed(1)}px;text-align:right;">
    <svg class="blip" width="${m.blipOuterR * 2}" height="${m.blipOuterR * 2}" viewBox="0 0 ${m.blipOuterR * 2} ${m.blipOuterR * 2}" aria-hidden="true" style="margin-top:${blipMt.toFixed(1)}px;">
      <circle cx="${m.blipOuterR}" cy="${m.blipOuterR}" r="16" fill="${INK}"/>
      <circle cx="${m.blipOuterR}" cy="${m.blipOuterR}" r="${m.blipInnerR}" fill="${bp.fill}"/>
      <circle cx="${m.blipOuterR}" cy="${m.blipOuterR}" r="${m.blipInnerR}" fill="none" stroke="${PAPER}" stroke-width="2" stroke-opacity="0.92"/>
      <circle cx="${m.blipOuterR}" cy="${m.blipOuterR}" r="${m.blipOuterR}" fill="none" stroke="${bp.fill}" stroke-width="2.5" stroke-opacity="0.9"/>
    </svg>
    <div class="contact-text">
      <p class="k"><span class="k-emo" aria-hidden="true">${g.emoji}</span><span class="k-lab">${esc(g.sportLabel)}</span></p>
      <p class="s">${esc(met.score)}</p>
      <p class="n"><span>${esc(met.aLab)}</span><span>${esc(met.bLab)}</span></p>
    </div>
  </div>`;
  }).join('');

  const weekTitle = title === RESULTS_TITLE || title === 'Résultats de la semaine';
  const weekendTitle = title === 'Résultats de la fin de semaine';
  const h1Inner = weekTitle
    ? 'Résultats<br/>de la<br/>semaine'
    : weekendTitle
      ? 'Résultats<br/>de la<br/>fin de semaine'
      : esc(title);
  const h1Attr = (weekTitle || weekendTitle) ? ` aria-label="${esc(title || RESULTS_TITLE)}"` : '';

  return `<div class="page radar-cover" style="width:${w}px;height:${h}px">
  <svg class="radar" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" aria-hidden="true" shape-rendering="geometricPrecision">
    ${arcs}
  </svg>
  <div class="antenna" style="left:${antLeft}px;top:${antTop}px;width:${ant}px;height:${ant}px;">ANTENNA_MARK_SVG</div>
  <div class="top"><div class="brand"><img src="ICON_SRC" alt="" /><span>LE\u2011RADAR.ca</span></div><p class="when-top">${esc(when)}</p></div>
  <div class="title"><h1${h1Attr}>${h1Inner}</h1><p class="glide">${esc(glide)}</p></div>
  ${cards}
  ${socialFootHtml({ iconSrc: 'ICON_SRC', dataSource: RESULTS_SOURCE, tone: 'ink', clear: true })}
</div>`;
}
