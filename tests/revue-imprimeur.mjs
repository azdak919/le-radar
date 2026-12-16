// Avis d'éditeur et d'imprimeur sur les revues du 13 et du 14 déc. 2026 : la une choisie par une règle d'éditeur et la
// même partout, sport pro écarté aussi par le chapô, résumés redondants refusés, revue du matin sautée sous 3 articles,
// impression sans module vide ni émoji ni QR par article, solutions sous les jeux, contrôle des mots qui se
// chevauchent (météo du Tabloïd) et livret complet à plier de la revue de la semaine.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { deflateSync } from 'node:zlib';
import * as L from '../scripts/revue/revue-lib.mjs';
import { redundantSentence } from '../scripts/revue/revue-quality.mjs';
import { generate } from '../scripts/revue/revue-run.mjs';
import { socialModel } from '../scripts/revue/revue-social-pick.mjs';
import { pickWeekItems } from '../scripts/revue/revue-semaine.mjs';
import { overlappingWords } from '../scripts/revue/revue-pdf-check.mjs';
import { bookletOrder, foldNotes, imposeBooklet } from '../scripts/revue/revue-livret.mjs';

const require = createRequire(import.meta.url);
const R = require('../scripts/revue/revue-render.js');
const T = (iso) => new Date(Date.parse(iso)).toISOString();

// ── La une : règle d'éditeur ──
{
  const it = (id, o = {}) => ({ id, title: `Titre ${id}`, source: 'Le Collectif', lang: 'fr', authors: ['A B'], theme: 'Société', date: '2026-12-14T15:00:00Z', excerpt: '', image: '', credit: '', ...o });
  const newest = it('recent', { date: '2026-12-14T23:00:00Z' });
  const photo = it('photo', { image: 'https://le-radar.ca/assets/news-images/a.jpg', credit: 'Photo : Le Collectif' });
  assert.equal(L.pickUne([newest, photo]).id, 'photo', 'une vraie photo passe devant le plus récent sans photo');
  const stock = it('stock', { image: 'https://le-radar.ca/assets/news-images/b.jpg', credit: 'Photo : Unsplash / Mike Cox', date: '2026-12-14T22:00:00Z' });
  assert.equal(L.pickUne([stock, photo]).id, 'photo', 'photo de banque (Unsplash) : pénalisée');
  const bank = it('bank', { image: 'https://x/c.jpg', imageStock: true, date: '2026-12-14T22:00:00Z' });
  assert.equal(L.pickUne([bank, photo]).id, 'photo', 'image de la banque du site : pas une photo de une');
  const tiny = it('tiny', { image: 'https://x/t.jpg', theme: 'Vie de campus', date: '2026-12-14T22:00:00Z' });
  const widths = { 'https://x/t.jpg': 350, [photo.image]: 2048 };
  assert.equal(L.pickUne([tiny, photo], { photoWidth: (x) => widths[x.image] || 0 }).id, 'photo', 'photo de 350 px (47 ppp en Tabloïd) : pas à la une');
  assert.equal(L.unePhotoOk(tiny, 350), false);
  assert.equal(L.unePhotoOk(tiny, 0), true, 'largeur inconnue : admise');
  const intl = it('intl', { theme: 'International', image: 'https://x/i.jpg' });
  const campus = it('campus', { theme: 'Vie de campus', image: 'https://x/k.jpg', title: 'Les étudiants du cégep votent la grève' });
  assert.equal(L.pickUne([intl, campus]).id, 'campus', 'sujet de campus avant une dépêche internationale');
  assert.deepEqual(L.uneFirst([it('a', { date: '2026-12-14T10:00:00Z' }), photo, it('c', { date: '2026-12-14T20:00:00Z' })]).map((x) => x.id), ['photo', 'c', 'a'], 'la une en tête, le reste du plus récent au plus ancien');
  // Largeur lue dans les premiers octets (PNG, JPEG, WebP).
  const png = Buffer.alloc(40); png.set([0x89, 0x50, 0x4e, 0x47]); png.writeUInt32BE(1200, 16);
  assert.equal(L.imageWidthOf(png), 1200);
  const jpg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0, 0, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x02, 0x58, 0x03, 0x20, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  assert.equal(L.imageWidthOf(jpg), 800, 'JPEG : largeur du segment SOF0');
  const webp = Buffer.alloc(40); webp.write('RIFF', 0); webp.write('WEBP', 8); webp.write('VP8X', 12); webp.writeUIntLE(2559, 24, 3);
  assert.equal(L.imageWidthOf(webp), 2560);
  assert.equal(L.imageWidthOf(Buffer.from('pas une image, assez long pour le test')), 0);
}

