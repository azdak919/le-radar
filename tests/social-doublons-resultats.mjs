// Anti-doublon : La une ne reprend plus un article déjà paru (identifiants durables) ; La revue et les articles seuls restent à 48 h. Résultats de la fin de semaine préparés le dimanche soir
// pour lundi 8 h (29 nov. 2026). Données fabriquées, heures figées, dossier temporaire : aucun fichier vivant n'est lu.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { recentUneKeys, recentRevueKeys, recentPublishedKeys, articleKey, DEDUP_HOURS } from '../scripts/social/selection.mjs';
import { plan } from '../scripts/social/rate-limit.mjs';
import * as U from '../scripts/social/une-lib.mjs';
import { weekendWindow, pendingSunday } from '../scripts/social/formats.mjs';
import { resultsMode, decide, netAction, BUFFER_NETS } from '../scripts/social/formats-run.mjs';
import { POLICY } from '../scripts/social/policy.mjs';

const T = (iso) => Date.parse(iso);
assert.equal(DEDUP_HOURS, 48);

// ── Le cas du 28-29 nov. : Saint-Vilien en une (X, 7 h 39), en revue (X, 12 h), puis seul sur X le 29 à 14 h 30 ──
const sv = { link: 'https://theconcordian.com/2026/11/saint-vilien-coach-stingers-football/', title: 'Paul Eddy Saint-Vilien appointed as head coach', source: 'The Concordian' };
const id = articleKey(sv);
const une = { _doc: 'x', '2026-11-28:matin': { at: '2026-11-28T12:39:42Z', ids: [id], nets: { x: {}, facebook: {} } } };
const revue = {
  '2026-11-28-matin': { at: '2026-11-28T12:18:04Z', nets: { x: { at: '2026-11-28T13:06:29Z', id: 'p1', dueAt: '2026-11-28T17:00:00Z' }, facebook: { failed: true, attempts: 1 } } },
};
const review = (rid) => (rid === '2026-11-28-matin' ? { items: [sv] } : null);
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'doublons-'));
fs.mkdirSync(path.join(root, 'data/social'), { recursive: true }); fs.mkdirSync(path.join(root, 'data/revue/reviews'), { recursive: true });
fs.writeFileSync(path.join(root, 'data/social/une-state.json'), JSON.stringify(une));
fs.writeFileSync(path.join(root, 'data/social/revue-state.json'), JSON.stringify(revue));
fs.writeFileSync(path.join(root, 'data/revue/reviews/2026-11-28-matin.json'), JSON.stringify({ items: [sv] }));
{
  const at1430 = T('2026-11-29T19:30:00Z');
  assert.equal(recentUneKeys(une, 'x', { now: at1430 }).has(id), true, '29 nov. 14 h 30 : une de la veille (31 h) encore dans la fenêtre (avant : 24 h, publié en double)');
  assert.equal(recentRevueKeys(revue, 'x', { now: at1430, review }).has(id), true, 'revue de la veille sur X');
  assert.equal(recentRevueKeys(revue, 'facebook', { now: at1430, review }).size, 0, 'revue en échec sur Facebook : rien de paru, rien d’écarté');
  assert.equal(recentRevueKeys(revue, 'threads', { now: at1430, review }).size, 0, 'autre réseau : permis');
  assert.ok(recentPublishedKeys(root, 'x', { now: at1430 }).has(id), 'articles seuls sur X : écarté le 29 nov. à 14 h 30');
  assert.ok(recentPublishedKeys(new URL(`file://${root}/`), 'x', { now: at1430 }).has(id), 'racine en URL file:');
  // Revue programmée (12 h) mais pas encore parue : déjà réservée, l'article ne part pas seul à 10 h.
  assert.ok(recentRevueKeys(revue, 'x', { now: T('2026-11-28T15:00:00Z'), review }).has(id));
  // Après 48 h (revue du 28 à 12 h → 30 nov. 12 h 01) : de nouveau permis.
  assert.equal(recentPublishedKeys(root, 'x', { now: T('2026-11-30T17:01:00Z') }).has(id), false, '48 h passées : permis');
  // Branché dans la planification des articles seuls (même `excluded` que bluesky/mastodon/tumblr/buffer-pages).
  const inPub = recentPublishedKeys(root, 'bluesky', { now: at1430 });
  assert.equal(inPub.size, 0, 'Bluesky n’avait ni la une ni la revue : permis');
  const xs = recentPublishedKeys(root, 'x', { now: at1430 });
  const items = [{ ...sv, id: sv.link, date: at1430 - 3600e3, image: 'https://x/a.jpg', excerpt: 'x'.repeat(200) }, { link: 'https://ex.org/b/', id: 'https://ex.org/b/', title: 'Autre', source: 'Le Délit', date: at1430 - 3600e3, image: 'https://x/b.jpg', excerpt: 'y'.repeat(200) }];
  const pl = plan(items, {}, { network: 'bluesky', liveSince: '2026-11-01T00:00:00Z', now: at1430, schedule: false, excluded: (it) => xs.has(articleKey(it)) });
  assert.ok(![...pl.now, ...pl.hold, ...pl.skip].some((i) => i.link === sv.link), 'exclu de la planification');
}
fs.rmSync(root, { recursive: true, force: true });

