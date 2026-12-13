import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
const root = process.cwd();
// Always test the newest release so these do not need editing on every bump.
const versions = JSON.parse(await readFile(join(root, 'versions.json'), 'utf8'));
const LATEST = versions.latest;
const rel = join(root, 'releases', LATEST);
const { createBackup, serializeBackup, parseBackup, backupFilename, BACKUP_KIND } = await import(`../releases/${LATEST}/backup.js`);
const { CalendarStore, MAX_SNAPSHOTS } = await import(`../releases/${LATEST}/storage.js`);
const { normalizeSettings } = await import(`../releases/${LATEST}/core.js`);

function ev(id, title = 'Δοκιμή') {
  return { id, title, start: '2026-05-01T10:00', end: '2026-05-01T11:00', category: 'personal' };
}
const snapshot = (events = [ev('a'), ev('b')]) => ({ schemaVersion: 1, events, settings: normalizeSettings() });

test('backup document carries a checksum, counts and app version', async () => {
  const doc = await createBackup(snapshot(), { appVersion: LATEST, reason: 'manual' });
  assert.equal(doc.kind, BACKUP_KIND);
  assert.match(doc.checksum, /^sha256-[0-9a-f]{64}$/);
  assert.equal(doc.counts.events, 2);
  assert.equal(doc.appVersion, LATEST);
  assert.ok(!Number.isNaN(Date.parse(doc.exportedAt)));
});

test('a valid backup round-trips and reports verified', async () => {
  const text = serializeBackup(await createBackup(snapshot(), { appVersion: LATEST }));
  const info = await parseBackup(text);
  assert.equal(info.verified, true);
  assert.equal(info.legacy, false);
  assert.equal(info.count, 2);
  assert.equal(info.data.events[0].id, 'a');
});

test('tampering with a backup is detected by the checksum', async () => {
  const doc = await createBackup(snapshot(), { appVersion: LATEST });
  doc.events[0].title = 'Αλλοιώθηκε';
  await assert.rejects(() => parseBackup(JSON.stringify(doc)), /checksum δεν ταιριάζει/);
});

test('a mismatched event count header is rejected', async () => {
  const doc = await createBackup(snapshot(), { appVersion: LATEST });
  doc.counts.events = 99;
  await assert.rejects(() => parseBackup(JSON.stringify(doc)), /αριθμός γεγονότων/);
});

test('legacy plain snapshots still import but are flagged unverified', async () => {
  const info = await parseBackup(JSON.stringify(snapshot()));
  assert.equal(info.legacy, true);
  assert.equal(info.verified, false);
  assert.equal(info.count, 2);
});

test('garbage and non-backup JSON are rejected with readable errors', async () => {
  await assert.rejects(() => parseBackup('δεν είναι json'), /έγκυρο JSON/);
  await assert.rejects(() => parseBackup('{"hello":1}'), /δεν είναι backup/);
});

test('backup filenames are filesystem-safe and sortable', () => {
  const name = backupFilename(new Date(2026, 4, 1, 9, 5, 3), 'before-update');
  assert.equal(name, 'orbit-backup-2026-05-01-090503-before-update.json');
  assert.match(name, /^[A-Za-z0-9._-]+$/);
});

test('lastBackupAt setting is validated', () => {
  assert.equal(normalizeSettings({ lastBackupAt: 'ναι' }).lastBackupAt, null);
  const iso = new Date().toISOString();
  assert.equal(normalizeSettings({ lastBackupAt: iso }).lastBackupAt, iso);
});

test('store takes, lists and restores safety snapshots', async () => {
  const store = new CalendarStore();
  store.mode = 'memory'; store.db = null;
  store.events = snapshot().events;
  store.settings = normalizeSettings();
  await store.replaceAll([ev('x')], store.settings, { snapshotReason: 'before-import' });
  const list = await store.listSnapshots();
  assert.equal(list.length, 1);
  assert.equal(list[0].reason, 'before-import');
  assert.equal(list[0].count, 2);
  const restored = await store.getSnapshot(list[0].id);
  assert.equal(restored.events.length, 2);
  assert.equal(store.events.length, 1);
});

test('snapshots are capped so storage cannot grow without bound', async () => {
  const store = new CalendarStore();
  store.mode = 'memory'; store.db = null;
  store.events = snapshot().events; store.settings = normalizeSettings();
  for (let i = 0; i < MAX_SNAPSHOTS + 5; i++) await store.takeSnapshot('manual');
  assert.equal((await store.listSnapshots()).length, MAX_SNAPSHOTS);
});

