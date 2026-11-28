import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Bot, Loader2, Send, Sparkles } from 'lucide-react';
import { api } from '@/api/endpoints';
import { useAuth } from '@/context/AuthContext';
import { useNetwork } from '@/context/NetworkContext';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/form';
import { Alert } from '@/components/ui/feedback';
import { Avatar } from '@/components/ui/misc';
import { PageHeader } from '@/components/common';
import { VoiceButton } from '@/components/ai/VoiceButton';
import { AssistantResult } from '@/components/ai/AssistantResult';

const SUGGESTIONS = [
  'Find me two React developers and one Node.js developer for my fintech hackathon',
  'Recommend the best Python developer for my project',
  'Help me complete my current team',
  'I need a PyTorch engineer and a FastAPI backend developer',
];

const STAGES = ['Understanding your goal', 'Checking team context', 'Ranking verified candidates', 'Drafting introductions'];

function Progress() {
  const [stage, setStage] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setStage((s) => Math.min(s + 1, STAGES.length - 1)), 1800);
    return () => clearInterval(t);
  }, []);
  return (
    <ol className="space-y-1.5 text-sm" aria-live="polite">
      {STAGES.map((s, i) => (
        <li key={s} className={i <= stage ? 'text-foreground' : 'text-muted-foreground/60'}>
          {i < stage ? '✓' : i === stage ? <Loader2 className="mr-1 inline size-3.5 animate-spin" aria-hidden="true" /> : '•'} {s}
        </li>
      ))}
    </ol>
  );
}

