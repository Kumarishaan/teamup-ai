import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Plus, Search, SlidersHorizontal, UsersRound } from 'lucide-react';
import { api } from '@/api/endpoints';
import { useApiQuery } from '@/hooks/useApiQuery';
import { useAction } from '@/hooks/useAction';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input, Select } from '@/components/ui/form';
import { Tabs } from '@/components/ui/misc';
import { EmptyState, ListSkeleton, PageHeader, Pagination, QueryView } from '@/components/common';
import { TeamCard } from '@/components/teams/TeamCard';
import { TeamForm } from '@/components/teams/TeamForm';
import { TECHNOLOGIES } from '@/lib/technologies';
import { useDebounced } from '@/hooks/useDebounced';

export function JoinTeamsPage() {
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState(params.get('q') ?? '');
  const debouncedQ = useDebounced(q);
  const [showFilters, setShowFilters] = useState(false);
  const filters = {
    q: debouncedQ,
    type: params.get('type') ?? '',
    technologies: params.get('technologies') ?? '',
    recruitment: params.get('recruitment') ?? 'OPEN',
    hasOpenPositions: params.get('hasOpenPositions') ?? 'true',
    page: Number(params.get('page') ?? 1),
    limit: 12,
  };
  const key = `teams:${JSON.stringify(filters)}`;
  const query = useApiQuery(key, () => api.teams.discover(filters));

  const update = (patch) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) {
      if (v === '' || v == null) next.delete(k);
      else next.set(k, v);
    }
    if (!('page' in patch)) next.delete('page');
    setParams(next, { replace: true });
  };

  return (
    <>
      <PageHeader
        title="Join a Team"
        description="Teams created by other students that are looking for teammates."
        actions={<Link to="/app/teams/new" className={buttonVariants({ variant: 'outline' })}><Plus /> Create a team</Link>}
      />
      <div className="mb-5 space-y-3">
        <div className="flex gap-2">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <Input aria-label="Search teams by name" placeholder="Search teams or hackathons…" className="pl-9" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <Button variant="outline" onClick={() => setShowFilters((s) => !s)} aria-expanded={showFilters} aria-controls="team-filters">
            <SlidersHorizontal /> <span className="hidden sm:inline">Filters</span>
          </Button>
        </div>
        <Tabs
          label="Team type"
          value={filters.type}
          onChange={(v) => update({ type: v })}
          items={[{ value: '', label: 'All' }, { value: 'HACKATHON', label: 'Hackathons' }, { value: 'PROJECT', label: 'Projects' }]}
        />
        {showFilters && (
          <div id="team-filters" className="grid gap-3 rounded-2xl border bg-card p-4 sm:grid-cols-3">
            <label className="space-y-1.5 text-sm">
              <span className="font-medium">Technology</span>
              <Select value={filters.technologies} onChange={(e) => update({ technologies: e.target.value })}>
                <option value="">Any technology</option>
                {TECHNOLOGIES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
              </Select>
            </label>
            <label className="space-y-1.5 text-sm">
              <span className="font-medium">Recruitment status</span>
              <Select value={filters.recruitment} onChange={(e) => update({ recruitment: e.target.value })}>
                <option value="OPEN">Recruiting</option>
                <option value="CLOSED">Not recruiting</option>
                <option value="ALL">All</option>
              </Select>
            </label>
            <label className="space-y-1.5 text-sm">
              <span className="font-medium">Positions</span>
              <Select value={filters.hasOpenPositions} onChange={(e) => update({ hasOpenPositions: e.target.value })}>
                <option value="true">Has open positions</option>
                <option value="false">Any</option>
              </Select>
            </label>
          </div>
        )}
      </div>
      <QueryView
        query={query}
        isEmpty={(d) => !d.items.length}
        empty={<EmptyState icon={UsersRound} title="No teams match" description="Try different filters, or create your own team and let others find you." action={<Link to="/app/teams/new" className={buttonVariants()}>Create a team</Link>} />}
      >
        {(d) => (
          <>
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{d.items.map((t) => <TeamCard key={t.id} team={t} />)}</div>
            <Pagination meta={d.meta} onPage={(p) => update({ page: p })} />
          </>
        )}
      </QueryView>
    </>
  );
}

export function CreateTeamPage() {
  const navigate = useNavigate();
  const [run, busy] = useAction();
  const create = async (body) => {
    const team = await run(() => api.teams.create(body), { success: 'Team created — it’s now visible in Join a Team', rethrow: true });
    if (team) navigate(`/app/teams/${team.id}`, { replace: true });
  };
  return (
    <>
      <PageHeader title="Create a Team" description="You’ll be the team leader and first member. Only you can approve who joins." back={{ to: '/app', label: 'Home' }} />
      <Card><CardContent className="pt-6"><TeamForm onSubmit={create} submitLabel="Create team" busy={busy} /></CardContent></Card>
    </>
  );
}

export function EditTeamPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const query = useApiQuery(`team:${id}`, () => api.teams.get(id));
  const [run, busy] = useAction();
  const save = async (body) => {
    const ok = await run(() => api.teams.update(id, body), { success: 'Team updated', rethrow: true });
    if (ok) navigate(`/app/teams/${id}`);
  };
  return (
    <>
      <PageHeader title="Edit team" back={{ to: `/app/teams/${id}`, label: 'Back to team' }} />
      <QueryView query={query} skeleton={<ListSkeleton rows={1} className="sm:grid-cols-1 xl:grid-cols-1" />}>
        {(team) =>
          team.viewer.isLeader ? (
            <Card><CardContent className="pt-6"><TeamForm initial={team} onSubmit={save} submitLabel="Save changes" busy={busy} minSize={team.memberCount} /></CardContent></Card>
          ) : (
            <EmptyState title="Only the team leader can edit this team" />
          )
        }
      </QueryView>
    </>
  );
}

export function MyTeamsPage() {
  const query = useApiQuery('my-teams', () => api.teams.mine());
  const [tab, setTab] = useState('led');
  const counts = useMemo(() => ({ led: query.data?.led?.length ?? 0, joined: query.data?.joined?.length ?? 0 }), [query.data]);
  return (
    <>
      <PageHeader
        title="My Teams"
        description="Teams you lead and teams you’ve joined."
        actions={<Link to="/app/teams/new" className={buttonVariants()}><Plus /> New team</Link>}
      />
      <Tabs className="mb-5" label="Team list" value={tab} onChange={setTab} items={[{ value: 'led', label: `Leading (${counts.led})` }, { value: 'joined', label: `Joined (${counts.joined})` }]} />
      <QueryView
        query={query}
        isEmpty={(d) => !d[tab].length}
        empty={
          <EmptyState
            icon={UsersRound}
            title={tab === 'led' ? 'You aren’t leading any teams yet' : 'You haven’t joined a team yet'}
            action={<Link to={tab === 'led' ? '/app/teams/new' : '/app/teams'} className={buttonVariants()}>{tab === 'led' ? 'Create a team' : 'Find a team'}</Link>}
          />
        }
      >
        {(d) => (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {d[tab].map((t) => (
              <TeamCard
                key={t.id}
                team={t}
                extra={
                  <ul className="flex flex-wrap gap-1.5 text-xs" aria-label="Members and roles">
                    {t.members.map((m) => (
                      <li key={m.id} className="rounded-md bg-muted px-2 py-0.5">
                        {m.fullName.split(' ')[0]} · <span className="text-muted-foreground">{m.role}</span>
                      </li>
                    ))}
                  </ul>
                }
              />
            ))}
          </div>
        )}
      </QueryView>
    </>
  );
}
