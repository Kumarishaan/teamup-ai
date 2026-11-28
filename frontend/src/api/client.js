import axios from 'axios';
import { config } from '@/lib/config';
import { isNative } from '@/lib/native/platform';
import { currentSessionToken } from '@/lib/native/secureStorage';

/**
 * Shared Axios instance.
 * - Web: session in an httpOnly cookie + CSRF header on every request.
 * - Android: bearer token from Keystore-backed storage + native client header.
 */
export const apiClient = axios.create({
  baseURL: config.apiBaseUrl,
  timeout: config.requestTimeoutMs,
  withCredentials: true,
  headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'TeamUpAI' },
});

/** Normalized error thrown by the client for every failed request. */
export class ApiRequestError extends Error {
  constructor({ status, code, message, details }) {
    super(message);
    this.name = 'ApiRequestError';
    this.status = status;
    this.code = code;
    this.details = details;
  }

  get isNetwork() {
    return this.status === 0;
  }

  /** Map server validation details to { field: message } for forms. */
  fieldErrors() {
    const out = {};
    for (const d of this.details ?? []) if (d?.field && !out[d.field]) out[d.field] = d.message;
    return out;
  }
}

const listeners = new Set();
/** Subscribe to expired-session events (used by AuthContext). */
export function onSessionExpired(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

apiClient.interceptors.request.use((request) => {
  if (isNative()) {
    request.headers['X-Client-Platform'] = 'native';
    const token = currentSessionToken();
    if (token) request.headers.Authorization = `Bearer ${token}`;
  }
  return request;
});

export function normalizeError(error) {
  if (error instanceof ApiRequestError) return error;
  if (error?.response) {
    const { status, data } = error.response;
    return new ApiRequestError({
      status,
      code: data?.error?.code || 'HTTP_ERROR',
      message: data?.error?.message || `Request failed with status ${status}`,
      details: data?.error?.details,
    });
  }
  const timedOut = error?.code === 'ECONNABORTED';
  return new ApiRequestError({
    status: 0,
    code: timedOut ? 'TIMEOUT' : 'NETWORK_ERROR',
    message: timedOut ? 'The server took too long to respond' : 'You appear to be offline or the server is unreachable.',
  });
}

apiClient.interceptors.response.use(
  // Unwrap the backend envelope: { success, message, data, meta }
  (response) => response.data,
  (error) => {
    const err = normalizeError(error);
    const url = error?.config?.url || '';
    if (err.status === 401 && !url.includes('/auth/login') && !url.includes('/auth/me')) {
      listeners.forEach((fn) => fn(err));
    }
    return Promise.reject(err);
  },
);
