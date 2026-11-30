// Carrousel « Résultats de la semaine » (lundi–dimanche).
// Visuel : tous les matchs universitaires + tous les matchs collégiaux D1, en tuiles v3
// (couleur de l’institution gagnante ou photo du même match, crédit 📸).
// Texte des publications : toujours publishedModel / selectResults (inchangé).
// Genre en toutes lettres. Sigles officiels : institution-labels-lib, jamais inventés.
// Pas de formule « Chez les … » sur les tuiles.
import { createRequire } from 'node:module';
import { SPORT_EMOJI, SPORT_WEIGHT, sportTitle, weekendWindow, collectGames, shortCollege, compactSchool } from './formats.mjs';
import { socialFootHtml, socialFootCss, RESULTS_SOURCE, RADIO_SCHEDULE_SOURCE } from './social-foot.mjs';
import { winnerBlipPaint } from './winner-blip.mjs';
import { radarCoverHtml, radarCoverCss, antennaMarkSvg, computeCoverContacts, layoutCoverClusters, assertCoverLayoutClear, boxesOverlap, COVER_METRICS } from './formats-carousel-cover.mjs';
import { tileVisual, winnerPaint, brandColorFor, resultTileHtml, resultTilePageCss, tileDate, PHOTO_TILE_VEIL } from './result-tile.mjs';
import { harvestStudentSportPhotos, matchPhotoForGame } from './student-sport-photos.mjs';
import { collectRadioSportsWeek, RADIO_PAGE_TITLE, RADIO_PAGE_KICKER, carouselPublishAt, officialShowUrls } from './radio-sports-week.mjs';

const require = createRequire(import.meta.url);
const qrcodegen = require('../vendor/qrcodegen-v1.8.0.js');
const { buildAcronymMap } = require('../institution-labels-lib.js');
const ACRONYMS = buildAcronymMap();

export const SIZES = { '3x4': { w: 1080, h: 1440, budget: 1120 }, '4x5': { w: 1080, h: 1350, budget: 1030 } };
export const ICON_ASSET = 'assets/icon-512.png';
export const RESULTS_TITLE = 'Résultats de la semaine';
export const RESULTS_URL = 'le-radar.ca/sports';
export const GLIDE = 'glissez →';
export const SLOGAN = 'Journaux, radios et sports étudiants du Québec, réunis au même endroit';
export const KICKER = 'Sport étudiant';

const COPYLEFT = '<span class="cl" aria-label="copyleft">©</span>';
export { RESULTS_SOURCE, RADIO_SCHEDULE_SOURCE, collectRadioSportsWeek, RADIO_PAGE_TITLE, RADIO_PAGE_KICKER, carouselPublishAt, officialShowUrls, winnerBlipPaint, tileVisual, winnerPaint, brandColorFor, harvestStudentSportPhotos, matchPhotoForGame, antennaMarkSvg, computeCoverContacts, radarCoverHtml, layoutCoverClusters, assertCoverLayoutClear, boxesOverlap, COVER_METRICS, resultTileHtml, resultTilePageCss, tileDate, PHOTO_TILE_VEIL, compactSchool };
/** @deprecated préférer socialFootHtml / RESULTS_SOURCE : le pied partagé des visuels sociaux. */
export const CREDITS_SPORT = `<span class="nowrap">${RESULTS_SOURCE}</span><br /><span class="nowrap">Projet indépendant, sans affiliation · Mise en page ${COPYLEFT}\u00A0Azdak CC\u00A0BY\u00A04.0.</span>`;

const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Sigle officiel d’un établissement universitaire ; cégep : déjà le nom court, on n’invente rien. */
export function officialSigle(side, sector) {
  if (sector !== 'universitaire') return '';
  const full = side.full || side.instName || '';
  const stripped = String(full).replace(/\s+[—–-]\s+.*$/, '').replace(/\s*\([^)]*\)\s*$/, '').trim();
  return ACRONYMS[full] || ACRONYMS[stripped] || side.sigle || '';
}

