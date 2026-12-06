/* Orbit alert sounds — 10 built-in tones plus an optional user-imported file.
 * Files are local (no CDN), tiny, and played through a single reusable element
 * so reminders never stack up into noise.
 */
import { SOUND_IDS } from './core.js';

let el = null;
let uiEl = null;
let unlocked = false;

function element() {
  if (!el) {
    el = new Audio();
    el.preload = 'auto';
    el.volume = 0.85;
  }
  return el;
}

/** Browsers block audio until the user interacts once. Call on first gesture. */
export function unlockAudio() {
  if (unlocked) return;
  unlocked = true;
  const a = element();
  // A tiny silent WAV primes the element without making a sound.
  a.src = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEARKwAAIhYAQACABAAZGF0YQAAAAA=';
  a.play().then(() => { a.pause(); a.currentTime = 0; }).catch(() => {});
}

export function soundUrl(id) {
  return new URL(`./sounds/${id}.wav`, import.meta.url).href;
}

/** Play an alert. Returns true when playback actually started. */
export async function playAlert(settings) {
  if (!settings || settings.soundEnabled === false) return false;
  const id = settings.notificationSound || 'chime';
  if (id === 'silent') return false;
  let src;
  if (id === 'custom') {
    if (!settings.customSound?.data) return false;
    src = settings.customSound.data;
  } else {
    if (!SOUND_IDS.includes(id)) return false;
    src = soundUrl(id);
  }
  try {
    const a = element();
    a.pause();
    a.src = src;
    a.currentTime = 0;
    await a.play();
    return true;
  } catch {
    return false;
  }
}

/** Used by the settings preview button (always a user gesture). */
export async function previewAlert(id, customSound) {
  unlockAudio();
  return playAlert({ soundEnabled: true, notificationSound: id, customSound });
}

export function stopAlert() {
  if (el) { try { el.pause(); el.currentTime = 0; } catch { /* ignore */ } }
}

/** Ήχος UI (π.χ. ξετύλιγμα σημειώσεων). Δεν είναι ήχος υπενθύμισης και δεν
 *  μπαίνει στη λίστα SOUND_IDS· χρησιμοποιεί ξεχωριστό στοιχείο για να μην
 *  κόβει έναν alert ήχο που παίζει. Σέβεται το soundEnabled. */
export async function playUiSound(id, settings) {
  if (!id || settings?.soundEnabled === false) return false;
  try {
    if (!uiEl) { uiEl = new Audio(); uiEl.preload = 'auto'; uiEl.volume = 0.55; }
    uiEl.pause();
    uiEl.src = new URL(`./sounds/${id}.wav`, import.meta.url).href;
    uiEl.currentTime = 0;
    await uiEl.play();
    return true;
  } catch { return false; }
}
