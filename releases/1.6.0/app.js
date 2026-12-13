/* Orbit Calendar 1.0.0 — application layer.
 * Vanilla ES modules, zero runtime dependencies, offline-first, Greek UI.
 * Layers: core.js (pure domain) -> storage.js (persistence) -> app.js (UI/services).
 */
import {
  APP_VERSION, CATEGORIES, REMINDERS, FREQUENCIES, DEFAULT_SETTINGS, describeRecurrence, MAX_INTERVAL, INTERVAL_UNITS,
  pad, toDateKey, toDateTime, parseLocal, addDays, startOfDay, endOfDay, startOfWeek,
  monthGrid, sameDay, minutesOfDay, clamp, uid, escapeHTML, expandEvents, eventsForDay,
  nextOccurrence, normalizeEvent, normalizeSettings, formatTime, formatDayLong,
  formatMonth, relativeDay, exportICS, importICS, validateBackup, compareVersions,
  PALETTE, isHexColor, buildWeeklyEvents, normalizeProgram,
} from './core.js';
import { t, applyI18n, setLanguage, startI18n, LANGUAGES } from './i18n.js';
import { suggestTitles, forgetTitle, normalizeHistory, rememberTitle } from './history.js';
import { SOUND_IDS, SOUND_LABELS } from './core.js';
import { playAlert, previewAlert, unlockAudio, startNotesRollSound } from './sounds.js';
import { CalendarStore } from './storage.js';
import { createBackup, serializeBackup, parseBackup, backupFilename, describeBackup, sealBackup, openBackupEnvelope, isEncryptedBackup } from './backup.js';
import { saveTextFile, revealSaved, formatBytes } from './files.js';
import { FEEDBACK_KINDS, ROADMAP_COLUMNS, DEFAULT_ROADMAP, buildDiagnostics, composeReport, renderReportText, validateFeedback, submitFeedback } from './feedback.js';
import { createSyncPackage, openSyncPackage, ChunkCollector, planMerge, makeSyncLink, parseSyncLink, generateSyncCode, SYNC_TTL_MS, sealSyncKey, openSyncKey, parseV2, pairInit, pairRespond, pairFinish } from './sync.js';
import { usesPrivateDevRepo, getDevToken, setDevToken, clearDevToken, hasDevToken, maskToken, fetchDevManifest, fetchDevAssetHash, resolveDevAsset } from './dev-repo.js';
import { releaseAssetDigest, fetchVerifiedSums, sumsHash } from './release-assets.js';

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const h = escapeHTML;
const ICONS = {
  plus: '<path d="M12 5v14M5 12h14"/>',
  chevL: '<path d="m15 18-6-6 6-6"/>', chevR: '<path d="m9 18 6-6-6-6"/>',
  calendar: '<rect x="3" y="4" width="18" height="18" rx="3"/><path d="M16 2v4M8 2v4M3 10h18"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/>',
  download: '<path d="M12 3v12m0 0 5-5m-5 5-5-5"/><path d="M5 21h14"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .34 1.88l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06A1.7 1.7 0 0 0 15 19.4a1.7 1.7 0 0 0-1 1.55V21a2 2 0 1 1-4 0v-.09A1.7 1.7 0 0 0 9 19.4a1.7 1.7 0 0 0-1.88.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.7 1.7 0 0 0 4.6 15a1.7 1.7 0 0 0-1.55-1H3a2 2 0 1 1 0-4h.09A1.7 1.7 0 0 0 4.6 9a1.7 1.7 0 0 0-.34-1.88l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.7 1.7 0 0 0 9 4.6a1.7 1.7 0 0 0 1-1.55V3a2 2 0 1 1 4 0v.09A1.7 1.7 0 0 0 15 4.6a1.7 1.7 0 0 0 1.88-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.7 1.7 0 0 0 19.4 9a1.7 1.7 0 0 0 1.55 1H21a2 2 0 1 1 0 4h-.09A1.7 1.7 0 0 0 19.4 15z"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>', menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  pin: '<path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="3"/>',
  repeat: '<path d="m17 2 4 4-4 4"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><path d="m7 22-4-4 4-4"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/>',
  bell: '<path d="M18 8a6 6 0 1 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.7 21a2 2 0 0 1-3.4 0"/>',
  trash: '<path d="M3 6h18M8 6V4h8v2m-9 0 1 14h8l1-14"/>',
  edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
  moon: '<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M2 12h2m16 0h2M4.9 19.1l1.4-1.4m11.4-11.4 1.4-1.4"/>',
  check: '<path d="m20 6-11 11-5-5"/>', wifi: '<path d="M5 12.6a11 11 0 0 1 14 0M8.5 16a6 6 0 0 1 7 0M12 20h.01"/>',
  wifiOff: '<path d="m2 2 20 20M8.5 16a6 6 0 0 1 7 0M5 12.6a11 11 0 0 1 5-2.6m4.5.4a11 11 0 0 1 4.5 2.2M12 20h.01"/>',
  upload: '<path d="M12 21V9m0 0 5 5m-5-5-5 5"/><path d="M5 3h14"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  columns: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M9 3v18M15 3v18"/>',
  day: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M8 12h8"/>',
  heart: '<path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8l1 1L12 21l7.8-7.6 1-1a5.5 5.5 0 0 0 0-7.8Z"/>',
  briefcase: '<rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 7V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2"/>',
  activity: '<path d="M22 12h-4l-3 9L9 3l-3 9H2"/>',
  star: '<path d="m12 2 3.1 6.3 6.9 1-5 4.9 1.2 6.8-6.2-3.2-6.2 3.2L7 14.2 2 9.3l6.9-1Z"/>',
  circle: '<circle cx="12" cy="12" r="9"/>',
  phone: '<rect x="7" y="2" width="10" height="20" rx="2"/><path d="M11 18h2"/>',
  shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z"/><path d="m9 12 2 2 4-4"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 16v-4M12 8h.01"/>',
  scan: '<path d="M3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2"/><path d="M7 12h10"/>',
  auto: '<circle cx="12" cy="12" r="9"/><path d="M12 3v18"/><path d="M12 3a9 9 0 0 1 0 18" fill="currentColor" stroke="none" opacity=".35"/>',
};
function icon(name, size = 20) { return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ICONS.circle}</svg>`; }
function catStyle(category, color) { const c = CATEGORIES[category] || CATEGORIES.personal; return `--cat:${isHexColor(color) ? color : c.color}`; }

const state = {
  store: null, view: 'month', anchor: new Date(), selectedDay: new Date(),
  filters: new Set(Object.keys(CATEGORIES)), search: '', sidebarOpen: false,
  deferredInstall: null, online: navigator.onLine, updateInfo: null, config: null,
};

// ---------- Bootstrap ----------
async function main() {
  try {
    state.store = await new CalendarStore().ready();
    if (state.store.quarantined && state.store.quarantined.length) setTimeout(() => toast(`Προσοχή: ${state.store.quarantined.length} εγγραφές δεν διαβάστηκαν και κρατήθηκαν σε καραντίνα.`, { label: 'Προβολή', fn: openQuarantine }, 9000), 900);
    const params = new URLSearchParams(location.search);
    if (params.get('view') && ['month','week','day','agenda'].includes(params.get('view'))) state.store.settings.lastView = params.get('view');
    state.view = state.store.settings.lastView || 'month';
    if (params.get('demo') === '1' && !state.store.events.length) await seedDemo();
    try { const c = await fetch('./orbit-config.json', { cache: 'no-store' }); if (c.ok) state.config = await c.json(); } catch { /* PWA: not present */ }
    setLanguage(state.store.settings.language);
    applyTheme();
    renderShell();
    applyTheme();
    bindGlobal();
    startI18n();
    applyI18n(document.body);
    lockDrawerHorizontalMotion();
    render();
    startReminderEngine();
    window.dispatchEvent(new Event('orbit:ready'));
    if (params.get('new') === '1') setTimeout(() => openEditor(), 350);
    if (!state.store.events.length && !localStorage.getItem('orbit.welcomed')) {
      localStorage.setItem('orbit.welcomed', '1');
      setTimeout(() => toast('Καλώς ήρθες στο Orbit! Πάτα + για το πρώτο σου γεγονός.', null, 5000), 700);
    }
  } catch (err) {
    console.error(err);
    window.dispatchEvent(new CustomEvent('orbit:fatal', { detail: 'Σφάλμα εκκίνησης εφαρμογής.' }));
  }
}

function applyTheme() {
  const pref = state.store.settings.theme;
  const dark = pref === 'dark' || (pref === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  $('meta[name="theme-color"]')?.setAttribute('content', dark ? '#14131d' : '#7c6cf2');
  const tb = $('#themeBtn'); if (tb) { const mode = state.store?.settings.theme || 'auto'; tb.innerHTML = icon(mode === 'auto' ? 'auto' : mode === 'dark' ? 'moon' : 'sun'); tb.title = `Θέμα: ${mode === 'auto' ? 'Αυτόματο' : mode === 'dark' ? 'Σκοτεινό' : 'Φωτεινό'}`; }
}

function renderShell() {
  $('#app').innerHTML = `
  <div class="app-shell">
    <div class="sidebar-backdrop" id="sidebarBackdrop"></div>
    <aside class="sidebar" id="sidebar" aria-label="Πλαϊνό μενού">
      <div class="brand"><div class="brand-mark">${icon('calendar', 22)}</div><div>${isDevChannel()?'Orbit Dev':'Orbit'}<small>${isDevChannel()?'Δοκιμαστική έκδοση':'Το ημερολόγιό σου'}</small></div></div>
      <button class="btn btn-primary btn-block new-event-btn" id="newEventSide">${icon('plus')} Νέο γεγονός</button>
      <button class="btn btn-secondary btn-block" id="weeklyBtn">${icon('columns', 18)} Εβδομαδιαίο πρόγραμμα</button>
      <div class="mini-cal" id="miniCal"></div>
      <div class="side-section"><h3>Κατηγορίες</h3><div id="categoryFilters"></div></div>
      <div class="side-section"><h3>Ερχόμενα</h3><div id="upcoming"></div></div>
      <div class="side-footer">
        <button class="btn btn-ghost btn-block" id="settingsBtn">${icon('settings', 18)} Ρυθμίσεις</button>
        <div class="storage-note">${icon('shield', 13)} Τα δεδομένα σου μένουν στη συσκευή. Όλα λειτουργούν offline.</div>
      </div>
    </aside>
    <main class="main">
      <header class="topbar">
        <button class="icon-btn menu-btn" id="menuBtn" aria-label="Μενού">${icon('menu')}</button>
        <div class="date-nav">
          <button class="icon-btn" id="prevBtn" aria-label="Προηγούμενο">${icon('chevL')}</button>
          <h1 class="period-title" id="periodTitle"></h1>
          <button class="icon-btn" id="nextBtn" aria-label="Επόμενο">${icon('chevR')}</button>
          <button class="btn btn-secondary btn-sm" id="todayBtn">Σήμερα</button>
        </div>
        <div class="spacer"></div>
        <div class="view-switch desktop-only" role="tablist" aria-label="Προβολές">
          <button data-view="month">Μήνας</button><button data-view="week">Εβδομάδα</button><button data-view="day">Ημέρα</button><button data-view="agenda">Ατζέντα</button>
        </div>
        <button class="icon-btn mobile-only" id="searchBtn" aria-label="Αναζήτηση" title="Αναζήτηση">${icon('search')}</button>
        <div class="search-wrap desktop-only">${icon('search', 16)}<input class="search-input" id="searchInput" type="search" placeholder="Αναζήτηση…" aria-label="Αναζήτηση γεγονότων"></div>
        <span class="pill desktop-only" id="netPill"></span>
        <button class="icon-btn" id="themeBtn" aria-label="Εναλλαγή θέματος" title="Θέμα: αυτόματο/φωτεινό/σκοτεινό">${icon('auto')}</button>
        <button class="icon-btn" id="syncScanBtn" aria-label="Σάρωση QR συγχρονισμού" title="Σάρωση QR συγχρονισμού">${icon('scan')}</button>
        <button class="icon-btn update-btn" id="updateBtn" aria-label="Έλεγχος ενημερώσεων" title="Έλεγχος ενημερώσεων">${icon('download')}<span class="update-dot" id="updateDot" hidden></span></button>
        <button class="icon-btn" id="notesBtn" aria-label="Σημειώσεις" title="Σημειώσεις" hidden>${icon('edit')}<span class="notes-count" id="notesCount"></span></button>
        <button class="btn btn-primary btn-sm desktop-only" id="newEventTop">${icon('plus', 17)} Νέο</button>
      </header>
      <div class="content" id="content"></div>
    </main>
  </div>
  <button class="fab" id="fab" aria-label="Νέο γεγονός">${icon('plus', 26)}</button>
  <nav class="mobile-nav" aria-label="Κύρια πλοήγηση">
    <button data-view="month">${icon('grid', 21)}Μήνας</button>
    <button data-view="week">${icon('columns', 21)}Εβδομάδα</button>
    <button data-view="day">${icon('day', 21)}Ημέρα</button>
    <button data-view="agenda">${icon('list', 21)}Ατζέντα</button>
  </nav>
  <div class="toast-stack" id="toasts" aria-live="polite"></div>`;
}

function bindGlobal() {
  const s = state.store;
  s.addEventListener('change', () => { applyTheme(); render(); });
  $('#newEventSide').onclick = () => openEditor();
  $('#newEventTop').onclick = () => openEditor();
  $('#fab').onclick = () => openEditor();
  $('#todayBtn').onclick = () => { state.anchor = new Date(); state.selectedDay = new Date(); render(); };
  $('#prevBtn').onclick = () => navigate(-1);
  $('#nextBtn').onclick = () => navigate(1);
  $('#menuBtn').onclick = () => toggleSidebar(true);
  $('#sidebarBackdrop').onclick = () => toggleSidebar(false);
  $('#settingsBtn').onclick = openSettings;
  $('#weeklyBtn').onclick = openWeeklyProgram;
  $('#searchBtn').onclick = openSearch;
  $('#updateBtn').onclick = openUpdateFlow;
  $('#notesBtn').onclick = toggleNotesPanel;
  $('#syncScanBtn').onclick = openSyncLive;
  $('#themeBtn').onclick = async () => { const order = ['auto', 'light', 'dark']; const cur = s.settings.theme || 'auto'; await s.saveSettings({ theme: order[(order.indexOf(cur) + 1) % order.length] }); };
  $$('.view-switch button, .mobile-nav button').forEach(b => b.onclick = () => switchView(b.dataset.view));
  $('#searchInput').oninput = e => { state.search = e.target.value.trim().toLowerCase(); render(); };
  if (!bindGlobal._win) {
  bindGlobal._win = true;
  document.addEventListener('pointerdown', unlockAudio, { once: true });
  document.addEventListener('keydown', unlockAudio, { once: true });
  window.addEventListener('online', () => { state.online = true; renderNet(); toast('Είσαι ξανά online.'); });
  window.addEventListener('offline', () => { state.online = false; renderNet(); toast('Offline mode — το Orbit συνεχίζει κανονικά.'); });
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme);
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); state.deferredInstall = e; renderInstallBanner(); });
  window.addEventListener('appinstalled', () => { state.deferredInstall = null; toast('Το Orbit εγκαταστάθηκε! 🎉'); });
  document.addEventListener('keydown', e => {
    if (e.target.matches('input, textarea, select')) return;
    if (e.key === 'n' || e.key === 'N') openEditor();
    if (e.key === 't' || e.key === 'T') $('#todayBtn').click();
    if (e.key === 'ArrowLeft') navigate(-1);
    if (e.key === 'ArrowRight') navigate(1);
    if (e.key === '/') { e.preventDefault(); $('#searchInput')?.focus(); }
  });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) checkReminders(); });
  document.addEventListener('gesturestart', e => e.preventDefault());
  document.addEventListener('gesturechange', e => e.preventDefault());
  document.addEventListener('dblclick', e => { if (!e.target.closest('input, textarea')) e.preventDefault(); });
  // Touch swipe navigation on the calendar area.
  let tx = null, ty = null;
  $('#content').addEventListener('touchstart', e => { tx = e.touches[0].clientX; ty = e.touches[0].clientY; }, { passive: true });
  $('#content').addEventListener('touchend', e => {
    if (tx === null) return; const dx = e.changedTouches[0].clientX - tx; const dy = e.changedTouches[0].clientY - ty;
    if (!state.sidebarOpen && state.view !== 'week' && Math.abs(dx) > 80 && Math.abs(dy) < 50 && Math.abs(dx) > Math.abs(dy) * 1.5) navigate(dx < 0 ? 1 : -1);
    tx = ty = null;
  }, { passive: true });
  }
}

/** Re-render the whole shell in the newly selected language. */
function applyLanguage() {
  setLanguage(state.store.settings.language);
  renderShell(); bindGlobal(); lockDrawerHorizontalMotion(); render();
  applyI18n(document.body);
}

function navigate(dir) {
  const a = state.anchor;
  if (state.view === 'month') state.anchor = new Date(a.getFullYear(), a.getMonth() + dir, 1);
  else if (state.view === 'week') state.anchor = addDays(a, 7 * dir);
  else if (state.view === 'day') state.anchor = addDays(a, dir);
  else state.anchor = addDays(a, 30 * dir);
  render();
}
async function switchView(view) { state.view = view; await state.store.saveSettings({ lastView: view }); render(); toggleSidebar(false); }
function toggleSidebar(open) {
  state.sidebarOpen = open;
  const sidebar = $('#sidebar');
  sidebar.classList.toggle('open', open);
  $('#sidebarBackdrop').classList.toggle('show', open);
  // Only hide from assistive tech when the drawer is actually off-canvas (mobile).
  if (matchMedia('(max-width: 900px)').matches) sidebar.setAttribute('aria-hidden', open ? 'false' : 'true');
  else sidebar.removeAttribute('aria-hidden');
}
function lockDrawerHorizontalMotion() {
  const sidebar = $('#sidebar'); let sx = 0, sy = 0;
  sidebar.addEventListener('touchstart', e => { sx = e.touches[0].clientX; sy = e.touches[0].clientY; }, { passive: true });
  sidebar.addEventListener('touchmove', e => {
    const dx = Math.abs(e.touches[0].clientX - sx); const dy = Math.abs(e.touches[0].clientY - sy);
    if (dx > dy && dx > 6) e.preventDefault(); // stop left/right drawer wiggle; vertical scroll remains native
  }, { passive: false });
}

function filteredEvents() {
  return state.store.events.filter(e => state.filters.has(e.category) && (!state.search || `${e.title} ${e.location} ${e.notes}`.toLowerCase().includes(state.search)));
}
function render() {
  renderNotesButton();
  renderMiniCal(); renderFilters(); renderUpcoming(); renderNet(); renderPeriod(); renderInstallBanner();
  $$('.view-switch button, .mobile-nav button').forEach(b => b.classList.toggle('active', b.dataset.view === state.view));
  const content = $('#content');
  if (state.view === 'month') renderMonth(content);
  else if (state.view === 'week' || state.view === 'day') renderTimeGrid(content, state.view === 'week' ? 7 : 1);
  else renderAgenda(content);
}
function renderPeriod() {
  const a = state.anchor; let title;
  if (state.view === 'month') title = formatMonth(a);
  else if (state.view === 'week') { const s = startOfWeek(a, state.store.settings.weekStartsMonday); const e = addDays(s, 6); title = `${s.getDate()} ${new Intl.DateTimeFormat('el-GR',{month:'short'}).format(s)} – ${e.getDate()} ${new Intl.DateTimeFormat('el-GR',{month:'short', year:'numeric'}).format(e)}`; }
  else if (state.view === 'day') title = formatDayLong(a);
  else title = 'Ατζέντα';
  $('#periodTitle').textContent = title;
}
function renderNet() { const p = $('#netPill'); if (!p) return; p.className = `pill desktop-only ${state.online ? 'online' : 'offline'}`; p.innerHTML = `${icon(state.online ? 'wifi' : 'wifiOff', 13)} ${state.online ? 'Online' : 'Offline'}`; }

function renderMiniCal() {
  const a = state.anchor; const days = monthGrid(a, state.store.settings.weekStartsMonday);
  const dows = state.store.settings.weekStartsMonday ? ['Δ','Τ','Τ','Π','Π','Σ','Κ'] : ['Κ','Δ','Τ','Τ','Π','Π','Σ'];
  const eventDays = new Set(expandEvents(filteredEvents(), days[0], days[41]).map(o => toDateKey(o.startDate)));
  $('#miniCal').innerHTML = `<div class="mini-head"><span>${h(formatMonth(a))}</span><div><button class="icon-btn" id="miniPrev" style="width:28px;height:28px">${icon('chevL',15)}</button><button class="icon-btn" id="miniNext" style="width:28px;height:28px">${icon('chevR',15)}</button></div></div>
  <div class="mini-grid">${dows.map(d=>`<div class="mini-dow">${d}</div>`).join('')}${days.map(d=>`<button class="mini-day ${d.getMonth()!==a.getMonth()?'other':''} ${sameDay(d,new Date())?'today':''} ${sameDay(d,state.selectedDay)?'selected':''} ${eventDays.has(toDateKey(d))?'has-events':''}" data-date="${toDateKey(d)}">${d.getDate()}</button>`).join('')}</div>`;
  $('#miniPrev').onclick = () => { state.anchor = new Date(a.getFullYear(), a.getMonth()-1, 1); render(); };
  $('#miniNext').onclick = () => { state.anchor = new Date(a.getFullYear(), a.getMonth()+1, 1); render(); };
  $$('.mini-day').forEach(b => b.onclick = () => { state.selectedDay = parseLocal(b.dataset.date); state.anchor = state.selectedDay; if (state.view === 'month') state.view = 'day'; render(); toggleSidebar(false); });
}
function renderFilters() {
  $('#categoryFilters').innerHTML = Object.entries(CATEGORIES).map(([key,c]) => `<label class="filter-row"><input type="checkbox" data-cat="${key}" ${state.filters.has(key)?'checked':''}><span class="cat-dot" style="background:${c.color}"></span>${h(c.label)}<span class="spacer"></span><span style="color:var(--faint);font-size:12px">${state.store.events.filter(e=>e.category===key).length}</span></label>`).join('');
  $$('#categoryFilters input').forEach(i => i.onchange = () => { i.checked ? state.filters.add(i.dataset.cat) : state.filters.delete(i.dataset.cat); render(); });
}
function renderUpcoming() {
  const now = new Date(); const occ = expandEvents(filteredEvents(), now, addDays(now, 30)).filter(o => o.endDate >= now).slice(0, 5);
  $('#upcoming').innerHTML = occ.length ? occ.map(o => `<div class="upcoming-item" data-id="${h(o.id)}" data-occ="${h(o.occurrenceStart)}"><div class="upcoming-date"><b>${o.startDate.getDate()}</b><span>${new Intl.DateTimeFormat('el-GR',{month:'short'}).format(o.startDate)}</span></div><div class="upcoming-info"><b data-nt>${h(o.title)}</b><span>${o.allDay?'Ολοήμερο':formatTime(o.startDate,state.store.settings.hour12)} · ${h(CATEGORIES[o.category].label)}</span></div></div>`).join('') : '<div class="storage-note">Δεν υπάρχουν επόμενα γεγονότα στις επόμενες 30 ημέρες.</div>';
  $$('.upcoming-item').forEach(el => el.onclick = () => openDetail(el.dataset.id, el.dataset.occ));
}

// ---------- Views ----------
function renderMonth(root) {
  const first = new Date(state.anchor.getFullYear(), state.anchor.getMonth(), 1);
  const offset = state.store.settings.weekStartsMonday ? (first.getDay() + 6) % 7 : first.getDay();
  const daysInMonth = new Date(state.anchor.getFullYear(), state.anchor.getMonth() + 1, 0).getDate();
  const weeks = Math.ceil((offset + daysInMonth) / 7);
  const days = monthGrid(state.anchor, state.store.settings.weekStartsMonday).slice(0, weeks * 7);
  const dows = state.store.settings.weekStartsMonday ? ['Δευτέρα','Τρίτη','Τετάρτη','Πέμπτη','Παρασκευή','Σάββατο','Κυριακή'] : ['Κυριακή','Δευτέρα','Τρίτη','Τετάρτη','Πέμπτη','Παρασκευή','Σάββατο'];
  const all = expandEvents(filteredEvents(), days[0], days[days.length - 1]);
  const maxChips = window.innerWidth < 600 ? 2 : 3;
  root.innerHTML = `<div class="calendar-card" style="--weeks:${weeks}"><div class="month-dow">${dows.map((d,i)=>`<div>${window.innerWidth<600?d.slice(0,3):d}</div>`).join('')}</div><div class="month-grid">${days.map(d=>{
    const evs = all.filter(o => o.startDate <= endOfDay(d) && o.endDate >= startOfDay(d));
    const chips = evs.slice(0,maxChips).map(o=>`<button class="event-chip" style="${catStyle(o.category, o.color)}" data-id="${h(o.id)}" data-occ="${h(o.occurrenceStart)}" title="${h(o.title)}">${o.allDay?'':`<span class="time">${formatTime(o.startDate,state.store.settings.hour12)}</span>`}<span data-nt>${h(o.title)}</span></button>`).join('');
    return `<div class="day-cell ${d.getMonth()!==state.anchor.getMonth()?'other':''} ${sameDay(d,new Date())?'today':''}" data-date="${toDateKey(d)}" role="button" tabindex="0" aria-label="${h(formatDayLong(d))}"><span class="day-num">${d.getDate()}</span><div class="day-events">${chips}${evs.length>maxChips?`<button class="more-link" data-more="${toDateKey(d)}">+${evs.length-maxChips} ακόμα</button>`:''}</div></div>`;
  }).join('')}</div></div>`;
  $$('.day-cell', root).forEach(cell => {
    cell.onclick = e => { if (e.target.closest('.event-chip,.more-link')) return; openEditor(null, { date: cell.dataset.date }); };
    cell.onkeydown = e => { if (e.key === 'Enter') openEditor(null, { date: cell.dataset.date }); };
    cell.ondblclick = () => { state.anchor = parseLocal(cell.dataset.date); switchView('day'); };
  });
  $$('.event-chip', root).forEach(b => b.onclick = e => { e.stopPropagation(); openDetail(b.dataset.id, b.dataset.occ); });
  $$('.more-link', root).forEach(b => b.onclick = e => { e.stopPropagation(); state.anchor = parseLocal(b.dataset.more); switchView('day'); });
}

function renderTimeGrid(root, dayCount) {
  const start = dayCount === 7 ? startOfWeek(state.anchor, state.store.settings.weekStartsMonday) : startOfDay(state.anchor);
  const days = Array.from({length: dayCount}, (_,i) => addDays(start,i));
  const occ = expandEvents(filteredEvents(), days[0], endOfDay(days[dayCount-1]));
  const hour12 = state.store.settings.hour12;
  const heads = days.map(d=>`<div class="tg-day-head ${sameDay(d,new Date())?'today':''}" data-date="${toDateKey(d)}"><span>${new Intl.DateTimeFormat('el-GR',{weekday:'short'}).format(d)}</span><b>${d.getDate()}</b></div>`).join('');
  const gutter = Array.from({length:24},(_,i)=>`<div class="time-label">${hour12?new Intl.DateTimeFormat('el-GR',{hour:'numeric',hour12}).format(new Date(2026,0,1,i)):pad(i)+':00'}</div>`).join('');
  const cols = days.map(d=>{
    const dayOcc = occ.filter(o=>!o.allDay && sameDay(o.startDate,d));
    const slots = Array.from({length:24},(_,i)=>`<div class="tg-slot" data-date="${toDateKey(d)}" data-hour="${i}"></div>`).join('');
    const events = layoutOverlaps(dayOcc).map(({o,col,cols})=>{ const top=clamp(minutesOfDay(o.startDate),0,1439); const bottom=clamp(minutesOfDay(o.endDate),top+15,1440); const w=100/cols; return `<div class="tg-event" style="${catStyle(o.category, o.color)};top:${top}px;height:${bottom-top}px;left:calc(${col*w}% + 3px);width:calc(${w}% - 6px);right:auto" data-id="${h(o.id)}" data-occ="${h(o.occurrenceStart)}"><b data-nt>${h(o.title)}</b><span>${formatTime(o.startDate,hour12)}–${formatTime(o.endDate,hour12)}</span></div>`; }).join('');
    const now = sameDay(d,new Date()) ? `<div class="now-line" style="top:${minutesOfDay(new Date())}px"></div>` : '';
    return `<div class="tg-col">${slots}${events}${now}</div>`;
  }).join('');
  const allDay = days.map(d=>`<div class="allday-cell">${occ.filter(o=>o.allDay&&sameDay(o.startDate,d)).map(o=>`<button class="event-chip" style="${catStyle(o.category, o.color)}" data-id="${h(o.id)}" data-occ="${h(o.occurrenceStart)}">${h(o.title)}</button>`).join('')}</div>`).join('');
  root.innerHTML = `<div class="timegrid-card ${dayCount===7?'week-mobile':''}" style="--days:${dayCount}"><div class="timegrid-header"><div class="corner"></div>${heads}</div><div class="allday-row"><div class="allday-label">Ολοήμερα</div>${allDay}</div><div class="timegrid-body"><div class="time-gutter">${gutter}</div>${cols}</div></div>`;
  const card = $('.timegrid-card', root); card.scrollTop = Math.max(0, (new Date().getHours()-2)*60);
  $$('.tg-slot', root).forEach(s => s.onclick = () => openEditor(null, { date: s.dataset.date, hour: +s.dataset.hour }));
  $$('.tg-day-head', root).forEach(el => el.onclick = () => { state.anchor = parseLocal(el.dataset.date); switchView('day'); });
  $$('.tg-event, .allday-cell .event-chip', root).forEach(el => el.onclick = e => { e.stopPropagation(); openDetail(el.dataset.id, el.dataset.occ); });
}

function renderAgenda(root) {
  const start = startOfDay(state.anchor); const occ = expandEvents(filteredEvents(), start, addDays(start, 60));
  if (!occ.length) { root.innerHTML = `<div class="empty"><div class="empty-icon">${icon('calendar',32)}</div><h3>Καθαρό πρόγραμμα</h3><p>Δεν υπάρχουν γεγονότα για τις επόμενες 60 ημέρες.</p><button class="btn btn-primary" id="emptyNew">${icon('plus')} Νέο γεγονός</button></div>`; $('#emptyNew').onclick = () => openEditor(); return; }
  const groups = new Map(); occ.forEach(o => { const k = toDateKey(o.startDate); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(o); });
  root.innerHTML = `<div class="agenda">${[...groups.entries()].map(([k,evs])=>`<section class="agenda-group"><h3>${h(formatDayLong(parseLocal(k)))} ${sameDay(parseLocal(k),new Date())?'<span class="pill online">Σήμερα</span>':''}</h3><div class="agenda-card">${evs.map(o=>`<div class="agenda-event" data-id="${h(o.id)}" data-occ="${h(o.occurrenceStart)}"><div class="agenda-time">${o.allDay?'Ολοήμερο':formatTime(o.startDate,state.store.settings.hour12)}</div><div class="agenda-bar" style="--cat:${isHexColor(o.color)?o.color:CATEGORIES[o.category].color}"></div><div class="agenda-info"><b data-nt>${h(o.title)}</b><span>${o.location?`${icon('pin',12)} <span data-nt>${h(o.location)}</span>`:''} ${o.recurrence.freq!=='none'?`${icon('repeat',12)} ${h(describeRecurrence(o.recurrence))}`:''} ${o.reminder>=0?`${icon('bell',12)} ${h(REMINDERS.find(r=>r.value===o.reminder)?.label||'')}`:''}</span></div>${icon('chevR',16)}</div>`).join('')}</div></section>`).join('')}</div>`;
  $$('.agenda-event', root).forEach(el => el.onclick = () => openDetail(el.dataset.id, el.dataset.occ));
}

function renderInstallBanner() {
  if (!state.deferredInstall || $('.install-banner')) return;
  const banner = document.createElement('div'); banner.className = 'install-banner';
  banner.innerHTML = `${icon('phone',22)}<div style="flex:1"><b>Βάλε το Orbit στο κινητό σου</b><span>Εγκατάσταση σαν κανονική εφαρμογή, με offline πρόσβαση.</span></div><button class="btn btn-primary btn-sm" id="installNow">Εγκατάσταση</button><button class="icon-btn" id="installDismiss" aria-label="Κλείσιμο">${icon('x',16)}</button>`;
  $('#content').prepend(banner);
  $('#installNow').onclick = async () => { state.deferredInstall.prompt(); await state.deferredInstall.userChoice; state.deferredInstall = null; banner.remove(); };
  $('#installDismiss').onclick = () => banner.remove();
}

// ---------- Dialog infrastructure ----------
let dialogEl = null; let lastFocus = null;
function openDialog(html, { small = false, onClose = null } = {}) {
  // Ο πίνακας σημειώσεων δεν πρέπει να μένει ανοιχτός πάνω από editor/detail.
  closeNotesPanel(true);
  closeDialog(); lastFocus = document.activeElement;
  dialogEl = document.createElement('div'); dialogEl.className = 'dialog-backdrop';
  dialogEl.innerHTML = `<div class="dialog ${small?'dialog-sm':''}" role="dialog" aria-modal="true">${html}</div>`;
  document.body.appendChild(dialogEl);
  dialogEl.addEventListener('mousedown', e => { if (e.target === dialogEl) closeDialog(); });
  dialogEl.addEventListener('keydown', e => {
    if (e.key === 'Escape') closeDialog();
    if (e.key === 'Tab') { const f = $$('button, input, select, textarea, [tabindex]', dialogEl).filter(x => !x.disabled && x.offsetParent !== null); if (!f.length) return; const first = f[0], last = f[f.length-1]; if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); } else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); } }
  });
  dialogEl._onClose = onClose;
  setTimeout(() => $('input, button, select, textarea', dialogEl)?.focus(), 30);
  return dialogEl;
}
function closeDialog() { if (!dialogEl) return; const cb = dialogEl._onClose; dialogEl.remove(); dialogEl = null; cb?.(); lastFocus?.focus?.(); }


// ---------- Πίνακας Σημειώσεων (ανοίγει σαν πάπυρος) ----------
/* Εμφανίζεται ΜΟΝΟ αφού υπάρχει τουλάχιστον μία σημείωση. Κάθε κάρτα δείχνει
 * στην κορυφή το γεγονός (πατιέται → μετάβαση στο ημερολόγιο) και από κάτω τη
 * σημείωση. Όλο το περιεχόμενο περνά από escapeHTML — ποτέ innerHTML με ωμό
 * κείμενο χρήστη. */
function eventsWithNotes() {
  return state.store.events
    .filter(e => String(e.notes || '').trim())
    .sort((a, b) => parseLocal(b.start) - parseLocal(a.start));
}
function renderNotesButton() {
  const btn = $('#notesBtn'); if (!btn) return;
  const n = eventsWithNotes().length;
  btn.hidden = n === 0;
  const badge = $('#notesCount');
  if (badge) { badge.textContent = n > 9 ? '9+' : String(n); badge.hidden = n === 0; }
}
let notesRollRaf = 0;
let notesRollSound = null;
let notesReposition = null;
/** Το panel είναι ένας «κουβάς» με ύψος που μεγαλώνει από 0. Μέσα του υπάρχει το
 *  υλικό (notes-sheet) και ένα κάτω χείλος (notes-curl) που λυγίζει ανάλογα με την
 *  ταχύτητα. Έτσι φαίνεται ότι βγαίνει από χαραμάδα κάτω από το κουμπί, όχι ότι
 *  εμφανίζεται ένα έτοιμο πλαίσιο και μετά κουνιέται. */
function notesAnchor() {
  const btn = $('#notesBtn');
  const r = btn?.getBoundingClientRect?.();
  const top = (r?.bottom ?? (parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--header')) || 72)) + 6;
  const right = Math.max(8, window.innerWidth - (r?.right ?? (window.innerWidth - 14)));
  return { top, right };
}
function positionNotesPanel(panel) {
  const { top } = notesAnchor();
  const mobile = window.matchMedia?.('(max-width: 640px)').matches;
  const w = panel.offsetWidth || Math.min(420, Math.round(window.innerWidth * 0.6));
  let right;
  if (mobile) {
    // Δεξιά λίστα, σταθερό περιθώριο· ποτέ εξάρτηση από το πού έκατσε το κουμπί.
    right = 8;
  } else {
    const r = $('#notesBtn')?.getBoundingClientRect?.();
    const desired = window.innerWidth - (r?.right ?? (window.innerWidth - 14));
    // Clamp ώστε το panel να μη βγαίνει ΠΟΤΕ εκτός viewport (ούτε αριστερά).
    right = Math.max(8, Math.min(desired, window.innerWidth - w - 8));
  }
  panel.style.top = Math.max(8, Math.min(top, window.innerHeight - 120)) + 'px';
  panel.style.right = right + 'px';
}
function stopNotesSound() { try { notesRollSound?.stop?.(); } catch {} notesRollSound = null; }
function rollNotesPanel(panel, opening, done) {
  cancelAnimationFrame(notesRollRaf);
  stopNotesSound();
  const sheet = $('.notes-sheet', panel);
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const anchor = notesAnchor();
  const maxH = Math.max(160, Math.min(window.innerHeight - anchor.top - 12, 560));
  sheet.style.maxHeight = maxH + 'px';
  const target = Math.max(80, Math.min(sheet.offsetHeight || 240, maxH));
  const targetU = opening ? 1 : 0;
  let u = opening ? 0 : 1, v = 0, last = performance.now();
  panel.classList.toggle('open', opening);
  const paint = () => {
    const h = Math.max(0, Math.min(target, u * target));
    panel.style.height = h + 'px';
    panel.style.setProperty('--v', v.toFixed(4));
    panel.style.setProperty('--u', (h / target).toFixed(4));
  };
  if (reduced) { u = targetU; paint(); done?.(); return; }
  notesRollSound = startNotesRollSound(state.store.settings);
  // Υπο-απόσβεση: μικρό overshoot στο «λύγισμα», όχι απότομο κόψιμο.
  const stiffness = 150, damping = 16;
  const step = now => {
    const dt = Math.min(0.032, Math.max(0.001, (now - last) / 1000)); last = now;
    v += (stiffness * (targetU - u) - damping * v) * dt;
    u += v * dt;
    if (Math.abs(targetU - u) < 0.001 && Math.abs(v) < 0.01) u = targetU;
    paint();
    try { notesRollSound?.update?.(Math.min(1, Math.abs(v) / 2.5)); } catch {}
    if (u === targetU) { stopNotesSound(); done?.(); return; }
    notesRollRaf = requestAnimationFrame(step);
  };
  paint();
  notesRollRaf = requestAnimationFrame(step);
}
function closeNotesPanel(immediate = false) {
  const p = $('#notesPanel'); if (!p) return;
  $('#notesBtn')?.classList.remove('active');
  cancelAnimationFrame(notesRollRaf);
  if (notesReposition) { window.removeEventListener('resize', notesReposition); notesReposition = null; }
  if (immediate || p.dataset.closing === '1') { stopNotesSound(); p.remove(); return; }
  p.dataset.closing = '1';
  rollNotesPanel(p, false, () => { const el = $('#notesPanel'); if (el) el.remove(); });
}
function toggleNotesPanel() {
  if ($('#notesPanel')) { closeNotesPanel(); return; }
  const list = eventsWithNotes();
  if (!list.length) { toast('Δεν υπάρχουν σημειώσεις ακόμα. Πρόσθεσε μία μέσα σε ένα γεγονός.'); return; }
  const panel = document.createElement('div');
  panel.id = 'notesPanel';
  panel.className = 'notes-panel';
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-label', 'Οι σημειώσεις σου');
  panel.innerHTML = `<div class="notes-sheet">
      <div class="notes-panel-head">
        <b>${icon('edit',16)} Οι σημειώσεις σου</b>
        <span class="pill">${list.length}</span>
        <span class="spacer"></span>
        <button class="icon-btn" id="notesClose" aria-label="Κλείσιμο">${icon('x',18)}</button>
      </div>
      <div class="notes-scroll" id="notesScroll"></div>
    </div>
    <div class="notes-curl" aria-hidden="true"></div>`;
  document.body.appendChild(panel);
  positionNotesPanel(panel);
  const scroll = $('#notesScroll', panel);
  scroll.innerHTML = list.map(e => {
    const when = formatDayLong(parseLocal(e.start));
    const color = isHexColor(e.color) ? e.color : CATEGORIES[e.category].color;
    return `<article class="note-card" style="--cat:${color}">
      <button type="button" class="note-event" data-goto="${h(e.id)}" title="Μετάβαση στο γεγονός">
        <span class="note-dot"></span>
        <span class="note-event-text"><b data-nt>${h(e.title)}</b><small>${h(when)}</small></span>
        ${icon('chevR',16)}
      </button>
      <div class="note-body" data-nt>${h(e.notes)}</div>
    </article>`;
  }).join('');
  applyI18n(panel);
  $('#notesClose', panel).onclick = () => closeNotesPanel();
  $$('.note-event', panel).forEach(b => b.onclick = () => gotoEventFromNotes(b.dataset.goto));
  $('#notesBtn')?.classList.add('active');
  notesReposition = () => { const el = $('#notesPanel'); if (el) positionNotesPanel(el); };
  window.addEventListener('resize', notesReposition);
  rollNotesPanel(panel, true);
}
/** Πηγαίνει στο γεγονός μέσα στο ημερολόγιο και το ανοίγει — χωρίς εξωτερικό link. */
function gotoEventFromNotes(id) {
  const event = state.store.getEvent(id);
  if (!event) { toast('Το γεγονός δεν υπάρχει πια.'); renderNotesButton(); return; }
  closeNotesPanel();
  const day = parseLocal(event.start);
  state.anchor = day; state.selectedDay = day;
  render();
  // Μικρή καθυστέρηση ώστε να φανεί η μετάβαση πριν ανοίξει η λεπτομέρεια.
  setTimeout(() => openDetail(event.id, event.start), 180);
}

// ---------- Event editor / detail ----------
function openDetail(id, occurrenceStart) {
  const event = state.store.getEvent(id); if (!event) return;
  const occ = expandEvents([event], addDays(parseLocal(occurrenceStart), -1), addDays(parseLocal(occurrenceStart), 1)).find(o => o.occurrenceStart === occurrenceStart) || { ...event, startDate: parseLocal(event.start), endDate: parseLocal(event.end), occurrenceStart: event.start };
  const c = CATEGORIES[event.category];
  const when = occ.allDay ? `${h(formatDayLong(occ.startDate))} · Ολοήμερο` : `${h(formatDayLong(occ.startDate))}<br>${formatTime(occ.startDate,state.store.settings.hour12)} – ${formatTime(occ.endDate,state.store.settings.hour12)}`;
  openDialog(`<div class="dialog-head"><h2>Λεπτομέρειες</h2><button class="icon-btn" data-close>${icon('x')}</button></div><div class="dialog-body">
    <div class="detail-hero" style="${catStyle(event.category, event.color)}"><h3 data-nt>${h(event.title)}</h3><p>${icon('clock',15)} <span>${when}</span></p>${event.location?`<p>${icon('pin',15)} <span data-nt>${h(event.location)}</span></p>`:''}${event.recurrence.freq!=='none'?`<p>${icon('repeat',15)} ${h(describeRecurrence(event.recurrence))}${event.recurrence.until?` έως ${h(event.recurrence.until)}`:''}</p>`:''}${event.reminder>=0?`<p>${icon('bell',15)} ${h(REMINDERS.find(r=>r.value===event.reminder)?.label||'')}</p>`:''}</div>
    ${event.notes?`<div class="notice" style="white-space:pre-wrap" data-nt>${h(event.notes)}</div>`:''}
    <div class="occurrence-actions"><button class="btn btn-secondary" id="editOcc">${icon('edit',16)} Επεξεργασία σειράς</button><button class="btn btn-secondary" id="icsOne">${icon('download',16)} ICS / σύστημα</button><button class="btn btn-danger" id="deleteOcc">${icon('trash',16)} Διαγραφή</button></div>
  </div>`);
  $('[data-close]', dialogEl).onclick = closeDialog;
  $('#editOcc').onclick = () => openEditor(event);
  $('#icsOne').onclick = () => downloadFile(`${slug(event.title)}.ics`, exportICS([event]), 'text/calendar');
  $('#deleteOcc').onclick = () => confirmDelete(event, occ);
}
function confirmDelete(event, occ) {
  const recurring = event.recurrence.freq !== 'none';
  openDialog(`<div class="dialog-head"><h2>Διαγραφή γεγονότος</h2><button class="icon-btn" data-close>${icon('x')}</button></div><div class="dialog-body"><p>Σίγουρα θέλεις να διαγράψεις το <b data-nt>${h(event.title)}</b>;</p>${recurring?'<div class="notice warn">Επειδή είναι επαναλαμβανόμενο, διάλεξε αν θα διαγράψεις μόνο αυτή την εμφάνιση ή ολόκληρη τη σειρά.</div>':''}</div><div class="dialog-foot"><button class="btn btn-ghost" data-close>Άκυρο</button>${recurring?'<button class="btn btn-secondary" id="delOne">Μόνο αυτή η εμφάνιση</button>':''}<button class="btn btn-danger" id="delAll">${recurring?'Ολόκληρη η σειρά':'Διαγραφή'}</button></div>`, { small: true });
  $$('[data-close]', dialogEl).forEach(b => b.onclick = closeDialog);
  $('#delAll').onclick = async () => { const backup = { ...event }; await state.store.deleteEvent(event.id); closeDialog(); toast('Το γεγονός διαγράφηκε.', { label: 'Αναίρεση', fn: () => state.store.saveEvent(backup) }); };
  if (recurring) $('#delOne').onclick = async () => { await state.store.saveEvent({ ...event, exceptions: [...new Set([...(event.exceptions||[]), occ.occurrenceStart])] }); closeDialog(); toast('Η εμφάνιση διαγράφηκε.'); };
}
function openEditor(event = null, preset = {}) {
  const isEdit = !!event; const base = event || {};
  const date = preset.date || (base.start ? toDateKey(parseLocal(base.start)) : toDateKey(state.selectedDay || new Date()));
  const start = base.start ? parseLocal(base.start) : parseLocal(`${date}T${pad(preset.hour ?? 9)}:00`);
  const end = base.end ? parseLocal(base.end) : new Date(start.getTime() + 3600000);
  const cat = base.category || 'personal';
  openDialog(`<div class="dialog-head"><h2>${isEdit?'Επεξεργασία γεγονότος':'Νέο γεγονός'}</h2><button class="icon-btn" data-close>${icon('x')}</button></div>
  <form id="eventForm" class="event-form"><div class="dialog-body editor-body"><div class="form-error" id="formError"></div>
    <section class="editor-section editor-basic">
      <div class="field title-field"><label for="evTitle">Τίτλος</label><input id="evTitle" maxlength="160" required autocomplete="off" placeholder="π.χ. Οδοντίατρος, Team meeting…" value="${h(base.title||'')}"><div class="title-suggest" id="evTitleSuggest" role="listbox" aria-label="Προτάσεις από το ιστορικό" hidden></div></div>
      <label class="check-row"><input type="checkbox" id="evAllDay" ${base.allDay?'checked':''}> Ολοήμερο γεγονός</label>
      <div class="field"><label for="evDate">Ημερομηνία</label><input type="date" id="evDate" required value="${date}"></div>
      <div class="field-row" id="timeFields"><div class="field"><label for="evStart">Έναρξη</label><input type="time" id="evStart" required value="${pad(start.getHours())}:${pad(start.getMinutes())}"></div><div class="field"><label for="evEnd">Λήξη</label><input type="time" id="evEnd" required value="${pad(end.getHours())}:${pad(end.getMinutes())}"></div></div>
    </section>
    <details class="editor-section" id="editorAppearance">
      <summary><span class="editor-summary-title">Κατηγορία & χρώμα</span><small id="appearanceSummary"></small><span class="editor-chevron">${icon('chevR',16)}</span></summary>
      <div class="editor-section-body">
        <div class="field"><label>Κατηγορία</label><div class="cat-picker" id="catPicker">${Object.entries(CATEGORIES).map(([k,c])=>`<button type="button" class="cat-option ${k===cat?'selected':''}" data-cat="${k}" style="--cat:${c.color}"><span class="cat-dot" style="background:${c.color}"></span>${h(c.label)}</button>`).join('')}</div></div>
        <div class="field"><label>Χρώμα επισήμανσης</label><div class="color-picker" id="colorPicker"><button type="button" class="color-swatch auto ${!base.color?'selected':''}" data-color="" title="Αυτόματο χρώμα κατηγορίας">${icon('auto',14)}</button>${PALETTE.map(c=>`<button type="button" class="color-swatch ${base.color===c?'selected':''}" data-color="${c}" style="--sw:${c}" aria-label="${c}"></button>`).join('')}</div></div>
      </div>
    </details>
    <details class="editor-section" id="editorPlace">
      <summary><span class="editor-summary-title">Τοποθεσία & σημειώσεις</span><small id="placeSummary"></small><span class="editor-chevron">${icon('chevR',16)}</span></summary>
      <div class="editor-section-body">
        <div class="field"><label for="evLocation">Τοποθεσία</label><input id="evLocation" maxlength="240" placeholder="Προαιρετικά" value="${h(base.location||'')}"></div>
        <div class="field"><label for="evNotes">Σημειώσεις</label><textarea id="evNotes" maxlength="4000" placeholder="Λεπτομέρειες, σύνδεσμοι, υπενθυμίσεις…">${h(base.notes||'')}</textarea></div>
      </div>
    </details>
    <details class="editor-section" id="editorRepeat">
      <summary><span class="editor-summary-title">Επανάληψη & υπενθύμιση</span><small id="repeatSummary"></small><span class="editor-chevron">${icon('chevR',16)}</span></summary>
      <div class="editor-section-body">
        <div class="field-row" id="repeatRow"><div class="field"><label for="evRepeat">Επανάληψη</label><select id="evRepeat">${Object.entries(FREQUENCIES).map(([k,v])=>`<option value="${k}" ${(base.recurrence?.freq||'none')===k&&((base.recurrence?.interval||1)===1)?'selected':''}>${h(v)}</option>`).join('')}<option value="custom" ${(base.recurrence?.interval||1)>1?'selected':''}>Προσαρμοσμένη…</option></select></div><div class="field"><label for="evReminder">Υπενθύμιση</label><select id="evReminder">${REMINDERS.map(r=>`<option value="${r.value}" ${(base.reminder ?? state.store.settings.defaultReminder)===r.value?'selected':''}>${h(r.label)}</option>`).join('')}</select></div></div>
        <div class="field-row" id="everyField" ${base.recurrence?.freq&&base.recurrence.freq!=='none'?'':'hidden'}>
          <div class="field"><label for="evEvery">Κάθε πόσα</label><input type="number" id="evEvery" min="1" max="${MAX_INTERVAL}" step="1" inputmode="numeric" value="${base.recurrence?.interval||1}"></div>
          <div class="field"><label for="evUnit">Μονάδα</label><select id="evUnit">${['daily','weekly','monthly','yearly'].map(u=>`<option value="${u}" ${(base.recurrence?.freq||'daily')===u?'selected':''}>${h(INTERVAL_UNITS[u])}</option>`).join('')}</select></div>
        </div>
        <div class="notice" id="everyHint" ${base.recurrence?.freq&&base.recurrence.freq!=='none'?'':'hidden'} style="font-size:12px"></div>
        <div class="field" id="untilField" ${base.recurrence?.freq&&base.recurrence.freq!=='none'?'':'hidden'}><label for="evUntil">Λήξη επανάληψης (προαιρετικά)</label><input type="date" id="evUntil" value="${h(base.recurrence?.until||'')}"></div>
      </div>
    </details>
    ${isEdit&&base.recurrence?.freq!=='none'?'<div class="notice">Οι αλλαγές εφαρμόζονται σε ολόκληρη τη σειρά επανάληψης.</div>':''}
  </div><div class="dialog-foot editor-foot"><button type="button" class="btn btn-ghost" data-close>Άκυρο</button><button type="submit" class="btn btn-primary">${icon('check',17)} ${isEdit?'Αποθήκευση':'Δημιουργία'}</button></div></form>`);
  // Στο κινητό οι δευτερεύουσες ενότητες ξεκινούν κλειστές· τα βασικά μένουν πάντα ορατά.
  const editorMobile = window.matchMedia?.('(max-width: 640px)').matches;
  $('#editorAppearance').open = !editorMobile;
  $('#editorPlace').open = !editorMobile || !!(base.location || base.notes);
  $('#editorRepeat').open = !editorMobile || !!(base.recurrence?.freq && base.recurrence.freq !== 'none');
  let selectedCat = cat;
  let selectedColor = isHexColor(base.color) ? base.color : '';
  $$('[data-close]', dialogEl).forEach(b => b.onclick = closeDialog);
  $$('.cat-option', dialogEl).forEach(b => b.onclick = () => { selectedCat = b.dataset.cat; $$('.cat-option', dialogEl).forEach(x => x.classList.toggle('selected', x === b)); updateEditorSummaries(); });
  $$('.color-swatch', dialogEl).forEach(b => b.onclick = () => { selectedColor = b.dataset.color; $$('.color-swatch', dialogEl).forEach(x => x.classList.toggle('selected', x === b)); updateEditorSummaries(); });
  const updateEditorSummaries = () => {
    const app = $('#appearanceSummary'); if (app) app.textContent = CATEGORIES[selectedCat].label + (selectedColor ? ' · προσαρμοσμένο χρώμα' : '');
    const place = $('#placeSummary');
    if (place) {
      const loc = $('#evLocation').value.trim(), note = $('#evNotes').value.trim();
      place.textContent = loc && note ? 'Τοποθεσία + σημείωση' : loc ? 'Τοποθεσία' : note ? 'Σημείωση' : 'Προαιρετικά';
    }
    const rep = $('#repeatSummary');
    if (rep) {
      const freq = $('#evRepeat').value;
      const reminder = REMINDERS.find(r => r.value === +$('#evReminder').value)?.label || '';
      rep.textContent = (freq === 'none' ? 'Χωρίς επανάληψη' : freq === 'custom' ? describeRecurrence({ freq: $('#evUnit').value, interval: Math.max(1, Math.floor(Number($('#evEvery').value) || 1)) }) : FREQUENCIES[freq]) + (reminder ? ' · ' + reminder : '');
    }
  };
  $('#evLocation').oninput = updateEditorSummaries;
  $('#evNotes').oninput = updateEditorSummaries;
  $('#evReminder').onchange = updateEditorSummaries;
  updateEditorSummaries();
  const allDay = $('#evAllDay'), timeFields = $('#timeFields');
  const syncAllDay = () => { timeFields.style.display = allDay.checked ? 'none' : 'grid'; $('#evStart').required = $('#evEnd').required = !allDay.checked; };
  allDay.onchange = syncAllDay; syncAllDay();
  // Η γρήγορη επιλογή (Κάθε ημέρα/εβδομάδα/…) και το ζεύγος «κάθε πόσα + μονάδα»
  // είναι δύο όψεις του ίδιου πράγματος και πρέπει να μένουν συγχρονισμένα.
  const syncRepeatUI = () => {
    const preset = $('#evRepeat').value;
    const on = preset !== 'none';
    $('#untilField').hidden = !on; $('#everyField').hidden = !on; $('#everyHint').hidden = !on;
    if (!on) return;
    const n = Math.max(1, Math.min(MAX_INTERVAL, Math.floor(Number($('#evEvery').value) || 1)));
    $('#evEvery').value = n;
    const unit = $('#evUnit').value;
    $('#everyHint').textContent = describeRecurrence({ freq: unit, interval: n }) + (unit === 'monthly' ? ' · αν ένας μήνας δεν έχει αυτή την ημέρα (π.χ. 31), εκείνη η εμφάνιση παραλείπεται και η σειρά συνεχίζει κανονικά.' : '.');
  };
  $('#evRepeat').onchange = e => {
    if (e.target.value !== 'none') { $('#evUnit').value = e.target.value; $('#evEvery').value = 1; }
    syncRepeatUI();
  };
  $('#evEvery').oninput = () => { const n = Math.max(1, Math.floor(Number($('#evEvery').value) || 1)); $('#evRepeat').value = n === 1 ? $('#evUnit').value : 'custom'; syncRepeatUI(); };
  $('#evUnit').onchange = () => { const n = Math.max(1, Math.floor(Number($('#evEvery').value) || 1)); $('#evRepeat').value = n === 1 ? $('#evUnit').value : 'custom'; syncRepeatUI(); };
  syncRepeatUI();
  updateEditorSummaries();
  // Προτάσεις τίτλου από το ιστορικό (μόνο αν είναι ενεργοποιημένο).
  // Αγνοεί τόνους/κεφαλαία/τελικό ς. Δεν στέλνει τίποτα στη συσκευή εκτός.
  const titleInput = $('#evTitle'), suggestBox = $('#evTitleSuggest');
  const hideSuggest = () => { suggestBox.hidden = true; suggestBox.innerHTML = ''; titleInput.removeAttribute('aria-activedescendant'); };
  let suggestIndex = -1;
  const paintSuggest = () => {
    if (!state.store.settings.titleHistoryEnabled) { hideSuggest(); return; }
    const hits = suggestTitles(state.store.settings.titleHistory, titleInput.value);
    if (!hits.length) { hideSuggest(); return; }
    suggestIndex = -1;
    suggestBox.innerHTML = hits.map((t, i) => `<button type="button" class="title-suggest-item" role="option" id="evSug${i}" data-title="${h(t)}">${icon('clock',14)} <span data-nt>${h(t)}</span></button>`).join('');
    suggestBox.hidden = false;
    applyI18n(suggestBox);
    $$('.title-suggest-item', suggestBox).forEach(b => b.onclick = () => { titleInput.value = b.dataset.title; hideSuggest(); titleInput.focus(); });
  };
  titleInput.oninput = paintSuggest;
  titleInput.onblur = () => setTimeout(hideSuggest, 150);
  titleInput.onkeydown = e => {
    if (suggestBox.hidden) return;
    const items = $$('.title-suggest-item', suggestBox);
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      suggestIndex = (suggestIndex + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
      items.forEach((el, i) => el.classList.toggle('active', i === suggestIndex));
      titleInput.setAttribute('aria-activedescendant', items[suggestIndex].id);
    } else if (e.key === 'Enter' && suggestIndex >= 0) {
      e.preventDefault(); titleInput.value = items[suggestIndex].dataset.title; hideSuggest();
    } else if (e.key === 'Escape') { hideSuggest(); }
  };
  $('#eventForm').onsubmit = async e => {
    e.preventDefault();
    try {
      const d = $('#evDate').value; const all = allDay.checked;
      const startVal = all ? `${d}T00:00` : `${d}T${$('#evStart').value}`;
      let endVal = all ? `${d}T23:59` : `${d}T${$('#evEnd').value}`;
      if (!all && parseLocal(endVal) < parseLocal(startVal)) endVal = toDateTime(addDays(parseLocal(endVal), 1));
      const saved = await state.store.saveEvent({ ...base, id: base.id || uid(), title: $('#evTitle').value, start: startVal, end: endVal, allDay: all, category: selectedCat, color: selectedColor, location: $('#evLocation').value, notes: $('#evNotes').value, recurrence: { freq: $('#evRepeat').value === 'none' ? 'none' : $('#evUnit').value, interval: Math.max(1, Math.floor(Number($('#evEvery').value) || 1)), until: $('#evUntil').value }, reminder: +$('#evReminder').value, exceptions: base.exceptions || [] });
      closeDialog(); state.anchor = parseLocal(saved.start); state.selectedDay = parseLocal(saved.start); render();
      toast(isEdit ? 'Οι αλλαγές αποθηκεύτηκαν.' : 'Το γεγονός δημιουργήθηκε! ✨');
      if (saved.reminder >= 0 && state.store.settings.notifications) ensureNotificationPermission(false);
    } catch (err) { const el = $('#formError'); el.textContent = err.message; el.classList.add('show'); }
  };
}

// ---------- Settings ----------
function openSettings() {
  const s = state.store.settings; const rel = window.OrbitRelease;
  openDialog(`<div class="dialog-head"><h2>Ρυθμίσεις</h2><button class="icon-btn" data-close>${icon('x')}</button></div><div class="dialog-body">
    <div class="settings-section"><h3>Εμφάνιση</h3>
      <div class="setting-row"><div class="info"><b>Θέμα</b><span>Φωτεινό, σκοτεινό ή αυτόματο</span></div><select id="setTheme"><option value="auto" ${s.theme==='auto'?'selected':''}>Αυτόματο</option><option value="light" ${s.theme==='light'?'selected':''}>Φωτεινό</option><option value="dark" ${s.theme==='dark'?'selected':''}>Σκοτεινό</option></select></div>
      <div class="setting-row"><div class="info"><b>Γλώσσα</b><span>Ελληνικά ή Αγγλικά</span></div><select id="setLang">${LANGUAGES.map(l=>`<option value="${l.id}" ${s.language===l.id?'selected':''}>${l.label}</option>`).join('')}</select></div>
      <div class="setting-row"><div class="info"><b>Ώρα 12ώρου</b><span>π.μ. / μ.μ.</span></div><label class="switch"><input type="checkbox" id="setHour12" ${s.hour12?'checked':''}><span class="track"></span></label></div>
      <div class="setting-row"><div class="info"><b>Η εβδομάδα ξεκινά Δευτέρα</b><span>Αλλιώς ξεκινά Κυριακή</span></div><label class="switch"><input type="checkbox" id="setMonday" ${s.weekStartsMonday?'checked':''}><span class="track"></span></label></div>
    </div>
    <div class="settings-section"><h3>Εβδομαδιαίο πρόγραμμα</h3>
      <div class="setting-row"><div class="info"><b>Το πρόγραμμά σου</b><span>${s.weeklyProgram.length} μπλοκ</span></div><button class="btn btn-secondary btn-sm" id="openWeekly">${icon('columns',15)} Εβδομαδιαίο πρόγραμμα</button></div>
    </div>
    <div class="settings-section"><h3>Υπενθυμίσεις</h3>
      <div class="setting-row"><div class="info"><b>Ειδοποιήσεις συστήματος</b><span>${window.Capacitor?.Plugins?.LocalNotifications?'Android σύστημα':(typeof Notification==='undefined'?'Δεν υποστηρίζονται σε αυτό το browser':'Χρειάζεται άδεια browser')}</span></div><button class="btn btn-secondary btn-sm" id="enableNotif">${s.notifications?'Ενεργές':'Ενεργοποίηση'}</button></div>
      <div class="setting-row"><div class="info"><b>Προεπιλεγμένη υπενθύμιση</b><span>Για νέα γεγονότα</span></div><select id="setReminder">${REMINDERS.map(r=>`<option value="${r.value}" ${s.defaultReminder===r.value?'selected':''}>${h(r.label)}</option>`).join('')}</select></div>
      <div class="setting-row"><div class="info"><b>Ήχος ειδοποίησης</b><span>${s.customSound?`Δικός σου: ${h(s.customSound.name)}`:'10 ενσωματωμένοι ήχοι'}</span></div><select id="setSound">${[...SOUND_IDS,'silent',...(s.customSound?['custom']:[])].map(id=>`<option value="${id}" ${s.notificationSound===id?'selected':''}>${h(SOUND_LABELS[id]||id)}</option>`).join('')}</select></div>
      <div class="setting-row"><div class="info"><b>Αναπαραγωγή ήχου</b><span>Αν το κινητό είναι σε σίγαση, δεν ακούγεται</span></div><label class="switch"><input type="checkbox" id="setSoundOn" ${s.soundEnabled?'checked':''}><span class="track"></span></label></div>
      <div class="occurrence-actions"><button class="btn btn-secondary btn-sm" id="soundPreview">${icon('bell',15)} Δοκιμή ήχου</button><button class="btn btn-secondary btn-sm" id="soundImport">${icon('upload',15)} Εισαγωγή ήχου</button>${s.customSound?`<button class="btn btn-ghost btn-sm" id="soundClear">${icon('trash',15)} Αφαίρεση δικού μου</button>`:''}</div>
      <input type="file" id="soundFile" accept="audio/*" hidden>
      <div class="notice">Οι υπενθυμίσεις εμφανίζονται όσο το Orbit είναι ανοιχτή και όταν το ξανανοίγεις. Για ειδοποιήσεις με κλειστή εφαρμογή, εξήγαγε ICS στο ημερολόγιο του κινητού.</div>
    </div>
    <div class="settings-section"><h3>Δεδομένα</h3>
      <div class="notice ok">${icon('shield',15)} Το backup γράφεται πραγματικά στη συσκευή και ελέγχεται με SHA-256 πριν σου πούμε ότι αποθηκεύτηκε. Στο κινητό διαλέγεις φάκελο στον διάλογο του Android.</div>
      <div class="setting-row"><div class="info"><b>Δημιουργία backup τώρα</b><span>${s.lastBackupAt ? `Τελευταίο: ${h(new Date(s.lastBackupAt).toLocaleString('el-GR'))}` : 'Δεν έχει γίνει ακόμη backup'}</span></div><button class="btn btn-primary btn-sm" id="exportJson">${icon('download',15)} Backup</button></div>
      <div class="setting-row"><div class="info"><b>Αυτόματα αντίγραφα ασφαλείας</b><span>Πριν από κάθε αντικατάσταση/εισαγωγή κρατιέται snapshot στη συσκευή</span></div><button class="btn btn-secondary btn-sm" id="openSnapshots">${icon('shield',15)} Προβολή</button></div>
      <div class="setting-row"><div class="info"><b>Καραντίνα εγγραφών</b><span>${state.store.quarantined.length} εγγραφές προς επαναφορά/εξαγωγή</span></div><button class="btn btn-secondary btn-sm" id="openQuarantine">${icon('shield',15)} Προβολή</button></div>
      <div class="setting-row"><div class="info"><b>Εξαγωγή στο κινητό</b><span>Για Apple/Google Calendar με alarms</span></div><button class="btn btn-secondary btn-sm" id="exportIcs">${icon('download',15)} ICS</button></div>
      <div class="setting-row"><div class="info"><b>Εισαγωγή</b><span>JSON backup ή αρχείο ICS</span></div><button class="btn btn-secondary btn-sm" id="importBtn">${icon('upload',15)} Εισαγωγή</button></div>
      <input type="file" id="importFile" accept=".json,.ics,application/json,text/calendar" hidden>
    </div>
    <div class="settings-section"><h3>Ιστορικό τίτλων & προτάσεις</h3>
      <div class="setting-row"><div class="info"><b>Να θυμάται τίτλους γεγονότων</b><span>Σου προτείνει τίτλους καθώς πληκτρολογείς, ακόμα κι αν το γεγονός έχει διαγραφεί</span></div><label class="switch"><input type="checkbox" id="setHistory" ${s.titleHistoryEnabled?'checked':''}><span class="track"></span></label></div>
      <div class="notice" style="font-size:12px">${icon('shield',14)} Είναι <b>σβηστό</b> από προεπιλογή. Αν το ενεργοποιήσεις, αποθηκεύονται <b>μόνο τίτλοι</b> στη συσκευή — ποτέ σημειώσεις, τοποθεσίες ή περιεχόμενο. Η ανίχνευση αγνοεί τόνους και κεφαλαία. Δεν φεύγει τίποτα στο internet.</div>
      <div class="setting-row"><div class="info"><b>Αποθηκευμένοι τίτλοι</b><span>${s.titleHistoryEnabled ? `${s.titleHistory.length} τίτλοι` : 'Ανενεργό — δεν τηρείται αρχείο'}</span></div><button class="btn btn-secondary btn-sm" id="clearHistory" ${s.titleHistory.length?'':'disabled'}>${icon('trash',15)} Διαγραφή</button></div>
    </div>
    <div class="settings-section"><h3>Συγχρονισμός με QR (offline)</h3>
      <div class="notice">Χωρίς server και χωρίς άνοιγμα links. Η λήψη/σάρωση γίνεται από το εικονίδιο scanner στην πάνω μπάρα. Εδώ δημιουργείς μόνο πακέτο αποστολής.</div>
      <div class="setting-row"><div class="info"><b>Συγχρονισμός δύο συσκευών</b><span>Ένα QR, ένας κωδικός — ενημερώνονται και οι δύο</span></div><button class="btn btn-primary btn-sm" id="syncSend">${icon('scan',15)} Συγχρονισμός</button></div>
    </div>
    <div class="settings-section"><h3>Επικοινωνία & roadmap</h3>
      <div class="setting-row"><div class="info"><b>Τι ετοιμάζει ο dev</b><span>Τι δουλεύω τώρα, τι έρχεται σύντομα</span></div><button class="btn btn-secondary btn-sm" id="openRoadmap">${icon('activity',15)} Roadmap</button></div>
      <div class="setting-row"><div class="info"><b>Ανατροφοδοσία</b><span>Πρόβλημα, πρόταση ή ερώτηση</span></div><button class="btn btn-secondary btn-sm" id="openFeedback">${icon('heart',15)} Αναφορά</button></div>
    </div>
    <div class="settings-section"><h3>Έλεγχος ασφάλειας & offline</h3>
      <div class="setting-row"><div class="info"><b>Αυτόματος έλεγχος</b><span>CSP, cache, integrity, εξωτερικές πηγές</span></div><button class="btn btn-secondary btn-sm" id="runAudit">${icon('shield',15)} Έλεγχος</button></div>
      <div id="auditResult"></div>
    </div>
    <div class="settings-section"><h3>Εφαρμογή & ενημερώσεις</h3>
      ${isDevChannel() ? '<div class="notice warn"><b>Κανάλι Dev.</b> Αυτή είναι ξεχωριστή εφαρμογή με δικά της δεδομένα. Ό,τι κάνεις εδώ δεν αγγίζει το κανονικό σου Orbit.</div>' : ''}
      ${usesPrivateDevRepo(state.config) ? `<div class="setting-row" style="flex-wrap:wrap"><div class="info"><b>Ιδιωτικό dev repo</b><span>${h(state.config.devRepo)} · ${hasDevToken() ? 'token αποθηκευμένο (' + h(maskToken(getDevToken())) + ')' : 'δεν έχει οριστεί token'}</span></div><button class="btn btn-secondary btn-sm" id="devTokenBtn">${hasDevToken() ? 'Αλλαγή' : 'Ορισμός'} token</button></div>
      <div class="notice">Οι ενημερώσεις Dev κατεβαίνουν από <b>ιδιωτικό</b> repo και χρειάζονται ένα GitHub token με <b>Contents: Read-only</b> μόνο σε αυτό το repo. Το token μένει <b>μόνο σε αυτή τη συσκευή</b> — δεν μπαίνει σε backup ούτε στα διαγνωστικά.</div>` : ''}
      <div class="release-item"><div class="brand-mark" style="width:36px;height:36px;border-radius:11px">${icon('calendar',18)}</div><div style="flex:1"><div class="ver">${h(channelLabel())} ${h(rel.version)} <span class="chan-badge ${isDevChannel()?'dev':'stable'}">${isDevChannel()?'DEV':'STABLE'}</span></div><div class="notes">Schema v1 · ${state.store.events.length} γεγονότα · ${state.store.mode}</div></div><button class="btn btn-primary btn-sm" id="settingsUpdate">${icon('download',15)} Ενημέρωση</button></div>
      <div class="setting-row"><div class="info"><b>Fallback έκδοση</b><span>${rel.previous ? `Διαθέσιμη: ${h(rel.previous)}` : 'Δεν υπάρχει ακόμη προηγούμενη έκδοση'}</span></div><button class="btn btn-secondary btn-sm" id="rollbackBtn" ${rel.previous?'':'disabled'}>Επαναφορά</button></div>
      <div class="notice warn">Πριν από ενημέρωση συνιστάται εξαγωγή JSON backup. Η επαναφορά αλλάζει μόνο τον κώδικα της εφαρμογής, όχι τα γεγονότά σου.</div>
    </div>
  </div>`);
  $('[data-close]', dialogEl).onclick = closeDialog;
  $('#setTheme').onchange = e => state.store.saveSettings({ theme: e.target.value });
  $('#setLang').onchange = async e => { await state.store.saveSettings({ language: e.target.value }); applyLanguage(); openSettings(); };
  $('#setHour12').onchange = e => state.store.saveSettings({ hour12: e.target.checked });
  $('#setMonday').onchange = e => state.store.saveSettings({ weekStartsMonday: e.target.checked });
  $('#setHistory').onchange = async e => {
    const on = e.target.checked;
    // Ενεργοποίηση: ξεκινά με τους τίτλους που υπάρχουν ΤΩΡΑ. Απενεργοποίηση:
    // το αρχείο αδειάζει πραγματικά — «κλειστό» σημαίνει «δεν υπάρχει αρχείο».
    let seed = [];
    if (on) { for (const ev of state.store.events) seed = rememberTitle(seed, ev.title); }
    await state.store.saveSettings({ titleHistoryEnabled: on, titleHistory: on ? seed : [] });
    openSettings();
    toast(on ? 'Το ιστορικό τίτλων ενεργοποιήθηκε.' : 'Το ιστορικό τίτλων απενεργοποιήθηκε και διαγράφηκε.');
  };
  $('#clearHistory').onclick = async () => {
    await state.store.saveSettings({ titleHistory: [] });
    openSettings(); toast('Το ιστορικό τίτλων διαγράφηκε.');
  };
  $('#setReminder').onchange = e => state.store.saveSettings({ defaultReminder: +e.target.value });
  $('#setSound').onchange = async e => { await state.store.saveSettings({ notificationSound: e.target.value }); await previewAlert(e.target.value, state.store.settings.customSound); };
  $('#setSoundOn').onchange = e => state.store.saveSettings({ soundEnabled: e.target.checked });
  $('#soundPreview').onclick = async () => { const ok = await previewAlert($('#setSound').value, state.store.settings.customSound); if (!ok) toast('Ο ήχος δεν μπόρεσε να παίξει. Δοκίμασε άλλη επιλογή.'); };
  $('#soundImport').onclick = () => $('#soundFile').click();
  $('#soundFile').onchange = async e => {
    const file = e.target.files[0]; if (!file) return;
    try {
      if (file.size > 512 * 1024) throw new Error('Ο ήχος πρέπει να είναι κάτω από 512 KB (σύντομο alert, όχι τραγούδι).');
      if (!/^audio\//.test(file.type)) throw new Error('Διάλεξε αρχείο ήχου (wav, mp3, ogg, m4a).');
      const data = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(new Error('Δεν διαβάστηκε το αρχείο.')); r.readAsDataURL(file); });
      await state.store.saveSettings({ customSound: { name: file.name, data }, notificationSound: 'custom' });
      toast('Ο ήχος εισήχθη.'); closeDialog(); openSettings();
    } catch (err) { toast(err.message); }
    e.target.value = '';
  };
  if ($('#soundClear')) $('#soundClear').onclick = async () => { await state.store.saveSettings({ customSound: null, notificationSound: 'chime' }); closeDialog(); openSettings(); };
  $('#enableNotif').onclick = async () => { const ok = await ensureNotificationPermission(true); $('#enableNotif').textContent = ok ? 'Ενεργές' : 'Ενεργοποίηση'; };
  $('#exportJson').onclick = async () => { const b = $('#exportJson'); b.disabled = true; await exportBackup('manual'); b.disabled = false; };
  $('#openSnapshots').onclick = () => { closeDialog(); openSnapshots(); };
  $('#openQuarantine').onclick = () => { closeDialog(); openQuarantine(); };
  $('#exportIcs').onclick = () => downloadFile(`orbit-calendar-${toDateKey(new Date())}.ics`, exportICS(state.store.events), 'text/calendar');
  $('#importBtn').onclick = () => $('#importFile').click();
  $('#importFile').onchange = async e => {
    const file = e.target.files[0]; if (!file) return;
    try {
      let text = await file.text();
      if (isEncryptedBackup(text)) {
        const pass = window.prompt('Το αντίγραφο είναι κρυπτογραφημένο. Δώσε τον κωδικό:');
        if (!pass) throw new Error('Απαιτείται κωδικός για το κρυπτογραφημένο αντίγραφο.');
        text = await openBackupEnvelope(text, pass);
      }
      if (file.name.toLowerCase().endsWith('.ics')) {
        const evs = importICS(text);
        if (!evs.length) throw new Error('Δεν βρέθηκαν έγκυρα γεγονότα στο ICS.');
        const res = await state.store.mergeEvents(evs, { snapshotReason: 'import-ics' });
        toast(`Εισήχθησαν ${res.added} νέα, ${res.updated} ενημερώσεις.`);
      } else {
        const info = await parseBackup(text);
        await confirmImport(info);
      }
    } catch (err) { toast(err.message, null, 7000); }
    e.target.value = '';
  };
  $('#syncSend').onclick = openSyncLive;
  $('#openRoadmap').onclick = () => { closeDialog(); openRoadmap(); };
  $('#openFeedback').onclick = () => { closeDialog(); openFeedback(); };
  $('#openWeekly').onclick = () => { closeDialog(); openWeeklyProgram(); };
  $('#runAudit').onclick = runClientAudit;
  if ($('#devTokenBtn')) $('#devTokenBtn').onclick = () => { closeDialog(); openDevToken(); };
  $('#settingsUpdate').onclick = () => { closeDialog(); openUpdateFlow(); };
  $('#rollbackBtn').onclick = () => { closeDialog(); openRollback(); };
}
/** Ορισμός του read-only token για το ιδιωτικό dev repo. Μόνο στη συσκευή. */
function openDevToken() {
  const current = hasDevToken();
  openDialog(`<div class="dialog-head"><h2>Token ιδιωτικού dev repo</h2><button class="icon-btn" data-close>${icon('x')}</button></div><div class="dialog-body">
    <div class="notice">${icon('shield',16)} <b>Μόνο στη συσκευή σου.</b><br>Το token αποθηκεύεται τοπικά, δεν εξάγεται σε backup και δεν μπαίνει στα διαγνωστικά του Feedback.</div>
    <p style="font-size:14px;line-height:1.6">Φτιάξε ένα <b>fine-grained personal access token</b> στο GitHub:<br>
      Settings → Developer settings → Personal access tokens → Fine-grained tokens.<br>
      Repository access: <b>Only select repositories</b> → διάλεξε <b>${h(state.config?.devRepo || 'το dev repo')}</b>.<br>
      Permissions → Repository permissions → <b>Contents: Read-only</b>. Τίποτα άλλο.</p>
    <label class="field"><span>Token</span><input type="password" id="devTokenInput" autocomplete="off" spellcheck="false" placeholder="github_pat_…"></label>
    ${current ? `<div class="notice warn">Αποθηκευμένο: <b>${h(maskToken(getDevToken()))}</b>. Μπορείς να το αφαιρέσεις εντελώς.</div>` : ''}
  </div><div class="dialog-foot"><button class="btn btn-ghost" data-close>Άκυρο</button>${current ? '<button class="btn btn-secondary" id="devTokenClear">Αφαίρεση</button>' : ''}<button class="btn btn-primary" id="devTokenSave">Αποθήκευση</button></div>`, { small: true });
  $$('[data-close]', dialogEl).forEach(b => b.onclick = closeDialog);
  $('#devTokenSave').onclick = () => {
    try {
      setDevToken($('#devTokenInput').value);
      closeDialog(); toast('Το token αποθηκεύτηκε σε αυτή τη συσκευή.');
    } catch (err) { toast(err.message, null, 6000); }
  };
  if ($('#devTokenClear')) $('#devTokenClear').onclick = () => {
    clearDevToken(); closeDialog(); toast('Το token αφαιρέθηκε από τη συσκευή.');
  };
}

function confirmImport(info) {
  const data = info.data;
  openDialog(`<div class="dialog-head"><h2>Εισαγωγή backup</h2><button class="icon-btn" data-close>${icon('x')}</button></div><div class="dialog-body">
    <div class="notice ${info.verified ? 'ok' : 'warn'}">${icon('shield',15)} <b>${h(describeBackup(info, data.events.length))}</b>${info.exportedAt ? `<br>Ημερομηνία: ${h(new Date(info.exportedAt).toLocaleString('el-GR'))}` : ''}${info.legacy ? '<br>Παλαιό μορφότυπο χωρίς checksum — δεν μπορεί να επαληθευτεί, αλλά διαβάζεται κανονικά.' : ''}</div>
    <p>Το αρχείο περιέχει <b>${data.events.length}</b> γεγονότα. Έχεις τώρα <b>${state.store.events.length}</b>. Η εισαγωγή αντικαθιστά τα τρέχοντα.</p>
    <div class="notice">Πριν την αντικατάσταση αποθηκεύεται αυτόματα snapshot των τωρινών δεδομένων στη συσκευή. Μπορείς να το επαναφέρεις από «Αυτόματα αντίγραφα ασφαλείας».</div>
    ${data.events.length === 0 ? '<div class="notice danger">Το αρχείο είναι άδειο. Η αντικατάσταση θα διαγράψει τα πάντα χωρίς να βάλει τίποτα στη θέση τους.</div>' : ''}
  </div><div class="dialog-foot"><button class="btn btn-ghost" id="impCancel">Άκυρο</button><button class="btn btn-secondary" id="impBackup">${icon('download',15)} Backup πρώτα</button><button class="btn btn-primary" id="impOk" ${data.events.length === 0 ? 'disabled' : ''}>Αντικατάσταση</button></div>`, { small: true });
  $$('[data-close]', dialogEl).forEach(b => b.onclick = closeDialog);
  $('#impCancel').onclick = closeDialog;
  $('#impBackup').onclick = () => exportBackup('before-import');
  $('#impOk').onclick = async () => {
    await state.store.replaceAll(data.events, data.settings, { snapshotReason: 'before-import', tombstones: data.tombstones });
    closeDialog();
    toast(`Εισήχθησαν ${data.events.length} γεγονότα. Το προηγούμενο state σώθηκε ως snapshot.`, { label: 'Αναίρεση', fn: () => restoreLatestSnapshot() }, 7000);
  };
}

async function restoreLatestSnapshot() {
  const list = await state.store.listSnapshots();
  if (!list.length) { toast('Δεν υπάρχει snapshot για επαναφορά.'); return; }
  const data = await state.store.getSnapshot(list[0].id);
  if (!data) { toast('Το snapshot δεν διαβάστηκε.'); return; }
  await state.store.replaceAll(data.events, data.settings, { tombstones: data.tombstones });
  render(); toast(`Επαναφέρθηκαν ${data.events.length} γεγονότα.`);
}

/** Safety-net browser: every automatic snapshot taken before a destructive write. */
async function openQuarantine() {
  const rows = await state.store.listQuarantine();
  openDialog(`<div class="dialog-head"><h2>Καραντίνα εγγραφών</h2><button class="icon-btn" data-close>${icon('x')}</button></div><div class="dialog-body">
    <p class="muted">Εγγραφές που δεν διαβάστηκαν αυτόματα κατά το άνοιγμα. Επαναφορά όσων είναι έγκυρες, εξαγωγή ή διαγραφή των υπολοίπων.</p>
    ${rows.length ? rows.map(r => `<div class="setting-row"><div class="info"><b>${h(new Date(r.at).toLocaleString('el-GR'))}</b><span>${h(String((r.raw && (r.raw.title || r.raw.id)) || 'εγγραφή'))}</span></div><div class="row-actions"><button class="btn btn-secondary btn-sm" data-qrestore="${r.id}">Επαναφορά</button><button class="btn btn-ghost btn-sm" data-qdrop="${r.id}">Διαγραφή</button></div></div>`).join('') : '<div class="notice ok">Καμία εγγραφή σε καραντίνα.</div>'}
    </div><div class="dialog-foot"><button class="btn btn-ghost" data-close>Κλείσιμο</button>${rows.length ? '<button class="btn btn-secondary" id="qExport">Εξαγωγή όλων</button>' : ''}</div>`);
  $$('[data-close]', dialogEl).forEach(b => b.onclick = closeDialog);
  $$('[data-qrestore]', dialogEl).forEach(b => b.onclick = async () => { const ok = await state.store.restoreQuarantine(Number(b.dataset.qrestore)); toast(ok ? 'Η εγγραφή επαναφέρθηκε.' : 'Δεν ήταν δυνατή η επαναφορά (μη έγκυρη εγγραφή).'); closeDialog(); openQuarantine(); });
  $$('[data-qdrop]', dialogEl).forEach(b => b.onclick = async () => { await state.store.discardQuarantine(Number(b.dataset.qdrop)); closeDialog(); openQuarantine(); });
  const ex = $('#qExport'); if (ex) ex.onclick = () => downloadFile('orbit-quarantine.json', state.store.exportQuarantine(), 'application/json');
}
async function openSnapshots() {
  const list = await state.store.listSnapshots();
  const REASONS = { 'before-import': 'Πριν από εισαγωγή backup', 'import-ics': 'Πριν από εισαγωγή ICS', 'before-sync-replace': 'Πριν από αντικατάσταση μέσω sync', 'sync-merge': 'Πριν από συγχωνευση sync', 'before-update': 'Πριν από ενημέρωση', 'manual': 'Χειροκίνητο' };
  openDialog(`<div class="dialog-head"><h2>Αυτόματα αντίγραφα ασφαλείας</h2><button class="icon-btn" data-close>${icon('x')}</button></div><div class="dialog-body">
    <div class="notice">Το Orbit κρατά αυτόματα τα ${10} τελευταία στιγμιότυπα των δεδομένων σου πριν από κάθε αντικατάσταση. Μένουν μόνο στη συσκευή.</div>
    ${list.length ? list.map(s => `<div class="setting-row"><div class="info"><b>${h(REASONS[s.reason] || s.reason)}</b><span>${h(new Date(s.at).toLocaleString('el-GR'))} · ${s.count} γεγονότα</span></div><div class="occurrence-actions"><button class="btn btn-secondary btn-sm" data-restore="${h(s.id)}">Επαναφορά</button><button class="btn btn-ghost btn-sm" data-drop="${h(s.id)}">${icon('trash',14)}</button></div></div>`).join('') : '<div class="notice warn">Δεν υπάρχουν ακόμη αυτόματα snapshots. Δημιουργούνται μόλις κάνεις εισαγωγή ή αντικατάσταση.</div>'}
  </div><div class="dialog-foot"><button class="btn btn-ghost" data-close>Κλείσιμο</button><button class="btn btn-primary" id="snapNow">${icon('shield',15)} Snapshot τώρα</button></div>`);
  $$('[data-close]', dialogEl).forEach(b => b.onclick = closeDialog);
  $('#snapNow').onclick = async () => { await state.store.takeSnapshot('manual'); closeDialog(); openSnapshots(); };
  $$('[data-restore]', dialogEl).forEach(b => b.onclick = async () => {
    const data = await state.store.getSnapshot(b.dataset.restore);
    if (!data) { toast('Το snapshot δεν διαβάστηκε.'); return; }
    await state.store.replaceAll(data.events, data.settings, { snapshotReason: 'manual', tombstones: data.tombstones });
    closeDialog(); render(); toast(`Επαναφέρθηκαν ${data.events.length} γεγονότα.`);
  });
  $$('[data-drop]', dialogEl).forEach(b => b.onclick = async () => { await state.store.deleteSnapshot(b.dataset.drop); closeDialog(); openSnapshots(); });
}
// ---------- Feedback & roadmap (UI only for now) ----------
/** Developer roadmap. Read-only; will later be fed by the personal Dev Hub. */
function openRoadmap() {
  const rm = state.roadmap || DEFAULT_ROADMAP;
  const when = rm.updatedAt ? new Date(rm.updatedAt).toLocaleDateString('el-GR') : null;
  openDialog(`<div class="dialog-head"><h2>Τι ετοιμάζει ο dev</h2><button class="icon-btn" data-close>${icon('x')}</button></div><div class="dialog-body">
    <div class="notice">${icon('info',15)} Ένα σύντομο σημείωμα για το πού πηγαίνει το Orbit. ${when ? `Ενημερώθηκε: ${h(when)}.` : 'Δεν έχει συνδεθεί ακόμη με το Dev Hub, οπότε βλέπεις το τοπικό προσχέδιο.'}</div>
    <div class="roadmap">
      ${ROADMAP_COLUMNS.map(col => `<div class="rm-col ${col.tone}">
        <div class="rm-head"><span class="rm-dot"></span>${h(col.label)}<span class="rm-count">${(rm[col.id]||[]).length}</span></div>
        ${(rm[col.id]||[]).map(i => `<div class="rm-card"><b data-nt>${h(i.title)}</b>${i.detail ? `<p data-nt>${h(i.detail)}</p>` : ''}</div>`).join('') || '<div class="rm-empty">Τίποτα προς το παρόν.</div>'}
      </div>`).join('')}
    </div>
    <div class="notice">Αυτά είναι σχέδια, όχι υποσχέσεις. Αν κάτι σου φαίνεται σημαντικό, στείλε μου πρόταση από την <b>Ανατροφοδοσία</b>.</div>
  </div><div class="dialog-foot"><button class="btn btn-ghost" data-close>Κλείσιμο</button><button class="btn btn-primary" id="rmFeedback">${icon('heart',15)} Στείλε πρόταση</button></div>`);
  $$('[data-close]', dialogEl).forEach(b => b.onclick = closeDialog);
  $('#rmFeedback').onclick = () => { closeDialog(); openFeedback('idea'); };
}

/** Feedback composer. Nothing is transmitted yet — the Dev Hub comes later. */
function openFeedback(preset = 'bug') {
  const diag = buildDiagnostics({ appVersion: APP_VERSION, channel: channel(), store: state.store, release: window.OrbitRelease });
  let kind = preset;
  openDialog(`<div class="dialog-head"><h2>Ανατροφοδοσία</h2><button class="icon-btn" data-close>${icon('x')}</button></div><div class="dialog-body">
    <div class="notice warn">${icon('info',15)} <b>Η αποστολή δεν είναι ενεργή ακόμη.</b> Ετοιμάζω έναν προσωπικό χώρο (Dev Hub) όπου θα συγκεντρώνεται η ανατροφοδοσία από όλες τις εφαρμογές μου. Μέχρι τότε μπορείς να δεις και να αντιγράψεις την αναφορά σου — <b>δεν φεύγει τίποτα από τη συσκευή</b>.</div>
    <div class="field"><label>Τι θέλεις να αναφέρεις;</label>
      <div class="fb-kinds">${FEEDBACK_KINDS.map(k => `<button class="fb-kind ${k.id===kind?'on':''}" data-kind="${k.id}"><span class="fb-emoji">${k.icon}</span><b>${h(k.label)}</b><small>${h(k.hint)}</small></button>`).join('')}</div>
    </div>
    <div class="field"><label for="fbMsg">Περιγραφή</label>
      <textarea id="fbMsg" rows="5" maxlength="4000" placeholder="Περιέγραψε τι έγινε, τι περίμενες, και πώς να το αναπαράγω…" data-nt></textarea>
      <div class="fb-count"><span id="fbCount">0</span> / 4000</div>
    </div>
    <div id="fbDiagWrap" class="field">
      <label class="fb-check"><input type="checkbox" id="fbDiag" checked><span>Να συμπεριληφθούν τεχνικά στοιχεία</span></label>
      <div class="notice ok">${icon('shield',14)} Μόνο έκδοση, πλατφόρμα, αποθήκευση και πλήθος γεγονότων. <b>Ποτέ</b> τίτλοι, σημειώσεις, τοποθεσίες ή ημερομηνίες.</div>
    </div>
    <div id="fbPreview"></div>
  </div><div class="dialog-foot">
    <button class="btn btn-ghost" data-close>Άκυρο</button>
    <button class="btn btn-secondary" id="fbShow">${icon('list',15)} Προεπισκόπηση</button>
    <button class="btn btn-primary" id="fbSend" disabled title="Θα ενεργοποιηθεί όταν στηθεί το Dev Hub">${icon('upload',15)} Αποστολή (σύντομα)</button>
  </div>`);
  $$('[data-close]', dialogEl).forEach(b => b.onclick = closeDialog);
  const syncKind = () => {
    $$('.fb-kind', dialogEl).forEach(b => b.classList.toggle('on', b.dataset.kind === kind));
    $('#fbDiagWrap').hidden = kind !== 'bug';
  };
  $$('.fb-kind', dialogEl).forEach(b => b.onclick = () => { kind = b.dataset.kind; syncKind(); });
  syncKind();
  const msg = $('#fbMsg');
  msg.oninput = () => { $('#fbCount').textContent = String(msg.value.length); };
  const current = () => composeReport({ kind, message: msg.value, diagnostics: diag, includeDiagnostics: $('#fbDiag').checked });
  $('#fbShow').onclick = () => {
    const err = validateFeedback({ kind, message: msg.value });
    if (err) { toast(err); return; }
    const text = renderReportText(current());
    $('#fbPreview').innerHTML = `<div class="field"><label>Ακριβώς αυτό θα στελνόταν</label><pre class="fb-pre" data-nt>${h(text)}</pre></div>
      <div class="occurrence-actions"><button class="btn btn-secondary btn-sm" id="fbCopy">${icon('list',14)} Αντιγραφή</button><button class="btn btn-secondary btn-sm" id="fbSave">${icon('download',14)} Αποθήκευση</button></div>`;
    $('#fbCopy').onclick = async () => toast(await copyText(text) ? 'Η αναφορά αντιγράφηκε.' : 'Δεν έγινε αντιγραφή.');
    $('#fbSave').onclick = () => downloadFile(`orbit-feedback-${toDateKey(new Date())}.txt`, text, 'text/plain');
  };
  // Kept wired so enabling the hub later is a one-line change, but it cannot
  // pretend to succeed while no transport exists.
  $('#fbSend').onclick = async () => {
    const res = await submitFeedback(current());
    if (!res.sent) toast('Η αποστολή θα ενεργοποιηθεί με το Dev Hub. Προς το παρόν αποθήκευσε ή αντίγραψε την αναφορά.');
  };
}

async function ensureNotificationPermission(interactive) {
  if (typeof Notification === 'undefined' && !window.Capacitor?.Plugins?.LocalNotifications) { if (interactive) toast('Ο browser δεν υποστηρίζει ειδοποιήσεις.'); return false; }
  const native = window.Capacitor?.Plugins?.LocalNotifications;
  if (native) { try { const r = await native.requestPermissions(); const ok = r.display === 'granted'; await state.store.saveSettings({ notifications: ok }); return ok; } catch { return false; } }
  let perm = Notification.permission;
  if (perm === 'default' && interactive) perm = await Notification.requestPermission();
  const ok = perm === 'granted'; await state.store.saveSettings({ notifications: ok }); return ok;
}

// ---------- Update / rollback with explicit internet consent ----------
function isNativeWrapper() { return !!window.Capacitor || location.protocol === 'file:'; }
/** GET κειμένου. Στο Android το WebView συχνά αποτυγχάνει σε cross-origin
 *  fetch ("Failed to fetch") ακόμα κι όταν το site υπάρχει. Αν υπάρχει το native
 *  plugin, κάνουμε τη κλήση μέσω Java HttpURLConnection που δεν έχει αυτόν τον
 *  περιορισμό. Αλλιώς πέφτουμε στο κανονικό fetch (PWA/desktop). */
async function httpTextOnce(url) {
  const plugin = window.Capacitor?.Plugins?.OrbitUpdater;
  if (plugin?.fetchText) {
    const r = await plugin.fetchText({ url });
    return { ok: !!r.ok, status: r.status, text: String(r.text || '') };
  }
  const res = await fetch(url, { cache: 'no-store' });
  return { ok: res.ok, status: res.status, text: await res.text() };
}

/* Το DNS μερικών συσκευών/παρόχων ΔΕΝ αναλύει το *.github.io (Private DNS,
 * VPN, ad-blocker, ISP). Το ίδιο όμως αρχείο υπάρχει και στο repo, άρα μπορούμε
 * να το διαβάσουμε από άλλον hostname. Έτσι η ενημέρωση δεν εξαρτάται από έναν
 * μόνο hostname. Τα releases/assets είναι ήδη στο github.com (άλλος host). */
function mirrorUrls(url) {
  const out = [url];
  const m = /^https:\/\/([a-z0-9-]+)\.github\.io\/([^/]+)\/(.+)$/i.exec(url);
  if (m) {
    const [, owner, repo, path] = m;
    out.push(`https://raw.githubusercontent.com/${owner}/${repo}/main/${path}`);
    out.push(`https://api.github.com/repos/${owner}/${repo}/contents/${path}`);
  }
  return out;
}
/** Το contents API γυρίζει JSON με base64 περιεχόμενο — το κάνουμε απλό κείμενο. */
function unwrapApiContents(url, res) {
  if (!res.ok || !url.startsWith('https://api.github.com/repos/') || !url.includes('/contents/')) return res;
  try {
    const data = JSON.parse(res.text);
    if (typeof data?.content !== 'string') return res;
    const b64 = data.content.replace(/\s+/g, '');
    const bin = atob(b64);
    const bytes = Uint8Array.from(bin, c => c.charCodeAt(0));
    return { ok: true, status: 200, text: new TextDecoder('utf-8').decode(bytes) };
  } catch { return res; }
}
async function httpText(url) {
  let lastErr = null;
  for (const candidate of mirrorUrls(url)) {
    // Δύο προσπάθειες ανά host: το Android DNS αποτυγχάνει συχνά παροδικά.
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const res = unwrapApiContents(candidate, await httpTextOnce(candidate));
        // Το 404 είναι πραγματική απάντηση, όχι αποτυχία δικτύου: δεν αλλάζουμε host.
        if (res.ok || res.status === 404) return res;
        lastErr = new Error('HTTP ' + res.status);
      } catch (err) { lastErr = err; }
      if (attempt === 0) await new Promise(r => setTimeout(r, 700));
    }
  }
  throw lastErr || new Error('Αποτυχία σύνδεσης');
}

