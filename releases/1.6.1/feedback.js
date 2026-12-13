/* Feedback & developer roadmap — UI layer.
 *
 * IMPORTANT: this is deliberately **presentation only** for now. Nothing is
 * sent anywhere. The transport will later be a personal "dev hub" that collects
 * feedback across all of the author's apps and publishes dev notes back to them.
 * Until that exists, the compose screen previews exactly what a report would
 * contain and lets the user copy it, so nothing leaves the device by surprise.
 *
 * Keeping the data model here (rather than inline in app.js) means the future
 * hub integration only has to implement `submitFeedback()` — the UI, the
 * consent flow and the diagnostic redaction stay unchanged.
 */

export const FEEDBACK_KINDS = Object.freeze([
  { id: 'bug', icon: '🐞', label: 'Πρόβλημα', hint: 'Κάτι δεν δουλεύει όπως πρέπει' },
  { id: 'idea', icon: '💡', label: 'Πρόταση', hint: 'Μια ιδέα για βελτίωση' },
  { id: 'question', icon: '❓', label: 'Ερώτηση', hint: 'Δεν κατάλαβα κάτι' },
]);

export const ROADMAP_COLUMNS = Object.freeze([
  { id: 'now', label: 'Δουλεύω τώρα', tone: 'now' },
  { id: 'next', label: 'Σύντομα', tone: 'next' },
  { id: 'ideas', label: 'Το σκέφτομαι', tone: 'ideas' },
]);

/** Placeholder roadmap. Replace by fetching devnotes.json from the future hub. */
export const DEFAULT_ROADMAP = Object.freeze({
  updatedAt: null,
  source: 'placeholder',
  now: [
    { title: 'Σταθερές ενημερώσεις στο Android', detail: 'Έλεγχος του APK πριν την εγκατάσταση, ώστε να μην εμφανίζεται «πρόβλημα ανάλυσης πακέτου».' },
    { title: 'Backup που υπάρχει πραγματικά', detail: 'Αποθήκευση σε φάκελο της επιλογής σου και επαλήθευση με SHA-256.' },
  ],
  next: [
    { title: 'Dev Hub', detail: 'Ένας χώρος όπου θα συγκεντρώνεται η ανατροφοδοσία από όλες τις εφαρμογές μου και θα δημοσιεύονται αυτά τα σημειώματα.' },
    { title: 'Αποστολή ανατροφοδοσίας', detail: 'Η φόρμα που βλέπεις θα συνδεθεί με το Dev Hub, με ρητή συγκατάθεση πριν φύγει οτιδήποτε.' },
  ],
  ideas: [
    { title: 'Κοινόχρηστα ημερολόγια', detail: 'Συγχρονισμός μιας κατηγορίας μόνο, όχι όλων των γεγονότων.' },
    { title: 'Widgets στην αρχική οθόνη', detail: 'Τα σημερινά γεγονότα χωρίς άνοιγμα της εφαρμογής.' },
  ],
});

/**
 * Build the technical diagnostics attached to a bug report.
 * Deliberately excludes ALL user content: no titles, notes, locations, dates.
 * Only counts and environment, which is what is actually needed to debug.
 */
export function buildDiagnostics({ appVersion, channel, store, release }) {
  const nav = typeof navigator !== 'undefined' ? navigator : {};
  const cap = typeof window !== 'undefined' ? window.Capacitor : null;
  const platform = cap?.getPlatform?.() || (typeof location !== 'undefined' && location.protocol === 'file:' ? 'desktop' : 'web');
  return {
    appVersion: String(appVersion || ''),
    channel: channel === 'dev' ? 'dev' : 'stable',
    activeRelease: String(release?.version || ''),
    platform,
    storage: String(store?.mode || 'unknown'),
    eventCount: Array.isArray(store?.events) ? store.events.length : 0,
    language: String(store?.settings?.language || 'el'),
    theme: String(store?.settings?.theme || 'auto'),
    userAgent: String(nav.userAgent || '').slice(0, 200),
    online: !!nav.onLine,
    screen: typeof screen !== 'undefined' ? `${screen.width}x${screen.height}` : '',
  };
}

/** Only bug reports carry diagnostics; ideas and questions stay minimal. */
export function composeReport({ kind, message, diagnostics, includeDiagnostics }) {
  const k = FEEDBACK_KINDS.find(x => x.id === kind) || FEEDBACK_KINDS[0];
  const report = {
    app: 'Orbit Calendar',
    kind: k.id,
    kindLabel: k.label,
    message: String(message || '').trim().slice(0, 4000),
    createdAt: new Date().toISOString(),
  };
  if (k.id === 'bug' && includeDiagnostics && diagnostics) report.diagnostics = diagnostics;
  return report;
}

/** Human-readable preview, so the user sees exactly what would be sent. */
export function renderReportText(report) {
  const lines = [
    `Orbit Calendar — ${report.kindLabel}`,
    `Ημερομηνία: ${report.createdAt}`,
    '',
    report.message || '(χωρίς περιγραφή)',
  ];
  if (report.diagnostics) {
    lines.push('', '--- Τεχνικά στοιχεία ---');
    const d = report.diagnostics;
    lines.push(
      `Έκδοση: ${d.appVersion} (${d.channel})`,
      `Πλατφόρμα: ${d.platform}`,
      `Αποθήκευση: ${d.storage} · ${d.eventCount} γεγονότα`,
      `Γλώσσα: ${d.language} · Θέμα: ${d.theme}`,
      `Οθόνη: ${d.screen} · Online: ${d.online ? 'ναι' : 'όχι'}`,
      `Browser: ${d.userAgent}`,
    );
  }
  lines.push('', 'Δεν περιλαμβάνεται κανένα γεγονός, τίτλος, σημείωση ή τοποθεσία.');
  return lines.join('\n');
}

export function validateFeedback({ kind, message }) {
  if (!FEEDBACK_KINDS.some(k => k.id === kind)) return 'Διάλεξε είδος αναφοράς.';
  const m = String(message || '').trim();
  if (m.length < 10) return 'Γράψε λίγα περισσότερα (τουλάχιστον 10 χαρακτήρες) για να είναι χρήσιμο.';
  if (m.length > 4000) return 'Η περιγραφή είναι πολύ μεγάλη (όριο 4000 χαρακτήρες).';
  return null;
}

/** Sanitize a roadmap payload from an untrusted future endpoint. */
export function normalizeRoadmap(input) {
  const clean = items => (Array.isArray(items) ? items : []).slice(0, 20).map(x => ({
    title: String(x?.title ?? '').trim().slice(0, 120),
    detail: String(x?.detail ?? '').trim().slice(0, 400),
  })).filter(x => x.title);
  if (!input || typeof input !== 'object') return { ...DEFAULT_ROADMAP };
  const out = {
    updatedAt: typeof input.updatedAt === 'string' && !Number.isNaN(Date.parse(input.updatedAt)) ? input.updatedAt : null,
    source: 'remote',
    now: clean(input.now),
    next: clean(input.next),
    ideas: clean(input.ideas),
  };
  if (!out.now.length && !out.next.length && !out.ideas.length) return { ...DEFAULT_ROADMAP };
  return out;
}

/**
 * Transport stub. The future Dev Hub implements this.
 * Returning { sent:false } keeps the UI honest: it must never claim a report
 * was delivered when no backend exists yet.
 */
export async function submitFeedback(_report) {
  return { sent: false, reason: 'not-configured' };
}
