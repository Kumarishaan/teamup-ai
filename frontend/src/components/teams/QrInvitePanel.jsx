import { useEffect, useState } from 'react';
import { Copy, QrCode, RefreshCw, Share2, XCircle } from 'lucide-react';
import { api } from '@/api/endpoints';
import { useAction } from '@/hooks/useAction';
import { useToast } from '@/context/ToastContext';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/feedback';
import { ConfirmDialog } from '@/components/ui/dialog';
import { formatDateTime } from '@/lib/utils';

/** Leader-only: show, regenerate or revoke the team's QR invite. */
export function QrInvitePanel({ teamId, disabled }) {
  const toast = useToast();
  const [run, busy] = useAction();
  const [code, setCode] = useState(null);
  const [loading, setLoading] = useState(true);
  const [confirmRevoke, setConfirmRevoke] = useState(false);

  useEffect(() => {
    api.teams
      .joinCode(teamId)
      .then(setCode)
      .catch(() => setCode(null))
      .finally(() => setLoading(false));
  }, [teamId]);

  const regenerate = () =>
    run(() => api.teams.regenerateJoinCode(teamId, 72), { success: code ? 'New QR generated — the old one no longer works' : 'QR invite generated' }).then((c) => c && setCode(c));
  const revoke = () =>
    run(() => api.teams.revokeJoinCode(teamId), { success: 'QR invite revoked' }).then((r) => {
      if (r) setCode(null);
      setConfirmRevoke(false);
    });
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code.joinUrl);
      toast.success('Join link copied');
    } catch {
      toast.error('Copy failed — select the code manually');
    }
  };
  const share = () => navigator.share?.({ title: 'Join my team on TeamUp AI', text: `Invite code: ${code.code}`, url: code.joinUrl }).catch(() => {});

  if (loading) return <Spinner />;
  return (
    <div className="space-y-4">
      {code ? (
        <div className="flex flex-col items-center gap-4 sm:flex-row sm:items-start">
          <img src={code.qrDataUrl} alt={`QR code to join the team. Code ${code.code}`} className="size-44 rounded-xl border bg-white p-2" />
          <div className="w-full space-y-3 text-center sm:text-left">
            <div>
              <p className="text-xs uppercase tracking-wider text-muted-foreground">Invite code</p>
              <p className="select-all font-mono text-2xl font-bold tracking-widest">{code.code}</p>
              <p className="text-xs text-muted-foreground">Expires {formatDateTime(code.expiresAt)} · used {code.useCount}×</p>
            </div>
            <p className="text-xs text-muted-foreground">Scanning only lets students <strong>request</strong> to join — you still approve each request.</p>
            <div className="flex flex-wrap justify-center gap-2 sm:justify-start">
              <Button size="sm" variant="outline" onClick={copy}><Copy /> Copy link</Button>
              {typeof navigator !== 'undefined' && navigator.share && <Button size="sm" variant="outline" onClick={share}><Share2 /> Share</Button>}
              <Button size="sm" variant="outline" onClick={regenerate} disabled={busy || disabled}><RefreshCw /> Regenerate</Button>
              <Button size="sm" variant="ghost" className="text-destructive" onClick={() => setConfirmRevoke(true)} disabled={busy}><XCircle /> Revoke</Button>
            </div>
          </div>
        </div>
      ) : (
        <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed p-6 text-center">
          <QrCode className="size-8 text-muted-foreground" aria-hidden="true" />
          <p className="text-sm text-muted-foreground">Generate a QR code students can scan at events to request to join.</p>
          <Button onClick={regenerate} disabled={busy || disabled}>Generate QR invite</Button>
        </div>
      )}
      <ConfirmDialog
        open={confirmRevoke}
        onClose={() => setConfirmRevoke(false)}
        onConfirm={revoke}
        busy={busy}
        destructive
        title="Revoke QR invite?"
        description="Anyone holding this code will no longer be able to request to join."
        confirmLabel="Revoke"
      />
    </div>
  );
}
