// Mise en page de la vidéo 1:1 : rien ne déborde, titres en 2–3 lignes, marque visible
// sur la couverture, chaque article et le carton final.
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { renderRevueVideo, fitRevueVideo } = require('../scripts/revue/revue-video.js');
const { socialModel } = await import('../scripts/revue/revue-social-pick.mjs');

const raw = JSON.parse(fs.readFileSync(new URL('../data/revue/reviews/2026-12-01-soir.json', import.meta.url), 'utf8'));
const sm = socialModel(raw, { max: 40 });
const built = renderRevueVideo({ ...sm, dayMedia: [...new Set(raw.items.map((it) => it.source).filter(Boolean))] });

function audit() {
  const problems = [];
  for (const pg of document.querySelectorAll('.rv-page')) {
    const cr = pg.getBoundingClientRect();
    if (pg.scrollWidth > pg.clientWidth + 1 || pg.scrollHeight > pg.clientHeight + 1) problems.push(`${pg.dataset.kind} : la page défile`);
    const boxes = [];
    let id = 0;
    const walk = document.createTreeWalker(pg, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      if (!n.textContent.trim() || n.parentElement.closest('[hidden]')) continue;
      const cs = getComputedStyle(n.parentElement);
      if (cs.visibility === 'hidden' || cs.display === 'none') continue;
      const rg = document.createRange();
      rg.selectNodeContents(n);
      for (const b of rg.getClientRects()) {
        if (b.width > 1 && b.height > 1) boxes.push({ id, text: n.textContent.trim().slice(0, 42), l: b.left - cr.left, t: b.top - cr.top, r: b.right - cr.left, b: b.bottom - cr.top });
      }
      id++;
    }
    for (const b of boxes) {
      if (b.l < -1 || b.t < -1 || b.r > cr.width + 1 || b.b > cr.height + 1) problems.push(`${pg.dataset.kind} : « ${b.text} » sort du cadre`);
    }
    for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
      const A = boxes[i], B = boxes[j];
      if (A.id === B.id) continue;
      const ox = Math.min(A.r, B.r) - Math.max(A.l, B.l);
      const oy = Math.min(A.b, B.b) - Math.max(A.t, B.t);
      if (ox > 2 && oy > 0.45 * Math.min(A.b - A.t, B.b - B.t)) problems.push(`${pg.dataset.kind} : « ${A.text} » chevauche « ${B.text} »`);
    }
    const brand = pg.querySelector('.rv-brand');
    const title = pg.querySelector('.rv-title, .rv-edition, .rv-h');
    if (brand && title) {
      const a = brand.getBoundingClientRect(), c = title.getBoundingClientRect();
      const ox = Math.min(a.right, c.right) - Math.max(a.left, c.left);
      const oy = Math.min(a.bottom, c.bottom) - Math.max(a.top, c.top);
      if (ox > 2 && oy > 2) problems.push(`${pg.dataset.kind} : la marque chevauche le titre`);
    }
  }
  return problems;
}

test('vidéo 1:1 : marque visible, titres tenus, rien ne déborde @ci-critical', async ({ page }) => {
  test.setTimeout(90_000);
  const at = '/revues/__video/index.html';
  await page.route('**/revues/__video/index.html', (route) => route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: built.html }));
  await page.setViewportSize({ width: 1080, height: 1080 });
  await page.goto(at, { waitUntil: 'load' });
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all([...document.images].map((i) => (i.complete ? null : new Promise((r) => { i.onload = i.onerror = r; setTimeout(r, 12000); }))));
  });
  const fit = await page.evaluate(fitRevueVideo);
  const problems = await page.evaluate(audit);
  expect(problems, problems.join('\n')).toEqual([]);

  const coverBrand = page.locator('.rv-cover .rv-brand img');
  const coverBox = await coverBrand.boundingBox();
  expect(coverBox.width).toBeGreaterThanOrEqual(72);
  expect(coverBox.height).toBeGreaterThanOrEqual(72);
  expect(await coverBrand.evaluate((el) => el.naturalWidth)).toBeGreaterThan(64);
  const coverType = await page.locator('.rv-cover .rv-brand span').evaluate((el) => {
    const cs = getComputedStyle(el);
    return { size: parseFloat(cs.fontSize), family: cs.fontFamily, color: cs.color };
  });
  expect(coverType.size).toBeGreaterThanOrEqual(48);
  expect(coverType.family).toMatch(/Source Serif/i);
  expect(coverType.color).toBe('rgb(255, 255, 255)');

  const nArt = await page.locator('.rv-article').count();
  expect(nArt).toBeGreaterThan(0);
  expect(nArt).toBeLessThanOrEqual(6);
  for (let i = 0; i < nArt; i++) {
    const art = page.locator('.rv-article').nth(i);
    const img = art.locator('.rv-brand img');
    const box = await img.boundingBox();
    expect(box.width).toBeGreaterThanOrEqual(48);
    expect(await img.evaluate((el) => el.naturalWidth)).toBeGreaterThan(64);
    const ink = await art.locator('.rv-brand span').evaluate((el) => getComputedStyle(el).color);
    expect(ink).toBe('rgb(20, 20, 20)');
    const title = art.locator('.rv-title');
    const meta = await title.evaluate((el) => ({ fs: parseFloat(el.dataset.fs), lines: Number(el.dataset.lines) }));
    expect(meta.lines).toBeGreaterThanOrEqual(1);
    expect(meta.lines).toBeLessThanOrEqual(3);
    expect(meta.fs).toBeGreaterThanOrEqual(40);
    const photo = art.locator('.rv-photo');
    if (await photo.count()) {
      const ph = await photo.boundingBox();
      expect(ph.height).toBeGreaterThan(480);
      expect(ph.height).toBeLessThan(520);
    }
  }
  expect(fit.titles.every((t) => t.lines <= 3 && t.lines >= 1)).toBe(true);

  const endImg = page.locator('.rv-end .rv-brand img');
  const endBox = await endImg.boundingBox();
  expect(endBox.height).toBeGreaterThanOrEqual(42);
  expect(await page.locator('.rv-end .rv-brand span').evaluate((el) => getComputedStyle(el).color)).toBe('rgb(255, 255, 255)');
  const cta = await page.locator('.rv-cta').boundingBox();
  const credit = await page.locator('.rv-credit-line').boundingBox();
  expect(credit.y - (cta.y + cta.height)).toBeLessThan(28);
  expect(credit.y + credit.height).toBeGreaterThan(1000);

  const caps = process.env.REVUE_VIDEO_CAPS;
  if (caps) {
    fs.mkdirSync(caps, { recursive: true });
    await page.locator('.rv-cover').screenshot({ path: `${caps}/couverture.png` });
    await page.locator('.rv-article').first().screenshot({ path: `${caps}/article.png` });
    await page.locator('.rv-end').screenshot({ path: `${caps}/finale.png` });
  }
});
