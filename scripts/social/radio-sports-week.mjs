// Émissions sportives de la semaine, à partir d’une liste revue et de radio-schedules.json.
// Aucun horaire inventé : une émission sans plage dans la grille de la semaine est omise.
import { torontoDay, torontoHour, torontoWeekday } from './policy.mjs';

export const RADIO_PAGE_TITLE = 'Les émissions sportives de la semaine dans les radios étudiantes';
export const RADIO_PAGE_KICKER = 'Radios étudiantes';

const DAYS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
const MON_FIRST = (day) => (Number(day) + 6) % 7;

export function addIsoDays(iso, n) {
  const [y, m, d] = String(iso).split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + n));
  return dt.toISOString().slice(0, 10);
}

/**
 * Semaine à venir de la page radio : lundi–dimanche de la semaine de publication.
 * Le dimanche soir, dès `sundayFromHour` (préparation du carrousel de lundi), on prend le lundi suivant.
 */
export function radioWeekWindow(now = Date.now(), { sundayFromHour = null } = {}) {
  const today = torontoDay(now);
  const dow = torontoWeekday(now);
  const prepping = dow === 0 && Number.isFinite(sundayFromHour) && torontoHour(now) >= sundayFromHour;
  const start = prepping ? addIsoDays(today, 1) : addIsoDays(today, dow === 0 ? -6 : 1 - dow);
  return { start, end: addIsoDays(start, 6), key: start };
}

/** « CFAK 88,3 FM · Sherbrooke », « CJLO 1690 AM · Montréal ». Jamais de logo. */
export function stationLine(station = {}) {
  const name = String(station.fullName || station.name || '').trim();
  const city = String(station.city || '').trim();
  return [name, city].filter(Boolean).join(' · ');
}

/** 10:00 → « 10 h », 10:30 → « 10 h 30 », 21:59 → « 21 h 59 ». Pas de zéro initial. */
export function formatTime(hm) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(hm || '').trim());
  if (!m) return '';
  const h = String(Number(m[1]));
  const min = Number(m[2]);
  return min === 0 ? `${h}\u00A0h` : `${h}\u00A0h\u00A0${m[2]}`;
}

export function formatRange(start, end) {
  const a = formatTime(start);
  if (!a) return '';
  const b = formatTime(end);
  return b ? `${a}–${b}` : a;
}

export function formatSlots(slots = []) {
  const sorted = [...slots].filter((s) => s && formatRange(s.start, s.end))
    .sort((a, b) => MON_FIRST(a.day) - MON_FIRST(b.day) || String(a.start).localeCompare(String(b.start)));
  const parts = sorted.map((s) => `${DAYS[s.day] || ''} ${formatRange(s.start, s.end)}`.trim());
  if (parts.length <= 1) return parts[0] || '';
  return `${parts.slice(0, -1).join(', ')} et ${parts[parts.length - 1]}`;
}

function stationMap(stations) {
  const map = new Map();
  const list = Array.isArray(stations) ? stations : Object.values(stations || {});
  for (const st of list) {
    if (st && st.id) map.set(st.id, st);
  }
  return map;
}

function slotsForShow(grid, title) {
  return (grid || []).filter((s) => s && String(s.title || '') === title)
    .map((s) => ({ day: s.day, start: s.start, end: s.endUnknown ? undefined : s.end }))
    .filter((s) => Number.isInteger(s.day) && s.day >= 0 && s.day <= 6 && formatTime(s.start));
}

function firstSlotKey(appearances) {
  let best = '9|99:99';
  for (const ap of appearances) {
    for (const s of ap.slots || []) {
      const k = `${String(MON_FIRST(s.day)).padStart(2, '0')}|${s.start || '99:99'}`;
      if (k < best) best = k;
    }
  }
  return best;
}

/**
 * Liste de la semaine : seulement les émissions de `list` qui ont au moins une plage
 * dans `schedules`. Les matchs exigent verifiedWeekOf === lundi de la semaine couverte.
 */
export function collectRadioSportsWeek({ list, schedules, stations, now = Date.now(), sundayFromHour = null } = {}) {
  const week = radioWeekWindow(now, { sundayFromHour });
  const byId = stationMap(stations);
  const items = Array.isArray(list) ? list : (list?.shows || []);
  const shows = [];
  for (const item of items) {
    if (!item || !item.title || !Array.isArray(item.stations)) continue;
    const appearances = [];
    for (const id of item.stations) {
      const packed = schedules?.stations?.[id];
      if (!packed) continue;
      if (item.kind === 'match' && packed.verifiedWeekOf !== week.start) continue;
      const slots = slotsForShow(packed.grid, item.title);
      if (!slots.length) continue;
      const meta = byId.get(id) || { id, name: packed.name || id };
      const url = item.url && typeof item.url === 'object' ? item.url[id] : item.url;
      appearances.push({ stationId: id, line: stationLine(meta), slots, url: url || undefined });
    }
    if (!appearances.length) continue;
    shows.push({
      id: item.id || item.title,
      title: item.title,
      sport: item.sport || '',
      kind: item.kind || 'magazine',
      url: item.url,
      appearances,
      when: appearances.map((ap) => [ap.line, formatSlots(ap.slots)].filter(Boolean).join(' — ')).filter(Boolean),
    });
  }
  shows.sort((a, b) => firstSlotKey(a.appearances).localeCompare(firstSlotKey(b.appearances)) || a.title.localeCompare(b.title, 'fr'));
  return { week, shows, title: list?.title || RADIO_PAGE_TITLE };
}

export { DAYS, MON_FIRST };
