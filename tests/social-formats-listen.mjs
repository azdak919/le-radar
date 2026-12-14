// Carte « À écouter ce soir » : nom de l’émission en premier, ligne de station officielle en dessous.
import assert from 'node:assert/strict';
import { stationLine, listenHtml, showTimeRange, longDayLabel, LISTEN_TITLE, LISTEN_URL } from '../scripts/social/formats-listen.mjs';

assert.equal(stationLine({ station: 'chyz', name: 'CHYZ 94,3' }), 'CHYZ 94,3 FM · Québec');
assert.equal(stationLine({ station: 'cism', name: 'CISM 89,3' }), 'CISM 89,3 FM · Montréal');
assert.equal(stationLine({ station: 'cjlo', name: 'CJLO 1690AM' }), 'CJLO 1690 AM · Montréal');
assert.equal(stationLine({ station: 'ckut', name: 'CKUT 90,3' }), 'CKUT 90,3 FM · Montréal');
assert.equal(stationLine({ station: 'cfak', name: 'CFAK 88,3' }), 'CFAK 88,3 FM · Sherbrooke');

assert.equal(showTimeRange({ start: '19:00', end: '20:00' }), '19 h à 20 h');
assert.equal(showTimeRange({ start: '19:00', end: '20:30' }), '19 h à 20 h 30');
assert.equal(longDayLabel('2026-11-29'), 'Dimanche 29 novembre 2026');

const model = { day: '2026-11-29', shows: [
  { station: 'chyz', name: 'CHYZ 94,3', title: 'Le studio ouvert', start: '20:00', end: '21:00' },
  { station: 'cjlo', name: 'CJLO 1690AM', title: 'Off the Record', start: '21:00', end: '22:00' },
  { station: 'cism', name: 'CISM 89,3', title: 'London café (reprise)', start: '19:00', end: '20:30' },
  { station: 'ckut', name: 'CKUT 90,3', title: 'Bluegrass Rambling', start: '19:00', end: '20:00' },
  { station: 'cfak', name: 'CFAK 88,3', title: 'En trop', start: '21:00', end: '22:00' },
] };
for (const size of ['3x4', '4x5']) {
  const html = listenHtml(model, size);
  const titleAt = html.indexOf('Le studio ouvert');
  const stationAt = html.indexOf('CHYZ 94,3 FM · Québec');
  const timeAt = html.indexOf('20 h à 21 h');
  assert.ok(titleAt > 0 && stationAt > titleAt, size + ' : le titre précède la station');
  assert.ok(timeAt > stationAt, size + ' : l’heure de début à l’heure de fin suit la station');
  assert.match(html, /Source Serif 4/);
  assert.match(html, new RegExp(LISTEN_TITLE));
  assert.match(html, /CJLO 1690 AM · Montréal/);
  assert.ok(!html.includes('1690AM ·'), 'espace dans 1690 AM');
  assert.match(html, /ICON_SRC/, 'logo dans l’en-tête');
  assert.match(html, /Dimanche 29 novembre 2026/);
  assert.match(html, /Horaires complets :/);
  assert.match(html, new RegExp(LISTEN_URL.replace('.', '\\.')));
  assert.match(html, /Projet indépendant, sans affiliation/);
  assert.ok(!html.includes('En trop'), 'au plus quatre stations');
  assert.match(html, /Bluegrass Rambling/);
  assert.match(html, /CKUT 90,3 FM · Montréal/);
  assert.match(html, /19 h à 20 h/);
}
console.log('social-formats-listen : ok');