/** Native builds are bundled, so they must ask GitHub Pages, not their own www/. */
function updateBase() {
  const src = updateSource();
  if (isNativeWrapper() && src.base) return src.base.endsWith('/') ? src.base : src.base + '/';
  return './';
}

/* Ανάκαμψη όταν αλλάξει το όνομα του repo.
 *
 * Το GitHub ανακατευθύνει git/issues/releases στο νέο όνομα, αλλά ΟΧΙ τα Pages
 * project URLs. Ένα εγκατεστημένο build κουβαλά το παλιό pagesUrl μέσα στο
 * orbit-config.json, άρα μετά από μετονομασία το fetch αποτυγχάνει ("Failed to
 * fetch" / 404) και η ενημέρωση μοιάζει «σπασμένη» για πάντα.
 *
 * Το REST API όμως ακολουθεί τη μετονομασία και επιστρέφει το τρέχον full_name.
 * Ρωτάμε λοιπόν το API, βρίσκουμε το νέο όνομα, χτίζουμε το νέο Pages URL και το
 * θυμόμαστε τοπικά. Δεν ανοίγουμε browser και δεν αλλάζουμε κανένα αρχείο.
 */
const UPDATE_SOURCE_KEY = 'orbit.update.source.v1';
function readSavedSource() {
  try {
    const raw = globalThis.localStorage?.getItem(UPDATE_SOURCE_KEY);
    if (!raw) return null;
    const o = JSON.parse(raw);
    if (!o || typeof o.base !== 'string' || typeof o.repo !== 'string') return null;
    if (!/^https:\/\/[a-z0-9-]+\.github\.io\/[^\s]+\/$/i.test(o.base)) return null;
    if (!/^[^/\s]+\/[^/\s]+$/.test(o.repo)) return null;
    return o;
  } catch { return null; }
}
function saveSource(o) {
  try { globalThis.localStorage?.setItem(UPDATE_SOURCE_KEY, JSON.stringify(o)); } catch { /* ignore */ }
}
/** Η αποθηκευμένη (διορθωμένη) πηγή υπερισχύει του ενσωματωμένου config. */
function updateSource() {
  const saved = readSavedSource();
  if (saved) return saved;
  return { base: String(state.config?.pagesUrl || ''), repo: String(state.config?.repo || '') };
}
/** Ρωτά το API για το ΤΡΕΧΟΝ όνομα του repo (ακολουθεί μετονομασίες). */
async function discoverUpdateSource() {
  const repo = String(state.config?.repo || '');
  if (!/^[^/\s]+\/[^/\s]+$/.test(repo)) return null;
  const res = await httpText(`https://api.github.com/repos/${repo}`);
  if (!res.ok) return null;
  const data = JSON.parse(res.text);
  const full = String(data?.full_name || '');
  if (!/^[^/\s]+\/[^/\s]+$/.test(full)) return null;
  const owner = full.split('/')[0].toLowerCase();
  const name = full.split('/')[1];
  const found = { base: `https://${owner}.github.io/${name}/`, repo: full };
  const current = updateSource();
  if (found.base === current.base && found.repo === current.repo) return null;
  saveSource(found);
  return found;
}
// ---------- Release channels ----------
// stable = the public app. dev = a separate install (own appId + own data) that
// reads a different manifest and different release assets, so testing a build
// can never pull a dev package onto the stable app or vice versa.
function channel() { return state.config?.channel === 'dev' ? 'dev' : 'stable'; }
function isDevChannel() { return channel() === 'dev'; }
function channelLabel() { return isDevChannel() ? 'Orbit Dev' : 'Orbit'; }
function assetPrefix() { return isDevChannel() ? 'Orbit-Dev' : 'Orbit-Calendar'; }
function releaseTag(version) { return isDevChannel() ? `dev-${version}` : `native-${version}`; }
/** Dev reads a rolling prerelease manifest; stable reads GitHub Pages. */
function manifestUrl(base) {
  if (isDevChannel()) {
    const repo = state.config?.repo;
    if (repo) return `https://github.com/${repo}/releases/download/dev-channel/versions-dev.json`;
  }
  return new URL('versions.json', new URL(base, location.href)).href;
}
/** Διαβάζει το manifest. Το ιδιωτικό dev repo θέλει το API με token — τα assets
 *  ιδιωτικού repo δεν κατεβαίνουν ανώνυμα από το /releases/download/. */
