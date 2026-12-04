import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const { plan, TAG, isTransient, keepNamesFromPages, SOCIAL_KEEP_DAYS } = createRequire(import.meta.url)('../scripts/mirror-release-lib.js');
const now = Date.parse('2026-10-27T12:00:00Z');
const old = '2026-10-20T00:00:00Z', fresh = '2026-10-27T11:00:00Z';
const p = plan({ now, graceDays: 2, local: ['a.jpg', 'b.png', 'old.jpg', 'manifest.json'], tracked: ['old.jpg'],
  remote: [{ name: 'b.png', createdAt: old }, { name: 'gone.jpg', createdAt: old }, { name: 'justgone.webp', createdAt: fresh }] });
assert.deepEqual(p.upload, ['a.jpg'], 'nouvelle image seulement (ni suivie par git, ni déjà publiée, ni manifest)');
assert.deepEqual(p.delete, ['gone.jpg'], 'purgée et plus vieille que le délai de grâce');
const kept = plan({ now, graceDays: 2, local: ['a.jpg'], keep: ['gone.jpg'],
  remote: [{ name: 'gone.jpg', createdAt: old }, { name: 'other.jpg', createdAt: old }] });
assert.deepEqual(kept.delete, ['other.jpg'], 'image encore citée par une fiche récente : conservée dans la Release');
const mid = plan({ now, local: ['a.jpg'],
  remote: [{ name: 'gone.jpg', createdAt: old }, { name: 'ancient.jpg', createdAt: '2026-10-01T00:00:00Z' }] });
assert.deepEqual(mid.delete, ['ancient.jpg'], `grâce par défaut ${SOCIAL_KEEP_DAYS} jours : une image de 7 jours reste en ligne`);
const pages = { articles: {
  recent: { image: 'https://le-radar.ca/assets/news-images/abc123.jpg', date: '2026-10-24T12:00:00Z' },
  stale: { image: 'https://le-radar.ca/assets/news-images/old999.webp', firstSeen: '2026-10-01T00:00:00Z' },
  remote: { image: 'https://upload.wikimedia.org/foo.jpg', date: '2026-10-26T00:00:00Z' },
} };
assert.deepEqual(keepNamesFromPages(pages, { now }), ['abc123.jpg']);
assert.match(readFileSync('scripts/mirror-release.js', 'utf8'), /keepNamesFromPages/);
assert.equal(SOCIAL_KEEP_DAYS, 10);
const rewritten = plan({
  now,
  local: ['dirty.jpg', 'same.jpg', 'tracked.jpg'],
  tracked: ['tracked.jpg'],
  remote: [
    { name: 'dirty.jpg', size: 82573, createdAt: old },
    { name: 'same.jpg', size: 100, createdAt: old },
    { name: 'tracked.jpg', size: 1, createdAt: old },
  ],
  sizes: { 'dirty.jpg': 81723, 'same.jpg': 100, 'tracked.jpg': 50 },
});
assert.deepEqual(rewritten.upload, ['dirty.jpg'], 'JPEG réécrit : même nom, taille différente, republier');
assert.deepEqual(rewritten.delete, []);
assert.match(readFileSync('scripts/mirror-release.js', 'utf8'), /\.size/);
assert.match(readFileSync('scripts/mirror-release.js', 'utf8'), /sizes/);
assert.ok(!TAG.startsWith('android-v'));
// Le déploiement Pages recopie la Release dans le site ; l'ignore empêche de recommitter les nouvelles.
assert.match(readFileSync('.github/workflows/pages-deploy.yml', 'utf8'), /mirror-release\.js restore _site\/assets\/news-images/);
const gi = readFileSync('.gitignore', 'utf8');
assert.match(gi, /^assets\/news-images\/\*$/m); assert.match(gi, /^!assets\/news-images\/manifest\.json$/m);
// Restauration : HTTP 500 passager réessayé, erreurs définitives non.
assert.ok(isTransient('HTTP 500 (https://api.github.com/repos/azdak919/le-radar/releases/assets/700334505)'));
assert.ok(isTransient('HTTP 502: Bad Gateway')); assert.ok(isTransient('read: connection reset by peer'));
assert.ok(!isTransient('HTTP 404: Not Found')); assert.ok(!isTransient('HTTP 403: Resource not accessible'));
assert.ok(isTransient('HTTP 403: API rate limit exceeded for installation'));
assert.ok(!isTransient('no assets to download'));
assert.match(readFileSync('scripts/mirror-release.js', 'utf8'), /isTransient\(msg\)/);
// Déploiement Pages : jusqu'à deux nouveaux essais (pause entre les essais), sans masquer un échec final.
const wf = readFileSync('.github/workflows/pages-deploy.yml', 'utf8');
assert.match(wf, /id: d\n\s+uses: actions\/deploy-pages@[0-9a-f]{40} # v\d+\n\s+continue-on-error: true/);
assert.match(wf, /id: d2\n\s+if: steps\.d\.outcome == 'failure'\n\s+uses: actions\/deploy-pages@[0-9a-f]{40} # v\d+\n\s+continue-on-error: true/);
assert.match(wf, /id: d3\n\s+if: steps\.d2\.outcome == 'failure'\n\s+uses: actions\/deploy-pages@[0-9a-f]{40} # v\d+\n(?![\s\S]*continue-on-error[\s\S]*id: d3)/);
assert.equal((wf.match(/continue-on-error/g) || []).length, 2);
assert.equal((wf.match(/run: sleep 30/g) || []).length, 2);
// Images des publications Buffer (file ou récentes) : gardées même si l'article a changé de photo.
{
  const { keepNamesFromSocial } = createRequire(import.meta.url)('../scripts/mirror-release-lib.js');
  const now = Date.parse('2026-11-10T12:00:00Z');
  const x = { sent: { a: { at: '2026-11-09T09:39:00Z', dueAt: '2026-11-10T22:30:00Z', image: 'https://le-radar.ca/assets/news-images/153b89f00897bc8e.jpg' }, old: { at: '2026-10-01T00:00:00Z', image: 'https://le-radar.ca/assets/news-images/vieux.jpg' }, ext: { at: '2026-11-09T00:00:00Z', image: 'https://quartierlibre.ca/x.jpg' } } };
  const pages = { facebook: { b: { at: '2026-11-09T09:39:00Z', image: 'https://le-radar.ca/assets/news-images/cb96026b8a3d22aa.jpg' } } };
  assert.deepEqual(keepNamesFromSocial([x, pages, null], { now }), ['153b89f00897bc8e.jpg', 'cb96026b8a3d22aa.jpg']);
  assert.match(readFileSync('scripts/mirror-release.js', 'utf8'), /keepNamesFromSocial/);
}
console.log('mirror-release ok');
