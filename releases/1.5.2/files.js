/* Real, verifiable file saving on every platform Orbit runs on.
 *
 * The bug this replaces: `<a download>` + blob URL. Android WebView (which is
 * what the Capacitor app uses) has no download manager, so the click is a
 * no-op: no file, no error. The old code toasted "created" regardless.
 *
 * Rules here:
 *  1. Never claim success without the platform confirming bytes were written.
 *  2. Prefer a native save dialog (Android SAF / Electron save dialog) so the
 *     user chooses where the file lands and can actually find it.
 *  3. Read the file back and compare its SHA-256 before reporting success.
 */

async function sha256Hex(text) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, '0')).join('');
}

function toBase64(text) {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  return btoa(binary);
}

export function androidFiles() { return window.Capacitor?.Plugins?.OrbitFiles || null; }
export function desktopFiles() { return window.orbitDesktop?.saveFile ? window.orbitDesktop : null; }

/**
 * Save text as a real file. Resolves with { path, bytes, verified, method }.
 * Rejects if the file could not be written — callers must surface that.
 */
export async function saveTextFile(name, text, mime = 'application/json') {
  const bytes = new TextEncoder().encode(text).length;
  const expected = await sha256Hex(text);

  const android = androidFiles();
  if (android) {
    const res = await android.saveFile({ name, mimeType: mime, base64: toBase64(text), sha256: expected });
    if (res?.cancelled) { const e = new Error('Η αποθήκευση ακυρώθηκε.'); e.cancelled = true; throw e; }
    if (!res?.uri) throw new Error('Το Android δεν επέστρεψε τοποθεσία αρχείου.');
    if (res.verified === false) throw new Error('Το αρχείο γράφτηκε αλλά δεν επαληθεύτηκε. Δοκίμασε άλλη τοποθεσία.');
    return { path: res.name || res.uri, bytes: res.bytes ?? bytes, verified: res.verified !== false, method: 'android' };
  }

  const desktop = desktopFiles();
  if (desktop) {
    const res = await desktop.saveFile({ name, text, sha256: expected });
    if (res?.cancelled) { const e = new Error('Η αποθήκευση ακυρώθηκε.'); e.cancelled = true; throw e; }
    if (!res?.path) throw new Error('Δεν επιστράφηκε διαδρομή αρχείου.');
    if (res.verified === false) throw new Error('Το αρχείο γράφτηκε αλλά δεν επαληθεύτηκε.');
    return { path: res.path, bytes: res.bytes ?? bytes, verified: res.verified !== false, method: 'desktop' };
  }

  // Plain browser (PWA). A real browser honours <a download>; we still cannot
  // read the file back, so we report verified:false rather than lying.
  if (typeof document === 'undefined' || !document.createElement) throw new Error('Δεν υπάρχει μηχανισμός αποθήκευσης σε αυτό το περιβάλλον.');
  const blob = new Blob([text], { type: `${mime};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = name; a.rel = 'noopener';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  return { path: name, bytes, verified: false, method: 'browser' };
}

/** Reveal a saved file so the user can see it exists. */
export async function revealSaved(result) {
  try {
    if (result.method === 'desktop') { await window.orbitDesktop?.revealFile?.(result.path); return true; }
    if (result.method === 'android') { await androidFiles()?.openFile?.({ name: result.path }); return true; }
  } catch { /* best effort */ }
  return false;
}

export function formatBytes(n) {
  const b = Number(n) || 0;
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
  return `${(b / 1024 / 1024).toFixed(2)} MB`;
}
