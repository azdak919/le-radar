#!/usr/bin/env node
// « La une du matin » (≈ 7 h 45) et « La une du soir » (≈ 19 h 30), heure de Montréal, sur six réseaux.
//  - Sélection : la une réelle du jour (scripts/social/une-lib.mjs), sans doublon entre créneaux ; le soir saute s'il n'y a rien de nouveau.
//  - Images : affiches/social-une.html rendu sans tête, modèle B (celui d'Instagram) sur tous les réseaux, ajusté à chaque
//    format : grille 3:4 Instagram, portrait 4:5 pour les autres réseaux, story 9:16 (Instagram, Facebook), paysage 16:9 en
//    aperçu seulement. Sans code QR.
//  - État idempotent : data/social/une-state.json (clé AAAA-MM-JJ:matin|soir, puis réseau). Une seule publication par réseau et par créneau ;
//    chaque réseau a sa propre file (un échec n'arrête pas les autres ; 3 essais au plus).
//  - DRY_RUN (défaut) : aperçus seulement, rien n'est hébergé ni publié, l'état n'est pas modifié.
// Usage : node scripts/social/une-run.mjs [--gate] [--slot auto|matin|soir] [--now ISO] [--out dossier] [--news fichier]
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import os from 'node:os';
import { POLICY, activePublicationNetworks, isPublicationPaused } from './policy.mjs';
import { uneNets, uneNetTime, bufferWhen, pubMinutes, MIN_LEAD_MIN } from './une-lib.mjs';
import { NETS, SLOTS, IMAGE_FOR, IMAGE_SIZES, formatsFor, storyEnabled, pickSports, pickRadio, moreRadio, quietLead, storyNets, slotAt, slotFor, slotDone, selectUne, seatBySource, buildUneAll, altText, frenchOnly } from './une-lib.mjs';
import { facets } from './bluesky.mjs';
import { createBluesky } from './channels/bluesky.mjs';
import { createMastodon, idemKey, mastodonInstance } from './channels/mastodon.mjs';
import { tumblrFromEnv, npfFromText, tumblrEnabled, PAUSED_MSG } from './tumblr.mjs';
import { createXBuffer, AuthError } from './channels/x-buffer.mjs';
import { postMetadata } from './buffer-pages.mjs';
import { moduleHashtags } from './networks/index.mjs';
import { decideInstagram, deliverInstagram, dryRunReport, imageUrl, openInstagramIssue, createInstagramBuffer } from './instagram.mjs';
import { reviewSocialImage } from './ai-image.mjs';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');
const STATE = path.join(ROOT, 'data/social/une-state.json');
const IG_STATE = path.join(ROOT, 'data/social/instagram-state.json');
const MEDIA_BRANCH = 'social-une-media';
const arg = (n, d = '') => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const rd = f => JSON.parse(fs.readFileSync(path.isAbsolute(f) ? f : path.join(ROOT, f), 'utf8'));
const tz = t => new Date(t).toLocaleString('fr-CA', { timeZone: 'America/Toronto' }) + ' (heure de Montréal)';
/** Sujet Threads de La une (un seul par publication, sans « . » ni « & »). */
export const UNE_THREADS_TOPIC = 'Médias étudiants';
/** Threads suit l'interrupteur de data/social/buffer-pages.json (enabled). */
export const threadsEnabled = () => { try { return rd('data/social/buffer-pages.json').threads?.enabled === true; } catch { return false; } };
export const CFG = POLICY.formats?.une || { publish: false, networks: [], slots: SLOTS };

const UNE_STATE_DOC = "État de « La une du matin » et « La une du soir » (écrit par scripts/social/une-run.mjs, commité par le workflow « Social — La une du matin et du soir »). Clé AAAA-MM-JJ:matin|soir (heure de Montréal) : articles retenus (anti-doublon durable : un article déjà paru à la une n'y revient plus), textes et images figés, puis réseau : { at, url|id } ou { failed, attempts, error }. Jamais plus d'une publication par réseau et par créneau. Les identifiants déjà parus sont conservés dans usedIds au-delà de la purge des créneaux (21 jours). Si plus aucun article n'est admissible, le créneau est sauté.";

