// Carte « À écouter ce soir » (3:4 et 4:5). Maquette approuvée, hiérarchie demandée
// le 29 nov. 2026 (Charles) : nom de l’émission en gros, gras, Source Serif 4 ;
// en dessous, la ligne de station officielle et l’heure de début à l’heure de fin.
// Jusqu’à quatre stations, une émission chacune. Logo, date, encadré « Horaires complets » et pied de page.
import fs from 'node:fs';
import path from 'node:path';
import { frenchTime } from './formats.mjs';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');
const RADIOS = JSON.parse(fs.readFileSync(path.join(ROOT, 'radios.json'), 'utf8'));
const LIST = Array.isArray(RADIOS) ? RADIOS : Object.values(RADIOS.stations || RADIOS);

export const LISTEN_TITLE = 'À écouter ce soir';
export const LISTEN_URL = 'le-radar.ca/horaires';
export const ICON_ASSET = 'assets/icon-512.png';
export const SIZES = { '3x4': { w: 1080, h: 1440 }, '4x5': { w: 1080, h: 1350 } };
export const KICKER = 'Radios étudiantes';

const COPYLEFT = '<span class="cl" aria-label="copyleft">©</span>';
export const CREDITS_LISTEN = `<span class="nowrap">Horaires : stations de radio étudiantes.</span><br /><span class="nowrap">Projet indépendant, sans affiliation · Mise en page ${COPYLEFT}\u00A0Azdak CC\u00A0BY\u00A04.0.</span>`;

const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Date du jour, capitale initiale, ex. « Dimanche 29 novembre 2026 ». */
export function longDayLabel(day) {
  const d = new Date(`${day}T12:00:00Z`);
  if (!Number.isFinite(d.getTime())) return '';
  const s = new Intl.DateTimeFormat('fr-CA', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(d);
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** « 19 h à 20 h », « 19 h à 20 h 30 ». Sans heure de fin : seulement le début. */
export function showTimeRange(show) {
  const start = show.start ? frenchTime(show.start) : (show.when || '');
  const end = show.end ? frenchTime(show.end) : '';
  if (start && end) return `${start} à ${end}`;
  return start;
}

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
  const titleSize = h === 1440 ? 72 : 64;
  const showTitle = h === 1440 ? 48 : 44;
  return `
@font-face { font-family: 'Source Serif 4'; src: url(FONT_SERIF_700) format('woff2'); font-weight: 700; }
@font-face { font-family: 'Inter'; src: url(FONT_SANS_400) format('woff2'); font-weight: 400; }
@font-face { font-family: 'Inter'; src: url(FONT_SANS_600) format('woff2'); font-weight: 600; }
@font-face { font-family: 'Inter'; src: url(FONT_SANS_700) format('woff2'); font-weight: 700; }
html, body { margin: 0; padding: 0; width: ${w}px; height: ${h}px; background: #faf8f4; }
.page { width: ${w}px; height: ${h}px; overflow: hidden; background: #faf8f4; color: #111; font-family: Inter, system-ui, sans-serif; position: relative; }
.cl { display: inline-block; transform: scaleX(-1); }
.nowrap { white-space: nowrap; }
.top { position: absolute; top: 36px; left: 64px; right: 64px; display: flex; align-items: center; }
.brand { display: flex; align-items: center; gap: 14px; }
.brand img { width: 44px; height: 44px; border-radius: 10px; }
.brand span { font-family: 'Source Serif 4', Georgia, serif; font-weight: 700; font-size: 30px; letter-spacing: -0.02em; }
.radio-main { position: absolute; top: 120px; left: 64px; right: 64px; bottom: 340px; display: flex; flex-direction: column; }
.kicker { flex: 0 0 auto; font: 700 26px/1.2 Inter, sans-serif; color: #b3478f; letter-spacing: 0.04em; text-transform: uppercase; }
.radio-main h1 { flex: 0 0 auto; margin: 14px 0 10px; font: 700 ${titleSize}px/1.05 'Source Serif 4', Georgia, serif; letter-spacing: -0.02em; }
.when { flex: 0 0 auto; margin: 0 0 8px; font: 600 32px/1.3 Inter, sans-serif; }
.shows { flex: 1 1 auto; display: flex; flex-direction: column; justify-content: flex-start; min-height: 0; gap: 0; }
.show { padding: 16px 0; border-bottom: 2px dotted #ccc; flex: 0 0 auto; }
.show .s1 { margin: 0; font: 700 ${showTitle}px/1.15 'Source Serif 4', Georgia, serif; letter-spacing: -0.02em; }
.show .s2 { margin: 6px 0 0; font: 400 30px/1.3 Inter, sans-serif; color: #333; }
.show .s3 { margin: 4px 0 0; font: 400 28px/1.3 Inter, sans-serif; color: #555; }
.cta { position: absolute; left: 64px; right: 64px; bottom: 200px; background: #111; color: #fff; border-radius: 18px; padding: 28px 34px; }
.cta p { margin: 0; font: 600 28px/1.35 Inter, sans-serif; }
.cta .url { margin: 8px 0 0; font: 700 44px/1.1 'Source Serif 4', Georgia, serif; color: #f3c1e3; }
.foot { position: absolute; left: 64px; right: 64px; bottom: 36px; }
.credits { margin: 0; font: 400 18px/1.35 Inter, sans-serif; color: #555; }
`.trim();
}

export function listenHtml(model, sizeKey) {
  const { w, h } = SIZES[sizeKey];
  const shows = (model.shows || []).slice(0, 4).map(s => {
    const line = stationLine(s);
    const time = showTimeRange(s);
    return `<article class="show"><h2 class="s1">${esc(s.title)}</h2><p class="s2">${esc(line)}</p>${time ? `<p class="s3">${esc(time)}</p>` : ''}</article>`;
  }).join('');
  const when = model.day ? longDayLabel(model.day) : '';
  const inner = `<div class="page">
    <div class="top"><div class="brand"><img src="ICON_SRC" alt="" /><span>LE\u2011RADAR.ca</span></div></div>
    <div class="radio-main">
      <p class="kicker">${esc(KICKER)}</p>
      <h1>${esc(LISTEN_TITLE)}</h1>
      ${when ? `<p class="when">${esc(when)}</p>` : ''}
      <div class="shows">${shows}</div>
    </div>
    <div class="cta">
      <p>Horaires complets :</p>
      <p class="url">${esc(LISTEN_URL)}</p>
    </div>
    <div class="foot"><p class="credits">${CREDITS_LISTEN}</p></div>
  </div>`;
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><style>${listenCss(w, h)}</style></head><body>${inner}</body></html>`;
}
