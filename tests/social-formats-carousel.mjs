// Carrousel des résultats, variante A : tous les universitaires + collégial D1, genre en toutes lettres, sigles officiels.
// Fixtures déterministes, aucun réseau, aucune donnée live.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { collectGames, weekendWindow, sportTitle, gameLine } from '../scripts/social/formats.mjs';
import {
  carouselGames, weekendCarouselModel, officialSigle, displaySide, paginateList, planPages,
  buildPageHtmls, truncateCarousel, coverLead, longWeekendLabel, COVER_ASSET, RESULTS_TITLE,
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

const model = weekendCarouselModel({ teams, fetchedAt: '2026-11-29T18:00:00-05:00' }, now, { prepare: { fromHour: 20 } });
assert.match(longWeekendLabel(model.window.start, model.window.end), /novembre 2026/);
assert.match(coverLead(model), /2 résultats U SPORTS et 1 résultat RSEQ collégial D1/);
assert.match(coverLead(model), /le-radar\.ca\/sports/);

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
  assert.match(built.pages[0].html, /cover-bg/);
  assert.match(html, /glissez/);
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

const kit = readFileSync(new URL('../' + COVER_ASSET, import.meta.url));
assert.ok(kit.length > 10_000, 'affiche du kit présente');

// planPages : 3:4 plus haut que 4:5
assert.ok(planPages(model, '3x4').budget > planPages(model, '4x5').budget);

console.log('social-formats-carousel : ok');
