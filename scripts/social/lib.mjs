// Logique pure des publications sociales du Radar (testée dans tests/social-buffer.mjs).
// Limite par réseau (comptage de la plateforme ; liens X = 23). Les @ viennent d'une liste
// PAR réseau (data/social/x-accounts.json pour X) : ne jamais réutiliser les @ X ailleurs.
export const LIMITS = { x: 280, bluesky: 300, mastodon: 500 };
export const X_LIMIT = LIMITS.x;
export const URL_LEN = 23;       // X compte tout lien comme 23 caractères
export const QUEUE_MAX = 10;     // forfait gratuit Buffer : 10 posts planifiés par canal
/**
 * Places libres d'un canal Buffer gratuit. Les publications en échec (« Not Published ») comptent
 * dans la limite de 10 : 41 échecs Facebook bloquaient toute la file le 25 novembre 2026 alors que
 * le script ne voyait que les 7 programmées.
 */
export const freePlaces = (queuedCount = 0, erroredCount = 0, max = QUEUE_MAX) => Math.max(0, max - queuedCount - erroredCount);
// Places de la file X gardées pour La une, La revue et les formats natifs (27 nov. 2026 : la file remplie
// d'articles un à un, 10/10, a fait refuser la revue du matin). Les articles un à un n'y entrent jamais.
export const X_RESERVE = 2;
export const articlePlaces = (queuedCount = 0, erroredCount = 0, { reserve = X_RESERVE, max = QUEUE_MAX } = {}) =>
  Math.max(0, freePlaces(queuedCount, erroredCount, max) - reserve);
/**
 * Réconcilie l'état local avec la file Buffer réelle : une publication encore à venir (dueAt futur)
 * dont l'id n'est plus en file a été supprimée dans Buffer (ex. files vidées le 25 nov. 2026).
 * On l'oublie : sinon elle compte dans le plafond du jour et son article n'est jamais repris.
 * Ne touche qu'aux entrées futures (> 10 min) : une publication partie n'est plus en file, c'est normal.
 * Retourne les ids d'articles retirés. Modifie `sent` sur place.
 */
export function reconcileSent(sent = {}, queuedPostIds = [], now = Date.now()) {
  const live = new Set(queuedPostIds), gone = [];
  for (const [id, s] of Object.entries(sent)) {
    if (!s?.postId || live.has(s.postId)) continue;
    const due = Date.parse(s.dueAt || '');
    if (Number.isFinite(due) && due > now + 10 * 60e3) { delete sent[id]; gone.push(id); }
  }
  return gone;
}
/**
 * Plafond ramené à 0 (ex. Facebook, LinkedIn, Threads le 27 nov. 2026) : les articles un à un déjà
 * programmés dans Buffer partaient quand même à leur heure. Retourne les publications en file à retirer :
 * seulement celles que CE robot a programmées (postId dans `sent` : jamais la une, la revue ni un post
 * ajouté à la main), encore à venir (> 10 min, pour ne pas courir après un envoi en cours).
 */
export function purgeablePosts(sent = {}, queued = [], now = Date.now()) {
  const mine = new Map(Object.entries(sent).filter(([, s]) => s?.postId).map(([id, s]) => [s.postId, id]));
  return queued.filter(p => mine.has(p.id) && Date.parse(p.dueAt || '') > now + 10 * 60e3).map(p => ({ postId: p.id, articleId: mine.get(p.id), dueAt: p.dueAt }));
}
/** Avertissement quand les échecs prennent des places : à supprimer (ou relancer) dans Buffer. */
export function blockedMessage(net, queuedCount, erroredCount, max = QUEUE_MAX) {
  if (!erroredCount) return '';
  const free = freePlaces(queuedCount, erroredCount, max);
  return `${net} : ${erroredCount} publication(s) en échec occupent des places de la file Buffer (${queuedCount} programmée(s), ${free} place(s) libre(s) sur ${max})${free ? '' : ' — FILE BLOQUÉE'}. Les supprimer ou les relancer dans Buffer.`;
}
export const PER_SOURCE_MAX = 2;
export const MAX_AGE_H = 72;

const ent = s => (s || '').replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d))
  .replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&hellip;/g, '…').replace(/&[lr]squo;/g, '’').replace(/&[lr]dquo;/g, '"').replace(/&amp;/g, '&');
