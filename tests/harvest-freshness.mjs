#!/usr/bin/env node
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const Harvest = require(join(ROOT, 'scripts/harvest-freshness-lib.js'));

const EVENING = Date.parse('2026-09-02T22:10:00-04:00'); // 22 h 10 QC
const MORNING = Date.parse('2026-09-02T08:00:00-04:00');
const NOON = Date.parse('2026-09-02T12:30:00-04:00');

assert.equal(Harvest.torontoHour(EVENING), 22);
assert.equal(Harvest.torontoHour(MORNING), 8);
assert.equal(Harvest.slaMinutes(Harvest.FEEDS.sports, 22), 90);
assert.equal(Harvest.slaMinutes(Harvest.FEEDS.sports, 8), 360);
assert.equal(Harvest.slaMinutes(Harvest.FEEDS.news, 10), 75);
assert.equal(Harvest.slaMinutes(Harvest.FEEDS.news, 22), 720);
assert.equal(Harvest.slaMinutes(Harvest.FEEDS.radio, 3), 45);

const html = '<p class="sports-board-meta">Mise à jour <time class="sports-board-meta__time" datetime="2026-09-02T22:51:17.594Z">2 sept. 2026 · 18 h 51 HAE</time></p>';
assert.equal(Harvest.sportsHtmlStamp(html), '2026-09-02T22:51:17.594Z');
assert.equal(Harvest.sportsHtmlStamp(''), '');

const staleSports = Harvest.evaluateHarvest({
  now: EVENING,
  newsUpdated: '2026-09-03T00:27:25.409Z',
  sportsUpdated: '2026-09-02T22:51:17.594Z',
  radioUpdated: '2026-09-03T00:29:22.592Z',
  leaguesGenerated: '2026-07-30T03:06:25.171Z',
  sportsHtmlDatetime: '2026-09-02T22:51:17.594Z',
});
assert.ok(staleSports.actions.includes('sports-full'), `sports soirée rassis : ${staleSports.actions}`);
assert.ok(staleSports.actions.includes('radio'), 'radio > 45 min');
assert.ok(staleSports.actions.includes('leagues'), 'catalogue > 21 j');
assert.ok(!staleSports.actions.includes('news'), 'news nuit : 12 h de SLA');
assert.ok(!staleSports.actions.includes('sports-html'), 'HTML aligné + sports-full déjà prévu');

const htmlLag = Harvest.evaluateHarvest({
  now: NOON,
  newsUpdated: '2026-09-02T16:00:00.000Z',
  sportsUpdated: '2026-09-02T16:00:00.000Z',
  radioUpdated: '2026-09-02T16:20:00.000Z',
  leaguesGenerated: '2026-09-01T00:00:00.000Z',
  sportsHtmlDatetime: '2026-09-02T12:00:00.000Z',
});
assert.deepEqual(htmlLag.actions, ['sports-html']);

const preserved = Harvest.preserveHarvestCatalogStats(
  {
    leaguesOk: 1,
    leaguesWithTeams: 1,
    sportsCatalog: ['soccer'],
    sportsFetched: ['soccer'],
    teams: { a: 1 },
  },
  {
    leaguesOk: 109,
    leaguesWithTeams: 100,
    sportsCatalog: ['soccer', 'football'],
    sportsFetched: ['hockey', 'sailing', 'soccer'],
    sportsCovered: ['soccer', 'football', 'hockey'],
    note: 'complet',
    source: 'rseq-s1-all+spordle-hockey+sailing-qc',
    teamsPreservedOnError: 17,
  },
);
assert.equal(preserved.leaguesOk, 109);
assert.equal(preserved.leaguesWithTeams, 100);
assert.deepEqual(preserved.sportsCatalog, ['soccer', 'football']);
assert.ok(preserved.sportsFetched.includes('hockey'));
assert.equal(preserved.teamsPreservedOnError, 17);

const untouched = Harvest.preserveHarvestCatalogStats(
  { leaguesOk: 109, sportsCatalog: ['soccer'] },
  { leaguesOk: 80, sportsCatalog: ['old'] },
);
assert.equal(untouched.leaguesOk, 109, 'un crawl complet plus large n’est pas écrasé');

const yml = readFileSync(join(ROOT, '.github/workflows/guard-harvest-freshness.yml'), 'utf8');
assert.match(yml, /name: Guard Harvest Freshness/);
assert.match(yml, /10 \* \* \*/);
assert.match(yml, /guard-harvest-freshness\.js --github-output/);
assert.match(yml, /fetch-sports\.js --update/);
assert.match(yml, /generate-seo\.js --update --sports-only/);
assert.match(yml, /discover-sports\.js --update/);
assert.match(yml, /fetch-radio-nowplaying\.js --update/);
// Lot D : le guard relance Update Student News au lieu de récolter lui-même.
assert.match(yml, /gh workflow run update-news\.yml/);
assert.match(yml, /actions: write/);

const refreshStep = yml.match(
  /- name: Refresh \/sports\/ HTML from sports\.json[\s\S]*?(?=\n      - name:)/,
)?.[0] || '';
assert.match(refreshStep, /generate-seo\.js --update --sports-only/);
assert.doesNotMatch(refreshStep, /continue-on-error:\s*true/);
const validateAt = yml.indexOf('bash scripts/bot-prepush-check.sh');
const commitAt = yml.indexOf('- name: Commit catch-up');
assert.ok(validateAt >= 0 && validateAt < commitAt, 'guard : prepush HTML avant commit');
assert.match(yml.slice(0, commitAt), /git add sports\/index\.html en\/sports\/index\.html/);
const commitStep = yml.slice(commitAt);
assert.doesNotMatch(commitStep, /if:\s*always\(\)/, 'guard : commit dépend du succès generate-seo');

