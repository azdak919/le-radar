#!/usr/bin/env node
// « Story match du jour » : une story 9:16 plein cadre par match étudiant du jour, sur Facebook (page) et Instagram (canal dédié).
//  - Sélection : scripts/social/match-story-lib.mjs (sports-masthead.json), universitaire d'abord, au plus formats.matchStory.max par jour,
//    jamais un match déjà commencé.
//  - Image : affiches/social-une.html, format « match-story » (affiche seule, sans liste ni radio ; logos d'équipes s'ils sont déposés).
//  - État idempotent : data/social/match-story-state.json (clé AAAA-MM-JJ:gameId, puis réseau). Une seule story par match et par réseau,
//    3 essais au plus ; un réseau en panne n'arrête pas les autres.
//  - DRY_RUN (défaut) : aperçus seulement, rien n'est hébergé ni publié, l'état n'est pas modifié.
// Usage : node scripts/social/match-story-run.mjs [--now ISO] [--out dossier] [--force] [--sports fichier]
import fs from 'node:fs';
import path from 'node:path';
import { POLICY, activePublicationNetworks } from './policy.mjs';
import { createRequire } from 'node:module';
import { todaysStories, quietDayLists, planWave, fitWave, waveOf, WAVES, sailingTeams, rseqVenue, matchStoryModel, matchStoryAlt, matchKey, montrealDay, pruneMatchState } from './match-story-lib.mjs';
import { torontoMinutes, bufferWhen, montrealInstant, pubMinutes, MIN_LEAD_MIN } from './une-lib.mjs';
import { freePlaces } from './lib.mjs';
import { createXBuffer } from './channels/x-buffer.mjs';
import { createInstagramBuffer } from './instagram.mjs';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');
const STATE = path.join(ROOT, 'data/social/match-story-state.json');
const IG_STATE = path.join(ROOT, 'data/social/instagram-state.json');
const arg = (n, d = '') => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const rd = (f) => JSON.parse(fs.readFileSync(path.isAbsolute(f) ? f : path.join(ROOT, f), 'utf8'));
export const CFG = POLICY.formats?.matchStory || { publish: false, networks: [], max: 6 };
export const NETS = ['facebook', 'instagram'];
/** « Martlets reçoit Stingers » ou « Régate : épreuve (clubs) ». */
export const label = (m) => m.kind === 'more' ? `${m.title || 'Aussi aujourd’hui'} : ${m.items.map((x) => (x.kind === 'resultat' ? `${x.teams[0].name} ${x.teams[0].score}-${x.teams[1].score} ${x.teams[1].name}` : x.kind === 'classement' ? `${x.teams[0].name} (${x.event})` : label(x))).join(', ')}` : m.kind === 'regatta-results' ? `Résultats : ${m.event} (${m.rows.map((r) => `${r.place}e ${r.name}`).join(', ')})` : m.kind === 'regatta' ? `Régate : ${m.event} (${m.clubs.map((c) => c.name).join(', ')})` : `${m.teams[0].name} ${m.verb} ${m.teams[1].name}`;

/** Réseaux restant à faire pour un match (déjà publié ou 3 échecs = fait). */
// Même si les deux réseaux de stories sont suspendus, les affiches doivent
// être préparées pour le carrousel TikTok (sans consulter les files IG/FB).
export const needsStoryMedia = (entry, nets, tiktokEnabled = TIKTOK.enabled) =>
  !entry?.skipped && (pendingNets(entry, nets).length > 0 || (tiktokEnabled && !entry?.image));

export function pendingNets(entry, nets = NETS) {
  if (entry?.skipped) return []; // page écartée (trop tard pour son match) : plus rien à faire
  return nets.filter((n) => { const d = entry?.nets?.[n]; return !(d?.at && !d.failed) && (d?.attempts || 0) < 3; });
}

async function publishStory(net, image, alt, env, when = { now: true }) {
  if (net === 'facebook') {
    const fb = (env.pages || {}).facebook;
    if (!env.BUFFER_API_KEY || !fb) return null;
    const ch = createXBuffer({ key: env.BUFFER_API_KEY, service: fb.service, channelName: fb.name, fallbackId: env.BUFFER_FACEBOOK_CHANNEL_ID || null });
    const post = await ch.add({ text: '', image, alt, ...when, metadata: { facebook: { type: 'story' } } });
    return { id: post.id, status: post.status || '' };
  }
  if (net === 'instagram') {
    let halted = false; try { halted = !!rd(IG_STATE).halted; } catch {}
    if ((POLICY.formats?.une?.prepared?.instagram || {}).enabled !== true || halted) return null;
    const ig = createInstagramBuffer(env); if (!ig) return null;
    const post = await ig.add({ story: true, type: 'story', text: '', image, alt, ...when });
    return { id: post.id, status: post.status || '' };
  }
  return null;
}

