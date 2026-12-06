import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const read = p => readFile(p, 'utf8');
const dir = 'releases/1.5.5/';

test('mobile topbar keeps row-1 icons unchanged and date nav centered on row 2', async () => {
  const css = await read(dir + 'styles.css');
  const mob = css.slice(css.indexOf('/* Solid two-row mobile header'), css.indexOf('.content { padding: 12px'));
  assert.match(mob, /grid-template-columns: 40px minmax\(0, 1fr\) 40px 40px 40px;/);
  assert.match(mob, /grid-template-rows: 40px 36px 40px;/);
  assert.match(mob, /#themeBtn \{ grid-column: 3; grid-row: 1; \}/);
  assert.match(mob, /#syncScanBtn \{ grid-column: 4; grid-row: 1; \}/);
  assert.match(mob, /\.update-btn \{ grid-column: 5; grid-row: 1; \}/);
  assert.match(mob, /#prevBtn \{ grid-column: 1; grid-row: 2; justify-self: start; \}/);
  assert.match(mob, /#nextBtn \{ grid-column: 5; grid-row: 2; justify-self: end; \}/);
  assert.match(mob, /#todayBtn \{ grid-column: 2 \/ span 3; grid-row: 2; justify-self: center;/);
});

test('search stays left and notes pencil is diametrically right on the same row', async () => {
  const css = await read(dir + 'styles.css');
  const mob = css.slice(css.indexOf('/* Solid two-row mobile header'), css.indexOf('.content { padding: 12px'));
  assert.match(mob, /#searchBtn \{ grid-column: 1; grid-row: 3; justify-self: start; \}/);
  assert.match(mob, /#notesBtn \{ grid-column: 5; grid-row: 3; justify-self: end; \}/);
  assert.doesNotMatch(mob, /#notesBtn \{ grid-column: 6; grid-row: 1/);
  assert.doesNotMatch(mob, /#searchBtn \{ grid-column: 2; grid-row: 2/);
});

test('notes panel remains right-clamped and 60vw on mobile', async () => {
  const app = await read(dir + 'app.js');
  const css = await read(dir + 'styles.css');
  assert.match(app, /if \(mobile\) \{\s*\/\/[^\n]*\n\s*right = 8;/);
  assert.match(css, /@media \(max-width:640px\)\{\.notes-panel\{width:60vw;max-width:420px;min-width:190px\}\}/);
});
