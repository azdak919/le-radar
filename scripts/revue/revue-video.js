/**
 * Vidéo muette carrée d'une revue (1080×1080) pour X, Bluesky et Mastodon.
 * Couverture sombre, jusqu'à 6 articles (médias en round-robin), carton final.
 * Le carrousel 4:5 (LinkedIn, Facebook, Instagram) et le 9:16 TikTok ne passent pas par ici.
 *
 * Rythme : couverture 2,2 s, chaque article 2,4 s, carton 2,4 s (8 diapositives = 19 s).
 * La barre segmentée est dessinée vide pour le segment actif : ffmpeg le remplit de 0 à 100 %.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { frSpaces, creditFr } = require('./revue-typo.js');
const IC = require('../institution-color-lib.js');
const core = require('../social/match-list-core.cjs');
const { coverHighlights, coverPhotos, sportLabelFr, coverQuietLine } = require('./revue-linkedin.js');

const W = 1080, H = 1080;
const COVER_S = 2.2, SLIDE_S = 2.4;
const MAX_ARTICLES = 6, MAX_THUMBS = 4, MAX_GAMES = 4, MAX_RADIOS = 2;
const BAR_H = 4, BAR_GAP = 6;
const COVER_BG = '#0c0d10';
const PAPER = '#f3f1ea';
const FILL = { dark: '#f2f2f2', light: '#1c1c1c' };
const REVUES_URL = 'le-radar.ca/revues';

// Espaces insécables du français (revue-typo.js) : « quel prix ? » ne laisse jamais « ? » seul en tête de ligne.
const esc = (s) => frSpaces(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmLabel = (name) => { const n = String(name || '').trim(); return /\d{2,3},\d$/.test(n) ? `${n} FM` : n; };
const authorsOf = (it) => (Array.isArray(it?.authors) ? it.authors : [it?.authors]).filter(Boolean).join(', ');
const frDateLong = (day) => (/^\d{4}-\d{2}-\d{2}$/.test(String(day || '')) ? `${core.frDay(day)} ${String(day).slice(0, 4)}` : '');
const NBH = '\u2011';
const WORDMARK = `LE${NBH}RADAR.ca`;

const BRAND = (() => { try { return JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'brand-colors.json'), 'utf8')); } catch { return {}; } })();
let sourceInstitutions = null;
function institutionOfSource(name) {
  if (!sourceInstitutions) {
    sourceInstitutions = new Map();
    try {
      const data = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'news-sources.json'), 'utf8'));
      for (const s of data.active || data.sources || []) if (s && s.name && s.institution) sourceInstitutions.set(String(s.name), s.institution);
    } catch { /* catalogue absent */ }
  }
  return sourceInstitutions.get(String(name || '')) || '';
}

/** Couleur d'établissement éclaircie ou foncée jusqu'au contraste demandé sur `bg`. */
function videoInk(it, bg, min) {
  for (const name of [it?.institution, it?.source, institutionOfSource(it?.source)]) {
    const raw = name && IC.institutionColor(String(name), BRAND);
    const c = raw && IC.aaColor(raw, [bg], min);
    if (c) return c;
  }
  return IC.aaColor('#e4a4cc', [bg], min) || 'rgb(228, 164, 204)';
}

/**
 * Géométrie de la barre : un segment par diapositive, trou de `gap` px, somme exacte = largeur.
 * `segs[i]` est le segment actif de la diapositive i (ffmpeg le remplit ; les précédents sont pleins).
 */
function barLayout(n, width = W, gap = BAR_GAP) {
  const count = Math.max(1, n | 0);
  if (count === 1) return [{ x: 0, w: width }];
  const inner = width - gap * (count - 1);
  const base = Math.floor(inner / count);
  let rem = inner - base * count;
  const segs = [];
  let x = 0;
  for (let i = 0; i < count; i++) {
    const w = base + (rem > 0 ? 1 : 0);
    if (rem > 0) rem -= 1;
    segs.push({ x, w });
    x += w + (i < count - 1 ? gap : 0);
  }
  return segs;
}

