import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import { createRequire } from 'node:module';

// Pages sport du carrousel de la revue (Facebook, Instagram, LinkedIn en 4:5 ; TikTok en 9:16) — 30 nov. 2026, Charles :
// « Faudrait revoir aussi comment est disposé les résultats en fin de revue sur réseau sociaux ». Avant : une liste
// mêlant résultats et matchs à venir, noms coupés au milieu (« Élans / (Garneau) »), « Chez les Lions · Cégep Garneau »
// deviné pour un résultat, le reste retiré en silence. Même contrôle que les stories (tests/social-match-story-lists.spec.mjs) :
// aucun bloc de texte ne chevauche un autre, rien ne sort du cadre (ni des zones sûres TikTok), la liste ne déborde pas,
// équipes à 26 px au moins, titres et jours exacts, genre en toutes lettres. Données réelles des revues publiées.
const L = createRequire(import.meta.url)('../scripts/revue/revue-linkedin.js');
const core = createRequire(import.meta.url)('../scripts/social/match-list-core.cjs');
const rd = (id) => JSON.parse(fs.readFileSync(new URL(`../data/revue/reviews/${id}.json`, import.meta.url), 'utf8'));

// Noms les plus longs des données RSEQ du 29 nov. 2026 (revues du matin et du soir), tels quels.
const T = (name, inst, score) => ({ name, inst, ...(score === undefined ? {} : { score }) });
const res = (sport, sportKey, a, b) => ({ kind: 'resultat', date: '2026-11-29', sport, sportKey, emoji: '🏐', teams: [a, b] });
const nxt = (time, sport, sportKey, a, verb, b) => ({ kind: 'avenir', date: '2026-11-29', time, sport, sportKey, verb, emoji: '🏐', teams: [a, b] });
const LONGS = {
  ...rd('2026-11-29-matin'),
  sports: {
    results: [
      res('Volleyball (H)', 'volleyball', T('Cavaliers', 'Champlain Saint-Lambert', 2), T('Cyclones', 'Lanaudière à L’Assomption', 0)),
      res('Volleyball (F)', 'volleyball', T('Bleu Marin', 'la Gaspésie et des Îles', 2), T('Panthères', 'Mérici collégial privé', 0)),
      res('Volleyball (F)', 'volleyball', T('Portageuses', 'Rivière-du-Loup', 2), T('Bleu Marin', 'la Gaspésie et des Îles', 0)),
      res('Volleyball (H)', 'volleyball', T('Dynamiques', 'Jean-de-Brébeuf', 2), T('Cyclones', 'Lanaudière à L’Assomption', 0)),
      // Données fautives (une équipe contre elle-même) : jamais montrées.
      res('Volleyball (F)', 'volleyball', T('Bleu Marin', 'la Gaspésie et des Îles', 2), T('Bleu Marin', 'la Gaspésie et des Îles', 1)),
    ],
    next: [
      nxt('11:15', 'Volleyball (H)', 'volleyball', T('Cyclones', 'Lanaudière à L’Assomption'), 'reçoit', T('Cavaliers', 'Champlain Saint-Lambert')),
      nxt('10:15', 'Volleyball (F)', 'volleyball', T('Bleu Marin', 'la Gaspésie et des Îles'), 'visite', T('Titans', 'Limoilou, équipe Rouge')),
      nxt('11:30', 'Volleyball (F)', 'volleyball', T('Bleu Marin', 'la Gaspésie et des Îles'), 'visite', T('Panthères', 'Mérici collégial privé')),
      nxt('12:45', 'Volleyball (F)', 'volleyball', T('Bleu Marin', 'la Gaspésie et des Îles'), 'visite', T('Titans', 'Limoilou, équipe Rouge')),
      nxt('', 'Volleyball (F)', 'volleyball', T('Bleu Marin', 'la Gaspésie et des Îles'), 'visite', T('Panthères', 'Mérici collégial privé')),
    ],
  },
};
// Matchs à venir réels des 3 et 4 déc. 2026 (sports-masthead.json du 30 nov., ceux de la story du même matin) :
// complément de « Prochains matchs » quand la fenêtre de la revue (3 jours) n'en donne que 2.
const g4 = (date, time, sport, sportKey, a, verb, b) => ({ kind: 'avenir', date, time, sport, sportKey, verb, emoji: '🏀', teams: [a, b] });
const UPCOMING_3_4_DEC = [
  g4('2026-12-04', '20:00', 'Hockey (H)', 'hockey', T('Vert & Or', 'UdeS'), 'reçoit', T('Torrents', 'UQO')),
  g4('2026-12-04', '18:30', 'Basketball (F)', 'basketball', T('Aigles', 'Ahuntsic'), 'visite', T('Nomades', 'Montmorency')),
  g4('2026-12-04', '18:30', 'Basketball (F)', 'basketball', T('Diablos', 'Trois-Rivières'), 'visite', T('Cavaliers', 'Champlain Saint-Lambert')),
  g4('2026-12-04', '19:00', 'Basketball (H)', 'basketball', T('Lynx', 'Édouard-Montpetit'), 'reçoit', T('Dynamiques', 'Jean-de-Brébeuf')),
  g4('2026-12-03', '19:30', 'Basketball (H)', 'basketball', T('Blues', 'Dawson'), 'reçoit', T('Islanders', 'John-Abbott')),
];
// Carrousels réels : [nom, revue, options de socialModel, pages sport attendues, rencontres sur la page de fin].
const CASES = [
  // 82 résultats, 1 match à venir (20 h) : page « Résultats récents », le match à venir sur la page de fin si la revue
  // sort assez tôt (publication réelle à 18 h : le match commence plus d'une heure après)…
  ['29 nov. soir', rd('2026-11-29-soir'), { at: 18 * 60 }, 1, 1],
  // … mais pas à la première publication prévue de l'édition du soir : moins d'une heure avant le match (règle de #599).
  ['29 nov. soir, moins d’une heure avant le match', rd('2026-11-29-soir'), {}, 1, 0],
  // … sauf qu'il commence avant la dernière publication prévue (21 h 30) : il n'est plus annoncé.
  ['29 nov. soir, matchs déjà commencés écartés', rd('2026-11-29-soir'), { notBefore: '21:30' }, 1, 0],
  // 2 résultats et 2 matchs à venir : une page commune pleine plutôt que deux pages vides aux deux tiers.
  ['30 nov. matin, revue seule', rd('2026-11-30-matin'), {}, 1, 0],
  // Complément réel : « Prochains matchs » à 5 sur deux jours ; les 2 résultats sur la page de fin, avec radio et lien.
  ['30 nov. matin, complété', rd('2026-11-30-matin'), { notBefore: '12:30', extra: { next: UPCOMING_3_4_DEC } }, 1, 2],
  ['26 nov. soir (7 articles)', rd('2026-11-26-soir'), {}, 1, 0],
  ['24 nov. soir (8 articles)', rd('2026-11-24-soir'), {}, 0, 3],
  // Publication réelle à 7 h : tous ses matchs du jour (10 h 15 et plus) restent annoncés (règle d'une heure de #599).
  ['noms longs du 29 nov.', LONGS, { at: 7 * 60 }, 2, 0],
];

