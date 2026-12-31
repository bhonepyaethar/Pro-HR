import { useEffect, useMemo, useState } from 'react';
import { Check, ChevronDown, Clock, X } from 'lucide-react';
import { api, ApiError } from '../lib/api.ts';
import { Avatar } from '../components/ui/Avatar.tsx';
import { LeaveStatusText } from '../components/ui/StatusText.tsx';
import { Modal } from '../components/ui/Modal.tsx';
import {
  formatApproverTypeLabel,
  formatDateRange,
  formatLeaveTypeLabel,
  formatShortDate,
} from '../shared/rules.ts';
import {
  formatOvertimeDuration,
  formatTime24To12,
} from '../shared/overtime.ts';
import type {
  LeaveBalance,
  LeaveRequest,
  LeaveStatus,
  OvertimeRequest,
  UserRole,
} from '../shared/types.ts';

export type LeavesSubTab = 'mine' | 'overtime' | 'approvals';

interface LeavesPageProps {
  actorRole: UserRole;
  initialSubTab?: LeavesSubTab;
  refreshSignal: number;
  onRequestLeave: () => void;
  onRequestOvertime: () => void;
  onBalancesChanged: () => void;
}

type ReviewTarget =
  | {
      kind: 'leave';
      request: LeaveRequest;
      decision: 'APPROVED' | 'REJECTED';
    }
  | {
      kind: 'overtime';
      request: OvertimeRequest;
      decision: 'APPROVED' | 'REJECTED';
    };

type UnifiedApprovalRow =
  | { kind: 'leave'; data: LeaveRequest }
  | { kind: 'overtime'; data: OvertimeRequest };

function ApproverMeta({
  name,
  type,
}: {
  name: string | null;
  type: LeaveRequest['approverType'];
}) {
  if (!name) return <span className="text-xs text-slate-400">—</span>;
  return (
    <div className="min-w-0">
      <p className="text-xs font-medium text-slate-800 truncate">{name}</p>
      <p className="text-[11px] text-slate-500 truncate">
        {formatApproverTypeLabel(type)}
      </p>
    </div>
  );
}