// ── Sport pro : titre et chapô (revue du soir du 14 déc. 2026) ──
{
  assert.equal(L.isProSport({ title: 'À qui reviendra le trophée Lombardi ?' }), true);
  assert.equal(L.isProSport({ title: 'Emmy Fecteau released by the New York Sirens' }), true);
  assert.equal(L.isProSport({ title: 'Marc Márquez quitte la Moto GP en grand champion' }), true, 'MotoGP (revue de la semaine du 12 déc.)');
  assert.equal(L.isProSport({ title: 'Normand Legault raconte l’épopée de Gilles Villeneuve' }), false, 'histoire de la F1 racontée sur un campus : gardée');
  assert.equal(L.isProSport({ title: 'Opération au genou : Marie-Philip Poulin ratera l’entièreté de la saison', excerpt: 'La capitaine de la Victoire de Montréal sera opérée au genou.' }), true, 'équipe pro nommée dans le chapô');
  assert.equal(L.isProSport({ title: 'Les Carabins l’emportent', excerpt: 'Une ancienne des Carabins, aujourd’hui avec la Victoire de Montréal, était dans les gradins (RSEQ).' }), false, 'sport étudiant qui cite une équipe pro en passant : gardé');
  assert.equal(L.isProSport({ title: 'Le canicross séduit de plus en plus' }), false);
}

// ── Résumés : redite et tautologie refusées ──
{
  const redite = 'Me Anne-Frédérique Girard a obtenu son barreau il y a quatre ans et a plaidé devant la Cour suprême du Canada le 2 décembre dernier. Elle a eu la chance de plaider devant la Cour suprême du Canada. Elle a réalisé cela quatre ans après avoir obtenu son barreau.';
  assert.equal(redundantSentence(redite), 1);
  assert.match(L.itemReject(redite, { title: 'De l’UdeS à la Cour suprême', lang: 'fr', source: 'Le Collectif', body: redite }) || '', /redondante/);
  const ok = 'Les Canadiens prévoient de dépenser en moyenne 661 dollars pour les cadeaux des Fêtes de fin d’année 2026. Le coût de la vie élevé complique l’achat de cadeaux pour de plus en plus de personnes chaque année. Le montant moyen à dépenser est de 10 % de moins qu’en 2025.';
  assert.equal(redundantSentence(ok), 0, 'trois faits distincts : accepté');
  const vide = 'Les traditions de Noël varient à travers le monde. Elles sont fortes durant le temps des Fêtes. Les traditions de Noël sont semblables ou différentes de celles du Québec.';
  assert.match(L.itemReject(vide, { title: 'Noël à travers le monde', lang: 'fr', source: 'Le Collectif', body: vide }) || '', /remplissage/, '« semblables ou différentes » : ne dit rien');
}

