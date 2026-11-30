// Rendu JPEG Playwright des cartes « À écouter ce soir » (3:4 et 4:5).
import fs from 'node:fs';
import path from 'node:path';
import { listenHtml, SIZES, ICON_ASSET } from './formats-listen.mjs';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');
const FONT = {
  FONT_SERIF_700: 'mobile/app/fonts/source-serif-4-700.woff2',
  FONT_SANS_400: 'mobile/app/fonts/inter-400.woff2',
  FONT_SANS_600: 'mobile/app/fonts/inter-600.woff2',
  FONT_SANS_700: 'mobile/app/fonts/inter-700.woff2',
};
const dataUri = (rel, mime) => `data:${mime};base64,${fs.readFileSync(path.join(ROOT, rel)).toString('base64')}`;
const hydrate = html => {
  let out = html;
  for (const [tok, rel] of Object.entries(FONT)) out = out.split(tok).join(dataUri(rel, 'font/woff2'));
  return out.split('ICON_SRC').join(dataUri(ICON_ASSET, 'image/png'));
};

export async function renderListenCards(model, outDir) {
  const { chromium } = await import('@playwright/test');
  fs.mkdirSync(outDir, { recursive: true });
  const browser = await chromium.launch();
  const files = [];
  try {
    for (const sizeKey of ['3x4', '4x5']) {
      const { w, h } = SIZES[sizeKey];
      const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
      await page.setContent(hydrate(listenHtml(model, sizeKey)), { waitUntil: 'load' });
      await page.evaluate(() => document.fonts && document.fonts.ready);
      const file = path.join(outDir, `${sizeKey}.jpg`);
      const buf = await page.locator('.page').screenshot({ type: 'jpeg', quality: 88 });
      fs.writeFileSync(file, buf);
      files.push({ file, sizeKey, w, h, bytes: buf.length });
      await page.close();
    }
  } finally { await browser.close(); }
  return files;
}
