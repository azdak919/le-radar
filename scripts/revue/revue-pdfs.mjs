#!/usr/bin/env node
/**
 * Publie les PDF d'une édition (Lettre, Légal, Tabloïd, A4, A3) à côté de
 * index.html, pour le bouton « Télécharger le PDF ». Impression identique
 * aux tests tests/print-formats.spec.mjs (printBackground: false).
 *
 *   node scripts/revue/revue-pdfs.mjs --id 2026-11-17-soir
 *   node scripts/revue/revue-pdfs.mjs --id soir
 *   node scripts/revue/revue-pdfs.mjs --all
 *
 * « matin » / « soir » se résolvent vers l'édition correspondante la plus récente
 * déjà écrite sous revue/ (via data/revue/index.json). Le workflow doit pourtant
 * passer l'identifiant complet AAAA-MM-JJ-matin|soir : un --id matin seul a
 * fait échouer la publication du 18 nov. 2026 avant le commit.
 */
import { spawn, execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { listEditionDirs, resolveEditionId } from './revue-pdf-id.mjs';
import { socialModel, withVenues, latestPostTime, extraSports } from './revue-social-pick.mjs';
import { publishRevueVideo } from './revue-video-encode.mjs';
import { createRequire } from 'node:module';
const { syncEditionPdfLinks } = createRequire(import.meta.url)('./revue-render.js');
const { renderLinkedInCarousel, renderTikTokCarousel, carouselAlts, fitSportsLists, fitPhotos, dropBrokenCoverCards, W: LI_W, H: LI_H, TT_W, TT_H } = createRequire(import.meta.url)('./revue-linkedin.js');
const { revueWantsVideo } = createRequire(import.meta.url)('./revue-video.js');

const root = join(dirname(fileURLToPath(import.meta.url)), '../..');
const PORT = Number(process.env.PW_PORT || 4193);
const FORMATS = [
  { file: 'lettre.pdf', format: 'Letter' },
  { file: 'legal.pdf', format: 'Legal' },
  { file: 'tabloid.pdf', format: 'Tabloid' },
  { file: 'a4.pdf', format: 'A4' },
  { file: 'a3.pdf', format: 'A3' },
];

function startServer() {
  return new Promise((resolve, reject) => {
    const child = spawn(
      'python3',
      ['-c', `from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler; ThreadingHTTPServer(('127.0.0.1', ${PORT}), SimpleHTTPRequestHandler).serve_forever()`],
      { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] },
    );
    child.stderr.on('data', (buf) => {
      if (String(buf).includes('Address already in use')) reject(new Error(String(buf)));
    });
    setTimeout(() => resolve(child), 500);
  });
}

