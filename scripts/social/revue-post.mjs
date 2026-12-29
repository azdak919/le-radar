#!/usr/bin/env node
// « La revue » sur les réseaux : publication distincte de La une (décision de Charles, 26 nov. 2026).
//  - Contenu : le carrousel de la revue du créneau (scripts/revue/revue-pdfs.mjs) — PDF « document » sur LinkedIn, pages 4:5 (3:4 sur Instagram)
//    en plusieurs photos sur Facebook, carrousel à glisser sur Instagram. Les 8 meilleurs articles (note sociale), sport et
//    radio par popularité, voile toujours montrée (scripts/revue/revue-social-pick.mjs).
//  - Heures (Montréal), une par réseau (formats.revue.slots.<créneau>.networks) : matin Facebook 11 h, Instagram 12 h,
//    LinkedIn 12 h 15 en semaine ; soir Facebook 20 h 45, Instagram 21 h 15. Au cœur des fenêtres d'engagement du dépôt
//    (scripts/social/networks/*.mjs) et à l'écart minimal de La une sur chaque réseau (Facebook 3 h, LinkedIn 4 h).
//  - Heure exacte malgré les retards de GitHub : le script passe tôt (dès que la revue est en ligne) et confie chaque
//    publication à Buffer, programmée à l'heure du réseau ; un passage tardif (heure dépassée, fenêtre encore ouverte)
//    publie tout de suite.
//  - Minimum (mêmes principes que La une) : publiée s'il y a une revue du créneau — articles, ou sport et radio sans nouvel
//    article ; rien si la revue est sautée (rien de nouveau) ou refusée par son garde-fou (doute sur les données) ;
//    rien tant que le carrousel n'est pas en ligne (jamais d'image de remplacement).
//  - État idempotent : data/social/revue-state.json (clé = identifiant de la revue, puis réseau ; 3 essais au plus).
//    Instagram : état et arrêt au premier avertissement Buffer partagés avec La une (data/social/instagram-state.json).
//  - DRY_RUN (défaut hors cron) : textes et décisions seulement, rien n'est publié, l'état n'est pas modifié.
// Usage : node scripts/social/revue-post.mjs [--gate] [--slot auto|matin|soir] [--now ISO]
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { POLICY, torontoDay, activePublicationNetworks } from './policy.mjs';
import { torontoMinutes, instagramHashtags, igCreditLine, fmLabel, montrealInstant, pubMinutes, announceable } from './une-lib.mjs';
import { institutionTag } from './hashtags.mjs';
import { linkedinCarousel, revueCarousel, tiktokCarousel, revueVideo, carouselFor } from './revue-carousel.mjs';
import { socialModel, upcomingOnly } from '../revue/revue-social-pick.mjs';
import { NETWORKS } from './networks/index.mjs';
import { instagramSlotAllowed } from './instagram.mjs';
import { torontoWeekday } from './policy.mjs';

const require = createRequire(import.meta.url);
const { coverQuietLine } = require('../revue/revue-linkedin.js');
const { revueWantsVideo } = require('../revue/revue-video.js');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const STATE = path.join(ROOT, 'data/social/revue-state.json');
const IG_STATE = path.join(ROOT, 'data/social/instagram-state.json');
const rd = (f, d) => { try { return JSON.parse(fs.readFileSync(path.isAbsolute(f) ? f : path.join(ROOT, f), 'utf8')); } catch { return d; } };

export const DEFAULTS = {
  publish: false,
  slots: {
    matin: { id: 'matin', from: '07:00', to: '13:30', networks: { facebook: '11:00', instagram: '12:00', linkedin: '12:15' }, weekdaysOnly: ['linkedin'] },
    soir: { id: 'soir', from: '19:00', to: '22:30', networks: { facebook: '20:45', instagram: '21:15' } },
  },
  instagram: { from: '' },
};
export const CFG = { ...DEFAULTS, ...(POLICY.formats?.revue || {}) };
export const NETS = ['linkedin', 'facebook', 'instagram', 'x', 'threads', 'bluesky', 'mastodon', 'tiktok'];
/** Programmés dans Buffer à leur heure ; Bluesky et Mastodon (API directes) partent au premier passage après leur heure. */
export const BUFFER_NETS = new Set(['linkedin', 'facebook', 'instagram', 'x', 'threads', 'tiktok']);
/** Vidéo muette 1:1. Instagram, TikTok, LinkedIn et Facebook gardent leurs carrousels. */
export const VIDEO_NETS = new Set(['x', 'bluesky', 'mastodon']);
/**
 * Vidéo seulement pour X, Bluesky et Mastodon, et seulement si la revue compte
 * au moins 2 articles. En dessous, ces réseaux reçoivent les images fixes.
 * X exige une URL publique ; Bluesky et Mastodon acceptent le fichier local.
 */
