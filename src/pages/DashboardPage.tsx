import { ArrowRight, Clock } from 'lucide-react';
import { Avatar } from '../components/ui/Avatar.tsx';
import { LeaveStatusText } from '../components/ui/StatusText.tsx';
import {
  formatDateRange,
  formatLeaveTypeLabel,
  formatRoleLabel,
} from '../shared/rules.ts';
import {
  WORK_HOURS,
  evaluateClockInPunctuality,
  formatDuration,
  formatTimeOfDay,
} from '../shared/attendance.ts';
import type { DashboardSummary } from '../shared/types.ts';

interface DashboardPageProps {
  summary: DashboardSummary | null;
  loading: boolean;
  error: string | null;
  onRequestLeave: () => void;
  onNavigate: (
    tab: 'dashboard' | 'directory' | 'leaves' | 'attendance' | 'profile',
    leavesSubTab?: 'mine' | 'approvals'
  ) => void;
}

export function DashboardPage({
  summary,
  loading,
  error,
  onRequestLeave,
  onNavigate,
}: DashboardPageProps) {
  if (loading) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="h-24 rounded-xl bg-slate-200/70" />
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="h-28 rounded-xl bg-slate-200/70" />
          <div className="h-28 rounded-xl bg-slate-200/70" />
          <div className="h-28 rounded-xl bg-slate-200/70" />
        </div>
        <div className="h-64 rounded-xl bg-slate-200/70" />
      </div>
    );
  }

  if (error || !summary) {
    return (
      <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-6 text-sm text-rose-800">
        {error ?? 'Unable to load dashboard summary.'}
      </div>
    );
  }

  const {
    profile,
    balances,
    upcomingLeaves,
    pendingApprovalsPreview,
    teamStats,
    activeShift,
    todayMinutes,
  } = summary;
  const primaryBalances = balances.filter((b) => b.leaveType !== 'OTHER');
  const isLeader = profile.role === 'ADMIN' || profile.role === 'MANAGER';
  const activeInEval = activeShift ? evaluateClockInPunctuality(activeShift.clockInAt) : null;

  return (
    <div className="space-y-8">
      {/* Welcome row */}
      <section className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-6 border-b border-slate-200">
        <div className="flex items-center gap-4 min-w-0">
          <Avatar
            firstName={profile.firstName}
            lastName={profile.lastName}
            src={profile.avatarUrl}
            size="xl"
            decorative
          />
          <div className="min-w-0">
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
              Welcome back, {profile.firstName}
            </h1>
            <p className="mt-1 text-sm text-slate-500">
              {profile.jobTitle}{' '}
              <span className="mx-1 text-slate-300" aria-hidden="true">·</span>{' '}
              {profile.departmentName}{' '}
              <span className="mx-1 text-slate-300" aria-hidden="true">·</span>{' '}
              {formatRoleLabel(profile.role)}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('profile')}
            className="h-10 px-4 rounded-lg border border-slate-200 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
          >
            Edit Profile
          </button>
        </div>
      </section>

      {/* Time Clock quick card */}
      <section className="rounded-xl bg-white border border-slate-200 px-5 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-start sm:items-center gap-3.5 min-w-0">
          <div className="h-10 w-10 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
            <Clock className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span className="text-sm font-semibold text-slate-900">Time Clock</span>
              <span className="text-slate-300" aria-hidden="true">·</span>
              <span
                className={`text-sm font-medium ${
                  activeShift
                    ? activeInEval?.isClosed
                      ? 'text-slate-600'
                      : activeInEval?.isLate
                      ? 'text-red-600'
                      : 'text-emerald-700'
                    : 'text-slate-600'
                }`}
              >
                {activeShift
                  ? `Clocked in since ${formatTimeOfDay(activeShift.clockInAt)}${
                      activeInEval ? ` (${activeInEval.label})` : ''
                    }`
                  : 'Clocked out'}
              </span>
            </div>
            <p className="mt-0.5 text-xs text-slate-500">
              <span>
                Hours:{' '}
                <span className="font-mono text-slate-700 tabular-nums">
                  {WORK_HOURS.label}
                </span>
              </span>
              <span className="mx-1.5 text-slate-300" aria-hidden="true">·</span>
              {activeShift ? (
                <>
                  <span>{activeShift.clockInLocationLabel}</span>
                  <span className="mx-1.5 text-slate-300" aria-hidden="true">·</span>
                </>
              ) : null}
              <span>
                Today:{' '}
                <span className="font-mono text-slate-700 tabular-nums">
                  {formatDuration(todayMinutes)}
                </span>
              </span>
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('attendance')}
          className="h-9 px-4 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-sm font-medium text-slate-700 inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto"
        >
          Open Time Clock
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </section>

      {/* Annual Leave Balances */}
      <section aria-labelledby="balances-heading">
        <div className="flex items-baseline justify-between mb-4">
          <h2 id="balances-heading" className="text-base font-semibold text-slate-900">
            2027 Leave Balances
          </h2>
          <button
            type="button"
            onClick={() => onNavigate('leaves', 'mine')}
            className="text-xs font-medium text-blue-700 hover:text-blue-800 inline-flex items-center gap-1 whitespace-nowrap"
          >
            View all requests
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {primaryBalances.map((bal) => {
            const pctUsed =
              bal.allocatedDays > 0
                ? Math.min(100, ((bal.usedDays + bal.pendingDays) / bal.allocatedDays) * 100)
                : 0;
            const barColor =
              bal.leaveType === 'VACATION'
                ? 'bg-blue-600'
                : bal.leaveType === 'SICK'
                ? 'bg-emerald-600'
                : 'bg-slate-500';
            return (
              <div
                key={bal.id}
                className="rounded-xl bg-white border border-slate-200 p-5"
              >
                <div className="flex items-baseline justify-between">
                  <span className="text-sm font-medium text-slate-600">
                    {formatLeaveTypeLabel(bal.leaveType)}
                  </span>
                  <span className="text-xs font-mono text-slate-400 tabular-nums">
                    of {bal.allocatedDays}d
                  </span>
                </div>
                <div className="mt-2 flex items-baseline gap-1.5">
                  <span className="text-3xl font-semibold tracking-tight text-slate-900 font-mono tabular-nums">
                    {bal.availableDays}
                  </span>
                  <span className="text-sm text-slate-500">days available</span>
                </div>
                <div className="mt-4 h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-transform duration-200 ${barColor}`}
                    style={{ width: `${pctUsed}%` }}
                  />
                </div>
                <p className="mt-2.5 text-xs text-slate-500 font-mono tabular-nums">
                  {bal.usedDays} used · {bal.pendingDays} pending
                </p>
              </div>
            );
          })}
        </div>
      </section>

      {/* Main split: Upcoming Time Off + Team Overview (Managers/Admins) or Personal Info */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section className="lg:col-span-7 rounded-xl bg-white border border-slate-200 overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-900">
              Upcoming Time Off
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('leaves', 'mine')}
              className="text-xs font-medium text-slate-600 hover:text-slate-900"
            >
              Manage
            </button>
          </div>
          {upcomingLeaves.length === 0 ? (
            <div className="px-5 py-10 text-center">
              <p className="text-sm text-slate-600">No upcoming time off scheduled yet.</p>
              <button
                type="button"
                onClick={onRequestLeave}
                className="mt-3 text-sm font-medium text-blue-700 hover:text-blue-800"
              >
                Request your first break
              </button>
            </div>
          ) : (
            <ul className="divide-y divide-slate-100">
              {upcomingLeaves.map((req) => (
                <li
                  key={req.id}
                  className="px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-slate-50/70 transition-colors"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-sm">
                      <span className="font-medium text-slate-900">
                        {formatLeaveTypeLabel(req.leaveType)}
                      </span>
                      <span className="text-slate-300" aria-hidden="true">·</span>
                      <span className="font-mono text-xs text-slate-600 tabular-nums">
                        {req.totalDays} {req.totalDays === 1 ? 'day' : 'days'}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-slate-500 font-mono tabular-nums">
                      {formatDateRange(req.startDate, req.endDate)}
                    </p>
                  </div>
                  <LeaveStatusText status={req.status} />
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="lg:col-span-5 rounded-xl bg-white border border-slate-200 overflow-hidden">
          {isLeader && teamStats ? (
            <>
              <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
                <h2 className="text-base font-semibold text-slate-900">
                  {profile.role === 'ADMIN' ? 'Organization Overview' : 'Team Approvals'}
                </h2>
                <button
                  type="button"
                  onClick={() => onNavigate('leaves', 'approvals')}
                  className="text-xs font-medium text-blue-700 hover:text-blue-800 whitespace-nowrap"
                >
                  Review queue
                </button>
              </div>
              <div className="grid grid-cols-3 divide-x divide-slate-100 border-b border-slate-200">
                <div className="px-4 py-3.5">
                  <p className="text-xs text-slate-500">
                    {profile.role === 'ADMIN' ? 'Headcount' : 'Reports'}
                  </p>
                  <p className="mt-1 text-xl font-semibold text-slate-900 font-mono tabular-nums">
                    {teamStats.totalHeadcount}
                  </p>
                </div>
                <div className="px-4 py-3.5">
                  <p className="text-xs text-slate-500">Pending</p>
                  <p className="mt-1 text-xl font-semibold text-amber-700 font-mono tabular-nums">
                    {teamStats.pendingRequests}
                  </p>
                </div>
                <div className="px-4 py-3.5">
                  <p className="text-xs text-slate-500">Away today</p>
                  <p className="mt-1 text-xl font-semibold text-slate-900 font-mono tabular-nums">
                    {teamStats.onLeaveToday}
                  </p>
                </div>
              </div>
              {pendingApprovalsPreview.length === 0 ? (
                <div className="px-5 py-8 text-center text-sm text-slate-500">
                  All caught up — no pending leave requests.
                </div>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {pendingApprovalsPreview.map((req) => {
                    const [first, ...rest] = req.employeeName.split(' ');
                    return (
                      <li
                        key={req.id}
                        className="px-5 py-3 flex items-center justify-between gap-3"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <Avatar
                            firstName={first}
                            lastName={rest.join(' ')}
                            src={req.employeeAvatarUrl}
                            size="sm"
                            decorative
                          />
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-slate-900 truncate">
                              {req.employeeName}
                            </p>
                            <p className="text-xs text-slate-500 font-mono tabular-nums truncate">
                              {formatLeaveTypeLabel(req.leaveType)} · {req.totalDays}d · {formatDateRange(req.startDate, req.endDate)}
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => onNavigate('leaves', 'approvals')}
                          className="text-xs font-medium text-blue-700 hover:text-blue-800 whitespace-nowrap shrink-0"
                        >
                          Review
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </>
          ) : (
            <>
              <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
                <h2 className="text-base font-semibold text-slate-900">Your Profile Snapshot</h2>
                <button
                  type="button"
                  onClick={() => onNavigate('profile')}
                  className="text-xs font-medium text-blue-700 hover:text-blue-800"
                >
                  Update
                </button>
              </div>
              <dl className="divide-y divide-slate-100 text-sm">
                <div className="px-5 py-3 flex justify-between gap-4">
                  <dt className="text-slate-500">Manager</dt>
                  <dd className="font-medium text-slate-900">{profile.managerName ?? '—'}</dd>
                </div>
                <div className="px-5 py-3 flex justify-between gap-4">
                  <dt className="text-slate-500">Location</dt>
                  <dd className="text-slate-900">{profile.location}</dd>
                </div>
                <div className="px-5 py-3 flex justify-between gap-4">
                  <dt className="text-slate-500">Phone</dt>
                  <dd className="font-mono text-xs text-slate-900 tabular-nums">
                    {profile.phone || 'Not added'}
                  </dd>
                </div>
                <div className="px-5 py-3 flex justify-between gap-4">
                  <dt className="text-slate-500">Emergency Contact</dt>
                  <dd className="text-slate-900 text-right">
                    {profile.emergencyContactName || 'Not added'}
                  </dd>
                </div>
              </dl>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