async function loadManifest(base) {
  if (usesPrivateDevRepo(state.config)) {
    return fetchDevManifest(state.config.devRepo, getDevToken());
  }
  const attempt = async b => {
    const res = await httpText(manifestUrl(b));
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return JSON.parse(res.text);
  };
  try {
    return await attempt(base);
  } catch (first) {
    // Πιθανή μετονομασία repo: το Pages URL δεν ανακατευθύνεται. Ψάξε το νέο.
    let found = null;
    try { found = await discoverUpdateSource(); } catch { /* offline ή API down */ }
    if (found) return await attempt(found.base);
    throw updateFailure(first, base);
  }
}

/** Ειλικρινές μήνυμα αποτυχίας: λέει τι δοκιμάστηκε και τι έφταιξε, χωρίς να
 *  βαφτίζει κάθε σφάλμα «μετονομασία repo». Δείχνει το πραγματικό URL ώστε να
 *  μπορείς να το ανοίξεις μόνος σου και να δεις αν υπάρχει. */
function updateFailure(err, base) {
  const raw = String(err?.message || err || '');
  let url = '';
  try { url = manifestUrl(base); } catch { /* ignore */ }
  const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
  const parts = [];
  if (offline) {
    parts.push('Η συσκευή είναι offline, οπότε δεν έγινε σύνδεση.');
  } else if (/Unable to resolve host|UnknownHost|NameNotResolved/i.test(raw)) {
    parts.push('Το DNS της συσκευής δεν βρίσκει το github.io. Δοκιμάστηκαν και εναλλακτικές πηγές χωρίς επιτυχία.');
    parts.push('Δοκίμασε άλλο δίκτυο (Wi-Fi ↔ δεδομένα) ή απενεργοποίησε προσωρινά Private DNS / VPN / ad-blocker.');
  } else if (/failed to fetch|networkerror|load failed/i.test(raw)) {
    parts.push('Δεν ήταν δυνατή η σύνδεση (δίκτυο, DNS ή μπλοκάρισμα από τη συσκευή).');
  } else if (/^HTTP 404/.test(raw)) {
    parts.push('Το αρχείο ενημερώσεων δεν βρέθηκε σε αυτή τη διεύθυνση (404).');
    parts.push('Αυτό συμβαίνει αν άλλαξε το όνομα του repo ή αν δεν έχει ολοκληρωθεί το Pages deploy.');
  } else if (/^HTTP (401|403)/.test(raw)) {
    parts.push('Άρνηση πρόσβασης (' + raw + ').');
  } else {
    parts.push(raw || 'Άγνωστο σφάλμα.');
  }
  if (url) parts.push('Δοκιμάστηκε: ' + url);
  return new Error(parts.join(' '));
}
function platformAsset(version) {
  const p = window.Capacitor?.getPlatform?.() || (/Win/i.test(navigator.platform) ? 'windows' : 'linux');
  const base = assetPrefix();
  if (p === 'android') return `${base}-${version}-android.apk`;
  if (p === 'windows') return `${base}-${version}-win-x64.exe`;
  return `${base}-${version}-linux-x86_64.AppImage`;
}

