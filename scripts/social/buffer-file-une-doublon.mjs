#!/usr/bin/env node
// Lecture de la file Buffer (X, Facebook, LinkedIn) et retrait, le cas échéant,
// des publications encore programmées de la une-doublon du lundi 30 nov. 2026
// (Aaron Rodgers) sur Facebook et LinkedIn seulement.
// Jamais BUFFER_INSTAGRAM_API_KEY. Aucun secret journalisé.
import fs from 'node:fs';
import { createXBuffer, API, isAuthFailure, AUTH_MSG } from './channels/x-buffer.mjs';

const key = process.env.BUFFER_API_KEY || '';
if (!key) throw new Error('BUFFER_API_KEY absente');
const CFG = JSON.parse(fs.readFileSync(new URL('../../data/social/buffer-pages.json', import.meta.url)));
const TARGETS = {
  facebook: { id: '6b0d6e7cdd175526b4448165', re: /Aaron Rodgers|une du matin/i },
  linkedin: { id: '6b0d6e7c5d85c3a892812a0d', re: /Aaron Rodgers|une du matin/i },
};
const DELETE = process.env.DELETE_DOUBLON === 'true';
const preview = (t) => String(t || '').replace(/\s+/g, ' ').slice(0, 160);

async function recentSent(ch) {
  const { organizationId, channelId } = await ch.context();
  const res = await fetch(API, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
    signal: AbortSignal.timeout(30000),
    body: JSON.stringify({
      query: `query($o: OrganizationId!, $c: [ChannelId!]) { posts(first: 8, input: { organizationId: $o, filter: { channelIds: $c, status: [sent] } }) { edges { node { id text dueAt } } } }`,
      variables: { o: organizationId, c: [channelId] },
    }),
  });
  const b = await res.json().catch(() => null);
  if (isAuthFailure(res.status, b)) throw new Error(AUTH_MSG);
  return (b?.data?.posts?.edges || []).map((e) => e.node);
}

const chans = [
  ['x', createXBuffer({ key, fallbackId: process.env.BUFFER_CHANNEL_ID || undefined })],
  ...['facebook', 'linkedin'].filter((n) => CFG[n]).map((n) => [n, createXBuffer({
    key,
    service: CFG[n].service,
    channelName: CFG[n].name,
    fallbackId: (n === 'facebook' ? process.env.BUFFER_FACEBOOK_CHANNEL_ID : process.env.BUFFER_LINKEDIN_CHANNEL_ID) || null,
  })]),
];

for (const [name, ch] of chans) {
  const queued = await ch.queued();
  console.log(`\n=== ${name} file (${queued.length}) ===`);
  for (const p of queued) console.log(`  scheduled ${p.id} due ${p.dueAt || '?'} : ${preview(p.text)}`);
  try {
    const sent = await recentSent(ch);
    console.log(`=== ${name} déjà envoyé (8 plus récents) ===`);
    for (const p of sent) console.log(`  sent ${p.id} due ${p.dueAt || '?'} : ${preview(p.text)}`);
  } catch (e) {
    console.log(`=== ${name} déjà envoyé : lecture impossible (${String(e.message).slice(0, 160)}) ===`);
  }
  const t = TARGETS[name];
  if (!t) continue;
  const hit = queued.find((p) => p.id === t.id);
  if (!hit) {
    console.log(`${name} : la une-doublon ${t.id} n'est plus en file (déjà publiée, déjà retirée, ou autre id).`);
    continue;
  }
  if (!t.re.test(hit.text || '')) {
    console.log(`REFUS : ${name} ${t.id} en file mais le texte ne correspond pas à la une Aaron Rodgers (« ${preview(hit.text)} »). Rien n'est retiré.`);
    continue;
  }
  if (!DELETE) {
    console.log(`Essai : retirerait ${name} ${t.id} (due ${hit.dueAt}).`);
    continue;
  }
  const res = await fetch(API, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
    signal: AbortSignal.timeout(30000),
    body: JSON.stringify({
      query: 'mutation($i: DeletePostInput!) { deletePost(input: $i) { ... on DeletePostSuccess { id } ... on VoidMutationError { message } } }',
      variables: { i: { id: t.id } },
    }),
  });
  const b = await res.json().catch(() => null);
  if (isAuthFailure(res.status, b)) throw new Error(AUTH_MSG);
  if (!b?.data?.deletePost?.id) throw new Error(`suppression refusée par Buffer (${name} ${t.id}) : ${JSON.stringify(b).slice(0, 300)}`);
  console.log(`Supprimé de la file Buffer (${name}) : ${t.id}`);
}