async function printEdition(browser, id) {
  const pageUrl = `http://127.0.0.1:${PORT}/revues/${id}/`;
  const outDir = join(root, 'revues', id);
  mkdirSync(outDir, { recursive: true });
  const page = await browser.newPage();
  await page.goto(pageUrl, { waitUntil: 'domcontentloaded', timeout: 60_000 });
  await page.waitForSelector('article.revue, .revue-wire', { timeout: 20_000 });
  await page.evaluate(() => {
    document.querySelectorAll('details').forEach((d) => { d.open = true; });
  });
  // Images en loading="lazy" : sans défilement, celles du bas ne se chargeaient jamais à l'impression.
  // On les charge toutes, puis on retire les figures dont l'image a échoué : sinon la figure tombe à
  // largeur nulle et son crédit s'imprime une lettre par ligne (revue du soir du 25 nov. 2026, p. 2).
  const dropped = await page.evaluate(async () => {
    const imgs = [...document.images];
    imgs.forEach((i) => { i.loading = 'eager'; });
    await Promise.all(imgs.map((i) => (i.complete && i.naturalWidth) ? null : new Promise((r) => {
      i.addEventListener('load', r, { once: true }); i.addEventListener('error', r, { once: true }); setTimeout(r, 15000);
    })));
    // Jamais agrandie au-delà de sa résolution utile (≈ 150 ppp : 96 px CSS par pouce) : la photo de une du
    // 30 nov. 2026 (605 px de large à la source) était étirée sur 17 cm en Tabloïd, floue.
    for (const im of document.querySelectorAll('.revue img')) {
      if (!im.naturalWidth || im.closest('.revue-flag, .revue-colophon')) continue;
      // Variable lue par revue.css (min() avec la largeur prévue) : un max-width en % sur une vignette dont le cadre
      // prend la largeur de l'image se résolvait à zéro et la vignette disparaissait.
      im.style.setProperty('--res-max', `${Math.round(im.naturalWidth * 96 / 150)}px`);
    }
    let n = 0;
    for (const f of document.querySelectorAll('figure')) {
      const im = f.querySelector('img');
      if (im && !im.naturalWidth) { f.remove(); n++; continue; }
      // Photo en bande (plus de 2,2 fois plus large que haute) : imprimée sur toute la colonne (revue.css, .is-strip).
      if (im && f.classList.contains('revue-item__fig') && im.naturalWidth / im.naturalHeight > 2.2) f.classList.add('is-strip');
    }
    return n;
  });
  if (dropped) console.log(`   ${dropped} figure(s) sans image retirée(s) de l'impression`);
  await page.emulateMedia({ media: 'print' });
  // ── Calibrage ──────────────────────────────────────────────────────────────────────────────────────────────
  // Plusieurs versions par format, notées sur le PDF lui-même (rendu en gris à 30 ppp) ; on garde la meilleure.
  // Note = pages + 6 × vide au bas des colonnes avant la dernière page + 0,3 × vide de la dernière page : un trou en
  // milieu de journal coûte plus cher qu'une page de plus.
  // Essais : resserrement (html.revue-fit-1..3 : météo, interlignes, sudoku ; jamais les photos), ordre des rubriques
  // après la revue de presse (impression seulement), puis suites d'articles et de la une gardées si la note baisse.
  // Historique : 30 nov. 2026, demi-pages vides, colonnes arrêtées au milieu, rubriques commencées en bas de colonne.
  const COLS = { 'lettre.pdf': 2, 'a4.pdf': 2, 'legal.pdf': 3, 'tabloid.pdf': 4, 'a3.pdf': 4 };
  const pagesOf = (buf) => (buf.toString('latin1').match(/\/Type\s*\/Page[^s]/g) || []).length;
  const setFit = (n) => page.evaluate((k) => { const c = document.documentElement.classList; c.remove('revue-fit-1', 'revue-fit-2', 'revue-fit-3', 'revue-fit-air-1', 'revue-fit-air-2'); if (k === 3) c.add('revue-fit-2'); if (k) c.add(`revue-fit-${k}`); }, n);
  /** Vide au bas de chaque colonne, par page (0 = pleine, 1 = vide). */
  const columnVoids = (buf, k) => {
    const f = join(outDir, '.fill-probe.pdf');
    writeFileSync(f, buf);
    try {
      const out = [];
      for (let n = 1; n <= pagesOf(buf); n++) {
        const pgm = execFileSync('pdftoppm', ['-r', '30', '-gray', '-f', String(n), '-l', String(n), f], { maxBuffer: 16 << 20 });
        const head = pgm.toString('latin1', 0, 40).match(/^P5\s+(\d+)\s+(\d+)\s+(\d+)\s/);
        if (!head) { out.push(Array(k).fill(0)); continue; }
        const [w, h] = [Number(head[1]), Number(head[2])], off = head[0].length;
        const top = Math.round(h * 0.05), foot = Math.round(h * 0.9), left = Math.round(w * 0.06), cw = (w * 0.88) / k;
        const cols = [];
        for (let c = 0; c < k; c++) {
          const x0 = Math.round(left + c * cw + 3), x1 = Math.round(left + (c + 1) * cw - 3);
          let last = top;
          for (let y = top; y < foot; y++) { let dark = 0; for (let x = x0; x < x1; x++) if (pgm[off + y * w + x] < 180) dark++; if (dark > (x1 - x0) * 0.03) last = y; }
          cols.push((foot - last) / (foot - top));
        }
        out.push(cols);
      }
      return out;
    } finally { rmSync(f, { force: true }); }
  };
  const scoreOf = (buf, k) => {
    const v = columnVoids(buf, k), n = v.length;
    const mid = v.slice(0, -1).flat().reduce((t, x) => t + Math.max(0, x - 0.04), 0) / k;
    const last = v.length ? v.at(-1).reduce((t, x) => t + x, 0) / k : 0;
    return { score: n + 6 * mid + 0.3 * last, pages: n, mid, last };
  };
  // Ordres des rubriques après la revue de presse (l'ours ferme toujours la dernière colonne).
  const ORDERS = [['radio', 'sport', 'jeux', 'meteo'], ['sport', 'radio', 'jeux', 'meteo'], ['radio', 'jeux', 'sport', 'meteo'], ['jeux', 'radio', 'sport', 'meteo'], ['radio', 'sport', 'meteo', 'jeux']];
  const setOrder = (order) => page.evaluate((o) => {
    const cols = document.querySelector('.revue-cols'); if (!cols) return;
    const pick = { radio: '#radio', sport: '#sport', jeux: '.revue-jeux', meteo: '.revue-meteo' };
    const colo = cols.querySelector('.revue-colophon');
    for (const key of o) { const el = cols.querySelector(`:scope > ${pick[key]}`); if (el) cols.insertBefore(el, colo); }
  }, order);
  const SUITES = '.revue-cols .revue-item:has(> .revue-item__suite)';
  const setSuites = (on) => page.evaluate(([sel, ids]) => { [...document.querySelectorAll(sel)].forEach((el, i) => el.classList.toggle('suite-on', ids.includes(i))); }, [SUITES, on]);
  const setUne = (on) => page.evaluate((v) => document.documentElement.classList.toggle('une-suite-on', v), on);
  for (const fmt of FORMATS) {
    const dest = join(outDir, fmt.file);
    const opts = { format: fmt.format, printBackground: false, preferCSSPageSize: true };
    const k = COLS[fmt.file] || 2;
    const render = async () => { const buf = await page.pdf(opts); return { buf, ...scoreOf(buf, k) }; };
    let best = null, choice = null;
    for (const order of ORDERS) {
      await setOrder(order);
      for (const fit of [0, 1, 2, 3]) {
        await setFit(fit);
        const r = await render();
        if (!best || r.score < best.score - 1e-6) { best = r; choice = { order, fit }; }
      }
    }
    await setOrder(choice.order); await setFit(choice.fit);
    // Suites d'articles, en partant de la fin (près des vides), puis suite de la une : gardées si la note baisse.
    const nSuite = await page.evaluate((sel) => document.querySelectorAll(sel).length, SUITES);
    const on = [];
    for (let i = nSuite - 1; i >= 0; i--) {
      await setSuites([...on, i]);
      const r = await render();
      if (r.score < best.score - 1e-6) { on.push(i); best = r; }
    }
    await setSuites(on);
    let une = false;
    if (await page.evaluate(() => !!document.querySelector('.revue-une__suite'))) {
      await setUne(true);
      const r = await render();
      if (r.score < best.score - 1e-6) { best = r; une = true; } else await setUne(false);
    }
    console.log(`   ${fmt.file} : ${best.pages} p., ordre ${choice.order.join('>')}, resserrement ${choice.fit}, suites ${on.length}/${nSuite}${une ? ', suite de la une' : ''} · vide en colonnes ${Math.round(best.mid * 100)} %, dernière page ${Math.round(best.last * 100)} %`);
    if (best.mid > 0.15) console.log(`::warning::${id} ${fmt.file} : colonnes arrêtées avant le bas (${Math.round(best.mid * 100)} % de page cumulés)`);
    await setSuites([]); await setUne(false); await setFit(0); await setOrder(ORDERS[0]);
    writeFileSync(dest, best.buf);
    const longName = `le-radar-revue-${id}-${fmt.file}`;
    copyFileSync(dest, join(outDir, longName));
    console.log('  ', fmt.file, longName);
  }
  await page.close();
}