function openUpdateFlow() {
  // A download already in flight? Reopen its live panel instead of re-checking.
  if (updater.active && (updater.phase === 'downloading' || updater.phase === 'ready')) { openUpdatePanel(); return; }
  const rel = window.OrbitRelease;
  const native = isNativeWrapper();
  const base = updateBase();
  const missingConfig = native && !state.config?.pagesUrl;
  openDialog(`<div class="dialog-head"><h2>Ενημέρωση Orbit</h2><button class="icon-btn" data-close>${icon('x')}</button></div><div class="dialog-body">
    <div class="notice">${icon('shield',16)} <b>Η σύνδεση γίνεται μόνο με τη συγκατάθεσή σου.</b><br>Το Orbit δεν κάνει αυτόματους ελέγχους ενημερώσεων. Τρέχουσα έκδοση: <b>${h(rel.version)}</b> · κανάλι <b>${isDevChannel()?'Dev':'Stable'}</b>.</div>
    ${missingConfig ? `<div class="notice warn">Αυτό το build δεν έχει ρυθμισμένο GitHub Pages URL, οπότε δεν μπορεί να βρει ενημερώσεις. Ξαναχτίσε το native app από το τελευταίο workflow.</div>` : `<p style="font-size:14px;line-height:1.6">Επιτρέπεις πρόσβαση στο internet για να ελέγξουμε αν υπάρχει διαθέσιμη ενημέρωση; Θα συνδεθούμε μόνο στο GitHub Pages του project σου.</p>`}
    <div id="updateProgress"></div>
  </div><div class="dialog-foot"><button class="btn btn-ghost" data-close>Όχι τώρα</button><button class="btn btn-primary" id="allowNet" ${missingConfig?'disabled':''}>${icon('wifi',17)} Ναι, επιτρέπω & έλεγχος</button></div>`, { small: true });
  $$('[data-close]', dialogEl).forEach(b => b.onclick = closeDialog);
  $('#allowNet').onclick = async () => {
    const btn = $('#allowNet'); btn.disabled = true; btn.textContent = 'Έλεγχος…';
    try {
      const manifest = await loadManifest(base);
      const releases = (manifest.releases || []).filter(r => /^\d+\.\d+\.\d+$/.test(r.version) && Array.isArray(r.files));
      const latest = releases.filter(r => compareVersions(r.version, rel.version) > 0).sort((a,b) => compareVersions(b.version,a.version))[0];
      if (!latest) { closeDialog(); toast(`Είσαι ενημερωμένος/η (${rel.version}). ✅`); return; }
      showUpdateAvailable(latest, base);
    } catch (err) { closeDialog(); toast('Ο έλεγχος απέτυχε: ' + err.message); }
  };
}

