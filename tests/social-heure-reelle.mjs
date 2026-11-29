// Règle commune « rien de passé à l'heure réelle de publication » (29 nov. 2026, Charles) : aucun match ni émission de radio
// annoncé s'il commence moins d'une heure après l'heure RÉELLE de publication sur chaque réseau. Données fabriquées et
// heures figées : aucun fichier vivant (sports-masthead.json, radio-schedules.json, news.json) n'est lu.
import assert from 'node:assert/strict';
import * as M from '../scripts/social/match-story-run.mjs';
import * as U from '../scripts/social/une-lib.mjs';
import { revueText } from '../scripts/social/revue-post.mjs';
import { laterVariants } from '../scripts/social/une-run.mjs';
import { upcomingOnly, firstPostMinute } from '../scripts/revue/revue-social-pick.mjs';

const day = '2026-11-29';
const at = (hhmm) => U.montrealInstant(day, hhmm); // instant (ms) d'une heure de Montréal ce jour-là
const game = (id, time, o = {}) => ({ kind: 'avenir', gameId: id, date: day, time, uni: true, sport: 'Basketball (H)', sportKey: 'basketball', teams: [{ name: 'A' + id, inst: 'X' }, { name: 'B' + id, inst: 'Y' }], verb: 'reçoit', ...o });

// ── Stories de matchs : chaque page ≈ 2 h avant son match, au plus tard 1 h avant ──
{
  assert.equal(M.STORY_LEAD_MIN, 120); assert.equal(U.MIN_LEAD_MIN, 60);
  // Cas 15 h : fini la vague du soir à 15 h pile, la page sort vers 13 h.
  const [p15] = M.schedulePages([{ m: game('g15', '15:00'), wave: 'soir' }]);
  assert.deepEqual([p15.post, p15.latest, p15.kick], ['13:00', '14:00', '15:00'], 'match de 15 h : page à 13 h, au plus tard 14 h');
  // Deux matchs de 15 h : espacés de 3 minutes (ordre Buffer), toujours plus d'une heure avant.
  assert.deepEqual(M.schedulePages([{ m: game('a', '15:00'), wave: 'soir' }, { m: game('b', '15:00'), wave: 'soir' }]).map((x) => x.post), ['13:00', '13:03']);
  // Cas 8 h 30 : la fenêtre ouvre à 7 h ; la page sort à 7 h (1 h 30 avant).
  const [p830] = M.schedulePages([{ m: game('g830', '08:30'), wave: 'matin' }], { floor: '07:00' });
  assert.deepEqual([p830.post, p830.latest], ['07:00', '07:30'], 'match de 8 h 30 : page à 7 h, au plus tard 7 h 30');
  assert.equal(M.pageTooLate(p830.latest, day, p830.post, at('07:20')), false, 'passage de 7 h 20 : encore à temps');
  assert.equal(M.pageTooLate(p830.latest, day, p830.post, at('07:31')), true, 'passage de 7 h 31 (cron en retard) : écartée');
  assert.equal(M.pageTooLate(p830.latest, day, p830.post, at('09:00')), true, 'jamais publiée à 9 h comme le 28 nov.');
  // Match de 7 h 45 : impossible de sortir une heure avant dans la fenêtre : aucune page.
  assert.deepEqual(M.schedulePages([{ m: game('g745', '07:45'), wave: 'matin' }], { floor: '07:00' }), [], 'match de 7 h 45 : pas de page');
  // Liste « Aussi aujourd'hui » : heure du plus tôt de ses matchs, sans ceux qui seraient trop proches.
  const more = { kind: 'more', date: day, wave: 'matin', items: [game('m1', '07:45'), game('m2', '10:00'), game('m3', '13:00')] };
  const [pm] = M.schedulePages([{ m: more, wave: 'matin' }], { floor: '07:00' });
  assert.equal(pm.post, '07:00'); assert.deepEqual(pm.m.items.map((x) => x.gameId), ['m2', 'm3'], 'liste : le match de 7 h 45 n’y est plus (moins d’une heure après 7 h)');
  // Régate (sans heure) : heure de la vague (9 h), comme avant.
  assert.equal(M.schedulePages([{ m: { kind: 'regatta', date: day, event: 'X' }, wave: 'matin' }])[0].post, '09:00');
  // Espacement avec les pages déjà prises dans la journée.
  assert.equal(M.schedulePages([{ m: game('t', '15:00'), wave: 'soir' }], { taken: [13 * 60, 13 * 60 + 3] })[0].post, '13:06');
  // File Buffer : une page n'y entre qu'au plus 2 h avant son heure.
  assert.equal(M.pageDue('13:00', day, at('10:59')), false); assert.equal(M.pageDue('13:00', day, at('11:00')), true);
  assert.equal(M.kickoffMin(pm.m), 10 * 60); assert.ok(Number.isNaN(M.kickoffMin({ kind: 'more', list: 'avenir', items: [game('z', '18:00')] })), 'jour sans match : listes d’autres jours, sans heure');
  // Une page écartée n'a plus rien à faire.
  assert.deepEqual(M.pendingNets({ skipped: 'trop tard', nets: {} }), []);
}

