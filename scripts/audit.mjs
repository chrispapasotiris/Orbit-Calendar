#!/usr/bin/env node
/** Static security + offline-readiness audit. Run: node scripts/audit.mjs */
import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { createHash } from 'node:crypto';

const root = process.cwd();
const results = [];
const check = (name, pass, detail='') => { results.push({name, pass, detail}); };
const read = p => readFile(join(root,p), 'utf8');

const index = await read('index.html');
const boot = await read('boot.js');
const sw = await read('sw.js');
const manifest = JSON.parse(await read('versions.json'));
const latest = manifest.latest;
const dir = join('releases', latest);
const files = await readdir(join(root,dir));
const jsFiles = files.filter(f=>f.endsWith('.js'));
const code = (await Promise.all(jsFiles.map(f=>read(join(dir,f))))).join('\n');

check('Strict CSP in bootstrap', /Content-Security-Policy/.test(index) && /default-src 'self'/.test(index) && !/'unsafe-eval'/.test(index));
check('No inline bootstrap script', !/<script>[\s\S]*?<\/script>/.test(index.replace(/<script src=[^>]+><\/script>/g,'')));
check('Solid mobile viewport', /user-scalable=no/.test(index) && /maximum-scale=1/.test(index));
check('No eval / new Function', !/\beval\s*\(|new\s+Function\s*\(/.test(code + boot + sw));
check('No document.write', !/document\.write\s*\(/.test(code + boot + sw));
const external = (code + boot + sw + index).match(/https?:\/\/[^\s"'<>)]+/g) || [];
const isAllowed = u => (/^https?:\/\/www\.w3\.org\//.test(u)
  // Consent-gated update endpoints only (GitHub Pages manifest + GitHub Release asset).
  || /^https:\/\/chrispapasotiris\.github\.io/.test(u)
  || /^https:\/\/github\.com\/\$\{repo\}\/releases\/download\//.test(u)
  // CSP connect-src host for the consent-gated dev-channel manifest.
  || u.replace(/;$/, '') === 'https://github.com'
  // GitHub serves release assets (SHA256SUMS.txt, dev manifest) from these hosts
  // via redirect; the native layer already pins them too.
  || u.replace(/;$/, '') === 'https://objects.githubusercontent.com'
  || u.replace(/;$/, '') === 'https://release-assets.githubusercontent.com'
  // Private dev repo: assets are only reachable via the authenticated REST API.
  || u.replace(/;$/, '') === 'https://api.github.com'
  || u.replace(/;$/, '') === 'https://raw.githubusercontent.com'
  // LAN αμφίδρομος συγχρονισμός: μόνο ιδιωτική IPv4, ελέγχεται από parseSyncLink/isLanSyncUrl
  || /^http:\/\/\$\{host\}:\$\{link\.port\}\/orbit-sync\/\$\{link\.token\}[`,]*$/.test(u)
  || /^https:\/\/raw\.githubusercontent\.com\/\$\{owner\}\/\$\{repo\}\/main\/\$\{path\}[`,:]*/.test(u)
  || /^https:\/\/api\.github\.com\/repos\/\$\{owner\}\/\$\{repo\}\/contents\/\$\{path\}[`,:]*/.test(u)
  || u.replace(/[`,]*$/, '') === 'https://api.github.com/repos/'
  || /^https:\/\/api\.github\.com\/repos\/\$\{repo\}\/releases\/tags\/\$\{tag\}[`,;]*$/.test(u)
  || /^https:\/\/api\.github\.com\/repos\/\$\{repo\}\$\{suffix\}/.test(u)
  // Ανάκαμψη μετονομασίας: το Pages URL δεν ακολουθεί rename, το API ναι.
  || /^https:\/\/api\.github\.com\/repos\/\$\{repo\}`/.test(u)
  || /^https:\/\/\$\{owner\}\.github\.io\/\$\{name\}\/[`,:]*/.test(u));
const allowedExternal = external.filter(u => !isAllowed(u));
check('No external runtime URLs', allowedExternal.length === 0, allowedExternal.join(', '));
check('Update network access stays consent-gated', /Ναι, επιτρέπω & έλεγχος/.test(await read(join(dir,'app.js'))) && /allowNet/.test(await read(join(dir,'app.js'))));
check('Native builds get an explicit update source', /orbit-config\.json/.test(await read(join(dir,'app.js'))) && /GITHUB_REPOSITORY/.test(await read('native/sync-web.mjs')));
check('Alert sounds are local and validated', /SOUND_IDS/.test(await read(join(dir,'core.js'))) && /data:audio\\\//.test(await read(join(dir,'core.js'))));
check('Service worker caches shell + release', /SHELL_FILES/.test(sw) && /RELEASE_FILES/.test(sw) && /orbit-release-/.test(sw));
check('Service worker keeps a bounded rollback cache set', /MAX_RELEASE_CACHES/.test(sw) && /pruneReleaseCaches/.test(sw) && /orbit-keep-versions/.test(sw));
check('Update check is consent-gated in UI', /Επιτρέπεις πρόσβαση στο internet/.test(await read(join(dir,'app.js'))));
check('versions.json integrity present', manifest.releases.every(r => r.files.every(f => r.integrity?.[f]?.startsWith('sha256-'))));
let integrityOk = true;
for (const r of manifest.releases) {
  for (const f of r.files) {
    const buf = await readFile(join(root,'releases',r.version,f));
    const actual = 'sha256-' + createHash('sha256').update(buf).digest('base64');
    if (actual !== r.integrity[f]) { integrityOk = false; console.error(`Integrity mismatch: ${r.version}/${f}`); }
  }
}
check('SHA-256 integrity matches files', integrityOk);
check('Latest release has mobile solid CSS', /overscroll-behavior: none/.test(await read(join(dir,'styles.css'))) && /week-mobile/.test(await read(join(dir,'styles.css'))));
check('Dynamic month rows', /--weeks/.test(await read(join(dir,'app.js'))) && /repeat\(var\(--weeks/.test(await read(join(dir,'styles.css'))));
check('Offline sync is encrypted and expiring', /AES-GCM/.test(await read(join(dir,'sync.js'))) && /SYNC_TTL_MS/.test(await read(join(dir,'sync.js'))) && /Δεν ανοίγει κανένα link|Αγνοήθηκε εξωτερικό link/.test(await read(join(dir,'app.js'))));
check('Solid mobile topbar + locked drawer', /grid-template-rows: 40px 36px/.test(await read(join(dir,'styles.css'))) && /touch-action: pan-y/.test(await read(join(dir,'styles.css'))) && /lockDrawerHorizontalMotion/.test(await read(join(dir,'app.js'))));
check('Topbar QR scanner + visible theme toggle', /id="syncScanBtn"/.test(await read(join(dir,'app.js'))) && /id="themeBtn"/.test(await read(join(dir,'app.js'))) && !/id="themeBtn"[^>]*desktop-only/.test(await read(join(dir,'app.js'))));

check('Dark mode keeps category text readable', /--cat-tint: 30%/.test(await read(join(dir,'styles.css'))) && !/--cat-soft:\$\{/.test(await read(join(dir,'app.js'))));
check('Sync has a camera-free file path', /id="syncSaveFile"/.test(await read(join(dir,'app.js'))) && /id="syncLoadFile"/.test(await read(join(dir,'app.js'))));
check('Desktop camera permission is origin-scoped', /setPermissionRequestHandler/.test(await read('native/desktop/main.cjs')) && /isTrustedOrigin/.test(await read('native/desktop/main.cjs')));

check('Bilingual UI with a language setting', /language: 'el'/.test(await read(join(dir,'core.js'))) && /id="setLang"/.test(await read(join(dir,'app.js'))) && manifest.releases.find(r=>r.version===latest).files.includes('i18n.js'));
check('Weekly programme with colour highlights', /buildWeeklyEvents/.test(await read(join(dir,'core.js'))) && /id="wpApply"/.test(await read(join(dir,'app.js'))) && /id="colorPicker"/.test(await read(join(dir,'app.js'))));
check('Month grid never reads past the sliced array', !/days\[41\]\)/.test((await read(join(dir,'app.js'))).split('function renderMonth')[1] || ''));
check('User content is excluded from translation', /data-nt/.test(await read(join(dir,'app.js'))));
check('Android raw sounds use safe prefixed resource names', /orbit_sound_\$\{f\}/.test(await read('native/android/brand-android.mjs')) && /orbit_sound_\$\{builtIn\}\.wav/.test(await read(join(dir,'app.js'))));
check('Desktop is offline-first with scoped installer IPC', /win\.loadFile\(localIndex\)/.test(await read('native/desktop/main.cjs')) && /orbit:download-installer/.test(await read('native/desktop/preload.cjs')));
const syncRecv = (await read(join(dir,'app.js'))).split('async function openSyncReceive()')[1].split('// ---------- Search')[0];
check('Sync cancel/close buttons all bound', /\$\$\('\[data-close\]', dialogEl\)\.forEach/.test(syncRecv));
check('Sync guards empty-package replace and offers two-way', /confirmReplace/.test(syncRecv) && /syncBack/.test(syncRecv));
const updApp = await read(join(dir,'app.js'));
check('In-app update never opens a browser for the APK', !/window\.open\(url, '_blank'\)/.test(updApp) && /OrbitUpdater/.test(updApp));
check('Update progress shows live MB and survives closing the panel', /function fmtMB/.test(updApp) && /function ensureWidget/.test(updApp) && /dl-bytes/.test(await read(join(dir,'styles.css'))));
check('Android updater plugin wired with install permission', /REQUEST_INSTALL_PACKAGES/.test(await read('native/android/install-updater-plugin.mjs')) && /node install-updater-plugin\.mjs/.test(await read('.github/workflows/native.yml')));
check('APK signing key is stable across CI builds', /signingConfigs\.orbit/.test(await read('native/android/sign-android.mjs')) && /node sign-android\.mjs/.test(await read('.github/workflows/native.yml')));

check('Backups are written through a real platform API and verified', /await saveTextFile\(name, content, type\)/.test(updApp) && /ACTION_CREATE_DOCUMENT/.test(await read('native/android/plugin/OrbitFilesPlugin.java')) && /dialog\.showSaveDialog/.test(await read('native/desktop/main.cjs')));
check('Backup documents are checksummed and tamper-evident', /sha256-/.test(await read(join(dir,'backup.js'))) && /checksum δεν ταιριάζει/.test(await read(join(dir,'backup.js'))));
check('Destructive writes always take a safety snapshot', /snapshotReason: 'before-import'/.test(updApp) && /snapshotReason: 'before-sync-replace'/.test(updApp) && /takeSnapshot\('before-update'\)/.test(updApp) && /async function openSnapshots/.test(updApp));
check('Dev channel is a separate app with separate data', /app\.orbit\.calendar\.dev/.test(await read('native/apply-channel.mjs')) && /app\.setPath\('userData'/.test(await read('native/desktop/main.cjs')));
const devYml = await read('.github/workflows/dev.yml');
check('Dev builds are prereleases and stable stays the public Latest', /--prerelease/.test(devYml) && /--latest=false/.test(devYml) && /make_latest: true/.test(await read('.github/workflows/native.yml')));
check('Dev builds publish only to a separate PRIVATE repo', /ORBIT_DEV_REPO/.test(devYml) && /secrets\.ORBIT_DEV_REPO_TOKEN/.test(devYml) && /resolve-dev-repo\.mjs/.test(devYml) && !/softprops\/action-gh-release/.test(devYml));
check('Only the owner can run dev builds', (devYml.match(/github\.actor == github\.repository_owner/g)||[]).length >= 2);
check('The public repo gets no write access from the dev workflow', /permissions:\s*\n\s*contents: read/.test(devYml));
check('Dev repo access needs a token and never ships one in the bundle', /usesPrivateDevRepo/.test(await read(join(dir,'app.js'))) && /Contents: Read-only/.test(await read(join(dir,'app.js'))) && /TOKEN_KEY = 'orbit\.dev\.token\.v1'/.test(await read(join(dir,'dev-repo.js'))));
check('The dev token is never exported in a backup or diagnostics', !/devToken|TOKEN_KEY|token/.test(await read(join(dir,'backup.js'))) && !/token/i.test(await read(join(dir,'feedback.js'))));
check('The dev token is sent only to api.github.com, never to redirect hosts', /isDevApiAssetUrl\(url\)/.test(await read('native/desktop/main.cjs')) && /nextToken = isDevApiAssetUrl\(next\) \? token : ''/.test(await read('native/desktop/main.cjs')) && /isDevApiAssetUrl\(current\)/.test(await read('native/android/plugin/OrbitUpdaterPlugin.java')));
check('Each channel can only fetch its own release assets', /CHANNEL === 'dev' \? 'dev-' : 'native-'/.test(await read('native/desktop/main.cjs')) && /function releaseTag/.test(updApp));
const swList = JSON.parse((sw.match(/const RELEASE_FILES = (\[[\s\S]*?\]);/)||[,'[]'])[1].replace(/'/g,'"'));
const latestFiles = manifest.releases.find(r=>r.version===latest).files;
check('Service worker precaches every file of the latest release', latestFiles.every(f=>swList.includes(f)), latestFiles.filter(f=>!swList.includes(f)).join(', '));
check('Android APK is validated before the system installer sees it', /private String validateApk\(/.test(await read('native/android/plugin/OrbitUpdaterPlugin.java')) && /getPackageArchiveInfo/.test(await read('native/android/plugin/OrbitUpdaterPlugin.java')) && /FLAG_TEST_ONLY/.test(await read('native/android/plugin/OrbitUpdaterPlugin.java')));
check('Android updater accepts both release channels', /releases\/download\/dev-/.test(await read('native/android/plugin/OrbitUpdaterPlugin.java')));
check('Install permission is explained before the system warning', /function explainInstallPermission/.test(updApp) && /Η άδεια δίνεται μία φορά/.test(updApp));
check('Feedback never leaks event content', !/events:/.test(await read(join(dir,'feedback.js'))) && /Ποτέ/.test(updApp) && /function buildDiagnostics/.test(await read(join(dir,'feedback.js'))));
check('Feedback transport is honest about not being wired yet', /sent: false, reason: 'not-configured'/.test(await read(join(dir,'feedback.js'))) && /Η αποστολή δεν είναι ενεργή ακόμη/.test(updApp));
check('Developer roadmap is present and sanitized', /function openRoadmap/.test(updApp) && /function normalizeRoadmap/.test(await read(join(dir,'feedback.js'))));
check('A new native bundle boots its own release (web stays consent-gated)', /var isNative = !!\(window\.Capacitor \|\| location\.protocol === 'file:'\)/.test(boot) && /bundledDefault/.test(boot) && /if \(isNative && bundledChanged/.test(boot));
check('Android installs through a PackageInstaller session', /MODE_FULL_INSTALL/.test(await read('native/android/plugin/OrbitUpdaterPlugin.java')) && /session\.commit\(pi\.getIntentSender\(\)\)/.test(await read('native/android/plugin/OrbitUpdaterPlugin.java')));
check('Stopping the camera fully releases the capture device', /video\.srcObject = null/.test(updApp) && /removeAttribute\('src'\)/.test(updApp) && /stopCam\(true\)/.test(updApp));
check('Sync QR is large and error-corrected enough to scan', /window\.qrcode\(0, ecc\)/.test(updApp) && /ecc: 'H', target: 560/.test(updApp) && /ecc: 'M', target: 560/.test(updApp) && /Math\.max\(4, Math\.floor\(target/.test(updApp) && /const quiet = cell \* 4;/.test(updApp));
check('Sync distinguishes a wrong code from a damaged scan', /e\.code = 'bad-code'/.test(await read(join(dir,'sync.js'))) && /e\.code = 'corrupt-payload'/.test(await read(join(dir,'sync.js'))));
check('Single-chunk sync hides the dead QR navigation buttons', /const multi = pkg\.chunks\.length > 1;/.test(updApp) && /b\.hidden = !multi;/.test(updApp));
check('A noncommercial license is shipped', (await read('LICENSE')).includes('PolyForm Noncommercial License 1.0.0') && /Required Notice:/.test(await read('LICENSE')));
const deployYml = await read('.github/workflows/deploy.yml');
check('Pages artifact name is unique per attempt so re-runs deploy', /name: github-pages-\$\{\{ github\.run_attempt \}\}/.test(deployYml) && /artifact_name: github-pages-\$\{\{ github\.run_attempt \}\}/.test(deployYml));
check('No workflow pins a Node 20 action runtime', !(await Promise.all(['deploy.yml','native.yml','dev.yml'].map(f=>read(join('.github/workflows',f))))).some(t=>/actions\/(checkout|setup-node)@v[1-4]\b/.test(t) || /actions\/(upload-pages-artifact|deploy-pages|configure-pages|upload-artifact|download-artifact)@v[1-4]\b/.test(t)));

const pluginSrc = await read('native/android/plugin/OrbitUpdaterPlugin.java');
const desktopSrc = await read('native/desktop/main.cjs');
check('Sync code fingerprint costs a full PBKDF2 (no cheap-hash shortcut)', /deriveBits\(code, salt\)/.test(await read(join(dir,'sync.js'))) && /orbit-code-check-v2/.test(await read(join(dir,'sync.js'))) && !/s\.digest\('SHA-256', data\)/.test(await read(join(dir,'sync.js'))));
check('Pages publishes only the staged site, never the whole repo', /node scripts\/stage-site\.mjs/.test(deployYml) && /path: '_site'/.test(deployYml) && !/path: '\.'/.test(deployYml));
check('Site staging refuses to publish key material', /p12\|pfx\|jks\|keystore\|pem\|key/.test(await read('scripts/stage-site.mjs')));
// Σε αποσυμπιεσμένο zip δεν υπάρχει .git — οι έλεγχοι git παρακάμπτονται με
// σαφή ένδειξη. Στο CI το git είναι υποχρεωτικό και δεν παρακάμπτεται τίποτα.
async function gitTracked() {
  try {
    return (await import('node:child_process')).execFileSync('git', ['ls-files'], { encoding: 'utf8', stdio: ['ignore','pipe','ignore'] }).split('\n');
  } catch {
    if (process.env.CI || process.env.GITHUB_ACTIONS) throw new Error('git ls-files απέτυχε μέσα στο CI.');
    return null;
  }
}
const trackedAll = await gitTracked();
const trackedKeys = (trackedAll || []).filter(f=>/\.(p12|pfx|jks|keystore)$/i.test(f));
check('No signing keystore is committed', trackedKeys.length === 0, trackedAll ? trackedKeys.join(', ') : 'skip: όχι git repo');
check('Android signing requires secrets with no public fallback', !/'orbit-calendar'/.test(await read('native/android/sign-android.mjs')) && /Δεν υπάρχει πλέον fallback/.test(await read('native/android/sign-android.mjs')));
check('Installers are hash-verified before install on both platforms', /sha256Of\(dest\)/.test(pluginSrc) && /Λείπει το checksum/.test(pluginSrc) && /createHash\('sha256'\)\.update\(fs\.readFileSync\(saved\)\)/.test(desktopSrc) && /function fetchAssetHash/.test(updApp));
check('CI publishes installer checksums for both channels', /make-checksums\.mjs artifacts/.test(await read('.github/workflows/native.yml')) && /make-checksums\.mjs artifacts/.test(await read('.github/workflows/dev.yml')));
check('Android pins the repo and re-checks every redirect hop', /expectedRepo\(\)/.test(pluginSrc) && /isAllowedRedirect\(next\)/.test(pluginSrc));

const sdkYmls = await Promise.all(['native.yml','dev.yml'].map(f=>read(join('.github/workflows',f))));
check('Android SDK setup does not depend on hardcoded runner paths', sdkYmls.every(y=>/android-actions\/setup-android@be39fa834029ff78f1a44aa3bb0819b8fc2bd8fd/.test(y)) && sdkYmls.every(y=>!/usr\/local\/lib\/android\/sdk/.test(y)));

const signSteps = await Promise.all(['native.yml','dev.yml'].map(f=>read(join('.github/workflows',f))));
check('Missing signing secrets fail early and name the repo', signSteps.every(y=>/Λείπουν ή είναι κενά τα secrets/.test(y) && /\$GITHUB_REPOSITORY/.test(y) && /ΟΧΙ Variables/.test(y)));
check('A decoded keystore is checked before Gradle sees it', signSteps.every(y=>/! -s signing\/custom\.p12/.test(y)));

const keyScript = await read('scripts/make-signing-key.mjs');
check('A signing key can be made without Java, and never silently replaced', /openssl/.test(keyScript) && !/execFileSync\('keytool'/.test(keyScript) && /await access\(p12\)/.test(keyScript) && /'-name', 'orbit'/.test(keyScript) && /rm\(keyPem, \{ force: true \}\)/.test(keyScript));
check('Key generation writes outside the repo with restrictive permissions', /homedir\(\), 'orbit-keys'/.test(keyScript) && /chmod\(p12, 0o600\)/.test(keyScript) && /'-info'/.test(keyScript));

const gradleSummary = await read('scripts/gradle-error-summary.mjs');
check('A failed Gradle build surfaces its real error, not 9000 lines', /FAILURE/.test(gradleSummary) && /Keystore was tampered with/.test(gradleSummary) && sdkYmls.every(y=>/gradle-error-summary\.mjs/.test(y) && /PIPESTATUS\[0\]/.test(y)));
check('The full Gradle log is kept as an artifact even when the build fails', sdkYmls.every(y=>/if: always\(\)/.test(y) && /path: native\/android\/gradle\.log/.test(y)));

const mirrorInit = await read('native/android/ci-mirror.init.gradle');
check('Android avoids Maven Central rate limits via the official Google mirror', /maven-central\.storage-download\.googleapis\.com\/maven2/.test(mirrorInit) && /pluginManagement\.repositories/.test(mirrorInit) && /buildscript\.repositories/.test(mirrorInit) && sdkYmls.every(y=>/--init-script \.\.\/ci-mirror\.init\.gradle/.test(y)));
check('Gradle dependencies are cached so CI stops hammering Maven Central', sdkYmls.every(y=>/actions\/cache@55cc8345863c7cc4c66a329aec7e433d2d1c52a9/.test(y) && /~\/\.gradle\/caches\/modules-2/.test(y)));

// Κάθε job που τρέχει script του repo ΠΡΕΠΕΙ να κάνει checkout πρώτα.
// Χωρίς αυτό ο runner δεν έχει τα αρχεία και πέφτει με MODULE_NOT_FOUND
// (έγινε στο release job του native.yml: έλειπε το make-checksums.mjs).
function jobsNeedingCheckout(yml) {
  const lines = yml.split('\n');
  const jobs = [];
  let cur = null;
  let inJobs = false;
  for (const line of lines) {
    if (/^jobs:\s*$/.test(line)) { inJobs = true; continue; }
    if (inJobs && /^\S/.test(line)) { inJobs = false; }
    if (!inJobs) continue;
    const m = /^  ([A-Za-z0-9_-]+):\s*$/.exec(line);
    if (m) { cur = { name: m[1], body: [] }; jobs.push(cur); continue; }
    if (cur) cur.body.push(line);
  }
  return jobs
    .filter(j => j.body.some(l => /node\s+(\.\.\/)*scripts\//.test(l)))
    .filter(j => !j.body.some(l => /uses:\s*actions\/checkout@/.test(l)))
    .map(j => j.name);
}
const allYmls = await Promise.all(['deploy.yml','native.yml','dev.yml'].map(f=>read(join('.github/workflows',f))));
const missingCheckout = [];
['deploy.yml','native.yml','dev.yml'].forEach((f,n)=>{
  for (const j of jobsNeedingCheckout(allYmls[n])) missingCheckout.push(`${f}:${j}`);
});
check('Every CI job that runs a repo script checks out the repo first', missingCheckout.length === 0, missingCheckout.join(', '));

const pruneSrc = await read('scripts/prune-artifacts.mjs');
check('Build logs and key material can never be published to a Release', /NEVER = .*log/.test(pruneSrc) && /p12\|pfx\|jks\|keystore/.test(pruneSrc) && sdkYmls.every(y=>/prune-artifacts\.mjs artifacts/.test(y)));
check('Release jobs download only installer artifacts, not every artifact', /pattern: orbit-\*/.test(await read('.github/workflows/native.yml')) && /pattern: orbit-dev-\*/.test(await read('.github/workflows/dev.yml')));

const devYmlText = await read('.github/workflows/dev.yml');
const devVerify = devYmlText.slice(devYmlText.indexOf('\n  verify:'), devYmlText.indexOf('\n  desktop:'));
check('Dev builds refuse to start without publishing config', /Check dev publishing config before building/.test(devVerify) && /ORBIT_DEV_REPO_TOKEN/.test(devVerify) && /ORBIT_DEV_REPO/.test(devVerify));
check('The dev token and private-repo check happen before building, not after', /resolve-dev-repo\.mjs/.test(devVerify) && devYmlText.indexOf('Check dev publishing config') < devYmlText.indexOf('\n  desktop:'));

// Owner-only εργαλεία ζουν στο private/ (gitignored). Στο CI δεν υπάρχουν,
// άρα οι έλεγχοί τους τρέχουν μόνο τοπικά.
const hasPrivate = await read('private/scripts/check-dev-token.mjs').then(()=>true).catch(()=>false);
const tokenCheck = hasPrivate ? await read('private/scripts/check-dev-token.mjs') : '';
check('The dev token diagnostic never leaks or persists the token', !hasPrivate || /_writeToOutput/.test(tokenCheck) && !/writeFile|appendFile|localStorage/.test(tokenCheck) && !(tokenCheck.match(/console\.(log|error)\([^\n]*/g)||[]).some(l=>/\$\{token\}|\+\s*token\b/.test(l)));

check('The dev token diagnostic never invents a repo name; the user supplies it', !hasPrivate || (!/Dev-s-Calendar/.test(tokenCheck) && !/Agent-s-Calendar/.test(tokenCheck) && /Ποιο ιδιωτικό repo να ελέγξω/.test(tokenCheck) && /\/user\/repos\?per_page=100/.test(tokenCheck)));

const devResolve = await read('scripts/resolve-dev-repo.mjs');
check('The dev repo may be given as a bare name; the owner is taken from the running repo', /raw\.includes\('\/'\)/.test(devResolve) && /currentRepo\.split\('\/'\)\[0\]/.test(devResolve));
check('CI never swallows the GitHub API error when checking dev access', /body\.message/.test(devResolve) && !/--jq \.private 2>\/dev\/null/.test(await read('.github/workflows/dev.yml')));

const ensureDev = await read('scripts/ensure-dev-repo.mjs');
check('An empty private dev repo is initialised before publishing releases', /contents\/README\.md/.test(ensureDev) && /409/.test(ensureDev) && /after\.status === 200/.test(ensureDev) && /ensure-dev-repo\.mjs/.test(await read('.github/workflows/dev.yml')));
check('Dev publishing never masks a failed release create behind an upload', !/\|\| gh release upload/.test(await read('.github/workflows/dev.yml')));

const cleanupSrc = hasPrivate ? await read('private/scripts/cleanup.mjs') : '';
check('Cleanup is dry-run by default and protects keys and tracked files', !hasPrivate || /--delete/.test(cleanupSrc) && /PROTECTED/.test(cleanupSrc) && /tracked\.has/.test(cleanupSrc) && /ls-files/.test(cleanupSrc));

const renameSrc = hasPrivate ? await read('private/scripts/rename-repo.mjs') : '';
check('The rename helper cannot rewrite immutable release files', !hasPrivate || /!f\.startsWith\('releases\/'\)/.test(renameSrc) && /ls-files/.test(renameSrc));

// Owner-only υλικό (προσωπικοί οδηγοί, διαγνωστικά, ονόματα repo) δεν πρέπει
// να είναι committed nor published. Το GitHub repo είναι δημόσιο.
const trackedPrivate = (trackedAll || []).filter(f=>f.startsWith('private/'));
check('Owner-only docs and tools are never committed to the public repo', trackedPrivate.length === 0, trackedAll ? trackedPrivate.join(', ') : 'skip: όχι git repo');
const gi = await read('.gitignore');
check('The private/ directory is gitignored', /^private\/$/m.test(gi));
const stageSrc = await read('scripts/stage-site.mjs');
check('Pages staging uses an allow-list that excludes owner-only material', /const FILES = \[/.test(stageSrc) && /const DIRS = \['icons', 'releases', 'vendor'\]/.test(stageSrc) && !/private/.test(stageSrc));
const publicDocs = await Promise.all(['README.md','NATIVE.md','CHANGELOG.md','SECURITY.md'].map(f=>read(f)));
check('Public docs contain no owner-specific repo or machine paths', !publicDocs.some(t=>/Agent-s-Calendar|myusername|calendar-backup/.test(t)));

// 1.2.7: το sync ήταν η μόνη δίοδος εισαγωγής χωρίς όρια μεγέθους.
const syncLatest = await read(join(dir, 'sync.js'));
check('Sync caps decompressed size during streaming, not after', /MAX_SYNC_PLAIN_BYTES/.test(syncLatest) && /total > MAX_SYNC_PLAIN_BYTES/.test(syncLatest) && /getReader\(\)/.test(syncLatest));
check('Sync caps event count and payload size like backup does', /MAX_SYNC_EVENTS = 20000/.test(syncLatest) && /data\.events\.length > MAX_SYNC_EVENTS/.test(syncLatest) && /raw\.length > MAX_SYNC_PAYLOAD_CHARS/.test(syncLatest));

// 1.2.8: το Pages URL δεν ακολουθεί μετονομασία repo, το REST API ναι.
const updAppLatest = await read(join(dir, 'app.js'));
check('Update check can recover from a renamed repo without a browser', /async function discoverUpdateSource/.test(updAppLatest) && /full_name/.test(updAppLatest) && /attempt\(found\.base\)/.test(updAppLatest));
check('A saved update source is validated before it is trusted', /github\\\.io/.test(updAppLatest) && /readSavedSource/.test(updAppLatest) && /const repo = updateSource\(\)\.repo/.test(updAppLatest));
const cspRoot = (await read('index.html')).match(/Content-Security-Policy" content="([^"]+)"/)[1];
const cspRel = (await read(join(dir,'index.html'))).match(/Content-Security-Policy" content="([^"]+)"/)[1];
check('The release document CSP is not weaker than the root CSP', cspRel === cspRoot);

// 1.2.9: η αποτυχία ενημέρωσης δεν βαφτίζεται «μετονομασία» ό,τι κι αν γίνει.
const ufApp = await read(join(dir, 'app.js'));
check('Update failures report the real cause and the URL that was tried', /function updateFailure\(/.test(ufApp) && /navigator\.onLine === false/.test(ufApp) && /Δοκιμάστηκε: /.test(ufApp) && /throw updateFailure\(first, base\)/.test(ufApp));

// 1.3.0: το Android WebView μπλοκάρει cross-origin fetch· η Java όχι.
const nativeHttpApp = await read(join(dir, 'app.js'));
const nativeJava = await read('native/android/plugin/OrbitUpdaterPlugin.java');
check('Android reads update metadata over native HTTP, not the WebView', /async function httpText/.test(nativeHttpApp) && /plugin\.fetchText\(\{ url \}\)/.test(nativeHttpApp) && /public void fetchText/.test(nativeJava));
check('Native text fetch pins hosts, re-checks redirects and caps the response', /isAllowedTextUrl/.test(nativeJava) && /setInstanceFollowRedirects\(false\)/.test(nativeJava) && /8 \* 1024 \* 1024/.test(nativeJava));

check('Update metadata survives a blocked github.io DNS (raw + API mirrors)', /function mirrorUrls\(/.test(await read(join(dir, 'app.js'))) && /raw\.githubusercontent\.com/.test(await read(join(dir, 'app.js'))) && /unwrapApiContents/.test(await read(join(dir, 'app.js'))) && /raw\.githubusercontent\.com/.test(await read('native/android/plugin/OrbitUpdaterPlugin.java')));

const joinApp = await read(join(dir, 'app.js'));
check('Two-way live sync: one QR, one code, both devices updated, LAN-only + TTL', /async function syncHostFlow/.test(joinApp) && /syncReply\(\{ id, payload: replyPayload \}\)/.test(joinApp) && /async function syncJoinFlow/.test(joinApp) && /isLanSyncUrl/.test(await read('native/android/plugin/OrbitUpdaterPlugin.java')) && /10 \* 60 \* 1000/.test(await read('native/desktop/main.cjs')));

// 1.5.0 — custom επανάληψη, πίνακας σημειώσεων, opt-in ιστορικό τίτλων.
const v15app = await read(join(dir, 'app.js'));
const v15core = await read(join(dir, 'core.js'));
check('Custom recurrence is bounded and survives ICS round-trip', /export const MAX_INTERVAL/.test(v15core) && /export function normalizeInterval/.test(v15core) && /INTERVAL=\$\{e\.recurrence\.interval\}/.test(v15core) && /const interval = normalizeInterval\(/.test(v15core) && /const steps = index \* step/.test(v15core));
check('Notes panel escapes user content and never opens external links', /class="note-body" data-nt>\$\{h\(e\.notes\)\}/.test(v15app) && /data-goto="\$\{h\(e\.id\)\}"/.test(v15app) && !/function gotoEventFromNotes[\s\S]{0,600}window\.open/.test(v15app));
check('Title history is opt-in, stores only titles, and is wiped when disabled', /titleHistoryEnabled: false/.test(v15core) && /s\.titleHistoryEnabled \? normalizeHistory\(s\.titleHistory\) : \[\]/.test(v15core) && /if \(this\.settings\.titleHistoryEnabled\)/.test(await read(join(dir, 'storage.js'))));
check('Title suggestions ignore accents/case/final sigma', /normalize\('NFD'\)/.test(await read(join(dir, 'history.js'))) && /replace\(\/ς\/g, 'σ'\)/.test(await read(join(dir, 'history.js'))));

let fail = 0;
for (const r of results) { console.log(`${r.pass?'✅':'❌'} ${r.name}${r.detail?' — '+r.detail:''}`); if (!r.pass) fail++; }
console.log(`\n${results.length-fail}/${results.length} checks passed`);
process.exit(fail ? 1 : 0);
