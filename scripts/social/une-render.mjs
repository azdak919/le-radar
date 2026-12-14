// Rendu sans tête des images « La une du matin / du soir » (affiches/social-une.html) avec Playwright.
// renderImages(model, { outDir, formats }) → { portrait: { file, bytes, width, height, shown, sports }, story: …, paysage: … }
// JPEG ≤ MAX_IMAGE_BYTES (Bluesky : 976 Ko), qualité réduite au besoin.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { IMAGE_SIZES, MAX_IMAGE_BYTES, frDay, frDayYear, frTypo, frShort } from './une-lib.mjs';
const frShortDay = (ymd, n) => frShort(new Date(Date.parse(ymd + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10));

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');

function startServer(port) {
  return new Promise((resolve, reject) => {
    const child = spawn('python3', ['-c', `from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler as H; H.log_message=lambda *a: None; ThreadingHTTPServer(('127.0.0.1', ${port}), H).serve_forever()`], { cwd: ROOT, stdio: ['ignore', 'ignore', 'pipe'] });
    child.stderr.on('data', b => { if (String(b).includes('Address already in use')) reject(new Error(String(b))); });
    setTimeout(() => resolve(child), 600);
  });
}

/** Modèle passé à la page : seulement ce qu'elle affiche. Images : miroir le-radar.ca d'abord (le dépôt n'a pas les fichiers miroir). */
export function pageModel(model) {
  // Story « Jour de match » (match-story-lib.mjs) : modèle déjà réduit à l'affiche.
  if (model.match) return { match: model.match, slot: { kind: 'match' } };
  return {
    slot: { label: model.slot.label, kind: model.slot.id, day: model.slot.day, dayLabel: frDay(model.slot.day).replace(/^./, c => c.toUpperCase()),
      dayLabelYear: frDayYear(model.slot.day).replace(/^./, c => c.toUpperCase()),
      // Prochaine édition (date absolue) : bandeau bas de la story, dans la zone recouverte par l'interface d'Instagram et de Facebook.
      next: model.slot.id === 'soir' ? `La une du matin · ${frShortDay(model.slot.day, 1)} · 7 h 45` : `La une du soir · ${frShortDay(model.slot.day, 0)} · 19 h 30` },
    sports: model.sports || { results: [], next: [] }, radio: model.radio || [],
    items: model.items.map((x, i) => ({ title: frTypo(x.title), byline: x.byline, source: String(x.source || '').trim(), place: x.place || '', placeColor: x.placeColor || '', sport: x.sport || '', hook: i === 0 ? frTypo(x.hook || '') : '', credit: x.credit || '', focalY: x.focalY, focalX: x.focalX, quiet: !!x.quiet, art: x.art || null, stations: x.stations || [], pageUrl: x.pageUrl || (x.id ? `https://le-radar.ca/article/${x.id}/` : ''), images: [...new Set([x.siteImage, ...(x.images || []).filter(u => /^https:/.test(u))].filter(Boolean))] })),
  };
}

export async function renderImages(model, { outDir, formats = ['portrait', 'story', 'paysage'], prefix = 'une', port = Number(process.env.UNE_PORT || 4193), optionalFormats = [] } = {}) {
  const { chromium } = await import('@playwright/test');
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, `${prefix}-page.json`), JSON.stringify(pageModel(model), null, 1));
  const server = await startServer(port), browser = await chromium.launch();
  const out = {};
  try {
    const optional = new Set(optionalFormats);
    for (const format of formats) {
      const size = IMAGE_SIZES[format];
      if (!size) { if (optional.has(format)) continue; throw new Error(`format inconnu : ${format}`); }
      const { width, height } = size;
      const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
      try {
        await page.goto(`http://127.0.0.1:${port}/affiches/social-une.html`, { waitUntil: 'load' });
        const info = await page.evaluate(arg => window.renderUne(arg), { model: pageModel(model), format });
        const box = await page.evaluate(() => {
          window.scrollTo(0, 0);
          const r = document.getElementById('card').getBoundingClientRect();
          return { x: r.x, y: r.y, w: r.width, h: r.height };
        });
        if (box.x !== 0 || box.y !== 0 || box.w !== width || box.h !== height) {
          throw new Error(`image ${format} : la carte n’est pas plein cadre (${box.x}, ${box.y}, ${box.w}×${box.h}, attendu 0, 0, ${width}×${height})`);
        }
        const file = path.join(outDir, `${prefix}-${format}-${width}x${height}.jpg`);
        let buf;
        for (const quality of [88, 80, 72, 64]) { buf = await page.locator('#card').screenshot({ type: 'jpeg', quality }); if (buf.length <= MAX_IMAGE_BYTES) break; }
        if (info.overflow) console.log(`::warning::image ${format} : débordement résiduel`);
        if (buf.length > MAX_IMAGE_BYTES) throw new Error(`image ${format} trop lourde (${buf.length} o)`);
        fs.writeFileSync(file, buf);
        out[format] = { file, bytes: buf.length, width, height, ...info };
      } catch (e) {
        if (!optional.has(format)) throw e;
        console.log(`Image ${format} indisponible (${String(e.message).slice(0, 160)}) : repli sur le format suivant.`);
      } finally { await page.close(); }
    }
  } finally { await browser.close(); server.kill(); }
  return out;
}

/**
 * Traduction vers le français avec le module du site (translate.js, window.RadarTranslate.translateText), chargé dans un
 * navigateur sans tête : mêmes moteurs, même filtrage et même cache que le site. Renvoie { translate(texte), close() }.
 */
export async function createTranslator({ port = Number(process.env.UNE_PORT || 4193) + 1, timeoutMs = 20000 } = {}) {
  const { chromium } = await import('@playwright/test');
  const server = await startServer(port), browser = await chromium.launch();
  const page = await browser.newPage();
  await page.goto(`http://127.0.0.1:${port}/affiches/social-une.html`, { waitUntil: 'load' });
  await page.addScriptTag({ url: '/translate.js' });
  const translate = text => Promise.race([
    page.evaluate(t => window.RadarTranslate.translateText(t, 'fr'), String(text || '')),
    new Promise((_, rej) => setTimeout(() => rej(new Error('délai de traduction dépassé')), timeoutMs)),
  ]);
  return { translate, close: async () => { await browser.close(); server.kill(); } };
}
