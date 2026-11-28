import { useState } from 'react';
import { ChevronDown, ExternalLink, FlaskConical, GitFork, Github, Loader2, RefreshCw } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Alert } from '@/components/ui/feedback';
import { cn, formatDateTime, timeAgo } from '@/lib/utils';
import { techLabel } from '@/lib/technologies';

const STATUS = {
  NEVER: { label: 'Not scanned yet', variant: 'secondary' },
  QUEUED: { label: 'Scan queued', variant: 'default' },
  RUNNING: { label: 'Scanning…', variant: 'default' },
  COMPLETE: { label: 'Complete', variant: 'success' },
  PARTIAL: { label: 'Partial scan', variant: 'warning' },
  FAILED: { label: 'Scan failed', variant: 'destructive' },
};

export function ScanStatusBadge({ status }) {
  const s = STATUS[status] ?? STATUS.NEVER;
  return (
    <Badge variant={s.variant}>
      {(status === 'RUNNING' || status === 'QUEUED') && <Loader2 className="animate-spin" aria-hidden="true" />}
      {s.label}
    </Badge>
  );
}

/**
 * Verified GitHub evidence: repo counts, technology-wise project counts and
 * supporting repositories. Kept visually separate from self-declared skills.
 */
export function GitHubAnalyticsPanel({ analytics, onRefresh, refreshing, compact = false, canRefresh = false }) {
  const [expanded, setExpanded] = useState(null);
  if (!analytics) {
    return <Alert variant="info" title="No GitHub analysis yet">Analysis starts automatically after GitHub verification.</Alert>;
  }
  const synthetic = analytics.dataSource === 'SYNTHETIC';
  const scanning = analytics.scanStatus === 'RUNNING' || analytics.scanStatus === 'QUEUED';
  const maxCount = Math.max(1, ...analytics.technologyCounts.map((t) => t.count));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        <ScanStatusBadge status={analytics.scanStatus} />
        {synthetic && (
          <Badge variant="warning" title="Fictional demo data, not fetched from GitHub">
            <FlaskConical aria-hidden="true" /> Synthetic demo data
          </Badge>
        )}
        <span className="text-xs text-muted-foreground">
          {analytics.lastSyncedAt ? <>Last synced <time dateTime={analytics.lastSyncedAt} title={formatDateTime(analytics.lastSyncedAt)}>{timeAgo(analytics.lastSyncedAt)}</time></> : 'Never synced'}
        </span>
        {canRefresh && onRefresh && (
          <Button variant="outline" size="sm" className="ml-auto" onClick={onRefresh} disabled={refreshing || scanning}>
            <RefreshCw className={cn(refreshing && 'animate-spin')} /> Refresh
          </Button>
        )}
      </div>

      {scanning && analytics.scanProgress?.total > 0 && (
        <div className="space-y-1" aria-live="polite">
          <div className="flex justify-between text-xs text-muted-foreground">
            <span>Analyzing repositories</span>
            <span>{analytics.scanProgress.processed}/{analytics.scanProgress.total}</span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-muted">
            <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${(100 * analytics.scanProgress.processed) / analytics.scanProgress.total}%` }} />
          </div>
        </div>
      )}
      {analytics.scanNotes?.length > 0 && !synthetic && (
        <Alert variant={analytics.scanStatus === 'FAILED' ? 'error' : 'warning'}>
          <ul className="list-inside list-disc">{analytics.scanNotes.map((n) => <li key={n}>{n}</li>)}</ul>
        </Alert>
      )}

      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          ['Public repos', analytics.totalPublicRepos],
          ['Eligible projects', analytics.eligibleRepoCount],
          ['Forks (excluded)', analytics.forkCount],
          ['Archived', analytics.archivedRepoCount],
        ].map(([k, v]) => (
          <div key={k} className="rounded-xl border bg-muted/40 p-3">
            <dt className="text-xs text-muted-foreground">{k}</dt>
            <dd className="text-xl font-bold">{v ?? 0}</dd>
          </div>
        ))}
      </dl>

      <div className="space-y-2">
        <h3 className="text-sm font-semibold">Technology-wise project count</h3>
        {analytics.technologyCounts.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            {analytics.scanStatus === 'COMPLETE' ? 'No supported technologies detected in eligible repositories.' : 'No evidence available yet.'}
          </p>
        ) : (
          <ul className="space-y-1.5">
            {analytics.technologyCounts.slice(0, compact ? 6 : undefined).map((t) => (
              <li key={t.technology}>
                <button
                  type="button"
                  onClick={() => setExpanded(expanded === t.technology ? null : t.technology)}
                  className="group flex w-full items-center gap-3 rounded-lg px-1 py-1 text-left text-sm hover:bg-muted/60"
                  aria-expanded={expanded === t.technology}
                >
                  <span className="w-28 shrink-0 truncate font-medium">{t.label ?? techLabel(t.technology)}</span>
                  <span className="h-2 flex-1 overflow-hidden rounded-full bg-muted">
                    <span className="block h-full rounded-full bg-primary" style={{ width: `${(100 * t.count) / maxCount}%` }} />
                  </span>
                  <span className="w-16 text-right tabular-nums text-muted-foreground">{t.count} {t.count === 1 ? 'repo' : 'repos'}</span>
                  <ChevronDown className={cn('size-4 text-muted-foreground transition-transform', expanded === t.technology && 'rotate-180')} aria-hidden="true" />
                </button>
                {expanded === t.technology && (
                  <ul className="ml-1 mt-1 flex flex-wrap gap-1.5 pb-2 pl-28">
                    {t.repositories.map((r) => (
                      <li key={r.url}>
                        <a href={r.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs hover:border-primary hover:text-primary">
                          {r.name} <ExternalLink className="size-3" aria-hidden="true" />
                        </a>
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      {!compact && analytics.repositories?.length > 0 && (
        <details className="group rounded-xl border">
          <summary className="flex cursor-pointer items-center justify-between p-3 text-sm font-semibold">
            Repository evidence ({analytics.repositories.length})
            <ChevronDown className="size-4 transition-transform group-open:rotate-180" aria-hidden="true" />
          </summary>
          <ul className="divide-y border-t">
            {analytics.repositories.map((r) => (
              <li key={r.url ?? r.name} className="space-y-1.5 p-3 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <Github className="size-4 text-muted-foreground" aria-hidden="true" />
                  <a href={r.url} target="_blank" rel="noopener noreferrer" className="font-medium hover:text-primary hover:underline">{r.name}</a>
                  {r.isFork && <Badge variant="outline"><GitFork aria-hidden="true" />Fork · excluded</Badge>}
                  {r.isEmpty && <Badge variant="outline">Empty · excluded</Badge>}
                  {r.isArchived && <Badge variant="outline">Archived</Badge>}
                  {r.analysisError && <Badge variant="warning">{r.analysisError}</Badge>}
                </div>
                {r.technologies?.length > 0 && (
                  <div className="flex flex-wrap gap-1">
                    {r.technologies.map((t) => <Badge key={t} variant="secondary">{techLabel(t)}</Badge>)}
                  </div>
                )}
                {r.evidence?.length > 0 && !synthetic && (
                  <p className="text-xs text-muted-foreground">
                    Evidence: {r.evidence.slice(0, 4).map((e) => `${techLabel(e.technology)} ← ${e.file ?? 'Languages API'}${e.detail ? ` (${e.detail})` : ''}`).join('; ')}
                    {r.evidence.length > 4 && ` +${r.evidence.length - 4} more`}
                  </p>
                )}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