// ── TikTok : carrousel « Matchs du jour » (27 nov. 2026, Charles) ─────────────────────────────────────────────────
// Les stories TikTok ne se publient pas par Buffer, et une publication par match ferait trop pour le fil : une seule
// publication par jour, en carrousel photo, avec les affiches 9:16 des stories du jour (déjà hébergées, dans l'ordre des
// vagues : la plus populaire d'abord, voile comprise). Programmée dans Buffer pour 16 h (après les cours, 2 à 3 h avant
// les matchs du soir) au passage de la 2e vague ; passage tardif : tout de suite, jusqu'à formats.matchStory.tiktok.until.
// Aucun match : rien. Entièrement automatique (sans notification).
export const TIKTOK = { enabled: false, at: '16:00', until: '18:30', max: 10, channelName: '*', ...(CFG.tiktok || {}) };
const hmMin = (s) => { const [h, m] = String(s).split(':').map(Number); return h * 60 + (m || 0); };
/** Affiches du jour déjà hébergées, dans l'ordre de publication des stories. */
/**
 * Affiches du carrousel TikTok : matchs dont le coup d'envoi (`kick`, le plus tôt d'une liste) est à `minKick` ou plus tard
 * (29 nov. 2026, Charles : à 16 h, seulement les matchs de 17 h et plus — jamais un match déjà joué ou commencé).
 * Jour sans match : les listes « Résultats récents » et « À venir » (autres jours) restent. Régate sans heure : non.
 */
export function tiktokEntries(state, day, max = TIKTOK.max, { minKick = -1 } = {}) {
  return Object.values(state || {}).filter((e) => e && String(e.key || '').startsWith(`${day}:`) && !String(e.key).endsWith(':tiktok') && e.image && !e.skipped
    && (minKick < 0 || e.list || (e.kick && hmMin(e.kick) >= minKick))).slice(0, max);
}
/** Seuil du carrousel : 17 h (formats.matchStory.tiktok.minKick), et au moins une heure après sa publication réelle. */
export const tiktokMinKick = (day, now = Date.now()) => Math.max(hmMin(TIKTOK.minKick || '17:00'), pubMinutes(day, TIKTOK.at, now) + MIN_LEAD_MIN);
/** Rencontres réellement montrées : une par affiche de match, chaque ligne d'une liste « Aussi aujourd'hui ». */
export const shownCount = (entries) => entries.reduce((n, e) => n + (e.count || 1), 0);
/** Image du carrousel : variante TikTok (format match-tiktok, hors de l'interface de TikTok), sinon l'affiche de la story. */
export const tiktokImage = (e) => e.tiktokImage || e.image;
const frDay = (day) => new Intl.DateTimeFormat('fr-CA', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(`${day}T12:00:00Z`));
/** Légende courte, lisible même aplatie (comme la revue sur TikTok). */
export function tiktokCaption(day, entries) {
  // Jour sans match : les listes « Résultats récents » et « À venir ».
  if (entries.length && entries.every((e) => e.list)) {
    const has = (l) => entries.some((e) => e.list === l);
    const what = has('resultats') && has('avenir') ? 'les derniers résultats et les prochains matchs' : has('resultats') ? 'les derniers résultats' : 'les prochains matchs';
    return [`🏟️ Sport étudiant · ${frDay(day)} : ${what} à faire défiler ➡️`, 'Tous les matchs : lien en bio.', '#SportÉtudiant #RSEQ #VieÉtudiante #Québec'].join('\n');
  }
  // Nombre annoncé = rencontres réellement montrées dans le carrousel (jamais le total du jour).
  const n = shownCount(entries);
  const star = entries.find((e) => e.what && !/^Aussi aujourd/.test(e.what));
  return [
    `🏟️ Les matchs du jour · ${frDay(day)} : ${n} rencontre${n > 1 ? 's' : ''} du sport étudiant à faire défiler ➡️`,
    star ? `À ne pas manquer : ${star.what}.` : '',
    'Tous les matchs : lien en bio.',
    '#SportÉtudiant #RSEQ #VieÉtudiante #Québec',
  ].filter(Boolean).join('\n');
}
async function tiktokPass({ now, day, state, env, waiting = false }) {
  if (!TIKTOK.enabled || !CFG.publish) return;
  // Après la vague du soir (programmée à partir de 13 h) : toutes les affiches du jour sont hébergées. Programmée pour 16 h.
  const tmin = torontoMinutes(now);
  if (tmin > hmMin(TIKTOK.until) || tmin < hmMin(TIKTOK.at) - LEAD_MIN) return;
  const key = `${day}:tiktok`, d = state[key];
  if ((d?.at && !d.failed) || (d?.attempts || 0) >= 3) return;
  // Les affiches du soir ne sont pas encore toutes préparées : on attend le passage suivant (jamais un carrousel incomplet).
  if (waiting) { console.log('TikTok : vague du soir pas encore préparée, nouvel essai au prochain passage.'); return; }
  const entries = tiktokEntries(state, day, TIKTOK.max, { minKick: tiktokMinKick(day, now) });
  if (!entries.length) { console.log('TikTok : aucun match de 17 h ou plus à annoncer, rien à publier.'); return; }
  if (!env.BUFFER_INSTAGRAM_API_KEY) { console.log('TikTok : BUFFER_INSTAGRAM_API_KEY absent, sauté.'); return; }
  const when = bufferWhen(day, TIKTOK.at, Date.now());
  try {
    const ch = createXBuffer({ key: env.BUFFER_INSTAGRAM_API_KEY, service: 'tiktok', channelName: TIKTOK.channelName, fallbackId: env.BUFFER_TIKTOK_CHANNEL_ID || null });
    const post = await ch.add({ text: tiktokCaption(day, entries), ...when, images: entries.map((e) => ({ url: tiktokImage(e), alt: e.alt })) });
    state[key] = { key, at: new Date().toISOString(), id: post.id, images: entries.length, ...(when.dueAt ? { dueAt: when.dueAt } : {}) };
    console.log(`→ tiktok « Matchs du jour » : ${post.id} (${entries.length} affiche(s)${when.dueAt ? `, programmée pour ${new Date(when.dueAt).toLocaleString('fr-CA', { timeZone: 'America/Toronto' })}` : ''})`);
  } catch (e) {
    state[key] = { key, failed: true, attempts: (d?.attempts || 0) + 1, error: String(e.message).slice(0, 200), lastTry: new Date().toISOString() };
    console.log(`::warning::tiktok « Matchs du jour » : échec (${String(e.message).slice(0, 200)}), réessai au prochain passage (3 au plus).`);
  }
  fs.writeFileSync(STATE, JSON.stringify(state, null, 1) + '\n');
}

