// Carrousel des résultats, variante A : tous les universitaires + collégial D1, genre en toutes lettres, sigles officiels.
// Fixtures déterministes, aucun réseau, aucune donnée live.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { collectGames, weekendWindow, sportTitle, gameLine } from '../scripts/social/formats.mjs';
import {
  carouselGames, weekendCarouselModel, officialSigle, displaySide, paginateList, planPages,
  buildPageHtmls, truncateCarousel, coverLead, longWeekendLabel, coverSportEmojis, ICON_ASSET, RESULTS_TITLE, SLOGAN,
  winnerBlipPaint, antennaMarkSvg, computeCoverContacts, tileVisual, matchPhotoForGame,
  harvestStudentSportPhotos, layoutCoverClusters, assertCoverLayoutClear, boxesOverlap, COVER_METRICS, radarCoverHtml,
  paginateTilePages, tileDate, resultTileHtml, resultTilePageCss, winnerPaint, compactSchool,
  collectRadioSportsWeek, RADIO_PAGE_TITLE, RADIO_PAGE_KICKER, radioPageHtml, carouselPublishAt, officialShowUrls, radioQrSvg, RADIO_SCHEDULE_SOURCE, RESULTS_SOURCE,
} from '../scripts/social/formats-carousel.mjs';
import {
  radioWeekWindow, stationLine, formatTime, formatRange, formatSlots,
} from '../scripts/social/radio-sports-week.mjs';
import { PHOTO_TILE_VEIL, photoTileBackground, brandColorFor } from '../scripts/social/result-tile.mjs';

const team = (x, extra = {}) => ({ sector: 'universitaire', division: null, sex: 'M', nickname: 'X', fullName: 'Université de Montréal', results: [], ...x, ...extra });
const game = (x) => ({ result: 'W', home: true, scoreFor: 1, scoreAgainst: 0, date: '2026-11-28', ...x });

const teams = {
  u1: team({ id: 'u1', sport: 'basketball', sex: 'F', registryId: 'udem', nickname: 'Carabins', fullName: 'Université de Montréal', results: [
    game({ gameId: 'b1', sport: 'basketball', opponentRegistryId: 'laval', opponentNickname: 'Rouge et Or', opponentFullName: 'Université Laval', scoreFor: 78, scoreAgainst: 64, home: true }),
  ] }),
  u2: team({ id: 'u2', sport: 'basketball', sex: 'F', registryId: 'laval', nickname: 'Rouge et Or', fullName: 'Université Laval', results: [
    game({ gameId: 'b1', sport: 'basketball', opponentRegistryId: 'udem', opponentNickname: 'Carabins', opponentFullName: 'Université de Montréal', scoreFor: 64, scoreAgainst: 78, home: false, result: 'L' }),
  ] }),
  u3: team({ id: 'u3', sport: 'volleyball', sex: 'M', registryId: 'mcgill', nickname: 'Redbirds', fullName: 'Université McGill', results: [
    game({ gameId: 'v1', sport: 'volleyball', opponentRegistryId: 'concordia', opponentNickname: 'Stingers', opponentFullName: 'Université Concordia', scoreFor: 3, scoreAgainst: 1, home: true }),
  ] }),
  u4: team({ id: 'u4', sport: 'volleyball', sex: 'M', registryId: 'concordia', nickname: 'Stingers', fullName: 'Université Concordia', results: [
    game({ gameId: 'v1', sport: 'volleyball', opponentRegistryId: 'mcgill', opponentNickname: 'Redbirds', opponentFullName: 'Université McGill', scoreFor: 1, scoreAgainst: 3, home: false, result: 'L' }),
  ] }),
  c1: team({ id: 'c1', sector: 'collegial', division: 'D1', sport: 'soccer', sex: 'F', registryId: 'ahuntsic', nickname: 'Era', fullName: 'Cégep Ahuntsic', institutionName: 'Cégep Ahuntsic', results: [
    game({ gameId: 's1', sport: 'soccer', opponentRegistryId: 'andre', opponentNickname: 'Cougars', opponentFullName: 'Cégep André-Laurendeau', scoreFor: 2, scoreAgainst: 0, home: true }),
  ] }),
  c2: team({ id: 'c2', sector: 'collegial', division: 'D2', sport: 'soccer', sex: 'F', registryId: 'other', nickname: 'Autres', fullName: 'Cégep X', results: [
    game({ gameId: 's2', sport: 'soccer', opponentRegistryId: 'y', opponentNickname: 'Y', opponentFullName: 'Cégep Y', scoreFor: 1, scoreAgainst: 0 }),
  ] }),
};

const now = Date.parse('2026-11-29T20:00:00-05:00');
const win = weekendWindow(now, { sundayFromHour: 20 });
assert.equal(win.start, '2026-11-23', 'semaine : lundi au dimanche');
assert.equal(win.end, '2026-11-29');
const { games, rejected } = collectGames(teams, win);
assert.equal(rejected.length, 0);
const { uni, coll, otherCount } = carouselGames(games);
assert.equal(uni.length, 2, 'tous les universitaires, pas le plafond texte');
assert.equal(coll.length, 1, 'seulement le D1');
assert.equal(otherCount, 1, 'D2 compté à part, pas listé');

const chez = uni.find(g => g.sport === 'basketball').chez;
assert.equal(chez, 'Chez les Carabins');

assert.equal(sportTitle('basketball', 'F'), 'Basketball féminin');
assert.equal(sportTitle('volleyball', 'M'), 'Volleyball masculin');
assert.equal(sportTitle('volleyball', 'H'), 'Volleyball masculin');
assert.ok(!/\(F\)|\(H\)|\(M\)/.test(gameLine(uni.find(g => g.sex === 'F'))));
assert.match(gameLine(uni.find(g => g.sex === 'F')), /féminin/);

