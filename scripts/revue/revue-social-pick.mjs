// Articles du carrousel d'une revue (LinkedIn, Facebook, Instagram) : la une de la revue d'abord, puis les meilleurs selon
// la note commune du social (scripts/social/selection.mjs : rang sur la page d'accueil, photo, extrait, fraîcheur), au plus SOCIAL_MAX.
// Pour les réseaux seulement : la page de la revue sur le site et ses PDF d'impression restent complets, dans leur ordre.
import fs from 'node:fs';
import path from 'node:path';
import { frontRanks, scoreItem } from '../social/selection.mjs';
import { rseqVenue, popularity } from '../social/match-story-lib.mjs';
import { announceable, pickSports as pickMasthead } from '../social/une-lib.mjs';

/** Couverture + 8 articles + page finale = 10 pages, le maximum d'un carrousel Instagram ou Facebook. */
export const SOCIAL_MAX = 8;

/** Article de revue → forme lue par la note sociale (img, credit, desc). Photo de banque : pas une vraie photo. */
const asSocial = (it) => ({
  title: it.title, link: it.link, source: it.source, date: it.date,
  img: it.image && !it.imageStock ? it.image : '', credit: String(it.credit || '').replace(/^Photo\s*:\s*/i, ''),
  desc: it.excerpt || it.resume || '',
});

/** « Titre - The McGill Daily » → « Titre » quand le média est déjà nommé à côté (réseaux seulement). */
export const cleanTitle = (title, source) => {
  const t = String(title || '').trim(), s = String(source || '').trim();
  if (!s) return t;
  const esc = s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return t.replace(new RegExp(`\\s+[-–—|:]\\s+${esc}\\s*$`, 'i'), '').trim() || t;
};

/** Les `max` meilleurs articles, du plus fort au plus faible ; à note égale, l'ordre de la revue. */
export function pickSocialItems(items = [], { ranks = new Map(), now = Date.now(), max = SOCIAL_MAX } = {}) {
  return items
    .map((it, i) => ({ it, i, s: scoreItem(asSocial(it), { ranks, now }) }))
    .sort((a, b) => b.s - a.s || a.i - b.i)
    .slice(0, max)
    .map((x) => ({ ...x.it, title: cleanTitle(x.it.title, x.it.source) }));
}

/**
 * Minute (Montréal) de la PREMIÈRE publication réelle de la revue sur un réseau : la plus tôt des heures de
 * formats.revue.slots.<édition>.networks (data/social/policy.json), jamais avant la sortie de la revue.
 * NaN : inconnue (aucun filtre).
 */
export function firstPostMinute(model, { root = process.cwd() } = {}) {
  const pub = mtlMinutes(model?.datePublished);
  let times = [];
  try {
    const slots = JSON.parse(fs.readFileSync(path.join(root, 'data/social/policy.json'), 'utf8')).formats?.revue?.slots || {};
    times = Object.values(slots[model?.edition?.id]?.networks || {}).map(hm).filter(Number.isFinite);
  } catch { /* sans politique : heure de sortie de la revue */ }
  const first = times.length ? Math.min(...times) : NaN;
  return Number.isFinite(first) ? Math.max(first, Number.isFinite(pub) ? pub : -1) : pub;
}
/**
 * Règle « rien de passé » (29 nov. 2026, Charles) pour la page finale du carrousel et les textes : aucune émission ni aucun
 * match du jour qui commence moins d'une heure après `at` (minute réelle de publication, Montréal).
 */
export function upcomingOnly(model, at) {
  if (!Number.isFinite(at)) return model;
  const day = model?.edition?.day;
  const radio = (model.radio || []).map((r) => ({ ...r, shows: (r.shows || []).filter((s) => announceable(s.start, at)) })).filter((r) => r.shows.length);
  const sp = model.sports || {};
  const next = (sp.next || []).filter((g) => !g?.time || (day && g.date && g.date !== day) || isSail(g) || announceable(g.time, at));
  return { ...model, radio, sports: { ...sp, next } };
}