export function AssistantPage() {
  const { user } = useAuth();
  const { online } = useNetwork();
  const [params] = useSearchParams();
  const [teams, setTeams] = useState({ led: [], joined: [] });
  const [teamId, setTeamId] = useState(params.get('teamId') ?? '');
  const [prompt, setPrompt] = useState('');
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(false);
  const [voiceStatus, setVoiceStatus] = useState(null);
  const [mode, setMode] = useState(null);
  const endRef = useRef(null);
  const inputRef = useRef(null);

  useEffect(() => {
    api.teams.mine().then(setTeams).catch(() => {});
    api.ai.status().then((s) => setMode(s.mode)).catch(() => {});
  }, []);
  useEffect(() => {
    endRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'end' });
  }, [messages, loading]);

  const activeTeams = useMemo(
    () => [...teams.led, ...teams.joined].filter((t) => ['RECRUITING', 'IN_PROGRESS'].includes(t.lifecycleStatus)),
    [teams],
  );
  const leaderTeams = useMemo(() => teams.led.filter((t) => ['RECRUITING', 'IN_PROGRESS'].includes(t.lifecycleStatus)), [teams]);

  const send = async (text = prompt) => {
    const goal = text.trim();
    if (!goal || loading) return;
    const history = messages.slice(-6).map((m) => ({ role: m.role, text: m.role === 'user' ? m.text : m.result?.message ?? m.error ?? '' }));
    setMessages((m) => [...m, { role: 'user', text: goal }]);
    setPrompt('');
    setLoading(true);
    try {
      const result = await api.ai.assist({ goal, teamId: teamId || undefined, history });
      setMessages((m) => [...m, { role: 'assistant', result }]);
    } catch (err) {
      const msg =
        err.status === 429 ? 'You’re sending requests quickly — wait a few seconds and try again.' : err.isNetwork ? 'You’re offline. The assistant needs an internet connection.' : err.message;
      setMessages((m) => [...m, { role: 'assistant', error: msg }]);
    } finally {
      setLoading(false);
    }
  };

  const onTranscript = (text, { partial }) => {
    setPrompt(text);
    if (!partial) inputRef.current?.focus();
  };

  return (
    <div className="flex min-h-[calc(100dvh-12rem)] flex-col">
      <PageHeader
        title="AI Assistant"
        description="Describe your goal. I’ll rank verified students, explain why, and draft invitations — you approve before anything is sent."
      />
      <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-center">
        <label htmlFor="ai-team" className="text-sm font-medium">Team context</label>
        <select id="ai-team" className="h-10 rounded-lg border border-input bg-background px-3 text-sm sm:min-w-64" value={teamId} onChange={(e) => setTeamId(e.target.value)}>
          <option value="">No team selected</option>
          {activeTeams.map((t) => <option key={t.id} value={t.id}>{t.name}{t.leader.id === user?.id ? ' (leader)' : ''} · {t.openPositions} open</option>)}
        </select>
        {mode === 'FALLBACK' && <span className="text-xs text-muted-foreground sm:ml-auto">Running in deterministic mode (Gemini not configured)</span>}
      </div>

      <div className="flex-1 space-y-6" aria-live="polite">
        {messages.length === 0 && (
          <div className="rounded-2xl border border-dashed p-6 text-center">
            <Sparkles className="mx-auto size-8 text-primary" aria-hidden="true" />
            <p className="mt-2 font-semibold">Try one of these</p>
            <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:justify-center">
              {SUGGESTIONS.map((s) => (
                <button key={s} onClick={() => send(s)} disabled={!online} className="rounded-xl border bg-card px-3 py-2 text-left text-sm transition-colors hover:border-primary hover:text-primary disabled:opacity-50">
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}
        {messages.map((m, i) => (
          <div key={i} className="flex gap-3">
            {m.role === 'user' ? (
              <Avatar src={user?.profile?.profileImage} name={user?.profile?.fullName} size="sm" />
            ) : (
              <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground"><Bot className="size-4" aria-hidden="true" /></span>
            )}
            <div className="min-w-0 flex-1 pt-1">
              <p className="sr-only">{m.role === 'user' ? 'You said' : 'Assistant'}</p>
              {m.role === 'user' && <p className="font-medium">{m.text}</p>}
              {m.error && <Alert variant="error">{m.error}</Alert>}
              {m.result && <AssistantResult result={m.result} leaderTeams={leaderTeams} online={online} onApprove={(body) => api.ai.approve(body)} />}
            </div>
          </div>
        ))}
        {loading && (
          <div className="flex gap-3">
            <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground"><Bot className="size-4" aria-hidden="true" /></span>
            <div className="pt-1"><Progress /></div>
          </div>
        )}
        <div ref={endRef} />
      </div>

      <form
        className="sticky bottom-[calc(4.5rem+env(safe-area-inset-bottom))] mt-6 rounded-2xl border bg-card/95 p-2 shadow-lg backdrop-blur lg:bottom-4"
        onSubmit={(e) => {
          e.preventDefault();
          send();
        }}
      >
        {voiceStatus?.state === 'listening' && <p className="px-2 pb-1 text-xs font-medium text-primary" role="status">Listening… speak now, then review the text before sending.</p>}
        {voiceStatus?.state === 'error' && <p className="px-2 pb-1 text-xs text-destructive" role="alert">{voiceStatus.message}</p>}
        <div className="flex items-end gap-2">
          <VoiceButton onTranscript={onTranscript} onStatus={setVoiceStatus} disabled={loading} />
          <label htmlFor="ai-prompt" className="sr-only">Describe the team you need</label>
          <Textarea
            id="ai-prompt"
            ref={inputRef}
            rows={1}
            className="max-h-40 min-h-11 flex-1 resize-none border-0 shadow-none focus-visible:ring-0"
            placeholder={online ? 'Describe the team you need…' : 'You’re offline'}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                send();
              }
            }}
            maxLength={1000}
          />
          <Button type="submit" size="icon" className="size-11 shrink-0 rounded-xl" disabled={!prompt.trim() || loading || !online} aria-label="Send">
            {loading ? <Loader2 className="animate-spin" /> : <Send />}
          </Button>
        </div>
      </form>
    </div>
  );
}
