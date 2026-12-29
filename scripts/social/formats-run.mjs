#!/usr/bin/env node
// Formats natifs : « Résultats de la semaine » et « À écouter ce soir » (aperçu seulement).
//  - Construit les textes par réseau, les contrôle, écrit l'aperçu (dossier + résumé du job).
//  - Ne publie QUE si : DRY_RUN=false, policy.json formats.<format>.publish = true, fenêtre d'envoi (lun.-mar. 8-21 h heure de Toronto
//    pour les résultats), aucun doute sur les données, et rien d'envoyé pour cette semaine sur ce réseau (data/social/formats-state.json).
// Usage : node scripts/social/formats-run.mjs [--format weekend_results|listen_tonight|all] [--now ISO] [--out dossier]   (DRY_RUN=false pour publier)
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { POLICY, torontoDay, torontoHour, torontoWeekday, mentionLedger, activePublicationNetworks, isPublicationPaused } from './policy.mjs';
import { weekendModel, pendingSunday, weekendWindow, publishedModel, buildResultsText, resultsTags, resultsTumblrTags, listenModel, buildListenText, listenTags, checkText, NET_SPEC } from './formats.mjs';
import { truncateCarousel } from './formats-carousel.mjs';
import { renderCarousel, hostCarouselImages } from './formats-carousel-render.mjs';
import { instagramSlotAllowed, instagramResultsCaption, INSTAGRAM_METADATA } from './instagram.mjs';
import { postRecord, facets, graphemes } from './bluesky.mjs';
import { createBluesky } from './channels/bluesky.mjs';
import { createMastodon, idemKey, mastodonInstance } from './channels/mastodon.mjs';
import { tumblrFromEnv, npfFromText, tumblrEnabled } from './tumblr.mjs';
import { createXBuffer, AuthError } from './channels/x-buffer.mjs';
import { postMetadata } from './buffer-pages.mjs';
import { renderListenCards } from './formats-listen-render.mjs';
import { montrealInstant } from './une-lib.mjs';

const require = createRequire(import.meta.url);
const { unpackSportsPayload } = require('../sports-payload-lib.js');
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');
const rd = f => JSON.parse(fs.readFileSync(path.join(ROOT, f), 'utf8'));
const arg = (n, d = '') => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const STATE = path.join(ROOT, 'data/social/formats-state.json');
const NETS = ['bluesky', 'mastodon', 'x', 'tumblr', 'facebook', 'linkedin'];
const tz = t => new Date(t).toLocaleString('fr-CA', { timeZone: 'America/Toronto' }) + ' (heure de Montréal)';

/** Construit les textes d'un format pour tous les réseaux (pur, sans réseau). */
export function buildAll(format, { sports, radio, teamAcc, policy = POLICY, now = Date.now(), buffer = {} }) {
  const cfg = policy.formats[format], out = { format, networks: {}, problems: [], doubts: [] };
  const tagMax = n => cfg.hashtags?.[n] ?? 0;
  if (format === 'weekend_results') {
    const full = weekendModel(sports, now, cfg), model = publishedModel(full, cfg.sections);
    out.window = model.window; out.doubts = model.doubts; out.hardDoubt = model.hardDoubt;
    out.model = { uni: model.uni.map(g => ({ ...g })), coll: model.coll.map(g => ({ ...g })), previewOnly: full.coll.length && !cfg.sections.includes('coll') ? full.coll : [] };
    for (const n of NETS) {
      const spec = NET_SPEC[n], tags = n === 'tumblr' ? [] : resultsTags(model, tagMax(n), teamAcc);
      const text = buildResultsText(model, spec, { link: cfg.link, teamAcc, tags, maxMentions: 0 });
      const problems = checkText(text, spec, { model, teamAcc });
      out.networks[n] = { text, tags: n === 'tumblr' ? resultsTumblrTags(model, teamAcc) : tags, len: text ? spec.len(text) : 0, limit: spec.limit, problems };
    }
    if (out.model.previewOnly.length) {
      const pm = publishedModel(full, ['uni', 'coll']);
      out.previewColl = buildResultsText(pm, NET_SPEC.mastodon, { link: cfg.link, teamAcc, tags: resultsTags(pm, tagMax('mastodon'), teamAcc), maxMentions: 0 });
    }
  } else {
    const model = listenModel(radio, now, cfg); out.doubts = model.doubts; out.hardDoubt = model.doubts; out.model = model;
    const used = mentionLedger({ sent: buffer.sent || {}, accounts: [] }).get(torontoDay(now)) || new Set();
    const acc = { ...teamAcc, stations: Object.fromEntries(Object.entries(teamAcc.stations || {}).map(([k, v]) => [k, used.has(String(v.x || '').toLowerCase()) ? { ...v, x: undefined } : v])) };
    for (const n of NETS) {
      const spec = NET_SPEC[n], tags = n === 'tumblr' ? [] : listenTags(model, tagMax(n), teamAcc);
      const text = buildListenText(model, spec, { link: cfg.link, teamAcc: acc, tags });
      out.networks[n] = { text, tags, len: text ? spec.len(text) : 0, limit: spec.limit, problems: checkText(text, spec, { teamAcc, kind: 'listen_tonight' }) };
    }
  }
  return out;
}