/** Garde les créneaux des `days` derniers jours, mais conserve tous les identifiants déjà parus (`usedIds`) pour que la une ne les reprenne jamais. */
export function pruneState(state, now = Date.now(), days = 21) {
  const cut = new Date(now - days * 864e5).toISOString().slice(0, 10);
  const kept = new Set(Array.isArray(state.usedIds) ? state.usedIds.filter(Boolean) : []);
  for (const k of Object.keys(state)) {
    if (!/^\d{4}-\d{2}-\d{2}:/.test(k)) continue;
    for (const id of state[k]?.ids || []) if (id) kept.add(id);
    if (k.slice(0, 10) < cut) delete state[k];
  }
  state.usedIds = [...kept];
  state._doc = UNE_STATE_DOC;
  return state;
}
/**
 * Variantes « heure réelle » de La une (29 nov. 2026, Charles) : pour chaque heure de publication Buffer plus tardive que
 * maintenant (formats.une.netTimes), sport et radio recalculés par `pick(at)` ; une variante seulement si la liste change.
 * Threads (texte sans sport ni radio) ne crée pas de variante inutile : comparaison sur le texte du réseau.
 */
export function laterVariants(slot, nets, now, pick, base) {
  const baseAt = pubMinutes(slot.day, '', now), groups = new Map();
  for (const n of nets) {
    if (!['x', 'facebook', 'linkedin', 'threads'].includes(n)) continue;
    const hhmm = uneNetTime(slot, n, CFG);
    if (!hhmm) continue;
    const at = pubMinutes(slot.day, hhmm, now);
    if (at <= baseAt) continue;
    if (!groups.has(at)) groups.set(at, { at, hhmm, nets: [] });
    groups.get(at).nets.push(n);
  }
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const out = [];
  for (const g of [...groups.values()].sort((a, b) => a.at - b.at)) {
    const v = pick(g.at);
    if (same(v.sports, base.sports) && same(v.radio, base.radio)) continue;
    out.push({ ...g, ...v });
  }
  return out;
}
/** Le créneau doit-il tourner ? (porte légère du workflow : pas de navigateur si rien n'est dû). */
export function gate({ now = Date.now(), state = {}, forced = '', cfg = CFG, dry = false } = {}) {
  if (dry) return { due: true, slot: forced || 'auto', why: 'essai DRY_RUN : aperçus seulement' };
  if (forced && forced !== 'auto') return { due: true, slot: forced, why: 'créneau forcé (déclenchement manuel)' };
  const s = slotAt(now, cfg.slots || SLOTS);
  if (!s) return { due: false, slot: '', why: `hors des fenêtres d'envoi : ${tz(now)}` };
  const nets = activePublicationNetworks(uneNets(s, (cfg.networks || []).filter(n => NETS.includes(n) && (n !== 'tumblr' || tumblrEnabled()) && (n !== 'threads' || threadsEnabled())), cfg));
  if (slotDone(state[s.key], nets)) return { due: false, slot: s.id, why: `${s.key} déjà traité` };
  return { due: true, slot: s.id, why: `${s.key} dû` };
}

// ── Hébergement des images (branche dédiée, hors de main) ────────────────────
const git = (args, cwd = ROOT) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
async function reachable(url, tries = 12) {
  for (let i = 0; i < tries; i++) {
    try { const r = await fetch(url, { method: 'HEAD', signal: AbortSignal.timeout(10000) }); if (r.ok && /^image\//.test(r.headers.get('content-type') || '')) return true; } catch {}
    await new Promise(r => setTimeout(r, 5000));
  }
  return false;
}
/** Publie les images sur la branche social-une-media et renvoie leurs URL publiques (raw, figées par commit). */
export async function hostImages(images, key, repo = process.env.GITHUB_REPOSITORY || 'azdak919/le-radar') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'une-media-'));
  try {
    let fresh = false;
    try { git(['fetch', '--quiet', '--depth=1', 'origin', MEDIA_BRANCH]); git(['worktree', 'add', '--quiet', '--detach', dir, 'FETCH_HEAD']); }
    catch { fresh = true; git(['worktree', 'add', '--quiet', '--detach', dir]); git(['checkout', '--quiet', '--orphan', 'une-media-tmp'], dir); git(['rm', '-rfq', '.'], dir); }
    if (fresh) fs.writeFileSync(path.join(dir, 'README.md'), '# Images de « La une du matin » et « La une du soir »\n\nÉcrit par .github/workflows/social-une.yml. Ne pas fusionner dans main.\n');
    const [day, slot] = key.split(':'), rel = {};
    fs.mkdirSync(path.join(dir, 'une', day), { recursive: true });
    for (const [fmt, img] of Object.entries(images)) { rel[fmt] = `une/${day}/${slot}-${fmt}.jpg`; fs.copyFileSync(img.file, path.join(dir, rel[fmt])); }
    git(['add', '-A'], dir);
    git(['-c', 'user.name=Azdak', '-c', 'user.email=azdak-qc@proton.me', 'commit', '--quiet', '-s', '-m', `bot(social): images de la une ${key}`], dir);
    git(['push', '--quiet', 'origin', `HEAD:refs/heads/${MEDIA_BRANCH}`], dir);
    const sha = git(['rev-parse', 'HEAD'], dir), out = {};
    for (const [fmt, r] of Object.entries(rel)) { const u = `https://raw.githubusercontent.com/${repo}/${sha}/${r}`; if (!(await reachable(u))) throw new Error(`image ${fmt} injoignable : ${u}`); out[fmt] = u; }
    return out;
  } finally { try { git(['worktree', 'remove', '--force', dir]); } catch {} fs.rmSync(dir, { recursive: true, force: true }); }
}

