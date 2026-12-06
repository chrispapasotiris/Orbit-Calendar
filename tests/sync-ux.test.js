import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import vm from 'node:vm';

const root = process.cwd();
const versions = JSON.parse(await readFile(join(root, 'versions.json'), 'utf8'));
const LATEST = versions.latest;
const rel = join(root, 'releases', LATEST);
const { createSyncPackage, openSyncPackage, ChunkCollector, codeCheck, CHUNK_SIZE, normalizeSyncCode } =
  await import(`../releases/${LATEST}/sync.js`);

const ev = n => Array.from({ length: n }, (_, i) => ({
  id: 'e' + i, title: 'Γεγονός ' + i, start: '2026-06-01T10:00', end: '2026-06-01T11:00', category: 'work',
}));

test('a package round-trips through the QR chunk collector', async () => {
  for (const n of [0, 1, 5, 30]) {
    const pkg = await createSyncPackage(ev(n), { deviceName: 'Orbit test' });
    const col = new ChunkCollector();
    let st = null;
    for (const c of pkg.chunks) st = col.add(c);
    assert.equal(st.complete, true, `${n} events must reassemble`);
    assert.equal(st.payload, pkg.payload);
    const opened = await openSyncPackage(st.payload, pkg.code);
    assert.equal(opened.count, n);
  }
});

test('REGRESSION: a wrong code is reported as a wrong code, not a corrupt package', async () => {
  const pkg = await createSyncPackage(ev(3));
  // A different, valid-shaped code must be identified precisely.
  const other = pkg.code === 'AAAA-2222' ? 'BBBB-3333' : 'AAAA-2222';
  await assert.rejects(() => openSyncPackage(pkg.payload, other), err => {
    assert.equal(err.code, 'bad-code');
    assert.match(err.message, /κωδικός δεν ταιριάζει/);
    return true;
  });
});

test('REGRESSION: a correct code with a damaged payload says the scan failed', async () => {
  const pkg = await createSyncPackage(ev(3));
  // Flip characters inside the ciphertext, keeping the envelope parseable.
  const raw = JSON.parse(Buffer.from(pkg.payload.slice('ORBIT1.'.length).replace(/-/g, '+').replace(/_/g, '/') + '==', 'base64').toString('utf8'));
  raw.ct = raw.ct.slice(0, -6) + (raw.ct.endsWith('AAAAAA') ? 'BBBBBB' : 'AAAAAA');
  const b64 = Buffer.from(JSON.stringify(raw), 'utf8').toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  await assert.rejects(() => openSyncPackage('ORBIT1.' + b64, pkg.code), err => {
    assert.equal(err.code, 'corrupt-payload');
    assert.match(err.message, /αλλοιωμένο/);
    return true;
  });
});

test('an empty code is rejected with a helpful prompt', async () => {
  const pkg = await createSyncPackage(ev(1));
  await assert.rejects(() => openSyncPackage(pkg.payload, '   '), /Βάλε τον κωδικό/);
});

test('code entry ignores case, spaces and the dash', async () => {
  const pkg = await createSyncPackage(ev(2));
  const variants = [pkg.code, pkg.code.toLowerCase(), pkg.code.replace('-', ''), ` ${pkg.code.toLowerCase()} `, pkg.code.replace('-', ' ')];
  for (const v of variants) {
    const r = await openSyncPackage(pkg.payload, v);
    assert.equal(r.count, 2, `variant ${JSON.stringify(v)} must work`);
  }
});

test('the code fingerprint is stable and code-specific', async () => {
  const salt = new Uint8Array([1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16]);
  const a = await codeCheck('ABCD-2345', salt);
  assert.equal(a, await codeCheck('abcd2345', salt));
  assert.notEqual(a, await codeCheck('ABCD-2346', salt));
  assert.ok(a.length >= 6);
});

