// Verrouillage de l'app : code personnel, et Face ID / Touch ID via une clé d'accès (WebAuthn) si l'appareil le permet.
// Verrou de confidentialité : il masque l'app, il ne chiffre pas les données.
import { $, esc, icon, toast } from './ui.js';
import { settings, setSettings } from './settings.js';

const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
export async function hashPin(pin) {
  const salt = 'organiz-v1';
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(salt + pin));
  return b64(d);
}
export async function biometricAvailable() {
  try { return !!(window.PublicKeyCredential && await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable()); } catch (e) { return false; }
}
export async function registerBiometric() {
  const cred = await navigator.credentials.create({
    publicKey: {
      challenge: crypto.getRandomValues(new Uint8Array(32)),
      rp: { name: 'Organiz' },
      user: { id: crypto.getRandomValues(new Uint8Array(16)), name: 'organiz', displayName: 'Organiz' },
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
      authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'discouraged' },
      timeout: 60000,
    },
  });
  setSettings({ lockCredId: b64(cred.rawId) });
}
async function verifyBiometric() {
  const id = settings().lockCredId; if (!id) return false;
  try {
    await navigator.credentials.get({ publicKey: { challenge: crypto.getRandomValues(new Uint8Array(32)), allowCredentials: [{ type: 'public-key', id: unb64(id) }], userVerification: 'required', timeout: 60000 } });
    return true;
  } catch (e) { return false; }
}

let locked = false;
export function isLocked() { return locked; }
export function lockNow() {
  const st = settings(); if (!st.lockEnabled || !st.lockPinHash) return;
  locked = true;
  const el = $('#lock');
  el.innerHTML = `<div class="lock-box">${icon('lock')}<h2>Organiz est verrouillé</h2>
    <div class="pin-dots">${'<i></i>'.repeat(st.lockPinLength || 4)}</div>
    <div class="pin-pad">${[1, 2, 3, 4, 5, 6, 7, 8, 9, 'bio', 0, 'del'].map((k) => `<button data-k="${k}">${k === 'del' ? '⌫' : k === 'bio' ? (st.lockCredId ? 'Face ID' : '') : k}</button>`).join('')}</div>
    <p class="lock-err"></p></div>`;
  el.hidden = false; document.body.classList.add('locked');
  let pin = '';
  const dots = el.querySelectorAll('.pin-dots i');
  const upd = () => dots.forEach((d, i) => d.classList.toggle('on', i < pin.length));
  const tryPin = async () => {
    const len = settings().lockPinLength || 4;
    if (pin.length < len) return;
    if (await hashPin(pin) === settings().lockPinHash) { unlock(); return; }
    el.querySelector('.lock-err').textContent = 'Code incorrect'; pin = ''; upd();
    const box = el.querySelector('.lock-box'); box.classList.add('shake'); setTimeout(() => box.classList.remove('shake'), 400);
  };
  el.onclick = async (e) => {
    const b = e.target.closest('[data-k]'); if (!b) return;
    const k = b.dataset.k;
    if (k === 'del') pin = pin.slice(0, -1);
    else if (k === 'bio') { if (st.lockCredId && await verifyBiometric()) unlock(); return; }
    else if (pin.length < 8) pin += k;
    upd(); tryPin();
  };
  if (st.lockCredId) setTimeout(async () => { if (locked && await verifyBiometric()) unlock(); }, 400);
}
function unlock() { locked = false; const el = $('#lock'); el.hidden = true; el.innerHTML = ''; document.body.classList.remove('locked'); }
export function initLock() {
  lockNow();
  let hiddenAt = 0;
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) hiddenAt = Date.now();
    else if (hiddenAt && Date.now() - hiddenAt > 60000) lockNow();
  });
}
