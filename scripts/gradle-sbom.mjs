#!/usr/bin/env node
/** Μετατρέπει το resolved dependency tree του Gradle σε CycloneDX components.
 *  Input: output του `./gradlew :app:dependencies --configuration debugRuntimeClasspath`.
 *  Δεν λύνει dependencies μόνος του· διαβάζει τι έλυσε πραγματικά το Gradle.
 */
import { readFile, writeFile } from 'node:fs/promises';
const [input, output] = process.argv.slice(2);
if (!input || !output) { console.error('Usage: gradle-sbom.mjs <dependencies.txt> <out.cdx.json>'); process.exit(1); }
const text = await readFile(input, 'utf8');
const seen = new Map();
const re = /([a-zA-Z0-9_.-]+):([a-zA-Z0-9_.-]+):([^\s()]+)(?:\s+->\s+([^\s()]+))?/g;
for (const m of text.matchAll(re)) {
  const group = m[1], name = m[2], version = m[4] || m[3];
  if (!version || version.includes('{') || version === 'FAILED') continue;
  const purl = `pkg:maven/${group}/${name}@${version}`;
  if (!seen.has(purl)) seen.set(purl, { type: 'library', 'bom-ref': purl, group, name, version, purl, properties: [{ name: 'orbit:source', value: 'gradle:debugRuntimeClasspath' }] });
}
if (!seen.size) throw new Error('Δεν βρέθηκαν resolved Maven components στο Gradle output. Το SBOM δεν θα ήταν πλήρες.');
const components = [...seen.values()].sort((a, b) => a.purl.localeCompare(b.purl));
const sbom = { bomFormat: 'CycloneDX', specVersion: '1.5', serialNumber: `urn:uuid:${crypto.randomUUID()}`, version: 1,
  metadata: { timestamp: new Date().toISOString(), properties: [{ name: 'orbit:sbom-source', value: 'gradle-debugRuntimeClasspath' }] }, components };
await writeFile(output, JSON.stringify(sbom, null, 2) + '\n');
console.log(`✔ Gradle SBOM: ${components.length} components -> ${output}`);
