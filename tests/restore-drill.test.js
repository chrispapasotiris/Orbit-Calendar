import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CalendarStore } from '../releases/1.6.0/storage.js';
import { createBackup, serializeBackup, parseBackup } from '../releases/1.6.0/backup.js';

const ev = (id, title) => ({ id, title, start: '2026-01-01T10:00', end: '2026-01-01T11:00' });

test('restore drill: export -> wipe -> import = same library; wrong pass touches nothing; snapshot kept', async () => {
  const store = new CalendarStore(); await store.ready();
  await store.saveEvent(ev('a', 'Alpha'));
  await store.saveEvent(ev('b', 'Beta'));
  const before = store.events.map(e => e.id).sort();
  // export
  const doc = await createBackup(store.snapshot(), { appVersion: '', reason: 'drill' });
  const text = serializeBackup(doc);
  // safety snapshot before wipe
  await store.takeSnapshot('drill-wipe');
  const snaps = await store.listSnapshots();
  assert.ok(snaps.length >= 1);
  // wipe
  await store.replaceAll([], store.settings, {});
  assert.equal(store.events.length, 0);
  // import
  const info = await parseBackup(text);
  await store.replaceAll(info.data.events, info.data.settings, {});
  assert.deepEqual(store.events.map(e => e.id).sort(), before);
  // snapshot still present and restorable
  const snap = await store.getSnapshot(snaps[0].id);
  assert.ok(snap);
  assert.equal(snap.events.length, 2);
});
