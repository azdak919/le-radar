// Carrousel « Résultats de la fin de semaine », variante A (listes).
// Visuel : tous les matchs universitaires + tous les matchs collégiaux D1.
// Texte des publications : toujours publishedModel / selectResults (inchangé).
// Genre en toutes lettres (29 nov. 2026, Charles). Sigles officiels : institution-labels-lib, jamais inventés.
// Couverture : affiche studio du kit (assets/kit/affiche-11x17.jpg), sans photo générée ni logo d’université.
import { createRequire } from 'node:module';
import { SPORT_EMOJI, SPORT_WEIGHT, sportTitle, weekendWindow, collectGames } from './formats.mjs';

const require = createRequire(import.meta.url);
const { buildAcronymMap } = require('../institution-labels-lib.js');
const ACRONYMS = buildAcronymMap();

export const SIZES = { '3x4': { w: 1080, h: 1440, budget: 1120 }, '4x5': { w: 1080, h: 1350, budget: 1030 } };
export const COVER_ASSET = 'assets/kit/affiche-11x17.jpg';
export const RESULTS_TITLE = 'Résultats de la fin de semaine';
export const RESULTS_URL = 'le-radar.ca/sports';
export const GLIDE = 'glissez →';

const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Sigle officiel d’un établissement universitaire ; cégep : déjà le nom court, on n’invente rien. */
export function officialSigle(side, sector) {
  if (sector !== 'universitaire') return '';
  const full = side.full || side.instName || '';
  return ACRONYMS[full] || ACRONYMS[String(full).replace(/\s*\([^)]*\)\s*$/, '').trim()] || '';
}