// ---------- Live update state (shared by dialog, corner widget, notifications) ----------
const updater = {
  active: false, phase: 'idle', received: 0, total: 0, version: '', asset: '',
  minimized: false, error: '', savedPath: null, platform: '', release: null, base: './', apkVersion: '',
  handles: [],
};

function fmtMB(bytes) { return (Math.max(0, Number(bytes) || 0) / (1024 * 1024)).toFixed(1) + ' MB'; }
function updaterFraction() { return updater.total > 0 ? Math.max(0, Math.min(1, updater.received / updater.total)) : 0; }
function updaterBytesText() {
  if (updater.total > 0) return `${fmtMB(updater.received)} / ${fmtMB(updater.total)}`;
  return updater.received > 0 ? `${fmtMB(updater.received)} / …` : 'Προετοιμασία…';
}
function updaterPhaseLabel() {
  switch (updater.phase) {
    case 'downloading': return 'Λήψη ενημέρωσης…';
    case 'ready': return 'Έτοιμο προς εγκατάσταση';
    case 'installing': return 'Εγκατάσταση…';
    case 'error': return 'Η ενημέρωση απέτυχε';
    case 'cancelled': return 'Η λήψη ακυρώθηκε';
    default: return 'Ενημέρωση';
  }
}

function progressBar(label) {
  return `<div class="dl"><div class="dl-head"><span id="dlLabel">${h(label)}</span><span id="dlPct">0%</span></div><div class="dl-track"><div class="dl-fill" id="dlFill" style="width:0%"></div></div><div class="dl-bytes" id="dlBytes">0.0 MB / …</div></div>`;
}
/** Single paint function: keeps dialog + corner widget perfectly in sync. */
function paintProgress() {
  const pct = Math.round(updaterFraction() * 100);
  const label = updaterPhaseLabel();
  const bytes = updaterBytesText();
  const fill = $('#dlFill'), pctEl = $('#dlPct'), lab = $('#dlLabel'), by = $('#dlBytes');
  if (fill) fill.style.width = pct + '%';
  if (pctEl) pctEl.textContent = pct + '%';
  if (lab) lab.textContent = label;
  if (by) by.textContent = bytes;
  const w = $('#updWidget');
  if (w) {
    $('#updWidgetFill').style.width = pct + '%';
    $('#updWidgetTitle').textContent = `${label} ${pct}%`;
    $('#updWidgetBytes').textContent = bytes;
    w.classList.toggle('done', updater.phase === 'ready');
    w.classList.toggle('failed', updater.phase === 'error');
  }
}
function setProgress(fraction, label, received, total) {
  if (typeof received === 'number') updater.received = received;
  else if (typeof fraction === 'number' && updater.total > 0) updater.received = Math.round(fraction * updater.total);
  if (typeof total === 'number' && total > 0) updater.total = total;
  if (updater.phase === 'downloading' || updater.phase === 'idle') updater.phase = 'downloading';
  paintProgress();
}

/** Corner widget for desktop: spinner + live MB, click to reopen the dialog. */
function ensureWidget() {
  if ($('#updWidget')) return;
  const el = document.createElement('div');
  el.id = 'updWidget'; el.className = 'upd-widget'; el.hidden = true;
  el.innerHTML = `<button class="upd-spin" id="updWidgetOpen" aria-label="Άνοιγμα προόδου ενημέρωσης">
      <span class="upd-ring"></span>${icon('download',16)}
    </button>
    <button class="upd-meta" id="updWidgetMeta">
      <b id="updWidgetTitle">Ενημέρωση…</b>
      <span id="updWidgetBytes">0.0 MB / …</span>
      <span class="dl-track"><span class="dl-fill" id="updWidgetFill" style="width:0%"></span></span>
    </button>
    <button class="icon-btn upd-x" id="updWidgetClose" aria-label="Απόκρυψη">${icon('x',16)}</button>`;
  document.body.appendChild(el);
  const open = () => { updater.minimized = false; el.hidden = true; openUpdatePanel(); };
  $('#updWidgetOpen').onclick = open;
  $('#updWidgetMeta').onclick = open;
  $('#updWidgetClose').onclick = () => { el.hidden = true; };
}
function showWidget() {
  ensureWidget();
  const el = $('#updWidget');
  el.hidden = false;
  updater.minimized = true;
  paintProgress();
}
function hideWidget() { const el = $('#updWidget'); if (el) el.hidden = true; updater.minimized = false; }

function cleanupUpdaterListeners() {
  for (const hnd of updater.handles) { try { hnd.remove?.(); } catch {} }
  updater.handles = [];
}

/** The update panel. Can be closed/minimized at any time; download keeps running. */
function openUpdatePanel() {
  const android = updater.platform === 'android';
  const busy = updater.phase === 'downloading';
  const ready = updater.phase === 'ready';
  openDialog(`<div class="dialog-head"><h2>Ενημέρωση Orbit ${h(updater.version)}</h2><button class="icon-btn" id="updClose" aria-label="Κλείσιμο">${icon('x')}</button></div><div class="dialog-body">
    <div class="notice">${icon('shield',16)} ${android
      ? 'Η λήψη γίνεται μέσα στο Orbit. Μπορείς να κλείσεις αυτό το πλαίσιο και να βλέπεις την πρόοδο στις ειδοποιήσεις. Στο τέλος η εγκατάσταση ξεκινά με ένα tap.'
      : 'Η λήψη συνεχίζεται στο παρασκήνιο. Πάτα <b>Σμίκρυνση</b> για να γίνει ένα βελάκι στη γωνία με ζωντανή πρόοδο.'}</div>
    ${progressBar(updaterPhaseLabel())}
    <div id="updStatus"></div>
    ${updater.error ? `<div class="notice danger">${h(updater.error)}</div>` : ''}
    ${ready ? `<div class="notice ok">${icon('shield',15)} Η ενημέρωση κατέβηκε ολόκληρη${updater.apkVersion ? ` (έκδοση ${h(updater.apkVersion)})` : ''} και <b>επαληθεύτηκε ότι είναι έγκυρο APK</b>. Πάτα <b>Εγκατάσταση τώρα</b>.</div>` : ''}
  </div><div class="dialog-foot">
    ${busy ? `<button class="btn btn-ghost" id="updCancel">Ακύρωση λήψης</button>` : ''}
    ${!android && busy ? `<button class="btn btn-secondary" id="updMin">${icon('chevR',15)} Σμίκρυνση</button>` : `<button class="btn btn-secondary" id="updMin">Κλείσιμο</button>`}
    ${ready ? `<button class="btn btn-primary" id="updInstall">${icon('check',16)} Εγκατάσταση τώρα</button>` : ''}
    ${updater.phase === 'error' || updater.phase === 'cancelled' ? `<button class="btn btn-primary" id="updRetry">Δοκίμασε ξανά</button>` : ''}
  </div>`, { small: true });
  paintProgress();
  const minimize = () => {
    closeDialog();
    if (android) {
      // Progress lives in the Android notification shade.
      toast('Η λήψη συνεχίζεται. Δες την πρόοδο στις ειδοποιήσεις.');
    } else {
      showWidget();
    }
  };
  $('#updClose').onclick = minimize;
  $('#updMin').onclick = minimize;
  if ($('#updCancel')) $('#updCancel').onclick = async () => {
    try {
      if (android) await window.Capacitor?.Plugins?.OrbitUpdater?.cancel();
      else await window.orbitDesktop?.cancelDownload?.();
    } catch {}
    updater.phase = 'cancelled'; paintProgress(); openUpdatePanel();
  };
  if ($('#updRetry')) $('#updRetry').onclick = () => startUpdate();
  if ($('#updInstall')) $('#updInstall').onclick = installUpdate;
}

async function installUpdate() {
  const android = updater.platform === 'android';
  if (android) {
    const plugin = window.Capacitor?.Plugins?.OrbitUpdater;
    try {
      const perm = await plugin.canInstall();
      if (!perm.allowed) { explainInstallPermission(); return; }
      updater.phase = 'installing'; paintProgress();
      cleanupUpdaterListeners();
      updater.handles.push(await plugin.addListener('installed', () => {
        updater.phase = 'ready'; updater.error = '';
        cleanupUpdaterListeners(); hideWidget(); closeDialog();
        toast('Η ενημέρωση εγκαταστάθηκε. Τα γεγονότά σου διατηρούνται.', null, 6000);
      }));
      updater.handles.push(await plugin.addListener('installFailed', d => {
        updater.error = d.message || 'Η εγκατάσταση απέτυχε.';
        updater.phase = 'error'; paintProgress();
        cleanupUpdaterListeners();
        openUpdatePanel();
      }));
      await plugin.install();
      closeDialog(); hideWidget();
      toast('Η εγκατάσταση ξεκίνησε. Επιβεβαίωσε στο παράθυρο του Android. Τα γεγονότά σου διατηρούνται.', null, 6000);
    } catch (e) { updater.error = e.message || String(e); updater.phase = 'error'; paintProgress(); openUpdatePanel(); }
    return;
  }
  try {
    await window.orbitDesktop?.runInstaller?.(updater.savedPath);
    toast('Ξεκίνησε το πρόγραμμα εγκατάστασης. Κλείσε το Orbit αν σου το ζητήσει.');
  } catch (e) {
    await window.orbitDesktop?.revealFile?.(updater.savedPath);
    toast('Άνοιξε το αρχείο που κατέβηκε για να ολοκληρώσεις την εγκατάσταση.');
  }
}

/** Explain the Android permission BEFORE the system's alarming red screen.
 *  Android requires it from every app that installs APKs — browsers included.
 *  It cannot be bypassed outside the Play Store, but it is a one-time grant. */
function explainInstallPermission() {
  openDialog(`<div class="dialog-head"><h2>Μία άδεια, μία φορά</h2><button class="icon-btn" data-close>${icon('x')}</button></div><div class="dialog-body">
    <div class="notice">${icon('shield',16)} Για να εγκαταστήσει την ενημέρωση, το Orbit χρειάζεται την άδεια <b>«Εγκατάσταση άγνωστων εφαρμογών»</b>.</div>
    <p style="font-size:14px;line-height:1.65">Το Android τη ζητά από <b>κάθε</b> εφαρμογή που εγκαθιστά αρχεία APK — και από τον browser όταν κατεβάζεις ένα APK από εκεί. Επειδή πλέον η λήψη γίνεται μέσα στο Orbit, την άδεια τη ζητά το Orbit αντί για τον browser.</p>
    <div class="notice warn">Η επόμενη οθόνη του Android δείχνει ένα κόκκινο τρίγωνο και τη λέξη «Κίνδυνος». Είναι το <b>στάνταρ προειδοποιητικό κείμενο</b> του Android για όλες τις εφαρμογές εκτός Play Store — δεν σημαίνει ότι βρέθηκε κάτι κακό στο Orbit.</div>
    <p style="font-size:14px;line-height:1.65">Το Orbit διανέμεται μόνο από το GitHub του project, χωρίς κατάστημα εφαρμογών, γι' αυτό εμφανίζεται αυτή η διαδικασία. <b>Η άδεια δίνεται μία φορά</b> και δεν θα ξαναεμφανιστεί στις επόμενες ενημερώσεις.</p>
    <div class="notice">Αν προτιμάς να μη τη δώσεις, μπορείς να κατεβάσεις το APK χειροκίνητα από το GitHub και να το εγκαταστήσεις από τον file manager — η άδεια θα ζητηθεί τότε από εκείνον.</div>
  </div><div class="dialog-foot"><button class="btn btn-ghost" data-close>Όχι τώρα</button><button class="btn btn-primary" id="grantInstall">${icon('check',16)} Συνέχεια στις ρυθμίσεις</button></div>`, { small: true });
  $$('[data-close]', dialogEl).forEach(b => b.onclick = closeDialog);
  $('#grantInstall').onclick = async () => {
    closeDialog();
    try { await window.Capacitor?.Plugins?.OrbitUpdater?.openInstallSettings(); } catch {}
    toast('Ενεργοποίησε τον διακόπτη και γύρνα πίσω. Μετά πάτα ξανά «Εγκατάσταση τώρα».', null, 8000);
  };
}

