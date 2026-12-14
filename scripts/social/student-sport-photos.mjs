// Récolte spéciale de photos de sport étudiant (médias déjà connus, auteur cité).
// Fonctions pures : aucun réseau. L’association à une tuile exige le même match.

const SPORT_WORDS = /\b(hockey|basketball|volleyball|soccer|football|flag-football|rugby|badminton|voile|sailing|cheerleading|rseq|u\s*sports)\b/i;
const PRO_SPORT = /\b(nhl|nba|nfl|wnba|mlb|mls|afc toronto|ligue super nord|club-école|club-ecole)\b/i;
const STOCK = /\b(pixabay|unsplash|pexels|shutterstock|getty images|adobe stock|istock)\b/i;
const TEAM_ACCOUNT = /\b(compte officiel|official (twitter|instagram|facebook|x)\b|athletics instagram|page officielle de l[’']équipe)\b/i;
const ILLUSTRATION = /\b(illustration|infographie|capture d[’']écran|screenshot|pochette|banque d[’']images)\b/i;

const blob = (...xs) => xs.map(x => String(x || '')).join(' ').toLowerCase();

/** Médias étudiants déjà connus (graines + source de l’item). */
export function isKnownStudentMedium(item = {}, seeds = []) {
  const source = blob(item.source, item.sourceName, item.site, item.medium);
  const host = hostOf(item.url || item.link || item.sourceImageUrl);
  for (const s of seeds) {
    const name = blob(s.name, s.source, s.id);
    const sh = hostOf(s.url || s.site || s.domain || '');
    if (name && source.includes(name)) return true;
    if (sh && (host === sh || host.endsWith('.' + sh))) return true;
  }
  return false;
}

export function hostOf(url) {
  try { return new URL(url).hostname.replace(/^www\./, '').toLowerCase(); }
  catch { return String(url || '').replace(/^https?:\/\//, '').replace(/^www\./, '').split('/')[0].toLowerCase(); }
}

export function hasCitedAuthor(item = {}) {
  const creator = String(item.sourceImageCreator || item.imageCreator || item.photoAuthor || '').trim();
  if (!creator) return false;
  if (item.sourceImageCreditCited === true || item.sourceImageCreditFrom === 'article') return true;
  return false;
}

export function isExcludedPhoto(item = {}) {
  const text = blob(
    item.source, item.sourceImageCredit, item.sourceImageCreator, item.credit,
    item.title, item.excerpt, item.caption, item.sourceImageUrl, item.url,
  );
  if (STOCK.test(text)) return true;
  if (/commons\.wikimedia|wikimedia commons/.test(text) && !item.sourceImageCreditLink && !item.imageLink) return true;
  if (TEAM_ACCOUNT.test(text)) return true;
  if (ILLUSTRATION.test(text)) return true;
  if (PRO_SPORT.test(text)) return true;
  if (item.textOverlay === true) return true;
  return false;
}

export function isStudentSportArticle(item = {}, { teamNames = [] } = {}) {
  const text = blob(item.title, item.excerpt, item.rubric, item.section, item.url, item.link, item.tags);
  if (SPORT_WORDS.test(text)) return true;
  if (/\/sports(?:-et-bien-etre)?\//i.test(String(item.url || item.link || ''))) return true;
  for (const n of teamNames) {
    const q = String(n || '').trim();
    if (q.length >= 3 && text.includes(q.toLowerCase())) return true;
  }
  return false;
}

/**
 * Photos retenues d’une liste d’items déjà récoltés (news.json ou fixture).
 * Aucune requête réseau.
 */
export function harvestStudentSportPhotos(items = [], { seeds = [], teamNames = [], since, until } = {}) {
  const out = [];
  for (const raw of items) {
    const item = raw || {};
    const date = String(item.date || item.published || item.pubDate || '').slice(0, 10);
    if (since && date && date < since) continue;
    if (until && date && date > until) continue;
    if (!isKnownStudentMedium(item, seeds)) continue;
    if (!isStudentSportArticle(item, { teamNames })) continue;
    if (!item.sourceImageUrl && !item.image && !item.photoUrl) continue;
    if (!hasCitedAuthor(item)) continue;
    if (isExcludedPhoto(item)) continue;
    out.push({
      date,
      sport: item.sport || guessSport(item),
      sex: item.sex || '',
      title: item.title || '',
      url: item.url || item.link || '',
      imageUrl: item.sourceImageUrl || item.image || item.photoUrl,
      creator: String(item.sourceImageCreator || item.imageCreator || item.photoAuthor).trim(),
      medium: item.source || item.sourceName || item.medium || '',
      creditFrom: item.sourceImageCreditFrom || 'article',
      teams: item.teams || [],
    });
  }
  return out;
}

function guessSport(item) {
  const text = blob(item.title, item.excerpt, item.url);
  for (const s of ['hockey', 'basketball', 'volleyball', 'soccer', 'football', 'rugby', 'badminton']) {
    if (text.includes(s)) return s;
  }
  return '';
}

function namesOf(side = {}) {
  return [side.name, side.nick, side.full, side.fullName, side.instName, side.sigle]
    .map(x => String(x || '').trim().toLowerCase())
    .filter(x => x.length >= 3);
}

/**
 * Photo du même match seulement : même date, même sport, les deux équipes nommées.
 * Pas d’à-peu-près par sport ou par semaine.
 */
export function matchPhotoForGame(game = {}, photos = []) {
  const date = String(game.date || '').slice(0, 10);
  const sport = String(game.sport || '').toLowerCase();
  const a = namesOf(game.A), b = namesOf(game.B);
  if (!date || !sport || !a.length || !b.length) return null;
  for (const p of photos) {
    const pd = String(p.date || '').slice(0, 10);
    const ps = String(p.sport || '').toLowerCase();
    if (pd !== date) continue;
    if (ps && ps !== sport) continue;
    const hay = blob(p.title, p.url, ...(p.teams || []), p.caption, p.alt);
    const hasA = a.some(n => hay.includes(n));
    const hasB = b.some(n => hay.includes(n));
    if (hasA && hasB) return p;
  }
  return null;
}

export function photoCreditLine(photo) {
  if (!photo?.creator) return '';
  const mid = photo.medium ? ` · ${photo.medium}` : '';
  return `📸 ${photo.creator}${mid}`;
}
