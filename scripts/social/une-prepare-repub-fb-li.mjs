#!/usr/bin/env node
// Prépare une-state pour republier la une du matin du 30 nov. sur Facebook et LinkedIn :
// conserve tous les identifiants déjà parus (y compris la une-doublon), puis retire le
// créneau figé pour forcer une nouvelle sélection. N'envoie rien.
import fs from 'node:fs';
import { pruneState } from './une-run.mjs';

const STATE = 'data/social/une-state.json';
const state = JSON.parse(fs.readFileSync(STATE, 'utf8'));
const monday = state['2026-11-30:matin'];
const pruned = pruneState(state, Date.now());
const kept = new Set(pruned.usedIds || []);
for (const id of monday?.ids || []) if (id) kept.add(id);
pruned.usedIds = [...kept];
delete pruned['2026-11-30:matin'];
fs.writeFileSync(STATE, JSON.stringify(pruned, null, 1) + '\n');
console.log(`Préparé : ${pruned.usedIds.length} identifiants exclus, créneau 2026-11-30:matin retiré.`);
