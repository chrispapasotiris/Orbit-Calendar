/* Orbit — προαιρετικό ιστορικό τίτλων + προτάσεις καθώς πληκτρολογείς.
 *
 * Σχεδίαση:
 * - ΕΝΤΕΛΩΣ προαιρετικό (opt-in). Αν είναι κλειστό, τίποτα δεν καταγράφεται.
 * - Θυμάται τίτλους ακόμα κι αν το γεγονός διαγραφεί — αυτός είναι ο σκοπός:
 *   να προτείνει «Επίσκεψη στον οδοντίατρο» όταν γράφεις «Επισ».
 * - Η ανίχνευση αγνοεί τόνους, διαλυτικά, κεφαλαία/μικρά και τελικό ς.
 * - Όλα μένουν στη συσκευή. Καμία αποστολή, κανένα δίκτυο.
 * - Καθαρή λογική (χωρίς DOM/storage) ώστε να είναι πλήρως ελέγξιμη.
 */

/** Όρια: το ιστορικό δεν πρέπει να μεγαλώνει απεριόριστα ούτε να γεμίσει backup. */
export const MAX_HISTORY_ENTRIES = 2000;
export const MAX_TITLE_LEN = 160;
export const MIN_QUERY_LEN = 2;
export const MAX_SUGGESTIONS = 6;

/** Αναδίπλωση κλειδιού: τόνοι/διαλυτικά/κεφαλαία/τελικό ς εξουδετερώνονται.
 *  «Επίσκεψη», «επισκεψη», «ΕΠΙΣΚΕΨΗ» -> ίδιο κλειδί. */
const FOLD_CACHE = new Map();
const FOLD_CACHE_MAX = 4000;
export function foldKey(text) {
  const raw = String(text ?? '');
  // Το NFD normalize είναι ακριβό και τρέχει σε κάθε εγγραφή ανά keystroke.
  // Bounded cache: δεν μεγαλώνει απεριόριστα (αποφυγή memory leak).
  const hit = FOLD_CACHE.get(raw);
  if (hit !== undefined) return hit;
  const folded = foldUncached(raw);
  if (FOLD_CACHE.size >= FOLD_CACHE_MAX) FOLD_CACHE.clear();
  FOLD_CACHE.set(raw, folded);
  return folded;
}
function foldUncached(raw) {
  return raw
    .normalize('NFD')
    // Combining marks: τόνοι (0301), διαλυτικά (0308), κ.λπ.
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    // Το τελικό ς και το σ πρέπει να ταυτίζονται.
    .replace(/ς/g, 'σ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Καθαρίζει ένα τίτλο πριν μπει στο ιστορικό. */
export function cleanTitle(title) {
  const t = String(title ?? '').replace(/\s+/g, ' ').trim().slice(0, MAX_TITLE_LEN);
  return t;
}

/** Άδειο/μη έγκυρο ιστορικό -> πάντα έγκυρη δομή, ποτέ exception. */
export function normalizeHistory(input) {
  if (!Array.isArray(input)) return [];
  const byKey = new Map();
  for (const raw of input) {
    // Δέχεται και σκέτα string (απλούστερη μορφή) και πλήρεις εγγραφές.
    const title = cleanTitle(typeof raw === 'string' ? raw : raw?.title);
    if (!title) continue;
    const key = foldKey(title);
    if (!key) continue;
    const uses = Math.max(1, Math.min(9999, Math.floor(Number(typeof raw === 'object' ? raw?.uses : 1) || 1)));
    const at = typeof raw === 'object' && typeof raw?.at === 'string' && !Number.isNaN(Date.parse(raw.at)) ? raw.at : new Date(0).toISOString();
    const prev = byKey.get(key);
    // Κρατάμε την πιο πρόσφατη ορθογραφία (με τόνους) ως εμφάνιση.
    if (!prev) byKey.set(key, { title, uses, at });
    else {
      const newer = Date.parse(at) >= Date.parse(prev.at);
      byKey.set(key, { title: newer ? title : prev.title, uses: prev.uses + uses, at: newer ? at : prev.at });
    }
  }
  // Πιο συχνά χρησιμοποιημένα πρώτα, μετά τα πιο πρόσφατα.
  return [...byKey.values()]
    .sort((a, b) => b.uses - a.uses || Date.parse(b.at) - Date.parse(a.at))
    .slice(0, MAX_HISTORY_ENTRIES);
}

/** Καταγράφει έναν τίτλο. Επιστρέφει ΝΕΟ array — δεν μεταλλάσσει το input. */
export function rememberTitle(history, title, now = new Date()) {
  const t = cleanTitle(title);
  if (!t) return normalizeHistory(history);
  const key = foldKey(t);
  if (!key) return normalizeHistory(history);
  // Μία μόνο κανονικοποίηση: στην έξοδο. Εδώ δουλεύουμε σε αντίγραφο.
  const list = (Array.isArray(history) ? history : []).map(e => ({ ...e }));
  const i = list.findIndex(e => foldKey(cleanTitle(typeof e === 'string' ? e : e?.title)) === key);
  const stamp = now.toISOString();
  if (i >= 0) {
    const prev = list[i];
    const prevUses = Math.max(1, Math.floor(Number(prev?.uses) || 1));
    list[i] = { title: t, uses: Math.min(9999, prevUses + 1), at: stamp };
  } else {
    list.push({ title: t, uses: 1, at: stamp });
  }
  return normalizeHistory(list);
}

/** Αφαιρεί έναν τίτλο από το ιστορικό (ρητή ενέργεια χρήστη). */
export function forgetTitle(history, title) {
  const key = foldKey(cleanTitle(title));
  return normalizeHistory(history).filter(e => foldKey(e.title) !== key);
}

/** Προτάσεις για ό,τι πληκτρολογείται τώρα.
 *  Κατάταξη: πρόθεμα πρώτα, μετά λέξη που ξεκινά έτσι, μετά οπουδήποτε·
 *  μέσα στην ίδια κατηγορία μετράει η συχνότητα χρήσης. */
export function suggestTitles(history, query, limit = MAX_SUGGESTIONS) {
  const q = foldKey(query);
  if (q.length < MIN_QUERY_LEN) return [];
  if (!Array.isArray(history) || !history.length) return [];
  const scored = [];
  // Δεν καλούμε normalizeHistory εδώ: θα έκανε dedupe + ταξινόμηση ΟΛΟΥ του
  // ιστορικού σε ΚΑΘΕ keystroke (~8ms με 2000 εγγραφές, αισθητό σε κινητό).
  // Το ιστορικό είναι ήδη κανονικοποιημένο όταν αποθηκεύεται· εδώ χρειάζεται
  // μόνο ασφαλής ανάγνωση των πεδίων.
  for (const raw of history) {
    const title = cleanTitle(typeof raw === 'string' ? raw : raw?.title);
    if (!title) continue;
    const entry = { title, uses: Math.max(1, Math.floor(Number(typeof raw === 'object' ? raw?.uses : 1) || 1)) };
    const key = foldKey(entry.title);
    if (!key.includes(q)) continue;
    let rank;
    if (key.startsWith(q)) rank = 0;
    else if (key.split(' ').some(w => w.startsWith(q))) rank = 1;
    else rank = 2;
    // Δεν προτείνουμε αυτό που έχει ήδη γραφτεί ολόιδιο.
    if (key === q) continue;
    scored.push({ title: entry.title, uses: entry.uses, rank });
  }
  scored.sort((a, b) => a.rank - b.rank || b.uses - a.uses || a.title.localeCompare(b.title));
  return scored.slice(0, Math.max(0, limit)).map(s => s.title);
}
