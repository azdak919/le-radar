// Barrière des résumés : trop court, trop proche du titre, repli sur le chapô, plafond de neurones.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as L from '../scripts/revue/revue-lib.mjs';
import { aiReview } from '../scripts/revue/revue-ai.mjs';
import { chapoExtract, cutAtLastSentence, estimateNeurons, extraFacts, sentenceCount, sourceHasName, sourceHasNumber, titleSimilarity, TITLE_SIMILARITY_MAX, NEURON_BUDGET_PER_RUN, NEURONS_IN_PER_M, NEURONS_OUT_PER_M } from '../scripts/revue/revue-quality.mjs';
import { itemsPrompt, tokensForBatch, providers } from '../scripts/revue/revue-ai.mjs';
import { frenchCheck } from '../scripts/revue/revue-langue.mjs';

assert.equal(titleSimilarity('même texte', 'même texte'), 1);
assert.ok(titleSimilarity('bonjour', 'xylophone') < 0.2);

// Articles sources figés (tests/fixtures/revue-quality-news.json, 29 nov. 2026) : ne dépend plus du news.json du moment.
const news = JSON.parse(fs.readFileSync(new URL('./fixtures/revue-quality-news.json', import.meta.url), 'utf8'));
const byId = new Map(news.items.map(it => [it.id, it]));
const soir = JSON.parse(fs.readFileSync('data/revue/reviews/2026-11-19-soir.json', 'utf8'));
const sourceOf = (published) => byId.get(published.id) || news.items.find(it => it.link && published.link && it.link.split('?')[0] === published.link.split('?')[0]) || { title: published.title, excerpt: published.excerpt, leadExcerpt: published.excerpt, lang: published.lang, source: published.source };

for (const published of soir.items.filter(x => x.resume)) {
  const why = L.itemReject(published.resume, { ...published, body: published.excerpt });
  assert.ok(why, `l’ancien résumé doit être refusé : ${published.title} → ${why}`);
  assert.match(why, /trop court|trop proche|longueur|sans point final|question|remplissage|aucun fait/);
}

for (const published of soir.items) {
  const it = sourceOf(published);
  const body = String(it.leadExcerpt || it.excerpt || '');
  const chapo = chapoExtract(body, it.title);
  assert.ok(chapo, `chapô pour ${it.title}`);
  assert.ok(body.replace(/\s+/g, ' ').includes(chapo), 'le chapô est un extrait fidèle');
  const item = { title: it.title, lang: it.lang || 'fr', source: it.source, excerpt: it.excerpt || '', body, authors: [] };
  if (item.lang === 'en') assert.equal(L.chapoFallback(item), '', 'pas de traduction inventée sans modèle');
  else assert.ok(sentenceCount(chapo) >= 1, it.title);
}
assert.ok(soir.items.some(x => x.resume), 'la revue du 19 au soir a publié des résumés d’une phrase');

