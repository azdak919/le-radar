#!/usr/bin/env node
// Banc d'essai des IA de la revue (15 déc. 2026) : les mêmes articles de référence, résumés par chaque modèle gratuit
// disponible, en lots de 4 comme en production, avec les mêmes garde-fous et la relecture LanguageTool si
// LANGUAGETOOL_URL est posé. Écrit un JSON et un commentaire de PR côte à côte. Secrets jamais affichés ; un fournisseur
// sans secret est simplement absent du banc.
import fs from 'node:fs';
import path from 'node:path';
import { aiReview, providers, MODEL } from './revue-ai.mjs';
import { NEURON_BUDGET_PER_RUN } from './revue-quality.mjs';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');
const outDir = path.resolve(process.argv[2] || 'apercu-ia');

/** Candidats : le modèle actuel, deux autres modèles de Workers AI (même jeton), Groq et Google si leurs secrets sont posés. */
const CANDIDATES = [
  { label: 'Llama 3.3 70B · Workers AI (avant)', env: { REVUE_AI_PROVIDERS: 'workers', REVUE_WORKERS_MODEL: MODEL } },
  { label: 'GPT-OSS 120B · Workers AI (actuel)', env: { REVUE_AI_PROVIDERS: 'workers', REVUE_WORKERS_MODEL: '@cf/openai/gpt-oss-120b' } },
  { label: 'Mistral Small 3.1 24B · Workers AI', env: { REVUE_AI_PROVIDERS: 'workers', REVUE_WORKERS_MODEL: '@cf/mistralai/mistral-small-3.1-24b-instruct' } },
  { label: 'GPT-OSS 120B · Groq', env: { REVUE_AI_PROVIDERS: 'groq' } },
  { label: 'Gemma 4 31B · Google AI Studio', env: { REVUE_AI_PROVIDERS: 'google' } },
].filter((c) => providers({ ...process.env, ...c.env }).length);

if (!CANDIDATES.length) {
  const msg = 'Aucun secret d’IA (CLOUDFLARE_AI_TOKEN et CLOUDFLARE_ACCOUNT_ID, GROQ_API_KEY ou GEMINI_API_KEY) : rien à comparer.';
  console.error(msg);
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, 'result.json'), JSON.stringify({ candidats: [] }, null, 2) + '\n');
  fs.writeFileSync(path.join(outDir, 'commentaire.md'), msg + '\n');
  process.exit(2);
}

const news = JSON.parse(fs.readFileSync(path.join(ROOT, 'news.json'), 'utf8'));
const byTitle = new Map(news.items.map(it => [it.title, it]));
const reviews = fs.readdirSync(path.join(ROOT, 'data/revue/reviews'))
  .filter(f => f.endsWith('.json'))
  .flatMap(f => JSON.parse(fs.readFileSync(path.join(ROOT, 'data/revue/reviews', f), 'utf8')).items || []);
const byReviewTitle = new Map(reviews.map(it => [it.title, it]));

// Deuxième phrase lue sur la page publique de La Pige (le fil ne garde que la première).
const SAGUENAY_SUITE = 'L’événement veut rappeler l’importance d’investir tôt dans le développement et le bien-être des enfants de 0 à 5 ans.';

const WANTED = [
  '« Un grand Québec commence petit » : Saguenay lève le drapeau pour les tout-petits',
  'Concordia Student Union byelection results are in',
  'ASFA asks students what issues matter most to them',
  'The conditions of compassion',
  'Why young people should watch more films like Persepolis',
  'La vie lors d’une régate d’aviron',
  'Au marché de Noël de Chicoutimi, les artisans réclament davantage de vérifications',
  'Des étudiants du Cégep de Jonquière à « la COP qui chie »',
  'S’enrôler dans l’armée à 48 ans : le parcours d’une vétérane autochtone',
  'On a testé le nouveau Centre Pickleball Saguenay',
  'Les sachets de Nicotine, le nouveau stimulant des athlètes ?',
];

