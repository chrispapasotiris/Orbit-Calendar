/* Orbit Calendar — pure domain logic. No DOM, no network, no storage.
 * Local datetime strings ("YYYY-MM-DDTHH:mm") are the canonical event format.
 * Keeping the domain layer pure makes recurrence, migration and ICS testable.
 */
export const APP_VERSION = '1.6.0';
import { normalizeHistory } from './history.js';
export const SCHEMA_VERSION = 1;
export const CATEGORIES = Object.freeze({
  personal: { label: 'Προσωπικά', color: '#7c6cf2', soft: '#eeebff', icon: 'heart' },
  work: { label: 'Εργασία', color: '#2f80ed', soft: '#e7f1ff', icon: 'briefcase' },
  health: { label: 'Υγεία', color: '#16a085', soft: '#e2f7f1', icon: 'activity' },
  important: { label: 'Σημαντικά', color: '#ef6a5b', soft: '#ffebe7', icon: 'star' },
  other: { label: 'Άλλα', color: '#d99122', soft: '#fff3dc', icon: 'circle' },
});
export const REMINDERS = Object.freeze([
  { value: -1, label: 'Χωρίς υπενθύμιση' },
  { value: 0, label: 'Την ώρα του γεγονότος' },
  { value: 5, label: '5 λεπτά πριν' },
  { value: 15, label: '15 λεπτά πριν' },
  { value: 30, label: '30 λεπτά πριν' },
  { value: 60, label: '1 ώρα πριν' },
  { value: 1440, label: '1 ημέρα πριν' },
]);
export const FREQUENCIES = Object.freeze({
  none: 'Χωρίς επανάληψη', daily: 'Κάθε ημέρα', weekly: 'Κάθε εβδομάδα',
  monthly: 'Κάθε μήνα', yearly: 'Κάθε χρόνο',
});
/** Όριο στο «κάθε πόσα». Μεγάλες τιμές θα έκαναν την επέκταση series να αργεί
 *  και θα γέμιζαν backup/sync με παράλογες τιμές. 1..999 καλύπτει κάθε χρήση. */
export const MAX_INTERVAL = 999;
export const INTERVAL_UNITS = Object.freeze({ daily: 'ημέρες', weekly: 'εβδομάδες', monthly: 'μήνες', yearly: 'χρόνια' });
/** Έγκυρο interval ή 1. Δέχεται και string από παλιά/εισαγμένα αρχεία. */
export function normalizeInterval(value) {
  const n = Math.floor(Number(value));
  if (!Number.isFinite(n) || n < 1) return 1;
  return Math.min(n, MAX_INTERVAL);
}
/** Περιγραφή στα ελληνικά: «Κάθε 4 μήνες», «Κάθε ημέρα». */
export function describeRecurrence(rec, lang = 'el') {
  const freq = rec?.freq || 'none';
  if (freq === 'none') return FREQUENCIES.none;
  const n = normalizeInterval(rec?.interval);
  if (n === 1) return FREQUENCIES[freq];
  const one = { daily: { el: 'ημέρα', en: 'day' }, weekly: { el: 'εβδομάδα', en: 'week' }, monthly: { el: 'μήνα', en: 'month' }, yearly: { el: 'χρόνο', en: 'year' } };
  const many = { daily: { el: 'ημέρες', en: 'days' }, weekly: { el: 'εβδομάδες', en: 'weeks' }, monthly: { el: 'μήνες', en: 'months' }, yearly: { el: 'χρόνια', en: 'years' } };
  const unit = (n === 1 ? one : many)[freq]?.[lang === 'en' ? 'en' : 'el'] || '';
  return lang === 'en' ? `Every ${n} ${unit}` : `Κάθε ${n} ${unit}`;
}

let LOCALE = 'el-GR';
export const LANGUAGES = Object.freeze({ el: 'el-GR', en: 'en-GB' });
export function setLocale(lang) { LOCALE = LANGUAGES[lang] || LANGUAGES.el; return LOCALE; }
export function getLocale() { return LOCALE; }

