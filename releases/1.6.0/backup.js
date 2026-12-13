/* Orbit backup format + verification.
 *
 * Why this module exists: the old "backup" was a bare JSON blob handed to a
 * browser download. On Android WebView that download is frequently blocked in
 * silence, so the user got a success toast and no file. A backup you cannot
 * find is not a backup.
 *
 * This module makes a backup a *verifiable document*: it carries its own
 * SHA-256 checksum, the app version that wrote it, and an explicit event count.
 * Saving is done by files.js through a real platform API, and the bytes are
 * read back and re-hashed before we ever claim success.
 */
import { validateBackup, SCHEMA_VERSION } from './core.js';

export const BACKUP_KIND = 'orbit-backup';
export const BACKUP_VERSION = 1;

/** Stable, order-independent payload used for the checksum. */
function checksumPayload(doc) {
  return JSON.stringify({
    kind: doc.kind,
    backupVersion: doc.backupVersion,
    schemaVersion: doc.schemaVersion,
    appVersion: doc.appVersion,
    exportedAt: doc.exportedAt,
    reason: doc.reason,
    events: doc.events,
    settings: doc.settings,
  });
}

async function sha256Hex(text) {
  const bytes = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, '0')).join('');
}

/** Build a signed-by-checksum backup document from a store snapshot. */
export async function createBackup(snapshot, { appVersion = '', reason = 'manual' } = {}) {
  const clean = validateBackup(snapshot);
  const doc = {
    app: 'Orbit Calendar',
    kind: BACKUP_KIND,
    backupVersion: BACKUP_VERSION,
    schemaVersion: SCHEMA_VERSION,
    appVersion: String(appVersion || ''),
    exportedAt: new Date().toISOString(),
    reason: String(reason || 'manual').slice(0, 40),
    events: clean.events,
    settings: clean.settings,
  };
  doc.counts = { events: clean.events.length };
  doc.checksum = 'sha256-' + await sha256Hex(checksumPayload(doc));
  return doc;
}

export function serializeBackup(doc) { return JSON.stringify(doc, null, 2); }
// 1.6.0: Argon2id envelope v2 (v1 PBKDF2 + plain still open via openAny).
import { sealV2, openAny } from './pq.js';
export async function sealBackup(doc, pass) { return sealV2(serializeBackup(doc), pass); }
export async function openBackupEnvelope(text, pass) { return openAny(text, pass); }
export function isEncryptedBackup(text) { try { const o = JSON.parse(text); return !!(o && o.enc !== undefined && !Array.isArray(o.events)); } catch { return false; } }

/**
 * Parse + verify a backup file.
 * Accepts the new checksummed format and legacy plain snapshots (which have no
 * checksum), but reports which one it got so the UI can warn honestly.
 * Throws with a human-readable Greek message on any problem.
 */
export async function parseBackup(text) {
  let raw;
  try { raw = JSON.parse(text); } catch { throw new Error('Το αρχείο δεν είναι έγκυρο JSON.'); }
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.events)) {
    throw new Error('Το αρχείο δεν είναι backup του Orbit.');
  }
  const data = validateBackup(raw);
  const isOrbitBackup = raw.kind === BACKUP_KIND;
  if (isOrbitBackup && raw.checksum) {
    const actual = 'sha256-' + await sha256Hex(checksumPayload(raw));
    if (actual !== raw.checksum) {
      throw new Error('Το backup είναι κατεστραμμένο: το checksum δεν ταιριάζει. Μην το εισάγεις· χρησιμοποίησε άλλο αντίγραφο.');
    }
  }
  if (isOrbitBackup && raw.counts && Number(raw.counts.events) !== data.events.length) {
    throw new Error('Το backup είναι κατεστραμμένο: ο αριθμός γεγονότων δεν ταιριάζει με την επικεφαλίδα.');
  }
  return {
    data,
    verified: !!(isOrbitBackup && raw.checksum),
    legacy: !isOrbitBackup,
    appVersion: String(raw.appVersion || ''),
    exportedAt: String(raw.exportedAt || ''),
    reason: String(raw.reason || ''),
    count: data.events.length,
  };
}

/** Filename that is safe on every filesystem and sorts chronologically. */
export function backupFilename(date = new Date(), reason = 'manual') {
  const p = n => String(n).padStart(2, '0');
  const stamp = `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}-${p(date.getHours())}${p(date.getMinutes())}${p(date.getSeconds())}`;
  const tag = String(reason || 'manual').replace(/[^a-z0-9-]/gi, '').slice(0, 20) || 'manual';
  return `orbit-backup-${stamp}-${tag}.json`;
}

export function describeBackup(info, count) {
  if (info.verified) return `Επαληθευμένο backup · ${count} γεγονότα`;
  if (info.legacy) return `Παλαιότερο backup χωρίς checksum · ${count} γεγονότα`;
  return `${count} γεγονότα`;
}
