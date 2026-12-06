#!/usr/bin/env node
/** CycloneDX SBOM από package-lock.json, χωρίς να χρειάζεται node_modules.
 *  Περιλαμβάνει dev dependencies (π.χ. Electron/electron-builder) γιατί μπαίνουν
 *  στο διανεμόμενο desktop build. Δεν εκτελεί npm install ούτε δίκτυο.
 *  Usage: node scripts/npm-sbom.mjs <package-lock.json> <out.cdx.json> [label]
 */
import { readFile, writeFile } from 'node:fs/promises';

const [lockPath, outPath, label = 'npm'] = process.argv.slice(2);
if (!lockPath || !outPath) { console.error('Usage: npm-sbom.mjs <lock> <out> [label]'); process.exit(1); }
const lock = JSON.parse(await readFile(lockPath, 'utf8'));
if (lock.lockfileVersion < 2 || !lock.packages) throw new Error('Απαιτείται package-lock.json v2+');
const components = [];
for (const [path, info] of Object.entries(lock.packages)) {
  if (!path || !info.version) continue;
  // npm lock v3: τα περισσότερα packages entries ΔΕΝ έχουν name· βγαίνει από το path.
  const name = info.name || path.split('node_modules/').pop();
  if (!name || name === path) continue;
  const purlName = name.startsWith('@') ? '%40' + name.slice(1) : name;
  const purl = `pkg:npm/${purlName}@${info.version}`;
  const hashes = [];
  if (typeof info.integrity === 'string') {
    const m = /^(sha512|sha384|sha256)-(.+)$/.exec(info.integrity);
    if (m) hashes.push({ alg: m[1].toUpperCase().replace('SHA', 'SHA-'), content: Buffer.from(m[2], 'base64').toString('hex') });
  }
  components.push({
    type: 'library', 'bom-ref': purl, name, version: info.version, purl,
    scope: info.dev || info.devOptional ? 'optional' : 'required',
    ...(hashes.length ? { hashes } : {}),
    ...(info.license ? { licenses: [{ license: { id: String(info.license) } }] } : {}),
    properties: [{ name: 'orbit:source', value: label }, { name: 'orbit:lock-path', value: path }],
  });
}
components.sort((a, b) => a.purl.localeCompare(b.purl));
const sbom = {
  bomFormat: 'CycloneDX', specVersion: '1.5', serialNumber: `urn:uuid:${crypto.randomUUID()}`, version: 1,
  metadata: { timestamp: new Date().toISOString(), component: { type: 'application', name: lock.name || 'orbit', version: lock.version || '0.0.0' }, properties: [{ name: 'orbit:sbom-source', value: label }] },
  components,
};
await writeFile(outPath, JSON.stringify(sbom, null, 2) + '\n');
console.log(`✔ SBOM ${label}: ${components.length} npm components -> ${outPath}`);
