// Résumés et chapeau de la revue : IA à poids ouverts, forfaits gratuits seulement (15 déc. 2026).
// Cascade, de la meilleure au repli ; un fournisseur ne sert que si ses secrets sont posés :
//   1. Groq, GPT-OSS 120B (OpenAI, Apache 2.0) : 100 requêtes et 200 000 jetons par jour, 10 par minute, 8 000 jetons
//      par minute (d'où l'écart entre deux appels). Secret GROQ_API_KEY.
//   2. Google AI Studio, Gemma 4 31B (poids ouverts) : gratuit, quota par projet. Secret GEMINI_API_KEY. Au forfait
//      gratuit, Google peut se servir des requêtes pour ses produits : ce sont des extraits d'articles déjà publiés.
//   3. Cloudflare Workers AI, Llama 3.3 70B : 10 000 neurones par jour, plafond par passage dans revue-quality.mjs.
//      Pas kimi-k2 ni glm-5.2 (réservés au forfait payant).
// Quota (429), forfait (402/403) ou deux échecs → fournisseur suivant pour le reste du passage. Un résumé refusé par les
// garde-fous est redemandé une fois au fournisseur suivant. Tous en échec → extrait fidèle du chapô, article par article.
// LanguageTool (revue-langue.mjs, libre, dans le workflow) relit le français. Les secrets ne sont jamais écrits.
// Interrupteurs : SOCIAL_AI=off ou REVUE_AI=off ; REVUE_AI_PROVIDERS=groq,workers pour restreindre ou réordonner.
import { parseAi, TOPICS } from '../social/ai-hook.mjs';
import { itemReject, ledeReject, highlights, THEMES, chapoFallback, uneFirst, localPhotoWidth, itemSource } from './revue-lib.mjs';
import { cutAtLastSentence, estimateNeurons, NEURON_BUDGET_PER_RUN } from './revue-quality.mjs';
import { frenchCheck } from './revue-langue.mjs';

/** Modèle de Workers AI (natif, éprouvé) ; les autres passent par la route compatible OpenAI de Cloudflare. */
export const MODEL = '@cf/meta/llama-3.3-70b-instruct-fp8-fast';
/** Modèle par défaut sur Workers AI : GPT-OSS 120B, 9 résumés sur 11 retenus au banc d'essai du 15 déc. 2026 (Llama : 7,
 * Mistral Small : 6), plus rapide et un tiers de neurones en moins. MODEL (Llama, route native) reste nommable. */
export const WORKERS_MODEL = '@cf/openai/gpt-oss-120b';
const num = (v, d) => (Number.isFinite(Number(v)) && String(v) !== '' ? Number(v) : d);

