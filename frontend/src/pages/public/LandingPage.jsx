import { Link } from 'react-router-dom';
import { BadgeCheck, Bot, Fingerprint, QrCode, Search, ShieldCheck, UserPlus, UsersRound } from 'lucide-react';
import { buttonVariants } from '@/components/ui/button';
import { Logo } from '@/components/layout/Logo';
import { useAuth } from '@/context/AuthContext';

const FEATURES = [
  { icon: UsersRound, title: 'Join a Team', text: 'Browse hackathon and project teams that are recruiting right now, filtered by skills and open roles.' },
  { icon: UserPlus, title: 'Create a Team', text: 'Post your idea, required technologies and roles. Approve every join request yourself.' },
  { icon: Search, title: 'Search Users', text: 'Find students by verified GitHub technologies, college, interests and availability.' },
  { icon: Bot, title: 'AI Assistant', text: '“Build my fintech team: React + backend + pitch.” Get ranked, explained matches and editable invite drafts.' },
];

const TRUST = [
  { icon: BadgeCheck, title: 'Verified GitHub evidence', text: 'Ownership proven with GitHub OAuth. Skills counted from real repository manifests — not README claims.' },
  { icon: ShieldCheck, title: 'You approve every action', text: 'The AI explains why it picked each person and never sends anything without your explicit approval.' },
  { icon: Fingerprint, title: 'Built for mobile', text: 'Android app with biometric unlock, push notifications, offline cache, voice input and QR team joining.' },
];

export function LandingPage() {
  const { status } = useAuth();
  const signedIn = status === 'authenticated';
  return (
    <div className="min-h-dvh">
      <header className="safe-top mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
        <Logo />
        <nav className="flex items-center gap-2">
          {signedIn ? (
            <Link to="/app" className={buttonVariants()}>Open app</Link>
          ) : (
            <>
              <Link to="/login" className={buttonVariants({ variant: 'ghost' })}>Sign in</Link>
              <Link to="/signup" className={buttonVariants()}>Get started</Link>
            </>
          )}
        </nav>
      </header>

      <main>
        <section className="mx-auto max-w-6xl px-4 pb-16 pt-10 text-center sm:px-6 sm:pt-20">
          <span className="inline-flex items-center gap-2 rounded-full border bg-card px-3 py-1 text-xs font-medium text-muted-foreground">
            <QrCode className="size-3.5 text-primary" aria-hidden="true" /> Hybrid mobile + web · Agentic AI concierge
          </span>
          <h1 className="mx-auto mt-6 max-w-3xl text-4xl font-bold tracking-tight text-balance sm:text-6xl">
            Build the right team, <span className="text-primary">faster.</span>
          </h1>
          <p className="mx-auto mt-5 max-w-2xl text-lg text-muted-foreground text-balance">
            TeamUp AI matches students for hackathons and projects using verified GitHub evidence and peer-confirmed project history —
            with an AI concierge that explains every recommendation and waits for your approval.
          </p>
          <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
            <Link to={signedIn ? '/app' : '/signup'} className={buttonVariants({ size: 'lg' })}>
              {signedIn ? 'Go to dashboard' : 'Create your free account'}
            </Link>
            {!signedIn && <Link to="/login" className={buttonVariants({ size: 'lg', variant: 'outline' })}>I already have an account</Link>}
          </div>
        </section>

        <section className="mx-auto grid max-w-6xl gap-4 px-4 pb-16 sm:grid-cols-2 sm:px-6 lg:grid-cols-4" aria-label="Main features">
          {FEATURES.map((f) => (
            <div key={f.title} className="rounded-2xl border bg-card p-5">
              <span className="flex size-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <f.icon className="size-5" aria-hidden="true" />
              </span>
              <h2 className="mt-4 font-semibold">{f.title}</h2>
              <p className="mt-1 text-sm text-muted-foreground">{f.text}</p>
            </div>
          ))}
        </section>

        <section className="border-y bg-card/50">
          <div className="mx-auto grid max-w-6xl gap-8 px-4 py-14 sm:px-6 md:grid-cols-3">
            {TRUST.map((t) => (
              <div key={t.title} className="flex gap-4">
                <t.icon className="mt-1 size-6 shrink-0 text-primary" aria-hidden="true" />
                <div>
                  <h2 className="font-semibold">{t.title}</h2>
                  <p className="mt-1 text-sm text-muted-foreground">{t.text}</p>
                </div>
              </div>
            ))}
          </div>
        </section>
      </main>

      <footer className="safe-bottom mx-auto max-w-6xl px-4 py-8 text-center text-xs text-muted-foreground sm:px-6">
        TeamUp AI · Built for the Microland 24-hour hackathon
      </footer>
    </div>
  );
}
