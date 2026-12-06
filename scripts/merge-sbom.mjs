#!/usr/bin/env node
/** Ενώνει τα επιμέρους SBOM (npm desktop/android, Gradle, vendored QR libs)
 *  σε ένα CycloneDX αρχείο ανά release. Δεν εφευρίσσει εκδόσεις/dependencies.
 *  Usage: node scripts/merge-sbom.mjs <artifacts-dir> <native-1.5.1|dev-1.5.1>
 */
import { readFile, writeFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
const [dir, tag] = process.argv.slice(2);
if (!dir || !tag) { console.error('Usage: merge-sbom.mjs <dir> <tag>'); process.exit(1); }
const m = /^(native|dev)-(\d+\.\d+\.\d+)$/.exec(tag);
if (!m) throw new Error('Μη έγκυρο release tag για SBOM: ' + tag);
const channel = m[1], version = m[2];
async function* walk(d) { for (const e of await readdir(d, { withFileTypes: true })) { const p = join(d, e.name); if (e.isDirectory()) yield* walk(p); else yield p; } }
const byRef = new Map();
let inputs = 0;
for await (const p of walk(dir)) {
  if (!p.endsWith('.cdx.json')) continue;
  const doc = JSON.parse(await readFile(p, 'utf8'));
  if (doc.bomFormat !== 'CycloneDX' || !Array.isArray(doc.components)) throw new Error('Μη έγκυρο CycloneDX: ' + p);
  inputs++;
  for (const c of doc.components) {
    const ref = c.purl || `${c.name}@${c.version}`;
    if (!byRef.has(ref)) byRef.set(ref, c);
  }
}
if (!inputs) throw new Error('Δεν βρέθηκαν επιμέρους SBOM στα artifacts. Δεν δημοσιεύουμε κενό/ψευδές SBOM.');
// Vendored βιβλιοθήκες που δεν υπάρχουν σε npm lock του wrapper.
for (const [name, ver, license] of [['qrcode-generator', '1.4.4', 'MIT'], ['jsqr', '1.4.0', 'Apache-2.0']]) {
  const purl = `pkg:npm/${name}@${ver}`;
  if (!byRef.has(purl)) byRef.set(purl, { type: 'library', 'bom-ref': purl, name, version: ver, purl, licenses: [{ license: { id: license } }], properties: [{ name: 'orbit:source', value: 'vendored-release-file' }] });
}
const components = [...byRef.values()].sort((a, b) => String(a.purl || a.name).localeCompare(String(b.purl || b.name)));
const prefix = channel === 'dev' ? 'Orbit-Dev' : 'Orbit-Calendar';
const out = join(dir, `${prefix}-${version}-sbom.cdx.json`);
const sbom = { bomFormat: 'CycloneDX', specVersion: '1.5', serialNumber: `urn:uuid:${crypto.randomUUID()}`, version: 1,
  metadata: { timestamp: new Date().toISOString(), component: { type: 'application', 'bom-ref': `orbit:${channel}:${version}`, name: prefix, version }, properties: [{ name: 'orbit:merged-inputs', value: String(inputs) }] },
  components };
await writeFile(out, JSON.stringify(sbom, null, 2) + '\n');
console.log(`✔ Ενιαίο SBOM: ${components.length} components από ${inputs} πηγές -> ${out}`);