export function videoForNet(net, { model, video } = {}) {
  if (!VIDEO_NETS.has(net) || !revueWantsVideo(model) || !video) return null;
  if (net === 'x') return video.url ? video : null;
  return video.file || video.url ? video : null;
}
/** Images par réseau : X, Bluesky et Mastodon 4 au plus (repli si la vidéo manque) ; les autres, tout le carrousel. */
const MAX_IMAGES = { x: 4, bluesky: 4, mastodon: 4 };

/**
 * X via Buffer exige une URL publique. Si le MP4 est déjà dans le dépôt mais pas encore servi
 * par le site, on attend le prochain passage tant que l'heure du réseau n'est pas passée.
 */
export function xVideoDecision({ video, dueAt, now = Date.now() } = {}) {
  if (video?.url) return 'video';
  if (video?.file && dueAt && Date.parse(dueAt) - now > 2 * 60e3) return 'wait';
  return 'images';
}

/** Vidéo d'abord. Toute erreur (fichier, téléversement, refus du réseau) republie les images, sans bloquer la revue. */
export async function withVideoFallback(video, sendVideo, sendImages, log = console.log) {
  if (!video) return sendImages();
  try { return await sendVideo(); }
  catch (err) {
    log(`vidéo non envoyée (${String(err?.message || err).slice(0, 180)}), repli vers les images`);
    return sendImages();
  }
}

async function loadVideo(video) {
  if (video?.file) return fs.readFileSync(video.file);
  if (!video?.url) throw new Error('vidéo absente');
  const r = await fetch(video.url, { signal: AbortSignal.timeout(60000) });
  if (!r.ok) throw new Error(`vidéo introuvable (${r.status})`);
  return Buffer.from(await r.arrayBuffer());
}
/** TikTok : préparé, éteint tant que le compte n'est pas connecté dans Buffer (formats.revue.tiktok.enabled). */
export const tiktokEnabled = (cfg = CFG) => cfg.tiktok?.enabled === true;
const MAX_ATTEMPTS = 3;
const hm = (s) => { const [h, m] = String(s).split(':').map(Number); return h * 60 + m; };

/** Créneau dont la fenêtre contient `now` (heure de Montréal), sinon null. */
export function slotAt(now = Date.now(), slots = CFG.slots) {
  const m = torontoMinutes(now), day = torontoDay(now);
  for (const s of Object.values(slots)) if (s?.from && m >= hm(s.from) && m < hm(s.to)) return { ...s, day, id: s.id, revueId: `${day}-${s.id}` };
  return null;
}
export function slotFor(id, now = Date.now(), slots = CFG.slots) {
  const s = slots[id]; if (!s) throw new Error(`créneau inconnu : ${id}`);
  const day = torontoDay(now); return { ...s, day, revueId: `${day}-${id}` };
}
const weekday = (ymd) => new Date(`${ymd}T12:00:00Z`).getUTCDay();
/**
 * Réseaux du créneau, dans l'ordre de leur heure ; Instagram seulement à partir de `instagram.from` (jour civil de Montréal) ;
 * `weekdaysOnly` : pas le samedi ni le dimanche (LinkedIn : une Page n'a presque aucune portée la fin de semaine).
 */
