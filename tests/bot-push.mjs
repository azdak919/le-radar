// scripts/bot-push.sh : rebase normal, régénération des fichiers générés en
// conflit, --redo sur conflit de données, et groupe data-writers partagé.
import assert from 'node:assert/strict';
import { execSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const script = resolve('scripts/bot-push.sh');
const root = mkdtempSync(join(tmpdir(), 'bot-push-'));
const sh = (cmd, cwd) => execSync(cmd, { cwd, stdio: 'pipe', encoding: 'utf8', env: { ...process.env, GITHUB_REF_NAME: 'main', BOT_PUSH_TRIES: '2' } });
const clone = (name) => {
  sh(`git clone -q origin.git ${name}`, root);
  const d = join(root, name);
  sh('git config user.email t@t && git config user.name t && git config commit.gpgsign false', d);
  return d;
};
try {
  sh('git init -q --bare -b main origin.git', root);
  const a = clone('a');
  writeFileSync(join(a, 'index.html'), '0\n'); writeFileSync(join(a, 'data.json'), '0\n');
  sh('git add . && git commit -qm init && git push -q origin HEAD:main', a);
  const b = clone('b');

  // 1) Conflit sur un fichier généré : version de main + régénération.
  writeFileSync(join(b, 'index.html'), 'B\n'); writeFileSync(join(b, 'b.json'), 'b\n');
  sh('git add . && git commit -qm b && git push -q', b);
  writeFileSync(join(a, 'index.html'), 'A\n'); writeFileSync(join(a, 'data.json'), 'a\n');
  sh('git commit -qam a', a);
  writeFileSync(join(a, 'report.txt'), 'non publié\n');
  sh(`bash ${script} --regen "echo REGEN > index.html"`, a);
  assert.equal(sh('git show origin/main:index.html', a), 'REGEN\n');
  assert.equal(sh('git show origin/main:data.json', a), 'a\n');
  assert.equal(sh('git show origin/main:b.json', a), 'b\n', 'le travail de l’autre bot est conservé');
  assert.equal(readFileSync(join(a, 'report.txt'), 'utf8'), 'non publié\n', 'fichier local restauré');

  // 2) Conflit de données : --redo repart de main au lieu d’écraser.
  sh('git pull -q', b);
  writeFileSync(join(b, 'data.json'), 'b2\n'); sh('git commit -qam b2 && git push -q', b);
  writeFileSync(join(a, 'data.json'), 'a2\n'); sh('git commit -qam a2', a);
  sh(`bash ${script} --redo "echo redo >> data.json && git commit -qam redo"`, a);
  assert.equal(sh('git show origin/main:data.json', a), 'b2\nredo\n');

  // 3) Collecte et découverte se chevauchent : préserver le registre main.
  sh('git pull -q', b);
  sh('git pull -q', a);
  const source = { name: 'A', url: 'https://a.example/feed', _lastChecked: '2026-12-28T17:06:00Z', _lastFetchOk: '2026-12-28T17:06:00Z', _status: 'ok' };
  const writeRegistry = (dir, value) => writeFileSync(join(dir, 'news-sources.json'), JSON.stringify(value, null, 2) + '\n');
  const base = { active: [source], candidates: [], _lastFetchRun: '2026-12-28T17:06:00Z' };
  writeRegistry(a, base);
  // Le helper est lu depuis le checkout qui appelle bot-push.sh.
  sh('mkdir -p scripts', a);
  writeFileSync(join(a, 'scripts/merge-news-registry-conflict.js'), readFileSync(resolve('scripts/merge-news-registry-conflict.js')));
  sh('git add . && git commit -qm registry && git push -q', a);
  sh('git pull -q', b);
  writeRegistry(b, { ...base, active: [{ ...source, _lastChecked: '2026-12-28T17:22:00Z', _status: 'dead' }], candidates: [{ name: 'C' }], _lastRun: '2026-12-28T17:27:00Z' });
  sh('git commit -qam discovery && git push -q', b);
  writeRegistry(a, { ...base, active: [{ ...source, _lastChecked: '2026-12-28T17:15:00Z', _lastFetchOk: '2026-12-28T17:15:00Z', _status: 'stale' }], _lastFetchRun: '2026-12-28T17:16:00Z' });
  sh('git commit -qam harvest', a);
  sh(`bash ${script} --regen "echo REGISTRY > index.html"`, a);
  const merged = JSON.parse(sh('git show origin/main:news-sources.json', a));
  assert.equal(merged.active[0]._lastChecked, '2026-12-28T17:22:00Z');
  assert.equal(merged.active[0]._status, 'dead');
  assert.equal(merged.active[0]._lastFetchOk, '2026-12-28T17:15:00Z');
  assert.equal(merged._lastFetchRun, '2026-12-28T17:16:00Z');
  assert.equal(merged._lastRun, '2026-12-28T17:27:00Z');
  assert.deepEqual(merged.candidates, [{ name: 'C' }]);
  assert.equal(sh('git show origin/main:index.html', a), 'REGISTRY\n');
  const { mergeRegistry } = await import('../scripts/merge-news-registry-conflict.js');
  assert.throws(() => mergeRegistry(base, base, { ...base, active: [{ ...source, url: 'https://wrong.example' }] }), /éditorial/);
  assert.deepEqual(mergeRegistry(base, { ...base, active: [] }, { ...base, active: [{ ...source, _lastChecked: '2026-12-28T17:30:00Z' }] }).active, [], 'jamais ressusciter une source retirée');
  assert.equal(mergeRegistry(base, { ...base, active: [{ ...source, url: 'https://new.example' }] }, { ...base, active: [{ ...source, _lastChecked: '2026-12-28T17:30:00Z' }] }).active[0]._lastChecked, source._lastChecked, 'pas de mesure sur URL ancienne');

  // 4) Tous les workflows qui poussent passent par bot-push.sh et le groupe partagé.
  for (const f of readdirSync('.github/workflows')) {
    const y = readFileSync(join('.github/workflows', f), 'utf8');
    if (!/git push|bot-push\.sh/.test(y)) continue;
    // Pousse seulement release/android-<version> et, si les garde-fous passent, le tag (jamais main).
    if (f === 'android-version-prep.yml') {
      assert.doesNotMatch(y, /HEAD:(refs\/heads\/)?main/, f);
      assert.match(y, /if: steps\.decide\.outputs\.release == 'true' && env\.DRY != 'true'/, `${f} : tag non gardé`);
      continue;
    }
    assert.doesNotMatch(y, /-X theirs/, f);
    // Un `git add a b c || true` saute en entier si un chemin manque (news.json perdu, f680ad880).
    assert.doesNotMatch(y, /git add[^\n]*(?:\\\n[^\n]*)*\|\| true/, `${f} : git add masqué par || true`);
    assert.doesNotMatch(y, /\n\s*git push\s*(\n|\|\|)/, `${f} : push direct sans bot-push.sh`);
    if (f !== 'update-sports-live.yml') assert.match(y, /group: data-writers-[a-z-]+\n\s*cancel-in-progress: false\n\s*queue: max/, f);
  }
  console.log('OK bot-push');
} finally {
  rmSync(root, { recursive: true, force: true });
}

// Les écrivains en file partent du main actuel, pas du sha de l'événement.
{
  const { readFileSync, readdirSync } = await import('node:fs');
  const dir = new URL('../.github/workflows/', import.meta.url);
  for (const f of readdirSync(dir)) {
    const y = readFileSync(new URL(f, dir), 'utf8');
    if (!/group: data-writers/.test(y) && f !== 'update-sports-live.yml') continue;
    if (!/actions\/checkout@/.test(y)) continue;
    if (!/actions\/checkout@[^\n]*\n\s+with:\n(?:\s+[a-z-]+:[^\n]*\n)*?\s+ref: main/.test(y)) throw new Error(`${f} : checkout sans ref: main`);
  }
  console.log('OK checkout ref main');
}

// Le long job de maintenance ne tient PAS data-writers : seul « publish » le prend.
{
  const y = readFileSync(new URL('../.github/workflows/maintain.yml', import.meta.url), 'utf8');
  const [head, rest] = y.split(/\n  publish:\n/);
  assert.ok(rest, 'maintain.yml : job publish séparé');
  assert.doesNotMatch(head, /group: data-writers/, 'job maintain sans verrou data-writers');
  assert.match(rest, /needs: maintain/);
  assert.match(rest, /group: data-writers/);
  assert.match(rest, /bash scripts\/bot-push\.sh/);
  assert.doesNotMatch(head, /bash scripts\/bot-push\.sh/, 'maintain ne pousse pas lui-même');
  console.log('OK maintain publish séparé');
}

// Groupes data-writers par famille de fichiers : deux workflows qui publient
// un même fichier doivent partager le groupe.
{
  const dir = new URL('../.github/workflows/', import.meta.url);
  const owners = new Map();
  for (const f of readdirSync(dir)) {
    const y = readFileSync(new URL(f, dir), 'utf8');
    const g = (y.match(/group: (data-writers-[a-z-]+)/) || [])[1];
    if (!g) continue;
    const paths = new Set();
    const flat = y.replace(/\\\n\s*/g, ' ').replace(/(DATA_FILES|SEO_FILES)=\(([^)]*)\)/g, (_, k, v) => `${k}=( ${v.replace(/\n/g, ' ')}`);
    for (const m of flat.matchAll(/(?:git add(?: -A)?(?: --)?|for [pf] in|DATA_FILES=\(|SEO_FILES=\()([^;\n]*)/g)) {
      for (const t of m[1].split(/\s+/)) if (/^[a-z0-9][\w./-]*$/i.test(t) && (/[./]/.test(t) || /^(radios|journaux|etablissements|medias|horaires|en|archives|sports)$/.test(t))) paths.add(t.replace(/\/$/, ''));
    }
    for (const p of paths) {
      if (!owners.has(p)) owners.set(p, new Map());
      owners.get(p).set(f, g);
    }
  }
  for (const [p, m] of owners) {
    const groups = new Set(m.values());
    assert.equal(groups.size, 1, `${p} écrit par ${[...m.keys()].join(', ')} dans des groupes différents (${[...groups].join(', ')})`);
  }
  console.log('OK groupes data-writers par fichiers');
}