assert.equal(cutAtLastSentence('Phrase une. Phrase deux. Le thème est « coupé'), 'Phrase une. Phrase deux.');
assert.equal(cutAtLastSentence('rien sans point'), '');
assert.match(L.itemReject('Deux phrases sans point final ici', { title: 'Titre', lang: 'fr', excerpt: 'Deux phrases sans point final ici. Suite.', body: 'Deux phrases sans point final ici. Suite.' }), /sans point final/);
assert.match(L.itemReject('Les victimes sont reconnues. Quel est le facteur qui décide ?', { title: 'The conditions of compassion', lang: 'en', excerpt: 'sympathy', body: 'sympathy' }), /question/);
const asfa = { title: 'ASFA asks students what issues matter most to them', lang: 'en', source: 'The Concordian', excerpt: 'The Arts and Science Federation of Associations (ASFA) received 106 responses to its survey, as of Nov. 3.', body: 'The Arts and Science Federation of Associations (ASFA) received 106 responses to its survey, as of Nov. 3, questioning students on the issues they are facing at Concordia.' };
assert.ok(extraFacts(asfa.body, asfa.title).includes('106'));
assert.match(L.itemReject('L’ASFA cherche à comprendre leurs préoccupations. Elle souhaite mieux comprendre les besoins de ses membres.', asfa), /remplissage|aucun fait/);
assert.equal(L.itemReject('L’ASFA a reçu 106 réponses à son sondage en date du 3 novembre. Les étudiants y parlent de leur vie à Concordia.', asfa), null);
// Méta-discours et banalités (revue du soir du 30 nov. 2026) : le chapô de la source passe devant.
{
  const r = JSON.parse(fs.readFileSync(new URL('../data/revue/reviews/2026-11-30-soir.json', import.meta.url), 'utf8'));
  const byTitle = (t) => r.items.find((x) => x.title.startsWith(t));
  for (const t of ['Sélection de cadeaux', 'S’unir pour contrer']) {
    const x = byTitle(t);
    assert.ok(x, `article du 30 nov. : ${t}`);
    assert.match(String(L.itemReject(x.resume, x)), /méta-discours|banalité/, `résumé creux refusé : ${t}`);
  }
  assert.equal(L.itemReject(byTitle('Plasmattaque').resume, byTitle('Plasmattaque')), null, 'un bon résumé reste accepté');
}

// 11 = 11e, Fine Arts = Beaux-Arts, Tehran = Téhéran. Un chiffre inventé reste rejeté.
// On n’exige pas que tous les chiffres du chapô soient recopiés.
assert.equal(sourceHasNumber('La 11e édition rassemble 375 municipalités.', '11'), true);
assert.equal(sourceHasNumber('La 11e édition rassemble 375 municipalités.', '2'), false);
assert.equal(sourceHasName('Students in the faculty of Fine Arts elected Alyson Bouffard.', 'Beaux-Arts'), true);
assert.equal(sourceHasName('Persepolis explores Marjane’s childhood in Tehran.', 'Téhéran'), true);
assert.equal(sourceHasName('Persepolis explores Marjane’s childhood in Tehran.', 'Gagnon'), false);
const sag = {
  title: '« Un grand Québec commence petit » : Saguenay lève le drapeau pour les tout-petits',
  lang: 'fr', source: 'La Pige',
  excerpt: 'La 11e édition a lieu le 22 novembre.',
  body: 'La 11e édition du rassemblement a lieu le 22 novembre à l’hôtel de ville. 375 municipalités sont invitées. L’événement veut rappeler l’importance d’investir tôt auprès des enfants de 0 à 5 ans.',
};
assert.equal(L.itemReject('La 11e édition se tient le 22 novembre à l’hôtel de ville de Saguenay. Elle rappelle qu’il faut investir tôt auprès des enfants de 0 à 5 ans.', sag), null);
const csu = {
  title: 'Concordia Student Union byelection results are in', lang: 'en', source: 'The Concordian',
  excerpt: 'Fine Arts elected Alyson Bouffard.',
  body: 'Students in the faculty of Fine Arts elected Alyson Bouffard as one of their three representatives. Ana Rostam was chosen as the sixth Giny Cody council representative.',
};
const csuFr = 'Les étudiants de la faculté des Beaux-Arts ont élu Alyson Bouffard parmi leurs représentants. Ana Rostam siège au conseil Giny Cody.';
assert.equal(L.itemReject(csuFr, csu), null, 'Beaux-Arts est la traduction de Fine Arts');
assert.equal(L.chapoFallback(csu), '');
const tehran = {
  title: 'Why young people should watch more films like Persepolis', lang: 'en', source: 'The Concordian',
  excerpt: 'childhood in Tehran',
  body: 'Persepolis explores Marjane’s childhood in Tehran, which is marked by the 1979 Islamic Revolution and the Iran-Iraq War.',
};
assert.equal(L.itemReject('Le film Persepolis raconte l’enfance de Marjane à Téhéran pendant la révolution de 1979. Il évoque aussi la guerre entre l’Iran et l’Irak.', tehran), null);
const compassion = {
  title: 'The conditions of compassion', lang: 'en', source: 'The Concordian',
  excerpt: 'sympathy',
  body: 'The article asks what decides who receives sympathy when civilian populations are discussed in class.',
};
assert.match(L.itemReject('Le texte évoque 2 populations civiles concernées par le conflit. Une seconde phrase décrit le cadre du cours sans autre invention.', compassion), /chiffre absent \(2\)/);
assert.equal(sourceHasNumber('two civilian populations', '2'), true);
assert.doesNotMatch(itemsPrompt([sag]), /Reprends au moins un chiffre|au moins un chiffre, une date/, 'le prompt n’ordonne pas d’insérer un chiffre');
assert.match(itemsPrompt([sag]), /Écris tout nombre en chiffres .*jamais en lettres, sans aucune mise en forme.*au plus 450 caractères/, 'banc d’essai : chiffres, pas de markdown, longueur');

