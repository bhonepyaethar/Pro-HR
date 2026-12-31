import { useCallback, useEffect, useState } from 'react';
import {
  CalendarDays,
  Clock,
  LayoutDashboard,
  LogOut,
  Menu,
  UserCircle2,
  Users,
  X,
} from 'lucide-react';
import { api, ApiError, setAccessToken } from './lib/api.ts';
import { LoginPage } from './pages/LoginPage.tsx';
import { DashboardPage } from './pages/DashboardPage.tsx';
import { DirectoryPage } from './pages/DirectoryPage.tsx';
import { LeavesPage, type LeavesSubTab } from './pages/LeavesPage.tsx';
import { AttendancePage } from './pages/AttendancePage.tsx';
import { ProfilePage } from './pages/ProfilePage.tsx';
import { RequestLeaveModal } from './components/leaves/RequestLeaveModal.tsx';
import { RequestOvertimeModal } from './components/leaves/RequestOvertimeModal.tsx';
import { Avatar } from './components/ui/Avatar.tsx';
import { formatRoleLabel } from './shared/rules.ts';
import type {
  ApproverOption,
  AuthSessionResponse,
  DashboardSummary,
  Department,
  EmployeePublic,
  UserRole,
} from './shared/types.ts';

type NavTab = 'dashboard' | 'directory' | 'leaves' | 'attendance' | 'profile';

const NAV_ITEMS: Array<{ id: NavTab; label: string; icon: typeof LayoutDashboard }> = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'directory', label: 'Directory', icon: Users },
  { id: 'leaves', label: 'Time Off', icon: CalendarDays },
  { id: 'attendance', label: 'Attendance', icon: Clock },
  { id: 'profile', label: 'My Profile', icon: UserCircle2 },
];

