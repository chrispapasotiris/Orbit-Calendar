import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const A = readFileSync(new URL('../releases/1.6.1/app.js', import.meta.url), 'utf8');
const S = readFileSync(new URL('../scripts/stage-site.mjs', import.meta.url), 'utf8');
test('1.6.1 update hash path does not call the rate-limited GitHub API', () => {
  const fn = A.split('async function fetchAssetHash(')[1].split('\n}')[0];
  assert.doesNotMatch(fn, /api\.github\.com/);
  assert.match(fn, /fetchVerifiedSums\(repo, tag, httpText\)/);
  assert.match(fn, /sumsHash\(sums, asset\)/);
});
test('1.6.1 Pages stages the PQ public key and the wasm vendor', () => {
  assert.match(S, /'release-vk\.json'/);
  assert.match(S, /'vendor'/);
});
