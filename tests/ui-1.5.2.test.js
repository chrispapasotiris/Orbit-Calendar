import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, access } from 'node:fs/promises';
import { join } from 'node:path';
import { SOUND_IDS } from '../releases/1.5.2/core.js';

const read = p => readFile(p, 'utf8');
const dir = 'releases/1.5.2/';
const exists = p => access(p).then(() => true, () => false);

test('notes panel closes before any dialog opens and stays below dialogs', async () => {
  const app = await read(dir + 'app.js');
  const css = await read(dir + 'styles.css');
  const open = app.slice(app.indexOf('function openDialog('), app.indexOf('function closeDialog('));
  assert.match(open, /closeNotesPanel\(true\);/);
  assert.ok(open.indexOf('closeNotesPanel(true)') < open.indexOf("dialogEl = document.createElement('div')"));
  assert.match(css, /\.notes-panel\{[^}]*z-index:90/s);
  assert.match(css, /\.dialog-backdrop \{[^}]*z-index: 100/s);
});

test('notes panel is opaque in both themes (no undefined --card/--line/--soft)', async () => {
  const css = await read(dir + 'styles.css');
  const notes = css.slice(css.indexOf('/* ---------- Πίνακας Σημειώσεων'), css.indexOf('/* ---------- Event editor'));
  assert.match(notes, /background:var\(--surface\)/);
  assert.match(notes, /border:1px solid var\(--border\)/);
  assert.doesNotMatch(notes, /var\(--card\)|var\(--line\)|var\(--soft\)/);
  assert.match(notes, /\.notes-scroll\{[^}]*background:var\(--surface\)/s);
  assert.match(notes, /\.note-body\{[^}]*background:var\(--surface\)/s);
});

test('notes panel uses a damped spring roll and respects reduced motion', async () => {
  const app = await read(dir + 'app.js');
  assert.match(app, /function rollNotesPanel\(panel, opening, done\)/);
  assert.match(app, /const stiffness = 190, damping = 24;/);
  assert.match(app, /requestAnimationFrame\(step\)/);
  assert.match(app, /prefers-reduced-motion: reduce/);
  assert.match(app, /if \(reduced\) \{ u = target; paint\(\); done\?\.\(\); return; \}/);
});

test('notes roll has a local paper sound, separate from alert sounds', async () => {
  const app = await read(dir + 'app.js');
  const sounds = await read(dir + 'sounds.js');
  assert.match(app, /playUiSound\('paper', state\.store\.settings\)/);
  assert.match(sounds, /export async function playUiSound\(id, settings\)/);
  assert.match(sounds, /settings\?\.soundEnabled === false/);
  assert.ok(await exists(dir + 'sounds/paper.wav'));
  assert.ok(!SOUND_IDS.includes('paper'), 'paper is UI sound, not a notification tone');
});

test('event editor is grouped into mobile-friendly sections with sticky actions', async () => {
  const app = await read(dir + 'app.js');
  const css = await read(dir + 'styles.css');
  for (const id of ['editorAppearance', 'editorPlace', 'editorRepeat', 'appearanceSummary', 'placeSummary', 'repeatSummary']) {
    assert.ok(app.includes(`id="${id}"`), 'missing ' + id);
  }
  assert.match(app, /class="event-form"/);
  assert.match(app, /class="dialog-foot editor-foot"/);
  assert.match(app, /const editorMobile = window\.matchMedia\?\.\('\(max-width: 640px\)'\)\.matches/);
  assert.match(app, /function updateEditorSummaries|const updateEditorSummaries/);
  assert.match(css, /\.editor-foot\{position:sticky;bottom:0/);
  assert.match(css, /\.editor-section summary\{[^}]*min-height:48px/s);
  // All original fields still exist.
  for (const id of ['evTitle', 'evAllDay', 'evDate', 'evStart', 'evEnd', 'catPicker', 'colorPicker', 'evLocation', 'evNotes', 'evRepeat', 'evReminder', 'evEvery', 'evUnit', 'evUntil']) {
    assert.ok(app.includes(`id="${id}"`), 'missing field ' + id);
  }
});

test('handoff/agent notes are not shipped inside the calendar repo', async () => {
  assert.equal(await exists('HANDOFF.md'), false);
  assert.equal(await exists('private/SESSION-HANDOFF.md'), false);
  const readme = await read('README.md');
  const security = await read('SECURITY.md');
  assert.doesNotMatch(readme, /HANDOFF\.md/);
  assert.doesNotMatch(security, /HANDOFF\.md/);
});
