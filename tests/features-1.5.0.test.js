import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = p => readFile(new URL('../' + p, import.meta.url), 'utf8');
const versions = JSON.parse(await read('versions.json'));
const dir = `releases/${versions.latest}/`;
const core = await import('../' + dir + 'core.js');
const H = await import('../' + dir + 'history.js');

const ev = (start, freq, interval) => core.normalizeEvent({
  id: 'e1', title: 'Επίσκεψη στον οδοντίατρο', start, end: start,
  recurrence: { freq, interval, until: '' },
});
const starts = (e, a, b) => core.expandEvent(e, new Date(a), new Date(b)).map(o => o.start);

// ---------- 1. Custom επαναληψιμότητα ----------
test('κάθε 4 μήνες επαναλαμβάνεται σωστά (Ιαν → Μάι → Σεπ)', () => {
  assert.deepEqual(starts(ev('2026-01-15T10:00', 'monthly', 4), '2026-01-01', '2027-12-31'), [
    '2026-01-15T10:00', '2026-05-15T10:00', '2026-09-15T10:00',
    '2027-01-15T10:00', '2027-05-15T10:00', '2027-09-15T10:00',
  ]);
});

test('κάθε N ημέρες / εβδομάδες / χρόνια', () => {
  assert.deepEqual(starts(ev('2026-01-01T09:00', 'daily', 10), '2026-01-01', '2026-02-15'),
    ['2026-01-01T09:00', '2026-01-11T09:00', '2026-01-21T09:00', '2026-01-31T09:00', '2026-02-10T09:00']);
  assert.deepEqual(starts(ev('2026-01-05T09:00', 'weekly', 2), '2026-01-01', '2026-02-28'),
    ['2026-01-05T09:00', '2026-01-19T09:00', '2026-02-02T09:00', '2026-02-16T09:00']);
  assert.deepEqual(starts(ev('2026-02-10T09:00', 'yearly', 2), '2026-01-01', '2030-12-31'),
    ['2026-02-10T09:00', '2028-02-10T09:00', '2030-02-10T09:00']);
});

test('interval=1 δεν αλλάζει την παλιά συμπεριφορά (backward compatible)', () => {
  assert.deepEqual(starts(ev('2026-01-15T10:00', 'monthly', 1), '2026-01-01', '2026-04-30'),
    ['2026-01-15T10:00', '2026-02-15T10:00', '2026-03-15T10:00', '2026-04-15T10:00']);
  // Παλιό γεγονός χωρίς καθόλου interval πρέπει να επαναλαμβάνεται κανονικά.
  const legacy = core.normalizeEvent({ id: 'x', title: 'T', start: '2026-01-15T10:00', end: '2026-01-15T11:00', recurrence: { freq: 'monthly', until: '' } });
  assert.equal(legacy.recurrence.interval, 1);
  assert.equal(starts(legacy, '2026-01-01', '2026-03-31').length, 3);
});

test('μήνας χωρίς την ημέρα: παραλείπεται, δεν μετατοπίζεται η σειρά', () => {
  // 31 Ιαν + 1 μήνα: ο Φεβρουάριος δεν έχει 31 → Μάρτιος, και μετά Μάιος.
  assert.deepEqual(starts(ev('2026-01-31T10:00', 'monthly', 1), '2026-01-01', '2026-06-30'),
    ['2026-01-31T10:00', '2026-03-31T10:00', '2026-05-31T10:00']);
  // Με βήμα 4 η σειρά μένει σε πολλαπλάσια του 4 από την αρχή.
  const s = starts(ev('2026-01-31T10:00', 'monthly', 4), '2026-01-01', '2027-12-31');
  assert.deepEqual(s, ['2026-01-31T10:00', '2026-05-31T10:00', '2027-01-31T10:00', '2027-05-31T10:00'],
    'ο Σεπτέμβριος δεν έχει 31 -> παραλείπεται, η σειρά δεν ξεφεύγει στον Οκτώβριο');
});

test('το interval οριοθετείται και δεν δέχεται σκουπίδια', () => {
  for (const [input, want] of [[0, 1], [-3, 1], [1.7, 1], ['4', 4], [null, 1], [undefined, 1], ['abc', 1], [1e9, core.MAX_INTERVAL], [NaN, 1], [Infinity, 1]]) {
    assert.equal(core.normalizeInterval(input), want, String(input));
  }
  // Ακόμα κι αν εισαχθεί παράλογο interval, η επέκταση δεν κολλάει.
  const big = core.normalizeEvent({ id: 'b', title: 'T', start: '2026-01-01T09:00', end: '2026-01-01T10:00', recurrence: { freq: 'daily', interval: 99999 } });
  assert.equal(big.recurrence.interval, core.MAX_INTERVAL);
  assert.equal(starts(big, '2026-01-01', '2026-12-31').length, 1);
});

