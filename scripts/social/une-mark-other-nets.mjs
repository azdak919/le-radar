#!/usr/bin/env node
// Après une publication Facebook/LinkedIn seulement : marque les autres réseaux
// comme non renvoyés pour ce créneau, afin que le cron du soir ou un réessai
// ne publie pas cette une sur Instagram, X, Threads, Bluesky ou Mastodon.
import fs from 'node:fs';

const STATE = 'data/social/une-state.json';
const key = '2026-11-30:matin';
const state = JSON.parse(fs.readFileSync(STATE, 'utf8'));
const entry = state[key];
if (!entry) throw new Error('créneau 2026-11-30:matin absent après publication');
entry.nets ||= {};
const reason = 'pas d’envoi, 30 nov. 2026 (Charles) : Facebook (fil) et LinkedIn seulement ; les autres réseaux conservent leur publication déjà parue ou ne reçoivent pas cette republication.';
const now = new Date().toISOString();
for (const n of ['bluesky', 'mastodon', 'x', 'threads', 'tumblr', 'instagram', 'facebook-story', 'instagram-story']) {
  if (entry.nets[n]?.at && !entry.nets[n].failed) continue; // déjà un envoi réel antérieur (ex. une-doublon) : ne pas y retoucher
  entry.nets[n] = { at: entry.nets[n]?.at || now, skipped: true, reason };
}
fs.writeFileSync(STATE, JSON.stringify(state, null, 1) + '\n');
console.log('Autres réseaux marqués comme non renvoyés pour 2026-11-30:matin.');
for (const [n, v] of Object.entries(entry.nets)) console.log(`  ${n}: ${v.skipped ? 'sauté' : 'publié'} ${v.url || v.id || ''} ${v.dueAt || ''}`);
