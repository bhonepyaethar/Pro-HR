import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Modal } from '../ui/Modal.tsx';
import { ApproverSelectField } from './ApproverSelectField.tsx';
import { api, ApiError } from '../../lib/api.ts';
import {
  MAX_OVERTIME_MINUTES,
  MIN_OVERTIME_MINUTES,
  calculateOvertimeMinutes,
  formatOvertimeDuration,
} from '../../shared/overtime.ts';
import type { ApproverOption, OvertimeRequest } from '../../shared/types.ts';

interface RequestOvertimeModalProps {
  open: boolean;
  onClose: () => void;
  approvers: ApproverOption[];
  onCreated: (request: OvertimeRequest) => void;
}

function getTodayIsoLocal(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function RequestOvertimeModal({
  open,
  onClose,
  approvers,
  onCreated,
}: RequestOvertimeModalProps) {
  const [workDate, setWorkDate] = useState(getTodayIsoLocal);
  const [startTime, setStartTime] = useState('17:30');
  const [endTime, setEndTime] = useState('19:30');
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

  const durationMinutes = useMemo(
    () => calculateOvertimeMinutes(startTime, endTime),
    [startTime, endTime]
  );

  const invalidDuration =
    durationMinutes < MIN_OVERTIME_MINUTES || durationMinutes > MAX_OVERTIME_MINUTES;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    if (durationMinutes <= 0) {
      setError('End time must be after start time.');
      return;
    }
    if (durationMinutes < MIN_OVERTIME_MINUTES) {
      setError(`Overtime request must be at least ${MIN_OVERTIME_MINUTES} minutes.`);
      return;
    }
    if (durationMinutes > MAX_OVERTIME_MINUTES) {
      setError('Overtime request cannot exceed 12 hours in a single day.');
      return;
    }
    if (!approverId) {
      setError('Please choose an approval person.');
      return;
    }
    if (!notes.trim()) {
      setError('Please provide a brief reason for the overtime request.');
      return;
    }

    setSubmitting(true);
    try {
      const result = await api.createOvertimeRequest({
        workDate,
        startTime,
        endTime,
        notes: notes.trim(),
        approverId,
      });
      setNotes('');
      onCreated(result.request);
      onClose();
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : 'Unable to submit overtime request.'
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Request overtime"
      subtitle="Submit extra hours beyond the standard 08:30 – 17:30 schedule for approval."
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
            htmlFor="overtime-date"
            className="block text-sm font-medium text-slate-700 mb-1.5"
          >
            Date
          </label>
          <input
            id="overtime-date"
            type="date"
            required
            value={workDate}
            onChange={(e) => {
              setWorkDate(e.target.value);
              setError(null);
            }}
            className="w-full h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div>
            <label
              htmlFor="overtime-start-time"
              className="block text-sm font-medium text-slate-700 mb-1.5"
            >
              Start time
            </label>
            <input
              id="overtime-start-time"
              type="time"
              required
              value={startTime}
              onChange={(e) => {
                setStartTime(e.target.value);
                setError(null);
              }}
              className="w-full h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
            />
          </div>

          <div>
            <label
              htmlFor="overtime-end-time"
              className="block text-sm font-medium text-slate-700 mb-1.5"
            >
              End time
            </label>
            <input
              id="overtime-end-time"
              type="time"
              required
              value={endTime}
              onChange={(e) => {
                setEndTime(e.target.value);
                setError(null);
              }}
              className="w-full h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
            />
          </div>
        </div>

        <div className="flex items-center justify-between py-2.5 px-3.5 rounded-lg bg-slate-50 border border-slate-200 text-sm">
          <span className="text-slate-600">Total overtime requested</span>
          <span
            className={`font-mono font-medium tabular-nums ${
              invalidDuration ? 'text-rose-700' : 'text-emerald-700'
            }`}
          >
            {durationMinutes > 0 ? formatOvertimeDuration(durationMinutes) : '—'}
          </span>
        </div>

        <ApproverSelectField
          id="overtime-approver-select"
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
            htmlFor="overtime-notes"
            className="block text-sm font-medium text-slate-700 mb-1.5"
          >
            Reason / work details
          </label>
          <textarea
            id="overtime-notes"
            required
            rows={3}
            maxLength={500}
            value={notes}
            onChange={(e) => {
              setNotes(e.target.value);
              setError(null);
            }}
            placeholder="Describe the task, project deadline, or support window"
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
            {submitting ? 'Submitting...' : 'Submit Overtime Request'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