// ── TikTok « Les matchs du jour » de 16 h : seulement les matchs de 17 h et plus, nombre = rencontres montrées ──
{
  const st = {
    [`${day}:a`]: { key: `${day}:a`, image: 'a.jpg', what: 'Hockey de 14 h', kick: '14:00' },
    [`${day}:b`]: { key: `${day}:b`, image: 'b.jpg', what: 'Basket de 15 h', kick: '15:00' },
    [`${day}:c`]: { key: `${day}:c`, image: 'c.jpg', what: 'Torrents reçoit Piranhas', kick: '20:00' },
    [`${day}:d`]: { key: `${day}:d`, image: 'd.jpg', what: 'Volley de 17 h', kick: '17:00' },
    [`${day}:aussi-soir`]: { key: `${day}:aussi-soir`, image: 'e.jpg', what: 'Aussi aujourd’hui : x, y, z', kick: '18:00', count: 3 },
    [`${day}:regate-x`]: { key: `${day}:regate-x`, image: 'f.jpg', what: 'Régate', kick: '' },
    [`${day}:tard`]: { key: `${day}:tard`, image: 'g.jpg', what: 'écartée', kick: '19:00', skipped: 'trop tard' },
  };
  const k = M.tiktokMinKick(day, at('14:05'));
  assert.equal(k, 17 * 60, 'programmée pour 16 h : matchs de 17 h et plus');
  const e = M.tiktokEntries(st, day, 10, { minKick: k });
  assert.deepEqual(e.map((x) => x.image), ['c.jpg', 'd.jpg', 'e.jpg'], 'ni 14 h, ni 15 h, ni régate sans heure, ni page écartée');
  assert.equal(M.shownCount(e), 5);
  assert.match(M.tiktokCaption(day, e), /^🏟️ Les matchs du jour · dimanche 29 novembre : 5 rencontres du sport étudiant à faire défiler ➡️\nÀ ne pas manquer : Torrents reçoit Piranhas\./, 'nombre annoncé = rencontres montrées');
  // Passage tardif (16 h 40) : publié tout de suite, donc seulement 17 h 40 et plus.
  assert.equal(M.tiktokMinKick(day, at('16:40')), 17 * 60 + 40);
  assert.deepEqual(M.tiktokEntries(st, day, 10, { minKick: M.tiktokMinKick(day, at('16:40')) }).map((x) => x.image), ['c.jpg', 'e.jpg']);
}

// ── Revue : match et émission choisis pour l'heure réelle de publication de chaque réseau ──
{
  const model = {
    edition: { id: 'matin', label: 'La revue du matin', emoji: '☀️', day }, url: `https://le-radar.ca/revues/${day}-matin/`, datePublished: `${day}T12:45:00Z`,
    items: [{ title: 'Un article', source: 'Le Club-École', link: 'https://x/1' }], totalItems: 1,
    sports: { results: [], next: [game('h14', '14:00', { sport: 'Hockey (F)', teams: [{ name: 'Stingers', inst: 'Concordia' }, { name: 'Carabins', inst: 'UdeM' }], when: 'dim. 29 nov. · 14 h' }), game('v1230', '12:30', { when: 'x' })] },
    radio: [{ station: 'CISM 89,3', shows: [{ title: 'Par mots et par vaux', start: '07:00', end: '08:00', when: '7 h à 8 h' }, { title: 'Effets sonores', start: '13:00', end: '14:00', when: '13 h à 14 h' }] }],
  };
  const fb = revueText('facebook', model, { limit: 1500, at: 12 * 60 }).text;
  assert.doesNotMatch(fb, /Par mots et par vaux|7 h à 8 h/, 'Facebook 12 h : l’émission de 7 h à 8 h n’est jamais annoncée (29 nov.)');
  assert.match(fb, /📻 À l’écoute : CISM 89,3 FM · Effets sonores · 13 h à 14 h/);
  assert.match(fb, /Hockey \(F\) · Stingers \(Concordia\) vs Carabins \(UdeM\)/, 'match de 14 h : assez loin');
  assert.doesNotMatch(fb, /v1230|Av1230/, 'match de 12 h 30 : trop proche de 12 h');
  const late = revueText('facebook', model, { limit: 1500, at: 13 * 60 + 30 }).text;
  assert.doesNotMatch(late, /📻|Hockey/, 'passage tardif à 13 h 30 : plus rien d’annonçable, rien d’annoncé');
  const f = upcomingOnly(model, 12 * 60);
  assert.deepEqual(f.radio[0].shows.map((s) => s.title), ['Effets sonores']); assert.deepEqual(f.sports.next.map((g) => g.gameId), ['h14']);
  assert.equal(firstPostMinute({ edition: { id: 'matin' }, datePublished: `${day}T12:45:00Z` }), 12 * 60, 'carrousel du matin : première publication à 12 h (politique)');
}

// ── La une : variantes pour les réseaux programmés plus tard (Facebook 9 h, LinkedIn 8 h 30 en semaine) ──
{
  const slot = { id: 'matin', day, key: `${day}:matin` };
  const base = { sports: { results: [], next: [] }, radio: [{ title: 'Le 120e parallèle', start: '08:00' }, { title: 'OPUS', start: '12:00' }] };
  const pick = (a) => ({ sports: base.sports, radio: base.radio.filter((r) => U.announceable(r.start, a)) });
  const v = laterVariants(slot, ['bluesky', 'facebook', 'threads'], at('07:40'), pick, { sports: base.sports, radio: pick(U.pubMinutes(day, '', at('07:40'))).radio });
  // 7 h 40 : 8 h est déjà trop proche : Facebook (9 h) garde la radio de base, aucune variante inutile ;
  // Threads (11 h 30) : OPUS (12 h) devient trop proche, donc une variante sans radio.
  assert.deepEqual(v.map((x) => [x.hhmm, x.nets.join('+'), x.radio.length]), [['11:30', 'threads', 0]]);
  const v2 = laterVariants(slot, ['bluesky', 'facebook', 'threads'], at('07:40'), pick, base);
  assert.deepEqual(v2.map((x) => [x.hhmm, x.nets.join('+'), x.radio.map((r) => r.title).join('+')]), [['09:00', 'facebook', 'OPUS'], ['11:30', 'threads', '']], 'Facebook 9 h : sans l’émission de 8 h');
}
console.log('social-heure-reelle : OK');
