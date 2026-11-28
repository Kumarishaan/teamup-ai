import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Eye, EyeOff } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useNetwork } from '@/context/NetworkContext';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/form';
import { Alert } from '@/components/ui/feedback';
import { Logo } from '@/components/layout/Logo';

export function AuthLayout({ title, subtitle, children, footer }) {
  return (
    <div className="safe-top safe-bottom flex min-h-dvh flex-col items-center justify-center px-4 py-10">
      <div className="w-full max-w-md space-y-6">
        <div className="flex flex-col items-center gap-4 text-center">
          <Link to="/" aria-label="TeamUp AI home"><Logo /></Link>
          <div className="space-y-1">
            <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
            {subtitle && <p className="text-sm text-muted-foreground">{subtitle}</p>}
          </div>
        </div>
        <div className="rounded-2xl border bg-card p-6 shadow-sm">{children}</div>
        {footer && <p className="text-center text-sm text-muted-foreground">{footer}</p>}
      </div>
    </div>
  );
}

export function PasswordInput({ field, ...props }) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="relative">
      <Input {...field} {...props} type={visible ? 'text' : 'password'} className="pr-11" />
      <button
        type="button"
        onClick={() => setVisible((v) => !v)}
        className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-muted-foreground hover:text-foreground"
        aria-label={visible ? 'Hide password' : 'Show password'}
        aria-pressed={visible}
      >
        {visible ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
      </button>
    </div>
  );
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function LoginPage() {
  const { login, notice, clearNotice } = useAuth();
  const { online } = useNetwork();
  const [form, setForm] = useState({ email: '', password: '' });
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async (e) => {
    e.preventDefault();
    const next = {};
    if (!EMAIL_RE.test(form.email.trim())) next.email = 'Enter a valid email address';
    if (!form.password) next.password = 'Enter your password';
    setErrors(next);
    if (Object.keys(next).length) return;
    setBusy(true);
    setFormError(null);
    clearNotice();
    try {
      await login(form.email.trim(), form.password);
      // PublicOnly guard redirects to the next step.
    } catch (err) {
      setFormError(err.message);
      setErrors(err.fieldErrors?.() ?? {});
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthLayout title="Welcome back" subtitle="Sign in to find your next team." footer={<>New here? <Link to="/signup" className="font-medium text-primary hover:underline">Create an account</Link></>}>
      <form onSubmit={submit} className="space-y-4" noValidate>
        {notice && <Alert variant="warning">{notice}</Alert>}
        {!online && <Alert variant="warning">You are offline. Signing in needs an internet connection.</Alert>}
        {formError && <Alert variant="error">{formError}</Alert>}
        <Field label="Email" error={errors.email} required>
          {(f) => <Input {...f} type="email" autoComplete="email" inputMode="email" value={form.email} onChange={set('email')} />}
        </Field>
        <Field label="Password" error={errors.password} required>
          {(f) => <PasswordInput field={f} autoComplete="current-password" value={form.password} onChange={set('password')} />}
        </Field>
        <Button type="submit" size="lg" className="w-full" disabled={busy || !online}>
          {busy ? 'Signing in…' : 'Sign in'}
        </Button>
      </form>
    </AuthLayout>
  );
}

const GH_RE = /^(https?:\/\/)?(www\.)?github\.com\/[A-Za-z0-9](?:[A-Za-z0-9]|-(?=[A-Za-z0-9])){0,38}\/?$/;

export function validateSignup(f) {
  const e = {};
  if (f.fullName.trim().length < 2) e.fullName = 'Enter your full name';
  if (!EMAIL_RE.test(f.email.trim())) e.email = 'Enter a valid email address';
  if (f.password.length < 8) e.password = 'Use at least 8 characters';
  else if (!/[A-Za-z]/.test(f.password) || !/\d/.test(f.password)) e.password = 'Include at least one letter and one number';
  if (f.confirmPassword !== f.password) e.confirmPassword = 'Passwords do not match';
  if (f.college.trim().length < 2) e.college = 'Enter your college';
  if (!GH_RE.test(f.githubUrl.trim())) e.githubUrl = 'Enter your GitHub profile URL, e.g. https://github.com/your-username';
  return e;
}

export function SignupPage() {
  const { register } = useAuth();
  const { online } = useNetwork();
  const [form, setForm] = useState({ fullName: '', email: '', password: '', confirmPassword: '', college: '', githubUrl: '' });
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async (e) => {
    e.preventDefault();
    const next = validateSignup(form);
    setErrors(next);
    if (Object.keys(next).length) return;
    setBusy(true);
    setFormError(null);
    try {
      await register({ ...form, email: form.email.trim(), githubUrl: form.githubUrl.trim() });
    } catch (err) {
      setFormError(err.message);
      setErrors(err.fieldErrors?.() ?? {});
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthLayout
      title="Create your account"
      subtitle="One account for students. You’ll verify your GitHub next."
      footer={<>Already have an account? <Link to="/login" className="font-medium text-primary hover:underline">Sign in</Link></>}
    >
      <form onSubmit={submit} className="space-y-4" noValidate>
        {formError && <Alert variant="error">{formError}</Alert>}
        <Field label="Full name" error={errors.fullName} required>
          {(f) => <Input {...f} autoComplete="name" value={form.fullName} onChange={set('fullName')} />}
        </Field>
        <Field label="Email" error={errors.email} required>
          {(f) => <Input {...f} type="email" autoComplete="email" inputMode="email" value={form.email} onChange={set('email')} />}
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Password" error={errors.password} hint="8+ characters with a letter and a number" required>
            {(f) => <PasswordInput field={f} autoComplete="new-password" value={form.password} onChange={set('password')} />}
          </Field>
          <Field label="Confirm password" error={errors.confirmPassword} required>
            {(f) => <PasswordInput field={f} autoComplete="new-password" value={form.confirmPassword} onChange={set('confirmPassword')} />}
          </Field>
        </div>
        <Field label="College" error={errors.college} required>
          {(f) => <Input {...f} autoComplete="organization" value={form.college} onChange={set('college')} />}
        </Field>
        <Field label="GitHub profile URL" error={errors.githubUrl} hint="You’ll prove you own this account with GitHub sign-in." required>
          {(f) => <Input {...f} type="url" inputMode="url" placeholder="https://github.com/your-username" value={form.githubUrl} onChange={set('githubUrl')} />}
        </Field>
        <Button type="submit" size="lg" className="w-full" disabled={busy || !online}>
          {busy ? 'Creating account…' : 'Create account'}
        </Button>
      </form>
    </AuthLayout>
  );
}
