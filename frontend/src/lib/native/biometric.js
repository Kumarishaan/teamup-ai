import { BiometricAuth } from '@aparajita/capacitor-biometric-auth';
import { getPreference, setPreference } from './secureStorage';
import { isNative } from './platform';

const PREF = 'teamup.biometricEnabled';

/** { available, reason } — never throws. */
export async function biometricAvailability() {
  if (!isNative()) return { available: false, reason: 'Biometric login is available in the Android app.' };
  try {
    const info = await BiometricAuth.checkBiometry();
    if (info.isAvailable || info.deviceIsSecure) return { available: true, reason: null, type: info.biometryType };
    return { available: false, reason: info.reason || 'No fingerprint or face unlock is enrolled on this device.' };
  } catch (err) {
    return { available: false, reason: err?.message || 'Biometrics are not supported on this device.' };
  }
}

export async function isBiometricEnabled() {
  return isNative() && (await getPreference(PREF)) === 'true';
}

export async function setBiometricEnabled(enabled) {
  await setPreference(PREF, enabled ? 'true' : null);
}

/**
 * Prompt for biometrics. Returns { ok: true } or { ok: false, cancelled, message }.
 * Falls back to the device PIN/pattern where biometrics are unavailable.
 */
export async function authenticateBiometric(reason = 'Unlock TeamUp AI') {
  try {
    await BiometricAuth.authenticate({
      reason,
      cancelTitle: 'Use password',
      allowDeviceCredential: true,
      androidTitle: 'Unlock TeamUp AI',
      androidSubtitle: 'Confirm it’s you',
      androidConfirmationRequired: false,
    });
    return { ok: true };
  } catch (err) {
    const code = String(err?.code || '');
    const cancelled = /cancel/i.test(code) || /cancel/i.test(err?.message || '');
    return { ok: false, cancelled, message: cancelled ? 'Biometric unlock cancelled' : err?.message || 'Biometric authentication failed' };
  }
}
