// Mise en page des tuiles du carrousel : aucun texte hors de sa tuile, ligne « contre … » toujours visible.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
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

test('page radio : titres, stations et heures restent dans le cadre, rien ne se chevauche @ci-critical', async ({ page }) => {
  const model = {
    window: { start: '2026-11-23', end: '2026-11-29' },
    uni: [coll6[0]],
    coll: [],
    otherCount: 0,
    photos: [],
    radio: {
      title: 'Sur les ondes des radios étudiantes',
      week: { start: '2026-11-30', end: '2026-12-06' },
      shows: [
        {
          title: 'Le terrain sportif',
          sport: 'Actualité sportive',
          when: ['CISM 89,3 FM · Montréal — lundi 5\u00A0h\u00A030–7\u00A0h', 'CFAK 88,3 FM · Sherbrooke — lundi 20\u00A0h–21\u00A0h\u00A059'],
          url: { cism: 'https://cism893.ca/emissions/le-terrain-sportif', cfak: 'https://www.cfak.ca/balados/soccerlove/' },
        },
        { title: 'The Tommy John Show', sport: 'Actualité sportive', when: ['CJLO 1690 AM · Montréal — lundi 13\u00A0h–14\u00A0h'], url: 'https://www.cjlo.com/shows/the-tommy-john-show' },
        { title: 'Conduite Antisportive', sport: 'Actualité sportive', when: ['CHYZ 94,3 FM · Québec — mercredi 10\u00A0h–11\u00A0h, jeudi 11\u00A0h\u00A030–12\u00A0h\u00A030 et vendredi 13\u00A0h\u00A030–15\u00A0h'], url: 'https://chyz.ca/emission/conduite-antisportive/' },
        { title: 'The Power Hour', sport: 'Football américain', when: ['CJLO 1690 AM · Montréal — jeudi 12\u00A0h–13\u00A0h'], url: 'https://www.cjlo.com/shows/the-power-hour' },
        { title: 'Remparts de Québec', sport: 'Hockey junior majeur', when: ['CHYZ 94,3 FM · Québec — dimanche 14\u00A0h\u00A045–17\u00A0h\u00A030'], url: 'https://chyz.ca/emission/hockey-des-remparts-de-quebec/' },
      ],
    },
  };

  for (const size of [
    { key: '3x4', w: 1080, h: 1440 },
    { key: '4x5', w: 1080, h: 1350 },
  ]) {
    const built = buildPageHtmls(model, size.key);
    const radio = built.pages.find((p) => p.kind === 'radio');
    expect(radio, size.key + ' : page radio présente').toBeTruthy();
    await page.setViewportSize({ width: size.w, height: size.h });
    await page.setContent(hydrateHtml(radio.html), { waitUntil: 'load' });
    await page.evaluate(() => document.fonts && document.fonts.ready);
    const report = await page.evaluate((box) => {
      const issues = [];
      const pageEl = document.querySelector('.page');
      const head = document.querySelector('.head');
      const list = document.querySelector('.radio-list');
      const foot = document.querySelector('.ms-foot');
      const pb = pageEl.getBoundingClientRect();
      if (Math.abs(pb.width - box.w) > 1 || Math.abs(pb.height - box.h) > 1) {
        issues.push({ kind: 'page-size', width: pb.width, height: pb.height });
      }
      const regions = [head, list, foot].filter(Boolean);
      for (let i = 0; i < regions.length; i++) {
        for (let j = i + 1; j < regions.length; j++) {
          const a = regions[i].getBoundingClientRect();
          const b = regions[j].getBoundingClientRect();
          const overlap = a.left < b.right - 0.75 && b.left < a.right - 0.75 && a.top < b.bottom - 0.75 && b.top < a.bottom - 0.75;
          if (overlap) issues.push({ kind: 'region-overlap', i, j });
        }
      }
      const titles = [];
      for (const el of document.querySelectorAll('.head h1, .radio-show h2, .radio-show .sport, .radio-show .st, .head .when, .kicker')) {
        const r = el.getBoundingClientRect();
        const text = (el.textContent || '').replace(/\s+/g, ' ').trim();
        if (!text) issues.push({ kind: 'empty', tag: el.tagName });
        titles.push(text);
        if (r.left < -0.75 || r.top < -0.75 || r.right > box.w + 0.75 || r.bottom > box.h + 0.75) {
          issues.push({ kind: 'overflow', text, left: r.left, top: r.top, right: r.right, bottom: r.bottom });
        }
        if (list && el.closest('.radio-show')) {
          const lb = list.getBoundingClientRect();
          if (r.top < lb.top - 0.75 || r.bottom > lb.bottom + 0.75) {
            issues.push({ kind: 'outside-list', text, top: r.top, bottom: r.bottom, listTop: lb.top, listBottom: lb.bottom });
          }
        }
      }
      const h1 = document.querySelector('.head h1');
      if (head && h1) {
        const hb = head.getBoundingClientRect();
        const t = h1.getBoundingClientRect();
        if (t.bottom > hb.bottom + 0.75) {
          issues.push({ kind: 'title-overflow-head', bottom: t.bottom, headBottom: hb.bottom });
        }
      }
      const firstH2 = document.querySelector('.radio-show h2');
      if (h1 && firstH2) {
        const gap = firstH2.getBoundingClientRect().top - h1.getBoundingClientRect().bottom;
        if (gap < 16 || gap > 64) issues.push({ kind: 'title-show-gap', gap });
      }
      const emo = document.querySelector('.head h1 .sport-emo');
      const ttl = document.querySelector('.head h1 .ttl');
      const node = ttl && [...ttl.childNodes].find((n) => n.nodeType === 3);
      if (emo && node) {
        const raw = node.textContent || '';
        const i = raw.search(/[A-Za-zÀ-ÿ]/);
        const rS = document.createRange();
        rS.setStart(node, i);
        rS.setEnd(node, i + 1);
        const s = rS.getBoundingClientRect();
        const rE = document.createRange();
        rE.selectNodeContents(emo);
        const e = rE.getBoundingClientRect();
        const probe = document.createElement('span');
        const cs = getComputedStyle(ttl);
        probe.style.cssText = 'font:' + cs.font + '; letter-spacing:' + cs.letterSpacing + '; position:absolute; left:-9999px; white-space:pre;';
        probe.textContent = ' ';
        document.body.appendChild(probe);
        const spaceW = probe.getBoundingClientRect().width;
        probe.remove();
        const gap = s.left - e.right;
        if (!(gap >= spaceW - 1.5) || gap < 6) {
          issues.push({ kind: 'emoji-title-gap', gap, spaceW, emoRight: e.right, sLeft: s.left });
        }
      } else {
        issues.push({ kind: 'emoji-title-missing' });
      }
      const showBoxes = [...document.querySelectorAll('.radio-show')].map((el) => el.getBoundingClientRect());
      for (let i = 0; i < showBoxes.length; i++) {
        for (let j = i + 1; j < showBoxes.length; j++) {
          const a = showBoxes[i], b = showBoxes[j];
          const overlap = a.left < b.right - 0.75 && b.left < a.right - 0.75 && a.top < b.bottom - 0.75 && b.top < a.bottom - 0.75;
          if (overlap) issues.push({ kind: 'show-overlap', i, j });
        }
      }
      const showTitles = [...document.querySelectorAll('.radio-show h2')].map((h) => h.textContent.trim());
      const dup = showTitles.filter((x, i) => showTitles.indexOf(x) !== i);
      if (dup.length) issues.push({ kind: 'repeat', dup });
      const footSrc = [...document.querySelectorAll('.ms-foot .ind')].map((el) => (el.textContent || '').trim());
      if (!footSrc.some((s) => s.includes('Horaires : grilles officielles des stations.'))) {
        issues.push({ kind: 'radio-footer-missing', footSrc });
      }
      if (footSrc.some((s) => s.includes('Résultats : U SPORTS et RSEQ.'))) {
        issues.push({ kind: 'results-footer-on-radio', footSrc });
      }
      const qrs = [...document.querySelectorAll('.qr')];
      if (qrs.length < 5) issues.push({ kind: 'qr-missing', count: qrs.length });
      for (const qr of qrs) {
        const r = qr.getBoundingClientRect();
        if (r.width < 120 || r.height < 120 || Math.abs(r.width - r.height) > 1) {
          issues.push({ kind: 'qr-size', width: r.width, height: r.height });
        }
        if (r.left < -0.75 || r.top < -0.75 || r.right > box.w + 0.75 || r.bottom > box.h + 0.75) {
          issues.push({ kind: 'qr-overflow', left: r.left, top: r.top, right: r.right, bottom: r.bottom });
        }
        const svg = qr.querySelector('svg');
        const url = svg && svg.getAttribute('data-url');
        if (!url || !/^https:\/\//.test(url)) issues.push({ kind: 'qr-url', url });
      }
      for (const el of document.querySelectorAll('.copy h2, .copy .sport, .copy .st')) {
        const a = el.getBoundingClientRect();
        for (const qr of qrs) {
          const b = qr.getBoundingClientRect();
          const overlap = a.left < b.right - 0.75 && b.left < a.right - 0.75 && a.top < b.bottom - 0.75 && b.top < a.bottom - 0.75;
          if (overlap) issues.push({ kind: 'qr-text-overlap', text: (el.textContent || '').trim().slice(0, 80) });
          if (a.right > b.left - 8 && a.left < b.left && a.top < b.bottom - 0.75 && b.top < a.bottom - 0.75) {
            issues.push({ kind: 'qr-text-gap', gap: b.left - a.right, text: (el.textContent || '').trim().slice(0, 80) });
          }
        }
      }
      return { issues, showTitles, titles };
    }, size);
    expect(report.issues, `${size.key} : ${JSON.stringify(report.issues)}`).toEqual([]);
    expect(report.showTitles).toEqual([
      'Le terrain sportif',
      'The Tommy John Show',
      'Conduite Antisportive',
      'The Power Hour',
      'Remparts de Québec',
    ]);
    const zbar = spawnSync('zbarimg', ['-q', '--raw', '--version'], { encoding: 'utf8' });
    if (zbar.error && zbar.error.code === 'ENOENT') {
      test.info().annotations.push({ type: 'note', description: 'zbarimg absent : décodage des QR sauté' });
    } else {
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'radio-qr-'));
      const nodes = page.locator('.qr');
      const n = await nodes.count();
      const decoded = [];
      for (let i = 0; i < n; i++) {
        const expected = await nodes.nth(i).locator('svg').getAttribute('data-url');
        const file = path.join(dir, `${size.key}-${i}.png`);
        await nodes.nth(i).screenshot({ path: file });
        const dec = spawnSync('zbarimg', ['-q', '--raw', file], { encoding: 'utf8' });
        const got = String(dec.stdout || '').trim();
        expect(dec.status, `${size.key} QR ${i} (${expected}) : ${dec.stderr || 'zbar'}`).toBe(0);
        expect(got, `${size.key} QR ${i}`).toBe(expected);
        decoded.push(got);
      }
      expect(decoded).toContain('https://www.cjlo.com/shows/the-tommy-john-show');
      expect(decoded).toContain('https://chyz.ca/emission/conduite-antisportive/');
    }
  }
});