const kept = await aiReview([{ ...csu, id: 'csu' }], {
  env: { CLOUDFLARE_AI_TOKEN: 't', CLOUDFLARE_ACCOUNT_ID: 'c' },
  fetchImpl: async () => ({ ok: true, json: async () => ({ result: { response: JSON.stringify({ items: [{ n: 1, resume: csuFr, theme: 'Vie de campus' }] }) } }) }),
  batchSize: 1, maxCalls: 2, chapeau: false,
});
assert.equal(kept.items.csu.resumeBy, 'ia', 'un français valide n’est pas remplacé par un chapô vide');
assert.match(kept.items.csu.resume, /Beaux-Arts/);

const nearTitle = '« Un grand Québec commence petit » : Saguenay lève le drapeau pour les tout-petits';
const near = 'Saguenay lève le drapeau pour les tout-petits. Un grand Québec commence petit, dit la ville.';
assert.ok(titleSimilarity(near, nearTitle) >= TITLE_SIMILARITY_MAX);
assert.match(L.itemReject(near, { title: nearTitle, lang: 'fr', excerpt: near, body: near }), /proche/);

// Deux éditions, 20 articles, lots de 4 : l’estimation reste sous les 10 000 neurones/jour.
const samplePrompt = 4200;
const sampleOut = tokensForBatch(4);
const perCall = estimateNeurons(samplePrompt, sampleOut);
const perEdition = perCall * 6;
assert.ok(perEdition < NEURON_BUDGET_PER_RUN, `un passage tient dans ${NEURON_BUDGET_PER_RUN} (${perEdition.toFixed(0)})`);
assert.ok(perEdition * 2 < 10000, 'deux éditions restent dans le forfait gratuit');
assert.equal(NEURONS_IN_PER_M, 26668);
assert.equal(NEURONS_OUT_PER_M, 204805);

const one = { id: 'a', title: 'Le conseil vote', lang: 'fr', source: 'Le Collectif', excerpt: 'Le conseil municipal a voté le budget. Les étudiants réclament des logements.', body: 'Le conseil municipal a voté le budget. Les étudiants réclament des logements.' };
let hits = 0;
const quota = async () => { hits++; return { ok: false, status: 429, json: async () => ({}) }; };
const down = await aiReview([one, { ...one, id: 'b' }], { env: { CLOUDFLARE_AI_TOKEN: 't', CLOUDFLARE_ACCOUNT_ID: 'c' }, fetchImpl: quota, batchSize: 1, maxCalls: 6 });
assert.equal(hits, 1, 'un 429 arrête les appels suivants');
assert.equal(down.items.a.resumeBy, 'chapo');
assert.match(down.items.a.resume, /conseil municipal/);
assert.ok(down.log.some(l => /429|quota/.test(l)));

