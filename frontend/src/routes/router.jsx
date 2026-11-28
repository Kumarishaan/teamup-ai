import { Navigate, createBrowserRouter, useParams } from 'react-router-dom';
import { AppShell } from '@/components/layout/AppShell';
import { PublicOnly, RequireAuth, RequireReady } from '@/components/layout/guards';
import { LandingPage } from '@/pages/public/LandingPage';
import { LoginPage, SignupPage } from '@/pages/public/AuthPages';
import { VerifyGithubPage } from '@/pages/public/VerifyGithubPage';
import { DashboardPage } from '@/pages/app/DashboardPage';
import { CreateTeamPage, EditTeamPage, JoinTeamsPage, MyTeamsPage } from '@/pages/app/TeamPages';
import { TeamDetailsPage } from '@/pages/app/TeamDetailsPage';
import { SearchUsersPage, StudentProfilePage } from '@/pages/app/UserPages';
import { AssistantPage } from '@/pages/app/AssistantPage';
import { CompletionsPage, InvitationsPage, NotificationsPage } from '@/pages/app/InboxPages';
import { GitHubAnalyticsPage, OnboardingPage, ProfileSettingsPage } from '@/pages/app/ProfilePages';
import { JoinByCodePage } from '@/pages/app/JoinByCodePage';
import { NotFoundPage } from '@/pages/NotFoundPage';

/** Public QR links (https://…/join/CODE) → in-app join flow (login first if needed). */
function PublicJoinRedirect() {
  const { code } = useParams();
  return <Navigate to={`/app/join/${code}`} replace />;
}

/**
 * BrowserRouter works inside the Capacitor WebView because the app is served
 * from https://localhost and unknown paths fall back to index.html.
 */
export const router = createBrowserRouter([
  { path: '/', element: <LandingPage /> },
  { path: '/join/:code', element: <PublicJoinRedirect /> },
  {
    element: <PublicOnly />,
    children: [
      { path: '/login', element: <LoginPage /> },
      { path: '/signup', element: <SignupPage /> },
    ],
  },
  {
    element: <RequireAuth />,
    children: [
      { path: '/verify-github', element: <VerifyGithubPage /> },
      { path: '/onboarding', element: <OnboardingPage /> },
      {
        element: <RequireReady />,
        children: [
          {
            path: '/app',
            element: <AppShell />,
            children: [
              { index: true, element: <DashboardPage /> },
              { path: 'teams', element: <JoinTeamsPage /> },
              { path: 'teams/new', element: <CreateTeamPage /> },
              { path: 'teams/:id', element: <TeamDetailsPage /> },
              { path: 'teams/:id/edit', element: <EditTeamPage /> },
              { path: 'users', element: <SearchUsersPage /> },
              { path: 'users/:id', element: <StudentProfilePage /> },
              { path: 'assistant', element: <AssistantPage /> },
              { path: 'my-teams', element: <MyTeamsPage /> },
              { path: 'invitations', element: <InvitationsPage /> },
              { path: 'notifications', element: <NotificationsPage /> },
              { path: 'completions', element: <CompletionsPage /> },
              { path: 'github', element: <GitHubAnalyticsPage /> },
              { path: 'profile', element: <ProfileSettingsPage /> },
              { path: 'join', element: <JoinByCodePage /> },
              { path: 'join/:code', element: <JoinByCodePage /> },
              { path: '*', element: <NotFoundPage /> },
            ],
          },
        ],
      },
    ],
  },
  { path: '*', element: <NotFoundPage /> },
]);
