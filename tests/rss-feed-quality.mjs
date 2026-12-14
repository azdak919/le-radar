// Qualité du flux RSS : validité XML, doublons d'items et de phrases, troncatures, typographie.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const g = require('../scripts/generate-feed.js');

// Unités
assert.equal(g.stripInvalidXml('énormi\u0002té'), 'énormité');
assert.equal(g.fixPunctuation('cliquer ici . Puis ( RCLALQ ) , oui', 'fr'), 'cliquer ici. Puis (RCLALQ), oui');
assert.equal(g.fixPunctuation('Vraiment ?', 'fr'), 'Vraiment\u202F?');
assert.equal(g.fixPunctuation('Really ?', 'en'), 'Really ?');
assert.equal(g.cleanBrief('Une phrase complète. Puis une autre coupée au mil', 900), 'Une phrase complète.');
assert.ok(!/\s\S{1,2}…$/.test(g.cleanBrief('mot '.repeat(300), 100)));
assert.equal(g.dedupeSentences('Titre. Une phrase répétée ici. Une phrase répétée ici.', 'Titre'), 'Une phrase répétée ici.');

// Flux publié
const xml = readFileSync(new URL('../feed.xml', import.meta.url), 'utf8');
assert.ok(!/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(xml), 'caractère interdit en XML');
for (const tag of ['<language>fr-CA</language>', 'rel="self"', '<ttl>', '<image>']) assert.ok(xml.includes(tag), `canal : ${tag}`);
const items = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].map((m) => m[1]);
assert.ok(items.length > 0 && items.length <= 50, 'nombre d’items');
const pick = (s, t) => (s.match(new RegExp(`<${t}[^>]*>(?:<!\\[CDATA\\[)?([\\s\\S]*?)(?:\\]\\]>)?</${t}>`)) || [])[1] || '';
const seen = { guid: new Set(), link: new Set(), title: new Set() };
for (const it of items) {
  const guid = pick(it, 'guid'); const link = pick(it, 'link'); const title = pick(it, 'title');
  for (const [k, v] of [['guid', guid], ['link', link], ['title', `${pick(it, 'source')}|${title.toLowerCase()}`]]) {
    assert.ok(!seen[k].has(v), `doublon ${k} : ${v}`); seen[k].add(v);
  }
  assert.match(pick(it, 'pubDate'), /^[A-Z][a-z]{2}, \d{2} [A-Z][a-z]{2} \d{4} \d{2}:\d{2}:\d{2} \+0000$/);
  assert.ok(!/&amp;(amp|lt|gt|quot|#\d+);/.test(it), `entité doublée : ${title}`);
  const body = pick(it, 'description').replace(/^<img [^>]*\/>\n\n/, '').split('\n\n').slice(1).join(' ').trim();
  if (body) {
    assert.match(body, /[.!?…»"”)]$/u, `brève tronquée : ${title} → ${body.slice(-30)}`);
    assert.ok(!/\s[.,](?!\d)/.test(body), `espace avant ponctuation : ${title}`);
    const sents = body.split(/(?<=[.!?…])\s+/u).filter((x) => x.length > 20);
    assert.equal(new Set(sents).size, sents.length, `phrase répétée : ${title}`);
  }
  for (const u of it.matchAll(/(?:src|url|href)="([^"]+)"/g)) assert.match(u[1], /^https?:\/\//, `URL relative : ${u[1]}`);
}
console.log(`rss-feed-quality: ${items.length} items OK`);

assert.ok(g.isLogoImageUrl('https://www.delitfrancais.com/wp-content/uploads/2020/09/logo_c.jpg'));
assert.ok(g.isLogoImageUrl('https://polyscope.qc.ca/banner.png'));
assert.ok(!g.isLogoImageUrl('https://live.staticflickr.com/65535/48774243902_25f3d81518_b.jpg'));
{
  const d = g.dedupeFeedImages([{ source: 'A', image: 'https://x/a.jpg' }, { source: 'A', image: 'https://x/a.jpg' }, { source: 'B', image: 'https://x/a.jpg' }]);
  assert.deepEqual(d.map((i) => Boolean(i._feedNoImage)), [false, true, false]);
}
// Images : jamais un logo / visuel par défaut, jamais la même image sur
// plusieurs articles d'une même source, et la même image dans description,
// content:encoded et media:thumbnail (les lecteurs ne doivent pas aller
// chercher l'og:image de la page, souvent le logo du journal).
{
  const LOGO_RE = /(?:logo|site-?icon|favicon|cropped-|placeholder|(?:^|[\/_-])default[._-]|\/banner\.png)/i;
  const perSource = new Map();
  for (const it of items) {
    const thumb = (it.match(/<media:thumbnail url="([^"]+)"/) || [])[1];
    const src = pick(it, 'source');
    if (!thumb) continue;
    assert.ok(!LOGO_RE.test(thumb), `image logo/défaut : ${pick(it, 'title')} → ${thumb}`);
    assert.ok(pick(it, 'description').startsWith(`<img src="${thumb}"`), `image absente de la description : ${pick(it, 'title')}`);
    const k = `${src}|${thumb}`;
    assert.ok(!perSource.has(k), `même image sur deux articles de ${src} : ${thumb}`);
    perSource.set(k, true);
  }
}

// Format des titres : « Média – Auteur : Titre »
assert.equal(g.itemDisplayTitle({ source: 'Le Délit', author: 'Héloïse Durning', title: 'Le 17 octobre' }), 'Le Délit – Héloïse Durning\u00A0: Le 17 octobre');
assert.equal(g.itemDisplayTitle({ source: 'Le Délit', author: 'Le Délit', title: 'Le Délit : Édito' }), 'Le Délit\u00A0: Édito');
assert.equal(g.itemDisplayTitle({ source: 'The Link', title: 'News', lang: 'en' }), 'The Link: News');
for (const it of items) {
  const title = pick(it, 'title').replace(/&amp;/g, '&');
  const src = pick(it, 'source').replace(/&amp;/g, '&');
  if (!src) continue;
  assert.ok(title.startsWith(src), `titre sans média en tête : ${title}`);
  // « The Campus’ top five… » : le titre commence par le possessif du média, ce n'est
  // pas un doublon « Média : Média : Titre » (10 déc. 2026).
  const esc = src.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  assert.ok(!new RegExp(`:\\s${esc}(?![’'\\w])`, 'u').test(title.slice(src.length).toLowerCase()), `média en double : ${title}`);
  assert.ok(!/ – (\u00A0)?:|– –|:\s*$/.test(title), `séparateur vide : ${title}`);
  assert.match(title, /^[^:]+?( – [^:]+)?(\u00A0: |: )\S/u, `format : ${title}`);
}

// Le lecteur affiche déjà date, média et auteur : la description est la brève seule,
// sans ligne de date, et l'image n'est pas exposée en pièce jointe (media:content).
for (const it of items) {
  const desc = pick(it, 'description').replace(/^<img [^>]*\/>\n\n/, '');
  assert.ok(!/^\s*(\d{1,2} \S+\.?|[A-Z][a-z]{2} \d{1,2}) · /.test(desc), `ligne de date dans la description : ${desc.slice(0, 60)}`);
  assert.ok(!it.includes('<media:content'), 'media:content présent (affiché en pièce jointe)');
}

// Crédits photo : jamais une signature générique ni le nom du média.
{
  const { photoCreditLine } = require('../scripts/generate-feed.js');
  assert.equal(photoCreditLine({ lang: 'en', source: 'The Concordian', sourceImageCredit: 'Photo: The editorial team' }), '');
  assert.equal(photoCreditLine({ lang: 'fr', source: 'Quartier Libre', imageCredit: 'Photo : La rédaction' }), '');
  assert.equal(photoCreditLine({ lang: 'fr', source: 'Quartier Libre', imageCredit: 'Photo : Quartier Libre' }), '');
  assert.equal(photoCreditLine({ lang: 'en', source: 'X', sourceImageCredit: 'Photo: Staff', imageCredit: 'Photo: Jason Paris / CC BY 2.0' }), 'Photo: Jason Paris / CC BY 2.0');
  for (const it of items) {
    for (const m of it.matchAll(/<figcaption[^>]*>([^<]*)<\/figcaption>|(Photo\s*:\s*[^<&]*)/g)) {
      const cap = (m[1] || m[2] || '').replace(/^(photo|crédit|credit)s?\s*:?\s*/i, '').trim().toLowerCase();
      assert.ok(!/^(la rédaction|l'équipe|the editorial (team|board|staff)|staff|editors?|newsroom)$/.test(cap), `crédit photo générique : ${cap}`);
    }
  }
}

// dc:creator : jamais une signature générique (le média la remplace).
for (const it of items) {
  const c = (it.match(/<dc:creator>([^<]*)<\/dc:creator>/) || [])[1] || '';
  assert.ok(!/^(la rédaction|l'équipe|the editorial (team|board|staff)|staff|editors?|newsroom)$/i.test(c.trim()), `dc:creator générique : ${c}`);
}
