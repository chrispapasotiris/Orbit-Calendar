#!/usr/bin/env node
/** Αφαιρεί από το artifacts/ οτιδήποτε ΔΕΝ είναι installer ή συνοδευτικό αρχείο.
 *
 * Γιατί: το `download-artifact` χωρίς `pattern` κατεβάζει όλα τα artifacts του run.
 * Έτσι το `gradle.log` (9000 γραμμές build log) ανέβηκε κατά λάθος σε ένα δημόσιο
 * Release. Το `pattern` στο workflow το λύνει, αλλά αυτό εδώ είναι η δεύτερη
 * δικλείδα: ό,τι κι αν κατέβει, μόνο τα σωστά αρχεία δημοσιεύονται.
 *
 * Επιτρεπτά: .apk .deb .exe .AppImage, SHA256SUMS.txt, versions-dev.json,
 * και ΜΟΝΟ το ενιαίο SBOM στη ρίζα (όχι τα επιμέρους SBOM των jobs).
 *
 *   node scripts/prune-artifacts.mjs artifacts
 */
import { readdir, rm, rmdir } from 'node:fs/promises';
import { join, relative } from 'node:path';

const dir = process.argv[2] || 'artifacts';
const ALLOWED = /(\.(apk|deb|exe|AppImage)|^SHA256SUMS\.txt|^versions-dev\.json|-sbom\.cdx\.json)$/i;
// Αρχεία που δεν πρέπει ΠΟΤΕ να δημοσιευτούν, ακόμα κι αν κάποιος τα επιτρέψει.
const NEVER = /\.(p12|pfx|jks|keystore|pem|key|log|b64)$/i;

const removed = [];
const kept = [];

async function* walk(d) {
  for (const e of await readdir(d, { withFileTypes: true })) {
    const p = join(d, e.name);
    if (e.isDirectory()) yield* walk(p); else yield p;
  }
}

let entries;
try { entries = await readdir(dir); }
catch { console.error(`✖ Δεν υπάρχει ο φάκελος ${dir}`); process.exit(1); }

for await (const p of walk(dir)) {
  const name = p.split(/[\\/]/).pop();
  const rel = relative(dir, p).split('\\').join('/');
  // Τα επιμέρους SBOM των build jobs δεν δημοσιεύονται· μόνο το merged στη ρίζα.
  const partialSbom = /-sbom\.cdx\.json$/i.test(name) && rel.includes('/');
  if (NEVER.test(name) || partialSbom || !ALLOWED.test(name)) {
    await rm(p, { force: true });
    removed.push(name);
  } else {
    kept.push(name);
  }
}

// Καθάρισε άδειους υποφακέλους ώστε το `artifacts/**` να μη ανεβάσει σκουπίδια.
async function cleanDirs(d) {
  for (const e of await readdir(d, { withFileTypes: true })) {
    if (!e.isDirectory()) continue;
    const p = join(d, e.name);
    await cleanDirs(p);
    if ((await readdir(p)).length === 0) await rmdir(p);
  }
}
await cleanDirs(dir);

if (!kept.some(n => /\.(apk|deb|exe|AppImage)$/i.test(n))) {
  console.error(`✖ Δεν έμεινε κανένα installer στο ${dir}. Κάτι πήγε στραβά στο build.`);
  process.exit(1);
}

console.log(`✔ Δημοσιεύονται ${kept.length} αρχεία: ${kept.sort().join(', ')}`);
if (removed.length) console.log(`🗑  Αφαιρέθηκαν (δεν δημοσιεύονται): ${removed.sort().join(', ')}`);