/**
 * Modèle de la revue pour le carrousel : mêmes données, articles choisis (rangs de l'accueil lus dans news.json).
 * `notBefore` (« HH:MM », Montréal) : heure de publication la plus tardive prévue pour ce carrousel ; un match du jour même
 * qui commence avant (ou sans heure connue) n'est pas annoncé — il serait déjà commencé (revue du soir du 29 nov. :
 * « Torrents reçoit Piranhas, 20 h » publié à 20 h 45 et 21 h 15). `extra` ({ next }) : matchs à venir réels de
 * sports-masthead.json (extraSports) pour compléter « Prochains matchs » jusqu'à 5 quand la fenêtre de la revue
 * (3 jours) en donne moins (revue du 30 nov. matin : 2 matchs le 3 déc., alors que la story du même matin en listait
 * 9 les 3 et 4 déc.). `at` (minute de Montréal, PR #599) : publication réelle ; aucune émission ni aucun match du jour qui
 * commence moins d'une heure après. Par défaut, la première publication prévue de l'édition (firstPostMinute).
 */
export function socialModel(model, { root = process.cwd(), max = SOCIAL_MAX, notBefore = '', extra = null, at, ranks: givenRanks = null } = {}) {
  const now = Date.parse(model.datePublished || '') || Date.now();
  let ranks = givenRanks instanceof Map ? givenRanks : new Map();
  if (!(givenRanks instanceof Map)) {
    try { ranks = frontRanks(JSON.parse(fs.readFileSync(path.join(root, 'news.json'), 'utf8')), now); } catch { /* sans rangs : photo, extrait, fraîcheur */ }
  }
  // La une de la revue (model.items[0], règle de pickUne) ouvre le carrousel : même une que la page, les PDF et la vidéo
  // (revue du soir du 14 déc. 2026 : « Cadeaux de Noël » à la une du PDF, le canicross en couverture LinkedIn). Les autres
  // places vont aux meilleurs selon la note sociale.
  const [une, ...rest] = model.items || [];
  const items = une && max > 0 ? [{ ...une, title: cleanTitle(une.title, une.source) }, ...pickSocialItems(rest, { ranks, now, max: max - 1 })] : [];
  // Couverture : la photo de la une si c'en est une vraie ; jamais la photo d'un autre article sous le titre de la une.
  const image = une?.image && !une.imageStock ? { url: une.image, credit: une.credit, source: une.source, title: une.title }
    : (une && model.image?.url && model.image.url !== une.image ? null : model.image);
  // Deux filtres : « rien de passé » à la publication réelle (+1 h, radio et matchs du jour) et pas commencé à la
  // dernière publication prévue (notBefore). Le complément (extra) passe par les deux.
  const at0 = Number.isFinite(at) ? at : firstPostMinute(model, { root });
  const live = upcomingOnly(model, at0);
  const day = model.edition?.day || '';
  const sp = live.sports || {};
  const extraNext = upcomingOnly({ edition: model.edition, sports: { next: extra?.next || [] } }, at0).sports.next;
  const next = topUpNext((sp.next || []).filter((g) => notStarted(g, day, notBefore)), extraNext.filter((g) => notStarted(g, day, notBefore)));
  return { ...model, items, image, totalItems: (model.items || []).length, sports: pickSports({ sports: { ...sp, next } }), radio: pickRadio(live) };
}

/** Pas encore commencé à `notBefore` (« HH:MM ») le jour `day` : les jours suivants, ou le jour même à une heure connue ≥ notBefore. */
export function notStarted(g, day, notBefore = '') {
  if (!notBefore || !day || !g?.date || g.date > day) return !g?.date || !day || g.date >= day;
  if (g.date < day) return false;
  const t = String(g.time || '').match(/^(\d{1,2}):(\d{2})/);
  return !!t && `${t[1].padStart(2, '0')}:${t[2]}` >= notBefore;
}

