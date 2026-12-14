// Couleur d’un point radar : celle de l’institution gagnante (tuile), lisible sur le fond.
const DEFAULT_INK = '#0A0A0B';
const DEFAULT_PAPER = '#faf8f4';

function srgb(c) {
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

export function relativeLuminance(hex) {
  const h = String(hex || '').replace('#', '');
  const n = h.length === 3 ? h.split('').map(ch => ch + ch).join('') : h;
  const [r, g, b] = [0, 2, 4].map(i => srgb(parseInt(n.slice(i, i + 2), 16) / 255));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(a, b) {
  const [x, y] = [relativeLuminance(a), relativeLuminance(b)].sort((p, q) => p - q);
  return (y + 0.05) / (x + 0.05);
}

export function mixHex(a, b, t) {
  const pa = [1, 3, 5].map(i => parseInt(a.slice(i, i + 2), 16));
  const pb = [1, 3, 5].map(i => parseInt(b.slice(i, i + 2), 16));
  const m = pa.map((v, i) => Math.round(v + (pb[i] - v) * t));
  return '#' + m.map(v => v.toString(16).padStart(2, '0')).join('').toUpperCase();
}

/**
 * Peinture d’un point radar à partir de la couleur de tuile (déjà documentée).
 * Si le contraste sur le fond encre est trop faible, on éclaircit légèrement
 * vers le papier et on pose un anneau clair.
 * @param {string} tileHex  couleur de tuile (ex. couleurs-sources.json / brand-colors)
 * @param {{ ink?: string, paper?: string, minContrast?: number }} [opts]
 */
export function winnerBlipPaint(tileHex, { ink = DEFAULT_INK, paper = DEFAULT_PAPER, minContrast = 3 } = {}) {
  const official = String(tileHex || '').toUpperCase();
  let fill = official;
  let t = 0;
  while (contrastRatio(fill, ink) < minContrast && t < 0.7) {
    t += 0.05;
    fill = mixHex(official, paper.toUpperCase(), t);
  }
  return {
    fill,
    official,
    ring: paper,
    lightened: fill !== official,
    contrast: Number(contrastRatio(fill, ink).toFixed(2)),
  };
}