// ── Revue du matin sautée sous le plancher ; le soir reprend les résultats de la veille ──
{
  const cfg = L.mergeConfig({ publish: true, minArticles: { matin: 3 }, ai: { enabled: false } });
  assert.deepEqual(L.mergeConfig({}).minArticles, { matin: 0, soir: 0 }, 'sans réglage : aucun plancher');
  assert.equal(L.mergeConfig(JSON.parse(fs.readFileSync('data/revue/config.json', 'utf8'))).minArticles.matin, 3, 'config : plancher de 3 articles le matin');
  const art = (n, iso) => ({ source: 'Le Collectif', institution: 'Université de Sherbrooke', lang: 'fr', title: `Le conseil étudiant adopte la mesure ${n}`, link: `https://lecollectif.ca/m-${n}/`, author: 'A B', date: T(iso), excerpt: `Le conseil étudiant a adopté la mesure ${n} lundi soir.` });
  const tM = Date.parse('2026-11-17T12:35:00Z');
  const io = { cfg, index: [], reviews: {}, news: { updated: T('2026-11-17T12:20:00Z'), items: [art(1, '2026-11-17T02:00:00Z'), art(2, '2026-11-17T03:00:00Z')] }, masthead: { teams: {} }, schedules: { stations: {} }, env: {}, nominal: true };
  const r = await generate('matin', tM, io);
  assert.equal(r.status, 'sautée', JSON.stringify(r));
  assert.match(r.why, /plancher de 3/);
  const io3 = { ...io, news: { ...io.news, items: [...io.news.items, art(3, '2026-11-17T04:00:00Z')] } };
  assert.equal((await generate('matin', tM, io3)).status, 'publiée', '3 articles : publiée');
  // Le soir après un matin sauté (state.json) : sportsDays = 1, gardé dans le modèle et revalidé.
  const team = (id, nickname, inst, results = []) => ({ id, sport: 'basketball', sportLabel: 'Basketball', sex: 'F', sector: 'universitaire', nickname, institutionLabel: inst, leagueLabel: 'Basketball universitaire féminin', results, nextGames: [] });
  const masthead = { teams: {
    a: team('a', 'Stingers', 'Université Concordia', [{ gameId: 'g1', date: '2026-11-16', scoreFor: 55, scoreAgainst: 54, opponentNickname: 'Martlets', opponentFullName: 'Université McGill' }]),
    b: team('b', 'Martlets', 'Université McGill', [{ gameId: 'g1', date: '2026-11-16', scoreFor: 54, scoreAgainst: 55, opponentNickname: 'Stingers', opponentFullName: 'Université Concordia' }]),
  } };
  const tS = Date.parse('2026-11-18T00:20:00Z');
  const soirIo = { ...io3, masthead, state: { '2026-11-17-matin': { skipped: true } }, news: { updated: T('2026-11-18T00:10:00Z'), items: [...io3.news.items, art(4, '2026-11-17T18:00:00Z')] } };
  const s = await generate('soir', tS, soirIo);
  assert.equal(s.status, 'publiée', JSON.stringify(s.problems || s.why));
  assert.equal(s.model.edition.sportsDays, 1, 'le soir couvre aussi la veille');
  assert.deepEqual([...new Set(s.model.sports.results.map((x) => x.date))], ['2026-11-16'], 'résultat de la veille repris');
  assert.deepEqual(L.validateReview(s.model, { news: soirIo.news, masthead, schedules: io.schedules }), []);
  const s2 = await generate('soir', tS, { ...soirIo, state: {} });
  assert.equal(s2.model.edition.sportsDays, undefined, 'matin publié : le soir garde sa règle (jour même)');
  assert.deepEqual(s2.model.sports.results, [], 'sans matin sauté : pas de résultat de la veille le soir');
}

// ── Réseaux : la une de la revue ouvre le carrousel, avec sa photo ──
{
  const m = { id: 'x', edition: { id: 'soir', day: '2026-12-14' }, datePublished: '2026-12-15T00:15:00Z', sports: { results: [], next: [] }, radio: [],
    image: { url: 'https://x/autre.jpg', credit: 'Photo : X' },
    items: [
      { id: 'une', title: 'Cadeaux de Noël', source: 'S', link: 'https://s/1', date: '2026-12-14T10:00:00Z', image: '', excerpt: 'x' },
      { id: 'b', title: 'Le canicross', source: 'S', link: 'https://s/2', date: '2026-12-14T20:00:00Z', image: 'https://x/autre.jpg', credit: 'Photo : X', excerpt: 'y'.repeat(200) },
    ] };
  const sm = socialModel(m, { root: os.tmpdir() });
  assert.equal(sm.items[0].id, 'une', 'même une que la page et les PDF');
  assert.equal(sm.image, null, 'jamais la photo d’un autre article sous le titre de la une');
  const withPhoto = socialModel({ ...m, items: [{ ...m.items[0], image: 'https://x/une.jpg', credit: 'Photo : Y' }, m.items[1]] }, { root: os.tmpdir() });
  assert.equal(withPhoto.image.url, 'https://x/une.jpg');
}

// ── Revue de la semaine : pas de sport pro, une selon la règle ──
{
  const d = { image: null, items: [
    { id: 'p', title: 'Emmy Fecteau released by the New York Sirens', source: 'A', date: '2026-12-11T20:00:00Z', image: 'https://x/p.jpg' },
    { id: 'c', title: 'Se marier pour les prêts et bourses', source: 'B', theme: 'Éducation', date: '2026-12-10T20:00:00Z', image: 'https://x/c.jpg', excerpt: 'Des étudiants…' },
  ] };
  const items = pickWeekItems([d], { photoWidth: () => 0 });
  assert.deepEqual(items.map((x) => x.id), ['c'], 'sport pro retiré de la semaine aussi');
}