/** Fournisseurs actifs, dans l'ordre de la cascade. */
export function providers(env = process.env) {
  const all = [];
  if (env.GROQ_API_KEY) {
    all.push({ id: 'groq', name: 'Groq', model: env.REVUE_GROQ_MODEL || 'openai/gpt-oss-120b', key: env.GROQ_API_KEY,
      url: 'https://api.groq.com/openai/v1/chat/completions', gapMs: num(env.REVUE_GROQ_GAP_MS, 20000), reasoning: true,
      extra: { reasoning_effort: 'low' } });
  }
  if (env.GEMINI_API_KEY) {
    all.push({ id: 'google', name: 'Google AI Studio', model: env.REVUE_GOOGLE_MODEL || 'gemma-4-31b-it', key: env.GEMINI_API_KEY,
      url: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions', gapMs: num(env.REVUE_GOOGLE_GAP_MS, 4000) });
  }
  if (env.CLOUDFLARE_AI_TOKEN && env.CLOUDFLARE_ACCOUNT_ID) {
    const model = env.REVUE_WORKERS_MODEL || WORKERS_MODEL;
    const base = `https://api.cloudflare.com/client/v4/accounts/${env.CLOUDFLARE_ACCOUNT_ID}/ai`;
    all.push({ id: 'workers', name: 'Cloudflare Workers AI', model, key: env.CLOUDFLARE_AI_TOKEN, neurons: true, gapMs: 0,
      native: model === MODEL, url: model === MODEL ? `${base}/run/${model}` : `${base}/v1/chat/completions`,
      // GPT-OSS raisonne avant d'écrire : sans « low », le raisonnement mangeait tout le budget et la réponse revenait
      // vide (banc d'essai du 15 déc. 2026, un lot de 4 perdu).
      reasoning: /gpt-oss/.test(model), extra: /gpt-oss/.test(model) ? { reasoning_effort: 'low' } : undefined });
  }
  const only = String(env.REVUE_AI_PROVIDERS || '').split(',').map((x) => x.trim()).filter(Boolean);
  return only.length ? only.map((id) => all.find((p) => p.id === id)).filter(Boolean) : all;
}
export const aiEnabled = (env = process.env) => env.SOCIAL_AI !== 'off' && env.REVUE_AI !== 'off' && providers(env).length > 0;
const TOPIC_TO_THEME = Object.fromEntries(TOPICS.map(t => [t, THEMES.includes(t) ? t : 'Vie de campus']));
const sourceOf = x => String(x.body || x.excerpt || '').slice(0, 1000);

/** Jetons de sortie par article : assez pour deux ou trois phrases finies, plus le JSON. */
export function tokensForBatch(n) { return 300 * Math.max(1, n) + 50; }

function accept(x, resume, theme) {
  const cut = cutAtLastSentence(resume, 3);
  const why = cut ? itemReject(cut, x) : (resume ? 'phrase coupée' : 'aucun résumé');
  if (!why) return { resume: cut, theme, resumeBy: 'ia', why: '' };
  const chapo = chapoFallback(x);
  return { resume: chapo, theme, resumeBy: chapo ? 'chapo' : '', why };
}

/** Un appel, au format natif de Workers AI ou compatible OpenAI. Les modèles qui raisonnent reçoivent 1 024 jetons de plus. */
async function ask(p, prompt, maxTokens, fetchImpl) {
  const messages = [{ role: 'user', content: prompt }];
  const body = p.native
    ? { messages, max_tokens: maxTokens, temperature: 0.2 }
    : { model: p.model, messages, max_tokens: maxTokens + (p.reasoning ? 1024 : 0), temperature: 0.2, ...(p.extra || {}) };
  const r = await fetchImpl(p.url, {
    method: 'POST', headers: { Authorization: `Bearer ${p.key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body), signal: AbortSignal.timeout(60000) });
  if (!r.ok) throw new Error(`HTTP ${r.status ?? '?'}${r.status === 429 ? ' (quota)' : ''}${[402, 403].includes(r.status) ? ' (forfait)' : ''}`);
  const j = await r.json();
  const parsed = parseAi(j?.result?.response ?? j?.choices?.[0]?.message?.content);
  if (!parsed) throw new Error('réponse sans JSON');
  return parsed;
}

export function itemsPrompt(batch) {
  return 'Revue de presse des médias étudiants du Québec. Pour chaque article numéroté, écris en FRANÇAIS deux ou trois phrases ' +
    'complètes, chacune finie par un point, au ton d’un journal. Pars du chapô, pas du titre seul. ' +
    'Seulement des faits du chapô : pas de question, pas de « quel », pas de commentaire, pas de formule creuse ' +
    '(« cherche à comprendre », « mieux comprendre », « souhaite ainsi »). ' +
    'N’invente rien : aucun chiffre, nom propre, citation ni date qui ne figure pas dans le texte, ' +
    'aucun guillemet, jamais « demain », « hier », « aujourd’hui » ni « week-end ». ' +
    // Banc d'essai du 15 déc. 2026 : GPT-OSS écrivait « cent six », « soixante-dix » (refusés par le garde-fou des
    // chiffres), en *italique*, et parfois au-delà de la longueur permise.
    'Écris tout nombre en chiffres comme dans le texte (106, 70), jamais en lettres, sans aucune mise en forme (ni astérisque ni italique), ' +
    'au plus 450 caractères par article. ' +
    'Un article en anglais est résumé en français. Garde comme sujet la personne ou l’organisation nommée dans le titre, ' +
    'ne la remplace jamais par une autre personne du chapô, et n’affirme rien que le texte ne dit pas. ' +
    'Choisis aussi un thème parmi : ' + TOPICS.join(', ') + '.\n' +
    'Réponds seulement en JSON : {"items":[{"n":1,"resume":"…","theme":"…"}]}\n\n' +
    batch.map((x, i) => `${i + 1}. [${x.lang}] Titre : ${x.title}\nChapô : ${sourceOf(x)}`).join('\n\n');
}
export function chapeauPrompt(items, edition = 'soir') {
  const label = edition === 'matin' ? 'La revue du matin' : 'La revue du soir';
  return `Tu écris l’amorce de « ${label} », une publication originale du Radar (revue de presse des médias étudiants du Québec). ` +
    'Écris en FRANÇAIS exactement deux phrases naturelles (140 à 340 caractères au total), au ton d’un journal, qui mettent en avant ' +
    'deux ou trois articles marquants de la liste, de médias différents, en nommant leur média (par exemple : Le Collectif revient sur…, tandis que The Link raconte…). ' +
    'Écris chaque nom de média une seule fois et exactement comme dans la liste (The Campus reste The Campus, jamais « Le Campus »), et aucun mot anglais hors de ces noms. ' +
    'Reprends fidèlement les noms propres des titres, n’invente aucun fait, aucun chiffre, aucun nombre ni aucune date, n’utilise aucun guillemet, ' +
    'jamais « demain », « hier », « aujourd’hui », « ce soir » ni « week-end », aucune formule générique (« sujets variés », « mettent en lumière », ' +
    '« au cœur de ») et ne compte pas les articles. Ne commence pas par « Les médias étudiants ». ' +
    'Réponds seulement en JSON : {"chapeau":"…"}\n\n' + items.map(x => `- ${x.title} (média : ${x.source}) — ${sourceOf(x).slice(0, 280)}`).join('\n');
}
/**
 * { chapeau, items: { id: { resume, theme, resumeBy } }, model, neurons, log } ; jamais d'exception.
 * `items` = articles de revue-lib.selectArticles (champ `body` = chapô).
 */
export async function aiReview(items, { env = process.env, fetchImpl = fetch, batchSize = 4, maxCalls = 12, edition = 'soir', chapeau = true, photoWidth = localPhotoWidth, sleep = (ms) => new Promise((r) => setTimeout(r, ms)) } = {}) {
  const list = providers(env);
  const out = { chapeau: '', items: {}, model: WORKERS_MODEL, models: [], neurons: 0, log: [] };
  const fillChapo = (x, why) => {
    const got = accept(x, '', '');
    out.items[x.id] = { resume: got.resume, theme: out.items[x.id]?.theme || '', resumeBy: got.resumeBy, modelText: '', why: why || got.why };
    if (why) out.log.push(`repli (extrait) — ${why} : ${x.id}`);
  };
  if (!aiEnabled(env)) { out.log.push('IA désactivée (secrets absents ou interrupteur) : chapô fidèle.'); return out; }
  let calls = 0;
  const budget = Number(env.REVUE_NEURON_BUDGET) > 0 ? Number(env.REVUE_NEURON_BUDGET) : NEURON_BUDGET_PER_RUN;
  const state = new Map(list.map((p) => [p.id, { fails: 0, dead: false, last: 0 }]));
  const used = new Map();
  const live = (skip) => list.filter((p) => !state.get(p.id).dead && !skip?.has(p.id));
  /** Premier fournisseur vivant qui répond : { j, p } ; sinon une erreur qui dit pourquoi. */
  const call = async (prompt, maxTokens, skip) => {
    let last = 'aucun fournisseur disponible';
    for (const p of live(skip)) {
      if (calls >= maxCalls) { last = 'plafond d’appels'; break; }
      const s = state.get(p.id);
      if (p.neurons) {
        const cost = estimateNeurons(prompt.length, maxTokens + (p.reasoning ? 1024 : 0), p.model);
        if (out.neurons + cost > budget) { s.dead = true; last = 'plafond de neurones'; out.log.push(`${p.name} : plafond de neurones (${budget}).`); continue; }
        out.neurons += cost;
      }
      const wait = s.last + p.gapMs - Date.now();
      if (wait > 0) await sleep(wait);
      s.last = Date.now();
      calls++;
      try {
        const j = await ask(p, prompt, maxTokens, fetchImpl);
        return { j, p };
      } catch (e) {
        last = String(e?.message || e?.name || 'erreur').slice(0, 80);
        if (/429|402|403|quota|forfait/.test(last) || ++s.fails >= 2) s.dead = true;
        out.log.push(`${p.name} (${p.model}) en échec (${last})${s.dead && live().length ? ' : fournisseur suivant' : ''}.`);
      }
    }
    throw new Error(last);
  };
  /** Relecture LanguageTool d'un résumé accepté : accords corrigés ; mot hors du français → refus (fournisseur suivant). */
  const polish = async (x, got) => {
    if (got.resumeBy !== 'ia') return got;
    const fr = await frenchCheck(got.resume, { source: itemSource(x), lang: x.lang, env, fetchImpl });
    if (fr.error && !out.log.some((l) => l.startsWith('LanguageTool injoignable'))) out.log.push(`LanguageTool injoignable (${fr.error}) : pas de relecture.`);
    if (fr.unknown.length) return { ...accept(x, '', got.theme), why: `mot hors du français (${fr.unknown.slice(0, 3).join(', ')})` };
    if (!fr.fixes.length || itemReject(fr.text, x)) return got;
    out.log.push(`LanguageTool : ${fr.fixes.map((f) => `« ${f.from} » → « ${f.to} »`).join(', ')} (${x.id}).`);
    return { ...got, resume: fr.text };
  };
  /** Un lot : réponses lues article par article. Renvoie les articles refusés (à redemander ailleurs). */
  const runBatch = async (batch, skip) => {
    const { j, p } = await call(itemsPrompt(batch), tokensForBatch(batch.length), skip);
    const rows = Array.isArray(j?.items) ? j.items : [];
    const refused = [];
    for (const [k, x] of batch.entries()) {
      const a = rows.find(e => Number(e?.n) === k + 1) || rows[k];
      const raw = typeof a?.resume === 'string' ? a.resume.replace(/\*+/g, '').replace(/\s+/g, ' ').trim().replace(/^[«"“]\s*|\s*[»"”]$/g, '') : '';
      const resume = cutAtLastSentence(raw, 3) || raw;
      const theme = TOPIC_TO_THEME[a?.theme] || out.items[x.id]?.theme || '';
      const got = await polish(x, accept(x, resume, theme));
      const prev = out.items[x.id];
      if (!prev || prev.resumeBy !== 'ia') out.items[x.id] = { resume: got.resume, theme: got.theme, resumeBy: got.resumeBy, modelText: resume, why: got.why, model: got.resumeBy === 'ia' ? p.model : '' };
      if (got.resumeBy === 'ia') used.set(p.model, (used.get(p.model) || 0) + 1);
      else { refused.push(x); out.log.push(`repli (extrait) — ${got.why} : ${x.id}${prev ? ' (2e fournisseur)' : ''}`); }
    }
    return { refused, p };
  };
  const retry = new Map();
  for (let i = 0; i < items.length && calls < maxCalls - 1 && live().length; i += batchSize) {
    const batch = items.slice(i, i + batchSize);
    try {
      const { refused, p } = await runBatch(batch);
      if (refused.length) retry.set(p.id, [...(retry.get(p.id) || []), ...refused]);
    } catch (e) {
      const why = String(e?.message || 'erreur').slice(0, 80);
      out.log.push(`lot ${Math.floor(i / batchSize) + 1} en échec (${why}) : chapô fidèle.`);
      for (const x of batch) if (!out.items[x.id]) fillChapo(x, why);
    }
  }
  // Seconde chance : un résumé refusé (fait absent, phrase coupée, mot hors du français) au fournisseur suivant.
  for (const [pid, xs] of retry) {
    const skip = new Set([pid]);
    for (let i = 0; i < xs.length && calls < maxCalls - 1 && live(skip).length; i += batchSize) {
      try { await runBatch(xs.slice(i, i + batchSize), skip); } catch (e) { out.log.push(`seconde chance en échec (${String(e?.message || 'erreur').slice(0, 80)}).`); }
    }
  }
  for (const x of items) if (!out.items[x.id]) fillChapo(x, live().length ? '' : 'aucun fournisseur disponible');
  if (chapeau && items.length && calls < maxCalls && live().length) {
    try {
      // La une (même règle et mêmes thèmes que buildModel) en tête : l'amorce ouvre sur le même article que la page et les carrousels.
      const pool = highlights(uneFirst(items.map(x => ({ ...x, theme: out.items[x.id]?.theme || x.theme })), { photoWidth }), 12);
      const { j, p } = await call(chapeauPrompt(pool, edition), 220);
      let c = typeof j?.chapeau === 'string' ? j.chapeau.replace(/\s+/g, ' ').trim() : '';
      if (c) {
        const fr = await frenchCheck(c, { source: pool.map(itemSource).join(' '), env, fetchImpl });
        if (fr.unknown.length) c = '';
        else if (fr.fixes.length && !ledeReject(fr.text, pool)) c = fr.text;
      }
      const why = c ? ledeReject(c, pool) : 'aucune amorce';
      if (why) out.log.push(`amorce refusée (${why}) : amorce déterministe.`); else { out.chapeau = c; used.set(p.model, used.get(p.model) || 0); }
    } catch (e) { out.log.push(`chapeau en échec (${String(e?.message || 'erreur').slice(0, 80)}).`); }
  }
  // Modèle principal (le plus de résumés) en tête : il signe l'édition (generator « ia:… ») et l'ours imprimé.
  out.models = [...used.entries()].sort((a, b) => b[1] - a[1]).map(([m]) => m);
  if (out.models.length) out.model = out.models.join(' + ');
  const n = Object.values(out.items).filter(x => x.resumeBy === 'ia').length;
  out.log.push(`IA ${out.models.join(', ') || list.map((p) => p.model).join(', ')} : ${n}/${items.length} résumé(s) retenu(s), ${calls} appel(s), ~${Math.round(out.neurons)} neurones estimés (plafond ${budget})${out.chapeau ? ', amorce retenue' : ''}.`);
  return out;
}