function audit(tiktok) {
  const out = [];
  for (const pg of document.querySelectorAll('.li-page.li-sports, .li-page.li-end')) {
    const cr = pg.getBoundingClientRect(), boxes = []; let id = 0;
    const walk = document.createTreeWalker(pg, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      if (!n.textContent.trim() || n.parentElement.closest('[hidden]')) continue;
      const cs = getComputedStyle(n.parentElement); if (cs.visibility === 'hidden' || cs.display === 'none') continue;
      const rg = document.createRange(); rg.selectNodeContents(n);
      for (const b of rg.getClientRects()) if (b.width > 1 && b.height > 1) boxes.push({ id, text: n.textContent.trim().slice(0, 48), l: b.left - cr.left, t: b.top - cr.top, r: b.right - cr.left, b: b.bottom - cr.top });
      id++;
    }
    const overlaps = [];
    for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
      const A = boxes[i], B = boxes[j]; if (A.id === B.id) continue;
      const ox = Math.min(A.r, B.r) - Math.max(A.l, B.l), oy = Math.min(A.b, B.b) - Math.max(A.t, B.t);
      if (ox > 2 && oy > 0.3 * Math.min(A.b - A.t, B.b - B.t)) overlaps.push(`« ${A.text} » × « ${B.text} »`);
    }
    // TikTok : texte entre y 240 et 1736 ; à partir de y 1104, à gauche de la colonne d'actions (x < 934).
    const outside = boxes.filter((x) => x.l < -1 || x.r > cr.width + 1 || x.t < -1 || x.b > cr.height + 1
      || (tiktok && (x.t < 240 || x.b > 1736 || (x.b > 1104 && x.r > 934)))).map((x) => x.text);
    const lists = [...pg.querySelectorAll('.li-sp-list')];
    const sp = (t) => String(t || '').replace(/\u00a0/g, ' ').replace(/\u2011/g, '-');
    out.push({
      end: pg.classList.contains('li-end'), cta: !!pg.querySelector('.li-cta .li-url'), radio: /Radios étudiantes/.test(pg.innerText), overlaps, outside, text: sp(pg.innerText),
      listOverflow: lists.some((l) => l.scrollHeight > l.clientHeight + 1),
      dropped: lists.reduce((n, l) => n + Number(l.dataset.dropped || 0), 0),
      minTeamPx: Math.min(Infinity, ...[...pg.querySelectorAll('.li-sp-tn')].map((e) => parseFloat(getComputedStyle(e).fontSize))),
      title: sp(pg.querySelector('.li-sp-title')?.textContent), sub: sp(pg.querySelector('.li-sp-sub')?.textContent),
      days: [...pg.querySelectorAll('.li-sp-sec')].map((s) => ({ res: s.classList.contains('li-sp-res'), days: [...s.querySelectorAll('.li-sp-grp')].map((g) => g.querySelector('.li-sp-row')?.dataset.date || '') })),
      rows: pg.querySelectorAll('.li-sp-row').length,
      wrapped: pg.querySelectorAll('.li-sp-tl.wrap').length,
    });
  }
  return out;
}

