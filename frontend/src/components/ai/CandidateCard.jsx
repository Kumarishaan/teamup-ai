import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronDown, ExternalLink, Github, Trophy, X } from 'lucide-react';
import { Avatar } from '@/components/ui/misc';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/form';
import { VerifiedBadge } from '@/components/common';
import { cn } from '@/lib/utils';
import { techLabel } from '@/lib/technologies';

function ScoreRing({ value }) {
  const pct = Math.max(0, Math.min(100, value));
  return (
    <div className="relative flex size-14 shrink-0 items-center justify-center" role="img" aria-label={`Final score ${value} out of 100`}>
      <svg viewBox="0 0 36 36" className="size-14 -rotate-90">
        <circle cx="18" cy="18" r="15.5" fill="none" strokeWidth="3.5" className="stroke-muted" />
        <circle cx="18" cy="18" r="15.5" fill="none" strokeWidth="3.5" strokeLinecap="round" className="stroke-primary" strokeDasharray={`${(pct / 100) * 97.4} 97.4`} />
      </svg>
      <span className="absolute text-sm font-bold tabular-nums">{Math.round(value)}</span>
    </div>
  );
}

/**
 * Explainable recommendation card. All numbers come from the deterministic
 * ranking service; the AI never produces scores.
 */
export function CandidateCard({ candidate: c, selected, onToggle, onRemove, draft, onDraftChange, result, disabled }) {
  const [open, setOpen] = useState(false);
  const checkboxId = `pick-${c.candidateId}`;
  return (
    <article className={cn('rounded-2xl border bg-card p-4 transition-colors', selected && 'border-primary ring-1 ring-primary/30')} aria-labelledby={`${checkboxId}-name`}>
      <div className="flex items-start gap-3">
        {onToggle && (
          <input
            id={checkboxId}
            type="checkbox"
            className="mt-1 size-5 shrink-0 accent-[var(--primary)]"
            checked={selected}
            onChange={() => onToggle(c.candidateId)}
            disabled={disabled}
            aria-label={`Select ${c.candidateName} for invitation`}
          />
        )}
        <Avatar src={c.profileImage} name={c.candidateName} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h4 id={`${checkboxId}-name`} className="font-semibold">{c.candidateName}</h4>
            <VerifiedBadge verified synthetic={c.isSynthetic} />
          </div>
          <p className="text-sm text-muted-foreground">Recommended role: <span className="font-medium text-foreground">{c.recommendedRole}</span></p>
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1"><Github className="size-3.5" aria-hidden="true" /><strong className="text-foreground">{c.relevantRepoCount}</strong> relevant GitHub {c.relevantRepoCount === 1 ? 'project' : 'projects'}</span>
            <span className="inline-flex items-center gap-1"><Trophy className="size-3.5" aria-hidden="true" /><strong className="text-foreground">{c.platformProjectCount}</strong> completed on TeamUp</span>
            {c.githubEvidenceStatus !== 'AVAILABLE' && <Badge variant="warning">GitHub evidence {c.githubEvidenceStatus.toLowerCase()}</Badge>}
            {c.hasPendingInvitation && <Badge variant="secondary">Already invited</Badge>}
          </div>
        </div>
        <ScoreRing value={c.finalScore} />
        {onRemove && (
          <Button variant="ghost" size="icon" className="-mr-2 -mt-2 size-9" aria-label={`Remove ${c.candidateName} from selection`} onClick={() => onRemove(c.candidateId)} disabled={disabled}>
            <X />
          </Button>
        )}
      </div>

      <p className="mt-3 text-sm text-muted-foreground"><span className="font-medium text-foreground">Why: </span>{c.explanation}</p>

      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="mt-2 inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline">
        Score breakdown & evidence <ChevronDown className={cn('size-4 transition-transform', open && 'rotate-180')} aria-hidden="true" />
      </button>
      {open && (
        <div className="mt-3 space-y-3 rounded-xl bg-muted/50 p-3 text-sm">
          <dl className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-lg bg-card p-2"><dt className="text-xs text-muted-foreground">GitHub ({Math.round(c.weights.github * 100)}%)</dt><dd className="font-bold">{c.githubScore}</dd></div>
            <div className="rounded-lg bg-card p-2"><dt className="text-xs text-muted-foreground">Platform ({Math.round(c.weights.platform * 100)}%)</dt><dd className="font-bold">{c.platformScore}</dd></div>
            <div className="rounded-lg bg-card p-2"><dt className="text-xs text-muted-foreground">Final</dt><dd className="font-bold text-primary">{c.finalScore}</dd></div>
          </dl>
          <div className="flex flex-wrap gap-1.5">
            {Object.entries(c.perTechnology).map(([t, n]) => (
              <Badge key={t} variant={n ? 'default' : 'outline'}>{techLabel(t)}: {n}</Badge>
            ))}
            <Badge variant="outline">Coverage {Math.round(c.technologyCoverage * 100)}%</Badge>
          </div>
          {c.supportingRepositories.length > 0 ? (
            <ul className="space-y-1">
              {c.supportingRepositories.map((r) => (
                <li key={r.url}>
                  <a href={r.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-primary hover:underline">
                    {r.name} <ExternalLink className="size-3" aria-hidden="true" />
                  </a>
                  <span className="text-xs text-muted-foreground"> · {r.technologies.map(techLabel).join(', ')}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-muted-foreground">No supporting repositories (matched on self-declared skills only).</p>
          )}
          <Link to={`/app/users/${c.candidateId}`} className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline">View full profile →</Link>
        </div>
      )}

      {draft !== undefined && onDraftChange && (
        <div className="mt-3 space-y-1.5">
          <label htmlFor={`${checkboxId}-draft`} className="text-xs font-medium text-muted-foreground">
            Invitation draft {draft.generatedBy === 'AI' ? '(written by AI — edit freely)' : '(template — edit freely)'}
          </label>
          <Textarea id={`${checkboxId}-draft`} rows={3} maxLength={1000} value={draft.message} onChange={(e) => onDraftChange(c.candidateId, e.target.value)} disabled={disabled} />
        </div>
      )}
      {result && (
        <p role="status" className={cn('mt-3 rounded-lg px-3 py-2 text-sm font-medium', result.status === 'SENT' ? 'bg-success/10 text-success' : 'bg-destructive/10 text-destructive')}>
          {result.status === 'SENT' ? '✓ Invitation sent' : `✗ Not sent: ${result.error}`}
        </p>
      )}
    </article>
  );
}
