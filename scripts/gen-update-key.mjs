#!/usr/bin/env node
/* LOCAL ONLY — run this on YOUR machine. Generates the ML-DSA-65 update-signing keypair.
 *
 *   node scripts/gen-update-key.mjs
 *
 * - Writes the PUBLIC key to release-vk.json (root + releases/1.6.0/). Commit that.
 * - Prints the PRIVATE key ONCE to your terminal. Put it in the GitHub secret
 *   ORBIT_MLDSA_SK. NEVER commit it, NEVER paste it into a chat/agent, NEVER store it
 *   in the repo. If it ever leaves your machine, treat it as burned and regenerate.
 *
 * The agent/vendor must never know this key: a root of trust known to a third party
 * is not a root of trust. This script is the only place the private key is created.
 */
import { writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { dsaKeypair } from '../releases/1.6.0/pq.js';

const kp = await dsaKeypair();
const doc = { app: 'Orbit Calendar', alg: 'ML-DSA-65', fips: '204', vk: kp.vk, createdAt: new Date().toISOString() };
writeFileSync('release-vk.json', JSON.stringify(doc, null, 2) + '\n');
writeFileSync('releases/1.6.0/release-vk.json', JSON.stringify(doc, null, 2) + '\n');
// The release folder is integrity-pinned: rewriting release-vk.json changes its hash,
// so refresh the manifest immediately or the integrity test will (correctly) fail.
execFileSync(process.execPath, ['scripts/refresh-integrity.mjs'], { stdio: 'inherit' });
console.log('✔ Public key written to release-vk.json (commit this).');
console.log('');
console.log('PRIVATE KEY — copy into GitHub secret ORBIT_MLDSA_SK, then clear your terminal.');
console.log('Do NOT commit, do NOT share, do NOT paste into any chat/agent:');
console.log(kp.sk);
console.log('');
console.log('If this key ever leaves your machine, regenerate and re-commit the public key.');
