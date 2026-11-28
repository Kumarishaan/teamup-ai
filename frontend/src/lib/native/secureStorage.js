import { Preferences } from '@capacitor/preferences';
import { SecureStorage } from '@aparajita/capacitor-secure-storage';
import { isNative } from './platform';

/**
 * Session token storage.
 * - Android: Keystore-backed encrypted storage (never plain SharedPreferences).
 * - Web: nothing is stored — the session lives in an httpOnly cookie that
 *   JavaScript cannot read.
 * Passwords are never stored anywhere.
 */
const TOKEN_KEY = 'teamup.session';
let memoryToken = null;

export async function saveSessionToken(token) {
  memoryToken = token;
  if (isNative()) await SecureStorage.set(TOKEN_KEY, token);
}

export async function loadSessionToken() {
  if (!isNative()) return null;
  try {
    const value = await SecureStorage.get(TOKEN_KEY);
    memoryToken = typeof value === 'string' ? value : null;
  } catch {
    memoryToken = null;
  }
  return memoryToken;
}

export function currentSessionToken() {
  return memoryToken;
}

export async function clearSessionToken() {
  memoryToken = null;
  if (isNative()) {
    try {
      await SecureStorage.remove(TOKEN_KEY);
    } catch {
      /* already gone */
    }
  }
}

/** Non-secret device preferences (biometric toggle, push opt-in). */
export async function getPreference(key) {
  if (isNative()) return (await Preferences.get({ key })).value;
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export async function setPreference(key, value) {
  if (isNative()) {
    if (value == null) await Preferences.remove({ key });
    else await Preferences.set({ key, value: String(value) });
    return;
  }
  try {
    if (value == null) localStorage.removeItem(key);
    else localStorage.setItem(key, String(value));
  } catch {
    /* storage unavailable */
  }
}