export function displaySide(side, sector) {
  if (sector !== 'universitaire') {
    // Surnom de l’équipe, puis nom court déjà dans les données (shortCollege / sigle fourni). On n’invente aucun sigle.
    const nick = side.nick || '';
    const school = compactSchool((side.sigle && ![nick, side.name].filter(Boolean).map(s => s.toLowerCase()).includes(side.sigle.toLowerCase()) ? side.sigle : '')
      || shortCollege(side.full || side.instName || '')
      || '');
    const team = nick || (side.name && side.name.toLowerCase() !== school.toLowerCase() ? side.name : '') || school;
    if (school && team && school.toLowerCase() !== team.toLowerCase()) return { name: team, sigle: school, label: `${team} (${school})` };
    return { name: team, sigle: '', label: team };
  }
  const name = side.name || side.nick || '';
  const sigle = officialSigle(side, sector);
  if (sigle && name && sigle.toLowerCase() !== name.toLowerCase()) return { name, sigle, label: `${name} (${sigle})` };
  return { name, sigle, label: name || sigle };
}

/** Tous les universitaires + tous les collégiaux D1, dans l’ordre du carrousel (poids du sport, sexe, date). */
export function carouselGames(games = []) {
  const sort = (a, b) => (SPORT_WEIGHT[b.sport] ?? 0) - (SPORT_WEIGHT[a.sport] ?? 0)
    || String(a.sex || '').localeCompare(String(b.sex || ''))
    || String(a.date).localeCompare(String(b.date))
    || String(a.key).localeCompare(String(b.key));
  const uni = games.filter(g => g.sector === 'universitaire').sort(sort);
  const coll = games.filter(g => g.sector !== 'universitaire' && g.division === 'D1').sort(sort);
  const listed = uni.length + coll.length;
  return { uni, coll, otherCount: Math.max(0, games.length - listed) };
}

export function weekendCarouselModel(sportsData, now = Date.now(), cfg = {}) {
  const win = weekendWindow(now, { sundayFromHour: cfg.prepare?.fromHour ?? null });
  const { games, rejected } = collectGames(sportsData.teams, win);
  const newsItems = Array.isArray(cfg.photos) ? null
    : (Array.isArray(sportsData.news) ? sportsData.news
      : Array.isArray(sportsData.news?.items) ? sportsData.news.items
      : Array.isArray(cfg.news) ? cfg.news
      : Array.isArray(cfg.news?.items) ? cfg.news.items
      : []);
  const photos = Array.isArray(cfg.photos) ? cfg.photos
    : harvestStudentSportPhotos(newsItems, {
      seeds: cfg.seeds || sportsData.seeds || [],
      since: win.start,
      until: win.end,
    });
  const radio = collectRadioSportsWeek({
    list: cfg.radioShows,
    schedules: cfg.radioSchedules,
    stations: cfg.radioStations,
    now,
    sundayFromHour: cfg.prepare?.fromHour ?? null,
    cfg,
    network: cfg.network,
    publishAt: cfg.publishAt,
  });
  return { window: win, ...carouselGames(games), rejected, games, photos, radio };
}

export function groupGames(list) {
  const map = new Map();
  for (const g of list) {
    const k = `${g.sport}|${g.sex || ''}`;
    if (!map.has(k)) map.set(k, { sport: g.sport, sex: g.sex, games: [] });
    map.get(k).games.push(g);
  }
  return [...map.values()];
}

export function longWeekendLabel(start, end) {
  const part = (iso, { weekday = true, month = true, year = false } = {}) => {
    const [y, m, d] = String(iso).split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d, 12));
    const opts = { timeZone: 'UTC' };
    if (weekday) opts.weekday = 'long';
    opts.day = 'numeric';
    if (month) opts.month = 'long';
    if (year) opts.year = 'numeric';
    return new Intl.DateTimeFormat('fr-CA', opts).format(dt);
  };
  const [ys, ms] = start.split('-'), [ye, me] = end.split('-');
  if (ys === ye && ms === me) return `${part(start, { month: false })} au ${part(end, { year: true })}`;
  if (ys === ye) return `${part(start)} au ${part(end, { year: true })}`;
  return `${part(start, { year: true })} au ${part(end, { year: true })}`;
}

export function shortDate(iso) {
  const [y, m, d] = String(iso).split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d, 12));
  return new Intl.DateTimeFormat('fr-CA', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' }).format(dt);
}

