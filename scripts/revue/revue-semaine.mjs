#!/usr/bin/env node
// « La revue de la semaine » : publiée le samedi matin (≈ 8 h, heure de Montréal), elle reprend les revues quotidiennes
// du samedi au vendredi précédents. Aucun nouvel appel à l'IA : articles, résumés (déjà vérifiés, revérifiés ici par
// buildModel) et résultats viennent de data/revue/reviews/*.json ; les grilles de radio du samedi de radio-schedules.json.
//
//   node scripts/revue/revue-semaine.mjs --gate                 # porte du workflow (due=true|false, id=…)
//   node scripts/revue/revue-semaine.mjs                        # samedi courant (ou le dernier samedi passé)
//   node scripts/revue/revue-semaine.mjs --day 2026-11-28       # un samedi donné (rattrapage)
//   node scripts/revue/revue-semaine.mjs --day 2026-11-28 --sample --out /tmp/revue   # exemple hors dépôt
//
// Sélection : au plus MAX_ITEMS articles, MAX_PER_SOURCE par média, sans sport pro ; un article mis à la une d'une revue
// quotidienne passe devant, puis ceux qui ont une photo et un résumé. La une : pickUne (règle d'éditeur, revue-lib). Sport : les résultats de la semaine (universitaire d'abord),
// puis les matchs du week-end et de la semaine suivante.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import * as L from './revue-lib.mjs';
import { fetchWeather } from './revue-weather.mjs';
import { writeOutputs, loadConfig, probePhotoWidth } from './revue-run.mjs';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');
const arg = (n, d = '') => { const i = process.argv.indexOf('--' + n); return i > 0 && process.argv[i + 1] && !process.argv[i + 1].startsWith('--') ? process.argv[i + 1] : d; };
const has = (n) => process.argv.includes('--' + n);
const rd = (f, d) => { try { return JSON.parse(fs.readFileSync(path.isAbsolute(f) ? f : path.join(ROOT, f), 'utf8')); } catch (e) { if (d !== undefined) return d; throw e; } };
const summary = (s) => { console.log(s); if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, s + '\n'); };

export const MAX_ITEMS = 20;
export const MAX_PER_SOURCE = 3;
export const MAX_RESULTS = 16;
const OPEN_FROM = '07:45';

/** Jour de la semaine (0 = dimanche) d'une date AAAA-MM-JJ. */
const dow = (ymd) => new Date(Date.parse(ymd + 'T12:00:00Z')).getUTCDay();
/** Le samedi de `ymd` s'il en est un, sinon le samedi précédent. */
export function saturdayOf(ymd) { return L.addDays(ymd, -((dow(ymd) + 1) % 7)); }
/** Les sept jours couverts : du samedi précédent au vendredi. */
export function weekDays(sat) { return Array.from({ length: 7 }, (_, i) => L.addDays(sat, i - 7)); }

/** Porte du workflow : due le samedi dès 7 h 45 si la revue de ce samedi n'est pas déjà dans l'index. */
export function weekGate(now, index = []) {
  const { ymd, minutes } = L.mtl(now);
  const [h, m] = OPEN_FROM.split(':').map(Number);
  const id = L.reviewId(ymd, L.WEEK.id);
  if (dow(ymd) !== 6) return { due: false, id, why: 'pas samedi' };
  if (minutes < h * 60 + m) return { due: false, id, why: `avant ${OPEN_FROM}` };
  if ((index || []).some((r) => r.id === id)) return { due: false, id, why: 'déjà publiée' };
  return { due: true, id, why: 'samedi, revue de la semaine due' };
}

/** Articles de la semaine : dédoublonnés, notés, au plus MAX_PER_SOURCE par média ; la une d'abord. */
export function pickWeekItems(dailies, { max = MAX_ITEMS, perSource = MAX_PER_SOURCE, photoWidth = L.localPhotoWidth } = {}) {
  const byId = new Map();
  for (const d of dailies) {
    // Une de la revue quotidienne : son premier article (pickUne, depuis le 14 déc. 2026) ; avant, l'article de sa photo.
    const lead = (d.items || []).find((x) => d.image?.url && x.image === d.image.url) || d.items?.[0];
    for (const x of d.items || []) {
      if (L.isProSport(x)) continue;
      const prev = byId.get(x.id);
      const score = (x === lead ? 3 : 0) + (x.image && !x.imageStock ? 1 : 0) + (x.resume && x.resumeBy === 'ia' ? 1 : 0);
      if (!prev || score > prev.score || (score === prev.score && (x.resume || '').length > (prev.x.resume || '').length)) byId.set(x.id, { x, score: Math.max(score, prev?.score || 0) });
    }
  }
  const ranked = [...byId.values()].sort((a, b) => b.score - a.score || Date.parse(b.x.date) - Date.parse(a.x.date));
  const count = new Map(), out = [];
  for (const { x } of ranked) {
    if (out.length >= max) break;
    const n = count.get(x.source) || 0;
    if (n >= perSource) continue;
    count.set(x.source, n + 1);
    out.push(x);
  }
  // Une : même règle d'éditeur que les revues quotidiennes (pickUne) ; puis le reste, du plus récent au plus ancien.
  return L.uneFirst(out, { photoWidth });
}

