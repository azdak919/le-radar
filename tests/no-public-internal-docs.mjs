/**
 * Aucune documentation interne sur le site public.
 *
 * Jusqu’au 3 déc. 2026, Jekyll publiait tous les .md du dépôt : AGENTS.md,
 * CLAUDE.md (rendu en page HTML), CHANTIERS.md, docs/ (dont un audit de
 * sécurité), store/, workers/. Ce test reproduit le filtre d’exclusion de
 * Jekyll 3 (File.fnmatch sans FNM_PATHNAME, ou préfixe) et échoue si un de
 * ces fichiers redevient publiable, ou si un .md devient une page.
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const config = readFileSync(join(root, '_config.yml'), 'utf8');

const block = config.split(/^exclude:\s*$/m)[1] || '';
const patterns = [];
for (const line of block.split('\n')) {
  if (/^\S/.test(line)) break;
  const m = line.match(/^\s*-\s*["']?([^"'#]+?)["']?\s*(?:#.*)?$/);
  if (m) patterns.push(m[1]);
}

// File.fnmatch sans FNM_PATHNAME : « * » traverse les « / ».
const toRegex = (p) => new RegExp('^' + p.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.') + '$');
const excluded = (path) => patterns.some((p) => toRegex(p).test(path) || path.startsWith(p));

for (const p of ['*.md', 'docs/', 'store/', 'workers/']) {
  assert.ok(patterns.includes(p), `_config.yml doit exclure ${p}`);
}

const tracked = execFileSync('git', ['ls-files'], { cwd: root, encoding: 'utf8' }).split('\n').filter(Boolean);
const MUST_HIDE = ['AGENTS.md', 'CLAUDE.md', 'CHANTIERS.md', 'README.md', 'docs/agent-playbook.md'];
for (const f of MUST_HIDE) {
  if (tracked.includes(f)) assert.ok(excluded(f), `publiable : ${f}`);
}

const leaks = tracked.filter((f) => !f.startsWith('.') && (f.endsWith('.md') || /^(docs|store|workers)\//.test(f)) && !excluded(f));
assert.deepEqual(leaks, [], `fichiers internes publiables : ${leaks.join(', ')}`);

// Un .md avec front matter serait une vraie page : l’exclusion la casserait.
const pages = tracked.filter((f) => f.endsWith('.md') && !/^(android|ios|node_modules|vendor)\//.test(f))
  .filter((f) => readFileSync(join(root, f), 'utf8').startsWith('---'));
assert.deepEqual(pages, [], `page .md avec front matter, à convertir en .html : ${pages.join(', ')}`);

console.log(`OK no-public-internal-docs (${tracked.filter((f) => f.endsWith('.md')).length} .md exclus)`);
