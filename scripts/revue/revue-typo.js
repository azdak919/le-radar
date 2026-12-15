/**
 * LE-RADAR.ca — Typographie française des revues (15 déc. 2026, relecture des PDF en correcteur).
 *
 * Espaces insécables : une espace ordinaire déjà présente devant « : ; ? ! » et « » », après « « », entre un nombre et
 * « % », « h » ou « $ », et dans « 10 h 30 », devient insécable. La ligne ne se coupe plus au mauvais endroit (« 60 » en
 * fin de ligne et « % » au début de la suivante, « : » en tête de ligne). On ne fait que convertir les espaces présentes,
 * sans en ajouter : un titre anglais (« like moss? What ») reste tel quel.
 *
 * Crédits : « Photo: Jane Doe » (usage anglais de certains médias) → « Photo : Jane Doe », comme les autres légendes.
 * Guillemets : dans un extrait entre « », les guillemets droits deviennent “ ” ; un extrait coupé qui en laisse un
 * ouvert est refermé (« “It's great… I think.” »).
 */
const NBSP = ' ';

function frSpaces(s) {
  return String(s ?? '')
    .replace(/ (?=[:;?!»])/g, NBSP)
    .replace(/« /g, `«${NBSP}`)
    .replace(/(\d) (?=%|h\b|\$)/g, `$1${NBSP}`)
    .replace(/\bh (?=\d)/g, `h${NBSP}`);
}

/** frSpaces sur le texte d'un fragment HTML seulement : ni les balises et leurs attributs, ni <script>, <style>. */
function frSpacesHtml(html) {
  let raw = false;
  return String(html ?? '').split(/(<[^>]*>)/).map((part) => {
    if (part.startsWith('<')) {
      if (/^<(script|style)\b/i.test(part)) raw = true;
      else if (/^<\/(script|style)\b/i.test(part)) raw = false;
      return part;
    }
    return raw ? part : frSpaces(part);
  }).join('');
}

function creditFr(credit) {
  return String(credit ?? '').trim().replace(/^(photos?|images?|illustrations?|crédits?(?: photo)?)\s*:\s*/i, (m, w) => `${w[0].toUpperCase()}${w.slice(1)} : `);
}

function quoteInner(text) {
  let s = String(text ?? '');
  const n = (s.match(/"/g) || []).length;
  // Nombre impair : si le premier guillemet ferme (collé au mot qui précède, suivi d'une espace ou de la fin), l'extrait
  // a perdu son ouvrant au début ; sinon c'est le fermant qui manque à la fin.
  if (n % 2) s = /^[^"]*\S"(?=\s|$)/.test(s) ? `"${s}` : `${s.replace(/\s+$/, '')}"`;
  let open = true;
  return s.replace(/"/g, () => { const q = open ? '“' : '”'; open = !open; return q; });
}

module.exports = { frSpaces, frSpacesHtml, creditFr, quoteInner };
