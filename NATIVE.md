# Native apps από το GitHub

Το Orbit παραμένει web/PWA στη βάση του, αλλά μπορεί να τυλιχτεί σε κανονικές εφαρμογές:

- **Windows 10/11:** `.exe` installer (NSIS)
- **Linux / Mint Cinnamon:** `.AppImage` και `.deb`
- **Android:** `.apk` (release-signed για sideload· στην πρώτη μετάβαση από παλιά debug έκδοση απαιτείται μία απεγκατάσταση, με backup πρώτα)

Δεν χρησιμοποιείται server για τα δεδομένα και δεν υπάρχει διανομή μέσω Google/Microsoft/app stores. Τα native builds μπορούν να τρέχουν fully bundled/offline και διατίθενται μόνο από GitHub Releases/Artifacts ή απευθείας.

## Πώς βγαίνουν τα installers

Το workflow `.github/workflows/native.yml` χτίζει αυτόματα:

1. Desktop Windows/Linux με Electron + electron-builder
2. Android APK με Capacitor

Τρέχει είτε χειροκίνητα είτε σε tag. Πριν από κάθε native build τρέχουν τα ίδια web tests + security/offline audit, ώστε να μην περνάει native build αν έχει σπάσει η web βάση.

### Χειροκίνητα

Στο GitHub repo:

```text
Actions → Build native apps → Run workflow
```

Μετά κατέβασε τα artifacts από το completed run:

