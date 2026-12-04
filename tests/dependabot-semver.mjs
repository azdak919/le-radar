import assert from 'node:assert/strict';
import { onlyMinorOrPatch } from '../.github/scripts/dependabot-semver.mjs';

assert.equal(onlyMinorOrPatch('Bump tar from 7.4.3 to 7.5.1'), true);
assert.equal(onlyMinorOrPatch('chore(deps-dev): bump @playwright/test from 1.55.0 to 1.56.1'), true);
assert.equal(onlyMinorOrPatch('Bump actions/checkout from 4 to 5'), false);
assert.equal(onlyMinorOrPatch('Bump cross-spawn from 6.0.5 to 7.0.6'), false);
assert.equal(onlyMinorOrPatch('Bump foo from 0.3.1 to 0.4.0'), false);
assert.equal(onlyMinorOrPatch('Bump foo from 0.3.1 to 0.3.2'), true);
assert.equal(onlyMinorOrPatch('Bump the npm_and_yarn group with 2 updates'), false);
assert.equal(onlyMinorOrPatch('Bump a from 1.0.0 to 1.1.0 and b from 2.0.0 to 3.0.0'), false);
console.log('OK dependabot-semver');
