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
const dir = `releases/${versions.latest}/`;

test('Android updates download inside the app, never by opening GitHub in a browser', async () => {
  const app = await read(dir + 'app.js');
  assert.doesNotMatch(app, /window\.open\(url, '_blank'\)/);
  assert.match(app, /Capacitor\?\.Plugins\?\.OrbitUpdater/);
  assert.match(app, /plugin\.download\(\{ url, filename: asset, sha256, token: devToken \}\)/);
  assert.match(app, /plugin\.install\(\)/);
});

test('native Android updater plugin exists and is wired into the build', async () => {
  const java = await read('native/android/plugin/OrbitUpdaterPlugin.java');
  assert.match(java, /@CapacitorPlugin\(name = "OrbitUpdater"\)/);
  assert.match(java, /notifyListeners\("progress"/);
  assert.match(java, /setProgress\(100/);
  assert.match(java, /application\/vnd\.android\.package-archive/);
  assert.match(java, /FileProvider\.getUriForFile/);
  assert.match(java, /isAllowedUrl/);
  assert.match(java, /https:\/\/github\.com\//);
  const wiring = await read('native/android/install-updater-plugin.mjs');
  assert.match(wiring, /registerPlugin\(OrbitUpdaterPlugin\.class\)/);
  assert.match(wiring, /REQUEST_INSTALL_PACKAGES/);
  assert.match(wiring, /orbit_updater_paths/);
  const yml = await read('.github/workflows/native.yml');
  assert.match(yml, /node install-updater-plugin\.mjs/);
});

test('progress reports real bytes and renders MB counters', async () => {
  const app = await read(dir + 'app.js');
  assert.match(app, /function fmtMB/);
  assert.match(app, /function updaterBytesText/);
  assert.match(app, /\$\{fmtMB\(updater\.received\)\} \/ \$\{fmtMB\(updater\.total\)\}/);
  assert.match(app, /id="dlBytes"/);
  assert.match(app, /addListener\('progress', d => setProgress\(d\.fraction, '', d\.received, d\.total\)\)/);
  const css = await read(dir + 'styles.css');
  assert.match(css, /\.dl-bytes/);
});

test('desktop minimizes to a corner widget with a spinner and live progress', async () => {
  const app = await read(dir + 'app.js');
  assert.match(app, /function ensureWidget/);
  assert.match(app, /el\.id = 'updWidget'/);
  assert.match(app, /upd-ring/);
  assert.match(app, /function showWidget/);
  assert.match(app, /id="updMin"/);
  const css = await read(dir + 'styles.css');
  assert.match(css, /\.upd-widget/);
  assert.match(css, /@keyframes upd-spin/);
});

test('closing the update panel never stops the download', async () => {
  const app = await read(dir + 'app.js');
  const panel = app.split('function openUpdatePanel()')[1].split('async function installUpdate()')[0];
  assert.match(panel, /const minimize = \(\) => \{/);
  // minimize only closes the dialog / shows widget or notification; no cancel call
  const minimizeBody = panel.split('const minimize = () => {')[1].split('};')[0];
  assert.doesNotMatch(minimizeBody, /cancel/);
  assert.match(panel, /id="updCancel"/);
});

test('desktop IPC exposes cancel + installer launch and byte progress', async () => {
  const main = await read('native/desktop/main.cjs');
  const preload = await read('native/desktop/preload.cjs');
  assert.match(main, /orbit:cancel-download/);
  assert.match(main, /orbit:run-installer/);
  assert.match(main, /received, total, filename: name/);
  assert.match(main, /setProgressBar/);
  assert.match(preload, /cancelDownload/);
  assert.match(preload, /runInstaller/);
});

test('installer launch is restricted to the Downloads folder and known extensions', async () => {
  const main = await read('native/desktop/main.cjs');
  const handler = main.split("ipcMain.handle('orbit:run-installer'")[1].split('});')[0];
  assert.match(handler, /app\.getPath\('downloads'\)/);
  assert.match(handler, /\\\.\(exe\|AppImage\|deb\)\$/);
});

test('reopening the update flow resumes the live panel instead of re-checking', async () => {
  const app = await read(dir + 'app.js');
  assert.match(app, /if \(updater\.active && \(updater\.phase === 'downloading' \|\| updater\.phase === 'ready'\)\) \{ openUpdatePanel\(\); return; \}/);
});

test('web release caching still verifies SHA-256 while reporting bytes', async () => {
  const app = await read(dir + 'app.js');
  const fn = app.split('async function cacheRelease(')[1].split('function openRollback(')[0];
  assert.match(fn, /crypto\.subtle\.digest\('SHA-256', buf\)/);
  assert.match(fn, /received \+= buf\.byteLength/);
  assert.match(fn, /αποτυχία επαλήθευσης ακεραιότητας/);
});

test('CI signs every APK with the same key so updates can install over the old app', async t => {
  const sign = await read('native/android/sign-android.mjs');
  assert.match(sign, /storeType "PKCS12"/);
  assert.match(sign, /android\.buildTypes\.debug\.signingConfig = android\.signingConfigs\.orbit/);
  assert.match(sign, /ORBIT_KEYSTORE_FILE/);
  const yml = await read('.github/workflows/native.yml');
  assert.match(yml, /node sign-android\.mjs/);
  assert.match(yml, /ORBIT_KEYSTORE_BASE64/);
  // REGRESSION: a keystore used to be committed here with a hardcoded password,
  // and the Pages deploy published the whole repo — so the signing key and its
  // password were both public. The key must now come only from GitHub Secrets.
  const tracked = await trackedFiles(t);
  const keystores = (tracked || []).filter(f => /\.(p12|pfx|jks|keystore)$/i.test(f));
  // Name the offending files: a bare "no keystore may be committed" left the
  // developer guessing which path was still tracked after an unzip overlay.
  assert.deepEqual(keystores, [],
    'αυτά τα κλειδιά είναι ακόμα στο git repo και πρέπει να αφαιρεθούν:\n  ' +
    keystores.join('\n  ') +
    '\n\nΤρέξε για κάθε ένα:\n  git rm --cached <αρχείο>\n  rm -f <αρχείο>\n');
  assert.doesNotMatch(sign, /'orbit-calendar'/, 'no hardcoded keystore password');
  assert.match(sign, /Δεν υπάρχει πλέον fallback/);
});

test('installers are hash-verified before the system installer sees them', async () => {
  const app = await read(dir + 'app.js');
  assert.match(app, /async function fetchAssetHash/);
  // 1.6.1: η επαλήθευση γίνεται από τα ML-DSA-signed SHA256SUMS (CDN), ΟΧΙ από το rate-limited API.
  assert.doesNotMatch(app.split('async function fetchAssetHash(')[1].split('\n}')[0], /api\.github\.com/);
  assert.match(app, /fetchVerifiedSums\(repo, tag, httpText\)/);
  assert.match(await read(dir + 'release-assets.js'), /δεν γίνεται bypass/);
  assert.match(app, /fetchDevAssetHash\(/);
  const plugin = await read('native/android/plugin/OrbitUpdaterPlugin.java');
  assert.match(plugin, /sha256Of\(dest\)/);
  assert.match(plugin, /Λείπει το checksum/);
  const main = await read('native/desktop/main.cjs');
  assert.match(main, /createHash\('sha256'\)\.update\(fs\.readFileSync\(saved\)\)/);
  for (const wf of ['native.yml', 'dev.yml']) {
    assert.match(await read(`.github/workflows/${wf}`), /make-checksums\.mjs artifacts/);
  }
});

test('Android pins its own repo and validates every redirect hop', async () => {
  const plugin = await read('native/android/plugin/OrbitUpdaterPlugin.java');
  assert.match(plugin, /private String expectedRepo\(\)/);
  assert.match(plugin, /isAllowedRedirect\(next\)/);
  assert.match(plugin, /release-assets\.githubusercontent\.com/);
});

test('REGRESSION: deb artifacts are named amd64, AppImage x86_64 (apt rejected the wrong name)', async () => {
  const main = await read('native/desktop/main.cjs');
  const fn = main.split('function safeFilename(')[1].split('\n}')[0];
  // safeFilename is channel-aware now: rebuild it for both channels.
  const makeTester = channel => new Function('base', 'path',
    `const CHANNEL = ${JSON.stringify(channel)};\nfunction safeFilename(${fn}\n}\nreturn safeFilename(base);`);
  const pathStub = { basename: s => String(s).split('/').pop() };
  const test = base => makeTester('stable')(base, pathStub);
  const testDev = base => makeTester('dev')(base, pathStub);
  assert.ok(test('Orbit-Calendar-1.1.0-linux-amd64.deb'), 'deb uses amd64');
  assert.ok(test('Orbit-Calendar-1.1.0-linux-x86_64.AppImage'), 'AppImage uses x86_64');
  assert.ok(test('Orbit-Calendar-1.1.0-win-x64.exe'));
  assert.ok(!test('Orbit-Calendar-1.1.0-linux-x86_64.sh'));
  // Channels must not accept each other's artifacts.
  assert.ok(testDev('Orbit-Dev-1.2.0-linux-amd64.deb'));
  assert.ok(!testDev('Orbit-Calendar-1.2.0-linux-amd64.deb'));
  assert.ok(!test('Orbit-Dev-1.2.0-linux-amd64.deb'));
  // the in-app updater downloads the AppImage, so its name must stay x86_64
  const app = await read('releases/' + versions.latest + '/app.js');
  assert.match(app, /linux-x86_64\.AppImage/);
  const readme = await read('README.md');
  assert.match(readme, /linux-amd64\.deb/);
  assert.doesNotMatch(readme, /linux-x86_64\.deb/);
});

// --- 1.2.8: ανάκαμψη όταν αλλάξει το όνομα του repo (Pages URL δεν ακολουθεί) ---
test('update check recovers from a renamed repo via the GitHub API', async () => {
  const app = await read(`releases/${versions.latest}/app.js`);
  assert.match(app, /const UPDATE_SOURCE_KEY = 'orbit\.update\.source\.v1'/);
  assert.match(app, /async function discoverUpdateSource\(/);
  assert.match(app, /api\.github\.com\/repos\/\$\{repo\}/);
  assert.match(app, /full_name/);
  // saved source must be validated before it is trusted
  assert.match(app, /github\\\.io/);
  assert.match(app, /function updateSource\(\)/);
  // asset downloads must use the corrected repo, not the stale bundled one
  assert.match(app, /const repo = updateSource\(\)\.repo/);
  // loadManifest retries once against the discovered base
  const lm = app.split('async function loadManifest(')[1].split('\n}')[0];
  assert.match(lm, /catch \(first\)/);
  assert.match(lm, /discoverUpdateSource\(\)/);
  assert.match(lm, /attempt\(found\.base\)/);
  // Η εξήγηση μεταφέρθηκε στο updateFailure (1.2.9) ώστε να είναι ακριβής
  // ανά είδος σφάλματος, αντί να λέει πάντα «μετονομασία».
  assert.match(lm, /throw updateFailure\(first, base\)/);
  assert.match(app, /function updateFailure\(/);
});

test('every release ships the same CSP as the root document', async () => {
  const rootCsp = (await read('index.html')).match(/Content-Security-Policy" content="([^"]+)"/)[1];
  const relCsp = (await read(`releases/${versions.latest}/index.html`)).match(/Content-Security-Policy" content="([^"]+)"/)[1];
  assert.equal(relCsp, rootCsp, 'release CSP must not be weaker than root');
  for (const host of ['https://github.com', 'https://api.github.com',
    'https://objects.githubusercontent.com', 'https://release-assets.githubusercontent.com']) {
    assert.ok(relCsp.includes(host), 'release CSP missing ' + host);
  }
});

test('rename recovery actually rebuilds the Pages URL and rejects poisoned state', async () => {
  const vm = await import('node:vm');
  const app = await read(`releases/${versions.latest}/app.js`);
  const block = app.slice(app.indexOf('const UPDATE_SOURCE_KEY'), app.indexOf('// ---------- Release channels'));
  assert.ok(block.includes('discoverUpdateSource'));


function makeCtx({ apiFullName, saved }) {
  const store = new Map(saved ? [['orbit.update.source.v1', JSON.stringify(saved)]] : []);
  const calls = [];
  const ctx = {
    state: { config: { pagesUrl: 'https://me.github.io/Old-Repo/', repo: 'me/Old-Repo' } },
    globalThis: {},
    fetch: async (url) => { calls.push(url);
      return { ok: true, json: async () => ({ full_name: apiFullName }) }; },
    // 1.3.0: οι κλήσεις περνούν από το httpText (native στο Android).
    httpText: async (url) => { calls.push(url);
      return { ok: true, status: 200, text: JSON.stringify({ full_name: apiFullName }) }; },
    console,
  };
  ctx.globalThis.localStorage = {
    getItem: k => store.get(k) ?? null,
    setItem: (k,v) => store.set(k,v),
  };
  vm.createContext(ctx);
  vm.runInContext(block, ctx);
  return { ctx, calls, store };
}

// renamed repo -> discovers new Pages base and persists it
const a = makeCtx({ apiFullName: 'me/Orbit-Calendar' });
const found = await a.ctx.discoverUpdateSource();
assert.equal(found.base, 'https://me.github.io/Orbit-Calendar/');
assert.equal(found.repo, 'me/Orbit-Calendar');
assert.ok(a.calls[0].includes('api.github.com/repos/me/Old-Repo'));
assert.equal(a.ctx.updateSource().base, 'https://me.github.io/Orbit-Calendar/');


// unchanged repo -> no rewrite
const b = makeCtx({ apiFullName: 'me/Old-Repo' });
assert.equal(await b.ctx.discoverUpdateSource(), null);


// a poisoned saved source must be rejected, not trusted
const c = makeCtx({ apiFullName: 'me/Orbit-Calendar', saved: { base: 'https://evil.example.com/', repo: 'x/y' } });
assert.equal(c.ctx.updateSource().base, 'https://me.github.io/Old-Repo/');


const d = makeCtx({ apiFullName: 'me/Orbit-Calendar', saved: { base: 'https://me.github.io/Ok/', repo: 'bad repo' } });
assert.equal(d.ctx.updateSource().repo, 'me/Old-Repo');

});

// --- 1.2.9: το μήνυμα αποτυχίας λέει την αλήθεια, όχι μια μόνιμη εικασία ---
test('update failure message distinguishes offline / network / 404 and shows the URL', async () => {
  const vm = await import('node:vm');
  const app = await read(`releases/${versions.latest}/app.js`);
  const start = app.indexOf('function updateFailure(');
  assert.ok(start > 0, 'updateFailure must exist');
  let i = app.indexOf('{', start), depth = 0, end = -1;
  for (; i < app.length; i++) {
    if (app[i] === '{') depth++;
    else if (app[i] === '}') { depth--; if (!depth) { end = i + 1; break; } }
  }
  const fn = app.slice(start, end);
  const base = 'https://me.github.io/Orbit-Calendar/';
  const run = (msg, online) => {
    const ctx = { navigator: { onLine: online }, manifestUrl: () => base + 'versions.json', URL, Error, String };
    vm.createContext(ctx); vm.runInContext(fn, ctx);
    return ctx.updateFailure(new Error(msg), base).message;
  };
  const net = run('Failed to fetch', true);
  assert.match(net, /δίκτυο, DNS/);
  assert.match(net, /Δοκιμάστηκε: https:\/\/me\.github\.io\/Orbit-Calendar\/versions\.json/);
  assert.doesNotMatch(net, /όνομα του repo/, 'a network error must not be blamed on a rename');

  const off = run('Failed to fetch', false);
  assert.match(off, /offline/);
  assert.doesNotMatch(off, /όνομα του repo/);

  const nf = run('HTTP 404', true);
  assert.match(nf, /404/);
  assert.match(nf, /όνομα του repo/, 'only a 404 may suggest a rename');

  const other = run('HTTP 500', true);
  assert.match(other, /HTTP 500/);
  assert.doesNotMatch(other, /όνομα του repo/);
});

test('DNS failure on github.io falls back to raw + API mirrors', async () => {
  const vm = await import('node:vm');
  const app = await read(`releases/${versions.latest}/app.js`);
  const start = app.indexOf('function mirrorUrls(');
  const end = app.indexOf('/** Native builds are bundled');
  const block = app.slice(start, end);
  assert.ok(block.includes('async function httpText'));

  function ctxWith(failingHosts) {
    const calls = [];
    const ctx = {
      window: {}, console, atob: s => Buffer.from(s, 'base64').toString('binary'),
      TextDecoder, Uint8Array, setTimeout, JSON, Math, Error, Promise,
      httpTextOnce: async url => {
        calls.push(url);
        const host = new URL(url).host;
        if (failingHosts.includes(host)) throw new Error('Αποτυχία σύνδεσης: Unable to resolve host');
        if (host === 'api.github.com') return { ok: true, status: 200, text: JSON.stringify({ content: Buffer.from('{"latest":"9.9.9"}').toString('base64') }) };
        return { ok: true, status: 200, text: '{"latest":"9.9.9"}' };
      },
    };
    vm.createContext(ctx); vm.runInContext(block, ctx);
    return { ctx, calls };
  }

  // github.io DNS blocked -> raw mirror wins, same manifest
  const a = ctxWith(['me.github.io']);
  const r = await a.ctx.httpText('https://me.github.io/Repo/versions.json');
  assert.equal(JSON.parse(r.text).latest, '9.9.9');
  assert.ok(a.calls.some(u => u.startsWith('https://raw.githubusercontent.com/me/Repo/main/versions.json')));

  // github.io + raw blocked -> contents API (base64) still works
  const b = ctxWith(['me.github.io', 'raw.githubusercontent.com']);
  const r2 = await b.ctx.httpText('https://me.github.io/Repo/versions.json');
  assert.equal(JSON.parse(r2.text).latest, '9.9.9');
  assert.ok(b.calls.some(u => u.includes('api.github.com/repos/me/Repo/contents/')));

  // every host down -> throws, never silently "no updates"
  const c = ctxWith(['me.github.io', 'raw.githubusercontent.com', 'api.github.com']);
  await assert.rejects(() => c.ctx.httpText('https://me.github.io/Repo/versions.json'));

  // a real 404 is an answer, not a network error: do not hop hosts
  const d = ctxWith([]);
  d.ctx.httpTextOnce = async () => ({ ok: false, status: 404, text: '' });
  const r4 = await d.ctx.httpText('https://me.github.io/Repo/versions.json');
  assert.equal(r4.status, 404);

  // non-Pages URLs are never mirrored
  assert.equal(JSON.stringify(ctxWith([]).ctx.mirrorUrls('https://github.com/a/b/releases/download/t/f')), JSON.stringify(['https://github.com/a/b/releases/download/t/f']));
});
