import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, Fingerprint, Github, LogOut, Monitor, Moon, Sun } from 'lucide-react';
import { api } from '@/api/endpoints';
import { useAuth } from '@/context/AuthContext';
import { useTheme } from '@/context/ThemeContext';
import { useToast } from '@/context/ToastContext';
import { useAction } from '@/hooks/useAction';
import { useApiQuery } from '@/hooks/useApiQuery';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Alert } from '@/components/ui/feedback';
import { Switch } from '@/components/ui/misc';
import { PageHeader, QueryView, VerifiedBadge } from '@/components/common';
import { ProfileForm } from '@/components/users/ProfileForm';
import { GitHubAnalyticsPanel } from '@/components/github/GitHubAnalyticsPanel';
import { AuthLayout } from '@/pages/public/AuthPages';
import { biometricAvailability, isBiometricEnabled, setBiometricEnabled, authenticateBiometric } from '@/lib/native/biometric';
import { pushSupport } from '@/lib/native/push';
import { getPreference, setPreference } from '@/lib/native/secureStorage';
import { PUSH_PREF, registerPush } from '@/components/layout/useNativeBootstrap';
import { disablePushListeners } from '@/lib/native/push';
import { cn } from '@/lib/utils';

export function OnboardingPage() {
  const { user, setUser } = useAuth();
  const navigate = useNavigate();
  const [run, busy] = useAction();
  const save = async (body) => {
    const updated = await run(() => api.profile.update(body), { rethrow: true });
    if (!updated) return;
    setUser(updated);
    if (updated.flags.onboardingCompleted) navigate('/app', { replace: true });
  };
  return (
    <AuthLayout title="Set up your profile" subtitle="Tell teammates what you build. Your verified GitHub evidence is added automatically.">
      <ProfileForm initial={user?.profile} onSubmit={save} busy={busy} submitLabel="Finish & go to dashboard" />
    </AuthLayout>
  );
}

function ThemePicker() {
  const { preference, setTheme } = useTheme();
  const options = [
    { value: 'light', label: 'Light', icon: Sun },
    { value: 'dark', label: 'Dark', icon: Moon },
    { value: 'system', label: 'System', icon: Monitor },
  ];
  return (
    <div role="radiogroup" aria-label="Theme" className="grid grid-cols-3 gap-2">
      {options.map((o) => (
        <button
          key={o.value}
          role="radio"
          aria-checked={preference === o.value}
          onClick={() => setTheme(o.value)}
          className={cn(
            'flex flex-col items-center gap-1.5 rounded-xl border p-3 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
            preference === o.value ? 'border-primary bg-primary/5 text-primary' : 'hover:bg-muted',
          )}
        >
          <o.icon className="size-5" aria-hidden="true" />
          {o.label}
        </button>
      ))}
    </div>
  );
}

function SecuritySettings() {
  const toast = useToast();
  const navigate = useNavigate();
  const [bio, setBio] = useState({ available: false, enabled: false, reason: null, loading: true });
  const [push, setPush] = useState({ supported: false, enabled: false, reason: null });

  useEffect(() => {
    (async () => {
      const [avail, enabled, ps, pref] = await Promise.all([biometricAvailability(), isBiometricEnabled(), pushSupport(), getPreference(PUSH_PREF)]);
      setBio({ ...avail, enabled, loading: false });
      setPush({ ...ps, enabled: pref === 'true' });
    })();
  }, []);

  const toggleBio = async (on) => {
    if (on) {
      // Confirm the user can pass biometrics before enabling the lock.
      const r = await authenticateBiometric('Enable biometric unlock');
      if (!r.ok) return toast.error(r.cancelled ? 'Biometric setup cancelled' : r.message);
    }
    await setBiometricEnabled(on);
    setBio((b) => ({ ...b, enabled: on }));
    toast.success(on ? 'Biometric unlock enabled' : 'Biometric unlock disabled');
  };

  const togglePush = async (on) => {
    if (on) {
      const result = await registerPush(navigate);
      if (result !== 'granted') return toast.error(result === 'denied' ? 'Notification permission was denied. Enable it in Android settings.' : 'Push is not available.');
      await setPreference(PUSH_PREF, 'true');
    } else {
      await disablePushListeners();
      await setPreference(PUSH_PREF, null);
    }
    setPush((p) => ({ ...p, enabled: on }));
    toast.success(on ? 'Push notifications enabled' : 'Push notifications disabled');
  };

  return (
    <div className="space-y-4">
      <div className="flex items-start gap-3">
        <Fingerprint className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden="true" />
        <div className="flex-1">
          <label htmlFor="bio-switch" className="font-medium">Biometric unlock</label>
          <p className="text-sm text-muted-foreground">{bio.available ? 'Unlock your saved session with fingerprint or device lock. Your password is never stored.' : bio.reason}</p>
        </div>
        <Switch id="bio-switch" label="Biometric unlock" checked={bio.enabled} disabled={!bio.available || bio.loading} onChange={toggleBio} />
      </div>
      <div className="flex items-start gap-3">
        <Bell className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden="true" />
        <div className="flex-1">
          <label htmlFor="push-switch" className="font-medium">Push notifications</label>
          <p className="text-sm text-muted-foreground">{push.supported ? 'Invitations, join requests and project confirmations on this device.' : push.reason}</p>
        </div>
        <Switch id="push-switch" label="Push notifications" checked={push.enabled} disabled={!push.supported} onChange={togglePush} />
      </div>
    </div>
  );
}