function uniqueGames(list) {
  const seen = new Set(), out = [];
  for (const g of list || []) {
    const teams = (g.teams || []).map((t) => `${t?.name || ''}|${t?.inst || ''}`).sort().join('§');
    const k = [g.date, g.sport, g.kind, teams, g.event || ''].join('¦');
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(g);
  }
  return out;
}

function videoSports(model, max = MAX_GAMES) {
  const next = uniqueGames(model.sports?.next), res = uniqueGames(model.sports?.results);
  const kind = next.length ? 'avenir' : 'resultats';
  const ordered = core.chronological(next.length ? next : res, { desc: kind === 'resultats' });
  return { kind, shown: ordered.slice(0, max), more: Math.max(0, ordered.length - max) };
}

function matchLine(g, kind) {
  const t = g.teams || [];
  if (t.length >= 2 && kind === 'resultats') return `${core.teamLabel(t[0])} ${t[0].score ?? ''}–${t[1].score ?? ''} ${core.teamLabel(t[1])}`.replace(/\s+/g, ' ').trim();
  if (t.length >= 2) return `${core.teamLabel(t[0])} ${g.verb || 'contre'} ${core.teamLabel(t[1])}`;
  return String(g.text || g.event || core.teamLabel(t[0] || {}) || '').trim();
}

function videoRadios(model, max = MAX_RADIOS) {
  const out = [];
  for (const r of model.radio || []) {
    const s = (r.shows || [])[0];
    if (!s) continue;
    out.push({ when: s.when || '', line: `${fmLabel(r.station)} · ${s.title || ''}`.trim() });
    if (out.length >= max) break;
  }
  return out;
}

function countLine(shown, total, model) {
  if (!shown) return coverQuietLine(model);
  const n = `${shown} article${shown > 1 ? 's' : ''}`;
  return total > shown ? `${n} parmi les ${total} de la revue` : `${n} des médias étudiants du Québec`;
}

function dayMedia(model, picked) {
  const named = Array.isArray(model.dayMedia) && model.dayMedia.length ? model.dayMedia : (model.items || []).map((it) => it.source);
  const seen = new Set(), out = [];
  for (const name of named) {
    const s = String(name || '').trim();
    if (!s || seen.has(s)) continue;
    seen.add(s);
    out.push(s);
  }
  if (!out.length) for (const it of picked) if (it.source && !seen.has(it.source)) { seen.add(it.source); out.push(it.source); }
  return out;
}

const BRAND_HTML = `<div class="rv-brand"><img src="/assets/icon-512.png" alt="" /><span>${WORDMARK}</span></div>`;

function barHtml(segs, index) {
  return `<div class="rv-bar" aria-hidden="true">${segs.map((s, i) => `<span class="rv-seg${i < index ? ' is-done' : ''}" style="left:${s.x}px;width:${s.w}px"></span>`).join('')}</div>`;
}

function slideAttrs(kind, segs, index, duration, light) {
  const seg = segs[index];
  return `class="rv-page rv-${kind} ${light ? 'is-light' : 'is-dark'}" data-kind="${kind}" data-dur="${duration}" data-fill-x="${seg.x}" data-fill-w="${seg.w}" data-fill="${light ? FILL.light : FILL.dark}"`;
}

