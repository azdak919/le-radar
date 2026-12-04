// Vidéo muette 1:1 de la revue : diapositives, contraste, repli, encode H.264 sans audio.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const V = require('../scripts/revue/revue-video.js');
const IC = require('../scripts/institution-color-lib.js');
const { revueVideo } = await import('../scripts/social/revue-carousel.mjs');
const { xVideoDecision, withVideoFallback, videoForNet, VIDEO_NETS } = await import('../scripts/social/revue-post.mjs');
const { encodeSlides, probeVideo } = await import('../scripts/revue/revue-video-encode.mjs');

const rgb = (s) => String(s).match(/\d+/g).map(Number);
const soir = JSON.parse(fs.readFileSync(new URL('../data/revue/reviews/2026-12-01-soir.json', import.meta.url), 'utf8'));

assert.deepEqual([...VIDEO_NETS], ['x', 'bluesky', 'mastodon']);
assert.equal(V.VIDEO_MIN_ARTICLES, 2);
assert.equal(V.revueWantsVideo({ items: [] }), false);
assert.equal(V.revueWantsVideo({ items: [{}] }), false);
assert.equal(V.revueWantsVideo({ totalItems: 1, items: [{}, {}] }), false, 'le décompte de la revue prime sur le sous-ensemble affiché');
assert.equal(V.revueWantsVideo({ items: [{}, {}] }), true);
assert.equal(V.revueWantsVideo({ totalItems: 14, items: [{}, {}, {}, {}, {}, {}, {}, {}] }), true);
assert.equal(V.W, 1080); assert.equal(V.H, 1080); assert.equal(V.BAR_H, 4);
assert.equal(V.COVER_S, 2.2); assert.equal(V.SLIDE_S, 2.4);

// Barre : somme exacte, un segment par diapositive.
for (const n of [1, 2, 6, 8]) {
  const segs = V.barLayout(n);
  assert.equal(segs.length, n);
  assert.equal(segs[0].x, 0);
  const last = segs[n - 1];
  assert.equal(last.x + last.w, 1080, `barre ${n}`);
  for (let i = 1; i < n; i++) assert.equal(segs[i].x, segs[i - 1].x + segs[i - 1].w + V.BAR_GAP);
}

