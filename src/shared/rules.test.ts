import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateBusinessDays,
  calculateAvailableDays,
  validateLeaveRequest,
  canAccessPrivateEmployeeData,
  canDecideLeaveRequest,
  datesOverlap,
  getInitials,
  isSafeAvatarUrl,
} from './rules.ts';
import type { LeaveBalance } from './types.ts';

const sampleBalances: LeaveBalance[] = [
  {
    id: 'b1',
    employeeId: 'e1',
    leaveType: 'VACATION',
    year: 2027,
    allocatedDays: 20,
    usedDays: 5,
    pendingDays: 3,
    availableDays: 12,
  },
  {
    id: 'b2',
    employeeId: 'e1',
    leaveType: 'SICK',
    year: 2027,
    allocatedDays: 10,
    usedDays: 1,
    pendingDays: 0,
    availableDays: 9,
  },
];

test('calculateBusinessDays skips weekends and handles single days', () => {
  // 2027-01-04 is Monday, 2027-01-08 is Friday
  assert.equal(calculateBusinessDays('2027-01-04', '2027-01-08'), 5);
  // Across weekend: Fri Jan 8 to Mon Jan 11 => 2 weekdays
  assert.equal(calculateBusinessDays('2027-01-08', '2027-01-11'), 2);
  // Weekend only: Sat Jan 9 to Sun Jan 10 => 0 weekdays
  assert.equal(calculateBusinessDays('2027-01-09', '2027-01-10'), 0);
  // Reversed dates => 0
  assert.equal(calculateBusinessDays('2027-01-10', '2027-01-05'), 0);
});

test('calculateAvailableDays never returns negative values', () => {
  assert.equal(calculateAvailableDays(20, 5, 3), 12);
  assert.equal(calculateAvailableDays(5, 4, 2), 0);
});

test('datesOverlap detects intersecting and boundary dates', () => {
  assert.equal(datesOverlap('2027-01-04', '2027-01-06', '2027-01-06', '2027-01-08'), true);
  assert.equal(datesOverlap('2027-01-04', '2027-01-06', '2027-01-07', '2027-01-09'), false);
});

test('validateLeaveRequest rejects invalid ranges, overlaps, and over-allocation', () => {
  // Valid request
  const ok = validateLeaveRequest({
    leaveType: 'VACATION',
    startDate: '2027-02-01',
    endDate: '2027-02-03',
    balances: sampleBalances,
    existingRequests: [],
  });
  assert.equal(ok.valid, true);
  assert.equal(ok.totalDays, 3);

  // End before start
  const badRange = validateLeaveRequest({
    leaveType: 'VACATION',
    startDate: '2027-02-05',
    endDate: '2027-02-01',
    balances: sampleBalances,
    existingRequests: [],
  });
  assert.equal(badRange.valid, false);

  // Overlap with existing pending request
  const overlap = validateLeaveRequest({
    leaveType: 'VACATION',
    startDate: '2027-02-02',
    endDate: '2027-02-04',
    balances: sampleBalances,
    existingRequests: [
      { startDate: '2027-02-01', endDate: '2027-02-03', status: 'PENDING' },
    ],
  });
  assert.equal(overlap.valid, false);

  // Rejected requests should NOT block re-requesting dates
  const afterReject = validateLeaveRequest({
    leaveType: 'VACATION',
    startDate: '2027-02-02',
    endDate: '2027-02-04',
    balances: sampleBalances,
    existingRequests: [
      { startDate: '2027-02-01', endDate: '2027-02-03', status: 'REJECTED' },
    ],
  });
  assert.equal(afterReject.valid, true);

  // Exceeds remaining 12 vacation days (Jan 4 - Jan 22 = 15 weekdays)
  const over = validateLeaveRequest({
    leaveType: 'VACATION',
    startDate: '2027-01-04',
    endDate: '2027-01-22',
    balances: sampleBalances,
    existingRequests: [],
  });
  assert.equal(over.valid, false);
});

test('RBAC private field access and approval scoping', () => {
  const admin = { role: 'ADMIN' as const, employeeId: 'admin-1' };
  const manager = { role: 'MANAGER' as const, employeeId: 'mgr-1' };
  const employee = { role: 'EMPLOYEE' as const, employeeId: 'emp-1' };

  const directReport = { id: 'emp-1', managerId: 'mgr-1' };
  const otherReport = { id: 'emp-2', managerId: 'mgr-2' };

  assert.equal(canAccessPrivateEmployeeData(admin, otherReport), true);
  assert.equal(canAccessPrivateEmployeeData(manager, directReport), true);
  assert.equal(canAccessPrivateEmployeeData(manager, otherReport), false);
  assert.equal(canAccessPrivateEmployeeData(employee, directReport), true);
  assert.equal(canAccessPrivateEmployeeData(employee, otherReport), false);

  assert.equal(canDecideLeaveRequest(employee, directReport), false);
  assert.equal(canDecideLeaveRequest(manager, directReport), true);
  assert.equal(canDecideLeaveRequest(manager, otherReport), false);
  assert.equal(canDecideLeaveRequest(manager, { id: 'mgr-1', managerId: 'admin-1' }), false);
  assert.equal(canDecideLeaveRequest(admin, otherReport), true);

  // Explicit approver routing: request assigned to HR Manager (admin-1) cannot be decided by direct manager
  assert.equal(canDecideLeaveRequest(manager, directReport, 'admin-1'), false);
  assert.equal(canDecideLeaveRequest(admin, directReport, 'admin-1'), true);
  // Request assigned to another manager (mgr-2) can be decided by mgr-2 and admin, not mgr-1
  assert.equal(canDecideLeaveRequest(manager, directReport, 'mgr-2'), false);
  assert.equal(
    canDecideLeaveRequest({ role: 'MANAGER', employeeId: 'mgr-2' }, directReport, 'mgr-2'),
    true
  );
});

test('isSafeAvatarUrl accepts bounded raster photos and rejects unsafe payloads', () => {
  assert.equal(isSafeAvatarUrl(null), true);
  assert.equal(isSafeAvatarUrl(''), true);
  assert.equal(isSafeAvatarUrl('/src/assets/images/avatar_maya_lin_1798724998977.jpg'), true);
  assert.equal(isSafeAvatarUrl('data:image/jpeg;base64,/9j/4AAQSkZJRg=='), true);
  assert.equal(isSafeAvatarUrl('data:image/png;base64,iVBORw0KGgo='), true);
  assert.equal(isSafeAvatarUrl('data:image/webp;base64,UklGRh4AAABXRUJQ'), true);

  // Reject SVG, script schemes, path traversal, external URLs, oversized strings
  assert.equal(isSafeAvatarUrl('data:image/svg+xml;base64,PHN2Zz48L3N2Zz4='), false);
  assert.equal(isSafeAvatarUrl('javascript:alert(1)'), false);
  assert.equal(isSafeAvatarUrl('/src/assets/images/../../secret.jpg'), false);
  assert.equal(isSafeAvatarUrl('https://evil.example.com/tracker.png'), false);
  assert.equal(isSafeAvatarUrl(`data:image/jpeg;base64,${'A'.repeat(500001)}`), false);

  assert.equal(getInitials('Jordan', 'Rivera'), 'JR');
});
