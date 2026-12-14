/**
 * Carrousel LinkedIn d'une revue (document PDF, pages 4:5 de 1080 × 1350 px).
 * LinkedIn affiche un PDF joint comme un carrousel qu'on fait glisser ; c'est le format le plus
 * engageant pour une Page (recherche du 25 nov. 2026). Construit à partir de
 * data/revue/reviews/<id>.json, imprimé par scripts/revue/revue-pdfs.mjs → revue/<id>/linkedin.pdf.
 *
 * Pages : couverture 4:5 (photo pleine, article en tête) · couverture TikTok 9:16 (sommaire sombre,
 * bande de vignettes) · une page par article (jusqu'à MAX_ARTICLES) · page finale.
 * Polices et logo du site.
 */
'use strict';

// Choix et ordre des articles : scripts/revue/revue-social-pick.mjs (note sociale), avant ce rendu.
const MAX_ARTICLES = 8;
const W = 1080, H = 1350;

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const frDate = (day) => {
  const d = new Date(`${day}T12:00:00Z`);
  return Number.isFinite(d.getTime()) ? new Intl.DateTimeFormat('fr-CA', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(d) : '';
};
const authorsOf = (it) => (Array.isArray(it.authors) ? it.authors : [it.authors]).filter(Boolean).join(', ');
// Pied de crédits, comme les images des réseaux sociaux (affiches/social-une.js → layoutCredit) : contenus crédités,
// indépendance, licence de la mise en page. Copyleft dessiné par un « © » retourné (🄯 absent des polices du rendu sans tête).
const COPYLEFT = '<span class="li-cl" aria-label="copyleft">©</span>';
// Deux lignes insécables, jamais coupées (demande de Charles) : crédits des contenus, puis indépendance et mise en page.
const CREDITS = `<span class="li-nowrap">Articles et photos crédités à leurs auteurs et à leurs médias d’origine.</span><br /><span class="li-nowrap">Projet indépendant, sans affiliation · Mise en page ${COPYLEFT}\u00A0Azdak CC\u00A0BY\u00A04.0.</span>`;
const creditsLine = (cls = '') => `<p class="li-credits${cls ? ' ' + cls : ''}">${CREDITS}</p>`;
// Marque des pages intérieures : même logo et même nom en serif que la couverture, en plus petit (jamais en texte simple).
const BRAND_SM = '<span class="li-brand-sm"><img src="/assets/icon-512.png" alt="" /><span>LE\u2011RADAR.ca</span></span>';
// Listes de matchs : même logique que les stories (PR 609) — genre en toutes lettres, tri chronologique, pagination,
// sous-titre exact. « Basketball (F) » → « Basketball féminin » (29 nov. 2026, Charles).
const fs = require('fs');
const path = require('path');
const IC = require('../institution-color-lib.js');
const core = require('../social/match-list-core.cjs');
const { sportLabelFr } = core;
// « CHYZ 94,3 » → « CHYZ 94,3 FM » ; « CJLO 1690AM » inchangé. Même règle que La une (scripts/social/une-lib.mjs → fmLabel).
const fmLabel = (name) => { const n = String(name || '').trim(); return /\d{2,3},\d$/.test(n) ? `${n} FM` : n; };
const REVUES_URL = 'https://le-radar.ca/revues/';
const clip = (s, n) => { const t = String(s || '').trim(); return t.length <= n ? t : t.slice(0, n - 1).replace(/\s+\S*$/, '') + '…'; };

function articlePage(it, i, total, model) {
  const img = it.image ? `<div class="li-photo"><img src="${esc(it.image)}" alt="" />${it.credit ? `<span class="li-credit">${esc(it.credit)}</span>` : ''}</div>` : '';
  const kicker = [it.theme, it.source, it.institution].filter(Boolean).map(esc).join(' · ');
  const text = it.resume || it.excerpt || '';
  return `<section class="li-page li-article${img ? '' : ' li-article--noimg'}">
  <header class="li-top">${BRAND_SM}</header>
  ${img}
  <div class="li-body">
    <p class="li-kicker">${kicker}</p>
    <h2 class="li-title">${esc(clip(it.title, 140))}</h2>
    <p class="li-byline">${authorsOf(it) ? `Par ${esc(authorsOf(it))} · ` : ''}${esc(it.source || '')}</p>
    ${text ? `<p class="li-text">${esc(clip(text, 230))}</p>` : ''}
  </div>
  <footer class="li-foot"><p>${esc(model.edition?.label || 'La revue')} · ${esc(frDate(model.edition?.day))}</p>${creditsLine()}</footer>
</section>`;
}


// Photo d’article utilisable dans la bande de vignettes : vraie photo, pas une image de banque, pas un logo de média.
const COVER_LOGO = /(?:^|[\/_-])(?:logo|favicon|site-?icon|apple-touch-icon|placeholder)[^\/]*$|\/banner\.png$|(?:^|[\/_-])default[._-]/i;
const photoKey = (url) => String(url || '').trim().split(/[?#]/)[0];
const mediaKey = (it) => String(it?.source || it?.theme || it?.institution || '').trim();
/**
 * Jusqu’à 4 articles de couverture. Un média à la fois, dans l’ordre de rang :
 * le premier de chaque média avant le deuxième du même média. À l’intérieur d’un média, l’ordre reçu
 * (le rang du carrousel) est conservé.
 */
function coverHighlights(items = [], max = 4) {
  const groups = [];
  const by = new Map();
  for (const it of items || []) {
    if (!it || (!it.title && !it.source)) continue;
    const key = mediaKey(it);
    if (!by.has(key)) { const g = []; by.set(key, g); groups.push(g); }
    by.get(key).push(it);
  }
  const out = [];
  while (out.length < max && groups.some((g) => g.length)) {
    for (const g of groups) {
      if (!g.length || out.length >= max) continue;
      out.push(g.shift());
    }
  }
  return out;
}
function coverPhotoUrl(it) {
  const raw = String(it?.image || '').trim();
  const url = photoKey(raw);
  if (!url || it?.imageStock || COVER_LOGO.test(url)) return '';
  return raw;
}
/** Vignettes de la couverture : les photos des articles du sommaire, mêmes ordre et diversité, sans doublon. */
function coverPhotos(items = []) {
  const seen = new Set(), out = [];
  for (const it of coverHighlights(items)) {
    const raw = coverPhotoUrl(it);
    const url = photoKey(raw);
    if (!raw || seen.has(url)) continue;
    seen.add(url);
    out.push(raw);
  }
  return out;
}
/**
 * Couverture sans article : on nomme ce que l'édition contient vraiment.
 * Jamais « 0 article des médias étudiants du Québec ».
 */
function coverQuietLine(model = {}) {
  const next = (model.sports?.next || []).length > 0;
  const results = (model.sports?.results || []).length > 0;
  const radio = (model.radio || []).some((r) => (r.shows || []).length);
  if (next && results && radio) return 'Prochains matchs, résultats et radios étudiantes';
  if (next && radio) return 'Horaire des prochains matchs et radios étudiantes';
  if (results && radio) return 'Résultats du sport étudiant et radios étudiantes';
  if (next && results) return 'Prochains matchs et résultats du sport étudiant';
  if (next) return 'Horaire des prochains matchs';
  if (results) return 'Résultats du sport étudiant';
  if (radio) return 'Horaires des radios étudiantes';
  return 'Sport et radios étudiantes';
}
// Même phrase que l’ancienne couverture : le décompte de l’édition, puis « Glissez → » sur sa ligne.
function editionCountLine(model, total) {
  if (!total) return coverQuietLine(model);
  const n = `${total} article${total > 1 ? 's' : ''}`;
  return model.totalItems > total
    ? `${n} choisi${total > 1 ? 's' : ''} parmi les ${model.totalItems} de la revue`
    : `${n} des médias étudiants du Québec`;
}
const BRAND = (() => { try { return JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'brand-colors.json'), 'utf8')); } catch { return {}; } })();
const COVER_BG = '#0c0d10';
const COVER_INK = '#e4a4cc';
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
/** Nom de média sur le fond #0c0d10 : couleur d’établissement (brand-colors.json), éclaircie s’il le faut pour 4,5:1. */
function mediaInk(it) {
  for (const name of [it?.institution, it?.source, institutionOfSource(it?.source)]) {
    const c = name && IC.paint(String(name), BRAND, [COVER_BG], '');
    if (c) return c;
  }
  return COVER_INK;
}
/**
 * Couverture TikTok seulement : fond sombre, titre d’édition, bande de vignettes 3:4, sommaire.
 * Le 4:5 (Instagram, Facebook, LinkedIn) garde la photo pleine de l’article en tête.
 */
