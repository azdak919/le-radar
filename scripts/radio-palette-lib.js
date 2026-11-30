/* Accents d’affiliation institutionnelle, sans remplacer le logo de la station.
 * Le primaire vient de brand-colors.json, sauf surbrillance de station documentée
 * (CHOQ). Sources : docs/radio-palettes.md. */
'use strict';
const brands = require('../brand-colors.json').institutions;
/* [institution, clé brand-colors, variant, companion, primaire station optionnel] */
const palettes = {
  cfak: ['usherbrooke', 'Université de Sherbrooke', '#018849', null],
  // Primaire propre à CHOQ, distinct du bleu UQAM #0A55A0 : variable CSS
  // `:root { --blue:#128bbc }` sur https://www.choq.ca/ (consulté le 30 nov. 2026),
  // aussi couleur par défaut des catégories et contour SVG #128BBC dans
  // /_nuxt/aa86a8c.js. Logo et favicons du site sont monochromes noir/blanc ;
  // pas de meta theme-color (manifest #ffffff, msapplication-TileColor #000000).
  choq: ['uqam', 'UQAM', null, null, '#128BBC'],
  chyz: ['ulaval', 'Université Laval', null, '#FFC103'],
  cism: ['umontreal', 'Université de Montréal', '#0B113A', '#0B113A'],
  cjlo: ['concordia', 'Concordia University', null, '#CBB576'],
  ckut: ['mcgill', 'McGill University', '#9E0918', null],
};
function radioPalette(id) {
  const entry = palettes[id];
  if (!entry) return null;
  const [institution, brandKey, variant, companion, stationPrimary] = entry;
  const primary = stationPrimary || brands[brandKey].color;
  return { institution, primary, variant: variant || primary, companion: companion || primary };
}
function radioPaletteAttrs(id) {
  const p = radioPalette(id);
  return p ? ` data-radio-institution="${p.institution}" style="--station-brand:${p.primary};--station-variant:${p.variant};--station-companion:${p.companion}"` : '';
}
module.exports = { radioPalette, radioPaletteAttrs };