function coverPage(model, picked, segs, index, total) {
  const photos = coverPhotos(picked).slice(0, MAX_THUMBS);
  const ed = model.edition || {};
  // Sans émoji d'édition, comme les carrousels (revue-linkedin.js, 15 déc. 2026).
  const title = ed.label || 'La revue';
  const cards = photos.map((url) => `<figure class="rv-card"><img src="${esc(url)}" alt="" /></figure>`).join('');
  const rows = picked.map((it) => `<li><span class="rv-src" style="color:${videoInk(it, COVER_BG, 7)}">${esc(it.source || it.theme || it.institution || '')}</span><span class="rv-stitle">${esc(it.title || '')}</span></li>`).join('');
  const media = dayMedia(model, picked);
  const foot = [countLine(picked.length, model.totalItems ?? (model.items || []).length, model), ...media].filter(Boolean).join(' · ');
  return `<section ${slideAttrs('cover', segs, index, COVER_S, false)}>
  ${barHtml(segs, index)}
  <p class="rv-count">${index + 1} / ${total}</p>
  <div class="rv-cover-col">
    ${BRAND_HTML}
    <h1 class="rv-edition">${esc(title)}</h1>
    <p class="rv-date">${esc(frDateLong(ed.day))}</p>
    <div class="rv-strip" data-n="${photos.length}">${cards}</div>
    <ol class="rv-som">${rows}</ol>
  </div>
  <p class="rv-cover-foot">${esc(foot)}</p>
</section>`;
}

function articlePage(it, model, segs, index, total) {
  const ed = model.edition || {};
  const credit = creditFr(it.credit);
  const photo = it.image ? `<div class="rv-photo"><img src="${esc(it.image)}" alt="" />${credit ? `<span class="rv-credit">${esc(credit)}</span>` : ''}</div>` : '';
  const who = [it.source, it.institution].filter((v, i, a) => v && a.indexOf(v) === i).join(' · ');
  const by = authorsOf(it) ? `Par ${authorsOf(it)}${it.source ? ` · ${it.source}` : ''}` : (it.source || '');
  const foot = ['LE-RADAR.ca', ed.label || 'La revue', frDateLong(ed.day)].filter(Boolean).join(' · ');
  return `<section ${slideAttrs('article', segs, index, SLIDE_S, true)}>
  ${barHtml(segs, index)}
  <header class="rv-head">${BRAND_HTML}<p class="rv-count">${index + 1} / ${total}</p></header>
  ${photo}
  <div class="rv-copy">
    ${it.theme ? `<p class="rv-cat">${esc(String(it.theme).toLocaleUpperCase('fr-CA'))}</p>` : ''}
    ${who ? `<p class="rv-media" style="color:${videoInk(it, PAPER, 4.6)}">${esc(who)}</p>` : ''}
    <h2 class="rv-title">${esc(it.title || '')}</h2>
    ${by ? `<p class="rv-by">${esc(by)}</p>` : ''}
  </div>
  <p class="rv-foot">${esc(foot)}</p>
</section>`;
}

function sportsHtml(plan) {
  if (!plan.shown.length) return '';
  const groups = new Map();
  for (const g of plan.shown) {
    const day = g.date || '';
    if (!groups.has(day)) groups.set(day, []);
    groups.get(day).push(g);
  }
  const timed = plan.kind === 'avenir' && plan.shown.some((g) => g.time);
  const days = [...groups].map(([day, rows]) => {
    const head = day ? `<h3 class="rv-day">${esc(core.cap(core.frDay(day)).toLocaleUpperCase('fr-CA'))}</h3>` : '';
    const lines = rows.map((g) => {
      const time = plan.kind === 'avenir' ? core.frHour(g.time) : '';
      return `<div class="rv-game${timed ? '' : ' rv-game--notime'}">${time ? `<b class="rv-time">${esc(time)}</b>` : ''}<div><p class="rv-match">${esc(matchLine(g, plan.kind))}</p><p class="rv-sport">${esc(sportLabelFr(g.sport, g.sportKey))}</p></div></div>`;
    }).join('');
    return `<div class="rv-daygrp">${head}${lines}</div>`;
  }).join('');
  const more = plan.more ? `<p class="rv-more" data-more="${plan.more}">Et ${plan.more}\u00a0autre${plan.more > 1 ? 's' : ''} sur le-radar.ca/sports</p>` : '<p class="rv-more" data-more="0" hidden></p>';
  return `<p class="rv-kicker">Et aussi</p><h2 class="rv-h">Sport étudiant</h2><div class="rv-days">${days}</div>${more}`;
}