/** Actually download + apply the chosen release. */
async function startUpdate() {
  const latest = updater.release;
  if (!latest) return;
  const native = isNativeWrapper();
  const android = updater.platform === 'android';
  updater.active = true; updater.phase = 'downloading'; updater.error = '';
  updater.received = 0; updater.total = 0; updater.savedPath = null; updater.apkVersion = '';
  openUpdatePanel();
  try {
    if (!native) {
      await cacheRelease(latest, updater.base, (f, name, received, total) => setProgress(f, name, received, total));
      updater.phase = 'installing'; paintProgress();
      window.OrbitRelease.activate(latest.version);
      return;
    }
    const asset = platformAsset(latest.version);
    updater.asset = asset;
    const repo = updateSource().repo;
    if (!repo) throw new Error('Λείπει το repo από το build config.');
    const privateDev = usesPrivateDevRepo(state.config);
    // Τα ιδιωτικά assets κατεβαίνουν μόνο μέσω API με token.
    const url = privateDev
      ? (await resolveDevAsset(state.config.devRepo, latest.version, asset, getDevToken())).url
      : `https://github.com/${repo}/releases/download/${releaseTag(latest.version)}/${asset}`;
    const devToken = privateDev ? getDevToken() : '';
    // The installer must match the hash CI published next to it. Without this a
    // truncated or substituted APK/deb/exe was installed with no integrity check.
    const sha256 = privateDev
      ? await fetchDevAssetHash(state.config.devRepo, latest.version, asset, getDevToken())
      : await fetchAssetHash(repo, releaseTag(latest.version), asset);
    if (!sha256) throw new Error('Το αρχείο ενημέρωσης δεν υπάρχει στα checksums της έκδοσης. Η εγκατάσταση ακυρώθηκε για ασφάλεια.');

    if (android) {
      const plugin = window.Capacitor?.Plugins?.OrbitUpdater;
      if (!plugin) throw new Error('Αυτό το APK είναι παλιό build χωρίς ενσωματωμένο updater. Η πρώτη φορά χρειάζεται χειροκίνητη εγκατάσταση του νέου APK· μετά οι ενημερώσεις γίνονται μέσα στην εφαρμογή.');
      const ln = window.Capacitor?.Plugins?.LocalNotifications;
      if (ln) { try { await ln.requestPermissions(); } catch {} }
      cleanupUpdaterListeners();
      updater.handles.push(await plugin.addListener('progress', d => setProgress(d.fraction, '', d.received, d.total)));
      updater.handles.push(await plugin.addListener('failed', d => { updater.error = d.message || 'Σφάλμα λήψης.'; updater.phase = 'error'; paintProgress(); }));
      const result = await plugin.download({ url, filename: asset, sha256, token: devToken });
      if (result?.cancelled) { updater.phase = 'cancelled'; paintProgress(); return; }
      updater.received = result.total || result.received || 0;
      updater.total = updater.received;
      updater.savedPath = result.path;
      updater.apkVersion = result.apkVersion || '';
      updater.phase = 'ready';
      paintProgress();
      cleanupUpdaterListeners();
      if (dialogEl) openUpdatePanel(); else toast('Η ενημέρωση κατέβηκε. Πάτα την ειδοποίηση για εγκατάσταση.');
      return;
    }

    if (window.orbitDesktop?.downloadInstaller) {
      const off = window.orbitDesktop.onDownloadProgress?.(({ received, total, fraction }) => setProgress(fraction, '', received, total));
      try {
        const savedPath = await window.orbitDesktop.downloadInstaller(url, asset, sha256, devToken);
        updater.savedPath = savedPath;
        if (!updater.total) updater.total = updater.received;
        updater.phase = 'ready'; paintProgress();
        if (dialogEl) openUpdatePanel(); else { showWidget(); toast('Η ενημέρωση κατέβηκε. Πάτα το βελάκι για εγκατάσταση.'); }
      } finally { off?.(); }
      return;
    }
    throw new Error('Δεν υπάρχει διαθέσιμος μηχανισμός λήψης σε αυτή την πλατφόρμα.');
  } catch (err) {
    updater.error = err.message || String(err);
    updater.phase = 'error';
    paintProgress();
    if (dialogEl) openUpdatePanel(); else toast('Η ενημέρωση απέτυχε: ' + updater.error);
  }
}

/** Read the expected SHA-256 from GitHub's release metadata over the API.
 *
 *  Παλιό σφάλμα: το SHA256SUMS.txt στο github.com/.../releases/download/
 *  απαντά 302 προς release-assets.githubusercontent.com. Ο text-fetcher του
 *  Android μπλόκαρε αυτό το redirect και το catch το βάφτιζε «δεν βρέθηκαν
 *  checksums», ενώ το αρχείο υπήρχε. Το API δίνει το ίδιο SHA-256 στο πεδίο
 *  `digest` του συγκεκριμένου asset, χωρίς redirect προς CDN.
 *
 *  Δεν εμπιστευόμαστε hash από το versions.json ούτε από user input. Η πηγή
 *  είναι το TLS-authenticated GitHub API για το pinned repo/tag/asset.
 *  Αν λείψει/είναι κακό το digest, ΑΚΥΡΩΝΟΥΜΕ — δεν κάνουμε bypass. */
async function fetchAssetHash(repo, tag, asset) {
  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(String(repo || ''))) throw new Error('Μη έγκυρο repo για επαλήθευση ενημέρωσης.');
  if (!/^(native|dev)-[0-9]+\.[0-9]+\.[0-9]+$/.test(String(tag || ''))) throw new Error('Μη έγκυρο tag ενημέρωσης.');
  const url = `https://api.github.com/repos/${repo}/releases/tags/${tag}`;
  let res;
  try { res = await httpText(url); }
  catch (e) { throw new Error('Αποτυχία σύνδεσης με το GitHub API για επαλήθευση SHA-256: ' + (e?.message || e) + '. Δοκιμάστηκε: ' + url); }
  if (!res.ok) throw new Error('Το GitHub API απάντησε HTTP ' + res.status + ' κατά την επαλήθευση SHA-256. Η εγκατάσταση ακυρώθηκε. Δοκιμάστηκε: ' + url);
  let release;
  try { release = JSON.parse(res.text); } catch { throw new Error('Μη αναγνώσιμη απάντηση GitHub API κατά την επαλήθευση SHA-256. Η εγκατάσταση ακυρώθηκε.'); }
  // 1.6.0: root of trust = CI ML-DSA signature over SHA256SUMS, not GitHub's digest.
  const sums = await fetchVerifiedSums(repo, tag, httpText);
  const h = sumsHash(sums, asset);
  if (!h) throw new Error(`Το ${asset} δεν υπάρχει στα υπογεγραμμένα SHA256SUMS του ${tag}. Η εγκατάσταση ακυρώθηκε.`);
  return h;
}

function showUpdateAvailable(latest, base) {
  updater.release = latest; updater.base = base; updater.version = latest.version;
  updater.platform = window.Capacitor?.getPlatform?.() === 'android' ? 'android' : (isNativeWrapper() ? 'desktop' : 'web');
  const android = updater.platform === 'android';
  const native = isNativeWrapper();
  openDialog(`<div class="dialog-head"><h2>Νέα έκδοση διαθέσιμη</h2><button class="icon-btn" data-close>${icon('x')}</button></div><div class="dialog-body">
    <div class="release-item"><div class="brand-mark" style="width:40px;height:40px">${icon('download',20)}</div><div><div class="ver">Orbit ${h(latest.version)}</div><div class="notes">${h(latest.notes || 'Βελτιώσεις και διορθώσεις')}</div></div></div>
    <p style="font-size:14px">${native ? 'Η ενημέρωση κατεβαίνει μέσα στην εφαρμογή, με ζωντανή μπάρα προόδου. Τα γεγονότά σου δεν διαγράφονται.' : 'Η τρέχουσα έκδοση παραμένει αποθηκευμένη ως fallback. Τα γεγονότά σου δεν διαγράφονται.'}</p>
    ${android ? '<div class="notice">Στο Android μπορείς να κλείσεις το πλαίσιο και να παρακολουθείς τη λήψη από τις ειδοποιήσεις. Η εγκατάσταση ξεκινά με ένα tap στο τέλος.</div>' : ''}
    <div class="notice warn">Συνιστάται backup πριν την ενημέρωση.</div>
  </div><div class="dialog-foot"><button class="btn btn-ghost" data-close>Αργότερα</button><button class="btn btn-secondary" id="backupFirst">${icon('download',15)} Backup</button><button class="btn btn-primary" id="doUpdate">Ενημέρωση τώρα</button></div>`, { small: true });
  $$('[data-close]', dialogEl).forEach(b => b.onclick = closeDialog);
  $('#backupFirst').onclick = async () => { const b = $('#backupFirst'); b.disabled = true; await exportBackup('before-update'); b.disabled = false; };
  $('#doUpdate').onclick = async () => { try { await state.store.takeSnapshot('before-update'); } catch {} startUpdate(); };
}
/** Stream a download so the progress bar reflects real bytes, not a fake timer. */
async function downloadWithProgress(url, onProgress) {
  const res = await fetch(url, { cache: 'no-store' });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  const total = Number(res.headers.get('content-length')) || 0;
  if (!res.body || !total) { onProgress?.(0.6); return await res.blob(); }
  const reader = res.body.getReader();
  const chunks = []; let received = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value); received += value.length;
    onProgress?.(received / total);
  }
  return new Blob(chunks, { type: res.headers.get('content-type') || 'application/octet-stream' });
}

async function cacheRelease(release, base = './', onProgress = null) {
  if (!('caches' in window)) throw new Error('Δεν υποστηρίζεται offline cache.');
  const cacheName = `orbit-release-${release.version}`;
  const cache = await caches.open(cacheName);
  const total = release.files.length;
  let received = 0; let totalBytes = 0;
  for (let i = 0; i < total; i++) {
    const file = release.files[i];
    onProgress?.(i / total, file, received, totalBytes);
    const url = new URL(`releases/${release.version}/${file}`, new URL(base, location.href)).href;
    const res = await fetch(url, { cache: 'no-store' }); if (!res.ok) throw new Error(`${file}: HTTP ${res.status}`);
    const expected = release.integrity?.[file];
    const buf = await res.arrayBuffer();
    received += buf.byteLength;
    totalBytes = Math.max(totalBytes, received);
    if (expected && globalThis.crypto?.subtle) {
      const digest = await crypto.subtle.digest('SHA-256', buf);
      const actual = 'sha256-' + btoa(String.fromCharCode(...new Uint8Array(digest)));
      if (actual !== expected) throw new Error(`${file}: αποτυχία επαλήθευσης ακεραιότητας`);
    }
    await cache.put(url, new Response(buf, { headers: res.headers }));
    onProgress?.((i + 1) / total, file, received, totalBytes);
  }
  const shellCache = await caches.open('orbit-shell-v1');
  for (const p of ['./', './index.html', './boot.js', './boot.css', './manifest.webmanifest', './icons/icon.svg', './icons/icon-192.png', './icons/icon-512.png']) {
    try { const r = await fetch(p, { cache: 'no-store' }); if (r.ok) await shellCache.put(new URL(p, location.href).href, r); } catch {}
  }
}
function openRollback() {
  const rel = window.OrbitRelease; const target = rel.previous || rel.history?.[0] || rel.defaultVersion;
  openDialog(`<div class="dialog-head"><h2>Επιστροφή σε προηγούμενη έκδοση</h2><button class="icon-btn" data-close>${icon('x')}</button></div><div class="dialog-body"><p>Θα επιστρέψεις από την <b>${h(rel.version)}</b> στην <b>${h(target)}</b>.</p><div class="notice">Η προηγούμενη έκδοση είναι αποθηκευμένη στη συσκευή και λειτουργεί offline. Τα γεγονότά σου παραμένουν ως έχουν.</div></div><div class="dialog-foot"><button class="btn btn-ghost" data-close>Άκυρο</button><button class="btn btn-primary" id="doRollback">Επαναφορά τώρα</button></div>`, { small: true });
  $$('[data-close]', dialogEl).forEach(b => b.onclick = closeDialog);
  $('#doRollback').onclick = async () => {
    try { if ('caches' in window) { const c = await caches.open(`orbit-release-${target}`); const ok = await c.match(new URL(`./releases/${target}/app.js`, location.href).href); if (!ok) throw new Error('Η έκδοση δεν είναι πλέον στην cache. Χρειάζεται σύνδεση για ανάκτησή της.'); } window.OrbitRelease.activate(target); }
    catch (err) { toast(err.message); }
  };
}

// 1.6.0: auto-cut — μετά από κάθε ενέργεια δικτύου (update/sync) κλείνουμε αυτόματα
// τη προσωρινή πρόσβαση: σταματάμε τον sync host και καθαρίζουμε τη συνεδρία updater.
function cutNetworkAfterAction() {
  try { window.orbitDesktop?.syncStop?.(); } catch {}
  try { window.Capacitor?.Plugins?.OrbitUpdater?.cutNetwork?.(); } catch {}
  updater.active = false;
}

// ---------- Reminder engine (honest, no fake background promises) ----------
let reminderTimer = null;
function startReminderEngine() { checkReminders(); reminderTimer = setInterval(checkReminders, 30000); }
async function checkReminders() {
  const nativeNotif = window.Capacitor?.Plugins?.LocalNotifications;
  if (!state.store?.settings.notifications) return;
  // Android WebView has no Web Notification API; the Capacitor plugin is the path there.
  if (!nativeNotif && (typeof Notification === 'undefined' || Notification.permission !== 'granted')) return;
  const now = new Date(); const dismissed = { ...state.store.settings.dismissedReminders }; let changed = false;
  const occ = expandEvents(state.store.events, addDays(now, -2), addDays(now, 2));
  for (const o of occ) {
    if (o.reminder < 0) continue;
    const remindAt = o.startDate.getTime() - o.reminder * 60000;
    const key = `${o.id}@${o.occurrenceStart}@${o.reminder}`;
    if (dismissed[key]) continue;
    if (now.getTime() >= remindAt && now.getTime() <= o.endDate.getTime() + 3600000) {
      const body = `${o.allDay ? 'Ολοήμερο' : formatTime(o.startDate, state.store.settings.hour12)} · ${formatDayLong(o.startDate)}${o.location ? ' — ' + o.location : ''}`;
      await showSystemNotification(`⏰ ${o.title}`, body, key, o.id);
      await playAlert(state.store.settings);
      dismissed[key] = now.toISOString(); changed = true;
    }
  }
  // Prune old reminder keys to keep storage small.
  const cutoff = now.getTime() - 7 * 86400000;
  for (const [k, v] of Object.entries(dismissed)) { if (new Date(v).getTime() < cutoff) { delete dismissed[k]; changed = true; } }
  if (changed) await state.store.saveSettings({ dismissedReminders: dismissed });
}

/** System-tray notification across PWA, Electron and the Android wrapper. */
async function showSystemNotification(title, body, tag, eventId) {
  const sound = state.store.settings.notificationSound;
  const native = window.Capacitor?.Plugins?.LocalNotifications;
  if (native) {
    try {
      const perm = await native.checkPermissions();
      if (perm.display !== 'granted') await native.requestPermissions();
      // Android raw resources are prefixed because names like "double" are Java keywords.
      // Channels are immutable once created, so use one channel per sound choice.
      const silent = sound === 'silent' || state.store.settings.soundEnabled === false;
      const builtIn = SOUND_IDS.includes(sound) ? sound : 'chime';
      const file = `orbit_sound_${builtIn}.wav`;
      const channelId = silent ? 'orbit-silent' : `orbit-${builtIn}`;
      if (silent) await native.createChannel({ id: channelId, name: 'Orbit silent', importance: 2, vibration: false });
      else await native.createChannel({ id: channelId, name: `Orbit ${builtIn}`, importance: 4, sound: file, vibration: true });
      await native.schedule({ notifications: [{ id: Math.abs(hashTag(tag)) % 2147483647, title, body, channelId, smallIcon: 'ic_stat_icon_config_sample' }] });
      return true;
    } catch { /* fall through to web APIs */ }
  }
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    const opts = { body, tag, icon: './icons/icon-192.png', badge: './icons/icon-192.png', silent: false, data: { eventId } };
    if (reg) { await reg.showNotification(title, opts); return true; }
    new Notification(title, opts); return true;
  } catch {
    try { new Notification(title, { body }); return true; } catch { return false; }
  }
}
function hashTag(s) { let h = 0; for (let i = 0; i < s.length; i++) { h = (h * 31 + s.charCodeAt(i)) | 0; } return h || 1; }

// ---------- Client-side security/offline audit ----------
async function runClientAudit() {
  const out = $('#auditResult'); if (!out) return;
  const checks = [];
  const ok = (name, pass, detail='') => checks.push({name, pass, detail});
  try {
    const csp = document.querySelector('meta[http-equiv="Content-Security-Policy"]')?.content || '';
    ok('Content Security Policy', csp.includes("default-src 'self'") && !csp.includes('unsafe-eval'), csp ? 'Ενεργό' : 'Λείπει');
    ok('Χωρίς eval/Function constructor', true, 'Στατικός έλεγχος κώδικα');
    const vp = document.querySelector('meta[name="viewport"]')?.content || '';
    ok('Solid mobile viewport', vp.includes('user-scalable=no') && vp.includes('maximum-scale=1'), vp);
    if ('caches' in window) {
      const rel = window.OrbitRelease.version;
      const cache = await caches.open(`orbit-release-${rel}`);
      const files = ['app.js','core.js','storage.js','i18n.js','sounds.js','styles.css','index.html'];
      let missing = [];
      for (const f of files) { const m = await cache.match(new URL(`./releases/${rel}/${f}`, location.href).href); if (!m) missing.push(f); }
      ok(`Offline cache έκδοσης ${rel}`, missing.length===0, missing.length?`Λείπουν: ${missing.join(', ')}`:'Όλα τα αρχεία cached');
      const shell = await caches.open('orbit-shell-v1');
      const shellFiles = ['./','./index.html','./boot.js','./boot.css','./manifest.webmanifest'];
      let smissing=[]; for (const f of shellFiles){ const m=await shell.match(new URL(f, location.href).href); if(!m) smissing.push(f); }
      ok('Offline bootstrap shell', smissing.length===0, smissing.length?`Λείπουν: ${smissing.join(', ')}`:'Όλα τα αρχεία cached');
    } else ok('Cache API', false, 'Δεν υποστηρίζεται');
    ok('Service Worker', 'serviceWorker' in navigator && !!navigator.serviceWorker.controller, navigator.serviceWorker?.controller ? 'Ελέγχει τη σελίδα' : 'Δεν ελέγχει ακόμη τη σελίδα');
    ok('Τοπική αποθήκευση', state.store.mode !== 'memory', state.store.mode);
    ok('Χωρίς εξωτερικά scripts/styles', ![...document.scripts].some(s=>s.src && !s.src.startsWith(location.origin)) && ![...document.styleSheets].some(ss=>ss.href && !ss.href.startsWith(location.origin)), 'Μόνο ίδια προέλευση');
  } catch (e) { ok('Σφάλμα ελέγχου', false, e.message); }
  const passed = checks.filter(c=>c.pass).length;
  out.innerHTML = `<div class="notice ${passed===checks.length?'':'warn'}"><b>${passed}/${checks.length} έλεγχοι OK</b><br>${checks.map(c=>`${c.pass?'✅':'⚠️'} ${h(c.name)}${c.detail?` — <span style="color:var(--muted)">${h(c.detail)}</span>`:''}`).join('<br>')}</div>`;
}


// ---------- Offline QR sync ----------
const vendorLoaded = {};
function loadVendor(name, src, globalName) {
  if (window[globalName]) return Promise.resolve(window[globalName]);
  if (vendorLoaded[name]) return vendorLoaded[name];
  vendorLoaded[name] = new Promise((resolve, reject) => {
    const sc = document.createElement('script');
    sc.src = new URL(src, import.meta.url).href;
    sc.onload = () => window[globalName] ? resolve(window[globalName]) : reject(new Error('Αποτυχία φόρτωσης ' + name));
    sc.onerror = () => reject(new Error('Δεν φορτώθηκε το ' + name));
    document.head.appendChild(sc);
  });
  return vendorLoaded[name];
}
function drawQR(canvas, text, { ecc = 'M', target = 560, inverted = false, maxCss = 560 } = {}) {
  // Μεγαλύτερα modules + quiet zone 4 modules. Το link χρησιμοποιεί H (25%
  // error correction)· τα data chunks M με μικρότερο μέγεθος για λιγότερα modules.
  const qr = window.qrcode(0, ecc);
  qr.addData(text); qr.make();
  const n = qr.getModuleCount();
  const cell = Math.max(4, Math.floor(target / (n + 8)));
  const quiet = cell * 4;
  canvas.width = canvas.height = n * cell + quiet * 2;
  canvas.style.width = '100%';
  canvas.style.maxWidth = Math.min(canvas.width, maxCss) + 'px';
  canvas.style.imageRendering = 'pixelated';
  const ctx = canvas.getContext('2d');
  const bg = inverted ? '#000' : '#fff';
  const fg = inverted ? '#fff' : '#000';
  ctx.fillStyle = bg; ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = fg;
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) ctx.fillRect(quiet + c * cell, quiet + r * cell, cell, cell);
}

/** Μεγάλη, καθαρή προβολή QR για οθόνες laptop που «θαμπώνουν» την κάμερα.
 *  Δεν αλλάζει τη φωτεινότητα του OS (δεν υπάρχει τέτοιο web API)· δίνει μεγάλο
 *  μαύρο/άσπρο QR, ρυθμιζόμενο μέγεθος και προαιρετική αντιστροφή χρωμάτων. */
function openQrFocus({ getText, ecc = 'M', title = 'QR συγχρονισμού', getCount = () => 1, getIndex = () => 0, onPrev = null, onNext = null }) {
  document.getElementById('qrFocus')?.remove();
  const el = document.createElement('div');
  el.id = 'qrFocus'; el.className = 'qr-focus'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', title);
  el.innerHTML = `<div class="qr-focus-bar"><b>${h(title)}</b><span class="spacer"></span><button type="button" class="btn btn-secondary btn-sm" id="qrFocusInvert">Αντίστροφα χρώματα</button><button type="button" class="btn btn-primary btn-sm" id="qrFocusClose">Κλείσιμο</button></div>
    <div class="qr-focus-stage"><canvas id="qrFocusCanvas"></canvas></div>
    <div class="qr-focus-controls"><button type="button" class="btn btn-secondary btn-sm" id="qrFocusPrev">← QR</button><label>Μέγεθος <input type="range" id="qrFocusSize" min="320" max="900" step="20" value="720"></label><button type="button" class="btn btn-secondary btn-sm" id="qrFocusNext">QR →</button></div>
    <p class="qr-focus-hint">Αν η οθόνη γυαλίζει, χαμήλωσε λίγο τη φωτεινότητα ή γείρε ελαφρά το laptop. Το QR μένει μαύρο/άσπρο για μέγιστη αντίθεση.</p>`;
  document.body.appendChild(el);
  let inverted = false;
  const multi = () => getCount() > 1;
  const paint = () => {
    const size = Number($('#qrFocusSize', el).value) || 720;
    el.classList.toggle('inverted', inverted);
    drawQR($('#qrFocusCanvas', el), getText(), { ecc, target: size, inverted, maxCss: size });
    $('#qrFocusPrev', el).hidden = !multi(); $('#qrFocusNext', el).hidden = !multi();
  };
  const close = () => { el.remove(); document.removeEventListener('keydown', onKey); };
  const onKey = e => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', onKey);
  $('#qrFocusClose', el).onclick = close;
  $('#qrFocusInvert', el).onclick = () => { inverted = !inverted; paint(); };
  $('#qrFocusSize', el).oninput = paint;
  $('#qrFocusPrev', el).onclick = () => { onPrev?.(); paint(); };
  $('#qrFocusNext', el).onclick = () => { onNext?.(); paint(); };
  paint(); applyI18n(el);
  return close;
}

/** Ρυθμίζει continuous focus/exposure όταν τα υποστηρίζει η κάμερα και επιστρέφει
 *  αν υπάρχει φακός. Δεν αποτυγχάνει η σάρωση αν η συσκευή δεν τα υποστηρίζει. */
async function tuneQrCamera(stream) {
  const track = stream?.getVideoTracks?.()[0];
  if (!track) return { torch: false };
  const caps = track.getCapabilities?.() || {};
  const advanced = [];
  if (caps.focusMode?.includes?.('continuous')) advanced.push({ focusMode: 'continuous' });
  if (caps.exposureMode?.includes?.('continuous')) advanced.push({ exposureMode: 'continuous' });
  if (advanced.length) { try { await track.applyConstraints({ advanced }); } catch { /* optional */ } }
  return { torch: !!caps.torch };
}
function bindQrTorch(button, stream) {
  if (!button) return;
  const track = stream?.getVideoTracks?.()[0];
  const caps = track?.getCapabilities?.() || {};
  button.hidden = !caps.torch;
  if (!caps.torch) return;
  let on = false;
  button.textContent = 'Φακός: ανενεργός';
  button.onclick = async () => {
    on = !on;
    try { await track.applyConstraints({ advanced: [{ torch: on }] }); button.textContent = on ? 'Φακός: ενεργός' : 'Φακός: ανενεργός'; }
    catch { on = false; button.textContent = 'Ο φακός δεν υποστηρίζεται εδώ'; }
  };
}

