import { useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { ExternalLink, Search, SlidersHorizontal, Trophy, UserPlus, UsersRound } from 'lucide-react';
import { api } from '@/api/endpoints';
import { useApiQuery } from '@/hooks/useApiQuery';
import { useDebounced } from '@/hooks/useDebounced';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, Select } from '@/components/ui/form';
import { Badge } from '@/components/ui/badge';
import { Avatar } from '@/components/ui/misc';
import { Skeleton } from '@/components/ui/feedback';
import { EmptyState, PageHeader, Pagination, QueryView, TechBadges, VerifiedBadge } from '@/components/common';
import { StudentCard } from '@/components/users/StudentCard';
import { InviteToTeamDialog } from '@/components/users/InviteToTeamDialog';
import { GitHubAnalyticsPanel } from '@/components/github/GitHubAnalyticsPanel';
import { TECHNOLOGIES } from '@/lib/technologies';
import { formatDate, label } from '@/lib/utils';

/** Reusable filter bar for student search. */
export function StudentFilters({ filters, onChange }) {
  return (
    <div className="grid gap-3 rounded-2xl border bg-card p-4 sm:grid-cols-2 lg:grid-cols-4">
      <label className="space-y-1.5 text-sm">
        <span className="font-medium">GitHub technology</span>
        <Select value={filters.technologies} onChange={(e) => onChange({ technologies: e.target.value })}>
          <option value="">Any</option>
          {TECHNOLOGIES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
        </Select>
      </label>
      <label className="space-y-1.5 text-sm">
        <span className="font-medium">College</span>
        <Input value={filters.college} onChange={(e) => onChange({ college: e.target.value })} placeholder="Any college" />
      </label>
      <label className="space-y-1.5 text-sm">
        <span className="font-medium">Availability</span>
        <Select value={filters.availability} onChange={(e) => onChange({ availability: e.target.value })}>
          <option value="">Any</option>
          <option value="AVAILABLE">Available</option>
          <option value="LIMITED">Limited</option>
          <option value="UNAVAILABLE">Not available</option>
        </Select>
      </label>
      <label className="space-y-1.5 text-sm">
        <span className="font-medium">Interest</span>
        <Input value={filters.interests} onChange={(e) => onChange({ interests: e.target.value })} placeholder="e.g. fintech" />
      </label>
    </div>
  );
}

export function SearchUsersPage() {
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState(params.get('q') ?? '');
  const [college, setCollege] = useState(params.get('college') ?? '');
  const [interests, setInterests] = useState(params.get('interests') ?? '');
  const [showFilters, setShowFilters] = useState(Boolean(params.get('technologies') || params.get('availability')));
  const dq = useDebounced(q);
  const dCollege = useDebounced(college);
  const dInterests = useDebounced(interests);
  const filters = {
    q: dq,
    technologies: params.get('technologies') ?? '',
    availability: params.get('availability') ?? '',
    college: dCollege,
    interests: dInterests,
    page: Number(params.get('page') ?? 1),
    limit: 12,
  };
  const query = useApiQuery(`users:${JSON.stringify(filters)}`, () => api.users.search(filters));

  const update = (patch) => {
    if ('college' in patch) return setCollege(patch.college);
    if ('interests' in patch) return setInterests(patch.interests);
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) (v ? next.set(k, v) : next.delete(k));
    if (!('page' in patch)) next.delete('page');
    setParams(next, { replace: true });
  };

  return (
    <>
      <PageHeader title="Search Users" description="Discover GitHub-verified students by name, GitHub username, skills or detected technologies." />
      <div className="mb-5 space-y-3">
        <div className="flex gap-2">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <Input aria-label="Search students" className="pl-9" placeholder="Name, @github, or a skill like “React”…" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <Button variant="outline" onClick={() => setShowFilters((s) => !s)} aria-expanded={showFilters}><SlidersHorizontal /> <span className="hidden sm:inline">Filters</span></Button>
        </div>
        {showFilters && <StudentFilters filters={{ ...filters, college, interests }} onChange={update} />}
      </div>
      <QueryView query={query} isEmpty={(d) => !d.items.length} empty={<EmptyState icon={UsersRound} title="No students found" description="Try a broader search or remove some filters." />}>
        {(d) => (
          <>
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{d.items.map((s) => <StudentCard key={s.id} student={s} />)}</div>
            <Pagination meta={d.meta} onPage={(p) => update({ page: String(p) })} />
          </>
        )}
      </QueryView>
    </>
  );
}