function radioHtml(shows) {
  if (!shows.length) return '';
  const rows = shows.map((s) => `<div class="rv-show">${s.when ? `<b class="rv-time">${esc(s.when)}</b>` : ''}<p>${esc(s.line)}</p></div>`).join('');
  return `<h2 class="rv-h rv-h-radio">Radios étudiantes</h2><div class="rv-radios">${rows}</div>`;
}

function finalePage(model, segs, index, total) {
  const sports = videoSports(model);
  const radios = videoRadios(model);
  return `<section ${slideAttrs('end', segs, index, SLIDE_S, false)}>
  ${barHtml(segs, index)}
  <div class="rv-end-col">
    <header class="rv-head">${BRAND_HTML}<p class="rv-count">${index + 1} / ${total}</p></header>
    <div class="rv-end-body">${sportsHtml(sports)}${radioHtml(radios)}</div>
    <div class="rv-bottom">
      <div class="rv-cta"><p>Toutes les revues, avec les liens vers chaque média</p><p class="rv-url">${REVUES_URL}</p></div>
      <p class="rv-credit-line">Articles et photos crédités à leurs auteurs et à leurs médias d’origine · Projet indépendant, sans affiliation</p>
    </div>
  </div>
</section>`;
}

function renderRevueVideo(model = {}) {
  const pool = model.items || [];
  const picked = coverHighlights(pool, MAX_ARTICLES);
  const pages = [null, ...picked, null];
  const total = pages.length;
  const segs = barLayout(total);
  const htmlPages = [
    coverPage(model, picked, segs, 0, total),
    ...picked.map((it, i) => articlePage(it, model, segs, i + 1, total)),
    finalePage(model, segs, total - 1, total),
  ];
  const slides = htmlPages.map((_, i) => ({
    kind: i === 0 ? 'cover' : i === total - 1 ? 'end' : 'article',
    duration: i === 0 ? COVER_S : SLIDE_S,
    fill: { x: segs[i].x, w: segs[i].w, color: i === 0 || i === total - 1 ? FILL.dark : FILL.light },
  }));
  const ed = model.edition || {};
  const alt = [
    `${ed.label || 'La revue'} du ${frDateLong(ed.day)}.`.replace(/\s+\./, '.'),
    picked.map((it) => it.title).filter(Boolean).join(' ; '),
    picked.length ? 'Sport étudiant et radios étudiantes.' : `${coverQuietLine(model)}.`,
    REVUES_URL,
  ].filter(Boolean).join(' ').replace(/\s+/g, ' ').slice(0, 1400);
  const duration = Math.round(slides.reduce((n, s) => n + s.duration, 0) * 10) / 10;
  const html = `<!doctype html>
<html lang="fr"><head><meta charset="utf-8" /><title>${esc(ed.label || 'La revue')} — vidéo</title>
<style>
@font-face { font-family: 'Source Serif 4'; src: url(/mobile/app/fonts/source-serif-4-700.woff2) format('woff2'); font-weight: 700; font-display: block; }
@font-face { font-family: 'Source Serif 4'; src: url(/mobile/app/fonts/source-serif-4-600.woff2) format('woff2'); font-weight: 600; font-display: block; }
@font-face { font-family: 'Inter'; src: url(/mobile/app/fonts/inter-400.woff2) format('woff2'); font-weight: 400; font-display: block; }
@font-face { font-family: 'Inter'; src: url(/mobile/app/fonts/inter-600.woff2) format('woff2'); font-weight: 600; font-display: block; }
@font-face { font-family: 'Inter'; src: url(/mobile/app/fonts/inter-700.woff2) format('woff2'); font-weight: 700; font-display: block; }
* { box-sizing: border-box; margin: 0; padding: 0; }
html, body { background: #000; }
:root { --serif: 'Source Serif 4', Georgia, serif; --sans: 'Inter', system-ui, sans-serif; }
.rv-page { width: ${W}px; height: ${H}px; position: relative; overflow: hidden; font-family: var(--sans); -webkit-font-smoothing: antialiased; }
.rv-bar { position: absolute; top: 0; left: 0; right: 0; height: ${BAR_H}px; z-index: 3; }
.rv-seg { position: absolute; top: 0; height: ${BAR_H}px; }
.is-dark .rv-seg { background: #3a3a3a; }
.is-dark .rv-seg.is-done { background: ${FILL.dark}; }
.is-light .rv-seg { background: #d5d1c8; }
.is-light .rv-seg.is-done { background: ${FILL.light}; }
.rv-count { font: 600 18px/1 var(--sans); letter-spacing: .04em; }
.rv-brand { display: flex; align-items: center; gap: 14px; font-family: var(--serif); font-weight: 700; letter-spacing: -0.02em; white-space: nowrap; }
.rv-brand img { display: block; object-fit: cover; image-rendering: auto; }
/* Couverture : marque plus grande que la maquette de référence, nette, blanche. */
.rv-cover { background: ${COVER_BG}; color: #fff; }
.rv-cover .rv-count { position: absolute; top: 18px; right: 32px; color: rgba(255,255,255,.62); z-index: 2; }
.rv-cover-col { position: absolute; top: 52px; left: 40px; right: 40px; bottom: 78px; display: flex; flex-direction: column; min-height: 0; }
.rv-cover .rv-brand { font-size: 50px; color: #fff; }
.rv-cover .rv-brand img { width: 78px; height: 78px; border-radius: 18px; }
.rv-edition { margin-top: 20px; font: 700 68px/1.02 var(--serif); letter-spacing: -0.02em; }
.rv-date { margin-top: 8px; font: 600 28px/1.2 var(--sans); color: rgba(255,255,255,.72); }
.rv-strip { display: flex; gap: 14px; height: 210px; margin-top: 20px; flex: none; }
.rv-strip[data-n="0"] { display: none; }
.rv-card { flex: 1 1 0; min-width: 0; border-radius: 16px; overflow: hidden; background: #1a1c22; }
.rv-card img { width: 100%; height: 100%; object-fit: cover; object-position: center 28%; display: block; }
.rv-som { list-style: none; margin-top: 18px; min-height: 0; overflow: hidden; }
.rv-som li { display: grid; grid-template-columns: 220px minmax(0, 1fr); column-gap: 16px; align-items: start; padding: 7px 0; border-top: 1px solid rgba(255,255,255,.14); }
.rv-src { font: 700 20px/1.25 var(--sans); }
.rv-stitle { font: 700 26px/1.18 var(--serif); color: #fff; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden; }
.rv-cover-foot { position: absolute; left: 40px; right: 40px; bottom: 26px; font: 500 18px/1.35 var(--sans); color: rgba(255,255,255,.66); }
/* Articles : marque en tête, encre foncée, icône officielle — pas seulement le pied gris. */
.rv-article { background: ${PAPER}; color: #161616; }
.rv-article .rv-head { position: absolute; top: 16px; left: 40px; right: 40px; height: 64px; display: flex; align-items: center; justify-content: space-between; gap: 16px; z-index: 2; }
.rv-article .rv-brand { font-size: 36px; color: #141414; }
.rv-article .rv-brand img { width: 52px; height: 52px; border-radius: 12px; }
.rv-article .rv-count { color: #6f6b64; flex: none; }
.rv-photo { position: absolute; top: 96px; left: 36px; right: 36px; height: 500px; background: #fff; overflow: hidden; }
.rv-photo img { width: 100%; height: 100%; object-fit: cover; object-position: center 30%; display: block; }
.rv-photo img.rv-photo--contain { object-fit: contain; object-position: center; background: #fff; }
.rv-credit { position: absolute; right: 12px; bottom: 12px; font: 600 16px/1 var(--sans); color: #fff; background: rgba(16,16,16,.72); padding: 6px 10px; border-radius: 6px; }
.rv-copy { position: absolute; top: 612px; left: 44px; right: 44px; bottom: 64px; display: flex; flex-direction: column; min-height: 0; }
.rv-article--noimg .rv-copy { top: 108px; }
.rv-cat { font: 700 20px/1.2 var(--sans); letter-spacing: .12em; color: #3f3c37; }
.rv-media { margin-top: 6px; font: 700 28px/1.2 var(--sans); }
.rv-title { margin-top: 10px; font: 700 72px/1.08 var(--serif); letter-spacing: -0.02em; overflow: hidden; }
.rv-by { margin-top: 12px; font: 600 26px/1.25 var(--sans); color: #2a2a2a; }
.rv-foot { position: absolute; left: 44px; right: 44px; bottom: 26px; font: 500 18px/1.3 var(--sans); color: #8a867c; }
/* Carton final : même marque, blanche, au-dessus du sport, sans manger le bloc du lien. */
.rv-end { background: ${COVER_BG}; color: #fff; }
.rv-end-col { position: absolute; top: 18px; left: 40px; right: 40px; bottom: 22px; display: flex; flex-direction: column; min-height: 0; }
.rv-end .rv-head { display: flex; align-items: center; justify-content: space-between; gap: 16px; flex: none; }
.rv-end .rv-brand { font-size: 34px; color: #fff; }
.rv-end .rv-brand img { width: 46px; height: 46px; border-radius: 11px; }
.rv-end .rv-count { color: rgba(255,255,255,.62); }
.rv-end-body { flex: 0 0 auto; min-height: 0; display: flex; flex-direction: column; margin-top: 12px; }
.rv-kicker { font: 700 16px/1 var(--sans); letter-spacing: .14em; text-transform: uppercase; color: rgba(255,255,255,.62); }
.rv-h { margin-top: 6px; font: 700 48px/1.05 var(--serif); }
.rv-h-radio { margin-top: 16px; }
.rv-day { display: flex; align-items: center; gap: 12px; margin-top: 12px; font: 700 15px/1 var(--sans); letter-spacing: .1em; color: rgba(255,255,255,.55); }
.rv-day::after { content: ''; flex: 1; height: 1px; background: rgba(255,255,255,.16); }
.rv-game, .rv-show { display: grid; grid-template-columns: var(--tw, 7.5em) minmax(0, 1fr); column-gap: 16px; align-items: start; padding: 7px 0; border-top: 1px solid rgba(255,255,255,.12); }
.rv-game--notime { grid-template-columns: minmax(0, 1fr); }
.rv-time { font: 700 22px/1.2 var(--sans); color: rgba(255,255,255,.88); white-space: nowrap; }
.rv-match { font: 700 24px/1.2 var(--sans); }
.rv-sport { margin-top: 2px; font: 500 18px/1.25 var(--sans); color: rgba(255,255,255,.62); }
.rv-show p { font: 600 22px/1.25 var(--sans); }
.rv-more { margin-top: 8px; font: 600 18px/1.3 var(--sans); color: rgba(255,255,255,.7); }
.rv-more[hidden] { display: none; }
.rv-bottom { flex: 0 0 auto; margin-top: auto; }
.rv-cta { background: #f4f1ea; color: #1a1a1a; border-radius: 22px; padding: 26px 28px 22px; text-align: center; }
.rv-cta p { font: 600 24px/1.3 var(--sans); color: #3a3834; }
.rv-url { margin-top: 6px; font: 700 52px/1.05 var(--serif) !important; color: #111 !important; letter-spacing: -0.02em; }
.rv-credit-line { margin-top: 12px; text-align: center; font: 400 16px/1.35 var(--sans); color: rgba(255,255,255,.58); }
</style></head>
<body>
${htmlPages.join('\n')}
</body></html>`;
  return { html, slides, alt, duration, width: W, height: H, articles: picked.length };
}