export function netsFor(slot, { cfg = CFG } = {}) {
  const we = [0, 6].includes(weekday(slot.day));
  return Object.entries(slot.networks || {})
    .filter(([n]) => NETS.includes(n) && (n !== 'instagram' || !cfg.instagram?.from || slot.day >= cfg.instagram.from) && (n !== 'tiktok' || tiktokEnabled(cfg)) && !(we && (slot.weekdaysOnly || []).includes(n)))
    .sort((a, b) => hm(a[1]) - hm(b[1]))
    .map(([n]) => n);
}
/** Instant visé pour un réseau (heure de Montréal du jour du créneau, heure normale ou avancée). */
export const dueFor = (slot, net) => montrealInstant(slot.day, slot.networks[net]);
/** Programmer dans Buffer (heure encore à venir) ou publier tout de suite (passage tardif). */
export const whenFor = (slot, net, now = Date.now()) => { const due = dueFor(slot, net); return due - now > 2 * 60e3 ? { dueAt: new Date(due).toISOString() } : { now: true }; };
export const netDone = (e) => !!(e && ((e.at && !e.failed) || (e.attempts || 0) >= MAX_ATTEMPTS));
export const slotDone = (entry, nets) => !!entry && (entry.skipped || nets.every((n) => netDone(entry.nets?.[n])));

/**
 * Revue du créneau publiée ? Revue absente (sautée : rien de nouveau) ou refusée (doute) : rien, comme La une.
 * Retourne { ok, why, model }.
 */
export function revueFor(slot, { index = rd('data/revue/index.json', []), load = (id) => rd(`data/revue/reviews/${id}.json`, null) } = {}) {
  if (!index.some((r) => r?.id === slot.revueId)) return { ok: false, why: `${slot.revueId} : aucune revue publiée pour ce créneau (sautée ou pas encore sortie)` };
  const model = load(slot.revueId);
  if (!model) return { ok: false, why: `${slot.revueId} : données de la revue introuvables` };
  const any = (model.items || []).length || (model.sports?.results || []).length || (model.sports?.next || []).length || (model.radio || []).length;
  if (!any) return { ok: false, why: `${slot.revueId} : revue vide (ni article, ni sport, ni radio)` };
  return { ok: true, why: 'revue publiée', model };
}

// ── Textes ─────────────────────────────────────────────────────────────────────
const len = (s) => [...String(s)].length;
const frDate = (day) => new Intl.DateTimeFormat('fr-CA', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(`${day}T12:00:00Z`));
const who = (t) => `${t.name}${t.inst ? ` (${t.inst})` : ''}`;
function sportText(g) {
  const t = g.teams || [];
  const vs = t.length === 2 ? (t[0].score != null && t[1].score != null ? `${who(t[0])} ${t[0].score}-${t[1].score} ${who(t[1])}` : `${who(t[0])} vs ${who(t[1])}`) : (g.text || g.event || '');
  return `${g.emoji || '🏟️'} ${g.sport} · ${vs}${g.when ? `, ${g.when}` : ''}`;
}
/**
 * Texte d'un réseau. `link` : lien cliquable (LinkedIn, Facebook) ; Instagram : aucun lien, « lien en bio », crédit 📸,
 * 3 à 5 mots-clics. Les lignes d'articles sont retirées par la fin si le texte dépasse la limite du réseau.
 */
/**
 * Forme du texte selon l'affichage de chaque réseau (27 nov. 2026 : la légende TikTok, longue liste aplatie en un bloc,
 * était illisible) :
 *  - accroche (TikTok) : 3 phrases qui se lisent même sans retours à la ligne, puis les mots-clics ;
 *  - moyenne (Instagram, Threads, Mastodon) : les 3 meilleurs titres, « et N autres dans le carrousel » ;
 *  - longue (Facebook, LinkedIn) : 5 titres, le match et l'émission du moment, le lien ;
 *  - courte (X, Bluesky) : titre de l'édition, un titre, le lien.
 */
export const STYLE = { tiktok: 'accroche', instagram: 'moyenne', threads: 'moyenne', mastodon: 'moyenne', facebook: 'longue', linkedin: 'longue', x: 'courte', bluesky: 'courte' };
const frShort = (day) => new Intl.DateTimeFormat('fr-CA', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(`${day}T12:00:00Z`));