/** Emojis officiels (SPORT_EMOJI) des sports présents, dans l’ordre de poids du Radar. */
export function coverSportEmojis(model = {}) {
  const seen = new Set();
  for (const g of [...(model.uni || []), ...(model.coll || [])]) {
    if (g?.sport) seen.add(g.sport);
  }
  return [...seen]
    .sort((a, b) => (SPORT_WEIGHT[b] ?? 0) - (SPORT_WEIGHT[a] ?? 0) || String(a).localeCompare(String(b)))
    .map(s => SPORT_EMOJI[s])
    .filter(Boolean);
}

export function coverLead({ uni, coll, otherCount }) {
  const u = `${uni.length} résultat${uni.length > 1 ? 's' : ''} U SPORTS`;
  const c = coll.length ? ` et ${coll.length} résultat${coll.length > 1 ? 's' : ''} RSEQ collégial D1` : '';
  const rest = otherCount > 0 ? ` Tous les autres résultats : ${RESULTS_URL}.` : ` Tous les résultats : ${RESULTS_URL}.`;
  return `${u}${c}.${rest}`;
}


const LAYOUT_CLASS = { hero2: 'g-hero', '2x2': 'g-22', '2x3': 'g-23', '2+3': 'g-23b', '1x2': 'g-12', full: 'g-full' };

export function layoutForCount(n) {
  if (n >= 6) return '2x3';
  if (n === 5) return '2+3';
  if (n === 4) return '2x2';
  if (n === 3) return 'hero2';
  if (n === 2) return '1x2';
  return 'full';
}

function packCounts(n, dense) {
  const pages = [];
  let rest = n;
  while (rest > 0) {
    let take;
    if (dense) {
      if (rest === 7) take = 5;
      else if (rest >= 6) take = 6;
      else take = rest;
    } else {
      if (rest === 7) take = 4;
      else if (rest === 6) take = 4;
      else if (rest === 5) take = 5;
      else if (rest >= 4) take = 4;
      else take = rest;
    }
    pages.push(take);
    rest -= take;
  }
  return pages;
}

function tighterGame(a, b) {
  return Math.abs(a.A.score - a.B.score) - Math.abs(b.A.score - b.B.score)
    || (b.A.score + b.B.score) - (a.A.score + a.B.score)
    || String(b.date).localeCompare(String(a.date));
}

function withFlagshipFirst(games, layout) {
  if (layout !== 'hero2' || games.length < 2) return games;
  const flag = [...games].sort(tighterGame)[0];
  return [flag, ...games.filter(g => g !== flag)];
}

function groupTitle(sport, sex, mixed) {
  return sportTitle(sport, mixed ? '' : sex);
}

/**
 * Pages de tuiles : ligue (U SPORTS, puis RSEQ collégial), puis sport.
 * À l’université, on sépare les sexes si chacun a au moins 3 matchs (titre avec le genre) ;
 * sinon le titre est le nom du sport et le genre reste sur la tuile.
 * On évite de laisser un match seul quand on peut remplir 2+3, 1x2 ou hero2.
 */
export function paginateTilePages(uni = [], coll = []) {
  const pages = [];
  const emit = (list, level, dense) => {
    if (!list.length) return;
    const bySport = new Map();
    for (const g of list) {
      if (!bySport.has(g.sport)) bySport.set(g.sport, []);
      bySport.get(g.sport).push(g);
    }
    const sports = [...bySport.keys()].sort((a, b) => (SPORT_WEIGHT[b] ?? 0) - (SPORT_WEIGHT[a] ?? 0) || String(a).localeCompare(String(b)));
    for (const sport of sports) {
      const games = bySport.get(sport);
      const sexes = [...new Set(games.map(g => g.sex).filter(Boolean))];
      const chunks = [];
      if (!dense && sexes.length > 1 && sexes.every(s => games.filter(g => g.sex === s).length >= 3)) {
        for (const sex of ['F', 'M', 'H'].filter(s => sexes.includes(s))) {
          chunks.push({ games: games.filter(g => g.sex === sex), sex, mixed: false });
        }
      } else {
        const only = sexes.length === 1 ? sexes[0] : '';
        chunks.push({ games, sex: only, mixed: sexes.length > 1 });
      }
      for (const ch of chunks) {
        let rest = ch.games;
        for (const take of packCounts(rest.length, dense)) {
          const slice = withFlagshipFirst(rest.slice(0, take), layoutForCount(take));
          rest = rest.slice(take);
          pages.push({
            level,
            sport: groupTitle(sport, ch.sex, ch.mixed),
            sportKey: sport,
            sex: ch.mixed ? '' : ch.sex,
            emoji: SPORT_EMOJI[sport] || '🏅',
            games: slice,
            layout: layoutForCount(slice.length),
          });
        }
      }
    }
  };
  emit(uni, 'U SPORTS', false);
  emit(coll, 'RSEQ collégial', true);
  return pages;
}