// ── Publication ──────────────────────────────────────────────────────────────
// `when` : { dueAt } = programmée dans Buffer à l'heure propre du réseau (formats.une.netTimes) ; sinon { now: true }.
async function publishOne(net, entry, env, when = { now: true }) {
  const text = entry.texts[net], img = entry.images[entry.netImages?.[net]] || entry.images[IMAGE_FOR[net]], size = IMAGE_SIZES[IMAGE_FOR[net]], head = text.split('\n')[0];
  if (net === 'bluesky') {
    const bs = createBluesky({ handle: env.BLUESKY_HANDLE || 'le-radar.ca', password: env.BLUESKY_APP_PASSWORD });
    await bs.login();
    if ((await bs.listPosts(30)).some(p => p.text.startsWith(head))) return { dedup: true };
    const blob = await bs.uploadImage(img); if (!blob) throw new Error('image Bluesky refusée');
    const rec = { $type: 'app.bsky.feed.post', text, createdAt: new Date().toISOString(), langs: ['fr'], facets: facets(text),
      embed: { $type: 'app.bsky.embed.images', images: [{ image: blob, alt: entry.alt.slice(0, 2000), aspectRatio: size }] } };
    const p = await bs.post(rec); return { url: p.url, uri: p.uri };
  }
  if (net === 'mastodon') {
    const md = createMastodon({ instance: mastodonInstance(env), token: env.MASTODON_TOKEN, acct: env.MASTODON_ACCT || 'leradar' });
    if ((await md.listStatuses(30)).some(s => String(s.content || '').includes(head.slice(3, 40)))) return { dedup: true };
    const mediaId = await md.uploadImage(img, entry.alt); if (!mediaId) throw new Error('image Mastodon refusée');
    const p = await md.post({ status: text, mediaId, lang: 'fr', key: idemKey(`une:${entry.key}:mastodon`) });
    return { url: p.url, id: p.id };
  }
  if (net === 'tumblr') {
    const tb = tumblrFromEnv(env);
    const content = npfFromText(text, { image: { url: img, type: 'image/jpeg', ...size, alt: entry.alt }, altMax: 4096 });
    const p = await tb.post({ content, tags: entry.tumblrTags.join(','), source_url: 'https://le-radar.ca/' });
    if (!p.created) throw new Error(`Tumblr ${p.status} (pas 201 Created)`);
    return { url: p.url, id: p.id };
  }
  const pages = env.pages || {}, key = env.BUFFER_API_KEY;
  if (net === 'threads') {
    // Compte Buffer d'Instagram ; texte seul (le lien de la une devient la carte d'aperçu), un sujet.
    const th = createXBuffer({ key: env[pages.threads?.secret || 'BUFFER_INSTAGRAM_API_KEY'], service: 'threads', channelName: pages.threads?.name || 'le.radar.ca', fallbackId: env.BUFFER_THREADS_CHANNEL_ID || null });
    const post = await th.add({ text, ...when, metadata: { threads: { type: 'post', topic: UNE_THREADS_TOPIC } } });
    return { id: post.id, status: post.status || '' };
  }
  const ch = net === 'x' ? createXBuffer({ key, fallbackId: env.BUFFER_CHANNEL_ID || undefined })
    : createXBuffer({ key, service: pages[net].service, channelName: pages[net].name, fallbackId: (net === 'facebook' ? env.BUFFER_FACEBOOK_CHANNEL_ID : env.BUFFER_LINKEDIN_CHANNEL_ID) || null });
  const post = await ch.add({ text, image: img, alt: entry.alt, ...when, metadata: postMetadata(net) });
  return { id: post.id, status: post.status || '' };
}

