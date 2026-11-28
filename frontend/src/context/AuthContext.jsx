import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '@/api/endpoints';
import { onSessionExpired } from '@/api/client';
import { authenticateBiometric, isBiometricEnabled, setBiometricEnabled } from '@/lib/native/biometric';
import { isNative } from '@/lib/native/platform';
import { clearSessionToken, loadSessionToken, saveSessionToken } from '@/lib/native/secureStorage';
import { disablePushListeners } from '@/lib/native/push';
import { cacheClearUser, cacheGet, cachePut } from '@/lib/offlineCache';

const AuthContext = createContext(null);

/** Where a signed-in user should go next, based on verification and onboarding. */
export function nextStepFor(user) {
  if (!user) return '/login';
  if (!user.flags?.githubVerified) return '/verify-github';
  if (!user.flags?.onboardingCompleted) return '/onboarding';
  return '/app';
}

/**
 * status: 'loading' | 'locked' (native biometric gate) | 'authenticated' | 'anonymous'
 */
export function AuthProvider({ children }) {
  const [status, setStatus] = useState('loading');
  const [user, setUser] = useState(null);
  const [notice, setNotice] = useState(null);
  const userRef = useRef(null);
  userRef.current = user;

  const applyUser = useCallback((u) => {
    setUser(u);
    setStatus(u ? 'authenticated' : 'anonymous');
    if (u) cachePut(u.id, 'me', u);
  }, []);

  const loadMe = useCallback(async () => {
    try {
      const me = await api.auth.me();
      applyUser(me);
      return me;
    } catch (err) {
      if (err.isNetwork) {
        // Offline on launch: fall back to the cached profile (read-only mode).
        let lastId = null;
        try {
          lastId = localStorage.getItem('teamup.lastUserId');
        } catch {
          /* storage unavailable */
        }
        const cached = lastId ? await cacheGet(lastId, 'me') : null;
        if (cached) {
          setUser({ ...cached.data, offline: true });
          setStatus('authenticated');
          return cached.data;
        }
      }
      if (err.status === 401) await clearSessionToken();
      applyUser(null);
      return null;
    }
  }, [applyUser]);

  // Boot: web → cookie session; native → secure-storage token (optionally behind biometrics).
  useEffect(() => {
    (async () => {
      if (isNative()) {
        const token = await loadSessionToken();
        if (!token) return applyUser(null);
        if (await isBiometricEnabled()) return setStatus('locked');
      }
      await loadMe();
    })();
  }, [applyUser, loadMe]);

  useEffect(
    () =>
      onSessionExpired(async () => {
        await clearSessionToken();
        setNotice('Your session expired. Please sign in again.');
        applyUser(null);
      }),
    [applyUser],
  );

  const unlockWithBiometrics = useCallback(async () => {
    const result = await authenticateBiometric();
    if (!result.ok) return result;
    const me = await loadMe();
    if (!me) {
      setNotice('Your saved session has expired. Please sign in with your password.');
      return { ok: false, expired: true };
    }
    return { ok: true };
  }, [loadMe]);

  const usePasswordInstead = useCallback(async () => {
    await clearSessionToken();
    applyUser(null);
  }, [applyUser]);

  const handleSession = useCallback(
    async (result) => {
      if (result.session?.token) await saveSessionToken(result.session.token);
      try {
        localStorage.setItem('teamup.lastUserId', result.user.id);
      } catch {
        /* ignore */
      }
      setNotice(null);
      applyUser(result.user);
      return result.user;
    },
    [applyUser],
  );

  const login = useCallback(async (email, password) => handleSession(await api.auth.login({ email, password })), [handleSession]);
  const register = useCallback(async (body) => handleSession(await api.auth.register(body)), [handleSession]);

  const logout = useCallback(async () => {
    const current = userRef.current;
    try {
      await api.auth.logout(); // server also revokes this session's push tokens
    } catch {
      /* offline or already expired — still clear locally */
    }
    await disablePushListeners();
    await clearSessionToken();
    await setBiometricEnabled(false);
    if (current) await cacheClearUser(current.id);
    applyUser(null);
  }, [applyUser]);

  const value = useMemo(
    () => ({
      status,
      user,
      notice,
      clearNotice: () => setNotice(null),
      login,
      register,
      logout,
      refreshUser: loadMe,
      setUser: applyUser,
      unlockWithBiometrics,
      usePasswordInstead,
    }),
    [status, user, notice, login, register, logout, loadMe, applyUser, unlockWithBiometrics, usePasswordInstead],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);
