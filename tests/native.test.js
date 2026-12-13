import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

// Τα tests πρέπει να τρέχουν και σε αποσυμπιεσμένο zip (χωρίς .git).
// Στο CI όμως το git είναι υποχρεωτικό — εκεί δεν παρακάμπτεται τίποτα.
async function trackedFiles(t) {
  const { execFileSync } = await import('node:child_process');
  try {
    return execFileSync('git', ['ls-files'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).split('\n');
  } catch {
    if (process.env.CI || process.env.GITHUB_ACTIONS) throw new Error('git ls-files απέτυχε μέσα στο CI — το checkout λείπει.');
    t?.skip?.('δεν είναι git repo (τρέχεις σε αποσυμπιεσμένο zip) — τρέξε τα tests μέσα στο ~/calendar');
    return null;
  }
}


const read = p => readFile(new URL('../' + p, import.meta.url), 'utf8');
const versions = JSON.parse(await read('versions.json'));

test('desktop package has metadata required by electron-builder/deb', async () => {
  const pkg = JSON.parse(await read('native/desktop/package.json'));
  assert.equal(pkg.version, versions.latest);
  assert.match(pkg.homepage, /^https:\/\/github\.com\//);
  assert.match(pkg.repository?.url || '', /github\.com/);
  assert.match(pkg.author?.email || '', /@/);
});

test('electron-builder disables inferred publishing and sets Linux maintainer', async () => {
  const yml = await read('native/desktop/electron-builder.yml');
  assert.match(yml, /publish:\s*null/);
  assert.match(yml, /maintainer:\s*"Orbit Calendar <[^>]+@[^>]+>"/);
  assert.match(yml, /target:\s*AppImage/);
  assert.match(yml, /target:\s*deb/);
});

test('native workflow gates builds on tests and audit', async () => {
  const yml = await read('.github/workflows/native.yml');
  assert.match(yml, /needs:\s*verify/);
  assert.match(yml, /run: npm test/);
  assert.match(yml, /node scripts\/audit\.mjs/);
});

test('Android workflow avoids obsolete SDK tools package and installs Capacitor 6 SDK pieces', async () => {
  const yml = await read('.github/workflows/native.yml');
  // Η αρχική απαγόρευση του setup-android ήταν επειδή οι ΠΑΛΙΕΣ εκδόσεις του
  // ζητούσαν το obsolete 'tools' package που η Google δεν σερβίρει πια. Το v4 δεν
  // το ζητά και το αγνοεί με προειδοποίηση, οπότε επιτρέπεται — αλλά το 'tools'
  // παραμένει απαγορευμένο και τα hardcoded runner paths επίσης.
  assert.match(yml, /android-actions\/setup-android@be39fa834029ff78f1a44aa3bb0819b8fc2bd8fd/);
  assert.doesNotMatch(yml, /sdkmanager[^\n]*\stools(?:\s|$)/);
  assert.doesNotMatch(yml, /packages:[^\n]*\stools(?:\s|'|$)/);
  assert.match(yml, /accept-android-sdk-licenses: true/);
  assert.match(yml, /platforms;android-34/);
  assert.match(yml, /build-tools;34\.0\.0/);
  // Τα μονοπάτια του runner image αλλάζουν μεταξύ εκδόσεων του ubuntu-latest.
  assert.doesNotMatch(yml, /usr\/local\/lib\/android\/sdk/);
});

test('Android workflow builds debug APK and uploads it with a versioned name', async () => {
  const yml = await read('.github/workflows/native.yml');
  assert.match(yml, /npx cap add android/);
  assert.match(yml, /npx cap sync android/);
  assert.match(yml, /assembleDebug/);
  assert.match(yml, /app-debug\.apk/);
  assert.match(yml, /Orbit-Calendar-\$\{VERSION\}-android\.apk/);
  assert.match(yml, /path: native\/android\/Orbit-Calendar-\*-android\.apk/);
});

test('Android manifest patch keeps QR camera and consent-gated updates possible', async () => {
  const js = await read('native/android/patch-manifest.mjs');
  assert.match(js, /android\.permission\.INTERNET/);
  assert.match(js, /android\.permission\.CAMERA/);
  assert.match(js, /android\.hardware\.camera/);
  assert.match(js, /android:required="false"/);
});

test('native wrapper versions match the latest web release', async () => {
  const desktop = JSON.parse(await read('native/desktop/package.json'));
  const android = JSON.parse(await read('native/android/package.json'));
  assert.equal(desktop.version, versions.latest);
  assert.equal(android.version, versions.latest);
});

test('native sync copies the release selector, service worker and integrity manifest', async () => {
  const js = await read('native/sync-web.mjs');
  for (const f of ['index.html', 'boot.js', 'sw.js', 'versions.json', 'releases', 'icons']) {
    assert.ok(js.includes(`'${f}'`), `sync-web.mjs should include ${f}`);
  }
});

test('Android build applies Orbit branding instead of the Capacitor default', async () => {
  const yml = await read('.github/workflows/native.yml');
  assert.match(yml, /node brand-android\.mjs/);
  const js = await read('native/android/brand-android.mjs');
  assert.match(js, /ic_launcher\.png|densities/);
  assert.match(js, /mipmap-anydpi/);
  assert.match(js, /versionName/);
  assert.match(js, /versionCode/);
});

test('generated Android launcher icons exist for every density', async () => {
  const { readdir } = await import('node:fs/promises');
  const base = new URL('../native/android/resources/', import.meta.url);
  const dirs = (await readdir(base)).filter(d => d.startsWith('mipmap-')).sort();
  assert.deepEqual(dirs, ['mipmap-hdpi', 'mipmap-mdpi', 'mipmap-xhdpi', 'mipmap-xxhdpi', 'mipmap-xxxhdpi']);
  for (const d of dirs) {
    const files = await readdir(new URL(d + '/', base));
    assert.ok(files.includes('ic_launcher.png'), d);
    assert.ok(files.includes('ic_launcher_round.png'), d);
  }
});

test('REGRESSION: Android raw sound names are prefixed and never Java keywords', async () => {
  const brand = await read('native/android/brand-android.mjs');
  assert.match(brand, /orbit_sound_\$\{f\}/);
  assert.match(brand, /Unsafe Android resource name/);
  const { SOUND_IDS } = await import('../releases/' + versions.latest + '/core.js');
  const javaKeywords = new Set(['abstract','assert','boolean','break','byte','case','catch','char','class','const','continue','default','do','double','else','enum','extends','final','finally','float','for','goto','if','implements','import','instanceof','int','interface','long','native','new','package','private','protected','public','return','short','static','strictfp','super','switch','synchronized','this','throw','throws','transient','try','void','volatile','while','true','false','null']);
  for (const id of SOUND_IDS) {
    const name = `orbit_sound_${id}`;
    assert.match(name, /^[a-z][a-z0-9_]*$/);
    assert.ok(!javaKeywords.has(name), name);
    assert.ok(!javaKeywords.has(id) || name !== id, `${id} must not be used raw`);
  }
  const app = await read('releases/' + versions.latest + '/app.js');
  assert.match(app, /orbit_sound_\$\{builtIn\}\.wav/);
  assert.doesNotMatch(app, /const file = SOUND_IDS\.includes\(sound\) \? `\$\{sound\}\.wav`/);
});

test('Android reminder engine does not require the missing Web Notification API', async () => {
  const app = await read('releases/' + versions.latest + '/app.js');
  assert.match(app, /const nativeNotif = window\.Capacitor\?\.Plugins\?\.LocalNotifications/);
  assert.match(app, /if \(!nativeNotif && \(typeof Notification === 'undefined' \|\| Notification\.permission !== 'granted'\)\) return/);
});

test('desktop wrapper is offline-first and downloads installers through a scoped IPC bridge', async () => {
  const main = await read('native/desktop/main.cjs');
  const preload = await read('native/desktop/preload.cjs');
  const yml = await read('native/desktop/electron-builder.yml');
  assert.match(main, /win\.loadFile\(localIndex\)/);
  assert.doesNotMatch(main, /win\.loadURL\(remoteUrl\)/);
  assert.match(main, /isReleaseAssetUrl/);
  assert.match(main, /safeFilename/);
  assert.match(main, /orbit:download-installer/);
  assert.match(preload, /contextBridge\.exposeInMainWorld\('orbitDesktop'/);
  assert.match(preload, /contextIsolation|ipcRenderer/);
  assert.match(yml, /- preload\.cjs/);
  const app = await read('releases/' + versions.latest + '/app.js');
  assert.match(app, /window\.orbitDesktop\?\.downloadInstaller/);
});

test('a signing key can be created without Java, outside the repo, and never overwritten', async () => {
  const s = await read('scripts/make-signing-key.mjs');
  assert.match(s, /openssl/);
  assert.doesNotMatch(s, /execFileSync\('keytool'/);
  assert.match(s, /homedir\(\), 'orbit-keys'/);
  assert.match(s, /'rsa:4096'/);
  assert.match(s, /'-storetype'|pkcs12/);
  assert.match(s, /'-name', 'orbit'/);
  // refuses to clobber an existing key
  assert.match(s, /await access\(p12\)/);
  assert.match(s, /process\.exit\(1\)/);
  // validates the result and cleans up the plaintext key
  assert.match(s, /'-info'/);
  assert.match(s, /rm\(keyPem, \{ force: true \}\)/);
  assert.match(s, /chmod\(p12, 0o600\)/);
  assert.match(await read('package.json'), /"make-key"/);
  const doc = await read('NATIVE.md');
  assert.match(doc, /make-signing-key\.mjs/);
  assert.match(doc, /openjdk-17-jre-headless/);
});

test('the Gradle summariser extracts a real compile error from a huge log', async () => {
  const { execFileSync } = await import('node:child_process');
  const { mkdtemp, writeFile, rm } = await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const dir = await mkdtemp(join(tmpdir(), 'orbit-gradle-'));
  const log = join(dir, 'gradle.log');
  const noise = Array.from({ length: 9000 }, (_, i) => `Download https://dl.google.com/dep-${i}.jar`).join('\n');
  await writeFile(log, [
    noise,
    '> Task :app:compileDebugJavaWithJavac FAILED',
    '/w/OrbitUpdaterPlugin.java:499: error: cannot find symbol',
    '        getContext().registerReceiver(receiver, filter, Context.RECEIVER_EXPORTED);',
    '                                                            ^',
    '  symbol:   variable RECEIVER_EXPORTED',
    '  location: class Context',
    'FAILURE: Build failed with an exception.',
    '* What went wrong:',
    "Execution failed for task ':app:compileDebugJavaWithJavac'.",
    '* Try:',
    '> Run with --info option.',
  ].join('\n'));
  try {
    const out = execFileSync(process.execPath, ['scripts/gradle-error-summary.mjs', log], { encoding: 'utf8' });
    assert.match(out, /cannot find symbol/);
    assert.match(out, /symbol:\s+variable RECEIVER_EXPORTED/);
    assert.match(out, /Execution failed for task/);
    assert.doesNotMatch(out, /dep-5000\.jar/);   // the noise is gone
    assert.ok(out.split('\n').length < 120, 'summary must stay short');
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('CI prints only the real Gradle error instead of 9000 lines', async () => {
  const s = await read('scripts/gradle-error-summary.mjs');
  assert.match(s, /\^FAILURE:/);
  assert.match(s, /What went wrong|FAILURE/);
  assert.match(s, /Keystore was tampered with/);
  assert.match(s, /Manifest merger failed/);
  for (const [f, ch] of [['native.yml', 'stable'], ['dev.yml', 'dev']]) {
    const y = await read('.github/workflows/' + f);
    assert.match(y, /tee \.\.\/gradle\.log/);
    assert.match(y, /PIPESTATUS\[0\]/);
    assert.match(y, /gradle-error-summary\.mjs \.\.\/gradle\.log/);
    assert.match(y, /if: always\(\)/);
    assert.match(y, new RegExp('name: gradle-log-' + ch));
  }
});

test('Android builds use the Maven Central mirror and cache to avoid HTTP 429', async () => {
  const init = await read('native/android/ci-mirror.init.gradle');
  assert.match(init, /maven-central\.storage-download\.googleapis\.com\/maven2/);
  assert.match(init, /beforeSettings/);
  assert.match(init, /pluginManagement\.repositories/);
  assert.match(init, /buildscript\.repositories/);
  assert.match(init, /project\.repositories/);
  for (const f of ['native.yml', 'dev.yml']) {
    const y = await read('.github/workflows/' + f);
    assert.match(y, /--init-script \.\.\/ci-mirror\.init\.gradle/);
    assert.match(y, /actions\/cache@55cc8345863c7cc4c66a329aec7e433d2d1c52a9/);
    assert.match(y, /~\/\.gradle\/caches\/modules-2/);
    assert.match(y, /restore-keys: gradle-/);
  }
});

test('the summariser recognises a Maven Central 429 and says the code is not at fault', async () => {
  const { execFileSync } = await import('node:child_process');
  const { mkdtemp, writeFile, rm } = await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const dir = await mkdtemp(join(tmpdir(), 'orbit-429-'));
  const log = join(dir, 'gradle.log');
  await writeFile(log, "FAILURE: Build failed\n> Could not GET 'https://repo.maven.apache.org/x.pom'. Received status code 429 from server: Too Many Requests\n");
  try {
    const out = execFileSync(process.execPath, ['scripts/gradle-error-summary.mjs', log], { encoding: 'utf8' });
    assert.match(out, /429/);
    assert.match(out, /Δεν φταίει ο κώδικας/);
    assert.match(out, /ci-mirror\.init\.gradle/);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('the release job checks out the repo before running make-checksums', async () => {
  for (const f of ['native.yml', 'dev.yml']) {
    const y = await read('.github/workflows/' + f);
    const release = y.slice(y.indexOf('\n  release:'));
    assert.match(release, /uses: actions\/checkout@[0-9a-f]{40}/, f + ': release job needs checkout');
    assert.match(release, /make-checksums\.mjs artifacts/);
    // checkout must come BEFORE the script RUNS (ignore mentions in comments)
    const runAt = release.indexOf('run: node scripts/make-checksums.mjs');
    assert.ok(runAt > 0, f + ': checksum step must run the script');
    assert.ok(release.indexOf('actions/checkout@') < runAt,
      f + ': checkout must precede the checksum step');
  }
});

test('only installers reach a Release — logs and keys are pruned', async () => {
  const { execFileSync } = await import('node:child_process');
  const { mkdtemp, writeFile, readdir, rm, mkdir } = await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const root = await mkdtemp(join(tmpdir(), 'orbit-prune-'));
  const dir = join(root, 'artifacts');
  await mkdir(dir);
  const keep = ['Orbit-Calendar-1.2.6-android.apk', 'Orbit-Calendar-1.2.6-linux-amd64.deb',
    'Orbit-Calendar-1.2.6-win-x64.exe', 'Orbit-Calendar-1.2.6-linux-x86_64.AppImage',
    'Orbit-Calendar-1.2.6-sbom.cdx.json'];
  const drop = ['gradle.log', 'orbit-release.b64', 'secret.p12', 'notes.md',
    'orbit-android-npm-sbom.cdx.json', 'orbit-android-gradle-sbom.cdx.json', 'orbit-desktop-sbom.cdx.json'];
  for (const n of [...keep, ...drop]) await writeFile(join(dir, n), 'x');
  try {
    const out = execFileSync(process.execPath, ['scripts/prune-artifacts.mjs', dir], { encoding: 'utf8' });
    const left = (await readdir(dir)).sort();
    assert.deepEqual(left, keep.slice().sort());
    assert.match(out, /gradle\.log/);
    assert.match(out, /secret\.p12/);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('CI downloads only installer artifacts, never the gradle log', async () => {
  for (const [f, pat] of [['native.yml', 'orbit-*'], ['dev.yml', 'orbit-dev-*']]) {
    const y = await read('.github/workflows/' + f);
    const rel = y.slice(y.indexOf('\n  release:'));
    assert.match(rel, new RegExp('pattern: ' + pat.replace('*', '\\*')));
    assert.match(rel, /prune-artifacts\.mjs artifacts/);
    assert.ok(rel.indexOf('merge-sbom.mjs') < rel.indexOf('prune-artifacts.mjs'),
      f + ': merge must run before prune so partial SBOMs exist as inputs');
    assert.ok(rel.indexOf('prune-artifacts.mjs') < rel.indexOf('make-checksums.mjs artifacts'),
      f + ': prune must run before hashing');
  }
});

test('cleanup only removes untracked archives, never keys or project files', async () => {
  const s = await read('private/scripts/cleanup.mjs').catch(() => null);
  if (s === null) return; // owner-only, absent in public CI
  assert.match(s, /git', \['ls-files'\]/);
  assert.match(s, /PROTECTED = .*p12/);
  assert.match(s, /PROTECTED_DIRS/);
  assert.match(s, /tracked\.has\(e\.name\)/);
  assert.match(s, /--delete/);
  // dry-run by default
  assert.match(s, /Δεν έσβησα τίποτα/);
  const pkg = JSON.parse(await read('package.json'));
  assert.equal(pkg.scripts.cleanup, 'node private/scripts/cleanup.mjs');
  const doc = await read('private/HOUSEKEEPING.md');
  assert.match(doc, /orbit-keys/);
  assert.match(doc, /ΕΚΤΟΣ/);
  assert.match(doc, /releases\//);
});

test('rename helper rewrites docs but never touches immutable releases', async () => {
  const s = await read('private/scripts/rename-repo.mjs').catch(() => null);
  if (s === null) return; // owner-only, absent in public CI
  assert.match(s, /!f\.startsWith\('releases\/'\)/);
  assert.match(s, /owner\/Orbit-Calendar/);
  assert.match(s, /git', \['ls-files'\]/);
  assert.match(s, /github\.io/);
  assert.match(s, /reinstall|επανεγκατάσταση/);
  const doc = await read('private/RENAME.md');
  assert.match(doc, /Pages/);
  assert.match(doc, /404/);
  assert.match(doc, /git remote set-url origin/);
  assert.match(doc, /δεν επιτρέπει κενά/);
});

test('owner-only material is separated from the public repo', async t => {
  const tracked = await trackedFiles(t);
  if (tracked) assert.ok(!tracked.some(f => f.startsWith('private/')), 'private/ must never be committed');
  assert.match(await read('.gitignore'), /^private\/$/m);
  // CI scripts must not depend on owner-only tools
  for (const f of ['native.yml', 'dev.yml', 'deploy.yml']) {
    const y = await read('.github/workflows/' + f);
    assert.doesNotMatch(y, /private\/scripts/, f + ' must not need owner-only tools');
  }
  const pkg = JSON.parse(await read('package.json'));
  assert.match(pkg.scripts.cleanup, /^node private\/scripts\//);
  const stage = await read('scripts/stage-site.mjs');
  assert.doesNotMatch(stage, /private/);
});

test('Android update checks bypass the WebView via native HTTP', async () => {
  const app = await read(`releases/${versions.latest}/app.js`);
  assert.match(app, /async function httpText\(url\)/);
  assert.match(app, /plugin\?\.fetchText/);
  assert.match(app, /plugin\.fetchText\(\{ url \}\)/);
  // every update-related read must go through httpText, not raw fetch
  const lm = app.split('async function loadManifest(')[1].split('\n}')[0];
  assert.match(lm, /httpText\(manifestUrl\(b\)\)/);
  assert.doesNotMatch(lm, /await fetch\(/);
  const disc = app.split('async function discoverUpdateSource(')[1].split('\n}')[0];
  assert.match(disc, /httpText\(/);
  const hash = app.split('async function fetchAssetHash(')[1].split('\n}')[0];
  assert.doesNotMatch(hash, /api\.github\.com/); // 1.6.1: hash path is API-free (rate-limit/VPN 403)
  assert.match(hash, /fetchVerifiedSums\(repo, tag, httpText\)/);

  const java = await read('native/android/plugin/OrbitUpdaterPlugin.java');
  assert.match(java, /public void fetchText\(final PluginCall call\)/);
  assert.match(java, /isAllowedTextUrl/);
  assert.match(java, /setInstanceFollowRedirects\(false\)/);
  assert.match(java, /api\.github\.com/);
  assert.match(java, /path\.startsWith\("\/repos\/" \+ owner \+ "\/"\)/);
  assert.match(java, /new java\.net\.URI\(url\)/);
  assert.match(java, /u\.getUserInfo\(\) != null/);
  assert.match(java, /\.github\.io/);
  assert.match(java, /8 \* 1024 \* 1024/);
  assert.match(java, /call\.reject\("Μη επιτρεπτή διεύθυνση/);
});