/** Story 9:16 d'un créneau : l'image story hébergée, sans texte (le texte d'une story n'est pas affiché). */
async function publishStory(net, entry, env) {
  const img = entry.images?.story; if (!img) return null;
  if (net === 'facebook') {
    const pages = env.pages || {};
    if (!env.BUFFER_API_KEY || !pages.facebook) return null;
    const ch = createXBuffer({ key: env.BUFFER_API_KEY, service: pages.facebook.service, channelName: pages.facebook.name, fallbackId: env.BUFFER_FACEBOOK_CHANNEL_ID || null });
    const post = await ch.add({ text: '', image: img, alt: entry.alt, now: true, metadata: { facebook: { type: 'story' } } });
    return { id: post.id, status: post.status || '' };
  }
  if (net === 'instagram') {
    if ((CFG.prepared?.instagram || {}).enabled !== true || readIgState().halted) return null;
    const ig = createInstagramBuffer(env); if (!ig) return null;
    const post = await ig.add({ story: true, type: 'story', text: '', image: img, alt: entry.alt, now: true });
    return { id: post.id, status: post.status || '' };
  }
  return null;
}

function readIgState() {
  try { return JSON.parse(fs.readFileSync(IG_STATE, 'utf8')); } catch { return { halted: false, sent: {} }; }
}
function writeIgState(s) { fs.writeFileSync(IG_STATE, JSON.stringify(s, null, 1) + '\n'); }

/** Aperçu ou envoi Instagram. Un seul essai, clé dédiée, sans faire échouer les autres réseaux. */
async function posterAlt(model, images) {
  const fallback = altText(model);
  const file = images?.grille?.file || images?.portrait?.file;
  if (!file) return fallback;
  const buf = fs.readFileSync(file);
  const facts = [fallback, ...(model.items || []).map(i => `${i.title || ''} ${i.byline || ''}`)].join(' ');
  const r = await reviewSocialImage({ buf, width: images.grille?.width || images.portrait?.width, height: images.grille?.height || images.portrait?.height, contentType: 'image/jpeg', facts, fallbackAlt: fallback, allowReject: false });
  console.log(r.source === 'ia' ? 'IA : texte alternatif de l’affiche' : `Texte alternatif de l’affiche déterministe — ${r.reason || 'repli'}`);
  return r.alt || fallback;
}

function mondayRevueSkipped(slot) {
  const cfg = CFG.prepared?.instagram || {};
  const phases = cfg.ramp?.phases || [];
  const start = cfg.ramp?.start;
  if (!start || !slot.day) return false;
  const day = Math.round((Date.parse(slot.day + 'T12:00:00Z') - Date.parse(start + 'T12:00:00Z')) / 86400000) + 1;
  const phase = phases.find(p => day >= p.fromDay && (p.toDay == null || day <= p.toDay));
  const wd = new Date(slot.day + 'T12:00:00Z').getUTCDay();
  return wd === 1 && (phase?.formats || []).includes('weekend_results');
}
async function instagramPass({ now, slot, text, problems = [], images, dry, alt = '' }) {
  // 25 déc. 2026 (Charles) : le soir, la revue remplace La une dans le fil Instagram. Les stories de La une ne changent pas.
  // Le lundi, la revue Instagram du soir est sautée (place réservée aux résultats de la semaine) : La une du soir reste alors dans le fil.
  if (slot.id === 'soir' && !mondayRevueSkipped(slot)) { const msg = 'Instagram : La une du soir est remplacée par la revue du soir dans le fil.'; console.log(msg); return ''; }
  if (!dry && isPublicationPaused('instagram')) { console.log('Instagram : publication suspendue.'); return ''; }
  const cfg = CFG.prepared?.instagram || {};
  const state0 = readIgState();
  const d = decideInstagram({ now, slotId: slot.id, format: 'une', cfg, state: state0, dry, env: process.env, text, problems, images: images || {}, dedupKey: `une:${slot.key}` });
  if (d.action === 'preview') {
    const report = dryRunReport(d);
    console.log('\n' + report);
    return report;
  }
  if (d.action !== 'send') { console.log(`Instagram : ${d.reason}`); return ''; }
  const result = await deliverInstagram({
    env: process.env, text, imageUrl: imageUrl(d.image?.ref), alt, state: state0,
    now: new Date(now).toISOString(), slotId: slot.id, format: 'une', dedupKey: `une:${slot.key}`,
    fileIssue: openInstagramIssue,
  });
  writeIgState(result.state || state0);
  console.log(result.action === 'sent' ? `→ instagram : ${result.id}` : `Instagram arrêté : ${result.reason}`);
  return '';
}