export function previewMarkdown(built, { dry, willPublish, reason }) {
  const L = [`## Format « ${built.format === 'weekend_results' ? 'Résultats de la semaine' : 'À écouter ce soir'} » — ${dry ? 'essai (rien n\'est publié)' : willPublish ? 'publication réelle' : 'aperçu seulement'}`, ''];
  if (built.window) L.push(`Semaine : ${built.window.start} au ${built.window.end}.`, '');
  L.push(`Décision : ${reason}`, '');
  if (built.doubts.length) L.push(`Doutes / alertes : ${built.doubts.join(' ; ')}.`, '');
  for (const [n, v] of Object.entries(built.networks)) L.push(`### ${n} (${v.len}/${v.limit})`, '', '```text', v.text || '(aucun texte)', '```', v.problems.length ? `Problèmes : ${v.problems.join(' ; ')}` : 'Contrôles : OK', n === 'tumblr' ? `Étiquettes Tumblr : ${v.tags.join(', ')}` : '', '');
  if (built.previewColl) L.push('### Aperçu RSEQ collégial (non publié : scores non confirmés par une source indépendante)', '', '```text', built.previewColl, '```', '');
  return L.join('\n');
}

// ── Publication ──────────────────────────────────────────────────────────────
const LANG = 'fr';
const MAX_IMAGES = { x: 4, facebook: 10, linkedin: 9, instagram: 10, bluesky: 4, mastodon: 4, tumblr: 1 };
const coverUrl = (urls, cfg) => urls?.[0]?.url || cfg.image;

