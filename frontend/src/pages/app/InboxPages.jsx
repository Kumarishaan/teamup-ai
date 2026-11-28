import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell, CheckCheck, Check, ExternalLink, Inbox, Mail, ShieldAlert, ShieldCheck, X } from 'lucide-react';
import { api } from '@/api/endpoints';
import { useApiQuery } from '@/hooks/useApiQuery';
import { useAction } from '@/hooks/useAction';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Avatar, Tabs } from '@/components/ui/misc';
import { Alert } from '@/components/ui/feedback';
import { Dialog } from '@/components/ui/dialog';
import { Field, Textarea } from '@/components/ui/form';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState, PageHeader, Pagination, QueryView } from '@/components/common';
import { cn, formatDate, label, timeAgo } from '@/lib/utils';

// ─── Invitations & Requests ─────────────────────────────────────────────
export function InvitationsPage() {
  const [direction, setDirection] = useState('incoming');
  const [status, setStatus] = useState('PENDING');
  const [page, setPage] = useState(1);
  const params = { direction, status: status || undefined, page, limit: 15 };
  const query = useApiQuery(`invitations:${JSON.stringify(params)}`, () => api.invitations.list(params));
  const [run, busy] = useAction();

  const respond = (inv, action) =>
    run(() => api.invitations.respond(inv.id, action), {
      success: action === 'accept' ? (inv.type === 'INVITATION' ? `You joined ${inv.team.name}` : `${inv.applicant.fullName} joined ${inv.team.name}`) : 'Declined',
    }).then((r) => r && query.refetch());
  const cancel = (inv) => run(() => api.invitations.cancel(inv.id), { success: 'Request cancelled' }).then((r) => r && query.refetch());

  return (
    <>
      <PageHeader title="Invitations & Requests" description="Team invitations you received, and join requests to teams you lead." />
      <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <Tabs label="Direction" value={direction} onChange={(v) => { setDirection(v); setPage(1); }} items={[{ value: 'incoming', label: 'Received' }, { value: 'outgoing', label: 'Sent' }]} />
        <Tabs label="Status" value={status} onChange={(v) => { setStatus(v); setPage(1); }} items={[{ value: 'PENDING', label: 'Pending' }, { value: '', label: 'All' }]} />
      </div>
      <QueryView query={query} isEmpty={(d) => !d.items.length} empty={<EmptyState icon={Inbox} title="Nothing here" description={direction === 'incoming' ? 'Invitations and join requests you receive will appear here.' : 'Invitations and requests you send will appear here.'} />}>
        {(d) => (
          <>
            <ul className="space-y-3">
              {d.items.map((inv) => {
                const other = direction === 'incoming' ? inv.sender : inv.receiver;
                const isInvite = inv.type === 'INVITATION';
                const headline =
                  direction === 'incoming'
                    ? isInvite
                      ? <><strong>{inv.sender.fullName}</strong> invited you to join <Link className="font-semibold text-primary hover:underline" to={`/app/teams/${inv.team.id}`}>{inv.team.name}</Link></>
                      : <><strong>{inv.applicant.fullName}</strong> wants to join <Link className="font-semibold text-primary hover:underline" to={`/app/teams/${inv.team.id}`}>{inv.team.name}</Link></>
                    : isInvite
                      ? <>You invited <strong>{inv.receiver.fullName}</strong> to <Link className="font-semibold text-primary hover:underline" to={`/app/teams/${inv.team.id}`}>{inv.team.name}</Link></>
                      : <>You asked to join <Link className="font-semibold text-primary hover:underline" to={`/app/teams/${inv.team.id}`}>{inv.team.name}</Link></>;
                return (
                  <li key={inv.id} className="rounded-2xl border bg-card p-4">
                    <div className="flex gap-3">
                      <Link to={`/app/users/${other.id}`}><Avatar src={other.profileImage} name={other.fullName} /></Link>
                      <div className="min-w-0 flex-1 space-y-2">
                        <p className="text-sm leading-relaxed">{headline}</p>
                        <div className="flex flex-wrap items-center gap-1.5 text-xs">
                          <Badge variant="outline">{label(inv.type)}</Badge>
                          {inv.proposedRole && <Badge variant="secondary">Role: {inv.proposedRole}</Badge>}
                          {inv.source === 'AI_ASSISTANT' && <Badge>via AI Assistant</Badge>}
                          {inv.source === 'QR_CODE' && <Badge>via QR</Badge>}
                          <Badge variant={inv.status === 'ACCEPTED' ? 'success' : inv.status === 'PENDING' ? 'warning' : 'secondary'}>{label(inv.status)}</Badge>
                          <span className="text-muted-foreground">{timeAgo(inv.createdAt)}</span>
                          <span className="text-muted-foreground">· {inv.team.memberCount}/{inv.team.maxSize} members</span>
                        </div>
                        {inv.message && <blockquote className="rounded-lg bg-muted px-3 py-2 text-sm text-muted-foreground">“{inv.message}”</blockquote>}
                        {inv.status === 'PENDING' && (
                          <div className="flex flex-wrap gap-2 pt-1">
                            {direction === 'incoming' ? (
                              <>
                                <Button size="sm" onClick={() => respond(inv, 'accept')} disabled={busy || query.isCached}><Check /> Accept</Button>
                                <Button size="sm" variant="outline" onClick={() => respond(inv, 'reject')} disabled={busy || query.isCached}><X /> Decline</Button>
                              </>
                            ) : (
                              <Button size="sm" variant="outline" onClick={() => cancel(inv)} disabled={busy || query.isCached}>Cancel {isInvite ? 'invitation' : 'request'}</Button>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
            <Pagination meta={d.meta} onPage={setPage} />
          </>
        )}
      </QueryView>
    </>
  );
}

// ─── Notifications ──────────────────────────────────────────────────────
export function NotificationsPage() {
  const [page, setPage] = useState(1);
  const query = useApiQuery(`notifications:${page}`, () => api.notifications.list({ page, limit: 20 }));
  const [run, busy] = useAction();
  const markAll = () => run(() => api.notifications.markAllRead(), { success: 'All caught up' }).then((r) => r && query.refetch());
  const open = (n) => {
    if (!n.isRead && !query.isCached) {
      api.notifications.markRead(n.id).catch(() => {});
      query.setData((d) => ({ ...d, items: d.items.map((x) => (x.id === n.id ? { ...x, isRead: true } : x)) }));
    }
  };
  return (
    <>
      <PageHeader
        title="Notifications"
        description="Invitations, join requests, membership changes and project updates."
        actions={<Button variant="outline" onClick={markAll} disabled={busy || !query.data?.meta?.unread}><CheckCheck /> Mark all read</Button>}
      />
      <QueryView query={query} isEmpty={(d) => !d.items.length} empty={<EmptyState icon={Bell} title="No notifications yet" />}>
        {(d) => (
          <>
            <ul className="divide-y overflow-hidden rounded-2xl border bg-card">
              {d.items.map((n) => {
                const content = (
                  <div className={cn('flex gap-3 p-4 transition-colors hover:bg-muted/50', !n.isRead && 'bg-primary/5')}>
                    <span className={cn('mt-1.5 size-2 shrink-0 rounded-full', n.isRead ? 'bg-transparent' : 'bg-primary')} aria-hidden="true" />
                    <div className="min-w-0 flex-1">
                      <p className={cn('text-sm', !n.isRead && 'font-semibold')}>{n.title}{!n.isRead && <span className="sr-only"> (unread)</span>}</p>
                      <p className="text-sm text-muted-foreground">{n.message}</p>
                      <p className="mt-1 text-xs text-muted-foreground">{timeAgo(n.createdAt)}</p>
                    </div>
                  </div>
                );
                return <li key={n.id}>{n.link ? <Link to={n.link} onClick={() => open(n)}>{content}</Link> : <button className="w-full text-left" onClick={() => open(n)}>{content}</button>}</li>;
              })}
            </ul>
            <Pagination meta={d.meta} onPage={setPage} />
          </>
        )}
      </QueryView>
    </>
  );
}

// ─── Project completion ─────────────────────────────────────────────────
function CompletionCard({ c, onRespond, onWithdraw, busy, readOnly }) {
  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <CardTitle><Link to={`/app/teams/${c.teamId}`} className="hover:text-primary hover:underline">{c.teamName}</Link></CardTitle>
            <CardDescription>Submitted {formatDate(c.submittedAt)}{c.attempt > 1 && ` · attempt ${c.attempt}`}</CardDescription>
          </div>
          <Badge variant={c.status === 'COMPLETED' ? 'success' : c.status === 'DISPUTED' ? 'destructive' : 'warning'}>{label(c.status)}</Badge>
        </div>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        <p>{c.description}</p>
        <div className="flex flex-wrap gap-4">
          <a href={c.repositoryUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-primary hover:underline">Repository <ExternalLink className="size-3.5" aria-hidden="true" /></a>
          {c.demoUrl && <a href={c.demoUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-primary hover:underline">Demo <ExternalLink className="size-3.5" aria-hidden="true" /></a>}
        </div>
        <div>
          <p className="mb-2 font-medium">Confirmations {c.confirmationsReceived}/{c.confirmationsRequired}</p>
          <ul className="space-y-1.5">
            {c.members.map((m) => (
              <li key={m.id} className="flex flex-wrap items-center gap-2">
                {m.response === 'CONFIRMED' && <ShieldCheck className="size-4 text-success" aria-hidden="true" />}
                {m.response === 'DISPUTED' && <ShieldAlert className="size-4 text-destructive" aria-hidden="true" />}
                {(m.response === 'PENDING' || m.response === 'SUBMITTER') && <span className="size-4 rounded-full border-2 border-dashed" aria-hidden="true" />}
                <span>{m.fullName}</span>
                <span className="text-muted-foreground">· {m.role} · {m.response === 'SUBMITTER' ? 'submitted' : label(m.response)}</span>
                {m.comment && <span className="w-full pl-6 text-xs text-muted-foreground">“{m.comment}”</span>}
              </li>
            ))}
          </ul>
        </div>
        <p className="text-xs text-muted-foreground">{c.verificationLabel}</p>
        {c.viewerCanRespond && (
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => onRespond(c, 'CONFIRMED')} disabled={busy || readOnly}><ShieldCheck /> Confirm completion</Button>
            <Button variant="outline" onClick={() => onRespond(c, 'DISPUTED')} disabled={busy || readOnly}><ShieldAlert /> Dispute</Button>
          </div>
        )}
        {onWithdraw && c.status === 'PENDING' && (
          <Button variant="ghost" size="sm" onClick={() => onWithdraw(c)} disabled={busy || readOnly}>Withdraw submission</Button>
        )}
        {c.auditLog?.length > 0 && (
          <details className="text-xs text-muted-foreground">
            <summary className="cursor-pointer">Audit history</summary>
            <ul className="mt-2 space-y-1">
              {c.auditLog.map((a, i) => <li key={i}>{formatDate(a.at, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })} — {label(a.action)}{a.note ? `: ${a.note}` : ''}</li>)}
            </ul>
          </details>
        )}
      </CardContent>
    </Card>
  );
}

export function CompletionsPage() {
  const query = useApiQuery('completions', () => api.completions.mine());
  const [run, busy] = useAction();
  const [dispute, setDispute] = useState(null);
  const [comment, setComment] = useState('');

  const respond = (c, decision, note) =>
    run(() => api.completions.respond(c.id, { decision, comment: note || undefined }), {
      success: decision === 'CONFIRMED' ? 'Thanks for confirming!' : 'Dispute recorded — the leader has been notified',
    }).then((r) => {
      if (r) {
        setDispute(null);
        setComment('');
        query.refetch();
      }
    });

  return (
    <>
      <PageHeader title="Project Completion" description="Confirm projects you worked on, and see your peer-confirmed completion history." />
      <Alert variant="info" className="mb-6" title="Peer-confirmed, not independently verified">
        A project counts as completed only when every participating teammate confirms it. Each member earns one credit per team, once.
      </Alert>
      <QueryView query={query}>
        {(d) => (
          <div className="space-y-8">
            <section className="space-y-3">
              <h2 className="flex items-center gap-2 text-lg font-semibold"><Mail className="size-5" aria-hidden="true" /> Awaiting your confirmation ({d.pendingConfirmations.length})</h2>
              {d.pendingConfirmations.length === 0 ? <p className="text-sm text-muted-foreground">Nothing to confirm right now.</p> : d.pendingConfirmations.map((c) => (
                <CompletionCard key={c.id} c={c} busy={busy} readOnly={query.isCached} onRespond={(cc, dec) => (dec === 'DISPUTED' ? setDispute(cc) : respond(cc, dec))} />
              ))}
            </section>
            {d.submitted.length > 0 && (
              <section className="space-y-3">
                <h2 className="text-lg font-semibold">Your submissions</h2>
                {d.submitted.map((c) => (
                  <CompletionCard key={c.id} c={c} busy={busy} readOnly={query.isCached} onWithdraw={(cc) => run(() => api.completions.withdraw(cc.id), { success: 'Submission withdrawn' }).then((r) => r && query.refetch())} />
                ))}
              </section>
            )}
            <section className="space-y-3">
              <h2 className="text-lg font-semibold">Completed projects ({d.completed.length})</h2>
              {d.completed.length === 0 ? <EmptyState title="No completed projects yet" description="Start a project with your team and submit it for confirmation when you’re done." /> : d.completed.map((c) => <CompletionCard key={c.id} c={c} />)}
            </section>
          </div>
        )}
      </QueryView>
      <Dialog
        open={Boolean(dispute)}
        onClose={() => setDispute(null)}
        title="Dispute completion"
        description="No one receives credit while a completion is disputed. The leader can fix issues and resubmit."
        footer={
          <>
            <Button variant="outline" onClick={() => setDispute(null)}>Cancel</Button>
            <Button variant="destructive" disabled={busy || comment.trim().length < 5} onClick={() => respond(dispute, 'DISPUTED', comment.trim())}>Submit dispute</Button>
          </>
        }
      >
        <Field label="Reason" hint="At least 5 characters" required>
          {(f) => <Textarea {...f} maxLength={500} value={comment} onChange={(e) => setComment(e.target.value)} />}
        </Field>
      </Dialog>
    </>
  );
}
