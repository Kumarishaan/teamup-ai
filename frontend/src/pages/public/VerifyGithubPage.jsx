import { useEffect, useState } from 'react';
import { Navigate, useSearchParams } from 'react-router-dom';
import { BadgeCheck, Github, LogOut, ShieldCheck, TriangleAlert } from 'lucide-react';
import { api } from '@/api/endpoints';
import { useAuth } from '@/context/AuthContext';
import { Button } from '@/components/ui/button';
import { Alert } from '@/components/ui/feedback';
import { openExternal } from '@/lib/native/appLinks';
import { isNative } from '@/lib/native/platform';
import { AuthLayout } from './AuthPages';

const RESULT_MESSAGES = {
  verified: { variant: 'success', title: 'GitHub account verified', text: 'Ownership confirmed. Your repositories are being analyzed in the background.' },
  mismatch: { variant: 'error', title: 'Account mismatch', text: null },
  already_linked: { variant: 'error', title: 'Already linked', text: 'This GitHub account is already linked to another TeamUp AI user.' },
  invalid_state: { variant: 'error', title: 'Verification link expired', text: 'The verification session expired or was already used. Please try again.' },
  denied: { variant: 'warning', title: 'Authorization cancelled', text: 'You cancelled GitHub sign-in. Verify to unlock team features.' },
  error: { variant: 'error', title: 'Verification failed', text: 'GitHub could not be reached. Please try again.' },
};

export function VerifyGithubPage() {
  const { user, refreshUser, logout } = useAuth();
  const [params, setParams] = useSearchParams();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const result = params.get('result');

  // Returning from GitHub: the redirect only carries a hint; reload the truth from the API.
  useEffect(() => {
    if (result) refreshUser();
  }, [result, refreshUser]);

  if (user?.flags?.githubVerified && !result) return <Navigate to={user.flags.onboardingCompleted ? '/app' : '/onboarding'} replace />;

  const status = user?.github?.verificationStatus;
  const message = result ? RESULT_MESSAGES[result] ?? RESULT_MESSAGES.error : null;

  const start = async () => {
    setBusy(true);
    setError(null);
    try {
      const { authorizeUrl } = await api.github.startOAuth(isNative() ? 'native' : 'web');
      await openExternal(authorizeUrl);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const verified = user?.flags?.githubVerified;
  return (
    <AuthLayout title={verified ? 'You’re verified!' : 'Verify your GitHub account'} subtitle={`Signed in as ${user?.email}`}>
      <div className="space-y-5">
        {message && (
          <Alert variant={message.variant} title={message.title}>
            {result === 'mismatch'
              ? `You signed in to GitHub as @${user?.github?.lastAttemptUsername}, but registered https://github.com/${user?.github?.submittedUsername}. Sign in to GitHub with the registered account and try again.`
              : message.text}
          </Alert>
        )}
        {error && <Alert variant="error">{error}</Alert>}

        <div className="flex items-center gap-3 rounded-xl border p-4">
          <Github className="size-8 shrink-0" aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <p className="truncate font-medium">github.com/{user?.github?.submittedUsername}</p>
            <p className="text-sm text-muted-foreground">
              Status:{' '}
              <span className={verified ? 'font-medium text-success' : status === 'MISMATCH' || status === 'FAILED' ? 'font-medium text-destructive' : 'font-medium'}>
                {verified ? 'Verified' : status === 'MISMATCH' ? 'Mismatch' : status === 'FAILED' ? 'Failed' : 'Pending verification'}
              </span>
            </p>
          </div>
          {verified ? <BadgeCheck className="size-6 text-success" aria-label="Verified" /> : status === 'MISMATCH' && <TriangleAlert className="size-6 text-destructive" aria-hidden="true" />}
        </div>

        {verified ? (
          <Button size="lg" className="w-full" onClick={() => setParams({})}>Continue to profile setup</Button>
        ) : (
          <>
            <ul className="space-y-2 text-sm text-muted-foreground">
              <li className="flex gap-2"><ShieldCheck className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />We only read your public profile. No access to private repositories.</li>
              <li className="flex gap-2"><ShieldCheck className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />The GitHub token is used once on our server and immediately discarded.</li>
              {isNative() && <li className="flex gap-2"><ShieldCheck className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />GitHub opens in your browser, then returns you to the app.</li>}
            </ul>
            <Button size="lg" className="w-full bg-[#24292f] text-white hover:bg-[#24292f]/90 dark:bg-white dark:text-[#24292f] dark:hover:bg-white/90" onClick={start} disabled={busy}>
              <Github /> {busy ? 'Opening GitHub…' : 'Verify with GitHub'}
            </Button>
          </>
        )}
        <Button variant="ghost" className="w-full" onClick={logout}>
          <LogOut /> Sign out
        </Button>
      </div>
    </AuthLayout>
  );
}
