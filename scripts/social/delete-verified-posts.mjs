#!/usr/bin/env node
// Supprime des publications Bluesky et Mastodon du Radar déjà listées et relues.
// Garde-fou : chaque post est relu ; une légitime, revue, résultats ou carrousel
// sont refusés, sauf un doublon d'une explicitement autorisé. Aucun secret journalisé.
import fs from 'node:fs';
import { createBluesky } from './channels/bluesky.mjs';
import { createMastodon, mastodonInstance } from './channels/mastodon.mjs';

const KEEP_RE = /La une du (matin|soir)|Jour de match|revue du (matin|soir)|Les r[eé]sultats du sport|À écouter ce soir|carrousel/i;
const dry = process.env.DRY_RUN !== 'false';
const only = (process.env.DELETE_SCOPE || 'all').trim(); // explicit | others | all
const path = process.env.MANIFEST || new URL('./ops-delete-manifest-2026-11-30.json', import.meta.url);
const manifest = JSON.parse(fs.readFileSync(path, 'utf8'));
const keep = new Set((manifest.keep || []).map((x) => `${x.net}:${x.id}`));

function items() {
  const out = [];
  if (only === 'explicit' || only === 'all') out.push(...(manifest.explicit || []));
  if (only === 'others' || only === 'all') out.push(...(manifest.others || []));
  return out;
}

function preview(t) { return String(t || '').replace(/\s+/g, ' ').slice(0, 180); }

async function readBluesky(bs, did, rkey) {
  const uri = `at://${did}/app.bsky.feed.post/${rkey}`;
  const url = `https://public.api.bsky.app/xrpc/app.bsky.feed.getPostThread?uri=${encodeURIComponent(uri)}`;
  const r = await fetch(url, { signal: AbortSignal.timeout(30000) });
  if (r.status === 400 || r.status === 404) return { missing: true, uri, text: '' };
  const d = await r.json();
  if (!r.ok) throw new Error(`Bluesky lecture ${r.status}`);
  const text = d?.thread?.post?.record?.text || '';
  return { missing: false, uri, text };
}

async function readMastodon(instance, acctId, id) {
  const r = await fetch(`${instance.replace(/\/+$/, '')}/api/v1/statuses/${id}`, { signal: AbortSignal.timeout(30000) });
  if (r.status === 404) return { missing: true, url: '', text: '' };
  const st = await r.json();
  if (!r.ok) throw new Error(`Mastodon lecture ${r.status}`);
  if (st.account?.id && acctId && st.account.id !== acctId) throw new Error(`Mastodon ${id} n'est pas du compte du Radar`);
  const text = `${st.content || ''} ${st.card?.description || ''} ${st.spoiler_text || ''}`.replace(/<[^>]+>/g, ' ');
  return { missing: false, url: st.url || '', text };
}

function verdict(item, text) {
  if (keep.has(`${item.net}:${item.id}`)) return { ok: false, why: 'liste de conservation' };
  if (item.expect && !String(text).includes(item.expect)) return { ok: false, why: `texte sans le motif attendu (« ${item.expect} »)` };
  if (KEEP_RE.test(text) && !item.allow_une_duplicate) return { ok: false, why: 'ressemble à une une, une revue, des résultats ou un carrousel' };
  if (item.allow_une_duplicate && !KEEP_RE.test(text) && !item.expect) return { ok: false, why: 'doublon d’une autorisé mais texte inattendu' };
  return { ok: true, why: item.reason || 'article seul' };
}

const bs = createBluesky({ handle: process.env.BLUESKY_HANDLE || 'le-radar.ca', password: process.env.BLUESKY_APP_PASSWORD });
const instance = mastodonInstance();
const md = createMastodon({ instance, token: process.env.MASTODON_TOKEN || '' });

const did = await bs.login();
if (!did) throw new Error('DID Bluesky introuvable');
const acct = await md.lookup();

const list = items();
let ok = 0, skipped = 0, missing = 0, failed = 0;
for (const item of list) {
  const label = `${item.net} ${item.id}`;
  try {
    if (!item.id) { console.log(`Absent (pas d'identifiant, entrée dédup ou jamais publiée) : ${item.net} ${item.at || ''} ${item.reason || ''}`); missing++; continue; }
    if (item.net === 'bluesky') {
      if (!/^[a-z0-9]{10,20}$/.test(item.id)) throw new Error('rkey invalide');
      const post = await readBluesky(bs, did, item.id);
      if (post.missing) { console.log(`Absent : ${label}`); missing++; continue; }
      const v = verdict(item, post.text);
      if (!v.ok) { console.log(`REFUS ${label} : ${v.why} (« ${preview(post.text)} »)`); skipped++; continue; }
      if (dry) { console.log(`Essai : supprimerait ${label} (${v.why}) « ${preview(post.text)} »`); ok++; continue; }
      await bs.deletePost(post.uri);
      console.log(`Supprimé : ${label} (${v.why})`);
      ok++;
    } else if (item.net === 'mastodon') {
      if (!/^[0-9]{10,20}$/.test(item.id)) throw new Error('id Mastodon invalide');
      const post = await readMastodon(instance, acct.id, item.id);
      if (post.missing) { console.log(`Absent : ${label}`); missing++; continue; }
      const v = verdict(item, post.text);
      if (!v.ok) { console.log(`REFUS ${label} : ${v.why} (« ${preview(post.text)} »)`); skipped++; continue; }
      if (dry) { console.log(`Essai : supprimerait ${label} (${v.why}) « ${preview(post.text)} »`); ok++; continue; }
      await md.deleteStatus(item.id);
      console.log(`Supprimé : ${post.url || label} (${v.why})`);
      ok++;
    } else {
      console.log(`REFUS : réseau inconnu ${item.net}`); skipped++;
    }
  } catch (e) {
    const msg = String(e.message || '');
    const m = msg.match(/reprise (20\d{2}-\d{2}-\d{2}T[0-9:.]+Z)/);
    if (/\b429\b/.test(msg) && m) {
      const wait = Math.max(5000, Date.parse(m[1]) + 2000 - Date.now());
      console.log(`Plafond atteint, pause ${Math.ceil(wait/1000)} s jusqu'à ${m[1]} puis nouvel essai de ${label}.`);
      await new Promise((r) => setTimeout(r, wait));
      try {
        if (item.net === 'mastodon') {
          await md.deleteStatus(item.id);
          console.log(`Supprimé (reprise) : ${label} (${item.reason})`);
          ok++;
          continue;
        }
      } catch (e2) {
        failed++;
        console.log(`ÉCHEC ${label} (reprise) : ${String(e2.message).slice(0, 200)}`);
        continue;
      }
    }
    failed++;
    console.log(`ÉCHEC ${label} : ${msg.slice(0, 200)}`);
  }
  await new Promise((r) => setTimeout(r, item.net === "mastodon" ? 2500 : 200));
}
console.log(`\nBilan (${dry ? 'essai' : 'réel'}, portée ${only}) : ok=${ok} absents=${missing} refusés=${skipped} échecs=${failed} total=${list.length}`);
if (failed) process.exit(1);