// ── La une : un article déjà paru à la une n'y revient plus, même après 48 h (30 nov. 2026, Charles) ──
{
  const art = (n, iso) => ({ source: 'Quartier Libre', institution: 'Université de Montréal', title: `Article ${n} sur la vie étudiante`, link: `https://quartierlibre.ca/a-${n}/`, author: `Autrice ${n} Tremblay`, date: iso, image: `https://quartierlibre.ca/${n}.jpg` });
  const now = T('2026-11-15T12:45:00Z'); // dimanche 15 nov., 7 h 45
  const news = { updated: '2026-11-15T12:30:00Z', items: [art(1, '2026-11-15T11:00:00Z'), art(2, '2026-11-14T22:00:00Z'), art(3, '2026-11-14T03:00:00Z')] };
  const slot = U.slotFor('matin', now);
  const ids = U.selectUne(news, slot, { now }).ids;
  assert.equal(ids.length, 3);
  // Une du vendredi 13 au soir (36 h) : hors des deux créneaux précédents, et hors des 48 h d'autrefois.
  const st = { '2026-11-13:soir': { at: '2026-11-14T00:40:00Z', ids: [ids[1]] } };
  assert.deepEqual(U.selectUne(news, slot, { now, state: st }).ids, [ids[0], ids[2]], 'une d’avant-hier soir : pas reprise');
  const old = { '2026-11-12:soir': { at: '2026-11-13T00:40:00Z', ids: [ids[1]] } };
  assert.deepEqual(U.selectUne(news, slot, { now, state: old }).ids, [ids[0], ids[2]], 'plus de 48 h : toujours exclu');
  // Identifiant conservé dans usedIds après purge des créneaux (ex. plus de 21 jours).
  const purged = { usedIds: [ids[1]] };
  assert.deepEqual(U.selectUne(news, slot, { now, state: purged }).ids, [ids[0], ids[2]], 'usedIds : pas repris');
  // Repli : plus aucun article admissible → créneau sauté, rien n'est publié.
  const allSeen = { usedIds: ids };
  const skipped = U.selectUne(news, slot, { now, state: allSeen });
  assert.equal(skipped.skip, true, 'aucun admissible : sauté');
  assert.match(skipped.why, /aucun article nouveau à la une : publication sautée/);
  assert.deepEqual(skipped.ids, []);
  assert.equal(skipped.lead, null);
}

