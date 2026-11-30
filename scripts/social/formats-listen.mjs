// Carte « À écouter ce soir » (3:4 et 4:5). Le nom de l’émission est l’élément principal
// (Source Serif 4, gras) ; la ligne de station officielle et l’heure viennent en dessous, plus discrètes.
// Ligne station (17 nov. 2026) : indicatif + fréquence + « · » + ville, ex. « CHYZ 94,3 FM · Québec ».
import fs from 'node:fs';
import path from 'node:path';
import { frenchTime } from './formats.mjs';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');
const RADIOS = JSON.parse(fs.readFileSync(path.join(ROOT, 'radios.json'), 'utf8'));
const LIST = Array.isArray(RADIOS) ? RADIOS : Object.values(RADIOS.stations || RADIOS);

export const LISTEN_TITLE = 'À écouter ce soir';
export const LISTEN_URL = 'le-radar.ca/horaires';
export const SIZES = { '3x4': { w: 1080, h: 1440 }, '4x5': { w: 1080, h: 1350 } };

const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Ligne officielle d’une station (même règle que revue-render.stationLabel + ville). */
export function stationLine(show, radios = LIST) {
  const id = show.station || show.id || '';
  const name = show.name || show.stationName || '';
  const st = radios.find(r => r && (r.id === id || r.id === String(id).toLowerCase() || r.name === name || r.fullName === name))
    || radios.find(r => r && String(r.name || '').split(/\s+/)[0] === String(name || id).trim().split(/\s+/)[0]);
  const f = String(st?.frequency || '').trim();
  const call = String(name || st?.name || '').trim().split(/\s+/)[0] || String(st?.id || '').toUpperCase();
  const city = String(st?.city || '').trim();
  if (/^\d[\d,]*\s*(FM|AM)$/i.test(f) && city) return `${call} ${f} · ${city}`;
  return name || call;
}

export function listenCss(w, h) {
  const titleSize = h === 1440 ? 68 : 62;
  return `
@font-face { font-family: 'Source Serif 4'; src: url(FONT_SERIF_700) format('woff2'); font-weight: 700; }
@font-face { font-family: 'Inter'; src: url(FONT_SANS_400) format('woff2'); font-weight: 400; }
@font-face { font-family: 'Inter'; src: url(FONT_SANS_600) format('woff2'); font-weight: 600; }
@font-face { font-family: 'Inter'; src: url(FONT_SANS_700) format('woff2'); font-weight: 700; }
html, body { margin: 0; padding: 0; width: ${w}px; height: ${h}px; background: #111; }
.page { width: ${w}px; height: ${h}px; overflow: hidden; background: #f4f1ea; color: #111; font-family: Inter, system-ui, sans-serif; position: relative; box-sizing: border-box; padding: 48px 64px 56px; display: flex; flex-direction: column; }
.brand { font: 700 30px/1 'Source Serif 4', Georgia, serif; letter-spacing: -0.02em; }
.kicker { margin: 28px 0 8px; font: 700 22px/1.2 Inter, sans-serif; letter-spacing: 0.14em; text-transform: uppercase; color: #6C2163; }
h1 { margin: 0 0 28px; font: 700 56px/1.05 'Source Serif 4', Georgia, serif; letter-spacing: -0.02em; }
.shows { flex: 1; display: flex; flex-direction: column; justify-content: space-evenly; min-height: 0; }
.show { padding: 8px 0 16px; border-bottom: 2px dotted #ccc; }
.show:last-child { border-bottom: 0; }
.title { margin: 0; font: 700 ${titleSize}px/1.12 'Source Serif 4', Georgia, serif; letter-spacing: -0.02em; }
.meta { margin: 10px 0 0; font: 500 28px/1.3 Inter, sans-serif; color: #555; }
.foot { margin-top: 20px; font: 600 26px/1.3 Inter, sans-serif; color: #6C2163; }
`.trim();
}

export function listenHtml(model, sizeKey) {
  const { w, h } = SIZES[sizeKey];
  const shows = (model.shows || []).map(s => {
    const line = stationLine(s);
    const time = s.start ? frenchTime(s.start) : (s.when || '');
    const meta = [line, time].filter(Boolean).join(' · ');
    return `<article class="show"><h2 class="title">${esc(s.title)}</h2><p class="meta">${esc(meta)}</p></article>`;
  }).join('');
  const inner = `<div class="page">
    <div class="brand">LE\u2011RADAR.ca</div>
    <p class="kicker">Radios étudiantes</p>
    <h1>${esc(LISTEN_TITLE)}</h1>
    <div class="shows">${shows}</div>
    <p class="foot">${esc(LISTEN_URL)}</p>
  </div>`;
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><style>${listenCss(w, h)}</style></head><body>${inner}</body></html>`;
}
