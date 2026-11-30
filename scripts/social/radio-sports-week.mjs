// Émissions sportives de la semaine, à partir d’une liste revue et de radio-schedules.json.
// Aucun horaire inventé : une émission sans plage dans la grille de la semaine est omise.
import { torontoDay, torontoHour, torontoWeekday } from './policy.mjs';
import { montrealInstant } from './une-lib.mjs';

export const RADIO_PAGE_TITLE = 'Sur les ondes des radios étudiantes';
export const RADIO_PAGE_KICKER = 'Émissions sportives';

const DAYS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
const MON_FIRST = (day) => (Number(day) + 6) % 7;
const BUFFER_NETS = new Set(['x', 'facebook', 'linkedin']);

export function addIsoDays(iso, n) {
  const [y, m, d] = String(iso).split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + n));
  return dt.toISOString().slice(0, 10);
}

function hmFromHour(hour) {
  if (!Number.isFinite(Number(hour))) return null;
  return `${String(Number(hour)).padStart(2, '0')}:00`;
}

function toMs(value) {
  if (value == null || value === '') return NaN;
  if (typeof value === 'number') return value;
  const n = Date.parse(value);
  return n;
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

/**
 * Fenêtre Instagram des résultats, lue dans la phase de montée qui contient
 * `weekend_results` (policy : formats.une.prepared.instagram.ramp), pas une constante inventée.
 */
export function instagramResultsWindow(cfg = {}) {
  const phases = cfg.instagram?.ramp?.phases || cfg.ramp?.phases || [];
  const phase = phases.find((p) => (p.formats || []).includes('weekend_results') && p.sports)
    || phases.find((p) => p.sports);
  const s = phase?.sports || cfg.instagramSports || {};
  const hourFrom = Number.isFinite(Number(s.hourFrom)) ? Number(s.hourFrom) : undefined;
  const hourTo = Number.isFinite(Number(s.hourTo)) ? Number(s.hourTo) : undefined;
  const eligibleWeekdays = Array.isArray(s.eligibleWeekdays) ? s.eligibleWeekdays : undefined;
  if (hourFrom == null && hourTo == null && !eligibleWeekdays) return null;
  return { hourFrom, hourTo, eligibleWeekdays };
}

function padHm(hm) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(hm || '').trim());
  if (!m) return null;
  return `${String(Number(m[1])).padStart(2, '0')}:${m[2]}`;
}

/**
 * Instant de publication du carrousel pour un réseau, selon le flux réel
 * (préparation dimanche → Buffer lundi `prepare.mondayAt` ; Bluesky/Mastodon
 * au premier passage dès `hourFrom` ; Instagram dès `sports.hourFrom` le
 * lundi, fenêtre lundi–mardi). Dans la fenêtre « now » (envoi immédiat),
 * c’est l’heure réelle du passage. Heure de Montréal.
 */
export function carouselPublishAt(now = Date.now(), cfg = {}, { network } = {}) {
  if (cfg.publishAt != null) {
    const given = toMs(cfg.publishAt);
    if (Number.isFinite(given)) return given;
  }
  const p = cfg.prepare || {};
  const week = radioWeekWindow(now, { sundayFromHour: p.fromHour ?? null });
  const monday = week.start;
  const dow = torontoWeekday(now);
  const h = torontoHour(now);

  if (network === 'instagram') {
    const ig = instagramResultsWindow(cfg);
    if (ig && Number.isFinite(ig.hourFrom)) {
      const from = ig.hourFrom;
      const to = Number.isFinite(ig.hourTo) ? ig.hourTo : undefined;
      const days = ig.eligibleWeekdays || [1, 2];
      const inWindow = days.includes(dow) && h >= from && (to == null || h < to);
      if (inWindow) return now;
      const hm = hmFromHour(from);
      if (dow === 2 && h < from) return montrealInstant(addIsoDays(monday, 1), hm);
      if (dow === 1 && to != null && h >= to && days.includes(2)) return montrealInstant(addIsoDays(monday, 1), hm);
      return montrealInstant(monday, hm);
    }
  }

  const mondayAt = padHm(p.mondayAt) || hmFromHour(cfg.hourFrom);
  if (mondayAt && p) {
    const [ah, am] = mondayAt.split(':').map(Number);
    const prepping = (dow === 0 && Number.isFinite(p.fromHour) && h >= p.fromHour)
      || (dow === 1 && h * 60 + new Date(now).getUTCMinutes() < ah * 60 + (am || 0) - 2);
    if (prepping) {
      const hm = (network && !BUFFER_NETS.has(network) && Number.isFinite(cfg.hourFrom))
        ? (hmFromHour(cfg.hourFrom) || mondayAt)
        : mondayAt;
      return montrealInstant(monday, hm);
    }
  }
  return now;
}

/** Instant de début d’une plage (jour de grille + heure) dans la semaine couverte. */
export function slotStartAt(weekStart, day, start) {
  const date = addIsoDays(weekStart, MON_FIRST(day));
  return montrealInstant(date, padHm(start) || start);
}

export function slotIsUpcoming(slot, week, publishAt) {
  if (!slot || !formatTime(slot.start) || !Number.isInteger(slot.day)) return false;
  const start = slotStartAt(week.start, slot.day, slot.start);
  const weekEnd = montrealInstant(addIsoDays(week.end, 1), '00:00');
  return Number.isFinite(start) && Number.isFinite(publishAt) && start > publishAt && start < weekEnd;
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


/** URLs officielles encore pertinentes pour l’émission (liste revue). Chaîne unique, ou une URL par station restante. */
export function officialShowUrls(show) {
  if (!show) return [];
  const out = [];
  const seen = new Set();
  const add = (raw) => {
    const u = String(raw || '').trim();
    if (!/^https:\/\//i.test(u) || seen.has(u)) return;
    seen.add(u);
    out.push(u);
  };
  if (typeof show.url === 'string') add(show.url);
  else if (Array.isArray(show.appearances)) {
    for (const ap of show.appearances) add(ap && ap.url);
  } else if (show.url && typeof show.url === 'object') {
    for (const u of Object.values(show.url)) add(u);
  }
  return out;
}

/**
 * Liste de la semaine : seulement les émissions de `list` qui ont au moins une plage
 * dans `schedules`, commençant après l’heure de publication du carrousel et avant
 * la fin de la semaine couverte. Les matchs exigent verifiedWeekOf === lundi de la semaine.
 * Une émission sans plage restante est omise.
 */
export function collectRadioSportsWeek({
  list, schedules, stations, now = Date.now(), sundayFromHour = null, publishAt, cfg = {}, network,
} = {}) {
  const week = radioWeekWindow(now, { sundayFromHour: sundayFromHour ?? cfg.prepare?.fromHour ?? null });
  const at = Number.isFinite(toMs(publishAt)) ? toMs(publishAt) : carouselPublishAt(now, cfg, { network });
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
      const slots = slotsForShow(packed.grid, item.title).filter((s) => slotIsUpcoming(s, week, at));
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
  return { week, shows, title: list?.title || RADIO_PAGE_TITLE, publishAt: at, network: network || null };
}

export { DAYS, MON_FIRST };