function sommaireCover(model, items) {
  const lines = coverHighlights(items);
  const photos = coverPhotos(items);
  const title = [model.edition?.emoji, model.edition?.label || 'La revue'].filter(Boolean).join(' ');
  const cards = photos.map((url) => `<figure class="li-card"><img src="${esc(url)}" alt="" /></figure>`).join('');
  const rows = lines.map((it) => `<li><span class="li-som-src" style="color:${mediaInk(it)}">${esc(it.source || it.theme || it.institution || '')}</span><span class="li-som-title">${esc(clip(it.title || '', 200))}</span></li>`).join('');
  return `<section class="li-page li-cover li-tt-cover" data-thumbs="${photos.length}">
  <div class="li-cover-col">
    <div class="li-brand"><img src="/assets/icon-512.png" alt="" /><span>LE\u2011RADAR.ca</span></div>
    <h1 class="li-edition">${esc(title)}</h1>
    <p class="li-date">${esc(frDate(model.edition?.day))}</p>
    <div class="li-strip" data-n="${photos.length}">${cards}</div>
    <div class="li-cover-lower">
      <ol class="li-sommaire">${rows}</ol>
      <div class="li-cover-tail">
        <p class="li-swipe">${esc(editionCountLine(model, items.length))}</p>
        <p class="li-go">Glissez\u00A0→</p>
      </div>
    </div>
  </div>
  <footer class="li-foot">${creditsLine()}</footer>
</section>`;
}

/** Vignette dont l’image n’a pas chargé : retirée, et la bande se rééquilibre (1, 2 ou 3 cartes). */
function dropBrokenCoverCards() {
  for (const im of document.querySelectorAll('.li-card img')) if (!im.naturalWidth) im.closest('.li-card')?.remove();
  let n = 0;
  for (const strip of document.querySelectorAll('.li-strip')) {
    const cards = strip.querySelectorAll('.li-card');
    strip.dataset.n = String(cards.length);
    const page = strip.closest('.li-cover');
    if (page) page.dataset.thumbs = String(cards.length);
    if (!cards.length) strip.remove();
    n += cards.length;
  }
  return n;
}

function tiktokArticlePage(it, model) {
  const img = it.image ? `<div class="li-photo li-photo-full"><img src="${esc(it.image)}" alt="" />${it.credit ? `<span class="li-credit">${esc(it.credit)}</span>` : ''}</div>` : '';
  const kicker = [it.theme, it.source, it.institution].filter(Boolean).map(esc).join(' · ');
  const text = it.resume || it.excerpt || '';
  return `<section class="li-page li-article${img ? '' : ' li-article--noimg'}">
  <header class="li-top">${BRAND_SM}</header>
  ${img}
  <div class="li-body">
    <p class="li-kicker">${kicker}</p>
    <h2 class="li-title">${esc(clip(it.title, 140))}</h2>
    <p class="li-byline">${authorsOf(it) ? `Par ${esc(authorsOf(it))} · ` : ''}${esc(it.source || '')}</p>
    ${text ? `<p class="li-text">${esc(clip(text, 230))}</p>` : ''}
  </div>
  <footer class="li-foot"><p>${esc(model.edition?.label || 'La revue')} · ${esc(frDate(model.edition?.day))}</p>${creditsLine()}</footer>
</section>`;
}

function tiktokFinalePage(plan, shows) {
  const sportHtml = plan.inline ? sportsBlock(plan.inline, { inline: true }) : '';
  const radioHtml = shows.length
    ? `<h2 class="li-h">Radios étudiantes</h2><ul class="li-list">${shows.map((s) => `<li><span class="li-l1">${esc(fmLabel(s.station))} · ${esc(s.title)}</span><span class="li-l2">${esc(s.when || '')}</span></li>`).join('')}</ul>`
    : '';
  return `<section class="li-page li-end">
  <header class="li-top">${BRAND_SM}</header>
  <div class="li-end__body"><p class="li-kicker">Et aussi</p>${sportHtml}${radioHtml}</div>
  <div class="li-cta"><p>Toutes les revues, avec les liens vers chaque média :</p><p class="li-url">${esc(REVUES_URL.replace(/^https?:\/\//, '').replace(/\/$/, ''))}</p></div>
  <footer class="li-foot">${creditsLine()}</footer>
</section>`;
}

// ── Sport étudiant (30 nov. 2026, Charles : « Faudrait revoir aussi comment est disposé les résultats en fin de revue ») ──
// Avant : une seule liste mêlant résultats et matchs à venir, « Sport · Équipe (Sigle) 84-51 Équipe (Sigle) » sur une ligne
// qui se coupait au milieu d'un nom, « Chez les … » deviné pour les résultats, 2 résultats au plus et le reste retiré en
// silence. Désormais, comme les stories (PR 609) : résultats et à venir séparés, regroupés par jour, en ordre
// chronologique, une équipe par ligne, pointage en colonne, perdant atténué, police mesurée, pagination plutôt que tasser.
/** Images d'un carrousel Instagram ou Facebook : 10 au plus (couverture + articles + pages de fin). */
const CAROUSEL_MAX = 10;
/** Page de fin partagée avec la radio et le lien (carrousel déjà plein) : 3 matchs au plus. */
const SPORT_INLINE_MAX = 3;
const isSail = (g) => g?.sportKey === 'sailing' || /^voile\b/i.test(String(g?.sport || '')) || String(g?.kind || '').startsWith('regatta');
const NBH = '\u2011';
const moreText = (n) => (n > 0 ? `Et ${n}\u00a0autre${n > 1 ? 's' : ''} sur le${NBH}radar.ca/sports` : '');

