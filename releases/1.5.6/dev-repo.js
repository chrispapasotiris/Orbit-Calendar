/* Orbit Dev — πρόσβαση σε ΙΔΙΩΤΙΚΟ repo ενημερώσεων.
 *
 * Τα dev builds δεν δημοσιεύονται πλέον στο δημόσιο repo. Ζουν σε ένα ξεχωριστό
 * private repo (π.χ. <owner>/Dev-s-Calendar) που βλέπει μόνο ο developer.
 *
 * Τα assets ιδιωτικού repo ΔΕΝ κατεβαίνουν ανώνυμα από το
 * github.com/.../releases/download/... — θέλουν το REST API με token:
 *   GET /repos/<repo>/releases/tags/<tag>          → λίστα assets (id, name)
 *   GET /repos/<repo>/releases/assets/<id>         → bytes (Accept: octet-stream)
 *
 * Το token ΔΕΝ ενσωματώνεται στο APK. Ο developer το βάζει μία φορά στις
 * Ρυθμίσεις της Dev εφαρμογής και μένει μόνο στη συσκευή του:
 *   - δεν μπαίνει στο store, άρα ΔΕΝ εξάγεται σε backup
 *   - δεν μπαίνει στα diagnostics του Feedback
 *   - δεν γράφεται ποτέ σε log ή σε μήνυμα σφάλματος
 * Χρειάζεται fine-grained PAT με ΜΟΝΟ "Contents: Read-only" στο dev repo.
 */

const TOKEN_KEY = 'orbit.dev.token.v1';

/** owner/name — επιτρέπει μόνο ασφαλείς χαρακτήρες, ώστε να μη μπαίνει στο path. */
export function normalizeRepo(value) {
  const s = String(value || '').trim().replace(/^\/+|\/+$/g, '');
  return /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(s) ? s : '';
}

/** Δέχεται fine-grained (github_pat_…), classic (ghp_…) ή παλιό 40-εξαδικό. */
export function isValidToken(value) {
  const s = String(value || '').trim();
  if (!s || /\s/.test(s)) return false;
  return /^github_pat_[A-Za-z0-9_]{20,}$/.test(s)
    || /^gh[pousr]_[A-Za-z0-9]{20,}$/.test(s)
    || /^[a-f0-9]{40}$/i.test(s);
}

/** Για εμφάνιση μόνο. Ποτέ μην τυπώσεις ολόκληρο token. */
export function maskToken(value) {
  const s = String(value || '').trim();
  if (!s) return '';
  return s.length <= 8 ? '••••' : `${s.slice(0, 4)}…${s.slice(-4)}`;
}

export function getDevToken() {
  try { return String(globalThis.localStorage?.getItem(TOKEN_KEY) || '').trim(); }
  catch { return ''; }
}

export function setDevToken(value) {
  const s = String(value || '').trim();
  if (!s) { clearDevToken(); return false; }
  if (!isValidToken(s)) throw new Error('Αυτό δεν μοιάζει με GitHub token. Αντιγράψε ολόκληρο το token από το GitHub.');
  try { globalThis.localStorage?.setItem(TOKEN_KEY, s); } catch { throw new Error('Δεν ήταν δυνατή η αποθήκευση στη συσκευή.'); }
  return true;
}

export function clearDevToken() {
  try { globalThis.localStorage?.removeItem(TOKEN_KEY); } catch { /* ignore */ }
}

export function hasDevToken() { return !!getDevToken(); }

/** Ισχύει μόνο για dev build που έχει ρυθμιστεί με ξεχωριστό ιδιωτικό repo. */
import { releaseAssetDigest } from './release-assets.js';

export function usesPrivateDevRepo(config) {
  return config?.channel === 'dev' && !!normalizeRepo(config?.devRepo);
}

export function apiUrl(devRepo, suffix) {
  const repo = normalizeRepo(devRepo);
  if (!repo) throw new Error('Δεν έχει ρυθμιστεί το ιδιωτικό dev repo σε αυτό το build.');
  return `https://api.github.com/repos/${repo}${suffix}`;
}

