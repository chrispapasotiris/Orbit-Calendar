import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import {
  FEEDBACK_KINDS, ROADMAP_COLUMNS, DEFAULT_ROADMAP,
  buildDiagnostics, composeReport, renderReportText, validateFeedback,
  normalizeRoadmap, submitFeedback,
} from '../releases/1.2.1/feedback.js';
import { normalizeSettings } from '../releases/1.2.1/core.js';

const root = process.cwd();
const versions = JSON.parse(await readFile(join(root, 'versions.json'), 'utf8'));
const rel = join(root, 'releases', versions.latest);
const read = p => readFile(join(root, p), 'utf8');

const fakeStore = () => ({
  mode: 'indexeddb',
  events: [
    { id: '1', title: 'Ραντεβού με τον γιατρό', notes: 'Εμπιστευτικό', location: 'Κέντρο Υγείας' },
    { id: '2', title: 'Γενέθλια Μαρία', notes: 'Να πάρω τούρτα' },
  ],
  settings: normalizeSettings({ language: 'el', theme: 'dark' }),
});

test('feedback offers bug, idea and question', () => {
  assert.deepEqual(FEEDBACK_KINDS.map(k => k.id), ['bug', 'idea', 'question']);
  for (const k of FEEDBACK_KINDS) assert.ok(k.label && k.hint && k.icon);
});

test('diagnostics never leak user content', () => {
  const d = buildDiagnostics({ appVersion: '1.2.1', channel: 'stable', store: fakeStore(), release: { version: '1.2.1' } });
  const json = JSON.stringify(d);
  assert.equal(d.eventCount, 2);
  assert.equal(d.appVersion, '1.2.1');
  assert.equal(d.channel, 'stable');
  // No titles, notes or locations may appear anywhere in the payload.
  for (const secret of ['Ραντεβού', 'γιατρό', 'Εμπιστευτικό', 'Κέντρο Υγείας', 'Γενέθλια', 'τούρτα']) {
    assert.ok(!json.includes(secret), `diagnostics leaked: ${secret}`);
  }
  assert.ok(!('events' in d), 'raw events must not be attached');
});

test('only bug reports attach diagnostics', () => {
  const d = buildDiagnostics({ appVersion: '1.2.1', channel: 'dev', store: fakeStore() });
  const bug = composeReport({ kind: 'bug', message: 'Κρασάρει στο sync', diagnostics: d, includeDiagnostics: true });
  const idea = composeReport({ kind: 'idea', message: 'Θέλω widgets', diagnostics: d, includeDiagnostics: true });
  const question = composeReport({ kind: 'question', message: 'Πώς κάνω backup;', diagnostics: d, includeDiagnostics: true });
  assert.ok(bug.diagnostics);
  assert.equal(idea.diagnostics, undefined);
  assert.equal(question.diagnostics, undefined);
});

test('opting out of diagnostics is respected', () => {
  const d = buildDiagnostics({ appVersion: '1.2.1', store: fakeStore() });
  const r = composeReport({ kind: 'bug', message: 'Κάτι χάλασε εδώ', diagnostics: d, includeDiagnostics: false });
  assert.equal(r.diagnostics, undefined);
  assert.ok(!renderReportText(r).includes('Τεχνικά στοιχεία'));
});

test('the preview states plainly that no events are included', () => {
  const d = buildDiagnostics({ appVersion: '1.2.1', store: fakeStore() });
  const text = renderReportText(composeReport({ kind: 'bug', message: 'Δοκιμή αναφοράς', diagnostics: d, includeDiagnostics: true }));
  assert.match(text, /Δεν περιλαμβάνεται κανένα γεγονός/);
  assert.match(text, /Έκδοση: 1\.2\.1/);
  assert.match(text, /2 γεγονότα/);
});