/** Une rencontre → lignes du gabarit (jamais de « Chez les … » deviné : le verbe « reçoit » / « visite » le dit déjà). */
function sportRow(g, list) {
  const t = g.teams || [], res = list === 'resultats', two = t.length === 2;
  const sc = (z) => (z && z.score != null && z.score !== '' ? String(z.score) : '');
  const sa = sc(t[0]), sb = sc(t[1]), num = /^\d+$/;
  const win = res && two && !g.tie && num.test(sa) && num.test(sb) && Number(sa) !== Number(sb) ? (Number(sa) > Number(sb) ? 'a' : 'b') : '';
  const place = g.kind === 'classement' && g.place ? `${String(g.place).replace('/', ' sur ')}${g.event ? `, ${g.event}` : ''}` : '';
  return {
    date: g.date || '', time: res ? '' : core.frHour(g.time), keep: isSail(g),
    sport: `${g.emoji ? g.emoji + ' ' : ''}${sportLabelFr(g.sport, g.sportKey)}`, sportName: sportLabelFr(g.sport, g.sportKey), venue: String(g.venue || '').trim(),
    a: t.length ? core.teamLabel(t[0]) : String(g.title || g.text || ''), b: two ? core.teamLabel(t[1]) : (place || String(g.event || '')),
    sa: two ? sa : '', sb: two ? sb : '', verb: !res && two ? String(g.verb || '') : '', win,
  };
}

/**
 * Une ligne par rencontre. La revue garde parfois la même rencontre deux fois (avec et sans l'heure : revue du 26 nov.
 * soir, « Stingers visite Carabins » en double) : même jour, même sport, mêmes équipes (et même pointage) → la version
 * avec l'heure. Une « rencontre » d'une équipe contre elle-même (« Bleu Marin (la Gaspésie et des Îles) visite Bleu Marin
 * (la Gaspésie et des Îles) », données RSEQ du 29 nov.) n'est pas montrée : on ne sait pas laquelle des deux est la bonne.
 */
function dedupeGames(list = []) {
  const who = (z) => `${z?.name || ''}|${z?.inst || ''}`;
  const base = (g) => [g.date, g.sport, g.kind, (g.teams || []).map((z) => `${who(z)}:${z.score ?? ''}`).sort().join('§'), g.event || ''].join('¦');
  const keep = list.filter((g) => !((g.teams || []).length === 2 && who(g.teams[0]) === who(g.teams[1])));
  const timed = new Set(keep.filter((g) => g.time).map(base));
  const seen = new Set(), out = [];
  for (const g of keep) {
    const k = base(g);
    // Sans heure, alors que la même rencontre est connue avec son heure : doublon. Deux heures différentes : deux matchs.
    if (!g.time && timed.has(k)) continue;
    const kk = `${k}¦${g.time || ''}`;
    if (seen.has(kk)) continue;
    seen.add(kk); out.push(g);
  }
  return out;
}

/**
 * Pages sport du carrousel, selon la place laissée par les articles (10 images au plus) et le nombre de rencontres :
 *  - une liste d'au moins PAGE_MIN rencontres a sa page (« Résultats récents », « Prochains matchs »), 5 au plus ;
 *  - une liste plus courte va sur la page de fin, avec la radio et le lien (3 rencontres au plus) : jamais une page
 *    à moitié vide (30 nov. 2026 : « Prochains matchs » à 2 lignes, les deux tiers de la page vides) ;
 *  - deux listes courtes qui ne tiennent pas sur la page de fin : une page « Sport étudiant » commune (5 au plus) ;
 *  - une seule place libre et deux listes longues : la page commune (2 résultats, 3 matchs à venir) ;
 *  - aucune place libre (8 articles) : 3 rencontres au plus sur la page de fin.
 * Choix : les plus populaires (scripts/revue/revue-social-pick.mjs → pickSports), la voile toujours, hors plafond.
 * Affichage : chronologique (résultats du plus récent au plus ancien, à venir du plus proche au plus lointain).
 * Ce qui n'est pas montré est annoncé (« Et 12 autres sur le‑radar.ca/sports »), jamais retiré en silence.
 */
const PAGE_MIN = 4;
function sportsPlan(model = {}, nItems = 0) {
  const res = dedupeGames(model.sports?.results || []), nxt = dedupeGames(model.sports?.next || []);
  const plan = { pages: [], inline: null };
  if (!res.length && !nxt.length) return plan;
  const free = Math.max(0, CAROUSEL_MAX - 2 - nItems);
  const P = core.LIST_PER_PAGE, I = SPORT_INLINE_MAX;
  const take = (list, n) => { const sail = list.filter(isSail); return [...sail, ...list.filter((g) => !isSail(g)).slice(0, Math.max(0, n))]; };
  const section = (list, all, n) => {
    const shown = take(all, n);
    return { list, heading: list === 'resultats' ? 'Résultats' : 'À venir', more: all.length - shown.length,
      rows: core.chronological(shown, { desc: list === 'resultats' }).map((g) => sportRow(g, list)) };
  };
  const block = (title, sections) => {
    const days = sections.flatMap((x) => x.rows.map((r) => r.date)).filter(Boolean).sort();
    return { title, sub: core.dayRange(days[0], days.at(-1)), sections, more: sections.reduce((n, x) => n + x.more, 0) };
  };
  const titleOf = (list) => (list === 'resultats' ? 'Résultats récents' : 'Prochains matchs');
  const R = (n) => (res.length ? [section('resultats', res, n)] : []), N = (n) => (nxt.length ? [section('avenir', nxt, n)] : []);
  // Sans place libre : la page de fin seulement.
  if (!free) { plan.inline = block('Sport étudiant', res.length && nxt.length ? [...R(1), ...N(I - 1)] : [...R(I), ...N(I)]); return plan; }
  const longR = res.length >= PAGE_MIN, longN = nxt.length >= PAGE_MIN;
  if (longR && longN) {
    if (free >= 2) plan.pages = [block(titleOf('resultats'), R(P)), block(titleOf('avenir'), N(P))];
    else plan.pages = [block('Sport étudiant', [...R(2), ...N(P - 2)])];
  } else if (longR || longN) {
    // La liste longue a sa page ; la courte (s'il y en a une) va sur la page de fin.
    plan.pages = [block(titleOf(longR ? 'resultats' : 'avenir'), longR ? R(P) : N(P))];
    const short = longR ? N(I) : R(I);
    if (short.length) plan.inline = block('Sport étudiant', short);
  } else if (res.length + nxt.length <= I) {
    plan.inline = block('Sport étudiant', [...R(I), ...N(I)]);
  } else {
    const r = Math.min(res.length, P - Math.min(nxt.length, 2));
    plan.pages = [block(res.length && nxt.length ? 'Sport étudiant' : titleOf(res.length ? 'resultats' : 'avenir'), [...R(r), ...N(P - r)])];
  }
  return plan;
}