/** Sport : résultats de la semaine (universitaire d'abord, puis le plus récent), matchs à partir du samedi. */
export function weekSports(dailies, sat, { maxResults = MAX_RESULTS } = {}) {
  const seen = new Set(), results = [];
  for (const d of dailies) for (const r of d.sports?.results || []) {
    const k = r.key || `${r.date}|${r.text}`;
    if (seen.has(k)) continue;
    seen.add(k);
    results.push(r);
  }
  results.sort((a, b) => (b.uni ? 1 : 0) - (a.uni ? 1 : 0) || String(b.date).localeCompare(String(a.date)));
  const last = dailies.at(-1);
  const nextSeen = new Set();
  const next = (last?.sports?.next || []).filter((r) => r.date >= sat).filter((r) => { const k = r.key || `${r.date}|${r.time}|${r.text}`; if (nextSeen.has(k)) return false; nextSeen.add(k); return true; });
  return { results: results.slice(0, maxResults), next };
}

const quote = (t) => `« ${String(t).replace(/\s+/g, ' ').trim()} »`;
const frRange = (a, b) => {
  const [da, db] = [L.frDayYear(a), L.frDayYear(b)].map((s) => s.replace(/ \d{4}$/, ''));
  const ma = da.split(' ').at(-1), mb = db.split(' ').at(-1);
  return ma === mb ? `${da.replace(` ${ma}`, '')} au ${db}` : `${da} au ${db}`;
};
/** Amorce de la semaine : période, décompte des médias, une et deux autres lectures. */
export function weekIntro(model, days) {
  const items = model.items || [];
  const media = new Set(items.map((x) => x.source));
  const [a, b, c] = L.highlights(items, 3);
  const parts = [`Du ${frRange(days[0], days.at(-1))}, ${items.length} article${items.length > 1 ? 's' : ''} de ${media.size} média${media.size > 1 ? 's' : ''} étudiant${media.size > 1 ? 's' : ''} à retenir.`];
  if (a) parts.push(`En tête : ${quote(a.title)}, dans ${a.source}.`);
  if (b) parts.push(`À lire aussi : ${quote(b.title)} (${b.source})${c ? ` et ${quote(c.title)} (${c.source})` : ''}.`);
  const sport = L.ledeSport(model);
  if (sport) parts.push(sport);
  return parts.join(' ');
}

/** Revues quotidiennes de la semaine du samedi `sat`, de la plus ancienne à la plus récente. */
export function weekDailies({ sat, index, reviews }) {
  const days = weekDays(sat);
  return (index || []).filter((r) => r.edition !== L.WEEK.id && days.includes(r.day))
    .sort((a, b) => Date.parse(a.datePublished) - Date.parse(b.datePublished))
    .map((r) => reviews[r.id]).filter(Boolean);
}

/**
 * Modèle de la revue de la semaine pour le samedi `sat`, ou null si aucune revue quotidienne ne couvre la semaine.
 * `photoWidth(x)` : largeur connue de la photo d'un article (règle de une), 0 si inconnue.
 */
