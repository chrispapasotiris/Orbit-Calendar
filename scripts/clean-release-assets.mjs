#!/usr/bin/env node
/** Καθαρίζει ένα ΥΠΑΡΧΟΝ release από μη δημοσιεύσιμα assets (partial SBOMs, logs κ.λπ.)
 *  και ξαναγράφει το SHA256SUMS.txt από τα GitHub API digests, χωρίς να κατεβάσει
 *  τα μεγάλα installers. ΔΕΝ χρειάζεται `gh`.
 *
 *  Repo: από όρισμα ή από `git remote get-url origin`.
 *  Token: GH_TOKEN / GITHUB_TOKEN env, αλλιώς από το τοπικό git credential helper.
 *  Ποτέ δεν τυπώνει token. Usage: node scripts/clean-release-assets.mjs <tag> [owner/repo]
 */
import { execFileSync } from 'node:child_process';
import { writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const tag = process.argv[2];
if (!tag) { console.error('Usage: clean-release-assets.mjs <tag> [owner/repo]'); process.exit(1); }

function repoFromGit() {
  try {
    const url = execFileSync('git', ['remote', 'get-url', 'origin'], { encoding: 'utf8' }).trim();
    const m = /github\.com[:/]([^/]+\/[^/]+?)(?:\.git)?$/.exec(url);
    if (m) return m[1];
  } catch {}
  return null;
}
function tokenFromGit() {
  try {
    const out = execFileSync('git', ['credential', 'fill'], {
      input: 'protocol=https\nhost=github.com\n\n', encoding: 'utf8',
    });
    const m = /^password=(.+)$/m.exec(out);
    if (m) return m[1].trim();
  } catch {}
  return null;
}
const repo = process.argv[3] || repoFromGit();
if (!repo) { console.error('Δεν βρέθηκε repo. Δώσε το ως δεύτερο όρισμα: owner/repo'); process.exit(1); }
const token = process.env.GH_TOKEN || process.env.GITHUB_TOKEN || tokenFromGit();
if (!token) {
  console.error('Λείπει token. Βάλε το τοπικά (όχι στο chat): export GH_TOKEN=<το PAT σου> ή ρύθμισε git credential helper.');
  process.exit(1);
}
const H = { Authorization: 'Bearer ' + token, Accept: 'application/vnd.github+json', 'User-Agent': 'orbit-clean' };
async function api(path, opts = {}) {
  const res = await fetch('https://api.github.com' + path, { ...opts, headers: { ...H, ...(opts.headers || {}) } });
  if (!res.ok) throw new Error(`GitHub API ${res.status} για ${path}: ${await res.text()}`);
  return res.status === 204 ? null : res.json();
}
const rel = await api(`/repos/${repo}/releases/tags/${encodeURIComponent(tag)}`);
const FINAL_SBOM = /^Orbit-(Calendar|Dev)-\d+\.\d+\.\d+-sbom\.cdx\.json$/i;
const KEEP = /(\.(apk|deb|exe|AppImage)|^versions-dev\.json)$/i;
const kept = [], removed = [];
for (const a of rel.assets || []) {
  if (a.name === 'SHA256SUMS.txt') { await api(`/repos/${repo}/releases/assets/${a.id}`, { method: 'DELETE' }); continue; }
  if (KEEP.test(a.name) || FINAL_SBOM.test(a.name)) kept.push(a);
  else { await api(`/repos/${repo}/releases/assets/${a.id}`, { method: 'DELETE' }); removed.push(a.name); }
}
const lines = kept
  .filter(a => typeof a.digest === 'string' && a.digest.startsWith('sha256:'))
  .map(a => `${a.digest.slice(7)}  ${a.name}`)
  .sort();
const dir = mkdtempSync(join(tmpdir(), 'orbit-clean-'));
const sums = join(dir, 'SHA256SUMS.txt');
writeFileSync(sums, lines.join('\n') + '\n');
const body = Buffer.from(lines.join('\n') + '\n');
const up = await fetch(`https://uploads.github.com/repos/${repo}/releases/${rel.id}/assets?name=SHA256SUMS.txt`, {
  method: 'POST', headers: { ...H, 'Content-Type': 'text/plain' }, body,
});
if (!up.ok) throw new Error(`Αποτυχία upload SHA256SUMS: ${up.status} ${await up.text()}`);
rmSync(dir, { recursive: true, force: true });
console.log(`✔ ${tag}: διεγράφησαν ${removed.length} μη δημοσιεύσιμα assets${removed.length ? ': ' + removed.join(', ') : ''}`);
console.log(`✔ SHA256SUMS.txt ξαναγράφτηκε με ${lines.length} καταχωρήσεις.`);
