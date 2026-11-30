// Carte « À écouter ce soir » : nom de l’émission en premier, ligne de station officielle en dessous.
import assert from 'node:assert/strict';
import { stationLine, listenHtml, LISTEN_TITLE } from '../scripts/social/formats-listen.mjs';

assert.equal(stationLine({ station: 'chyz', name: 'CHYZ 94,3' }), 'CHYZ 94,3 FM · Québec');
assert.equal(stationLine({ station: 'cism', name: 'CISM 89,3' }), 'CISM 89,3 FM · Montréal');
assert.equal(stationLine({ station: 'cjlo', name: 'CJLO 1690AM' }), 'CJLO 1690 AM · Montréal');
assert.equal(stationLine({ station: 'ckut', name: 'CKUT 90,3' }), 'CKUT 90,3 FM · Montréal');
assert.equal(stationLine({ station: 'cfak', name: 'CFAK 88,3' }), 'CFAK 88,3 FM · Sherbrooke');

const model = { shows: [
  { station: 'chyz', name: 'CHYZ 94,3', title: 'Le studio ouvert', start: '20:00' },
  { station: 'cjlo', name: 'CJLO 1690AM', title: 'Off the Record', start: '21:00' },
] };
for (const size of ['3x4', '4x5']) {
  const html = listenHtml(model, size);
  const titleAt = html.indexOf('Le studio ouvert');
  const stationAt = html.indexOf('CHYZ 94,3 FM · Québec');
  const timeAt = html.indexOf('20 h');
  assert.ok(titleAt > 0 && stationAt > titleAt, size + ' : le titre précède la station');
  assert.ok(timeAt > stationAt || html.includes('20 h'), size + ' : heure présente');
  assert.match(html, /Source Serif 4/);
  assert.match(html, new RegExp(LISTEN_TITLE));
  assert.match(html, /CJLO 1690 AM · Montréal/);
  assert.ok(!html.includes('1690AM ·'), 'espace dans 1690 AM');
}
console.log('social-formats-listen : ok');