assert.equal(officialSigle({ full: 'Université de Montréal' }, 'universitaire'), 'UdeM');
assert.equal(officialSigle({ full: 'Université Laval' }, 'universitaire'), 'ULaval');
assert.equal(officialSigle({ full: 'Cégep Ahuntsic', name: 'Ahuntsic' }, 'collegial'), '', 'pas de sigle inventé pour un cégep');
assert.equal(displaySide({ name: 'Carabins', full: 'Université de Montréal' }, 'universitaire').label, 'Carabins (UdeM)');
assert.equal(displaySide({ name: 'Era', full: 'Cégep Ahuntsic' }, 'collegial').label, 'Era (Ahuntsic)', 'nom court déjà dans les données, pas un sigle inventé');
assert.equal(displaySide({ nick: 'Era', name: 'Ahuntsic', full: 'Cégep Ahuntsic' }, 'collegial').label, 'Era (Ahuntsic)', 'surnom + nom court (sortie de collectGames)');
assert.equal(compactSchool('Champlain College Lennoxville'), 'Champlain Lennoxville');
assert.equal(compactSchool('Champlain College Saint-Lambert'), 'Champlain Saint-Lambert');
assert.equal(compactSchool('John Abbott College'), 'John Abbott');
assert.equal(compactSchool('Dawson College'), 'Dawson');
assert.equal(displaySide({ name: 'Cougars', full: 'Champlain College Lennoxville' }, 'collegial').label, 'Cougars (Champlain Lennoxville)');
assert.equal(displaySide({ name: 'Cavaliers', full: 'Champlain College Saint-Lambert' }, 'collegial').sigle, 'Champlain Saint-Lambert');

const longOpp = {
  key: 'cham1', date: '2026-11-27', sport: 'basketball', sex: 'F', sector: 'collegial', division: 'D1',
  A: { name: 'Cavaliers', full: 'Champlain College Saint-Lambert', score: 72 },
  B: { name: 'Cougars', full: 'Champlain College Lennoxville', score: 41 },
  tie: false,
};
const longHtml = buildPageHtmls({ window: { start: '2026-11-27', end: '2026-11-29' }, uni: [], coll: [longOpp], otherCount: 0 }, '3x4')
  .pages.filter(p => p.kind === 'list').map(p => p.html).join('\n');
assert.match(longHtml, /contre Cougars \(Champlain Lennoxville\)/);
assert.doesNotMatch(longHtml, /Champlain College Lennoxville/, 'pas le nom long au complet');
assert.match(longHtml, /Champlain Saint-Lambert/);
assert.match(longHtml, /<p class="vs"/);


assert.equal(officialSigle({ full: 'Cégep Ahuntsic', name: 'Era' }, 'collegial'), '');

const model = weekendCarouselModel({ teams, fetchedAt: '2026-11-29T18:00:00-05:00' }, now, { prepare: { fromHour: 20 } });
assert.match(longWeekendLabel(model.window.start, model.window.end), /lundi 23 au dimanche 29 novembre 2026/);
assert.match(coverLead(model), /2 résultats U SPORTS et 1 résultat RSEQ collégial D1/);
assert.match(coverLead(model), /le-radar\.ca\/sports/);
assert.deepEqual(coverSportEmojis(model), ['🏀', '🏐', '⚽'], 'emojis officiels, ordre de poids, sports présents seulement');
assert.deepEqual(coverSportEmojis({ uni: [{ sport: 'hockey' }], coll: [{ sport: 'hockey' }, { sport: 'basketball' }] }), ['🏒', '🏀']);


