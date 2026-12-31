import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateOvertimeMinutes,
  canDecideOvertimeRequest,
  formatOvertimeDuration,
  formatTime24To12,
  overtimeTimesOverlap,
  validateOvertimeRequest,
} from './overtime.ts';

test('calculateOvertimeMinutes computes same-day durations and rejects invalid ranges', () => {
  assert.equal(calculateOvertimeMinutes('17:30', '19:30'), 120);
  assert.equal(calculateOvertimeMinutes('17:30', '18:15'), 45);
  assert.equal(calculateOvertimeMinutes('19:00', '17:30'), 0);
  assert.equal(calculateOvertimeMinutes('17:30', '17:30'), 0);
  assert.equal(calculateOvertimeMinutes('25:00', '26:00'), 0);
});

test('formatTime24To12 and formatOvertimeDuration format cleanly', () => {
  assert.equal(formatTime24To12('08:30'), '8:30 AM');
  assert.equal(formatTime24To12('17:30'), '5:30 PM');
  assert.equal(formatTime24To12('00:05'), '12:05 AM');
  assert.equal(formatTime24To12('12:00'), '12:00 PM');
  assert.equal(formatOvertimeDuration(45), '45m');
  assert.equal(formatOvertimeDuration(120), '2h 00m');
  assert.equal(formatOvertimeDuration(150), '2h 30m');
});

test('overtimeTimesOverlap detects same-day overlaps and allows back-to-back windows', () => {
  assert.equal(
    overtimeTimesOverlap(
      { workDate: '2027-01-12', startTime: '17:30', endTime: '19:30' },
      { workDate: '2027-01-12', startTime: '19:00', endTime: '20:30' }
    ),
    true
  );
  assert.equal(
    overtimeTimesOverlap(
      { workDate: '2027-01-12', startTime: '17:30', endTime: '19:30' },
      { workDate: '2027-01-12', startTime: '19:30', endTime: '21:00' }
    ),
    false
  );
  assert.equal(
    overtimeTimesOverlap(
      { workDate: '2027-01-12', startTime: '17:30', endTime: '19:30' },
      { workDate: '2027-01-13', startTime: '17:30', endTime: '19:30' }
    ),
    false
  );
});

test('validateOvertimeRequest enforces bounds, overlaps, and required reason', () => {
  const valid = validateOvertimeRequest({
    workDate: '2027-01-12',
    startTime: '17:30',
    endTime: '19:30',
    notes: 'Production release support',
    existingRequests: [],
  });
  assert.equal(valid.valid, true);
  assert.equal(valid.durationMinutes, 120);

  // Under 15 minutes
  assert.equal(
    validateOvertimeRequest({
      workDate: '2027-01-12',
      startTime: '17:30',
      endTime: '17:40',
      notes: 'Quick fix',
      existingRequests: [],
    }).valid,
    false
  );

  // Over 12 hours
  assert.equal(
    validateOvertimeRequest({
      workDate: '2027-01-12',
      startTime: '08:00',
      endTime: '21:00',
      notes: 'Long shift',
      existingRequests: [],
    }).valid,
    false
  );

  // Missing reason
  assert.equal(
    validateOvertimeRequest({
      workDate: '2027-01-12',
      startTime: '17:30',
      endTime: '19:30',
      notes: '   ',
      existingRequests: [],
    }).valid,
    false
  );

  // Overlap with pending request fails; rejected request does not block
  assert.equal(
    validateOvertimeRequest({
      workDate: '2027-01-12',
      startTime: '18:00',
      endTime: '20:00',
      notes: 'Release support',
      existingRequests: [
        { workDate: '2027-01-12', startTime: '17:30', endTime: '19:30', status: 'PENDING' },
      ],
    }).valid,
    false
  );
  assert.equal(
    validateOvertimeRequest({
      workDate: '2027-01-12',
      startTime: '18:00',
      endTime: '20:00',
      notes: 'Release support',
      existingRequests: [
        { workDate: '2027-01-12', startTime: '17:30', endTime: '19:30', status: 'REJECTED' },
      ],
    }).valid,
    true
  );
});

test('canDecideOvertimeRequest enforces explicit HR Manager vs Department Manager routing', () => {
  const hrAdmin = { role: 'ADMIN' as const, employeeId: 'emp-maya' };
  const deptMgr = { role: 'MANAGER' as const, employeeId: 'emp-david' };
  const employee = { role: 'EMPLOYEE' as const, employeeId: 'emp-sarah' };
  const sarah = { id: 'emp-sarah', managerId: 'emp-david' };

  assert.equal(canDecideOvertimeRequest(employee, sarah, 'emp-david'), false);
  // Explicitly routed to Department Manager
  assert.equal(canDecideOvertimeRequest(deptMgr, sarah, 'emp-david'), true);
  assert.equal(canDecideOvertimeRequest(hrAdmin, sarah, 'emp-david'), true);
  // Explicitly routed to HR Manager — direct Manager cannot approve
  assert.equal(canDecideOvertimeRequest(deptMgr, sarah, 'emp-maya'), false);
  assert.equal(canDecideOvertimeRequest(hrAdmin, sarah, 'emp-maya'), true);
  // Self-approval denied for Manager
  assert.equal(
    canDecideOvertimeRequest(deptMgr, { id: 'emp-david', managerId: 'emp-maya' }, 'emp-david'),
    false
  );
});