test('feedback validation rejects empty and oversized messages', () => {
  assert.match(validateFeedback({ kind: 'bug', message: '' }), /10 χαρακτήρες/);
  assert.match(validateFeedback({ kind: 'bug', message: 'μικρό' }), /10 χαρακτήρες/);
  assert.match(validateFeedback({ kind: 'nope', message: 'αρκετά μεγάλο μήνυμα' }), /είδος αναφοράς/);
  assert.match(validateFeedback({ kind: 'bug', message: 'x'.repeat(4001) }), /πολύ μεγάλη/);
  assert.equal(validateFeedback({ kind: 'idea', message: 'Θα ήθελα επαναλαμβανόμενες σημειώσεις' }), null);
});

test('message length is capped in the composed report', () => {
  const r = composeReport({ kind: 'bug', message: 'x'.repeat(9000), includeDiagnostics: false });
  assert.equal(r.message.length, 4000);
});

test('REGRESSION: nothing claims to be sent while no transport exists', async () => {
  const res = await submitFeedback(composeReport({ kind: 'bug', message: 'Δοκιμή', includeDiagnostics: false }));
  assert.equal(res.sent, false);
  assert.equal(res.reason, 'not-configured');
  const app = await readFile(join(rel, 'app.js'), 'utf8');
  assert.match(app, /Η αποστολή δεν είναι ενεργή ακόμη/);
  assert.match(app, /δεν φεύγει τίποτα από τη συσκευή/);
  assert.match(app, /id="fbSend" disabled/);
});

test('roadmap has now / next / ideas columns and a placeholder', () => {
  assert.deepEqual(ROADMAP_COLUMNS.map(c => c.id), ['now', 'next', 'ideas']);
  assert.equal(DEFAULT_ROADMAP.source, 'placeholder');
  assert.ok(DEFAULT_ROADMAP.now.length > 0);
  assert.ok(DEFAULT_ROADMAP.next.length > 0);
});

test('roadmap from an untrusted source is sanitized', () => {
  const rm = normalizeRoadmap({
    updatedAt: '2026-11-28T10:00:00Z',
    now: [{ title: '  Δουλειά  ', detail: 'x'.repeat(900) }, { title: '' }, null],
    next: 'όχι πίνακας',
    ideas: Array.from({ length: 50 }, (_, i) => ({ title: `Ιδέα ${i}` })),
  });
  assert.equal(rm.source, 'remote');
  assert.equal(rm.now.length, 1);
  assert.equal(rm.now[0].title, 'Δουλειά');
  assert.equal(rm.now[0].detail.length, 400);
  assert.deepEqual(rm.next, []);
  assert.equal(rm.ideas.length, 20);
});

test('an empty or malformed roadmap falls back to the placeholder', () => {
  assert.equal(normalizeRoadmap(null).source, 'placeholder');
  assert.equal(normalizeRoadmap({ now: [], next: [], ideas: [] }).source, 'placeholder');
  assert.equal(normalizeRoadmap({ updatedAt: 'χαλασμένο', now: [{ title: 'Οκ' }] }).updatedAt, null);
});

test('roadmap and feedback are reachable from Settings', async () => {
  const app = await readFile(join(rel, 'app.js'), 'utf8');
  assert.match(app, /id="openRoadmap"/);
  assert.match(app, /id="openFeedback"/);
  assert.match(app, /function openRoadmap/);
  assert.match(app, /function openFeedback/);
  assert.match(app, /id="fbShow"/);
  assert.match(app, /id="fbCopy"/);
  const css = await readFile(join(rel, 'styles.css'), 'utf8');
  assert.match(css, /\.roadmap/);
  assert.match(css, /\.fb-kind/);
});