const fetchSports = readFileSync(join(ROOT, 'scripts/fetch-sports.js'), 'utf8');
assert.match(fetchSports, /preserveHarvestCatalogStats/);
assert.match(fetchSports, /if \(liveOnly\) \{\s*\n\s*payload = preserveHarvestCatalogStats/m);

const maintain = readFileSync(join(ROOT, 'scripts/maintain.js'), 'utf8');
// Depuis le 26 oct. 2026 : la maintenance ne refait plus le travail des
// autres bots (sports, nouvelles, radio, institutions).
for (const other of ['discover-sports', 'fetch-sports', 'fetch-news', 'discover-streams', 'discover-news-sources', 'update-institutions', 'fetch-social', 'generate-feed']) {
  assert.doesNotMatch(maintain, new RegExp(`${other}\\.js`), `hebdo : ${other} a son propre bot`);
}
assert.match(maintain, /maintain-quebec-backgrounds\.js/);
assert.doesNotMatch(maintain, /ensure-lead-images\.js/, 'hebdo : QC photos déjà dans update-news');
assert.doesNotMatch(maintain, /verify-authors\.js/, 'hebdo : QC auteurs déjà dans update-news');

const maintainYml = readFileSync(join(ROOT, '.github/workflows/maintain.yml'), 'utf8');
assert.match(maintainYml, /timeout-minutes:\s*45/);
assert.doesNotMatch(maintainYml, /news-archive\.json|news\.json|sports\.json|feed\.xml/, 'hebdo : ne publie que ses fichiers');
const maintainPrepush = maintainYml.indexOf('bash scripts/bot-prepush-check.sh');
const bankSyncAt = maintainYml.indexOf('npm run bank:sync');
const swBumpAt = maintainYml.indexOf('npm run sw:bump');
assert.ok(
  bankSyncAt >= 0 && bankSyncAt < swBumpAt && swBumpAt < maintainPrepush,
  'hebdo : bank:sync puis sw:bump avant le gate, sinon le miroir JS ou le shell divergent',
);
assert.match(maintainYml, /quebec-university-backgrounds-data\.js/);
assert.match(maintainYml, /sw-shell-lock\.json/);
// Le bump empreinte photo-bank-data.js. S'il manque au détecteur de
// changement ou au git add, le verrou part seul et le gate suivant
// (sports, fraîcheur) casse. La boucle « dirty » ne fait que décider
// d'appeler bank:sync ; elle n'a pas le verrou.
let bankCommitLists = 0;
for (const list of maintainYml.matchAll(/for f in ([^;]+); do/g)) {
  if (!list[1].includes('sw-shell-lock.json')) continue;
  bankCommitLists += 1;
  assert.match(list[1], /data\/photo-bank\.json/, 'hebdo : data/photo-bank.json suit le verrou SW');
  assert.match(list[1], /(?:^|\s)photo-bank-data\.js(?:\s|$)/, 'hebdo : photo-bank-data.js suit le verrou SW');
}
assert.equal(bankCommitLists, 2, 'hebdo : détecteur de changement et git add listent le verrou');

const discoverYml = readFileSync(join(ROOT, '.github/workflows/discover-news-sources.yml'), 'utf8');
// Lot D : la découverte ne publie que le registre, puis relance Update Student News.
assert.match(discoverYml, /gh workflow run update-news\.yml/);
assert.doesNotMatch(discoverYml, /git add[^\n]*news\.json/);

const windowSrc = readFileSync(join(ROOT, 'scripts/maintenance-window.mjs'), 'utf8');
assert.match(windowSrc, /guard-harvest-freshness\.yml/);

// Alarme news : 4 h sans publication = gardien rouge (2–4 déc. 2026, 2 jours figés).
{
  const NOW = Date.parse('2026-12-04T15:35:00-05:00');
  const base = { now: NOW, sportsUpdated: new Date(NOW).toISOString(), radioUpdated: new Date(NOW).toISOString(), leaguesGenerated: new Date(NOW).toISOString() };
  const stuck = Harvest.evaluateHarvest({ ...base, newsUpdated: '2026-12-02T19:37:14.509Z' });
  assert.deepEqual(stuck.stuck, ['news'], 'news figées 2 jours = alarme');
  const late = Harvest.evaluateHarvest({ ...base, newsUpdated: new Date(NOW - 120 * 60000).toISOString() });
  assert.ok(late.actions.includes('news') && late.stuck.length === 0, '2 h : relance, pas d’alarme');
  const night = Harvest.evaluateHarvest({ ...base, now: Date.parse('2026-12-04T03:00:00-05:00'), newsUpdated: '2026-12-03T22:00:00-05:00' });
  assert.ok(!night.actions.includes('news') && night.stuck.includes('news'), 'nuit : 5 h sans battement = alarme même sous le SLA de 12 h');
}
const guardYml = readFileSync(join(ROOT, '.github/workflows/guard-harvest-freshness.yml'), 'utf8');
assert.match(guardYml, /steps\.eval\.outputs\.stuck != ''[\s\S]*exit 1/, 'gardien : rouge quand une récolte est bloquée');

console.log('OK harvest-freshness');
