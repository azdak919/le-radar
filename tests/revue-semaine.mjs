// « La revue de la semaine » (scripts/revue/revue-semaine.mjs) : samedi, porte, sélection, sport, et isolation des
// éditions quotidiennes (une revue de la semaine dans l'index ne décale ni leur période ni leur anti-doublon).
import assert from 'node:assert/strict';
import * as L from '../scripts/revue/revue-lib.mjs';
import { saturdayOf, weekDays, weekGate, pickWeekItems, weekSports, buildWeek, MAX_PER_SOURCE } from '../scripts/revue/revue-semaine.mjs';

// Samedi : le jour même, sinon le samedi précédent ; semaine = samedi précédent → vendredi.
assert.equal(saturdayOf('2026-11-28'), '2026-11-28');
assert.equal(saturdayOf('2026-12-01'), '2026-11-28');
assert.equal(saturdayOf('2026-11-27'), '2026-11-21');
assert.deepEqual([weekDays('2026-11-28')[0], weekDays('2026-11-28').at(-1)], ['2026-11-21', '2026-11-27']);

// Porte : samedi dès 7 h 45 (Montréal), une seule fois.
const sat8 = L.mtlInstant('2026-11-28', '08:00');
assert.equal(weekGate(sat8, []).due, true);
assert.equal(weekGate(sat8, []).id, '2026-11-28-semaine');
assert.equal(weekGate(L.mtlInstant('2026-11-28', '07:30'), []).due, false);
assert.equal(weekGate(L.mtlInstant('2026-11-27', '08:00'), []).due, false);
assert.equal(weekGate(sat8, [{ id: '2026-11-28-semaine' }]).due, false);

// Sélection : dédoublonnage, plafond par média, une = article mis à la une d'une revue quotidienne (avec photo).
const it = (id, source, o = {}) => ({ id, source, title: `Titre ${id}`, link: `https://x.example/${id}`, date: o.date || '2026-11-25T15:00:00.000Z', image: o.image || '', resume: o.resume || '', resumeBy: o.resume ? 'ia' : '', ...o });
const dailies = [
  { items: [it('a', 'M1', { image: 'https://le-radar.ca/assets/a.jpg', date: '2026-11-22T12:00:00.000Z' }), it('b', 'M1'), it('c', 'M1'), it('d', 'M1'), it('e', 'M2')] },
  { items: [it('f', 'M3', { image: 'https://le-radar.ca/assets/f.jpg', date: '2026-11-27T12:00:00.000Z' }), it('a', 'M1', { image: 'https://le-radar.ca/assets/a.jpg', date: '2026-11-22T12:00:00.000Z' })] },
];
const picked = pickWeekItems(dailies);
assert.equal(new Set(picked.map((x) => x.id)).size, picked.length, 'pas de doublon');
assert.ok(picked.filter((x) => x.source === 'M1').length <= MAX_PER_SOURCE, 'plafond par média');
assert.ok(['a', 'f'].includes(picked[0].id), 'une : un article mis à la une avec photo');
assert.ok(picked[0].image, 'la une a une photo');

// Sport : résultats dédoublonnés, universitaire d'abord ; matchs à partir du samedi seulement.
const sp = weekSports([
  { sports: { results: [{ key: 'r1', uni: false, date: '2026-11-26' }, { key: 'r2', uni: true, date: '2026-11-22' }], next: [] } },
  { sports: { results: [{ key: 'r1', uni: false, date: '2026-11-26' }], next: [{ key: 'n0', date: '2026-11-27' }, { key: 'n1', date: '2026-11-28' }, { key: 'n2', date: '2026-11-30' }] } },
], '2026-11-28');
assert.deepEqual(sp.results.map((r) => r.key), ['r2', 'r1']);
assert.deepEqual(sp.next.map((r) => r.key), ['n1', 'n2']);

// Modèle : édition « semaine », adresse /revues/AAAA-MM-JJ-semaine/, rien sans revue quotidienne dans la semaine.
const index = [
  { id: '2026-11-22-soir', edition: 'soir', day: '2026-11-22', datePublished: '2026-11-23T00:15:00.000Z', periodEnd: '2026-11-23T00:15:00.000Z' },
  { id: '2026-11-27-soir', edition: 'soir', day: '2026-11-27', datePublished: '2026-11-28T00:15:00.000Z', periodEnd: '2026-11-28T00:15:00.000Z' },
];
const reviews = {
  '2026-11-22-soir': { id: '2026-11-22-soir', generator: 'gabarit', items: dailies[0].items, sports: { results: [], next: [] } },
  '2026-11-27-soir': { id: '2026-11-27-soir', generator: 'gabarit', items: dailies[1].items, sports: { results: [], next: [] } },
};
const m = buildWeek({ sat: '2026-11-28', index, reviews, schedules: { stations: {} }, cfg: L.DEFAULT_CONFIG, now: sat8, published: new Date(sat8).toISOString() });
assert.equal(m.id, '2026-11-28-semaine');
assert.equal(m.edition.id, 'semaine');
assert.equal(m.path, 'revues/2026-11-28-semaine/');
assert.match(m.headline, /^La revue de la semaine du samedi 28 novembre 2026$/);
assert.match(m.intro, /^Du samedi 21 au vendredi 27 novembre, /);
assert.deepEqual(m.week.editions, ['2026-11-22-soir', '2026-11-27-soir']);
assert.equal(buildWeek({ sat: '2026-12-26', index, reviews, schedules: { stations: {} }, cfg: L.DEFAULT_CONFIG, now: sat8 }), null);

// Isolation : la revue de la semaine (periodEnd vendredi 23 h 59) ne raccourcit pas la période du samedi matin,
// et ses articles ne sont pas « déjà repris » pour les éditions quotidiennes.
const weekEntry = { id: '2026-11-28-semaine', edition: 'semaine', day: '2026-11-28', datePublished: new Date(sat8).toISOString(), periodEnd: new Date(L.mtlInstant('2026-11-27', '23:59')).toISOString(), articleIds: ['zz'] };
const matin = { ...L.EDITIONS.matin, day: '2026-11-28', key: '2026-11-28-matin' };
const at7 = L.mtlInstant('2026-11-28', '07:00');
// Vendredi soir sauté : le samedi matin recule jusqu'à la fin du vendredi matin, revue de la semaine ou pas.
const sansSoir = [{ id: '2026-11-27-matin', edition: 'matin', day: '2026-11-27', datePublished: new Date(L.mtlInstant('2026-11-27', '07:00')).toISOString(), periodEnd: new Date(L.mtlInstant('2026-11-27', '07:00')).toISOString() }];
const base = L.periodOf(matin, at7, sansSoir).start;
assert.equal(base, L.mtlInstant('2026-11-27', '07:00'), 'rattrapage du vendredi');
assert.equal(L.periodOf(matin, at7, [...sansSoir, weekEntry]).start, base, 'période du samedi matin inchangée');
assert.equal(L.covered([...index, weekEntry]).ids.has('zz'), false, 'anti-doublon quotidien inchangé');

console.log('revue-semaine : OK');
