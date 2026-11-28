import { BarcodeFormat, BarcodeScanner } from '@capacitor-mlkit/barcode-scanning';
import { isNative } from './platform';

/** QR scanning is native-only; the web app uses the join URL or a typed invite code. */
export async function scannerSupport() {
  if (!isNative()) return { supported: false, reason: 'QR scanning is available in the Android app. Enter the invite code instead.' };
  try {
    const { supported } = await BarcodeScanner.isSupported();
    return supported ? { supported: true } : { supported: false, reason: 'This device cannot scan QR codes.' };
  } catch {
    return { supported: false, reason: 'This device cannot scan QR codes.' };
  }
}

/**
 * Scan one QR code. Resolves with the raw text, or null if cancelled.
 * Throws Error('PERMISSION_DENIED') when camera access is refused.
 */
export async function scanQrCode() {
  let perm = await BarcodeScanner.checkPermissions();
  if (perm.camera !== 'granted' && perm.camera !== 'limited') perm = await BarcodeScanner.requestPermissions();
  if (perm.camera !== 'granted' && perm.camera !== 'limited') throw new Error('PERMISSION_DENIED');

  // Google code scanner module (Android) is downloaded on demand by Play Services.
  try {
    const { available } = await BarcodeScanner.isGoogleBarcodeScannerModuleAvailable();
    if (!available) await BarcodeScanner.installGoogleBarcodeScannerModule();
  } catch {
    /* not applicable on this platform */
  }

  try {
    const { barcodes } = await BarcodeScanner.scan({ formats: [BarcodeFormat.QrCode] });
    return barcodes?.[0]?.rawValue ?? null;
  } catch (err) {
    if (/cancel/i.test(err?.message || '')) return null;
    throw err;
  }
}