- `orbit-desktop-windows-latest`
- `orbit-desktop-ubuntu-latest`
- `orbit-android-apk` → `Orbit-Calendar-<έκδοση>-android.apk

### Με tag / Release

```bash
git tag native-1.0.7
git push origin native-1.0.7
```

Τα αρχεία θα ανέβουν και στο GitHub Release. Αν έχεις ήδη φτιάξει tag πάνω σε αποτυχημένο commit, κάνε πρώτα το fix push στο `main`, τρέξε χειροκίνητα το workflow για επιβεβαίωση, και μετά ξαναφτιάξε το tag στο σωστό commit.

## Εγκατάσταση

### Windows

Τρέξε το `.exe`. Αν είναι unsigned, το SmartScreen μπορεί να προειδοποιήσει· πάτα **More info → Run anyway** μόνο αν το κατέβασες από το δικό σου repo.

### Linux Mint / Cinnamon

AppImage:

```bash
chmod +x Orbit-Calendar-*.AppImage
./Orbit-Calendar-*.AppImage
```

Ή deb:

```bash
# Πρόσεξε το όνομα: τα .deb λέγονται amd64, όχι x86_64.
sudo apt install ./Orbit-Calendar-1.2.4-linux-amd64.deb
```

Αν το `apt` πει «Unsupported file», το αρχείο δεν υπάρχει με αυτό ακριβώς το
όνομα. Έλεγξε με `ls Orbit-Calendar-*`. Τα `.AppImage` χρησιμοποιούν `x86_64`,
τα `.deb` χρησιμοποιούν `amd64`.

### Android

Εγκατάσταση του `.apk` με sideload. Θα χρειαστεί να επιτρέψεις εγκατάσταση από άγνωστες πηγές για τον browser/file manager που το ανοίγει.

## Σημαντικές σημειώσεις

- Τα Android APK είναι **release-signed** με σταθερό κλειδί (βλ. «Σταθερή υπογραφή Android») ώστε οι in-app ενημερώσεις να εγκαθίστανται από πάνω. Το workflow παράγει το signed APK και το μετονομάζει σε `Orbit-Calendar-<έκδοση>-android.apk`. Δεν υπάρχει διανομή μέσω Google Play ή άλλου store. Η παλιά **debug** έκδοση (πριν το σταθερό κλειδί) απαιτεί μία απεγκατάσταση πριν την πρώτη release-signed εγκατάσταση.
- Windows/Linux installers είναι **unsigned** εκτός αν προσθέσεις code-signing certificates.
- Για διανομή σε φίλους, προτίμησε GitHub Releases. Αν χρειαστεί μελλοντικά signed Android release, θα είναι πάλι για απευθείας διάθεση, όχι για store.
- Το `native/desktop/config.json` μπορεί προαιρετικά να δείχνει στο GitHub Pages URL. Αν είναι κενό, χρησιμοποιεί μόνο τα bundled αρχεία.
- Το desktop Electron δίνει πλέον άδεια κάμερας **μόνο** στο origin της εφαρμογής, ώστε να δουλεύει η σάρωση QR στον υπολογιστή.
- Το Android build παίρνει το **εικονίδιο του Orbit** σε όλες τις πυκνότητες και το πραγματικό `versionName`, αντί για το default εικονίδιο/έκδοση `1.0` του Capacitor template.
- Το Android manifest παίρνει αυτόματα `INTERNET` για το consent-gated update check και `CAMERA` για το QR scanner, με το camera feature ως `required="false"` ώστε να μην αποκλείονται συσκευές χωρίς κάμερα.

## Ενημερώσεις μέσα από τα native apps

Το APK και τα desktop installers είναι **bundled**: περιέχουν τα web αρχεία μέσα τους. Χωρίς ρητή πηγή ενημερώσεων θα διάβαζαν το δικό τους `versions.json` και δεν θα έβρισκαν ποτέ νέα έκδοση.

Το workflow περνάει πλέον το `GITHUB_REPOSITORY` στο `npm run sync`, το οποίο γράφει `orbit-config.json` με:

```json
{ "pagesUrl": "https://<owner>.github.io/<repo>/", "repo": "<owner>/<repo>", "channel": "stable" }
```

Στο dev build το `channel` είναι `"dev"` και υπάρχει επιπλέον `devRepo`, π.χ.:

```json
{ "pagesUrl": "…", "repo": "<owner>/<repo>", "devRepo": "<owner>/<private-repo>", "channel": "dev" }
```

Οπότε η Dev εφαρμογή διαβάζει το `dev-channel/versions-dev.json` **από το
ιδιωτικό repo**, μέσω του GitHub API με read-only token. Τα assets ιδιωτικού
repo δεν κατεβαίνουν ανώνυμα. Δες τις σημειώσεις ρύθμισης του κατόχου.
Το stable δεν έχει `devRepo`, άρα δεν μπορεί να φτάσει το ιδιωτικό feed.

Έτσι ο έλεγχος ενημερώσεων πάει στο GitHub Pages, πάντα μετά από ρητή συγκατάθεση. Η εγκατάσταση:

- **PWA:** λήψη της νέας έκδοσης στην cache + ενεργοποίηση, με μπάρα προόδου και SHA-256 έλεγχο.
- **Windows/Linux:** λήψη του installer μέσα από το Electron main process, με ζωντανή μπάρα `X.X MB / Y.Y MB`, πρόοδο στη taskbar και σμίκρυνση σε βελάκι στη γωνία. Η εγκατάσταση ξεκινά με κουμπί μέσα στην εφαρμογή.
- **Android:** λήψη του APK **μέσα στην εφαρμογή** από το plugin `OrbitUpdater`, με πρόοδο στις ειδοποιήσεις όταν κλείσεις το πλαίσιο, και εγκατάσταση με ένα tap μέσω FileProvider. **Δεν ανοίγει browser** — αυτό ήταν η παλιά συμπεριφορά και έχει καταργηθεί.

## Τι διορθώθηκε στο native CI

- **Android:** δεν χρησιμοποιείται πλέον το `android-actions/setup-android` με το παλιό πακέτο `tools`. Το workflow χρησιμοποιεί το προεγκατεστημένο `sdkmanager`, αποδέχεται τις άδειες μη διαδραστικά και εγκαθιστά μόνο `platform-tools`, `platforms;android-34`, `build-tools;34.0.0`.
- **Linux desktop:** το `package.json` έχει `homepage`, `repository` και `author.email`, και το `electron-builder.yml` ορίζει Linux `maintainer`, ώστε να χτίζεται το `.deb`.
- **Windows desktop:** το `publish: null` εμποδίζει το electron-builder να συμπεράνει GitHub publisher από το `GH_TOKEN` και να σκάσει στο update-info στάδιο. Τα αρχεία ανεβαίνουν στο Release από το ξεχωριστό GitHub Actions job, όχι από το electron-builder.

## Τοπικό build (προαιρετικά)

Desktop:

```bash
cd native/desktop
npm install
npm run sync
npm run dist
```

Android:

```bash
cd native/android
npm install
npm run sync
npx cap add android
npx cap sync android
node patch-manifest.mjs
node brand-android.mjs
cd android
./gradlew assembleDebug
```


## Σταθερή υπογραφή Android (απαραίτητη για in-app ενημερώσεις)

Το Android εγκαθιστά ενημέρωση **μόνο** αν η υπογραφή είναι ίδια με του εγκατεστημένου app.
Τα GitHub runners φτιάχνουν νέο debug keystore σε κάθε run, γι' αυτό το workflow τρέχει
το `native/android/sign-android.mjs` και χρησιμοποιεί **σταθερό κλειδί**.

**Το κλειδί πρέπει να είναι δικό σου και να βρίσκεται ΜΟΝΟ σε GitHub Secrets.**
Παλαιότερα υπήρχε ένα keystore μέσα στο repo με hardcoded κωδικό, και το Pages
ανέβαζε όλο το repo — άρα κλειδί και κωδικός ήταν δημόσια. Οποιοσδήποτε μπορούσε
να υπογράψει ψεύτικη «ενημέρωση» που το Android θα δεχόταν ως γνήσια.
Αυτό αφαιρέθηκε: **δεν υπάρχει πλέον fallback κλειδί.** Χωρίς secrets το build σταματά.

### Φτιάξε το δικό σου κλειδί (μία φορά)

Τρέξε στον υπολογιστή σου, **όχι** στο CI. Έχεις δύο τρόπους — διάλεξε έναν.

#### Τρόπος Α — αυτόματο script (δεν χρειάζεται Java) ✅ προτείνεται

```bash
cd ~/calendar
node scripts/make-signing-key.mjs
# ή: npm run make-key
```

Το script χρησιμοποιεί το `openssl` (υπάρχει σχεδόν παντού), φτιάχνει έγκυρο
PKCS12 με alias `orbit`, RSA 4096, ισχύ 10000 ημερών, το ελέγχει ότι διαβάζεται,
και γράφει **εκτός του repo**:

```
~/orbit-keys/orbit-release.p12   ← το κλειδί (κράτα το offline)
~/orbit-keys/orbit-release.b64   ← αυτό πάει στο GitHub Secret
```

Αν δεν δώσεις κωδικό, φτιάχνει έναν δυνατό τυχαίο και **στον τυπώνει μία φορά** —
βάλ' τον αμέσως σε password manager. Για να βάλεις δικό σου:

```bash
ORBIT_NEW_KEY_PASSWORD='ο-κωδικός-σου' node scripts/make-signing-key.mjs
```

Το script **δεν αντικαθιστά** υπάρχον κλειδί — αν βρει `orbit-release.p12` σταματά,
γιατί η αλλαγή κλειδιού σπάει τις ενημερώσεις των ήδη εγκατεστημένων app.

#### Τρόπος Β — keytool (χρειάζεται Java)

Αν σου γράψει `Command 'keytool' not found`, δεν έχεις Java:

```bash
sudo apt install openjdk-17-jre-headless
```

Μετά:

```bash
mkdir -p ~/orbit-keys && cd ~/orbit-keys
keytool -genkeypair -v \
  -keystore orbit-release.p12 -storetype PKCS12 \
  -alias orbit -keyalg RSA -keysize 4096 -validity 10000 \
  -dname "CN=Orbit Calendar, O=Orbit, C=GR"
