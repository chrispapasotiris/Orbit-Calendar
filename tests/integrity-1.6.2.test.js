import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const M = readFileSync(new URL('../native/desktop/main.cjs', import.meta.url), 'utf8');
const A = readFileSync(new URL('../releases/1.6.2/app.js', import.meta.url), 'utf8');
test('1.6.2 Linux AppImage update self-replaces the running AppImage and relaunches', () => {
  const fn = M.split("ipcMain.handle('orbit:run-installer'")[1].split('\n  });')[0];
  assert.match(fn, /process\.env\.APPIMAGE/);
  assert.match(fn, /fs\.renameSync\(tmp, running\)/);
  assert.match(fn, /app\.relaunch\(\{ execPath: running \}\)/);
});
test('1.6.2 Linux deb install goes through pkexec with an argv array (no shell)', () => {
  const fn = M.split("ipcMain.handle('orbit:run-installer'")[1].split('\n  });')[0];
  assert.match(fn, /spawn\('pkexec', \['apt-get', 'install', '-y', p\]/);
});
test('1.6.2 install still re-hashes immediately before executing (TOCTOU closed)', () => {
  const fn = M.split("ipcMain.handle('orbit:run-installer'")[1].split('\n  });')[0];
  assert.match(fn, /await streamHash\(p\)/);
  assert.match(fn, /actual !== expected/);
});
test('1.6.2 install wording is platform-correct (not APK on desktop)', () => {
  assert.doesNotMatch(A, /είναι έγκυρο APK<\/b>/);
  assert.match(A, /έγκυο installer/);
});