export function buildWeek({ sat, index, reviews, schedules, cfg, now, published = null, photoWidth = L.localPhotoWidth }) {
  const days = weekDays(sat);
  const dailies = weekDailies({ sat, index, reviews });
  if (!dailies.length) return null;
  const items = pickWeekItems(dailies, { photoWidth });
  const sports = weekSports(dailies, sat);
  const edition = { ...L.WEEK, day: sat, key: L.reviewId(sat, L.WEEK.id) };
  const radioCfg = { ...cfg, radio: { ...(cfg.radio || {}), windows: { ...(cfg.radio?.windows || {}), semaine: ['07:00', '24:00'] } } };
  const radio = L.periodRadio(schedules, edition, radioCfg);
  // Résumés déjà produits par les revues quotidiennes : repris tels quels, revérifiés par buildModel (itemReject).
  const ai = { model: dailies.map((d) => String(d.generator || '')).find((g) => g.startsWith('ia:'))?.slice(3) || '', chapeau: '', items: Object.fromEntries(items.filter((x) => x.resume).map((x) => [x.id, { resume: x.resume, resumeBy: x.resumeBy || 'ia', theme: x.theme }])) };
  const period = { start: L.mtlInstant(days[0], '00:00'), end: L.mtlInstant(days.at(-1), '23:59') };
  const raw = items.map(({ resume, resumeBy, ...x }) => x);
  // Revue de la semaine précédente : lien « ← » et solutions des jeux imprimées (revue-render, solutions de la veille).
  const prevWeek = (index || []).find((r) => r.id === L.reviewId(L.addDays(sat, -7), L.WEEK.id));
  const previous = prevWeek ? { id: prevWeek.id, path: prevWeek.path, headline: prevWeek.headline } : null;
  const m = L.buildModel({ edition, period, items: raw, sports, radio, now, ai: ai.model ? ai : null, published, previous, photoWidth });
  m.intro = weekIntro(m, days);
  m.description = `Le meilleur des médias étudiants du Québec du ${frRange(days[0], days.at(-1))} : ${m.items.length} articles, les résultats du sport étudiant et les matchs à venir.`;
  m.week = { days, editions: dailies.map((d) => d.id) };
  return m;
}

async function main() {
  const cfg = loadConfig();
  const sample = has('sample');
  const out = sample ? path.resolve(arg('out', 'revue-sample')) : ROOT;
  const index = rd('data/revue/index.json', []);
  const now = Date.now();
  if (has('gate')) {
    const g = weekGate(now, index);
    console.log(`Porte (semaine) : ${g.why}`);
    if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `due=${g.due}\nid=${g.id}\n`);
    return;
  }
  const dayArg = arg('day').trim();
  if (dayArg && !/^\d{4}-\d{2}-\d{2}$/.test(dayArg)) { console.error(`--day attend AAAA-MM-JJ (reçu : ${dayArg})`); process.exit(1); }
  const today = L.mtl(now).ymd;
  const sat = saturdayOf(dayArg || today);
  if (dayArg && sat !== dayArg) { console.error(`--day ${dayArg} n'est pas un samedi (samedi précédent : ${sat})`); process.exit(1); }
  const live = sat === today;
  const published = live ? null : new Date(L.mtlInstant(sat, L.WEEK.target)).toISOString();
  const at = live ? now : Date.parse(published);
  const reviews = Object.fromEntries(index.filter((r) => r.edition !== L.WEEK.id).map((r) => [r.id, rd(`data/revue/reviews/${r.id}.json`, null)]).filter(([, m]) => m));
  // Largeur des photos candidates (règle de une), lue en ligne ; 0 = inconnue, jamais bloquant.
  const widths = new Map();
  const candidates = pickWeekItems(weekDailies({ sat, index, reviews }), { photoWidth: () => 0 }).filter((x) => x.image && !x.imageStock);
  await Promise.all(candidates.map(async (x) => widths.set(x.image, await probePhotoWidth(x.image))));
  const photoWidth = (x) => widths.get(x?.image) || L.localPhotoWidth(x);
  let model = buildWeek({ sat, index, reviews, schedules: rd('radio-schedules.json', { stations: {} }), cfg, now: at, published, photoWidth });
  if (!model) { summary(`Revue de la semaine ${sat} : aucune revue quotidienne du ${weekDays(sat)[0]} au ${weekDays(sat).at(-1)}, rien n'est publié.`); return; }
  if (live && !has('sans-meteo')) {
    try { const weather = await fetchWeather(); if (weather?.cities?.length) model = { ...model, weather }; } catch { /* météo facultative */ }
  }
  if (!sample && !cfg.publish) { summary('Revue de la semaine : publication désactivée (data/revue/config.json publish = false).'); return; }
  writeOutputs(out, { model, index, reviews, publish: !sample && cfg.publish, now: at, cfg });
  summary(`Revue de la semaine (${sample ? 'EXEMPLE hors dépôt' : 'publication réelle'}) : ${model.id} — ${model.items.length} articles de ${model.week.editions.length} revues, ${model.sports.results.length} résultats, ${model.sports.next.length} matchs à venir → ${sample ? path.join(out, model.path, 'index.html') : model.url}`);
  if (!sample && process.env.GITHUB_ENV) fs.appendFileSync(process.env.GITHUB_ENV, `REVUE_PUBLISHED_ID=${model.id}\n`);
}
if (process.argv[1] && path.resolve(process.argv[1]) === new URL(import.meta.url).pathname) await main();
