import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  Bell,
  Bot,
  CheckCheck,
  CloudOff,
  Github,
  Home,
  LogOut,
  Mail,
  Moon,
  Search,
  Sun,
  UserCircle,
  UserPlus,
  Users,
  UsersRound,
} from 'lucide-react';
import { api } from '@/api/endpoints';
import { useAuth } from '@/context/AuthContext';
import { useNetwork } from '@/context/NetworkContext';
import { useTheme } from '@/context/ThemeContext';
import { Avatar } from '@/components/ui/misc';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { Logo } from './Logo';
import { useNativeBootstrap } from './useNativeBootstrap';

const PRIMARY = [
  { to: '/app/teams', label: 'Join a Team', icon: UsersRound },
  { to: '/app/teams/new', label: 'Create a Team', icon: UserPlus },
  { to: '/app/users', label: 'Search Users', icon: Search },
  { to: '/app/assistant', label: 'AI Assistant', icon: Bot },
];
const SUPPORTING = [
  { to: '/app/my-teams', label: 'My Teams', icon: Users },
  { to: '/app/invitations', label: 'Invitations & Requests', icon: Mail, badge: 'invites' },
  { to: '/app/completions', label: 'Project Completion', icon: CheckCheck, badge: 'confirmations' },
  { to: '/app/notifications', label: 'Notifications', icon: Bell, badge: 'notifications' },
  { to: '/app/github', label: 'GitHub Analytics', icon: Github },
  { to: '/app/profile', label: 'Profile & Settings', icon: UserCircle },
];
const BOTTOM = [
  { to: '/app', label: 'Home', icon: Home, end: true },
  { to: '/app/my-teams', label: 'My Teams', icon: Users },
  { to: '/app/invitations', label: 'Invites', icon: Mail, badge: 'invites' },
  { to: '/app/notifications', label: 'Alerts', icon: Bell, badge: 'notifications' },
  { to: '/app/profile', label: 'Profile', icon: UserCircle },
];

function useBadges() {
  const { online } = useNetwork();
  const location = useLocation();
  const [badges, setBadges] = useState({});
  useEffect(() => {
    if (!online) return undefined;
    let alive = true;
    const load = () =>
      api
        .dashboard()
        .then((d) => alive && setBadges({ notifications: d.unreadNotifications, invites: d.pendingInvitations, confirmations: d.pendingConfirmations }))
        .catch(() => {});
    load();
    const t = setInterval(load, 60_000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [online, location.pathname]);
  return badges;
}

function Count({ n, className }) {
  if (!n) return null;
  return (
    <span className={cn('min-w-5 rounded-full bg-primary px-1.5 text-center text-[11px] font-semibold leading-5 text-primary-foreground', className)}>
      {n > 99 ? '99+' : n}
      <span className="sr-only"> unread</span>
    </span>
  );
}

function SideLink({ item, badges }) {
  return (
    <NavLink
      to={item.to}
      end={item.end ?? item.to === '/app/teams'}
      className={({ isActive }) =>
        cn(
          'flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
          isActive ? 'bg-primary/10 text-primary' : 'text-muted-foreground hover:bg-muted hover:text-foreground',
        )
      }
    >
      <item.icon className="size-4" aria-hidden="true" />
      <span className="flex-1">{item.label}</span>
      <Count n={item.badge ? badges[item.badge] : 0} />
    </NavLink>
  );
}

export function AppShell() {
  const { user, logout, refreshUser } = useAuth();
  const { online } = useNetwork();
  const { resolved, setTheme } = useTheme();
  const navigate = useNavigate();
  const badges = useBadges();
  useNativeBootstrap();

  // Signed in from cache while offline → refresh once connectivity returns.
  useEffect(() => {
    if (online && user?.offline) refreshUser();
  }, [online, user?.offline, refreshUser]);

  const onLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[260px_1fr]">
      <a href="#main" className="sr-only z-50 rounded bg-primary px-3 py-2 text-primary-foreground focus:not-sr-only focus:fixed focus:left-3 focus:top-3">
        Skip to content
      </a>

      {/* Desktop sidebar */}
      <aside className="sticky top-0 hidden h-dvh flex-col border-r bg-card/50 lg:flex">
        <div className="flex h-16 items-center px-5">
          <Link to="/app" aria-label="TeamUp AI home"><Logo /></Link>
        </div>
        <nav className="flex-1 space-y-6 overflow-y-auto px-3 pb-4" aria-label="Main">
          <div className="space-y-1">
            <SideLink item={{ to: '/app', label: 'Home', icon: Home, end: true }} badges={badges} />
          </div>
          <div className="space-y-1">
            <p className="px-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Build your team</p>
            {PRIMARY.map((item) => <SideLink key={item.to} item={item} badges={badges} />)}
          </div>
          <div className="space-y-1">
            <p className="px-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Manage</p>
            {SUPPORTING.map((item) => <SideLink key={item.to} item={item} badges={badges} />)}
          </div>
        </nav>
        <div className="flex items-center gap-3 border-t p-4">
          <Avatar src={user?.profile?.profileImage} name={user?.profile?.fullName} size="sm" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">{user?.profile?.fullName}</p>
            <p className="truncate text-xs text-muted-foreground">@{user?.github?.username}</p>
          </div>
          <Button variant="ghost" size="icon" className="size-9" onClick={onLogout} aria-label="Sign out">
            <LogOut />
          </Button>
        </div>
      </aside>

      <div className="flex min-w-0 flex-col">
        {/* Top bar */}
        <header className="safe-top sticky top-0 z-30 border-b bg-background/85 backdrop-blur">
          <div className="flex h-14 items-center gap-2 px-4 sm:px-6">
            <Link to="/app" className="lg:hidden" aria-label="TeamUp AI home"><Logo compact /></Link>
            <div className="flex-1" />
            {!online && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-warning/15 px-2.5 py-1 text-xs font-medium text-warning-foreground" role="status">
                <CloudOff className="size-3.5" aria-hidden="true" /> Offline
              </span>
            )}
            <Button variant="ghost" size="icon" className="size-10" onClick={() => setTheme(resolved === 'dark' ? 'light' : 'dark')} aria-label={`Switch to ${resolved === 'dark' ? 'light' : 'dark'} mode`}>
              {resolved === 'dark' ? <Sun /> : <Moon />}
            </Button>
            <Link to="/app/notifications" className="relative inline-flex size-10 items-center justify-center rounded-md hover:bg-accent" aria-label="Notifications">
              <Bell className="size-5" />
              <Count n={badges.notifications} className="absolute -right-0.5 -top-0.5" />
            </Link>
            <Link to="/app/profile" className="lg:hidden" aria-label="Profile">
              <Avatar src={user?.profile?.profileImage} name={user?.profile?.fullName} size="sm" />
            </Link>
          </div>
        </header>

        <main id="main" className="pb-nav mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 lg:pb-10">
          <Outlet />
        </main>
      </div>

      {/* Mobile bottom navigation */}
      <nav className="safe-bottom fixed inset-x-0 bottom-0 z-40 border-t bg-background/95 backdrop-blur lg:hidden" aria-label="Primary">
        <div className="grid grid-cols-5">
          {BOTTOM.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                cn('relative flex min-h-16 flex-col items-center justify-center gap-1 text-[11px] font-medium', isActive ? 'text-primary' : 'text-muted-foreground')
              }
            >
              <item.icon className="size-5" aria-hidden="true" />
              {item.label}
              <Count n={item.badge ? badges[item.badge] : 0} className="absolute right-[calc(50%-1.4rem)] top-2" />
            </NavLink>
          ))}
        </div>
      </nav>
    </div>
  );
}