/**
 * Carrousel LinkedIn (revues/<id>/linkedin.pdf, pages 1080 × 1350) et sa vignette (linkedin-cover.jpg,
 * exigée par Buffer pour un document). Données : data/revue/reviews/<id>.json.
 */
async function printLinkedIn(browser, id) {
  const file = join(root, 'data/revue/reviews', `${id}.json`);
  if (!existsSync(file)) { console.log(`   (carrousel LinkedIn sauté : ${file} absent)`); return; }
  // Réseaux seulement : les meilleurs articles (note sociale). La page et les PDF d'impression restent complets.
  // Pages sport : jamais un match déjà commencé à la dernière publication prévue (formats.revue), et « Prochains matchs »
  // complété par les matchs réels de sports-masthead.json quand la fenêtre de la revue (3 jours) en donne moins de 5.
  const raw = JSON.parse(readFileSync(file, 'utf8'));
  const { CFG: REVUE_CFG } = await import('../social/revue-post.mjs');
  const notBefore = latestPostTime(REVUE_CFG.slots, raw.edition?.id);
  let masthead = null;
  try { masthead = JSON.parse(readFileSync(join(root, 'sports-masthead.json'), 'utf8')); } catch { /* sans complément */ }
  const extra = extraSports(masthead, raw.edition?.day);
  const model = await withVenues(socialModel(raw, { root, notBefore, extra }));
  console.log(`   sport : matchs annoncés à partir de ${notBefore || '—'} le ${raw.edition?.day}`);
  const html = renderLinkedInCarousel(model);
  const page = await browser.newPage({ viewport: { width: LI_W, height: LI_H } });
  // Servi depuis la même origine que le site local : sinon (about:blank) les polices du site sont refusées.
  const at = `http://127.0.0.1:${PORT}/revues/${id}/__linkedin.html`;
  await page.route(at, (route) => route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: html }));
  // Photos réduites à la taille d'affichage (JPEG q80) : sans ça, Chrome intègre les originaux (44 Mo).
  await page.route(/\.(jpe?g|png|webp|avif)(\?.*)?$/i, async (route) => {
    try {
      const res = await route.fetch();
      const buf = await res.body();
      let out = buf;
      try { out = execFileSync('convert', ['-', '-auto-orient', '-resize', `${LI_W}x${LI_H}>`, '-strip', '-quality', '80', 'jpg:-'], { input: buf, maxBuffer: 64 << 20 }); } catch { /* ImageMagick absent : original */ }
      await route.fulfill({ status: res.status(), contentType: 'image/jpeg', body: out });
    } catch { await route.continue(); }
  });
  await page.goto(at, { waitUntil: 'load', timeout: 60_000 });
  // Pages sport : police mesurée, aucun chevauchement (revue-linkedin.js → fitSportsLists, 30 nov. 2026) ; avant le
  // retrait des lignes de radio de la page de fin, qui dépend de la place laissée par le sport.
  await page.evaluate(() => document.fonts.ready.then(() => true));
  console.log('   sport (4:5)', JSON.stringify(await page.evaluate(fitSportsLists)));
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all([...document.images].map((i) => (i.complete ? null : new Promise((r) => { i.onload = i.onerror = r; setTimeout(r, 15000); }))));
    // Image d'article introuvable : la page passe en mise en page sans photo plutôt qu'un cadre vide.
    for (const im of document.querySelectorAll('.li-photo img')) if (!im.naturalWidth) { const p = im.closest('.li-page'); im.closest('.li-photo').remove(); p.classList.add('li-article--noimg'); }
    for (const im of document.querySelectorAll('.li-cover__img')) if (!im.naturalWidth) im.remove();
    // Page finale : tant que sport et radio débordent au-dessus de l'encadré du lien, retirer la dernière ligne de la
    // liste la plus longue (jamais sous une ligne par liste) ; une liste vidée emporte son titre.
    for (const body of document.querySelectorAll('.li-end__body')) {
      for (let guard = 0; body.scrollHeight > body.clientHeight + 1 && guard < 30; guard++) {
        const lists = [...body.querySelectorAll('.li-list')].sort((a, b) => b.children.length - a.children.length);
        // Voile (data-keep) : jamais retirée.
        const drop = (x) => [...x.children].reverse().find((li) => !li.dataset.keep);
        const l = lists.find((x) => x.children.length > 1 && drop(x));
        if (l) drop(l).remove(); else { const last = lists.find((x) => drop(x)); if (!last) break; last.previousElementSibling?.remove(); last.remove(); }
      }
    }
  });
  console.log('   photos entières (4:5)', await page.evaluate(fitPhotos));
  const outDir = join(root, 'revues', id);
  await page.screenshot({ path: join(outDir, 'linkedin-cover.jpg'), type: 'jpeg', quality: 82, clip: { x: 0, y: 0, width: LI_W, height: LI_H } });
  const dest = join(outDir, 'linkedin.pdf');
  await page.pdf({ path: dest, width: `${LI_W}px`, height: `${LI_H}px`, printBackground: true, preferCSSPageSize: true });
  copyFileSync(dest, join(outDir, `le-radar-revue-${id}-linkedin.pdf`));
  console.log('   linkedin.pdf', `le-radar-revue-${id}-linkedin.pdf`, 'linkedin-cover.jpg');
  // Mêmes pages en images 4:5 (carrousel Facebook et Instagram, qui n'acceptent pas de PDF) + carrousel.json
  // (fichiers et textes alternatifs), lu par scripts/social/une-run.mjs → revueCarousel.
  for (const f of readdirSync(outDir)) if (/^carrousel-\d+\.jpg$/.test(f)) rmSync(join(outDir, f));
  const alts = carouselAlts(model), shots = page.locator('.li-page'), n = await shots.count(), files = [];
  for (let i = 0; i < n; i++) {
    const f = `carrousel-${i + 1}.jpg`;
    await shots.nth(i).screenshot({ path: join(outDir, f), type: 'jpeg', quality: 85 });
    files.push({ file: f, alt: alts[i] || '' });
  }
  writeFileSync(join(outDir, 'carrousel.json'), JSON.stringify({ id, width: LI_W, height: LI_H, pages: files }, null, 1) + '\n');
  console.log(`   carrousel-1..${n}.jpg carrousel.json`);
  await page.close();
  await printTikTok(browser, id, model);
  // Vidéo muette 1:1 (X, Bluesky, Mastodon) seulement à partir de 2 articles.
  // En dessous, les images fixes restent plus confortables à lire (horaires, édition courte).
  // Un échec d'encodage ne bloque pas les carrousels : la publication retombe sur les images.
  if (!revueWantsVideo(raw)) {
    for (const name of ['revue.mp4', 'revue-video.json']) rmSync(join(outDir, name), { force: true });
    console.log(`   revue.mp4 non générée (${(raw.items || []).length} article) : X, Bluesky et Mastodon restent sur les images.`);
  } else {
    try {
      const ranked = socialModel(raw, { root, notBefore, extra, max: 40 }).items;
      const dayMedia = [...new Set((raw.items || []).map((it) => it?.source).filter(Boolean))];
      await publishRevueVideo(browser, {
        id, root, port: PORT,
        model: { ...model, items: ranked.length ? ranked : model.items, dayMedia },
        routeImages: async (route) => {
          if (/icon-512|favicon/i.test(route.request().url())) { await route.continue(); return; }
          try {
            const res = await route.fetch();
            const buf = await res.body();
            let out = buf;
            try { out = execFileSync('convert', ['-', '-auto-orient', '-resize', '1080x1080>', '-strip', '-quality', '80', 'jpg:-'], { input: buf, maxBuffer: 64 << 20 }); } catch { /* ImageMagick absent : original */ }
            await route.fulfill({ status: res.status(), contentType: 'image/jpeg', body: out });
          } catch { await route.continue(); }
        },
      });
    } catch (e) {
      console.log(`::warning::vidéo muette de ${id} non générée (${e.message || e}) ; X, Bluesky et Mastodon resteront sur les images.`);
    }
  }
}