export function displaySide(side, sector) {
  const sigle = officialSigle(side, sector);
  const name = side.name || side.nick || '';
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

export function coverLead({ uni, coll, otherCount }) {
  const u = `${uni.length} résultat${uni.length > 1 ? 's' : ''} U SPORTS`;
  const c = coll.length ? ` et ${coll.length} résultat${coll.length > 1 ? 's' : ''} RSEQ collégial D1` : '';
  const rest = otherCount > 0 ? ` Tous les autres résultats : ${RESULTS_URL}.` : ` Tous les résultats : ${RESULTS_URL}.`;
  return `${u}${c}.${rest}`;
}

/** Pagination variante A : on ne coupe pas un sport en bas de page sur un seul match s’il en reste. */
export function paginateList(uni, coll, perPage) {
  const gameH = () => 175;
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
  for (const page of out) {
    const gi = page.findIndex(u => u.kind === 'game');
    const si = page.findIndex(u => u.kind === 'sport');
    if (gi >= 0 && (si < 0 || si > gi) && page[gi].sport) page.splice(gi, 0, { kind: 'sport', gr: page[gi].sport, h: 86 });
    if (!page.some(u => u.kind === 'level')) {
      const g = page.find(u => u.kind === 'game');
      if (g) {
        const collegial = g.g.sector !== 'universitaire';
        page.unshift({ kind: 'level', label: collegial ? 'RSEQ collégial' : 'U SPORTS', h: 56 });
      }
    }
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

export function pageCss(w, h) {
  return `
@font-face { font-family: 'Source Serif 4'; src: url(FONT_SERIF_700) format('woff2'); font-weight: 700; font-style: normal; }
@font-face { font-family: 'Source Serif 4'; src: url(FONT_SERIF_600) format('woff2'); font-weight: 600; font-style: normal; }
@font-face { font-family: 'Inter'; src: url(FONT_SANS_400) format('woff2'); font-weight: 400; font-style: normal; }
@font-face { font-family: 'Inter'; src: url(FONT_SANS_600) format('woff2'); font-weight: 600; font-style: normal; }
@font-face { font-family: 'Inter'; src: url(FONT_SANS_700) format('woff2'); font-weight: 700; font-style: normal; }
html, body { margin: 0; padding: 0; width: ${w}px; height: ${h}px; background: #111; }
.page { position: relative; width: ${w}px; height: ${h}px; overflow: hidden; color: #111; font-family: Inter, system-ui, sans-serif; background: #f4f1ea; }
.page.cover { background: #1a1218; color: #F1F2F4; }
.cover-bg { position: absolute; inset: 0; background: var(--cover) ${h === 1350 ? 'center 22%' : 'center top'} / cover no-repeat; }
.cover-shade { position: absolute; left: 0; right: 0; bottom: 0; height: 52%; background: linear-gradient(180deg, rgba(18,10,16,0) 0%, rgba(18,10,16,.82) 28%, rgba(18,10,16,.96) 62%, #120a10 100%); }
.cover-band { position: absolute; left: 72px; right: 72px; bottom: 56px; }
.cover-band h1 { margin: 0 0 14px; font-family: 'Source Serif 4', Georgia, serif; font-weight: 700; font-size: ${h === 1350 ? 64 : 72}px; line-height: 1.05; letter-spacing: -0.02em; }
.cover-band .when { margin: 0 0 18px; font: 600 28px/1.25 Inter, sans-serif; color: #E6E2DC; }
.cover-band .lead { margin: 0 0 22px; font: 400 26px/1.35 Inter, sans-serif; color: #DDD8D2; max-width: 900px; }
.cover-band .glide { margin: 0; font: 700 28px/1 Inter, sans-serif; letter-spacing: 0.04em; text-transform: lowercase; }
.top { display: flex; justify-content: space-between; align-items: center; padding: 36px 64px 8px; }
.brand { font-family: 'Source Serif 4', Georgia, serif; font-weight: 700; font-size: 30px; letter-spacing: -0.02em; }
.body { padding: 8px 64px 40px; }
.level { margin: 8px 0 0; font: 700 22px/1.2 Inter, sans-serif; letter-spacing: 0.12em; text-transform: uppercase; color: #6C2163; }
.sport { font: 700 52px/1.12 'Source Serif 4', Georgia, serif; margin: 20px 0 6px; }
.game { margin: 0 0 18px; }
.g1 { margin: 0; font: 600 42px/1.22 Inter, sans-serif; }
.g1 .win, .g1 .lose { white-space: nowrap; }
.g1 .win { font-weight: 700; }
.g1 .sc { font-weight: 700; }
.g1 .lose { font-weight: 400; color: #333; }
.g2 { margin: 6px 0 0; font: 400 30px/1.35 Inter, sans-serif; color: #555; }
.foot { position: absolute; left: 64px; right: 64px; bottom: 36px; }
.credits { margin: 0; font: 500 20px/1.3 Inter, sans-serif; color: #666; }
.finale { display: flex; flex-direction: column; justify-content: center; padding: 80px 72px; height: 100%; box-sizing: border-box; }
.finale h2 { margin: 0 0 24px; font: 700 56px/1.1 'Source Serif 4', Georgia, serif; }
.finale .url { margin: 0 0 28px; font: 700 44px/1.15 Inter, sans-serif; color: #6C2163; }
.finale .note { margin: 0; font: 400 28px/1.35 Inter, sans-serif; color: #333; }
`.trim();
}

export function coverHtml(model, w, h) {
  const when = longWeekendLabel(model.window.start, model.window.end);
  const lead = coverLead(model);
  return `<div class="page cover" style="width:${w}px;height:${h}px">
    <div class="cover-bg"></div><div class="cover-shade"></div>
    <div class="cover-band">
      <h1>${esc(RESULTS_TITLE)}</h1>
      <p class="when">${esc(when)}</p>
      <p class="lead">${esc(lead)}</p>
      <p class="glide">${esc(GLIDE)}</p>
    </div>
  </div>`;
}

export function listPageHtml(units, w, h, index, total) {
  let body = '';
  for (const u of units) {
    if (u.kind === 'level') body += `<p class="level">${esc(u.label)}</p>`;
    else if (u.kind === 'sport') body += `<h2 class="sport">${esc(SPORT_EMOJI[u.gr.sport] || '🏅')} ${esc(sportTitle(u.gr.sport, u.gr.sex))}</h2>`;
    else if (u.kind === 'game') body += gameRow(u.g);
  }
  return `<div class="page" style="width:${w}px;height:${h}px">
    <div class="top"><div class="brand">LE\u2011RADAR.ca</div><div class="credits">${index}/${total}</div></div>
    <div class="body">${body}</div>
    <div class="foot"><p class="credits">${esc(RESULTS_TITLE)}</p></div>
  </div>`;
}

export function finaleHtml(model, w, h) {
  const note = model.otherCount > 0
    ? `Les résultats des autres divisions sont aussi sur ${RESULTS_URL}.`
    : `Toute la fin de semaine est sur ${RESULTS_URL}.`;
  return `<div class="page" style="width:${w}px;height:${h}px">
    <div class="finale">
      <h2>Tous les résultats</h2>
      <p class="url">${esc(RESULTS_URL)}</p>
      <p class="note">${esc(note)}</p>
    </div>
  </div>`;
}

/** HTML de chaque page (couverture, listes, finale) pour un format 3:4 ou 4:5. */
export function buildPageHtmls(model, sizeKey) {
  const plan = planPages(model, sizeKey);
  const { w, h, content, total } = plan;
  const css = pageCss(w, h);
  const wrap = inner => `<!doctype html><html lang="fr"><head><meta charset="utf-8"><style>${css}</style></head><body>${inner}</body></html>`;
  const pages = [
    { kind: 'cover', html: wrap(coverHtml(model, w, h)) },
    ...content.map((units, i) => ({ kind: 'list', html: wrap(listPageHtml(units, w, h, i + 2, total)), units })),
    { kind: 'finale', html: wrap(finaleHtml(model, w, h)) },
  ];
  return { ...plan, pages, sizeKey };
}

export { esc, SPORT_EMOJI };
