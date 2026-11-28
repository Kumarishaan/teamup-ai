import { describe, expect, test, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { VoiceButton } from '@/components/ai/VoiceButton';
import { cacheClearUser, cacheGet, cachePut, isCacheable } from '@/lib/offlineCache';
import { nextStepFor } from '@/context/AuthContext';
import { validateSignup } from '@/pages/public/AuthPages';
import { validateTeam } from '@/components/teams/TeamForm';
import { normalizeError } from '@/api/client';

function fakeEngine({ supported = true, transcript = 'find two react developers', error } = {}) {
  return {
    speechSupport: vi.fn().mockResolvedValue(supported ? { supported: true } : { supported: false, reason: 'Not supported in this browser' }),
    startListening: vi.fn(async ({ onPartial }) => {
      if (error) throw new Error(error);
      onPartial?.('find two');
      return transcript;
    }),
    stopListening: vi.fn().mockResolvedValue(undefined),
  };
}

describe('VoiceButton', () => {
  test('puts recognised text into the prompt (partial then final) and never submits', async () => {
    const user = userEvent.setup();
    const onTranscript = vi.fn();
    const onStatus = vi.fn();
    const engine = fakeEngine();
    render(<VoiceButton engine={engine} onTranscript={onTranscript} onStatus={onStatus} />);
    const btn = await screen.findByRole('button', { name: /start voice input/i });
    await user.click(btn);
    await waitFor(() => expect(onTranscript).toHaveBeenLastCalledWith('find two react developers', { partial: false }));
    expect(onTranscript).toHaveBeenCalledWith('find two', { partial: true });
    expect(onStatus).toHaveBeenCalledWith({ state: 'listening' });
    expect(onStatus).toHaveBeenLastCalledWith({ state: 'done' });
  });

  test('denied permission is reported without crashing', async () => {
    const user = userEvent.setup();
    const onStatus = vi.fn();
    render(<VoiceButton engine={fakeEngine({ error: 'PERMISSION_DENIED' })} onTranscript={vi.fn()} onStatus={onStatus} />);
    await user.click(await screen.findByRole('button', { name: /start voice input/i }));
    await waitFor(() => expect(onStatus).toHaveBeenLastCalledWith({ state: 'error', message: expect.stringMatching(/permission was denied/i) }));
  });

  test('unsupported devices show a fallback message', async () => {
    const user = userEvent.setup();
    const onStatus = vi.fn();
    const engine = fakeEngine({ supported: false });
    render(<VoiceButton engine={engine} onTranscript={vi.fn()} onStatus={onStatus} />);
    const btn = await screen.findByRole('button', { name: /voice input unavailable/i });
    await user.click(btn);
    expect(onStatus).toHaveBeenCalledWith({ state: 'error', message: 'Not supported in this browser' });
    expect(engine.startListening).not.toHaveBeenCalled();
  });
});

describe('offline cache', () => {
  test('stores per-user entries and clears them on logout', async () => {
    await cachePut('u1', 'dashboard', { activeTeams: 2 });
    await cachePut('u2', 'dashboard', { activeTeams: 9 });
    expect((await cacheGet('u1', 'dashboard')).data).toEqual({ activeTeams: 2 });
    expect((await cacheGet('u1', 'dashboard')).savedAt).toBeTruthy();
    await cacheClearUser('u1');
    expect(await cacheGet('u1', 'dashboard')).toBeNull();
    expect((await cacheGet('u2', 'dashboard')).data.activeTeams).toBe(9);
  });

  test('only read-only screens are cacheable', () => {
    expect(isCacheable('teams:{"q":""}')).toBe(true);
    expect(isCacheable('github:me')).toBe(true);
    expect(isCacheable('ai:assist')).toBe(false);
  });
});

describe('routing and validation helpers', () => {
  test('nextStepFor enforces verification then onboarding', () => {
    expect(nextStepFor(null)).toBe('/login');
    expect(nextStepFor({ flags: { githubVerified: false } })).toBe('/verify-github');
    expect(nextStepFor({ flags: { githubVerified: true, onboardingCompleted: false } })).toBe('/onboarding');
    expect(nextStepFor({ flags: { githubVerified: true, onboardingCompleted: true } })).toBe('/app');
  });

  test('signup validation mirrors server rules', () => {
    const ok = { fullName: 'Ada L', email: 'ada@x.dev', password: 'abc12345', confirmPassword: 'abc12345', college: 'MIT', githubUrl: 'https://github.com/ada' };
    expect(validateSignup(ok)).toEqual({});
    const bad = validateSignup({ ...ok, password: 'abcdefgh', confirmPassword: 'x', githubUrl: 'https://github.com/ada/repo' });
    expect(Object.keys(bad).sort()).toEqual(['confirmPassword', 'githubUrl', 'password']);
  });

  test('team validation: size bounds respect current members and future deadline', () => {
    const base = { name: 'Team A', eventName: 'Hack', description: 'Long enough description', maxSize: 4, deadline: new Date(Date.now() + 86400000).toISOString(), externalLink: '' };
    expect(validateTeam(base)).toEqual({});
    expect(validateTeam({ ...base, maxSize: 3 }, { minSize: 4 }).maxSize).toBeTruthy();
    expect(validateTeam({ ...base, deadline: '2020-01-01T00:00' }).deadline).toBeTruthy();
    expect(validateTeam({ ...base, externalLink: 'javascript:alert(1)' }).externalLink).toBeTruthy();
  });

  test('API errors are normalized (network vs server)', () => {
    const network = normalizeError({ code: 'ERR_NETWORK' });
    expect(network.isNetwork).toBe(true);
    const server = normalizeError({ response: { status: 422, data: { error: { code: 'VALIDATION_ERROR', message: 'Bad', details: [{ field: 'email', message: 'Invalid' }] } } } });
    expect(server.code).toBe('VALIDATION_ERROR');
    expect(server.fieldErrors()).toEqual({ email: 'Invalid' });
  });
});
