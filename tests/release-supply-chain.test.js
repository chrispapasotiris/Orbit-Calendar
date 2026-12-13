import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { releaseAssetDigest } from '../releases/1.5.1/release-assets.js';

const read = p => readFile(p, 'utf8');
const good = 'a'.repeat(64);
const rel = { tag_name: 'native-1.5.1', assets: [{ name: 'Orbit-Calendar-1.5.1-android.apk', state: 'uploaded', digest: 'sha256:' + good.toUpperCase() }] };

test('release digest: valid metadata is accepted and normalized', () => {
  assert.equal(releaseAssetDigest(rel, 'native-1.5.1', 'Orbit-Calendar-1.5.1-android.apk'), good);
});
test('release digest: missing/invalid digest fails closed', () => {
  for (const digest of [undefined, '', 'sha256:abc', 'sha512:' + good, 'sha256:' + 'g'.repeat(64)]) {
    assert.throws(() => releaseAssetDigest({ ...rel, assets: [{ ...rel.assets[0], digest }] }, 'native-1.5.1', rel.assets[0].name), /bypass|έγκυρο SHA-256/);
  }
});
test('release digest: wrong tag, asset name or state fails closed', () => {
  assert.throws(() => releaseAssetDigest(rel, 'native-9.9.9', rel.assets[0].name), /δεν αφορά/);
  assert.throws(() => releaseAssetDigest(rel, 'native-1.5.1', 'other.apk'), /δεν υπάρχει/);
  assert.throws(() => releaseAssetDigest({ ...rel, assets: [{ ...rel.assets[0], state: 'open' }] }, 'native-1.5.1', rel.assets[0].name), /δεν υπάρχει/);
});
test('stable and dev updaters share the same fail-closed digest logic', async () => {
  const app = await read('releases/1.5.1/app.js');
  const dev = await read('releases/1.5.1/dev-repo.js');
  assert.match(app, /import \{ releaseAssetDigest \} from '\.\/release-assets\.js'/);
  assert.match(dev, /import \{ releaseAssetDigest \} from '\.\/release-assets\.js'/);
  assert.match(dev, /return releaseAssetDigest\(release, `dev-\$\{version\}`, name\)/);
});
test('npm locks exist and CI uses npm ci', async () => {
  for (const p of ['native/desktop/package-lock.json', 'native/android/package-lock.json']) {
    const lock = JSON.parse(await read(p));
    assert.ok(lock.lockfileVersion >= 3);
    assert.ok(Object.keys(lock.packages).length > 1, p + ' must resolve dependencies');
  }
  for (const wf of ['native.yml', 'dev.yml']) {
    const y = await read('.github/workflows/' + wf);
    assert.match(y, /run: npm ci --no-audit --no-fund/);
    assert.doesNotMatch(y, /run: npm install --no-audit --no-fund/);
  }
});
test('CI scans full history with checksum-verified gitleaks', async () => {
  const sh = await read('scripts/gitleaks-ci.sh');
  assert.match(sh, /set -euo pipefail/);
  assert.match(sh, /551f6fc83ea457d62a0d98237cbad105af8d557003051f41f3e7ca7b3f2470eb/);
  assert.match(sh, /sha256sum -c -/);
  assert.match(sh, /gitleaks" git \. --no-banner --redact --exit-code 1/);
  for (const wf of ['native.yml', 'dev.yml', 'deploy.yml']) {
    const y = await read('.github/workflows/' + wf);
    assert.match(y, /fetch-depth: 0/);
    assert.match(y, /bash scripts\/gitleaks-ci\.sh/);
  }
});
test('SBOM scripts produce CycloneDX and release merges/hashes them', async () => {
  const npm = await read('scripts/npm-sbom.mjs');
  const gradle = await read('scripts/gradle-sbom.mjs');
  const merge = await read('scripts/merge-sbom.mjs');
  assert.match(npm, /bomFormat: 'CycloneDX'/);
  assert.match(npm, /lockfileVersion < 2/);
  assert.match(gradle, /Δεν βρέθηκαν resolved Maven components/);
  assert.match(merge, /Δεν βρέθηκαν επιμέρους SBOM/);
  assert.match(merge, /qrcode-generator/);
  assert.match(merge, /jsqr/);
  const mk = await read('scripts/make-checksums.mjs');
  assert.match(mk, /-sbom\\\.cdx\\\.json/);
  const prune = await read('scripts/prune-artifacts.mjs');
  assert.match(prune, /FINAL_SBOM/);
  assert.match(prune, /Orbit-\(Calendar\|Dev\)/);
  for (const wf of ['native.yml', 'dev.yml']) {
    const y = await read('.github/workflows/' + wf);
    assert.match(y, /npm-sbom\.mjs/);
    assert.match(y, /gradle-sbom\.mjs/);
    assert.match(y, /merge-sbom\.mjs artifacts/);
    assert.ok(y.indexOf('merge-sbom.mjs') < y.indexOf('prune-artifacts.mjs'));
    assert.ok(y.indexOf('prune-artifacts.mjs') < y.indexOf('make-checksums.mjs artifacts'));
  }
});
test('stable releases get build-provenance attestation; dev stays private', async () => {
  const native = await read('.github/workflows/native.yml');
  const dev = await read('.github/workflows/dev.yml');
  assert.match(native, /id-token: write/);
  assert.match(native, /attestations: write/);
  assert.match(native, /actions\/attest-build-provenance@4d101475d8b20a2381f78447822ac1eab6504dd8/);
  assert.match(native, /subject-path:/);
  assert.doesNotMatch(dev, /attest-build-provenance/);
});
test('GitHub Actions are pinned to commit SHAs', async () => {
  for (const wf of ['native.yml', 'dev.yml', 'deploy.yml']) {
    const y = await read('.github/workflows/' + wf);
    const uses = [...y.matchAll(/uses:\s+([^\s#]+)/g)].map(m => m[1]);
    assert.ok(uses.length > 0);
    for (const u of uses) assert.match(u, /@[0-9a-f]{40}$/, wf + ' unpinned action: ' + u);
  }
});

test('Pages deploy waits for artifact visibility before deploy-pages (transient API lag)', async () => {
  const y = await read('.github/workflows/deploy.yml');
  assert.match(y, /actions: read/);
  const wait = y.indexOf('Wait until the Pages artifact is visible');
  const deploy = y.indexOf('uses: actions/deploy-pages@');
  assert.ok(wait > 0 && wait < deploy, 'wait step must precede deploy-pages');
  assert.match(y, /grep -Fxq "\$ARTIFACT_NAME"/);
  assert.match(y, /github-pages-\$\{\{ github\.run_attempt \}\}/);
});

test('existing releases can be cleaned of partial SBOMs without downloading installers', async () => {
  const s = await read('scripts/clean-release-assets.mjs');
  assert.match(s, /repos\/\$\{repo\}\/releases\/assets\/\$\{a\.id\}/);
  assert.match(s, /a\.digest\.slice\(7\)/);
  assert.match(s, /uploads\.github\.com/);
  assert.match(s, /git', \['credential', 'fill'\]/);
  assert.doesNotMatch(s, /execFileSync\('gh'/);
  assert.doesNotMatch(s, /console\.log\([^)]*token/i);
});
