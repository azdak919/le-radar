// Pied de page des visuels sociaux (stories, une, carrousel) : même bloc, pas un nouveau.
// Contenu repris de affiches/social-une.js (layoutCredit + nom complet + source + crédit photo).
// Typographie reprise de affiches/social-une.css (.ms-foot / .foot / .ms-fmark / .full / .ind).

export const RADAR_WORDMARK = 'LE\u2011RADAR.ca';
export const RADAR_FULL_NAME = 'Le Réseau Académique de Découverte et d’Agrégation de Ressources';
export const LAYOUT_CREDIT_LEAD = 'Projet indépendant, sans affiliation. ';
export const RESULTS_SOURCE = 'Résultats : U SPORTS et RSEQ.';
export const RADIO_SCHEDULE_SOURCE = 'Horaires : grilles officielles des stations.';

const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function copyleftHtml() {
  return '<span class="cl" aria-label="copyleft">©</span>';
}

/** Même phrase que layoutCredit() dans affiches/social-une.js. */
export function layoutCreditHtml(lead = LAYOUT_CREDIT_LEAD) {
  return `<p class="ind">${lead}Mise en page ${copyleftHtml()}\u00A0Azdak CC BY 4.0.</p>`;
}

/**
 * Bloc de pied partagé.
 * @param {object} [opts]
 * @param {string} [opts.iconSrc='ICON_SRC']
 * @param {string} [opts.dataSource]
 * @param {string} [opts.photoCredit]  📸 seulement s’il y a un vrai crédit
 * @param {string} [opts.glide]
 * @param {'paper'|'ink'} [opts.tone='paper']  fond clair ou fond encre
 * @param {boolean} [opts.clear]  pas de bande de fond (couverture déjà encre)
 */
export function socialFootHtml({
  iconSrc = 'ICON_SRC',
  dataSource = RESULTS_SOURCE,
  photoCredit = '',
  glide = '',
  tone = 'paper',
  clear = false,
} = {}) {
  const photo = photoCredit ? `<p class="ind">📸 ${esc(photoCredit)}</p>` : '';
  const glideP = glide ? `<p class="glide">${esc(glide)}</p>` : '';
  const src = dataSource ? `<p class="ind">${esc(dataSource)}</p>` : '';
  const cls = `ms-foot ms-foot-${tone}${clear ? ' ms-foot-clear' : ''}`;
  return `<footer class="${cls}">
    ${glideP}
    <p class="ms-fmark"><img src="${iconSrc}" alt="" /><span class="wm">${RADAR_WORDMARK}</span></p>
    <p class="full">${RADAR_FULL_NAME}</p>
    ${src}
    ${photo}
    ${layoutCreditHtml()}
  </footer>`;
}

/**
 * Règles du bloc existant, calées au format 3:4 (voir .foot de la une).
 * align: 'center' par défaut (stories / une). Le carrousel passe 'start'
 * pour aligner les crédits à gauche, avec la même marge que le contenu (inset).
 */
export function socialFootCss({ align = 'center', inset = 56 } = {}) {
  const start = align === 'start';
  const items = start ? 'flex-start' : 'center';
  const text = start ? 'left' : 'center';
  const mark = start ? 'flex-start' : 'center';
  return `
.ms-foot { position: absolute; left: 0; right: 0; bottom: 0; z-index: 5;
  display: flex; flex-direction: column; align-items: ${items}; justify-content: flex-end;
  text-align: ${text}; gap: 4px; padding: 10px ${inset}px 16px; }
.ms-foot .ms-fmark { display: flex; align-items: center; justify-content: ${mark}; gap: 10px; margin: 0; }
.ms-foot .ms-fmark img { width: 28px; height: 28px; }
.ms-foot .ms-fmark .wm { font-family: 'Source Serif 4', Georgia, serif; font-weight: 700; font-size: 24px; letter-spacing: -0.02em; }
.ms-foot .full { font-family: 'Source Serif 4', Georgia, serif; font-weight: 600; font-size: 18px; line-height: 1.25; margin: 0; max-width: 920px; }
.ms-foot .ind { font-family: Inter, system-ui, sans-serif; font-weight: 400; font-size: 14px; line-height: 1.3; margin: 0; opacity: 0.9; }
.ms-foot .glide { font-family: Inter, system-ui, sans-serif; font-weight: 700; font-size: 24px; line-height: 1; margin: 0 0 6px; color: #FFAC33; }
.ms-foot-paper { color: #0A0A0B; background: transparent; }
.ms-foot-paper .wm { color: #0A0A0B; }
.ms-foot-paper .ind { color: #555; opacity: 0.95; }
.ms-foot-ink { color: #faf8f4; background: #0A0A0B; }
.ms-foot-ink .wm { color: #faf8f4; }
.ms-foot-ink .ind { color: #c8c3ba; }
.ms-foot-ink .ms-fmark img { background: #1c1c1e; border-radius: 6px; }
.ms-foot-clear { background: transparent; }
`.trim();
}