test('περιγραφή + ICS με INTERVAL (εξαγωγή και εισαγωγή)', () => {
  assert.equal(core.describeRecurrence({ freq: 'monthly', interval: 4 }), 'Κάθε 4 μήνες');
  assert.equal(core.describeRecurrence({ freq: 'monthly', interval: 4 }, 'en'), 'Every 4 months');
  assert.equal(core.describeRecurrence({ freq: 'weekly', interval: 2 }), 'Κάθε 2 εβδομάδες');
  assert.equal(core.describeRecurrence({ freq: 'daily', interval: 1 }), 'Κάθε ημέρα');
  assert.equal(core.describeRecurrence({ freq: 'none' }), 'Χωρίς επανάληψη');
  const ics = core.exportICS([ev('2026-01-15T10:00', 'monthly', 4)]);
  assert.match(ics, /RRULE:FREQ=MONTHLY;INTERVAL=4/);
  assert.equal(core.importICS(ics)[0].recurrence.interval, 4);
  // ICS χωρίς INTERVAL παραμένει interval 1.
  assert.equal(core.importICS(ics.replace(';INTERVAL=4', ''))[0].recurrence.interval, 1);
  // Κακό INTERVAL από μη έμπιστο αρχείο δεν μπορεί να παράγει παράλογη τιμή.
  assert.equal(core.importICS(ics.replace('INTERVAL=4', 'INTERVAL=99999999'))[0].recurrence.interval, core.MAX_INTERVAL);
});

test('η φόρμα γράφει τη μονάδα + το πλήθος, όχι μόνο το preset', async () => {
  const app = await read(dir + 'app.js');
  assert.match(app, /id="evEvery"/);
  assert.match(app, /id="evUnit"/);
  assert.match(app, /freq: \$\('#evRepeat'\)\.value === 'none' \? 'none' : \$\('#evUnit'\)\.value/);
  assert.match(app, /interval: Math\.max\(1, Math\.floor\(Number\(\$\('#evEvery'\)\.value\) \|\| 1\)\)/);
  // Οι εμφανίσεις δείχνουν «Κάθε 4 μήνες», όχι σκέτο «Κάθε μήνα».
  assert.match(app, /describeRecurrence\(o\.recurrence\)/);
  assert.match(app, /describeRecurrence\(event\.recurrence\)/);
});

// ---------- 2. Ιστορικό τίτλων + προτάσεις ----------
test('η ανίχνευση αγνοεί τόνους, κεφαλαία και τελικό ς', () => {
  let h = [];
  h = H.rememberTitle(h, 'Επίσκεψη στον οδοντίατρο');
  for (const q of ['Επισ', 'επισ', 'ΕΠΙΣ', 'έπισ', 'ΕπΙσ']) {
    assert.deepEqual(H.suggestTitles(h, q), ['Επίσκεψη στον οδοντίατρο'], q);
  }
  // Ταύτιση και μέσα στη λέξη, χωρίς τόνο.
  assert.deepEqual(H.suggestTitles(h, 'οδοντιατρ'), ['Επίσκεψη στον οδοντίατρο']);
  assert.deepEqual(H.suggestTitles(h, 'ΟΔΟΝΤΊΑΤΡΟ'), ['Επίσκεψη στον οδοντίατρο']);
  assert.equal(H.foldKey('Πατέρας'), H.foldKey('πατερασ'));
  assert.equal(H.foldKey('Ϊόνιος'), H.foldKey('ιονιοσ'));
});

test('θυμάται τίτλους διαγραμμένων γεγονότων και προτείνει τον πιο συχνό', () => {
  let h = [];
  h = H.rememberTitle(h, 'Επίσκεψη σε πελάτη');
  h = H.rememberTitle(h, 'Επίσκεψη στον οδοντίατρο');
  h = H.rememberTitle(h, 'Επίσκεψη στον οδοντίατρο');
  const list = H.suggestTitles(h, 'Επισ');
  assert.equal(list[0], 'Επίσκεψη στον οδοντίατρο', 'το πιο συχνά χρησιμοποιημένο πρώτα');
  assert.equal(list.length, 2);
  // prefix κερδίζει substring
  let g = H.rememberTitle([], 'Γυμναστήριο');
  g = H.rememberTitle(g, 'Πρωινό γυμναστήριο');
  assert.equal(H.suggestTitles(g, 'γυμ')[0], 'Γυμναστήριο');
});

