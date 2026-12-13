package app.orbit.calendar;

import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageInstaller;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;

import androidx.core.app.NotificationCompat;
import androidx.core.content.FileProvider;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.io.RandomAccessFile;
import java.util.List;
import java.util.zip.ZipFile;
import java.util.zip.ZipEntry;
import java.net.HttpURLConnection;
import java.net.URL;

/**
 * Orbit in-app updater.
 *
 * Downloads the new APK inside the app (no browser), reports real byte progress
 * to the WebView, keeps a live progress notification in the Android shade so the
 * user can close the dialog, and finally hands the file to the system installer.
 *
 * Only GitHub Release asset URLs are accepted.
 */
@CapacitorPlugin(name = "OrbitUpdater")
public class OrbitUpdaterPlugin extends Plugin {

    private static final String CHANNEL_ID = "orbit-update";
    private static final int NOTIFICATION_ID = 9101;

    private volatile boolean cancelled = false;
    private volatile boolean running = false;
    private File lastApk = null;

    private NotificationManager notificationManager() {
        return (NotificationManager) getContext().getSystemService(Context.NOTIFICATION_SERVICE);
    }

    private void ensureChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel channel = new NotificationChannel(
                CHANNEL_ID, "Orbit updates", NotificationManager.IMPORTANCE_LOW);
            channel.setDescription("Πρόοδος λήψης ενημερώσεων Orbit");
            channel.setShowBadge(false);
            channel.setSound(null, null);
            notificationManager().createNotificationChannel(channel);
        }
    }

    private void notifyProgress(String title, String text, long received, long total, boolean done) {
        ensureChannel();
        NotificationCompat.Builder builder = new NotificationCompat.Builder(getContext(), CHANNEL_ID)
            .setSmallIcon(android.R.drawable.stat_sys_download)
            .setContentTitle(title)
            .setContentText(text)
            .setOngoing(!done)
            .setOnlyAlertOnce(true)
            .setAutoCancel(done);
        if (done) {
            builder.setSmallIcon(android.R.drawable.stat_sys_download_done);
            builder.setProgress(0, 0, false);
        } else if (total > 0) {
            builder.setProgress(100, (int) Math.min(100, (received * 100) / total), false);
        } else {
            builder.setProgress(0, 0, true);
        }
        if (done && lastApk != null) {
            try {
                // Reopen the app; the update panel offers the verified install.
                Intent open = getContext().getPackageManager()
                    .getLaunchIntentForPackage(getContext().getPackageName());
                if (open != null) {
                    open.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
                    int f = PendingIntent.FLAG_UPDATE_CURRENT;
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) f |= PendingIntent.FLAG_IMMUTABLE;
                    builder.setContentIntent(PendingIntent.getActivity(getContext(), 2, open, f));
                }
            } catch (Exception ignored) { }
        }
        try {
            notificationManager().notify(NOTIFICATION_ID, builder.build());
        } catch (SecurityException ignored) { }
    }

    private boolean isAllowedUrl(String url) {
        if (url == null) return false;
        // Pin the exact repo, not just "some GitHub repo." Both channels are
        // legitimate; the app only ever asks for its own.
        String repo = expectedRepo();
        if (repo == null || repo.isEmpty()) return false;
        return url.startsWith("https://github.com/" + repo + "/releases/download/native-")
            || url.startsWith("https://github.com/" + repo + "/releases/download/dev-");
    }

    /** GitHub's release download endpoints redirect here; nothing else is trusted. */
    private boolean isAllowedRedirect(String url) {
        if (url == null) return false;
        return url.startsWith("https://objects.githubusercontent.com/")
            || url.startsWith("https://release-assets.githubusercontent.com/")
            || isAllowedUrl(url)
            || isDevApiAssetUrl(url);
    }

    /** Private dev repo assets are only reachable through the authenticated API. */
    private boolean isDevApiAssetUrl(String url) {
        if (url == null) return false;
        String devRepo = configValue("devRepo");
        if (devRepo.isEmpty() || !"dev".equals(configValue("channel"))) return false;
        return url.matches("https://api\\.github\\.com/repos/" + java.util.regex.Pattern.quote(devRepo) + "/releases/assets/\\d+");
    }

    /** The repo this build was made from, written by sync-web.mjs into orbit-config.json. */
    private String expectedRepo() {
        return configValue("repo");
    }

    /** Reads one string out of the bundled orbit-config.json. */
    private String configValue(String key) {
        try {
            java.io.InputStream is = getContext().getAssets().open("public/orbit-config.json");
            java.io.ByteArrayOutputStream bos = new java.io.ByteArrayOutputStream();
            byte[] buf = new byte[4096];
            int r;
            while ((r = is.read(buf)) > 0) bos.write(buf, 0, r);
            is.close();
            return new org.json.JSONObject(bos.toString("UTF-8")).optString(key, "");
        } catch (Exception e) {
            return "";
        }
    }

    /**
     * Verify the downloaded file really is an installable APK BEFORE handing it
     * to the system installer. Without this, an HTML error page or a truncated
     * download produced Android's useless "There was a problem parsing the
     * package" dialog with no explanation.
     */
    private String validateApk(File file, long expectedBytes) throws Exception {
        if (!file.exists() || file.length() < 10240) {
            throw new Exception("Το αρχείο είναι ελλιπές (" + file.length() + " bytes). Η λήψη δεν ολοκληρώθηκε.");
        }
        if (expectedBytes > 0 && file.length() != expectedBytes) {
            throw new Exception("Η λήψη κόπηκε: " + file.length() + " από " + expectedBytes + " bytes.");
        }
        // APKs are ZIP archives and must start with the local-file-header magic.
        RandomAccessFile raf = new RandomAccessFile(file, "r");
        try {
            int b0 = raf.read(), b1 = raf.read(), b2 = raf.read(), b3 = raf.read();
            if (b0 != 0x50 || b1 != 0x4B) {
                throw new Exception("Το αρχείο δεν είναι APK (λήφθηκε σελίδα σφάλματος αντί για το πακέτο).");
            }
            if (!((b2 == 0x03 && b3 == 0x04) || (b2 == 0x05 && b3 == 0x06) || (b2 == 0x07 && b3 == 0x08))) {
                throw new Exception("Το αρχείο APK είναι κατεστραμμένο.");
            }
        } finally { raf.close(); }

        ZipFile zip = new ZipFile(file);
        try {
            ZipEntry manifest = zip.getEntry("AndroidManifest.xml");
            ZipEntry dex = zip.getEntry("classes.dex");
            if (manifest == null) throw new Exception("Το πακέτο δεν περιέχει AndroidManifest.xml — δεν είναι έγκυρο APK.");
            if (dex == null) throw new Exception("Το πακέτο δεν περιέχει κώδικα (classes.dex).");
        } finally { zip.close(); }

        // Ask the platform itself whether it can read the package.
        android.content.pm.PackageManager pm = getContext().getPackageManager();
        android.content.pm.PackageInfo info = pm.getPackageArchiveInfo(file.getAbsolutePath(), 0);
        if (info == null) {
            throw new Exception("Το Android δεν μπορεί να διαβάσει το πακέτο. Ίσως απαιτεί νεότερη έκδοση Android.");
        }
        String own = getContext().getPackageName();
        if (info.packageName != null && !info.packageName.equals(own)) {
            throw new Exception("Το πακέτο αφορά άλλη εφαρμογή (" + info.packageName + ") και δεν μπορεί να ενημερώσει το Orbit.");
        }
        // A testOnly APK is refused by the system installer with the very
        // unhelpful "problem parsing the package" message.
        if (info.applicationInfo != null
                && (info.applicationInfo.flags & android.content.pm.ApplicationInfo.FLAG_TEST_ONLY) != 0) {
            throw new Exception("Το APK είναι σημασμένο ως testOnly και το Android αρνείται την εγκατάσταση. Χρειάζεται κανονικό build.");
        }
        // Minimum SDK mismatch is the other classic cause of a parse failure.
        int minSdk = 0;
        if (info.applicationInfo != null) minSdk = info.applicationInfo.minSdkVersion;
        if (minSdk > Build.VERSION.SDK_INT) {
            throw new Exception("Η ενημέρωση απαιτεί Android " + minSdk + " αλλά η συσκευή έχει " + Build.VERSION.SDK_INT + ".");
        }
        // An unsigned APK also fails to parse on modern Android.
        int sigFlags = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P
            ? android.content.pm.PackageManager.GET_SIGNING_CERTIFICATES
            : android.content.pm.PackageManager.GET_SIGNATURES;
        android.content.pm.PackageInfo signed = pm.getPackageArchiveInfo(file.getAbsolutePath(), sigFlags);
        android.content.pm.Signature[] apkSigs = signaturesOf(signed);
        if (apkSigs.length == 0) {
            throw new Exception("Το APK δεν έχει έγκυρη υπογραφή. Το Android δεν το εγκαθιστά.");
        }
        // Pin the signing certificate to THIS installed app: a foreign-signed
        // APK must never reach the system installer.
        android.content.pm.Signature[] ownSigs = signaturesOf(pm.getPackageInfo(own, sigFlags));
        boolean sameSig = false;
        for (android.content.pm.Signature s : apkSigs) for (android.content.pm.Signature o : ownSigs) if (s.equals(o)) sameSig = true;
        if (!sameSig) throw new Exception("Το APK είναι υπογεγραμμένο με άλλο κλειδί από το εγκατεστημένο Orbit. Η ενημέρωση απορρίφθηκε.");
        // Anti-downgrade: refuse a versionName that is not newer than installed.
        String cur = pm.getPackageInfo(own, 0).versionName;
        String next = info.versionName == null ? "" : info.versionName;
        if (cur != null && !next.isEmpty() && compareVersionNames(next, cur) <= 0) {
            throw new Exception("Η έκδοση " + next + " δεν είναι νεότερη από την εγκατεστημένη " + cur + ".");
        }
        return next;
    }

    private android.content.pm.Signature[] signaturesOf(android.content.pm.PackageInfo pi) {
        if (pi == null) return new android.content.pm.Signature[0];
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P && pi.signingInfo != null) {
            android.content.pm.Signature[] s = pi.signingInfo.getApkContentsSigners();
            return s == null ? new android.content.pm.Signature[0] : s;
        }
        return pi.signatures == null ? new android.content.pm.Signature[0] : pi.signatures;
    }

    private int compareVersionNames(String a, String b) {
        String[] x = a.split("\\."), y = b.split("\\.");
        for (int i = 0; i < Math.max(x.length, y.length); i++) {
            int xi = i < x.length ? parseIntSafe(x[i]) : 0;
            int yi = i < y.length ? parseIntSafe(y[i]) : 0;
            if (xi != yi) return Integer.compare(xi, yi);
        }
        return 0;
    }
    private int parseIntSafe(String s) { try { return Integer.parseInt(s.replaceAll("[^0-9].*$", "")); } catch (Exception e) { return 0; } }

    /** Only the OS package installer may be launched from a status broadcast. */
    private boolean isSystemInstaller(Intent intent) {
        android.content.pm.ResolveInfo ri = getContext().getPackageManager().resolveActivity(intent, 0);
        if (ri == null || ri.activityInfo == null) return false;
        String pkg = ri.activityInfo.packageName;
        return "com.android.packageinstaller".equals(pkg) || "com.google.android.packageinstaller".equals(pkg);
    }

    /** Streaming SHA-256 of a downloaded file. */
    private String sha256Of(File file) throws Exception {
        java.security.MessageDigest md = java.security.MessageDigest.getInstance("SHA-256");
        java.io.FileInputStream in = new java.io.FileInputStream(file);
        try {
            byte[] buf = new byte[64 * 1024];
            int r;
            while ((r = in.read(buf)) > 0) md.update(buf, 0, r);
        } finally {
            in.close();
        }
        StringBuilder sb = new StringBuilder();
        for (byte b : md.digest()) sb.append(String.format("%02x", b));
        return sb.toString();
    }

    private File targetFile(String filename) {
        String safe = filename == null ? "orbit-update.apk" : filename.replaceAll("[^A-Za-z0-9._-]", "_");
        if (!safe.endsWith(".apk")) safe = safe + ".apk";
        File dir = new File(getContext().getExternalFilesDir(null), "updates");
        if (!dir.exists()) dir.mkdirs();
        return new File(dir, safe);
    }

    @PluginMethod
    public void download(final PluginCall call) {
        final String url = call.getString("url");
        final String filename = call.getString("filename");
        final String expectedSha = call.getString("sha256", "");
        final boolean devApi = isDevApiAssetUrl(url);
        final String token = devApi ? call.getString("token", "") : "";
        if (!isAllowedUrl(url) && !devApi) {
            call.reject("Μη επιτρεπτή πηγή ενημέρωσης.");
            return;
        }
        if (devApi && (token == null || token.isEmpty())) {
            call.reject("Λείπει το token του ιδιωτικού dev repo. Βάλ' το στις Ρυθμίσεις → Dev.");
            return;
        }
        if (running) {
            call.reject("Υπάρχει ήδη λήψη σε εξέλιξη.");
            return;
        }
        running = true;
        cancelled = false;
        call.setKeepAlive(true);
        final File dest = targetFile(filename);

        new Thread(new Runnable() {
            @Override
            public void run() {
                HttpURLConnection connection = null;
                InputStream input = null;
                FileOutputStream output = null;
                try {
                    String current = url;
                    int redirects = 0;
                    while (true) {
                        URL u = new URL(current);
                        connection = (HttpURLConnection) u.openConnection();
                        connection.setInstanceFollowRedirects(false);
                        connection.setConnectTimeout(20000);
                        connection.setReadTimeout(30000);
                        connection.setRequestProperty("User-Agent", "Orbit-Calendar-Updater");
                        // The token goes ONLY to api.github.com. GitHub answers with a
                        // redirect to a pre-signed CDN URL; sending the credential there
                        // would leak it to a host that does not need it.
                        if (token != null && !token.isEmpty() && isDevApiAssetUrl(current)) {
                            connection.setRequestProperty("Authorization", "Bearer " + token);
                            connection.setRequestProperty("Accept", "application/octet-stream");
                        }
                        int code = connection.getResponseCode();
                        if (code == HttpURLConnection.HTTP_MOVED_PERM || code == HttpURLConnection.HTTP_MOVED_TEMP || code == 307 || code == 308) {
                            String location = connection.getHeaderField("Location");
                            connection.disconnect();
                            if (location == null || ++redirects > 6) throw new Exception("Πάρα πολλές ανακατευθύνσεις.");
                            String next = new URL(new URL(current), location).toString();
                            // Re-check EVERY hop. Previously only the first URL was
                            // validated, so a redirect could send the download anywhere.
                            if (!isAllowedRedirect(next)) {
                                throw new Exception("Η λήψη ανακατευθύνθηκε εκτός GitHub Release assets.");
                            }
                            current = next;
                            continue;
                        }
                        if (code != HttpURLConnection.HTTP_OK) throw new Exception("HTTP " + code);
                        break;
                    }

                    long total = connection.getContentLengthLong();
                    input = connection.getInputStream();
                    output = new FileOutputStream(dest);
                    byte[] buffer = new byte[64 * 1024];
                    long received = 0;
                    long lastNotify = 0;
                    int read;
                    while ((read = input.read(buffer)) != -1) {
                        if (cancelled) {
                            output.close();
                            output = null;
                            dest.delete();
                            notificationManager().cancel(NOTIFICATION_ID);
                            running = false;
                            JSObject cancelledEvent = new JSObject();
                            cancelledEvent.put("cancelled", true);
                            notifyListeners("cancelled", cancelledEvent);
                            call.resolve(cancelledEvent);
                            return;
                        }
                        output.write(buffer, 0, read);
                        received += read;
                        long now = System.currentTimeMillis();
                        if (now - lastNotify > 200) {
                            lastNotify = now;
                            JSObject progress = new JSObject();
                            progress.put("received", received);
                            progress.put("total", total);
                            progress.put("fraction", total > 0 ? (double) received / (double) total : 0);
                            notifyListeners("progress", progress);
                            notifyProgress("Λήψη ενημέρωσης Orbit",
                                formatMb(received) + " / " + (total > 0 ? formatMb(total) : "…"),
                                received, total, false);
                        }
                    }
                    output.flush();
                    output.getFD().sync();
                    output.close();
                    output = null;

                    // Integrity first: the bytes must be the ones CI published.
                    // validateApk() below only proves it is *an* APK, not the right one.
                    if (expectedSha != null && !expectedSha.isEmpty()) {
                        String actual = sha256Of(dest);
                        if (!actual.equalsIgnoreCase(expectedSha)) {
                            throw new Exception("Το αρχείο ενημέρωσης δεν ταιριάζει με το checksum της έκδοσης. Η λήψη ακυρώθηκε για ασφάλεια.");
                        }
                    } else {
                        throw new Exception("Λείπει το checksum της ενημέρωσης. Η εγκατάσταση ακυρώθηκε για ασφάλεια.");
                    }

                    // Never offer a file the installer cannot parse.
                    String apkVersion = validateApk(dest, total);
                    lastApk = dest;

                    JSObject done = new JSObject();
                    done.put("path", dest.getAbsolutePath());
                    done.put("received", received);
                    done.put("total", total > 0 ? total : received);
                    done.put("verified", true);
                    done.put("apkVersion", apkVersion);
                    notifyListeners("complete", done);
                    notifyProgress("Η ενημέρωση Orbit είναι έτοιμη", "Πάτα για εγκατάσταση", received, total, true);
                    running = false;
                    call.resolve(done);
                } catch (final Exception ex) {
                    running = false;
                    if (output != null) { try { output.close(); } catch (Exception ignored) { } }
                    dest.delete();
                    notificationManager().cancel(NOTIFICATION_ID);
                    // A corrupt/partial file must never linger and be offered later.
                    try { if (dest.exists()) dest.delete(); } catch (Exception ignored) { }
                    lastApk = null;
                    JSObject error = new JSObject();
                    error.put("message", ex.getMessage() == null ? "Σφάλμα λήψης." : ex.getMessage());
                    notifyListeners("failed", error);
                    call.reject(ex.getMessage() == null ? "Σφάλμα λήψης." : ex.getMessage());
                } finally {
                    if (input != null) { try { input.close(); } catch (Exception ignored) { } }
                    if (connection != null) connection.disconnect();
                }
            }
        }, "orbit-updater").start();
    }

    private static String formatMb(long bytes) {
        return String.format(java.util.Locale.US, "%.1f MB", bytes / (1024.0 * 1024.0));
    }

    /** GET κειμένου μέσω native HTTP, όχι του WebView.
     *
     *  Το Capacitor WebView συχνά αποτυγχάνει σε cross-origin fetch προς το
     *  GitHub Pages ("Failed to fetch") ακόμα κι όταν το URL είναι σωστό και το
     *  site υπάρχει. Η Java HttpURLConnection δεν έχει αυτόν τον περιορισμό.
     *  Επιτρέπονται ΜΟΝΟ οι hosts που χρειάζονται οι ενημερώσεις. */
    @PluginMethod
    public void fetchText(final PluginCall call) {
        final String url = call.getString("url");
        if (!isAllowedTextUrl(url)) { call.reject("Μη επιτρεπτή διεύθυνση: " + url); return; }
        new Thread(() -> {
            HttpURLConnection connection = null;
            try {
                String current = url;
                int code = 0;
                for (int hop = 0; hop < 5; hop++) {
                    connection = (HttpURLConnection) new URL(current).openConnection();
                    connection.setInstanceFollowRedirects(false);
                    connection.setConnectTimeout(15000);
                    connection.setReadTimeout(20000);
                    connection.setRequestProperty("User-Agent", "OrbitCalendar");
                    connection.setRequestProperty("Accept", "application/vnd.github+json, application/json, text/plain, */*");
                    connection.setRequestProperty("X-GitHub-Api-Version", "2022-11-28");
                    code = connection.getResponseCode();
                    if (code == HttpURLConnection.HTTP_MOVED_PERM || code == HttpURLConnection.HTTP_MOVED_TEMP
                        || code == 307 || code == 308) {
                        String next = connection.getHeaderField("Location");
                        connection.disconnect();
                        if (!isAllowedTextUrl(next)) { call.reject("Η σύνδεση ανακατευθύνθηκε εκτός επιτρεπτών hosts."); return; }
                        current = next;
                        continue;
                    }
                    break;
                }
                java.io.InputStream is = (code >= 200 && code < 300)
                    ? connection.getInputStream() : connection.getErrorStream();
                java.io.ByteArrayOutputStream bos = new java.io.ByteArrayOutputStream();
                if (is != null) {
                    byte[] buf = new byte[8192];
                    int n;
                    long total = 0;
                    while ((n = is.read(buf)) != -1) {
                        total += n;
                        if (total > 8 * 1024 * 1024) { is.close(); call.reject("Απάντηση υπερβολικά μεγάλη."); return; }
                        bos.write(buf, 0, n);
                    }
                    is.close();
                }
                JSObject result = new JSObject();
                result.put("status", code);
                result.put("ok", code >= 200 && code < 300);
                result.put("text", bos.toString("UTF-8"));
                call.resolve(result);
            } catch (Exception e) {
                String msg = String.valueOf(e.getMessage());
                if (e instanceof java.net.UnknownHostException) {
                    msg = "Το DNS της συσκευής δεν αναλύει το όνομα (" + msg
                        + "). Δοκίμασε άλλο δίκτυο ή απενεργοποίησε Private DNS/VPN/ad-blocker.";
                }
                call.reject("Αποτυχία σύνδεσης: " + msg);
            } finally {
                if (connection != null) connection.disconnect();
            }
        }).start();
    }

    /** Μόνο ο ίδιος owner/repo (ή το ρητά ρυθμισμένο dev repo), ποτέ arbitrary host.
     *  Ελέγχουμε parsed URI, όχι απλό startsWith: userinfo, port, path tricks και
     *  ξένα hosts απορρίπτονται. Τα release metadata έρχονται από το API χωρίς
     *  redirect· τα binaries μόνο από τα pinned release-download URLs. */
    private boolean isAllowedTextUrl(String url) {
        if (url == null) return false;
        try {
            java.net.URI u = new java.net.URI(url);
            if (!"https".equals(u.getScheme()) || u.getUserInfo() != null || u.getPort() != -1 || u.getFragment() != null) return false;
            String host = String.valueOf(u.getHost()).toLowerCase(java.util.Locale.ROOT);
            String path = String.valueOf(u.getPath());
            String repo = expectedRepo();
            if (repo == null || !repo.matches("[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+")) return false;
            String owner = repo.split("/")[0];
            String ownerLower = owner.toLowerCase(java.util.Locale.ROOT);
            String devRepo = configValue("devRepo");
            if (host.equals("api.github.com")) {
                return path.startsWith("/repos/" + owner + "/")
                    || (!devRepo.isEmpty() && path.startsWith("/repos/" + devRepo + "/"));
            }
            if (host.equals("raw.githubusercontent.com")) return path.startsWith("/" + owner + "/");
            if (host.equals("github.com")) return path.matches("/" + java.util.regex.Pattern.quote(owner) + "/[A-Za-z0-9_.-]+/releases/download/(native|dev)-[A-Za-z0-9._-]+/[A-Za-z0-9._-]+");
            if (host.equals(ownerLower + ".github.io")) return path.matches("/[A-Za-z0-9_.-]+/[A-Za-z0-9._/-]+");
            return false;
        } catch (Exception e) { return false; }
    }

    /** Αμφίδρομος συγχρονισμός στο ΤΟΠΙΚΟ δίκτυο. Το WebView (https) μπλοκάρει
     *  mixed content προς http://192.168.x.x, οπότε η κλήση γίνεται εδώ.
     *  Επιτρέπονται ΜΟΝΟ ιδιωτικές IPv4. Τα δεδομένα είναι ήδη κρυπτογραφημένα
     *  AES-256-GCM με τον κωδικό του χρήστη. */
    @PluginMethod
    public void syncPost(final PluginCall call) {
        final String url = call.getString("url");
        final String body = call.getString("body", "");
        if (!isLanSyncUrl(url)) { call.reject("Μη επιτρεπτή διεύθυνση συγχρονισμού."); return; }
        if (body != null && body.length() > 8 * 1024 * 1024) { call.reject("Το πακέτο είναι υπερβολικά μεγάλο."); return; }
        new Thread(() -> {
            HttpURLConnection connection = null;
            try {
                connection = (HttpURLConnection) new URL(url).openConnection();
                connection.setInstanceFollowRedirects(false);
                connection.setConnectTimeout(8000);
                connection.setReadTimeout(120000);
                connection.setRequestMethod("POST");
                connection.setDoOutput(true);
                connection.setRequestProperty("Content-Type", "text/plain; charset=utf-8");
                OutputStream os = connection.getOutputStream();
                os.write(body.getBytes("UTF-8"));
                os.close();
                int code = connection.getResponseCode();
                InputStream is = (code >= 200 && code < 300) ? connection.getInputStream() : connection.getErrorStream();
                java.io.ByteArrayOutputStream bos = new java.io.ByteArrayOutputStream();
                if (is != null) {
                    byte[] buf = new byte[8192]; int n; long total = 0;
                    while ((n = is.read(buf)) != -1) {
                        total += n;
                        if (total > 32 * 1024 * 1024) { is.close(); call.reject("Απάντηση υπερβολικά μεγάλη."); return; }
                        bos.write(buf, 0, n);
                    }
                    is.close();
                }
                JSObject result = new JSObject();
                result.put("status", code);
                result.put("ok", code >= 200 && code < 300);
                result.put("text", bos.toString("UTF-8"));
                call.resolve(result);
            } catch (Exception e) {
                call.reject("Αποτυχία σύνδεσης στο τοπικό δίκτυο: " + e.getMessage());
            } finally { if (connection != null) connection.disconnect(); }
        }).start();
    }

    /** Μόνο http://ιδιωτική-IPv4:port/orbit-sync/<token>. */
    private boolean isLanSyncUrl(String url) {
        if (url == null) return false;
        java.util.regex.Matcher m = java.util.regex.Pattern.compile(
            "^http://(\\d{1,3})\\.(\\d{1,3})\\.(\\d{1,3})\\.(\\d{1,3}):(\\d{2,5})/orbit-sync/[A-Za-z0-9_-]{16,64}$").matcher(url);
        if (!m.matches()) return false;
        int a = Integer.parseInt(m.group(1)), b = Integer.parseInt(m.group(2));
        int c = Integer.parseInt(m.group(3)), d = Integer.parseInt(m.group(4));
        int port = Integer.parseInt(m.group(5));
        if (a > 255 || b > 255 || c > 255 || d > 255 || port < 1024 || port > 65535) return false;
        return a == 10 || (a == 192 && b == 168) || (a == 172 && b >= 16 && b <= 31);
    }

    @PluginMethod
    public void cancel(PluginCall call) {
        cancelled = true;
        JSObject result = new JSObject();
        result.put("cancelled", true);
        call.resolve(result);
    }

    /**
     * Install via a PackageInstaller session.
     *
     * Why not ACTION_VIEW + FileProvider: that path hands the installer a
     * content:// URI whose read grant is frequently lost when the Intent is
     * started from an application context with FLAG_ACTIVITY_NEW_TASK. The
     * installer then cannot read the bytes and reports the misleading
     * "There was a problem parsing the package" — even though the APK is
     * perfectly valid (which our own validation had already confirmed).
     *
     * A session streams the bytes straight into the system installer, so there
     * is no URI, no grant, and no FileProvider involved. It also reports the
     * REAL failure reason instead of a generic parse error.
     */
    @PluginMethod
    public void install(final PluginCall call) {
        if (lastApk == null || !lastApk.exists()) {
            call.reject("Δεν υπάρχει κατεβασμένη ενημέρωση.");
            return;
        }
        try {
            validateApk(lastApk, lastApk.length());
        } catch (Exception ex) {
            call.reject(ex.getMessage());
            return;
        }
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.LOLLIPOP) {
            installViaIntent(call);
            return;
        }
        try {
            final PackageInstaller installer = getContext().getPackageManager().getPackageInstaller();
            PackageInstaller.SessionParams params =
                new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
            params.setSize(lastApk.length());
            // Sideload must always show the system user-confirmation prompt;
            // never bypass the system user-action prompt for a sideloaded app.
            final int sessionId = installer.createSession(params);
            PackageInstaller.Session session = installer.openSession(sessionId);
            try {
                OutputStream out = session.openWrite("orbit-update", 0, lastApk.length());
                FileInputStream in = new FileInputStream(lastApk);
                try {
                    byte[] buf = new byte[64 * 1024];
                    int n;
                    while ((n = in.read(buf)) != -1) out.write(buf, 0, n);
                    out.flush();
                    session.fsync(out);
                } finally {
                    try { in.close(); } catch (Exception ignored) { }
                    try { out.close(); } catch (Exception ignored) { }
                }

                final String action = getContext().getPackageName() + ".ORBIT_INSTALL_STATUS";
                Intent statusIntent = new Intent(action);
                statusIntent.setPackage(getContext().getPackageName());
                int flags = PendingIntent.FLAG_UPDATE_CURRENT;
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) flags |= PendingIntent.FLAG_MUTABLE;
                else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) flags |= PendingIntent.FLAG_IMMUTABLE;
                PendingIntent pi = PendingIntent.getBroadcast(getContext(), sessionId, statusIntent, flags);

                BroadcastReceiver receiver = new BroadcastReceiver() {
                    @Override public void onReceive(Context ctx, Intent intent) {
                        int status = intent.getIntExtra(PackageInstaller.EXTRA_STATUS, -999);
                        String message = intent.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE);
                        if (status == PackageInstaller.STATUS_PENDING_USER_ACTION) {
                            // The system needs the user to confirm. This is the
                            // normal, expected path for a sideloaded update.
                            Intent confirm = intent.getParcelableExtra(Intent.EXTRA_INTENT);
                            if (confirm != null && isSystemInstaller(confirm)) {
                                confirm.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                                try { getContext().startActivity(confirm); } catch (Exception ignored) { }
                            }
                            return; // keep the receiver: the final result comes next
                        }
                        try { getContext().unregisterReceiver(this); } catch (Exception ignored) { }
                        JSObject ev = new JSObject();
                        if (status == PackageInstaller.STATUS_SUCCESS) {
                            notificationManager().cancel(NOTIFICATION_ID);
                            ev.put("installed", true);
                            notifyListeners("installed", ev);
                        } else {
                            ev.put("installed", false);
                            ev.put("status", status);
                            ev.put("message", humanInstallError(status, message));
                            notifyListeners("installFailed", ev);
                        }
                    }
                };
                IntentFilter filter = new IntentFilter(action);
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                    // Must be EXPORTED: on Android 13+ the status broadcast is
                    // delivered by the system installer (a different package).
                    // RECEIVER_NOT_EXPORTED silently drops it, so the install
                    // would appear to hang with no result. The action is
                    // package-scoped and we only read status extras from it.
                    getContext().registerReceiver(receiver, filter, Context.RECEIVER_EXPORTED);
                } else {
                    getContext().registerReceiver(receiver, filter);
                }

                session.commit(pi.getIntentSender());
                session.close();
                notificationManager().cancel(NOTIFICATION_ID);
                JSObject result = new JSObject();
                result.put("started", true);
                result.put("method", "session");
                call.resolve(result);
            } catch (Exception inner) {
                try { session.abandon(); } catch (Exception ignored) { }
                throw inner;
            }
        } catch (Exception ex) {
            // Older/odd devices: fall back to the classic Intent, but grant the
            // URI permission explicitly to every handler instead of relying on
            // the Intent flag alone.
            installViaIntent(call);
        }
    }

    private String humanInstallError(int status, String raw) {
        switch (status) {
            case PackageInstaller.STATUS_FAILURE_BLOCKED:
                return "Η εγκατάσταση μπλοκαρίστηκε από τη συσκευή (πολιτική ασφαλείας ή άγνωστες πηγές).";
            case PackageInstaller.STATUS_FAILURE_CONFLICT:
                return "Η υπογραφή ή το όνομα πακέτου συγκρούεται με την εγκατεστημένη εφαρμογή. Χρειάζεται απεγκατάσταση μία φορά.";
            case PackageInstaller.STATUS_FAILURE_INCOMPATIBLE:
                return "Το πακέτο δεν είναι συμβατό με αυτή τη συσκευή ή την έκδοση Android.";
            case PackageInstaller.STATUS_FAILURE_INVALID:
                return "Το πακέτο δεν είναι έγκυρο APK.";
            case PackageInstaller.STATUS_FAILURE_STORAGE:
                return "Δεν υπάρχει αρκετός αποθηκευτικός χώρος.";
            case PackageInstaller.STATUS_FAILURE_ABORTED:
                return "Η εγκατάσταση ακυρώθηκε.";
            default:
                return "Η εγκατάσταση απέτυχε" + (raw == null || raw.isEmpty() ? "." : ": " + raw);
        }
    }

    /** Legacy path. Grants read access explicitly, which the flag alone misses. */
    private void installViaIntent(PluginCall call) {
        try {
            Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".orbitupdater", lastApk);
            Intent intent = new Intent(Intent.ACTION_VIEW);
            intent.setDataAndType(uri, "application/vnd.android.package-archive");
            intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
            // The grant must reach the actual installer package, not just be
            // requested on the Intent.
            List<android.content.pm.ResolveInfo> handlers = getContext().getPackageManager()
                .queryIntentActivities(intent, PackageManager.MATCH_DEFAULT_ONLY);
            for (android.content.pm.ResolveInfo ri : handlers) {
                getContext().grantUriPermission(ri.activityInfo.packageName, uri, Intent.FLAG_GRANT_READ_URI_PERMISSION);
            }
            getContext().startActivity(intent);
            notificationManager().cancel(NOTIFICATION_ID);
            JSObject result = new JSObject();
            result.put("started", true);
            result.put("method", "intent");
            call.resolve(result);
        } catch (Exception ex) {
            call.reject("Δεν ξεκίνησε η εγκατάσταση: " + ex.getMessage());
        }
    }

    @PluginMethod
    public void canInstall(PluginCall call) {
        boolean allowed = true;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            allowed = getContext().getPackageManager().canRequestPackageInstalls();
        }
        JSObject result = new JSObject();
        result.put("allowed", allowed);
        call.resolve(result);
    }

    @PluginMethod
    public void openInstallSettings(PluginCall call) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            Intent intent = new Intent(android.provider.Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES);
            intent.setData(Uri.parse("package:" + getContext().getPackageName()));
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
        }
        call.resolve();
    }

    @PluginMethod
    public void dismissNotification(PluginCall call) {
        notificationManager().cancel(NOTIFICATION_ID);
        call.resolve();
    }
}
nstaller.STATUS_FAILURE_ABORTED:
                return "Η εγκατάσταση ακυρώθηκε.";
            default:
                return "Η εγκατάσταση απέτυχε" + (raw == null || raw.isEmpty() ? "." : ": " + raw);
        }
    }

    /** Legacy path. Grants read access explicitly, which the flag alone misses. */
    private void installViaIntent(PluginCall call) {
        try {
            Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".orbitupdater", lastApk);
            Intent intent = new Intent(Intent.ACTION_VIEW);
            intent.setDataAndType(uri, "application/vnd.android.package-archive");
            intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
            // The grant must reach the actual installer package, not just be
            // requested on the Intent.
            List<android.content.pm.ResolveInfo> handlers = getContext().getPackageManager()
                .queryIntentActivities(intent, PackageManager.MATCH_DEFAULT_ONLY);
            for (android.content.pm.ResolveInfo ri : handlers) {
                getContext().grantUriPermission(ri.activityInfo.packageName, uri, Intent.FLAG_GRANT_READ_URI_PERMISSION);
            }
            getContext().startActivity(intent);
            notificationManager().cancel(NOTIFICATION_ID);
            JSObject result = new JSObject();
            result.put("started", true);
            result.put("method", "intent");
            call.resolve(result);
        } catch (Exception ex) {
            call.reject("Δεν ξεκίνησε η εγκατάσταση: " + ex.getMessage());
        }
    }

    @PluginMethod
    public void canInstall(PluginCall call) {
        boolean allowed = true;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            allowed = getContext().getPackageManager().canRequestPackageInstalls();
        }
        JSObject result = new JSObject();
        result.put("allowed", allowed);
        call.resolve(result);
    }

    @PluginMethod
    public void openInstallSettings(PluginCall call) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            Intent intent = new Intent(android.provider.Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES);
            intent.setData(Uri.parse("package:" + getContext().getPackageName()));
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
        }
        call.resolve();
    }

    @PluginMethod
    public void dismissNotification(PluginCall call) {
        notificationManager().cancel(NOTIFICATION_ID);
        call.resolve();
    }
}