export function LeavesPage({
  actorRole,
  initialSubTab = 'mine',
  refreshSignal,
  onRequestLeave,
  onRequestOvertime,
  onBalancesChanged,
}: LeavesPageProps) {
  const isLeader = actorRole === 'ADMIN' || actorRole === 'MANAGER';
  const [subTab, setSubTab] = useState<LeavesSubTab>(
    initialSubTab === 'approvals' && !isLeader ? 'mine' : initialSubTab
  );
  const [statusFilter, setStatusFilter] = useState<'ALL' | LeaveStatus>('ALL');
  const [typeFilter, setTypeFilter] = useState<'ALL' | 'LEAVE' | 'OVERTIME'>('ALL');

  const [myRequests, setMyRequests] = useState<LeaveRequest[]>([]);
  const [myOvertime, setMyOvertime] = useState<OvertimeRequest[]>([]);
  const [balances, setBalances] = useState<LeaveBalance[]>([]);
  const [leaveApprovals, setLeaveApprovals] = useState<LeaveRequest[]>([]);
  const [overtimeApprovals, setOvertimeApprovals] = useState<OvertimeRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [reviewTarget, setReviewTarget] = useState<ReviewTarget | null>(null);
  const [reviewNote, setReviewNote] = useState('');

  useEffect(() => {
    setSubTab(initialSubTab === 'approvals' && !isLeader ? 'mine' : initialSubTab);
  }, [initialSubTab, isLeader]);

  async function loadData() {
    setLoading(true);
    setError(null);
    try {
      const [mine, otMine] = await Promise.all([
        api.getMyLeaves(),
        api.getMyOvertime(),
      ]);
      setMyRequests(mine.requests);
      setBalances(mine.balances);
      setMyOvertime(otMine.requests);

      if (isLeader) {
        const [leaveQueue, otQueue] = await Promise.all([
          api.getApprovalQueue(),
          api.getOvertimeApprovalQueue(),
        ]);
        setLeaveApprovals(leaveQueue.requests);
        setOvertimeApprovals(otQueue.requests);
      } else {
        setLeaveApprovals([]);
        setOvertimeApprovals([]);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load requests.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadData();
  }, [refreshSignal, isLeader]);

  async function handleCancelLeave(requestId: string) {
    setBusyId(requestId);
    setError(null);
    try {
      const res = await api.cancelLeaveRequest(requestId);
      setMyRequests((prev) => prev.map((r) => (r.id === requestId ? res.request : r)));
      setBalances(res.balances);
      onBalancesChanged();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to cancel request.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleCancelOvertime(requestId: string) {
    setBusyId(requestId);
    setError(null);
    try {
      const res = await api.cancelOvertimeRequest(requestId);
      setMyOvertime((prev) => prev.map((r) => (r.id === requestId ? res.request : r)));
      onBalancesChanged();
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : 'Unable to cancel overtime request.'
      );
    } finally {
      setBusyId(null);
    }
  }

  async function handleConfirmDecision() {
    if (!reviewTarget) return;
    setBusyId(reviewTarget.request.id);
    setError(null);
    try {
      if (reviewTarget.kind === 'leave') {
        const { request: updated } = await api.decideLeaveRequest(
          reviewTarget.request.id,
          { decision: reviewTarget.decision, reviewNote }
        );
        setLeaveApprovals((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
        setMyRequests((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
      } else {
        const { request: updated } = await api.decideOvertimeRequest(
          reviewTarget.request.id,
          { decision: reviewTarget.decision, reviewNote }
        );
        setOvertimeApprovals((prev) =>
          prev.map((r) => (r.id === updated.id ? updated : r))
        );
        setMyOvertime((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
      }
      setReviewTarget(null);
      setReviewNote('');
      onBalancesChanged();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to record decision.');
    } finally {
      setBusyId(null);
    }
  }

  const pendingLeaveCount = leaveApprovals.filter((r) => r.status === 'PENDING').length;
  const pendingOvertimeCount = overtimeApprovals.filter(
    (r) => r.status === 'PENDING'
  ).length;
  const totalPendingApprovals = pendingLeaveCount + pendingOvertimeCount;

  const filteredLeaves =
    statusFilter === 'ALL'
      ? myRequests
      : myRequests.filter((r) => r.status === statusFilter);

  const filteredOvertime =
    statusFilter === 'ALL'
      ? myOvertime
      : myOvertime.filter((r) => r.status === statusFilter);

  const approvalRows = useMemo<UnifiedApprovalRow[]>(() => {
    const leaveRows: UnifiedApprovalRow[] =
      typeFilter === 'OVERTIME'
        ? []
        : leaveApprovals.map((data) => ({ kind: 'leave', data }));
    const overtimeRows: UnifiedApprovalRow[] =
      typeFilter === 'LEAVE'
        ? []
        : overtimeApprovals.map((data) => ({ kind: 'overtime', data }));

    return [...leaveRows, ...overtimeRows]
      .filter((row) => statusFilter === 'ALL' || row.data.status === statusFilter)
      .sort((a, b) => {
        if (a.data.status === 'PENDING' && b.data.status !== 'PENDING') return -1;
        if (a.data.status !== 'PENDING' && b.data.status === 'PENDING') return 1;
        return b.data.createdAt.localeCompare(a.data.createdAt);
      });
  }, [leaveApprovals, overtimeApprovals, statusFilter, typeFilter]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Leave &amp; Overtime Requests
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Submit time-off and overtime requests directly to your Department Manager or HR Manager.
          </p>
        </div>

        <button
          type="button"
          onClick={onRequestOvertime}
          className="h-9 px-3.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-medium inline-flex items-center gap-1.5 transition-colors self-start sm:self-auto whitespace-nowrap shrink-0"
        >
          <Clock className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
          Request Overtime
        </button>
      </div>

      {/* Compact Balance Strip (shown on My Leave) */}
      {subTab === 'mine' && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          {balances.map((bal) => (
            <div
              key={bal.id}
              className="rounded-xl bg-white border border-slate-200 px-4 py-3.5"
            >
              <p className="text-xs font-medium text-slate-500">
                {formatLeaveTypeLabel(bal.leaveType)}
              </p>
              <div className="mt-1.5 flex items-baseline gap-1.5">
                <span className="text-2xl font-semibold text-slate-900 font-mono tabular-nums">
                  {bal.availableDays}
                </span>
                <span className="text-xs text-slate-500">left</span>
              </div>
              <p className="mt-1 text-[11px] font-mono text-slate-500 tabular-nums">
                {bal.usedDays} used · {bal.pendingDays} pending
              </p>
            </div>
          ))}
        </div>
      )}

      {/* Sub-navigation + Filters */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div
          role="tablist"
          aria-label="Request views"
          className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 border border-slate-200/80 self-start max-w-full overflow-x-auto"
        >
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'mine'}
            onClick={() => setSubTab('mine')}
            className={`px-3.5 py-1.5 text-sm font-medium rounded-md transition-colors whitespace-nowrap ${
              subTab === 'mine'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            My Leave
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'overtime'}
            onClick={() => setSubTab('overtime')}
            className={`px-3.5 py-1.5 text-sm font-medium rounded-md transition-colors whitespace-nowrap ${
              subTab === 'overtime'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Overtime
          </button>
          {isLeader && (
            <button
              type="button"
              role="tab"
              aria-selected={subTab === 'approvals'}
              onClick={() => setSubTab('approvals')}
              className={`px-3.5 py-1.5 text-sm font-medium rounded-md transition-colors whitespace-nowrap ${
                subTab === 'approvals'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Team Approvals{totalPendingApprovals > 0 ? ` (${totalPendingApprovals})` : ''}
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2.5 self-start sm:self-auto">
          {subTab === 'approvals' && (
            <div className="relative">
              <label htmlFor="approval-type-filter" className="sr-only">
                Filter by request type
              </label>
              <select
                id="approval-type-filter"
                value={typeFilter}
                onChange={(e) =>
                  setTypeFilter(e.target.value as 'ALL' | 'LEAVE' | 'OVERTIME')
                }
                className="appearance-none h-9 rounded-lg border border-slate-300 bg-white pl-3 pr-9 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 min-w-[140px]"
              >
                <option value="ALL">All Types</option>
                <option value="LEAVE">Time Off</option>
                <option value="OVERTIME">Overtime</option>
              </select>
              <ChevronDown
                className="h-4 w-4 text-slate-400 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2"
                aria-hidden="true"
              />
            </div>
          )}

          <div className="relative">
            <label htmlFor="leave-status-filter" className="sr-only">
              Filter by status
            </label>
            <select
              id="leave-status-filter"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'ALL' | LeaveStatus)}
              className="appearance-none h-9 rounded-lg border border-slate-300 bg-white pl-3 pr-9 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 min-w-[148px]"
            >
              <option value="ALL">All Statuses</option>
              <option value="PENDING">Pending</option>
              <option value="APPROVED">Approved</option>
              <option value="REJECTED">Rejected</option>
              <option value="CANCELLED">Cancelled</option>
            </select>
            <ChevronDown
              className="h-4 w-4 text-slate-400 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
          </div>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
        >
          {error}
        </div>
      )}

      {/* MY LEAVE TAB */}
      {subTab === 'mine' && (
        <div className="rounded-xl bg-white border border-slate-200 overflow-hidden">
          <div className="md:hidden divide-y divide-slate-100">
            {loading ? (
              Array.from({ length: 3 }).map((_, i) => (
                <div key={i} className="p-4">
                  <div className="h-16 rounded bg-slate-100 animate-pulse" />
                </div>
              ))
            ) : filteredLeaves.length === 0 ? (
              <div className="py-10 px-5 text-center text-sm text-slate-500">
                <p>No leave requests yet.</p>
                <button
                  type="button"
                  onClick={onRequestLeave}
                  className="mt-2 text-sm font-medium text-blue-700 hover:text-blue-800"
                >
                  Request time off
                </button>
              </div>
            ) : (
              filteredLeaves.map((req) => (
                <div key={req.id} className="p-4 space-y-2.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900">
                        {formatLeaveTypeLabel(req.leaveType)}
                      </p>
                      <p className="text-xs text-slate-500 font-mono tabular-nums">
                        {req.totalDays} {req.totalDays === 1 ? 'day' : 'days'} ·{' '}
                        {formatDateRange(req.startDate, req.endDate)}
                      </p>
                    </div>
                    <LeaveStatusText status={req.status} />
                  </div>
                  {req.approverName && (
                    <p className="text-xs text-slate-500">
                      Approver:{' '}
                      <span className="font-medium text-slate-700">{req.approverName}</span>{' '}
                      · {formatApproverTypeLabel(req.approverType)}
                    </p>
                  )}
                  {req.notes && (
                    <p className="text-xs text-slate-600 leading-relaxed">{req.notes}</p>
                  )}
                  {req.status === 'PENDING' && (
                    <button
                      type="button"
                      disabled={busyId === req.id}
                      onClick={() => handleCancelLeave(req.id)}
                      className="text-xs font-medium text-rose-700 hover:text-rose-900 disabled:opacity-50"
                    >
                      Cancel request
                    </button>
                  )}
                </div>
              ))
            )}
          </div>

          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-3 pl-4 pr-3">Type</th>
                  <th className="py-3 px-3">Dates</th>
                  <th className="py-3 px-2 text-right">Days</th>
                  <th className="py-3 px-3">Approver</th>
                  <th className="py-3 px-3">Notes</th>
                  <th className="py-3 px-3">Status</th>
                  <th className="py-3 pl-3 pr-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {loading ? (
                  Array.from({ length: 4 }).map((_, i) => (
                    <tr key={i}>
                      <td colSpan={7} className="py-4 px-4">
                        <div className="h-6 rounded bg-slate-100 animate-pulse" />
                      </td>
                    </tr>
                  ))
                ) : filteredLeaves.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-12 px-5 text-center text-slate-500">
                      No leave requests yet. Click Request Time Off to submit one.
                    </td>
                  </tr>
                ) : (
                  filteredLeaves.map((req) => (
                    <tr key={req.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3 pl-4 pr-3 font-medium text-slate-900 whitespace-nowrap">
                        {formatLeaveTypeLabel(req.leaveType)}
                      </td>
                      <td className="py-3 px-3 font-mono text-xs text-slate-700 tabular-nums whitespace-nowrap">
                        {formatDateRange(req.startDate, req.endDate)}
                      </td>
                      <td className="py-3 px-2 font-mono text-xs text-slate-900 text-right tabular-nums whitespace-nowrap">
                        {req.totalDays}
                      </td>
                      <td className="py-3 px-3 max-w-[180px]">
                        <ApproverMeta name={req.approverName} type={req.approverType} />
                      </td>
                      <td className="py-3 px-3 max-w-[190px]">
                        <p className="text-slate-600 truncate text-xs" title={req.notes}>
                          {req.notes || '—'}
                        </p>
                        {req.reviewNote && (
                          <p
                            className="text-[11px] text-slate-400 truncate"
                            title={req.reviewNote}
                          >
                            Note: {req.reviewNote}
                          </p>
                        )}
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <LeaveStatusText status={req.status} />
                      </td>
                      <td className="py-3 pl-3 pr-4 text-right whitespace-nowrap">
                        {req.status === 'PENDING' ? (
                          <button
                            type="button"
                            disabled={busyId === req.id}
                            onClick={() => handleCancelLeave(req.id)}
                            className="text-xs font-medium text-rose-700 hover:text-rose-900 disabled:opacity-50"
                          >
                            Cancel
                          </button>
                        ) : (
                          <span className="text-xs text-slate-400">
                            {req.reviewedByName ? `By ${req.reviewedByName}` : '—'}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* OVERTIME TAB */}
      {subTab === 'overtime' && (
        <div className="rounded-xl bg-white border border-slate-200 overflow-hidden">
          <div className="md:hidden divide-y divide-slate-100">
            {loading ? (
              Array.from({ length: 3 }).map((_, i) => (
                <div key={i} className="p-4">
                  <div className="h-16 rounded bg-slate-100 animate-pulse" />
                </div>
              ))
            ) : filteredOvertime.length === 0 ? (
              <div className="py-10 px-5 text-center text-sm text-slate-500">
                <p>No overtime requests match this filter.</p>
                <button
                  type="button"
                  onClick={onRequestOvertime}
                  className="mt-2 text-sm font-medium text-blue-700 hover:text-blue-800"
                >
                  Request overtime
                </button>
              </div>
            ) : (
              filteredOvertime.map((req) => (
                <div key={req.id} className="p-4 space-y-2.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900">
                        {formatShortDate(req.workDate)}
                      </p>
                      <p className="text-xs font-mono tabular-nums text-slate-500">
                        {formatTime24To12(req.startTime)} – {formatTime24To12(req.endTime)}{' '}
                        <span className="text-emerald-700 font-medium">
                          · {formatOvertimeDuration(req.durationMinutes)}
                        </span>
                      </p>
                    </div>
                    <LeaveStatusText status={req.status} />
                  </div>
                  {req.approverName && (
                    <p className="text-xs text-slate-500">
                      Approver:{' '}
                      <span className="font-medium text-slate-700">{req.approverName}</span>{' '}
                      · {formatApproverTypeLabel(req.approverType)}
                    </p>
                  )}
                  <p className="text-xs text-slate-600 leading-relaxed">{req.notes}</p>
                  {req.status === 'PENDING' && (
                    <button
                      type="button"
                      disabled={busyId === req.id}
                      onClick={() => handleCancelOvertime(req.id)}
                      className="text-xs font-medium text-rose-700 hover:text-rose-900 disabled:opacity-50"
                    >
                      Cancel request
                    </button>
                  )}
                </div>
              ))
            )}
          </div>

          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-3 pl-4 pr-3">Date</th>
                  <th className="py-3 px-3">Time Window</th>
                  <th className="py-3 px-3 text-right">Duration</th>
                  <th className="py-3 px-3">Approver</th>
                  <th className="py-3 px-3">Reason</th>
                  <th className="py-3 px-3">Status</th>
                  <th className="py-3 pl-3 pr-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {loading ? (
                  Array.from({ length: 3 }).map((_, i) => (
                    <tr key={i}>
                      <td colSpan={7} className="py-4 px-4">
                        <div className="h-6 rounded bg-slate-100 animate-pulse" />
                      </td>
                    </tr>
                  ))
                ) : filteredOvertime.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-12 px-5 text-center text-slate-500">
                      No overtime requests yet. Click Request Overtime to submit one.
                    </td>
                  </tr>
                ) : (
                  filteredOvertime.map((req) => (
                    <tr key={req.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3 pl-4 pr-3 font-medium text-slate-900 whitespace-nowrap">
                        {formatShortDate(req.workDate)}
                      </td>
                      <td className="py-3 px-3 font-mono text-xs text-slate-700 tabular-nums whitespace-nowrap">
                        {formatTime24To12(req.startTime)} – {formatTime24To12(req.endTime)}
                      </td>
                      <td className="py-3 px-3 font-mono text-xs font-medium text-emerald-700 text-right tabular-nums whitespace-nowrap">
                        {formatOvertimeDuration(req.durationMinutes)}
                      </td>
                      <td className="py-3 px-3 max-w-[180px]">
                        <ApproverMeta name={req.approverName} type={req.approverType} />
                      </td>
                      <td className="py-3 px-3 max-w-[210px]">
                        <p className="text-slate-600 truncate text-xs" title={req.notes}>
                          {req.notes}
                        </p>
                        {req.reviewNote && (
                          <p
                            className="text-[11px] text-slate-400 truncate"
                            title={req.reviewNote}
                          >
                            Note: {req.reviewNote}
                          </p>
                        )}
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <LeaveStatusText status={req.status} />
                      </td>
                      <td className="py-3 pl-3 pr-4 text-right whitespace-nowrap">
                        {req.status === 'PENDING' ? (
                          <button
                            type="button"
                            disabled={busyId === req.id}
                            onClick={() => handleCancelOvertime(req.id)}
                            className="text-xs font-medium text-rose-700 hover:text-rose-900 disabled:opacity-50"
                          >
                            Cancel
                          </button>
                        ) : (
                          <span className="text-xs text-slate-400">
                            {req.reviewedByName ? `By ${req.reviewedByName}` : '—'}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TEAM APPROVALS TAB (unified Leave + Overtime queue scoped to approver) */}
      {subTab === 'approvals' && isLeader && (
        <div className="rounded-xl bg-white border border-slate-200 overflow-hidden">
          <div className="md:hidden divide-y divide-slate-100">
            {loading ? (
              Array.from({ length: 3 }).map((_, i) => (
                <div key={i} className="p-4">
                  <div className="h-16 rounded bg-slate-100 animate-pulse" />
                </div>
              ))
            ) : approvalRows.length === 0 ? (
              <div className="py-10 px-5 text-center text-sm text-slate-500">
                No team requests match these filters.
              </div>
            ) : (
              approvalRows.map((row) => {
                const req = row.data;
                const [first, ...rest] = req.employeeName.split(' ');
                const isBusy = busyId === req.id;
                return (
                  <div key={`${row.kind}-${req.id}`} className="p-4 space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-2.5 min-w-0">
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
                          {row.kind === 'leave' ? (
                            <p className="text-xs text-slate-500 font-mono tabular-nums">
                              {formatLeaveTypeLabel(row.data.leaveType)} ·{' '}
                              {row.data.totalDays}d ·{' '}
                              {formatDateRange(row.data.startDate, row.data.endDate)}
                            </p>
                          ) : (
                            <p className="text-xs text-slate-500 font-mono tabular-nums">
                              Overtime · {formatShortDate(row.data.workDate)} ·{' '}
                              <span className="text-emerald-700 font-medium">
                                {formatOvertimeDuration(row.data.durationMinutes)}
                              </span>
                            </p>
                          )}
                        </div>
                      </div>
                      <LeaveStatusText status={req.status} />
                    </div>
                    {req.approverName && (
                      <p className="text-xs text-slate-500">
                        Approver:{' '}
                        <span className="font-medium text-slate-700">{req.approverName}</span>{' '}
                        · {formatApproverTypeLabel(req.approverType)}
                      </p>
                    )}
                    {req.notes && (
                      <p className="text-xs text-slate-600 leading-relaxed">{req.notes}</p>
                    )}
                    {req.status === 'PENDING' && (
                      <div className="flex items-center gap-2 pt-1">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => {
                            setReviewNote('');
                            setReviewTarget(
                              row.kind === 'leave'
                                ? { kind: 'leave', request: row.data, decision: 'APPROVED' }
                                : { kind: 'overtime', request: row.data, decision: 'APPROVED' }
                            );
                          }}
                          className="flex-1 h-9 rounded-lg bg-emerald-50 text-emerald-700 hover:bg-emerald-100 text-xs font-medium inline-flex items-center justify-center gap-1"
                        >
                          <Check className="h-3.5 w-3.5" aria-hidden="true" />
                          Approve
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => {
                            setReviewNote('');
                            setReviewTarget(
                              row.kind === 'leave'
                                ? { kind: 'leave', request: row.data, decision: 'REJECTED' }
                                : { kind: 'overtime', request: row.data, decision: 'REJECTED' }
                            );
                          }}
                          className="flex-1 h-9 rounded-lg bg-rose-50 text-rose-700 hover:bg-rose-100 text-xs font-medium inline-flex items-center justify-center gap-1"
                        >
                          <X className="h-3.5 w-3.5" aria-hidden="true" />
                          Reject
                        </button>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>

          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-3 pl-4 pr-3">Employee</th>
                  <th className="py-3 px-3">Type</th>
                  <th className="py-3 px-3">Schedule</th>
                  <th className="py-3 px-2 text-right">Amount</th>
                  <th className="py-3 px-3">Approver</th>
                  <th className="py-3 px-3">Notes</th>
                  <th className="py-3 px-3">Status</th>
                  <th className="py-3 pl-3 pr-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {loading ? (
                  Array.from({ length: 4 }).map((_, i) => (
                    <tr key={i}>
                      <td colSpan={8} className="py-4 px-4">
                        <div className="h-6 rounded bg-slate-100 animate-pulse" />
                      </td>
                    </tr>
                  ))
                ) : approvalRows.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-12 px-5 text-center text-slate-500">
                      No team requests match these filters.
                    </td>
                  </tr>
                ) : (
                  approvalRows.map((row) => {
                    const req = row.data;
                    const [first, ...rest] = req.employeeName.split(' ');
                    const isBusy = busyId === req.id;
                    return (
                      <tr
                        key={`${row.kind}-${req.id}`}
                        className="hover:bg-slate-50/70 transition-colors"
                      >
                        <td className="py-3 pl-4 pr-3">
                          <div className="flex items-center gap-2.5 min-w-[144px]">
                            <Avatar
                              firstName={first}
                              lastName={rest.join(' ')}
                              src={req.employeeAvatarUrl}
                              size="sm"
                              decorative
                            />
                            <div className="min-w-0">
                              <p className="font-medium text-slate-900 truncate">
                                {req.employeeName}
                              </p>
                              <p className="text-xs text-slate-500 truncate">
                                {req.employeeDepartment}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-3 font-medium text-slate-900 whitespace-nowrap">
                          {row.kind === 'leave'
                            ? formatLeaveTypeLabel(row.data.leaveType)
                            : 'Overtime'}
                        </td>
                        <td className="py-3 px-3 font-mono text-xs text-slate-700 tabular-nums whitespace-nowrap">
                          {row.kind === 'leave' ? (
                            formatDateRange(row.data.startDate, row.data.endDate)
                          ) : (
                            <div>
                              <p>{formatShortDate(row.data.workDate)}</p>
                              <p className="text-[11px] text-slate-500">
                                {formatTime24To12(row.data.startTime)} –{' '}
                                {formatTime24To12(row.data.endTime)}
                              </p>
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-2 font-mono text-xs text-right tabular-nums whitespace-nowrap">
                          {row.kind === 'leave' ? (
                            <span className="text-slate-900">{row.data.totalDays}d</span>
                          ) : (
                            <span className="text-emerald-700 font-medium">
                              {formatOvertimeDuration(row.data.durationMinutes)}
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-3 max-w-[170px]">
                          <ApproverMeta name={req.approverName} type={req.approverType} />
                        </td>
                        <td className="py-3 px-3 max-w-[170px]">
                          <p className="text-slate-600 truncate text-xs" title={req.notes}>
                            {req.notes || '—'}
                          </p>
                          {req.reviewNote && (
                            <p
                              className="text-[11px] text-slate-400 truncate"
                              title={req.reviewNote}
                            >
                              Note: {req.reviewNote}
                            </p>
                          )}
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          <LeaveStatusText status={req.status} />
                        </td>
                        <td className="py-3 pl-3 pr-4 text-right whitespace-nowrap">
                          {req.status === 'PENDING' ? (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => {
                                  setReviewNote('');
                                  setReviewTarget(
                                    row.kind === 'leave'
                                      ? {
                                          kind: 'leave',
                                          request: row.data,
                                          decision: 'APPROVED',
                                        }
                                      : {
                                          kind: 'overtime',
                                          request: row.data,
                                          decision: 'APPROVED',
                                        }
                                  );
                                }}
                                aria-label={`Approve ${row.kind} request for ${req.employeeName}`}
                                className="h-8 px-2.5 rounded-md bg-emerald-50 text-emerald-700 hover:bg-emerald-100 text-xs font-medium inline-flex items-center gap-1 transition-colors whitespace-nowrap"
                              >
                                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                                Approve
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => {
                                  setReviewNote('');
                                  setReviewTarget(
                                    row.kind === 'leave'
                                      ? {
                                          kind: 'leave',
                                          request: row.data,
                                          decision: 'REJECTED',
                                        }
                                      : {
                                          kind: 'overtime',
                                          request: row.data,
                                          decision: 'REJECTED',
                                        }
                                  );
                                }}
                                aria-label={`Reject ${row.kind} request for ${req.employeeName}`}
                                className="h-8 px-2.5 rounded-md bg-rose-50 text-rose-700 hover:bg-rose-100 text-xs font-medium inline-flex items-center gap-1 transition-colors whitespace-nowrap"
                              >
                                <X className="h-3.5 w-3.5" aria-hidden="true" />
                                Reject
                              </button>
                            </div>
                          ) : (
                            <span className="text-xs text-slate-400">
                              {req.reviewedByName ? `By ${req.reviewedByName}` : '—'}
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Review Decision Modal (Leave or Overtime) */}
      <Modal
        open={Boolean(reviewTarget)}
        onClose={() => setReviewTarget(null)}
        title={
          reviewTarget?.kind === 'overtime'
            ? reviewTarget.decision === 'APPROVED'
              ? 'Approve overtime request'
              : 'Reject overtime request'
            : reviewTarget?.decision === 'APPROVED'
            ? 'Approve time-off request'
            : 'Reject time-off request'
        }
        subtitle={
          reviewTarget
            ? reviewTarget.kind === 'leave'
              ? `${reviewTarget.request.employeeName} · ${formatLeaveTypeLabel(
                  reviewTarget.request.leaveType
                )} · ${reviewTarget.request.totalDays} days`
              : `${reviewTarget.request.employeeName} · ${formatShortDate(
                  reviewTarget.request.workDate
                )} · ${formatOvertimeDuration(reviewTarget.request.durationMinutes)}`
            : undefined
        }
      >
        <div className="space-y-4">
          {reviewTarget?.request.notes && (
            <div className="rounded-lg bg-slate-50 border border-slate-200 px-3.5 py-2.5 text-sm text-slate-700">
              {reviewTarget.request.notes}
            </div>
          )}
          {reviewTarget?.request.approverName && (
            <p className="text-xs text-slate-500">
              Assigned approver:{' '}
              <span className="font-medium text-slate-700">
                {reviewTarget.request.approverName}
              </span>{' '}
              ({formatApproverTypeLabel(reviewTarget.request.approverType)})
            </p>
          )}
          <div>
            <label
              htmlFor="review-note-input"
              className="block text-sm font-medium text-slate-700 mb-1.5"
            >
              Reviewer note (optional)
            </label>
            <textarea
              id="review-note-input"
              rows={3}
              value={reviewNote}
              onChange={(e) => setReviewNote(e.target.value)}
              placeholder={
                reviewTarget?.decision === 'APPROVED'
                  ? 'Add confirmation or handoff notes'
                  : 'Briefly explain the reason'
              }
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 resize-none"
            />
          </div>
          <div className="flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={() => setReviewTarget(null)}
              className="h-10 px-4 rounded-lg border border-slate-200 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={busyId !== null}
              onClick={handleConfirmDecision}
              className={`h-10 px-5 rounded-lg text-white text-sm font-medium transition-colors disabled:opacity-60 ${
                reviewTarget?.decision === 'APPROVED'
                  ? 'bg-emerald-700 hover:bg-emerald-800'
                  : 'bg-rose-700 hover:bg-rose-800'
              }`}
            >
              {reviewTarget?.decision === 'APPROVED'
                ? 'Confirm Approval'
                : 'Confirm Rejection'}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
