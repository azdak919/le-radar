/**
 * Listes de matchs lisibles : logique commune aux stories « Résultats récents » / « Prochains matchs » / « Aussi aujourd'hui »
 * (scripts/social/match-story-lib.mjs, PR 609) et aux pages sport du carrousel de la revue (scripts/revue/revue-linkedin.js).
 * CommonJS pour être lu par les deux (le carrousel est un module CommonJS, la story un module ES).
 * 30 nov. 2026 (Charles : « mélangeant et illisible ») : regroupement par jour, ordre chronologique, au plus LIST_PER_PAGE
 * matchs par image (pagination plutôt que tasser), sous-titre exact (les jours réellement montrés).
 */
'use strict';

const LIST_PER_PAGE = 5;
const FR_DAYS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
const FR_MONTHS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const cap = (s) => String(s || '').replace(/^./, (c) => c.toUpperCase());

/** « jeudi 12 novembre » (jour civil, même règle que scripts/social/une-lib.mjs → frDay). */
function frDay(ymd) {
  const [y, m, d] = String(ymd).split('-').map(Number), wd = new Date(Date.UTC(y, m - 1, d, 12)).getUTCDay();
  return `${FR_DAYS[wd]} ${d === 1 ? '1er' : d} ${FR_MONTHS[m - 1]}`;
}
/** « 19 h », « 19 h 30 » (même règle que une-lib.mjs → frHour). */
const frHour = (t) => { const m = String(t || '').trim().match(/^(\d{1,2})(?::(\d{2}))?$/); if (!m) return ''; const min = Number(m[2] || 0); return `${Number(m[1])} h${min ? ' ' + String(min).padStart(2, '0') : ''}`; };

/** « Basketball (F) » → « Basketball féminin » ; (H) → masculin ; voile sans catégorie → mixte (flottes mixtes). */
function sportLabelFr(label, sportKey = '') {
  const s = String(label || '').trim();
  const m = s.match(/^(.*?)\s*\((F|H|M|mixte)\)$/i);
  if (m) return `${m[1]} ${{ f: 'féminin', h: 'masculin', m: 'masculin', mixte: 'mixte' }[m[2].toLowerCase()]}`;
  return sportKey === 'sailing' && !/mixte/i.test(s) ? `${s} mixte` : s;
}

const chronoKey = (x) => `${x.date || ''}T${/^\d{1,2}:\d{2}/.test(String(x.time || '')) ? String(x.time).padStart(5, '0') : '99:99'}`;
/** Tri chronologique (desc : du plus récent au plus ancien). Stable : à égalité, l'ordre de popularité reste. */
const chronological = (list, { desc = false } = {}) => [...list].sort((a, b) => (desc ? chronoKey(b).localeCompare(chronoKey(a)) : chronoKey(a).localeCompare(chronoKey(b))));

/** Découpe en pages équilibrées d'au plus `perPage` (9 → 5 + 4, 10 → 5 + 5, 11 → 4 + 4 + 3). */
function paginate(items, perPage = LIST_PER_PAGE) {
  if (!items.length) return [];
  const n = Math.ceil(items.length / Math.max(1, perPage)), out = [];
  for (let i = 0, from = 0; i < n; i++) { const size = Math.ceil((items.length - from) / (n - i)); out.push(items.slice(from, from + size)); from += size; }
  return out;
}

/** « 27 novembre », « 1er décembre » (sans jour de la semaine). */
const dayMonth = (ymd) => { const d = new Date(`${ymd}T12:00:00Z`); const n = d.getUTCDate(); return `${n === 1 ? '1er' : n}\u00a0${FR_MONTHS[d.getUTCMonth()]}`; };
/** Période réellement couverte : « Vendredi 27 novembre », « Du 27 au 29 novembre », « Du 28 novembre au 2 décembre ». */
function dayRange(from, to) {
  if (!from) return '';
  if (!to || to === from) return cap(frDay(from));
  const same = from.slice(0, 7) === to.slice(0, 7), f = dayMonth(from);
  return `Du ${same ? f.split('\u00a0')[0] : f} au ${dayMonth(to)}`;
}

/** Équipe et sigle entre parenthèses (« Carabins (UdeM) ») ; trait d'union insécable : jamais coupé au tiret. */
const teamLabel = (z) => (z?.inst && z.inst !== z.name ? `${z.name} (${String(z.inst).replace(/-/g, '\u2011')})` : String(z?.name || ''));

module.exports = { LIST_PER_PAGE, FR_MONTHS, cap, frDay, frHour, sportLabelFr, chronological, paginate, dayMonth, dayRange, teamLabel };
