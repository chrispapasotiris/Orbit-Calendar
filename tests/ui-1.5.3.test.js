import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, access } from 'node:fs/promises';

const read = p => readFile(p, 'utf8');
const dir = 'releases/1.5.3/';
const exists = p => access(p).then(() => true, () => false);

test('notes button sits at the right side of the topbar icon group', async () => {
  const app = await read(dir + 'app.js');
  const topbar = app.slice(app.indexOf('<header'), app.indexOf('</header>'));
  const notes = topbar.indexOf('id="notesBtn"');
  const update = topbar.indexOf('id="updateBtn"');
  const scan = topbar.indexOf('id="syncScanBtn"');
  assert.ok(notes > update && update > scan, 'notes should be right of scan/update');
});

test('notes panel emerges from a zero-height slit below the button', async () => {
  const app = await read(dir + 'app.js');
  const css = await read(dir + 'styles.css');
  assert.match(app, /function notesAnchor\(\)/);
  assert.match(app, /r\?\.bottom/);
  assert.match(app, /panel\.style\.height = h \+ 'px'/);
  assert.match(css, /\.notes-panel\{[^}]*height:0;overflow:hidden/s);
  assert.match(app, /class="notes-sheet"/);
  assert.match(app, /class="notes-curl"/);
  assert.doesNotMatch(css, /\.notes-panel\{[^}]*opacity:calc/s);
});

test('mobile notes panel is a right-side list about 3/5 of screen width', async () => {
  const css = await read(dir + 'styles.css');
  assert.match(css, /@media \(max-width:640px\)\{\.notes-panel\{width:60vw/);
  const app = await read(dir + 'app.js');
  assert.match(app, /panel\.style\.right = right \+ 'px'/);
});

test('rolling uses an underdamped spring and velocity-driven curl', async () => {
  const app = await read(dir + 'app.js');
  assert.match(app, /const stiffness = 150, damping = 16;/);
  assert.match(app, /panel\.style\.setProperty\('--v'/);
  const css = await read(dir + 'styles.css');
  assert.match(css, /\.notes-curl\{[^}]*rotateX\(calc\(var\(--v\) \* -12deg\)\)/s);
});

test('roll sound is soft WebAudio, synced to motion, not a delayed WAV', async () => {
  const app = await read(dir + 'app.js');
  const sounds = await read(dir + 'sounds.js');
  assert.match(app, /startNotesRollSound\(state\.store\.settings\)/);
  assert.match(app, /notesRollSound\?\.update\?\.\(Math\.min\(1, Math\.abs\(v\) \/ 2\.5\)\)/);
  assert.match(sounds, /export function startNotesRollSound\(settings\)/);
  assert.match(sounds, /createBufferSource/);
  assert.match(sounds, /lowpass/);
  assert.match(sounds, /setTargetAtTime/);
  assert.equal(await exists(dir + 'sounds/paper.wav'), false);
});
