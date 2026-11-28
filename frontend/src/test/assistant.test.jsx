import { describe, expect, test, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { AssistantResult } from '@/components/ai/AssistantResult';
import { CandidateCard } from '@/components/ai/CandidateCard';

const candidate = (id, name, extra = {}) => ({
  candidateId: id,
  candidateName: name,
  profileImage: null,
  isSynthetic: false,
  recommendedRole: 'Frontend Developer',
  requestedTechnologies: ['react'],
  githubEvidenceStatus: 'AVAILABLE',
  relevantRepoCount: 3,
  perTechnology: { react: 3 },
  technologyCoverage: 1,
  supportingRepositories: [{ name: 'budget-app', url: 'https://github.com/x/budget-app', technologies: ['react'] }],
  platformProjectCount: 1,
  githubScore: 30,
  platformScore: 20,
  finalScore: 26,
  weights: { github: 0.6, platform: 0.4 },
  explanation: '3 eligible GitHub repositories use React.',
  hasPendingInvitation: false,
  ...extra,
});

const result = {
  mode: 'AGENT',
  message: 'Here are two strong React developers.',
  team: { teamId: 't1', name: 'FinFlow', isLeader: true },
  recommendations: [{ role: 'Frontend Developer', technologyLabels: ['React'], picks: [candidate('a', 'Priya Raman'), candidate('b', 'Sneha Iyer')], alternates: [] }],
  drafts: [
    { candidateId: 'a', role: 'Frontend Developer', message: 'Hi Priya, join FinFlow!', generatedBy: 'AI' },
    { candidateId: 'b', role: 'Frontend Developer', message: 'Hi Sneha, join FinFlow!', generatedBy: 'TEMPLATE' },
  ],
  roleSplit: [{ role: 'Frontend Developer', candidateId: 'a', candidateName: 'Priya Raman' }],
  nextSteps: ['Approve invites'],
  warnings: [],
  toolTrace: [{ tool: 'recommendTeam', ok: true, durationMs: 12 }],
};

const renderResult = (props = {}) =>
  render(
    <MemoryRouter>
      <AssistantResult result={result} leaderTeams={[{ id: 't1', name: 'FinFlow' }]} onApprove={vi.fn()} {...props} />
    </MemoryRouter>,
  );

describe('AssistantResult — human approval workflow', () => {
  test('nothing is sent until the user explicitly approves; edited drafts and removals are respected', async () => {
    const user = userEvent.setup();
    const onApprove = vi.fn().mockResolvedValue({
      sent: 1,
      results: [{ candidateId: 'a', status: 'SENT', invitationId: 'i1' }],
    });
    renderResult({ onApprove });

    expect(screen.getByText('Here are two strong React developers.')).toBeInTheDocument();
    expect(onApprove).not.toHaveBeenCalled();

    // Remove Sneha, edit Priya's draft.
    await user.click(screen.getByRole('button', { name: /remove sneha iyer/i }));
    expect(screen.queryByText('Sneha Iyer')).toBeNull();
    const draft = screen.getByLabelText(/invitation draft/i);
    await user.clear(draft);
    await user.type(draft, 'Edited message for Priya');

    await user.click(screen.getByRole('button', { name: /review & approve 1 invitation/i }));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText('Edited message for Priya')).toBeInTheDocument();
    expect(onApprove).not.toHaveBeenCalled();

    await user.click(within(dialog).getByRole('button', { name: /approve & send/i }));
    expect(onApprove).toHaveBeenCalledWith({
      teamId: 't1',
      invitations: [{ candidateId: 'a', role: 'Frontend Developer', message: 'Edited message for Priya' }],
    });
    expect(await screen.findByText('✓ Invitation sent')).toBeInTheDocument();
    expect(screen.getByText(/1 of 1 invitations sent/i)).toBeInTheDocument();
  });

  test('shows actual backend failures per candidate', async () => {
    const user = userEvent.setup();
    const onApprove = vi.fn().mockResolvedValue({
      results: [
        { candidateId: 'a', status: 'SENT' },
        { candidateId: 'b', status: 'FAILED', error: 'There is already a pending invitation' },
      ],
    });
    renderResult({ onApprove });
    await user.click(screen.getByRole('button', { name: /review & approve 2 invitations/i }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: /approve & send/i }));
    expect(await screen.findByText(/not sent: there is already a pending invitation/i)).toBeInTheDocument();
    expect(screen.getByText(/1 of 2 invitations sent/i)).toBeInTheDocument();
  });

  test('rejecting recommendations sends nothing', async () => {
    const user = userEvent.setup();
    const onApprove = vi.fn();
    renderResult({ onApprove });
    await user.click(screen.getByRole('button', { name: /reject recommendations/i }));
    expect(screen.getByText(/nothing was sent/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /review & approve/i })).toBeNull();
    expect(onApprove).not.toHaveBeenCalled();
  });

  test('requires a led team before approval', () => {
    renderResult({ leaderTeams: [], result: { ...result, team: null } });
    expect(screen.getByText(/you need to lead a team/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /review & approve/i })).toBeDisabled();
  });
});

describe('CandidateCard', () => {
  test('shows explainable score breakdown and supporting repositories', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <CandidateCard candidate={candidate('a', 'Priya Raman')} />
      </MemoryRouter>,
    );
    expect(screen.getByRole('img', { name: /final score 26/i })).toBeInTheDocument();
    expect(screen.getByText(/3 eligible github repositories use react/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /score breakdown/i }));
    expect(screen.getByText('GitHub (60%)')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /budget-app/i })).toHaveAttribute('href', 'https://github.com/x/budget-app');
    expect(screen.getByRole('link', { name: /view full profile/i })).toHaveAttribute('href', '/app/users/a');
  });

  test('labels synthetic demo candidates and incomplete evidence', () => {
    render(
      <MemoryRouter>
        <CandidateCard candidate={candidate('a', 'Demo Person', { isSynthetic: true, githubEvidenceStatus: 'PARTIAL' })} />
      </MemoryRouter>,
    );
    expect(screen.getByText(/demo data/i)).toBeInTheDocument();
    expect(screen.getByText(/github evidence partial/i)).toBeInTheDocument();
  });
});
