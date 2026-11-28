import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '@/context/AuthContext';
import { useNetwork } from '@/context/NetworkContext';
import { cacheGet, cachePut, isCacheable } from '@/lib/offlineCache';

/**
 * Fetch data for a screen with offline fallback.
 * - Successful responses for cacheable keys are stored in IndexedDB (per user).
 * - On a network failure the last cached copy is shown with isCached=true so the
 *   UI can clearly label it as cached, read-only data.
 * - Refetches automatically when connectivity returns.
 */
export function useApiQuery(key, fetcher, { enabled = true, keepPrevious = true } = {}) {
  const { user } = useAuth();
  const { online } = useNetwork();
  const [state, setState] = useState({ data: undefined, loading: enabled, error: null, isCached: false, cachedAt: null });
  const fetcherRef = useRef(fetcher);
  fetcherRef.current = fetcher;
  const userId = user?.id;

  const run = useCallback(async () => {
    if (!enabled) return;
    setState((s) => ({ ...s, loading: true, error: null, data: keepPrevious ? s.data : undefined }));
    try {
      const data = await fetcherRef.current();
      setState({ data, loading: false, error: null, isCached: false, cachedAt: null });
      if (userId && isCacheable(key)) cachePut(userId, key, data);
    } catch (error) {
      if (error?.isNetwork && userId && isCacheable(key)) {
        const cached = await cacheGet(userId, key);
        if (cached) {
          setState({ data: cached.data, loading: false, error, isCached: true, cachedAt: cached.savedAt });
          return;
        }
      }
      setState((s) => ({ ...s, loading: false, error, isCached: false }));
    }
  }, [enabled, key, userId, keepPrevious]);

  useEffect(() => {
    run();
  }, [run]);

  const wasOnline = useRef(online);
  useEffect(() => {
    if (online && !wasOnline.current && state.isCached) run();
    wasOnline.current = online;
  }, [online, run, state.isCached]);

  const setData = useCallback((updater) => {
    setState((s) => ({ ...s, data: typeof updater === 'function' ? updater(s.data) : updater }));
  }, []);

  return { ...state, refetch: run, setData };
}
