// Relecture du français des résumés d'IA par LanguageTool (logiciel libre, LGPL 2.1), auto-hébergé : service Docker du
// workflow (erikvl87/languagetool), adresse dans LANGUAGETOOL_URL. Aucun texte ne quitte le runner. Sans adresse, ou
// serveur injoignable : rien n'est relu ni bloqué (15 déc. 2026).
//
// Deux usages seulement, prudents :
// - faute de grammaire (accord, conjugaison) en minuscules, avec une seule correction proposée → corrigée ;
// - mot inconnu du dictionnaire, en minuscules, qui n'est pas repris d'une source française (« trifluvienne » l'est) →
//   « mot hors du français » : le résumé est redemandé au fournisseur suivant. Exemple : « championnats nationals »,
//   anglicisme d'une traduction ; d'une source anglaise, un mot repris tel quel est justement le défaut.
// Style, typographie, majuscules et noms propres ne sont jamais touchés.

const words = (s) => String(s || '').toLowerCase().match(/[\p{L}'’-]+/gu) || [];

/** { text, fixes: [{ from, to, rule }], unknown: [mot], checked } ; jamais d'exception. */
export async function frenchCheck(text, { source = '', lang = 'fr', env = process.env, fetchImpl = fetch } = {}) {
  const url = String(env.LANGUAGETOOL_URL || '').replace(/\/+$/, '');
  const s = String(text || '');
  if (!url || !s) return { text: s, fixes: [], unknown: [], checked: false };
  let matches;
  try {
    const r = await fetchImpl(`${url}/v2/check`, {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ text: s, language: 'fr' }).toString(), signal: AbortSignal.timeout(20000),
    });
    if (!r.ok) throw new Error(`HTTP ${r.status ?? '?'}`);
    matches = (await r.json())?.matches || [];
  } catch (e) {
    return { text: s, fixes: [], unknown: [], checked: false, error: String(e?.message || e).slice(0, 80) };
  }
  // Source française : ses mots sont admis (vocabulaire du Québec, noms communs rares). Source anglaise : seulement ses
  // noms propres (avec majuscule), un mot courant repris tel quel n'a pas été traduit.
  const admitted = new Set(lang === 'en' ? words((String(source).match(/\p{Lu}[\p{L}'’-]+/gu) || []).join(' ')) : words(source));
  const fixes = [], unknown = [];
  for (const m of matches) {
    const bad = s.slice(m.offset, m.offset + m.length);
    const type = m.rule?.issueType;
    const reps = (m.replacements || []).map((x) => x?.value).filter(Boolean);
    if (type === 'grammar' && reps.length === 1 && /^[\p{Ll}\s'’-]+$/u.test(bad)) {
      fixes.push({ offset: m.offset, length: m.length, from: bad, to: reps[0], rule: m.rule?.id || '' });
    } else if (type === 'misspelling' && bad.length >= 4 && /^\p{Ll}[\p{Ll}'’-]*$/u.test(bad) && !admitted.has(bad.toLowerCase())) {
      unknown.push(bad);
    }
  }
  let out = s;
  for (const f of [...fixes].sort((a, b) => b.offset - a.offset)) out = out.slice(0, f.offset) + f.to + out.slice(f.offset + f.length);
  return { text: out, fixes: fixes.map(({ from, to, rule }) => ({ from, to, rule })), unknown, checked: true };
}