/** Source des données affichées (pied de page) : RSEQ pour les résultats, le calendrier et les salles ; CICSA pour la voile. */
function sportsSource(blk) {
  const rows = blk.sections.flatMap((x) => x.rows), lists = blk.sections.map((x) => x.list);
  const what = [lists.includes('resultats') ? 'Résultats' : '', lists.includes('avenir') ? 'calendrier' : '', rows.some((r) => r.venue) ? 'salles' : ''].filter(Boolean);
  const txt = what.length > 1 ? `${what.slice(0, -1).join(', ')} et ${what.at(-1)}` : what[0] || 'Calendrier';
  return `${txt.replace(/^./, (c) => c.toUpperCase())} : ${rows.some((r) => r.keep) ? 'RSEQ et CICSA' : 'RSEQ'}.`;
}

/** Bloc de rencontres : sections (Résultats / À venir), en-têtes de jour, une équipe par ligne, pointage en colonne. */
function sportsBlock(blk, { inline = false } = {}) {
  const two = blk.sections.length > 1;
  const secs = blk.sections.map((x) => {
    const res = x.list === 'resultats', groups = new Map();
    for (const r of x.rows) { if (!groups.has(r.date)) groups.set(r.date, []); groups.get(r.date).push(r); }
    // Un seul jour sur la page (et une seule liste) : il est déjà le sous-titre, pas d'en-tête en double.
    const showDay = two || inline || groups.size > 1;
    // Page de fin (place comptée) : pas de titre de section, l'en-tête du jour le porte (« Résultats · Mardi 24 novembre »).
    const dayTxt = (day) => (inline ? `${x.heading} · ${core.cap(core.frDay(day))}` : core.cap(core.frDay(day)));
    const grp = [...groups].map(([day, rows]) => `<div class="li-sp-grp">${showDay && day ? `<h4 class="li-sp-day">${esc(dayTxt(day))}</h4>` : ''}${rows.map((r) => {
      const tl = (name, score, side, verb) => `<p class="li-sp-tl${r.win && r.win !== side ? ' lose' : r.win === side ? ' win' : ''}">${verb ? `<span class="li-sp-vb">${esc(verb)}</span>` : ''}<span class="li-sp-tn">${esc(name)}</span>${res && score !== '' ? `<b class="li-sp-sc">${esc(score)}</b>` : ''}</p>`;
      return `<div class="li-sp-row" data-date="${esc(r.date)}"${r.keep ? ' data-keep="1"' : ''}>${res ? '' : `<b class="li-sp-t">${esc(r.time)}</b>`}<div class="li-sp-body">${tl(r.a, r.sa, 'a')}${r.b ? tl(r.b, r.sb, 'b', r.verb) : ''}<small class="li-sp-sp">${esc([r.sport, r.venue].filter(Boolean).join(' · '))}</small></div></div>`;
    }).join('')}</div>`).join('');
    return `<div class="li-sp-sec ${res ? 'li-sp-res' : 'li-sp-sched'}">${two && !inline ? `<h3 class="li-sp-h">${esc(x.heading)}</h3>` : ''}${grp}</div>`;
  }).join('');
  const head = inline
    ? `<h2 class="li-h">🏟️ Sport étudiant</h2>`
    : `<div class="li-sp-head"><h2 class="li-sp-title">🏟️ ${esc(blk.title)}</h2>${blk.sub ? `<p class="li-sp-sub">${esc(blk.sub)}</p>` : ''}</div>`;
  return `${head}<div class="li-sp-list${inline ? ' li-sp-inline' : ''}" data-more="${blk.more}">${secs}</div><p class="li-sp-more"${blk.more ? '' : ' hidden'}>${esc(moreText(blk.more))}</p>`;
}

/** Page sport du carrousel (4:5 ou TikTok). */
function sportsPage(blk, { tiktok = false } = {}) {
  return `<section class="li-page li-sports">
  <header class="li-top">${BRAND_SM}${tiktok ? '' : '<span class="li-count">Et aussi</span>'}</header>
  <div class="li-sp">${tiktok ? '<p class="li-kicker">Et aussi</p>' : ''}${sportsBlock(blk)}</div>
  <footer class="li-foot">${tiktok ? '' : '<p>Journaux, radios et sports étudiants du Québec, réunis au même endroit</p>'}<p class="li-datasrc">${esc(sportsSource(blk))}</p>${creditsLine()}</footer>
</section>`;
}

/**
 * Photo d'article dont le rapport s'écarte de plus de 25 % du cadre (16:9 dans un cadre presque carré) : image entière
 * (contain) sur un fond flouté de la même image, plutôt qu'un recadrage qui coupe un titre incrusté (« BON MATI / CHUC »,
 * revue du soir du 30 nov. 2026). Appelée par page.evaluate (scripts/revue/revue-pdfs.mjs), images déjà chargées.
 */
function fitPhotos() {
  let n = 0;
  for (const im of document.querySelectorAll('.li-photo > img:not(.li-photo__bg), .li-cover > img.li-cover__img')) {
    const box = im.parentElement.getBoundingClientRect();
    if (!im.naturalWidth || !box.width || !box.height) continue;
    const r = (im.naturalWidth / im.naturalHeight) / (box.width / box.height);
    // Recadrer pour remplir le cadre agrandirait l'image de plus de 1,5 fois : floue (605 px étirés sur 1 080, une du
    // 30 nov. 2026). Image entière sur fond flouté, comme pour un rapport trop différent du cadre.
    const upscale = Math.max(box.width / im.naturalWidth, box.height / im.naturalHeight);
    if (r < 1.25 && r > 0.8 && upscale <= 1.5) continue;
    const bg = im.cloneNode(false);
    bg.className = 'li-photo__bg';
    bg.removeAttribute('style');
    im.before(bg);
    im.classList.add('li-photo--contain');
    // Taille réelle plafonnée à 1,5× sa résolution, centrée (le flou remplit le reste du cadre).
    const k = Math.min(box.width / im.naturalWidth, box.height / im.naturalHeight, 1.5);
    const w = Math.round(im.naturalWidth * k), h = Math.round(im.naturalHeight * k);
    Object.assign(im.style, { position: 'absolute', width: `${w}px`, height: `${h}px`, left: `${Math.round((box.width - w) / 2)}px`, top: `${Math.round((box.height - h) / 2)}px`, inset: 'auto', objectFit: 'contain' });
    im.style.left = `${Math.round((box.width - w) / 2)}px`; im.style.top = `${Math.round((box.height - h) / 2)}px`;
    n++;
  }
  return n;
}
/**
 * Ajustement au rendu (page.evaluate, scripts/revue/revue-pdfs.mjs) : une seule taille de police par liste, la plus grande
 * qui tient, jamais sous 26 px (équipes sur une ligne, colonne d'heure à la largeur de la plus longue). Un nom trop long à la taille minimale
 * passe à la ligne d'un bloc (jamais coupé au tiret). En dernier recours seulement, les rencontres les plus éloignées sont
 * retirées et ajoutées au renvoi « Et N autres sur le‑radar.ca/sports » : rien n'est coupé, rien ne se chevauche.
 */
