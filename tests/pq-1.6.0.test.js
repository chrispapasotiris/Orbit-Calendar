import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dsaKeypair, dsaSign, dsaVerify, verifySums, sealV2, openAny, sealWithKey, openWithKey, pairInit, pairRespond, pairFinish } from '../releases/1.6.0/pq.js';
import { sealSyncKey, openSyncKey, parseV2 } from '../releases/1.6.0/sync.js';
import { sealBackup, isEncryptedBackup, openBackupEnvelope } from '../releases/1.6.0/backup.js';
import { createBackup, serializeBackup, parseBackup } from '../releases/1.6.0/backup.js';

test('ML-DSA-65 sign/verify + tamper rejected', async () => {
  const kp = await dsaKeypair();
  const sig = await dsaSign(kp.sk, 'SHA256SUMS body');
  assert.equal(await dsaVerify(kp.vk, 'SHA256SUMS body', sig), true);
  assert.equal(await dsaVerify(kp.vk, 'SHA256SUMS body!', sig), false);
});
test('verifySums fail-closed on missing/invalid signature', async () => {
  const kp = await dsaKeypair();
  const sums = 'abc  file.apk\n';
  const sig = await dsaSign(kp.sk, sums);
  assert.equal(await verifySums(sums, sig, kp.vk), true);
  assert.equal(await verifySums(sums, '', kp.vk), false);
  assert.equal(await verifySums(sums, sig, ''), false);
  assert.equal(await verifySums(sums, 'bm90LWEtc2ln', kp.vk), false);
});
test('Argon2id envelope v2 roundtrip + wrong pass rejected + v1/plain still open', async () => {
  const doc = { app: 'Orbit Calendar', events: [] };
  const sealed = await sealV2(JSON.stringify(doc), 'κωδικός');
  assert.equal(JSON.parse(sealed).enc, 2);
  assert.equal(JSON.parse(sealed).kdf, 'argon2id');
  assert.equal(await openAny(sealed, 'κωδικός'), JSON.stringify(doc));
  await assert.rejects(() => openAny(sealed, 'λάθος'));
  assert.equal(await openAny(JSON.stringify(doc), 'x'), JSON.stringify(doc)); // plain passthrough
});
test('hybrid ML-KEM+X25519 pairing yields same key both sides', async () => {
  const init = await pairInit();
  const resp = await pairRespond(init);
  const key = await pairFinish(init, resp);
  assert.equal(key, resp.key);
  const sealed = await sealWithKey('{"a":1}', key);
  assert.equal(await openWithKey(sealed, key), '{"a":1}');
  await assert.rejects(() => openWithKey(sealed, resp.key.slice(0, -2) + 'AA'));
});
test('PQ LAN sync key-sealed roundtrip + parseV2', async () => {
  const init = await pairInit(); const resp = await pairRespond(init); const key = await pairFinish(init, resp);
  const ev = { id: 'x', title: 't', start: '2026-01-01T10:00', end: '2026-01-01T11:00' };
  const payload = await sealSyncKey([ev], [], key, 'test');
  const d = await openSyncKey(payload, key);
  assert.equal(d.events[0].id, 'x');
  assert.ok(parseV2(JSON.stringify({ v: 2, hello: {} })));
  assert.equal(parseV2('ORBIT1.xxx'), null);
});
test('backup v2 seal -> detect -> open -> parse equals original', async () => {
  const snap = { app: 'Orbit Calendar', schemaVersion: 1, exportedAt: new Date().toISOString(), events: [], settings: {} };
  const doc = await createBackup(snap, { appVersion: '', reason: 'drill' });
  const sealed = await sealBackup(doc, 'pass');
  assert.equal(isEncryptedBackup(sealed), true);
  assert.equal(isEncryptedBackup(serializeBackup(doc)), false);
  const opened = await openBackupEnvelope(sealed, 'pass');
  const info = await parseBackup(opened);
  assert.equal(info.count, 0);
  await assert.rejects(() => openBackupEnvelope(sealed, 'wrong'));
});

test('the agent-generated (burned) signing key is never shipped; keygen is local-only', async () => {
  const burned = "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";
  for (const p of ['../release-vk.json', '../releases/1.6.0/release-vk.json']) {
    const txt = readFileSync(new URL(p, import.meta.url), 'utf8');
    assert.ok(!txt.includes(burned), 'burned vk present in ' + p);
  }
  const gen = readFileSync(new URL('../scripts/gen-update-key.mjs', import.meta.url), 'utf8');
  assert.match(gen, /dsaKeypair/);
  assert.match(gen, /NEVER commit/);
  // fail-closed until the user generates a real key locally
  assert.equal(await verifySums('x  y\n', 'c2ln', null), false);
});
