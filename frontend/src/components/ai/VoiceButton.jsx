import { useEffect, useRef, useState } from 'react';
import { Mic, MicOff, Square } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import * as speech from '@/lib/native/speech';

const ERRORS = {
  PERMISSION_DENIED: 'Microphone permission was denied. Allow it in settings, or type instead.',
  UNSUPPORTED: 'Voice input isn’t supported here. Please type your request.',
  RECOGNITION_ERROR: 'Couldn’t recognise speech. Try again or type instead.',
};

/**
 * Mic button that writes recognised speech into the editable prompt.
 * It never submits — the user reviews/edits and presses Send.
 */
export function VoiceButton({ onTranscript, onStatus, disabled, engine = speech }) {
  const [support, setSupport] = useState({ supported: false, reason: null, checked: false });
  const [listening, setListening] = useState(false);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    engine.speechSupport().then((s) => mounted.current && setSupport({ ...s, checked: true }));
    return () => {
      mounted.current = false;
      engine.stopListening();
    };
  }, [engine]);

  const toggle = async () => {
    if (listening) {
      await engine.stopListening();
      return;
    }
    setListening(true);
    onStatus?.({ state: 'listening' });
    try {
      const text = await engine.startListening({ onPartial: (t) => onTranscript(t, { partial: true }) });
      if (!mounted.current) return;
      if (text) onTranscript(text, { partial: false });
      onStatus?.({ state: text ? 'done' : 'idle' });
    } catch (err) {
      onStatus?.({ state: 'error', message: ERRORS[err.message] ?? ERRORS.RECOGNITION_ERROR });
    } finally {
      if (mounted.current) setListening(false);
    }
  };

  const unsupported = support.checked && !support.supported;
  return (
    <Button
      type="button"
      variant={listening ? 'destructive' : 'outline'}
      size="icon"
      className={cn('size-11 shrink-0 rounded-xl', listening && 'animate-pulse')}
      onClick={unsupported ? () => onStatus?.({ state: 'error', message: support.reason }) : toggle}
      disabled={disabled}
      aria-pressed={listening}
      aria-label={unsupported ? 'Voice input unavailable' : listening ? 'Stop voice input' : 'Start voice input'}
      title={unsupported ? support.reason : listening ? 'Stop listening' : 'Speak your request'}
    >
      {unsupported ? <MicOff /> : listening ? <Square /> : <Mic />}
    </Button>
  );
}
