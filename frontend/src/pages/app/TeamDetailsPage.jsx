import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Bot, CalendarClock, CheckCheck, ExternalLink, LogOut, Pencil, Play, QrCode, Send, ShieldCheck, Trash2, UserMinus, Users } from 'lucide-react';
import { api } from '@/api/endpoints';
import { useApiQuery } from '@/hooks/useApiQuery';
import { useAction } from '@/hooks/useAction';
import { useNetwork } from '@/context/NetworkContext';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Alert, Skeleton } from '@/components/ui/feedback';
import { ConfirmDialog, Dialog } from '@/components/ui/dialog';
import { Field, Input, Textarea } from '@/components/ui/form';
import { Avatar, Switch } from '@/components/ui/misc';
import { PageHeader, QueryView, TechBadges, VerifiedBadge } from '@/components/common';
import { StatusBadges } from '@/components/teams/TeamCard';
import { QrInvitePanel } from '@/components/teams/QrInvitePanel';
import { formatDateTime, label } from '@/lib/utils';

const BLOCKER_TEXT = {
  ALREADY_MEMBER: 'You are a member of this team.',
  RECRUITMENT_CLOSED: 'This team is not recruiting right now.',
  TEAM_NOT_ACTIVE: 'This team is no longer accepting members.',
  TEAM_FULL: 'This team is full.',
  REQUEST_PENDING: 'You already have a pending request or invitation for this team.',
};

function JoinRequestDialog({ team, open, onClose, onDone }) {
  const [message, setMessage] = useState('');
  const [run, busy] = useAction();
  const submit = async () => {
    const r = await run(() => api.invitations.requestToJoin(team.id, message.trim()), { success: 'Request sent — the team leader will review it' });
    if (r) {
      onClose();
      onDone();
    }
  };
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={`Request to join ${team.name}`}
      description="The team leader approves every request. Introduce yourself!"
      footer={
        <>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={submit} disabled={busy}><Send /> {busy ? 'Sending…' : 'Send request'}</Button>
        </>
      }
    >
      <Field label="Introduction (optional)" hint={`${message.length}/1000`}>
        {(f) => <Textarea {...f} maxLength={1000} value={message} onChange={(e) => setMessage(e.target.value)} placeholder="Hi! I’ve built React dashboards and would love to work on the frontend…" />}
      </Field>
    </Dialog>
  );
}

function CompletionDialog({ team, open, onClose, onDone }) {
  const [form, setForm] = useState({ description: '', repositoryUrl: '', demoUrl: '' });
  const [errors, setErrors] = useState({});
  const [run, busy] = useAction();
  const submit = async () => {
    const e = {};
    if (form.description.trim().length < 20) e.description = 'Describe what you built (20+ characters)';
    if (!/^https:\/\/(www\.)?github\.com\/[^/\s]+\/[^/\s]+/.test(form.repositoryUrl.trim())) e.repositoryUrl = 'Enter a GitHub repository URL';
    setErrors(e);
    if (Object.keys(e).length) return;
    const r = await run(() => api.teams.submitCompletion(team.id, { ...form, demoUrl: form.demoUrl.trim() }), {
      success: 'Submitted — teammates have been asked to confirm',
      onError: (err) => setErrors({ ...err.fieldErrors?.(), form: err.message }),
    });
    if (r) {
      onClose();
      onDone();
    }
  };
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Submit project completion"
      description="Every participating teammate must confirm before anyone receives completion credit."
      footer={
        <>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={submit} disabled={busy}>{busy ? 'Submitting…' : 'Submit for confirmation'}</Button>
        </>
      }
    >
      <div className="space-y-4">
        {errors.form && <Alert variant="error">{errors.form}</Alert>}
        <Field label="What did you build?" error={errors.description} required>
          {(f) => <Textarea {...f} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />}
        </Field>
        <Field label="GitHub repository URL" error={errors.repositoryUrl} required>
          {(f) => <Input {...f} type="url" placeholder="https://github.com/owner/repo" value={form.repositoryUrl} onChange={(e) => setForm({ ...form, repositoryUrl: e.target.value })} />}
        </Field>
        <Field label="Demo URL (optional)" error={errors.demoUrl}>
          {(f) => <Input {...f} type="url" placeholder="https://…" value={form.demoUrl} onChange={(e) => setForm({ ...form, demoUrl: e.target.value })} />}
        </Field>
      </div>
    </Dialog>
  );
}

