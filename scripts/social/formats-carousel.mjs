// Carrousel « Résultats de la semaine » (lundi–dimanche), variante A (listes).
// Visuel : tous les matchs universitaires + tous les matchs collégiaux D1.
// Texte des publications : toujours publishedModel / selectResults (inchangé).
// Genre en toutes lettres (29 nov. 2026, Charles). Sigles officiels : institution-labels-lib, jamais inventés.
// Couverture : haut typographique (fond clair, logo à gauche de « LE-RADAR.ca », titre, dates, texte).
// Moitié basse : visuel de marque net — grande antenne du logo officiel (assets/icon-512.png),
// aplat noir arrondi du kit, sans texte d’affiche ni dégradé — et ligne d’emojis des sports présents.
import { createRequire } from 'node:module';
import { SPORT_EMOJI, SPORT_WEIGHT, sportTitle, weekendWindow, collectGames, shortCollege } from './formats.mjs';
import { socialFootHtml, socialFootCss, RESULTS_SOURCE } from './social-foot.mjs';
import { winnerBlipPaint } from './winner-blip.mjs';
import { radarCoverHtml, radarCoverCss, antennaMarkSvg, computeCoverContacts, layoutCoverClusters, assertCoverLayoutClear, boxesOverlap, COVER_METRICS } from './formats-carousel-cover.mjs';
import { tileVisual, winnerPaint, brandColorFor } from './result-tile.mjs';
import { harvestStudentSportPhotos, matchPhotoForGame } from './student-sport-photos.mjs';

const require = createRequire(import.meta.url);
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
export { RESULTS_SOURCE, winnerBlipPaint, tileVisual, winnerPaint, brandColorFor, harvestStudentSportPhotos, matchPhotoForGame, antennaMarkSvg, computeCoverContacts, radarCoverHtml, layoutCoverClusters, assertCoverLayoutClear, boxesOverlap, COVER_METRICS };
/** @deprecated préférer socialFootHtml / RESULTS_SOURCE : le pied partagé des visuels sociaux. */
export const CREDITS_SPORT = `<span class="nowrap">${RESULTS_SOURCE}</span><br /><span class="nowrap">Projet indépendant, sans affiliation · Mise en page ${COPYLEFT}\u00A0Azdak CC\u00A0BY\u00A04.0.</span>`;

const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Sigle officiel d’un établissement universitaire ; cégep : déjà le nom court, on n’invente rien. */
export function officialSigle(side, sector) {
  if (sector !== 'universitaire') return '';
  const full = side.full || side.instName || '';
  return ACRONYMS[full] || ACRONYMS[String(full).replace(/\s*\([^)]*\)\s*$/, '').trim()] || '';
}