/** @deprecated préférer paginateTilePages : conservé pour les appels qui attendent encore un budget en px. */
export function paginateList(uni, coll, _perPage) {
  return paginateTilePages(uni, coll);
}

/** En gardant toujours la couverture en premier et la finale en dernier quand on tronque (limites de 4 images). */
export function truncateCarousel(pages, max) {
  if (!pages?.length) return [];
  if (pages.length <= max) return pages;
  if (max <= 1) return [pages[0]];
  const last = pages[pages.length - 1];
  if (max === 2) return [pages[0], last];
  const radioIdx = pages.findIndex((p) => p && p.kind === 'radio');
  const hasRadio = radioIdx > 0 && radioIdx < pages.length - 1;
  if (hasRadio) {
    const tiles = pages.slice(1, radioIdx);
    const room = max - 3;
    if (room <= 0) return [pages[0], pages[radioIdx], last];
    return [pages[0], ...tiles.slice(0, room), pages[radioIdx], last];
  }
  return [pages[0], ...pages.slice(1, -1).slice(0, max - 2), last];
}

export function planPages(model, sizeKey) {
  const { w, h, budget } = SIZES[sizeKey];
  const { uni, coll, otherCount } = model;
  const content = paginateTilePages(uni, coll);
  const radio = model.radio?.shows?.length ? model.radio : null;
  return { w, h, budget, content, radio, total: content.length + 2 + (radio ? 1 : 0), uni, coll, otherCount };
}

function tileSides(g) {
  const winner = g.tie ? g.A : (g.A.score >= g.B.score ? g.A : g.B);
  const loser = winner === g.A ? g.B : g.A;
  const w = displaySide(winner, g.sector);
  const l = displaySide(loser, g.sector);
  const against = l.sigle && l.sigle.toLowerCase() !== String(l.name).toLowerCase()
    ? `${l.name} (${l.sigle})`
    : (l.label || l.name);
  return {
    winner, loser, w, l,
    score: `${winner.score}–${loser.score}`,
    winnerName: w.name || w.label,
    winnerSigle: w.sigle && w.sigle.toLowerCase() !== String(w.name).toLowerCase() ? w.sigle : '',
    against,
  };
}

function tileForGame(g, { photos = [], extraClass = '' } = {}) {
  const sides = tileSides(g);
  return resultTileHtml({
    visual: tileVisual(g, { photos }),
    score: sides.score,
    winnerName: sides.winnerName,
    winnerSigle: sides.winnerSigle,
    against: sides.against,
    date: tileDate(g.date),
    sportLabel: sportTitle(g.sport, g.sex),
    emoji: SPORT_EMOJI[g.sport] || '🏅',
    extraClass,
  });
}

function brandBar() {
  return `<div class="top"><div class="brand"><img src="ICON_SRC" alt="" /><span>LE\u2011RADAR.ca</span></div></div>`;
}

function foot({ sm = false, tone = 'paper' } = {}) {
  return socialFootHtml({ iconSrc: 'ICON_SRC', dataSource: RESULTS_SOURCE, tone });
}