// Round-robin : un média à la fois, puis le suivant du même média.
{
  const items = [
    { source: 'A', title: 'a1', institution: 'X' },
    { source: 'A', title: 'a2', institution: 'X' },
    { source: 'B', title: 'b1', institution: 'Y' },
    { source: 'C', title: 'c1', institution: 'Z' },
  ];
  const { html, slides, duration, articles } = V.renderRevueVideo({
    edition: { id: 'soir', label: 'La revue du soir', emoji: '🌙', day: '2026-12-01' },
    items, totalItems: 9, dayMedia: ['A', 'B', 'C', 'D'],
    sports: { results: [], next: [{ emoji: '🏀', sport: 'Basketball (F)', sportKey: 'basketball', kind: 'avenir', verb: 'reçoit', date: '2026-12-03', time: '19:30', teams: [{ name: 'Blues', inst: 'Dawson' }, { name: 'Islanders', inst: 'John-Abbott' }] }] },
    radio: [{ station: 'CFAK 88,3', shows: [{ title: 'Dichotomie 88.3', when: '20 h à 22 h' }] }],
  });
  assert.equal(articles, 4);
  assert.equal(slides.length, 6, 'couverture + 4 articles + carton');
  assert.equal(duration, 2.2 + 5 * 2.4);
  assert.equal((html.match(/class="rv-page/g) || []).length, 6);
  assert.equal((html.match(/class="rv-brand"/g) || []).length, 6, 'marque sur chaque diapositive');
  assert.equal((html.match(/src="\/assets\/icon-512\.png"/g) || []).length, 6);
  assert.match(html, /\.rv-cover \.rv-brand img \{ width: 78px/);
  assert.match(html, /\.rv-article \.rv-brand img \{ width: 52px/);
  assert.match(html, /\.rv-end \.rv-brand img \{ width: 46px/);
  assert.doesNotMatch(html, /glissez/i);
  assert.doesNotMatch(html, /week-end/i);
  assert.doesNotMatch(html, /\([FM]\)/);
  assert.match(html, /Basketball féminin/);
  assert.match(html, /le-radar\.ca\/revues/);
  assert.match(html, /4 articles parmi les 9 de la revue · A · B · C · D/);
  const order = [...html.matchAll(/class="rv-stitle">([^<]+)/g)].map((m) => m[1]);
  assert.deepEqual(order, ['a1', 'b1', 'c1', 'a2']);
  for (const m of html.matchAll(/class="rv-src" style="color:([^"]+)"/g)) {
    const ratio = IC.ratio(rgb(m[1]), IC.hex(V.COVER_BG));
    assert.ok(ratio >= 7, `contraste ${m[1]} = ${ratio.toFixed(2)}`);
  }
  assert.doesNotMatch(html, /class="rv-text"/, 'pas de long extrait');
  const evil = V.renderRevueVideo({ items: [{ source: 'A', title: 'A <b>x</b> & co', theme: 'Santé' }] });
  assert.match(evil.html, /A &lt;b&gt;x&lt;\/b&gt; &amp; co/);
  assert.match(evil.html, /SANTÉ/);
}

// Revue réelle : 6 articles au plus, marque, pas de « glissez ».
{
  const { socialModel } = await import('../scripts/revue/revue-social-pick.mjs');
  const sm = socialModel(soir, { max: 40 });
  const built = V.renderRevueVideo({ ...sm, dayMedia: [...new Set(soir.items.map((it) => it.source).filter(Boolean))] });
  assert.ok(built.articles <= 6 && built.articles >= 2);
  assert.equal(built.slides.length, built.articles + 2);
  assert.ok(built.duration <= 19.05);
  assert.doesNotMatch(built.html, /glissez/i);
  assert.match(built.html, /La revue du soir/);
  assert.match(built.html, /1er décembre 2026/);
  assert.equal((built.html.match(/class="rv-brand"/g) || []).length, built.slides.length);
}

// Repli : URL publique → vidéo ; fichier local trop tôt → attendre ; sinon images. Échec vidéo → images.
assert.equal(xVideoDecision({ video: { url: 'https://le-radar.ca/x.mp4' }, dueAt: '2099-01-01T00:00:00Z' }), 'video');
assert.equal(xVideoDecision({ video: { file: '/tmp/a.mp4' }, dueAt: '2099-01-01T00:00:00Z', now: Date.parse('2026-12-01T12:00:00Z') }), 'wait');
assert.equal(xVideoDecision({ video: { file: '/tmp/a.mp4' }, dueAt: '2020-01-01T00:00:00Z', now: Date.now() }), 'images');
assert.equal(xVideoDecision({}), 'images');
{
  let images = 0;
  const ok = await withVideoFallback({ url: 'v' }, async () => ({ id: 'vid', video: true }), async () => { images++; return { id: 'img' }; }, () => {});
  assert.equal(ok.id, 'vid'); assert.equal(images, 0);
  const fb = await withVideoFallback({ url: 'v' }, async () => { throw new Error('codec'); }, async () => ({ id: 'img' }), () => {});
  assert.equal(fb.id, 'img');
  const none = await withVideoFallback(null, async () => ({ id: 'vid' }), async () => ({ id: 'img' }), () => {});
  assert.equal(none.id, 'img');
}

// Moins de 2 articles : images fixes, même si un MP4 traîne. Dès 2 : vidéo, et repli images si l'envoi échoue.
{
  const vid = { url: 'https://le-radar.ca/revues/2026-12-02-soir/revue.mp4', file: '/tmp/revue.mp4', alt: 'La revue' };
  const imgs = [{ url: 'https://le-radar.ca/revues/x/carrousel-1.jpg', alt: 'Couverture' }, { url: 'https://le-radar.ca/revues/x/carrousel-2.jpg', alt: 'Matchs' }];
  for (const n of [0, 1]) {
    const model = { items: Array.from({ length: n }, (_, i) => ({ title: `a${i}` })) };
    for (const net of ['x', 'bluesky', 'mastodon']) {
      assert.equal(videoForNet(net, { model, video: vid }), null, `${n} article(s) : ${net} en images fixes`);
      const sent = await withVideoFallback(videoForNet(net, { model, video: vid }), async () => ({ id: 'vid', video: true }), async () => ({ id: 'img', images: imgs }), () => {});
      assert.equal(sent.id, 'img', `${n} article(s) : ${net} publie les images`);
      assert.equal(sent.video, undefined);
    }
  }
  const two = { items: [{ title: 'a' }, { title: 'b' }] };
  assert.equal(videoForNet('x', { model: two, video: { file: vid.file } }), null, 'X : pas de vidéo sans URL publique');
  assert.equal(videoForNet('x', { model: two, video: vid }), vid);
  assert.equal(videoForNet('bluesky', { model: two, video: { file: vid.file } })?.file, vid.file);
  assert.equal(videoForNet('mastodon', { model: two, video: vid }), vid);
  const posted = await withVideoFallback(videoForNet('mastodon', { model: two, video: vid }), async () => ({ id: 'vid', video: true }), async () => ({ id: 'img' }), () => {});
  assert.equal(posted.video, true, '2 articles : la vidéo part');
  const refused = await withVideoFallback(videoForNet('bluesky', { model: two, video: vid }), async () => { throw new Error('refus'); }, async () => ({ id: 'img', images: imgs }), () => {});
  assert.equal(refused.id, 'img', '2 articles : repli images si la vidéo est refusée');
  for (const net of ['instagram', 'tiktok', 'linkedin', 'facebook']) {
    assert.equal(videoForNet(net, { model: { totalItems: 8, items: [{}, {}, {}, {}, {}, {}, {}, {}] }, video: vid }), null, `${net} garde son carrousel`);
  }
}

// Couverture vidéo sans article : le pied nomme le contenu, jamais « 0 article ».
{
  const quiet = V.renderRevueVideo({
    edition: { id: 'soir', label: 'La revue du soir', emoji: '🌙', day: '2026-12-02' },
    items: [],
    sports: { results: [], next: [{ emoji: '🏀', sport: 'Basketball (F)', sportKey: 'basketball', kind: 'avenir', verb: 'reçoit', date: '2026-12-05', time: '19:00', teams: [{ name: 'Rouge et Or', inst: 'Université Laval' }, { name: 'Carabins', inst: 'UdeM' }] }] },
    radio: [{ station: 'CHYZ 94,3', shows: [{ title: 'Funk Connection', when: '19 h 30 à 21 h 30' }] }],
  });
  assert.equal(quiet.articles, 0);
  assert.doesNotMatch(quiet.html, /0 article/);
  assert.match(quiet.html, /Horaire des prochains matchs et radios étudiantes/);
  assert.doesNotMatch(quiet.html, /glissez/i);
  assert.doesNotMatch(quiet.html, /week-end/i);
  assert.match(quiet.html, /Basketball féminin/);
  const onlyRadio = V.renderRevueVideo({ items: [], radio: [{ station: 'CKUT 90,3', shows: [{ title: 'Jazz Euphorium', when: '20 h à 22 h' }] }] });
  assert.match(onlyRadio.html, /Horaires des radios étudiantes/);
  assert.doesNotMatch(onlyRadio.html, /prochains matchs/);
}

// Buffer : une asset vidéo, jamais les images en même temps. Bluesky : embed vidéo 1:1. Mastodon : attente du traitement.
{
  const { createXBuffer } = await import('../scripts/social/channels/x-buffer.mjs');
  let sent = null;
  const fetchImpl = async (_u, o) => {
    const b = JSON.parse(o.body);
    if (/createPost/.test(b.query)) { sent = b.variables.i; return { ok: true, status: 200, json: async () => ({ data: { createPost: { post: { id: 'p1', status: 'scheduled' } } } }) }; }
    if (/organizations/.test(b.query)) return { ok: true, status: 200, json: async () => ({ data: { account: { organizations: [{ id: 'o' }] } } }) };
    if (/channels/.test(b.query)) return { ok: true, status: 200, json: async () => ({ data: { channels: [{ id: 'c', name: 'le_radar_ca', service: 'twitter' }] } }) };
    return { ok: true, status: 200, json: async () => ({ data: {} }) };
  };
  const ch = createXBuffer({ key: 'k', fetchImpl, fallbackId: 'c' });
  await ch.add({ text: 't', now: true, video: { url: 'https://le-radar.ca/revues/2026-12-01-soir/revue.mp4' }, images: [{ url: 'https://img' }] });
  assert.deepEqual(sent.assets, [{ video: { url: 'https://le-radar.ca/revues/2026-12-01-soir/revue.mp4' } }]);
}
{
  const { createBluesky } = await import('../scripts/social/channels/bluesky.mjs');
  const blob = { ref: { $link: 'bafy' }, mimeType: 'video/mp4', size: 1000 };
  let posts = 0;
  const fetchImpl = async (u, o = {}) => {
    const url = String(u);
    if (url.includes('createSession')) return { ok: true, json: async () => ({ accessJwt: 'a', did: 'did:plc:radar' }) };
    if (url.includes('getServiceAuth')) return { ok: true, json: async () => ({ token: 'svc' }) };
    if (url.includes('uploadVideo')) return { ok: true, json: async () => ({ jobId: 'job1' }) };
    if (url.includes('getJobStatus')) return { ok: true, json: async () => ({ jobStatus: { state: 'JOB_STATE_COMPLETED', blob } }) };
    if (url.includes('createRecord')) { posts++; const body = JSON.parse(o.body); assert.equal(body.record.embed.$type, 'app.bsky.embed.video'); assert.deepEqual(body.record.embed.aspectRatio, { width: 1080, height: 1080 }); return { ok: true, json: async () => ({ uri: 'at://x/app.bsky.feed.post/r' }) }; }
    if (url.includes('listRecords')) return { ok: true, json: async () => ({ records: [] }) };
    return { ok: false, status: 404, json: async () => ({}) };
  };
  const bs = createBluesky({ handle: 'le-radar.ca', password: 'p', fetchImpl, sleep: async () => {} });
  await bs.login();
  const got = await bs.uploadVideo(Buffer.from('x'.repeat(64)));
  assert.equal(got, blob);
  await bs.post({ $type: 'app.bsky.feed.post', text: 't', embed: { $type: 'app.bsky.embed.video', video: got, aspectRatio: { width: 1080, height: 1080 } } });
  assert.equal(posts, 1);
}
{
  const { createMastodon } = await import('../scripts/social/channels/mastodon.mjs');
  let polls = 0;
  const fetchImpl = async (u, o = {}) => {
    const url = String(u);
    if (url.includes('/api/v1/accounts/lookup')) return { ok: true, json: async () => ({ id: '1' }) };
    if (url.includes('/api/v1/accounts/')) return { ok: true, json: async () => ([]) };
    if (o.method === 'POST' && url.includes('/api/v2/media')) return { ok: true, status: 202, json: async () => ({ id: 'm1', url: null, type: 'unknown' }) };
    if (url.includes('/api/v1/media/m1')) { polls++; return { ok: true, json: async () => (polls < 2 ? { id: 'm1', url: null } : { id: 'm1', url: 'https://piaille.fr/m/v.mp4', type: 'video' }) }; }
    return { ok: false, status: 404, json: async () => ({ error: url }) };
  };
  const md = createMastodon({ instance: 'https://piaille.fr', token: 't', fetchImpl, sleep: async () => {} });
  assert.equal(await md.uploadVideo(Buffer.from('x'.repeat(64)), 'La revue'), 'm1');
  assert.ok(polls >= 2, 'attente du traitement asynchrone');
}

// Présence : fichier local sans URL publique, ou rien.
{
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rv-'));
  const id = '2026-12-01-soir';
  fs.mkdirSync(path.join(dir, 'revues', id), { recursive: true });
  fs.writeFileSync(path.join(dir, 'revues', id, 'revue.mp4'), 'x');
  fs.writeFileSync(path.join(dir, 'revues', id, 'revue-video.json'), JSON.stringify({ alt: 'alt revue' }));
  const local = await revueVideo(id, { root: dir, fetchImpl: async () => { throw new Error('hors ligne'); } });
  assert.equal(local.public, false); assert.equal(local.url, ''); assert.match(local.file, /revue\.mp4$/); assert.equal(local.alt, 'alt revue');
  const pub = await revueVideo(id, { fetchImpl: async (u) => ({ ok: true, headers: { get: () => 'video/mp4' }, json: async () => ({ alt: 'pub' }) }) });
  assert.equal(pub.url, 'https://le-radar.ca/revues/2026-12-01-soir/revue.mp4');
  assert.equal(await revueVideo(id, { fetchImpl: async () => ({ ok: false }) }), null);
  fs.rmSync(dir, { recursive: true, force: true });
}

// Encode : 1080×1080, H.264 High, yuv420p, faststart, aucune piste audio, sous 4 Mo.
// Les runners des bots (Update Student News, etc.) n'ont pas ffmpeg : sans lui,
// on saute l'encodage au lieu de faire tomber bot-prepush-check (2–4 déc. 2026 :
// nouvelles figées 2 jours). Vérification pose REQUIRE_FFMPEG=1 et l'exige.
const hasBin = (bin) => { try { execFileSync(bin, ['-version'], { stdio: 'ignore' }); return true; } catch { return false; } };
const canEncode = hasBin('ffmpeg') && hasBin('ffprobe');
if (!canEncode && process.env.REQUIRE_FFMPEG === '1') throw new Error('revue-video : ffmpeg/ffprobe requis (REQUIRE_FFMPEG=1)');
if (!canEncode) console.log('revue-video : ffmpeg absent, encodage sauté');
if (canEncode) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rv-enc-'));
  const pngs = [0, 1].map((i) => {
    const p = path.join(dir, `s${i}.png`);
    execFileSync('ffmpeg', ['-y', '-f', 'lavfi', '-i', `color=c=${i ? '0xf3f1ea' : '0x0c0d10'}:s=1080x1080`, '-frames:v', '1', p], { stdio: 'ignore' });
    return p;
  });
  const out = path.join(dir, 'revue.mp4');
  encodeSlides([
    { png: pngs[0], duration: 2.2, fill: { x: 0, w: 537, color: '#f2f2f2' } },
    { png: pngs[1], duration: 2.4, fill: { x: 543, w: 537, color: '#1c1c1c' } },
  ], out);
  const info = probeVideo(out);
  assert.equal(info.codec, 'h264');
  assert.equal(info.profile, 'High');
  assert.equal(info.pix, 'yuv420p');
  assert.equal(info.tag, 'avc1');
  assert.equal(info.width, 1080); assert.equal(info.height, 1080);
  assert.equal(info.audio, false);
  assert.equal(info.faststart, true);
  assert.ok(Math.abs(info.duration - 4.6) < 0.05, `durée ${info.duration}`);
  assert.ok(info.bytes < 4 * 1024 * 1024, `poids ${info.bytes}`);
  fs.rmSync(dir, { recursive: true, force: true });
}

console.log('revue-video : OK');
