import { Capacitor } from '@capacitor/core';

/**
 * Frontend runtime configuration (VITE_* variables only — never secrets).
 *
 * - Web dev: leave VITE_API_BASE_URL empty → relative "/api/v1" via the Vite proxy.
 * - Web prod: same-origin "/api/v1" (backend serves the SPA) or the deployed API URL.
 * - Capacitor Android: MUST be an absolute https URL, because the WebView serves
 *   the app from https://localhost, not from the API host.
 */
const apiOrigin = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/+$/, '');

if (Capacitor.isNativePlatform() && !apiOrigin) {
  console.warn('[config] VITE_API_BASE_URL is empty — the Android app cannot reach the API.');
}

export const config = Object.freeze({
  appName: 'TeamUp AI',
  apiBaseUrl: `${apiOrigin}/api/v1`,
  requestTimeoutMs: 20_000,
  aiTimeoutMs: 60_000,
});