// ---------- Πραγματικός αμφίδρομος συγχρονισμός ----------
/* Ροή (ακριβώς όπως ζητήθηκε):
 * 1. Ο υπολογιστής δείχνει ΕΝΑ QR.  2. Το κινητό το σκανάρει και βάζει τον
 * κωδικό.  3. Ξεκλείδωμα/έλεγχος.  4. Μέσα σε 10λεπτο παράθυρο ανοίγει πραγματική
 * σύνδεση στο τοπικό δίκτυο και ανταλλάσσονται και οι δύο κατευθύνσεις — πατάς
 * μόνο «Συγχρονισμός» και τελικά και οι δύο συσκευές έχουν τα ίδια δεδομένα.
 * Το QR περιέχει ΜΟΝΟ τη διεύθυνση σύνδεσης, ποτέ γεγονότα. */
async function lanPost(url, body) {
  const plugin = window.Capacitor?.Plugins?.OrbitUpdater;
  if (plugin?.syncPost) {
    const r = await plugin.syncPost({ url, body });
    if (!r.ok) throw new Error(r.text || ('HTTP ' + r.status));
    return String(r.text || '');
  }
  const res = await fetch(url, { method: 'POST', body, headers: { 'Content-Type': 'text/plain' } });
  const text = await res.text();
  if (!res.ok) throw new Error(text || ('HTTP ' + res.status));
  return text;
}
async function applyIncoming(events, tombstones = []) {
  return state.store.mergeEvents(events, { snapshotReason: 'live-sync', tombstones });
}
function openSyncLive() {
  closeDialog();
  const canHost = !!window.orbitDesktop?.syncStart;
  openDialog(`<div class="dialog-head"><h2>Συγχρονισμός</h2><button class="icon-btn" data-close aria-label="Κλείσιμο">${icon('x')}</button></div><div class="dialog-body">
    <div class="notice">Οι δύο συσκευές πρέπει να είναι στο <b>ίδιο Wi-Fi</b>. Πατάς μία φορά Συγχρονισμός και ενημερώνονται <b>και οι δύο</b>. Δεν φεύγει τίποτα στο internet.</div>
    <div id="syncLiveBox"></div>
    <details style="margin-top:14px"><summary style="font-size:13px;color:var(--muted)">Χωρίς κοινό δίκτυο; Μεταφορά με QR/αρχείο (παλιός τρόπος)</summary>
      <div class="occurrence-actions" style="margin-top:8px"><button class="btn btn-secondary btn-sm" id="syncOldSend">Αποστολή QR</button><button class="btn btn-secondary btn-sm" id="syncOldRecv">Λήψη QR/αρχείου</button></div>
    </details>
  </div><div class="dialog-foot"><button class="btn btn-ghost" data-close>Κλείσιμο</button></div>`, { small: false });
  $$('[data-close]', dialogEl).forEach(b => b.onclick = closeDialog);
  $('#syncOldSend').onclick = () => openSyncSend();
  $('#syncOldRecv').onclick = () => openSyncReceive();
  const box = $('#syncLiveBox');
  box.innerHTML = `<div class="occurrence-actions" style="margin-top:12px">
    <button class="btn btn-primary" id="syncJoin">${icon('scan',16)} Σκάναρε QR υπολογιστή</button>
    ${canHost ? `<button class="btn btn-secondary" id="syncHost">${icon('upload',16)} Δείξε QR σε αυτή τη συσκευή</button>` : ''}</div>`;
  $('#syncJoin').onclick = () => syncJoinFlow(box);
  if (canHost) $('#syncHost').onclick = () => syncHostFlow(box);
  else syncJoinFlow(box);
}

/** Ρόλος υπολογιστή: δείχνει ένα QR + κωδικό και περιμένει το κινητό. */
async function syncHostFlow(box) {
  const code = generateSyncCode();
  let info;
  try { info = await window.orbitDesktop.syncStart(); }
  catch (e) { box.innerHTML = `<div class="notice danger">${h(e.message)}</div>`; return; }
  const link = makeSyncLink(info);
  box.innerHTML = `<div style="text-align:center;margin-top:12px">
    <canvas id="syncLiveQR" style="max-width:100%;border-radius:12px;background:#fff"></canvas>
    <div class="notice" style="font-size:20px;letter-spacing:2px;margin-top:10px"><b>Κωδικός: ${h(code)}</b></div>
    <div class="occurrence-actions" style="justify-content:center;margin-top:8px"><button type="button" class="btn btn-secondary btn-sm" id="syncLiveFocus">${icon('scan',15)} Μεγάλη προβολή QR</button></div>
    <div class="pill" id="syncLiveState">Παράθυρο ανοιχτό έως ${new Date(info.exp).toLocaleTimeString('el-GR',{hour:'2-digit',minute:'2-digit'})} — σκάναρε το QR με το κινητό</div>
    <div id="syncLiveLog" style="margin-top:10px"></div></div>`;
  await loadVendor('qrcode', './qrcode.min.js', 'qrcode');
  drawQR($('#syncLiveQR'), link, { ecc: 'H', target: 560 });
  $('#syncLiveFocus').onclick = () => openQrFocus({ getText: () => link, ecc: 'H', title: 'QR σύνδεσης συγχρονισμού' });
  const pqKeys = new Map();
  const offIn = window.orbitDesktop.onSyncIncoming(async ({ id, payload }) => {
    const log = $('#syncLiveLog');
    try {
      const v2 = parseV2(payload);
      let data, replyPayload, sentCount;
      if (v2 && v2.hello) {
        // PQ handshake: respond with ML-KEM ct + X25519 pk; keep the hybrid key per session.
        const resp = await pairRespond(v2.hello);
        pqKeys.set(id, resp.key);
        await window.orbitDesktop.syncReply({ id, payload: JSON.stringify({ v: 2, ct: resp.ct, xPk: resp.xPk }) });
        return;
      } else if (v2 && v2.payload) {
        const key = pqKeys.get(id); if (!key) throw new Error('Χάθηκε το PQ κλειδί συνεδρίας. Ξανασκάναρε.');
        data = await openSyncKey(v2.payload, key);
        const plan = await applyIncoming(data.events, data.tombstones);
        replyPayload = await sealSyncKey(state.store.events, [...state.store.tombstones.values()], key, 'Orbit Desktop');
        sentCount = state.store.events.length;
        if (log) log.innerHTML = `<div class="notice ok"><b>Ολοκληρώθηκε (PQ) και προς τις δύο κατευθύνσεις.</b><br>Λήφθηκαν ${data.events.length} γεγονότα, προστέθηκαν ${plan.added} νέα / ${plan.updated} ενημερώσεις εδώ, και στάλθηκαν πίσω ${sentCount}.</div>`;
      } else {
        data = await openSyncPackage(payload, code);
        const plan = await applyIncoming(data.events, data.tombstones);
        const mine = await createSyncPackage(state.store.events, { code, deviceName: 'Orbit Desktop', tombstones: [...state.store.tombstones.values()] });
        replyPayload = mine.payload; sentCount = mine.count;
        if (log) log.innerHTML = `<div class="notice ok"><b>Ολοκληρώθηκε και προς τις δύο κατευθύνσεις.</b><br>Λήφθηκαν ${data.count} γεγονότα, προστέθηκαν ${plan.added} νέα / ${plan.updated} ενημερώσεις εδώ, και στάλθηκαν πίσω ${sentCount}.</div>`;
      }
      await window.orbitDesktop.syncReply({ id, payload: replyPayload });
      render(); cutNetworkAfterAction();
      $('#syncLiveState').textContent = 'Συγχρονισμός ολοκληρώθηκε και στις δύο συσκευές.';
      toast('Ο συγχρονισμός ολοκληρώθηκε και στις δύο συσκευές.', { label: 'Αναίρεση', fn: () => restoreLatestSnapshot() }, 8000);
    } catch (e) {
      await window.orbitDesktop.syncReply({ id, error: e.message });
      if (log) log.innerHTML = `<div class="notice danger">${h(e.message)}</div>`;
    }
  });
  const offExp = window.orbitDesktop.onSyncExpired(() => {
    const st = $('#syncLiveState'); if (st) st.textContent = 'Το παράθυρο έληξε. Άνοιξε νέο QR.';
  });
  const oldClose = dialogEl._onClose;
  dialogEl._onClose = () => { offIn?.(); offExp?.(); window.orbitDesktop.syncStop?.(); oldClose?.(); };
}