export default function App() {
  const [session, setSession] = useState<{
    userId: string;
    employeeId: string;
    email: string;
    role: UserRole;
  } | null>(null);
  const [profile, setProfile] = useState<EmployeePublic | null>(null);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [approvers, setApprovers] = useState<ApproverOption[]>([]);
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [dashboardLoading, setDashboardLoading] = useState(false);
  const [dashboardError, setDashboardError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [leavesSubTab, setLeavesSubTab] = useState<LeavesSubTab>('mine');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [showRequestModal, setShowRequestModal] = useState(false);
  const [showOvertimeModal, setShowOvertimeModal] = useState(false);
  const [leaveRefreshSignal, setLeaveRefreshSignal] = useState(0);

  const refreshWorkspace = useCallback(async () => {
    setDashboardLoading(true);
    setDashboardError(null);
    try {
      const [dash, depts, approverRes] = await Promise.all([
        api.getDashboard(),
        api.getDepartments(),
        api.getApprovers(),
      ]);
      setSummary(dash);
      setProfile(dash.profile);
      setDepartments(depts.departments);
      setApprovers(approverRes.approvers);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setAccessToken(null);
        setSession(null);
        setProfile(null);
        setSummary(null);
        return;
      }
      setDashboardError(
        err instanceof ApiError ? err.message : 'Failed to load workspace data.'
      );
    } finally {
      setDashboardLoading(false);
    }
  }, []);

  useEffect(() => {
    if (session) {
      refreshWorkspace();
    }
  }, [session, refreshWorkspace]);

  function handleAuthenticated(auth: AuthSessionResponse) {
    setAccessToken(auth.token);
    setSession(auth.user);
    setProfile(auth.profile);
    setActiveTab('dashboard');
    setLeavesSubTab('mine');
  }

  function handleSignOut() {
    setAccessToken(null);
    setSession(null);
    setProfile(null);
    setSummary(null);
    setApprovers([]);
    setMobileMenuOpen(false);
  }

  function handleNavigate(tab: NavTab, nextLeavesSubTab?: LeavesSubTab) {
    setActiveTab(tab);
    if (nextLeavesSubTab) {
      setLeavesSubTab(nextLeavesSubTab);
    } else if (tab === 'leaves') {
      setLeavesSubTab('mine');
    }
    setMobileMenuOpen(false);
  }

  if (!session || !profile) {
    return <LoginPage onAuthenticated={handleAuthenticated} />;
  }

  const pageTitle =
    activeTab === 'dashboard'
      ? 'Dashboard'
      : activeTab === 'directory'
      ? 'Directory'
      : activeTab === 'leaves'
      ? 'Time Off'
      : activeTab === 'attendance'
      ? 'Attendance'
      : 'My Profile';

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-[248px] lg:flex-col lg:fixed lg:inset-y-0 bg-white border-r border-slate-200 z-30">
        <div className="h-16 px-6 flex items-center border-b border-slate-200">
          <span className="text-lg font-semibold tracking-tight text-slate-900 whitespace-nowrap">
            Pro HR
          </span>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1" aria-label="Main navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            const showCount =
              item.id === 'leaves' &&
              (session.role === 'ADMIN' || session.role === 'MANAGER') &&
              (summary?.pendingApprovalsCount ?? 0) > 0;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavigate(item.id)}
                className={`w-full h-10 px-3 rounded-lg flex items-center gap-3 text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-slate-100 text-slate-900'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="flex-1 text-left">{item.label}</span>
                {showCount && (
                  <span className="font-mono text-xs text-amber-700 tabular-nums">
                    {summary?.pendingApprovalsCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200 space-y-3">
          <div className="flex items-center gap-3 min-w-0">
            <Avatar
              firstName={profile.firstName}
              lastName={profile.lastName}
              src={profile.avatarUrl}
              size="md"
              decorative
            />
            <div className="min-w-0">
              <p className="text-sm font-medium text-slate-900 truncate">
                {profile.firstName} {profile.lastName}
              </p>
              <p className="text-xs text-slate-500 truncate">
                {formatRoleLabel(session.role)}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleSignOut}
            className="w-full h-9 px-3 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 flex items-center justify-center gap-2 transition-colors"
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            Sign out
          </button>
        </div>
      </aside>

      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden bg-slate-900/40"
          onClick={() => setMobileMenuOpen(false)}
        >
          <aside
            className="w-64 h-full bg-white flex flex-col border-r border-slate-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="h-16 px-5 flex items-center justify-between border-b border-slate-200">
              <span className="text-lg font-semibold tracking-tight text-slate-900">
                Pro HR
              </span>
              <button
                type="button"
                aria-label="Close navigation"
                onClick={() => setMobileMenuOpen(false)}
                className="h-9 w-9 rounded-lg flex items-center justify-center text-slate-600 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <nav className="flex-1 px-3 py-4 space-y-1" aria-label="Mobile navigation">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleNavigate(item.id)}
                    className={`w-full h-11 px-3 rounded-lg flex items-center gap-3 text-sm font-medium transition-colors ${
                      active
                        ? 'bg-slate-100 text-slate-900'
                        : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                    {item.label}
                  </button>
                );
              })}
            </nav>
            <div className="p-4 border-t border-slate-200">
              <button
                type="button"
                onClick={handleSignOut}
                className="w-full h-10 rounded-lg border border-slate-200 text-sm font-medium text-slate-700 flex items-center justify-center gap-2 hover:bg-slate-50"
              >
                <LogOut className="h-4 w-4" aria-hidden="true" />
                Sign out
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-[248px] flex flex-col min-w-0">
        <header className="sticky top-0 z-20 h-16 bg-white/95 backdrop-blur border-b border-slate-200 px-4 sm:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              aria-label="Open navigation"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden h-10 w-10 rounded-lg flex items-center justify-center text-slate-700 hover:bg-slate-100 shrink-0"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="text-sm text-slate-500 truncate">
              <span>Pro HR</span>
              <span className="mx-2 text-slate-300" aria-hidden="true">/</span>
              <span className="font-medium text-slate-900">{pageTitle}</span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowRequestModal(true)}
            className="h-9 px-3.5 rounded-lg bg-[#1D4ED8] hover:bg-blue-800 text-white text-xs font-medium transition-colors whitespace-nowrap shrink-0"
          >
            Request Time Off
          </button>
        </header>

        <main className="flex-1 px-4 sm:px-8 py-8 max-w-7xl w-full mx-auto">
          {activeTab === 'dashboard' && (
            <DashboardPage
              summary={summary}
              loading={dashboardLoading}
              error={dashboardError}
              onRequestLeave={() => setShowRequestModal(true)}
              onNavigate={handleNavigate}
            />
          )}

          {activeTab === 'directory' && (
            <DirectoryPage
              actorRole={session.role}
              departments={departments}
              onRefreshDashboard={refreshWorkspace}
            />
          )}

          {activeTab === 'leaves' && (
            <LeavesPage
              actorRole={session.role}
              initialSubTab={leavesSubTab}
              refreshSignal={leaveRefreshSignal}
              onRequestLeave={() => setShowRequestModal(true)}
              onRequestOvertime={() => setShowOvertimeModal(true)}
              onBalancesChanged={() => {
                refreshWorkspace();
                setLeaveRefreshSignal((n) => n + 1);
              }}
            />
          )}

          {activeTab === 'attendance' && (
            <AttendancePage
              actorRole={session.role}
              onChanged={refreshWorkspace}
              onRequestOvertime={() => setShowOvertimeModal(true)}
            />
          )}

          {activeTab === 'profile' && (
            <ProfilePage
              profile={profile}
              departments={departments}
              onProfileUpdated={(updated) => {
                setProfile(updated);
                refreshWorkspace();
              }}
              onDepartmentAdded={(dept) => {
                setDepartments((prev) =>
                  [...prev, dept].sort((a, b) => a.name.localeCompare(b.name))
                );
              }}
            />
          )}
        </main>
      </div>

      <RequestLeaveModal
        open={showRequestModal}
        onClose={() => setShowRequestModal(false)}
        balances={summary?.balances ?? []}
        approvers={approvers}
        onCreated={() => {
          refreshWorkspace();
          setLeaveRefreshSignal((n) => n + 1);
        }}
      />

      <RequestOvertimeModal
        open={showOvertimeModal}
        onClose={() => setShowOvertimeModal(false)}
        approvers={approvers}
        onCreated={() => {
          refreshWorkspace();
          setLeaveRefreshSignal((n) => n + 1);
        }}
      />
    </div>
  );
}
