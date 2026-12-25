// Carrousel LinkedIn d'une revue (scripts/revue/revue-linkedin.js) : pages, contenu, échappement.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
const { renderLinkedInCarousel, renderTikTokCarousel, sportLabelFr, MAX_ARTICLES, W, H, TT_W, TT_H } = createRequire(import.meta.url)('../scripts/revue/revue-linkedin.js');

const model = JSON.parse(fs.readFileSync(new URL('../data/revue/reviews/2026-11-25-soir.json', import.meta.url), 'utf8'));
const html = renderLinkedInCarousel(model);
const pages = html.match(/<section class="li-page/g) || [];
assert.equal(pages.length, 1 + Math.min(MAX_ARTICLES, model.items.length) + 1, 'couverture + articles + page finale');
assert.match(html, new RegExp(`size: ${W}px ${H}px`), 'pages 4:5 1080 × 1350');
assert.equal(W / H, 0.8);
assert.match(html, /La revue du soir/); assert.match(html, /mercredi 25 novembre 2026/);
assert.match(html, /<p class="li-url">le-radar\.ca\/revues<\/p>/, 'page finale : lien vers la page des revues');
assert.doesNotMatch(html, /li-url">[^<]*2026-11-25/, 'pas le lien de l’édition');
// Crédits en pied sur chaque page, comme les images des réseaux (copyleft = « © » retourné, jamais 🄯).
assert.equal((html.match(/class="li-credits/g) || []).length, pages.length, 'crédits sur chaque page');
assert.match(html, /Articles et photos crédités à leurs auteurs et à leurs médias d’origine\./);
assert.match(html, /<span class="li-nowrap">Articles et photos crédités à leurs auteurs et à leurs médias d’origine\.<\/span><br \/><span class="li-nowrap">Projet indépendant, sans affiliation · Mise en page <span class="li-cl"[^>]*>©<\/span>\u00A0Azdak CC\u00A0BY\u00A04\.0\.<\/span>/, 'deux lignes insécables');
assert.doesNotMatch(html, /🄯/);
for (const it of model.items.slice(0, MAX_ARTICLES)) assert.ok(html.includes(it.source), `média ${it.source}`);
assert.doesNotMatch(html, /undefined|NaN|\[object/);
// Marque : logo + nom en serif sur chaque page (couverture en grand, pages intérieures en petit), jamais en texte simple.
assert.equal((html.match(/class="li-brand(-sm)?"><img src="\/assets\/icon-512\.png"/g) || []).length, pages.length, 'logo sur chaque page');
assert.doesNotMatch(html, /<span class="li-brand-sm">LE-RADAR/, 'pas de marque en texte simple');
// Radios : « FM » après la fréquence, comme La une ; AM inchangé.
// Sport (30 nov. 2026) : pages « Résultats récents » / « Prochains matchs » (revue-linkedin.js → sportsPlan), une équipe
// par ligne, heure en colonne, « reçoit » / « visite » devant l'équipe hôte ou visitée ; jamais de « Chez les … » deviné.
// Disposition et chevauchements : tests/revue-sports-pages.spec.mjs.
{
  const g = { emoji: '🏀', sport: 'Basketball (F)', kind: 'avenir', verb: 'visite', date: '2026-11-26', time: '18:00', when: 'jeu. 26 nov. · 18 h', teams: [{ name: 'Citadins', inst: 'UQAM' }, { name: 'Gaiters', inst: 'Bishop’s' }] };
  const one = { ...model, items: model.items.slice(0, 1) };
  const h1 = renderLinkedInCarousel({ ...one, sports: { results: [], next: [g] } });
  // Un seul match : sur la page de fin (jamais seul sur une page), l'en-tête du jour dit la liste.
  assert.match(h1, /<h4 class="li-sp-day">À venir · Jeudi 26 novembre<\/h4>/);
  assert.match(h1, /<b class="li-sp-t">18\u00a0h<\/b><div class="li-sp-body"><p class="li-sp-tl"><span class="li-sp-tn">Citadins \(UQAM\)<\/span><\/p><p class="li-sp-tl"><span class="li-sp-vb">visite<\/span><span class="li-sp-tn">Gaiters \(Bishop’s\)<\/span><\/p><small class="li-sp-sp">🏀 Basketball féminin<\/small>/);
  assert.doesNotMatch(h1, /Chez les/);
  assert.match(h1, /Calendrier : RSEQ\./);
  const h2 = renderLinkedInCarousel({ ...one, sports: { results: [], next: [{ ...g, venue: 'Centre sportif Bishop’s' }] } });
  assert.match(h2, /<small class="li-sp-sp">🏀 Basketball féminin · Centre sportif Bishop’s<\/small>/);
  assert.match(h2, /Calendrier et salles : RSEQ\./);
  // Résultat : pointage en colonne, gagnant en gras, perdant atténué ; jamais « Chez les » pour un résultat.
  const r = { emoji: '🏀', sport: 'Basketball (F)', kind: 'resultat', date: '2026-11-29', venue: 'Cégep Garneau', teams: [{ name: 'Lions', inst: 'Champlain St. Lawrence', score: 84 }, { name: 'Élans', inst: 'Garneau', score: 51 }] };
  const h3 = renderLinkedInCarousel({ ...one, sports: { results: [r], next: [] } });
  assert.match(h3, /<p class="li-sp-tl win"><span class="li-sp-tn">Lions \(Champlain St\. Lawrence\)<\/span><b class="li-sp-sc">84<\/b><\/p><p class="li-sp-tl lose"><span class="li-sp-tn">Élans \(Garneau\)<\/span><b class="li-sp-sc">51<\/b><\/p>/);
  assert.doesNotMatch(h3, /Chez les/);
  assert.match(h3, /Résultats et salles : RSEQ\./);
  const { withVenues } = await import('../scripts/revue/revue-social-pick.mjs');
  const id = '91669338-645a-4ef0-8c47-d678db17ce23';
  const v = await withVenues({ sports: { results: [], next: [{ ...g, gameId: id }, { ...g }] } }, { fetchImpl: async (u) => ({ ok: true, json: async () => ({ SportFacilityDescription: u.includes(id) ? 'Gymnase  Bishop’s' : '' }) }) });
  assert.deepEqual(v.sports.next.map((x) => x.venue), ['Gymnase Bishop’s', undefined], 'salle RSEQ ; sans identifiant : pas d’appel');
  const off = await withVenues({ sports: { next: [{ ...g, gameId: id }] } }, { fetchImpl: async () => { throw new Error('hors ligne'); } });
  assert.equal(off.sports.next[0].venue, '', 'RSEQ injoignable : rien');
}
assert.match(html, /<b>CHYZ 94,3 FM<\/b>/); assert.match(html, /<b>CKUT 90,3 FM<\/b>/); assert.match(html, /<b>CJLO 1690AM<\/b>/);
{
  const { fmLabel } = await import('../scripts/social/une-lib.mjs');
  for (const n of ['CHYZ 94,3', 'CJLO 1690AM', 'CISM 89,3', 'Radio X']) assert.ok(html.includes(fmLabel(n)) || !html.includes(n), `même règle que La une : ${n}`);
}
// Échappement : un titre avec < et & ne casse pas le HTML.
const evil = renderLinkedInCarousel({ ...model, items: [{ ...model.items[0], title: 'A <b>gras</b> & co' }] });
assert.ok(evil.includes('A &lt;b&gt;gras&lt;/b&gt; &amp; co'));
// Sans image : la page article passe en mise en page sans photo.
const noimg = renderLinkedInCarousel({ ...model, image: null, items: [{ ...model.items[0], image: '' }] });
assert.match(noimg, /li-article--noimg/);
// Carrousel LinkedIn : PDF de l’édition s’il est en ligne, sinon rien.
{
  const { linkedinCarousel } = await import('../scripts/social/revue-carousel.mjs');
  const ok = async () => ({ ok: true }), ko = async () => ({ ok: false });
  const d = await linkedinCarousel('2026-11-25:soir', { fetchImpl: ok });
  assert.equal(d.url, 'https://le-radar.ca/revues/2026-11-25-soir/le-radar-revue-2026-11-25-soir-linkedin.pdf');
  assert.equal(d.thumbnailUrl, 'https://le-radar.ca/revues/2026-11-25-soir/linkedin-cover.jpg');
  assert.match(d.title, /La revue du soir du Radar · mercredi 25 novembre/);
  assert.equal(await linkedinCarousel('2026-11-25:soir', { fetchImpl: ko }), null, 'PDF pas encore en ligne');
  assert.equal(await linkedinCarousel('n’importe quoi', { fetchImpl: ok }), null);
}
// Buffer : le document part comme DocumentAssetInput (url, title, thumbnailUrl), sans image.
{
  const { createXBuffer } = await import('../scripts/social/channels/x-buffer.mjs');
  let sent = null;
  const fetchImpl = async (_u, o) => {
    const b = JSON.parse(o.body);
    if (/createPost/.test(b.query)) { sent = b.variables.i; return { ok: true, status: 200, json: async () => ({ data: { createPost: { post: { id: 'p1', dueAt: null, status: 'sent' } } } }) }; }
    if (/organizations/.test(b.query)) return { ok: true, status: 200, json: async () => ({ data: { account: { organizations: [{ id: 'o1', name: 'LE-RADAR' }] } } }) };
    if (/channels/.test(b.query)) return { ok: true, status: 200, json: async () => ({ data: { channels: [{ id: 'chan', name: 'le-radar-ca', service: 'linkedin' }] } }) };
    return { ok: true, status: 200, json: async () => ({ data: {} }) };
  };
  const ch = createXBuffer({ key: 'k', fetchImpl, service: 'linkedin', channelName: 'le-radar-ca', fallbackId: 'chan' });
  await ch.add({ text: 't', now: true, image: 'https://img.jpg', document: { url: 'https://d.pdf', title: 'Titre', thumbnailUrl: 'https://t.jpg' } });
  assert.deepEqual(sent.assets, [{ document: { url: 'https://d.pdf', title: 'Titre', thumbnailUrl: 'https://t.jpg' } }], 'document seul, jamais avec l’image');
}
// Textes alternatifs : un par page, dans l'ordre (images du carrousel Facebook et Instagram).
{
  const { carouselAlts } = createRequire(import.meta.url)('../scripts/revue/revue-linkedin.js');
  const alts = carouselAlts(model);
  assert.equal(alts.length, pages.length, 'un texte alternatif par page');
  assert.match(alts[0], /^Couverture : La revue du soir du Radar, mercredi 25 novembre 2026\./);
  assert.ok(alts[1].includes(model.items[0].title));
  assert.match(alts.at(-1), /le-radar\.ca\/revues\.$/);
  for (const a of alts) assert.doesNotMatch(a, /undefined|NaN|\s{2}/);
}
// Carrousel Facebook / Instagram : carrousel.json + images en ligne, sinon rien.
{
  const { revueCarousel } = await import('../scripts/social/revue-carousel.mjs');
  const manifest = { pages: [{ file: 'carrousel-1.jpg', alt: 'Couverture' }, { file: 'carrousel-2.jpg', alt: 'Article 1' }, { file: '../x.jpg', alt: 'piège' }] };
  const net = (missing = '') => async (u, o = {}) => (u.endsWith('carrousel.json') ? { ok: !missing.includes('json'), json: async () => manifest } : { ok: !(missing && u.endsWith(missing)) });
  const c = await revueCarousel('2026-11-25:soir', { fetchImpl: net() });
  assert.deepEqual(c, [
    { url: 'https://le-radar.ca/revues/2026-11-25-soir/carrousel-1.jpg', alt: 'Couverture' },
    { url: 'https://le-radar.ca/revues/2026-11-25-soir/carrousel-2.jpg', alt: 'Article 1' },
  ], 'fichiers hors gabarit ignorés');
  assert.equal(await revueCarousel('2026-11-25:soir', { fetchImpl: net('json') }), null, 'carrousel.json absent');
  assert.equal(await revueCarousel('2026-11-25:soir', { fetchImpl: net('carrousel-2.jpg') }), null, 'une image manquante');
  assert.equal(await revueCarousel('2026-11-25:jourdematch', { fetchImpl: net() }), null, 'Jour de match : pas de revue');
}
// Instagram 3:4 1080 × 1440 (29 nov. 2026) : mêmes pages, la hauteur en plus va à la photo ; Instagram prend ses pages 3:4.
{
  const { IG_W, IG_H } = createRequire(import.meta.url)('../scripts/revue/revue-linkedin.js');
  assert.deepEqual([IG_W, IG_H], [1080, 1440]); assert.equal(IG_W / IG_H, 0.75);
  const ig = renderLinkedInCarousel(model, { instagram: true });
  assert.match(ig, /size: 1080px 1440px/); assert.match(ig, /\.li-page \{ width: 1080px; height: 1440px;/);
  assert.match(ig, /\.li-photo \{ height: 730px; \}/, 'photo : 640 + 90 px');
  assert.match(ig, /\.li-body \{ top: 866px; \}/);
  assert.equal((ig.match(/<section class="li-page/g) || []).length, pages.length, 'mêmes pages');
  assert.doesNotMatch(html, /height: 730px|1440px/, '4:5 inchangé');
  assert.doesNotMatch(renderTikTokCarousel(model, { instagram: true }), /1440px/, 'TikTok inchangé');
  const { revueCarousel, carouselFor } = await import('../scripts/social/revue-carousel.mjs');
  const manifest = { pages: [{ file: 'carrousel-1.jpg', alt: 'C' }, { file: 'carrousel-2.jpg', alt: 'A1' }],
    instagram: { width: 1080, height: 1440, pages: [{ file: 'instagram-1.jpg', alt: 'C' }, { file: 'instagram-2.jpg', alt: 'A1' }, { file: '../x.jpg', alt: 'piège' }] } };
  const net = (m, missing = '') => async (u) => (u.endsWith('carrousel.json') ? { ok: true, json: async () => m } : { ok: !(missing && u.endsWith(missing)) });
  const c = await revueCarousel('2026-11-25:soir', { fetchImpl: net(manifest) });
  assert.deepEqual(c.map((x) => x.url.split('/').pop()), ['carrousel-1.jpg', 'carrousel-2.jpg'], 'Facebook et les autres : 4:5');
  assert.deepEqual(carouselFor('instagram', c).map((x) => x.url.split('/').pop()), ['instagram-1.jpg', 'instagram-2.jpg'], 'Instagram : 3:4');
  assert.equal(carouselFor('facebook', c), c);
  const old = await revueCarousel('2026-11-25:soir', { fetchImpl: net({ pages: manifest.pages }) });
  assert.equal(old.instagram, undefined); assert.equal(carouselFor('instagram', old), old, 'édition d’avant : repli sur les pages 4:5');
  const miss = await revueCarousel('2026-11-25:soir', { fetchImpl: net(manifest, 'instagram-2.jpg') });
  assert.equal(miss.instagram, undefined, 'une page 3:4 absente : repli 4:5, jamais un carrousel incomplet');
  const bad = await revueCarousel('2026-11-25:soir', { fetchImpl: net({ ...manifest, instagram: { ...manifest.instagram, height: 1350 } }) });
  assert.equal(bad.instagram, undefined, 'pas 1080 × 1440 : ignoré');
}
// Buffer : plusieurs images → une asset image par page, avec texte alternatif.
{
  const { createXBuffer } = await import('../scripts/social/channels/x-buffer.mjs');
  let sent = null;
  const fetchImpl = async (_u, o) => {
    const b = JSON.parse(o.body);
    if (/createPost/.test(b.query)) { sent = b.variables.i; return { ok: true, status: 200, json: async () => ({ data: { createPost: { post: { id: 'p2', dueAt: null, status: 'sent' } } } }) }; }
    if (/organizations/.test(b.query)) return { ok: true, status: 200, json: async () => ({ data: { account: { organizations: [{ id: 'o1', name: 'LE-RADAR' }] } } }) };
    if (/channels/.test(b.query)) return { ok: true, status: 200, json: async () => ({ data: { channels: [{ id: 'fb', name: 'LE-RADAR.ca', service: 'facebook' }] } }) };
    return { ok: true, status: 200, json: async () => ({ data: {} }) };
  };
  const ch = createXBuffer({ key: 'k', fetchImpl, service: 'facebook', channelName: 'LE-RADAR.ca', fallbackId: 'fb' });
  const imgs = Array.from({ length: 12 }, (_, i) => ({ url: `https://x/${i}.jpg`, alt: `p${i}` }));
  await ch.add({ text: 't', now: true, images: imgs });
  assert.equal(sent.assets.length, 10, '10 images au plus');
  assert.deepEqual(sent.assets[0], { image: { url: 'https://x/0.jpg', metadata: { altText: 'p0' } } });
}
// Réseaux : les meilleurs articles selon la note sociale, au plus 8 (10 pages avec couverture et fin).
{
  const { pickSocialItems, socialModel, SOCIAL_MAX } = await import('../scripts/revue/revue-social-pick.mjs');
  assert.equal(SOCIAL_MAX, 8); assert.equal(MAX_ARTICLES, 8);
  const now = Date.parse('2026-11-26T00:00:00Z');
  const art = (id, o = {}) => ({ id, title: `T${id}`, link: `https://m.ca/${id}`, source: 'M', date: '2026-11-25T20:00:00Z', excerpt: '', image: '', credit: '', ...o });
  const long = 'x'.repeat(200);
  const items = [art('a'), art('b', { image: 'https://i/b.jpg', credit: 'Photo : Jeanne Tremblay', excerpt: long }), art('c', { image: 'https://i/c.jpg', imageStock: true }), art('d', { excerpt: long })];
  assert.deepEqual(pickSocialItems(items, { now }).map((x) => x.id), ['b', 'd', 'a', 'c'], 'vraie photo et extrait d’abord ; photo de banque sans bonus ; égalité : ordre de la revue');
  assert.equal(pickSocialItems(Array.from({ length: 20 }, (_, i) => art(String(i))), { now }).length, 8);
  const { articleKey } = await import('../scripts/social/selection.mjs');
  const ranks = new Map([[articleKey(items[0]), 0]]);
  assert.equal(pickSocialItems(items, { now, ranks })[0].id, 'a', 'en tête de l’accueil : premier');
  const sm = socialModel(model, { root: process.cwd() });
  assert.equal(sm.items.length, Math.min(8, model.items.length));
  assert.equal(model.items.length, 14, 'le modèle de la revue (site, impression) reste complet');
  assert.equal(sm.image.url, sm.items[0].image, 'couverture : photo de l’article en tête du carrousel');
  assert.match(renderLinkedInCarousel(sm), /8 articles choisis parmi les 14 de la revue/);
  assert.equal((renderLinkedInCarousel(sm).match(/<section class="li-page/g) || []).length, sm.items.length + 2, 'au plus 10 pages');
}
// Dernière page : sport et radio par popularité ; voile toujours montrée, en tête, hors plafond.
{
  const P = await import('../scripts/revue/revue-social-pick.mjs');
  const g = (o) => ({ emoji: '🏀', sport: 'Basketball (F)', sportKey: 'basketball', kind: 'avenir', verb: 'reçoit', date: '2026-11-26', time: '18:00', uni: false, league: 'Basketball collégial féminin D2', teams: [{ name: 'A', inst: 'X' }, { name: 'B', inst: 'Y' }], ...o });
  const coll = g({ text: 'coll' }), uni = g({ text: 'uni', uni: true, league: 'Basketball universitaire féminin' });
  const derby = g({ text: 'derby', uni: true, league: 'Basketball universitaire féminin', teams: [{ name: 'Martlets', inst: 'McGill' }, { name: 'Stingers', inst: 'Concordia' }] });
  const later = g({ text: 'later', uni: true, league: 'Basketball universitaire féminin', date: '2026-11-29', teams: [{ name: 'Martlets', inst: 'McGill' }, { name: 'Stingers', inst: 'Concordia' }] });
  const hockey = g({ text: 'hockey', sport: 'Hockey (F)', sportKey: 'hockey', uni: true, league: 'Hockey universitaire féminin D1' });
  assert.ok(P.sportScore(derby) > P.sportScore(uni), 'derby (même ville) au-dessus');
  assert.ok(P.sportScore(later, '2026-11-26') < P.sportScore(derby, '2026-11-26'), 'plus loin dans le temps : plus bas');
  assert.deepEqual(P.rankSports([coll, uni, derby, hockey]).map((x) => x.text), ['derby', 'hockey', 'uni', 'coll'], 'popularité, puis variété des sports');
  const sail = { emoji: '⛵', sport: 'Voile', sportKey: 'sailing', kind: 'avenir', date: '2026-11-28', event: 'Régate', text: 'voile', teams: [{ name: 'Rouge et Or', inst: 'ULaval' }] };
  const picked = P.pickSports({ sports: { results: [], next: [coll, uni, derby, hockey, sail] } });
  assert.equal(picked.next[0].text, 'voile', 'voile en tête malgré une note plus basse');
  const many = Array.from({ length: 8 }, (_, i) => g({ text: `m${i}`, teams: [{ name: `A${i}`, inst: 'X' }, { name: `B${i}`, inst: 'Y' }] }));
  const html = renderLinkedInCarousel({ ...model, items: model.items.slice(0, 1), sports: { results: [], next: P.pickSports({ sports: { next: [...many, sail] } }).next } });
  assert.equal((html.match(/<div class="li-sp-row"/g) || []).length, 6, 'voile + 5 matchs (hors plafond)');
  assert.match(html, /<div class="li-sp-row" data-date="2026-11-28" data-keep="1">/, 'voile protégée de l’ajustement de la page');
  assert.match(html, /Et 3\u00a0autres sur le\u2011radar\.ca\/sports/, 'le reste annoncé, jamais retiré en silence');
  // Carrousel plein (8 articles) : 3 rencontres au plus sur la page de fin (+ la voile).
  const full = renderLinkedInCarousel({ ...model, sports: { results: [], next: P.pickSports({ sports: { next: [...many, sail] } }).next } });
  assert.equal((full.match(/<div class="li-sp-row"/g) || []).length, 4, 'voile + 3 matchs sur la page de fin');
  assert.equal((full.match(/<section class="li-page/g) || []).length, 10, '10 images au plus');
  // Radio : FM > AM > web ; en ondes ou bientôt ; grande écoute ; une émission par station, stations par note.
  const at = (h) => h * 60;
  assert.ok(P.showScore('CHYZ 94,3', { start: '19:30', end: '21:30' }, at(19.5)) > P.showScore('CJLO 1690AM', { start: '19:30', end: '21:30' }, at(19.5)), 'FM avant AM');
  assert.ok(P.showScore('CJLO 1690AM', { start: '19:30', end: '21:30' }, at(19.5)) > P.showScore('CHOQ.ca', { start: '19:30', end: '21:30' }, at(19.5)), 'AM avant web');
  assert.ok(P.showScore('CKUT 90,3', { start: '20:00' }, at(19.75)) > P.showScore('CKUT 90,3', { start: '23:00' }, at(19.75)), 'bientôt avant plus tard');
  const radio = P.pickRadio({ datePublished: '2026-11-26T00:10:00Z', radio: [
    { station: 'CJLO 1690AM', shows: [{ title: 'Tard', start: '23:00', end: '00:00' }] },
    { station: 'CKUT 90,3', shows: [{ title: 'Tard', start: '23:00', end: '00:00' }, { title: 'Bientôt', start: '19:30', end: '21:00' }] },
  ] });
  assert.deepEqual(radio.map((r) => `${r.station}:${r.shows[0].title}`), ['CKUT 90,3:Bientôt', 'CJLO 1690AM:Tard']);
}
assert.doesNotMatch(html, /class="li-count">\d+ \/ \d+/, 'pas de compteur « 1 / 7 » : chaque réseau affiche sa position dans le carrousel');
console.log('revue-linkedin : OK');


assert.equal(sportLabelFr('Basketball (F)'), 'Basketball féminin');
assert.equal(sportLabelFr('Volleyball (H)'), 'Volleyball masculin');
assert.equal(sportLabelFr('Volleyball (M)'), 'Volleyball masculin');
const hH = renderLinkedInCarousel({ ...model, sports: { results: [], next: [{ emoji: '🏐', sport: 'Volleyball (H)', sportKey: 'volleyball', kind: 'resultat', teams: [{ name: 'A', inst: 'X', score: 3 }, { name: 'B', inst: 'Y', score: 1 }] }] } });
assert.match(hH, /Volleyball masculin/);
assert.doesNotMatch(hH, /Volleyball \(H\)/);
const tt = renderTikTokCarousel(model);
assert.match(tt, new RegExp(`size: ${TT_W}px ${TT_H}px`), 'pages TikTok 9:16 1080 × 1920');
assert.equal(TT_W, 1080); assert.equal(TT_H, 1920);
assert.match(tt, /colonne d’actions x ≥ 934/);
assert.match(tt, /bottom: 220px/, 'pied hors de la zone basse y ≥ 1736');
const ttPages = tt.split(/<section class="li-page/).slice(1);
assert.ok(ttPages.length >= 3);
const articlePages = ttPages.filter((p) => p.includes('li-article'));
for (const [i, p] of articlePages.entries()) {
  const hasImg = p.includes('li-photo');
  if (hasImg) assert.match(p, /li-credit/, `crédit photo sur la page d’article ${i + 1}`);
  assert.match(p, /li-credits/, `crédits de pied sur la page d’article ${i + 1}`);
  assert.doesNotMatch(p, /li-credits--cover/);
  assert.doesNotMatch(p, /li-sommaire/, `page d’article ${i + 1} : pas le sommaire de couverture`);
}
console.log('revue-linkedin (genre et TikTok 9:16) : ok');

// Couverture TikTok : sommaire sombre. Le 4:5 reste la photo pleine de l’article en tête.
{
  const { coverPhotos, coverHighlights, mediaInk } = createRequire(import.meta.url)('../scripts/revue/revue-linkedin.js');
  const long = 'Un titre beaucoup trop long pour deux lignes de couverture, qui doit être coupé proprement sans déborder du cadre ni recouvrir le décompte. '.repeat(4);
  const art = (i, image, extra = {}) => ({ title: i === 0 ? long : `Titre ${i}`, source: `Média ${i}`, image, ...extra });
  const edition = { emoji: '🌙', label: 'La revue du soir', day: '2026-11-30' };
  const photosOf = (html) => [...html.matchAll(/<figure class="li-card"><img src="([^"]+)"/g)].map((m) => m[1]);
  const coverOf = (html) => html.split(/<section class="li-page/).slice(1)[0];
  const render = renderTikTokCarousel;
  {
    const full = render({ edition, totalItems: 9, items: [art(0, 'https://img/a.jpg'), art(1, 'https://img/a.jpg'), art(2, 'https://img/b.jpg'), art(3, 'https://img/logo.png'), art(4, 'https://img/c.jpg', { imageStock: true }), art(5, 'https://img/d.jpg'), art(6, 'https://img/e.jpg')] });
    const cover = coverOf(full);
    assert.match(cover, /<h1 class="li-edition">La revue du soir<\/h1>/, 'titre d’édition, pas le titre de l’article');
    assert.doesNotMatch(cover, /li-lead|li-cover__img|li-cover__shade|À la une/, 'plus de photo pleine ni de manchette d’article');
    assert.match(cover, /li-cover/, 'couverture sommaire');
    assert.match(full, /background-color: #0c0d10/);
    assert.match(full, /-webkit-line-clamp: 2/, 'titre coupé à deux lignes');
    assert.match(cover, /class="li-sommaire"/);
    assert.match(cover, /Glissez\u00A0→/);
    assert.match(cover, /7 articles choisis parmi les 9 de la revue/);
    assert.match(cover, /Média 0/);
    const srcs = photosOf(cover);
    assert.deepEqual(srcs, ['https://img/a.jpg', 'https://img/b.jpg'], 'photos des lignes du sommaire, sans doublon, logo ni banque');
    assert.equal(new Set(srcs).size, srcs.length);
    assert.match(cover, /data-n="2"/);
    assert.match(full, /rgba\(255,255,255,\.12\)/, 'filet entre les lignes du sommaire');
    const medias = [...cover.matchAll(/class="li-som-src"[^>]*>([^<]*)</g)].map((m) => m[1]);
    assert.deepEqual(medias, ['Média 0', 'Média 1', 'Média 2', 'Média 3'], 'un média distinct avant d’en reprendre un');
    assert.doesNotMatch(cover, /https:\/\/img\/logo\.png|https:\/\/img\/c\.jpg/);
    const one = coverOf(render({ edition, items: [art(0, 'https://img/seul.jpg')] }));
    assert.match(one, /data-n="1"/);
    assert.equal(photosOf(one).length, 1);
    assert.match(one, /1 article des médias étudiants/);
    const chosen = coverOf(render({ edition, totalItems: 9, items: [art(0, 'https://img/seul.jpg')] }));
    assert.match(chosen, /1 article choisi parmi les 9 de la revue/);
    const two = coverOf(render({ edition, items: [art(0, 'https://img/p.jpg'), art(1, 'https://img/q.jpg'), art(2, '')] }));
    assert.match(two, /data-n="2"/);
    assert.equal(photosOf(two).length, 2);
    const none = coverOf(render({ edition, items: [art(0, ''), art(1, 'https://cdn/logo-media.png', { imageStock: false })] }));
    assert.match(none, /data-n="0"/);
    assert.equal(photosOf(none).length, 0, 'sans photo d’article : pas de carte vide');
    assert.match(none, /class="li-sommaire"/);
    const three = coverOf(render({ edition, items: [art(0, 'https://img/1.jpg'), art(1, 'https://img/2.jpg'), art(2, 'https://img/3.jpg')] }));
    assert.match(three, /data-n="3"/);
  }
  assert.deepEqual(coverPhotos([
    { title: 'A', image: 'https://img/a.jpg?w=10' }, { title: 'B', image: 'https://img/a.jpg?w=20' }, { title: 'C', image: 'https://x/favicon.ico' }, { title: 'D', image: '' }, { title: 'E', image: 'https://img/b.jpg', imageStock: true },
  ]), ['https://img/a.jpg?w=10']);
  const same = [
    { source: 'Le Collectif', title: 'A', image: 'https://i/a.jpg' },
    { source: 'Le Collectif', title: 'B', image: 'https://i/b.jpg' },
    { source: 'Le Collectif', title: 'C', image: 'https://i/c.jpg' },
    { source: 'Le Collectif', title: 'D', image: 'https://i/d.jpg' },
    { source: 'The McGill Daily', title: 'E', image: 'https://i/e.jpg' },
  ];
  assert.deepEqual(coverHighlights(same).map((x) => x.title), ['A', 'E', 'B', 'C'], 'un média d’abord, puis le suivant dans le rang');
  assert.deepEqual(coverPhotos(same), ['https://i/a.jpg', 'https://i/e.jpg', 'https://i/b.jpg', 'https://i/c.jpg']);
  const slide2 = ttPages.find((p) => p.includes('li-article'));
  assert.match(slide2, /li-photo/, 'diapositive 2 : la photo d’article reste sur la page d’article');
  assert.doesNotMatch(ttPages[0], /li-photo-full|li-cover__img/, 'diapositive 1 TikTok : plus la photo pleine');
  assert.match(tt, /\.li-tt-cover \.li-brand \{[^}]*top: 256px/, 'marque sous la zone haute y 0–240');
  assert.match(tt, /\.li-tt-cover \.li-cover-lower \{[^}]*right: 216px/, 'sommaire à gauche de la colonne d’actions (x < 934)');
  assert.match(tt, /\.li-tt-cover \.li-foot \{[^}]*bottom: 220px/, 'pied au-dessus de y 1736');
  const feed = renderLinkedInCarousel(model);
  const feedCover = coverOf(feed);
  assert.match(feedCover, /class="li-cover__img"/, '4:5 : photo pleine');
  assert.match(feedCover, /li-cover__shade/, '4:5 : voile de la couverture magazine');
  assert.match(feedCover, /À la une/);
  assert.match(feedCover, /<h1 class="li-lead">/);
  assert.match(feedCover, /<p class="li-edition">[^<\p{Extended_Pictographic}]+<\/p>/u, '4:5 : titre d’édition sans émoji (carré noir dans certaines visionneuses PDF)');
  assert.doesNotMatch(feedCover, /li-sommaire|li-strip|li-tt-cover|Glissez/, '4:5 : pas le sommaire TikTok');
  const soir = JSON.parse(fs.readFileSync(new URL('../data/revue/reviews/2026-11-30-soir.json', import.meta.url), 'utf8'));
  const { socialModel } = await import('../scripts/revue/revue-social-pick.mjs');
  const { frontRanks } = await import('../scripts/social/selection.mjs');
  const picked = socialModel(soir, { root: new URL('..', import.meta.url).pathname, ranks: frontRanks(soir.items.filter((it) => it.source === 'The McGill Daily'), Date.parse(soir.datePublished)) });
  const soirCover = coverOf(renderTikTokCarousel(picked));
  const soirMedias = [...soirCover.matchAll(/class="li-som-src" style="color:([^"]+)">([^<]*)</g)].map((m) => ({ color: m[1], name: m[2] }));
  assert.deepEqual(soirMedias.map((x) => x.name), ['Le Collectif', 'The McGill Daily', 'Le Collectif', 'Le Collectif']);
  assert.notEqual(soirMedias[0].color, soirMedias[1].color, 'Collectif et McGill Daily : couleurs distinctes');
  assert.match(soirCover, /data-n="4"/);
  const IC = createRequire(import.meta.url)('../scripts/institution-color-lib.js');
  const rgb = (c) => c.match(/\d+/g).map(Number);
  const bg = [12, 13, 16];
  for (const it of [{ institution: 'UdeS', source: 'Le Collectif' }, { institution: 'McGill', source: 'The McGill Daily' }]) {
    const ink = mediaInk(it);
    assert.ok(IC.ratio(rgb(ink), bg) >= 4.5, `${it.source} : contraste sur #0c0d10 (${ink})`);
  }
  const alts = createRequire(import.meta.url)('../scripts/revue/revue-linkedin.js').carouselAlts(model);
  assert.match(alts[0], /^Couverture : La revue du soir du Radar, mercredi 25 novembre 2026\. À la une :/);
}
console.log('revue-linkedin (couverture sommaire) : ok');

// Sans article : jamais « 0 article ». La ligne nomme les matchs, les radios, ou les deux.
{
  const { carouselAlts, coverQuietLine } = createRequire(import.meta.url)('../scripts/revue/revue-linkedin.js');
  const edition = { emoji: '🌙', label: 'La revue du soir', day: '2026-12-02' };
  const next = [{ emoji: '🏀', sport: 'Basketball (F)', sportKey: 'basketball', kind: 'avenir', verb: 'reçoit', date: '2026-12-05', time: '19:00', teams: [{ name: 'Rouge et Or', inst: 'Université Laval' }, { name: 'Carabins', inst: 'UdeM' }] }];
  const results = [{ emoji: '🏒', sport: 'Hockey (H)', sportKey: 'hockey', kind: 'resultat', date: '2026-12-01', teams: [{ name: 'Rouge et Or', inst: 'Université Laval', score: 3 }, { name: 'Carabins', inst: 'UdeM', score: 2 }] }];
  const radio = [{ station: 'CHYZ 94,3', shows: [{ title: 'Funk Connection', when: '19 h 30 à 21 h 30' }] }];
  const image = { url: '/assets/stock-images/3b4417fae26393d1.jpg', credit: 'Photo : campus' };
  const coverOf = (html) => html.split(/<section class="li-page/).slice(1)[0];
  const both = renderLinkedInCarousel({ edition, items: [], totalItems: 0, sports: { results: [], next }, radio, image });
  assert.doesNotMatch(both, /0 article/);
  assert.match(coverOf(both), /Horaire des prochains matchs et radios étudiantes · glissez →/);
  assert.match(coverOf(both), /li-cover--quiet/);
  assert.match(coverOf(both), /li-swipe--quiet/, 'la ligne reste en bas de la photo, comme le décompte habituel');
  assert.match(both, /li-cover--quiet \.li-credit--cover \{[^}]*bottom: 108px/, 'crédit de campus au-dessus du pied');
  assert.match(both, /Basketball féminin/);
  assert.doesNotMatch(both, /week-end|\([FHM]\)/i);
  assert.ok((both.match(/<section class="li-page/g) || []).length >= 2, 'carrousel 4:5 : couverture et fin, inchangé');
  const tt = renderTikTokCarousel({ edition, items: [], sports: { results: [], next }, radio, image });
  assert.doesNotMatch(tt, /0 article/);
  assert.match(coverOf(tt), /Horaire des prochains matchs et radios étudiantes/);
  assert.match(coverOf(tt), /Glissez\u00A0→/);
  assert.doesNotMatch(coverOf(tt), /li-cover__img|À la une/, 'TikTok : sommaire, pas la photo pleine du 4:5');
  const games = renderLinkedInCarousel({ edition, items: [], sports: { results: [], next }, radio: [], image });
  assert.match(coverOf(games), /Horaire des prochains matchs · glissez →/);
  assert.doesNotMatch(coverOf(games), /radios étudiantes/);
  const radios = renderLinkedInCarousel({ edition, items: [], sports: { results: [], next: [] }, radio, image });
  assert.match(coverOf(radios), /Horaires des radios étudiantes · glissez →/);
  assert.doesNotMatch(coverOf(radios), /prochains matchs/);
  const scored = renderLinkedInCarousel({ edition, items: [], sports: { results, next: [] }, radio: [], image });
  assert.match(coverOf(scored), /Résultats du sport étudiant · glissez →/);
  assert.match(scored, /Hockey masculin/);
  const alts = carouselAlts({ edition, items: [], sports: { results: [], next }, radio, image });
  assert.doesNotMatch(alts.join('\n'), /0 article/);
  assert.match(alts[0], /Horaire des prochains matchs et radios étudiantes/);
  assert.equal(coverQuietLine({ sports: { next }, radio }), 'Horaire des prochains matchs et radios étudiantes');
  const one = renderLinkedInCarousel({ edition, items: [{ title: 'Un seul papier', source: 'Le Délit', image: '/assets/icon-512.png' }], sports: { results: [], next }, radio, image });
  assert.match(coverOf(one), /1 article des médias étudiants du Québec · glissez →/);
  assert.match(one, /À la une/);
  assert.doesNotMatch(coverOf(one), /li-swipe--quiet/);
  assert.doesNotMatch(one, /0 article/);
  const many = renderLinkedInCarousel(model);
  assert.match(many, /article/);
  assert.doesNotMatch(many, /0 article/);
  assert.match(many, /<section class="li-page/);
}
console.log('revue-linkedin (couverture sans article) : ok');
