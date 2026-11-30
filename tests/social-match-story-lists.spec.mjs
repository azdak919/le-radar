import { test, expect } from '@playwright/test';
import * as L from '../scripts/social/match-story-lib.mjs';

// Listes de matchs des stories (« Résultats récents », « À venir », « Aussi aujourd'hui ») — 30 nov. 2026, Charles :
// « Wtf c'est Ben mélangeant et illisible ». La date (« ven. 4 déc. · 20 h ») était dessinée par-dessus « Vert & Or »,
// les noms longs passaient sur deux lignes sous la date. Données réelles des deux stories publiées le 30 nov. à 9 h.
// Le test échoue si deux blocs de texte se chevauchent (boîtes de chaque ligne de texte), si un texte sort du cadre ou si
// la liste déborde, dans la story (Facebook, Instagram) et la variante TikTok.
const T = (name, inst, score) => ({ name, inst, ...(score === undefined ? {} : { score }) });
const r = (date, sport, sportKey, a, b) => ({ kind: 'resultat', date, sport, sportKey, emoji: { hockey: '🏒', basketball: '🏀', volleyball: '🏐' }[sportKey], teams: [a, b] });
const RESULTS = [
  r('2026-11-27', 'Hockey (F)', 'hockey', T('Carabins', 'UdeM', 3), T('Stingers', 'Concordia', 2)),
  r('2026-11-29', 'Hockey (F)', 'hockey', T('Carabins', 'UdeM', 2), T('Stingers', 'Concordia', 1)),
  r('2026-11-28', 'Basketball (H)', 'basketball', T('Stingers', 'Concordia', 75), T('Gaiters', 'Bishop’s', 66)),
  r('2026-11-28', 'Basketball (F)', 'basketball', T('Stingers', 'Concordia', 69), T('Gaiters', 'Bishop’s', 61)),
  r('2026-11-29', 'Basketball (F)', 'basketball', T('Rouge et Or', 'ULaval', 77), T('Citadins', 'UQAM', 50)),
  r('2026-11-29', 'Basketball (H)', 'basketball', T('Rouge et Or', 'ULaval', 87), T('Citadins', 'UQAM', 84)),
  r('2026-11-27', 'Volleyball (F)', 'volleyball', T('Carabins', 'UdeM', 3), T('Rouge et Or', 'ULaval', 1)),
  r('2026-11-27', 'Volleyball (F)', 'volleyball', T('Patriotes', 'UQTR', 3), T('Citadins', 'UQAM', 2)),
  r('2026-11-27', 'Volleyball (F)', 'volleyball', T('Vert & Or', 'UdeS', 3), T('Martlets', 'McGill', 1)),
];
const g = (date, time, sport, sportKey, a, verb, b) => ({ kind: 'avenir', date, time, sport, sportKey, verb, emoji: { hockey: '🏒', basketball: '🏀' }[sportKey], teams: [a, b] });
const UPCOMING = [
  g('2026-12-04', '20:00', 'Hockey (H)', 'hockey', T('Vert & Or', 'UdeS'), 'reçoit', T('Torrents', 'UQO')),
  g('2026-12-03', '19:30', 'Basketball (H)', 'basketball', T('Blues', 'Dawson'), 'reçoit', T('Islanders', 'John-Abbott')),
  g('2026-12-04', '18:30', 'Basketball (F)', 'basketball', T('Aigles', 'Ahuntsic'), 'visite', T('Nomades', 'Montmorency')),
  g('2026-12-04', '18:30', 'Basketball (F)', 'basketball', T('Diablos', 'Trois-Rivières'), 'visite', T('Cavaliers', 'Champlain Saint-Lambert')),
  g('2026-12-04', '18:30', 'Basketball (F)', 'basketball', T('Blues', 'Dawson'), 'visite', T('Géants', 'Saint-Jean-sur-Richelieu')),
  g('2026-12-04', '19:00', 'Basketball (H)', 'basketball', T('Lynx', 'Édouard-Montpetit'), 'reçoit', T('Dynamiques', 'Jean-de-Brébeuf')),
  g('2026-12-04', '19:00', 'Basketball (F)', 'basketball', T('Dynamiques', 'Sainte-Foy'), 'reçoit', T('Cheetahs', 'Vanier')),
  g('2026-12-04', '19:30', 'Basketball (H)', 'basketball', T('Aigles', 'Ahuntsic'), 'visite', T('Filons', 'Thetford')),
  g('2026-12-04', '20:30', 'Basketball (H)', 'basketball', T('Cavaliers', 'Champlain Saint-Lambert'), 'visite', T('Nomades', 'Montmorency')),
];
// Noms les plus longs des résultats RSEQ du 29 nov. 2026 (le perdant passait sous le pointage, 30 nov.).
const LONG_RESULTS = [
  r('2026-11-29', 'Volleyball (H)', 'volleyball', T('Cavaliers', 'Champlain Saint-Lambert', 2), T('Cyclones', 'Lanaudière à L’Assomption', 0)),
  r('2026-11-29', 'Volleyball (F)', 'volleyball', T('Bleu Marin', 'la Gaspésie et des Îles', 2), T('Panthères', 'Mérici collégial privé', 0)),
  r('2026-11-29', 'Volleyball (F)', 'volleyball', T('Portageuses', 'Rivière-du-Loup', 2), T('Bleu Marin', 'la Gaspésie et des Îles', 0)),
  r('2026-11-29', 'Volleyball (H)', 'volleyball', T('Dynamiques', 'Jean-de-Brébeuf', 2), T('Cyclones', 'Lanaudière à L’Assomption', 0)),
];
const DAY = '2026-11-30';
const pages = (items, list, title) => L.paginate(L.chronological(items, { desc: list === 'resultats' })).map((chunk, i, all) => ({ kind: 'more', list, title, date: DAY, wave: list, page: i + 1, pages: all.length, uni: false, time: '', items: chunk }));
const CASES = [
  ...pages(RESULTS, 'resultats', 'Résultats récents').map((m) => [`résultats ${m.page}/${m.pages}`, m]),
  ...pages(LONG_RESULTS, 'resultats', 'Résultats récents').map((m) => [`résultats, noms longs ${m.page}/${m.pages}`, { ...m, longs: true }]),
  ...pages(UPCOMING, 'avenir', 'À venir').map((m) => [`à venir ${m.page}/${m.pages}`, m]),
  // Jour chargé : les mêmes rencontres le même jour, en « Aussi aujourd'hui » (au plus L.MORE_MAX lignes et un renvoi).
  ['aussi aujourd’hui', { kind: 'more', date: '2026-12-04', wave: 'soir', uni: false, time: '', items: L.chronological(UPCOMING.map((x) => ({ ...x, kind: 'game', date: '2026-12-04' }))) }],
];

