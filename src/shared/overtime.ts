import { canDecideLeaveRequest, isValidIsoDate } from './rules.ts';
import type { OvertimeRequest, UserRole } from './types.ts';

const TIME_24H_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

export const MIN_OVERTIME_MINUTES = 15;
export const MAX_OVERTIME_MINUTES = 720; // 12 hours

export function isValidTime24h(value: string): boolean {
  return TIME_24H_RE.test(value);
}

export function parseTimeToMinutes(value: string): number | null {
  const match = TIME_24H_RE.exec(value);
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}

/**
 * Returns same-day overtime duration in minutes.
 * Returns 0 if either time is invalid or endTime <= startTime.
 */
export function calculateOvertimeMinutes(startTime: string, endTime: string): number {
  const start = parseTimeToMinutes(startTime);
  const end = parseTimeToMinutes(endTime);
  if (start === null || end === null || end <= start) return 0;
  return end - start;
}

export function formatTime24To12(value: string): string {
  const minutes = parseTimeToMinutes(value);
  if (minutes === null) return value;
  const h24 = Math.floor(minutes / 60);
  const m = minutes % 60;
  const period = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${period}`;
}

export function formatOvertimeDuration(minutes: number): string {
  if (!Number.isFinite(minutes) || minutes <= 0) return '0m';
  const total = Math.round(minutes);
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h 00m`;
  return `${h}h ${String(m).padStart(2, '0')}m`;
}

export function overtimeTimesOverlap(
  a: Pick<OvertimeRequest, 'workDate' | 'startTime' | 'endTime'>,
  b: Pick<OvertimeRequest, 'workDate' | 'startTime' | 'endTime'>
): boolean {
  if (a.workDate !== b.workDate) return false;
  const startA = parseTimeToMinutes(a.startTime);
  const endA = parseTimeToMinutes(a.endTime);
  const startB = parseTimeToMinutes(b.startTime);
  const endB = parseTimeToMinutes(b.endTime);
  if (startA === null || endA === null || startB === null || endB === null) return false;
  return startA < endB && startB < endA;
}

export interface OvertimeValidationResult {
  valid: boolean;
  error?: string;
  durationMinutes: number;
}

export function validateOvertimeRequest(input: {
  workDate: string;
  startTime: string;
  endTime: string;
  notes: string;
  existingRequests: Pick<OvertimeRequest, 'workDate' | 'startTime' | 'endTime' | 'status'>[];
}): OvertimeValidationResult {
  if (!isValidIsoDate(input.workDate)) {
    return { valid: false, error: 'Please select a valid overtime date.', durationMinutes: 0 };
  }

  if (!isValidTime24h(input.startTime) || !isValidTime24h(input.endTime)) {
    return {
      valid: false,
      error: 'Please enter valid start and end times (HH:MM).',
      durationMinutes: 0,
    };
  }

  const durationMinutes = calculateOvertimeMinutes(input.startTime, input.endTime);
  if (durationMinutes <= 0) {
    return {
      valid: false,
      error: 'End time must be after start time.',
      durationMinutes: 0,
    };
  }

  if (durationMinutes < MIN_OVERTIME_MINUTES) {
    return {
      valid: false,
      error: `Overtime request must be at least ${MIN_OVERTIME_MINUTES} minutes.`,
      durationMinutes,
    };
  }

  if (durationMinutes > MAX_OVERTIME_MINUTES) {
    return {
      valid: false,
      error: 'Overtime request cannot exceed 12 hours in a single day.',
      durationMinutes,
    };
  }

  const hasOverlap = input.existingRequests.some(
    (req) =>
      (req.status === 'PENDING' || req.status === 'APPROVED') &&
      overtimeTimesOverlap(req, input)
  );
  if (hasOverlap) {
    return {
      valid: false,
      error: 'This time range overlaps with an existing pending or approved overtime request.',
      durationMinutes,
    };
  }

  const cleanedNotes = input.notes.trim();
  if (!cleanedNotes) {
    return {
      valid: false,
      error: 'Please provide a brief reason for the overtime request.',
      durationMinutes,
    };
  }
  if (cleanedNotes.length > 500) {
    return {
      valid: false,
      error: 'Reason must be 500 characters or fewer.',
      durationMinutes,
    };
  }

  return { valid: true, durationMinutes };
}

export function canDecideOvertimeRequest(
  actor: {
    role: UserRole;
    employeeId: string;
  },
  targetEmployee: {
    id: string;
    managerId: string | null;
  },
  approverId?: string | null
): boolean {
  return canDecideLeaveRequest(actor, targetEmployee, approverId);
}
