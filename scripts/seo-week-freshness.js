#!/usr/bin/env node
'use strict';
/**
 * Bascule hebdo : les pages SEO radio affichent « Semaine du <lundi> ».
 * Le lundi, avant que le bot horaires radio régénère, tout bot qui lance
 * static-integrity échouait. Ce script détecte l'étiquette périmée et,
 * avec --refresh, régénère les pages SEO (generate-seo --update).
 */
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { execFileSync } = require('node:child_process');
const { quebecWeekStartDate } = require('./seo-pages-lib.js');

const ROOT = join(__dirname, '..');

function formatWeekLabel(week) {
  return new Intl.DateTimeFormat('fr-CA', {
    timeZone: 'UTC', day: 'numeric', month: 'long', year: 'numeric',
  }).format(week);
}

function currentWeekLabel(now = new Date()) {
  return formatWeekLabel(quebecWeekStartDate(now));
}

function previousWeekLabel(now = new Date()) {
  const week = quebecWeekStartDate(now);
  const prev = new Date(week);
  prev.setUTCDate(prev.getUTCDate() - 7);
  return formatWeekLabel(prev);
}

/** Fin de la grâce lundi matin, heure de Montréal (America/Toronto). */
const MONDAY_GRACE_UNTIL_HOUR = 8;

/**
 * Le lundi, avant 08 h (Montréal), la grille radio de la semaine précédente
 * reste acceptable : le cron GitHub est en UTC, souvent en retard, et le bot
 * peut générer la nouvelle semaine puis échouer à la pousser.
 * isWeekLabelStale reste strict pour forcer le rafraîchissement.
 */
function isMondayMorningGrace(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Toronto',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now);
  const get = (type) => parts.find((p) => p.type === type)?.value;
  const year = Number(get('year'));
  const month = Number(get('month'));
  const day = Number(get('day'));
  const hour = Number(get('hour'));
  if (![year, month, day, hour].every(Number.isFinite)) return false;
  const localNoon = new Date(Date.UTC(year, month - 1, day, 12));
  const isMonday = localNoon.getUTCDay() === 1;
  return isMonday && hour < MONDAY_GRACE_UNTIL_HOUR;
}

function allowedWeekLabels(now = new Date()) {
  const labels = [currentWeekLabel(now)];
  if (isMondayMorningGrace(now)) labels.push(previousWeekLabel(now));
  return labels;
}

function hasAllowedWeekLabel(html, now = new Date()) {
  return allowedWeekLabels(now).some((label) => html.includes(`Semaine du ${label}`));
}

function isWeekLabelStale(html, now = new Date()) {
  if (!/Semaine du /.test(html)) return false;
  return !html.includes(`Semaine du ${currentWeekLabel(now)}`);
}

function main() {
  const page = join(ROOT, 'radios/chyz/index.html');
  const html = readFileSync(page, 'utf8');
  if (!isWeekLabelStale(html)) {
    console.log(`seo-week-freshness: OK (Semaine du ${currentWeekLabel()})`);
    return;
  }
  console.log(`seo-week-freshness: étiquette périmée → Semaine du ${currentWeekLabel()}`);
  if (process.argv.includes('--refresh')) {
    execFileSync(process.execPath, [join(ROOT, 'scripts/generate-seo.js'), '--update'], { stdio: 'inherit', cwd: ROOT });
  } else {
    process.exitCode = 1;
  }
}

if (require.main === module) main();
module.exports = {
  currentWeekLabel,
  previousWeekLabel,
  isMondayMorningGrace,
  allowedWeekLabels,
  hasAllowedWeekLabel,
  isWeekLabelStale,
  MONDAY_GRACE_UNTIL_HOUR,
};
