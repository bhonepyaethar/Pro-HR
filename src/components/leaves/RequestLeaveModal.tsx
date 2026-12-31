import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Modal } from '../ui/Modal.tsx';
import { ApproverSelectField } from './ApproverSelectField.tsx';
import { api, ApiError } from '../../lib/api.ts';
import {
  calculateBusinessDays,
  formatLeaveTypeLabel,
} from '../../shared/rules.ts';
import type {
  ApproverOption,
  LeaveBalance,
  LeaveRequest,
  LeaveType,
} from '../../shared/types.ts';

interface RequestLeaveModalProps {
  open: boolean;
  onClose: () => void;
  balances: LeaveBalance[];
  approvers: ApproverOption[];
  onCreated: (request: LeaveRequest, balances: LeaveBalance[]) => void;
}

const LEAVE_TYPES: LeaveType[] = ['VACATION', 'SICK', 'UNPAID', 'OTHER'];

export function RequestLeaveModal({
  open,
  onClose,
  balances,
  approvers,
  onCreated,
}: RequestLeaveModalProps) {
  const [leaveType, setLeaveType] = useState<LeaveType>('VACATION');
  const [startDate, setStartDate] = useState('2027-02-04');
  const [endDate, setEndDate] = useState('2027-02-05');
  const [approverId, setApproverId] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    if (!approvers.some((a) => a.id === approverId)) {
      const preferred = approvers.find((a) => a.isDirectManager) ?? approvers[0];
      setApproverId(preferred?.id ?? '');
    }
  }, [open, approvers, approverId]);

  const requestedDays = useMemo(
    () => calculateBusinessDays(startDate, endDate),
    [startDate, endDate]
  );

  const activeBalance = balances.find((b) => b.leaveType === leaveType);
  const exceedsBalance =
    leaveType !== 'UNPAID' &&
    activeBalance !== undefined &&
    requestedDays > activeBalance.availableDays;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    if (endDate < startDate) {
      setError('End date cannot be earlier than start date.');
      return;
    }
    if (requestedDays <= 0) {
      setError('Selected range contains no working days (Mon–Fri).');
      return;
    }
    if (!approverId) {
      setError('Please choose an approval person.');
      return;
    }

    setSubmitting(true);
    try {
      const result = await api.createLeaveRequest({
        leaveType,
        startDate,
        endDate,
        notes,
        approverId,
      });
      setNotes('');
      onCreated(result.request, result.balances);
      onClose();
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : 'Unable to submit leave request.'
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Request time off"
      subtitle="Weekends are excluded automatically when calculating business days."
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div
            role="alert"
            className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-800"
          >
            {error}
          </div>
        )}

        <div>
          <label
            htmlFor="leave-type-select"
            className="block text-sm font-medium text-slate-700 mb-1.5"
          >
            Leave type
          </label>
          <select
            id="leave-type-select"
            value={leaveType}
            onChange={(e) => {
              setLeaveType(e.target.value as LeaveType);
              setError(null);
            }}
            className="w-full h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
          >
            {LEAVE_TYPES.map((type) => {
              const bal = balances.find((b) => b.leaveType === type);
              const suffix =
                bal && type !== 'UNPAID'
                  ? ` (${bal.availableDays} days remaining)`
                  : '';
              return (
                <option key={type} value={type}>
                  {formatLeaveTypeLabel(type)}
                  {suffix}
                </option>
              );
            })}
          </select>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div>
            <label
              htmlFor="leave-start-date"
              className="block text-sm font-medium text-slate-700 mb-1.5"
            >
              Start date
            </label>
            <input
              id="leave-start-date"
              type="date"
              required
              value={startDate}
              onChange={(e) => {
                setStartDate(e.target.value);
                if (e.target.value > endDate) {
                  setEndDate(e.target.value);
                }
                setError(null);
              }}
              className="w-full h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
            />
          </div>

          <div>
            <label
              htmlFor="leave-end-date"
              className="block text-sm font-medium text-slate-700 mb-1.5"
            >
              End date
            </label>
            <input
              id="leave-end-date"
              type="date"
              required
              value={endDate}
              onChange={(e) => {
                setEndDate(e.target.value);
                setError(null);
              }}
              className="w-full h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
            />
          </div>
        </div>

        <div className="flex items-center justify-between py-2.5 px-3.5 rounded-lg bg-slate-50 border border-slate-200 text-sm">
          <span className="text-slate-600">Business days requested</span>
          <span
            className={`font-mono font-medium tabular-nums ${
              exceedsBalance ? 'text-rose-700' : 'text-slate-900'
            }`}
          >
            {requestedDays} {requestedDays === 1 ? 'day' : 'days'}
          </span>
        </div>

        {activeBalance && leaveType !== 'UNPAID' && (
          <p className={`text-xs ${exceedsBalance ? 'text-rose-700' : 'text-slate-500'}`}>
            {exceedsBalance
              ? `Exceeds your ${activeBalance.availableDays} available days for ${activeBalance.year}.`
              : `Balance after request: ${Math.max(
                  0,
                  activeBalance.availableDays - requestedDays
                )} days available`}
          </p>
        )}

        <ApproverSelectField
          id="leave-approver-select"
          value={approverId}
          onChange={(nextId) => {
            setApproverId(nextId);
            setError(null);
          }}
          approvers={approvers}
          disabled={submitting}
        />

        <div>
          <label
            htmlFor="leave-notes"
            className="block text-sm font-medium text-slate-700 mb-1.5"
          >
            Notes for your approver
          </label>
          <textarea
            id="leave-notes"
            rows={3}
            maxLength={500}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Share handoff details or context (optional)"
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600 resize-none"
          />
        </div>

        <div className="flex items-center justify-end gap-2.5 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="h-10 px-4 rounded-lg border border-slate-200 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="h-10 px-5 rounded-lg bg-[#1D4ED8] hover:bg-blue-800 text-white text-sm font-medium transition-colors disabled:opacity-60"
          >
            {submitting ? 'Submitting...' : 'Submit Request'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
