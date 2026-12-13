/* Persistence adapter: IndexedDB first, localStorage fallback, memory last resort.
 * The UI only talks to this module, never to a browser database directly.
 * 1.5.6: tombstones (soft-delete) so sync cannot resurrect deletions; atomic
 * replaceAll; snapshot failure refuses destructive writes; quarantine for
 * unreadable records instead of silent loss; single change emit per batch.
 * 1.5.7: durability — deleteEvent writes event-delete + tombstone in ONE transaction
 * and REFUSES (throws) on failure, so a deletion never lives only in memory.
 * Quarantine gains a recovery path (list/restore/discard/export). TTL trade-off documented.
 */
import { normalizeEvent, normalizeSettings, validateBackup, SCHEMA_VERSION } from './core.js';
import { rememberTitle } from './history.js';
import { planMerge } from './sync.js';

const DB_NAME = 'orbit-calendar';
const DB_VERSION = 3;
export const MAX_SNAPSHOTS = 10;
// Trade-off (documented): a device offline > 90 days may resurrect deletions whose
// tombstone expired. Bounded growth wins over unbounded tombstone retention.
export const TOMBSTONE_TTL_DAYS = 90;
const LS_KEY = 'orbit.calendar.v1';
const stamp = e => new Date(e && e.updatedAt ? e.updatedAt : 0).getTime() || 0;