function fitSportsLists() {
  const out = [];
  for (const ml of document.querySelectorAll('.li-sp-list')) {
    const page = ml.closest('.li-page'), tt = page && page.offsetHeight > 1500;
    const max = ml.classList.contains('li-sp-inline') ? 32 : (tt ? 46 : 44), min = 26;
    const times = () => [...ml.querySelectorAll('.li-sp-t')];
    const apply = (f) => {
      ml.style.setProperty('--fs', f + 'px');
      const ts = times(); if (!ts.length) return;
      ml.style.setProperty('--tw', 'auto');
      const w = Math.max(0, ...ts.map((t) => { t.style.width = 'max-content'; const r = t.getBoundingClientRect().width; t.style.width = ''; return r; }));
      ml.style.setProperty('--tw', Math.ceil(w) + 'px');
    };
    // Le nom (.li-sp-tn) rétrécit dans sa ligne flexible : c'est lui qu'il faut mesurer, sinon il déborde sous le pointage
    // sans que la ligne entière paraisse trop large (« Cyclones (Lanaudière à L'Assomption) » sur le « 0 », TikTok).
    const wideEls = () => [...ml.querySelectorAll('.li-sp-tn, .li-sp-tl, .li-sp-sp, .li-sp-day')].filter((p) => p.scrollWidth > p.clientWidth + 1);
    const tall = () => ml.scrollHeight > ml.clientHeight + 1;
    let f = max; apply(f);
    while (f > min && (wideEls().length || tall())) { f -= 1; apply(f); }
    for (const p of wideEls()) (p.classList.contains('li-sp-tn') ? p.parentElement : p).classList.add('wrap');
    let dropped = 0;
    while (tall()) {
      const rows = [...ml.querySelectorAll('.li-sp-row:not([data-keep])')];
      if (rows.length <= 1) break;
      const r = rows[rows.length - 1], grp = r.parentElement; r.remove(); dropped++;
      if (!grp.querySelector('.li-sp-row')) grp.remove();
    }
    const more = Number(ml.dataset.more || 0) + dropped, p = ml.nextElementSibling;
    if (p && p.classList.contains('li-sp-more') && more) { p.hidden = false; p.textContent = `Et ${more}\u00a0autre${more > 1 ? 's' : ''} sur le\u2011radar.ca/sports`; }
    ml.dataset.fs = String(f); ml.dataset.dropped = String(dropped);
    out.push({ fs: f, dropped, rows: ml.querySelectorAll('.li-sp-row').length });
  }
  return out;
}

