// Canal Bluesky (AT Protocol, gratuit) : session, résolution de @, blob, post.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const PDS = 'https://bsky.social';
export const MAX_BLOB = 976 * 1024;

export function createBluesky({ handle, password, fetchImpl = fetch, pds = PDS, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), videoService = 'https://video.bsky.app' }) {
  let s = null;
  async function x(method, nsid, { body, query, raw, type } = {}) {
    const u = `${pds}/xrpc/${nsid}${query ? '?' + new URLSearchParams(query) : ''}`;
    const headers = { ...(s ? { authorization: `Bearer ${s.accessJwt}` } : {}), ...(body || raw ? { 'content-type': type || 'application/json' } : {}) };
    const r = await fetchImpl(u, { method, headers, body: raw || (body ? JSON.stringify(body) : undefined), signal: AbortSignal.timeout(30000) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(`Bluesky ${nsid} ${r.status}: ${j.error || ''} ${j.message || ''}`.trim());
    return j;
  }
  return {
    async login() { s = await x('POST', 'com.atproto.server.createSession', { body: { identifier: handle, password } }); return s.did; },
    async resolve(h) { try { return (await x('GET', 'com.atproto.identity.resolveHandle', { query: { handle: h } })).did; } catch { return null; } },
    async recentLinks() {
      const j = await x('GET', 'com.atproto.repo.listRecords', { query: { repo: s.did, collection: 'app.bsky.feed.post', limit: '50' } });
      return new Set((j.records || []).map(r => r.value?.embed?.external?.uri).filter(Boolean));
    },
    async uploadImage(url) {
      const r = await fetchImpl(url, { signal: AbortSignal.timeout(30000) }); if (!r.ok) return null;
      let buf = Buffer.from(await r.arrayBuffer()), type = (r.headers.get('content-type') || 'image/jpeg').split(';')[0];
      if (buf.length > MAX_BLOB || !/^image\/(jpeg|png|webp)$/.test(type)) {
        const d = fs.mkdtempSync(path.join(os.tmpdir(), 'bsky-')), i = path.join(d, 'in'), o = path.join(d, 'out.jpg');
        try {
          fs.writeFileSync(i, buf);
          for (const [w, q] of [[1600, 82], [1200, 75], [900, 70]]) {
            execFileSync('convert', [i + '[0]', '-resize', `${w}x${w}>`, '-strip', '-quality', String(q), o]);
            buf = fs.readFileSync(o); type = 'image/jpeg'; if (buf.length <= MAX_BLOB) break;
          }
        } catch { return null; } finally { fs.rmSync(d, { recursive: true, force: true }); }
        if (buf.length > MAX_BLOB) return null;
      }
      return (await x('POST', 'com.atproto.repo.uploadBlob', { raw: buf, type })).blob;
    },
    /**
     * Vidéo MP4 (service vidéo Bluesky, pas le PDS : le blob dépasse souvent 1 Mo).
     * Jeton de service `app.bsky.video.uploadVideo`, puis attente de JOB_STATE_COMPLETED.
     * `input` : Buffer, ou URL http(s).
     */
    async uploadVideo(input, { name = 'revue.mp4' } = {}) {
      let buf = Buffer.isBuffer(input) ? input : null;
      if (!buf && typeof input === 'string') {
        const r = await fetchImpl(input, { signal: AbortSignal.timeout(60000) });
        if (!r.ok) throw new Error(`vidéo Bluesky illisible (${r.status})`);
        buf = Buffer.from(await r.arrayBuffer());
      }
      if (!buf || buf.length < 32 || buf.length > 50 * 1024 * 1024) throw new Error('vidéo Bluesky hors limite');
      const auth = await x('GET', 'com.atproto.server.getServiceAuth', { query: { aud: 'did:web:video.bsky.app', lxm: 'app.bsky.video.uploadVideo' } });
      const token = auth.token;
      if (!token) throw new Error('jeton vidéo Bluesky absent');
      const up = await fetchImpl(`${videoService}/xrpc/app.bsky.video.uploadVideo?did=${encodeURIComponent(s.did)}&name=${encodeURIComponent(name)}`, {
        method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'video/mp4' }, body: buf, signal: AbortSignal.timeout(120000),
      });
      const job = await up.json().catch(() => ({}));
      if (!up.ok) throw new Error(`Bluesky uploadVideo ${up.status}: ${job.message || job.error || ''}`.trim());
      let blob = job.blob || job.jobStatus?.blob;
      const jobId = job.jobId || job.jobStatus?.jobId;
      for (let i = 0; !blob && jobId && i < 30; i++) {
        await sleep(2000);
        const st = await fetchImpl(`${videoService}/xrpc/app.bsky.video.getJobStatus?jobId=${encodeURIComponent(jobId)}`, {
          headers: { authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(30000),
        });
        const sj = await st.json().catch(() => ({}));
        if (!st.ok) throw new Error(`Bluesky getJobStatus ${st.status}`);
        if ((sj.jobStatus?.state || '') === 'JOB_STATE_FAILED') throw new Error(sj.jobStatus?.error || sj.jobStatus?.message || 'encodage Bluesky refusé');
        blob = sj.jobStatus?.blob || null;
      }
      if (!blob) throw new Error('vidéo Bluesky non prête');
      return blob;
    },
    async getProfile() {
      const j = await x('GET', 'com.atproto.repo.getRecord', { query: { repo: s.did, collection: 'app.bsky.actor.profile', rkey: 'self' } });
      return { value: j.value, cid: j.cid };
    },
    async putProfile(record, swapRecord) {
      return x('POST', 'com.atproto.repo.putRecord', { body: { repo: s.did, collection: 'app.bsky.actor.profile', rkey: 'self', record, ...(swapRecord ? { swapRecord } : {}) } });
    },
    async listPosts(limit = 100) {
      const j = await x('GET', 'com.atproto.repo.listRecords', { query: { repo: s.did, collection: 'app.bsky.feed.post', limit: String(limit) } });
      return (j.records || []).map(r => ({ uri: r.uri, text: r.value?.text || '', link: r.value?.embed?.external?.uri || '', url: `https://bsky.app/profile/${handle}/post/${r.uri.split('/').pop()}` }));
    },
    async deletePost(uri) {
      return x('POST', 'com.atproto.repo.deleteRecord', { body: { repo: s.did, collection: 'app.bsky.feed.post', rkey: uri.split('/').pop() } });
    },
    async post(record) {
      const j = await x('POST', 'com.atproto.repo.createRecord', { body: { repo: s.did, collection: 'app.bsky.feed.post', record } });
      return { uri: j.uri, url: `https://bsky.app/profile/${handle}/post/${j.uri.split('/').pop()}` };
    },
  };
}
