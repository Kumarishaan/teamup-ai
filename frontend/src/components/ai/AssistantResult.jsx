import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Ban, CheckCircle2, Cpu, ListChecks, Send, Wrench } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Alert } from '@/components/ui/feedback';
import { ConfirmDialog } from '@/components/ui/dialog';
import { CandidateCard } from './CandidateCard';

/**
 * Renders one assistant response: summary, recommendations per role, role
 * split, next steps, editable drafts and the explicit approval step.
 * `onApprove(invitations)` must return the backend's per-item results.
 */
export function AssistantResult({ result, leaderTeams, onApprove, online = true }) {
  const picks = useMemo(() => result.recommendations.flatMap((r) => r.picks), [result]);
  const [selected, setSelected] = useState(() => new Set(picks.filter((p) => !p.hasPendingInvitation).map((p) => p.candidateId)));
  const [removed, setRemoved] = useState(() => new Set());
  const [drafts, setDrafts] = useState(() => Object.fromEntries(result.drafts.map((d) => [d.candidateId, d])));
  const [teamId, setTeamId] = useState(result.team?.isLeader ? result.team.teamId : leaderTeams[0]?.id ?? '');
  // Teams may finish loading after the result arrives.
  const effectiveTeamId = teamId || leaderTeams[0]?.id || '';
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [results, setResults] = useState(null); // { [candidateId]: { status, error } }
  const [rejected, setRejected] = useState(false);
  const [error, setError] = useState(null);

  const toggle = (id) => setSelected((s) => {
    const n = new Set(s);
    if (n.has(id)) n.delete(id);
    else n.add(id);
    return n;
  });
  const remove = (id) => {
    setRemoved((r) => new Set(r).add(id));
    setSelected((s) => {
      const n = new Set(s);
      n.delete(id);
      return n;
    });
  };
  const editDraft = (id, message) => setDrafts((d) => ({ ...d, [id]: { ...d[id], message } }));

  const chosen = picks.filter((p) => selected.has(p.candidateId) && !removed.has(p.candidateId));
  const locked = Boolean(results) || rejected;

  const approve = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await onApprove({
        teamId: effectiveTeamId,
        invitations: chosen.map((p) => ({ candidateId: p.candidateId, role: drafts[p.candidateId]?.role || p.recommendedRole, message: (drafts[p.candidateId]?.message || '').trim() })),
      });
      setResults(Object.fromEntries(res.results.map((r) => [r.candidateId, r])));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
      setConfirming(false);
    }
  };

  const sentCount = results ? Object.values(results).filter((r) => r.status === 'SENT').length : 0;
  const hasPicks = picks.length > 0;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant={result.mode === 'AGENT' ? 'default' : 'secondary'}>
          <Cpu aria-hidden="true" /> {result.mode === 'AGENT' ? 'Gemini agent' : 'Deterministic planner'}
        </Badge>
        {result.team && <Badge variant="outline">Team: {result.team.name}</Badge>}
      </div>
      <p className="leading-relaxed">{result.message}</p>
      {result.warnings.map((w) => <Alert key={w} variant="warning">{w}</Alert>)}

      {result.recommendations.map((group) => {
        const visible = group.picks.filter((p) => !removed.has(p.candidateId));
        return (
          <section key={group.role} className="space-y-3" aria-label={`Recommendations for ${group.role}`}>
            <h3 className="flex items-center gap-2 font-semibold">
              {group.role}
              {group.technologyLabels?.length > 0 && <span className="text-sm font-normal text-muted-foreground">· {group.technologyLabels.join(', ')}</span>}
            </h3>
            {visible.length === 0 ? (
              <p className="text-sm text-muted-foreground">{group.note || 'No eligible candidates for this role.'}</p>
            ) : (
              visible.map((c) => (
                <CandidateCard
                  key={c.candidateId}
                  candidate={c}
                  selected={selected.has(c.candidateId)}
                  onToggle={locked ? undefined : toggle}
                  onRemove={locked ? undefined : remove}
                  draft={drafts[c.candidateId]}
                  onDraftChange={locked ? undefined : editDraft}
                  result={results?.[c.candidateId]}
                  disabled={locked || busy}
                />
              ))
            )}
          </section>
        );
      })}

      {result.roleSplit?.length > 0 && (
        <section className="rounded-2xl border bg-card p-4">
          <h3 className="mb-2 flex items-center gap-2 font-semibold"><ListChecks className="size-4" aria-hidden="true" /> Suggested role split</h3>
          <ul className="space-y-1 text-sm">
            {result.roleSplit.map((r) => <li key={r.candidateId}><strong>{r.role}</strong> → {r.candidateName}</li>)}
          </ul>
          {result.nextSteps?.length > 0 && (
            <>
              <h4 className="mb-1 mt-3 text-sm font-semibold">Next steps</h4>
              <ol className="list-inside list-decimal space-y-1 text-sm text-muted-foreground">
                {result.nextSteps.map((s) => <li key={s}>{s}</li>)}
              </ol>
            </>
          )}
        </section>
      )}

      {result.toolTrace?.length > 0 && (
        <details className="text-xs text-muted-foreground">
          <summary className="flex cursor-pointer items-center gap-1"><Wrench className="size-3.5" aria-hidden="true" /> {result.toolTrace.length} tool calls</summary>
          <ol className="mt-2 space-y-1 pl-4">
            {result.toolTrace.map((t, i) => <li key={i}>{t.ok ? '✓' : '✗'} <code>{t.tool}</code> {t.durationMs ? `· ${t.durationMs}ms` : ''}</li>)}
          </ol>
        </details>
      )}

      {hasPicks && !locked && (
        <div className="space-y-3 rounded-2xl border-2 border-primary/30 bg-card p-4">
          {leaderTeams.length === 0 ? (
            <Alert variant="info">To send invitations you need to lead a team. <Link className="font-medium text-primary underline" to="/app/teams/new">Create a team</Link></Alert>
          ) : (
            <label className="flex flex-col gap-1.5 text-sm sm:flex-row sm:items-center">
              <span className="font-medium">Invite to team</span>
              <select className="h-10 rounded-lg border border-input bg-background px-3 sm:ml-2" value={effectiveTeamId} onChange={(e) => setTeamId(e.target.value)}>
                {leaderTeams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
            </label>
          )}
          {error && <Alert variant="error">{error}</Alert>}
          <div className="flex flex-col gap-2 sm:flex-row">
            <Button className="flex-1" disabled={!chosen.length || !effectiveTeamId || busy || !online} onClick={() => setConfirming(true)}>
              <Send /> Review & approve {chosen.length} invitation{chosen.length === 1 ? '' : 's'}
            </Button>
            <Button variant="outline" onClick={() => setRejected(true)} disabled={busy}><Ban /> Reject recommendations</Button>
          </div>
          <p className="text-xs text-muted-foreground">Nothing is sent until you approve. You can edit every draft above.</p>
        </div>
      )}
      {rejected && <Alert variant="info">Recommendations rejected. Nothing was sent.</Alert>}
      {results && (
        <Alert variant={sentCount ? 'success' : 'error'} title={`${sentCount} of ${Object.keys(results).length} invitations sent`}>
          Results above reflect what the server actually did. <Link to="/app/invitations" className="font-medium text-primary underline">View sent invitations</Link>
        </Alert>
      )}

      <ConfirmDialog
        open={confirming}
        onClose={() => setConfirming(false)}
        onConfirm={approve}
        busy={busy}
        title={`Send ${chosen.length} invitation${chosen.length === 1 ? '' : 's'}?`}
        description={`To: ${leaderTeams.find((t) => t.id === effectiveTeamId)?.name ?? 'your team'}`}
        confirmLabel="Approve & send"
      >
        <ul className="space-y-3 text-sm">
          {chosen.map((p) => (
            <li key={p.candidateId} className="rounded-lg border p-3">
              <p className="flex items-center gap-1.5 font-medium"><CheckCircle2 className="size-4 text-primary" aria-hidden="true" /> {p.candidateName} · {drafts[p.candidateId]?.role || p.recommendedRole}</p>
              <p className="mt-1 text-muted-foreground">{drafts[p.candidateId]?.message}</p>
            </li>
          ))}
        </ul>
      </ConfirmDialog>
    </div>
  );
}
