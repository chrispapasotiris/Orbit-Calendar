/** Καθαρή λογική επιλογής SHA-256 από GitHub release metadata.
 *  Χρησιμοποιείται από stable και dev updater, ώστε να μην αποκλίνουν.
 *  Δεν κάνει δίκτυο· αποτυγχάνει κλειστά αν λείπει/είναι ύποπτο το digest. */
export function releaseAssetDigest(release, tag, asset) {
  if (!release || typeof release !== 'object' || release.tag_name !== tag || !Array.isArray(release.assets)) {
    throw new Error(`Η απάντηση του GitHub δεν αφορά το release ${tag}.`);
  }
  const a = release.assets.find(x => x && x.name === asset && x.state === 'uploaded');
  if (!a) throw new Error(`Το αρχείο ${asset} δεν υπάρχει ως uploaded asset στο ${tag}.`);
  const m = typeof a.digest === 'string' ? /^sha256:([a-fA-F0-9]{64})$/.exec(a.digest.trim()) : null;
  if (!m) throw new Error(`Το GitHub δεν έδωσε έγκυρο SHA-256 digest για το ${asset}. Η εγκατάσταση ακυρώνεται — δεν γίνεται bypass.`);
  return m[1].toLowerCase();
}

// ---- 1.6.0: post-quantum root of trust for native installers ----
// The device verifies the CI ML-DSA-65 signature over SHA256SUMS.txt against the
// committed public key BEFORE trusting any hash. Fail-closed: missing/invalid
// signature => refuse. GitHub's own digest is no longer the root of trust.
import { verifySums } from './pq.js';
const VK_URL = 'https://chrispapasotiris.github.io/Orbit-Calendar/release-vk.json';
export async function fetchVerifiedSums(repo, tag, httpText) {
  const base = `https://github.com/${repo}/releases/download/${tag}/`;
  const sums = await httpText(base + 'SHA256SUMS.txt');
  if (!sums.ok) throw new Error(`Δεν βρέθηκαν SHA256SUMS.txt στο ${tag} (HTTP ${sums.status}). Η εγκατάσταση ακυρώθηκε.`);
  const sig = await httpText(base + 'SHA256SUMS.mldsa');
  if (!sig.ok) throw new Error(`Λείπει η υπογραφή ML-DSA (SHA256SUMS.mldsa) στο ${tag}. Η εγκατάσταση ακυρώθηκε — δεν εμπιστευόμαστε unsigned checksums.`);
  const vkRes = await httpText(VK_URL);
  if (!vkRes.ok) throw new Error('Δεν βρέθηκε το δημόσιο κλειδί επαλήθευσης (release-vk.json). Η εγκατάσταση ακυρώθηκε.');
  let vk; try { vk = JSON.parse(vkRes.text).vk; } catch { throw new Error('Μη αναγνώσιμο release-vk.json. Η εγκατάσταση ακυρώθηκε.'); }
  const ok = await verifySums(sums.text, sig.text.trim(), vk);
  if (!ok) throw new Error('Η υπογραφή ML-DSA των SHA256SUMS ΔΕΝ επαληθεύει με το committed κλειδί. Πιθανή αντικατάσταση installer — η εγκατάσταση ακυρώθηκε.');
  return sums.text;
}
export function sumsHash(sums, asset) {
  for (const line of String(sums).split(/\r?\n/)) {
    const m = /^([a-fA-F0-9]{64})\s+\*?(.+)$/.exec(line.trim());
    if (m && m[2].trim() === asset) return m[1].toLowerCase();
  }
  return '';
}