for (const tiktok of [false, true]) {
  for (const [name, raw, opts, sportPages, inlineRows] of CASES) {
    test(`revue ${tiktok ? 'TikTok' : '4:5'} : pages sport, ${name}, aucun texte ne se chevauche @ci-critical`, async ({ page }) => {
      const { socialModel } = await import('../scripts/revue/revue-social-pick.mjs');
      const model = socialModel(raw, { root: new URL('..', import.meta.url).pathname, ...opts });
      const html = (tiktok ? L.renderTikTokCarousel : L.renderLinkedInCarousel)(model);
      const nPages = (html.match(/<section class="li-page/g) || []).length;
      expect(nPages, 'carrousel Instagram et Facebook : 10 images au plus').toBeLessThanOrEqual(L.CAROUSEL_MAX);
      expect(L.carouselAlts(model).length, 'un texte alternatif par image').toBe(nPages);
      expect((html.match(/<section class="li-page li-sports">/g) || []).length).toBe(sportPages);
      await page.route((u) => !u.href.startsWith('http://127.0.0.1'), (rt) => rt.abort());
      await page.route(/\.(jpe?g|webp|avif)(\?.*)?$/i, (rt) => rt.abort());
      await page.route('**/revues/__test/carrousel.html', (rt) => rt.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: html }));
      await page.setViewportSize({ width: 1080, height: tiktok ? 1920 : 1350 });
      await page.goto('/revues/__test/carrousel.html', { waitUntil: 'load' });
      await page.evaluate(() => document.fonts.ready.then(() => true));
      await page.evaluate(L.fitSportsLists);
      const pages = await page.evaluate(audit, tiktok);
      expect(pages.length).toBe(sportPages + 1);
      for (const a of pages) {
        expect(a.overlaps, 'blocs de texte qui se chevauchent').toEqual([]);
        expect(a.outside, 'texte hors du cadre ou des zones sûres').toEqual([]);
        expect(a.listOverflow, 'liste qui déborde de sa zone').toBe(false);
        expect(a.dropped, 'aucune rencontre retirée au rendu (pagination prévue)').toBe(0);
        if (a.rows) expect(a.minTeamPx, 'équipes lisibles au téléphone').toBeGreaterThanOrEqual(26);
        expect(a.text, 'genre en toutes lettres').not.toMatch(/\((F|H|M)\)/);
        expect(a.text, 'jamais « Chez les … » deviné').not.toMatch(/Chez les/);
        expect(a.text, 'jamais une équipe contre elle-même').not.toMatch(/Bleu Marin \(la Gaspésie et des Îles\)\s+(reçoit|visite)?\s*Bleu Marin/);
        for (const s of a.days) {
          const d = s.days.filter(Boolean);
          expect(d, s.res ? 'résultats : du plus récent au plus ancien' : 'à venir : du plus proche au plus lointain').toEqual(s.res ? [...d].sort().reverse() : [...d].sort());
        }
        if (!a.end) {
          const all = a.days.flatMap((s) => s.days).filter(Boolean).sort();
          expect(a.sub, 'sous-titre exact : les jours montrés').toBe(core.dayRange(all[0], all.at(-1)).replace(/\u00a0/g, ' '));
          expect(['Résultats récents', 'Prochains matchs', 'Sport étudiant'].map((t) => `🏟️ ${t}`)).toContain(a.title);
          expect(a.rows, 'au plus 5 rencontres par page').toBeLessThanOrEqual(core.LIST_PER_PAGE);
          // Jamais une page sport à moitié vide quand d'autres rencontres existent.
          const shown = a.rows, hidden = /Et \d+ autres? sur le-radar\.ca\/sports/.test(a.text);
          if (hidden) expect(shown, 'page pleine avant tout renvoi').toBeGreaterThanOrEqual(L.PAGE_MIN);
          expect(shown, 'page sport : assez de rencontres pour la remplir').toBeGreaterThanOrEqual(Math.min(L.PAGE_MIN, shown + (hidden ? 99 : 0)));
        } else {
          expect(a.rows, 'page de fin : 3 rencontres au plus').toBeLessThanOrEqual(L.SPORT_INLINE_MAX);
          expect(a.rows, 'rencontres sur la page de fin').toBe(inlineRows);
          // La radio et l'encadré « le-radar.ca/revues » restent sur la page de fin, même avec deux pages sport.
          expect(a.cta, 'encadré le-radar.ca/revues').toBe(true);
          expect(a.radio, 'radios étudiantes').toBe(!!(model.radio || []).some((r) => (r.shows || []).length));
          expect(a.text).toContain('le-radar.ca/revues');
        }
      }
      if (name.startsWith('noms longs')) expect(pages.map((a) => a.text).join(' ')).toContain('Cavaliers (Champlain Saint-Lambert)');
      if (name === '30 nov. matin, complété') {
        const up = pages.find((a) => a.title === '🏟️ Prochains matchs');
        expect(up.rows, '5 matchs à venir réels').toBe(5);
        expect(up.sub).toBe('Du 3 au 4 décembre');
        expect(up.days[0].days).toEqual(['2026-12-03', '2026-12-04']);
      }
      if (opts.notBefore === '21:30') expect(pages.map((a) => a.text).join(' ')).not.toContain('Torrents (UQO)');
    });
  }
}

