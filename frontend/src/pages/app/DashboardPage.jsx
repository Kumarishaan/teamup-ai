import { Link } from 'react-router-dom';
import { ArrowRight, Bot, CheckCheck, Github, Mail, QrCode, Search, Trophy, UserPlus, Users, UsersRound } from 'lucide-react';
import { api } from '@/api/endpoints';
import { useAuth } from '@/context/AuthContext';
import { useApiQuery } from '@/hooks/useApiQuery';
import { CachedNotice, StatCard, TechBadges, VerifiedBadge } from '@/components/common';
import { ScanStatusBadge } from '@/components/github/GitHubAnalyticsPanel';
import { Alert } from '@/components/ui/feedback';
import { cn } from '@/lib/utils';

const ENTRY_POINTS = [
  { to: '/app/teams', title: 'Join a Team', text: 'Browse recruiting teams and request to join.', icon: UsersRound, tone: 'from-indigo-500 to-violet-500' },
  { to: '/app/teams/new', title: 'Create a Team', text: 'Post your idea, skills and open roles.', icon: UserPlus, tone: 'from-sky-500 to-cyan-500' },
  { to: '/app/users', title: 'Search Users', text: 'Find verified students by technology.', icon: Search, tone: 'from-emerald-500 to-teal-500' },
  { to: '/app/assistant', title: 'AI Assistant', text: 'Describe your goal — get explained matches.', icon: Bot, tone: 'from-fuchsia-500 to-pink-500' },
];

export function DashboardPage() {
  const { user } = useAuth();
  const query = useApiQuery('dashboard', () => api.dashboard());
  const d = query.data;
  const firstName = user?.profile?.fullName?.split(' ')[0];

  return (
    <div className="space-y-8">
      {query.isCached && <CachedNotice cachedAt={query.cachedAt} />}
      <section className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-sm text-muted-foreground">Welcome back{firstName ? `, ${firstName}` : ''} 👋</p>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">What are we building today?</h1>
        </div>
        <VerifiedBadge verified={user?.flags?.githubVerified} synthetic={user?.isSynthetic} />
      </section>

      {/* Exactly four primary entry points */}
      <section aria-label="Main features" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {ENTRY_POINTS.map((e) => (
          <Link
            key={e.to}
            to={e.to}
            className="group relative overflow-hidden rounded-2xl border bg-card p-4 transition-all hover:-translate-y-0.5 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:p-5"
          >
            <span className={cn('flex size-11 items-center justify-center rounded-xl bg-gradient-to-br text-white shadow-sm', e.tone)}>
              <e.icon className="size-5" aria-hidden="true" />
            </span>
            <h2 className="mt-4 font-semibold">{e.title}</h2>
            <p className="mt-1 hidden text-sm text-muted-foreground sm:block">{e.text}</p>
            <ArrowRight className="absolute right-4 top-4 size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
          </Link>
        ))}
      </section>

      <section aria-label="Your summary" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard icon={Users} label="Active teams" value={d?.activeTeams ?? 0} hint={d ? `${d.ledTeams} led by you` : null} to="/app/my-teams" loading={query.loading && !d} />
        <StatCard icon={Mail} label="Pending invitations" value={d?.pendingInvitations ?? 0} hint={d?.outgoingPending ? `${d.outgoingPending} sent, awaiting reply` : null} to="/app/invitations" loading={query.loading && !d} />
        <StatCard icon={Trophy} label="Completed projects" value={d?.completedProjects ?? 0} hint="Peer-confirmed on TeamUp" to="/app/completions" loading={query.loading && !d} />
        <StatCard icon={CheckCheck} label="Awaiting your confirmation" value={d?.pendingConfirmations ?? 0} to="/app/completions" loading={query.loading && !d} />
      </section>

      {d?.pendingConfirmations > 0 && (
        <Alert variant="warning" title="Teammates need your confirmation" action={<Link to="/app/completions" className="text-sm font-medium text-primary">Review</Link>}>
          A project you worked on was submitted as completed.
        </Alert>
      )}

      <section className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-2xl border bg-card p-5">
          <div className="mb-3 flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 font-semibold"><Github className="size-5" aria-hidden="true" /> Your verified GitHub evidence</h2>
            {d?.github && <ScanStatusBadge status={d.github.scanStatus} />}
          </div>
          {d?.github?.technologies?.length ? (
            <>
              <p className="mb-3 text-sm text-muted-foreground">{d.github.eligibleRepoCount} eligible repositories analyzed.</p>
              <TechBadges items={d.github.technologies.map((t) => t.technology)} counts={Object.fromEntries(d.github.technologies.map((t) => [t.technology, t.count]))} max={8} />
            </>
          ) : (
            <p className="text-sm text-muted-foreground">Your repository analysis will appear here once the scan finishes.</p>
          )}
          <Link to="/app/github" className="mt-4 inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline">
            View analytics <ArrowRight className="size-4" aria-hidden="true" />
          </Link>
        </div>
        <div className="rounded-2xl border bg-gradient-to-br from-primary/10 via-card to-card p-5">
          <h2 className="flex items-center gap-2 font-semibold"><QrCode className="size-5 text-primary" aria-hidden="true" /> Got a team invite code?</h2>
          <p className="mt-1 text-sm text-muted-foreground">Scan a team’s QR code in the Android app, or enter the invite code to see the team and request to join.</p>
          <Link to="/app/join" className="mt-4 inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline">
            Join with QR or code <ArrowRight className="size-4" aria-hidden="true" />
          </Link>
        </div>
      </section>
    </div>
  );
}
