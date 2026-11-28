import { useEffect, useState } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { Fingerprint, KeyRound } from 'lucide-react';
import { nextStepFor, useAuth } from '@/context/AuthContext';
import { Button } from '@/components/ui/button';
import { Alert, Spinner } from '@/components/ui/feedback';
import { Logo } from './Logo';

function FullScreenLoader() {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-4">
      <Logo />
      <Spinner className="size-6 text-primary" label="Loading TeamUp AI" />
    </div>
  );
}

/** Native biometric gate shown when a stored session exists and biometrics are enabled. */
function BiometricLock() {
  const { unlockWithBiometrics, usePasswordInstead } = useAuth();
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const unlock = async () => {
    setBusy(true);
    setError(null);
    const r = await unlockWithBiometrics();
    setBusy(false);
    if (!r.ok && !r.expired) setError(r.cancelled ? null : r.message);
  };
  useEffect(() => {
    unlock();
    // Prompt once on mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <div className="safe-top safe-bottom flex min-h-dvh flex-col items-center justify-center gap-6 px-6 text-center">
      <Logo />
      <span className="flex size-20 items-center justify-center rounded-full bg-primary/10 text-primary">
        <Fingerprint className="size-10" aria-hidden="true" />
      </span>
      <div className="space-y-1">
        <h1 className="text-xl font-semibold">Unlock TeamUp AI</h1>
        <p className="text-sm text-muted-foreground">Use your fingerprint or device lock to continue.</p>
      </div>
      {error && <Alert variant="error" className="max-w-sm text-left">{error}</Alert>}
      <div className="flex w-full max-w-xs flex-col gap-2">
        <Button size="lg" onClick={unlock} disabled={busy}>
          <Fingerprint /> {busy ? 'Waiting…' : 'Unlock'}
        </Button>
        <Button size="lg" variant="ghost" onClick={usePasswordInstead}>
          <KeyRound /> Sign in with password
        </Button>
      </div>
    </div>
  );
}

/** Requires a session; locked sessions show the biometric gate. */
export function RequireAuth() {
  const { status } = useAuth();
  const location = useLocation();
  if (status === 'loading') return <FullScreenLoader />;
  if (status === 'locked') return <BiometricLock />;
  if (status === 'anonymous') return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  return <Outlet />;
}

/** Main features require proven GitHub ownership and a completed profile. */
export function RequireReady() {
  const { user } = useAuth();
  const location = useLocation();
  const next = nextStepFor(user);
  if (next !== '/app') return <Navigate to={next} replace state={{ from: location.pathname + location.search }} />;
  return <Outlet />;
}

/** Login/signup pages bounce signed-in users to their next step. */
export function PublicOnly() {
  const { status, user } = useAuth();
  const location = useLocation();
  if (status === 'loading') return <FullScreenLoader />;
  if (status === 'locked') return <BiometricLock />;
  if (status === 'authenticated') {
    const next = nextStepFor(user);
    const from = location.state?.from;
    return <Navigate to={next === '/app' && from?.startsWith('/') ? from : next} replace />;
  }
  return <Outlet />;
}
