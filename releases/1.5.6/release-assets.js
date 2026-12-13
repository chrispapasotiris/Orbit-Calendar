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
