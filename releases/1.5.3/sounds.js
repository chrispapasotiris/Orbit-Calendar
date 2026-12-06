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

/** Μαλακός ήχος «υφάσματος/χαρτιού» συγχρονισμένος με το rolling.
 *  Δεν χρησιμοποιεί HTMLAudio (έχει latency) ούτε έτοιμο σκληρό WAV. Παράγει
 *  φιλτραρισμένο noise με WebAudio και η ένταση ακολουθεί την ταχύτητα του
 *  spring. Ξεκινά στο ίδιο gesture με το άνοιγμα/κλείσιμο, χωρίς καθυστέρηση.
 *  Επιστρέφει controller {update, stop} ή null αν είναι σίγαση/μη διαθέσιμο. */
let rollCtx = null;
let rollNoiseBuf = null;
function getRollContext() {
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  if (!rollCtx) rollCtx = new AC();
  if (rollCtx.state === 'suspended') rollCtx.resume().catch(() => {});
  return rollCtx;
}
function getRollNoise(ctx) {
  if (rollNoiseBuf) return rollNoiseBuf;
  const len = Math.floor(ctx.sampleRate * 1.2);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  let lp = 0, lp2 = 0;
  for (let i = 0; i < len; i++) {
    const white = Math.random() * 2 - 1;
    lp += 0.08 * (white - lp);
    lp2 += 0.25 * (lp - lp2);
    d[i] = lp2 * 0.9;
  }
  rollNoiseBuf = buf;
  return buf;
}
export function startNotesRollSound(settings) {
  if (settings?.soundEnabled === false) return null;
  try {
    const ctx = getRollContext();
    if (!ctx) return null;
    const src = ctx.createBufferSource();
    src.buffer = getRollNoise(ctx);
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 950;
    filter.Q.value = 0.4;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    src.connect(filter); filter.connect(gain); gain.connect(ctx.destination);
    src.start();
    let stopped = false;
    return {
      update(intensity) {
        if (stopped) return;
        const target = Math.max(0, Math.min(1, intensity)) * 0.11;
        gain.gain.setTargetAtTime(target, ctx.currentTime, 0.03);
        filter.frequency.setTargetAtTime(700 + 500 * intensity, ctx.currentTime, 0.05);
      },
      stop() {
        if (stopped) return;
        stopped = true;
        gain.gain.setTargetAtTime(0, ctx.currentTime, 0.04);
        setTimeout(() => { try { src.stop(); } catch {} }, 140);
      },
    };
  } catch { return null; }
}