// ── Cascade d'IA gratuites (15 déc. 2026) : Groq, puis Google AI Studio, puis Workers AI, puis le chapô ──
const ALL = { GROQ_API_KEY: 'g-secret', GEMINI_API_KEY: 'k-secret', CLOUDFLARE_AI_TOKEN: 't-secret', CLOUDFLARE_ACCOUNT_ID: 'c' };
assert.deepEqual(providers(ALL).map((p) => p.id), ['groq', 'google', 'workers'], 'ordre : la meilleure d’abord');
assert.deepEqual(providers({ ...ALL, REVUE_AI_PROVIDERS: 'workers,groq' }).map((p) => p.id), ['workers', 'groq'], 'restreindre et réordonner');
assert.deepEqual(providers({ CLOUDFLARE_AI_TOKEN: 't', CLOUDFLARE_ACCOUNT_ID: 'c' }).map((p) => p.model), ['@cf/openai/gpt-oss-120b'], 'sans nouveau secret : GPT-OSS sur Workers');
assert.equal(providers({ CLOUDFLARE_AI_TOKEN: 't', CLOUDFLARE_ACCOUNT_ID: 'c' })[0].extra?.reasoning_effort, 'low', 'GPT-OSS par défaut : raisonnement léger');
assert.match(providers({ CLOUDFLARE_AI_TOKEN: 't', CLOUDFLARE_ACCOUNT_ID: 'c', REVUE_WORKERS_MODEL: '@cf/meta/llama-3.3-70b-instruct-fp8-fast' })[0].url, /\/ai\/run\/@cf\/meta\/llama/, 'Llama reste nommable, route native');
assert.deepEqual(providers({ ...ALL, REVUE_WORKERS_MODEL: '@cf/openai/gpt-oss-120b' }).at(-1).extra, { reasoning_effort: 'low' }, 'GPT-OSS sur Workers : raisonnement léger');
assert.equal(providers({ ...ALL, REVUE_WORKERS_MODEL: '@cf/openai/gpt-oss-120b' }).at(-1).url, 'https://api.cloudflare.com/client/v4/accounts/c/ai/v1/chat/completions', 'autre modèle Workers : route compatible OpenAI');
assert.ok(estimateNeurons(4200, 1250, '@cf/openai/gpt-oss-120b') < estimateNeurons(4200, 1250) / 2, 'GPT-OSS sur Workers : moins de la moitié des neurones');
{
  const oa = (obj) => ({ ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify(obj) } }] }) });
  const hits = { groq: 0, google: 0, workers: 0, lt: 0 };
  const who = (url) => (/groq/.test(url) ? 'groq' : /generativelanguage/.test(url) ? 'google' : /cloudflare/.test(url) ? 'workers' : 'lt');
  const opts = { batchSize: 1, maxCalls: 8, chapeau: false, sleep: async () => {} };
  // 1. Groq au quota : Google prend le relais, Groq n'est plus rappelé, Workers jamais.
  let r = await aiReview([{ ...csu, id: 'x1' }, { ...csu, id: 'x2' }], { ...opts, env: ALL, fetchImpl: async (url, o) => {
    hits[who(url)]++;
    if (who(url) === 'groq') return { ok: false, status: 429, json: async () => ({}) };
    assert.equal(JSON.parse(o.body).model, 'gemma-4-31b-it');
    return oa({ items: [{ n: 1, resume: csuFr, theme: 'Vie de campus' }] });
  } });
  assert.deepEqual([hits.groq, hits.google, hits.workers], [1, 2, 0], 'un 429 passe la main pour tout le passage');
  assert.equal(r.items.x1.resumeBy, 'ia'); assert.equal(r.items.x2.model, 'gemma-4-31b-it');
  assert.equal(r.model, 'gemma-4-31b-it', 'le modèle qui a écrit signe l’édition');
  assert.ok(r.log.some((l) => /Groq .*quota.*fournisseur suivant/.test(l)));
  assert.ok(!/secret/.test(JSON.stringify(r)), 'aucun secret dans le résultat ni le journal');
  // 2. Seconde chance : un chiffre inventé chez Groq → l'article est redemandé à Google.
  for (const k of Object.keys(hits)) hits[k] = 0;
  r = await aiReview([{ ...csu, id: 'y' }], { ...opts, env: ALL, fetchImpl: async (url) => {
    hits[who(url)]++;
    return oa({ items: [{ n: 1, resume: who(url) === 'groq' ? `${csuFr} Il y avait 450 votants.` : csuFr, theme: 'Vie de campus' }] });
  } });
  assert.deepEqual([hits.groq, hits.google], [1, 1]);
  assert.equal(r.items.y.resumeBy, 'ia'); assert.equal(r.items.y.model, 'gemma-4-31b-it');
  assert.ok(r.log.some((l) => /repli \(extrait\) — chiffre absent \(450\)/.test(l)));
  // 3. LanguageTool : un mot hors du français chez Groq → Google ; une faute d'accord à correction unique → corrigée.
  for (const k of Object.keys(hits)) hits[k] = 0;
  r = await aiReview([{ ...csu, id: 'z' }], { ...opts, env: { ...ALL, LANGUAGETOOL_URL: 'http://lt:8010/' }, fetchImpl: async (url, o) => {
    hits[who(url)]++;
    if (who(url) === 'lt') {
      assert.equal(url, 'http://lt:8010/v2/check');
      const text = new URLSearchParams(o.body).get('text');
      const w = hits.lt === 1 ? 'représentants' : 'siège';
      const m = hits.lt === 1
        ? { offset: text.indexOf(w), length: w.length, rule: { id: 'MORFOLOGIK_RULE_FR', issueType: 'misspelling' }, replacements: [{ value: 'représentant' }, { value: 'représentantes' }] }
        : { offset: text.indexOf(w), length: w.length, rule: { id: 'ACCORD', issueType: 'grammar' }, replacements: [{ value: 'sièg' }] };
      return { ok: true, json: async () => ({ matches: [m] }) };
    }
    return oa({ items: [{ n: 1, resume: csuFr, theme: 'Vie de campus' }] });
  } });
  assert.deepEqual([hits.groq, hits.google, hits.lt], [1, 1, 2]);
  assert.equal(r.items.z.model, 'gemma-4-31b-it', 'mot hors du français : redemandé ailleurs');
  assert.match(r.items.z.resume, /Ana Rostam sièg au conseil/, 'accord corrigé (correction unique)');
  assert.ok(r.log.some((l) => /mot hors du français \(représentants\)/.test(l)));
  assert.ok(r.log.some((l) => /LanguageTool : « siège » → « sièg »/.test(l)));
}
// Relecture seule : mots d'une source française admis, noms propres jamais touchés, serveur absent → rien.
{
  const lt = (matches) => async () => ({ ok: true, json: async () => ({ matches }) });
  const t = 'Les championnats nationals de la formation trifluvienne avec Pfefferle.';
  const at = (w, type, reps = []) => ({ offset: t.indexOf(w), length: w.length, rule: { id: 'R', issueType: type }, replacements: reps.map((value) => ({ value })) });
  const ms = [at('nationals', 'misspelling', ['nationaux', 'national']), at('trifluvienne', 'misspelling'), at('Pfefferle', 'misspelling')];
  let c = await frenchCheck(t, { source: 'La formation trifluvienne', lang: 'fr', env: { LANGUAGETOOL_URL: 'http://lt' }, fetchImpl: lt(ms) });
  assert.deepEqual(c.unknown, ['nationals'], 'trifluvienne vient de la source, Pfefferle est un nom');
  c = await frenchCheck(t, { source: 'the team qualified for nationals with the trifluvienne', lang: 'en', env: { LANGUAGETOOL_URL: 'http://lt' }, fetchImpl: lt(ms) });
  assert.deepEqual(c.unknown, ['nationals', 'trifluvienne'], 'source anglaise : un mot courant repris n’a pas été traduit');
  c = await frenchCheck(t, { env: {}, fetchImpl: lt(ms) });
  assert.equal(c.checked, false); assert.equal(c.text, t);
  c = await frenchCheck(t, { env: { LANGUAGETOOL_URL: 'http://lt' }, fetchImpl: async () => { throw new Error('refus'); } });
  assert.equal(c.checked, false); assert.match(c.error, /refus/);
}

console.log('revue-quality : OK');