/**
 * Carrousel TikTok 9:16 (1080×1920) dans les zones sûres mesurées (28 nov. 2026).
 * Fichiers : revues/<id>/tiktok-<n>.jpg et tiktok.json, lus par revue-post.
 */
async function printTikTok(browser, id, model) {
  const html = renderTikTokCarousel(model);
  const page = await browser.newPage({ viewport: { width: TT_W, height: TT_H } });
  const at = `http://127.0.0.1:${PORT}/revues/${id}/__tiktok.html`;
  await page.route(at, (route) => route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: html }));
  await page.route(/\.(jpe?g|png|webp|avif)(\?.*)?$/i, async (route) => {
    try {
      const res = await route.fetch();
      const buf = await res.body();
      let out = buf;
      try { out = execFileSync('convert', ['-', '-auto-orient', '-resize', `${TT_W}x${TT_H}>`, '-strip', '-quality', '80', 'jpg:-'], { input: buf, maxBuffer: 64 << 20 }); } catch { /* ImageMagick absent : original */ }
      await route.fulfill({ status: res.status(), contentType: 'image/jpeg', body: out });
    } catch { await route.continue(); }
  });
  await page.goto(at, { waitUntil: 'load', timeout: 60_000 });
  await page.evaluate(() => document.fonts.ready.then(() => true));
  console.log('   sport (TikTok)', JSON.stringify(await page.evaluate(fitSportsLists)));
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all([...document.images].map((i) => (i.complete ? null : new Promise((r) => { i.onload = i.onerror = r; setTimeout(r, 15000); }))));
    for (const im of document.querySelectorAll('.li-photo img')) if (!im.naturalWidth) { const p = im.closest('.li-page'); im.closest('.li-photo').remove(); p.classList.add('li-article--noimg'); }
    for (const body of document.querySelectorAll('.li-end__body')) {
      for (let guard = 0; body.scrollHeight > body.clientHeight + 1 && guard < 30; guard++) {
        const lists = [...body.querySelectorAll('.li-list')].sort((a, b) => b.children.length - a.children.length);
        const drop = (x) => [...x.children].reverse().find((li) => !li.dataset.keep);
        const l = lists.find((x) => x.children.length > 1 && drop(x));
        if (l) drop(l).remove(); else { const last = lists.find((x) => drop(x)); if (!last) break; last.previousElementSibling?.remove(); last.remove(); }
      }
    }
  });
  console.log('   vignettes couverture (TikTok)', await page.evaluate(dropBrokenCoverCards));
  console.log('   photos entières (TikTok)', await page.evaluate(fitPhotos));
  const outDir = join(root, 'revues', id);
  for (const f of readdirSync(outDir)) if (/^tiktok-\d+\.jpg$/.test(f)) rmSync(join(outDir, f));
  const alts = carouselAlts(model), shots = page.locator('.li-page'), n = await shots.count(), files = [];
  for (let i = 0; i < n; i++) {
    const f = `tiktok-${i + 1}.jpg`;
    await shots.nth(i).screenshot({ path: join(outDir, f), type: 'jpeg', quality: 85 });
    files.push({ file: f, alt: alts[i] || '' });
  }
  writeFileSync(join(outDir, 'tiktok.json'), JSON.stringify({ id, width: TT_W, height: TT_H, pages: files }, null, 1) + '\n');
  console.log(`   tiktok-1..${n}.jpg tiktok.json`);
  await page.close();
}

