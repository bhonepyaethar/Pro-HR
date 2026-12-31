import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateDistanceMeters,
  calculateShiftMinutes,
  evaluateClockInPunctuality,
  evaluateClockOutTiming,
  evaluateLocationZone,
  formatDuration,
  formatElapsedClock,
  isFullDutyDuration,
  isValidCoordinates,
} from './attendance.ts';
import type { OfficeLocation } from './types.ts';

const offices: OfficeLocation[] = [
  {
    id: 'off-sf',
    name: 'San Francisco HQ',
    address: '548 Market St, San Francisco, CA',
    latitude: 37.7897,
    longitude: -122.4014,
    radiusMeters: 250,
  },
  {
    id: 'off-sea',
    name: 'Seattle Office',
    address: '1201 3rd Ave, Seattle, WA',
    latitude: 47.6062,
    longitude: -122.3321,
    radiusMeters: 300,
  },
];

test('isValidCoordinates enforces valid latitude and longitude ranges', () => {
  assert.equal(isValidCoordinates(37.78, -122.41), true);
  assert.equal(isValidCoordinates(95, -122.41), false);
  assert.equal(isValidCoordinates(37.78, -181), false);
  assert.equal(isValidCoordinates(null, -122.41), false);
  assert.equal(isValidCoordinates(NaN, 0), false);
});

test('calculateDistanceMeters computes accurate great-circle distance', () => {
  assert.equal(calculateDistanceMeters(37.7897, -122.4014, 37.7897, -122.4014), 0);
  // Roughly 100m apart in downtown SF
  const dist = calculateDistanceMeters(37.7897, -122.4014, 37.7906, -122.4014);
  assert.ok(dist > 90 && dist < 110, `Expected ~100m, got ${dist}m`);
});

test('evaluateLocationZone identifies inside-geofence and remote locations', () => {
  const onSite = evaluateLocationZone(37.7901, -122.4012, offices);
  assert.equal(onSite.officeId, 'off-sf');
  assert.equal(onSite.withinZone, true);
  assert.ok((onSite.distanceMeters ?? 999) < 250);

  const remote = evaluateLocationZone(30.2672, -97.7431, offices); // Austin, TX
  assert.equal(remote.withinZone, false);
  assert.ok((remote.distanceMeters ?? 0) > 100000);

  const missingCoords = evaluateLocationZone(null, null, offices);
  assert.equal(missingCoords.officeId, null);
  assert.equal(missingCoords.withinZone, false);
});

test('calculateShiftMinutes and formatting helpers work cleanly', () => {
  const start = '2026-12-31T09:00:00.000Z';
  const end = '2026-12-31T17:25:30.000Z';
  assert.equal(calculateShiftMinutes(start, end), 505);
  assert.equal(calculateShiftMinutes(end, start), 0);
  assert.equal(formatDuration(505), '8h 25m');
  assert.equal(formatDuration(42), '42m');
  assert.equal(formatDuration(null), '—');
  assert.equal(formatElapsedClock(start, Date.parse(start) + 3665000), '01:01:05');
});

test('evaluateClockInPunctuality distinguishes on-time, late, and company-closed hours', () => {
  const overnight = new Date(2026, 11, 31, 2, 0, 0).toISOString();
  const early = new Date(2026, 11, 30, 8, 15, 0).toISOString();
  const exact = new Date(2026, 11, 30, 8, 30, 45).toISOString();
  const late = new Date(2026, 11, 30, 9, 5, 0).toISOString();
  const afterClose = new Date(2026, 11, 31, 21, 36, 0).toISOString();

  assert.deepEqual(evaluateClockInPunctuality(early), {
    status: 'ON_TIME',
    isLate: false,
    isClosed: false,
    minutesLate: 0,
    label: 'On time',
  });
  assert.equal(evaluateClockInPunctuality(exact)?.status, 'ON_TIME');
  assert.deepEqual(evaluateClockInPunctuality(late), {
    status: 'LATE',
    isLate: true,
    isClosed: false,
    minutesLate: 35,
    label: 'Late · 35m',
  });
  assert.deepEqual(evaluateClockInPunctuality(afterClose), {
    status: 'CLOSED',
    isLate: false,
    isClosed: true,
    minutesLate: 0,
    label: 'Company closed',
  });
  assert.deepEqual(evaluateClockInPunctuality(overnight), {
    status: 'CLOSED',
    isLate: false,
    isClosed: true,
    minutesLate: 0,
    label: 'Company closed',
  });
  assert.equal(evaluateClockInPunctuality(null), null);
});

test('evaluateClockOutTiming distinguishes early, on-time, overtime, overnight, and closed-hours entries', () => {
  const shiftIn = new Date(2026, 11, 30, 8, 30, 0).toISOString();
  const earlyOut = new Date(2026, 11, 30, 17, 10, 0).toISOString();
  const exactOut = new Date(2026, 11, 30, 17, 30, 0).toISOString();
  const overtimeOut = new Date(2026, 11, 30, 18, 45, 0).toISOString();
  const overnightOut = new Date(2026, 11, 31, 0, 30, 0).toISOString();
  const closedIn = new Date(2026, 11, 31, 21, 36, 0).toISOString();
  const closedOut = new Date(2026, 11, 31, 21, 36, 30).toISOString();

  assert.deepEqual(evaluateClockOutTiming(earlyOut, shiftIn), {
    status: 'EARLY',
    isOvertime: false,
    isEarly: true,
    isClosed: false,
    overtimeMinutes: 0,
    earlyMinutes: 20,
    label: 'Early · 20m',
  });
  assert.equal(evaluateClockOutTiming(exactOut, shiftIn)?.status, 'ON_TIME');
  assert.deepEqual(evaluateClockOutTiming(overtimeOut, shiftIn), {
    status: 'OVERTIME',
    isOvertime: true,
    isEarly: false,
    isClosed: false,
    overtimeMinutes: 75,
    earlyMinutes: 0,
    label: 'Overtime · +1h 15m',
  });
  assert.equal(evaluateClockOutTiming(overnightOut, shiftIn)?.status, 'OVERTIME');
  assert.equal(evaluateClockOutTiming(overnightOut, shiftIn)?.overtimeMinutes, 420);
  // 9:36 PM -> 9:36 PM is off-hours (NOT overtime, NOT early)
  assert.deepEqual(evaluateClockOutTiming(closedOut, closedIn), {
    status: 'CLOSED',
    isOvertime: false,
    isEarly: false,
    isClosed: true,
    overtimeMinutes: 0,
    earlyMinutes: 0,
    label: 'Off-hours',
  });
  assert.equal(evaluateClockOutTiming(null, shiftIn), null);
});

test('isFullDutyDuration compares completed minutes to 9h (540m)', () => {
  assert.equal(isFullDutyDuration(540), true);
  assert.equal(isFullDutyDuration(615), true);
  assert.equal(isFullDutyDuration(539), false);
  assert.equal(isFullDutyDuration(null), null);
});