/** Heure de publication la plus tardive prévue pour un créneau de la revue (formats.revue.slots.<id>.networks), « HH:MM ». */
export function latestPostTime(slots = {}, id = '') {
  return Object.values(slots?.[id]?.networks || {}).map((t) => String(t).match(/^(\d{1,2}):(\d{2})$/)).filter(Boolean)
    .map((m) => `${m[1].padStart(2, '0')}:${m[2]}`).sort().at(-1) || '';
}

/**
 * Matchs à venir réels de sports-masthead.json (même module que la revue et les stories) du jour `day` à `day + nextDays`,
 * deux équipes ou épreuve nommée. Résultats : pas de complément (ceux des revues précédentes ne sont jamais répétés).
 */
export function extraSports(masthead, day, { nextDays = 7 } = {}) {
  if (!masthead || !day) return { next: [] };
  const { next } = pickMasthead(masthead, day, { max: 1000, days: 0, nextDays });
  return { next: next.filter((r) => r.date >= day && r.teams?.length) };
}

const who = (t) => `${t?.name || ''}|${t?.inst || ''}`;
const nextKey = (g) => [g.date, g.sport, g.event || '', ...(g.teams || []).map(who).sort()].join('§');
/** Complète la liste de la revue jusqu'à `n` matchs (hors voile) avec les plus populaires de `extra`, sans doublon. */
export function topUpNext(list = [], extra = [], n = 5) {
  const out = [...list], have = new Set(list.map(nextKey));
  const count = () => out.filter((g) => !isSail(g)).length;
  for (const g of rankSports(extra.filter((g) => !isSail(g)))) {
    if (count() >= n) break;
    const k = nextKey(g); if (have.has(k)) continue;
    have.add(k); out.push(g);
  }
  return out;
}

/** Salle de chaque match du carrousel (API publique du RSEQ, comme la story Jour de match) ; inconnue : rien. */
export async function withVenues(model, { fetchImpl = fetch } = {}) {
  const add = async (list = []) => Promise.all(list.map(async (g) => (g.venue || !g.gameId ? g : { ...g, venue: await rseqVenue(g.gameId, { fetchImpl }) || '' })));
  const sp = model.sports || {};
  const cut = (list = [], n) => [...list.filter(isSail), ...list.filter((g) => !isSail(g)).slice(0, n)];
  // Au plus 5 résultats et 5 matchs à venir (une page sport chacun, scripts/revue/revue-linkedin.js → sportsPlan).
  return { ...model, sports: { ...sp, results: await add(cut(sp.results, 5)), next: await add(cut(sp.next, 5)) } };
}

// ── Dernière page : sport et radio choisis par popularité (réseaux seulement) ──────────────────────────────────────

/** Établissement affiché → code de match-story-lib (derby : deux établissements de la même ville). */
const REG = { mcgill: 'mcgill', concordia: 'concordia', udem: 'udem', uqam: 'uqam', ets: 'ets', polytechnique: 'polytechnique', ulaval: 'ulaval', laval: 'ulaval', udes: 'usherbrooke', usherbrooke: 'usherbrooke', bishops: 'bishops' };
const regOf = (inst) => REG[String(inst || '').normalize('NFD').replace(/[^A-Za-z]/g, '').toLowerCase()] || '';
const daysBetween = (a, b) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 864e5) || 0;

/**
 * Popularité d'un match de la revue : barème de la story Jour de match (match-story-lib.mjs → popularity : niveau,
 * sport, derby, grande écoute), moins 5 par jour d'écart avec le premier jour affiché (le plus proche d'abord).
 */