test('REGRESSION: the Android updater validates the APK before installing', async () => {
  const java = await read('native/android/plugin/OrbitUpdaterPlugin.java');
  assert.match(java, /private String validateApk\(/);
  assert.match(java, /AndroidManifest\.xml/);
  assert.match(java, /classes\.dex/);
  assert.match(java, /getPackageArchiveInfo/);
  assert.match(java, /FLAG_TEST_ONLY/);
  assert.match(java, /minSdkVersion/);
  assert.match(java, /GET_SIGNATURES/);
  // Validation must run on the downloaded file, and again before installing.
  assert.match(java, /String apkVersion = validateApk\(dest, total\);/);
  assert.match(java, /validateApk\(lastApk, lastApk\.length\(\)\);/);
  // Bytes must be flushed to disk before the installer reads them.
  assert.match(java, /output\.getFD\(\)\.sync\(\);/);
});

test('REGRESSION: a corrupt download is deleted, never offered later', async () => {
  const java = await read('native/android/plugin/OrbitUpdaterPlugin.java');
  const catchBlock = java.split('} catch (final Exception ex) {')[1].split('} finally {')[0];
  assert.match(catchBlock, /dest\.delete\(\)/);
  assert.match(catchBlock, /lastApk = null;/);
});

test('REGRESSION: the dev channel can download its own updates', async () => {
  const java = await read('native/android/plugin/OrbitUpdaterPlugin.java');
  assert.match(java, /releases\/download\/native-/);
  assert.match(java, /releases\/download\/dev-/);
});

test('the install permission is explained before Android shows its warning', async () => {
  const app = await readFile(join(rel, 'app.js'), 'utf8');
  assert.match(app, /function explainInstallPermission/);
  assert.match(app, /if \(!perm\.allowed\) \{ explainInstallPermission\(\); return; \}/);
  assert.match(app, /στάνταρ προειδοποιητικό κείμενο/);
  assert.match(app, /Η άδεια δίνεται μία φορά/);
});

test('REGRESSION: Android installs via a PackageInstaller session, not a content URI', async () => {
  const java = await read('native/android/plugin/OrbitUpdaterPlugin.java');
  // The parse-error dialog came from the installer being unable to read the
  // content:// URI. A session streams bytes directly, so no grant can be lost.
  assert.match(java, /getPackageInstaller\(\)/);
  assert.match(java, /MODE_FULL_INSTALL/);
  assert.match(java, /session\.openWrite\("orbit-update"/);
  assert.match(java, /session\.fsync\(out\)/);
  assert.match(java, /session\.commit\(pi\.getIntentSender\(\)\)/);
  assert.match(java, /STATUS_PENDING_USER_ACTION/);
  assert.match(java, /session\.abandon\(\)/);
  // Android 13+ delivers the status from the system package: NOT_EXPORTED
  // would silently drop it and the install would look stuck.
  assert.match(java, /Context\.RECEIVER_EXPORTED/);
  assert.doesNotMatch(java, /Context\.RECEIVER_NOT_EXPORTED/);
});

test('install failures report a real reason, not a generic parse error', async () => {
  const java = await read('native/android/plugin/OrbitUpdaterPlugin.java');
  assert.match(java, /private String humanInstallError\(/);
  for (const c of ['STATUS_FAILURE_BLOCKED','STATUS_FAILURE_CONFLICT','STATUS_FAILURE_INCOMPATIBLE','STATUS_FAILURE_INVALID','STATUS_FAILURE_STORAGE','STATUS_FAILURE_ABORTED']) {
    assert.match(java, new RegExp(c));
  }
  assert.match(java, /notifyListeners\("installFailed", ev\)/);
  assert.match(java, /notifyListeners\("installed", ev\)/);
});

test('the legacy Intent fallback grants the URI to each handler explicitly', async () => {
  const java = await read('native/android/plugin/OrbitUpdaterPlugin.java');
  const fn = java.split('private void installViaIntent(PluginCall call) {')[1].split('\n    }')[0];
  assert.match(fn, /queryIntentActivities/);
  assert.match(fn, /grantUriPermission\(ri\.activityInfo\.packageName, uri/);
});

test('the app surfaces install success and failure from the plugin', async () => {
  const app = await readFile(join(rel, 'app.js'), 'utf8');
  assert.match(app, /addListener\('installed'/);
  assert.match(app, /addListener\('installFailed'/);
  assert.match(app, /Επιβεβαίωσε στο παράθυρο του Android/);
});

test('the ready panel reports that the APK was verified', async () => {
  const app = await readFile(join(rel, 'app.js'), 'utf8');
  assert.match(app, /επαληθεύτηκε ότι είναι/);
  assert.match(app, /έγκυο installer/); // 1.6.2: platform-correct wording
  assert.match(app, /updater\.apkVersion = result\.apkVersion/);
});
