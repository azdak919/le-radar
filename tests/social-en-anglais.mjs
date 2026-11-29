// « (En anglais) » sur les articles anglophones publiés sur X et Bluesky, avec ou sans accroche IA (Charles, 28 nov. 2026).
import assert from 'node:assert/strict';
import { buildXText, buildText, EN_MARK, articleIsEnglish, formatOk, siteLink } from '../scripts/social/lib.mjs';
import { buildBskyText } from '../scripts/social/bluesky.mjs';
const en = { title: 'The Right to Disturb', bare: 'The Right to Disturb', desc: 'Disrupting the status quo, a fundamental right?', link: 'https://www.mcgilldaily.com/2026/11/the-right-to-disturb/', source: 'The McGill Daily', author: 'Maria Test', institution: 'McGill University', lang: 'en' };
const fr = { title: 'Le Joker Pub : nouveau souffle rue Saint-Dominique', bare: 'Le Joker Pub : nouveau souffle rue Saint-Dominique', desc: 'Un nouveau bar de jeux ouvre ses portes à Jonquière.', link: 'https://lapige.ca/joker/', source: 'La Pige', author: 'Elsa Test', lang: 'fr' };
assert.equal(EN_MARK, '(En anglais)');
assert.equal(articleIsEnglish(en), true); assert.equal(articleIsEnglish(fr), false);
assert.equal(articleIsEnglish({ ...en, lang: undefined }), true, 'détection sans champ lang');
for (const ai of [false, true]) {
  const x = buildXText(en, [], { credit: 'Photo Test', photo: true, ai });
  assert.ok(x.split('\n').includes(EN_MARK), `X : « (En anglais) » (ai=${ai})`);
  assert.ok(x.indexOf(EN_MARK) < x.indexOf(siteLink(en)), 'juste avant le lien');
  assert.ok(formatOk(x, en, 'Photo Test'), 'format commun respecté');
  const b = buildBskyText(en, [], { credit: '', photo: false, ai });
  assert.ok(b.split('\n').includes(EN_MARK), `Bluesky : « (En anglais) » (ai=${ai})`);
}
assert.ok(!buildXText(fr, [], {}).includes(EN_MARK), 'jamais sur un article francophone');
assert.ok(!buildBskyText(fr, [], {}).includes(EN_MARK));
assert.ok(!buildText(en, [], 500, {}).includes(EN_MARK), 'autres réseaux : inchangés (option enMark absente)');
console.log('social-en-anglais ok');
