import type { ApproverType, LeaveBalance, LeaveRequest, LeaveType, UserRole } from './types.ts';

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function isValidIsoDate(value: string): boolean {
  if (!ISO_DATE_RE.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

export function isValidEmail(value: string): boolean {
  return EMAIL_RE.test(value.trim());
}

/**
 * Counts weekday business days (Mon–Fri) between two YYYY-MM-DD dates, inclusive.
 * Returns 0 if either date is invalid or endDate < startDate.
 */
export function calculateBusinessDays(startDate: string, endDate: string): number {
  if (!isValidIsoDate(startDate) || !isValidIsoDate(endDate)) return 0;
  if (endDate < startDate) return 0;

  const [sy, sm, sd] = startDate.split('-').map(Number);
  const [ey, em, ed] = endDate.split('-').map(Number);
  const current = new Date(Date.UTC(sy, sm - 1, sd));
  const end = new Date(Date.UTC(ey, em - 1, ed));

  let days = 0;
  while (current <= end) {
    const dayOfWeek = current.getUTCDay();
    if (dayOfWeek !== 0 && dayOfWeek !== 6) {
      days += 1;
    }
    current.setUTCDate(current.getUTCDate() + 1);
  }
  return days;
}

export function calculateAvailableDays(
  allocatedDays: number,
  usedDays: number,
  pendingDays: number
): number {
  const raw = allocatedDays - usedDays - pendingDays;
  return Math.max(0, Math.round(raw * 100) / 100);
}

export function datesOverlap(
  startA: string,
  endA: string,
  startB: string,
  endB: string
): boolean {
  return startA <= endB && startB <= endA;
}

export function hasOverlappingLeave(
  existing: Pick<LeaveRequest, 'startDate' | 'endDate' | 'status'>[],
  startDate: string,
  endDate: string
): boolean {
  return existing.some(
    (req) =>
      (req.status === 'PENDING' || req.status === 'APPROVED') &&
      datesOverlap(req.startDate, req.endDate, startDate, endDate)
  );
}

export interface LeaveValidationResult {
  valid: boolean;
  error?: string;
  totalDays: number;
}

export function validateLeaveRequest(input: {
  leaveType: LeaveType;
  startDate: string;
  endDate: string;
  balances: LeaveBalance[];
  existingRequests: Pick<LeaveRequest, 'startDate' | 'endDate' | 'status'>[];
}): LeaveValidationResult {
  if (!isValidIsoDate(input.startDate) || !isValidIsoDate(input.endDate)) {
    return { valid: false, error: 'Please select valid start and end dates.', totalDays: 0 };
  }

  if (input.endDate < input.startDate) {
    return { valid: false, error: 'End date cannot be earlier than start date.', totalDays: 0 };
  }

  const totalDays = calculateBusinessDays(input.startDate, input.endDate);
  if (totalDays <= 0) {
    return {
      valid: false,
      error: 'Selected range contains no working days (Mon–Fri).',
      totalDays: 0,
    };
  }

  if (hasOverlappingLeave(input.existingRequests, input.startDate, input.endDate)) {
    return {
      valid: false,
      error: 'These dates overlap with an existing pending or approved request.',
      totalDays,
    };
  }

  const requestYear = Number(input.startDate.slice(0, 4));
  const balance = input.balances.find(
    (b) => b.leaveType === input.leaveType && b.year === requestYear
  );

  // Unpaid leave is flexible if no cap is assigned, otherwise enforce available balance
  if (balance && input.leaveType !== 'UNPAID') {
    const available = calculateAvailableDays(
      balance.allocatedDays,
      balance.usedDays,
      balance.pendingDays
    );
    if (totalDays > available) {
      return {
        valid: false,
        error: `Insufficient balance. You requested ${totalDays} ${
          totalDays === 1 ? 'day' : 'days'
        } with ${available} ${available === 1 ? 'day' : 'days'} remaining.`,
        totalDays,
      };
    }
  } else if (!balance && input.leaveType !== 'UNPAID') {
    return {
      valid: false,
      error: `No ${input.leaveType.toLowerCase()} leave balance configured for ${requestYear}.`,
      totalDays,
    };
  }

  return { valid: true, totalDays };
}

/**
 * Determines whether an actor can view private HR fields or manage leave
 * for a target employee.
 */
export function canAccessPrivateEmployeeData(actor: {
  role: UserRole;
  employeeId: string;
}, target: {
  id: string;
  managerId: string | null;
}): boolean {
  if (actor.role === 'ADMIN') return true;
  if (actor.employeeId === target.id) return true;
  if (actor.role === 'MANAGER' && target.managerId === actor.employeeId) return true;
  return false;
}

/**
 * Maps an account role to the approver persona shown in request forms.
 */
export function roleToApproverType(role: UserRole): ApproverType | null {
  if (role === 'ADMIN') return 'HR_MANAGER';
  if (role === 'MANAGER') return 'DEPARTMENT_MANAGER';
  return null;
}

export function formatApproverTypeLabel(type: ApproverType | null | undefined): string {
  switch (type) {
    case 'HR_MANAGER':
      return 'HR Manager';
    case 'DEPARTMENT_MANAGER':
      return 'Department Manager';
    default:
      return 'Approver';
  }
}

/**
 * Determines whether an actor can approve or reject a specific leave or overtime request.
 * Prevents self-approval for Managers while allowing Admin (HR Manager) oversight.
 * When an explicit approverId is assigned, Managers may only decide requests assigned to them.
 */
export function canDecideLeaveRequest(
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
  if (actor.role === 'EMPLOYEE') return false;
  if (actor.employeeId === targetEmployee.id && actor.role !== 'ADMIN') return false;
  if (actor.role === 'ADMIN') return true;
  if (approverId) return approverId === actor.employeeId;
  return targetEmployee.managerId === actor.employeeId;
}

export function formatLeaveTypeLabel(type: LeaveType): string {
  switch (type) {
    case 'VACATION':
      return 'Vacation';
    case 'SICK':
      return 'Sick Leave';
    case 'UNPAID':
      return 'Unpaid Leave';
    case 'OTHER':
      return 'Other';
  }
}

export function formatRoleLabel(role: UserRole): string {
  switch (role) {
    case 'ADMIN':
      return 'Admin';
    case 'MANAGER':
      return 'Manager';
    case 'EMPLOYEE':
      return 'Employee';
  }
}

export function formatShortDate(isoDate: string): string {
  if (!isValidIsoDate(isoDate)) return isoDate;
  const [y, m, d] = isoDate.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

export function formatDateRange(startDate: string, endDate: string): string {
  if (startDate === endDate) return formatShortDate(startDate);
  const [sy, sm, sd] = startDate.split('-').map(Number);
  const [ey, em, ed] = endDate.split('-').map(Number);
  const start = new Date(Date.UTC(sy, sm - 1, sd)).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    ...(sy !== ey ? { year: 'numeric' } : {}),
    timeZone: 'UTC',
  });
  const end = new Date(Date.UTC(ey, em - 1, ed)).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });
  return `${start} – ${end}`;
}

const SAFE_AVATAR_DATA_RE = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/;
const SAFE_LOCAL_AVATAR_RE = /^\/src\/assets\/images\/[A-Za-z0-9_-]+\.(jpg|jpeg|png|webp)$/;
export const MAX_AVATAR_DATA_URL_LENGTH = 500_000;

/**
 * Validates that an avatar URL is either empty/null, a local bundled asset path,
 * or a bounded base64 JPEG/PNG/WebP data URL (rejecting SVG, scripts, and external URLs).
 */
export function isSafeAvatarUrl(value: string | null | undefined): boolean {
  if (value === null || value === undefined || value === '') return true;
  if (typeof value !== 'string') return false;
  if (value.length > MAX_AVATAR_DATA_URL_LENGTH) return false;
  if (SAFE_LOCAL_AVATAR_RE.test(value)) return true;
  return SAFE_AVATAR_DATA_RE.test(value);
}

export function getInitials(firstName: string, lastName: string): string {
  const first = Array.from(firstName.trim())[0] ?? '';
  const last = Array.from(lastName.trim())[0] ?? '';
  return `${first}${last}`.toUpperCase();
}
