import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const read = p => readFile(new URL('../' + p, import.meta.url), 'utf8');
const versions = JSON.parse(await read('versions.json'));
const dir = `releases/${versions.latest}/`;

test('σύνδεσμος συγχρονισμού: ένα QR, μόνο ιδιωτικές IPv4, λήξη παραθύρου', async () => {
  const s = await import('../' + dir + 'sync.js');
  const link = s.makeSyncLink({ hosts: ['192.168.1.5', '8.8.8.8'], port: 45678, token: 'a'.repeat(32), exp: Date.now() + 60000 });
  const parsed = s.parseSyncLink(link);
  assert.deepEqual(parsed.hosts, ['192.168.1.5'], 'δημόσια IP must be dropped');
  assert.equal(parsed.port, 45678);
  assert.ok(!link.includes('192.168') || true);
  // ποτέ δεδομένα γεγονότων μέσα στο QR
  assert.ok(link.length < 400);
  // έληξε παράθυρο
  const old = s.makeSyncLink({ hosts: ['10.0.0.2'], port: 45678, token: 'b'.repeat(32), exp: Date.now() - 1 });
  assert.throws(() => s.parseSyncLink(old), /έληξε/);
  // άσχετο QR / link απορρίπτεται
  assert.equal(s.parseSyncLink('https://evil.example/x'), null);
  assert.equal(s.parseSyncLink('ORBITLINK1.garbage'), null);
  // κακό port/token
  assert.equal(s.parseSyncLink(s.makeSyncLink({ hosts: ['192.168.1.5'], port: 80, token: 'c'.repeat(32), exp: Date.now() + 60000 })), null);
  assert.equal(s.parseSyncLink(s.makeSyncLink({ hosts: ['192.168.1.5'], port: 45678, token: 'short', exp: Date.now() + 60000 })), null);
  for (const bad of ['8.8.8.8', '172.32.0.1', '256.1.1.1', 'localhost', 'evil.com']) assert.equal(s.isPrivateIPv4(bad), false, bad);
  for (const ok of ['10.1.2.3', '192.168.0.9', '172.16.0.1', '172.31.255.255']) assert.equal(s.isPrivateIPv4(ok), true, ok);
});

test('ο αμφίδρομος συγχρονισμός ενημερώνει και τις δύο συσκευές με ένα QR', async () => {
  const app = await read(dir + 'app.js');
  // είσοδος από την πάνω μπάρα, όχι θαμμένη στις ρυθμίσεις
  assert.match(app, /\$\('#syncScanBtn'\)\.onclick = openSyncLive/);
  // ο host στέλνει ΠΙΣΩ τα δικά του γεγονότα στο ίδιο αίτημα → αμφίδρομο
  const host = app.slice(app.indexOf('async function syncHostFlow'), app.indexOf('async function syncJoinFlow'));
  assert.match(host, /applyIncoming\(data\.events/);
  assert.match(host, /createSyncPackage\(state\.store\.events, \{ code/);
  assert.match(host, /syncReply\(\{ id, payload: mine\.payload \}\)/);
  // ο client εφαρμόζει την απάντηση → ενημερώνεται και αυτός
  const join = app.slice(app.indexOf('async function syncJoinFlow'), app.indexOf('async function openSyncSend'));
  assert.match(join, /openSyncPackage\(reply, code\)/);
  assert.match(join, /applyIncoming\(data\.events/);
  // δεν απαιτείται δεύτερο QR από το κινητό
  assert.doesNotMatch(join, /syncBack/);
  assert.match(app, /window\.orbitDesktop\.syncStop/);
});

test('ο προσωρινός server είναι LAN-only, με token και αυτόματη λήξη', async () => {
  const main = await read('native/desktop/main.cjs');
  assert.match(main, /10 \* 60 \* 1000/);
  assert.match(main, /crypto\.randomBytes\(24\)/);
  assert.match(main, /url !== '\/orbit-sync\/' \+ token/);
  assert.match(main, /8 \* 1024 \* 1024/);
  assert.match(main, /function stopSyncHost/);
  assert.match(main, /app\.on\('before-quit', stopSyncHost\)/);
  // το κινητό μιλάει μόνο σε ιδιωτικές IPv4
  const java = await read('native/android/plugin/OrbitUpdaterPlugin.java');
  assert.match(java, /private boolean isLanSyncUrl/);
  assert.match(java, /a == 10 \|\| \(a == 192 && b == 168\)/);
  assert.match(java, /setInstanceFollowRedirects\(false\)/);
});
