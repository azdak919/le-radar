import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import { createRequire } from 'node:module';

// Couverture Option 4 (sommaire sombre, bande de vignettes) — 4:5 et TikTok 9:16.
// Le texte ne sort pas du cadre, ne se chevauche pas, et reste dans les zones sûres TikTok
// (haut y 0–240 libre, bas dès y 1736, colonne d’actions x ≥ 934 de y 1104 à 1736).
const L = createRequire(import.meta.url)('../scripts/revue/revue-linkedin.js');
const raw = JSON.parse(fs.readFileSync(new URL('../data/revue/reviews/2026-11-30-soir.json', import.meta.url), 'utf8'));
const { socialModel } = await import('../scripts/revue/revue-social-pick.mjs');
const { frontRanks } = await import('../scripts/social/selection.mjs');
const soir = socialModel(raw, { root: new URL('..', import.meta.url).pathname, ranks: frontRanks(raw.items.filter((it) => it.source === 'The McGill Daily'), Date.parse(raw.datePublished)) });

const long = 'Titre volontairement très long pour vérifier que le sommaire coupe à deux lignes sans déborder sur le média voisin ni sur la ligne suivante. ';
function synth(n, { dup = false, stock = false, logo = false } = {}) {
  const items = Array.from({ length: n }, (_, i) => {
    let image = `https://img/p${i}.jpg`;
    if (stock && i === 0) image = 'https://img/stock.jpg';
    if (logo && i === 2) image = 'https://cdn.example/logo.png';
    if (dup && i === 1) image = 'https://img/p0.jpg';
    return {
      title: i === 0 ? long.repeat(3) : `Article ${i + 1} de la revue`,
      source: i === 2 ? 'The McGill Daily' : `Média ${i + 1}`,
      image, imageStock: !!(stock && i === 0),
    };
  });
  return { edition: { emoji: '☀️', label: 'La revue du matin', day: '2026-11-30' }, totalItems: n + 2, items };
}

function audit(tiktok) {
  const page = document.querySelector('.li-cover');
  const cr = page.getBoundingClientRect();
  // Boîtes des éléments visibles. Le Range d’un titre coupé (line-clamp) inclut les lignes masquées :
  // on mesure la boîte peinte, pas le texte caché.
  const boxes = [...page.querySelectorAll('.li-brand span, h1, .li-date, .li-som-src, .li-som-title, .li-swipe, .li-go, .li-nowrap')].map((el) => {
    const b = el.getBoundingClientRect();
    return { text: (el.textContent || '').trim().slice(0, 42), l: b.left - cr.left, t: b.top - cr.top, r: b.right - cr.left, b: b.bottom - cr.top };
  }).filter((x) => x.r - x.l > 1 && x.b - x.t > 1);
  const overlaps = [];
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
    const A = boxes[i], B = boxes[j];
    const ox = Math.min(A.r, B.r) - Math.max(A.l, B.l), oy = Math.min(A.b, B.b) - Math.max(A.t, B.t);
    if (ox > 2 && oy > 2) overlaps.push(`« ${A.text} » × « ${B.text} »`);
  }
  const outside = boxes.filter((x) => x.l < -1 || x.r > cr.width + 1 || x.t < -1 || x.b > cr.height + 1
    || (tiktok && (x.t < 240 || x.b > 1736 || (x.b > 1104 && x.r > 934)))).map((x) => `${x.text} @${Math.round(x.l)},${Math.round(x.t)}–${Math.round(x.r)},${Math.round(x.b)}`);
  const cards = [...page.querySelectorAll('.li-card')].map((el) => {
    const b = el.getBoundingClientRect();
    return { l: b.left - cr.left, t: b.top - cr.top, r: b.right - cr.left, b: b.bottom - cr.top };
  });
  const cardBad = cards.filter((c) => {
    if (c.l < -1 || c.r > cr.width + 1 || c.t < -1 || c.b > cr.height + 1) return true;
    if (!tiktok) return false;
    return c.t < 240 || c.b > 1736 || (c.b > 1104 && c.r > 934);
  });
  for (const c of cards) for (const t of boxes) {
    const ox = Math.min(c.r, t.r) - Math.max(c.l, t.l), oy = Math.min(c.b, t.b) - Math.max(c.t, t.t);
    if (ox > 2 && oy > 2) overlaps.push(`vignette × « ${t.text} »`);
  }
  const titles = [...page.querySelectorAll('.li-som-title')].map((el) => ({
    h: el.getBoundingClientRect().height,
    lines: el.getBoundingClientRect().height / parseFloat(getComputedStyle(el).lineHeight),
  }));
  const bg = getComputedStyle(page).backgroundColor;
  return {
    n: page.dataset.thumbs, overlaps, outside, cards: cards.length, cardBad,
    titles, bg, h1: page.querySelector('h1')?.textContent || '',
    sources: [...page.querySelectorAll('.li-som-src')].map((el) => el.textContent.trim()),
    colors: [...page.querySelectorAll('.li-som-src')].map((el) => getComputedStyle(el).color),
    mid: cards.length ? (Math.min(...cards.map((c) => c.l)) + Math.max(...cards.map((c) => c.r))) / 2 : null,
  };
}

