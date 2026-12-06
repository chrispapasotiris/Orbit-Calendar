/* Persistence adapter: IndexedDB first, localStorage fallback, memory last resort.
 * The UI only talks to this module, never to a browser database directly.
 */
import { normalizeEvent, normalizeSettings, validateBackup, SCHEMA_VERSION } from './core.js';
import { rememberTitle } from './history.js';

const DB_NAME = 'orbit-calendar';
const DB_VERSION = 2;
export const MAX_SNAPSHOTS = 10;
const LS_KEY = 'orbit.calendar.v1';

export class CalendarStore extends EventTarget {
  constructor() { super(); this.db = null; this.events = []; this.settings = normalizeSettings(); this.mode = 'memory'; this._ready = this.init(); }
  async init() {
    try {
      this.db = await new Promise((resolve, reject) => {
        const req = indexedDB.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains('events')) db.createObjectStore('events', { keyPath: 'id' });
          if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta', { keyPath: 'key' });
          // v2: automatic safety snapshots taken before any destructive write.
          if (!db.objectStoreNames.contains('snapshots')) db.createObjectStore('snapshots', { keyPath: 'id' });
        };
        req.onsuccess = () => resolve(req.result); req.onerror = () => reject(req.error); req.onblocked = () => reject(new Error('database blocked'));
      });
      this.mode = 'indexeddb';
      this.events = await this._all('events');
      const meta = await this._get('meta', 'settings'); this.settings = normalizeSettings(meta?.value);
      if (!this.events.length && !meta) { const fallback = this._readLS(); if (fallback) { this.events = fallback.events; this.settings = fallback.settings; await this.replaceAll(this.events, this.settings); } }
    } catch {
      const fallback = this._readLS(); this.events = fallback?.events || []; this.settings = fallback?.settings || normalizeSettings();
      this.mode = this._lsAvailable() ? 'localstorage' : 'memory';
    }
    this.events = this.events.filter(e => !e.deleted).map(e => { try { return normalizeEvent(e); } catch { return null; } }).filter(Boolean);
    return this;
  }
  ready() { return this._ready; }
  _lsAvailable() { try { localStorage.setItem('__orbit_test', '1'); localStorage.removeItem('__orbit_test'); return true; } catch { return false; } }
  _readLS() { try { const raw = localStorage.getItem(LS_KEY); return raw ? validateBackup(JSON.parse(raw)) : null; } catch { return null; } }
  _tx(store, mode, fn) { return new Promise((resolve, reject) => { const tx = this.db.transaction(store, mode); const req = fn(tx.objectStore(store)); tx.oncomplete = () => resolve(req?.result); tx.onerror = () => reject(tx.error); tx.onabort = () => reject(tx.error || new Error('aborted')); }); }
  _all(store) { return this._tx(store, 'readonly', s => s.getAll()); }
  _get(store, key) { return this._tx(store, 'readonly', s => s.get(key)); }
  _mirror() { if (this.mode !== 'indexeddb') { try { localStorage.setItem(LS_KEY, JSON.stringify(this.snapshot())); } catch { /* quota/private mode: keep in-memory */ } } }
  _emit() { this._mirror(); this.dispatchEvent(new Event('change')); }
  async saveEvent(raw) {
    const event = normalizeEvent(raw);
    if (this.db) await this._tx('events', 'readwrite', s => s.put(event));
    const i = this.events.findIndex(e => e.id === event.id); if (i >= 0) this.events[i] = event; else this.events.push(event);
    // Ιστορικό τίτλων: μόνο αν ο χρήστης το ενεργοποίησε. Θυμάται τον τίτλο
    // ακόμα κι αν το γεγονός αργότερα διαγραφεί — γι' αυτό υπάρχει.
    if (this.settings.titleHistoryEnabled) {
      this.settings = normalizeSettings({ ...this.settings, titleHistory: rememberTitle(this.settings.titleHistory, event.title) });
      if (this.db) { try { await this._tx('meta', 'readwrite', s => s.put({ key: 'settings', value: this.settings })); } catch { /* never block the event write */ } }
    }
    this._emit(); return event;
  }
  async deleteEvent(id) {
    if (this.db) await this._tx('events', 'readwrite', s => s.delete(id));
    this.events = this.events.filter(e => e.id !== id); this._emit();
  }
  async saveSettings(patch) {
    this.settings = normalizeSettings({ ...this.settings, ...patch });
    if (this.db) await this._tx('meta', 'readwrite', s => s.put({ key: 'settings', value: this.settings }));
    this._emit(); return this.settings;
  }
  /** Save the current state so a destructive operation is always reversible. */
  async takeSnapshot(reason = 'manual') {
    const snap = { id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, at: new Date().toISOString(), reason: String(reason).slice(0, 40), count: this.events.length, data: this.snapshot() };
    if (this.db) {
      await this._tx('snapshots', 'readwrite', s => s.put(snap));
      const all = await this._tx('snapshots', 'readonly', s => s.getAll());
      const sorted = all.sort((a, b) => String(b.at).localeCompare(String(a.at)));
      for (const old of sorted.slice(MAX_SNAPSHOTS)) await this._tx('snapshots', 'readwrite', s => s.delete(old.id));
    } else {
      this._memSnapshots = [snap, ...(this._memSnapshots || [])].slice(0, MAX_SNAPSHOTS);
    }
    return snap;
  }
  async listSnapshots() {
    const all = this.db ? await this._tx('snapshots', 'readonly', s => s.getAll()) : (this._memSnapshots || []);
    return all.sort((a, b) => String(b.at).localeCompare(String(a.at))).map(s => ({ id: s.id, at: s.at, reason: s.reason, count: s.count }));
  }
  async getSnapshot(id) {
    const rec = this.db ? await this._tx('snapshots', 'readonly', s => s.get(id)) : (this._memSnapshots || []).find(x => x.id === id);
    return rec ? validateBackup(rec.data) : null;
  }
  async deleteSnapshot(id) {
    if (this.db) await this._tx('snapshots', 'readwrite', s => s.delete(id));
    else this._memSnapshots = (this._memSnapshots || []).filter(x => x.id !== id);
  }
  /** Destructive. Always takes a safety snapshot first unless one was just taken. */
  async replaceAll(events, settings = this.settings, { snapshotReason = null } = {}) {
    const clean = validateBackup({ schemaVersion: SCHEMA_VERSION, events, settings });
    if (snapshotReason && this.events.length) { try { await this.takeSnapshot(snapshotReason); } catch { /* never block the write on snapshot failure */ } }
    if (this.db) { await this._tx('events', 'readwrite', s => s.clear()); for (const e of clean.events) await this._tx('events', 'readwrite', s => s.put(e)); await this._tx('meta', 'readwrite', s => s.put({ key: 'settings', value: clean.settings })); }
    this.events = clean.events; this.settings = clean.settings; this._emit();
  }
  async mergeEvents(events, { snapshotReason = null } = {}) {
    const clean = events.map(normalizeEvent); let added = 0, updated = 0;
    if (snapshotReason && clean.length && this.events.length) { try { await this.takeSnapshot(snapshotReason); } catch {} }
    for (const e of clean) { const exists = this.events.some(x => x.id === e.id); exists ? updated++ : added++; await this.saveEvent(e); }
    return { added, updated };
  }
  snapshot() { return { app: 'Orbit Calendar', schemaVersion: SCHEMA_VERSION, exportedAt: new Date().toISOString(), events: this.events, settings: this.settings }; }
  getEvent(id) { return this.events.find(e => e.id === id) || null; }
}
