#!/usr/bin/env node
/** Καθαρίζει ένα ΥΠΑΡΧΟΝ release από μη δημοσιεύσιμα assets (partial SBOMs, logs κ.λπ.)
 *  και ξαναγράφει το SHA256SUMS.txt από τα GitHub API digests, χωρίς να κατεβάσει
 *  τα μεγάλα installers. Χρειάζεται `gh` authenticated τοπικά. Ποτέ δεν τυπώνει token.
 *  Usage: node scripts/clean-release-assets.mjs <tag> [owner/repo]
 */
import { execFileSync } from 'node:child_process';
import { writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const tag = process.argv[2];
if (!tag) { console.error('Usage: clean-release-assets.mjs <tag> [owner/repo]'); process.exit(1); }
const gh = (args) => execFileSync('gh', args, { encoding: 'utf8' });
const repo = process.argv[3] || gh(['repo', 'view', '--json', 'nameWithOwner', '-q', '.nameWithOwner']).trim();
const rel = JSON.parse(gh(['api', `repos/${repo}/releases/tags/${tag}`]));
const FINAL_SBOM = /^Orbit-(Calendar|Dev)-\d+\.\d+\.\d+-sbom\.cdx\.json$/i;
const KEEP = /(\.(apk|deb|exe|AppImage)|^SHA256SUMS\.txt|^versions-dev\.json)$/i;
const kept = [], removed = [];
for (const a of rel.assets || []) {
  if (KEEP.test(a.name) || FINAL_SBOM.test(a.name)) kept.push(a);
  else {
    gh(['api', '-X', 'DELETE', `repos/${repo}/releases/assets/${a.id}`]);
    removed.push(a.name);
  }
}
const lines = kept
  .filter(a => a.name !== 'SHA256SUMS.txt' && typeof a.digest === 'string' && a.digest.startsWith('sha256:'))
  .map(a => `${a.digest.slice(7)}  ${a.name}`)
  .sort();
const dir = mkdtempSync(join(tmpdir(), 'orbit-clean-'));
const sums = join(dir, 'SHA256SUMS.txt');
writeFileSync(sums, lines.join('\n') + '\n');
gh(['release', 'upload', tag, sums, '--clobber', '-R', repo]);
rmSync(dir, { recursive: true, force: true });
console.log(`✔ ${tag}: διεγράφησαν ${removed.length} μη δημοσιεύσιμα assets${removed.length ? ': ' + removed.join(', ') : ''}`);
console.log(`✔ SHA256SUMS.txt ξαναγράφτηκε με ${lines.length} καταχωρήσεις.`);
