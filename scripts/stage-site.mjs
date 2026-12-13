#!/usr/bin/env node
/** Copy ONLY the public website into _site/ for GitHub Pages.
 *
 * The deploy used to upload `path: '.'` — the whole repository. That published
 * the Android signing keystore, the CI workflows, the tests and the docs to a
 * public URL. This stages an explicit allow-list instead, so adding a new secret
 * or internal file to the repo can never accidentally publish it.
 *
 * Usage: node scripts/stage-site.mjs
 */
import { cp, mkdir, rm, access } from 'node:fs/promises';
import { join } from 'node:path';

const root = process.cwd();
const out = join(root, '_site');

// Exactly what the browser needs to boot and run every bundled release.
const FILES = [
  'index.html', 'boot.js', 'boot.css', 'sw.js',
  'manifest.webmanifest', 'versions.json', '.nojekyll',
  'LICENSE', 'THIRD_PARTY_NOTICES.md',
  // 1.6.1: the PQ update root of trust + the wasm crypto must be served by Pages,
  // otherwise devices cannot verify signatures / load post-quantum crypto.
  'release-vk.json',
];
const DIRS = ['icons', 'releases', 'vendor'];

await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });

let n = 0;
for (const f of FILES) {
  try { await access(join(root, f)); } catch { continue; }
  await cp(join(root, f), join(out, f));
  n++;
}
for (const d of DIRS) {
  try { await access(join(root, d)); } catch { continue; }
  await cp(join(root, d), join(out, d), { recursive: true });
  n++;
}

// Hard guard: nothing that looks like a credential may ever be staged.
const { readdir } = await import('node:fs/promises');
async function* walk(dir) {
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) yield* walk(p); else yield p;
  }
}
const bad = [];
for await (const p of walk(out)) {
  if (/\.(p12|pfx|jks|keystore|pem|key)$/i.test(p) || /(^|\/)signing(\/|$)/.test(p)) bad.push(p);
}
if (bad.length) {
  console.error('✖ Αρνήθηκα να δημοσιεύσω ευαίσθητα αρχεία:\n  ' + bad.join('\n  '));
  await rm(out, { recursive: true, force: true });
  process.exit(1);
}
console.log(`✔ _site/ έτοιμο (${n} εγγραφές, χωρίς κλειδιά/πηγαίο κώδικα CI)`);
