#!/usr/bin/env node
// Résolution étroite des conflits entre collecte news et maintenance du registre.
// Seules les modifications de télémétrie de la collecte sont acceptées. Le
// registre éditorial de main (sources retirées, ajoutées, URLs, etc.) reste maître.
'use strict';
const assert = require('node:assert/strict');
const { isDeepStrictEqual: equal } = require('node:util');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');

const HEALTH = ['_lastChecked', '_status', '_failCount', '_lastFetchOk', '_lastItemDate', '_dormantSince'];
const config = source => Object.fromEntries(Object.entries(source).filter(([k]) => !HEALTH.includes(k)));
const time = value => Date.parse(value || '') || 0;
const withoutFetchRun = ({ active, _lastFetchRun, ...rest }) => rest;

function mergeRegistry(base, upstream, harvest) {
  assert.deepEqual(withoutFetchRun(harvest), withoutFetchRun(base), 'la collecte modifie autre chose que sa télémétrie');
  assert.ok(Array.isArray(base.active) && Array.isArray(harvest.active) && Array.isArray(upstream.active), 'registre invalide');
  assert.deepEqual(harvest.active.map(config), base.active.map(config), 'la collecte modifie le registre éditorial');
  const names = base.active.map(source => source.name);
  assert.ok(names.every(name => typeof name === 'string' && name.length) && new Set(names).size === names.length, 'identités ambiguës');
  const byName = new Map(base.active.map((source, i) => [source.name, [source, harvest.active[i]]]));
  const result = structuredClone(upstream);
  if (time(harvest._lastFetchRun) > time(result._lastFetchRun)) result._lastFetchRun = harvest._lastFetchRun;
  for (const current of result.active) {
    const pair = byName.get(current.name);
    if (!pair) continue;
    const [old, observed] = pair;
    // N'injecte pas des mesures effectuées sur une source reconfigurée.
    if (!equal(config(current), config(old))) continue;
    const newer = time(observed._lastChecked) > time(current._lastChecked);
    for (const key of HEALTH) {
      if (equal(old[key], observed[key])) continue;
      // Dates indépendantes de la sonde de découverte (qui ne connaît pas
      // toujours la dernière collecte réussie / le dernier article).
      const historical = key === '_lastFetchOk' || key === '_lastItemDate';
      if (historical ? time(observed[key]) <= time(current[key]) : !newer) continue;
      if (Object.hasOwn(observed, key)) current[key] = observed[key];
      else delete current[key];
    }
  }
  return result;
}

if (require.main === module) {
  try {
    const stages = [1, 2, 3].map(stage => JSON.parse(execFileSync('git', ['show', `:${stage}:news-sources.json`], { encoding: 'utf8' })));
    const merged = mergeRegistry(...stages);
    fs.writeFileSync('news-sources.json', JSON.stringify(merged, null, 2) + '\n');
  } catch (error) {
    console.error('Fusion de télémétrie non sûre :', error.message);
    process.exitCode = 1;
  }
}
module.exports = { mergeRegistry };
