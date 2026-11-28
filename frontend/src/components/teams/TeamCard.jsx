import { Link } from 'react-router-dom';
import { CalendarClock, Users } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Avatar } from '@/components/ui/misc';
import { TechBadges } from '@/components/common';
import { cn, formatDate, label } from '@/lib/utils';

export function StatusBadges({ team }) {
  const lifecycleVariant = { RECRUITING: 'success', IN_PROGRESS: 'default', COMPLETION_PENDING: 'warning', COMPLETED: 'success', CANCELLED: 'destructive' };
  return (
    <div className="flex flex-wrap gap-1.5">
      <Badge variant="outline">{label(team.type)}</Badge>
      {team.lifecycleStatus !== 'RECRUITING' && <Badge variant={lifecycleVariant[team.lifecycleStatus]}>{label(team.lifecycleStatus)}</Badge>}
      {['RECRUITING', 'IN_PROGRESS'].includes(team.lifecycleStatus) && (
        <Badge variant={team.recruitmentStatus === 'OPEN' ? 'success' : 'secondary'}>{team.recruitmentStatus === 'OPEN' ? 'Recruiting' : 'Not recruiting'}</Badge>
      )}
      {team.isSynthetic && <Badge variant="warning">Demo</Badge>}
    </div>
  );
}

/** Team card used in discovery and My Teams. */
export function TeamCard({ team, extra }) {
  const spotsLeft = team.openPositions;
  return (
    <Link
      to={`/app/teams/${team.id}`}
      className="group flex flex-col gap-4 rounded-2xl border bg-card p-5 transition-all hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="truncate text-lg font-semibold group-hover:text-primary">{team.name}</h3>
          <p className="truncate text-sm text-muted-foreground">{team.eventName}</p>
        </div>
        <StatusBadges team={team} />
      </div>
      <p className="line-clamp-2 text-sm text-muted-foreground">{team.description}</p>
      {team.requiredSkills?.length > 0 && <TechBadges items={team.requiredSkills} max={5} />}
      {team.requiredRoles?.length > 0 && (
        <p className="text-xs text-muted-foreground">
          <span className="font-medium text-foreground">Roles:</span> {team.requiredRoles.join(' · ')}
        </p>
      )}
      <div className="mt-auto flex items-center justify-between gap-3 border-t pt-3 text-sm">
        <div className="flex min-w-0 items-center gap-2">
          <Avatar src={team.leader?.profileImage} name={team.leader?.fullName} size="sm" />
          <span className="truncate text-muted-foreground">Led by <span className="font-medium text-foreground">{team.leader?.fullName}</span></span>
        </div>
        <div className="flex shrink-0 items-center gap-3 text-xs text-muted-foreground">
          <span className={cn('inline-flex items-center gap-1', spotsLeft > 0 ? 'text-success' : '')} title="Members / max size">
            <Users className="size-3.5" aria-hidden="true" /> {team.memberCount}/{team.maxSize}
            <span className="sr-only">members,</span> {spotsLeft > 0 ? `· ${spotsLeft} open` : '· full'}
          </span>
          <span className="hidden items-center gap-1 sm:inline-flex">
            <CalendarClock className="size-3.5" aria-hidden="true" /> {formatDate(team.deadline, { day: 'numeric', month: 'short' })}
          </span>
        </div>
      </div>
      {extra}
    </Link>
  );
}