export function pageCss(w, h) {
  return `
@font-face { font-family: 'Source Serif 4'; src: url(FONT_SERIF_700) format('woff2'); font-weight: 700; font-style: normal; }
@font-face { font-family: 'Source Serif 4'; src: url(FONT_SERIF_600) format('woff2'); font-weight: 600; font-style: normal; }
@font-face { font-family: 'Inter'; src: url(FONT_SANS_400) format('woff2'); font-weight: 400; font-style: normal; }
@font-face { font-family: 'Inter'; src: url(FONT_SANS_600) format('woff2'); font-weight: 600; font-style: normal; }
@font-face { font-family: 'Inter'; src: url(FONT_SANS_700) format('woff2'); font-weight: 700; font-style: normal; }
@font-face { font-family: 'Noto Color Emoji'; src: url(FONT_EMOJI) format('truetype'); font-weight: 400; font-style: normal; }
html, body { margin: 0; padding: 0; width: ${w}px; height: ${h}px; background: #faf8f4; }
.page { position: relative; width: ${w}px; height: ${h}px; overflow: hidden; color: #111; font-family: Inter, system-ui, sans-serif; background: #faf8f4; }
.cl { display: inline-block; transform: scaleX(-1); }
.nowrap { white-space: nowrap; }
.top { position: absolute; top: 36px; left: 64px; right: 64px; display: flex; align-items: center; justify-content: space-between; }
.brand { display: flex; align-items: center; gap: 14px; }
.brand img { width: 44px; height: 44px; border-radius: 10px; }
.brand span { font-family: 'Source Serif 4', Georgia, serif; font-weight: 700; font-size: 30px; letter-spacing: -0.02em; }
${socialFootCss({ align: 'start', inset: 64 })}
.credits { margin: 0; font: 400 20px/1.35 Inter, sans-serif; color: #555; }
.credits.sm { font-size: 18px; }
.kicker { font: 700 26px/1.2 Inter, sans-serif; color: #b3478f; letter-spacing: 0.04em; text-transform: uppercase; }
.cover-main { position: absolute; left: 64px; right: 64px; top: 160px; }
.cover-main h1 { margin: 0; font-family: 'Source Serif 4', Georgia, serif; font-weight: 700; font-size: ${h === 1350 ? 72 : 78}px; line-height: 1.05; letter-spacing: -0.02em; }
.cover-main .when { margin: 18px 0 0; font: 700 36px/1.3 Inter, sans-serif; color: #0A0A0B; }
.cover-main .slogan { margin: 28px 0 0; font: 400 28px/1.4 Inter, sans-serif; color: #333; max-width: 900px; }
.cover-main .lead { margin: 36px 0 0; font: 600 28px/1.35 Inter, sans-serif; }
.cover-main .glide { margin: 22px 0 0; font: 600 28px/1.3 Inter, sans-serif; }
.cover-brand { position: absolute; left: 64px; right: 64px; top: ${h === 1350 ? 680 : 740}px; bottom: 180px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 22px; }
.cover-brand .sports-line { margin: 0; font-size: ${h === 1350 ? 44 : 48}px; letter-spacing: 0.28em; line-height: 1; }
.cover-brand .cover-mark { width: ${h === 1350 ? 400 : 460}px; height: ${h === 1350 ? 400 : 460}px; object-fit: contain; display: block; }
.sections { position: absolute; top: 120px; left: 64px; right: 64px; bottom: 190px; overflow: hidden; display: flex; flex-direction: column; }
.level { font: 700 28px/1 Inter, sans-serif; letter-spacing: 0.08em; text-transform: uppercase; color: #b3478f; margin: 8px 0 10px; flex: 0 0 auto; }
.sport { font: 700 52px/1.2 'Source Serif 4', Georgia, serif; margin: 20px 0 6px; flex: 0 0 auto; display: flex; align-items: baseline; gap: 22px; }
.sport .sport-emo { font-family: 'Noto Color Emoji', 'Apple Color Emoji', 'Segoe UI Emoji', sans-serif; font-weight: 400; font-size: 42px; line-height: 1; flex: none; padding-inline-end: 18px; }
.game { padding: 18px 0; border-bottom: 2px dotted #ccc; flex: 0 0 auto; }
.g1 { margin: 0; font: 600 46px/1.22 Inter, sans-serif; }
.g1 .win { font-weight: 700; }
.g1 .sc { font-weight: 700; }
.g1 .lose { font-weight: 400; color: #333; }
.g2 { margin: 6px 0 0; font: 400 30px/1.35 Inter, sans-serif; color: #555; }
.finale-main { position: absolute; left: 64px; right: 64px; top: 160px; }
.finale-main h1 { margin: 0; font: 700 64px/1.08 'Source Serif 4', Georgia, serif; letter-spacing: -0.02em; }
.cta { position: absolute; left: 64px; right: 64px; bottom: 220px; background: #111; color: #fff; border-radius: 18px; padding: 28px 34px; }
.cta p { margin: 0; font: 600 28px/1.35 Inter, sans-serif; }
.cta .url { margin: 8px 0 0; font: 700 44px/1.1 'Source Serif 4', Georgia, serif; color: #f3c1e3; }
`.trim();
}