test('revue 4:5 : couverture magazine, photo pleine @ci-critical', async ({ page }) => {
  const html = L.renderLinkedInCarousel(soir);
  let body = html;
  await page.route((u) => !u.href.startsWith('http://127.0.0.1'), (rt) => rt.abort());
  await page.route(/\.(jpe?g|webp|avif)(\?.*)?$/i, (rt) => rt.abort());
  await page.route('**/revues/__test/couverture.html', (rt) => rt.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body }));
  await page.setViewportSize({ width: 1080, height: 1350 });
  await page.goto('/revues/__test/couverture.html', { waitUntil: 'load' });
  const cover = page.locator('.li-cover').first();
  await expect(cover.locator('.li-cover__img')).toHaveCount(1);
  await expect(cover.locator('.li-cover__shade')).toHaveCount(1);
  await expect(cover.locator('.li-lead')).toHaveCount(1);
  await expect(cover.locator('.li-sommaire, .li-strip')).toHaveCount(0);
});

{
  const tiktok = true;
  const render = L.renderTikTokCarousel;
  test('revue TikTok 9:16 : couverture sommaire, zones sûres, 1 à 4 photos @ci-critical', async ({ page }) => {
    const cases = [
      ['édition réelle', soir],
      ['4 photos', synth(6)],
      ['3 photos', synth(3)],
      ['2 photos', synth(2)],
      ['1 photo', synth(1)],
      ['doublon et logo', synth(4, { dup: true, logo: true })],
      ['banque seule', synth(1, { stock: true })],
    ];
    let body = '';
    await page.route((u) => !u.href.startsWith('http://127.0.0.1'), (rt) => rt.abort());
    await page.route(/\.(jpe?g|webp|avif)(\?.*)?$/i, (rt) => rt.abort());
    await page.route('**/revues/__test/couverture.html', (rt) => rt.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body }));
    await page.setViewportSize({ width: 1080, height: tiktok ? 1920 : 1350 });
    for (const [name, model] of cases) {
      const n = String(L.coverPhotos((model.items || []).slice(0, L.MAX_ARTICLES)).length);
      if (name === 'édition réelle') {
        expect(n, name).toBe('4');
        expect(new Set((model.items || []).map((it) => it.source)).size, name).toBeGreaterThan(1);
      }
      if (name === '4 photos') expect(n, name).toBe('4');
      if (name === '3 photos') expect(n, name).toBe('3');
      if (name === '2 photos') expect(n, name).toBe('2');
      if (name === '1 photo') expect(n, name).toBe('1');
      if (name === 'doublon et logo') expect(n, name).toBe('2');
      if (name === 'banque seule') expect(n, name).toBe('0');
      body = render(model);
      await page.goto('/revues/__test/couverture.html', { waitUntil: 'load' });
      await page.evaluate(() => document.fonts.ready.then(() => true));
      const a = await page.evaluate(audit, tiktok);
      expect(a.n, name).toBe(n);
      expect(a.cards, name).toBe(Number(n));
      expect(a.overlaps, name).toEqual([]);
      expect(a.outside, name).toEqual([]);
      expect(a.cardBad, name).toEqual([]);
      expect(a.bg, name).toBe('rgb(12, 13, 16)');
      expect(a.h1, name).toMatch(/La revue du (soir|matin)/);
      expect(a.h1, name).not.toMatch(/Titre volontairement/);
      if (name === 'édition réelle') {
        expect(a.sources[0], name).toBe('Le Collectif');
        expect(a.sources[1], name).toBe('The McGill Daily');
        expect(new Set(a.sources).size, name).toBeGreaterThan(1);
        expect(a.colors[0], name).not.toBe(a.colors[1]);
        expect(a.colors[0], name).not.toBe('rgb(228, 164, 204)');
      }
      for (const t of a.titles) expect(t.lines, name).toBeLessThanOrEqual(2.15);
      if (a.mid != null) expect(Math.abs(a.mid - 540), `${name} : bande centrée`).toBeLessThan(tiktok ? 80 : 48);
    }
  });
}