export function StudentProfilePage() {
  const { id } = useParams();
  const query = useApiQuery(`user:${id}`, () => api.users.get(id));
  const [inviting, setInviting] = useState(false);
  return (
    <QueryView query={query} skeleton={<div className="space-y-4"><Skeleton className="h-24 w-full" /><Skeleton className="h-64 w-full" /></div>}>
      {(s) => (
        <>
          <PageHeader back={{ to: '/app/users', label: 'Search Users' }} title="" />
          <div className="-mt-6 grid gap-6 lg:grid-cols-[340px_1fr]">
            <div className="space-y-4">
              <Card>
                <CardContent className="flex flex-col items-center gap-3 pt-6 text-center">
                  <Avatar src={s.profileImage} name={s.fullName} size="xl" />
                  <div>
                    <h1 className="text-xl font-bold">{s.fullName}</h1>
                    <p className="text-sm text-muted-foreground">{s.college}</p>
                  </div>
                  <VerifiedBadge verified={s.github.verified} synthetic={s.isSynthetic} />
                  {s.github.profileUrl && (
                    <a href={s.github.profileUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-sm text-primary hover:underline">
                      @{s.github.username} <ExternalLink className="size-3.5" aria-hidden="true" />
                    </a>
                  )}
                  {s.bio && <p className="text-sm text-muted-foreground">{s.bio}</p>}
                  <Badge variant={s.availability?.status === 'AVAILABLE' ? 'success' : 'secondary'}>
                    {label(s.availability?.status)} · {label(s.availability?.commitment)}{s.availability?.hoursPerWeek ? ` · ${s.availability.hoursPerWeek}h/week` : ''}
                  </Badge>
                  {!s.isSelf && <Button className="w-full" onClick={() => setInviting(true)} disabled={query.isCached}><UserPlus /> Invite to my team</Button>}
                </CardContent>
              </Card>
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">Self-declared</CardTitle>
                  <CardDescription>Not verified — shown for context only.</CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  <TechBadges items={s.skills} max={30} />
                  {s.interests.length > 0 && <p className="text-sm"><span className="text-muted-foreground">Interests:</span> {s.interests.join(', ')}</p>}
                  {s.portfolioLinks.length > 0 && (
                    <ul className="space-y-1 text-sm">
                      {s.portfolioLinks.map((l) => (
                        <li key={l.url}><a href={l.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-primary hover:underline">{l.label} <ExternalLink className="size-3" aria-hidden="true" /></a></li>
                      ))}
                    </ul>
                  )}
                </CardContent>
              </Card>
            </div>
            <div className="space-y-6">
              <Card>
                <CardHeader>
                  <CardTitle>Verified GitHub evidence</CardTitle>
                  <CardDescription>Technology-wise repository counts with supporting repositories.</CardDescription>
                </CardHeader>
                <CardContent><GitHubAnalyticsPanel analytics={s.githubAnalytics} /></CardContent>
              </Card>
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2"><Trophy className="size-5 text-primary" aria-hidden="true" /> Completed platform projects ({s.completedProjects.length})</CardTitle>
                  <CardDescription>Peer-confirmed by teammates — not independently verified.</CardDescription>
                </CardHeader>
                <CardContent>
                  {s.completedProjects.length === 0 ? (
                    <p className="text-sm text-muted-foreground">No peer-confirmed projects yet.</p>
                  ) : (
                    <ul className="divide-y">
                      {s.completedProjects.map((p) => (
                        <li key={p.teamId} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
                          <div>
                            <p className="font-medium">{p.teamName}</p>
                            <p className="text-muted-foreground">{p.role} · {p.memberCount} members · {formatDate(p.completedAt)}</p>
                          </div>
                          <a href={p.repositoryUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-primary hover:underline">Repository <ExternalLink className="size-3.5" aria-hidden="true" /></a>
                        </li>
                      ))}
                    </ul>
                  )}
                </CardContent>
              </Card>
              {s.teams.length > 0 && (
                <Card>
                  <CardHeader><CardTitle>Teams</CardTitle></CardHeader>
                  <CardContent className="flex flex-wrap gap-2">
                    {s.teams.map((t) => (
                      <Link key={t.id} to={`/app/teams/${t.id}`} className="rounded-lg border px-3 py-1.5 text-sm hover:border-primary hover:text-primary">
                        {t.name} <span className="text-muted-foreground">· {t.isLeader ? 'Leader' : t.role} · {label(t.lifecycleStatus)}</span>
                      </Link>
                    ))}
                  </CardContent>
                </Card>
              )}
            </div>
          </div>
          {!s.isSelf && <InviteToTeamDialog student={s} open={inviting} onClose={() => setInviting(false)} />}
        </>
      )}
    </QueryView>
  );
}
