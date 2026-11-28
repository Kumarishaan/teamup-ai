import { Link } from 'react-router-dom';
import { Github, Trophy } from 'lucide-react';
import { Avatar } from '@/components/ui/misc';
import { Badge } from '@/components/ui/badge';
import { TechBadges, VerifiedBadge } from '@/components/common';
import { label } from '@/lib/utils';

export function StudentCard({ student }) {
  const gh = student.githubSummary;
  const counts = Object.fromEntries((gh?.technologies ?? []).map((t) => [t.technology, t.count]));
  return (
    <Link
      to={`/app/users/${student.id}`}
      className="group flex flex-col gap-4 rounded-2xl border bg-card p-5 transition-all hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <div className="flex items-start gap-3">
        <Avatar src={student.profileImage} name={student.fullName} size="md" />
        <div className="min-w-0 flex-1">
          <h3 className="truncate font-semibold group-hover:text-primary">{student.fullName}</h3>
          <p className="truncate text-sm text-muted-foreground">{student.college}</p>
        </div>
        <VerifiedBadge verified={student.github.verified} synthetic={student.isSynthetic} />
      </div>
      {student.bio && <p className="line-clamp-2 text-sm text-muted-foreground">{student.bio}</p>}

      <div className="space-y-1.5">
        <p className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
          <Github className="size-3.5" aria-hidden="true" /> GitHub-detected · repos per technology
        </p>
        {gh?.technologies?.length ? (
          <TechBadges items={gh.technologies.map((t) => t.technology)} counts={counts} max={5} />
        ) : (
          <p className="text-xs text-muted-foreground">{gh?.scanStatus === 'COMPLETE' ? 'No supported technologies detected' : 'Analysis pending'}</p>
        )}
      </div>
      {student.skills?.length > 0 && (
        <div className="space-y-1.5">
          <p className="text-xs font-medium text-muted-foreground">Self-declared skills</p>
          <TechBadges items={student.skills} max={4} />
        </div>
      )}

      <div className="mt-auto flex flex-wrap items-center gap-x-4 gap-y-1 border-t pt-3 text-xs text-muted-foreground">
        <span><strong className="text-foreground">{gh?.eligibleRepoCount ?? 0}</strong> eligible GitHub projects</span>
        <span className="inline-flex items-center gap-1"><Trophy className="size-3.5 text-primary" aria-hidden="true" /><strong className="text-foreground">{student.completedProjectsCount}</strong> completed on TeamUp</span>
        <Badge variant={student.availability?.status === 'AVAILABLE' ? 'success' : student.availability?.status === 'LIMITED' ? 'warning' : 'secondary'} className="ml-auto">
          {label(student.availability?.status ?? 'AVAILABLE')}
        </Badge>
      </div>
    </Link>
  );
}
