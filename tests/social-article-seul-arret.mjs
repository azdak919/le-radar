// Arrêt des publications d'un article seul (29 nov. 2026, Charles).
// Fixtures déterministes : pas d'appel réseau, pas d'API Buffer.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { volumeFor, articleSeulRefuse, POLICY } from '../scripts/social/policy.mjs';
import x from '../scripts/social/networks/x.mjs';
import facebook from '../scripts/social/networks/facebook.mjs';
import linkedin from '../scripts/social/networks/linkedin.mjs';
import threads from '../scripts/social/networks/threads.mjs';

const T = iso => new Date(iso).getTime();
const now = T('2026-12-02T17:00:00Z');

assert.equal(x.perDay, 0, 'réseau X : perDay 0');
assert.equal(facebook.perDay, 0);
assert.equal(linkedin.perDay, 0);
assert.equal(threads.perDay, 0);

for (const n of ['x', 'bluesky', 'mastodon', 'tumblr']) {
  const v = volumeFor(n, now);
  assert.ok(v, n);
  assert.equal(v.perDay, 0, n);
  assert.equal(v.minPerDay, 0, n);
}

// 0 n'est pas confondu avec l'absence de plafond (ancien piège : if (!perDay) return null).
assert.equal(volumeFor('x', now, { volume: { active: true, from: '2026-11-27', until: '2099-12-31', perDay: { x: 0 }, minPerDay: 0 } }).perDay, 0);
assert.equal(volumeFor('x', now, { volume: { active: true, from: '2026-11-27', until: '2099-12-31', perDay: { x: null }, minPerDay: 0 } }), null);
assert.equal(volumeFor('inconnu', now, { volume: { active: true, from: '2026-11-27', until: '2099-12-31', perDay: { x: 0 } } }), null);

assert.equal(articleSeulRefuse({}), '');
assert.ok(/désactivée/.test(articleSeulRefuse({ SHARE_NOW: 'true' })));
assert.ok(/SHARE_NOW/.test(articleSeulRefuse({ SHARE_URL: 'https://le-radar.ca/a/' })));

// Les workflows d'articles seuls n'exposent plus share_now / SHARE_NOW.
const wf = name => readFileSync(new URL('../.github/workflows/' + name, import.meta.url), 'utf8');
for (const name of ['social-buffer.yml', 'social-bluesky.yml', 'social-mastodon.yml', 'social-tumblr.yml']) {
  const y = wf(name);
  assert.ok(!/^\s*share_now:/m.test(y), name + ' : entrée share_now fermée');
  assert.ok(!/SHARE_NOW:/.test(y), name + ' : variable SHARE_NOW fermée');
  assert.ok(!/SHARE_URL:/.test(y), name + ' : variable SHARE_URL fermée');
}
assert.ok(/if: false/.test(wf('social-repost.yml')), 'social-repost.yml désactivé');

// Les workflows de la une, de la revue, des matchs et des formats restent intacts (pas dans cette PR).
assert.equal(POLICY.volume.minPerDay, 0);
console.log('social-article-seul-arret : ok');
