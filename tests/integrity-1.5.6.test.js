/* Regression suite for the 1.5.6 integrity/security hardening.
 * Functional tests for pure logic (core/sync); structural tests for the
 * browser/native shells that cannot run under node (storage IDB, sw, boot,
 * Electron main, Android plugin). Each assertion maps to a verified ticket.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const read = p => readFile(new URL('../' + p, import.meta.url), 'utf8');
const versions = JSON.parse(await read('versions.json'));
const dir = `releases/${versions.latest}/`;
const core = await import('../' + dir + 'core.js');
const sync = await import('../' + dir + 'sync.js');

const iso = d => new Date(d).toISOString();
const now = Date.now();

test('ticket1: normalizeEvent preserves tombstones and existing stamps (no forced now/deleted:false)', () => {
  const tomb = core.normalizeEvent({ id: 'x', title: 'T', start: '2026-01-01T09:00', deleted: true, updatedAt: iso(now - 5000) });
  assert.equal(tomb.deleted, true, 'tombstone must survive normalize');
  assert.equal(tomb.updatedAt, iso(now - 5000), 'existing stamp must be preserved');
  const noStamp = core.normalizeEvent({ id: 'y', title: 'T', start: '2026-01-01T09:00' });
  assert.ok(new Date(noStamp.updatedAt).getTime() < now - 1000, 'missing stamp must NOT become now (epoch for comparison)');
});

test('ticket1: planMerge carries tombstones and never resurrects an older delete', () => {
  const delStamp = iso(now - 1000);
  const liveOld = { id: 'e', title: 'T', start: '2026-01-01T09:00', updatedAt: iso(now - 9000), deleted: false };
  const tomb = { id: 'e', updatedAt: delStamp, deleted: true };
  // B still has the live event older than the delete on A -> must NOT resurrect.
  const r = sync.planMerge([liveOld], [liveOld], { e: tomb });
  assert.equal(r.toSave.length, 0, 'older live copy must not override a newer tombstone');
  // incoming delete newer than local live -> produce tombstone + removal.
  const r2 = sync.planMerge([liveOld], [tomb], {});
  assert.ok(r2.tombstones.some(t => t.id === 'e'), 'incoming delete must yield a tombstone');
  assert.ok(r2.toRemove.includes('e'), 'incoming newer delete must remove local live copy');
  // a genuinely newer live edit may resurrect.
  const newer = { ...liveOld, updatedAt: iso(now) };
  const r3 = sync.planMerge([liveOld], [newer], { e: tomb });
  assert.equal(r3.toSave.length, 1, 'newer live edit wins over older tombstone');
});

test('ticket1: imported record without stamps cannot beat a newer local edit', () => {
  const local = { id: 'e', title: 'new', start: '2026-01-01T09:00', updatedAt: iso(now), deleted: false };
  const imported = core.normalizeEvent({ id: 'e', title: 'old', start: '2026-01-01T09:00' });
  const r = sync.planMerge([local], [imported], {});
  assert.equal(r.toSave.length, 0, 'stamp-less import must not overwrite newer local');
});

test('ticket10: nextOccurrence horizon scales with interval (13 months / 2 years not lost)', () => {
  const d = new Date(now - 86400000); const p = n => String(n).padStart(2, '0');
  const start = `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T09:00`; // yesterday, local format
  const yearly2 = core.normalizeEvent({ id: 'a', title: 'T', start, recurrence: { freq: 'yearly', interval: 2 } });
  assert.ok(core.nextOccurrence(yearly2, new Date(now)), 'every-2-years must find its next occurrence');
  const monthly13 = core.normalizeEvent({ id: 'b', title: 'T', start, recurrence: { freq: 'monthly', interval: 13 } });
  assert.ok(core.nextOccurrence(monthly13, new Date(now)), 'every-13-months must find its next occurrence');
});

test('ticket13: ICS TRIGGER understands weeks and EXDATE lists/TZID', () => {
  const ics = ['BEGIN:VCALENDAR', 'BEGIN:VEVENT', 'UID:w1', 'SUMMARY:W', 'DTSTART:20260101T090000', 'DTEND:20260101T100000',
    'BEGIN:VALARM', 'TRIGGER:-P1W', 'END:VALARM',
    'EXDATE;TZID=Europe/Athens:20260108T090000,20260115T090000', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
  const ev = core.importICS(ics)[0];
  assert.equal(ev.reminder, 1440, 'P1W must be understood and clamped to the largest supported preset (1 day)');
  assert.equal(ev.exceptions.length, 2, 'comma-separated EXDATE with TZID must yield both exceptions');
});

test('ticket1/2: validateBackup preserves tombstones alongside events', () => {
  const out = core.validateBackup({ schemaVersion: core.SCHEMA_VERSION, events: [], settings: {}, tombstones: [{ id: 'z', updatedAt: iso(now), deleted: true }] });
  assert.ok(Array.isArray(out.tombstones) && out.tombstones.length === 1, 'tombstones must round-trip through backup validation');
});

test('ticket2/7: storage replaceAll is one transaction, refuses on snapshot failure, single emit; quarantine + persist + mirror', async () => {
  const src = await read(dir + 'storage.js');
  assert.match(src, /_txAll\(\['events', 'meta'/, 'clear+puts+settings must share ONE transaction');
  assert.doesNotMatch(src, /never block the write on snapshot failure/, 'snapshot failure must refuse the destructive write, not be swallowed');
  assert.match(src, /quarantine/, 'invalid records must be quarantined, not silently dropped');
  assert.match(src, /navigator\.storage\.persist\(\)/, 'storage must request persistence');
  assert.match(src, /tombstone/, 'storage must maintain tombstones');
  const mergeBody = src.slice(src.indexOf('async mergeEvents'), src.indexOf('snapshot() {'));
  assert.equal((mergeBody.match(/this\._emit\(\)/g) || []).length, 1, 'mergeEvents must emit once, not per event');
});

test('ticket6: sw prunes release caches to a bounded keep-set', async () => {
  const src = await read('sw.js');
  assert.match(src, /MAX_RELEASE_CACHES|keepVersions|orbit-keep/, 'sw must bound release caches');
  assert.doesNotMatch(src, /Keep all orbit-release-\* caches/, 'sw must no longer keep every release cache forever');
});

test('ticket11: boot validates activate target; Electron origin/navigate fail-closed', async () => {
  const boot = await read('boot.js');
  const act = boot.slice(boot.indexOf('activate: function'), boot.indexOf('rollback: function'));
  assert.match(act, /valid\(next\)/, 'activate must validate the requested version');
  const main = await read('native/desktop/main.cjs');
  assert.doesNotMatch(main, /if \(!url\) return true;/, 'isTrustedOrigin must not fail open on empty origin');
  const nav = main.slice(main.indexOf("will-navigate"), main.indexOf('isTrustedOrigin'));
  assert.doesNotMatch(nav, /url\.startsWith\('file:\/\/'\)\s*\|\|/, 'will-navigate must not allow arbitrary file://');
});

test('ticket3/12: LAN server bounded + socket-safe; download streams hash with cap/timeout; run-installer re-hashes', async () => {
  const main = await read('native/desktop/main.cjs');
  assert.match(main, /429/, 'sync server must rate-limit pending peers');
  assert.match(main, /syncPending\.size\s*>=|MAX_SYNC_PENDING/, 'sync server must cap pending');
  assert.match(main, /res\.destroyed|res\.writableFinished|res\.writable/, 'responses must guard dead sockets');
  assert.match(main, /remoteAddress/, 'session must bind to the first valid peer IP');
  assert.match(main, /hash\.update\(chunk\)|h\.update\(c\)/, 'download must hash incrementally, not readFileSync whole');
  const run = main.slice(main.indexOf('orbit:run-installer'), main.indexOf('orbit:reveal-file'));
  assert.match(run, /streamHash|createHash|sha256/, 'run-installer must re-hash before executing (TOCTOU)');
});

test('ticket4/5: Android receiver pins system installer; validateApk pins own signature + anti-downgrade', async () => {
  const java = await read('native/android/plugin/OrbitUpdaterPlugin.java');
  assert.match(java, /com\.android\.packageinstaller|com\.google\.android\.packageinstaller/, 'confirm intent must be pinned to the system installer');
  assert.doesNotMatch(java, /USER_ACTION_NOT_REQUIRED/, 'sideload must not bypass the user-action prompt');
  assert.match(java, /getSigningCertificateHistory|signingInfo|GET_SIGNING_CERTIFICATES/, 'validateApk must read the APK signing certs');
  assert.match(java, /compareTo|versionName[\s\S]{0,120}(<=|<)/, 'anti-downgrade on versionName must exist');
});

test('ticket13: CSP connect-src no longer trusts every GitHub Pages site', async () => {
  for (const p of [dir + 'index.html', 'index.html']) {
    const html = await read(p);
    assert.doesNotMatch(html, /connect-src[^"]*\*\.github\.io/, 'CSP must pin our own Pages origin, not *.github.io');
  }
});

test('Android plugin is structurally balanced (no duplicated/truncated tail)', async () => {
  const src = await read('native/android/plugin/OrbitUpdaterPlugin.java');
  let depth = 0, mode = null, closes = [];
  let line = 1;
  for (let i = 0; i < src.length; i++) {
    const c = src[i], nx = src[i + 1] || '';
    if (c === '\n') line++;
    if (mode === 'line') { if (c === '\n') mode = null; continue; }
    if (mode === 'block') { if (c === '*' && nx === '/') { mode = null; i++; } continue; }
    if (mode === 'str') { if (c === '\\') { i++; continue; } if (c === '"') mode = null; continue; }
    if (mode === 'char') { if (c === '\\') { i++; continue; } if (c === "'") mode = null; continue; }
    if (c === '/' && nx === '/') { mode = 'line'; i++; continue; }
    if (c === '/' && nx === '*') { mode = 'block'; i++; continue; }
    if (c === '"') { mode = 'str'; continue; }
    if (c === "'") { mode = 'char'; continue; }
    if (c === '{') depth++;
    if (c === '}') { depth--; if (depth === 0) closes.push(line); }
  }
  assert.equal(depth, 0, 'braces must balance');
  assert.equal(closes.length, 1, 'exactly one top-level class close (no duplicated tail)');
});