function RoleDialog({ member, onClose, onSave, busy }) {
  const [role, setRole] = useState(member?.role ?? '');
  return (
    <Dialog
      open={Boolean(member)}
      onClose={onClose}
      title={`Assign role to ${member?.fullName ?? ''}`}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={() => onSave(role.trim())} disabled={busy || !role.trim()}>Save role</Button>
        </>
      }
    >
      <Field label="Role">{(f) => <Input {...f} maxLength={60} value={role} onChange={(e) => setRole(e.target.value)} />}</Field>
    </Dialog>
  );
}

export function TeamDetailsPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { online } = useNetwork();
  const query = useApiQuery(`team:${id}`, () => api.teams.get(id));
  const [run, busy] = useAction();
  const [dialog, setDialog] = useState(null); // 'join' | 'complete' | 'cancel' | 'leave' | 'start' | { remove } | { role }

  const act = (fn, success) => run(fn, { success }).then((r) => { setDialog(null); if (r) query.refetch(); return r; });

  return (
    <QueryView
      query={query}
      skeleton={
        <div className="space-y-4">
          <Skeleton className="h-9 w-2/3" />
          <Skeleton className="h-4 w-1/3" />
          <Skeleton className="h-40 w-full" />
        </div>
      }
    >
      {(team) => {
        const leader = team.viewer.isLeader;
        const member = team.viewer.isMember;
        const editable = ['RECRUITING', 'IN_PROGRESS'].includes(team.lifecycleStatus);
        const readOnly = query.isCached || !online;
        return (
          <>
            <PageHeader
              back={{ to: member ? '/app/my-teams' : '/app/teams', label: member ? 'My Teams' : 'Join a Team' }}
              title={team.name}
              description={`${label(team.type)} · ${team.eventName}`}
              actions={
                leader && editable ? (
                  <>
                    <Link to={`/app/assistant?teamId=${team.id}`} className={buttonVariants({ variant: 'outline' })}><Bot /> Find teammates with AI</Link>
                    <Link to={`/app/teams/${team.id}/edit`} className={buttonVariants({ variant: 'outline' })}><Pencil /> Edit</Link>
                  </>
                ) : null
              }
            />
            <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
              <div className="space-y-6">
                <Card>
                  <CardContent className="space-y-5 pt-6">
                    <StatusBadges team={team} />
                    <p className="whitespace-pre-line leading-relaxed">{team.description}</p>
                    <dl className="grid gap-4 text-sm sm:grid-cols-3">
                      <div>
                        <dt className="text-muted-foreground">Team size</dt>
                        <dd className="flex items-center gap-1.5 font-medium"><Users className="size-4" aria-hidden="true" />{team.memberCount}/{team.maxSize} · {team.openPositions} open</dd>
                      </div>
                      <div>
                        <dt className="text-muted-foreground">Deadline</dt>
                        <dd className="flex items-center gap-1.5 font-medium"><CalendarClock className="size-4" aria-hidden="true" />{formatDateTime(team.deadline)}</dd>
                      </div>
                      <div>
                        <dt className="text-muted-foreground">Availability</dt>
                        <dd className="font-medium">{label(team.availabilityRequirement?.commitment)}</dd>
                        {team.availabilityRequirement?.note && <dd className="text-xs text-muted-foreground">{team.availabilityRequirement.note}</dd>}
                      </div>
                    </dl>
                    {team.requiredSkills.length > 0 && (
                      <div className="space-y-2">
                        <h2 className="text-sm font-semibold">Required technologies</h2>
                        <TechBadges items={team.requiredSkills} max={20} />
                      </div>
                    )}
                    {team.requiredRoles.length > 0 && (
                      <div className="space-y-2">
                        <h2 className="text-sm font-semibold">Open roles</h2>
                        <div className="flex flex-wrap gap-1.5">{team.requiredRoles.map((r) => <Badge key={r} variant="outline">{r}</Badge>)}</div>
                      </div>
                    )}
                    {team.externalLink && (
                      <a href={team.externalLink} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline">
                        Event / project page <ExternalLink className="size-3.5" aria-hidden="true" />
                      </a>
                    )}
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle>Members</CardTitle>
                    <CardDescription>{team.members.length} of {team.maxSize}</CardDescription>
                  </CardHeader>
                  <CardContent>
                    <ul className="divide-y">
                      {team.members.map((m) => (
                        <li key={m.id} className="flex items-center gap-3 py-3">
                          <Avatar src={m.profileImage} name={m.fullName} />
                          <div className="min-w-0 flex-1">
                            <Link to={`/app/users/${m.id}`} className="font-medium hover:text-primary hover:underline">{m.fullName}</Link>
                            <p className="text-sm text-muted-foreground">{m.role}{m.isLeader && ' · Leader'}</p>
                          </div>
                          {leader && editable && !readOnly && (
                            <div className="flex gap-1">
                              <Button size="icon" variant="ghost" className="size-9" aria-label={`Change role of ${m.fullName}`} onClick={() => setDialog({ role: m })}><Pencil /></Button>
                              {!m.isLeader && (
                                <Button size="icon" variant="ghost" className="size-9 text-destructive" aria-label={`Remove ${m.fullName}`} onClick={() => setDialog({ remove: m })}><UserMinus /></Button>
                              )}
                            </div>
                          )}
                        </li>
                      ))}
                    </ul>
                  </CardContent>
                </Card>

                {leader && editable && (
                  <Card>
                    <CardHeader>
                      <CardTitle className="flex items-center gap-2"><QrCode className="size-5" aria-hidden="true" /> QR invite</CardTitle>
                      <CardDescription>Let students scan to request to join.</CardDescription>
                    </CardHeader>
                    <CardContent><QrInvitePanel teamId={team.id} disabled={readOnly} /></CardContent>
                  </Card>
                )}
              </div>

              <aside className="space-y-4">
                <Card>
                  <CardHeader><CardTitle className="text-base">Team leader</CardTitle></CardHeader>
                  <CardContent className="flex items-center gap-3">
                    <Avatar src={team.leader.profileImage} name={team.leader.fullName} size="lg" />
                    <div className="space-y-1">
                      <Link to={`/app/users/${team.leader.id}`} className="font-semibold hover:text-primary hover:underline">{team.leader.fullName}</Link>
                      <VerifiedBadge verified={team.leader.githubVerified} synthetic={team.isSynthetic} />
                    </div>
                  </CardContent>
                </Card>

                {!member && (
                  <Card>
                    <CardContent className="space-y-3 pt-6">
                      {team.viewer.canRequestToJoin ? (
                        <Button size="lg" className="w-full" onClick={() => setDialog('join')} disabled={readOnly}><Send /> Request to join</Button>
                      ) : (
                        <Alert variant="info">{team.viewer.joinBlockers.map((b) => BLOCKER_TEXT[b]).filter(Boolean)[0]}</Alert>
                      )}
                      {team.viewer.pendingRequest && (
                        <Link to="/app/invitations" className={buttonVariants({ variant: 'outline', className: 'w-full' })}>
                          View pending {team.viewer.pendingRequest.type === 'INVITATION' ? 'invitation' : 'request'}
                        </Link>
                      )}
                    </CardContent>
                  </Card>
                )}

                {leader && (
                  <Card>
                    <CardHeader><CardTitle className="text-base">Manage team</CardTitle></CardHeader>
                    <CardContent className="space-y-4">
                      {editable && (
                        <div className="flex items-center justify-between gap-3">
                          <label htmlFor="recruit" className="text-sm font-medium">Accepting new members</label>
                          <Switch
                            id="recruit"
                            label="Accepting new members"
                            checked={team.recruitmentStatus === 'OPEN'}
                            disabled={busy || readOnly}
                            onChange={(on) => act(() => api.teams.setRecruitment(team.id, on ? 'OPEN' : 'CLOSED'), on ? 'Recruitment opened' : 'Recruitment closed')}
                          />
                        </div>
                      )}
                      {team.lifecycleStatus === 'RECRUITING' && (
                        <Button variant="outline" className="w-full" onClick={() => setDialog('start')} disabled={readOnly}><Play /> Start project</Button>
                      )}
                      {team.lifecycleStatus === 'IN_PROGRESS' && (
                        <Button className="w-full" onClick={() => setDialog('complete')} disabled={readOnly || team.memberCount < 2}>
                          <CheckCheck /> Submit completion
                        </Button>
                      )}
                      {team.lifecycleStatus === 'IN_PROGRESS' && team.memberCount < 2 && (
                        <p className="text-xs text-muted-foreground">Solo projects can’t be peer-confirmed. Add at least one teammate.</p>
                      )}
                      {editable && (
                        <Button variant="ghost" className="w-full text-destructive" onClick={() => setDialog('cancel')} disabled={readOnly}><Trash2 /> Cancel team</Button>
                      )}
                    </CardContent>
                  </Card>
                )}

                {team.completion && (
                  <Card>
                    <CardHeader>
                      <CardTitle className="flex items-center gap-2 text-base"><ShieldCheck className="size-5 text-primary" aria-hidden="true" /> Project completion</CardTitle>
                      <CardDescription>Peer-confirmed, not independently verified.</CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-2 text-sm">
                      <Badge variant={team.completion.status === 'COMPLETED' ? 'success' : team.completion.status === 'DISPUTED' ? 'destructive' : 'warning'}>{label(team.completion.status)}</Badge>
                      <a href={team.completion.repositoryUrl} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 text-primary hover:underline">Repository <ExternalLink className="size-3.5" aria-hidden="true" /></a>
                      <Link to="/app/completions" className="block text-muted-foreground hover:text-foreground hover:underline">View confirmations →</Link>
                    </CardContent>
                  </Card>
                )}

                {member && !leader && editable && (
                  <Button variant="outline" className="w-full text-destructive" onClick={() => setDialog('leave')} disabled={readOnly}><LogOut /> Leave team</Button>
                )}
              </aside>
            </div>

            <JoinRequestDialog team={team} open={dialog === 'join'} onClose={() => setDialog(null)} onDone={query.refetch} />
            <CompletionDialog team={team} open={dialog === 'complete'} onClose={() => setDialog(null)} onDone={query.refetch} />
            <RoleDialog
              key={dialog?.role?.id}
              member={dialog?.role}
              onClose={() => setDialog(null)}
              busy={busy}
              onSave={(role) => act(() => api.teams.assignRole(team.id, dialog.role.id, role), 'Role updated')}
            />
            <ConfirmDialog
              open={Boolean(dialog?.remove)}
              onClose={() => setDialog(null)}
              busy={busy}
              destructive
              title={`Remove ${dialog?.remove?.fullName}?`}
              description="They will be notified and lose access to team updates."
              confirmLabel="Remove member"
              onConfirm={() => act(() => api.teams.removeMember(team.id, dialog.remove.id), 'Member removed')}
            />
            <ConfirmDialog
              open={dialog === 'start'}
              onClose={() => setDialog(null)}
              busy={busy}
              title="Start the project?"
              description="The team moves to In progress. You can keep recruiting if positions are open."
              confirmLabel="Start project"
              onConfirm={() => act(() => api.teams.start(team.id), 'Project started')}
            />
            <ConfirmDialog
              open={dialog === 'cancel'}
              onClose={() => setDialog(null)}
              busy={busy}
              destructive
              title="Cancel this team?"
              description="Pending invitations and requests will be cancelled and members notified. This can’t be undone."
              confirmLabel="Cancel team"
              onConfirm={() => act(() => api.teams.cancel(team.id), 'Team cancelled')}
            />
            <ConfirmDialog
              open={dialog === 'leave'}
              onClose={() => setDialog(null)}
              busy={busy}
              destructive
              title="Leave this team?"
              description="The leader will be notified. You can request to join again later."
              confirmLabel="Leave team"
              onConfirm={async () => {
                const r = await run(() => api.teams.leave(team.id), { success: 'You left the team' });
                setDialog(null);
                if (r) navigate('/app/my-teams');
              }}
            />
          </>
        );
      }}
    </QueryView>
  );
}
