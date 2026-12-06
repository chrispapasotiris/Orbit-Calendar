import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = p => readFile(p, 'utf8');
const dir = 'releases/1.5.4/';

test('REGRESSION: mobile notes button has an explicit RIGHT grid cell (no implicit third row)', async () => {
  const css = await read(dir + 'styles.css');
  const mob = css.slice(css.indexOf('/* Solid two-row mobile header'), css.indexOf('.content { padding: 12px'));
  assert.match(mob, /grid-template-columns: 40px minmax\(0, 1fr\) 40px 40px 40px 40px;/);
  assert.match(mob, /grid-template-rows: 40px 36px;/);
  assert.match(mob, /#notesBtn \{ grid-column: 6; grid-row: 1; justify-self: end; \}/);
  assert.match(mob, /#searchBtn \{ grid-column: 2; grid-row: 2; justify-self: start; \}/);
  assert.match(mob, /#nextBtn \{ grid-column: 6; grid-row: 2;/);
  // every topbar child placed explicitly => no auto-placement into a new row
  for (const sel of ['.menu-btn { grid-column: 1', '#themeBtn { grid-column: 3', '#syncScanBtn { grid-column: 4', '.update-btn { grid-column: 5', '#prevBtn { grid-column: 1', '#todayBtn { grid-column: 3']) {
    assert.ok(mob.includes(sel), 'missing explicit placement: ' + sel);
  }
});

test('REGRESSION: notes panel can never be positioned off-screen (left clamp)', async () => {
  const app = await read(dir + 'app.js');
  const fn = app.slice(app.indexOf('function positionNotesPanel('), app.indexOf('function stopNotesSound('));
  assert.match(fn, /if \(mobile\) \{\s*\/\/[^\n]*\n\s*right = 8;/);
  assert.match(fn, /right = Math\.max\(8, Math\.min\(desired, window\.innerWidth - w - 8\)\);/);
  assert.match(fn, /Math\.max\(8, Math\.min\(top, window\.innerHeight - 120\)\)/);
  assert.doesNotMatch(fn, /const \{ top, right \} = notesAnchor\(\);/);
});

test('mobile notes list stays ~3/5 width and right aligned', async () => {
  const css = await read(dir + 'styles.css');
  assert.match(css, /@media \(max-width:640px\)\{\.notes-panel\{width:60vw;max-width:420px;min-width:190px\}\}/);
});