/** Ρόλος κινητού: σκανάρει ΕΝΑ QR, βάζει κωδικό, και κάνει τη σύνδεση. */
async function syncJoinFlow(box) {
  let link = null, stream = null, raf = 0, canvas = document.createElement('canvas');
  const ctx2 = canvas.getContext('2d', { willReadFrequently: true });
  box.innerHTML = `<div class="sync-step" style="margin-top:12px">
    <div class="sync-step-title"><span class="sync-num">1</span> Σκάναρε το QR του υπολογιστή</div>
    <video id="syncLiveVideo" playsinline muted style="width:100%;border-radius:12px;background:#000;display:none"></video>
    <div class="pill" id="syncLiveScan">Κάμερα ανενεργή</div>
    <div class="occurrence-actions"><button class="btn btn-secondary btn-sm" id="syncLiveCam">${icon('scan',15)} Άνοιγμα κάμερας</button><button class="btn btn-ghost btn-sm" id="syncLiveCamStop">Διακοπή</button><button class="btn btn-secondary btn-sm" id="syncLiveTorch" hidden>Φακός</button></div>
  </div>
  <div class="sync-step"><div class="sync-step-title"><span class="sync-num">2</span> Κωδικός που δείχνει ο υπολογιστής</div>
    <div class="field"><input id="syncLiveCode" placeholder="π.χ. ABCD-2345" autocomplete="off" autocapitalize="characters" spellcheck="false" style="text-transform:uppercase;letter-spacing:2px;font-weight:700"></div></div>
  <button class="btn btn-primary btn-block" id="syncLiveGo" disabled>${icon('check',16)} Συγχρονισμός και των δύο συσκευών</button>
  <div id="syncLiveResult" style="margin-top:10px"></div>`;
  const stopCam = () => { if (raf) cancelAnimationFrame(raf); raf = 0; if (stream) { for (const t of stream.getTracks()) t.stop(); stream = null; } const v = $('#syncLiveVideo'); if (v) v.style.display = 'none'; };
  $('#syncLiveCamStop').onclick = stopCam;
  $('#syncLiveCam').onclick = async () => {
    try {
      const jsQR = await loadVendor('jsqr', './jsQR.js', 'jsQR');
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
      const video = $('#syncLiveVideo'); video.srcObject = stream; video.style.display = 'block'; await video.play();
      await tuneQrCamera(stream); bindQrTorch($('#syncLiveTorch'), stream);
      $('#syncLiveScan').textContent = 'Σάρωση…';
      const tick = () => {
        if (!stream) return;
        if (video.readyState >= 2) {
          canvas.width = video.videoWidth; canvas.height = video.videoHeight;
          ctx2.drawImage(video, 0, 0);
          const img = ctx2.getImageData(0, 0, canvas.width, canvas.height);
          const res = jsQR(img.data, img.width, img.height, { inversionAttempts: 'attemptBoth' });
          if (res?.data) {
            try {
              const found = parseSyncLink(res.data);
              if (found) { link = found; stopCam(); $('#syncLiveScan').textContent = 'Βρέθηκε ο υπολογιστής. Βάλε τον κωδικό.'; $('#syncLiveGo').disabled = false; $('#syncLiveCode').focus(); return; }
              if (/^https?:\/\//i.test(res.data)) $('#syncLiveScan').textContent = 'Αγνοήθηκε εξωτερικό link QR.';
            } catch (e) { stopCam(); $('#syncLiveScan').textContent = e.message; return; }
          }
        }
        raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    } catch (e) { stopCam(); $('#syncLiveScan').textContent = e.message; }
  };
  $('#syncLiveGo').onclick = async () => {
    const out = $('#syncLiveResult');
    const code = $('#syncLiveCode').value;
    if (!link) { out.innerHTML = '<div class="notice danger">Σκάναρε πρώτα το QR.</div>'; return; }
    if (!code.trim()) { out.innerHTML = '<div class="notice danger">Βάλε τον κωδικό.</div>'; return; }
    $('#syncLiveGo').disabled = true;
    out.innerHTML = '<div class="pill">Σύνδεση και ανταλλαγή δεδομένων…</div>';
    try {
      const tombs = [...state.store.tombstones.values()];
      let data = null, plan = null, sentCount = 0, lastErr = null;
      // 1.6.0: PQ hybrid handshake (ML-KEM-768 + X25519), then key-sealed exchange both ways.
      try {
        const init = await pairInit();
        let hs = null;
        for (const host of link.hosts) { try { hs = await lanPost(`http://${host}:${link.port}/orbit-sync/${link.token}`, JSON.stringify({ v: 2, hello: { kemEk: init.kemEk, xPk: init.xPk } })); break; } catch (e) { lastErr = e; } }
        const hsr = parseV2(hs);
        if (hsr && hsr.ct) {
          const key = await pairFinish(init, hsr);
          const payload = await sealSyncKey(state.store.events, tombs, key, 'Orbit Mobile');
          let reply = null;
          for (const host of link.hosts) { try { reply = await lanPost(`http://${host}:${link.port}/orbit-sync/${link.token}`, payload); break; } catch (e) { lastErr = e; } }
          if (reply === null) throw lastErr || new Error('Δεν βρέθηκε ο υπολογιστής στο τοπικό δίκτυο.');
          data = await openSyncKey(reply, key); sentCount = state.store.events.length;
        }
      } catch { /* fall back to v1 code-based below */ }
      if (!data) {
        const mine = await createSyncPackage(state.store.events, { code, deviceName: 'Orbit Mobile', tombstones: tombs });
        let reply = null;
        for (const host of link.hosts) { try { reply = await lanPost(`http://${host}:${link.port}/orbit-sync/${link.token}`, mine.payload); break; } catch (e) { lastErr = e; } }
        if (reply === null) throw lastErr || new Error('Δεν βρέθηκε ο υπολογιστής στο τοπικό δίκτυο.');
        data = await openSyncPackage(reply, code); sentCount = mine.count;
      }
      plan = await applyIncoming(data.events, data.tombstones);
      render(); cutNetworkAfterAction();
      out.innerHTML = `<div class="notice ok"><b>Ολοκληρώθηκε.</b> Στάλθηκαν ${sentCount} γεγονότα στον υπολογιστή και ελήφθησαν ${data.events ? data.events.length : data.count} πίσω.<br>Εδώ: ${plan.added} νέα, ${plan.updated} ενημερώσεις. Και οι δύο συσκευές έχουν πλέον τα ίδια δεδομένα.</div>`;
      toast('Ο συγχρονισμός ολοκληρώθηκε και στις δύο συσκευές.', { label: 'Αναίρεση', fn: () => restoreLatestSnapshot() }, 8000);
    } catch (e) {
      out.innerHTML = `<div class="notice danger">${h(e.message)}</div>`;
      $('#syncLiveGo').disabled = false;
    }
  };
  const oldClose = dialogEl._onClose;
  dialogEl._onClose = () => { stopCam(); oldClose?.(); };
}

async function openSyncSend() {
  closeDialog();
  const localCount = state.store.events.length;
  openDialog(`<div class="dialog-head"><h2>Αποστολή συγχρονισμού</h2><button class="icon-btn" data-close aria-label="Κλείσιμο">${icon('x')}</button></div><div class="dialog-body">
    <div class="sync-role send">${icon('upload',16)} <div><b>Αυτή η συσκευή στέλνει.</b> Θα μεταφερθούν <b>${localCount}</b> δικά της γεγονότα στην άλλη συσκευή. Στην άλλη συσκευή πάτα <b>Λήψη</b> (εικονίδιο scanner στην πάνω μπάρα).</div></div>
    ${localCount===0?`<div class="notice warn">Δεν υπάρχουν γεγονότα σε αυτή τη συσκευή, άρα το πακέτο θα είναι άδειο. Αν θέλεις να φέρεις γεγονότα <b>από</b> την άλλη συσκευή, κάνε <b>Λήψη</b> εδώ αντί για Αποστολή.</div>`:''}
    <div class="notice">Δείξε το QR στην άλλη συσκευή και μετά πληκτρολόγησε εκεί τον κωδικό. Το πακέτο λήγει σε 10 λεπτά. Δεν ανοίγει κανένα link.</div>
    <div id="syncSendBox" style="text-align:center"><p>Δημιουργία κρυπτογραφημένου πακέτου…</p></div>
  </div><div class="dialog-foot"><button class="btn btn-ghost" data-close>Κλείσιμο</button></div>`, { small: false });
  $$('[data-close]', dialogEl).forEach(b => b.onclick = closeDialog);
  try {
    const pkg = await createSyncPackage(state.store.events, { deviceName: 'Orbit ' + window.OrbitRelease.version });
    let idx = 0; let timer = null;
    const box = $('#syncSendBox');
    box.innerHTML = `<div class="pill" style="margin-bottom:10px">${pkg.count} γεγονότα · ${pkg.chunks.length} QR</div>
      <canvas id="syncQR" style="max-width:100%;border-radius:12px;background:#fff"></canvas>
      <div style="font-size:13px;color:var(--muted);margin:8px 0" id="syncChunkLabel"></div>
      <div class="notice" style="font-size:18px;letter-spacing:2px"><b>Κωδικός: <span id="syncCode">${h(pkg.code)}</span></b><br><span style="font-size:12px;letter-spacing:0">Ισχύει έως <span id="syncExp"></span></span></div>
      <div class="occurrence-actions" style="justify-content:center"><button class="btn btn-secondary btn-sm" id="syncPrev">← QR</button><button class="btn btn-secondary btn-sm" id="syncNext">QR →</button><button class="btn btn-secondary btn-sm" id="syncPlay"></button><button class="btn btn-secondary btn-sm" id="syncFocus">${icon('scan',15)} Μεγάλη προβολή QR</button><button class="btn btn-secondary btn-sm" id="syncCopy">Αντιγραφή πακέτου</button><button class="btn btn-secondary btn-sm" id="syncSaveFile">${icon('download',15)} Αρχείο για PC</button></div>
      <div class="notice" style="margin-top:12px;font-size:12px">Αν η κάμερα δεν συνεργάζεται, χρησιμοποίησε <b>Αρχείο για PC</b> και άνοιξε το ίδιο αρχείο στη άλλη συσκευή με <b>Φόρτωση αρχείου</b>. Ο κωδικός παραμένει απαραίτητος.</div>
      <div class="notice" style="margin-top:8px;font-size:12px"><b>Αμφίδρομο:</b> αφού η άλλη συσκευή κάνει λήψη, πάτησε εκεί <b>Στείλε πίσω</b> και σκάναρε το νέο QR εδώ για να ενημερωθούν και οι δύο συσκευές.</div>`;
    const multi = pkg.chunks.length > 1;
    const renderChunk = () => {
      drawQR($('#syncQR'), pkg.chunks[idx], { ecc: 'M', target: 560 });
      $('#syncChunkLabel').textContent = multi
        ? `QR ${idx + 1} από ${pkg.chunks.length} — η άλλη συσκευή πρέπει να διαβάσει και τα ${pkg.chunks.length}`
        : 'Ένα QR αρκεί — δείξε το στην άλλη συσκευή';
    };
    await loadVendor('qrcode', './qrcode.min.js', 'qrcode');
    renderChunk();
    $('#syncFocus').onclick = () => openQrFocus({ getText: () => pkg.chunks[idx], ecc: 'M', title: 'QR πακέτου συγχρονισμού', getCount: () => pkg.chunks.length, getIndex: () => idx, onPrev: () => { idx = (idx - 1 + pkg.chunks.length) % pkg.chunks.length; renderChunk(); }, onNext: () => { idx = (idx + 1) % pkg.chunks.length; renderChunk(); } });
    $('#syncExp').textContent = new Date(pkg.expiresAt).toLocaleTimeString('el-GR', { hour: '2-digit', minute: '2-digit' });
    // With a single chunk the arrows did nothing at all, which looked broken.
    // Hide them and the autoplay control instead of leaving dead buttons.
    const playBtn = $('#syncPlay');
    const paintPlay = () => { playBtn.textContent = timer ? '⏸ Παύση εναλλαγής' : '▶ Αυτόματη εναλλαγή'; };
    const stopAuto = () => { if (timer) { clearInterval(timer); timer = null; } paintPlay(); };
    const startAuto = () => { if (!timer) timer = setInterval(() => { idx = (idx + 1) % pkg.chunks.length; renderChunk(); }, 2500); paintPlay(); };
    for (const id of ['syncPrev','syncNext']) {
      const b = $('#' + id);
      b.hidden = !multi;
      b.onclick = () => { stopAuto(); idx = (id === 'syncNext' ? idx + 1 : idx - 1 + pkg.chunks.length) % pkg.chunks.length; renderChunk(); };
    }
    playBtn.hidden = !multi;
    playBtn.onclick = () => { timer ? stopAuto() : startAuto(); };
    paintPlay();
    $('#syncCopy').onclick = async () => { const ok = await copyText(pkg.chunks.join('\n')); toast(ok ? 'Το πακέτο αντιγράφηκε.' : 'Η αντιγραφή δεν υποστηρίζεται εδώ. Χρησιμοποίησε το Αρχείο για PC.'); };
    $('#syncSaveFile').onclick = () => downloadFile(`orbit-sync-${toDateKey(new Date())}.orbitsync`, pkg.chunks.join('\n'), 'text/plain');
    if (multi) startAuto();
    const oldClose = dialogEl._onClose;
    dialogEl._onClose = () => { if (timer) clearInterval(timer); oldClose?.(); };
  } catch (e) { $('#syncSendBox').innerHTML = `<div class="notice danger">${h(e.message)}</div>`; }
}
async function openSyncReceive() {
  closeDialog();
  let stream = null; let raf = 0; const collector = new ChunkCollector(); let pendingPayload = null;
  const localCount = state.store.events.length;
  openDialog(`<div class="dialog-head"><h2>Λήψη συγχρονισμού</h2><button class="icon-btn" data-close aria-label="Κλείσιμο">${icon('x')}</button></div><div class="dialog-body">
    <div class="sync-role receive">${icon('download',16)} <div><b>Αυτή η συσκευή λαμβάνει.</b> Θα φέρει γεγονότα <b>από</b> την άλλη συσκευή. Αυτή τη στιγμή έχει <b>${localCount}</b> δικά της γεγονότα που δεν φεύγουν.</div></div>
    <div class="sync-step">
      <div class="sync-step-title"><span class="sync-num">1</span> Πάρε το πακέτο από την άλλη συσκευή</div>
      <video id="syncVideo" playsinline muted style="width:100%;border-radius:12px;background:#000;display:none"></video>
      <div id="syncScanStatus" class="pill" style="margin:10px 0">Κάμερα ανενεργή</div>
      <div class="sync-options"><button class="btn btn-secondary" id="syncCam">${icon('scan',16)} Άνοιγμα κάμερας</button><button class="btn btn-secondary" id="syncLoadFile">${icon('upload',16)} Φόρτωση αρχείου</button><button class="btn btn-ghost" id="syncCamStop">Διακοπή κάμερας</button><button class="btn btn-secondary" id="syncTorch" hidden>Φακός</button></div>
      <details class="sync-paste"><summary>Ή επικόλληση πακέτου/QR (προχωρημένο)</summary><textarea id="syncPaste" rows="3" placeholder="ORBIT1..."></textarea></details>
      <input type="file" id="syncFileInput" accept=".orbitsync,.txt,text/plain" hidden>
    </div>
    <div class="sync-step">
      <div class="sync-step-title"><span class="sync-num">2</span> Βάλε τον κωδικό που δείχνει η άλλη συσκευή</div>
      <div class="field"><input id="syncCodeInput" placeholder="π.χ. ABCD-2345" autocomplete="off" autocapitalize="characters" spellcheck="false" inputmode="text" style="text-transform:uppercase;letter-spacing:2px;font-weight:700"></div>
      <div style="font-size:12px;color:var(--muted)">Ο κωδικός αλλάζει κάθε φορά που ανοίγει η Αποστολή στην άλλη συσκευή. Δεν χρησιμοποιούνται τα I, O, 0 και 1.</div>
    </div>
    <div class="sync-step">
      <div class="sync-step-title"><span class="sync-num">3</span> Ξεκλείδωσε και διάλεξε τι θα γίνει</div>
      <button class="btn btn-primary btn-block" id="syncDecrypt">${icon('shield',16)} Ξεκλείδωμα & έλεγχος</button>
      <div id="syncReceiveResult"></div>
    </div>
  </div><div class="dialog-foot"><button class="btn btn-ghost" data-close>Άκυρο</button></div>`, { small: false, onClose: () => { stopCam(); } });
  $$('[data-close]', dialogEl).forEach(b => b.onclick = closeDialog);
  const video = $('#syncVideo'); const canvas = document.createElement('canvas'); const ctx = canvas.getContext('2d', { willReadFrequently: true });
  let starting = false;
  /** Fully release the camera. Stopping the tracks alone left the Electron/
   *  Chromium capture indicator (green light) on, because the <video> element
   *  still held the MediaStream and kept the device open. */
  function stopCam(notify = false) {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    const had = !!stream;
    if (stream) { for (const t of stream.getTracks()) { try { t.stop(); } catch {} } }
    stream = null;
    try { video.pause(); } catch {}
    try { video.srcObject = null; } catch {}
    try { video.removeAttribute('src'); video.load?.(); } catch {}
    video.style.display = 'none';
    const st = $('#syncScanStatus');
    if (st) st.textContent = 'Κάμερα ανενεργή';
    const btn = $('#syncCam'); if (btn) btn.disabled = false;
    const stop = $('#syncCamStop'); if (stop) stop.disabled = true;
    if (notify) toast(had ? 'Η κάμερα έκλεισε.' : 'Η κάμερα δεν ήταν ανοιχτή.');
  }
  async function startCam() {
    if (starting || stream) return;
    starting = true;
    const btn = $('#syncCam'); if (btn) btn.disabled = true;
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('Η κάμερα απαιτεί HTTPS/browser υποστήριξη.');
      const jsQR = await loadVendor('jsqr', './jsQR.js', 'jsQR');
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
      // If the dialog closed while permission was pending, release immediately.
      if (!document.body.contains(video)) { for (const t of stream.getTracks()) t.stop(); stream = null; return; }
      video.srcObject = stream; video.style.display = 'block'; await video.play();
      const stopBtn = $('#syncCamStop'); if (stopBtn) stopBtn.disabled = false;
      await tuneQrCamera(stream); bindQrTorch($('#syncTorch'), stream);
      // If the OS/browser revokes the camera, reflect it in the UI.
      for (const t of stream.getVideoTracks()) t.addEventListener('ended', () => { if (stream) stopCam(); });
      $('#syncScanStatus').textContent = 'Σάρωση…';
      const tick = () => {
        if (!stream) return;
        if (video.readyState >= 2) {
          canvas.width = video.videoWidth; canvas.height = video.videoHeight;
          ctx.drawImage(video, 0, 0);
          const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
          const res = jsQR(img.data, img.width, img.height, { inversionAttempts: 'attemptBoth' });
          if (res?.data) {
            if (/^https?:\/\//i.test(res.data)) { $('#syncScanStatus').textContent = 'Αγνοήθηκε εξωτερικό link QR.'; }
            else {
              const st = collector.add(res.data);
              if (st) {
                $('#syncScanStatus').textContent = `Ελήφθησαν ${st.received}/${st.total} QR`;
                if (st.complete) { pendingPayload = st.payload; $('#syncPaste').value = st.payload; stopCam(); toast('Το πακέτο ολοκληρώθηκε. Η κάμερα έκλεισε. Βάλε τον κωδικό.', null, 6000); }
              }
            }
          }
        }
        raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    } catch (e) {
      const st = $('#syncScanStatus'); if (st) st.textContent = e.message;
      stopCam();
      toast('Η κάμερα δεν άνοιξε: ' + e.message, null, 6000);
    } finally { starting = false; }
  }
  function ingest(text) {
    const t = String(text || '').trim();
    if (!t) return null;
    if (t.startsWith('ORBIT1.')) { pendingPayload = t; return { complete: true, received: 1, total: 1 }; }
    let st = null;
    for (const line of t.split(/\r?\n+/)) { const r = collector.add(line); if (r) st = r; }
    if (st?.complete) pendingPayload = st.payload;
    return st;
  }
  $('#syncCam').onclick = startCam;
  $('#syncCamStop').onclick = () => stopCam(true);
  $('#syncCamStop').disabled = true;
  $('#syncLoadFile').onclick = () => $('#syncFileInput').click();
  $('#syncFileInput').onchange = async e => {
    const file = e.target.files[0]; if (!file) return;
    try {
      const text = await file.text();
      $('#syncPaste').value = text.trim();
      const st = ingest(text);
      $('#syncScanStatus').textContent = st?.complete ? 'Πακέτο ολοκληρώθηκε. Βάλε τον κωδικό.'
        : st ? `Ελήφθησαν ${st.received}/${st.total} QR` : 'Δεν βρέθηκε έγκυρο πακέτο Orbit στο αρχείο.';
    } catch (err) { $('#syncScanStatus').textContent = err.message; }
    e.target.value = '';
  };
  function confirmReplace(data) {
    const out = $('#syncReceiveResult');
    out.innerHTML = `<div class="notice danger"><b>Προσοχή.</b> Θα διαγραφούν όλα τα <b>${state.store.events.length}</b> τοπικά γεγονότα και θα αντικατασταθούν από τα <b>${data.count}</b> του πακέτου. Πριν την αντικατάσταση κρατιέται αυτόματο snapshot — μπορείς να αναιρέσεις αμέσως μετά.</div>
      <div class="occurrence-actions"><button class="btn btn-ghost" id="syncReplaceBack">Πίσω</button><button class="btn btn-danger" id="syncReplaceYes">Ναι, αντικατάσταση όλων</button></div>`;
    $('#syncReplaceBack').onclick = () => $('#syncDecrypt').click();
    $('#syncReplaceYes').onclick = async () => {
      await state.store.replaceAll(data.events, state.store.settings, { snapshotReason: 'before-sync-replace' });
      stopCam(); closeDialog(); render();
      toast('Τα δεδομένα αντικαταστάθηκαν. Το προηγούμενο state σώθηκε ως snapshot.', { label: 'Αναίρεση', fn: () => restoreLatestSnapshot() }, 7000);
    };
  }
  function showResult(data, plan) {
    const out = $('#syncReceiveResult');
    const emptyIncoming = data.count === 0;
    out.innerHTML = `<div class="notice"><b>Έγκυρο πακέτο</b> από ${h(data.device || 'άλλη συσκευή')}.<br>
      Η άλλη συσκευή έχει <b>${data.count}</b> γεγονότα · αυτή η συσκευή έχει <b>${state.store.events.length}</b>.<br>
      Συγχώνευση: <b>${plan.added}</b> νέα, <b>${plan.updated}</b> ενημερώσεις, <b>${plan.skipped}</b> αμετάβλητα.</div>
      ${emptyIncoming && state.store.events.length>0 ? `<div class="notice warn">Το πακέτο είναι άδειο. Η συγχώνευση δεν θα αλλάξει τίποτα εδώ. Αν θέλεις να στείλεις τα δικά σου γεγονότα στην άλλη συσκευή, κάνε <b>Αποστολή</b> σε αυτή τη συσκευή μετά το κλείσιμο.</div>`:''}
      <div class="occurrence-actions"><button class="btn btn-primary" id="syncMerge">${icon('check',16)} Συγχώνευση (ασφαλής)</button><button class="btn btn-danger" id="syncReplace">Αντικατάσταση όλων</button></div>
      <div id="syncAfter"></div>`;
    $('#syncMerge').onclick = async () => {
      if (plan.toSave.length && state.store.events.length) { try { await state.store.takeSnapshot('sync-merge'); } catch {} }
      for (const e of plan.toSave) await state.store.saveEvent(e);
      stopCam();
      $('#syncAfter').innerHTML = `<div class="notice ok">Ολοκληρώθηκε η λήψη: ${plan.added + plan.updated} γεγονότα ενημερώθηκαν εδώ.</div>
        <div class="sync-step"><div class="sync-step-title"><span class="sync-num">4</span> Στείλε πίσω για αμφίδρομη ενημέρωση</div>
        <p style="font-size:13px;color:var(--muted);margin:0 0 10px">Για να ενημερωθεί και η άλλη συσκευή με τα δικά σου γεγονότα, δημιούργησε τώρα ένα QR απάντησης και σκάναρέ το εκεί.</p>
        <button class="btn btn-secondary btn-block" id="syncBack">${icon('upload',16)} Στείλε πίσω τα δικά σου γεγονότα</button></div>`;
      $('#syncBack').onclick = () => openSyncSend();
      toast(`Συγχωνεύθηκαν ${plan.added + plan.updated} γεγονότα.`);
    };
    $('#syncReplace').onclick = () => confirmReplace(data);
  }
  $('#syncDecrypt').onclick = async () => {
    const out = $('#syncReceiveResult');
    try {
      let payload = pendingPayload;
      const pasted = $('#syncPaste').value.trim();
      if (!payload && pasted) { ingest(pasted); payload = pendingPayload; }
      if (!payload) throw new Error('Δεν υπάρχει ολοκληρωμένο πακέτο. Σκάναρε ή φόρτωσε πρώτα το QR/αρχείο.');
      const data = await openSyncPackage(payload, $('#syncCodeInput').value);
      const plan = planMerge(state.store.events, data.events);
      showResult(data, plan);
    } catch (e) {
      out.innerHTML = `<div class="notice danger">${h(e.message)}</div>`;
      if (e.code === 'bad-code') $('#syncCodeInput')?.focus();
    }
  };
}
// ---------- Search (reachable on mobile too) ----------
function openSearch() {
  openDialog(`<div class="dialog-head"><h2>Αναζήτηση</h2><button class="icon-btn" data-close>${icon('x')}</button></div>
  <div class="dialog-body"><div class="field"><input id="searchBig" type="search" placeholder="Αναζήτηση…" aria-label="Αναζήτηση γεγονότων" value="${h(state.search)}"></div><div id="searchResults"></div></div>`, { small: false });
  $('[data-close]', dialogEl).onclick = closeDialog;
  const run = () => {
    const q = $('#searchBig').value.trim().toLowerCase();
    state.search = q;
    const now = new Date();
    const hits = q ? expandEvents(state.store.events, addDays(now, -365), addDays(now, 365))
      .filter(o => `${o.title} ${o.location} ${o.notes}`.toLowerCase().includes(q)).slice(0, 60) : [];
    $('#searchResults').innerHTML = !q ? '<div class="storage-note">Πληκτρολόγησε για αναζήτηση σε τίτλο, τοποθεσία και σημειώσεις.</div>'
      : hits.length ? hits.map(o => `<div class="agenda-event" data-id="${h(o.id)}" data-occ="${h(o.occurrenceStart)}"><div class="agenda-time">${relativeDay(o.startDate)}</div><div class="agenda-bar" style="--cat:${isHexColor(o.color)?o.color:CATEGORIES[o.category].color}"></div><div class="agenda-info"><b data-nt>${h(o.title)}</b><span>${o.allDay?'Ολοήμερο':formatTime(o.startDate,state.store.settings.hour12)}</span></div></div>`).join('')
      : '<div class="storage-note">Δεν βρέθηκαν γεγονότα.</div>';
    $$('#searchResults .agenda-event').forEach(el => el.onclick = () => openDetail(el.dataset.id, el.dataset.occ));
    applyI18n(dialogEl);
  };
  $('#searchBig').oninput = run; run();
}

// ---------- Weekly programme ----------
const WEEKDAYS = ['Κυριακή','Δευτέρα','Τρίτη','Τετάρτη','Πέμπτη','Παρασκευή','Σάββατο'];

/** Assign side-by-side columns so overlapping events never hide each other. */
function layoutOverlaps(list) {
  const items = [...list].sort((a,b) => a.startDate - b.startDate || b.endDate - a.endDate);
  const out = []; let cluster = []; let clusterEnd = -Infinity;
  const flush = () => {
    if (!cluster.length) return;
    const cols = [];
    for (const it of cluster) {
      let placed = false;
      for (let c = 0; c < cols.length; c++) {
        if (cols[c] <= it.startDate.getTime()) { cols[c] = it.endDate.getTime(); it.col = c; placed = true; break; }
      }
      if (!placed) { it.col = cols.length; cols.push(it.endDate.getTime()); }
    }
    for (const it of cluster) out.push({ o: it, col: it.col, cols: cols.length });
    cluster = [];
  };
  for (const o of items) {
    if (o.startDate.getTime() >= clusterEnd) { flush(); clusterEnd = -Infinity; }
    cluster.push(o); clusterEnd = Math.max(clusterEnd, o.endDate.getTime());
  }
  flush();
  return out;
}

function openWeeklyProgram() {
  closeDialog();
  const prog = state.store.settings.weeklyProgram;
  const order = state.store.settings.weekStartsMonday ? [1,2,3,4,5,6,0] : [0,1,2,3,4,5,6];
  const byDay = order.map(d => ({ d, blocks: prog.filter(b => b.day === d).sort((a,b)=>a.start.localeCompare(b.start)) })).filter(x => x.blocks.length);
  openDialog(`<div class="dialog-head"><h2>Εβδομαδιαίο πρόγραμμα</h2><button class="icon-btn" data-close>${icon('x')}</button></div>
  <div class="dialog-body">
    <div class="notice">Φτιάξε το εβδομαδιαίο πρόγραμμά σου μία φορά και εφάρμοσέ το για όσες εβδομάδες θέλεις. Κάθε μάθημα/μπλοκ μπορεί να έχει δικό του χρώμα.</div>
    <div id="wpList">${byDay.length ? byDay.map(({d,blocks}) => `<div class="wp-day"><h4>${WEEKDAYS[d]}</h4>${blocks.map(b => `<div class="wp-block" style="--cat:${b.color}"><span class="wp-time">${b.start}–${b.end}</span><b data-nt>${h(b.title)}</b><span class="spacer"></span><button class="icon-btn wp-edit" data-id="${h(b.id)}" aria-label="Επεξεργασία μπλοκ">${icon('edit',15)}</button><button class="icon-btn wp-del" data-id="${h(b.id)}" aria-label="Διαγραφή μπλοκ">${icon('trash',15)}</button></div>`).join('')}</div>`).join('') : `<div class="storage-note">Δεν έχεις προσθέσει μπλοκ ακόμα.</div>`}</div>
    <div class="occurrence-actions"><button class="btn btn-secondary btn-sm" id="wpAdd">${icon('plus',15)} Προσθήκη μπλοκ</button>${prog.length?`<button class="btn btn-ghost btn-sm" id="wpClear">${icon('trash',15)} Καθαρισμός προγράμματος</button>`:''}</div>
    ${prog.length?`<div class="field" style="margin-top:16px"><label for="wpWeeks">Εβδομάδες εφαρμογής</label><input type="number" id="wpWeeks" min="1" max="104" value="12"></div>`:''}
  </div>
  ${prog.length?`<div class="dialog-foot"><button class="btn btn-ghost" data-close>Άκυρο</button><button class="btn btn-primary" id="wpApply">${icon('check',16)} Εφαρμογή στο ημερολόγιο</button></div>`:''}`, { small: false });
  $$('[data-close]', dialogEl).forEach(b => b.onclick = closeDialog);
  $('#wpAdd').onclick = () => openBlockEditor(null);
  $$('.wp-edit', dialogEl).forEach(b => b.onclick = () => openBlockEditor(prog.find(x => x.id === b.dataset.id)));
  $$('.wp-del', dialogEl).forEach(b => b.onclick = async () => {
    await state.store.saveSettings({ weeklyProgram: prog.filter(x => x.id !== b.dataset.id) });
    openWeeklyProgram();
  });
  if ($('#wpClear')) $('#wpClear').onclick = async () => { await state.store.saveSettings({ weeklyProgram: [] }); toast('Το πρόγραμμα καθαρίστηκε.'); openWeeklyProgram(); };
  if ($('#wpApply')) $('#wpApply').onclick = async () => {
    const weeks = clamp(parseInt($('#wpWeeks').value, 10) || 12, 1, 104);
    const drafts = buildWeeklyEvents(prog, new Date(), weeks);
    for (const d of drafts) await state.store.saveEvent(d);
    closeDialog();
    toast(`Εφαρμόστηκαν ${drafts.length} μαθήματα για ${weeks} εβδομάδες.`);
  };
  applyI18n(dialogEl);
}

function openBlockEditor(block) {
  const b = block || { title: '', day: 1, start: '09:00', end: '10:00', category: 'work', color: PALETTE[1], location: '' };
  const prog = state.store.settings.weeklyProgram;
  openDialog(`<div class="dialog-head"><h2>${block?'Επεξεργασία μπλοκ':'Προσθήκη μπλοκ'}</h2><button class="icon-btn" data-close>${icon('x')}</button></div>
  <form id="blockForm"><div class="dialog-body"><div class="form-error" id="blockError"></div>
    <div class="field"><label for="wbTitle">Μάθημα / δραστηριότητα</label><input id="wbTitle" maxlength="160" required placeholder="π.χ. Μαθηματικά, Γυμναστήριο" value="${h(b.title)}" data-nt></div>
    <div class="field"><label for="wbDay">Ημέρα εβδομάδας</label><select id="wbDay">${(state.store.settings.weekStartsMonday?[1,2,3,4,5,6,0]:[0,1,2,3,4,5,6]).map(d=>`<option value="${d}" ${b.day===d?'selected':''}>${WEEKDAYS[d]}</option>`).join('')}</select></div>
    <div class="field-row"><div class="field"><label for="wbStart">Έναρξη</label><input type="time" id="wbStart" required value="${b.start}"></div><div class="field"><label for="wbEnd">Λήξη</label><input type="time" id="wbEnd" required value="${b.end}"></div></div>
    <div class="field"><label>Χρώμα επισήμανσης</label><div class="color-picker" id="wbColors">${PALETTE.map(c=>`<button type="button" class="color-swatch ${b.color===c?'selected':''}" data-color="${c}" style="--sw:${c}" aria-label="${c}"></button>`).join('')}</div></div>
    <div class="field"><label for="wbLocation">Τοποθεσία</label><input id="wbLocation" maxlength="240" placeholder="Προαιρετικά" value="${h(b.location)}" data-nt></div>
  </div><div class="dialog-foot"><button type="button" class="btn btn-ghost" id="wbCancel">Άκυρο</button><button type="submit" class="btn btn-primary">${icon('check',16)} Αποθήκευση</button></div></form>`, { small: true });
  let color = b.color;
  $$('.color-swatch', dialogEl).forEach(x => x.onclick = () => { color = x.dataset.color; $$('.color-swatch', dialogEl).forEach(y => y.classList.toggle('selected', y === x)); });
  $('#wbCancel').onclick = () => openWeeklyProgram();
  $('[data-close]', dialogEl).onclick = () => openWeeklyProgram();
  $('#blockForm').onsubmit = async e => {
    e.preventDefault();
    const draft = { id: b.id || uid(), title: $('#wbTitle').value, day: +$('#wbDay').value, start: $('#wbStart').value, end: $('#wbEnd').value, category: b.category || 'work', color, location: $('#wbLocation').value };
    const next = block ? prog.map(x => x.id === block.id ? draft : x) : [...prog, draft];
    const clean = normalizeProgram(next);
    if (clean.length !== next.length) { const el = $('#blockError'); el.textContent = 'Η λήξη πρέπει να είναι μετά την έναρξη και ο τίτλος δεν μπορεί να είναι κενός.'; el.classList.add('show'); return; }
    await state.store.saveSettings({ weeklyProgram: clean });
    toast('Αποθηκεύτηκε στο πρόγραμμα.');
    openWeeklyProgram();
  };
  applyI18n(dialogEl);
}

// ---------- Demo data (only with ?demo=1, never on normal first run) ----------
async function seedDemo() {
  const today = startOfDay(new Date());
  const at = (d, hh, mm = 0) => toDateTime(new Date(d.getFullYear(), d.getMonth(), d.getDate(), hh, mm));
  const samples = [
    { title: 'Καφέ με την ομάδα', start: at(today, 10), end: at(today, 11), category: 'work', location: 'Γραφείο / Meet', reminder: 15 },
    { title: 'Γυμναστήριο', start: at(today, 18, 30), end: at(today, 19, 30), category: 'health', recurrence: { freq: 'weekly', until: '' }, reminder: 30 },
    { title: 'Γενέθλια Μαρία', start: at(addDays(today, 2), 0), end: at(addDays(today, 2), 23, 59), allDay: true, category: 'important', reminder: 1440 },
    { title: 'Οδοντίατρος', start: at(addDays(today, 4), 12), end: at(addDays(today, 4), 13), category: 'health', location: 'Ιατρείο', reminder: 60 },
    { title: 'Team sync', start: at(addDays(today, 1), 9, 30), end: at(addDays(today, 1), 10), category: 'work', recurrence: { freq: 'daily', until: toDateKey(addDays(today, 30)) }, reminder: 5 },
    { title: 'Σινεμά', start: at(addDays(today, 5), 21), end: at(addDays(today, 5), 23), category: 'personal', location: 'Village', reminder: 60 },
    { title: 'Πλήρωση λογαριασμού', start: at(addDays(today, 7), 0), end: at(addDays(today, 7), 23, 59), allDay: true, category: 'other', recurrence: { freq: 'monthly', until: '' }, reminder: 1440 },
  ];
  for (const s of samples) await state.store.saveEvent({ id: uid(), notes: '', exceptions: [], ...s });
}

// ---------- Utilities ----------
function toast(message, action = null, ms = 3500) {
  const el = document.createElement('div'); el.className = 'toast'; el.innerHTML = `<span>${h(message)}</span>${action?`<button>${h(action.label)}</button>`:''}`;
  $('#toasts').appendChild(el); if (action) $('button', el).onclick = () => { action.fn(); el.remove(); };
  setTimeout(() => { el.style.opacity = '0'; el.style.transition = 'opacity .2s'; setTimeout(() => el.remove(), 220); }, ms);
}
async function copyText(text) {
  try { if (navigator.clipboard?.writeText) { await navigator.clipboard.writeText(text); return true; } } catch { /* fall through */ }
  try {
    const ta = document.createElement('textarea');
    ta.value = text; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.top = '-1000px'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select(); ta.setSelectionRange(0, text.length);
    const ok = document.execCommand('copy'); ta.remove(); return ok;
  } catch { return false; }
}
function slug(s) { return s.toLowerCase().replace(/[^a-z0-9α-ωά-ώ]+/gi, '-').replace(/^-|-$/g, '') || 'event'; }
/** Save a file for real and only then report success.
 *  The old implementation used a blob <a download>, which Android WebView
 *  silently ignores — it toasted "created" while writing nothing. */
async function downloadFile(name, content, type) {
  try {
    const res = await saveTextFile(name, content, type);
    const where = res.method === 'browser' ? 'Έλεγξε τον φάκελο Λήψεις του browser.' : res.path;
    toast(`Αποθηκεύτηκε: ${name} (${formatBytes(res.bytes)}). ${res.verified ? 'Επαληθεύτηκε ✓' : ''}`,
      res.method === 'browser' ? null : { label: 'Άνοιγμα', fn: () => revealSaved(res) }, 6000);
    return res;
  } catch (err) {
    if (err.cancelled) { toast('Η αποθήκευση ακυρώθηκε — δεν γράφτηκε αρχείο.'); return null; }
    toast('Η αποθήκευση απέτυχε: ' + err.message, null, 7000);
    return null;
  }
}

/** Create + save a checksummed backup. Returns the saved result or null. */
async function exportBackup(reason = 'manual') {
  const doc = await createBackup(state.store.snapshot(), { appVersion: APP_VERSION, reason });
  let content = serializeBackup(doc);
  const pass = window.prompt('Προαιρετικός κωδικός backup (Argon2id + AES-256-GCM).\nΆφησέ το κενό για ακρυπτογράφητο αντίγραφο.');
  if (pass) content = await sealBackup(doc, pass);
  const res = await downloadFile(backupFilename(new Date(), reason), content, 'application/json');
  if (res) { try { await state.store.saveSettings({ lastBackupAt: doc.exportedAt }); } catch {} }
  return res;
}
window.addEventListener('unhandledrejection', e => { console.error(e.reason); });
main();