export function revueText(net, model, { limit = 2000, hashtags = 1, at } = {}) {
  // `at` : minute RÉELLE de publication sur ce réseau (Montréal) ; le match et l'émission annoncés commencent au moins une heure après.
  const sm0 = model.items && model.totalItems != null ? model : socialModel(model);
  const sm = Number.isFinite(at) ? upcomingOnly(sm0, at) : sm0;
  const ed = model.edition || {};
  const style = STYLE[net] || 'longue';
  const items = sm.items || [], total = sm.totalItems ?? items.length;
  const emoji = ed.emoji ? ed.emoji + ' ' : '';
  const head = `${emoji}${ed.label || 'La revue'} · ${frDate(ed.day)}`;
  const nArt = `${items.length} article${items.length > 1 ? 's' : ''} des médias étudiants du Québec`;
  const quiet = coverQuietLine(sm);
  const lc = (s) => s.replace(/^\p{L}/u, (c) => c.toLocaleLowerCase('fr-CA'));
  const intro = items.length
    ? (total > items.length ? `${nArt}, choisis parmi les ${total} de la revue. Faites défiler ➡️` : `${nArt}. Faites défiler ➡️`)
    : `Pas de nouvel article des médias étudiants depuis la dernière revue : ${lc(quiet)} ➡️`;
  const line = (it) => `• ${it.title}${it.source ? ` — ${it.source}` : ''}`;
  const sport = [...(sm.sports?.results || []).slice(0, 1), ...(sm.sports?.next || [])][0];
  const show = (sm.radio || [])[0];
  const extra = [sport ? sportText(sport) : '', show ? `📻 À l’écoute : ${fmLabel(show.station)} · ${show.shows[0].title}${show.shows[0].when ? ` · ${show.shows[0].when}` : ''}` : ''].filter(Boolean);
  // Instagram et TikTok : aucun lien cliquable dans la légende → « lien en bio », crédit 📸, 3 à 5 mots-clics.
  const ig = net === 'instagram' || net === 'tiktok';
  const url = model.url || `https://le-radar.ca/${model.path}`;
  const cta = ig ? '📖 La revue complète, à lire ou à imprimer : lien en bio.' : `📖 La revue complète, à lire ou à imprimer : ${url}`;
  const coverCredit = String(sm.image?.credit || items[0]?.credit || '').replace(/^Photo\s*:\s*/i, '').trim();
  const credit = ig && coverCredit ? `📸 Couverture : ${coverCredit}` : '';
  const tags = ig
    ? instagramHashtags(items.map((it) => ({ ...it, tag: institutionTag({ source: it.source, title: it.title, desc: it.excerpt || '' }) })), hashtags)
    : hashtags > 0 ? ['#MédiasÉtudiants'] : [];
  const more = (shown) => (items.length > shown ? `… et ${items.length - shown} autre${items.length - shown > 1 ? 's' : ''} dans le carrousel.` : '');
  const build = (n, withExtra = true) => {
    if (style === 'accroche') {
      const lead = items[0] ? `À la une : ${items[0].title} (${items[0].source}).` : (sport ? `${sportText(sport)}.` : '');
      return [`${emoji}${ed.label || 'La revue'} du ${frShort(ed.day)} : ${items.length ? `${nArt} à faire défiler ➡️` : `${lc(quiet)} à faire défiler ➡️`}`, lead, 'La revue complète : lien en bio.', tags.join(' ')].filter(Boolean).join('\n');
    }
    if (style === 'courte') {
      return [head, `${items.length ? `${nArt} à faire défiler 👇` : `${quiet} 👇`}${n ? '\n' + items.slice(0, n).map(line).join('\n') : ''}`, url, tags.join(' ')].filter(Boolean).join('\n\n');
    }
    const list = items.slice(0, n).map(line).concat(more(n) ? [more(n)] : []).join('\n');
    return [head, intro + (list ? '\n' + list : ''), style === 'longue' && withExtra ? extra.join('\n') : '', cta, credit, tags.join(' ')].filter(Boolean).join('\n\n');
  };
  let n = Math.min(items.length, style === 'longue' ? 5 : style === 'courte' ? 1 : 3), text = build(n);
  while (len(text) > limit && n > 0) text = build(--n);
  if (len(text) > limit) text = build(0, false);
  const problems = [];
  if (len(text) > limit) problems.push(`trop long (${len(text)}/${limit})`);
  if (/(^|\s)@\w/.test(text)) problems.push('mention @');
  if (ig && /https?:\/\//.test(text)) problems.push('lien cliquable sur Instagram ou TikTok');
  if (ig && (text.match(/#[\p{L}\p{N}_]+/gu) || []).length > 5) problems.push('plus de 5 mots-clics');
  return { text, len: len(text), limit, problems };
}

/** Textes des réseaux du créneau, avec les limites et mots-clics de leurs modules. */
export function revueTexts(nets, model, { slot = null, now = Date.now() } = {}) {
  const sm = socialModel(model);
  // Heure réelle de publication par réseau : l'heure programmée (formats.revue.slots) ou maintenant si elle est passée.
  const atFor = (n) => (slot?.networks?.[n] && slot?.day ? pubMinutes(slot.day, slot.networks[n], now) : undefined);
  const max = POLICY.hashtags?.maxByNetwork || {};
  const conf = {
    instagram: { limit: 2200, hashtags: max.instagram || 5 },
    tiktok: { limit: 2000, hashtags: 5 },
    bluesky: { limit: 290, hashtags: Math.min(1, max.bluesky ?? 1) }, // 300 graphèmes, marge pour les émojis
    mastodon: { limit: 500, hashtags: Math.min(2, max.mastodon ?? 2) },
  };
  for (const n of ['linkedin', 'facebook', 'x', 'threads']) conf[n] = { limit: NETWORKS[n]?.limit || 1500, hashtags: Math.min(1, NETWORKS[n]?.hashtags ?? 1) };
  return Object.fromEntries(nets.map((n) => [n, revueText(n, { ...model, ...sm, items: sm.items, totalItems: sm.totalItems }, { ...conf[n], at: atFor(n) })]));
}

// ── Exécution ──────────────────────────────────────────────────────────────────
async function sendOne(net, { text, doc, images, model, env, igState, slot, when, video }) {
  const { createXBuffer } = await import('./channels/x-buffer.mjs');
  const { postMetadata } = await import('./buffer-pages.mjs');
  const pages = rd('data/social/buffer-pages.json', {});
  if (net === 'linkedin') {
    const ch = createXBuffer({ key: env.BUFFER_API_KEY, service: pages.linkedin.service, channelName: pages.linkedin.name, fallbackId: env.BUFFER_LINKEDIN_CHANNEL_ID || null });
    const post = await ch.add({ text, ...when, document: doc, metadata: postMetadata('linkedin') });
    return { id: post.id, status: post.status || '' };
  }
  if (net === 'facebook') {
    const ch = createXBuffer({ key: env.BUFFER_API_KEY, service: pages.facebook.service, channelName: pages.facebook.name, fallbackId: env.BUFFER_FACEBOOK_CHANNEL_ID || null });
    const post = await ch.add({ text, ...when, images, metadata: postMetadata('facebook') });
    return { id: post.id, status: post.status || '' };
  }
  const imgs = Array.isArray(images) ? images.slice(0, MAX_IMAGES[net] || images.length) : [];
  if (net === 'x') {
    const ch = createXBuffer({ key: env.BUFFER_API_KEY, fallbackId: env.BUFFER_CHANNEL_ID || undefined });
    return withVideoFallback(video?.url ? video : null, async () => {
      const post = await ch.add({ text, ...when, video: { url: video.url } });
      return { id: post.id, status: post.status || '', video: true };
    }, async () => {
      if (!imgs.length) throw new Error('images absentes');
      const post = await ch.add({ text, ...when, images: imgs });
      return { id: post.id, status: post.status || '' };
    });
  }
  if (net === 'threads') {
    // Compte Buffer d'Instagram ; un seul sujet, sans mot-clic (module networks/threads.mjs).
    const ch = createXBuffer({ key: env[pages.threads?.secret || 'BUFFER_INSTAGRAM_API_KEY'], service: 'threads', channelName: pages.threads?.name || 'le.radar.ca', fallbackId: env.BUFFER_THREADS_CHANNEL_ID || null });
    const post = await ch.add({ text, ...when, images: imgs, metadata: { threads: { type: 'post', topic: 'Médias étudiants' } } });
    return { id: post.id, status: post.status || '' };
  }
  if (net === 'tiktok') {
    // Carrousel photo TikTok, compte Buffer d'Instagram (3e canal gratuit). À vérifier à la première publication réelle.
    const ch = createXBuffer({ key: env.BUFFER_INSTAGRAM_API_KEY, service: 'tiktok', channelName: CFG.tiktok?.channelName || 'le.radar.ca', fallbackId: env.BUFFER_TIKTOK_CHANNEL_ID || null });
    const post = await ch.add({ text, ...when, images: imgs });
    return { id: post.id, status: post.status || '' };
  }
  if (net === 'bluesky') {
    const { createBluesky } = await import('./channels/bluesky.mjs');
    const { facets } = await import('./bluesky.mjs');
    const bs = createBluesky({ handle: env.BLUESKY_HANDLE || 'le-radar.ca', password: env.BLUESKY_APP_PASSWORD });
    await bs.login();
    const head = text.split('\n')[0];
    if ((await bs.listPosts(30)).some((p) => p.text.startsWith(head))) return { id: 'deja-present', dedup: true };
    const sendImages = async () => {
      if (!imgs.length) throw new Error('images absentes');
      const blobs = [];
      for (const im of imgs) { const b = await bs.uploadImage(im.url); if (!b) throw new Error('image Bluesky refusée'); blobs.push({ image: b, alt: String(im.alt || '').slice(0, 2000), aspectRatio: { width: 1080, height: 1350 } }); }
      const p = await bs.post({ $type: 'app.bsky.feed.post', text, createdAt: new Date().toISOString(), langs: ['fr'], facets: facets(text), embed: { $type: 'app.bsky.embed.images', images: blobs } });
      return { id: p.uri, url: p.url };
    };
    const sendVideo = async () => {
      const blob = await bs.uploadVideo(await loadVideo(video));
      const p = await bs.post({
        $type: 'app.bsky.feed.post', text, createdAt: new Date().toISOString(), langs: ['fr'], facets: facets(text),
        embed: { $type: 'app.bsky.embed.video', video: blob, aspectRatio: { width: 1080, height: 1080 }, alt: String(video.alt || '').slice(0, 1000) },
      });
      return { id: p.uri, url: p.url, video: true };
    };
    return withVideoFallback(video?.file || video?.url ? video : null, sendVideo, sendImages);
  }
  if (net === 'mastodon') {
    const { createMastodon, idemKey, mastodonInstance } = await import('./channels/mastodon.mjs');
    const md = createMastodon({ instance: mastodonInstance(env), token: env.MASTODON_TOKEN, acct: env.MASTODON_ACCT || 'leradar' });
    const head = text.split('\n')[0];
    if ((await md.listStatuses(30)).some((s) => String(s.content || '').includes(head.slice(3, 40)))) return { id: 'deja-present', dedup: true };
    const sendImages = async () => {
      if (!imgs.length) throw new Error('images absentes');
      const ids = [];
      for (const im of imgs) { const id = await md.uploadImage(im.url, im.alt); if (!id) throw new Error('image Mastodon refusée'); ids.push(id); }
      const p = await md.post({ status: text, mediaIds: ids, lang: 'fr', key: idemKey(`revue:${slot.revueId}:mastodon`) });
      return { id: p.id, url: p.url };
    };
    const sendVideo = async () => {
      const id = await md.uploadVideo(await loadVideo(video), video.alt || '');
      if (!id) throw new Error('vidéo Mastodon refusée');
      const p = await md.post({ status: text, mediaIds: [id], lang: 'fr', key: idemKey(`revue:${slot.revueId}:mastodon:video`) });
      return { id: p.id, url: p.url, video: true };
    };
    return withVideoFallback(video?.file || video?.url ? video : null, sendVideo, sendImages);
  }
  // Instagram : arrêt au premier avertissement ou à la première erreur Buffer (état partagé avec La une), sans réessai.
  const { deliverInstagram, openInstagramIssue } = await import('./instagram.mjs');
  if (igState.halted) return { skip: 'Instagram arrêté après un avertissement ou une erreur Buffer. Aucun réessai.' };
  const allowed = instagramRevueAllowed({ slot, igState });
  if (!allowed.ok) return { skip: `Instagram : ${allowed.why}` };
  const ig = carouselFor('instagram', images); // 3:4 1080 × 1440 (29 nov. 2026), sinon les pages 4:5
  const r = await deliverInstagram({ env, text, imageUrl: ig[0].url, images: ig, alt: ig[0].alt, state: igState, now: new Date().toISOString(), dueAt: when.dueAt,
    slotId: slot.id, format: 'revue', dedupKey: `revue:${slot.revueId}`, fileIssue: openInstagramIssue });
  Object.assign(igState, r.state || {});
  if (r.action !== 'sent') throw Object.assign(new Error(r.reason || 'Instagram non publié'), { final: true });
  return { id: r.id, dedup: !!r.dedup };
}

/**
 * Instagram suit la montée du compte (formats.une.prepared.instagram.ramp) : le format « revue » doit figurer dans la
 * phase du jour, et la revue ne prend jamais la place de La une — la une du soir encore à venir garde sa place dans le
 * plafond du jour (la revue du soir est programmée vers 19 h 15, avant la une de 19 h 30).
 */
export function instagramRevueAllowed({ slot, igState = {}, now = montrealInstant(slot.day, slot.networks.instagram || '12:00'), cfg = POLICY.formats?.une?.prepared?.instagram || {} }) {
  const sent = igState.sent || {};
  const posted = Object.values(sent).filter((s) => s && s.day === slot.day && !s.failed && s.id).length;
  const uneSoirPending = slot.id === 'soir' && !sent[`une:${slot.day}:soir`]?.id ? 1 : 0;
  const allowed = instagramSlotAllowed({ now, slotId: slot.id, format: 'revue', cfg, posted: posted + uneSoirPending, dedupKey: `revue:${slot.revueId}`, state: igState });
  // Lundi, dès que les résultats Instagram sont dans la phase (jour 15, 6 déc. 2026) :
  // sauter la revue de 21 h 15, la 3e place du jour est réservée aux résultats (12 h–16 h).
  if (allowed.ok && slot.id === 'soir' && (allowed.phase?.formats || []).includes('weekend_results') && torontoWeekday(montrealInstant(slot.day, '12:00')) === 1) {
    return { ok: false, day: allowed.day, phase: allowed.phase, why: 'lundi : la revue Instagram de 21 h 15 est sautée, la 3e publication du jour est réservée aux résultats de la semaine (12 h–16 h)' };
  }
  return allowed;
}

export function gate({ now = Date.now(), state = rd(STATE, {}), forced = '', dry = false } = {}) {
  if (dry) return { due: true, why: 'essai DRY_RUN : textes seulement' };
  if (forced && forced !== 'auto') return { due: true, why: 'créneau forcé (déclenchement manuel)' };
  if (CFG.publish !== true) return { due: false, why: 'publication désactivée (formats.revue.publish)' };
  const s = slotAt(now);
  if (!s) return { due: false, why: 'hors des fenêtres de La revue' };
  if (slotDone(state[s.revueId], activePublicationNetworks(netsFor(s)))) return { due: false, why: `${s.revueId} déjà traitée` };
  return { due: true, why: `${s.revueId} due` };
}

async function main() {
  const argv = process.argv, arg = (n, d = '') => { const i = argv.indexOf('--' + n); return i > 0 ? argv[i + 1] : d; };
  const now = arg('now') ? Date.parse(arg('now')) : Date.now();
  const dry = process.env.DRY_RUN !== 'false';
  const forced = arg('slot', process.env.REVUE_SLOT || 'auto');
  const state = rd(STATE, {});
  if (argv.includes('--gate')) {
    const g = gate({ now, state, forced, dry });
    console.log(`${g.due ? 'dû' : 'rien à faire'} : ${g.why}`);
    if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `due=${g.due}\n`);
    return;
  }
  const slot = forced && forced !== 'auto' ? slotFor(forced, now) : slotAt(now);
  if (!slot) { console.log('Hors des fenêtres de La revue.'); return; }
  const plannedNets = netsFor(slot);
  const nets = dry ? plannedNets : activePublicationNetworks(plannedNets);
  const entry = state[slot.revueId] ||= { at: new Date(now).toISOString(), nets: {} };
  if (!dry && slotDone(entry, nets)) { console.log(`${slot.revueId} : déjà traitée.`); return; }
  const rv = revueFor(slot);
  if (!rv.ok) { console.log(rv.why); if (!dry) delete state[slot.revueId]; return; }
  const key = `${slot.day}:${slot.id}`;
  const wantsVideo = revueWantsVideo(rv.model);
  const [doc, images, ttImages, video] = await Promise.all([
    linkedinCarousel(key), revueCarousel(key), tiktokCarousel(key),
    wantsVideo ? revueVideo(key, { root: ROOT }) : null,
  ]);
  const texts = revueTexts(nets, rv.model, { slot, now: Date.now() });
  for (const [n, v] of Object.entries(texts)) console.log(`\n[${n}] ${v.len}/${v.limit}${v.problems.length ? ' PROBLÈMES : ' + v.problems.join(', ') : ''}\n${v.text}`);
  const videoNote = !wantsVideo ? 'non prévue (moins de 2 articles)' : video?.url ? 'en ligne' : video?.file ? 'locale, URL pas encore publique' : 'absente';
  console.log(`\nCarrousel : PDF ${doc ? 'en ligne' : 'absent'} ; images ${images ? images.length + ' en ligne' : 'absentes'} ; TikTok ${ttImages ? ttImages.length + ' en ligne' : 'absent'} ; vidéo ${videoNote}.`);
  if (dry) { console.log('Essai (DRY_RUN) : aucun envoi.'); return; }
  if (CFG.publish !== true) { console.log('Publication désactivée (formats.revue.publish = false).'); return; }
  const igState = rd(IG_STATE, {});
  const env = process.env;
  for (const n of nets) {
    const e = entry.nets[n] ||= {};
    if (netDone(e)) continue;
    const t = texts[n];
    if (t.problems.length) { console.log(`::warning::${n} : texte refusé (${t.problems.join(', ')})`); e.attempts = MAX_ATTEMPTS; e.failed = true; e.error = t.problems.join(', '); continue; }
    // Bluesky et Mastodon ne se programment pas : on attend leur heure (passage suivant, toutes les 30 min).
    if (!BUFFER_NETS.has(n) && Date.now() < dueFor(slot, n) - 2 * 60e3) { console.log(`${n} : à ${slot.networks[n]}, publication au premier passage après cette heure.`); continue; }
    const when = BUFFER_NETS.has(n) ? whenFor(slot, n, Date.now()) : { now: true };
    if (n === 'x' && wantsVideo && xVideoDecision({ video, dueAt: when.dueAt, now: Date.now() }) === 'wait') {
      console.log(`${n} : vidéo pas encore en ligne sur le-radar.ca, nouvel essai au prochain passage.`);
      continue;
    }
    const videoFor = videoForNet(n, { model: rv.model, video });
    if (n === 'linkedin' ? !doc : n === 'tiktok' ? !ttImages : (!images && !videoFor)) { console.log(`${n} : carrousel pas encore en ligne, nouvel essai au prochain passage.`); continue; }
    try {
      const r = await sendOne(n, { text: t.text, doc, images: n === 'tiktok' ? (ttImages || images) : images, model: rv.model, env, igState, slot, when, video: videoFor });
      if (r.skip) { console.log(`${n} : ${r.skip}`); e.attempts = MAX_ATTEMPTS; e.failed = true; e.error = r.skip; continue; }
      Object.assign(e, { at: new Date().toISOString(), id: r.id, failed: false, ...(when.dueAt ? { dueAt: when.dueAt } : {}) });
      console.log(`→ ${n} : ${r.id}${when.dueAt ? ` (programmée pour ${new Date(when.dueAt).toLocaleString('fr-CA', { timeZone: 'America/Toronto' })})` : ' (publiée tout de suite)'}`);
    } catch (err) {
      e.attempts = err.final ? MAX_ATTEMPTS : (e.attempts || 0) + 1; e.failed = true; e.error = String(err.message || err).slice(0, 300);
      console.log(`::warning::${n} : ${e.error}`);
    }
  }
  // Garder l'état court : 21 jours.
  const cut = new Date(now - 21 * 864e5).toISOString().slice(0, 10);
  for (const k of Object.keys(state)) if (k.slice(0, 10) < cut) delete state[k];
  fs.writeFileSync(STATE, JSON.stringify(state, null, 1) + '\n');
  if (nets.includes('instagram')) fs.writeFileSync(IG_STATE, JSON.stringify(igState, null, 1) + '\n');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main().catch((e) => { console.error(e); process.exit(1); });
