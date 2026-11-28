import { Link } from 'react-router-dom';
import { BadgeCheck, ChevronLeft, ChevronRight, CloudOff, FlaskConical, RefreshCw, SearchX } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/feedback';
import { cn, formatDateTime } from '@/lib/utils';
import { techLabel } from '@/lib/technologies';

export function PageHeader({ title, description, actions, back }) {
  return (
    <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0 space-y-1">
        {back && (
          <Link to={back.to} className="mb-2 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
            <ChevronLeft className="size-4" aria-hidden="true" />
            {back.label}
          </Link>
        )}
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{title}</h1>
        {description && <p className="text-muted-foreground">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function EmptyState({ icon: Icon = SearchX, title, description, action, className }) {
  return (
    <div className={cn('flex flex-col items-center gap-3 rounded-2xl border border-dashed px-6 py-12 text-center', className)}>
      <span className="flex size-12 items-center justify-center rounded-full bg-muted text-muted-foreground">
        <Icon className="size-6" aria-hidden="true" />
      </span>
      <div className="space-y-1">
        <p className="font-semibold">{title}</p>
        {description && <p className="mx-auto max-w-sm text-sm text-muted-foreground">{description}</p>}
      </div>
      {action}
    </div>
  );
}

export function ErrorState({ error, onRetry, className }) {
  return (
    <div role="alert" className={cn('flex flex-col items-center gap-3 rounded-2xl border border-destructive/30 bg-destructive/5 px-6 py-10 text-center', className)}>
      <p className="font-semibold">{error?.isNetwork ? 'You’re offline' : 'Couldn’t load this'}</p>
      <p className="max-w-sm text-sm text-muted-foreground">
        {error?.isNetwork ? 'This screen hasn’t been cached yet. Reconnect to load it.' : error?.message || 'Something went wrong.'}
      </p>
      {onRetry && (
        <Button variant="outline" size="sm" onClick={onRetry}>
          <RefreshCw /> Try again
        </Button>
      )}
    </div>
  );
}

/** Clearly marks data that came from the offline cache (read-only). */
export function CachedNotice({ cachedAt, className }) {
  return (
    <div role="status" className={cn('mb-4 flex items-center gap-2 rounded-xl border border-warning/50 bg-warning/10 px-3 py-2 text-sm', className)}>
      <CloudOff className="size-4 shrink-0 text-warning-foreground" aria-hidden="true" />
      <span>
        <strong className="font-semibold">Offline — showing cached data</strong>
        <span className="text-muted-foreground"> from {formatDateTime(cachedAt)}. Actions are disabled until you reconnect.</span>
      </span>
    </div>
  );
}

export function Pagination({ meta, onPage }) {
  if (!meta || meta.totalPages <= 1) return null;
  return (
    <nav className="mt-6 flex items-center justify-between gap-2" aria-label="Pagination">
      <Button variant="outline" size="sm" disabled={meta.page <= 1} onClick={() => onPage(meta.page - 1)}>
        <ChevronLeft /> Previous
      </Button>
      <span className="text-sm text-muted-foreground">
        Page {meta.page} of {meta.totalPages} · {meta.total} results
      </span>
      <Button variant="outline" size="sm" disabled={meta.page >= meta.totalPages} onClick={() => onPage(meta.page + 1)}>
        Next <ChevronRight />
      </Button>
    </nav>
  );
}

export function StatCard({ icon: Icon, label, value, hint, to, loading }) {
  const body = (
    <div className="flex items-center gap-4 rounded-2xl border bg-card p-4 transition-colors hover:border-primary/40">
      <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
        <Icon className="size-5" aria-hidden="true" />
      </span>
      <div className="min-w-0">
        <p className="text-sm text-muted-foreground">{label}</p>
        {loading ? <Skeleton className="mt-1 h-7 w-10" /> : <p className="text-2xl font-bold leading-tight">{value}</p>}
        {hint && <p className="truncate text-xs text-muted-foreground">{hint}</p>}
      </div>
    </div>
  );
  return to ? <Link to={to} className="rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">{body}</Link> : body;
}

/** GitHub verification badge — synthetic demo accounts are labelled differently. */
export function VerifiedBadge({ verified, synthetic, className }) {
  if (synthetic) {
    return (
      <Badge variant="warning" className={className} title="Fictional demo profile — not a real GitHub account">
        <FlaskConical aria-hidden="true" /> Demo data
      </Badge>
    );
  }
  if (!verified) return <Badge variant="secondary" className={className}>Not verified</Badge>;
  return (
    <Badge variant="success" className={className} title="GitHub ownership verified via OAuth">
      <BadgeCheck aria-hidden="true" /> GitHub verified
    </Badge>
  );
}

export function TechBadges({ items = [], max = 6, counts, className }) {
  const shown = items.slice(0, max);
  return (
    <div className={cn('flex flex-wrap gap-1.5', className)}>
      {shown.map((t) => (
        <Badge key={t} variant="secondary">
          {techLabel(t)}
          {counts?.[t] != null && <span className="font-semibold text-primary">{counts[t]}</span>}
        </Badge>
      ))}
      {items.length > max && <Badge variant="outline">+{items.length - max}</Badge>}
    </div>
  );
}

export function ListSkeleton({ rows = 3, className }) {
  return (
    <div className={cn('grid gap-4 sm:grid-cols-2 xl:grid-cols-3', className)} aria-busy="true" aria-label="Loading">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="space-y-3 rounded-2xl border bg-card p-5">
          <div className="flex items-center gap-3">
            <Skeleton className="size-10 rounded-full" />
            <div className="flex-1 space-y-2">
              <Skeleton className="h-4 w-2/3" />
              <Skeleton className="h-3 w-1/3" />
            </div>
          </div>
          <Skeleton className="h-3 w-full" />
          <Skeleton className="h-3 w-4/5" />
          <div className="flex gap-2">
            <Skeleton className="h-5 w-14 rounded-full" />
            <Skeleton className="h-5 w-16 rounded-full" />
          </div>
        </div>
      ))}
    </div>
  );
}

/**
 * Standard loading / error / empty / cached rendering for a useApiQuery result.
 */
export function QueryView({ query, skeleton, empty, isEmpty, children }) {
  if (query.loading && query.data === undefined) return skeleton ?? <ListSkeleton />;
  if (query.error && !query.isCached && query.data === undefined) return <ErrorState error={query.error} onRetry={query.refetch} />;
  const data = query.data;
  return (
    <>
      {query.isCached && <CachedNotice cachedAt={query.cachedAt} />}
      {isEmpty?.(data) ? empty : children(data)}
    </>
  );
}