async function publishOne(net, text, built, cfg, env, { dueAt, images } = {}) {
  const link = cfg.link, title = built.format === 'weekend_results' ? 'Résultats de la semaine : U SPORTS et RSEQ' : 'À écouter ce soir sur les radios campus';
  const desc = built.format === 'weekend_results' ? 'Résultats des matchs universitaires du Québec, mis à jour par LE-RADAR.ca.' : 'Les émissions de la soirée sur les radios campus du Québec.';
  const header = text.split('\n')[0];
  const all = Array.isArray(images) && images.length ? images : [{ url: cfg.image, alt: title }];
  const imgs = truncateCarousel(all, MAX_IMAGES[net] || all.length);
  const cover = coverUrl(imgs, cfg);
  if (net === 'bluesky') {
    const bs = createBluesky({ handle: env.BLUESKY_HANDLE || 'le-radar.ca', password: env.BLUESKY_APP_PASSWORD });
    await bs.login();
    const recent = await bs.listPosts(50); if (recent.some(p => p.text.startsWith(header))) return { dedup: true };
    const dids = new Map(); for (const a of Object.values(env.teamAcc.stations || {})) if (a.bluesky && a.did) dids.set(a.bluesky.slice(1).toLowerCase(), a.did);
    const thumb = await bs.uploadImage(cover); if (!thumb) throw new Error('image Bluesky refusée');
    const p = await bs.post(postRecord({ text, lang: LANG, dids, card: { uri: link, title, description: desc, thumb } }));
    return { url: p.url, uri: p.uri };
  }
  if (net === 'mastodon') {
    const md = createMastodon({ instance: mastodonInstance(env), token: env.MASTODON_TOKEN, acct: env.MASTODON_ACCT || 'leradar' });
    const recent = await md.listStatuses(40); if (recent.some(s => String(s.content || '').includes(header.replace(/^🏆 /, '').slice(0, 30)))) return { dedup: true };
    const mediaId = await md.uploadImage(cover, title); if (!mediaId) throw new Error('image Mastodon refusée');
    const p = await md.post({ status: text, mediaId, lang: LANG, key: idemKey(`${built.format}:${built.window?.key || torontoDay(Date.now())}:mastodon:${text}`) });
    return { url: p.url, id: p.id };
  }
  if (net === 'tumblr') {
    const tb = tumblrFromEnv(env);
    const content = npfFromText(text, { image: { url: cover, alt: title }, link: { url: link, title, description: desc } });
    const p = await tb.post({ content, tags: built.networks.tumblr.tags.join(','), source_url: link });
    if (!p.created) throw new Error(`Tumblr ${p.status} (pas 201 Created)`);
    return { url: p.url, id: p.id };
  }
  if (net === 'instagram') {
    const ch = createXBuffer({ key: env.BUFFER_INSTAGRAM_API_KEY, service: 'instagram', channelName: 'le.radar.ca', fallbackId: env.BUFFER_INSTAGRAM_CHANNEL_ID || null });
    if (dueAt && (await ch.queued()).some(p => String(p.text || '').startsWith(header))) return { dedup: true, dueAt };
    const post = await ch.add({ text, images: imgs, ...(dueAt ? { dueAt } : { now: true }), metadata: INSTAGRAM_METADATA });
    return { id: post.id, status: post.status || '', ...(dueAt ? { dueAt: post.dueAt || dueAt } : {}) };
  }
  // X, Facebook, LinkedIn : Buffer
  const pages = env.pages || {}, key = env.BUFFER_API_KEY;
  const ch = net === 'x' ? createXBuffer({ key, fallbackId: env.BUFFER_CHANNEL_ID || undefined }) : createXBuffer({ key, service: pages[net].service, channelName: pages[net].name, fallbackId: (net === 'facebook' ? env.BUFFER_FACEBOOK_CHANNEL_ID : env.BUFFER_LINKEDIN_CHANNEL_ID) || null });
  if (dueAt && (await ch.queued()).some(p => String(p.text || '').startsWith(header))) return { dedup: true, dueAt };
  const post = await ch.add({ text, images: imgs, ...(dueAt ? { dueAt } : { now: true }), metadata: net === 'facebook' ? postMetadata('facebook') : undefined });
  return { id: post.id, status: post.status || '', ...(dueAt ? { dueAt: post.dueAt || dueAt } : {}) };
}

/** Fenêtre d'envoi (jours et heures Toronto) : évite de publier un lundi soir tard ou en milieu de semaine à cause d'un cron en retard. */
export const inWindow = (cfg, now) => (cfg.eligibleWeekdays || []).includes(torontoWeekday(now)) && torontoHour(now) >= (cfg.hourFrom ?? 8) && torontoHour(now) < (cfg.hourTo ?? 21);
/** Réseaux programmables dans Buffer (heure fixe) ; les autres publient au premier passage du lundi dès 8 h. */
export const BUFFER_NETS = ['x', 'facebook', 'linkedin'];
/**
 * Mode des résultats (29 nov. 2026) : « prepare » du dimanche `prepare.fromHour` au lundi `prepare.mondayAt` (Buffer programmé
 * pour lundi 8 h, comme La une) ; « now » dans la fenêtre lundi-mardi (publication immédiate, filet) ; '' sinon.
 * `dueAt` : instant (ISO) du lundi `mondayAt` de cette semaine.
 */