/** Highlight palette used by events and the weekly programme. */
export const PALETTE = Object.freeze([
  '#7c6cf2', '#2f80ed', '#16a085', '#d99122', '#ef6a5b',
  '#c2559d', '#0f9b9b', '#6b7a8f', '#8b5cf6', '#e0703a',
]);
export const isHexColor = v => typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v);

export const pad = n => String(n).padStart(2, '0');
export function toDateKey(d) { return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }
export function toDateTime(d) { return `${toDateKey(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`; }
export function parseLocal(value) {
  if (typeof value !== 'string') return new Date(NaN);
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?$/.exec(value);
  if (!m) return new Date(NaN);
  const d = new Date(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0), 0, 0);
  // Reject overflowing dates such as 2026-02-31 rather than silently normalizing.
  if (d.getFullYear() !== +m[1] || d.getMonth() !== +m[2] - 1 || d.getDate() !== +m[3]) return new Date(NaN);
  return d;
}
export function addDays(d, n) { const x = new Date(d); x.setDate(x.getDate() + n); return x; }
export function startOfDay(d) { return new Date(d.getFullYear(), d.getMonth(), d.getDate()); }
export function endOfDay(d) { return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999); }
export function startOfWeek(d, weekStartsMonday = true) {
  const x = startOfDay(d); const shift = weekStartsMonday ? (x.getDay() + 6) % 7 : x.getDay();
  return addDays(x, -shift);
}
export function monthGrid(anchor, weekStartsMonday = true) {
  const first = new Date(anchor.getFullYear(), anchor.getMonth(), 1);
  const start = startOfWeek(first, weekStartsMonday);
  return Array.from({ length: 42 }, (_, i) => addDays(start, i));
}
export function sameDay(a, b) { return toDateKey(a) === toDateKey(b); }
export function minutesOfDay(d) { return d.getHours() * 60 + d.getMinutes(); }
export function clamp(n, lo, hi) { return Math.min(hi, Math.max(lo, n)); }
export function uid() {
  if (globalThis.crypto?.randomUUID) return crypto.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
}
export function escapeHTML(value = '') {
  return String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

/** Add calendar months without spilling into the next month (Jan 31 + 1m -> skip Feb). */
export function addMonthsClamped(d, months) {
  const day = d.getDate();
  const target = new Date(d.getFullYear(), d.getMonth() + months, 1, d.getHours(), d.getMinutes());
  const last = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
  if (day > last) return null;
  target.setDate(day); return target;
}

/** Expand an event into occurrences intersecting [rangeStart, rangeEnd].
 * Supports none/daily/weekly/monthly/yearly, optional inclusive until date,
 * and per-occurrence exceptions. Bounded iteration protects against bad data.
 */
export function expandEvent(event, rangeStart, rangeEnd, limit = 2000) {
  if (!event || event.deleted) return [];
  const baseStart = parseLocal(event.start);
  const baseEnd = parseLocal(event.end || event.start);
  if (isNaN(baseStart) || isNaN(baseEnd)) return [];
  const duration = Math.max(0, baseEnd.getTime() - baseStart.getTime());
  const freq = event.recurrence?.freq || 'none';
  const step = normalizeInterval(event.recurrence?.interval);
  const until = event.recurrence?.until ? endOfDay(parseLocal(event.recurrence.until)) : null;
  const exceptions = new Set(event.exceptions || []);
  const out = [];
  const rangeStartTime = startOfDay(rangeStart).getTime();
  const rangeEndTime = endOfDay(rangeEnd).getTime();
  const hardEnd = until && until.getTime() < rangeEndTime ? until.getTime() : rangeEndTime;
  const maxIterations = 20000;
  // Κάθε εμφάνιση υπολογίζεται από το ΑΡΧΙΚΟ γεγονός + index*βήμα, όχι από την
  // προηγούμενη εμφάνιση. Έτσι το «κάθε 4 μήνες» μένει σταθερό (Ιαν→Μάι→Σεπ)
  // ακόμα κι όταν ένας μήνας παραλειφθεί επειδή δεν έχει την ημέρα (31 Σεπ).
  // Αν μετατοπίζαμε στον επόμενο μήνα, η σειρά θα «ξέφευγε» μόνιμα.
  const anchorMonth = baseStart.getFullYear() * 12 + baseStart.getMonth();
  const anchorYear = baseStart.getFullYear();
  const day = baseStart.getDate();
  const month = baseStart.getMonth();
  for (let index = 0; index < maxIterations && out.length < limit; index++) {
    const steps = index * step;
    let occStart;
    if (freq === 'none') occStart = new Date(baseStart);
    else if (freq === 'daily') occStart = addDays(baseStart, steps);
    else if (freq === 'weekly') occStart = addDays(baseStart, 7 * steps);
    else if (freq === 'monthly') {
      const m = anchorMonth + steps;
      occStart = new Date(Math.floor(m / 12), m % 12, day, baseStart.getHours(), baseStart.getMinutes());
      // Ο μήνας δεν έχει αυτή την ημέρα -> η εμφάνιση παραλείπεται (όχι μετατόπιση).
      if (occStart.getDate() !== day) continue;
    } else if (freq === 'yearly') {
      occStart = new Date(anchorYear + steps, month, day, baseStart.getHours(), baseStart.getMinutes());
      // 29 Φεβ σε μη δίσεκτο έτος -> παράλειψη.
      if (occStart.getDate() !== day || occStart.getMonth() !== month) continue;
    } else break;
    if (isNaN(occStart)) break;
    const occEnd = new Date(occStart.getTime() + duration);
    if (occStart.getTime() > hardEnd) break;
    if (occEnd.getTime() >= rangeStartTime && occStart.getTime() <= rangeEndTime && !exceptions.has(toDateTime(occStart))) {
      out.push(makeOccurrence(event, occStart, occEnd));
    }
    if (freq === 'none') break;
  }
  return out;
}
function makeOccurrence(event, start, end) {
  return { ...event, occurrenceId: `${event.id}@${toDateTime(start)}`, occurrenceStart: toDateTime(start), occurrenceEnd: toDateTime(end), start: toDateTime(start), end: toDateTime(end), startDate: start, endDate: end };
}
export function expandEvents(events, start, end) {
  return events.flatMap(e => expandEvent(e, start, end)).sort((a, b) => a.startDate - b.startDate || (b.allDay - a.allDay) || a.title.localeCompare(b.title, LOCALE));
}
export function eventsForDay(events, day) { return expandEvents(events, startOfDay(day), endOfDay(day)); }
export function nextOccurrence(event, from = new Date()) {
  const iv = normalizeInterval(event.recurrence?.interval);
  const stepDays = { daily: 1, weekly: 7, monthly: 31, yearly: 366 }[event.recurrence?.freq] || 0;
  const horizon = addDays(from, 370 + stepDays * iv * 2);
  return expandEvent(event, startOfDay(from), horizon).find(o => o.endDate >= from) || null;
}

const isValidStamp = v => typeof v === 'string' && !isNaN(new Date(v).getTime());

/** Normalize + validate persisted/imported events. Throws on invalid records. */
/** Missing timestamps compare as epoch, never as "now", so stamp-less imports cannot win. */
export const EPOCH_ISO = '1970-01-01T00:00:00.000Z';
export function normalizeEvent(input) {
  if (!input || typeof input !== 'object') throw new Error('Μη έγκυρο γεγονός.');
  const title = String(input.title ?? '').trim().slice(0, 160);
  if (!title) throw new Error('Το γεγονός χρειάζεται τίτλο.');
  const start = parseLocal(input.start); const end = parseLocal(input.end || input.start);
  if (isNaN(start) || isNaN(end)) throw new Error('Μη έγκυρη ημερομηνία/ώρα.');
  if (end < start) throw new Error('Η λήξη δεν μπορεί να είναι πριν την έναρξη.');
  const freq = input.recurrence?.freq || 'none';
  if (!(freq in FREQUENCIES)) throw new Error('Άγνωστος τύπος επανάληψης.');
  const interval = normalizeInterval(input.recurrence?.interval);
  let until = input.recurrence?.until || '';
  if (until) { const u = parseLocal(until); if (isNaN(u) || u < startOfDay(start)) throw new Error('Μη έγκυρη ημερομηνία λήξης επανάληψης.'); until = toDateKey(u); }
  const reminder = Number(input.reminder ?? -1);
  return {
    id: String(input.id || uid()), title, start: toDateTime(start), end: toDateTime(end),
    allDay: !!input.allDay, category: CATEGORIES[input.category] ? input.category : 'personal',
    location: String(input.location ?? '').slice(0, 240), notes: String(input.notes ?? '').slice(0, 4000),
    recurrence: { freq, until, interval }, reminder: REMINDERS.some(r => r.value === reminder) ? reminder : -1,
    exceptions: Array.isArray(input.exceptions) ? input.exceptions.filter(x => typeof x === 'string').slice(0, 5000) : [],
    color: isHexColor(input.color) ? input.color.toLowerCase() : '',
    createdAt: isValidStamp(input.createdAt) ? input.createdAt : EPOCH_ISO,
    updatedAt: isValidStamp(input.updatedAt) ? input.updatedAt : EPOCH_ISO, deleted: !!input.deleted,
  };
}
/** Built-in alert sounds. 'custom' is only valid when a user file is imported. */
export const SOUND_IDS = Object.freeze(['chime','ping','drop','bell','soft','double','rise','marimba','pulse','sweep']);
export const SOUND_LABELS = Object.freeze({
  chime: 'Chime (προεπιλογή)', ping: 'Ping', drop: 'Drop', bell: 'Bell', soft: 'Soft',
  double: 'Double', rise: 'Rise', marimba: 'Marimba', pulse: 'Pulse', sweep: 'Sweep',
  custom: 'Δικός μου ήχος', silent: 'Σιωπηλό',
});
const MAX_CUSTOM_SOUND = 700 * 1024; // keep settings small enough for localStorage
export function normalizeCustomSound(input) {
  if (!input || typeof input !== 'object') return null;
  const data = String(input.data || '');
  if (!/^data:audio\/(wav|mpeg|mp3|ogg|webm|mp4|x-m4a|aac);base64,[A-Za-z0-9+/=]+$/.test(data)) return null;
  if (data.length > MAX_CUSTOM_SOUND) return null;
  return { name: String(input.name || 'custom').slice(0, 80), data };
}

export const DEFAULT_SETTINGS = Object.freeze({
  theme: 'auto', weekStartsMonday: true, hour12: false, defaultReminder: 15,
  notifications: false, showWeekNumbers: false, lastView: 'month', dismissedReminders: {},
  language: 'el', weeklyProgram: [],
  notificationSound: 'chime', soundEnabled: true, customSound: null,
  lastBackupAt: null,
  // Προαιρετικό ιστορικό τίτλων για προτάσεις. Σβηστό από προεπιλογή.
  titleHistoryEnabled: false, titleHistory: [],
});
export function normalizeSettings(input = {}) {
  const s = { ...DEFAULT_SETTINGS, ...input };
  if (!['auto', 'light', 'dark'].includes(s.theme)) s.theme = 'auto';
  if (!['month', 'week', 'day', 'agenda'].includes(s.lastView)) s.lastView = 'month';
  s.hour12 = !!s.hour12; s.weekStartsMonday = !!s.weekStartsMonday; s.showWeekNumbers = !!s.showWeekNumbers;
  s.defaultReminder = REMINDERS.some(r => r.value === Number(s.defaultReminder)) ? Number(s.defaultReminder) : 15;
  s.dismissedReminders = s.dismissedReminders && typeof s.dismissedReminders === 'object' ? s.dismissedReminders : {};
  s.language = ['el','en'].includes(s.language) ? s.language : 'el';
  s.weeklyProgram = normalizeProgram(s.weeklyProgram);
  s.soundEnabled = s.soundEnabled !== false;
  s.notificationSound = SOUND_IDS.includes(s.notificationSound) ? s.notificationSound : (s.notificationSound === 'custom' && s.customSound ? 'custom' : 'chime');
  s.customSound = normalizeCustomSound(s.customSound);
  if (s.notificationSound === 'custom' && !s.customSound) s.notificationSound = 'chime';
  // Only an ISO timestamp is accepted; anything else is discarded.
  s.lastBackupAt = typeof s.lastBackupAt === 'string' && !Number.isNaN(Date.parse(s.lastBackupAt)) ? s.lastBackupAt : null;
  // Το ιστορικό τίτλων είναι opt-in. Όταν είναι κλειστό δεν κρατάμε τίποτα,
  // ώστε το «κλείσιμο» να σημαίνει πραγματικά «δεν υπάρχει αρχείο».
  s.titleHistoryEnabled = !!s.titleHistoryEnabled;
  s.titleHistory = s.titleHistoryEnabled ? normalizeHistory(s.titleHistory) : [];
  return s;
}

export function formatTime(d, hour12 = false) {
  return new Intl.DateTimeFormat(LOCALE, { hour: '2-digit', minute: '2-digit', hour12 }).format(d);
}
export function formatDayLong(d) { return new Intl.DateTimeFormat(LOCALE, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(d); }
export function formatMonth(d) { return new Intl.DateTimeFormat(LOCALE, { month: 'long', year: 'numeric' }).format(d); }
export function relativeDay(d, now = new Date()) {
  const diff = Math.round((startOfDay(d) - startOfDay(now)) / 86400000);
  const words = LOCALE === 'en-GB' ? ['Today','Tomorrow','Yesterday'] : ['Σήμερα','Αύριο','Χθες'];
  if (diff === 0) return words[0]; if (diff === 1) return words[1]; if (diff === -1) return words[2];
  return new Intl.DateTimeFormat(LOCALE, { weekday: 'short', day: 'numeric', month: 'short' }).format(d);
}

// ---------- ICS (RFC 5545 subset) ----------
const icsEscape = s => String(s ?? '').replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/;/g, '\\;').replace(/,/g, '\\,');
const icsUnescape = s => String(s ?? '').replace(/\\n/gi, '\n').replace(/\\,/g, ',').replace(/\\;/g, ';').replace(/\\\\/g, '\\');
function foldLine(line) {
  // Fold at 74 UTF-8 bytes without splitting code points.
  const encoder = new TextEncoder(); const parts = []; let current = ''; let bytes = 0;
  for (const ch of line) { const size = encoder.encode(ch).length; if (bytes + size > 74) { parts.push(current); current = ' ' + ch; bytes = 1 + size; } else { current += ch; bytes += size; } }
  parts.push(current); return parts.join('\r\n');
}
function icsLocal(value) { return value.replace(/[-:]/g, '') + '00'; }
export function exportICS(events, calendarName = 'Orbit Calendar') {
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Orbit//Orbit Calendar//EL', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', `X-WR-CALNAME:${icsEscape(calendarName)}`];
  for (const raw of events) {
    const e = normalizeEvent(raw); const s = parseLocal(e.start); const en = parseLocal(e.end);
    lines.push('BEGIN:VEVENT', `UID:${e.id}@orbit.calendar`, `DTSTAMP:${stamp}`, `SUMMARY:${icsEscape(e.title)}`);
    if (e.allDay) { lines.push(`DTSTART;VALUE=DATE:${toDateKey(s).replace(/-/g, '')}`, `DTEND;VALUE=DATE:${toDateKey(addDays(en, 1)).replace(/-/g, '')}`); }
    else { lines.push(`DTSTART:${icsLocal(e.start)}`, `DTEND:${icsLocal(e.end)}`); }
    if (e.location) lines.push(`LOCATION:${icsEscape(e.location)}`);
    if (e.notes) lines.push(`DESCRIPTION:${icsEscape(e.notes)}`);
    if (e.recurrence.freq !== 'none') {
      let rule = `RRULE:FREQ=${e.recurrence.freq.toUpperCase()}`;
      if (e.recurrence.interval > 1) rule += `;INTERVAL=${e.recurrence.interval}`;
      if (e.recurrence.until) rule += `;UNTIL=${e.recurrence.until.replace(/-/g, '')}T235959`;
      lines.push(rule);
    }
    for (const ex of e.exceptions) lines.push(`EXDATE:${icsLocal(ex)}`);
    if (e.reminder >= 0) lines.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${icsEscape(e.title)}`, e.reminder === 0 ? 'TRIGGER:PT0S' : `TRIGGER:-PT${e.reminder}M`, 'END:VALARM');
    lines.push('END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.map(foldLine).join('\r\n') + '\r\n';
}
/** Imported TRIGGER minutes map to the closest supported reminder preset. */
const clampReminder = m => { const vals = REMINDERS.map(r => r.value).filter(v => v >= 0 && v <= m); return vals.length ? Math.max(...vals) : 0; };
export function importICS(text) {
  const unfolded = String(text).replace(/\r?\n[ \t]/g, '');
  const lines = unfolded.split(/\r?\n/); const events = []; let cur = null; let inAlarm = false; let trigger = null;
  const parseICSDate = (value, isDate) => {
    const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/.exec(value.trim());
    if (!m) return null;
    if (m[7]) { const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0))); return toDateTime(d); }
    return `${m[1]}-${m[2]}-${m[3]}T${m[4] || '00'}:${m[5] || '00'}`;
  };
  for (const line of lines) {
    if (line === 'BEGIN:VEVENT') { cur = { id: uid(), title: '', start: '', end: '', allDay: false, category: 'other', location: '', notes: '', recurrence: { freq: 'none', until: '' }, reminder: -1, exceptions: [] }; inAlarm = false; trigger = null; continue; }
    if (line === 'END:VEVENT') { if (cur) { if (trigger !== null) cur.reminder = clampReminder(trigger); try { events.push(normalizeEvent(cur)); } catch { /* skip invalid */ } } cur = null; continue; }
    if (!cur) continue;
    if (line === 'BEGIN:VALARM') { inAlarm = true; continue; } if (line === 'END:VALARM') { inAlarm = false; continue; }
    const idx = line.indexOf(':'); if (idx < 0) continue;
    const left = line.slice(0, idx); const value = line.slice(idx + 1); const [prop, ...params] = left.split(';');
    const isDate = params.some(p => /^VALUE=DATE$/i.test(p));
    if (inAlarm && prop === 'TRIGGER') { const m = /^-?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?)?$/.exec(value); if (m) trigger = (+(m[1] || 0)) * 10080 + (+(m[2] || 0)) * 1440 + (+(m[3] || 0)) * 60 + (+(m[4] || 0)); continue; }
    if (inAlarm) continue; // ignore alarm DESCRIPTION/ACTION etc. so they don't overwrite event fields
    switch (prop) {
      case 'SUMMARY': cur.title = icsUnescape(value); break;
      case 'DESCRIPTION': cur.notes = icsUnescape(value); break;
      case 'LOCATION': cur.location = icsUnescape(value); break;
      case 'DTSTART': cur.start = parseICSDate(value, isDate); cur.allDay = isDate; break;
      case 'DTEND': cur.end = parseICSDate(value, isDate); if (isDate && cur.end) cur.end = toDateTime(addDays(parseLocal(cur.end), -1)); break;
      case 'RRULE': { const freq = /FREQ=(DAILY|WEEKLY|MONTHLY|YEARLY)/i.exec(value)?.[1]?.toLowerCase() || 'none'; const until = /UNTIL=(\d{8})/.exec(value)?.[1]; const interval = normalizeInterval(/INTERVAL=(\d+)/i.exec(value)?.[1]); cur.recurrence = { freq, interval, until: until ? `${until.slice(0,4)}-${until.slice(4,6)}-${until.slice(6,8)}` : '' }; break; }
      case 'EXDATE': { for (const part of value.split(',')) { const v = parseICSDate(part, false); if (v) cur.exceptions.push(v); } break; }
    }
  }
  return events;
}

export function validateBackup(data) {
  if (!data || typeof data !== 'object' || !Array.isArray(data.events)) throw new Error('Το αρχείο δεν είναι έγκυρο backup του Orbit.');
  if (data.events.length > 20000) throw new Error('Το backup περιέχει υπερβολικά πολλά γεγονότα.');
  if (data.schemaVersion > SCHEMA_VERSION) throw new Error('Το backup είναι από νεότερη έκδοση. Κάνε πρώτα ενημέρωση της εφαρμογής.');
  const events = data.events.map(normalizeEvent);
  const ids = new Set(); for (const e of events) { if (ids.has(e.id)) throw new Error('Το backup περιέχει διπλότυπα γεγονότα.'); ids.add(e.id); }
  return { schemaVersion: SCHEMA_VERSION, events, settings: normalizeSettings(data.settings || {}), ...(Array.isArray(data.tombstones) ? { tombstones: data.tombstones.filter(t => t && t.id).map(t => ({ id: String(t.id), updatedAt: isValidStamp(t.updatedAt) ? t.updatedAt : EPOCH_ISO, deleted: true })) } : {}) };
}
export function compareVersions(a, b) {
  const pa = String(a).split('.').map(Number), pb = String(b).split('.').map(Number);
  for (let i = 0; i < 3; i++) { const d = (pa[i] || 0) - (pb[i] || 0); if (d) return Math.sign(d); }
  return 0;
}


// ---------- Weekly programme (reusable timetable template) ----------
const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;
export const isTimeOfDay = v => typeof v === 'string' && TIME_RE.test(v);

/** Sanitize a stored/imported programme. Invalid blocks are dropped, never thrown. */
export function normalizeProgram(input) {
  if (!Array.isArray(input)) return [];
  const out = [];
  for (const b of input.slice(0, 200)) {
    if (!b || typeof b !== 'object') continue;
    const title = String(b.title ?? '').trim().slice(0, 160);
    const day = Number(b.day);
    if (!title || !Number.isInteger(day) || day < 0 || day > 6) continue;
    if (!isTimeOfDay(b.start) || !isTimeOfDay(b.end)) continue;
    if (b.end <= b.start) continue;
    out.push({
      id: String(b.id || uid()), title, day, start: b.start, end: b.end,
      category: CATEGORIES[b.category] ? b.category : 'work',
      color: isHexColor(b.color) ? b.color.toLowerCase() : (CATEGORIES[b.category]?.color || CATEGORIES.work.color),
      location: String(b.location ?? '').slice(0, 240),
    });
  }
  return out;
}

/** Turn programme blocks into concrete weekly recurring events.
 *  `from` is the anchor date; the first occurrence is the next matching weekday.
 *  Pure: returns event drafts, writes nothing. */
export function buildWeeklyEvents(program, from = new Date(), weeks = 12) {
  const blocks = normalizeProgram(program);
  const n = Number.isFinite(Number(weeks)) ? Math.floor(Number(weeks)) : 12;
  const count = clamp(n, 1, 104);
  const base = startOfDay(from);
  return blocks.map(b => {
    const shift = (b.day - base.getDay() + 7) % 7;
    const first = addDays(base, shift);
    const last = addDays(first, 7 * (count - 1));
    return {
      id: uid(), title: b.title,
      start: `${toDateKey(first)}T${b.start}`, end: `${toDateKey(first)}T${b.end}`,
      allDay: false, category: b.category, color: b.color, location: b.location, notes: '',
      recurrence: { freq: 'weekly', until: toDateKey(last) }, reminder: -1, exceptions: [],
    };
  });
}