/** Μία θέση όπου χτίζονται τα headers, ώστε το token να μη διαρρέει αλλού. */
export function authHeaders(token, accept = 'application/vnd.github+json') {
  const t = String(token || '').trim();
  if (!t) throw new Error('Λείπει το token του ιδιωτικού dev repo. Βάλ\' το στις Ρυθμίσεις → Dev.');
  return { Authorization: `Bearer ${t}`, Accept: accept, 'X-GitHub-Api-Version': '2022-11-28' };
}

/** Καθαρίζει μηνύματα σφάλματος: το token δεν πρέπει να εμφανίζεται ποτέ. */
function redact(message, token) {
  const s = String(message || '');
  return token ? s.split(token).join('«token»') : s;
}

async function ghFetch(url, token, accept) {
  let res;
  try {
    res = await fetch(url, { cache: 'no-store', headers: authHeaders(token, accept) });
  } catch (e) {
    throw new Error(redact(e?.message || 'Αποτυχία σύνδεσης', token));
  }
  if (res.status === 401 || res.status === 403) {
    throw new Error('Το token δεν έγινε δεκτό. Έλεγξε ότι δεν έχει λήξει και ότι έχει "Contents: Read-only" στο dev repo.');
  }
  if (res.status === 404) {
    throw new Error('Δεν βρέθηκε η έκδοση στο ιδιωτικό dev repo. Έλεγξε ότι το token έχει πρόσβαση σε αυτό το repo.');
  }
  if (!res.ok) throw new Error('HTTP ' + res.status);
  return res;
}

/** Βρίσκει ένα release από το tag του. */
export async function fetchRelease(devRepo, tag, token) {
  const safeTag = String(tag || '').replace(/[^A-Za-z0-9._-]/g, '');
  if (!safeTag) throw new Error('Μη έγκυρο tag έκδοσης.');
  const res = await ghFetch(apiUrl(devRepo, `/releases/tags/${safeTag}`), token);
  return res.json();
}

function findAsset(release, name) {
  const assets = Array.isArray(release?.assets) ? release.assets : [];
  const hit = assets.find(a => a && a.name === name);
  if (!hit) throw new Error(`Το αρχείο "${name}" δεν υπάρχει σε αυτή την έκδοση του dev repo.`);
  return hit;
}

/** URL που κατεβάζει τα bytes ενός asset ιδιωτικού repo (θέλει auth header). */
export function assetApiUrl(devRepo, assetId) {
  return apiUrl(devRepo, `/releases/assets/${Number(assetId)}`);
}

/** Το rolling manifest του dev καναλιού. */
export async function fetchDevManifest(devRepo, token) {
  const release = await fetchRelease(devRepo, 'dev-channel', token);
  const asset = findAsset(release, 'versions-dev.json');
  const res = await ghFetch(assetApiUrl(devRepo, asset.id), token, 'application/octet-stream');
  return res.json();
}

/** Τα SHA-256 των installers της συγκεκριμένης έκδοσης. */
export async function fetchDevChecksums(devRepo, version, token) {
  const release = await fetchRelease(devRepo, `dev-${version}`, token);
  const asset = findAsset(release, 'SHA256SUMS.txt');
  const res = await ghFetch(assetApiUrl(devRepo, asset.id), token, 'application/octet-stream');
  return res.text();
}

/** Λύνει το όνομα ενός installer σε authenticated API URL. */
export async function resolveDevAsset(devRepo, version, name, token) {
  const release = await fetchRelease(devRepo, `dev-${version}`, token);
  const asset = findAsset(release, name);
  return { url: assetApiUrl(devRepo, asset.id), size: Number(asset.size) || 0, id: asset.id };
}

/** Διαβάζει ένα SHA-256 από το κείμενο του SHA256SUMS.txt. */
export function hashForAsset(checksumText, name) {
  for (const line of String(checksumText || '').split('\n')) {
    const m = /^([a-fA-F0-9]{64})\s+\*?(.+)$/.exec(line.trim());
    if (m && m[2].trim() === name) return m[1].toLowerCase();
  }
  return '';
}

/** SHA-256 από το GitHub API metadata του ίδιου asset — χωρίς redirect σε CDN. */
export async function fetchDevAssetHash(devRepo, version, name, token) {
  const release = await fetchRelease(devRepo, `dev-${version}`, token);
  return releaseAssetDigest(release, `dev-${version}`, name);
}