test('generated codes never use the ambiguous I, O, 0, 1', async () => {
  for (let i = 0; i < 40; i++) {
    const pkg = await createSyncPackage([]);
    assert.match(pkg.code, /^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/);
    assert.equal(normalizeSyncCode(pkg.code).length, 8);
  }
});

test('REGRESSION: chunks are small enough for a phone camera to read reliably', async () => {
  // 900-char chunks produced ~100 QR modules rendered at 2px, which misread.
  assert.ok(CHUNK_SIZE <= 400, `CHUNK_SIZE is ${CHUNK_SIZE}`);
  const src = await readFile(join(rel, 'qrcode.min.js'), 'utf8');
  const ctx = {}; vm.createContext(ctx); vm.runInContext(src, ctx);
  const pkg = await createSyncPackage(ev(1));
  for (const chunk of pkg.chunks) {
    const o = ctx.qrcode(0, 'M'); o.addData(chunk); o.make();
    const n = o.getModuleCount();
    const cell = Math.max(4, Math.floor(360 / (n + 8)));
    assert.ok(cell >= 4, `module size ${cell}px must be at least 4px`);
    assert.ok(n <= 90, `${n} modules is too dense for reliable scanning`);
  }
});

test('QR: link uses H, chunks use M, larger modules and quiet zone', async () => {
  const app = await readFile(join(rel, 'app.js'), 'utf8');
  assert.match(app, /window\.qrcode\(0, ecc\)/);
  assert.match(app, /drawQR\(\$\('#syncLiveQR'\), link, \{ ecc: 'H', target: 560 \}\)/);
  assert.match(app, /drawQR\(\$\('#syncQR'\), pkg\.chunks\[idx\], \{ ecc: 'M', target: 560 \}\)/);
  assert.match(app, /Math\.max\(4, Math\.floor\(target \/ \(n \+ 8\)\)\)/);
  assert.match(app, /const quiet = cell \* 4;/);
  assert.match(app, /imageRendering = 'pixelated'/);
});

