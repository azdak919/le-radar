#!/usr/bin/env node
/**
 * Lit le titre d'une PR Dependabot sur stdin. Code 0 si toutes les montées
 * sont mineures ou correctives (« from 1.2.3 to 1.4.0 »), 1 sinon : majeure,
 * passage d'une 0.x à une autre 0.y, ou aucune version lisible.
 */
import { readFileSync } from 'node:fs';

export function onlyMinorOrPatch(title) {
  const pairs = [...String(title).matchAll(/from v?(\d+)(?:\.(\d+))?\S* to v?(\d+)(?:\.(\d+))?/gi)];
  if (!pairs.length) return false;
  return pairs.every(([, fa, fb = '0', ta, tb = '0']) => {
    if (fa !== ta) return false;
    if (fa === '0' && fb !== tb) return false; // en 0.x, la mineure casse
    return true;
  });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  process.exit(onlyMinorOrPatch(readFileSync(0, 'utf8')) ? 0 : 1);
}