test('όρια: μικρό query, όριο προτάσεων, όριο ιστορικού, σκουπίδια', () => {
  const h = H.rememberTitle([], 'Επίσκεψη στον οδοντίατρο');
  assert.deepEqual(H.suggestTitles(h, 'Ε'), [], 'ένα γράμμα δεν προτείνει');
  assert.deepEqual(H.suggestTitles(h, ''), []);
  assert.deepEqual(H.suggestTitles(h, '   '), []);
  assert.deepEqual(H.suggestTitles(h, 'Επίσκεψη στον οδοντίατρο'), [], 'ό,τι έγραψες ήδη δεν προτείνεται');
  let many = [];
  for (let i = 0; i < 30; i++) many = H.rememberTitle(many, `Δοκιμή ${i}`);
  assert.equal(H.suggestTitles(many, 'Δοκι').length, H.MAX_SUGGESTIONS);
  let huge = [];
  for (let i = 0; i < H.MAX_HISTORY_ENTRIES + 50; i++) huge.push({ title: `T${i}`, uses: 1, at: new Date().toISOString() });
  assert.ok(H.normalizeHistory(huge).length <= H.MAX_HISTORY_ENTRIES);
  assert.deepEqual(H.normalizeHistory(null), []);
  assert.deepEqual(H.normalizeHistory([null, {}, '', 42, { title: '   ' }]), []);
  assert.equal(H.normalizeHistory([{ title: 'X', uses: 'abc' }])[0].uses, 1);
  assert.equal(H.cleanTitle('a'.repeat(500)).length, H.MAX_TITLE_LEN);
  // το input δεν μεταλλάσσεται
  const frozenIn = Object.freeze([Object.freeze({ title: 'A', uses: 1, at: new Date().toISOString() })]);
  H.rememberTitle(frozenIn, 'B');
  assert.equal(frozenIn.length, 1);
});

test('το ιστορικό είναι opt-in και το κλείσιμο το διαγράφει πραγματικά', () => {
  assert.equal(core.normalizeSettings().titleHistoryEnabled, false);
  assert.deepEqual(core.normalizeSettings().titleHistory, []);
  // Σκουπίδια στο settings δεν δημιουργούν αρχείο όσο είναι κλειστό.
  assert.deepEqual(core.normalizeSettings({ titleHistoryEnabled: false, titleHistory: [{ title: 'Κρυφό' }] }).titleHistory, []);
  assert.equal(core.normalizeSettings({ titleHistoryEnabled: true, titleHistory: [{ title: 'Ορατό' }] }).titleHistory.length, 1);
});

test('η αποθήκευση καταγράφει τίτλο μόνο όταν είναι ενεργό, και όχι μετά τη διαγραφή γεγονότος', async () => {
  const storage = await read(dir + 'storage.js');
  assert.match(storage, /if \(this\.settings\.titleHistoryEnabled\)/);
  assert.match(storage, /rememberTitle\(this\.settings\.titleHistory, event\.title\)/);
  // Η διαγραφή γεγονότος ΔΕΝ σβήνει το ιστορικό — αυτός είναι ο σκοπός του.
  const del = storage.slice(storage.indexOf('async deleteEvent'), storage.indexOf('async saveSettings'));
  assert.doesNotMatch(del, /titleHistory/);
  const app = await read(dir + 'app.js');
  assert.match(app, /id="setHistory"/);
  assert.match(app, /titleHistoryEnabled: on, titleHistory: on \? seed : \[\]/);
  assert.match(app, /id="clearHistory"/);
});

// ---------- 3. Πίνακας σημειώσεων ----------
test('ο πίνακας σημειώσεων εμφανίζεται μόνο όταν υπάρχει σημείωση', async () => {
  const app = await read(dir + 'app.js');
  assert.match(app, /id="notesBtn"[^>]*hidden/);
  assert.match(app, /btn\.hidden = n === 0/);
  assert.match(app, /function eventsWithNotes/);
  assert.match(app, /filter\(e => String\(e\.notes \|\| ''\)\.trim\(\)\)/);
  assert.match(app, /renderNotesButton\(\);/);
});

test('κάθε κάρτα δείχνει γεγονός + σημείωση και το γεγονός πατιέται για μετάβαση', async () => {
  const app = await read(dir + 'app.js');
  const panel = app.slice(app.indexOf('function toggleNotesPanel'), app.indexOf('// ---------- Event editor'));
  assert.match(panel, /class="note-event"[^>]*data-goto/);
  assert.match(panel, /class="note-body" data-nt/);
  assert.match(panel, /gotoEventFromNotes\(b\.dataset\.goto\)/);
  // Η μετάβαση πηγαίνει στο ημερολόγιο, δεν ανοίγει browser/link.
  const goto = app.slice(app.indexOf('function gotoEventFromNotes'), app.indexOf('// ---------- Event editor'));
  assert.match(goto, /state\.anchor = day; state\.selectedDay = day;/);
  assert.match(goto, /openDetail\(event\.id, event\.start\)/);
  assert.doesNotMatch(goto, /window\.open|location\.href/);
});