// Filet CDATA : fermé, échappé en entités, imbriqué ou tronqué (scripts/cdata-lib.js).
const dec = s => stripCdata(ent(stripCdata(s || ''))).trim();
const tag = (b, t) => { const m = b.match(new RegExp(`<${t}[^>]*>([\\s\\S]*?)</${t}>`)); return m ? dec(m[1]) : ''; };
const plain = h => stripCdata(ent(ent(stripCdata(h || '').replace(/<[^>]*>/g, ' ')))).replace(/\s+/g, ' ').trim();
export const norm = s => (s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
import X_NETWORK from './networks/x.mjs';
import { createRequire } from 'node:module';
import { tagLine } from './hashtags.mjs';
import privacyGuard from '../privacy-guard.js';
const { articleId } = createRequire(import.meta.url)('../../mobile/app/js/core.js');
export const { stripCdata, hasCdata } = createRequire(import.meta.url)('../cdata-lib.js');
export { articleId };
const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function stripUtm(u) {
  try { const x = new URL(u); for (const k of [...x.searchParams.keys()]) if (/^utm_/i.test(k)) x.searchParams.delete(k); return x.toString().replace(/\?$/, ''); } catch { return u; }
}

/** Crédit de la photo du flux (figcaption de content:encoded) : « Photo: Aidan Raynor » → « Aidan Raynor »,
 * « Illustration : Maud Amoretti » gardé tel quel. Vide si absent. */
export function feedCredit(html = '') {
  const m = String(html).match(/<figcaption[^>]*>([\s\S]*?)<\/figcaption>/i); if (!m) return '';
  let c = dec(m[1].replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
  while (/^photo\s*:\s*/i.test(c)) c = c.replace(/^photo\s*:\s*/i, '');
  c = c.replace(/^illustration\s*:\s*/i, 'Illustration : ');
  // Libellé de rubrique pris pour un crédit (« Photo: Features ») : inutilisable.
  if (/^(features?|news|opinions?|sports?|culture|photos?|illustrations?|crédits?|credits?)$/i.test(c)) return '';
  return c.length >= 2 && c.length <= 120 ? c : '';
}

/** Remplace la ligne 📸 d'un post en file par le crédit actuel du flux, seulement si l'image du post
 * est celle du flux (sinon : banque ou page article, crédit propre à cette image). null = rien à faire. */
export function refreshPhotoLine(text, it, assetUrl = '', limit = X_LIMIT) {
  const lines = String(text || '').split('\n'), i = lines.findIndex(l => l.startsWith('📸'));
  if (!it?.img) return null;
  const k = u => String(u || '').replace(/^https?:\/\//, '').replace(/[?#].*$/, '');
  if (assetUrl && k(assetUrl) !== k(it.img)) return null;
  const want = photoLine(it.credit);
  const ti = lines.length > 1 && /^(#[\p{L}\p{N}_]+\s*)+$/u.test(lines[lines.length - 1].trim()) ? lines.length - 1 : -1; // ligne de hashtags : toujours en dernier
  if (i >= 0) { if (want) lines[i] = want; else lines.splice(i, 1); } else if (want) lines.splice(ti >= 0 ? ti : lines.length, 0, want); else return null;
  // Plafond : raccourcit l'extrait (paragraphe entre deux lignes vides) au mot entier, jamais le lien ni le crédit.
  const e = lines[1] === '' && lines[3] === '' ? 2 : -1;
  while (e > 0 && xlen(lines.join('\n')) > limit && / \S+…?$/.test(lines[e])) lines[e] = lines[e].replace(/[\s,;:.–—-]*\s\S+…?$/, '…');
  const out = lines.join('\n');
  return xlen(out) > limit ? null : out;
}

/** Pages « La revue du matin / du soir » du Radar (scripts/revue/) : jamais publiées par les bots sociaux (ni La une, ni par article). */
export const REVUE_LINK = /^https?:\/\/(www\.)?le-radar\.ca\/revues?(\/|$)/i;
export const isRevueLink = (u) => REVUE_LINK.test(String(u || '').trim());
export function parseFeed(xml) {
  return [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].map(m => {
    const b = m[1]; const desc = tag(b, 'description');
    const enc = (b.match(/<enclosure[^>]*url="([^"]+)"/) || [])[1];
    const img = ent(enc || (desc.match(/<img[^>]*src="([^"]+)"/) || [])[1] || (b.match(/<media:(?:thumbnail|content) url="([^"]+)"/) || [])[1] || '');
    const title = tag(b, 'title'), author = tag(b, 'dc:creator'), source = tag(b, 'source');
    const m2 = title.match(/^.*?\s[–-]\s.*?\s?:\s(.+)$/);
    const link = stripUtm(ent(tag(b, 'link')));
    return {
      id: tag(b, 'guid') || link, title, bare: m2 ? m2[1].trim() : title, link, author, source, img,
      date: new Date(tag(b, 'pubDate')), desc: plain(desc),
      categories: [...b.matchAll(/<category>([\s\S]*?)<\/category>/g)].map(x => dec(x[1])),
      credit: feedCredit(tag(b, 'content:encoded')),
    };
  }).filter(it => !isRevueLink(it.link)).sort((a, b) => b.date - a.date);
}

// Visuels récurrents / externes à écarter de l'image du flux.
export const RECUR = /5-infos|cinq-infos|cinq-nouvelles|nouvelles-de-la-semaine|logo|default|placeholder|favicon|avatar|icon/i;
const EXTERNAL = /(^|\.)(staticflickr\.com|flickr\.com)$/i;
export function markImages(items) {
  const seen = new Map();
  for (const it of items) if (it.img) { const k = it.source + '|' + it.img; seen.set(k, (seen.get(k) || 0) + 1); }
  for (const it of items) {
    it.imgDropped = null; if (!it.img) continue;
    let host = '', path = ''; try { host = new URL(it.img).hostname; path = new URL(it.link).pathname; } catch {}
    if (seen.get(it.source + '|' + it.img) > 1) it.imgDropped = 'récurrent';
    else if (RECUR.test(it.img) || RECUR.test(path)) it.imgDropped = 'récurrent';
    else if (EXTERNAL.test(host)) it.imgDropped = 'flickr';
  }
  const repeated = new Map();
  for (const [k, n] of seen) if (n > 1) {
    const i = k.indexOf('|'), src = k.slice(0, i);
    try { const x = new URL(k.slice(i + 1)); if (!repeated.has(src)) repeated.set(src, new Set()); repeated.get(src).add(x.hostname + x.pathname); } catch {}
  }
  return repeated;
}

// Comptage pondéré de X (twitter-text v3) : lien = 23 ; poids 1 pour U+0000–10FF, 2000–200D,
// 2010–201F, 2032–2037 ; tout le reste (•, …, emoji, etc.) = 2.
const W1 = [[0, 4351], [8192, 8205], [8208, 8223], [8242, 8247]];
export const xlen = s => [...s.replace(/https?:\/\/\S+/g, 'x'.repeat(URL_LEN))].reduce((n, c) => { const k = c.codePointAt(0); return n + (W1.some(([a, b]) => k >= a && k <= b) ? 1 : 2); }, 0);
/** « 📸 Auteur » : auteur·e connu·e de la photo, sinon le nom du média (jamais inventé). */
export const photoLine = credit => String(credit || '').trim() ? `📸 ${String(credit).trim()}` : '';

const STOP = new Set('le la les un une des de du d l a au aux et ou en dans sur pour par avec son sa ses leur leurs ce cet cette ces qui que est sont the an of to in on for and or with its is are at by from mode'.split(' '));
const stems = s => norm(s).split(' ').filter(w => w && !STOP.has(w)).map(w => w.slice(0, 5));
/** Vrai si `text` n'ajoute presque rien au titre (≥ 80 % de ses mots-racines déjà dans le titre) : accroche à omettre. */
export function redundantWithTitle(text, title) {
  const t = new Set(stems(title)), h = stems(text);
  if (!h.length || !t.size) return false;
  return h.filter(w => t.has(w)).length / h.length >= 0.8;
}

export function excerpt(it, { ai = false } = {}) {
  if (ai && typeof it.aiHook === 'string' && it.aiHook.trim() && !redundantWithTitle(it.aiHook, it.bare || it.title)) return it.aiHook.trim(); // accroche IA validée (ai-hook.mjs)
  let d = it.desc; if (!d) return '';
  for (const p of [it.title, it.bare]) if (p && d.startsWith(p)) d = d.slice(p.length).replace(/^[\s:–-]+/, '');
  if (it.author) d = d.replace(new RegExp('^(par|by)?\\s*' + esc(it.author) + '[\\s,:–-]*', 'i'), '');
  d = d.replace(/\s*(The post|Cet article|L’article|L'article) .* (appeared first on|est apparu en premier sur) .*$/i, '').replace(/\s*\[(…|\.\.\.)\]\s*$/, '…').trim();
  d = d.replace(/[^.!?…]*\b(cliquer?|cliquez) ici\b[^.!?…]*[.!?…]?/gi, '')
    .replace(/[^.!?…]*\b(click here|lire la suite|read more|continue reading|en savoir plus)\b[^.!?…]*[.!?…]?/gi, '').replace(/\s+/g, ' ').trim();
  if (!d || norm(d) === norm(it.bare) || norm(it.bare).startsWith(norm(d)) || redundantWithTitle(d, it.bare || it.title)) return ''; // jamais titre + paraphrase vide
  return d;
}

/** Réseaux sociaux seulement : « Média (@média) • Auteur (@auteur) • Titre » ; @ seulement si cle_flux === nom exact.
 *  Jamais de @ en tête (X le traiterait comme une réponse) : toujours le nom, puis le @ entre parenthèses. */
export function mentionHead(it, accounts = []) {
  const src = accounts.find(a => a.type === 'source' && a.cle_flux && a.cle_flux === it.source);
  const au = it.author && accounts.find(a => a.type === 'auteur' && a.cle_flux && a.cle_flux === it.author);
  const media = src ? `${it.source} (${src.handle})` : it.source;
  const author = it.author && it.author !== it.source ? (au ? `${it.author} (${au.handle})` : it.author) : '';
  const title = it.bare || it.title;
  return [media, author, title].filter(Boolean).filter((x, i, a) => a.indexOf(x) === i).join(' • ');
}

/** Ancien en-tête « Média – Auteur : Titre » → « Média • Auteur • Titre ». */
export function bulletHead(line) {
  const m = line.match(/^(.*?)\s[–-]\s(.*?)\s?:\s(.+)$/);
  return m ? [m[1], m[2], m[3]].filter((x, i, a) => x && a.indexOf(x) === i).join(' • ') : line;
}

/** En-tête déjà en file commençant par « @handle • » → « Nom (@handle) • » (nom via la liste, sinon source). */
export function namedHead(line, accounts = [], source = '') {
  const m = line.match(/^(@\w+)(\s.*|$)/);
  if (!m) return line;
  const a = accounts.find(x => x.type === 'source' && x.cle_flux && x.handle.toLowerCase() === m[1].toLowerCase());
  const name = a ? a.cle_flux : source;
  return name ? `${name} (${m[1]})${m[2]}` : line.replace(/^@/, '');
}

/** « Titre : extrait » (fr), « Title: excerpt » (en), simple espace après ? ! … */
const colonEn = t => /[^\s]: /.test(t || '') && !/\s: /.test(t || '');
/** Langue par mots-outils fr/en (titre + extrait) ; égalité → règle du deux-points (« Title: » = en). */
export function detectLang(it) {
  const w = ` ${((it.title || '') + ' ' + (it.desc || '')).toLowerCase().replace(/[^a-zà-ÿœ’']+/g, ' ')} `;
  const n = list => list.reduce((k, x) => k + (w.split(` ${x} `).length - 1), 0);
  const fr = n(['le', 'la', 'les', 'des', 'du', 'de', 'et', 'est', 'une', 'un', 'dans', 'pour', 'que', 'qui', 'au', 'aux', 'sur', 'pas', 'avec', 'en']);
  const en = n(['the', 'and', 'of', 'to', 'is', 'in', 'for', 'that', 'with', 'on', 'are', 'was', 'this', 'from', 'at', 'it', 'their', 'a']);
  return en > fr ? 'en' : fr > en ? 'fr' : colonEn(it.title) ? 'en' : 'fr';
}
export const isEnglish = title => detectLang({ title }) === 'en';
/** Langue d'un article : champ lang / language du fil s'il vaut fr ou en, sinon détection sur le titre et l'extrait. */
export const articleIsEnglish = (it) => { const l = String(it?.lang || it?.language || '').toLowerCase().slice(0, 2); return l === 'en' || l === 'fr' ? l === 'en' : detectLang({ title: it?.bare || it?.title, desc: it?.desc }) === 'en'; };
export function joinHead(head, ex, en = isEnglish(head)) {
  if (!ex) return head;
  if (/[?!…]$/.test(head.trim())) return `${head.trim()} ${ex}`;
  return `${head.trim()}${en ? ':' : ' :'} ${ex}`;
}

export const SITE = 'https://le-radar.ca';
/** Lien partagé partout : fiche statique le-radar.ca/article/<id>/ (même identifiant que l'appli). */
export const siteLink = it => { const id = articleId(it?.link || ''); return id ? `${SITE}/article/${id}/` : (it?.link || ''); };
export const SEP = ' · '; // U+00B7, espacé : séparateur unique du format
export const MEDIA_ICON = '📰'; // précède le média source (même repère sur tous les réseaux, comme 📸 pour le crédit)

/** « 📰 Média (@média) · Auteur (@auteur) » ; @ seulement si cle_flux === nom exact (liste PAR réseau). */
export function mediaLine(it, accounts = []) {
  const src = accounts.find(a => a.type === 'source' && a.cle_flux && a.cle_flux === it.source);
  const au = it.author && accounts.find(a => a.type === 'auteur' && a.cle_flux && a.cle_flux === it.author);
  const media = (it.source || '').trim() ? (src ? `${it.source.trim()} (${src.handle})` : it.source.trim()) : '';
  const name = (it.author || '').trim();
  const author = name && norm(name) !== norm(it.source) ? (au ? `${name} (${au.handle})` : name) : '';
  const line = [media, author].filter(Boolean).join(SEP);
  return line ? `${MEDIA_ICON} ${line}` : '';
}

/** Abréviations courantes (mois, titres, etc.) : un point final ne termine pas la phrase. */
const SENTENCE_ABBR = /^(?:janv|févr|fevr|avr|juill?|sept?|oct|nov|déc|dec|jan|feb|mar|apr|jun|jul|aug|sep|mr|mrs|ms|dr|pr|prof|rev|lt|col|gen|sgt|capt|mgr|mme|mlle|st|ste|vs|etc|al|fig|vol|no|av|bd|boul|min|tel|approx|env)$/i;
/** Vrai si le '.' à `dotIndex` est une abréviation (Oct. 31, Dr. Smith, M. Legault). */
export function isAbbrevDot(text, dotIndex) {
  const s = String(text || '');
  if (s[dotIndex] !== '.') return false;
  if (/^\s*\d/.test(s.slice(dotIndex + 1))) return true;
  const tok = (s.slice(0, dotIndex).match(/([^\s/«"“'’(]+)$/) || [])[1] || '';
  if (tok.length === 1 && /[A-ZÀ-ÝŒa-zà-ÿ]/i.test(tok)) return true;
  return SENTENCE_ABBR.test(tok);
}

/** Phrases (fin . ! ? … suivie d'une majuscule, d'un chiffre ou d'un guillemet). `abbr: true` (X) : on ne coupe pas sur une abréviation. */
export function sentences(t, { abbr = false } = {}) {
  const s = String(t || '').replace(/\s+/g, ' ').trim();
  if (!s) return [];
  if (!abbr) return s.split(/(?<=[.!?…»"”])\s+(?=[«"“A-ZÀ-ÝŒ0-9])/).filter(Boolean);
  const out = [];
  let start = 0;
  const re = /[.!?…»"”](?=\s+[«"“A-ZÀ-ÝŒ0-9])/g;
  let m;
  while ((m = re.exec(s))) {
    if (s[m.index] === '.' && isAbbrevDot(s, m.index)) continue;
    out.push(s.slice(start, m.index + 1).trim());
    start = m.index + 1;
    while (s[start] === ' ') start++;
    re.lastIndex = start;
  }
  if (start < s.length) out.push(s.slice(start).trim());
  return out.filter(Boolean);
}

/** Extrait coupé en fin de phrase : au plus `max` phrases qui tiennent ; sinon 1re phrase coupée au mot (« … », ≥ 40 car.). */
export function cutExcerpt(ex, fits, max = 2, { abbr = false } = {}) {
  const ss = sentences(ex, { abbr }); let best = '';
  for (let k = 1; k <= Math.min(max, ss.length); k++) { const c = ss.slice(0, k).join(' '); if (fits(c)) best = c; else break; }
  if (best || !ss.length) return best;
  const words = ss[0].split(' ');
  for (let k = words.length - 1; k > 0; k--) { const c = words.slice(0, k).join(' ').replace(/[\s,;:.–—-]+$/, '') + '…'; if (fits(c)) return c.length >= 40 ? c : ''; }
  return '';
}

/** Retire un crédit ou une source triviaux entre parenthèses (« (Facebook) », « (Photo : …) »), sans toucher à un sigle utile comme (OSS). */
export function stripCreditParens(s) {
  const re = /\(\s*(?:facebook|instagram|twitter|\bx\b|tiktok|linkedin|flickr|wikimedia|getty|unsplash|pexels|archives?|courtoisie|\bdr\b|photo|source|crédits?|credits?|illustration)(?:\s*[:.].{0,40})?\s*\)/gi;
  return String(s || '').replace(re, ' ').replace(/[ \t]{2,}/g, ' ').replace(/ \n/g, '\n').replace(/\n /g, '\n').trim();
}

/**
 * Format unique des 5 réseaux (lignes, pas de puces) :
 *   Titre
 *   (ligne vide) Extrait, 1-2 phrases entières
 *   (ligne vide) 📰 Média (@média) · Auteur
 *   https://le-radar.ca/article/<id>/
 *   📸 Crédit            (seulement si un crédit réel est connu : jamais de doublon du média)
 * Jamais de séparateur vide ni de doublon. Texte contenant un nom interdit (FORBIDDEN_NAMES) : '' (refusé).
 */
export function buildText(it, accounts = [], limit = X_LIMIT, { credit = '', photo = true, len = xlen, link = true, url = siteLink(it), ai = false, cutAbbr = false, enMark = false } = {}) {
  const pl = photo ? photoLine(credit) : '';
  let title = String(it.bare || it.title || '').replace(/\s+/g, ' ').trim();
  const ml = mediaLine(it, accounts);
  // Article anglophone (X et Bluesky, comme l'accroche) : « (En anglais) » juste avant le lien, même sans accroche IA (Charles, 28 nov. 2026).
  const mark = enMark && articleIsEnglish(it) ? EN_MARK : '';
  const tail = [ml, mark, link ? url : '', pl].filter(Boolean).join('\n');
  const mk = (t, e) => [t, e, tail].filter(Boolean).join('\n\n');
  const ex = cutExcerpt(excerpt(it, { ai }), e => len(mk(title, e)) <= limit, 2, { abbr: !!cutAbbr });
  let text = mk(title, ex);
  while (len(text) > limit && title.length > 10) { title = title.slice(0, -2).trimEnd().replace(/[\s,;:.–—-]+$/, '') + '…'; text = mk(title, ''); }
  text = stripCdata(text); // dernier filet : jamais de marqueur CDATA dans une publication
  return privacyGuard.containsForbiddenName(text) || hasCdata(text) ? '' : text;
}

/** buildText + ligne de hashtags en dernier (sa longueur est réservée avant l'extrait). `sep` = séparateur avant la ligne.
 *  Article anglophone avec accroche validée (it.enAccroche, accroche-en.mjs) : modèle citation + phrase s'il tient,
 *  sinon format actuel. */
export function buildTagged(it, accounts, limit, opts, tags, sep = '\n') {
  const len = opts?.len || xlen, room = tags ? limit - len(tags) - len(sep) : limit;
  if (opts?.ai && it?.enAccroche?.phrase) {
    // Ordre : citation d'abord (sans hashtags ni établissement s'il le faut), puis sans citation.
    for (const quote of [true, false]) for (const inst of [true, false]) for (const tagged of tags ? [true, false] : [false]) {
      const t = enAccrocheText(it, accounts, tagged ? room : limit, { ...opts, quote, inst });
      if (t) return tagged ? `${t}${sep}${tags}` : t;
    }
  }
  const text = buildText(it, accounts, room, opts);
  return text && tags ? `${text}${sep}${tags}` : text;
}

export const EN_MARK = '(En anglais)';
/** « Média (@média), média étudiant de l’Université X, sous la plume de Auteur (@auteur), » : métadonnées seulement. */
export function enLead(it, accounts = [], inst = '') {
  const src = accounts.find(a => a.type === 'source' && a.cle_flux && a.cle_flux === it.source);
  const au = it.author && accounts.find(a => a.type === 'auteur' && a.cle_flux && a.cle_flux === it.author);
  const media = String(it.source || '').trim(); if (!media) return '';
  const name = String(it.author || '').trim();
  const parts = [src ? `${media} (${src.handle})` : media];
  if (inst) parts.push(`média étudiant ${inst}`);
  const generic = /\b(editorial|team|staff|board|desk|editors?|rédaction|équipe)\b/i.test(name); // « The editorial team » : pas une plume
  if (name && !generic && norm(name) !== norm(media)) parts.push(`sous la plume ${/^[AEIOUYÀÂÉÈÊÎÔÛ]/i.test(name) ? 'd’' : 'de '}${au ? `${name} (${au.handle})` : name}`); // « d’Olivia », « de Nicolas »
  return parts.join(', ');
}
/**
 * Accroche anglophone (modèle Teinturier) ou '' si elle ne tient pas / ne respecte pas formatOk :
 *   « citation exacte »
 *   (ligne vide) Média, média étudiant de l’Établissement, sous la plume de Auteur, phrase.
 *   (En anglais)
 *   https://le-radar.ca/article/<id>/
 *   📸 Crédit
 */
export function enAccrocheText(it, accounts = [], limit = X_LIMIT, { credit = '', photo = true, len = xlen, url = siteLink(it), quote = true, inst = true } = {}) {
  const a = it?.enAccroche; if (!a?.phrase) return '';
  const lead = enLead(it, accounts, inst ? a.institutionFr || '' : '');
  if (!lead) return '';
  const pl = photo ? photoLine(credit) : '';
  const body = `${lead}, ${a.phrase}`;
  const text = stripCdata([quote && a.quote ? `« ${a.quote} »` : '', [body, EN_MARK, url, pl].filter(Boolean).join('\n')].filter(Boolean).join('\n\n'));
  if (len(text) > limit || privacyGuard.containsForbiddenName(text) || hasCdata(text) || url !== siteLink(it)) return '';
  return formatOk(text, it, pl ? credit : '') ? text : '';
}
/** Texte X : format commun, 280 (xlen), 3 hashtags au plus (policy.json, mots-clics thématiques).
 *  Extrait : pas de coupe sur une abréviation ; parenthèses de crédit/source triviales retirées. */
export function buildXText(it, accounts = [], opts = {}) {
  const desc = stripCreditParens(it.desc || '');
  const cleaned = desc !== (it.desc || '') ? { ...it, desc } : it;
  return buildTagged(cleaned, accounts, LIMITS.x, { ...opts, cutAbbr: true, enMark: true }, tagLine(it, 'x'));
}

/**
 * Choix des items : non envoyés, ≤ maxAgeH, round-robin par source (plus récente d'abord),
 * max perSource par source EN COMPTANT ceux déjà en file (queuedSources).
 */
export function selectItems(items, { sentIds = new Set(), queuedSources = [], slots = QUEUE_MAX, perSource = PER_SOURCE_MAX, maxAgeH = MAX_AGE_H, now = Date.now(), score = null } = {}) {
  const count = new Map(); for (const s of queuedSources) count.set(s, (count.get(s) || 0) + 1);
  const by = new Map();
  for (const it of items) {
    if (sentIds.has(it.id) || !(now - it.date <= maxAgeH * 3600e3)) continue;
    if (!by.has(it.source)) by.set(it.source, []); by.get(it.source).push(it);
  }
  // variété d'abord, puis récence (jour civil), et à jour égal la vraie photo créditée à une personne.
  // Les articles sans photo propre (repli banque campus) restent publiés, simplement après à égalité.
  // Note commune (selection.mjs) si fournie : la meilleure d'abord ; sinon récence (jour civil) puis photo.
  const cmpP = score ? (a, b) => score(b) - score(a) || b.date - a.date
    : (a, b) => (dayOf(a.date) !== dayOf(b.date) ? b.date - a.date : photoRank(b) - photoRank(a) || b.date - a.date);
  const queues = [...by.entries()].map(([s, q]) => ({ s, q: q.sort(cmpP) }))
    .sort((a, b) => (count.get(a.s) || 0) - (count.get(b.s) || 0) || cmpP(a.q[0], b.q[0]));
  const sel = [];
  for (let r = 0; sel.length < slots && r < perSource; r++)
    for (const { s, q } of queues) {
      if (sel.length >= slots) break;
      if ((count.get(s) || 0) >= perSource || !q.length) continue;
      sel.push(q.shift()); count.set(s, (count.get(s) || 0) + 1);
    }
  return sel;
}

/** Sources / auteurs du flux sans compte connu (rapport hebdo). */
export function unknownAccounts(items, accounts) {
  const keys = new Set(accounts.map(a => a.cle_flux).filter(Boolean));
  const src = new Map(), aut = new Map();
  for (const it of items) {
    if (it.source && !keys.has(it.source)) src.set(it.source, (src.get(it.source) || 0) + 1);
    if (it.author && it.author !== it.source && !keys.has(it.author)) aut.set(it.author, it.source);
  }
  return { sources: [...src.keys()].sort(), authors: [...aut.entries()].sort().map(([a, s]) => ({ author: a, source: s })) };
}

/** Créneaux "HH:MM" d'aujourd'hui (fuseau tz) encore à venir → ISO UTC. Gère le changement d'heure. */
export function slotsToday(times, { tz = 'America/Toronto', now = Date.now(), dayOffset = 0 } = {}) {
  const f = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' });
  // dayOffset = 1 : créneaux du lendemain (passe du soir, ≈ 21 h Toronto).
  const day = dayOffset ? new Date(Date.parse(f.format(now) + 'T12:00:00Z') + dayOffset * 864e5).toISOString().slice(0, 10) : f.format(now);
  const off = t => { const p = new Intl.DateTimeFormat('en-US', { timeZone: tz, timeZoneName: 'longOffset' }).formatToParts(t).find(x => x.type === 'timeZoneName').value;
    const m = p.match(/([+-])(\d\d):?(\d\d)?/); return m ? (m[1] === '-' ? -1 : 1) * (+m[2] * 60 + +(m[3] || 0)) : 0; };
  return times.map(hm => { let t = Date.parse(`${day}T${hm}:00Z`); t -= off(t) * 60e3; t = Date.parse(`${day}T${hm}:00Z`) - off(t) * 60e3; return t; })
    .filter(t => t > now + 10 * 60e3).sort((a, b) => a - b).map(t => new Date(t).toISOString());
}

// ── Sélection nocturne (≈ 3 h, America/Toronto) ──────────────────────────────
// Créneaux X alignés sur les pointes Sprout Social 2026 (mar.-jeu. 12-18 h, heure locale) : 1 le matin, 7 de 11 h 30 à 17 h 30, 2 en soirée.
export const DAILY_SLOTS = X_NETWORK.dailySlots; // module scripts/social/networks/x.mjs (5 par jour)
export const MIN_EXCERPT = 80;
const dayOf = (t, tz = 'America/Toronto') => new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(t);

/** Crédit photo nommant une personne (« Prénom Nom »), pas un pseudo, une banque ni une mention générique. */
export function personCredit(c) {
  const t = String(c || '').replace(/^(photo|photos|illustration|crédit|credit)s?\s*:\s*/i, '').trim();
  if (!t || /wiki|commons|unsplash|pexels|pixabay|shutterstock|getty|istock|courtoisie|courtesy|archives?|stock|@|https?:|\d/i.test(t)) return false;
  return /^\p{Lu}[\p{L}'’.-]+(?:\s+(?:(?:de|du|des|da|di|van|von|den|der|la|le|el|al|bin)\s+)*\p{Lu}[\p{L}'’.-]+)+$/u.test(t);
}
/** Rang photo : 2 = vraie photo du flux créditée à une personne, 1 = photo du flux, 0 = aucune (banque/repli). */
export const photoRank = it => (it.img && !it.imgDropped ? (personCredit(it.credit) && norm(it.credit) !== norm(it.source) ? 2 : 1) : 0);

/** Note de qualité : vraie photo du flux créditée à une personne > photo du flux > extrait substantiel > @ confirmé. */
export function quality(it, accounts = []) {
  const photo = [0, 4, 6][photoRank(it)];
  const ex = excerpt(it).length >= MIN_EXCERPT ? 2 : 0;
  const at = /(^|\s)@\w/.test(mentionHead(it, accounts)) ? 1 : 0;
  return photo + ex + at;
}

/**
 * Choix nocturne : articles NON envoyés de la veille (jour civil Toronto) ; s'il y a moins
 * de `slots` candidats, élargit à 72 h. Variété d'abord (≤ perSource par source, file comprise,
 * round-robin), puis qualité (photo réelle, extrait, @ confirmé), puis récence.
 */
export function selectDaily(items, { sentIds = new Set(), queuedSources = [], slots = QUEUE_MAX, perSource = PER_SOURCE_MAX, accounts = [], now = Date.now(), tz = 'America/Toronto', maxAgeH = MAX_AGE_H, evening = false, minPhoto = 0, score = null } = {}) {
  // veille = jour civil précédent (midi UTC du jour − 24 h : robuste au changement d'heure).
  // Passe du soir : les créneaux sont ceux de demain, la « veille » est donc aujourd'hui.
  const prev = evening ? dayOf(now, tz) : dayOf(Date.parse(dayOf(now, tz) + 'T12:00:00Z') - 864e5, 'UTC');
  const fresh = items.filter(it => !sentIds.has(it.id) && now - it.date <= maxAgeH * 3600e3 && it.date <= now && photoRank(it) >= minPhoto);
  let pool = fresh.filter(it => dayOf(it.date, tz) === prev);
  if (pool.length < slots) pool = fresh;
  const count = new Map(); for (const s of queuedSources) count.set(s, (count.get(s) || 0) + 1);
  const by = new Map();
  for (const it of pool) { it._q = score ? score(it) : quality(it, accounts); if (!by.has(it.source)) by.set(it.source, []); by.get(it.source).push(it); }
  const cmp = (a, b) => b._q - a._q || b.date - a.date;
  const queues = [...by.entries()].map(([s, q]) => ({ s, q: q.sort(cmp) }))
    .sort((a, b) => (count.get(a.s) || 0) - (count.get(b.s) || 0) || cmp(a.q[0], b.q[0]));
  const sel = [];
  for (let r = 0; sel.length < slots && r < perSource; r++) {
    const round = queues.filter(({ s, q }) => q.length && (count.get(s) || 0) < perSource).map(x => x.q[0]).sort(cmp);
    for (const it of round) {
      if (sel.length >= slots) break;
      const qq = by.get(it.source); qq.shift();
      sel.push(it); count.set(it.source, (count.get(it.source) || 0) + 1);
    }
  }
  return sel;
}

/** Retire les créneaux déjà pris (dueAt en file, à ±5 min). */
export function freeSlots(dues, takenIso = []) {
  const taken = takenIso.filter(Boolean).map(Date.parse);
  return dues.filter(d => !taken.some(t => Math.abs(t - Date.parse(d)) < 5 * 60e3));
}

// Un post publié est-il déjà au format actuel ? Lien vers la fiche le-radar.ca (pas le lien source),
// pas d'ancien séparateur « • » ni de @ en tête, et dernière ligne = « 📸 crédit » si crédit,
// sinon le lien de la fiche (aucune ligne 📸).
export function formatOk(text, it, credit = '') {
  const lines = String(text || '').split('\n').map(l => l.trim()).filter(Boolean);
  if (lines.length > 1 && /^(#[\p{L}\p{N}_]+\s*)+$/u.test(lines[lines.length - 1])) lines.pop(); // ligne de hashtags Bluesky
  if (!lines.length) return false;
  const site = siteLink(it);
  if (!lines.includes(site)) return false;
  if (it?.link && it.link !== site && lines.includes(it.link)) return false;
  if (lines[0].startsWith('@') || lines.some(l => l.includes(' • '))) return false;
  const pl = photoLine(credit), last = lines[lines.length - 1];
  return pl ? last === pl : last === site && !lines.some(l => l.startsWith('📸'));
}