/** QR noir sur blanc, zone calme de 4 modules, correction quartile — lisible à 1080×1440. */
export function radioQrSvg(url, { border = 4 } = {}) {
  const text = String(url || '').trim();
  if (!/^https:\/\//i.test(text)) return '';
  const qr = qrcodegen.QrCode.encodeText(text, qrcodegen.QrCode.Ecc.QUARTILE);
  const n = qr.size, b = border, d = [];
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      if (qr.getModule(x, y)) d.push(`M${x + b},${y + b}h1v1h-1z`);
    }
  }
  const dim = n + 2 * b;
  return `<svg class="radio-qr" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${dim} ${dim}" width="${dim}" height="${dim}" shape-rendering="crispEdges" role="img" aria-label="Code QR vers la page officielle de l’émission" data-url="${esc(text)}"><rect width="100%" height="100%" fill="#fff"/><path fill="#000" d="${d.join('')}"/></svg>`;
}

export function radioPageCss(w, h) {
  const compact = h <= 1350;
  const headH = compact ? 200 : 220;
  const footH = compact ? 180 : 200;
  const title = compact ? 36 : 40;
  return `
.radio-page .head { height: ${headH}px; padding: 36px 64px 20px; }
.radio-page .head h1 { font-size: ${title}px; line-height: 1.15; flex-wrap: nowrap; align-items: flex-start; column-gap: 0.25em; }
.radio-page .head h1 .sport-emo { padding-inline-end: 0; }
.radio-page .head h1 .ttl { flex: 1 1 0; min-width: 0; }
.radio-list { position: absolute; top: ${headH}px; left: 0; right: 0; bottom: ${footH}px;
  padding: 8px 64px 0; overflow: hidden; display: flex; flex-direction: column; justify-content: flex-start; box-sizing: border-box; }
.radio-show { display: flex; align-items: flex-start; gap: 24px; padding: 20px 0; border-bottom: 2px dotted #ccc; flex: 0 0 auto; min-width: 0; }
.radio-show:last-child { border-bottom: 0; }
.radio-show .copy { flex: 1 1 auto; min-width: 0; }
.radio-show .qr-col { flex: none; display: flex; flex-direction: row; align-items: center; gap: 10px; }
.radio-show .qr { width: ${compact ? 128 : 144}px; height: ${compact ? 128 : 144}px; background: #fff; flex: none; }
.radio-show .qr svg { width: 100%; height: 100%; display: block; }
.radio-show h2 { margin: 0; font: 700 34px/1.15 'Source Serif 4', Georgia, serif; letter-spacing: -0.02em; }
.radio-show .sport { margin: 6px 0 0; font: 600 22px/1.25 Inter, sans-serif; color: #333; }
.radio-show .st { margin: 8px 0 0; font: 400 24px/1.35 Inter, sans-serif; color: #111; }
.radio-page .ms-foot { height: ${footH}px; box-sizing: border-box; justify-content: center; padding: 12px 64px 16px; }
`.trim();
}