function renderLinkedInCarousel(model = {}, { tiktok = false } = {}) {
  const W = 1080, H = tiktok ? 1920 : 1350;
  const items = (model.items || []).slice(0, MAX_ARTICLES);
  const lead = items[0] || {};
  const cover = model.image?.url || lead.image || '';
  // Ordre déjà décidé par scripts/revue/revue-social-pick.mjs (popularité) ; disposition : sportsPlan (pages sport).
  const plan = sportsPlan(model, items.length);
  const shows = (model.radio || []).flatMap((r) => (r.shows || []).slice(0, 1).map((s) => ({ station: r.station, ...s }))).slice(0, 4);
  const total = items.length;
  const swipe = editionCountLine(model, total);
  const pages = tiktok ? [
    sommaireCover(model, items),
    ...items.map((it) => tiktokArticlePage(it, model)),
    ...plan.pages.map((blk) => sportsPage(blk, { tiktok: true })),
    tiktokFinalePage(plan, shows),
  ] : [
    `<section class="li-page li-cover${items.length ? '' : ' li-cover--quiet'}">
  ${cover ? `<img class="li-cover__img" src="${esc(cover)}" alt="" />` : ''}
  <div class="li-cover__shade"></div>
  <div class="li-cover__content">
    <div class="li-brand"><img src="/assets/icon-512.png" alt="" /><span>LE\u2011RADAR.ca</span></div>
    <p class="li-edition">${esc(model.edition?.emoji || '')} ${esc(model.edition?.label || 'La revue')}</p>
    <p class="li-date">${esc(frDate(model.edition?.day))}</p>
    ${lead.title ? `<p class="li-lead-k">À la une · ${esc(lead.source || '')}</p><h1 class="li-lead">${esc(clip(lead.title, 120))}</h1>` : ''}
    <p class="li-swipe${lead.title ? '' : ' li-swipe--quiet'}">${esc(swipe)} · glissez →</p>
  </div>
  ${model.image?.credit ? `<span class="li-credit li-credit--cover">${esc(model.image.credit)}</span>` : ''}
  ${creditsLine('li-credits--cover')}
</section>`,
    ...items.map((it, i) => articlePage(it, i, total, model)),
    ...plan.pages.map((blk) => sportsPage(blk)),
    `<section class="li-page li-end">
  <header class="li-top">${BRAND_SM}<span class="li-count">Et aussi</span></header>
  <div class="li-end__body">
  ${plan.inline ? sportsBlock(plan.inline, { inline: true }) : ''}
  ${shows.length ? `<h2 class="li-h">📻 Radios étudiantes</h2><ul class="li-list">${shows.map((s) => `<li><b>${esc(fmLabel(s.station))}</b> · ${esc(s.title)} · ${esc(s.when || '')}</li>`).join('')}</ul>` : ''}
  </div>
  <div class="li-cta"><p>Toutes les revues, avec les liens vers chaque média :</p><p class="li-url">${esc(REVUES_URL.replace(/^https?:\/\//, '').replace(/\/$/, ''))}</p></div>
  <footer class="li-foot"><p>Journaux, radios et sports étudiants du Québec, réunis au même endroit</p>${plan.inline || shows.length ? `<p class="li-datasrc">${[plan.inline ? sportsSource(plan.inline) : '', shows.length ? 'Horaires : stations de radio étudiantes.' : ''].filter(Boolean).join(' ')}</p>` : ''}${creditsLine()}</footer>
</section>`,
  ];
  return `<!doctype html>
<html lang="fr"><head><meta charset="utf-8" /><title>${esc(model.headline || 'La revue du Radar')} — carrousel LinkedIn</title>
<style>
@font-face { font-family: 'Source Serif 4'; src: url(/mobile/app/fonts/source-serif-4-700.woff2) format('woff2'); font-weight: 700; }
@font-face { font-family: 'Source Serif 4'; src: url(/mobile/app/fonts/source-serif-4-600.woff2) format('woff2'); font-weight: 600; }
@font-face { font-family: 'Inter'; src: url(/mobile/app/fonts/inter-400.woff2) format('woff2'); font-weight: 400; }
@font-face { font-family: 'Inter'; src: url(/mobile/app/fonts/inter-600.woff2) format('woff2'); font-weight: 600; }
@font-face { font-family: 'Inter'; src: url(/mobile/app/fonts/inter-700.woff2) format('woff2'); font-weight: 700; }
@page { size: ${W}px ${H}px; margin: 0; }
* { box-sizing: border-box; margin: 0; padding: 0; }
html, body { background: #111; }
:root { --serif: 'Source Serif 4', Georgia, serif; --sans: 'Inter', system-ui, sans-serif; --accent: #b3478f; --ink: #111; --paper: #faf8f4; }
.li-page { width: ${W}px; height: ${H}px; position: relative; overflow: hidden; break-after: page; background: var(--paper); color: var(--ink); font-family: var(--sans); }
.li-page:last-child { break-after: auto; }
.li-top { position: absolute; top: 44px; left: 64px; right: 64px; display: flex; align-items: center; justify-content: space-between; font: 700 26px/1 var(--sans); letter-spacing: .08em; text-transform: uppercase; color: #555; z-index: 2; }
.li-brand-sm { display: flex; align-items: center; gap: 12px; font: 700 34px/1 var(--serif); letter-spacing: -0.02em; text-transform: none; color: var(--ink); }
.li-brand-sm img { width: 44px; height: 44px; border-radius: 10px; }
.li-foot { position: absolute; left: 64px; right: 64px; bottom: 36px; font: 600 24px/1.3 var(--sans); color: #666; border-top: 3px solid var(--ink); padding-top: 16px; }
.li-credits, .li-datasrc { margin-top: 8px; font: 400 17px/1.35 var(--sans); color: #777; }
.li-cl { display: inline-block; transform: scaleX(-1); }
.li-nowrap { white-space: nowrap; }
.li-credit { position: absolute; right: 16px; bottom: 12px; font: 400 18px/1.2 var(--sans); color: #fff; background: rgba(0,0,0,.55); padding: 4px 10px; border-radius: 6px; }
/* Couverture 4:5 : photo pleine, article en tête. Le sommaire TikTok est plus bas, sous .li-tt-cover. */
.li-cover { background: #111; color: #fff; }
.li-cover__img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
.li-cover__shade { position: absolute; inset: 0; background: linear-gradient(180deg, rgba(0,0,0,.55) 0%, rgba(0,0,0,.1) 35%, rgba(0,0,0,.85) 72%); }
.li-cover__content { position: absolute; inset: 64px 64px 120px; display: flex; flex-direction: column; }
.li-brand { display: flex; align-items: center; gap: 22px; font: 700 66px/1 var(--serif); }
.li-brand img { width: 92px; height: 92px; border-radius: 20px; }
.li-edition { margin-top: 40px; font: 700 58px/1.1 var(--serif); }
.li-date { margin-top: 10px; font: 600 34px/1.2 var(--sans); color: #ddd; }
.li-lead-k { margin-top: auto; font: 700 28px/1 var(--sans); letter-spacing: .08em; text-transform: uppercase; color: #f3c1e3; }
.li-lead { margin-top: 18px; font: 700 64px/1.08 var(--serif); }
.li-swipe { margin-top: 30px; font: 600 30px/1.3 var(--sans); color: #eee; }
.li-cover .li-swipe--quiet { margin-top: auto; }
/* Édition sans article : crédit de la photo de campus, souvent long, au-dessus du pied. */
.li-cover--quiet .li-cover__content { bottom: 168px; }
.li-cover--quiet .li-credit--cover { left: 64px; right: 64px; bottom: 108px; max-width: none; text-align: right; background: none; color: rgba(255,255,255,.8); padding: 0; }
.li-credit--cover { bottom: 24px; right: 24px; }
.li-credits--cover { position: absolute; left: 64px; right: 300px; bottom: 26px; margin: 0; color: rgba(255,255,255,.75); z-index: 2; }
/* Articles */
.li-photo { position: absolute; top: 100px; left: 64px; right: 64px; height: 640px; border-radius: 18px; overflow: hidden; background: #ddd; }
.li-photo img { width: 100%; height: 100%; object-fit: cover; display: block; }
.li-photo img.li-photo--contain { position: relative; object-fit: contain; object-position: center !important; }
.li-cover img.li-photo--contain { object-fit: contain; z-index: 0; }
.li-cover img.li-photo__bg { position: absolute; inset: -24px; width: calc(100% + 48px); height: calc(100% + 48px); filter: blur(22px) brightness(.55); object-fit: cover; z-index: 0; }
.li-photo img.li-photo__bg { position: absolute; inset: -24px; width: calc(100% + 48px); height: calc(100% + 48px); filter: blur(22px) brightness(.8); object-fit: cover; }
.li-body { position: absolute; top: 776px; left: 64px; right: 64px; bottom: 150px; display: flex; flex-direction: column; }
.li-article--noimg .li-body { top: 150px; }
.li-kicker { font: 700 26px/1.2 var(--sans); letter-spacing: .06em; text-transform: uppercase; color: var(--accent); }
.li-title { margin-top: 14px; font: 700 50px/1.1 var(--serif); }
.li-article--noimg .li-title { font-size: 72px; }
.li-byline { margin-top: 16px; font: 600 26px/1.3 var(--sans); color: #444; }
.li-text { margin-top: 18px; font: 400 30px/1.4 var(--sans); color: #222; }
/* Page finale */
.li-end__body { position: absolute; top: 118px; left: 0; right: 0; bottom: 400px; overflow: hidden; }
.li-end .li-h { margin: 30px 64px 0; font: 700 46px/1.1 var(--serif); }
.li-end .li-h + .li-list + .li-h { margin-top: 40px; }
.li-list { list-style: none; margin: 20px 64px 0; }
.li-list li { font: 400 28px/1.35 var(--sans); padding: 12px 0; border-bottom: 2px dotted #bbb; }
.li-list--2l li { padding: 10px 0; }
.li-l1, .li-l2 { display: block; }
.li-l1 { font: 600 28px/1.3 var(--sans); }
.li-l2 { margin-top: 2px; font: 400 24px/1.3 var(--sans); color: #555; }
.li-cta { position: absolute; left: 64px; right: 64px; bottom: 190px; background: var(--ink); color: #fff; border-radius: 18px; padding: 34px 38px; }
.li-cta p { font: 600 30px/1.35 var(--sans); }
.li-cta .li-url { margin-top: 10px; font: 700 46px/1.1 var(--serif); color: #f3c1e3; }
/* Pages sport (30 nov. 2026) : même disposition que les stories de listes de matchs (PR 609), en clair. Tout est dans le
   flux de .li-sp-list : un nom long allonge sa ligne, il ne recouvre jamais rien. --fs et --tw : fixés par fitSportsLists. */
.li-sp { position: absolute; top: 112px; left: 64px; right: 64px; bottom: 196px; display: flex; flex-direction: column; }
.li-sp-head { flex: none; }
.li-sp-title { margin-top: 18px; font: 700 64px/1.05 var(--serif); white-space: nowrap; }
.li-sp-sub { margin-top: 10px; font: 600 30px/1.2 var(--sans); color: #555; }
.li-sp-list { --fs: 40px; --tw: 0px; flex: 1 1 auto; min-height: 0; margin-top: 26px; display: flex; flex-direction: column; gap: calc(var(--fs) * .5); overflow: hidden; }
.li-sp-inline { flex: none; max-height: 480px; margin: 18px 64px 0; }
.li-sp-sec { display: flex; flex-direction: column; gap: calc(var(--fs) * .32); min-width: 0; }
.li-sp-h { font: 700 40px/1.1 var(--serif); color: var(--ink); }
.li-sp-grp { display: flex; flex-direction: column; gap: calc(var(--fs) * .24); min-width: 0; }
.li-sp-day { display: flex; align-items: center; gap: 14px; font: 800 max(22px, calc(var(--fs) * .58))/1.2 var(--sans); letter-spacing: .08em; text-transform: uppercase; color: var(--accent); white-space: nowrap; }
.li-sp-day::after { content: ''; flex: 1; height: 2px; background: rgba(179,71,143,.35); }
.li-sp-row { display: grid; grid-template-columns: var(--tw) minmax(0, 1fr); column-gap: calc(var(--fs) * .45); align-items: start; background: #fff; border-left: 8px solid var(--accent); border-radius: 12px; padding: calc(var(--fs) * .28) calc(var(--fs) * .45) calc(var(--fs) * .3) calc(var(--fs) * .4); min-width: 0; box-shadow: 0 1px 0 rgba(0,0,0,.06); }
.li-sp-res .li-sp-row { grid-template-columns: minmax(0, 1fr); }
.li-sp-t { font: 700 var(--fs)/1.15 var(--serif); white-space: nowrap; text-align: right; color: var(--ink); }
.li-sp-body { display: flex; flex-direction: column; min-width: 0; }
.li-sp-tl { display: flex; align-items: baseline; gap: calc(var(--fs) * .28); min-width: 0; font: 700 var(--fs)/1.15 var(--sans); white-space: nowrap; color: var(--ink); }
.li-sp-tl.wrap { white-space: normal; }
.li-sp-tl.lose { color: #6f6f6f; font-weight: 600; }
.li-sp-tn { min-width: 0; overflow-wrap: normal; word-break: normal; hyphens: manual; }
.li-sp-vb { flex: none; font-weight: 500; font-size: .7em; color: #666; }
.li-sp-sc { flex: none; margin-left: auto; padding-left: calc(var(--fs) * .4); font: 700 1.08em/1 var(--serif); font-variant-numeric: tabular-nums; }
.li-sp-sp { display: block; margin-top: calc(var(--fs) * .14); font: 600 max(20px, calc(var(--fs) * .6))/1.25 var(--sans); color: #555; white-space: nowrap; }
.li-sp-sp.wrap, .li-sp-day.wrap { white-space: normal; }
.li-sp-more { flex: none; margin-top: 16px; font: 700 26px/1.25 var(--sans); color: var(--accent); }
.li-sp-more[hidden] { display: none; }
.li-end .li-sp-more { margin: 12px 64px 0; }
${tiktok ? `
/* TikTok 9:16 (1080×1920) : zones mesurées le 28 nov. 2026 (Pixel, affiches/social-une.css).
   Haut y 0–240, bas dès y 1736, colonne d’actions x ≥ 934 de y 1104 à 1736.
   Pages d’article : fond clair, photo pleine largeur au-dessus de y 1104, titre dessous.
   Couverture : sommaire sombre. Tout son texte, crédits compris, reste entre y 240 et 1736 ;
   à partir de y 1104, x < 934. */
.li-page { background: #faf8f4; color: #111; }
.li-top { top: 288px; left: 56px; right: 56px; }
.li-brand-sm { font-size: 36px; gap: 14px; }
.li-brand-sm img { width: 56px; height: 56px; border-radius: 10px; }
.li-photo, .li-photo-full { top: 360px; left: 56px; right: 56px; height: 728px; border-radius: 18px; }
.li-body { top: 1110px; left: 56px; right: 216px; bottom: 260px; }
.li-title { margin-top: 10px; font-size: 56px; line-height: 1.12; }
.li-byline { margin-top: 14px; font-size: 28px; }
.li-text { margin-top: 16px; font-size: 28px; }
.li-end__body { top: 380px; left: 56px; right: 216px; bottom: 360px; overflow: hidden; }
.li-end .li-h { margin: 8px 0 6px; font: 700 44px/1.1 var(--serif); }
.li-end .li-kicker { margin-bottom: 8px; }
.li-end .li-list { margin: 0; }
.li-end .li-list li { padding: 8px 0; }
.li-l1 { font: 600 30px/1.28 var(--sans); }
.li-l2 { margin-top: 2px; font: 400 22px/1.3 var(--sans); }
.li-cta { left: 56px; right: 216px; bottom: 270px; padding: 24px 28px; }
.li-sports .li-sp { top: 356px; left: 56px; right: 216px; bottom: 300px; }
.li-sports .li-kicker { margin-bottom: 4px; }
.li-sp-title { font-size: 56px; }
.li-end .li-sp-inline, .li-end .li-sp-more { margin-left: 0; margin-right: 0; }
.li-sp-inline { max-height: 520px; }
.li-cta p { font-size: 24px; }
.li-cta .li-url { font-size: 36px; }
.li-foot { left: 56px; right: 216px; bottom: 220px; border-top: 0; padding-top: 0; font: 400 18px/1.35 var(--sans); color: #555; font-weight: 400; }
.li-credits, .li-datasrc { margin-top: 0; font: 400 18px/1.35 var(--sans); color: #555; }
.li-credit { font: 600 18px/1 var(--sans); }
/* Couverture TikTok : même sommaire, calé dans les zones sûres (texte x < 934 dès y 1104, pied au-dessus de y 1736). */
.li-tt-cover { background-color: #0c0d10; background-image: radial-gradient(120% 68% at 50% 36%, #16181e 0%, #0e0f12 46%, #0c0d10 78%); color: #fff; }
.li-tt-cover .li-cover-col { position: absolute; inset: 0; }
.li-tt-cover .li-strip { display: flex; align-items: flex-end; justify-content: center; }
.li-tt-cover .li-strip[data-n="0"] { display: none; }
.li-tt-cover .li-card { flex: none; border-radius: 18px; overflow: hidden; border: 2px solid rgba(255,255,255,.88); box-shadow: 0 18px 36px rgba(0,0,0,.55); background: #1a1c22; position: relative; }
.li-tt-cover .li-card img { width: 100%; height: 100%; object-fit: cover; object-position: center 30%; display: block; }
.li-tt-cover .li-strip[data-n="4"] .li-card:nth-child(1) { transform: rotate(-5.5deg) translateY(8px); z-index: 1; }
.li-tt-cover .li-strip[data-n="4"] .li-card:nth-child(2) { transform: rotate(-1.8deg) translateY(-6px); z-index: 2; }
.li-tt-cover .li-strip[data-n="4"] .li-card:nth-child(3) { transform: rotate(1.8deg) translateY(-6px); z-index: 3; }
.li-tt-cover .li-strip[data-n="4"] .li-card:nth-child(4) { transform: rotate(5.5deg) translateY(8px); z-index: 4; }
.li-tt-cover .li-strip[data-n="3"] .li-card:nth-child(1) { transform: rotate(-5.5deg) translateY(10px); z-index: 1; }
.li-tt-cover .li-strip[data-n="3"] .li-card:nth-child(2) { transform: rotate(0deg) translateY(-12px); z-index: 3; }
.li-tt-cover .li-strip[data-n="3"] .li-card:nth-child(3) { transform: rotate(5.5deg) translateY(10px); z-index: 2; }
.li-tt-cover .li-strip[data-n="2"] .li-card:nth-child(1) { transform: rotate(-4.5deg); z-index: 1; }
.li-tt-cover .li-strip[data-n="2"] .li-card:nth-child(2) { transform: rotate(4.5deg); z-index: 2; }
.li-tt-cover .li-strip[data-n="1"] .li-card { transform: rotate(-2.5deg); }
.li-tt-cover .li-cover-lower { display: flex; flex-direction: column; }
.li-tt-cover .li-sommaire { list-style: none; display: flex; flex-direction: column; gap: 0; min-width: 0; }
.li-tt-cover .li-sommaire li { display: grid; align-items: start; min-width: 0; }
.li-tt-cover .li-sommaire li + li { border-top: 1px solid rgba(255,255,255,.12); }
.li-tt-cover .li-som-src { font: 700 15px/1.25 var(--sans); letter-spacing: .05em; text-transform: uppercase; color: #e4a4cc; padding-top: 4px; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden; }
.li-tt-cover .li-som-title { font: 700 28px/1.16 var(--serif); color: #fff; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden; overflow-wrap: anywhere; }
.li-tt-cover .li-cover-tail { display: flex; flex-direction: column; gap: 4px; }
.li-tt-cover .li-swipe { margin: 0; }
.li-tt-cover .li-go { margin: 0; font: 700 28px/1.2 var(--sans); }
.li-tt-cover .li-cover-col { display: block; padding: 0; }
.li-tt-cover .li-brand { position: absolute; top: 256px; left: 56px; right: 56px; font-size: 42px; gap: 14px; }
.li-tt-cover .li-brand img { width: 60px; height: 60px; border-radius: 14px; }
.li-tt-cover .li-edition { position: absolute; top: 340px; left: 56px; right: 56px; margin: 0; font-size: 60px; }
.li-tt-cover .li-date { position: absolute; top: 418px; left: 56px; right: 56px; margin: 0; font-size: 30px; color: rgba(255,255,255,.72); }
.li-tt-cover .li-strip { position: absolute; top: 508px; left: 10px; right: 10px; height: 600px; margin: 0; align-items: center; }
.li-tt-cover .li-card { width: 392px; height: 522px; margin-left: -188px; }
.li-tt-cover .li-strip[data-n="3"] .li-card { width: 360px; height: 480px; margin-left: -64px; }
.li-tt-cover .li-strip[data-n="2"] .li-card { width: 440px; height: 500px; margin-left: -72px; }
.li-tt-cover .li-strip[data-n="1"] .li-card { width: 620px; height: 540px; margin-left: 0; }
.li-tt-cover .li-card:first-child { margin-left: 0; }
.li-tt-cover .li-cover-lower { position: absolute; top: auto; left: 56px; right: 216px; bottom: 292px; margin: 0; justify-content: flex-start; overflow: visible; }
.li-tt-cover .li-sommaire { gap: 0; }
.li-tt-cover .li-sommaire li { grid-template-columns: 172px minmax(0, 1fr); column-gap: 14px; padding: 7px 0; }
.li-tt-cover .li-som-title { font-size: 28px; }
.li-tt-cover .li-cover-tail { margin-top: 12px; }
.li-tt-cover .li-swipe { font-size: 26px; color: rgba(255,255,255,.88); }
.li-tt-cover .li-go { font-size: 28px; color: #fff; }
.li-tt-cover .li-foot { left: 56px; right: 216px; bottom: 220px; color: rgba(255,255,255,.62); font: 400 18px/1.35 var(--sans); }
.li-tt-cover .li-credits { color: rgba(255,255,255,.62); font: 400 18px/1.35 var(--sans); }
` : ''}
</style></head>
<body>
${pages.join('\n')}
</body></html>`;
}

/**
 * Textes alternatifs des pages, dans l'ordre du carrousel (couverture, articles, page finale). Servent aux images
 * du carrousel Facebook et Instagram (revue/<id>/carrousel-<n>.jpg), qui reprennent ces mêmes pages.
 */
function carouselAlts(model = {}) {
  const items = (model.items || []).slice(0, MAX_ARTICLES);
  const ed = `${model.edition?.label || 'La revue'} du Radar, ${frDate(model.edition?.day)}`;
  const lead = items[0];
  const plan = sportsPlan(model, items.length), shows = (model.radio || []).some((r) => (r.shows || []).length);
  const countBit = items.length
    ? `${items.length} article${items.length > 1 ? 's' : ''} des médias étudiants du Québec`
    : coverQuietLine(model);
  return [
    `Couverture : ${ed}.${lead?.title ? ` À la une : ${lead.title} (${lead.source || ''}).` : ''} ${countBit}.`,
    ...items.map((it, i) => `Article ${i + 1} sur ${items.length} : ${it.title}. ${authorsOf(it) ? `Par ${authorsOf(it)}, ` : ''}${it.source || ''}.${it.resume || it.excerpt ? ' ' + clip(it.resume || it.excerpt, 230) : ''}`),
    ...plan.pages.map((blk) => `${blk.title}${blk.sub ? `, ${blk.sub.replace(/^./, (c) => c.toLowerCase())}` : ''} : ${sportsAlt(blk)}`),
    `Et aussi : ${plan.inline ? `sport étudiant (${sportsAlt(plan.inline)})${shows ? ' et ' : ''}` : ''}${shows ? 'radios étudiantes' : ''}${plan.inline || shows ? '. ' : ''}Toutes les revues sur ${REVUES_URL.replace(/^https?:\/\//, '').replace(/\/$/, '')}.`,
  ].map((s) => s.replace(/\s+/g, ' ').replace(/\u2011/g, '-').trim());
}

/** Texte alternatif d'un bloc de rencontres : chaque rencontre, dans l'ordre affiché, avec le jour. */
function sportsAlt(blk) {
  const rows = blk.sections.flatMap((x) => x.rows.map((r) => {
    const day = r.date ? core.frDay(r.date) : '';
    if (x.list === 'resultats') return `${day}, ${r.sportName}, ${r.a}${r.sa ? ' ' + r.sa : ''}${r.b ? `, ${r.b}${r.sb ? ' ' + r.sb : ''}` : ''}`;
    return `${[day, r.time].filter(Boolean).join(' à ')}, ${r.sportName}, ${r.a}${r.b ? ` ${r.verb || 'contre'} ${r.b}` : ''}`;
  }));
  return `${rows.join(' ; ')}${blk.more ? ` ; et ${blk.more} autres sur le-radar.ca/sports` : ''}`;
}

function renderTikTokCarousel(model = {}) { return renderLinkedInCarousel(model, { tiktok: true }); }
module.exports = { renderLinkedInCarousel, renderTikTokCarousel, carouselAlts, sportLabelFr, sportsPlan, fitSportsLists, fitPhotos, dropBrokenCoverCards, coverPhotos, coverHighlights, coverQuietLine, mediaInk, CAROUSEL_MAX, SPORT_INLINE_MAX, PAGE_MIN, MAX_ARTICLES, W, H, TT_W: 1080, TT_H: 1920, REVUES_URL };