function article(title) {
  const live = byTitle.get(title);
  const published = byReviewTitle.get(title);
  const base = live || published;
  if (!base) throw new Error(`article introuvable : ${title}`);
  let body = String(live?.leadExcerpt || live?.excerpt || published?.excerpt || '').replace(/\s+/g, ' ').trim();
  if (title.startsWith('« Un grand Québec') && !body.includes('investir tôt')) body = `${body} ${SAGUENAY_SUITE}`;
  return {
    id: live?.id || published?.id || title,
    title,
    lang: live?.lang || published?.lang || 'fr',
    source: live?.source || published?.source || '',
    excerpt: String(published?.excerpt || live?.excerpt || body).slice(0, 200),
    body,
    authors: [],
    old: published?.resume || '',
  };
}

const items = WANTED.map(article);
const runs = [];
for (const c of CANDIDATES) {
  const t0 = Date.now();
  const ai = await aiReview(items, { env: { ...process.env, ...c.env }, batchSize: 4, maxCalls: 6, chapeau: false });
  const rows = items.map((x) => {
    const got = ai.items[x.id] || {};
    const lt = ai.log.filter((l) => l.startsWith('LanguageTool :') && l.endsWith(`(${x.id}).`)).map((l) => l.replace(/^LanguageTool : | \(.*\)\.$/g, ''));
    return { texte: got.modelText || '', retenu: got.resume || '', ia: got.resumeBy === 'ia', pourquoi: got.why || '', languagetool: lt };
  });
  const run = { label: c.label, secondes: Math.round((Date.now() - t0) / 1000), neurones: Math.round(ai.neurons), retenus: rows.filter((r) => r.ia).length,
    corrections: rows.reduce((n, r) => n + r.languagetool.length, 0), echecs: ai.log.filter((l) => /en échec/.test(l)), rows };
  runs.push(run);
  console.log(`${c.label} : ${run.retenus}/${items.length} retenus, ${run.secondes} s, ~${run.neurones} neurones${run.echecs.length ? `, ${run.echecs.length} échec(s)` : ''}`);
}

const report = { plafondParPassage: NEURON_BUDGET_PER_RUN, languagetool: !!process.env.LANGUAGETOOL_URL, articles: items.map((x) => ({ title: x.title, source: x.source, lang: x.lang })), runs };
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, 'result.json'), JSON.stringify(report, null, 2) + '\n');

const lines = [
  `Banc d’essai des IA gratuites : ${items.length} articles de référence, lots de 4 comme en production, mêmes garde-fous${report.languagetool ? ', relecture LanguageTool' : ''}.`,
  '',
  '| Modèle | Résumés retenus | Corrections LanguageTool | Durée | Neurones Workers estimés |',
  '|---|---|---|---|---|',
  ...runs.map((r) => `| ${r.label} | ${r.retenus}/${items.length} | ${r.corrections} | ${r.secondes} s | ${r.label.includes('Workers') ? `~${r.neurones}` : '—'} |`),
  '',
  ...runs.filter((r) => r.echecs.length).map((r) => `> ${r.label} : ${r.echecs.slice(0, 3).join(' ; ')}`),
  '',
];
items.forEach((x, i) => {
  lines.push(`### ${i + 1}. ${x.title}`, '', `_${x.source}${x.lang === 'en' ? ', en anglais' : ''}._`, '');
  for (const r of runs) {
    const row = r.rows[i];
    const verdict = row.ia ? (row.languagetool.length ? `retenu, corrigé : ${row.languagetool.join(' ; ')}` : 'retenu') : `refusé${row.pourquoi ? ` (${row.pourquoi})` : ''}`;
    lines.push(`**${r.label}** — ${verdict}. ${row.texte || '_(aucune réponse)_'}`, '');
  }
});
const md = lines.join('\n');
fs.writeFileSync(path.join(outDir, 'commentaire.md'), md.length > 60000 ? `${md.slice(0, 60000)}\n\n_(tronqué : voir l’artefact apercu-ia)_\n` : md + '\n');
console.log(`Total : ${runs.length} modèle(s), ~${runs.reduce((n, r) => n + r.neurones, 0)} neurones Workers estimés.`);
