import { useCallback, useState } from 'react';
import { useNetwork } from '@/context/NetworkContext';
import { useToast } from '@/context/ToastContext';

/**
 * Run a network-dependent action with consistent UX:
 * - refuses immediately while offline (no misleading success),
 * - tracks `busy`, shows success/error toasts with the server's message.
 * Returns [run, busy]. run() resolves to the result or undefined on failure.
 */
export function useAction() {
  const { online } = useNetwork();
  const toast = useToast();
  const [busy, setBusy] = useState(false);

  const run = useCallback(
    async (fn, { success, onError, rethrow = false } = {}) => {
      if (!online) {
        toast.error('You are offline. This action needs an internet connection.');
        return undefined;
      }
      setBusy(true);
      try {
        const result = await fn();
        if (success) toast.success(typeof success === 'function' ? success(result) : success);
        return result;
      } catch (err) {
        onError?.(err);
        // Callers that rethrow or pass onError render the error themselves.
        if (!onError && !rethrow) toast.error(err?.message || 'Something went wrong');
        if (rethrow) throw err;
        return undefined;
      } finally {
        setBusy(false);
      }
    },
    [online, toast],
  );

  return [run, busy];
}
