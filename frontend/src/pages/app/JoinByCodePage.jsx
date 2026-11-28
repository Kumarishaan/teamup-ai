import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Camera, KeyRound, Send } from 'lucide-react';
import { api } from '@/api/endpoints';
import { useAction } from '@/hooks/useAction';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Field, Input, Textarea } from '@/components/ui/form';
import { Alert, Spinner } from '@/components/ui/feedback';
import { PageHeader } from '@/components/common';
import { TeamCard } from '@/components/teams/TeamCard';
import { scanQrCode, scannerSupport } from '@/lib/native/scanner';

const BLOCKERS = {
  ALREADY_MEMBER: 'You are already a member of this team.',
  RECRUITMENT_CLOSED: 'This team is not recruiting right now.',
  TEAM_NOT_ACTIVE: 'This team is no longer accepting members.',
  TEAM_FULL: 'This team is full.',
  REQUEST_PENDING: 'You already have a pending request or invitation for this team.',
};

/** Scan a team QR (Android) or enter an invite code (web fallback), preview the team, then confirm. */
export function JoinByCodePage() {
  const { code: codeParam } = useParams();
  const navigate = useNavigate();
  const [code, setCode] = useState(codeParam ?? '');
  const [resolved, setResolved] = useState(null);
  const [error, setError] = useState(null);
  const [resolving, setResolving] = useState(false);
  const [scanner, setScanner] = useState({ supported: false });
  const [message, setMessage] = useState('');
  const [run, busy] = useAction();

  useEffect(() => {
    scannerSupport().then(setScanner);
  }, []);

  const resolve = useCallback(async (value) => {
    setError(null);
    setResolved(null);
    setResolving(true);
    try {
      const r = await api.joinCodes.resolve(value);
      setResolved({ ...r, code: value });
    } catch (err) {
      setError(err.message);
    } finally {
      setResolving(false);
    }
  }, []);

  useEffect(() => {
    if (codeParam) resolve(codeParam);
  }, [codeParam, resolve]);

  const scan = async () => {
    setError(null);
    try {
      const raw = await scanQrCode();
      if (!raw) return;
      setCode(raw);
      resolve(raw);
    } catch (err) {
      setError(err.message === 'PERMISSION_DENIED' ? 'Camera permission was denied. Enable it in Android settings or type the code.' : 'Could not scan. Try again or type the code.');
    }
  };

  const request = async () => {
    const r = await run(() => api.joinCodes.request(resolved.code, message.trim()), { success: 'Join request sent — the leader will review it' });
    if (r) navigate(`/app/teams/${resolved.team.id}`);
  };

  const team = resolved?.team;
  return (
    <>
      <PageHeader title="Join with QR or code" description="Scan a team’s QR code or type its invite code. You’ll see the team before anything is sent." back={{ to: '/app', label: 'Home' }} />
      <div className="grid gap-6 lg:grid-cols-[380px_1fr]">
        <Card>
          <CardContent className="space-y-4 pt-6">
            {scanner.supported ? (
              <Button size="lg" className="w-full" onClick={scan}><Camera /> Scan QR code</Button>
            ) : (
              <Alert variant="info">{scanner.reason}</Alert>
            )}
            <form
              className="space-y-3"
              onSubmit={(e) => {
                e.preventDefault();
                if (code.trim()) resolve(code.trim());
              }}
            >
              <Field label="Invite code or link" hint="e.g. ABCD-EFGH-JKLM">
                {(f) => <Input {...f} autoCapitalize="characters" autoComplete="off" className="font-mono uppercase tracking-wider" value={code} onChange={(e) => setCode(e.target.value)} />}
              </Field>
              <Button type="submit" variant="outline" className="w-full" disabled={!code.trim() || resolving}><KeyRound /> {resolving ? 'Checking…' : 'Look up team'}</Button>
            </form>
          </CardContent>
        </Card>

        <div className="space-y-4">
          {resolving && <Spinner />}
          {error && <Alert variant="error" title="Invite code not accepted">{error}</Alert>}
          {team && (
            <>
              <TeamCard team={team} />
              <Card>
                <CardHeader>
                  <CardTitle>Request to join {team.name}?</CardTitle>
                  <CardDescription>The team leader still has to approve your request.</CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  {team.viewer.canRequestToJoin ? (
                    <>
                      <Field label="Introduction (optional)">
                        {(f) => <Textarea {...f} maxLength={1000} value={message} onChange={(e) => setMessage(e.target.value)} />}
                      </Field>
                      <div className="flex flex-wrap gap-2">
                        <Button onClick={request} disabled={busy}><Send /> {busy ? 'Sending…' : 'Confirm & send request'}</Button>
                        <Button variant="outline" onClick={() => setResolved(null)}>Not now</Button>
                      </div>
                    </>
                  ) : (
                    <Alert variant="info">
                      {BLOCKERS[team.viewer.joinBlockers[0]]} <Link className="font-medium text-primary underline" to={`/app/teams/${team.id}`}>View team</Link>
                    </Alert>
                  )}
                </CardContent>
              </Card>
            </>
          )}
        </div>
      </div>
    </>
  );
}