/** Boîtes de chaque ligne de texte visible (Range.getClientRects) et chevauchements entre blocs de texte différents. */
function audit() {
  const sp = (t) => String(t || '').replace(/\u00a0/g, ' ');
  const card = document.getElementById('card'), cr = card.getBoundingClientRect();
  const boxes = []; let id = 0;
  const walk = document.createTreeWalker(card, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    if (!n.textContent.trim()) continue;
    const cs = getComputedStyle(n.parentElement); if (cs.visibility === 'hidden' || cs.display === 'none' || Number(cs.opacity) === 0) continue;
    const rg = document.createRange(); rg.selectNodeContents(n);
    for (const b of rg.getClientRects()) if (b.width > 1 && b.height > 1) boxes.push({ id, text: n.textContent.trim().slice(0, 48), l: b.left - cr.left, t: b.top - cr.top, r: b.right - cr.left, b: b.bottom - cr.top });
    id++;
  }
  const overlaps = [];
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
    const A = boxes[i], B = boxes[j]; if (A.id === B.id) continue;
    const ox = Math.min(A.r, B.r) - Math.max(A.l, B.l), oy = Math.min(A.b, B.b) - Math.max(A.t, B.t);
    // Tolérance : l'interligne serré (1,12) fait se toucher descendantes et ascendantes de deux lignes voisines (< 30 %).
    if (ox > 2 && oy > 0.3 * Math.min(A.b - A.t, B.b - B.t)) overlaps.push(`« ${A.text} » × « ${B.text} »`);
  }
  const outside = boxes.filter((x) => x.l < -1 || x.r > cr.width + 1 || x.t < -1 || x.b > cr.height + 1).map((x) => x.text);
  const ml = card.querySelector('.ms-list');
  const team = [...card.querySelectorAll('.ms-tn')].map((e) => parseFloat(getComputedStyle(e).fontSize));
  return {
    overlaps, outside, listOverflow: ml ? ml.scrollHeight > ml.clientHeight + 1 : true, minTeamPx: Math.min(...team),
    pill: sp(card.querySelector('.ms-pill')?.textContent), heading: sp(card.querySelector('.ms-event')?.textContent), sub: sp(card.querySelector('.ms-format')?.textContent),
    days: [...card.querySelectorAll('.ms-gday')].map((e) => sp(e.textContent)), times: [...card.querySelectorAll('.ms-t')].map((e) => sp(e.textContent)),
    rows: card.querySelectorAll('.ms-row').length, extra: card.querySelector('.ms-extra')?.textContent || '',
    listTop: ml ? ml.getBoundingClientRect().top - cr.top : 0, listBottom: ml ? ml.getBoundingClientRect().bottom - cr.top : 0,
    footTop: card.querySelector('.ms-foot .ms-fmark').getBoundingClientRect().top - cr.top,
    lastRow: [...card.querySelectorAll('.ms-row, .ms-extra')].reduce((mx, e) => Math.max(mx, e.getBoundingClientRect().bottom - cr.top), 0),
  };
}