// ── Résultats de la semaine : préparés dimanche soir, programmés dans Buffer pour lundi 8 h ──
{
  const cfg = POLICY.formats.weekend_results;
  assert.deepEqual([cfg.prepare.fromHour, cfg.prepare.mondayAt], [20, '08:00']);
  assert.deepEqual(BUFFER_NETS, ['x', 'facebook', 'linkedin']);
  // Dimanche 29 nov. 20 h 17 (HNE) : la semaine qui se termine (avant : la précédente).
  const sun = T('2026-11-30T01:17:00Z');
  assert.equal(weekendWindow(sun, { sundayFromHour: 20 }).key, '2026-11-29');
  assert.equal(weekendWindow(sun, { sundayFromHour: 20 }).start, '2026-11-23', 'lundi au dimanche');
  assert.equal(weekendWindow(sun).key, '2026-11-22', 'sans option : inchangé');
  assert.equal(weekendWindow(T('2026-11-29T17:00:00Z'), { sundayFromHour: 20 }).key, '2026-11-22', 'dimanche midi : la précédente');
  assert.deepEqual(resultsMode(cfg, sun), { mode: 'prepare', dueAt: '2026-11-30T13:00:00.000Z' }, 'dimanche 20 h 17 : programmé pour lundi 8 h (13 h UTC)');
  assert.deepEqual(resultsMode(cfg, T('2026-11-30T10:30:00Z')), { mode: 'prepare', dueAt: '2026-11-30T13:00:00.000Z' }, 'cron en retard, lundi 5 h 30 : encore pour 8 h');
  assert.deepEqual(resultsMode(cfg, T('2026-11-30T13:17:00Z')), { mode: 'now' }, 'lundi 8 h 17 : publication immédiate (filet)');
  assert.deepEqual(resultsMode(cfg, T('2026-11-29T23:00:00Z')), { mode: '' }, 'dimanche 18 h : trop tôt');
  assert.deepEqual(resultsMode(cfg, T('2026-12-01T15:00:00Z')), { mode: 'now' }, 'mardi 10 h : filet');
  assert.deepEqual(resultsMode(cfg, T('2026-12-02T15:00:00Z')), { mode: 'catchup' }, 'mercredi 10 h : filet après la fenêtre (25 déc. 2026)');
  assert.deepEqual(resultsMode(cfg, T('2026-12-03T15:00:00Z')), { mode: '' }, 'jeudi : hors fenêtre et hors filet');
  assert.equal(resultsMode(cfg, T('2026-06-01T00:30:00Z')).dueAt, '2026-06-01T12:00:00.000Z', 'heure avancée : lundi 8 h = 12 h UTC');
  // Réseaux : dimanche soir, Buffer programmé ; Bluesky et Mastodon attendent le lundi. Pas de Tumblr.
  const prep = { mode: 'prepare', dueAt: '2026-11-30T13:00:00.000Z' };
  assert.deepEqual(['x', 'facebook', 'linkedin', 'bluesky', 'mastodon'].map((n) => netAction(n, { rm: prep })), ['schedule', 'schedule', 'schedule', 'wait-monday', 'wait-monday']);
  const done = { x: { at: '2026-11-30T01:18:00Z', id: 'b1', dueAt: prep.dueAt } };
  assert.equal(netAction('x', { done, rm: { mode: 'now' } }), 'skip-done', 'lundi : X déjà programmé dimanche, jamais republié');
  assert.equal(netAction('bluesky', { done, rm: { mode: 'now' } }), 'now');
  assert.equal(netAction('x', { done: { x: { failed: true, attempts: 3 } }, rm: prep }), 'skip-failed');
  // Garde « déjà publié » et attente des matchs du dimanche.
  const base = { format: 'weekend_results', cfg: { ...cfg, publish: true }, nets: ['x', 'facebook'], now: sun, dry: false, built: { hardDoubt: [] }, key: '2026-11-29', rm: prep };
  assert.equal(decide(base), 'publication réelle autorisée.');
  assert.match(decide({ ...base, done: { x: { at: 'a' }, facebook: { at: 'b' } } }), /^déjà publié ou programmé pour la semaine du 2026-11-29/);
  assert.equal(decide({ ...base, done: { x: { at: 'a' }, facebook: { failed: true, attempts: 1 } } }), 'publication réelle autorisée.', 'un réseau en échec : réessai');
  assert.match(decide({ ...base, waiting: [{ team: 'Carabins', time: '19:00' }] }), /pas encore terminé.*Carabins 19:00.*on attend/);
  assert.match(decide({ ...base, rm: { mode: '' }, now: T('2026-11-29T23:00:00Z') }), /^hors de la fenêtre d'envoi/);
  assert.equal(decide({ ...base, dry: true }), 'essai (DRY_RUN) : aucun envoi.');
  // Matchs du dimanche encore au calendrier : bloquent la préparation, sauf fiche figée (> 5 h) et collégial (non publié).
  const teams = {
    a: { id: 'a', nickname: 'Carabins', sector: 'universitaire', nextGames: [{ gameId: 'g1', date: '2026-11-29', time: '19:00', opponentNickname: 'Rouge et Or' }, { gameId: 'g2', date: '2026-12-04', time: '19:00' }] },
    b: { id: 'b', nickname: 'Rouge et Or', sector: 'universitaire', nextGames: [{ gameId: 'autre-source-77', date: '2026-11-29', time: '19:00', opponentNickname: 'Carabins' }] },
    c: { id: 'c', nickname: 'Titans', sector: 'collegial', nextGames: [{ gameId: 'g3', date: '2026-11-29', time: '19:00' }] },
  };
  const win = { start: '2026-11-27', end: '2026-11-29', key: '2026-11-29' };
  assert.deepEqual(pendingSunday(teams, win, sun), [{ team: 'Carabins', time: '19:00' }], 'match de 19 h encore au calendrier à 20 h 17 : on attend (un seul match, vu des deux côtés)');
  assert.deepEqual(pendingSunday(teams, win, T('2026-11-30T05:30:00Z')), [], 'lundi 0 h 30 : fiche figée depuis plus de 5 h, ne bloque plus');
  assert.deepEqual(pendingSunday({ a: { ...teams.a, nextGames: [] } }, win, sun), []);
}
console.log('social-doublons-resultats : OK');
