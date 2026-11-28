import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Send } from 'lucide-react';
import { api } from '@/api/endpoints';
import { useAction } from '@/hooks/useAction';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Field, Input, Select, Textarea } from '@/components/ui/form';
import { Alert, Spinner } from '@/components/ui/feedback';

/** Pick one of the teams you lead and invite this student. */
export function InviteToTeamDialog({ student, open, onClose }) {
  const [teams, setTeams] = useState(null);
  const [teamId, setTeamId] = useState('');
  const [role, setRole] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState(null);
  const [run, busy] = useAction();

  useEffect(() => {
    if (!open) return;
    api.teams
      .mine()
      .then((d) => {
        const eligible = d.led.filter((t) => ['RECRUITING', 'IN_PROGRESS'].includes(t.lifecycleStatus) && t.openPositions > 0 && !t.members.some((m) => m.id === student.id));
        setTeams(eligible);
        setTeamId(eligible[0]?.id ?? '');
      })
      .catch((e) => setError(e.message));
  }, [open, student.id]);

  const submit = async () => {
    setError(null);
    const r = await run(() => api.invitations.invite({ teamId, receiverId: student.id, message: message.trim(), proposedRole: role.trim() || undefined }), {
      success: `Invitation sent to ${student.fullName}`,
      onError: (e) => setError(e.message),
    });
    if (r) onClose();
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={`Invite ${student.fullName}`}
      description="They’ll be notified and can accept or decline."
      footer={
        <>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={submit} disabled={busy || !teamId}><Send /> {busy ? 'Sending…' : 'Send invitation'}</Button>
        </>
      }
    >
      {teams === null && !error ? (
        <Spinner />
      ) : (
        <div className="space-y-4">
          {error && <Alert variant="error">{error}</Alert>}
          {teams?.length === 0 ? (
            <Alert variant="info" title="No eligible teams">
              You need to lead a team with open positions. <Link to="/app/teams/new" className="font-medium text-primary underline">Create a team</Link>
            </Alert>
          ) : (
            <>
              <Field label="Team" required>
                {(f) => (
                  <Select {...f} value={teamId} onChange={(e) => setTeamId(e.target.value)}>
                    {teams?.map((t) => <option key={t.id} value={t.id}>{t.name} ({t.openPositions} open)</option>)}
                  </Select>
                )}
              </Field>
              <Field label="Proposed role (optional)">{(f) => <Input {...f} maxLength={60} value={role} onChange={(e) => setRole(e.target.value)} placeholder="e.g. Backend Developer" />}</Field>
              <Field label="Message (optional)" hint={`${message.length}/1000`}>
                {(f) => <Textarea {...f} maxLength={1000} value={message} onChange={(e) => setMessage(e.target.value)} />}
              </Field>
            </>
          )}
        </div>
      )}
    </Dialog>
  );
}