test('IndexedDB schema v3 adds snapshots + tombstones + quarantine without dropping data', async () => {
  const src = await readFile(join(rel, 'storage.js'), 'utf8');
  assert.match(src, /const DB_VERSION = 3;/);
  assert.match(src, /createObjectStore\('tombstones'/);
  assert.match(src, /createObjectStore\('quarantine'/);
  assert.match(src, /objectStoreNames\.contains\('snapshots'\)/);
  assert.match(src, /createObjectStore\('snapshots'/);
  // Existing stores must still be created for fresh installs.
  assert.match(src, /createObjectStore\('events'/);
  assert.match(src, /createObjectStore\('meta'/);
});

test('Android saving goes through SAF and verifies the written bytes', async () => {
  const java = await readFile(join(root, 'native', 'android', 'plugin', 'OrbitFilesPlugin.java'), 'utf8');
  assert.match(java, /ACTION_CREATE_DOCUMENT/);
  assert.match(java, /MessageDigest\.getInstance\("SHA-256"\)/);
  assert.match(java, /res\.put\("verified", verified\)/);
  assert.match(java, /@CapacitorPlugin\(name = "OrbitFiles"\)/);
  const installer = await readFile(join(root, 'native', 'android', 'install-updater-plugin.mjs'), 'utf8');
  assert.match(installer, /OrbitFilesPlugin\.java/);
  assert.match(installer, /registerPlugin\(OrbitFilesPlugin\.class\)/);
});

test('desktop saving uses a native dialog and re-hashes the file', async () => {
  const main = await readFile(join(root, 'native', 'desktop', 'main.cjs'), 'utf8');
  assert.match(main, /orbit:save-file/);
  assert.match(main, /dialog\.showSaveDialog/);
  assert.match(main, /crypto\.createHash\('sha256'\)\.update\(fs\.readFileSync\(dest\)\)/);
  assert.match(main, /function safeExportName/);
  const preload = await readFile(join(root, 'native', 'desktop', 'preload.cjs'), 'utf8');
  assert.match(preload, /saveFile:/);
});

test('the app never claims a file was created without the platform confirming', async () => {
  const app = await readFile(join(rel, 'app.js'), 'utf8');
  assert.doesNotMatch(app, /Το αρχείο \$\{name\} δημιουργήθηκε/);
  assert.match(app, /await saveTextFile\(name, content, type\)/);
  assert.match(app, /Η αποθήκευση απέτυχε/);
  const files = await readFile(join(rel, 'files.js'), 'utf8');
  assert.match(files, /if \(!res\?\.uri\) throw/);
  assert.match(files, /verified: false, method: 'browser'/);
});

test('every destructive data path takes a safety snapshot first', async () => {
  const app = await readFile(join(rel, 'app.js'), 'utf8');
  assert.match(app, /snapshotReason: 'before-import'/);
  assert.match(app, /snapshotReason: 'before-sync-replace'/);
  assert.match(app, /snapshotReason: 'import-ics'/);
  assert.match(app, /takeSnapshot\('before-update'\)/);
  assert.match(app, /takeSnapshot\('sync-merge'\)/);
  assert.match(app, /async function openSnapshots/);
});

test('release channels are isolated end to end', async () => {
  const apply = await readFile(join(root, 'native', 'apply-channel.mjs'), 'utf8');
  assert.match(apply, /app\.orbit\.calendar\.dev/);
  assert.match(apply, /Orbit Dev/);
  const main = await readFile(join(root, 'native', 'desktop', 'main.cjs'), 'utf8');
  assert.match(main, /app\.setPath\('userData'/);
  assert.match(main, /CHANNEL === 'dev' \? 'dev-' : 'native-'/);
  const app = await readFile(join(rel, 'app.js'), 'utf8');
  assert.match(app, /function isDevChannel/);
  assert.match(app, /dev-channel\/versions-dev\.json/);
  assert.match(app, /releaseTag\(latest\.version\)/);
});

test('dev workflow publishes prereleases only and never becomes Latest', async () => {
  const dev = await readFile(join(root, '.github', 'workflows', 'dev.yml'), 'utf8');
  assert.match(dev, /- 'dev-\*'/);
  // Dev now publishes with the gh CLI to a SEPARATE PRIVATE repo.
  assert.match(dev, /--prerelease/);
  assert.match(dev, /--latest=false/);
  assert.match(dev, /ORBIT_DEV_REPO/);
  // Ο έλεγχος ότι είναι private γίνεται στο resolve-dev-repo.mjs, που δείχνει
  // και το πραγματικό σφάλμα του API αντί να το κρύβει.
  assert.match(dev, /resolve-dev-repo\.mjs/, 'must verify the target repo really is private');
  const resolver = await readFile(join(root, 'scripts', 'resolve-dev-repo.mjs'), 'utf8');
  assert.match(resolver, /body\.private/, 'resolver must check private');
  assert.match(resolver, /ΔΕΝ είναι private/);
  assert.doesNotMatch(dev, /softprops\/action-gh-release/, 'must not publish to the public repo');
  const stable = await readFile(join(root, '.github', 'workflows', 'native.yml'), 'utf8');
  assert.match(stable, /prerelease: false/);
  assert.match(stable, /make_latest: true/);
  assert.doesNotMatch(stable, /- 'dev-\*'/);
});

test('dev channel has its own visually distinct icon', async () => {
  const script = await readFile(join(root, 'scripts', 'make-dev-icons.py'), 'utf8');
  assert.match(script, /resources-dev/);
  const brand = await readFile(join(root, 'native', 'android', 'brand-android.mjs'), 'utf8');
  assert.match(brand, /resources-dev/);
});
