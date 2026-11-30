import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const {
  currentWeekLabel,
  previousWeekLabel,
  isWeekLabelStale,
  isMondayMorningGrace,
  allowedWeekLabels,
  hasAllowedWeekLabel,
} = require('../scripts/seo-week-freshness.js');

// Dimanche soir 11 oct. 23 h 30 HE → encore la semaine du 5 octobre.
const sunday = new Date('2026-10-12T03:30:00Z');
// Lundi 12 oct. 1 h HE (heure du run RSEQ échoué) → semaine du 12.
const monday = new Date('2026-10-12T05:03:00Z');
assert.equal(currentWeekLabel(sunday), '5 octobre 2026');
assert.equal(currentWeekLabel(monday), '12 octobre 2026');
const html = '<span>Semaine du 5 octobre 2026</span>';
assert.equal(isWeekLabelStale(html, sunday), false);
assert.equal(isWeekLabelStale(html, monday), true, 'bascule du lundi détectée');
assert.equal(isWeekLabelStale('<p>sans grille</p>', monday), false);

// Grâce lundi matin : isWeekLabelStale reste strict (le bot doit rafraîchir),
// mais static-integrity tolère encore la semaine précédente jusqu'à 08 h Montréal.
assert.equal(previousWeekLabel(monday), '5 octobre 2026');
assert.equal(isMondayMorningGrace(sunday), false, 'dimanche : pas de grâce');
assert.equal(isMondayMorningGrace(monday), true, 'lundi 1 h HE : grâce (EDT)');

const monday0759Edt = new Date('2026-10-12T11:59:00Z'); // 07:59 heure avancée
const monday0800Edt = new Date('2026-10-12T12:00:00Z'); // 08:00 heure avancée
assert.equal(isMondayMorningGrace(monday0759Edt), true);
assert.equal(isMondayMorningGrace(monday0800Edt), false, '08 h pile : grâce close');
assert.deepEqual(allowedWeekLabels(monday0759Edt), ['12 octobre 2026', '5 octobre 2026']);
assert.deepEqual(allowedWeekLabels(monday0800Edt), ['12 octobre 2026']);
assert.equal(hasAllowedWeekLabel(html, monday0759Edt), true, 'semaine précédente encore acceptable avant 08 h');
assert.equal(hasAllowedWeekLabel(html, monday0800Edt), false, 'semaine précédente refusée dès 08 h');
assert.equal(hasAllowedWeekLabel('<span>Semaine du 12 octobre 2026</span>', monday0759Edt), true);
assert.equal(isWeekLabelStale(html, monday0759Edt), true, 'rafraîchissement exigé même pendant la grâce');

// Lundi 30 nov. 2026 (heure normale, UTC-5) : piège constaté à 0 h 32 Montréal.
const monday0032Est = new Date('2026-11-30T05:32:00Z');
const monday0759Est = new Date('2026-11-30T12:59:00Z');
const monday0800Est = new Date('2026-11-30T13:00:00Z');
const tuesdayEst = new Date('2026-12-01T05:00:00Z');
assert.equal(currentWeekLabel(monday0032Est), '30 novembre 2026');
assert.equal(previousWeekLabel(monday0032Est), '23 novembre 2026');
assert.equal(isMondayMorningGrace(monday0032Est), true, 'lundi 0 h 32 EST : grâce');
assert.equal(isMondayMorningGrace(monday0759Est), true);
assert.equal(isMondayMorningGrace(monday0800Est), false);
assert.equal(isMondayMorningGrace(tuesdayEst), false, 'mardi : pas de grâce');
assert.deepEqual(allowedWeekLabels(monday0032Est), ['30 novembre 2026', '23 novembre 2026']);
assert.deepEqual(allowedWeekLabels(monday0800Est), ['30 novembre 2026']);
assert.deepEqual(allowedWeekLabels(tuesdayEst), ['30 novembre 2026']);
const chyz23 = '<p>Semaine du 23 novembre 2026</p>';
const chyz30 = '<p>Semaine du 30 novembre 2026</p>';
assert.equal(hasAllowedWeekLabel(chyz23, monday0032Est), true);
assert.equal(hasAllowedWeekLabel(chyz23, monday0800Est), false);
assert.equal(hasAllowedWeekLabel(chyz30, monday0032Est), true);
assert.equal(hasAllowedWeekLabel(chyz30, monday0800Est), true);
assert.equal(hasAllowedWeekLabel(chyz23, tuesdayEst), false);

console.log('seo-week-freshness: ok');