export class CalendarStore extends EventTarget {
  constructor() { super(); this.db = null; this.events = []; this.settings = normalizeSettings(); this.mode = 'memory'; this.tombstones = new Map(); this.quarantined = []; this._ready = this.init(); }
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
          // v3: soft-delete tombstones + quarantine of unreadable records.
          if (!db.objectStoreNames.contains('tombstones')) db.createObjectStore('tombstones', { keyPath: 'id' });
          if (!db.objectStoreNames.contains('quarantine')) db.createObjectStore('quarantine', { keyPath: 'id', autoIncrement: true });
        };
        req.onsuccess = () => resolve(req.result); req.onerror = () => reject(req.error); req.onblocked = () => reject(new Error('database blocked'));
      });
      this.mode = 'indexeddb';
      this.events = await this._all('events');
      this.quarantined = await this._all('quarantine');
      for (const t of await this._all('tombstones')) this.tombstones.set(t.id, t);
      const meta = await this._get('meta', 'settings'); this.settings = normalizeSettings(meta?.value);
      if (!this.events.length && !meta) { const fallback = this._readLS(); if (fallback) { this.events = fallback.events; this.settings = fallback.settings; await this.replaceAll(this.events, this.settings); } }
    } catch {
      const fallback = this._readLS(); this.events = fallback?.events || []; this.settings = fallback?.settings || normalizeSettings();
      this.mode = this._lsAvailable() ? 'localstorage' : 'memory';
    }
    // Quarantine unreadable records instead of deleting them silently.
    const good = [];
    for (const e of this.events.filter(x => !x.deleted)) {
      try { good.push(normalizeEvent(e)); }
      catch {
        const at = new Date().toISOString();
        let id;
        if (this.db) { try { id = await this._tx('quarantine', 'readwrite', s => s.add({ raw: e, at })); } catch { id = this.quarantined.length; } }
        else id = this.quarantined.length;
        this.quarantined.push({ id, at, raw: e });
      }
    }
    this.events = good;
    this._gcTombstones();
    try { if (typeof navigator !== 'undefined' && navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch { /* unsupported */ }
    return this;
  }
  ready() { return this._ready; }
  _lsAvailable() { try { localStorage.setItem('__orbit_test', '1'); localStorage.removeItem('__orbit_test'); return true; } catch { return false; } }
  _readLS() { try { const raw = localStorage.getItem(LS_KEY); return raw ? validateBackup(JSON.parse(raw)) : null; } catch { return null; } }
  _tx(store, mode, fn) { return new Promise((resolve, reject) => { const tx = this.db.transaction(store, mode); const req = fn(tx.objectStore(store)); tx.oncomplete = () => resolve(req?.result); tx.onerror = () => reject(tx.error); tx.onabort = () => reject(tx.error || new Error('aborted')); }); }
  /** One transaction spanning several stores: all-or-nothing. */
  _txAll(stores, mode, fn) { return new Promise((resolve, reject) => { const tx = this.db.transaction(stores, mode); fn(tx); tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error); tx.onabort = () => reject(tx.error || new Error('aborted')); }); }
  _all(store) { return this._tx(store, 'readonly', s => s.getAll()); }
  _get(store, key) { return this._tx(store, 'readonly', s => s.get(key)); }
  // Mirror in every mode so the localStorage fallback is never stale; quota errors are non-fatal.
  _mirror() { try { localStorage.setItem(LS_KEY, JSON.stringify(this.snapshot())); } catch { /* quota/private mode: keep in-memory */ } }
  _emit() { this._mirror(); this.dispatchEvent(new Event('change')); }
  _gcTombstones() {
    const cutoff = Date.now() - TOMBSTONE_TTL_DAYS * 86400000;
    for (const [id, t] of this.tombstones) if (stamp(t) < cutoff) this.tombstones.delete(id);
  }
  async saveEvent(raw, { touch = true } = {}) {
    const now = new Date().toISOString();
    const event = normalizeEvent(touch ? { ...raw, createdAt: raw.createdAt || now, updatedAt: now } : raw);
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
    // 1.5.7: soft-delete atomically — event-delete + tombstone in ONE transaction.
    // If it fails we THROW (refuse): the event stays, so a deletion never lives only
    // in memory and cannot be resurrected by a later sync after a restart.
    const t = { id, updatedAt: new Date().toISOString(), deleted: true };
    if (this.db) {
      await this._txAll(['events', 'tombstones'], 'readwrite', tx => {
        tx.objectStore('events').delete(id);
        tx.objectStore('tombstones').put(t);
      });
    }
    this.tombstones.set(id, t);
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
  /** Destructive. A failed safety snapshot REFUSES the write (never half-apply). */
  async replaceAll(events, settings = this.settings, { snapshotReason = null, tombstones = null } = {}) {
    const clean = validateBackup({ schemaVersion: SCHEMA_VERSION, events, settings, ...(tombstones ? { tombstones } : {}) });
    if (snapshotReason && this.events.length) await this.takeSnapshot(snapshotReason); // throws on failure -> refuse
    const tombs = clean.tombstones || [];
    if (this.db) {
      await this._txAll(['events', 'meta', 'tombstones'], 'readwrite', tx => {
        const es = tx.objectStore('events'); es.clear(); for (const e of clean.events) es.put(e);
        tx.objectStore('meta').put({ key: 'settings', value: clean.settings });
        const ts = tx.objectStore('tombstones'); ts.clear(); for (const t of tombs) ts.put(t);
      });
    }
    this.events = clean.events; this.settings = clean.settings;
    this.tombstones = new Map(tombs.map(t => [t.id, t]));
    this._emit();
  }
  /** Batch merge: one transaction, one change emit, tombstone-aware. */
  async mergeEvents(events, { snapshotReason = null, tombstones = [] } = {}) {
    const clean = events.map(normalizeEvent);
    const incomingTombs = (Array.isArray(tombstones) ? tombstones : []).filter(t => t && t.id);
    const plan = planMerge(this.events, clean, this.tombstones);
    if (snapshotReason && (clean.length || incomingTombs.length) && this.events.length) await this.takeSnapshot(snapshotReason);
    const allTombs = [...incomingTombs, ...plan.tombstones];
    if (this.db) {
      await this._txAll(['events', 'tombstones'], 'readwrite', tx => {
        const es = tx.objectStore('events');
        for (const id of plan.toRemove) es.delete(id);
        for (const e of plan.toSave) es.put(e);
        const ts = tx.objectStore('tombstones');
        for (const t of allTombs) { const cur = this.tombstones.get(t.id); if (!cur || stamp(t) > stamp(cur)) ts.put(t); }
      });
    }
    for (const id of plan.toRemove) this.events = this.events.filter(e => e.id !== id);
    for (const e of plan.toSave) { const i = this.events.findIndex(x => x.id === e.id); if (i >= 0) this.events[i] = e; else this.events.push(e); }
    for (const t of allTombs) { const cur = this.tombstones.get(t.id); if (!cur || stamp(t) > stamp(cur)) this.tombstones.set(t.id, t); }
    this._gcTombstones();
    this._emit();
    return { added: plan.added, updated: plan.updated, skipped: plan.skipped, deleted: plan.deleted };
  }
  // ---- 1.5.7: quarantine recovery path ----
  async listQuarantine() { return this.quarantined.map(r => ({ id: r.id, at: r.at, raw: r.raw })); }
  async restoreQuarantine(id) {
    const rec = this.quarantined.find(r => r.id === id);
    if (!rec) return false;
    let ev; try { ev = normalizeEvent(rec.raw); } catch { return false; }
    await this.saveEvent(ev);
    await this.discardQuarantine(id);
    return true;
  }
  async discardQuarantine(id) {
    this.quarantined = this.quarantined.filter(r => r.id !== id);
    if (this.db) { try { await this._tx('quarantine', 'readwrite', s => s.delete(id)); } catch { /* already gone */ } }
  }
  exportQuarantine() { return JSON.stringify({ app: 'Orbit Calendar', exportedAt: new Date().toISOString(), quarantine: this.quarantined }, null, 2); }
  snapshot() { return { app: 'Orbit Calendar', schemaVersion: SCHEMA_VERSION, exportedAt: new Date().toISOString(), events: this.events, settings: this.settings, tombstones: [...this.tombstones.values()] }; }
  getEvent(id) { return this.events.find(e => e.id === id) || null; }
}