export function sportScore(g, firstDay = g.date) {
  const m = { ...g, division: (String(g.league || '').match(/\bD([123])\b/) || [])[0] || '', teams: (g.teams || []).map((t) => ({ ...t, reg: regOf(t.inst) })) };
  return popularity(m) - 5 * Math.max(0, daysBetween(firstDay || g.date, g.date || firstDay));
}
/** Les plus populaires d'abord, en variant les sports (−10 par match déjà retenu dans le même sport), puis par heure. */
export function rankSports(list = []) {
  const first = list.map((g) => g.date).filter(Boolean).sort()[0];
  const left = [...list], out = [], used = new Map();
  while (left.length) {
    let best = 0, bestScore = -Infinity;
    left.forEach((g, i) => { const sc = sportScore(g, first) - 10 * (used.get(g.sportKey || g.sport) || 0) - (String(g.time || '99:99').replace(':', '') / 1e4); if (sc > bestScore) { bestScore = sc; best = i; } });
    const [g] = left.splice(best, 1); out.push(g); used.set(g.sportKey || g.sport, (used.get(g.sportKey || g.sport) || 0) + 1);
  }
  return out;
}
/** Voile (régate, classement) : exception, comme pour les stories (décision de Charles) — toujours montrée, en tête, hors plafond. */
export const isSail = (g) => g?.sportKey === 'sailing' || /^voile\b/i.test(String(g?.sport || '')) || String(g?.kind || '').startsWith('regatta');
const sailFirst = (list = []) => [...list.filter(isSail), ...rankSports(list.filter((g) => !isSail(g)))];
export function pickSports(model) {
  const sp = model.sports || {};
  return { ...sp, results: sailFirst(sp.results || []), next: sailFirst(sp.next || []) };
}

/**
 * Popularité ESTIMÉE d'une émission de radio étudiante (aucune donnée d'écoute par émission) : barème simple et lisible.
 *  - bande : FM 20, AM 12, web seulement 8 (portée de l'antenne) ;
 *  - moment : en ondes ou commence dans l'heure qui suit la publication de la revue +10, dans les 3 heures +5 ;
 *  - grande écoute radio (6 h – 9 h, 16 h – 19 h) +5 ;
 *  - page d'émission à suivre +3.
 * Une émission par station (la mieux notée), stations triées par note. À remplacer par de vraies mesures quand il y en aura.
 */
const hm = (s) => { const [h, m] = String(s || '').split(':').map(Number); return Number.isFinite(h) ? h * 60 + (m || 0) : NaN; };
const mtlMinutes = (iso) => {
  const d = new Date(iso); if (!Number.isFinite(d.getTime())) return NaN;
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Toronto', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(d).map((x) => [x.type, x.value]));
  return Number(p.hour) * 60 + Number(p.minute);
};
export function showScore(station, show, pubMin = NaN) {
  const band = /\d{2,3},\d$/.test(String(station || '').trim()) ? 20 : /AM$/i.test(String(station || '').trim()) ? 12 : 8;
  const start = hm(show.start), end = hm(show.end) || start + 60;
  let when = 0;
  if (Number.isFinite(pubMin) && Number.isFinite(start)) {
    const onAir = start <= pubMin && pubMin < (end <= start ? end + 1440 : end);
    when = onAir || (start >= pubMin && start - pubMin <= 60) ? 10 : start >= pubMin && start - pubMin <= 180 ? 5 : 0;
  }
  const prime = (start >= 360 && start < 540) || (start >= 960 && start < 1140) ? 5 : 0;
  return band + when + prime + (show.url ? 3 : 0);
}
export function pickRadio(model) {
  const pub = mtlMinutes(model.datePublished);
  return (model.radio || [])
    .map((r, i) => {
      const shows = (r.shows || []).map((s, j) => ({ s, j, sc: showScore(r.station, s, pub) })).sort((a, b) => b.sc - a.sc || a.j - b.j);
      return { r: { ...r, shows: shows.map((x) => x.s) }, i, sc: shows[0]?.sc ?? -1 };
    })
    .filter((x) => x.r.shows.length)
    .sort((a, b) => b.sc - a.sc || a.i - b.i)
    .map((x) => x.r);
}