for (const format of ['match-story', 'match-tiktok']) {
  for (const [name, m] of CASES) {
    test(`liste de matchs ${format} : ${name}, aucun texte ne se chevauche @ci-critical`, async ({ page }) => {
      await page.route((u) => !u.href.startsWith('http://127.0.0.1'), (rt) => rt.abort());
      await page.setViewportSize({ width: 1080, height: 1920 });
      await page.goto('/affiches/social-une.html', { waitUntil: 'load' });
      const model = { match: L.matchStoryModel(m).match, slot: { kind: 'match' } };
      const info = await page.evaluate((x) => window.renderUne(x), { model, format });
      const a = await page.evaluate(audit);
      expect(a.overlaps, 'blocs de texte qui se chevauchent').toEqual([]);
      expect(a.outside, 'texte hors du cadre').toEqual([]);
      expect(a.listOverflow, 'liste qui déborde de sa zone').toBe(false);
      expect(info.overflow, 'débordement signalé par le gabarit').toBe(false);
      expect(a.minTeamPx, 'équipes lisibles au téléphone').toBeGreaterThanOrEqual(26);
      expect(a.lastRow, 'la liste finit au-dessus du pied').toBeLessThan(a.footTop - 8);
      expect(a.rows, 'au plus 6 matchs par image').toBeLessThanOrEqual(L.MORE_MAX);
      if (m.longs) {
        expect(a.heading).toBe('Résultats récents'); expect(a.sub).toBe('Dimanche 29 novembre');
      } else if (m.list === 'resultats') {
        expect(a.pill).toBe('Résultats'); expect(a.heading).toBe('Résultats récents');
        expect(a.sub, 'sous-titre exact (jamais « horaire du jour »)').toBe(m.page === 1 ? 'Du 28 au 29 novembre' : 'Vendredi 27 novembre');
        if (m.page === 1) expect(a.days, 'du plus récent au plus ancien').toEqual(['Dimanche 29 novembre', 'Samedi 28 novembre']);
      } else if (m.list === 'avenir') {
        expect(a.pill).toBe('À venir'); expect(a.heading).toBe('Prochains matchs');
        expect(a.sub).toBe(m.page === 1 ? 'Du 3 au 4 décembre' : 'Vendredi 4 décembre');
        if (m.page === 1) { expect(a.days, 'du plus proche au plus lointain').toEqual(['Jeudi 3 décembre', 'Vendredi 4 décembre']); expect(a.times).toEqual(['19 h 30', '18 h 30', '18 h 30', '18 h 30', '19 h']); }
        else expect(a.times).toEqual(['19 h', '19 h 30', '20 h', '20 h 30']);
      } else {
        expect(a.heading).toBe('9 autres matchs'); expect(a.sub).toBe('Horaire du jour');
        expect(a.extra).toMatch(/et 3 autres sur le.radar\.ca\/sports/);
      }
    });
  }
}

test('listes de matchs : pagination équilibrée et ordre chronologique @ci-critical', () => {
  expect(L.paginate(Array.from({ length: 9 }, (_, i) => i)).map((p) => p.length)).toEqual([5, 4]);
  expect(L.paginate(Array.from({ length: 11 }, (_, i) => i)).map((p) => p.length)).toEqual([4, 4, 3]);
  expect(L.paginate([1, 2, 3]).map((p) => p.length)).toEqual([3]);
  const res = L.chronological(RESULTS, { desc: true }).map((x) => x.date);
  expect(res).toEqual([...res].sort().reverse());
  const up = L.chronological(UPCOMING).map((x) => `${x.date} ${x.time}`);
  expect(up).toEqual([...up].sort());
  expect(L.dayRange('2026-11-28', '2026-12-01').replace(/\u00a0/g, ' ')).toBe('Du 28 novembre au 1er décembre');
});