for (const size of ['3x4', '4x5']) {
  const built = buildPageHtmls(model, size);
  assert.equal(built.pages[0].kind, 'cover');
  assert.equal(built.pages[built.pages.length - 1].kind, 'finale');
  assert.ok(built.pages.length >= 3);
  const html = built.pages.map(p => p.html).join('\n');
  assert.match(html, /Basketball féminin/);
  assert.match(html, /Volleyball masculin/);
  assert.ok(!/\(F\)|\(H\)|\(M\)/.test(html), size + ' : plus de (F)/(H)/(M)');
  assert.match(html, /Carabins \(UdeM\)/);
  assert.doesNotMatch(html, /Chez les/, size + ' : plus de « Chez les … » sur les tuiles');
  assert.match(html, /contre /);
  assert.match(html, /class="tile"/);
  assert.match(html, /tile-page/);
  assert.match(html, /class="when"/);
  assert.match(built.pages[0].html, new RegExp(RESULTS_TITLE));
  assert.match(built.pages[0].html, /ICON_SRC/, 'logo officiel dans l’en-tête');
  assert.match(built.pages[built.pages.length - 1].html, new RegExp(SLOGAN.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  assert.ok(!/cover-bg|cover-shade/.test(built.pages[0].html), size + ' : pas d’affiche assombrie');
  assert.match(built.pages[0].html, /class="antenna"/, size + ' : antenne du logo, émetteur conservé');
  assert.match(built.pages[0].html, /ANTENNA_MARK_SVG/, size + ' : pictogramme officiel (barres grasses retirées au rendu)');
  assert.match(built.pages[0].html, /class="when-top"/, size + ' : date renforcée');
  assert.match(built.pages[0].html, /radar-cover/, size + ' : couverture radar');
  assert.match(built.pages[0].html, /Résultats<br\/>de la<br\/>semaine/, size + ' : titre semaine');
  assert.match(built.pages[0].html, /Carabins \(UdeM\)/, size + ' : sigle sous les équipes en couverture');
  assert.match(built.pages[0].html, /font: 700 124px/, size + ' : scores nettement plus gros');
  assert.match(built.pages[0].html, /\.radar-cover \.contact p \{ margin: 0; \}/, size + ' : pas de marge parasite sous le score');
  assert.match(built.pages[0].html, /class="contact-text"/, size + ' : masque d’encre derrière le texte');
  assert.match(built.pages[0].html, /box-shadow: 0 0 0 16px/, size + ' : marge du masque sous les ondes');
  assert.match(built.pages[0].html, /column-gap: 20px/, size + ' : écart fixe point–texte');
  assert.match(built.pages[0].html, /class="k-emo"/, size + ' : emoji de sport isolé du H');
  assert.match(html, /\.tile-page \.head h1 \{[^}]*gap: 0;/, size + ' : un espace normal entre emoji et titre');
  assert.match(html, /padding-inline-end: 0\.2em/, size + ' : dégagement du glyphe, pas 40 px');
  assert.match(built.pages[0].html, /ms-foot-ink/);
  assert.match(html, /glissez/);
  assert.match(html, /Projet indépendant, sans affiliation/);
  assert.match(html, /Résultats : U SPORTS et RSEQ/);
  assert.match(html, /Le Réseau Académique de Découverte et d’Agrégation de Ressources/);
  assert.match(html, /class="sport-emo"/);
  assert.equal((html.match(/class="brand"><img src="ICON_SRC"/g) || []).length, built.pages.length, size + ' : logo à gauche du mot-symbole sur chaque page');
  const packed = paginateTilePages(model.uni, model.coll);
  assert.ok(packed.every(page => page.games && page.games.length), size + ' : chaque page a des tuiles');
  assert.ok(packed.every(page => page.layout && page.emoji && page.level), size + ' : page de tuiles typée');
}

assert.deepEqual(truncateCarousel(['c', '2', '3', '4', '5', 'f'], 4), ['c', '2', '3', 'f']);
assert.deepEqual(truncateCarousel(['c', '2', 'f'], 4), ['c', '2', 'f']);
assert.deepEqual(truncateCarousel(['c', '2', '3', 'f'], 2), ['c', 'f']);

const icon = readFileSync(new URL('../' + ICON_ASSET, import.meta.url));
assert.ok(icon.length > 1_000, 'logo officiel présent');

// planPages : 3:4 plus haut que 4:5
assert.ok(planPages(model, '3x4').budget > planPages(model, '4x5').budget);


// Remplissage variante A : 15 universitaires + 17 collégiaux D1, hockey compris, ~8–10 pages en 3:4.
const mk = (sector, division, sport, sex, date, aName, aFull, aScore, bName, bFull, bScore, chez, key) => ({
  key, date, sport, sex, sector, division, home: true, chez,
  A: { name: aName, full: aFull, score: aScore },
  B: { name: bName, full: bFull, score: bScore },
  tie: aScore === bScore,
});
const packUni = [
  mk('universitaire', null, 'hockey', 'F', '2026-11-27', 'Carabins', 'Université de Montréal', 3, 'Stingers', 'Université Concordia', 2, 'Chez les Carabins', 'h1'),
  mk('universitaire', null, 'hockey', 'F', '2026-11-29', 'Carabins', 'Université de Montréal', 2, 'Stingers', 'Université Concordia', 1, 'Chez les Stingers', 'h2'),
  mk('universitaire', null, 'hockey', 'F', '2026-11-29', 'Martlets', 'Université McGill', 5, 'Rouge et Or', 'Université Laval', 4, 'Chez les Rouge et Or', 'h3'),
  mk('universitaire', null, 'basketball', 'F', '2026-11-28', 'Stingers', 'Université Concordia', 69, 'Gaiters', "Bishop's University", 61, 'Chez les Stingers', 'bf1'),
  mk('universitaire', null, 'basketball', 'F', '2026-11-29', 'Rouge et Or', 'Université Laval', 77, 'Citadins', "Université du Québec à Montréal", 50, 'Chez les Citadins', 'bf2'),
  mk('universitaire', null, 'basketball', 'M', '2026-11-28', 'Stingers', 'Université Concordia', 80, 'Gaiters', "Bishop's University", 70, 'Chez les Stingers', 'bm1'),
  mk('universitaire', null, 'basketball', 'M', '2026-11-29', 'Citadins', "Université du Québec à Montréal", 72, 'Rouge et Or', 'Université Laval', 68, 'Chez les Citadins', 'bm2'),
];
// 8 other uni volleyball to reach 15
for (let i = 0; i < 5; i++) packUni.push(mk('universitaire', null, 'volleyball', 'F', '2026-11-27', 'Équipe A' + i, 'Université de Montréal', 3, 'Équipe B' + i, 'Université Laval', 1, 'Chez les Carabins', 'vf' + i));
for (let i = 0; i < 3; i++) packUni.push(mk('universitaire', null, 'volleyball', 'M', '2026-11-28', 'Équipe C' + i, 'Université McGill', 3, 'Équipe D' + i, 'Université Concordia', 0, 'Chez les Redbirds', 'vm' + i));
const packColl = [];
for (let i = 0; i < 7; i++) packColl.push(mk('collegial', 'D1', 'basketball', 'M', '2026-11-28', 'Club M' + i, 'Cégep X', 80, 'Visiteur M' + i, 'Cégep Y', 70, 'Chez les Club M' + i, 'cbm' + i));
for (let i = 0; i < 4; i++) packColl.push(mk('collegial', 'D1', 'basketball', 'F', '2026-11-28', 'Club F' + i, 'Cégep X', 70, 'Visiteur F' + i, 'Cégep Y', 60, 'Chez les Club F' + i, 'cbf' + i));
for (let i = 0; i < 4; i++) packColl.push(mk('collegial', 'D1', 'volleyball', 'F', '2026-11-27', 'Volley F' + i, 'Cégep X', 3, 'Visiteur VF' + i, 'Cégep Y', 1, 'Chez les Volley F' + i, 'cvf' + i));
for (let i = 0; i < 2; i++) packColl.push(mk('collegial', 'D1', 'volleyball', 'M', '2026-11-27', 'Volley M' + i, 'Cégep X', 3, 'Visiteur VM' + i, 'Cégep Y', 0, 'Chez les Volley M' + i, 'cvm' + i));
assert.equal(packUni.length, 15);
assert.equal(packColl.length, 17);
const packedModel = { window: { start: '2026-11-27', end: '2026-11-29' }, uni: packUni, coll: packColl, otherCount: 0 };
const built34 = buildPageHtmls(packedModel, '3x4');
assert.ok(built34.total >= 8 && built34.total <= 10, '3:4 : 8 à 10 pages au total, obtenu ' + built34.total);
const allHtml = built34.pages.map(p => p.html).join('\n');
assert.match(allHtml, /Hockey féminin/, 'hockey universitaire présent');
assert.equal((allHtml.match(/<article class="tile/g) || []).length, 32, '15 universitaires + 17 collégiaux D1, aucun match perdu');
assert.doesNotMatch(allHtml, /Chez les/, 'tuiles : pas de « Chez les … »');
assert.match(allHtml, /contre Stingers \(Concordia\)/);
assert.match(allHtml, /contre Rouge et Or \(ULaval\)/);
const listPages = built34.pages.filter(p => p.kind === 'list');
const counts = listPages.map(p => (p.page || p).games.length);
assert.ok(listPages[0].page.sport.includes('Hockey'), 'première page de tuiles : hockey');
assert.equal(listPages[0].page.layout, 'hero2');
assert.ok(counts.every(n => n >= 2), 'aucune page presque vide, comptes : ' + counts.join(','));
assert.ok(listPages.every(p => p.page.level === 'U SPORTS' || p.page.level === 'RSEQ collégial'));
const levels = listPages.map(p => p.page.level);
assert.ok(levels.lastIndexOf('U SPORTS') < levels.indexOf('RSEQ collégial') || !levels.includes('RSEQ collégial'), 'U SPORTS avant le collégial');

console.log('social-formats-carousel : ok');


// Point radar : couleur de l’institution gagnante, lisible sur le fond encre.
const mcgill = winnerBlipPaint('#ED1B2F');
assert.equal(mcgill.fill, '#ED1B2F');
assert.equal(mcgill.lightened, false);
const uqtr = winnerBlipPaint('#006534');
assert.ok(uqtr.lightened, 'UQTR #006534 trop sombre sur #0A0A0B : éclairci');
assert.notEqual(uqtr.fill, '#006534');
assert.ok(uqtr.contrast >= 3, 'contraste du point UQTR ' + uqtr.contrast);
assert.equal(uqtr.official, '#006534');
assert.equal(uqtr.ring.toLowerCase(), '#faf8f4');


// Couverture radar : pas de barres grasses, contacts selon la règle d’écart.
const rawMark = '<svg xmlns="http://www.w3.org/2000/svg"><path fill="#99AAB5" d="M0"/><path fill="#FFAC33" d="M1"/><path fill="#FFAC33" d="M2"/><path fill="#CCD6DD" d="M3"/></svg>';
const stripped = antennaMarkSvg(rawMark);
assert.match(stripped, /class="antenna-mark"/);
assert.ok(!/FFAC33/.test(stripped), 'barres orange du logo retirées');
assert.match(stripped, /99AAB5/);
assert.match(stripped, /CCD6DD/);

const contacts = computeCoverContacts([
  { date: '2026-11-29', sport: 'hockey', sex: 'F', sector: 'universitaire', A: { name: 'Martlets', full: 'Université McGill', score: 5 }, B: { name: 'Rouge et Or', full: 'Université Laval', score: 4 } },
  { date: '2026-11-27', sport: 'hockey', sex: 'F', sector: 'universitaire', A: { name: 'Carabins', full: 'Université de Montréal', score: 3 }, B: { name: 'Stingers', full: 'Université Concordia', score: 2 } },
  { date: '2026-11-29', sport: 'basketball', sex: 'M', sector: 'universitaire', A: { name: 'Rouge et Or', full: 'Université Laval', score: 87 }, B: { name: 'Citadins', full: 'Université du Québec à Montréal', score: 84 } },
]);
assert.equal(contacts[0].A.name, 'Martlets', 'hockey : plus petit écart à date égale, ici 5–4 le 29');
assert.ok(contacts.some(g => g.sport === 'basketball' && g.A.score === 87));

// Photo du même match seulement ; sinon aplat.
const photos = [{
  date: '2026-11-27', sport: 'hockey', title: 'Courtney Rice and the Stingers defeat the Gaiters',
  url: 'https://theconcordian.com/2026/11/stingers-defeat-gaiters-womens-hockey/',
  imageUrl: 'https://theconcordian.com/photo.jpg',
  creator: 'Brendan Schwartz', medium: 'The Concordian',
  teams: ['Stingers', 'Gaiters'],
}];
const same = { date: '2026-11-27', sport: 'hockey', A: { name: 'Stingers', full: 'Université Concordia', score: 4 }, B: { name: 'Gaiters', full: "Bishop's University", score: 2 } };
const other = { date: '2026-11-29', sport: 'hockey', A: { name: 'Martlets', full: 'Université McGill', score: 5 }, B: { name: 'Rouge et Or', full: 'Université Laval', score: 4 } };
assert.ok(matchPhotoForGame(same, photos));
assert.equal(matchPhotoForGame(other, photos), null, 'pas la photo d’un autre match');
const visPhoto = tileVisual(same, { photos });
assert.equal(visPhoto.kind, 'photo');
assert.match(visPhoto.credit, /📸 Brendan Schwartz · The Concordian/);
const visColor = tileVisual(other, { photos });
assert.equal(visColor.kind, 'color');
assert.equal(visColor.credit, '');
assert.ok(visColor.fill, 'couleur de l’institution gagnante');


assert.equal(tileDate('2026-11-26'), '26 nov.');
const tileCss = resultTilePageCss(1080, 1440);
assert.match(tileCss, /\.tile-page \.head h1 \{[^}]*gap: 0;/, 'emoji du titre : pas de gouttière de 22 px');
assert.match(tileCss, /padding-inline-end: 0\.2em/, 'dégagement du glyphe seulement');
assert.match(tileCss, /\.tile p \{ margin: 0/, 'pas de marge 1em parasite dans la tuile');
assert.match(tileCss, /justify-content: center/);
assert.match(tileCss, /\.tile-page \.ms-foot \{[^}]*box-sizing: border-box/, 'pied sans chevauchement des tuiles');
assert.match(tileCss, /overflow-wrap: anywhere/);
assert.match(tileCss, /\.g-23 \.sc \{ font-size: 72px/);
assert.match(tileCss, /\.g-23 \.emo \{ font-size: 26px/);


// Texte sombre si le contraste sur l’aplat clair l’exige (Cégep de Thetford).
const thetfordGame = {
  date: '2026-11-27', sport: 'basketball', sex: 'F', sector: 'collegial',
  A: { name: 'Cheetahs', full: 'Cégep de Thetford', score: 80 },
  B: { name: 'Aigles', full: 'Cégep Ahuntsic', score: 70 },
};
const thetfordPaint = winnerPaint(thetfordGame);
assert.equal(thetfordPaint.fill.toUpperCase(), '#C8B884');
assert.equal(thetfordPaint.fg, '#0A0A0B', 'aplat clair : texte sombre');
const thetfordHtml = resultTileHtml({
  visual: tileVisual(thetfordGame),
  score: '80–70', winnerName: 'Cheetahs', winnerSigle: 'Thetford',
  against: 'Aigles (Ahuntsic)', date: '27 nov.',
  sportLabel: 'Basketball féminin', emoji: '🏀',
});
assert.match(thetfordHtml, /color:#0A0A0B/);
assert.doesNotMatch(thetfordHtml, /Chez les/);

// Photo du même match : voile renforcé et crédit 📸 sur la tuile.
const photoTile = resultTileHtml({
  visual: visPhoto,
  score: '4–2', winnerName: 'Stingers', winnerSigle: 'Concordia',
  against: "Gaiters (Bishop's)", date: '27 nov.',
  sportLabel: 'Hockey féminin', emoji: '🏒',
});
assert.match(photoTile, /class="tile photo"/);
assert.match(photoTile, /📸 Brendan Schwartz · The Concordian/);
assert.match(photoTile, /rgba\(10,10,11,0\.90\)/);
assert.match(photoTile, /url\(/);

const builtPhoto = buildPageHtmls({
  window: { start: '2026-11-27', end: '2026-11-29' },
  uni: [same],
  coll: [],
  otherCount: 0,
  photos,
}, '3x4');
const photoHtml = builtPhoto.pages.filter(p => p.kind === 'list').map(p => p.html).join('\n');
assert.match(photoHtml, /class="tile photo"/);
assert.match(photoHtml, /ph-credit/);
assert.match(photoHtml, /📸 Brendan Schwartz · The Concordian/);
assert.match(photoHtml, /rgba\(10,10,11,0\.90\)/);


const harvested = harvestStudentSportPhotos([
  {
    date: '2026-11-27', source: 'The Concordian', url: 'https://theconcordian.com/2026/11/stingers-defeat-gaiters-womens-hockey/',
    title: 'Courtney Rice and the Stingers defeat the Gaiters', sourceImageUrl: 'https://theconcordian.com/photo.jpg',
    sourceImageCreator: 'Brendan Schwartz', sourceImageCreditCited: true, sourceImageCreditFrom: 'article',
  },
  {
    date: '2026-11-27', source: 'Pixabay', url: 'https://example.com/x', title: 'hockey',
    sourceImageUrl: 'https://pixabay.com/x.jpg', sourceImageCreator: 'Someone', sourceImageCreditCited: true,
  },
  {
    date: '2026-11-24', source: 'The Link', url: 'https://thelinknewspaper.ca/article/1', title: 'A look ahead',
    sourceImageUrl: 'https://thelinknewspaper.ca/x.jpg', sourceImageCreator: 'Santiago Sánchez Arbouin',
    // pas de crédit cité
  },
], { seeds: [{ name: 'The Concordian', url: 'https://theconcordian.com' }, { name: 'The Link', url: 'https://thelinknewspaper.ca' }] });
assert.equal(harvested.length, 1);
assert.equal(weekendCarouselModel({ teams, news: { items: [] } }, now, { prepare: { fromHour: 20 } }).photos.length, 0, "news.json objet : pas de crash");

assert.equal(harvested[0].creator, 'Brendan Schwartz');

assert.match(PHOTO_TILE_VEIL, /rgba\(10,10,11,0\.90\)/, 'voile renforcé sous l’en-tête des tuiles photo');
assert.match(photoTileBackground('https://example.test/p.jpg', '#912338'), /0\.90/);
assert.equal(brandColorFor('Université du Québec à Montréal').color, '#0A55A0', 'UQAM : bleu officiel du réseau UQ');
assert.equal(brandColorFor('Université Concordia').color, '#912338');
assert.equal(brandColorFor('Université de Montréal').color, '#0057AC');
assert.equal(brandColorFor('Université du Québec à Trois-Rivières').color, '#006534');

// Disposition générique : aucun bloc de texte ne croise un point ni un autre bloc.
assert.equal(COVER_METRICS.blipGap, 20);
assert.equal(false, boxesOverlap({ x: 0, y: 0, w: 10, h: 10 }, { x: 10, y: 0, w: 10, h: 10 }));
assert.equal(true, boxesOverlap({ x: 0, y: 0, w: 10, h: 10 }, { x: 9, y: 0, w: 10, h: 10 }));

function layoutOf(games, w, h) {
  return layoutCoverClusters(computeCoverContacts(games), w, h);
}

const fixtureLayout34 = layoutCoverClusters(computeCoverContacts([...(model.uni || []), ...(model.coll || [])]), 1080, 1440);
assertCoverLayoutClear(fixtureLayout34);
assertCoverLayoutClear(layoutCoverClusters(computeCoverContacts([...(model.uni || []), ...(model.coll || [])]), 1080, 1350));

const packedGames = [...packUni, ...packColl];
assertCoverLayoutClear(layoutOf(packedGames, 1080, 1440));
assertCoverLayoutClear(layoutOf(packedGames, 1080, 1350));

// Jeu synthétique large (scores à trois chiffres, noms longs) : pas de valeurs en dur pour une semaine donnée.
const bulky = [
  { date: '2026-01-01', sport: 'hockey', sex: 'F', sector: 'universitaire', sportLabel: 'Hockey féminin', A: { name: 'Martlets', full: 'Université McGill', score: 108 }, B: { name: 'Rouge et Or', full: 'Université Laval', score: 107 } },
  { date: '2026-01-02', sport: 'basketball', sex: 'M', sector: 'universitaire', sportLabel: 'Basketball masculin', A: { name: 'Gaiters', full: "Bishop's University", score: 99 }, B: { name: 'Citadins', full: "Université du Québec à Montréal", score: 97 } },
  { date: '2026-01-03', sport: 'volleyball', sex: 'F', sector: 'universitaire', sportLabel: 'Volleyball féminin', A: { name: 'Patriotes', full: 'Université du Québec à Trois-Rivières', score: 3 }, B: { name: 'Stingers', full: 'Université Concordia', score: 2 } },
  { date: '2026-01-04', sport: 'volleyball', sex: 'M', sector: 'universitaire', sportLabel: 'Volleyball masculin', A: { name: 'REDS', full: 'University of New Brunswick', score: 3 }, B: { name: 'Vert & Or', full: 'Université de Sherbrooke', score: 2 } },
];
const bulkyLayout = layoutOf(bulky, 1080, 1440);
assert.equal(bulkyLayout.clusters.length, 4);
assertCoverLayoutClear(bulkyLayout);
const bulkyHtml = radarCoverHtml({ uni: bulky, coll: [], window: { label: 'test' } }, 1080, 1440, { title: 'Résultats de la fin de semaine', when: 'vendredi 1 au dimanche 3 janvier 2026' });
assert.match(bulkyHtml, /Résultats<br\/>de la<br\/>fin de semaine/);
assert.match(bulkyHtml, /class="contact-text"/);
assertCoverLayoutClear(layoutCoverClusters(computeCoverContacts(bulky), 1080, 1350));

assert.equal(brandColorFor('Université de Sherbrooke').color, '#00A759', 'UdeS : vert fierté officiel');
assert.equal(brandColorFor("Bishop's University").color, '#582C83', 'Bishop’s : pourpre officiel');
assert.equal(brandColorFor('University of New Brunswick').color, '#E4002B', 'UNB : rouge Pantone 185, hexa web usuel');


// ── Page radio (liste revue + grilles) ──────────────────────────────────────
const reviewed = JSON.parse(readFileSync(new URL('../data/social/radio-sports-shows.json', import.meta.url), 'utf8'));
assert.equal(reviewed.shows.length, 6);
assert.ok(!reviewed.shows.some((s) => /rois de l['’]arène|Free Kick|Au delà du geste|North-South/i.test(s.title)));
assert.deepEqual(reviewed.shows.find((s) => s.id === 'le-terrain-sportif').stations, ['cism', 'cfak']);
assert.equal(reviewed.shows.filter((s) => s.kind === 'match').length, 2);

assert.equal(formatTime('10:00'), '10\u00A0h');
assert.equal(formatTime('10:30'), '10\u00A0h\u00A030');
assert.equal(formatTime('21:59'), '21\u00A0h\u00A059');
assert.equal(formatTime('07:00'), '7\u00A0h');
assert.equal(formatRange('20:00', '21:59'), '20\u00A0h–21\u00A0h\u00A059');
assert.equal(formatSlots([{ day: 3, start: '10:00', end: '11:00' }, { day: 5, start: '13:30', end: '15:00' }, { day: 4, start: '11:30', end: '12:30' }]),
  'mercredi 10\u00A0h–11\u00A0h, jeudi 11\u00A0h\u00A030–12\u00A0h\u00A030 et vendredi 13\u00A0h\u00A030–15\u00A0h');
assert.equal(stationLine({ fullName: 'CFAK 88,3 FM', city: 'Sherbrooke' }), 'CFAK 88,3 FM · Sherbrooke');
assert.equal(stationLine({ fullName: 'CJLO 1690 AM', city: 'Montréal' }), 'CJLO 1690 AM · Montréal');

const stationsFix = [
  { id: 'chyz', fullName: 'CHYZ 94,3 FM', city: 'Québec' },
  { id: 'cism', fullName: 'CISM 89,3 FM', city: 'Montréal' },
  { id: 'cfak', fullName: 'CFAK 88,3 FM', city: 'Sherbrooke' },
  { id: 'cjlo', fullName: 'CJLO 1690 AM', city: 'Montréal' },
];
const grid = (id, week, slots) => [id, { id, verifiedWeekOf: week, grid: slots }];
const mondayNight = Date.parse('2026-11-30T08:00:00-05:00');
assert.deepEqual(radioWeekWindow(mondayNight), { start: '2026-11-30', end: '2026-12-06', key: '2026-11-30' });
assert.deepEqual(radioWeekWindow(Date.parse('2026-11-29T20:00:00-05:00'), { sundayFromHour: 20 }), { start: '2026-11-30', end: '2026-12-06', key: '2026-11-30' });

const magazineSlots = {
  stations: Object.fromEntries([
    grid('chyz', '2026-11-23', [
      { day: 3, start: '10:00', end: '11:00', title: 'Conduite Antisportive' },
      { day: 4, start: '11:30', end: '12:30', title: 'Conduite Antisportive' },
      { day: 5, start: '13:30', end: '15:00', title: 'Conduite Antisportive' },
      { day: 0, start: '14:45', end: '17:30', title: 'Remparts de Québec' },
    ]),
    grid('cism', '2026-11-23', [
      { day: 1, start: '05:30', end: '07:00', title: 'Le terrain sportif' },
    ]),
    grid('cfak', '2026-11-23', [
      { day: 1, start: '20:00', end: '21:59', title: 'Le terrain sportif' },
    ]),
    grid('cjlo', '2026-11-23', [
      { day: 1, start: '13:00', end: '14:00', title: 'The Tommy John Show' },
      { day: 4, start: '12:00', end: '13:00', title: 'The Power Hour' },
      { day: 3, start: '12:00', end: '13:00', title: 'North-South Hockey' },
    ]),
  ]),
};

const resultsCfg = { prepare: { fromHour: 20, mondayAt: '08:00' }, hourFrom: 8, hourTo: 21 };
const instagramCfg = {
  ...resultsCfg,
  instagramSports: { hourFrom: 12, hourTo: 16, eligibleWeekdays: [1, 2] },
};
const mondayMidnight = Date.parse('2026-11-30T00:00:00-05:00');
const sundayEve = Date.parse('2026-11-29T20:30:00-05:00');

assert.equal(carouselPublishAt(sundayEve, resultsCfg), Date.parse('2026-11-30T08:00:00-05:00'),
  'dimanche soir : Buffer est programmé pour lundi 8 h, pas pour 20 h 30');
assert.equal(carouselPublishAt(sundayEve, resultsCfg, { network: 'x' }), Date.parse('2026-11-30T08:00:00-05:00'));
assert.equal(carouselPublishAt(sundayEve, instagramCfg, { network: 'instagram' }), Date.parse('2026-11-30T12:00:00-05:00'),
  'Instagram : premier moment de la fenêtre sports.hourFrom (12 h), jamais 8 h');
assert.equal(carouselPublishAt(mondayNight, resultsCfg), mondayNight,
  'lundi 8 h, envoi immédiat : on prend l’heure réelle du passage');
assert.equal(carouselPublishAt(Date.parse('2026-11-30T14:00:00-05:00'), instagramCfg, { network: 'instagram' }),
  Date.parse('2026-11-30T14:00:00-05:00'),
  'Instagram déjà dans sa fenêtre 12 h–16 h : heure réelle du passage');

const weekAll = collectRadioSportsWeek({
  list: reviewed, schedules: magazineSlots, stations: stationsFix, now: mondayNight, publishAt: mondayMidnight,
});
assert.equal(weekAll.week.start, '2026-11-30');
assert.deepEqual(weekAll.shows.map((s) => s.id), [
  'le-terrain-sportif', 'the-tommy-john-show', 'conduite-antisportive', 'the-power-hour',
], 'magazines retenus, matchs écartés si la grille n’est pas celle de la semaine couverte, North-South absent de la liste revue');
const terrainAll = weekAll.shows.find((s) => s.id === 'le-terrain-sportif');
assert.equal(terrainAll.appearances.length, 2, 'une émission, deux stations');
assert.equal(terrainAll.when.length, 2);
assert.match(terrainAll.when[0], /CISM 89,3 FM · Montréal/);
assert.match(terrainAll.when[1], /CFAK 88,3 FM · Sherbrooke/);
assert.match(terrainAll.when[0], /lundi 5\u00A0h\u00A030–7\u00A0h/);
assert.match(terrainAll.when[1], /lundi 20\u00A0h–21\u00A0h\u00A059/);
assert.equal(weekAll.shows.some((s) => s.title === 'Football du Rouge et Or'), false, 'pas de créneau : omis, horaire non inventé');
assert.equal(weekAll.shows.some((s) => /Remparts|North-South|Free Kick|rois de l/i.test(s.title)), false);

const weekA = collectRadioSportsWeek({
  list: reviewed, schedules: magazineSlots, stations: stationsFix, now: mondayNight, cfg: resultsCfg,
});
assert.equal(weekA.week.start, '2026-11-30');
assert.deepEqual(weekA.shows.map((s) => s.id), [
  'the-tommy-john-show', 'le-terrain-sportif', 'conduite-antisportive', 'the-power-hour',
], 'à 8 h, CISM 5 h 30 est écarté ; Le terrain sportif reste grâce à CFAK 20 h, après Tommy John 13 h');
const terrain = weekA.shows.find((s) => s.id === 'le-terrain-sportif');
assert.equal(terrain.appearances.length, 1, 'CISM déjà commencé à 8 h : une seule station restante');
assert.equal(terrain.when.length, 1);
assert.match(terrain.when[0], /CFAK 88,3 FM · Sherbrooke/);
assert.match(terrain.when[0], /lundi 20\u00A0h–21\u00A0h\u00A059/);
assert.ok(!terrain.when.some((w) => /CISM|5\u00A0h\u00A030/.test(w)), 'pas de plage CISM du lundi matin');

const weekPrep = collectRadioSportsWeek({
  list: reviewed, schedules: magazineSlots, stations: stationsFix, now: sundayEve, cfg: resultsCfg,
});
assert.equal(weekPrep.week.start, '2026-11-30');
assert.ok(!weekPrep.shows.find((s) => s.id === 'le-terrain-sportif').when.some((w) => /CISM/.test(w)),
  'préparation dimanche soir : on filtre comme à lundi 8 h, pas comme à 20 h 30');

const weekIg = collectRadioSportsWeek({
  list: reviewed, schedules: magazineSlots, stations: stationsFix, now: sundayEve, cfg: instagramCfg, network: 'instagram',
});
assert.ok(weekIg.shows.some((s) => s.id === 'the-tommy-john-show'), 'Tommy John à 13 h reste pour Instagram (après 12 h)');
assert.ok(weekIg.shows.some((s) => s.id === 'le-terrain-sportif'));
assert.ok(!weekIg.shows.find((s) => s.id === 'le-terrain-sportif').when.some((w) => /CISM/.test(w)));

const week14 = collectRadioSportsWeek({
  list: reviewed, schedules: magazineSlots, stations: stationsFix,
  now: Date.parse('2026-11-30T14:00:00-05:00'), cfg: resultsCfg,
});
assert.equal(week14.shows.some((s) => s.id === 'the-tommy-john-show'), false, 'à 14 h, le créneau de 13 h est déjà commencé');
assert.ok(week14.shows.some((s) => s.id === 'the-power-hour'));
assert.ok(week14.shows.some((s) => s.id === 'conduite-antisportive'));

const onlyMorning = collectRadioSportsWeek({
  list: { shows: [reviewed.shows.find((s) => s.id === 'le-terrain-sportif')] },
  schedules: { stations: { cism: magazineSlots.stations.cism } },
  stations: stationsFix,
  now: mondayNight,
  cfg: resultsCfg,
});
assert.equal(onlyMorning.shows.length, 0, 'plus aucune plage : l’émission est retirée');

const currentMatchGrid = {
  stations: {
    ...magazineSlots.stations,
    chyz: {
      ...magazineSlots.stations.chyz,
      verifiedWeekOf: '2026-11-30',
      grid: [
        ...magazineSlots.stations.chyz.grid,
        { day: 6, start: '14:30', end: '18:30', title: 'Football du Rouge et Or' },
      ],
    },
  },
};
const weekB = collectRadioSportsWeek({
  list: reviewed, schedules: currentMatchGrid, stations: stationsFix, now: mondayNight,
});
assert.ok(weekB.shows.some((s) => s.id === 'remparts-de-quebec'));
assert.ok(weekB.shows.some((s) => s.id === 'football-du-rouge-et-or'));
assert.match(weekB.shows.find((s) => s.id === 'remparts-de-quebec').sport, /Hockey junior majeur/);
assert.match(weekB.shows.find((s) => s.id === 'football-du-rouge-et-or').when.join(' '), /samedi 14\u00A0h\u00A030–18\u00A0h\u00A030/);

const emptyWeek = collectRadioSportsWeek({
  list: reviewed,
  schedules: { stations: { chyz: { verifiedWeekOf: '2026-11-23', grid: [{ day: 1, start: '08:00', end: '10:00', title: 'Lundi Indie' }] } } },
  stations: stationsFix,
  now: mondayNight,
});
assert.equal(emptyWeek.shows.length, 0);

const radioModel = {
  window: { start: '2026-11-23', end: '2026-11-29' },
  uni: [uni[0]],
  coll: [],
  otherCount: 0,
  photos: [],
  radio: weekA,
};
const radioBuilt = buildPageHtmls(radioModel, '3x4');
const kinds = radioBuilt.pages.map((p) => p.kind);
assert.deepEqual(kinds, ['cover', 'list', 'radio', 'finale']);
assert.equal(radioBuilt.total, 4);
const radioHtml = radioBuilt.pages.find((p) => p.kind === 'radio').html;
assert.equal(RADIO_PAGE_TITLE, 'Sur les ondes des radios étudiantes');
assert.equal(RADIO_PAGE_KICKER, 'Émissions sportives');
assert.match(radioHtml, /Sur les ondes des radios étudiantes/);
assert.match(radioHtml, /Émissions sportives/);
assert.ok(!/Radios étudiantes/.test(radioHtml), 'surtitre : pas de répétition de « radios étudiantes »');
assert.match(radioHtml, /📻<\/span> <span class="ttl">/, 'espace normale entre l’emoji et le titre');
assert.ok(!/Les émissions sportives de la semaine dans les radios étudiantes/.test(radioHtml));

assert.match(radioHtml, /Conduite Antisportive/);
assert.match(radioHtml, /Le terrain sportif/);
assert.ok(!/CISM 89,3 FM · Montréal/.test(radioHtml), 'CISM 5 h 30 omis à 8 h');
assert.match(radioHtml, /CFAK 88,3 FM · Sherbrooke/);
assert.match(radioHtml, /The Tommy John Show/);
assert.match(radioHtml, /The Power Hour/);
assert.match(radioHtml, /Football américain/);
assert.match(radioHtml, /Actualité sportive/);
assert.ok(!/\(F\)|\(H\)|\(M\)/.test(radioHtml));
assert.ok(!/Remparts|Football du Rouge|rois de l|Free Kick|Au delà|North-South|logo.*universit|assets\/logos\/stations/i.test(radioHtml));
assert.match(radioHtml, /lundi 30 novembre au dimanche 6 décembre 2026/, 'dates de la semaine à venir, pas de la semaine des résultats');
assert.match(radioHtml, /ms-foot/);
assert.match(radioHtml, /Horaires : grilles officielles des stations\./);
assert.ok(!/Résultats : U SPORTS et RSEQ\./.test(radioHtml), 'le pied radio n’utilise pas la mention des résultats');
assert.equal(RADIO_SCHEDULE_SOURCE, 'Horaires : grilles officielles des stations.');
assert.equal(RESULTS_SOURCE, 'Résultats : U SPORTS et RSEQ.');
const listHtml = radioBuilt.pages.find((p) => p.kind === 'list').html;
const coverHtml = radioBuilt.pages.find((p) => p.kind === 'cover').html;
const finaleHtml = radioBuilt.pages.find((p) => p.kind === 'finale').html;
assert.match(listHtml, /Résultats : U SPORTS et RSEQ\./);
assert.match(coverHtml, /Résultats : U SPORTS et RSEQ\./);
assert.match(finaleHtml, /Résultats : U SPORTS et RSEQ\./);
assert.ok(!/Horaires : grilles officielles des stations\./.test(listHtml + coverHtml + finaleHtml));
assert.match(radioHtml, /ICON_SRC/, 'logo du Radar seulement');

assert.equal(officialShowUrls({ title: 'Sans fiche' }).length, 0);
assert.deepEqual(officialShowUrls({ url: 'https://www.cjlo.com/shows/the-tommy-john-show' }), ['https://www.cjlo.com/shows/the-tommy-john-show']);
assert.equal(officialShowUrls({ url: 'ftp://exemple.invalid/x' }).length, 0, 'seulement les URL https de la liste revue');
const qrTommy = radioQrSvg('https://www.cjlo.com/shows/the-tommy-john-show');
assert.match(qrTommy, /data-url="https:\/\/www\.cjlo\.com\/shows\/the-tommy-john-show"/);
assert.match(qrTommy, /fill="#fff"/);
assert.match(qrTommy, /fill="#000"/);
assert.equal(radioQrSvg(''), '');
assert.match(radioHtml, /data-url="https:\/\/www\.cjlo\.com\/shows\/the-tommy-john-show"/);
assert.match(radioHtml, /data-url="https:\/\/www\.cfak\.ca\/balados\/soccerlove\//);
assert.ok(!/data-url="https:\/\/cism893\.ca/.test(radioHtml), 'pas de QR CISM si la plage a été écartée');
assert.match(radioHtml, /class="qr-col"/);
const noQrHtml = radioPageHtml({
  title: RADIO_PAGE_TITLE,
  week: { start: '2026-11-30', end: '2026-12-06' },
  shows: [{ title: 'Sans fiche', sport: 'Actualité sportive', when: ['CHYZ 94,3 FM · Québec — mercredi 10\u00A0h–11\u00A0h'] }],
}, 1080, 1440);
assert.ok(!/class="qr"/.test(noQrHtml) && !/radio-qr/.test(noQrHtml), 'pas de QR sans URL officielle');

const noRadioBuilt = buildPageHtmls({ window: { start: '2026-11-23', end: '2026-11-29' }, uni: [uni[0]], coll: [], otherCount: 0, radio: emptyWeek }, '3x4');
assert.deepEqual(noRadioBuilt.pages.map((p) => p.kind), ['cover', 'list', 'finale'], 'page omise s’il n’y a aucune émission');

const named = (kind) => ({ kind });
const longSet = [named('cover'), named('list'), named('list'), named('list'), named('radio'), named('finale')];
assert.deepEqual(truncateCarousel(longSet, 4).map((p) => p.kind), ['cover', 'list', 'radio', 'finale'], 'troncature : on garde la page radio devant la finale');
assert.deepEqual(truncateCarousel(['c', '2', '3', '4', '5', 'f'], 4), ['c', '2', '3', 'f'], 'sans page radio, le comportement précédent reste');

console.log('social-formats-carousel radio : ok');