test('το περιεχόμενο σημειώσεων/τίτλων περνά πάντα από escapeHTML (no XSS)', async () => {
  const app = await read(dir + 'app.js');
  const panel = app.slice(app.indexOf('function toggleNotesPanel'), app.indexOf('// ---------- Event editor'));
  assert.match(panel, /\$\{h\(e\.title\)\}/);
  assert.match(panel, /\$\{h\(e\.notes\)\}/);
  assert.match(panel, /data-goto="\$\{h\(e\.id\)\}"/);
  assert.doesNotMatch(panel, /\$\{e\.notes\}|\$\{e\.title\}/);
  const sug = app.slice(app.indexOf('const paintSuggest'), app.indexOf("$('#eventForm').onsubmit"));
  assert.match(sug, /data-title="\$\{h\(t\)\}"/);
  assert.match(sug, /<span data-nt>\$\{h\(t\)\}<\/span>/);
  assert.doesNotMatch(sug, /\$\{t\}/);
  // Το χρώμα δεν μπορεί να βγει εκτός CSS value.
  assert.match(panel, /isHexColor\(e\.color\) \? e\.color : CATEGORIES\[e\.category\]\.color/);
});

test('το άνοιγμα σαν πάπυρος υπάρχει και σέβεται το reduced-motion', async () => {
  const css = await read(dir + 'styles.css');
  assert.match(css, /\.notes-panel\{/);
  assert.match(css, /--u:0/);
  assert.match(css, /\.notes-panel\.open\{--u:1\}/);
  assert.match(css, /clip-path:inset\(0 0 calc\(\(1 - var\(--u\)\) \* 100%\) 0 round 16px\)/);
  assert.match(css, /@media \(prefers-reduced-motion:reduce\)\{\.notes-panel/);
  assert.match(css, /\.title-suggest\{/);
});

test('οι νέες συμβολοσειρές έχουν αγγλική μετάφραση', async () => {
  const i18n = await read(dir + 'i18n.js');
  for (const s of ['Οι σημειώσεις σου', 'Ιστορικό τίτλων & προτάσεις', 'Να θυμάται τίτλους γεγονότων', 'Κάθε πόσα', 'Προσαρμοσμένη…', 'Αποθηκευμένοι τίτλοι']) {
    assert.ok(i18n.includes(`'${s}':`), 'λείπει μετάφραση: ' + s);
  }
});

test('το autocomplete δεν ξαναταξινομεί όλο το ιστορικό ανά keystroke', () => {
  let h = [];
  for (let i = 0; i < 2000; i++) h.push({ title: 'Τίτλος γεγονότος ' + i, uses: 1, at: new Date().toISOString() });
  h = H.normalizeHistory(h);
  // 200 queries σε 2000 εγγραφές πρέπει να είναι γρήγορο (όριο χαλαρό για CI).
  const t = Date.now();
  for (let i = 0; i < 200; i++) H.suggestTitles(h, 'Τιτλ');
  const ms = Date.now() - t;
  assert.ok(ms < 2000, `200 autocomplete queries πήραν ${ms}ms — πιθανή παλινδρόμηση απόδοσης`);
  // Η ανάγνωση δεν πρέπει να μεταλλάσσει το ιστορικό.
  assert.equal(h.length, 2000);
  assert.equal(h[0].uses, 1);
});

test('το ιστορικό δεν δέχεται απεριόριστη αύξηση από μη έμπιστο backup', () => {
  const hostile = { schemaVersion: 1, events: [], settings: { titleHistoryEnabled: true, titleHistory: Array(50000).fill({ title: 'X'.repeat(500) }) } };
  const clean = core.validateBackup(hostile);
  assert.ok(clean.settings.titleHistory.length <= H.MAX_HISTORY_ENTRIES);
  assert.ok(clean.settings.titleHistory[0].title.length <= H.MAX_TITLE_LEN);
  // Το ιστορικό κρατά ΜΟΝΟ τίτλο/χρήσεις/ημερομηνία — ποτέ notes/location.
  assert.deepEqual(Object.keys(clean.settings.titleHistory[0]).sort(), ['at', 'title', 'uses']);
});