/** Ajustements mesurés dans la page (Playwright sérialise cette fonction seule : tout est dedans). */
function fitRevueVideo() {
  function dropBrokenThumbs() {
    for (const im of document.querySelectorAll('.rv-card img')) if (!im.naturalWidth) im.closest('.rv-card')?.remove();
    for (const strip of document.querySelectorAll('.rv-strip')) {
      const n = strip.querySelectorAll('.rv-card').length;
      strip.dataset.n = String(n);
      if (!n) strip.remove();
    }
  }
  function dropBrokenPhotos() {
    for (const im of document.querySelectorAll('.rv-photo > img')) {
      if (im.naturalWidth) continue;
      const page = im.closest('.rv-page');
      im.closest('.rv-photo')?.remove();
      page?.classList.add('rv-article--noimg');
    }
  }
  function fitVideoPhotos() {
    for (const im of document.querySelectorAll('.rv-photo > img')) {
      const box = im.parentElement.getBoundingClientRect();
      if (!im.naturalWidth || !box.width || !box.height) continue;
      const r = (im.naturalWidth / im.naturalHeight) / (box.width / box.height);
      if (r < 1.35 && r > 0.68) continue;
      im.classList.add('rv-photo--contain');
    }
  }
  function fitCover() {
    const col = document.querySelector('.rv-cover-col');
    if (!col) return;
    const foot = document.querySelector('.rv-cover-foot');
    if (foot) {
      let fs = 18;
      while (foot.scrollHeight > 52 && fs > 14) { fs -= 1; foot.style.fontSize = fs + 'px'; }
    }
    let guard = 0;
    while (col.scrollHeight > col.clientHeight + 1 && guard++ < 24) {
      const titles = [...col.querySelectorAll('.rv-stitle')];
      const fs = titles.length ? parseFloat(getComputedStyle(titles[0]).fontSize) : 0;
      const strip = col.querySelector('.rv-strip');
      if (fs > 22) { for (const t of titles) t.style.fontSize = (fs - 1) + 'px'; }
      else if (strip && strip.offsetHeight > 140) strip.style.height = (strip.offsetHeight - 10) + 'px';
      else break;
    }
    let step = 0;
    while (step < 8 && col.clientHeight - col.scrollHeight > 24) {
      step += 1;
      const pad = 7 + step;
      col.querySelectorAll('.rv-som li').forEach((li) => { li.style.paddingTop = pad + 'px'; li.style.paddingBottom = pad + 'px'; });
      if (col.scrollHeight > col.clientHeight + 1) {
        const back = pad - 1;
        col.querySelectorAll('.rv-som li').forEach((li) => { li.style.paddingTop = back + 'px'; li.style.paddingBottom = back + 'px'; });
        break;
      }
    }
  }
  function fitTitles() {
    const out = [];
    for (const h of document.querySelectorAll('.rv-title')) {
      const page = h.closest('.rv-page');
      const foot = page.querySelector('.rv-foot');
      const by = page.querySelector('.rv-by');
      const top = h.getBoundingClientRect().top;
      const limit = (foot ? foot.getBoundingClientRect().top : page.getBoundingClientRect().bottom) - 16 - (by ? by.getBoundingClientRect().height + 12 : 0);
      const available = Math.max(72, limit - top);
      h.style.maxHeight = available + 'px';
      let lo = 40, hi = 112, best = 40;
      const apply = (px) => { h.style.fontSize = px + 'px'; h.style.lineHeight = '1.08'; };
      while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        apply(mid);
        const lh = parseFloat(getComputedStyle(h).lineHeight) || mid * 1.08;
        const lines = Math.max(1, Math.round(h.scrollHeight / lh));
        if (h.scrollHeight > available + 2 || lines > 3) hi = mid - 1;
        else { best = mid; lo = mid + 1; }
      }
      apply(best);
      if (h.scrollWidth > h.clientWidth + 2) h.style.overflowWrap = 'anywhere';
      const lh = parseFloat(getComputedStyle(h).lineHeight) || best * 1.08;
      const lines = Math.max(1, Math.round(h.scrollHeight / lh));
      h.dataset.fs = String(best);
      h.dataset.lines = String(lines);
      out.push({ fs: best, lines });
    }
    return out;
  }
  function fitFinale() {
    const col = document.querySelector('.rv-end-col');
    const body = document.querySelector('.rv-end-body');
    if (!col || !body) return;
    const times = [...body.querySelectorAll('.rv-game .rv-time, .rv-show .rv-time')];
    if (times.length) {
      const w = Math.max(...times.map((t) => { t.style.width = 'max-content'; const r = t.getBoundingClientRect().width; t.style.width = ''; return r; }));
      body.style.setProperty('--tw', Math.ceil(w) + 'px');
    }
    const moreEl = body.querySelector('.rv-more');
    const bump = () => {
      if (!moreEl) return;
      const n = Number(moreEl.dataset.more || 0) + 1;
      moreEl.dataset.more = String(n);
      moreEl.hidden = false;
      moreEl.textContent = `Et ${n}\u00a0autre${n > 1 ? 's' : ''} sur le-radar.ca/sports`;
    };
    const overflow = () => col.scrollHeight > col.clientHeight + 1;
    let guard = 0;
    while (overflow() && guard++ < 16) {
      const games = [...body.querySelectorAll('.rv-game')];
      if (games.length > 1) {
        const row = games[games.length - 1], grp = row.parentElement;
        row.remove();
        if (grp && !grp.querySelector('.rv-game')) grp.remove();
        bump();
        continue;
      }
      const shows = [...body.querySelectorAll('.rv-show')];
      if (shows.length > 1) { shows[shows.length - 1].remove(); continue; }
      break;
    }
    const bottom = col.querySelector('.rv-bottom');
    const gap = () => bottom.getBoundingClientRect().top - body.getBoundingClientRect().bottom;
    let step = 0;
    while (bottom && step < 10 && gap() > 28) {
      step += 1;
      const pad = 7 + step;
      body.querySelectorAll('.rv-game, .rv-show').forEach((row) => { row.style.paddingTop = pad + 'px'; row.style.paddingBottom = pad + 'px'; });
      if (gap() < 8 || col.scrollHeight > col.clientHeight + 1) {
        if (col.scrollHeight > col.clientHeight + 1) {
          const back = Math.max(7, pad - 1);
          body.querySelectorAll('.rv-game, .rv-show').forEach((row) => { row.style.paddingTop = back + 'px'; row.style.paddingBottom = back + 'px'; });
        }
        break;
      }
    }
  }
  dropBrokenThumbs();
  dropBrokenPhotos();
  fitVideoPhotos();
  fitCover();
  const titles = fitTitles();
  fitFinale();
  return { titles };
}

/** Vidéo muette seulement à partir de 2 articles. En dessous, les images fixes restent lisibles. */
const VIDEO_MIN_ARTICLES = 2;
function revueArticleCount(model) {
  if (Number.isInteger(model?.totalItems)) return model.totalItems;
  return Array.isArray(model?.items) ? model.items.length : 0;
}
function revueWantsVideo(model) {
  return revueArticleCount(model) >= VIDEO_MIN_ARTICLES;
}

module.exports = {
  renderRevueVideo, fitRevueVideo, barLayout, videoInk, videoSports, COVER_S, SLIDE_S,
  MAX_ARTICLES, W, H, BAR_H, BAR_GAP, COVER_BG, PAPER, FILL, WORDMARK,
  revueWantsVideo, revueArticleCount, VIDEO_MIN_ARTICLES,
};