export function radioPageHtml(radio, w, h, { when = '' } = {}) {
  const items = (radio?.shows || []).map((show) => {
    const rows = (show.when || []).map((line) => `<p class="st">${esc(line)}</p>`).join('');
    const qrs = officialShowUrls(show).map((url) => `<span class="qr">${radioQrSvg(url)}</span>`).join('');
    return `<article class="radio-show">
      <div class="copy">
        <h2>${esc(show.title)}</h2>
        <p class="sport">${esc(show.sport || '')}</p>
        ${rows}
      </div>
      ${qrs ? `<div class="qr-col">${qrs}</div>` : ''}
    </article>`;
  }).join('');
  const brand = `<div class="brand"><img src="ICON_SRC" alt="" /><span>LE‑RADAR.ca</span></div>`;
  const title = radio?.title || RADIO_PAGE_TITLE;
  return `<div class="page tile-page radio-page" style="width:${w}px;height:${h}px">
  <header class="head">
    <div class="row">${brand}<p class="when">${esc(when)}</p></div>
    <p class="kicker">${esc(RADIO_PAGE_KICKER)}</p>
    <h1><span class="sport-emo" aria-hidden="true">📻</span><span class="ttl">${esc(title)}</span></h1>
  </header>
  <div class="radio-list">${items}</div>
  ${socialFootHtml({ iconSrc: 'ICON_SRC', dataSource: RADIO_SCHEDULE_SOURCE, glide: GLIDE, tone: 'ink' })}
</div>`;
}

export function coverHtml(model, w, h) {
  const when = longWeekendLabel(model.window.start, model.window.end);
  return radarCoverHtml(model, w, h, { title: model.title || RESULTS_TITLE, when, glide: GLIDE });
}


export function listPageHtml(page, w, h, { when = '', photos = [] } = {}) {
  const tiles = (page.games || []).map((g, i) =>
    tileForGame(g, { photos, extraClass: i === 0 && page.layout === 'hero2' ? 'hero' : '' })
  ).join('');
  const layoutClass = LAYOUT_CLASS[page.layout] || LAYOUT_CLASS[layoutForCount(page.games?.length || 1)];
  const brand = `<div class="brand"><img src="ICON_SRC" alt="" /><span>LE\u2011RADAR.ca</span></div>`;
  return `<div class="page tile-page" style="width:${w}px;height:${h}px">
  <header class="head">
    <div class="row">${brand}<p class="when">${esc(when)}</p></div>
    <p class="kicker">${esc(page.level || '')}</p>
    <h1><span class="sport-emo" aria-hidden="true">${page.emoji || ''}</span> ${esc(page.sport || '')}</h1>
  </header>
  <div class="grid ${layoutClass}">${tiles}</div>
  ${socialFootHtml({ iconSrc: 'ICON_SRC', dataSource: RESULTS_SOURCE, glide: GLIDE, tone: 'ink' })}
</div>`;
}

export function finaleHtml(model, w, h) {
  return `<div class="page" style="width:${w}px;height:${h}px">
    ${brandBar()}
    <div class="finale-main">
      <p class="kicker">Et aussi</p>
      <h1>${esc(SLOGAN)}</h1>
    </div>
    <div class="cta">
      <p>Tous les résultats :</p>
      <p class="url">${esc(RESULTS_URL)}</p>
    </div>
    ${foot()}
  </div>`;
}

/** HTML de chaque page (couverture, listes, finale) pour un format 3:4 ou 4:5. */
export function buildPageHtmls(model, sizeKey) {
  const plan = planPages(model, sizeKey);
  const { w, h, content, total } = plan;
  const css = pageCss(w, h);
  const wrap = (inner, extra = '') => `<!doctype html><html lang="fr"><head><meta charset="utf-8"><style>${css}${extra}</style></head><body>${inner}</body></html>`;
  const listWhen = (model.window?.start && model.window?.end) ? longWeekendLabel(model.window.start, model.window.end) : '';
  const radio = plan.radio || (model.radio?.shows?.length ? model.radio : null);
  const radioWhen = (radio?.week?.start && radio?.week?.end) ? longWeekendLabel(radio.week.start, radio.week.end) : '';
  const pages = [
    { kind: 'cover', html: wrap(coverHtml(model, w, h), radarCoverCss(w, h)) },
    ...content.map((page) => ({
      kind: 'list',
      html: wrap(listPageHtml(page, w, h, {
        when: listWhen,
        photos: model.photos || [],
      }), resultTilePageCss(w, h)),
      page,
    })),
    ...(radio ? [{
      kind: 'radio',
      html: wrap(radioPageHtml(radio, w, h, { when: radioWhen }), `${resultTilePageCss(w, h)}
${radioPageCss(w, h)}`),
    }] : []),
    { kind: 'finale', html: wrap(finaleHtml(model, w, h)) },
  ];
  return { ...plan, pages, sizeKey };
}

export { esc, SPORT_EMOJI };