export function previewMarkdown(slot, sel, texts, images, { dry, reason }) {
  const L = [`## ${slot.label} (${slot.key}) — ${dry ? 'essai DRY_RUN, rien n\'est publié' : 'passage réel'}`, '', `Décision : ${reason}`, ''];
  if (sel.doubts?.length) L.push(`Doutes : ${sel.doubts.join(' ; ')}.`, '');
  for (const t of sel.translated || []) L.push(`Traduit : « ${t.from} » → « ${t.to} »`);
  if (images) for (const [f, v] of Object.entries(images)) L.push(`Image ${f} : ${path.basename(v.file)} (${v.width}×${v.height}, ${Math.round(v.bytes / 1024)} Ko, ${v.shown} article(s), ${v.sports} match(s) (${v.sportsDetail}), ${v.radio} émission(s) radio, photo ${v.photo ? 'oui' : 'non'})`);
  L.push('');
  for (const [n, v] of Object.entries(texts || {})) L.push(`### ${n} (${v.len}/${v.limit}, image ${v.image})`, '', '```text', v.text || '(aucun texte)', '```', v.problems.length ? `Problèmes : ${v.problems.join(' ; ')}` : 'Contrôles : OK', n === 'tumblr' ? `Étiquettes Tumblr : ${v.tags.join(', ')}` : '', '');
  return L.join('\n');
}

