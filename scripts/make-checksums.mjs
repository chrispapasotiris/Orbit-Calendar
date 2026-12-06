#!/usr/bin/env node
/** Write SHA256SUMS.txt for the built native installers.
 *
 * The web release files already carry SHA-256 in versions.json, but the
 * APK/deb/exe/AppImage were downloaded and installed with no integrity check at
 * all — validateApk() only proved the file was *an* APK, not the right one.
 * CI publishes this file next to the installers; the app fetches it and the
 * native layer refuses to install anything whose hash does not match.
 *
 * Usage: node scripts/make-checksums.mjs <dir>
 */
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createHash } from 'node:crypto';

const dir = process.argv[2];
if (!dir) { console.error('Usage: node scripts/make-checksums.mjs <dir>'); process.exit(1); }

async function* walk(d) {
  for (const e of await readdir(d, { withFileTypes: true })) {
    const p = join(d, e.name);
    if (e.isDirectory()) yield* walk(p); else yield p;
  }
}

const lines = [];
for await (const p of walk(dir)) {
  if (!/\.(apk|deb|exe|AppImage)$/i.test(p) && !/-sbom\.cdx\.json$/i.test(p)) continue;
  const hash = createHash('sha256').update(await readFile(p)).digest('hex');
  const name = p.split(/[\\/]/).pop();
  lines.push(`${hash}  ${name}`);
}
if (!lines.length) { console.error(`✖ Δεν βρέθηκαν installers στο ${dir}`); process.exit(1); }
lines.sort();
await writeFile(join(dir, 'SHA256SUMS.txt'), lines.join('\n') + '\n');
console.log(`✔ SHA256SUMS.txt (${lines.length} αρχεία, συμπεριλαμβανομένου SBOM)\n` + lines.join('\n'));
