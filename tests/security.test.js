import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { createHash } from 'node:crypto';

const root = process.cwd();
const manifest = JSON.parse(await readFile(join(root,'versions.json'),'utf8'));
const latest = manifest.latest;
const dir = join(root,'releases',latest);

test('bootstrap has strict CSP and solid viewport', async () => {
  const html = await readFile(join(root,'index.html'),'utf8');
  assert.match(html, /Content-Security-Policy/);
  assert.match(html, /default-src 'self'/);
  assert.doesNotMatch(html, /'unsafe-eval'/); // plain eval banned; wasm-unsafe-eval allowed for the PQ wasm
  assert.match(html, /user-scalable=no/);
  assert.match(html, /maximum-scale=1/);
});
test('no eval/Function/document.write in runtime code', async () => {
  const files = (await readdir(dir)).filter(f=>f.endsWith('.js'));
  const code = (await Promise.all(files.map(f=>readFile(join(dir,f),'utf8')))).join('\n');
  const boot = await readFile(join(root,'boot.js'),'utf8');
  const sw = await readFile(join(root,'sw.js'),'utf8');
  assert.doesNotMatch(code+boot+sw, /\beval\s*\(|new\s+Function\s*\(|document\.write\s*\(/);
});
test('no external runtime URLs except SVG namespace', async () => {
  const files = (await readdir(dir)).filter(f=>/\.(js|css|html)$/.test(f));
  const code = (await Promise.all(files.map(f=>readFile(join(dir,f),'utf8')))).join('\n');
  const urls = code.match(/https?:\/\/[^\s"'<>)]+/g) || [];
  const allowed = u => /^https?:\/\/www\.w3\.org\//.test(u)
    || /^https:\/\/chrispapasotiris\.github\.io/.test(u)                              // CSP connect-src pinned to our own Pages origin
    || /^https:\/\/github\.com\/\$\{repo\}\/releases\/download\//.test(u) // native installer download
    || u.replace(/;$/, '') === 'https://github.com'                                             // CSP connect-src host for the dev manifest
    || u.replace(/;$/, '') === 'https://api.github.com'
    || u.replace(/;$/, '') === 'https://raw.githubusercontent.com'                                         // CSP host: private dev repo REST API
    // LAN αμφίδρομος συγχρονισμός: μόνο ιδιωτική IPv4, ελέγχεται από parseSyncLink/isLanSyncUrl
    || /^http:\/\/\$\{host\}:\$\{link\.port\}\/orbit-sync\/\$\{link\.token\}[`,]*$/.test(u)
    || /^https:\/\/raw\.githubusercontent\.com\/\$\{owner\}\/\$\{repo\}\/main\/\$\{path\}[`,:]*/.test(u) // DNS fallback mirror
    || /^https:\/\/api\.github\.com\/repos\/\$\{owner\}\/\$\{repo\}\/contents\/\$\{path\}[`,:]*/.test(u) // DNS fallback mirror
    || u.replace(/[`,]*$/, '') === 'https://api.github.com/repos/'
    || /^https:\/\/api\.github\.com\/repos\/\$\{repo\}\$\{suffix\}/.test(u)                  // private dev repo asset API
    || /^https:\/\/api\.github\.com\/repos\/\$\{repo\}`/.test(u)                        // rename recovery: read current full_name
    || /^https:\/\/\$\{owner\}\.github\.io\/\$\{name\}\/[`,:]*/.test(u)                          // rename recovery: rebuilt Pages base
    || u.replace(/;$/, '') === 'https://objects.githubusercontent.com'                          // GitHub release asset CDN (redirect)
    || u.replace(/;$/, '') === 'https://release-assets.githubusercontent.com'
    || /^https:\/\/api\.github\.com\/repos\/\$\{repo\}\/releases\/tags\/\$\{tag\}[`,;]*/.test(u); // SHA-256 digest metadata
  assert.deepEqual(urls.filter(u=>!allowed(u)), []);
});
test('release integrity hashes match', async () => {
  for (const r of manifest.releases) {
    for (const f of r.files) {
      const buf = await readFile(join(root,'releases',r.version,f));
      const actual = 'sha256-' + createHash('sha256').update(buf).digest('base64');
      assert.equal(actual, r.integrity[f], `${r.version}/${f}`);
    }
  }
});
test('mobile solid layout primitives exist', async () => {
  const css = await readFile(join(dir,'styles.css'),'utf8');
  const app = await readFile(join(dir,'app.js'),'utf8');
  assert.match(css, /overscroll-behavior: none/);
  assert.match(css, /position: fixed/);
  assert.match(css, /week-mobile/);
  assert.match(css, /repeat\(var\(--weeks/);
  assert.match(app, /--weeks/);
  assert.match(app, /gesturestart/);
  assert.match(css, /grid-template-rows: 40px 36px/);
  assert.match(css, /touch-action: pan-y/);
  assert.match(css, /overflow-x: hidden/);
  assert.match(app, /lockDrawerHorizontalMotion/);
  assert.match(app, /id="syncScanBtn"/);
  assert.match(app, /id="themeBtn"/);
  assert.doesNotMatch(app, /id="themeBtn"[^>]*desktop-only/);
});