export function resultsMode(cfg, now) {
  const p = cfg.prepare, dow = torontoWeekday(now), h = torontoHour(now);
  if (p) {
    const at = p.mondayAt || '08:00', [ah, am] = at.split(':').map(Number), sunday = weekendWindow(now, { sundayFromHour: p.fromHour }).key;
    const monday = new Date(Date.parse(`${sunday}T12:00:00Z`) + 864e5).toISOString().slice(0, 10);
    const dueAt = new Date(montrealInstant(monday, at)).toISOString();
    if ((dow === 0 && h >= (p.fromHour ?? 20)) || (dow === 1 && h * 60 + new Date(now).getUTCMinutes() < ah * 60 + (am || 0) - 2)) return { mode: 'prepare', dueAt };
  }
  if (inWindow(cfg, now)) return { mode: 'now' };
  // Filet (25 déc. 2026, Charles) : si aucun passage n'est tombé dans la fenêtre (ex. lundi 30 nov. 22 h 52),
  // un passage tardif publie tout de suite, du lundi `hourTo` au mercredi `catchUp.untilHour` (heure de Montréal).
  // La garde « déjà publié ou programmé » empêche tout doublon pour la même semaine.
  return inCatchUp(cfg, now) ? { mode: 'catchup' } : { mode: '' };
}
/** Filet après la fenêtre : lundi dès `hourTo`, mardi dès `hourTo`, mercredi avant `catchUp.untilHour` (défaut 21 h). */
export function inCatchUp(cfg, now) {
  const c = cfg.catchUp || {}; if (c.enabled === false) return false;
  const dow = torontoWeekday(now), h = torontoHour(now), to = cfg.hourTo ?? 21;
  if (dow === 1 || dow === 2) return h >= to;
  if (dow === 3) return h < (c.untilHour ?? 21);
  return false;
}

/** Décision d'envoi (pure) : « publication réelle autorisée. » ou la raison de ne rien envoyer. */
export function decide({ format, cfg, nets, now, dry, built, done = {}, key, waiting = [], rm = { mode: 'now' }, bad = [] }) {
  if (dry) return 'essai (DRY_RUN) : aucun envoi.';
  if (!cfg.publish) return 'publication désactivée dans data/social/policy.json (publish = false) : aperçu seulement.';
  if (!nets.length) return 'aucun réseau activé pour ce format.';
  if (format === 'weekend_results' && !rm.mode) return `hors de la fenêtre d'envoi (dimanche soir pour lundi ${cfg.prepare?.mondayAt || '8 h'}, puis lundi-mardi ${cfg.hourFrom} h à ${cfg.hourTo} h heure de Montréal) : ${tz(now)}.`;
  // Garde : jamais deux fois la même semaine (publiée lundi ou programmée dimanche soir).
  if (format === 'weekend_results' && nets.every(n => done[n]?.at && !done[n].failed)) return `déjà publié ou programmé pour la semaine du ${key} sur tous les réseaux : rien à faire.`;
  if (waiting.length) return `${waiting.length} match(s) du dimanche pas encore terminé(s) (${waiting.map(w => `${w.team}${w.time ? ' ' + w.time : ''}`).join(', ')}) : on attend le prochain passage.`;
  if (built.hardDoubt.length) return `DOUTE sur les données, rien n'est publié : ${built.hardDoubt.join(' ; ')}.`;
  if (bad.length) return `contrôle de texte échoué (${bad.map(([n, v]) => n + ' : ' + v.problems.join(', ')).join(' | ')}), rien n'est publié.`;
  return 'publication réelle autorisée.';
}
/** Action par réseau pour ce passage : 'skip-done' | 'skip-failed' | 'wait-monday' | 'schedule' (Buffer, lundi 8 h) | 'now'. */
export function netAction(n, { done = {}, rm = { mode: 'now' } } = {}) {
  if (done[n]?.at && !done[n].failed) return 'skip-done';
  if ((done[n]?.attempts || 0) >= 3) return 'skip-failed';
  if (rm.mode === 'prepare') return BUFFER_NETS.includes(n) ? 'schedule' : 'wait-monday';
  return 'now';
}

