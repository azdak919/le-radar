// Mise en page des tuiles du carrousel : aucun texte hors de sa tuile, ligne « contre … » toujours visible.
import { test, expect } from '@playwright/test';
import { buildPageHtmls } from '../scripts/social/formats-carousel.mjs';
import { hydrateHtml } from '../scripts/social/formats-carousel-render.mjs';

const mk = (sector, division, sport, sex, date, aName, aFull, aScore, bName, bFull, bScore, key) => ({
  key, date, sport, sex, sector, division, home: true,
  A: { name: aName, full: aFull, score: aScore },
  B: { name: bName, full: bFull, score: bScore },
  tie: aScore === bScore,
});

const coll6 = [
  mk('collegial', 'D1', 'basketball', 'F', '2026-11-27', 'Cavaliers', 'Champlain College Saint-Lambert', 72, 'Cougars', 'Champlain College Lennoxville', 41, 'c1'),
  mk('collegial', 'D1', 'basketball', 'F', '2026-11-27', 'Dynamiques', 'Cégep de Sainte-Foy', 82, 'Aigles', 'Cégep Ahuntsic', 56, 'c2'),
  mk('collegial', 'D1', 'basketball', 'F', '2026-11-27', 'Blues', 'Dawson College', 76, 'Diablos', 'Cégep de Trois-Rivières', 67, 'c3'),
  mk('collegial', 'D1', 'basketball', 'F', '2026-11-27', 'Cheetahs', 'Vanier College', 61, 'Géants', 'Cégep de Saint-Jean-sur-Richelieu', 51, 'c4'),
  mk('collegial', 'D1', 'basketball', 'M', '2026-11-27', 'Aigles', 'Cégep Ahuntsic', 78, 'Dynamiques', 'Cégep de Sainte-Foy', 75, 'c5'),
  mk('collegial', 'D1', 'basketball', 'M', '2026-11-27', 'Dynamiques', 'Collège Jean-de-Brébeuf', 87, 'Islanders', 'John Abbott College', 56, 'c6'),
];

async function measureListPages(page, model) {
  const built = buildPageHtmls(model, '3x4');
  const lists = built.pages.filter(p => p.kind === 'list');
  const all = [];
  await page.setViewportSize({ width: 1080, height: 1440 });
  for (const item of lists) {
    await page.setContent(hydrateHtml(item.html), { waitUntil: 'load' });
    await page.evaluate(() => document.fonts && document.fonts.ready);
    const report = await page.evaluate((meta) => {
      const pad = 0.75;
      const issues = [];
      const tiles = [...document.querySelectorAll('.tile')];
      for (const tile of tiles) {
        const tb = tile.getBoundingClientRect();
        const vs = tile.querySelector('.vs');
        const text = (vs?.textContent || '').replace(/\s+/g, ' ').trim();
        if (!vs || !/^contre\s+\S/.test(text)) {
          issues.push({ kind: 'missing-vs', layout: meta.layout, sport: meta.sport, text });
        }
        if (tile.scrollHeight > tile.clientHeight + 1) {
          issues.push({ kind: 'scroll-overflow', layout: meta.layout, by: tile.scrollHeight - tile.clientHeight, text });
        }
        for (const el of tile.querySelectorAll('p, span')) {
          const raw = (el.textContent || '').trim();
          if (!raw) continue;
          const b = el.getBoundingClientRect();
          if (b.width < 0.5 && b.height < 0.5) continue;
          if (b.left < tb.left - pad || b.right > tb.right + pad || b.top < tb.top - pad || b.bottom > tb.bottom + pad) {
            issues.push({
              kind: 'outside',
              layout: meta.layout,
              cls: el.className,
              text: raw,
              box: { l: +b.left.toFixed(1), r: +b.right.toFixed(1), t: +b.top.toFixed(1), b: +b.bottom.toFixed(1) },
              tile: { l: +tb.left.toFixed(1), r: +tb.right.toFixed(1), t: +tb.top.toFixed(1), b: +tb.bottom.toFixed(1) },
            });
          }
        }
      }
      return { layout: meta.layout, sport: meta.sport, n: tiles.length, issues };
    }, { layout: item.page.layout, sport: item.page.sport });
    all.push(report);
  }
  return all;
}

test('tuiles 2×3 : chaque bloc reste dans sa tuile, ligne adversaire visible @ci-critical', async ({ page }) => {
  const reports = await measureListPages(page, {
    window: { start: '2026-11-27', end: '2026-11-29' },
    uni: [],
    coll: coll6,
    otherCount: 0,
  });
  expect(reports).toHaveLength(1);
  expect(reports[0].layout).toBe('2x3');
  expect(reports[0].n).toBe(6);
  expect(reports[0].issues, JSON.stringify(reports[0].issues, null, 2)).toEqual([]);
});

test('tuiles des autres grilles (hero2, 2×2, 2+3) : rien ne déborde, « contre » présent @ci-critical', async ({ page }) => {
  const uni = [
    mk('universitaire', null, 'hockey', 'F', '2026-11-27', 'Carabins', 'Université de Montréal', 3, 'Stingers', 'Université Concordia', 2, 'h1'),
    mk('universitaire', null, 'hockey', 'F', '2026-11-29', 'Carabins', 'Université de Montréal', 2, 'Stingers', 'Université Concordia', 1, 'h2'),
    mk('universitaire', null, 'hockey', 'F', '2026-11-29', 'Martlets', 'Université McGill', 5, 'Rouge et Or', 'Université Laval', 4, 'h3'),
    mk('universitaire', null, 'basketball', 'F', '2026-11-28', 'Stingers', 'Université Concordia', 69, 'Gaiters', "Bishop's University", 61, 'bf1'),
    mk('universitaire', null, 'basketball', 'F', '2026-11-29', 'Rouge et Or', 'Université Laval', 77, 'Citadins', 'Université du Québec à Montréal', 50, 'bf2'),
    mk('universitaire', null, 'basketball', 'M', '2026-11-28', 'Stingers', 'Université Concordia', 80, 'Gaiters', "Bishop's University", 70, 'bm1'),
    mk('universitaire', null, 'basketball', 'M', '2026-11-29', 'Citadins', 'Université du Québec à Montréal', 72, 'Rouge et Or', 'Université Laval', 68, 'bm2'),
  ];
  for (let i = 0; i < 5; i++) {
    uni.push(mk('universitaire', null, 'volleyball', 'F', '2026-11-27', 'Équipe A' + i, 'Université de Montréal', 3, 'Équipe B' + i, 'Université Laval', 1, 'vf' + i));
  }
  const reports = await measureListPages(page, {
    window: { start: '2026-11-27', end: '2026-11-29' },
    uni,
    coll: coll6,
    otherCount: 0,
  });
  const layouts = reports.map(r => r.layout);
  expect(layouts).toContain('hero2');
  expect(layouts).toContain('2x2');
  expect(layouts).toContain('2+3');
  expect(layouts).toContain('2x3');
  const issues = reports.flatMap(r => r.issues);
  expect(issues, JSON.stringify(issues, null, 2)).toEqual([]);
});