export function ProfileSettingsPage() {
  const { user, setUser, logout } = useAuth();
  const navigate = useNavigate();
  const [run, busy] = useAction();
  const save = async (body) => {
    const updated = await run(() => api.profile.update(body), { success: 'Profile saved', rethrow: true });
    if (updated) setUser(updated);
  };
  return (
    <>
      <PageHeader title="Profile & Settings" description="Manage how other students see you, your theme and device security." />
      <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
        <Card>
          <CardHeader>
            <CardTitle>Profile</CardTitle>
            <CardDescription>Self-declared information (not verified).</CardDescription>
          </CardHeader>
          <CardContent>
            <ProfileForm key={user?.id} initial={user?.profile} onSubmit={save} busy={busy} />
          </CardContent>
        </Card>
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2"><Github className="size-5" aria-hidden="true" /> GitHub</CardTitle>
              <CardDescription>
                <a className="hover:underline" href={user?.github?.profileUrl} target="_blank" rel="noopener noreferrer">@{user?.github?.username}</a>
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <VerifiedBadge verified={user?.flags?.githubVerified} synthetic={user?.isSynthetic} />
              <p className="text-sm text-muted-foreground">Verification status is set only by GitHub OAuth and cannot be edited.</p>
              <Button variant="outline" size="sm" onClick={() => navigate('/app/github')}>View GitHub analytics</Button>
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle>Appearance</CardTitle></CardHeader>
            <CardContent><ThemePicker /></CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle>Device & security</CardTitle></CardHeader>
            <CardContent><SecuritySettings /></CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Account</CardTitle>
              <CardDescription>{user?.email}</CardDescription>
            </CardHeader>
            <CardContent>
              <Button variant="destructive" className="w-full" onClick={async () => { await logout(); navigate('/login', { replace: true }); }}>
                <LogOut /> Sign out of this device
              </Button>
            </CardContent>
          </Card>
        </div>
      </div>
    </>
  );
}

export function GitHubAnalyticsPage() {
  const query = useApiQuery('github:me', () => api.github.myAnalytics());
  const [run, busy] = useAction();
  const scanning = ['RUNNING', 'QUEUED'].includes(query.data?.scanStatus);

  // Poll while a scan is in progress.
  useEffect(() => {
    if (!scanning) return undefined;
    const t = setInterval(query.refetch, 4000);
    return () => clearInterval(t);
  }, [scanning, query.refetch]);

  const refresh = () =>
    run(() => api.github.refresh(), { success: 'Re-analysis queued' }).then((d) => d && query.setData(d));

  return (
    <>
      <PageHeader
        title="GitHub Analytics"
        description="Verified evidence from your public repositories. Forks and empty repositories don’t count. README text is never used."
      />
      <Card>
        <CardContent className="pt-6">
          <QueryView query={query}>
            {(data) => <GitHubAnalyticsPanel analytics={data} canRefresh onRefresh={refresh} refreshing={busy} />}
          </QueryView>
        </CardContent>
      </Card>
      <Alert variant="info" className="mt-6" title="How counting works">
        Each technology is counted once per eligible repository, detected from GitHub’s language statistics and dependency/config files
        (package.json, requirements.txt, pom.xml, Dockerfile…) including nested frontend/backend folders.
      </Alert>
    </>
  );
}