// ── Impression : modules vides, solutions sous les jeux, livret de la semaine ──
{
  const empty = R.sportHtml({ edition: { id: 'soir', day: '2026-12-14' }, sports: { results: [], next: [] } });
  assert.match(empty, /revue-section revue-section--empty/, 'rubrique sport vide : marquée, jamais imprimée');
  const half = R.sportHtml({ edition: { id: 'soir', day: '2026-12-14' }, sports: { results: [], next: [{ date: '2026-12-15', time: '19:00', sport: 'Hockey', emoji: '🏒', text: 'A reçoit B' }] } });
  assert.match(half, /revue-sub revue-sub--empty">Résultats/);
  assert.doesNotMatch(half, /revue-section--empty/);
  assert.match(R.radioHtml({ edition: { id: 'soir', day: '2026-12-14' }, radio: [] }), /revue-section--empty/);
  // Sport en agate (15 déc. 2026) : intertitre de ligue en toutes lettres, gagnant d'abord et en gras, plus de « Final ».
  const t = (name, inst, score) => ({ name, inst, score });
  const res = (date, league, a, b, extra = {}) => ({ emoji: '🏀', sport: 'Basketball (F)', sportKey: 'basketball', league, uni: /universitaire/.test(league), date, when: 'Final', teams: [a, b], text: 'x', ...extra });
  const sp = R.sportHtml({ edition: { id: 'semaine', day: '2026-12-12' }, sports: { next: [], results: [
    res('2026-12-06', 'Basketball collégial féminin D2', t('Blues', 'Dawson', 63), t('Cheminots', 'Saint-Jérôme', 69)),
    res('2026-12-11', 'Basketball collégial féminin D2', t('Diablos', 'Trois-Rivières', 76), t('L’Indigo', 'Granby', 23)),
    res('2026-12-05', 'Hockey universitaire féminin D1', t('Stingers', 'Concordia', 3), t('Rouge et Or', 'ULaval', 0), { sport: 'Hockey (F)', sportKey: 'hockey' }),
    res('2026-12-06', 'Soccer collégial masculin D1', t('A', 'X', 1), t('B', 'Y', 1), { tie: true }),
  ] } });
  const plain = sp.replace(/<span class="revue-emoji"[^>]*>[^<]*<\/span> /g, '');
  assert.match(plain, /Matchs du sam\. 5 au ven\. 11 déc\. Gagnant en gras/, 'période sans « déc.. »');
  assert.ok(plain.indexOf('Hockey universitaire féminin D1') < plain.indexOf('Basketball collégial'), 'universitaire d’abord');
  assert.match(plain, /<b class="revue-res__win">Cheminots \(Saint-Jérôme\)\u00a069<\/b>, Blues \(Dawson\)\u00a063/, 'gagnant d’abord, en gras, même listé second');
  assert.match(plain, /Hockey universitaire féminin D1 · <time class="revue-res__day" datetime="2026-12-05">sam\. 5 déc\.<\/time><\/h4>/, 'un seul jour : date dans l’intertitre');
  assert.match(plain, /<li><time class="revue-res__day" datetime="2026-12-11">ven\. 11 déc\.<\/time> /, 'plusieurs jours : date en tête de ligne');
  assert.match(plain, /A \(X\)\u00a01, B \(Y\)\u00a01 <span class="revue-res__tie">\(nul\)<\/span>/);
  assert.doesNotMatch(plain, /Final|Basketball \(F\)|revue-league/, 'plus de « Final », de « (F) » ni de ligue sur chaque ligne');
  // Solutions de l'édition elle-même, imprimées sous les grilles (15 déc. 2026 : renvoyées à la prochaine revue, elles
  // manquaient dans un PDF imprimé seul, et toute la revue de la semaine du 12 déc. en était privée).
  const jeux = R.renderReviewPage(JSON.parse(fs.readFileSync('data/revue/reviews/2026-12-12-semaine.json', 'utf8')));
  assert.match(jeux, /revue-jeux[\s\S]*<section class="revue-solutions"[\s\S]*revue-sudoku--sol/, 'solutions de l’édition sous les jeux');
  assert.doesNotMatch(jeux, /revue-solutions--prev|prochaine revue/, 'plus de solutions renvoyées à l’édition suivante');
  assert.match(jeux, /<section class="revue-solutions"[\s\S]*<svg class="revue-solutions__print" viewBox="0 0 222 133"[^>]*><g transform="rotate\(180 111 66\.5\)"[\s\S]*<text class="rs-title"[^>]*>Solutions<\/text>[\s\S]*class="rs-n"/, 'solutions à l’envers dans un SVG');
  // Deux offres pour la semaine (15 déc. 2026) : le PDF Lettre dans l'ordre, et le livret complet à plier (imposé).
  const bar = R.pdfBarHtml({ id: '2026-12-12-semaine', edition: { id: 'semaine' } });
  assert.match(bar, /href="livret\.pdf"[^>]*><span class="revue-pdf__name">Livret à plier<\/span> <span class="revue-pdf__note">2 feuilles 11 × 17, recto verso</);
  assert.doesNotMatch(R.pdfBarHtml({ id: '2026-12-14-soir', edition: { id: 'soir' } }), /livret/);
  assert.match(bar, /href="livret\.pdf"[^>]*>.*?<\/a><\/li>\s*<li class="revue-pdf__hint">Recto verso, bord court[  ]; feuille 2 dans la feuille 1, plier, agrafer\./, 'mode d’emploi du livret sous le lien');
  // Menu par usage, dimensions à côté du nom (15 déc. 2026).
  assert.deepEqual([...bar.matchAll(/revue-pdf__group">([^<]+)</g)].map((m) => m[1]), ['Imprimer chez soi', 'Livret de 8 pages', 'Grand format', 'À lire sur téléphone']);
  assert.match(bar, /<summary class="revue-pdf__btn">Imprimer ou télécharger<\/summary>/);
  assert.match(bar, /href="lettre\.pdf"[^>]*><span class="revue-pdf__name">Lettre<\/span> <span class="revue-pdf__note">8½ × 11 po/);
  assert.match(bar, /href="linkedin\.pdf" download="le-radar-revue-2026-12-12-semaine-linkedin\.pdf"/);
  {
    // syncEditionPdfLinks : fichier absent → lien retiré ; groupe vide → intertitre retiré ; sans livret, pas de mode d'emploi.
    const os = require('os'), path = require('path');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'revue-sync-'));
    fs.writeFileSync(path.join(dir, 'index.html'), `<main>\n${bar}\n</main>`);
    for (const f of ['lettre.pdf', 'legal.pdf', 'a4.pdf']) fs.writeFileSync(path.join(dir, f), '%PDF');
    assert.equal(R.syncEditionPdfLinks(dir), 3);
    const out = fs.readFileSync(path.join(dir, 'index.html'), 'utf8');
    assert.deepEqual([...out.matchAll(/revue-pdf__group">([^<]+)</g)].map((m) => m[1]), ['Imprimer chez soi'], 'groupes vides retirés');
    assert.doesNotMatch(out, /revue-pdf__hint|livret|tabloid|linkedin/);
    fs.rmSync(dir, { recursive: true, force: true });
  }
  // Page des revues : les façons de lire, chacune avec son lien.
  const idx = R.renderIndexPage([
    { id: '2026-12-15-soir', day: '2026-12-15', path: 'revues/2026-12-15-soir/', edition: 'soir', datePublished: '2026-12-16T00:30:00Z', headline: 'x' },
    { id: '2026-12-12-semaine', day: '2026-12-12', path: 'revues/2026-12-12-semaine/', edition: 'semaine', datePublished: '2026-12-12T12:00:00Z', headline: 'y' },
  ]);
  assert.match(idx, /<h2 id="revue-offers-h">Lire les revues à votre façon<\/h2>/);
  assert.match(idx, /Le livret du samedi[\s\S]*?href="\.\/2026-12-12-semaine\/"/, 'livret : dernière revue de la semaine');
  assert.match(idx, /href="https:\/\/le-radar\.ca\/revues\/feed\.xml">Flux RSS des revues</);
  const pdfs = fs.readFileSync('scripts/revue/revue-pdfs.mjs', 'utf8');
  assert.match(pdfs, /imposeBooklet\(chosen\.buf\)/, 'livret imposé pour le pliage');
  assert.doesNotMatch(pdfs, /livret-cut|LIVRET_MAX_CUT/, 'livret complet : aucun article, ni météo ni radio, retiré');
  const css = fs.readFileSync('revue.css', 'utf8');
  assert.doesNotMatch(css, /revue-fit-2[^{]*revue-meteo__grid\s*\{\s*columns:\s*4/, 'plus de météo en 4 colonnes au calibrage (lignes superposées)');
  for (const rule of [/\.revue-item__qr \{ display: none !important; \}/, /\.revue-emoji \{ display: none !important; \}/, /revue-section--empty\) \{ display: none !important; \}/]) assert.match(css, rule);
  assert.doesNotMatch(css, /revue-solutions--prev|revue-jeu__next|:is\(details\.revue-solutions-box, section\.revue-solutions/, 'solutions de l’édition imprimées, plus celles de la précédente');
  assert.match(css, /\.revue-solutions__print > g \{ transform: rotate\(180deg\) !important;/, 'rotation rétablie malgré style-chrome.css');
  assert.match(css, /\.revue-flag__etudiante \{[^}]*font-weight: 700;/, '« Étudiante » en 700 : en 800 synthétique, l’accent du É disparaissait du PDF');
  assert.doesNotMatch(css, /font-weight: [89]00/, 'aucune graisse absente des polices du site');
  // Marque (logo + nom) comme au pied du site : tracée en vectoriel au pied de page, coupe titrage dans l'ours.
  assert.match(css, /@bottom-left \{[^}]*content: url\("assets\/revue-marque\.svg"\)/, 'pied de page : la marque du site, pas logo + texte');
  assert.ok(fs.existsSync('assets/revue-marque.svg') && /<path/.test(fs.readFileSync('assets/revue-marque.svg', 'utf8')), 'marque vectorielle présente');
  assert.match(css, /\.revue-colophon__brand \{[^}]*font-variation-settings: "opsz" 48;[^}]*letter-spacing: \.01em;/, 'ours : nom en coupe titrage');
  assert.match(css, /\.revue-colophon__logo \{[^}]*width: 1\.05em[^}]*margin-right: \.32em; vertical-align: -\.12em;/, 'ours : logo aux proportions du site');
  assert.match(css, /p\.revue-colophon__devise \{ font: 400 6\.3pt\/1\.35 var\(--sans\)/, 'ours : devise en Inter, pas en italique');
  assert.match(css, /h2 \+ \.revue-section__qr \+ :is\(h3\.revue-sub, h3\.revue-station\)/, 'rubrique avec QR : un seul filet sous le titre');
  assert.match(css, /\.revue-flag__ears \{[^}]*font: 600 6\.5pt\/1\.5 [^}]*padding-top: 2pt;/, 'bandeau, première ligne de la page : de l’air au-dessus, sinon l’accent du É est rogné à l’impression');
  assert.match(R.renderReviewPage(JSON.parse(fs.readFileSync('data/revue/reviews/2026-12-12-semaine.json', 'utf8'))), /Gratuit · le-radar\.ca\/revues</, 'adresse des revues : /revues');
  // Typographie française (15 déc. 2026, relecture des PDF) : espaces insécables, crédits, guillemets.
  {
    const Ty = require('../scripts/revue/revue-typo.js');
    assert.equal(Ty.frSpaces('En tête : « Titre ? » · 60 % · de 10 h 30 à 12 h ; fin !'), 'En tête\u00a0: «\u00a0Titre\u00a0?\u00a0» · 60\u00a0% · de 10\u00a0h\u00a030 à 12\u00a0h\u00a0; fin\u00a0!');
    assert.equal(Ty.frSpaces('like moss? What'), 'like moss? What', 'aucune espace ajoutée (titres anglais)');
    assert.equal(Ty.frSpacesHtml('<a href="x" title="a : b">a : b</a><style>.x :is(p){}</style>'), '<a href="x" title="a : b">a\u00a0: b</a><style>.x :is(p){}</style>', 'ni attributs ni CSS');
    assert.equal(Ty.creditFr('Photo: Cléo Clamen'), 'Photo : Cléo Clamen');
    assert.equal(Ty.creditFr('photos :Jane'), 'Photos : Jane');
    assert.equal(Ty.creditFr('Image via Pinterest'), 'Image via Pinterest');
    assert.equal(Ty.quoteInner('"It\'s great," he said. "It\'s like my favourite game, I think.'), '“It\'s great,” he said. “It\'s like my favourite game, I think.”', 'guillemet ouvert refermé');
    assert.equal(Ty.quoteInner('and so on." Then'), '“and so on.” Then', 'fermant sans ouvrant');
    const page = R.renderReviewPage(JSON.parse(fs.readFileSync('data/revue/reviews/2026-12-12-semaine.json', 'utf8')));
    const body = page.slice(page.indexOf('<main'), page.lastIndexOf('</main>')).replace(/<(script|style)[\s\S]*?<\/\1>/g, '').replace(/<[^>]+>/g, '');
    assert.doesNotMatch(body, / [:;?!»]| %|« |\d h\b/, 'plus d’espace sécable devant la ponctuation double, « % » ou « h »');
    assert.doesNotMatch(page, /<figcaption>Photo:/, 'crédits « Photo : »');
  }
  // Photos d'article (15 déc. 2026) : sur toute la colonne au-dessus du titre, plus de vignette flottée qui écrasait le titre.
  const photos = css.slice(css.indexOf("Photos d'article à l'impression"));
  assert.ok(photos.length < css.length, 'bloc des photos d’article présent');
  assert.match(photos, /\.revue-item__fig \{ float: none !important; width: 100% !important;/, 'photo sur toute la colonne');
  assert.match(photos, /\.revue-item__fig:not\(\.is-tall, \.is-strip\) img \{[^}]*aspect-ratio: 2 \/ 1;/, 'paysage 2:1 en Lettre et A4');
  assert.match(photos, /min-height: 300mm\) \{\s*:root:root \.revue-wire \.revue \.revue-item__fig:not\(\.is-tall, \.is-strip\) img \{ aspect-ratio: 16 \/ 9; \}/, 'paysage 16:9 en Légal, Tabloïd, A3');
  assert.match(photos, /\.revue-item--photo > :is\(\.revue-item__fig, \.revue-item__media, \.revue-item__title, \.revue-item__byline\) \{ break-after: avoid;/, 'photo, surtitre, titre et signature ensemble');
  assert.match(fs.readFileSync('scripts/revue/revue-pdfs.mjs', 'utf8'), /naturalHeight < 1\.15\) f\.classList\.add\('is-tall'\)/, 'photo verticale marquée is-tall');
}

// ── Mots imprimés les uns sur les autres (pdftotext -bbox) ──
{
  const w = (x0, y0, x1, y1, t) => `<word xMin="${x0}" yMin="${y0}" xMax="${x1}" yMax="${y1}">${t}</word>`;
  const page = (...words) => `<page width="792" height="1224">${words.join('')}</page>`;
  const ok = page(w(10, 10, 40, 18, 'Québec'), w(10, 19, 40, 27, 'Montréal'), w(45, 10, 60, 18, 'min'));
  assert.deepEqual(overlappingWords(`<doc>${ok}</doc>`), []);
  const bad = page(w(10, 10, 40, 18, 'Québec'), w(12, 11, 44, 19, 'Rimouski'));
  assert.equal(overlappingWords(`<doc>${ok}${bad}</doc>`)[0].page, 2);
  const lettrine = page(w(10, 10, 40, 40, 'L'), w(12, 12, 30, 20, 'e'));
  assert.deepEqual(overlappingWords(`<doc>${lettrine}</doc>`), [], 'tailles très différentes : pas un chevauchement de lignes');
  assert.deepEqual(overlappingWords(`<doc>${page(w(10, 10, 40, 18, 'LE-RADAR.ca'), w(10, 10, 40, 18, 'LE-RADAR.ca'))}</doc>`), [], 'logo : ignoré');
}

// ── Livret : ordre de cahier et imposition ──
{
  assert.deepEqual(bookletOrder(4), [[4, 1], [2, 3]]);
  assert.deepEqual(bookletOrder(3), [[null, 1], [2, 3]], 'page blanche au dos');
  assert.deepEqual(bookletOrder(8), [[8, 1], [2, 7], [6, 3], [4, 5]]);
  // PDF minimal à la manière de Chromium : xref classique, contenu compressé, ressources en ligne.
  const build = (n) => {
    const objs = [];
    const content = (k) => deflateSync(Buffer.from(`BT /F1 24 Tf 72 700 Td (Page ${k}) Tj ET`));
    objs[1] = Buffer.from('<</Type /Catalog /Pages 2 0 R>>');
    objs[2] = Buffer.from(`<</Type /Pages /Kids [${Array.from({ length: n }, (_, i) => `${4 + 2 * i} 0 R`).join(' ')}] /Count ${n}>>`);
    objs[3] = Buffer.from('<</Type /Font /Subtype /Type1 /BaseFont /Helvetica>>');
    for (let k = 1; k <= n; k++) {
      const c = content(k);
      objs[2 + 2 * k] = Buffer.from(`<</Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources <</Font <</F1 3 0 R>>>> /Contents ${3 + 2 * k} 0 R>>`);
      objs[3 + 2 * k] = Buffer.concat([Buffer.from(`<</Filter /FlateDecode /Length ${c.length}>>\nstream\n`), c, Buffer.from('\nendstream')]);
    }
    const parts = [Buffer.from('%PDF-1.4\n')];
    const off = [];
    let pos = parts[0].length;
    for (let i = 1; i < objs.length; i++) {
      off[i] = pos;
      const b = Buffer.concat([Buffer.from(`${i} 0 obj\n`), objs[i], Buffer.from('\nendobj\n')]);
      parts.push(b); pos += b.length;
    }
    const xref = `xref\n0 ${objs.length}\n0000000000 65535 f \n${off.slice(1).map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<</Size ${objs.length}\n/Root 1 0 R>>\nstartxref\n${pos}\n%%EOF`;
    return Buffer.concat([...parts, Buffer.from(xref)]);
  };
  // Objets 4, 6, 8 : pages ; 5, 7, 9 : leurs contenus.
  const src = build(3);
  const out = imposeBooklet(src);
  const s = out.toString('latin1');
  assert.ok(out.subarray(0, src.length).equals(src), 'mise à jour incrémentale : l’original intact');
  assert.equal((s.slice(src.length).match(/\/Type \/Page /g) || []).length, 2, 'une feuille : recto et verso');
  assert.match(s.slice(src.length), /\/MediaBox \[0 0 1224 792\]/, 'feuille 11 × 17 à l’italienne');
  assert.match(s.slice(src.length), /\/Prev \d+/);
  let pdftotext = true;
  try { execFileSync('pdftotext', ['-v'], { stdio: 'ignore' }); } catch { pdftotext = false; }
  if (pdftotext) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'livret-'));
    try {
      fs.writeFileSync(path.join(dir, 'l.pdf'), out);
      const bbox = execFileSync('pdftotext', ['-bbox', path.join(dir, 'l.pdf'), '-'], { encoding: 'utf8' });
      const pages = bbox.split('<page ').slice(1);
      assert.equal(pages.length, 2);
      // Mots des pages (sous la marge du haut ; la consigne du livret y occupe les 20 premiers points).
      const where = (pg, t) => Number([...pg.matchAll(/xMin="([\d.]+)" yMin="([\d.]+)"[^>]*>([^<]*)</g)].find((m) => Number(m[2]) > 30 && m[3] === t)?.[1]);
      const text = (pg) => [...pg.matchAll(/>([^<]+)<\/word>/g)].map((m) => m[1]).join(' ');
      assert.match(text(pages[0]), /Livret 1\/1 recto · recto verso, bord court/, 'consigne au recto');
      assert.match(text(pages[1]), /Livret 1\/1 verso · plier au pointillé, agrafer/, 'consigne au verso');
      // Recto : [blanche | 1] ; verso : [2 | 3].
      assert.ok(where(pages[0], '1') > 612, 'page 1 à droite du recto');
      assert.ok(where(pages[1], '2') < 612 && where(pages[1], '3') > 612, 'pages 2 et 3 au verso');
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  }
  assert.throws(() => imposeBooklet(Buffer.from('%PDF-1.4\nrien\n')), /startxref/);
  assert.deepEqual(foldNotes(2), ['Livret 1/2 recto · recto verso, bord court', 'Livret 1/2 verso · feuille 2 dans la feuille 1, plier au pointillé, agrafer', 'Livret 2/2 recto · recto verso, bord court', 'Livret 2/2 verso · feuille 2 dans la feuille 1, plier au pointillé, agrafer']);
  assert.ok(!imposeBooklet(src, { notes: false }).toString('latin1').includes('/LvF'), 'sans consignes sur demande');
}

console.log('revue-imprimeur : OK');
