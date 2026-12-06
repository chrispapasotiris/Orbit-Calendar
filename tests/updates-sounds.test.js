import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { normalizeSettings, normalizeCustomSound, SOUND_IDS, SOUND_LABELS } from '../releases/1.0.8/core.js';

const read = p => readFile(new URL('../' + p, import.meta.url), 'utf8');
const manifest = JSON.parse(await read('versions.json'));
const dir = `releases/${manifest.latest}/`;

test('ten built-in sounds exist, are shipped and are hashed', async () => {
  assert.equal(SOUND_IDS.length, 10);
  const files = await readdir(new URL('../' + dir + 'sounds/', import.meta.url));
  // 10 alert tones + 1 UI sound (paper roll). Το paper ΔΕΝ είναι notification tone.
  assert.deepEqual(files.filter(f => f.endsWith('.wav')).sort(), [...SOUND_IDS.map(s => s + '.wav'), 'paper.wav'].sort());
  const rel = manifest.releases.find(r => r.version === manifest.latest);
  for (const id of SOUND_IDS) {
    const key = `sounds/${id}.wav`;
    assert.ok(rel.files.includes(key), key + ' missing from manifest');
    assert.match(rel.integrity[key], /^sha256-/);
    assert.ok(SOUND_LABELS[id]);
  }
  assert.ok(rel.files.includes('sounds/paper.wav'));
  assert.match(rel.integrity['sounds/paper.wav'], /^sha256-/);
});

test('sounds are small enough to be alerts, not ringtones', async () => {
  for (const id of SOUND_IDS) {
    const buf = await readFile(new URL(`../${dir}sounds/${id}.wav`, import.meta.url));
    assert.ok(buf.length < 60 * 1024, `${id} too big: ${buf.length}`);
    assert.equal(buf.subarray(0, 4).toString(), 'RIFF');
    assert.equal(buf.subarray(8, 12).toString(), 'WAVE');
  }
});

test('default sound is chime and silent/custom are handled safely', () => {
  assert.equal(normalizeSettings({}).notificationSound, 'chime');
  assert.equal(normalizeSettings({}).soundEnabled, true);
  assert.equal(normalizeSettings({ soundEnabled: false }).soundEnabled, false);
  assert.equal(normalizeSettings({ notificationSound: 'silent' }).notificationSound, 'chime');
  assert.equal(normalizeSettings({ notificationSound: 'custom' }).notificationSound, 'chime');
});

test('imported sounds must be audio data URLs within the size cap', () => {
  assert.ok(normalizeCustomSound({ name: 'a.wav', data: 'data:audio/wav;base64,AAAA' }));
  assert.equal(normalizeCustomSound({ name: 'a', data: 'data:text/html;base64,AAAA' }), null);
  assert.equal(normalizeCustomSound({ name: 'a', data: 'https://evil.test/x.mp3' }), null);
  assert.equal(normalizeCustomSound({ name: 'a', data: 'data:audio/wav;base64,' + 'A'.repeat(800000) }), null);
  assert.equal(normalizeCustomSound(null), null);
});

test('native builds check GitHub Pages, not their own bundled manifest', async () => {
  const app = await read(dir + 'app.js');
  assert.match(app, /function isNativeWrapper/);
  assert.match(app, /function updateBase/);
  assert.match(app, /orbit-config\.json/);
  assert.match(app, /state\.config\?\.pagesUrl/);
  const sync = await read('native/sync-web.mjs');
  assert.match(sync, /GITHUB_REPOSITORY/);
  assert.match(sync, /pagesUrl/);
  const yml = await read('.github/workflows/native.yml');
  assert.match(yml, /GITHUB_REPOSITORY: \$\{\{ github\.repository \}\}/);
});

test('update download reports real progress instead of a fake timer', async () => {
  const app = await read(dir + 'app.js');
  assert.match(app, /function progressBar/);
  assert.match(app, /function setProgress/);
  assert.match(app, /async function downloadWithProgress/);
  assert.match(app, /res\.body\.getReader\(\)/);
  assert.match(app, /content-length/);
  assert.doesNotMatch(app, /setInterval\([^)]*setProgress/);
  const css = await read(dir + 'styles.css');
  assert.match(css, /\.dl-fill/);
});

test('updates still verify SHA-256 before activating a release', async () => {
  const app = await read(dir + 'app.js');
  assert.match(app, /crypto\.subtle\.digest\('SHA-256'/);
  assert.match(app, /αποτυχία επαλήθευσης ακεραιότητας/);
  assert.match(app, /window\.OrbitRelease\.activate\(latest\.version\)/);
});

test('notifications reach the system tray on PWA and Android', async () => {
  const app = await read(dir + 'app.js');
  assert.match(app, /async function showSystemNotification/);
  assert.match(app, /LocalNotifications/);
  assert.match(app, /reg\.showNotification/);
  assert.match(app, /silent: false/);
  const manifestPatch = await read('native/android/patch-manifest.mjs');
  assert.match(manifestPatch, /POST_NOTIFICATIONS/);
  assert.match(manifestPatch, /SCHEDULE_EXACT_ALARM/);
  const pkg = JSON.parse(await read('native/android/package.json'));
  assert.ok(pkg.dependencies['@capacitor/local-notifications']);
  const brand = await read('native/android/brand-android.mjs');
  assert.match(brand, /res.*raw|rawDir/);
});

test('audio is unlocked by a user gesture and blocked sounds fail quietly', async () => {
  const app = await read(dir + 'app.js');
  assert.match(app, /addEventListener\('pointerdown', unlockAudio/);
  const sounds = await read(dir + 'sounds.js');
  assert.match(sounds, /export function unlockAudio/);
  assert.match(sounds, /catch \{\s*return false;/);
});

test('CSP allows local audio and only GitHub Pages for update checks', async () => {
  const index = await read('index.html');
  assert.match(index, /media-src 'self' data: blob:/);
  // Exact allow-list: Pages manifests, the GitHub release endpoint, and the two
  // hosts GitHub redirects release assets to (checksums + dev manifest).
  assert.match(index, /connect-src 'self' https:\/\/\*\.github\.io https:\/\/raw\.githubusercontent\.com https:\/\/github\.com https:\/\/api\.github\.com https:\/\/objects\.githubusercontent\.com https:\/\/release-assets\.githubusercontent\.com;/);
  assert.doesNotMatch(index, /connect-src \*/);
  assert.match(index, /default-src 'self'/);
});