test('revue : plan des pages sport selon la place laissée par les articles @ci-critical', async () => {
  const m = { sports: { results: rd('2026-11-29-soir').sports.results, next: rd('2026-11-29-matin').sports.next } };
  const p1 = L.sportsPlan(m, 1);
  expect(p1.pages.map((x) => x.title)).toEqual(['Résultats récents', 'Prochains matchs']);
  expect(p1.pages[0].sections[0].rows.length).toBe(5);
  expect(p1.pages[0].more, 'le reste est annoncé, jamais retiré en silence').toBeGreaterThan(0);
  expect(p1.inline, 'radio et lien seuls sur la page de fin').toBe(null);
  const p7 = L.sportsPlan(m, 7);
  expect(p7.pages.map((x) => x.title)).toEqual(['Sport étudiant']);
  expect(p7.pages[0].sections.map((x) => x.rows.length)).toEqual([2, 3]);
  const p8 = L.sportsPlan(m, 8);
  expect(p8.pages).toEqual([]);
  expect(p8.inline.sections.map((x) => x.rows.length)).toEqual([1, 2]);
  // Liste courte (2 résultats) : sur la page de fin, jamais seule sur une page.
  const short = L.sportsPlan({ sports: { results: m.sports.results.slice(0, 2), next: m.sports.next } }, 1);
  expect(short.pages.map((x) => x.title)).toEqual(['Prochains matchs']);
  expect(short.inline.sections.map((x) => [x.list, x.rows.length])).toEqual([['resultats', 2]]);
  // Même rencontre avec et sans l'heure : une seule ligne ; deux heures différentes : deux matchs.
  const g = { kind: 'avenir', date: '2026-11-27', sport: 'Hockey (F)', verb: 'visite', teams: [{ name: 'Stingers', inst: 'Concordia' }, { name: 'Carabins', inst: 'UdeM' }] };
  const d = L.sportsPlan({ sports: { next: [{ ...g, time: '' }, { ...g, time: '19:00' }, { ...g, time: '21:00' }] } }, 1);
  expect(d.inline.sections[0].rows.map((r) => r.time)).toEqual(['19 h', '21 h']);
  // Heure limite : la dernière publication prévue du créneau ; le jour même, un match sans heure ou plus tôt n'est pas annoncé.
  const P = await import('../scripts/revue/revue-social-pick.mjs');
  expect(P.latestPostTime({ soir: { networks: { facebook: '20:00', instagram: '21:15', threads: '21:30' } } }, 'soir')).toBe('21:30');
  expect(P.notStarted({ date: '2026-11-29', time: '20:00' }, '2026-11-29', '21:30')).toBe(false);
  expect(P.notStarted({ date: '2026-11-29', time: '21:45' }, '2026-11-29', '21:30')).toBe(true);
  expect(P.notStarted({ date: '2026-11-29', time: '' }, '2026-11-29', '21:30')).toBe(false);
  expect(P.notStarted({ date: '2026-11-30', time: '' }, '2026-11-29', '21:30')).toBe(true);
  expect(P.notStarted({ date: '2026-11-28', time: '22:00' }, '2026-11-29', '')).toBe(false);
  const up = P.topUpNext(rd('2026-11-30-matin').sports.next, UPCOMING_3_4_DEC);
  expect(up.length, 'complété jusqu’à 5, sans doublon (Blues reçoit Islanders déjà dans la revue)').toBe(5);
  expect(new Set(up.map((x) => x.teams.map((t) => t.name).join('-'))).size).toBe(5);
});