async function main() {
  const now = arg('now') === 'news' ? Date.parse(rd(arg('news', 'news.json')).updated) : arg('now') ? Date.parse(arg('now')) : Date.now(), forced = arg('slot', process.env.UNE_SLOT || 'auto');
  const dry = process.env.DRY_RUN !== 'false';
  let state = {}; try { state = rd(STATE); } catch {}
  if (process.argv.includes('--gate')) {
    const g = gate({ now, state, forced, dry });
    console.log(`Porte : ${g.why}`);
    if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `due=${g.due}\nslot=${g.slot}\n`);
    return;
  }
  const out = path.resolve(arg('out', 'une-preview')); fs.mkdirSync(out, { recursive: true });
  // Édition « Jour de match » (workflow_dispatch, edition = jourdematch) : publication ponctuelle, état et en-tête distincts
  // (« 🏟️ Jour de match du Radar »), sans toucher aux créneaux du matin et du soir.
  const jdm = (process.env.UNE_EDITION || arg('edition')) === 'jourdematch';
  let slot = forced && forced !== 'auto' ? slotFor(forced, now, CFG.slots) : slotAt(now, CFG.slots);
  if (jdm) {
    const b = slotFor('matin', now, CFG.slots);
    const hhmm = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Toronto', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(now));
    // target = l'heure réelle : la grille radio ne reprend pas les émissions déjà passées.
    slot = { ...b, label: 'Jour de match', emoji: '🏟️', key: `${b.day}:jourdematch`, target: hhmm, from: '00:00', to: '23:59' };
  }
  if (!slot) { console.log(`Hors des fenêtres d'envoi (${tz(now)}) : rien à faire.`); return; }
  const plannedNets = uneNets(slot, (CFG.networks || []).filter(n => NETS.includes(n) && (n !== 'tumblr' || tumblrEnabled()) && (n !== 'threads' || threadsEnabled())), CFG);
  const nets = dry ? plannedNets : activePublicationNetworks(plannedNets);
  if (!tumblrEnabled() && (CFG.networks || []).includes('tumblr')) console.log(PAUSED_MSG);
  let entry = state[slot.key];
  if (!dry && slotDone(entry, nets)) { console.log(`${slot.key} : déjà traité.`); return; }
  let sel, texts, images, reason, netImages = {};
  if (entry?.texts && !dry) {
    reason = 'reprise du créneau figé (réessai des réseaux en échec).'; sel = { doubts: [] };
  } else {
    // Toute la fenêtre d'abord : la traduction peut écarter des titres, les sièges se comptent ensuite.
    // Édition « Jour de match » : aucun article (pas de sélection ni de traduction), le sport est le contenu.
    sel = jdm ? { items: [], ids: [], doubts: [], skip: true, why: 'édition Jour de match' } : selectUne(rd(arg('news', 'news.json')), slot, { now, state, max: Infinity, maxNewsAgeH: CFG.maxNewsAgeH ?? 6 });
    // Français seulement : titres et résumés anglais traduits par translate.js ; en cas d'échec, l'article est exclu.
    if (sel.items.some(x => x.lang === 'en')) {
      const { createTranslator } = await import('./une-render.mjs');
      let tr = null;
      try { tr = await createTranslator(); } catch (e) { console.log(`::warning::traduction indisponible (${String(e.message).slice(0, 120)}) : articles anglais exclus.`); }
      const fr = await frenchOnly(sel.items, tr ? tr.translate : async () => '');
      if (tr) await tr.close();
      for (const x of fr.excluded) console.log(`Exclu (anglais non traduit) : ${x.title}`);
      sel.translated = fr.kept.filter(x => x.translated).map(x => ({ from: x.originalTitle, to: x.title }));
      sel.items = fr.kept;
    }
    sel.items = seatBySource(sel.items, CFG.maxItems || 4); sel.ids = sel.items.map(x => x.id); sel.lead = sel.items[0] || null;
    if (!sel.items.length && !sel.skip) { sel.skip = true; sel.why = 'aucun article publiable en français : publication sautée'; }
    console.log(`Sélection ${slot.key} : ${sel.items.length} article(s)${sel.doubts.length ? ' ; doutes : ' + sel.doubts.join(' ; ') : ''}`);
    // Sport étudiant : résultats récents du site (sports-masthead.json) pour l'image et les textes longs ; rien si aucune donnée récente.
    // Règle « rien de passé » (29 nov. 2026) : matchs et émissions choisis pour l'heure RÉELLE de publication (maintenant pour
    // les réseaux qui publient tout de suite ; les réseaux programmés plus tard ont leur propre variante, plus bas).
    const baseAt = pubMinutes(slot.day, '', now);
    const sportsAt = (at) => pickSports(rd(arg('sports', 'sports-masthead.json')), slot.day, { max: 16, days: 2, afterToday: slot.id === 'soir', notBeforeMin: at + MIN_LEAD_MIN });
    const radioAt = (at) => { const sch = rd(arg('radio', 'radio-schedules.json')); const r = pickRadio(sch, slot, { max: 8, at }); return [...r, ...moreRadio(sch, slot, r, { at })]; };
    let sports = { results: [], next: [] };
    try { sports = sportsAt(baseAt); } catch (e) { console.log(`::warning::résultats sportifs illisibles (${String(e.message).slice(0, 120)}) : image sans bloc sport.`); }
    console.log(`Sport étudiant : ${sports.results.length} résultat(s), ${sports.next.length} prochain(s) match(s)`);
    // Radio étudiante : une émission par station d'abord (diversité), puis la suite de la grille du jour : le gabarit en ajoute tant qu'il y a de la place.
    let radio = [];
    try { radio = radioAt(baseAt); } catch (e) { console.log(`::warning::grilles radio illisibles (${String(e.message).slice(0, 120)}) : image sans bloc radio.`); }
    console.log(`Radio étudiante (${slot.id}) : ${radio.length} émission(s)${radio.some(x => x.fallback) ? `, dont ${radio.filter(x => x.fallback).length} en repli (fenêtre trop peu fournie)` : ""}`);
    // Aucun article, mais du sport ou de la radio : une de remplacement (affiche de match ou logos des radios), sauf si
    // formats.une.quiet vaut false. Jamais sur un doute de données.
    let quiet = false;
    if (jdm) {
      // Matchs à venir seulement, ceux du jour d'abord (universitaire avant collégial), puis les jours suivants.
      const today = (sports.next || []).filter(r => r.date === slot.day).sort((a, b) => (b.uni - a.uni) || String(a.time).localeCompare(String(b.time)));
      sports = { results: [], next: [...today, ...(sports.next || []).filter(r => r.date !== slot.day)] };
      const q = quietLead(slot, { sports, radio, prefer: 'match' });
      if (!q) { console.log(`${slot.key} : aucun match étudiant aujourd’hui, édition Jour de match sautée.`); return; }
      quiet = true; sel = { ...sel, skip: false, items: [q], ids: [], lead: q, doubts: [] };
      console.log(`${slot.key} : édition Jour de match (${q.art?.a?.name} – ${q.art?.b?.name}).`);
    } else if (sel.skip && !sel.items.length && !sel.doubts.length && CFG.quiet !== false) {
      const q = quietLead(slot, { sports, radio });
      if (q) { quiet = true; sel = { ...sel, skip: false, items: [q], ids: [], lead: q }; console.log(`${slot.key} : aucun article (${sel.why}) → une sans article : « ${q.title} ».`); }
    }
    if (sel.skip) { reason = sel.why; fs.writeFileSync(path.join(out, `apercu-${slot.id}.md`), previewMarkdown(slot, sel, null, null, { dry, reason })); console.log(reason); if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${slot.label} : ${reason}\n`); return; }
    const model = { slot, items: sel.items, sports, radio, quiet };
    texts = buildUneAll(model, { ...(POLICY.hashtags?.maxByNetwork || {}), ...moduleHashtags() });
    const { renderImages } = await import('./une-render.mjs');
    const igCfg = CFG.prepared?.instagram || {};
    const formats = formatsFor(nets, dry, { story: storyEnabled(CFG) });
    // Story 9:16 de La une même quand le fil Facebook est éteint pour ce créneau (le soir, la revue de 20 h remplace la une
    // dans le fil, « la story reste » : plan du 26 nov. 2026). Avant l'audit du 28 nov., aucune story du soir n'était rendue.
    if (storyEnabled(CFG) && storyNets(CFG).length && !formats.includes('story')) formats.push('story');
    if ((dry || igCfg.enabled === true) && !formats.includes('grille')) formats.push('grille');
    images = await renderImages(model, { outDir: out, prefix: `une-${slot.id}`, formats, optionalFormats: ['grille'] });
    if (!dry && !storyEnabled(CFG)) delete images.story; // jamais hébergée ni envoyée tant que formats.une.story.publish n’est pas true
    // Réseaux programmés plus tard dans Buffer (LinkedIn 8 h 30, Facebook 9 h, Threads 11 h 30) : sport et radio recalculés pour
    // LEUR heure de publication ; texte et image propres au réseau seulement si la liste change (règle « rien de passé »).
    if (!jdm && !quiet) {
      const variants = laterVariants(slot, nets, now, (at) => {
        let sp = sports, ra = radio;
        try { sp = sportsAt(at); } catch {} try { ra = radioAt(at); } catch {}
        return { sports: sp, radio: ra };
      }, { sports, radio });
      for (const v of variants) {
        const mv = { ...model, sports: v.sports, radio: v.radio };
        const tv = buildUneAll(mv, { ...(POLICY.hashtags?.maxByNetwork || {}), ...moduleHashtags() });
        const fmts = [...new Set(v.nets.map((n) => IMAGE_FOR[n]).filter(Boolean))];
        const iv = !fmts.length ? {} : await renderImages(mv, { outDir: out, prefix: `une-${slot.id}-${v.hhmm.replace(':', 'h')}`, formats: fmts });
        for (const n of v.nets) {
          texts[n] = tv[n];
          const f = IMAGE_FOR[n];
          if (iv[f]) { images[`${f}-${n}`] = iv[f]; netImages[n] = `${f}-${n}`; }
        }
        console.log(`Variante ${v.hhmm} (${v.nets.join(', ')}) : ${v.sports.next.length} match(s) à venir, ${v.radio.length} émission(s).`);
      }
    }
    const bad = Object.entries(texts).filter(([n, v]) => nets.includes(n) && v.problems.length);
    if (dry) reason = 'essai (DRY_RUN) : aucun envoi.';
    else if (!CFG.publish) reason = 'publication désactivée dans data/social/policy.json (formats.une.publish = false).';
    else if (sel.doubts.length) reason = `DOUTE sur les données, rien n'est publié : ${sel.doubts.join(' ; ')}.`;
    else if (bad.length) reason = `contrôle de texte échoué (${bad.map(([n, v]) => n + ' : ' + v.problems.join(', ')).join(' | ')}), rien n'est publié.`;
    else reason = 'publication réelle autorisée.';
    const md = previewMarkdown(slot, sel, texts, images, { dry, reason });
    fs.writeFileSync(path.join(out, `apercu-${slot.id}.md`), md);
    for (const [n, v] of Object.entries(texts)) fs.writeFileSync(path.join(out, `texte-${slot.id}-${n}.txt`), (v.text || '') + '\n');
    let poster = await posterAlt(model, images);
    fs.writeFileSync(path.join(out, `une-${slot.id}.json`), JSON.stringify({ at: new Date(now).toISOString(), reason, slot, ids: sel.ids, translated: sel.translated || [], alt: poster, texts, images }, null, 1));
    if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, md + '\n');
    console.log(`\n=== ${slot.label} : ${reason}`);
    for (const [n, v] of Object.entries(texts)) console.log(`\n[${n}] ${v.len}/${v.limit}${v.problems.length ? ' PROBLÈMES : ' + v.problems.join(', ') : ''}\n${v.text}`);
    if (dry) {
      const igReport = await instagramPass({ now, slot, text: texts.instagram?.text || '', problems: texts.instagram?.problems || [], images, dry: true, alt: poster });
      if (igReport) {
        fs.writeFileSync(path.join(out, `instagram-${slot.id}.md`), igReport);
        if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, igReport + '\n');
      }
    }
    if (reason !== 'publication réelle autorisée.') return;
    // Figer le créneau AVANT tout envoi : les réessais reprennent exactement les mêmes textes et images.
    let urls;
    try { urls = await hostImages(images, slot.key); }
    catch (e) {
      console.log(`::warning::hébergement des images impossible (${String(e.message).slice(0, 200)}) : repli sur la photo de la une.`);
      const lead = sel.items[0]?.siteImage || 'https://le-radar.ca/assets/og-cover.png'; urls = { portrait: lead };
      poster = altText(model);
    }
    entry = state[slot.key] = { key: slot.key, at: new Date().toISOString(), ids: sel.ids, texts: Object.fromEntries(Object.entries(texts).map(([n, v]) => [n, v.text])),
      tumblrTags: texts.tumblr.tags, alt: poster, images: urls, ...(Object.keys(netImages).length ? { netImages } : {}), nets: {} };
    fs.writeFileSync(STATE, JSON.stringify(pruneState(state, now), null, 1) + '\n');
  }
  if (!entry?.texts) return;
  entry.key ||= slot.key; entry.nets ||= {};
  const env = { ...process.env, pages: rd('data/social/buffer-pages.json') };
  let published = 0;
  for (const n of nets) {
    const d = entry.nets[n];
    if (d?.at && !d.failed) { console.log(`${n} : déjà publié pour ${slot.key}.`); continue; }
    if ((d?.attempts || 0) >= 3) { console.log(`::warning::${n} : 3 échecs pour ${slot.key}, abandon.`); continue; }
    try {
      // Bluesky, Mastodon et Tumblr publient tout de suite ; les réseaux Buffer suivent leur heure propre (programmée).
      const when = ['x', 'facebook', 'linkedin', 'threads'].includes(n) ? bufferWhen(slot.day, uneNetTime(slot, n, CFG), Date.now()) : { now: true };
      const r = await publishOne(n, entry, env, when);
      entry.nets[n] = { at: new Date().toISOString(), ...r, ...(when.dueAt ? { dueAt: when.dueAt } : {}) }; published++;
      console.log(`→ ${n} : ${r.dedup ? 'déjà présent dans le compte, noté' : r.url || r.id}${when.dueAt ? ` (programmée pour ${new Date(when.dueAt).toLocaleString('fr-CA', { timeZone: 'America/Toronto' })})` : ''}`);
    } catch (e) {
      if (e instanceof AuthError) console.log(`::warning::${n} : authentification refusée.`);
      entry.nets[n] = { failed: true, attempts: (d?.attempts || 0) + 1, error: String(e.message).slice(0, 200), lastTry: new Date().toISOString() };
      console.log(`::warning::${n} : échec (${String(e.message).slice(0, 200)}), réessai au prochain passage (3 au plus).`);
    }
    fs.writeFileSync(STATE, JSON.stringify(state, null, 1) + '\n');
  }
  if (!isPublicationPaused('instagram') && entry.texts?.instagram) await instagramPass({ now, slot, text: entry.texts.instagram, problems: [], images: entry.images || {}, dry: false, alt: entry.alt || '' });
  // Stories 9:16 (formats.une.story.publish) : Facebook (page) et Instagram (canal dédié), une fois par créneau, 3 essais au plus.
  if (storyEnabled(CFG) && entry.images?.story) {
    for (const n of activePublicationNetworks(storyNets(CFG))) {
      const k = `${n}-story`, d = entry.nets[k];
      if (d?.at && !d.failed) { console.log(`${k} : déjà publiée pour ${slot.key}.`); continue; }
      if ((d?.attempts || 0) >= 3) { console.log(`::warning::${k} : 3 échecs pour ${slot.key}, abandon.`); continue; }
      try {
        const r = await publishStory(n, entry, env);
        if (!r) { console.log(`${k} : canal non configuré, sautée.`); continue; }
        entry.nets[k] = { at: new Date().toISOString(), ...r }; console.log(`→ ${k} : ${r.id}`);
      } catch (e) {
        entry.nets[k] = { failed: true, attempts: (d?.attempts || 0) + 1, error: String(e.message).slice(0, 200), lastTry: new Date().toISOString() };
        console.log(`::warning::${k} : échec (${String(e.message).slice(0, 200)}), réessai au prochain passage (3 au plus).`);
      }
      fs.writeFileSync(STATE, JSON.stringify(state, null, 1) + '\n');
    }
  }
  console.log(`\nRÉEL terminé : ${published} publication(s) pour ${slot.key}.`);
}
if (process.argv[1] && path.resolve(process.argv[1]) === new URL(import.meta.url).pathname) await main();
