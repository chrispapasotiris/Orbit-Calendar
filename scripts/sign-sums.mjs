#!/usr/bin/env node
/* Sign SHA256SUMS.txt with the CI ML-DSA-65 key (FIPS 204).
 * Usage: ORBIT_MLDSA_SK=<secret> node scripts/sign-sums.mjs <artifacts-dir>
 * Writes <dir>/SHA256SUMS.mldsa (base64 signature). Fail-closed: no key → exit 1.
 * The matching public key is committed at release-vk.json; devices verify before install.
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { dsaSign } from '../releases/1.6.0/pq.js';

const dir = process.argv[2] || 'artifacts';
const sk = process.env.ORBIT_MLDSA_SK;
if (!sk) { console.error('ORBIT_MLDSA_SK missing — refusing to publish unsigned sums.'); process.exit(1); }
const sumsPath = join(dir, 'SHA256SUMS.txt');
if (!existsSync(sumsPath)) { console.error(`Missing ${sumsPath}`); process.exit(1); }
const sums = readFileSync(sumsPath, 'utf8');
const sig = await dsaSign(sk, sums);
writeFileSync(join(dir, 'SHA256SUMS.mldsa'), sig + '\n');
console.log(`✔ Signed SHA256SUMS.txt → SHA256SUMS.mldsa (ML-DSA-65, ${sig.length} b64 chars)`);
