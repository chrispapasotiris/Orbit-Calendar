/* Orbit Sync 1.0 — serverless, encrypted, expiring sync packages.
 * No URLs are opened from QR content. QR text is only accepted with the
 * ORBIT1 prefix, then authenticated/decrypted with a short human code.
 * AES-256-GCM + PBKDF2-SHA256. Optional gzip when CompressionStream exists.
 */
import { normalizeEvent } from './core.js';

export const SYNC_PREFIX = 'ORBIT1';
export const SYNC_TTL_MS = 10 * 60 * 1000;
export const CHUNK_SIZE = 360;
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

const enc = new TextEncoder();
const dec = new TextDecoder();
const subtle = () => (globalThis.crypto?.subtle || null);
const rand = n => { const a = new Uint8Array(n); globalThis.crypto.getRandomValues(a); return a; };

export function b64uEncode(bytes) {
  let s = ''; for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}
export function b64uDecode(str) {
  const s = String(str).replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(s + '='.repeat((4 - s.length % 4) % 4));
  const out = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
export function generateSyncCode(len = 8) {
  const a = rand(len); let s = ''; for (const b of a) s += CODE_ALPHABET[b % CODE_ALPHABET.length];
  return s.slice(0, 4) + '-' + s.slice(4);
}
export function normalizeSyncCode(code) { return String(code || '').toUpperCase().replace(/[^A-Z2-9]/g, ''); }

/** Short, non-reversible fingerprint of (salt, code).
 *  Lets us tell "wrong code" apart from "the QR was misread/corrupted",
 *  which previously both surfaced as the same misleading message. */
export async function codeCheck(code, salt) {
  const s = subtle(); if (!s) return '';
  // MUST cost the same as deriving the real key. A plain SHA-256 here would let
  // anyone who photographs the QR brute-force the 2^40 code space with cheap
  // hashes (~1 minute on a GPU), completely bypassing PBKDF2 and reading every
  // event. Deriving through the same 150k-iteration KDF makes each guess as
  // expensive as a real decryption attempt.
  const bits = await deriveBits(code, salt);
  // Domain-separated from the AES key so the fingerprint can never leak it.
  const digest = new Uint8Array(await s.digest('SHA-256', concat(enc.encode('orbit-code-check-v2'), bits)));
  return b64uEncode(digest.slice(0, 6));
}

function concat(a, b) {
  const out = new Uint8Array(a.length + b.length);
  out.set(a, 0); out.set(b, a.length);
  return out;
}

/** Raw PBKDF2 output; the single expensive step behind both the key and the check. */
async function deriveBits(code, salt) {
  const s = subtle(); if (!s) throw new Error('Το Web Crypto δεν υποστηρίζεται σε αυτό το περιβάλλον.');
  const base = await s.importKey('raw', enc.encode(normalizeSyncCode(code)), 'PBKDF2', false, ['deriveBits']);
  return new Uint8Array(await s.deriveBits({ name: 'PBKDF2', salt, iterations: 150000, hash: 'SHA-256' }, base, 256));
}

async function deriveKey(code, salt) {
  const s = subtle(); if (!s) throw new Error('Το Web Crypto δεν υποστηρίζεται σε αυτό το περιβάλλον.');
  const base = await s.importKey('raw', enc.encode(normalizeSyncCode(code)), 'PBKDF2', false, ['deriveKey']);
  return s.deriveKey({ name: 'PBKDF2', salt, iterations: 150000, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
async function compress(bytes) {
  if (typeof CompressionStream === 'undefined') return { enc: 'raw', bytes };
  const cs = new CompressionStream('gzip');
  const stream = new Blob([bytes]).stream().pipeThrough(cs);
  const buf = await new Response(stream).arrayBuffer();
  return { enc: 'gzip', bytes: new Uint8Array(buf) };
}
/** Ανώτατο μέγεθος αποσυμπιεσμένου πακέτου.
 *
 *  Χωρίς όριο, ένα QR/αρχείο ~200 KB μπορεί να αποσυμπιεστεί σε εκατοντάδες MB
 *  (gzip bomb) και να σκοτώσει την εφαρμογή σε κινητό με λίγη μνήμη. Το όριο
 *  μπαίνει ΚΑΤΑ τη διάρκεια της αποσυμπίεσης, όχι μετά — αλλιώς η μνήμη έχει
 *  ήδη γεμίσει. 32 MB αρκούν για πολλές χιλιάδες γεγονότα. */
export const MAX_SYNC_PLAIN_BYTES = 32 * 1024 * 1024;
/** Ανώτατο μέγεθος εισερχόμενου payload, πριν καν το αποκρυπτογραφήσουμε. */
export const MAX_SYNC_PAYLOAD_CHARS = 8 * 1024 * 1024;
/** Ίδιο όριο με το backup, ώστε οι δύο δίοδοι εισαγωγής να είναι συνεπείς. */
export const MAX_SYNC_EVENTS = 20000;

async function decompress(bytes, encoding) {
  if (encoding === 'raw') {
    if (bytes.length > MAX_SYNC_PLAIN_BYTES) throw new Error('Το πακέτο συγχρονισμού είναι υπερβολικά μεγάλο.');
    return bytes;
  }
  if (typeof DecompressionStream === 'undefined') throw new Error('Το αρχείο απαιτεί gzip αποσυμπίεση.');
  const ds = new DecompressionStream('gzip');
  const stream = new Blob([bytes]).stream().pipeThrough(ds);
  const reader = stream.getReader();
  const parts = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.length;
      // Έλεγχος σε κάθε κομμάτι: σταματάμε πριν γεμίσει η μνήμη.
      if (total > MAX_SYNC_PLAIN_BYTES) {
        throw new Error('Το πακέτο συγχρονισμού είναι υπερβολικά μεγάλο μετά την αποσυμπίεση. Η αποστολή μπορεί να είναι κακόβουλη.');
      }
      parts.push(value);
    }
  } finally {
    try { await reader.cancel(); } catch { /* ignore */ }
  }
  const out = new Uint8Array(total);
  let off = 0;
  for (const p of parts) { out.set(p, off); off += p.length; }
  return out;
}

/** Create an encrypted sync payload plus the human code that unlocks it. */
export async function createSyncPackage(events, { ttlMs = SYNC_TTL_MS, deviceName = '', code: fixedCode = '', tombstones = [] } = {}) {
  const clean = events.map(normalizeEvent);
  const tombs = (Array.isArray(tombstones) ? tombstones : []).filter(t => t && t.id).map(t => ({ id: String(t.id), updatedAt: t.updatedAt, deleted: true }));
  const code = fixedCode ? normalizeSyncCode(fixedCode) : generateSyncCode();
  const salt = rand(16), iv = rand(12);
  const now = Date.now();
  const plaintext = enc.encode(JSON.stringify({ app: 'orbit', v: 1, iat: now, exp: now + ttlMs, device: String(deviceName).slice(0, 60), events: clean, tombstones: tombs }));
  const packed = await compress(plaintext);
  const key = await deriveKey(code, salt);
  const ct = new Uint8Array(await subtle().encrypt({ name: 'AES-GCM', iv }, key, packed.bytes));
  const envelope = { v: 1, alg: 'A256GCM', enc: packed.enc, iat: now, exp: now + ttlMs, salt: b64uEncode(salt), iv: b64uEncode(iv), ct: b64uEncode(ct), count: clean.length, check: await codeCheck(code, salt) };
  const payload = SYNC_PREFIX + '.' + b64uEncode(enc.encode(JSON.stringify(envelope)));
  return { code, payload, expiresAt: now + ttlMs, count: clean.length, chunks: chunkPayload(payload) };
}

export function chunkPayload(payload, size = CHUNK_SIZE) {
  const id = b64uEncode(rand(6));
  const parts = []; for (let i = 0; i < payload.length; i += size) parts.push(payload.slice(i, i + size));
  return parts.map((data, i) => `${SYNC_PREFIX}:${id}:${i + 1}/${parts.length}:${data}`);
}
export function parseSyncChunk(text) {
  const m = /^ORBIT1:([A-Za-z0-9_-]+):(\d+)\/(\d+):([\s\S]+)$/.exec(String(text || '').trim());
  if (!m) return null;
  const index = +m[2], total = +m[3];
  if (index < 1 || total < 1 || index > total || total > 512) return null;
  return { id: m[1], index, total, data: m[4] };
}
export class ChunkCollector {
  constructor() { this.sessions = new Map(); }
  add(text) {
    const c = parseSyncChunk(text); if (!c) return null;
    // Bound memory: drop stale/extra sessions so endless scanning cannot grow unbounded.
    const cutoff = Date.now() - 15 * 60 * 1000;
    for (const [k, v] of this.sessions) if (v.createdAt < cutoff) this.sessions.delete(k);
    if (this.sessions.size >= 8 && !this.sessions.has(c.id)) {
      const oldest = [...this.sessions.entries()].sort((a, b) => a[1].createdAt - b[1].createdAt)[0];
      if (oldest) this.sessions.delete(oldest[0]);
    }
    let s = this.sessions.get(c.id);
    if (!s || s.total !== c.total) { s = { total: c.total, parts: new Map(), createdAt: Date.now() }; this.sessions.set(c.id, s); }
    s.parts.set(c.index, c.data);
    if (s.parts.size === s.total) {
      let payload = ''; for (let i = 1; i <= s.total; i++) payload += s.parts.get(i) || '';
      this.sessions.delete(c.id);
      return { complete: true, payload, received: s.total, total: s.total };
    }
    return { complete: false, received: s.parts.size, total: s.total };
  }
}

/** Decrypt + validate a sync payload. Throws on bad code, expiry, tampering. */
export async function openSyncPackage(payload, code) {
  const raw = String(payload || '').trim();
  if (!raw.startsWith(SYNC_PREFIX + '.')) throw new Error('Δεν είναι έγκυρο πακέτο Orbit Sync.');
  if (raw.length > MAX_SYNC_PAYLOAD_CHARS) throw new Error('Το πακέτο συγχρονισμού είναι υπερβολικά μεγάλο.');
  let envelope;
  try { envelope = JSON.parse(dec.decode(b64uDecode(raw.slice(SYNC_PREFIX.length + 1)))); }
  catch { throw new Error('Κατεστραμμένο πακέτο συγχρονισμού.'); }
  if (envelope.v !== 1 || envelope.alg !== 'A256GCM') throw new Error('Άγνωστη μορφή πακέτου.');
  if (Date.now() > Number(envelope.exp)) throw new Error('Το πακέτο συγχρονισμού έχει λήξει. Δημιούργησε νέο QR.');
  const salt = b64uDecode(envelope.salt), iv = b64uDecode(envelope.iv), ct = b64uDecode(envelope.ct);
  if (!normalizeSyncCode(code)) throw new Error('Βάλε τον κωδικό που δείχνει η άλλη συσκευή.');
  // Verify the code independently of decryption, so the message is accurate.
  if (envelope.check) {
    const actual = await codeCheck(code, salt);
    if (actual !== envelope.check) {
      const e = new Error('Ο κωδικός δεν ταιριάζει με αυτό το πακέτο. Έλεγξε τα γράμματα/ψηφία — προσοχή: δεν χρησιμοποιούνται I, O, 0 και 1. Αν η άλλη συσκευή ξανάνοιξε την Αποστολή, ο κωδικός άλλαξε.');
      e.code = 'bad-code';
      throw e;
    }
  }
  const key = await deriveKey(code, salt);
  let packed;
  try { packed = new Uint8Array(await subtle().decrypt({ name: 'AES-GCM', iv }, key, ct)); }
  catch {
    const e = new Error('Ο κωδικός είναι σωστός αλλά το πακέτο είναι αλλοιωμένο — μάλλον το QR διαβάστηκε ελλιπώς. Ξανασκάναρε ή χρησιμοποίησε «Αρχείο για PC».');
    e.code = 'corrupt-payload';
    throw e;
  }
  const plain = await decompress(packed, envelope.enc);
  let data; try { data = JSON.parse(dec.decode(plain)); } catch { throw new Error('Μη αναγνώσιμα δεδομένα συγχρονισμού.'); }
  if (data.app !== 'orbit' || !Array.isArray(data.events)) throw new Error('Μη έγκυρα δεδομένα Orbit.');
  if (Date.now() > Number(data.exp)) throw new Error('Το πακέτο συγχρονισμού έχει λήξει.');
  // Το backup έχει όριο 20000· το sync δεν είχε, άρα μια συσκευή μπορούσε να
  // στείλει απεριόριστα γεγονότα και να γεμίσει τη μνήμη/αποθήκη της άλλης.
  if (data.events.length > MAX_SYNC_EVENTS) throw new Error('Το πακέτο συγχρονισμού περιέχει υπερβολικά πολλά γεγονότα.');
  const events = data.events.map(normalizeEvent);
  const tombstones = (Array.isArray(data.tombstones) ? data.tombstones : []).filter(t => t && t.id).map(t => ({ id: String(t.id), updatedAt: t.updatedAt, deleted: true }));
  return { events, tombstones, createdAt: data.iat, expiresAt: data.exp, device: data.device || '', count: events.length };
}

/** Merge strategy: newer updatedAt wins; tombstones suppress resurrection. */
export function planMerge(existing, incoming, tombstones = {}) {
  const byId = new Map(existing.map(e => [e.id, e]));
  const tombMap = tombstones instanceof Map ? tombstones : new Map(Object.entries(tombstones || {}));
  const stamp = e => new Date(e && e.updatedAt ? e.updatedAt : 0).getTime() || 0;
  const toSave = []; const toRemove = []; const newTombs = [];
  let added = 0, updated = 0, skipped = 0, deleted = 0;
  for (const e of incoming) {
    const old = byId.get(e.id);
    const tomb = tombMap.get(e.id);
    const es = stamp(e), os = old ? stamp(old) : -1, ts = tomb ? stamp(tomb) : -1;
    if (e.deleted) {
      if (es > ts) newTombs.push({ id: e.id, updatedAt: e.updatedAt, deleted: true });
      if (old && es > os) { toRemove.push(e.id); deleted++; } else skipped++;
      continue;
    }
    if (tomb && ts >= es) { skipped++; continue; } // never resurrect an older-or-equal delete
    if (!old) { toSave.push(e); added++; }
    else if (es > os) { toSave.push(e); updated++; }
    else skipped++;
  }
  return { toSave, toRemove, tombstones: newTombs, added, updated, skipped, deleted };
}

// ---------- Live two-way sync (LAN, one QR, one code, 10-minute window) ----------
export const LINK_PREFIX = 'ORBITLINK1';
/** Μικρό QR που περιέχει ΜΟΝΟ τη διεύθυνση σύνδεσης — ποτέ δεδομένα γεγονότων. */
export function makeSyncLink({ hosts, port, token, exp }) {
  const obj = { v: 1, h: hosts, p: port, t: token, e: exp };
  return LINK_PREFIX + '.' + b64uEncode(enc.encode(JSON.stringify(obj)));
}
/** Δέχεται μόνο ιδιωτικές IPv4 — ποτέ δημόσιο internet host. */
export function parseSyncLink(text) {
  const raw = String(text || '').trim();
  if (!raw.startsWith(LINK_PREFIX + '.')) return null;
  let o;
  try { o = JSON.parse(dec.decode(b64uDecode(raw.slice(LINK_PREFIX.length + 1)))); } catch { return null; }
  if (o?.v !== 1 || !Array.isArray(o.h) || !Number.isInteger(o.p) || typeof o.t !== 'string') return null;
  if (Date.now() > Number(o.e)) throw new Error('Το παράθυρο συγχρονισμού έληξε. Άνοιξε νέο QR στον υπολογιστή.');
  const hosts = o.h.filter(h => isPrivateIPv4(h));
  if (!hosts.length || o.p < 1024 || o.p > 65535 || !/^[A-Za-z0-9_-]{16,64}$/.test(o.t)) return null;
  return { hosts, port: o.p, token: o.t, exp: Number(o.e) };
}
export function isPrivateIPv4(h) {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(String(h || ''));
  if (!m) return false;
  const n = m.slice(1).map(Number);
  if (n.some(x => x > 255)) return false;
  return n[0] === 10 || (n[0] === 192 && n[1] === 168) || (n[0] === 172 && n[1] >= 16 && n[1] <= 31);
}

// ---- 1.6.0: post-quantum LAN sync (ML-KEM-768 + X25519 hybrid) ----
// The LAN relay forwards opaque strings, so the PQ handshake lives in the JS layer:
//   mobile -> {v:2, hello:{kemEk,xPk}}           desktop -> {v:2, ct, xPk}
//   mobile -> {v:2, payload: sealWithKey(...)}   desktop -> sealWithKey(merged, key)
// Both directions are encrypted with the hybrid key SHA256(x25519 || mlkem); if one
// primitive falls, the other still holds. v1 (code/PBKDF2) remains as fallback.
import { sealWithKey, openWithKey, pairInit, pairRespond, pairFinish } from './pq.js';
export const SYNC_V2 = 2;
export { pairInit, pairRespond, pairFinish };
export async function sealSyncKey(events, tombstones, key, deviceName = '') {
  const json = JSON.stringify({ app: 'orbit', v: 2, device: String(deviceName).slice(0, 60), events: events.map(normalizeEvent), tombstones: (tombstones || []).filter(t => t && t.id) });
  return sealWithKey(json, key);
}
export async function openSyncKey(payload, key) {
  const json = await openWithKey(payload, key);
  let d; try { d = JSON.parse(json); } catch { throw new Error('Μη αναγνώσιμα δεδομένα συγχρονισμού (PQ).'); }
  if (d.app !== 'orbit' || !Array.isArray(d.events)) throw new Error('Μη έγκυρα δεδομένα Orbit (PQ).');
  return d;
}
export function parseV2(text) { try { const o = JSON.parse(text); return o && o.v === 2 ? o : null; } catch { return null; } }
