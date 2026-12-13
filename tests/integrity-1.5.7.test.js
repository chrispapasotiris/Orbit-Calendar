import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const S = readFileSync(new URL('../releases/1.5.7/storage.js', import.meta.url), 'utf8');
const A = readFileSync(new URL('../releases/1.5.7/app.js', import.meta.url), 'utf8');
const R = readFileSync(new URL('../README.md', import.meta.url), 'utf8');
const N = readFileSync(new URL('../NATIVE.md', import.meta.url), 'utf8');

test('1.5.7 deleteEvent is atomic (events+tombstones one tx) and refuses on failure', () => {
  const m = /async deleteEvent\(id\) \{[\s\S]*?\n  \}/.exec(S);
  assert.ok(m, 'deleteEvent present');
  assert.match(m[0], /_txAll\(\['events', 'tombstones'\], 'readwrite'/);
  assert.doesNotMatch(m[0], /catch/); // no swallow -> throws -> refuse
});
test('1.5.7 no in-memory-only tombstone write (_putTombstone swallow removed)', () => {
  assert.doesNotMatch(S, /async _putTombstone/);
});
test('1.5.7 quarantine has a recovery path', () => {
  for (const fn of ['listQuarantine', 'restoreQuarantine', 'discardQuarantine', 'exportQuarantine']) assert.match(S, new RegExp('async ' + fn + '\\(|' + fn + '\\('), fn);
  assert.match(A, /function openQuarantine/);
  assert.match(A, /data-qrestore/);
});
test('1.5.7 boot quarantine toast is not duplicated', () => {
  const n = (A.match(/κρατήθηκαν σε καραντίνα/g) || []).length;
  assert.equal(n, 1);
});
test('1.5.7 TTL + clean-install rollback limits documented', () => {
  assert.match(R, /TTL tombstones 90 ημέρες/);
  assert.match(R, /καθαρή εγκατάσταση/);
  assert.match(S, /TOMBSTONE_TTL_DAYS = 90/);
});
test('1.5.7 NATIVE.md no debug/release contradiction', () => {
  assert.doesNotMatch(N, /προς το παρόν είναι \*\*debug\*\*/);
  assert.match(N, /release-signed/);
});
test('1.5.7 storage keeps the full CalendarStore API used by app.js', () => {
  for (const fn of ['saveSettings', 'getEvent', 'takeSnapshot', 'getSnapshot', 'deleteSnapshot', 'listSnapshots', 'replaceAll', 'mergeEvents', 'saveEvent', 'deleteEvent']) assert.match(S, new RegExp(fn + '\\('), fn);
  assert.match(S, /this\.settings = normalizeSettings/);
});
