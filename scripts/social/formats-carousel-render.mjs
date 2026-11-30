// Rendu JPEG Playwright du carrousel des résultats (3:4 et 4:5).
// Polices SIL OFL du dépôt (Source Serif 4, Inter). Logo officiel : assets/icon-512.png.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
const { unpackSportsPayload } = createRequire(import.meta.url)('../sports-payload-lib.js');
import { ICON_ASSET, SIZES, buildPageHtmls, weekendCarouselModel, antennaMarkSvg } from './formats-carousel.mjs';
import { POLICY } from './policy.mjs';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');

function readJsonIfPresent(rel) {
  const file = path.join(ROOT, rel);
  if (!fs.existsSync(file)) return null;
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function radioCfg(cfg = {}) {
  const out = { ...cfg };
  if (!out.radioShows) out.radioShows = readJsonIfPresent('data/social/radio-sports-shows.json');
  if (!out.radioSchedules) out.radioSchedules = readJsonIfPresent('radio-schedules.json');
  if (!out.radioStations) out.radioStations = readJsonIfPresent('radios.json');
  if (!out.instagram) out.instagram = POLICY.formats?.une?.prepared?.instagram;
  return out;
}

const FONT = {
  FONT_SERIF_700: 'mobile/app/fonts/source-serif-4-700.woff2',
  FONT_SERIF_600: 'mobile/app/fonts/source-serif-4-600.woff2',
  FONT_SANS_400: 'mobile/app/fonts/inter-400.woff2',
  FONT_SANS_600: 'mobile/app/fonts/inter-600.woff2',
  FONT_SANS_700: 'mobile/app/fonts/inter-700.woff2',
};

const dataUri = (rel, mime) => {
  const buf = fs.readFileSync(path.join(ROOT, rel));
  return `data:${mime};base64,${buf.toString('base64')}`;
};

function hydrateHtml(html) {
  let out = html;
  for (const [token, rel] of Object.entries(FONT)) {
    out = out.split(token).join(dataUri(rel, 'font/woff2'));
  }
  out = out.split('ICON_SRC').join(dataUri(ICON_ASSET, 'image/png'));
  const emoji = '/usr/share/fonts/truetype/noto/NotoColorEmoji.ttf';
  out = out.split('FONT_EMOJI').join(pathToFileURL(emoji).href);
  const mark = antennaMarkSvg(fs.readFileSync(path.join(ROOT, 'assets/icon-mark.svg'), 'utf8'));
  out = out.split('ANTENNA_MARK_SVG').join(mark);
  return out;
}

export async function renderSize(model, sizeKey, destDir) {
  const { chromium } = await import('@playwright/test');
  const built = buildPageHtmls(model, sizeKey);
  const { w, h, pages } = built;
  fs.mkdirSync(destDir, { recursive: true });
  const browser = await chromium.launch();
  const files = [];
  try {
    const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
    for (let i = 0; i < pages.length; i++) {
      await page.setContent(hydrateHtml(pages[i].html), { waitUntil: 'load' });
      await page.evaluate(() => document.fonts && document.fonts.ready);
      const file = path.join(destDir, `${String(i + 1).padStart(2, '0')}-${pages[i].kind}.jpg`);
      let buf;
      for (const quality of [88, 80, 72, 64]) {
        buf = await page.locator('.page').screenshot({ type: 'jpeg', quality });
        if (buf.length <= 900_000) break;
      }
      fs.writeFileSync(file, buf);
      files.push({ file, kind: pages[i].kind, w, h, bytes: buf.length, index: i + 1, total: pages.length });
    }
  } finally { await browser.close(); }
  return { ...built, files, sizeKey, destDir };
}

/** Rend 3:4 et 4:5 dans `outDir/{3x4,4x5}/`. */
export async function renderCarousel(sportsData, { now = Date.now(), cfg = {}, outDir } = {}) {
  let data = unpackSportsPayload(sportsData || {});
  if (!data.news) {
    try {
      const newsFile = path.join(ROOT, 'news.json');
      if (fs.existsSync(newsFile)) {
        const raw = JSON.parse(fs.readFileSync(newsFile, 'utf8'));
        data = { ...data, news: Array.isArray(raw) ? raw : (raw.items || []) };
      }
    } catch {}
  }
  const base = radioCfg(cfg);
  // 3:4 = Instagram (fenêtre sports.hourFrom–hourTo, typiquement 12 h–16 h) ;
  // 4:5 = X, Facebook, LinkedIn (prepare.mondayAt) et Bluesky/Mastodon (hourFrom), aujourd’hui 8 h.
  const out = { sizes: {} };
  for (const sizeKey of ['3x4', '4x5']) {
    const network = sizeKey === '3x4' ? 'instagram' : 'x';
    const model = weekendCarouselModel(data, now, { ...base, network });
    if (!out.model) out.model = model;
    out.sizes[sizeKey] = await renderSize(model, sizeKey, path.join(outDir, sizeKey));
  }
  return out;
}

const MEDIA_BRANCH = 'une-media';
const git = (args, cwd = ROOT) => {
  const r = spawnSync('git', args, { cwd, encoding: 'utf8' });
  if (r.status !== 0) throw new Error((r.stderr || r.stdout || 'git').trim());
  return (r.stdout || '').trim();
};

/** Héberge les JPEG sur la branche une-media (même mécanisme que la une). Pas d’appel Buffer. */
export async function hostCarouselImages(rendered, key, repo = process.env.GITHUB_REPOSITORY || 'azdak919/le-radar') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'formats-media-'));
  try {
    let fresh = false;
    try {
      git(['fetch', '--quiet', '--depth=1', 'origin', MEDIA_BRANCH]);
      git(['worktree', 'add', '--quiet', '--detach', dir, 'FETCH_HEAD']);
    } catch {
      fresh = true;
      git(['worktree', 'add', '--quiet', '--detach', dir]);
      git(['checkout', '--quiet', '--orphan', 'formats-media-tmp'], dir);
      git(['rm', '-rfq', '.'], dir);
    }
    if (fresh) fs.writeFileSync(path.join(dir, 'README.md'), '# Images des formats sociaux (résultats, etc.)\n');
    const rels = {};
    for (const [sizeKey, pack] of Object.entries(rendered.sizes)) {
      const dest = path.join(dir, 'formats', 'resultats', key, sizeKey);
      fs.mkdirSync(dest, { recursive: true });
      rels[sizeKey] = [];
      for (const im of pack.files) {
        const name = path.basename(im.file);
        fs.copyFileSync(im.file, path.join(dest, name));
        rels[sizeKey].push(`formats/resultats/${key}/${sizeKey}/${name}`);
      }
    }
    git(['add', '-A'], dir);
    git(['-c', 'user.name=Azdak', '-c', 'user.email=azdak-qc@proton.me', 'commit', '--quiet', '-s', '-m', `bot(social): carrousel des résultats ${key}`], dir);
    git(['push', '--quiet', 'origin', `HEAD:refs/heads/${MEDIA_BRANCH}`], dir);
    const sha = git(['rev-parse', 'HEAD'], dir), urls = {};
    for (const [sizeKey, list] of Object.entries(rels)) {
      urls[sizeKey] = list.map((r, i) => ({
        url: `https://raw.githubusercontent.com/${repo}/${sha}/${r}`,
        kind: rendered.sizes[sizeKey].files[i].kind,
        alt: rendered.sizes[sizeKey].files[i].kind === 'cover' ? 'Résultats de la semaine — LE-RADAR.ca' : `Résultats de la semaine, page ${i + 1}`,
      }));
    }
    return urls;
  } finally {
    try { git(['worktree', 'remove', '--force', dir]); } catch {}
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

export { hydrateHtml, SIZES };
