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
import { pdfOverlaps } from './revue-pdf-check.mjs';
import { imposeBooklet } from './revue-livret.mjs';
import { publishRevueVideo } from './revue-video-encode.mjs';
import { createRequire } from 'node:module';
const { syncEditionPdfLinks } = createRequire(import.meta.url)('./revue-render.js');
const { renderLinkedInCarousel, renderTikTokCarousel, carouselAlts, fitSportsLists, fitPhotos, dropBrokenCoverCards, W: LI_W, H: LI_H, TT_W, TT_H, IG_W, IG_H } = createRequire(import.meta.url)('./revue-linkedin.js');
const { revueWantsVideo } = createRequire(import.meta.url)('./revue-video.js');

const root = join(dirname(fileURLToPath(import.meta.url)), '../..');
const PORT = Number(process.env.PW_PORT || 4193);
/** Articles qui peuvent sortir du livret de la semaine pour qu'il tienne sur une feuille 11 × 17 (4 pages Lettre). */
const LIVRET_MAX_CUT = 6;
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

export async function printEdition(browser, id) {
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
    let n = 0;
    for (const f of document.querySelectorAll('figure')) {
      const im = f.querySelector('img');
      if (im && !im.naturalWidth) { f.remove(); n++; continue; }
      // Photo en bande (plus de 2,2 fois plus large que haute) : imprimée sur toute la colonne (revue.css, .is-strip).
      if (im && f.classList.contains('revue-item__fig') && im.naturalWidth / im.naturalHeight > 2.2) f.classList.add('is-strip');
      // Photo verticale ou presque carrée (affiche, couverture de livre, logo) : entière et centrée, jamais recadrée en 16:9.
      if (im && f.classList.contains('revue-item__fig') && im.naturalWidth / im.naturalHeight < 1.15) f.classList.add('is-tall');
    }
    return n;
  });
  if (dropped) console.log(`   ${dropped} figure(s) sans image retirée(s) de l'impression`);
  await page.emulateMedia({ media: 'print' });
  // Calibrage : si une version resserrée (revue.css, html.revue-fit-1 / -2) tient sur moins de pages, on la garde.
  // Sans lui, quelques lignes de météo débordaient seules sur une dernière page (revue du soir du 30 nov. 2026).
  const pagesOf = (buf) => (buf.toString('latin1').match(/\/Type\s*\/Page[^s]/g) || []).length;
  const setFit = (n) => page.evaluate((k) => { const c = document.documentElement.classList; c.remove('revue-fit-1', 'revue-fit-2', 'revue-fit-3', 'revue-fit-air-1', 'revue-fit-air-2'); if (k === 3) c.add('revue-fit-2'); if (k) c.add(`revue-fit-${k}`); }, n);
  // Remplissage de la dernière page : hauteur imprimée (dernière rangée de pixels non blancs au-dessus du pied de page)
  // rapportée à la hauteur utile, sur un rendu en gris à 20 ppp (pdftoppm). Compter les lignes de texte trompait :
  // une grille de jeux compte beaucoup de lignes courtes pour peu de hauteur.
  const pageFills = (buf) => {
    const f = join(outDir, '.fill-probe.pdf');
    writeFileSync(f, buf);
    try {
      const out = [];
      for (let n = 1; n <= pagesOf(buf); n++) {
        const pgm = execFileSync('pdftoppm', ['-r', '20', '-gray', '-f', String(n), '-l', String(n), f], { maxBuffer: 16 << 20 });
        const head = pgm.toString('latin1', 0, 40).match(/^P5\s+(\d+)\s+(\d+)\s+(\d+)\s/);
        if (!head) { out.push(1); continue; }
        const [w, h] = [Number(head[1]), Number(head[2])], off = head[0].length;
        const top = Math.round(h * 0.05), foot = Math.round(h * 0.92);
        let last = top;
        for (let y = top; y < foot; y++) for (let x = 0; x < w; x++) if (pgm[off + y * w + x] < 200) { last = y; break; }
        // Une page « pleine » : au moins une colonne descend jusqu'en bas ; on mesure aussi le plus grand trou
        // vertical (rangées blanches consécutives), pour refuser une page coupée en deux (Légal p. 1, 30 nov. 2026).
        let gap = 0, run = 0;
        // Rangée « vide » : moins de 2 % de pixels foncés (les filets entre colonnes la traversent sans la remplir).
        for (let y = top; y <= last; y++) { let dark = 0; for (let x = 0; x < w; x++) if (pgm[off + y * w + x] < 200) dark++; run = dark < w * 0.02 ? run + 1 : 0; gap = Math.max(gap, run); }
        out.push({ fill: (last - top) / (foot - top), gap: gap / (foot - top) });
      }
      return out;
    } catch { return []; } finally { rmSync(f, { force: true }); }
  };
  const lastPageFill = (buf) => { const p = pageFills(buf); return p.length ? p.at(-1).fill : 1; };
  // Pages pleines avant la dernière, sans grand trou vertical nulle part (une demi-page vide sous la une, etc.), et
  // aucun mot imprimé sur un autre (revue-pdf-check.mjs ; météo du Tabloïd et de l'A3 au calibrage fit-2, 12 au 14 déc. 2026).
  const overlaps = (buf) => (pdfOverlaps(buf) || []).length;
  const layoutOk = (buf) => pageFills(buf).every((p, i, a) => p.gap < 0.12 && (i === a.length - 1 || p.fill > 0.85)) && !overlaps(buf);
  // Écart à une mise en page pleine (0 si layoutOk) : somme des trous et des manques de remplissage ; infini si des mots se chevauchent.
  const badness = (buf) => {
    if (overlaps(buf)) return Infinity;
    const p = pageFills(buf);
    return p.reduce((s, q, i) => s + Math.max(0, (q.gap ?? 0) - 0.12 + 1e-9) + (i < p.length - 1 ? Math.max(0, 0.85 - (q.fill ?? 1) + 1e-9) : 0), 0);
  };
  for (const fmt of FORMATS) {
    const dest = join(outDir, fmt.file);
    const opts = { format: fmt.format, printBackground: false, preferCSSPageSize: true };
    await setFit(0);
    let best = await page.pdf(opts), fit = 0;
    for (const k of [1, 2, 3]) {
      if (pagesOf(best) <= 1) break;
      await setFit(k);
      const buf = await page.pdf(opts);
      if (pagesOf(buf) < pagesOf(best) && layoutOk(buf)) { best = buf; fit = k; break; }
    }
    // Dernière page remplie à moins de la moitié sans pouvoir la supprimer : version plus aérée (photos, texte) si elle
    // garde le même nombre de pages, pour répartir le contenu au lieu de laisser une fin de journal presque vide.
    // Édition d'une seule page (peu d'articles) : aérée dès qu'il reste plus de 15 % de blanc en bas, la photo de une
    // grandit (revue.css) ; un tiers de page restait vide sous une photo de 3 cm (Tabloïd du 13 déc. au matin).
    if (!fit && lastPageFill(best) < (pagesOf(best) === 1 ? 0.85 : 0.5)) {
      for (const k of [2, 1]) {
        await setFit(`air-${k}`);
        const buf = await page.pdf(opts);
        if (pagesOf(buf) === pagesOf(best) && lastPageFill(buf) > lastPageFill(best) && layoutOk(buf)) { best = buf; fit = `air-${k}`; break; }
      }
    }
    // Suite des articles (texte original, 450 caractères au plus) : on en dévoile le plus possible, dans l'ordre des
    // articles, tant que le nombre de pages ne change pas et que la mise en page reste pleine et sans trou.
    const nSuite = await page.evaluate(() => document.querySelectorAll('.revue-cols .revue-item:has(> .revue-item__suite)').length);
    let shown = 0;
    if (nSuite) {
      const keepFit = fit;
      await setFit(keepFit || 0);
      // Article par article, en partant de la fin (près des vides) : on garde chaque suite qui ne coûte ni page ni
      // trou ; allonger un article de la page 1 pouvait renvoyer toute la revue de presse en page 2.
      const set = (on) => page.evaluate((ids) => { const list = [...document.querySelectorAll('.revue-cols .revue-item:has(> .revue-item__suite)')]; list.forEach((el, i) => el.classList.toggle('suite-on', ids.includes(i))); }, on);
      // Mise en page déjà fautive (trou sous un article avec photo qui ne tenait plus en bas de colonne, A4, 15 déc.
      // 2026) : une suite qui réduit le trou est gardée aussi ; jamais une qui l'agrandit ou fait chevaucher des mots.
      const on = [];
      let worst = badness(best);
      for (let i = nSuite - 1; i >= 0; i--) {
        await set([...on, i]);
        const buf = await page.pdf(opts);
        if (pagesOf(buf) !== pagesOf(best)) continue;
        const b = badness(buf);
        if (b <= worst) { on.push(i); best = buf; worst = b; }
      }
      shown = on.length;
      await set([]);
    }
    if (shown) console.log(`   ${fmt.file} : suite de ${shown} article(s) sur ${nSuite}`);
    await setFit(0);
    if (!layoutOk(best)) console.log(`::warning::${id} ${fmt.file} : trou vertical ou page incomplète avant la dernière (${JSON.stringify(pageFills(best).map((p) => [Math.round(p.fill * 100), Math.round(p.gap * 100)]))})`);
    const crossed = pdfOverlaps(best) || [];
    if (crossed.length) console.log(`::warning::${id} ${fmt.file} : ${crossed.length} mot(s) imprimé(s) sur d'autres, p. ${[...new Set(crossed.map((x) => x.page))].join(', ')} (ex. « ${crossed[0].a} » / « ${crossed[0].b} »)`);
    writeFileSync(dest, best);
    if (fit) console.log(`   ${fmt.file} : calibrage ${fit} (${pagesOf(best)} p.)`);
    const longName = `le-radar-revue-${id}-${fmt.file}`;
    copyFileSync(dest, join(outDir, longName));
    console.log('  ', fmt.file, longName);
  }
  // Livret de la revue de la semaine (revue-livret.mjs) : pages Lettre imposées sur 11 × 17, recto verso, à plier.
  // 4 pages pleines (une feuille) ; au besoin, la météo (une prévision de 36 h dans un livret lu toute la semaine), puis
  // les articles les plus anciens sortent du livret (jamais de la page ni des autres PDF), au plus LIVRET_MAX_CUT ;
  // sinon 8 pages. Facultatif : un échec n'empêche ni les autres PDF ni la publication.
  if (/-semaine$/.test(id)) {
    const files = [join(outDir, 'livret.pdf'), join(outDir, `le-radar-revue-${id}-livret.pdf`)];
    try {
      const raw = JSON.parse(readFileSync(join(root, 'data/revue/reviews', `${id}.json`), 'utf8'));
      const cutOrder = (raw.items || []).slice(1).sort((a, b) => Date.parse(a.date || 0) - Date.parse(b.date || 0)).map((x) => `a-${x.id}`);
      // Spécificité très haute : les règles d'impression (revue.css) forcent display à coups de !important.
      await page.addStyleTag({ content: ':root:root:root:root:root:root .livret-cut { display: none !important; }' });
      // Niveau 0 : tout ; 1 : sans météo ; 1 + k : sans météo ni les k articles les plus anciens.
      const cut = (level) => page.evaluate(({ meteo, ids }) => {
        document.querySelectorAll('.livret-cut').forEach((el) => el.classList.remove('livret-cut'));
        if (meteo) document.querySelectorAll('.revue-meteo').forEach((el) => el.classList.add('livret-cut'));
        for (const i of ids) document.getElementById(i)?.classList.add('livret-cut');
      }, { meteo: level >= 1, ids: cutOrder.slice(0, Math.max(0, level - 1)) });
      const opts = { format: 'Letter', printBackground: false, preferCSSPageSize: true };
      const tried = [];
      const fits = async (maxPages, maxLevel) => {
        for (let level = 0; level <= Math.min(maxLevel, cutOrder.length + 1); level++) {
          await cut(level);
          for (const f of [0, 1, 2, 3]) {
            await setFit(f);
            const buf = await page.pdf(opts);
            const n = pagesOf(buf);
            if (n <= maxPages && !overlaps(buf)) tried.push({ buf, level, f, n });
            if (n <= maxPages && layoutOk(buf)) return { buf, level, f, n };
          }
        }
        return null;
      };
      // Sinon : 8 pages, la plus longue version sans chevauchement (moins de pages blanches au dos).
      const chosen = (await fits(4, LIVRET_MAX_CUT + 1)) || (await fits(8, 0))
        || tried.filter((t) => t.n <= 8 && t.level === 0).sort((a, b) => b.n - a.n)[0];
      await cut(0);
      await setFit(0);
      if (!chosen) throw new Error(`plus de 8 pages Lettre même resserré`);
      writeFileSync(files[0], imposeBooklet(chosen.buf));
      copyFileSync(files[0], files[1]);
      const out = [chosen.level >= 1 ? 'sans météo' : '', chosen.level > 1 ? `${chosen.level - 1} article(s) parmi les plus anciens hors livret` : '', chosen.f ? `calibrage ${chosen.f}` : ''].filter(Boolean);
      console.log(`   livret.pdf : ${chosen.n} p. Lettre sur ${Math.ceil(Math.max(4, chosen.n) / 4)} feuille(s) 11 × 17${out.length ? ` (${out.join(', ')})` : ''}`);
    } catch (e) {
      for (const f of files) rmSync(f, { force: true });
      console.log(`::warning::${id} livret.pdf non produit (${String(e?.message || e).slice(0, 160)}) ; les autres PDF restent.`);
    }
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
  await settleCarousel(page);
  console.log('   photos entières (4:5)', await page.evaluate(fitPhotos));
  const outDir = join(root, 'revues', id);
  await page.screenshot({ path: join(outDir, 'linkedin-cover.jpg'), type: 'jpeg', quality: 82, clip: { x: 0, y: 0, width: LI_W, height: LI_H } });
  const dest = join(outDir, 'linkedin.pdf');
  await page.pdf({ path: dest, width: `${LI_W}px`, height: `${LI_H}px`, printBackground: true, preferCSSPageSize: true });
  copyFileSync(dest, join(outDir, `le-radar-revue-${id}-linkedin.pdf`));
  console.log('   linkedin.pdf', `le-radar-revue-${id}-linkedin.pdf`, 'linkedin-cover.jpg');
  // Mêmes pages en images 4:5 (Facebook et les autres réseaux, qui n'acceptent pas de PDF) + carrousel.json
  // (fichiers et textes alternatifs), lu par scripts/social/une-run.mjs → revueCarousel.
  for (const f of readdirSync(outDir)) if (/^carrousel-\d+\.jpg$/.test(f)) rmSync(join(outDir, f));
  const alts = carouselAlts(model), shots = page.locator('.li-page'), n = await shots.count(), files = [];
  for (let i = 0; i < n; i++) {
    const f = `carrousel-${i + 1}.jpg`;
    await shots.nth(i).screenshot({ path: join(outDir, f), type: 'jpeg', quality: 85 });
    files.push({ file: f, alt: alts[i] || '' });
  }
  await page.close();
  // Instagram : mêmes pages en 3:4 1080 × 1440 (29 nov. 2026). Échec : pas de clé instagram, Instagram reprend les pages 4:5.
  let instagram = null;
  try { instagram = { width: IG_W, height: IG_H, pages: await printInstagram(browser, id, model, alts) }; }
  catch (e) { console.log(`::warning::pages Instagram 3:4 de ${id} non générées (${e.message || e}) ; Instagram prendra les pages 4:5.`); }
  writeFileSync(join(outDir, 'carrousel.json'), JSON.stringify({ id, width: LI_W, height: LI_H, pages: files, ...(instagram ? { instagram } : {}) }, null, 1) + '\n');
  console.log(`   carrousel-1..${n}.jpg${instagram ? ` instagram-1..${instagram.pages.length}.jpg` : ''} carrousel.json`);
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


/** Photos chargées ; article sans photo en mise en page sans photo ; page finale ramenée au-dessus de l'encadré du lien. */
async function settleCarousel(page) {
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
}

/**
 * Carrousel Instagram 3:4 (1080 × 1440, 29 nov. 2026) : les pages du carrousel 4:5, la hauteur en plus à la photo.
 * Fichiers : revues/<id>/instagram-<n>.jpg, listés dans carrousel.json (clé instagram) par printLinkedIn.
 */
async function printInstagram(browser, id, model, alts) {
  const html = renderLinkedInCarousel(model, { instagram: true });
  const page = await browser.newPage({ viewport: { width: IG_W, height: IG_H } });
  try {
    const at = `http://127.0.0.1:${PORT}/revues/${id}/__instagram.html`;
    await page.route(at, (route) => route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: html }));
    await page.route(/\.(jpe?g|png|webp|avif)(\?.*)?$/i, async (route) => {
      try {
        const res = await route.fetch();
        const buf = await res.body();
        let out = buf;
        try { out = execFileSync('convert', ['-', '-auto-orient', '-resize', `${IG_W}x${IG_H}>`, '-strip', '-quality', '80', 'jpg:-'], { input: buf, maxBuffer: 64 << 20 }); } catch { /* ImageMagick absent : original */ }
        await route.fulfill({ status: res.status(), contentType: 'image/jpeg', body: out });
      } catch { await route.continue(); }
    });
    await page.goto(at, { waitUntil: 'load', timeout: 60_000 });
    await page.evaluate(() => document.fonts.ready.then(() => true));
    console.log('   sport (Instagram 3:4)', JSON.stringify(await page.evaluate(fitSportsLists)));
    await settleCarousel(page);
    console.log('   photos entières (Instagram 3:4)', await page.evaluate(fitPhotos));
    const outDir = join(root, 'revues', id);
    for (const f of readdirSync(outDir)) if (/^instagram-\d+\.jpg$/.test(f)) rmSync(join(outDir, f));
    const shots = page.locator('.li-page'), n = await shots.count(), files = [];
    for (let i = 0; i < n; i++) {
      const f = `instagram-${i + 1}.jpg`;
      await shots.nth(i).screenshot({ path: join(outDir, f), type: 'jpeg', quality: 85 });
      files.push({ file: f, alt: alts[i] || '' });
    }
    return files;
  } finally { await page.close(); }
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