export function displaySide(side, sector) {
  if (sector !== 'universitaire') {
    // Surnom de l’équipe, puis nom court déjà dans les données (shortCollege / sigle fourni). On n’invente aucun sigle.
    const nick = side.nick || '';
    const school = (side.sigle && ![nick, side.name].filter(Boolean).map(s => s.toLowerCase()).includes(side.sigle.toLowerCase()) ? side.sigle : '')
      || shortCollege(side.full || side.instName || '')
      || '';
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
  return { window: win, ...carouselGames(games), rejected, games };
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

/** Pagination variante A : on ne coupe pas un sport en bas de page sur un seul match s’il en reste.
 *  Hauteur estimée : 175 px (universitaire, une ligne) / 255 px (collégial D1, noms plus longs). */
export function paginateList(uni, coll, perPage) {
  const gameH = collegial => (collegial ? 255 : 175);
  const blocks = [];
  const pushLevel = (list, label, collegial) => {
    const groups = groupGames(list);
    groups.forEach((gr, i) => {
      const units = [];
      if (i === 0) units.push({ kind: 'level', label, h: 56 });
      units.push({ kind: 'sport', gr, h: 86 });
      for (const g of gr.games) units.push({ kind: 'game', g, sport: gr, h: gameH(collegial) });
      blocks.push(units);
    });
  };
  if (uni.length) pushLevel(uni, 'U SPORTS', false);
  if (coll.length) pushLevel(coll, 'RSEQ collégial', true);

  const header = u => u && (u.kind === 'level' || u.kind === 'sport');
  const pages = [];
  let cur = [], used = 0;
  const flush = () => {
    const trail = [];
    while (cur.length && header(cur[cur.length - 1])) trail.unshift(cur.pop());
    if (cur.some(u => u.kind === 'game')) pages.push(cur);
    cur = trail;
    used = cur.reduce((s, u) => s + u.h, 0);
  };
  const takeFit = (block, room) => {
    let take = [], acc = 0;
    for (let i = 0; i < block.length; i++) {
      const u = block[i], nxt = block[i + 1];
      const need = u.h + (u.kind === 'sport' && nxt && nxt.kind === 'game' ? nxt.h : 0);
      if (acc + (u.kind === 'sport' ? need : u.h) > room) break;
      take.push(u); acc += u.h;
    }
    while (take.length && header(take[take.length - 1])) take.pop();
    if (!take.some(u => u.kind === 'game')) return [];
    const lastSport = [...take].reverse().find(u => u.kind === 'sport');
    if (lastSport) {
      const si = block.indexOf(lastSport);
      const takenGames = take.filter(u => u.kind === 'game' && u.sport === lastSport.gr).length;
      const totalGames = block.filter((u, i) => i >= si && u.kind === 'game' && u.sport === lastSport.gr).length;
      if (takenGames === 1 && totalGames > 1) {
        const cut = take.indexOf(lastSport);
        take = take.slice(0, cut);
        while (take.length && header(take[take.length - 1])) take.pop();
      }
    }
    return take.some(u => u.kind === 'game') ? take : [];
  };

  for (const block of blocks) {
    const h = block.reduce((s, u) => s + u.h, 0);
    const place = units => {
      let rest = units;
      while (rest.length) {
        const room = cur.length ? perPage - used : perPage;
        const take = rest.reduce((s, u) => s + u.h, 0) <= room ? rest : takeFit(rest, room);
        if (take.length) {
          cur.push(...take);
          used += take.reduce((s, u) => s + u.h, 0);
          rest = rest.slice(take.length);
          if (rest.length) flush();
        } else if (cur.length) flush();
        else { cur.push(...rest); used = rest.reduce((s, u) => s + u.h, 0); rest = []; }
      }
    };
    if (used + h <= perPage) { cur.push(...block); used += h; continue; }
    if (cur.length) {
      const take = takeFit(block, perPage - used);
      if (take.length) {
        cur.push(...take);
        used += take.reduce((s, u) => s + u.h, 0);
        flush();
        place(block.slice(take.length));
        continue;
      }
      flush();
    }
    place(block);
  }
  flush();
  const out = pages.filter(p => p.some(u => u.kind === 'game'));
  let lastSector = '';
  for (const page of out) {
    const gi = page.findIndex(u => u.kind === 'game');
    const si = page.findIndex(u => u.kind === 'sport');
    if (gi >= 0 && (si < 0 || si > gi) && page[gi].sport) page.splice(gi, 0, { kind: 'sport', gr: page[gi].sport, h: 86 });
    const g = page.find(u => u.kind === 'game');
    if (!g) continue;
    const sector = g.g.sector === 'universitaire' ? 'uni' : 'coll';
    if (sector !== lastSector && !page.some(u => u.kind === 'level')) {
      page.unshift({ kind: 'level', label: sector === 'coll' ? 'RSEQ collégial' : 'U SPORTS', h: 56 });
    }
    lastSector = sector;
  }
  return out;
}

/** En gardant toujours la couverture en premier et la finale en dernier quand on tronque (limites de 4 images). */
export function truncateCarousel(pages, max) {
  if (!pages?.length) return [];
  if (pages.length <= max) return pages;
  if (max <= 1) return [pages[0]];
  if (max === 2) return [pages[0], pages[pages.length - 1]];
  return [pages[0], ...pages.slice(1, -1).slice(0, max - 2), pages[pages.length - 1]];
}

export function planPages(model, sizeKey) {
  const { w, h, budget } = SIZES[sizeKey];
  const { uni, coll, otherCount } = model;
  const units = paginateList(uni, coll, budget);
  return { w, h, budget, content: units, total: units.length + 2, uni, coll, otherCount };
}

function gameRow(g) {
  const a = displaySide(g.A, g.sector), b = displaySide(g.B, g.sector);
  const sc = g.tie
    ? `<span class="sc">${g.A.score}</span>–<span class="sc">${g.B.score}</span>`
    : `<span class="sc">${g.A.score}</span>–${g.B.score}`;
  const names = g.tie
    ? `${esc(a.label)} ${sc} ${esc(b.label)}`
    : `<span class="win">${esc(a.label)}</span> ${sc} <span class="lose">${esc(b.label)}</span>`;
  const meta = [shortDate(g.date), g.chez].filter(Boolean).join(' · ');
  return `<div class="game"><p class="g1">${names}</p><p class="g2">${esc(meta)}</p></div>`;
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

export function coverHtml(model, w, h) {
  const when = longWeekendLabel(model.window.start, model.window.end);
  return radarCoverHtml(model, w, h, { title: RESULTS_TITLE, when, glide: GLIDE });
}


export function listPageHtml(units, w, h, index, total) {
  let body = '';
  for (const u of units) {
    if (u.kind === 'level') body += `<p class="level">${esc(u.label)}</p>`;
    else if (u.kind === 'sport') body += `<h2 class="sport"><span class="sport-emo" aria-hidden="true">${SPORT_EMOJI[u.gr.sport] || '🏅'}</span> ${esc(sportTitle(u.gr.sport, u.gr.sex))}</h2>`;
    else if (u.kind === 'game') body += gameRow(u.g);
  }
  return `<div class="page" style="width:${w}px;height:${h}px">
    ${brandBar()}
    <div class="sections">${body}</div>
    ${foot({ sm: true })}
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
  const pages = [
    { kind: 'cover', html: wrap(coverHtml(model, w, h), radarCoverCss(w, h)) },
    ...content.map((units, i) => ({ kind: 'list', html: wrap(listPageHtml(units, w, h, i + 2, total)), units })),
    { kind: 'finale', html: wrap(finaleHtml(model, w, h)) },
  ];
  return { ...plan, pages, sizeKey };
}

export { esc, SPORT_EMOJI };
