/* Post-quantum crypto bridge (1.6.0).
 * Reuses the audited `intranet-core` Rust crate compiled to wasm (PolyForm Noncommercial,
 * same licence as Orbit). ONE implementation for device + CI + desktop:
 *   ML-DSA-65 (FIPS 204)  → update root of trust (sign/verify SHA256SUMS)
 *   ML-KEM-768 (FIPS 203) + X25519 hybrid → LAN-sync key establishment
 *   Argon2id + AES-256-GCM envelope v2 (v1 PBKDF2 still opens) → backup/transport
 * No passphrase-based update trust: the device verifies a CI signature against a
 * committed public key (release-vk.json) BEFORE trusting any SHA-256 hash.
 */
let _mod = null;
let _ready = null;

export function loadPQ() {
  if (_ready) return _ready;
  _ready = (async () => {
    const mod = await import('../../vendor/intranet-core/intranet_core.js');
    const isNode = typeof process !== 'undefined' && !!process.versions?.node;
    if (isNode) {
      const fs = await import('node:fs');
      const bytes = fs.readFileSync(new URL('../../vendor/intranet-core/intranet_core_bg.wasm', import.meta.url));
      mod.initSync({ module: bytes });
    } else {
      await mod.default(); // browser: fetches the wasm next to the glue (same-origin)
    }
    _mod = mod;
    return mod;
  })();
  return _ready;
}

const bytes = s => new TextEncoder().encode(String(s));

// ---- ML-DSA-65: update root of trust ----
export async function dsaKeypair() { const m = await loadPQ(); return JSON.parse(m.pq_dsa_keygen()); }
export async function dsaSign(skB64, message) { const m = await loadPQ(); return m.pq_dsa_sign(skB64, bytes(message)); }
export async function dsaVerify(vkB64, message, sigB64) { const m = await loadPQ(); return !!m.pq_dsa_verify(vkB64, bytes(message), sigB64); }
/** Fail-closed: a release's SHA256SUMS is trusted only with a valid CI ML-DSA signature. */
export async function verifySums(sumsText, sigB64, vkB64) {
  if (!sumsText || !sigB64 || !vkB64) return false;
  try { return await dsaVerify(vkB64, sumsText, sigB64); } catch { return false; }
}

// ---- Argon2id envelope v2 (v1 PBKDF2 + plain still open) ----
export async function sealV2(json, pass) { const m = await loadPQ(); return m.seal(json, pass); }
export async function openAny(text, pass) { const m = await loadPQ(); return m.open(text, pass); }
export async function sealWithKey(json, keyB64) { const m = await loadPQ(); return m.seal_key(json, keyB64); }
export async function openWithKey(text, keyB64) { const m = await loadPQ(); return m.open_key(text, keyB64); }

// ---- ML-KEM-768 + X25519 hybrid pairing ----
export async function pairInit() {
  const m = await loadPQ();
  const kem = JSON.parse(m.pq_kem_keygen());
  const x = JSON.parse(m.pq_x_keygen());
  return { kemEk: kem.ek, kemDk: kem.dk, xSk: x.sk, xPk: x.pk };
}
export async function pairRespond(init) {
  const m = await loadPQ();
  const enc = JSON.parse(m.pq_kem_encaps(init.kemEk));
  const x = JSON.parse(m.pq_x_keygen());
  const xShared = m.pq_x_dh(x.sk, init.xPk);
  const key = m.pq_hybrid_key(xShared, enc.ss);
  return { ct: enc.ct, xPk: x.pk, key };
}
export async function pairFinish(init, resp) {
  const m = await loadPQ();
  const ss = m.pq_kem_decaps(init.kemDk, resp.ct);
  const xShared = m.pq_x_dh(init.xSk, resp.xPk);
  return m.pq_hybrid_key(xShared, ss);
}

export async function sha256Hex(data) { const m = await loadPQ(); return m.sha256_hex(typeof data === 'string' ? bytes(data) : data); }
export async function isPrivateAddr(h) { const m = await loadPQ(); return !!m.private_ip(h); }
