// Carrousel des résultats, variante A : tous les universitaires + collégial D1, genre en toutes lettres, sigles officiels.
// Fixtures déterministes, aucun réseau, aucune donnée live.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { collectGames, weekendWindow, sportTitle, gameLine } from '../scripts/social/formats.mjs';
import {
  carouselGames, weekendCarouselModel, officialSigle, displaySide, paginateList, planPages,
  buildPageHtmls, truncateCarousel, coverLead, longWeekendLabel, coverSportEmojis, ICON_ASSET, RESULTS_TITLE, SLOGAN,
} from '../scripts/social/formats-carousel.mjs';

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
assert.equal(win.start, '2026-11-27');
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

assert.equal(officialSigle({ full: 'Cégep Ahuntsic', name: 'Era' }, 'collegial'), '');

const model = weekendCarouselModel({ teams, fetchedAt: '2026-11-29T18:00:00-05:00' }, now, { prepare: { fromHour: 20 } });
assert.match(longWeekendLabel(model.window.start, model.window.end), /novembre 2026/);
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
  assert.match(html, /Chez les Carabins/);
  assert.match(built.pages[0].html, new RegExp(RESULTS_TITLE));
  assert.match(built.pages[0].html, /ICON_SRC/, 'logo officiel dans l’en-tête');
  assert.match(built.pages[0].html, /Sport étudiant/);
  assert.match(built.pages[0].html, new RegExp(SLOGAN.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  assert.ok(!/cover-bg|cover-shade/.test(built.pages[0].html), size + ' : pas d’affiche assombrie');
  assert.match(built.pages[0].html, /class="cover-mark"/, size + ' : antenne du logo dans la moitié basse');
  assert.match(built.pages[0].html, /🏀/, size + ' : emoji des sports présents');
  assert.match(html, /glissez/);
  assert.match(html, /Projet indépendant, sans affiliation/);
  assert.match(html, /Calendrier : U SPORTS et RSEQ/);
  assert.equal((html.match(/class="brand"><img src="ICON_SRC"/g) || []).length, built.pages.length, size + ' : logo à gauche du mot-symbole sur chaque page');
  const packed = paginateList(model.uni, model.coll, built.budget);
  assert.ok(packed.every(page => page.some(u => u.kind === 'game')));
  assert.ok(packed.every(page => {
    const games = page.filter(u => u.kind === 'game');
    const sports = page.filter(u => u.kind === 'sport');
    return games.length && (sports.length || true);
  }));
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
assert.equal((allHtml.match(/class="game"/g) || []).length, 32, '15 universitaires + 17 collégiaux D1, aucun match perdu');
const listPages = built34.pages.filter(p => p.kind === 'list');
const counts = listPages.map(p => (p.units || []).filter(u => u.kind === 'game').length);
assert.ok(counts[0] >= 5, 'première page de liste bien remplie (hockey + basketball), obtenu ' + counts[0]);
assert.ok(counts.every(n => n >= 2), 'aucune page presque vide, comptes : ' + counts.join(','));

console.log('social-formats-carousel : ok');