// ── File Buffer (forfait gratuit : 10 publications en attente par canal) ─────────────────────────────────────────
/** Une vague ne se programme qu'au plus LEAD_MIN avant son heure : jamais plus d'une vague en file, et le calendrier
 *  du soir est relu vers 13 h plutôt que figé à 7 h (match annulé ou déplacé). */
export const LEAD_MIN = Number(CFG.leadMin ?? 120);
export const waveDue = (wave, day, now = Date.now(), lead = LEAD_MIN) => !wave?.post || now >= montrealInstant(day, wave.post) - lead * 60e3;
/** Places gardées dans chaque file pour La une et La revue. */
export const QUEUE_RESERVE = Number(CFG.queueReserve ?? 2);
/** Stories qu'une vague peut programmer : places libres du canal le plus plein, moins la réserve (Infinity si inconnu). */
export async function storyCapacity(nets, env, { make = { facebook: null, instagram: null } } = {}) {
  let cap = Infinity;
  for (const n of nets) {
    try {
      let ch = make[n];
      if (!ch && n === 'facebook') { const fb = (env.pages || {}).facebook; if (env.BUFFER_API_KEY && fb) ch = createXBuffer({ key: env.BUFFER_API_KEY, service: fb.service, channelName: fb.name, fallbackId: env.BUFFER_FACEBOOK_CHANNEL_ID || null }); }
      if (!ch && n === 'instagram') ch = createInstagramBuffer(env);
      if (!ch) continue;
      const [q, e] = await Promise.all([ch.queued(), ch.errored()]);
      cap = Math.min(cap, freePlaces(q.length, e.length) - QUEUE_RESERVE);
    } catch (err) { console.log(`::warning::${n} : file Buffer illisible (${String(err.message).slice(0, 120)}), capacité inconnue.`); }
  }
  return Math.max(0, cap);
}
// ── Ordre des stories (28 nov. 2026, Charles : « l'ordre est complètement désordonné ») ─────────────────────────────
// 1) Toutes les stories d'une vague programmées à la même heure sortaient dans le désordre (Buffer publie le lot dans
//    n'importe quel ordre : « 5 de 5 » est passée 3e). Chaque story reçoit sa minute : heure de la vague + son rang.
// 2) Le plan d'une vague était recalculé à chaque passage : un match déjà commencé sortait du classement et un autre
//    montait, publié APRÈS « 5 de 5 ». Une vague déjà programmée est figée : on ne fait que réessayer ses stories.
// 3) Écart d'une minute trop court (audit du 28 nov. 2026) : Buffer a publié la story 2 de 5 du soir 1 min 51 après son heure,
//    7 s seulement avant la 3 de 5 ; le matin, le lot est sorti jusqu'à 59 s en retard. STAGGER_MIN minutes par rang.
export const STAGGER_MIN = 3;
/** « 09:00 » + rang 3 → « 09:09 » (rang d'une story dans sa vague, STAGGER_MIN minutes par rang). */
export const staggerAt = (hhmm, i = 0, step = STAGGER_MIN) => { if (!hhmm) return ''; const t = hmMin(hhmm) + Math.max(0, i) * step; return `${String(Math.floor(t / 60) % 24).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`; };
// ── Heure de chaque page (29 nov. 2026, Charles) ───────────────────────────────────────────────────────────────
// Fini la vague du soir à 15 h pile : chaque page est programmée environ STORY_LEAD_MIN (2 h) avant SON coup d'envoi et
// au plus tard MIN_LEAD_MIN (1 h) avant ; jamais avant l'ouverture de la fenêtre (7 h). Un match de 15 h sort vers 13 h ;
// un match de 8 h 30 sort à 7 h (1 h 30 avant) ou n'est pas publié si le passage arrive trop tard. Les pages restent
// espacées de STAGGER_MIN minutes, et une page n'entre dans la file Buffer qu'au plus LEAD_MIN avant son heure (plafond).
export const STORY_LEAD_MIN = Number(CFG.storyLeadMin ?? 120);
const toHm = (t) => `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
/** Coup d'envoi d'une page (minutes) : le match, ou le plus tôt d'une liste ; NaN : sans heure (régate, résultats). */
export function kickoffMin(m) {
  if (!m) return NaN;
  if (m.kind === 'more') { const t = (m.items || []).map((x) => (x?.time ? hmMin(x.time) : NaN)).filter(Number.isFinite); return t.length && !m.list ? Math.min(...t) : NaN; }
  return m.time && !String(m.kind).startsWith('regatta') ? hmMin(m.time) : NaN;
}
/**
 * Heures de publication des pages d'une vague. `plan` : [{ m, wave, ... }] ; `floor` : ouverture de la fenêtre ;
 * `taken` : minutes déjà prises par d'autres pages du jour (espacement). Retourne les pages gardées, triées par heure,
 * avec post / latest / kick (« HH:MM »). Une page qui ne peut pas sortir au moins MIN_LEAD_MIN avant son match est retirée ;
 * dans une liste, seules les rencontres encore assez loin restent.
 */
export function schedulePages(plan, { floor = '07:00', waves = WAVES, step = STAGGER_MIN, lead = STORY_LEAD_MIN, minLead = MIN_LEAD_MIN, taken = [] } = {}) {
  const f = hmMin(floor), used = [...taken];
  const rows = (plan || []).filter((x) => x?.m).map((x, i) => {
    const k = kickoffMin(x.m), wv = waves.find((w) => w.id === x.wave) || waves[0];
    return { x, i, k, target: Math.max(f, Number.isFinite(k) ? k - lead : hmMin(wv.post || floor)) };
  }).sort((a, b) => a.target - b.target || a.i - b.i);
  const out = [];
  for (const r of rows) {
    let t = r.target;
    for (let guard = 0; guard < 200 && used.some((u) => Math.abs(u - t) < step); guard++) t = Math.max(...used.filter((u) => Math.abs(u - t) < step)) + step;
    let m = r.x.m;
    if (m.kind === 'more' && !m.list) {
      const items = (m.items || []).filter((it) => !it?.time || hmMin(it.time) - minLead >= t);
      if (!items.length) continue;
      m = { ...m, items };
    }
    const k = kickoffMin(m);
    if (Number.isFinite(k) && t > k - minLead) continue; // trop tard : ne sort pas au moins une heure avant le match
    used.push(t);
    out.push({ ...r.x, m, post: toHm(t), latest: Number.isFinite(k) ? toHm(k - minLead) : '', kick: Number.isFinite(k) ? toHm(k) : '' });
  }
  return out;
}
/** Une page entre dans la file Buffer au plus LEAD_MIN avant son heure (jamais plus d'une poignée en file). */
export const pageDue = (post, day, now = Date.now(), lead = LEAD_MIN) => !post || now >= montrealInstant(day, post) - lead * 60e3;
/** Trop tard : la publication réelle (max(heure prévue, maintenant)) ne laisse plus MIN_LEAD_MIN avant le match. */
export const pageTooLate = (latest, day, post = '', now = Date.now()) => !!latest && pubMinutes(day, post, now) > hmMin(latest);

/** Clés des stories déjà programmées pour une vague du jour, dans leur ordre (vide = vague pas encore programmée). */
export function frozenWave(state, day, waveId) {
  return Object.values(state || {})
    .filter((e) => e && String(e.key || '').startsWith(`${day}:`) && (e.wave === waveId || e.key === `${day}:aussi-${waveId}`
      // État d'avant le 28 nov. 2026 (sans `wave`) : vague déduite de l'heure de programmation.
      || (!e.wave && waveId === 'matin' && Object.values(e.nets || {}).some((n) => n?.dueAt))))
    .sort((a, b) => (a.order ?? 99) - (b.order ?? 99) || String(a.at).localeCompare(String(b.at)))
    .map((e) => e.key);
}
/** Plan d'une vague : figé si elle est déjà programmée (mêmes stories, même ordre), sinon le plan du moment. */
export function freezePlan(planned, state, day, waveId) {
  const keys = frozenWave(state, day, waveId);
  if (!keys.length) return planned;
  const total = Math.max(keys.length, ...keys.map((k) => state[k]?.total || 0));
  return keys.map((k, i) => ({ m: planned.find((x) => matchKey(x.m) === k)?.m || null, key: k, i: state[k]?.order ?? i, total, wave: waveId, frozen: true }));
}

/**
 * Pages qui seront vraiment rendues. Une page sans rencontre (match disparu, liste vide)
 * est retirée. Les autres sont renumérotées sans trou : jamais « 1, 3, 4, 5 de 5 ».
 * Une page de matchs qui a des rencontres reste. Une image déjà hébergée (réessai) reste aussi.
 */
export function finalizeStoryPlan(plan) {
  const kept = [];
  for (const x of plan || []) {
    if (!x) continue;
    const m = x.m;
    if (!m) { if (x.image) kept.push(x); continue; }
    if (m.kind === 'more' && !(m.items || []).length) continue;
    kept.push(x);
  }
  const total = kept.length;
  return kept.map((x, i) => ({ ...x, i, total }));
}

/** Même chose, une vague à la fois : le « 2 de 5 » du matin ne devient pas « 8 de 12 » avec le soir. */
export function finalizeWaves(plan) {
  const order = [];
  const groups = new Map();
  for (const x of plan || []) {
    const id = x?.wave || '';
    if (!groups.has(id)) { groups.set(id, []); order.push(id); }
    groups.get(id).push(x);
  }
  return order.flatMap((id) => finalizeStoryPlan(groups.get(id)));
}

/** Nombre d'affiches d'une vague selon la place : au moins une (la liste « Aussi aujourd'hui » si une seule place). */
export const waveSize = (max, capacity) => Math.max(0, Math.min(max, capacity));

/** Publie (ou programme) la story d'une entrée sur chaque réseau qui reste à faire ; l'état est écrit après chaque réseau. */
async function retryNets(state, entry, nets, env, when, key) {
  if (!entry?.image) return;
  for (const n of pendingNets(entry, nets)) {
    const d = entry.nets[n];
    try {
      const r = await publishStory(n, entry.image, entry.alt, env, when);
      if (!r) { console.log(`${n} : canal non configuré, story sautée.`); continue; }
      entry.nets[n] = { at: new Date().toISOString(), ...r, ...(when.dueAt ? { dueAt: when.dueAt } : {}) }; console.log(`→ ${n}-story ${key} : ${r.id}${when.dueAt ? ` (programmée pour ${new Date(when.dueAt).toLocaleString('fr-CA', { timeZone: 'America/Toronto' })})` : ''}`);
    } catch (e) {
      entry.nets[n] = { failed: true, attempts: (d?.attempts || 0) + 1, error: String(e.message).slice(0, 200), lastTry: new Date().toISOString() };
      console.log(`::warning::${n}-story ${key} : échec (${String(e.message).slice(0, 200)}), réessai au prochain passage (3 au plus).`);
    }
    fs.writeFileSync(STATE, JSON.stringify(state, null, 1) + '\n');
  }
}

async function main() {
  // --gate : porte légère du workflow (sans navigateur) — reste-t-il une story ou le TikTok du jour à faire ?
  const gateOnly = process.argv.includes('--gate');
  const gateOut = (due, why) => { console.log(`${due ? 'dû' : 'rien à faire'} : ${why}`); if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `due=${due}\n`); };
  const now = arg('now') ? Date.parse(arg('now')) : Date.now();
  const dry = process.env.DRY_RUN !== 'false', force = process.argv.includes('--force') || process.env.MATCH_STORY_FORCE === 'true';
  const out = path.resolve(arg('out', 'match-story-preview')); fs.mkdirSync(out, { recursive: true });
  const day = montrealDay(now);
  // Fenêtre de travail (heure de Montréal) : dès 7 h on prépare et programme toutes les stories du jour dans Buffer, à
  // l'heure de leur vague ; les passages suivants (toutes les 30 min) rattrapent ce qui a échoué.
  const win = { from: '07:00', to: '19:30', ...(CFG.window || {}) };
  const tm = torontoMinutes(now);
  if ((tm < hmMin(win.from) || tm > hmMin(win.to)) && !force && !dry) { if (gateOnly) return gateOut(false, 'hors de la fenêtre de travail'); console.log('Story match du jour : hors de la fenêtre de travail (heure de Montréal), rien à faire.'); return; }
  const plannedNets = (CFG.networks || []).filter((n) => NETS.includes(n));
  const nets = dry ? plannedNets : activePublicationNetworks(plannedNets);
  let state = {}; try { state = rd(STATE); } catch {}
  // Un match déjà commencé (régates : toute la journée) n'a plus d'intérêt en story « Jour de match » (essai : tous les matchs du jour).
  // Voile : seules sources des régates (à venir et résultats) = équipes CICSA de sports.json (format compact, dépaqueté ici).
  let sailing = {};
  try { const { unpackSportsPayload } = createRequire(import.meta.url)('../sports-payload-lib.js'); sailing = sailingTeams(unpackSportsPayload(rd(arg('sailing', 'sports.json')))); }
  catch (e) { console.log(`::warning::voile illisible (${String(e.message).slice(0, 120)}) : pas de régate.`); }
  // Vagues (match-story-lib.mjs → WAVES) : la vague en cours, plus ce qu'une vague précédente n'a pas pu publier si le match
  // n'a pas commencé. Essai : toutes les vagues du jour, pour voir le plan complet.
  const t = torontoMinutes(now);
  // Règle « rien de passé » : un match qui commence moins d'une heure après maintenant n'est plus candidat.
  const all = todaysStories(rd(arg('sports', 'sports-masthead.json')), day, { max: 200, notBefore: dry ? -1 : t + MIN_LEAD_MIN, sailing });
  const capacity = dry || gateOnly ? Infinity : await storyCapacity(nets, { ...process.env, pages: rd('data/social/buffer-pages.json') });
  if (Number.isFinite(capacity)) console.log(`Files Buffer : ${capacity} place(s) pour les stories (réserve de ${QUEUE_RESERVE} pour La une et La revue).`);
  const WV = CFG.waves || WAVES;
  // Minutes déjà prises par des pages du jour (espacement entre vagues).
  const takenMin = () => Object.values(state).filter((e) => e && String(e.key || '').startsWith(`${day}:`) && e.post).map((e) => hmMin(e.post));
  // Vagues : chaque vague se prépare (affiches rendues et hébergées, plan figé) au plus LEAD_MIN avant sa PREMIÈRE page ;
  // ses pages entrent ensuite une à une dans la file Buffer, au plus LEAD_MIN avant leur heure (≈ 2 h avant leur match).
  let plan = WV.flatMap((w) => {
    const frozen = !dry && frozenWave(state, day, w.id).length;
    if (frozen) {
      // Vague déjà préparée : figée (mêmes pages, mêmes heures) ; le plan du moment ne sert qu'à retrouver les rencontres.
      const p = fitWave(all.filter((m) => waveOf(m, WV) === w.id), CFG.maxPerWave || 4).map((m) => ({ m, wave: w.id }));
      return freezePlan(p.map((x, i) => ({ ...x, i, total: p.length })), state, day, w.id);
    }
    const size = waveSize(CFG.maxPerWave || 4, capacity);
    if (!size) { console.log(`::warning::Vague ${w.id} : file Buffer pleine, nouvel essai au prochain passage.`); return []; }
    const p = schedulePages(fitWave(all.filter((m) => waveOf(m, WV) === w.id), size).map((m) => ({ m, wave: w.id })), { floor: win.from, waves: WV, taken: takenMin() });
    if (!p.length) return [];
    const first = p.map((x) => x.post).sort()[0];
    if (!(dry || force || pageDue(first, day, now))) return [];
    return p.map((x, i) => ({ ...x, i, total: p.length }));
  });
  // Jour sans match : derniers résultats et prochains matchs, en affiches de liste, dès la première vague (stories et TikTok).
  if (!all.length) {
    const lists = quietDayLists(rd(arg('sports', 'sports-masthead.json')), day, CFG.quiet || {});
    // File Buffer courte : les premières pages de chaque liste d'abord (résultats et à venir), puis l'ordre de lecture.
    const room = waveSize(lists.length, capacity), pick = new Set([...lists].sort((a, b) => (a.page || 1) - (b.page || 1)).slice(0, room));
    const shown = lists.filter((x) => pick.has(x));
    plan = waveDue(WV[0], day, now) || dry || force ? finalizeStoryPlan(shown.map((m) => ({ m, wave: 'matin' }))) : [];
    if (lists.length) console.log(`Aucun match aujourd’hui : ${lists.map((m) => `${m.title}${m.pages > 1 ? ` ${m.page}/${m.pages}` : ''} (${m.items.length})`).join(', ')}.`);
  }
  const matches = plan.map((x) => x.m || state[x.key]);
  console.log(`Story match du jour ${day} : ${all.length} rencontre(s), ${plan.length} story(s) planifiée(s) — ${plan.map((x) => `[${x.wave}${x.frozen ? ', figée' : ''}${x.post || state[x.key]?.post ? ` · ${x.post || state[x.key]?.post}` : ''}] ${!x.m ? state[x.key]?.what || x.key : x.m.kind === 'more' ? `Aussi aujourd’hui (${x.m.items.length})` : label(x.m)}`).join(', ')}.`);
  const tiktokEnv = { ...process.env };
  // TikTok : attendre que la vague du soir soit préparée s'il reste des matchs de 17 h ou plus à y mettre.
  const soirWaiting = () => all.some((m) => waveOf(m, WV) === (WV.at(-1) || {}).id && Number.isFinite(kickoffMin(m)) && kickoffMin(m) >= tiktokMinKick(day, now)) && !frozenWave(state, day, (WV.at(-1) || {}).id).length;
  if (!matches.length) {
    if (gateOnly) { const tk = state[`${day}:tiktok`]; const tiktokDue = TIKTOK.enabled && CFG.publish && !(tk?.at && !tk.failed) && (tk?.attempts || 0) < 3 && tm >= hmMin(TIKTOK.at) - LEAD_MIN && tm <= hmMin(TIKTOK.until) && !soirWaiting(); return gateOut(tiktokDue, tiktokDue ? 'TikTok du jour à faire' : 'aucune page à préparer ni à programmer'); }
    if (!dry) await tiktokPass({ now, day, state, env: tiktokEnv, waiting: soirWaiting() });
    return;
  }
  // Heure de la page : enregistrée (vague figée), sinon celle du plan ; ancienne page sans heure : heure de la vague + rang.
  const postOf = (x) => state[x.key]?.post || x.post || staggerAt((WV.find((w) => w.id === x.wave) || {}).post || '', x.i);
  const latestOf = (x) => state[x.key]?.latest ?? x.latest ?? '';
  const todo = plan.map((x) => ({ ...x, key: x.key || matchKey(x.m) })).filter((x) => dry || needsStoryMedia(state[x.key], nets))
    // Vague figée : une story jamais hébergée dont le match a disparu du calendrier ne peut plus être refaite.
    .filter((x) => x.m || state[x.key]?.image);
  // À faire maintenant : une page à rendre (vague qui se prépare) ou une page hébergée dont l'heure approche.
  const actionable = (x) => dry || !state[x.key]?.image || pageDue(postOf(x), day, now);
  if (gateOnly) {
    const tk = state[`${day}:tiktok`];
    const tiktokDue = TIKTOK.enabled && CFG.publish && !(tk?.at && !tk.failed) && (tk?.attempts || 0) < 3 && tm >= hmMin(TIKTOK.at) - LEAD_MIN && tm <= hmMin(TIKTOK.until) && !soirWaiting();
    const n = todo.filter(actionable).length;
    return gateOut(n > 0 || tiktokDue, `${n} story(s) à faire${tiktokDue ? ', TikTok du jour à faire' : ''}`);
  }
  const env = { ...process.env, pages: rd('data/social/buffer-pages.json') };
  // Programmer une page hébergée : seulement quand son heure approche ; trop tard pour son match : écartée pour de bon.
  const schedule = async (entry, x) => {
    if (!nets.length) return; // médias TikTok seulement : aucun état d'envoi IG/FB
    const post = entry.post || postOf(x), latest = entry.latest ?? latestOf(x);
    if (pageTooLate(latest, day, post, Date.now())) {
      entry.skipped = `trop tard : publication après ${latest} (moins d'une heure avant le match)`;
      console.log(`::warning::${x.key} : ${entry.skipped}, page écartée.`);
      fs.writeFileSync(STATE, JSON.stringify(state, null, 1) + '\n');
      return;
    }
    if (!pageDue(post, day, Date.now())) { console.log(`${x.key} : prête, programmée au passage de ${post} − ${LEAD_MIN} min.`); return; }
    await retryNets(state, entry, nets, env, bufferWhen(day, post, Date.now()), x.key);
  };
  if (!todo.length) { console.log('Toutes les stories du jour sont déjà publiées.'); if (!dry) await tiktokPass({ now, day, state, env: tiktokEnv, waiting: soirWaiting() }); return; }
  const summary = [`## Story match du jour — ${day} (${dry ? 'essai DRY_RUN, rien n’est publié' : 'passage réel'})`, ''];
  // Déjà hébergées : on ne refait que les réseaux en échec, à l'heure de la page.
  if (!dry) for (const x of todo.filter((y) => state[y.key]?.image)) await schedule(state[x.key], x);
  // Pages nouvelles : numéros posés APRÈS le retrait des pages impossibles (pas de trou).
  // Une vague déjà figée garde les rangs enregistrés (le créneau Buffer ne bouge pas).
  let fresh = todo.filter((x) => x.m && (dry || !state[x.key]?.image));
  if (!fresh.length) { if (!dry) await tiktokPass({ now, day, state, env: tiktokEnv, waiting: soirWaiting() }); return; }
  const { renderImages } = await import('./une-render.mjs');
  const { hostImages } = await import('./une-run.mjs');
  if (!fresh.some((x) => x.frozen)) fresh = finalizeWaves(fresh);
  const draw = async (list) => {
    const drawn = [];
    for (const item of list) {
      const { m, i, total, wave, key } = item;
      const short = `${wave}-${i + 1}-` + (String(m.gameId || key.slice(11)).slice(0, 18) || 'm');
      if (m.kind === 'avenir' && !m.venue) m.venue = await rseqVenue(m.gameId);
      const model = matchStoryModel(m, { index: i, total });
      const imgs = await renderImages(model, { outDir: out, prefix: `match-${short}`, formats: ['match-story', 'match-tiktok'] });
      drawn.push({ ...item, short, imgs, alt: matchStoryAlt(m) });
    }
    return drawn;
  };
  let drawn = await draw(fresh);
  if (drawn.some((d) => d.imgs['match-story']?.overflow)) {
    const kept = finalizeWaves(drawn.filter((d) => !d.imgs['match-story']?.overflow).map(({ m, wave, key, post, latest, kick }) => ({ m, wave, key, post, latest, kick })));
    console.log(`::warning::${drawn.length - kept.length} affiche(s) en débordement retirée(s) ; numérotation reprise sans trou.`);
    fresh = kept;
    drawn = await draw(fresh);
  }
  for (const x of drawn) {
    const { m, i, total, wave, key, short, imgs, alt } = x;
    const post = postOf(x), latest = latestOf(x), kick = state[key]?.kick ?? x.kick ?? '';
    const count = m.kind === 'more' ? (m.items || []).length : 1;
    const meta = { wave, order: i, total, post, latest, kick, count };
    const img = imgs['match-story'], tk = imgs['match-tiktok'];
    if (tk?.overflow) console.log(`::warning::${key} : débordement de la variante TikTok, le carrousel prendra l’affiche de la story.`);
    const tkOk = tk && !tk.overflow;
    summary.push(`- [${wave} · ${post || 'tout de suite'}${kick ? ` · match à ${kick}` : ''}] ${m.kind === 'more' ? `Aussi aujourd’hui : ${m.items.length} rencontre(s)` : `${m.sport} · ${label(m)} · ${m.when}`} → ${path.basename(img.file)} (${Math.round(img.bytes / 1024)} Ko${img.logos ? `, ${img.logos} logo(s)` : ''}${img.overflow ? ', DÉBORDEMENT' : ''})`);
    console.log(`Image ${key} : ${path.basename(img.file)} ; alt : ${alt}`);
    if (dry) continue;
    if (!CFG.publish) { console.log('Publication désactivée (formats.matchStory.publish = false).'); continue; }
    if (img.overflow) { console.log(`::warning::${key} : débordement de l’affiche, story non publiée.`); continue; }
    let entry = state[key];
    if (!entry?.image) {
      let urls;
      try { urls = await hostImages({ 'match-story': img, ...(tkOk ? { 'match-tiktok': tk } : {}) }, `${day}:match-${short}`); }
      catch (e) {
        // Le rang et l'heure restent réservés : la page sera refaite au prochain passage.
        state[key] = { key, at: new Date().toISOString(), what: label(m), ...meta, ...(m.list ? { list: m.list } : {}), alt, nets: {}, pending: true };
        fs.writeFileSync(STATE, JSON.stringify(pruneMatchState(state, now), null, 1) + '\n');
        console.log(`::warning::${key} : hébergement impossible (${String(e.message).slice(0, 200)}), réessai au prochain passage.`);
        continue;
      }
      entry = state[key] = { key, at: new Date().toISOString(), what: label(m), ...meta, ...(m.list ? { list: m.list } : {}), image: urls['match-story'], ...(urls['match-tiktok'] ? { tiktokImage: urls['match-tiktok'] } : {}), alt, nets: {} };
      fs.writeFileSync(STATE, JSON.stringify(pruneMatchState(state, now), null, 1) + '\n');
    }
    await schedule(entry, { ...x, key });
  }
  if (!dry) await tiktokPass({ now, day, state, env: tiktokEnv, waiting: soirWaiting() });
  else {
    const e = tiktokEntries(state, day, TIKTOK.max, { minKick: tiktokMinKick(day, now) });
    const fromPlan = plan.filter((x) => x.m && (x.m.list || (Number.isFinite(kickoffMin(x.m)) && kickoffMin(x.m) >= tiktokMinKick(day, now)))).map((x) => ({ what: x.m.kind === 'more' ? 'Aussi aujourd’hui' : label(x.m), count: x.m.kind === 'more' ? x.m.items.length : 1, list: x.m.list }));
    summary.push('', `TikTok « Matchs du jour » (${TIKTOK.enabled ? `${TIKTOK.at}, matchs de ${TIKTOK.minKick || '17:00'} et plus` : 'éteint'}) :`, '```text', tiktokCaption(day, e.length ? e : fromPlan), '```');
  }
  fs.writeFileSync(path.join(out, 'apercu-match-story.md'), summary.join('\n') + '\n');
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary.join('\n') + '\n');
}
if (process.argv[1] && path.resolve(process.argv[1]) === new URL(import.meta.url).pathname) await main();
