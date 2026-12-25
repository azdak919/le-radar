/**
 * Un workflow planifié sans concurrence, sans timeout ou qui appelle
 * une récolte sans le module de résilience ne peut pas entrer dans le dépôt.
 */
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const root = new URL('..', import.meta.url);
const dir = new URL('.github/workflows/', root);
const EXTERNAL = new Set([
  'fetch-sports.js',
  'fetch-radio-schedules.js',
  'fetch-radio-nowplaying.js',
  'check-radio-health.js',
  'verify-live-links.js',
  'verify-historical-links.js',
  'retro-crawl-historical.js',
  'fetch-news.js',
  'update-institutions.js',
  'discover-sports.js',
  'detect-schedule-drift.js',
  'mirror-release.js',
]);

function read(rel) {
  return readFileSync(new URL(rel, root), 'utf8');
}

function usesResilience(script) {
  const rel = `scripts/${script}`;
  if (!existsSync(new URL(rel, root))) return false;
  const seen = new Set();
  const walk = (file) => {
    if (seen.has(file) || !existsSync(new URL(file, root))) return false;
    seen.add(file);
    const src = read(file);
    if (src.includes('external-source-lib')) return true;
    return [...src.matchAll(/require\('\.\/([^']+)'\)/g)].some((match) => walk(`scripts/${match[1]}.js`) || walk(`scripts/${match[1]}`));
  };
  return walk(rel);
}

function jobsOf(yml) {
  const lines = yml.split('\n');
  const jobs = [];
  let inJobs = false;
  let current = null;
  for (const line of lines) {
    if (line.startsWith('jobs:')) { inJobs = true; continue; }
    if (!inJobs) continue;
    if (/^[A-Za-z]/.test(line)) break;
    const job = line.match(/^ {2}([A-Za-z0-9_-]+):\s*$/);
    if (job) {
      current = { name: job[1], body: '' };
      jobs.push(current);
      continue;
    }
    if (current) current.body += `${line}\n`;
  }
  return jobs;
}

for (const file of readdirSync(dir)) {
  if (!file.endsWith('.yml')) continue;
  const yml = read(`.github/workflows/${file}`);
  if (!/^ {2}schedule:/m.test(yml) && !yml.includes('\nschedule:')) continue;
  assert.match(yml, /concurrency:/, `${file} : schedule sans concurrency`);
  const jobs = jobsOf(yml);
  assert.ok(jobs.length, `${file} : aucun job`);
  for (const job of jobs) {
    assert.match(job.body, /timeout-minutes:\s*\d+/, `${file} job ${job.name} : timeout-minutes manquant`);
  }
  const scripts = [...yml.matchAll(/node scripts\/([A-Za-z0-9_.-]+\.js)/g)].map((m) => m[1]);
  for (const script of scripts) {
    if (!EXTERNAL.has(script)) continue;
    assert.equal(usesResilience(script), true, `${file} lance ${script} sans external-source-lib`);
  }
}

assert.equal(usesResilience('fetch-sports.js'), true);
assert.equal(usesResilience('mirror-release.js'), true);
assert.match(read('scripts/bot-prepush-check.sh'), /source-incident\.js/);
assert.match(read('.github/workflows/pages-deploy.yml'), /cancel-in-progress:\s*false/);
assert.match(read('.github/workflows/revue.yml'), /cancel-in-progress:\s*true/);
assert.match(read('.github/workflows/revue.yml'), /group: data-writers-[a-z-]+\n\s*cancel-in-progress: false/);

// Un test rouge ne retient jamais les articles (2–4 déc. 2026 : fil figé 2 jours).
{
  const news = readFileSync(new URL('.github/workflows/update-news.yml', root), 'utf8');
  const gate = readFileSync(new URL('scripts/bot-prepush-check.sh', root), 'utf8');
  assert.match(news, /PREPUSH_ON_FAIL: publish/, 'update-news : le contrôle rouge publie quand même');
  assert.match(news, /GH_TOKEN: \$\{\{ secrets\.GITHUB_TOKEN \}\}\n\s+run: bash scripts\/bot-prepush-check\.sh/, 'update-news : jeton pour ouvrir l’incident');
  assert.match(news, /needs: aggregate\n\s+if: \$\{\{ !cancelled\(\) && needs\.aggregate\.outputs\.publish == 'true' \}\}/, 'publish tourne même si l’alerte rend aggregate rouge');
  assert.match(news, /steps\.prepush\.outputs\.alert == 'true'[\s\S]*?exit 1/, 'update-news : run rouge (courriel) à l’ouverture de l’incident');
  const publishBranch = gate.indexOf('PREPUSH_ON_FAIL:-}" == "publish"');
  assert.ok(publishBranch > 0 && publishBranch < gate.indexOf('git reset --hard HEAD'), 'publish sort avant le reset des fichiers générés');
}

// Fraîcheur d'abord pour tous les bots de données (20 déc. 2026 : horaires radio
// figés 5 jours, un courriel par cron). La maintenance hebdo, elle, retient.
{
  const fraicheur = [
    'update-radio-schedules', 'update-streams', 'update-institutions', 'update-sports',
    'guard-harvest-freshness', 'discover-news-sources', 'verify-live-links',
    'verify-historical-links', 'retro-crawl-historical',
  ];
  for (const name of fraicheur) {
    const wf = read(`.github/workflows/${name}.yml`);
    assert.match(wf, /id: prepush/, `${name} : le pas du contrôle porte id: prepush`);
    assert.match(wf, /GH_TOKEN: \$\{\{ secrets\.GITHUB_TOKEN \}\}[\s\S]*?PREPUSH_ON_FAIL: publish/, `${name} : jeton + publication malgré un contrôle rouge`);
    assert.match(wf, /steps\.prepush\.outputs\.alert == 'true'[\s\S]*?exit 1/, `${name} : run rouge à l’ouverture de l’incident seulement`);
  }
  const maintain = read('.github/workflows/maintain.yml');
  assert.doesNotMatch(maintain, /PREPUSH_ON_FAIL/, 'maintain : un contrôle rouge retient les banques et le shell');
  assert.match(maintain, /changed: \$\{\{ steps\.commit\.outputs\.committed \}\}/, 'maintain : publish seulement après un vrai commit');
}

// Une récolte (cliHarvest / runHarvest) ouvre son incident de source : sans jeton,
// source-incident.js ne fait que journaliser « sans jeton » (20 déc. 2026).
{
  const harvesters = readdirSync(new URL('scripts/', root))
    .filter((f) => f.endsWith('.js') && /\b(cliHarvest|runHarvest)\(/.test(read(`scripts/${f}`)))
    .filter((f) => f !== 'external-source-lib.js');
  const dir = new URL('.github/workflows/', root);
  for (const wf of readdirSync(dir).filter((f) => f.endsWith('.yml'))) {
    const src = read(`.github/workflows/${wf}`);
    // Découpe par job (indentation 2) puis par pas (indentation 6).
    const jobs = src.split(/\n(?=  [A-Za-z0-9_-]+:\s*\n)/);
    for (const job of jobs) {
      const jobToken = /\n    env:\n(?:      .*\n)*?      (GH_TOKEN|GITHUB_TOKEN):/.test(job);
      const topToken = /^env:\n(?:  .*\n)*?  (GH_TOKEN|GITHUB_TOKEN):/m.test(src);
      for (const step of job.split(/\n(?=      - )/)) {
        const hit = harvesters.find((h) => new RegExp(`node\\s+scripts/${h.replace('.', '\\.')}\\b`).test(step));
        if (!hit) continue;
        const stepToken = /\n        env:\n(?:          .*\n)*?          (GH_TOKEN|GITHUB_TOKEN):/.test(`${step}\n`);
        assert.ok(jobToken || topToken || stepToken, `${wf} : ${hit} tourne sans GH_TOKEN, l’incident de source ne s’ouvrirait pas`);
      }
    }
  }
}

console.log('workflow-resilience ok');