base64 -w0 orbit-release.p12 > orbit-release.b64
```

Θα σου ζητήσει κωδικό. **Διάλεξε έναν δυνατό και κράτα τον** — χωρίς αυτόν δεν
μπορείς να βγάλεις ποτέ ξανά ενημέρωση για την εγκατεστημένη εφαρμογή.

### Βάλε τα Secrets

Repo → **Settings → Secrets and variables → Actions → New repository secret**:

| Secret | Τιμή |
| --- | --- |
| `ORBIT_KEYSTORE_BASE64` | το περιεχόμενο του `orbit-release.b64` |
| `ORBIT_KEYSTORE_PASSWORD` | ο κωδικός του κλειδιού (τον τυπώνει το script αν δεν έβαλες δικό σου) |
| `ORBIT_KEY_ALIAS` | `orbit` |
| `ORBIT_KEY_PASSWORD` | ο ίδιος κωδικός (το PKCS12 χρησιμοποιεί έναν) |

Μετά σβήσε τα τοπικά αντίγραφα από το Downloads/Downloads folder και κράτα το
`.p12` **offline** (π.χ. σε USB), μαζί με τον κωδικό σε password manager.
**Μην το βάλεις ποτέ στο repo** — το `.gitignore` μπλοκάρει πλέον το `signing/`.

### Η μία εφάπαξ επανεγκατάσταση

Το Android δεν δέχεται ενημέρωση με διαφορετική υπογραφή. Την **πρώτη** φορά που
εγκαθιστάς build με το νέο κλειδί:

1. Κάνε **Backup** μέσα από την εφαρμογή (Ρυθμίσεις → Backup) και κράτα το αρχείο.
2. Απεγκατάστησε το παλιό Orbit.
3. Εγκατάστησε το νέο APK.
4. Εισήγαγε το backup.

Μετά από αυτό, όλες οι ενημερώσεις γίνονται κανονικά μέσα από την εφαρμογή.

---

## Κανάλια: Stable και Dev

Το project βγάζει **δύο ξεχωριστές εφαρμογές** από τον ίδιο κώδικα:

| | Stable | Dev |
|---|---|---|
| Workflow | `native.yml` | `dev.yml` |
| Tag | `native-<έκδοση>` | `dev-<έκδοση>` |
| Android appId | `app.orbit.calendar` | `app.orbit.calendar.dev` |
| Όνομα | Orbit Calendar | Orbit Dev |
| Εικονίδιο | `resources/` (μοβ) | `resources-dev/` (πορτοκαλί + DEV) |
| Electron userData | `Orbit Calendar` | `Orbit Dev` |
| Artifacts | `Orbit-Calendar-*` | `Orbit-Dev-*` |
| Πού δημοσιεύεται | δημόσιο repo | **ξεχωριστό ΙΔΙΩΤΙΚΟ repo** (`Dev-s-Calendar`) |
| GitHub Release | κανονικό, «Latest» | **prerelease**, ποτέ «Latest» |
| Ποιος το βλέπει | όλοι | **μόνο ο developer** |
| Manifest ενημερώσεων | Pages `versions.json` | ιδιωτικό `dev-channel/versions-dev.json` (API + token) |

Επειδή διαφέρουν το `applicationId` (Android) και το `appId`/`productName`
(Electron), οι δύο εφαρμογές **εγκαθίστανται δίπλα-δίπλα** και έχουν εντελώς
ξεχωριστά δεδομένα. Ένα dev build δεν μπορεί να αντικαταστήσει το stable install
ούτε να διαβάσει τα γεγονότά του.

### Πώς βγάζεις dev build

```bash
git tag dev-1.2.6
git push origin dev-1.2.6
```

Το `dev.yml` τρέχει τα **ίδια** tests και audit (δεν παρακάμπτονται), εφαρμόζει
το dev channel, χτίζει APK + installers, φτιάχνει `SHA256SUMS.txt`, και ανεβάζει
**μόνο στο ιδιωτικό repo**:

1. ένα prerelease `dev-<version>` με τα αρχεία + τα checksums, και
2. το rolling `dev-channel` release με το `versions-dev.json`.

Το dev app διαβάζει πάντα το (2), οπότε βρίσκει το τελευταίο dev build χωρίς να
χρειάζεται να ξέρει το tag εκ των προτέρων.

**Απαιτείται ρύθμιση** (μία φορά): το variable `ORBIT_DEV_REPO` και το secret
`ORBIT_DEV_REPO_TOKEN` στο δημόσιο repo, plus ένα read-only token μέσα στη Dev
εφαρμογή. Η ρύθμιση του ιδιωτικού καναλιού γίνεται από τον κάτοχο του repo.

Το workflow τρέχει **μόνο για τον owner** και **ελέγχει ότι το target repo είναι
όντως private** πριν ανεβάσει οτιδήποτε.

### Τοπικά

```bash
node native/apply-channel.mjs dev     # ή stable
cd native/android && ORBIT_CHANNEL=dev npm run sync
```

Το `apply-channel.mjs` είναι idempotent — μπορείς να εναλλάσσεις κανάλια ελεύθερα.

> Αν αλλάξεις κανάλι τοπικά, κάνε `git checkout` στα αρχεία πριν commitάρεις,
> ώστε το repo να μένει πάντα σε stable κατάσταση.

---

## Native plugins (Android)

| Plugin | Τι κάνει |
|---|---|
| `OrbitUpdater` | Κατεβάζει το APK μέσα στην εφαρμογή, το επαληθεύει, δείχνει πρόοδο στις ειδοποιήσεις και το εγκαθιστά μέσω **PackageInstaller session** (όχι content:// URI, που έχανε την άδεια ανάγνωσης και προκαλούσε «πρόβλημα ανάλυσης πακέτου») |
| `OrbitFiles` | Αποθηκεύει backups/`.orbitsync`/ICS μέσω Storage Access Framework και **επαληθεύει τα bytes με SHA-256** |
| `LocalNotifications` | Υπενθυμίσεις συστήματος, ξεχωριστό channel ανά ήχο |

Το `OrbitFiles` υπάρχει επειδή το Android WebView **αγνοεί σιωπηλά** τα
`<a download>` blob URLs. Χωρίς αυτό, το backup έδειχνε επιτυχία χωρίς να
γράφεται αρχείο. Το plugin ανοίγει τον πραγματικό διάλογο αποθήκευσης του
Android, γράφει το αρχείο, το ξαναδιαβάζει και συγκρίνει το SHA-256 πριν
επιστρέψει `verified: true`. Δεν χρειάζεται καμία άδεια αποθήκευσης — το SAF
δίνει πρόσβαση μόνο στο συγκεκριμένο αρχείο που διάλεξε ο χρήστης.

Και τα δύο plugins εγκαθίστανται αυτόματα από το `install-updater-plugin.mjs`
μετά το `npx cap add android`.