function requestedIds(argv = process.argv, base = root) {
  if (argv.includes('--all')) return listEditionDirs(base);
  const raw = argv.find((a) => a.startsWith('--id='))?.slice(5) || (argv.includes('--id') ? argv[argv.indexOf('--id') + 1] : '');
  return raw ? [resolveEditionId(raw, base)] : [];
}

function syncIds(ids) {
  for (const id of ids) syncEditionPdfLinks(join(root, 'revues', id));
}

async function main() {
  const ids = requestedIds();
  if (!ids.length) {
    console.error('usage: revue-pdfs.mjs --id YYYY-MM-DD-matin|soir | --id matin|soir | --all');
    process.exit(2);
  }
  if (process.argv.includes('--sync-only')) {
    syncIds(ids);
    console.log('liens PDF alignés sur les fichiers présents');
    return;
  }
  const server = await startServer();
  try {
    const browser = await chromium.launch({ headless: true });
    for (const id of ids) {
      if (!existsSync(join(root, 'revues', id, 'index.html'))) {
        console.error('édition introuvable :', id);
        process.exit(1);
      }
      console.log(id);
      await printEdition(browser, id);
      await printLinkedIn(browser, id);
    }
    await browser.close();
  } finally {
    syncIds(ids);
    server.kill('SIGTERM');
  }
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) await main();