test('QR focus overlay is high-contrast, resizable, invertible and above toasts', async () => {
  const app = await readFile(join(rel, 'app.js'), 'utf8');
  const css = await readFile(join(rel, 'styles.css'), 'utf8');
  assert.match(app, /function openQrFocus/);
  assert.match(app, /id="qrFocusSize"/);
  assert.match(app, /id="qrFocusInvert"/);
  assert.match(app, /Αντίστροφα χρώματα/);
  assert.match(app, /Δεν αλλάζει τη φωτεινότητα του OS/);
  assert.match(css, /\.qr-focus\{position:fixed;inset:0;z-index:300/);
  assert.match(app, /inversionAttempts: 'attemptBoth'/);
  assert.match(app, /syncLiveFocus/);
  assert.match(app, /syncFocus/);
});

test('camera tuning is capability-gated and torch never blocks scanning', async () => {
  const app = await readFile(join(rel, 'app.js'), 'utf8');
  assert.match(app, /async function tuneQrCamera/);
  assert.ok(app.includes("caps.focusMode?.includes?.('continuous')"));
  assert.ok(app.includes("caps.exposureMode?.includes?.('continuous')"));
  assert.match(app, /function bindQrTorch/);
  assert.match(app, /button\.hidden = !caps\.torch/);
  assert.match(app, /Ο φακός δεν υποστηρίζεται εδώ/);
});

test('REGRESSION: stopping the camera releases the device, not just the tracks', async () => {
  const app = await readFile(join(rel, 'app.js'), 'utf8');
  const stop = app.split('function stopCam(')[1].split('\n  }')[0];
  // Leaving srcObject attached kept the Electron capture indicator green.
  assert.match(stop, /t\.stop\(\)/);
  assert.match(stop, /video\.srcObject = null/);
  assert.match(stop, /video\.pause\(\)/);
  assert.match(stop, /removeAttribute\('src'\)/);
  assert.match(stop, /notify/);
});

test('the camera cannot be opened twice and reports failures', async () => {
  const app = await readFile(join(rel, 'app.js'), 'utf8');
  assert.match(app, /if \(starting \|\| stream\) return;/);
  assert.match(app, /finally \{ starting = false; \}/);
  assert.match(app, /Η κάμερα δεν άνοιξε/);
  assert.match(app, /addEventListener\('ended'/);
  // Permission arriving after the dialog closed must not leak a live stream.
  assert.match(app, /if \(!document\.body\.contains\(video\)\)/);
});

test('the stop button gives feedback and reflects the camera state', async () => {
  const app = await readFile(join(rel, 'app.js'), 'utf8');
  assert.match(app, /\$\('#syncCamStop'\)\.onclick = \(\) => stopCam\(true\);/);
  assert.match(app, /\$\('#syncCamStop'\)\.disabled = true;/);
  assert.match(app, /Η κάμερα έκλεισε\./);
});

test('REGRESSION: single-chunk packages hide the dead QR arrow buttons', async () => {
  const app = await readFile(join(rel, 'app.js'), 'utf8');
  assert.match(app, /const multi = pkg\.chunks\.length > 1;/);
  assert.match(app, /b\.hidden = !multi;/);
  assert.match(app, /playBtn\.hidden = !multi;/);
  assert.match(app, /Ένα QR αρκεί/);
  // Manual navigation must pause autoplay so the QR does not change under you.
  assert.match(app, /b\.onclick = \(\) => \{ stopAuto\(\);/);
});

test('multi-chunk packages expose autoplay control and a clear counter', async () => {
  const app = await readFile(join(rel, 'app.js'), 'utf8');
  assert.match(app, /id="syncPlay"/);
  assert.match(app, /Αυτόματη εναλλαγή/);
  assert.match(app, /πρέπει να διαβάσει και τα/);
  const pkg = await createSyncPackage(ev(60));
  assert.ok(pkg.chunks.length > 1, 'a large calendar must still split into chunks');
});

test('the code field explains that the code changes each time', async () => {
  const app = await readFile(join(rel, 'app.js'), 'utf8');
  assert.match(app, /Ο κωδικός αλλάζει κάθε φορά που ανοίγει η Αποστολή/);
  assert.match(app, /autocapitalize="characters"/);
  assert.match(app, /e\.code === 'bad-code'/);
});

test('code fingerprint is as expensive as deriving the real key', async () => {
  const salt = new Uint8Array(16).fill(7);
  // Regression guard: a plain SHA-256 fingerprint let anyone holding the QR
  // brute-force the 2^40 code space offline in ~1 minute on a GPU, bypassing
  // PBKDF2 entirely. The check must cost a full KDF, like a decryption attempt.
  const t0 = performance.now();
  await codeCheck('ABCD-2345', salt);
  const checkMs = performance.now() - t0;
  const t1 = performance.now();
  await createSyncPackage(ev(1));
  const pkgMs = performance.now() - t1;
  assert.ok(checkMs > 1, `fingerprint too cheap (${checkMs.toFixed(2)}ms) — cheap hash reintroduced?`);
  assert.ok(checkMs > pkgMs / 6, 'fingerprint must not be dramatically cheaper than building a package');
});

test('code fingerprint is deterministic and salt-bound', async () => {
  const a = new Uint8Array(16).fill(1), b = new Uint8Array(16).fill(2);
  const one = await codeCheck('ABCD-2345', a);
  assert.equal(one, await codeCheck('ABCD-2345', a));
  assert.notEqual(one, await codeCheck('ABCD-2345', b));
  assert.notEqual(one, await codeCheck('ABCD-2346', a));
});

test('a wrong code still reports bad-code, not corrupt-payload', async () => {
  const pkg = await createSyncPackage(ev(2));
  const wrong = pkg.code === 'AAAA-2222' ? 'BBBB-3333' : 'AAAA-2222';
  await assert.rejects(() => openSyncPackage(pkg.payload, wrong), e => e.code === 'bad-code');
});