async function main() {
  const now = arg('now') ? Date.parse(arg('now')) : Date.now(), fmt = arg('format', process.env.FORMAT || 'all');
  const dry = process.env.DRY_RUN !== 'false';
  const out = arg('out', 'formats-preview'); fs.mkdirSync(out, { recursive: true });
  const teamAcc = rd('data/social/team-accounts.json'), sports = unpackSportsPayload(rd('sports.json')), radio = rd('radio-schedules.json');
  const state = rd('data/social/formats-state.json'); let buffer = {}; try { buffer = rd('data/buffer-sent.json'); } catch {}
  const formats = fmt === 'all' ? ['weekend_results', 'listen_tonight'] : [fmt];
  const summary = []; let published = 0;
  for (const format of formats) {
    const cfg = POLICY.formats[format]; if (!cfg) throw new Error(`format inconnu : ${format}`);
    const built = buildAll(format, { sports, radio, teamAcc, now, buffer });
    const plannedNets = (cfg.networks || []).filter(n => NETS.includes(n) && (n !== 'tumblr' || tumblrEnabled()));
    const nets = dry ? plannedNets : activePublicationNetworks(plannedNets);
    const key = format === 'weekend_results' ? built.window.key : torontoDay(now);
    const rm = format === 'weekend_results' ? resultsMode(cfg, now) : { mode: 'now' };
    const waiting = rm.mode === 'prepare' ? pendingSunday(sports.teams, built.window, now) : [];
    const done = (state[format] ||= {})[key] ||= {};
    const bad = Object.entries(built.networks).filter(([n, v]) => nets.includes(n) && v.problems.length);
    const reason = decide({ format, cfg, nets, now, dry, built, done, key, waiting, rm, bad });
    const will = reason === 'publication réelle autorisée.';
    summary.push(previewMarkdown(built, { dry, willPublish: will, reason }));
    fs.writeFileSync(path.join(out, `${format}.json`), JSON.stringify({ at: new Date(now).toISOString(), reason, ...built }, null, 1));
    console.log(`\n=== ${format} : ${reason}`);
    if (format === 'weekend_results') console.log(`Mode : ${rm.mode === 'catchup' ? 'filet : passage tardif après la fenêtre, publication immédiate si la semaine n’est pas déjà publiée' : rm.mode === 'prepare' ? `préparation, Buffer (X, Facebook, LinkedIn) programmé pour ${tz(Date.parse(rm.dueAt))}` : rm.mode === 'now' ? 'publication immédiate (fenêtre lundi-mardi)' : 'hors fenêtre'}${waiting.length ? ` · en attente : ${waiting.map(w => `${w.team} ${w.time}`).join(', ')}` : ''}`);
    for (const [n, v] of Object.entries(built.networks)) console.log(`\n[${n}] ${v.len}/${v.limit}${v.problems.length ? ' PROBLÈMES : ' + v.problems.join(', ') : ''}\n${v.text || '(aucun texte)'}`);
    let hosted = null;
    if (format === 'listen_tonight' && built.model?.shows?.length) {
      try {
        const files = await renderListenCards(built.model, path.join(out, format));
        console.log('Carte radio :', files.map(f => `${f.sizeKey} ${f.w}x${f.h}`).join(', '));
        summary[summary.length - 1] += '\n\nCarte « À écouter ce soir » : ' + files.map(f => f.sizeKey).join(' et ') + ' (le nom de l’émission est l’élément principal ; ligne de station officielle et heure en dessous).';
      } catch (e) { console.log(`::warning::carte radio : rendu impossible (${String(e.message).slice(0, 200)}).`); }
    }
    if (format === 'weekend_results') {
      try {
        const rendered = await renderCarousel(sports, { now, cfg, outDir: path.join(out, format) });
        built.carousel = { uni: rendered.model.uni.length, collD1: rendered.model.coll.length, other: rendered.model.otherCount, pages: { '3x4': rendered.sizes['3x4'].files.length, '4x5': rendered.sizes['4x5'].files.length } };
        console.log(`Carrousel : ${built.carousel.pages['3x4']} pages en 3:4 (Instagram), ${built.carousel.pages['4x5']} pages en 4:5 (autres réseaux) — ${built.carousel.uni} U SPORTS + ${built.carousel.collD1} collégial D1.`);
        summary[summary.length - 1] += `\n\nCarrousel variante A : ${built.carousel.uni} universitaires, ${built.carousel.collD1} collégiaux D1, ${built.carousel.pages['3x4']} pages 3:4 et ${built.carousel.pages['4x5']} pages 4:5 (couverture : assets/kit/affiche-11x17.jpg).`;
        if (will) hosted = await hostCarouselImages(rendered, key);
      } catch (e) {
        console.log(`::warning::carrousel : rendu impossible (${String(e.message).slice(0, 200)}).`);
        if (will) { console.log('::warning::aucun visuel de carrousel : on n\'envoie pas les résultats.'); continue; }
      }
    }
    if (!will) continue;
    const env = { ...process.env, teamAcc, pages: rd('data/social/buffer-pages.json') };
    const images4x5 = hosted?.['4x5'] || [];
    const images3x4 = hosted?.['3x4'] || [];
    const igCfg = POLICY.formats?.une?.prepared?.instagram || {};
    const igRamp = instagramSlotAllowed({ now, format: 'weekend_results', cfg: igCfg, state: {} });
    if (format === 'weekend_results' && !isPublicationPaused('instagram') && images3x4.length) {
      const pubModel = publishedModel(weekendModel(sports, now, cfg), cfg.sections);
      const igText = instagramResultsCaption(pubModel, { teamAcc });
      if (igRamp.ok && igText && env.BUFFER_INSTAGRAM_API_KEY) nets.push('instagram'), built.networks.instagram = { text: igText, tags: [], len: [...igText].length, limit: 2200, problems: [] };
      else console.log(`instagram : ${igRamp.ok ? (igText ? 'clé Buffer Instagram absente' : 'légende invalide') : igRamp.why} — pas d'envoi (lundi-mardi 12 h–16 h, après le jour 15).`);
    }
    for (const n of nets) {
      const act = netAction(n, { done, rm });
      if (act === 'skip-done') { console.log(`${n} : déjà ${done[n].dueAt ? 'programmé' : 'publié'} pour ${key} (${done[n].url || done[n].id || 'ok'}).`); continue; }
      if (act === 'skip-failed') { console.log(`::warning::${n} : 3 échecs pour ${key}, abandon (voir l'état).`); continue; }
      // Dimanche soir : seulement les réseaux Buffer, programmés pour lundi 8 h ; les autres attendent le lundi.
      // Instagram n'est jamais programmé à 8 h : fenêtre 12 h–16 h (montée Instagram, jour 15).
      if (act === 'wait-monday' || (n === 'instagram' && act === 'schedule')) { console.log(`${n} : publié lundi dès ${n === 'instagram' ? '12 h (après-midi)' : (cfg.hourFrom ?? 8) + ' h'} (pas de programmation sur ce réseau).`); continue; }
      try {
        const r = await publishOne(n, built.networks[n].text, built, cfg, env, { ...(act === 'schedule' ? { dueAt: rm.dueAt } : {}), images: n === 'instagram' ? images3x4 : images4x5 });
        done[n] = { at: new Date().toISOString(), ...r }; published++;
        console.log(`→ ${n} : ${r.dedup ? 'déjà présent (vérifié dans le compte), noté' : r.url || r.id}${r.dueAt ? ` (programmé pour ${tz(Date.parse(r.dueAt))})` : ''}`);
      } catch (e) {
        if (e instanceof AuthError) console.log(`::warning::${n} : authentification refusée.`);
        done[n] = { failed: true, attempts: (done[n]?.attempts || 0) + 1, error: String(e.message).slice(0, 200), lastTry: new Date().toISOString() };
        console.log(`::warning::${n} : échec (${String(e.message).slice(0, 200)}) — réessai au prochain passage (max 3).`);
      }
      fs.writeFileSync(STATE, JSON.stringify(state, null, 1) + '\n');
    }
  }
  fs.writeFileSync(path.join(out, 'apercu.md'), summary.join('\n---\n\n'));
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary.join('\n---\n\n') + '\n');
  console.log(`\n${dry ? 'ESSAI' : 'RÉEL'} terminé : ${published} publication(s).`);
}
if (process.argv[1] && path.resolve(process.argv[1]) === new URL(import.meta.url).pathname) await main();
