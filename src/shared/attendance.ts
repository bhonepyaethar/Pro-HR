import type { OfficeLocation } from './types.ts';

const EARTH_RADIUS_METERS = 6371000;

export function isValidCoordinates(
  latitude: number | null | undefined,
  longitude: number | null | undefined
): latitude is number {
  if (typeof latitude !== 'number' || typeof longitude !== 'number') return false;
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return false;
  return latitude >= -90 && latitude <= 90 && longitude >= -180 && longitude <= 180;
}

/**
 * Calculates great-circle distance in whole meters between two lat/lng coordinates.
 */
export function calculateDistanceMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(EARTH_RADIUS_METERS * c);
}

export interface ZoneEvaluation {
  officeId: string | null;
  officeName: string | null;
  distanceMeters: number | null;
  withinZone: boolean;
}

/**
 * Matches a coordinate pair against configured office geofences and returns
 * the nearest office along with whether the check-in is inside its radius.
 */
export function evaluateLocationZone(
  latitude: number | null | undefined,
  longitude: number | null | undefined,
  offices: OfficeLocation[]
): ZoneEvaluation {
  if (!isValidCoordinates(latitude, longitude) || offices.length === 0) {
    return {
      officeId: null,
      officeName: null,
      distanceMeters: null,
      withinZone: false,
    };
  }

  let nearest: OfficeLocation = offices[0];
  let nearestDistance = calculateDistanceMeters(
    latitude,
    longitude!,
    offices[0].latitude,
    offices[0].longitude
  );

  for (let i = 1; i < offices.length; i++) {
    const office = offices[i];
    const dist = calculateDistanceMeters(
      latitude,
      longitude!,
      office.latitude,
      office.longitude
    );
    if (dist < nearestDistance) {
      nearest = office;
      nearestDistance = dist;
    }
  }

  return {
    officeId: nearest.id,
    officeName: nearest.name,
    distanceMeters: nearestDistance,
    withinZone: nearestDistance <= nearest.radiusMeters,
  };
}

/**
 * Returns non-negative elapsed whole minutes between two ISO timestamps.
 */
export function calculateShiftMinutes(clockInAt: string, clockOutAt: string): number {
  const start = Date.parse(clockInAt);
  const end = Date.parse(clockOutAt);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) {
    return 0;
  }
  return Math.floor((end - start) / 60000);
}

export function formatDuration(totalMinutes: number | null | undefined): string {
  if (totalMinutes === null || totalMinutes === undefined || totalMinutes < 0) return '—';
  const safe = Math.floor(totalMinutes);
  const hours = Math.floor(safe / 60);
  const mins = safe % 60;
  if (hours === 0) return `${mins}m`;
  return `${hours}h ${mins.toString().padStart(2, '0')}m`;
}

export function formatElapsedClock(clockInAt: string, nowMs: number): string {
  const start = Date.parse(clockInAt);
  if (!Number.isFinite(start) || nowMs <= start) return '00:00:00';
  const totalSeconds = Math.floor((nowMs - start) / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const mins = Math.floor((totalSeconds % 3600) / 60);
  const secs = totalSeconds % 60;
  return `${hours.toString().padStart(2, '0')}:${mins
    .toString()
    .padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
}

export function formatTimeOfDay(isoTimestamp: string | null | undefined): string {
  if (!isoTimestamp) return '—';
  const ms = Date.parse(isoTimestamp);
  if (!Number.isFinite(ms)) return '—';
  return new Date(ms).toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function formatShiftDate(isoTimestamp: string): string {
  const ms = Date.parse(isoTimestamp);
  if (!Number.isFinite(ms)) return isoTimestamp;
  return new Date(ms).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function formatDistanceLabel(meters: number | null): string {
  if (meters === null || !Number.isFinite(meters)) return '';
  if (meters < 1000) return `${meters}m away`;
  return `${(meters / 1000).toFixed(1)}km away`;
}

/**
 * Standard company duty schedule: 08:30 to 17:30 (9 hours / 540 minutes).
 * Check-ins between 06:00 and 08:30 count as normal early/on-time arrival.
 * Before 06:00 or at/after 17:30 is outside duty hours (company closed).
 */
export const WORK_HOURS = {
  earlyOpenMinutes: 6 * 60, // 06:00
  startHour: 8,
  startMinute: 30,
  startMinutes: 8 * 60 + 30, // 510
  endHour: 17,
  endMinute: 30,
  endMinutes: 17 * 60 + 30, // 1050
  standardMinutes: 9 * 60, // 540
  label: '08:30 – 17:30',
} as const;

export interface ClockInEvaluation {
  status: 'ON_TIME' | 'LATE' | 'CLOSED';
  isLate: boolean;
  isClosed: boolean;
  minutesLate: number;
  label: string;
}

export interface ClockOutEvaluation {
  status: 'ON_TIME' | 'OVERTIME' | 'EARLY' | 'CLOSED';
  isOvertime: boolean;
  isEarly: boolean;
  isClosed: boolean;
  overtimeMinutes: number;
  earlyMinutes: number;
  label: string;
}

function getLocalMinutesOfDay(date: Date): number {
  return date.getHours() * 60 + date.getMinutes();
}

function startOfLocalDayMs(date: Date): number {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

function isClosedMinuteOfDay(minsOfDay: number): boolean {
  return minsOfDay < WORK_HOURS.earlyOpenMinutes || minsOfDay >= WORK_HOURS.endMinutes;
}

/**
 * Returns true when the given timestamp is within the company's 08:30–17:30 duty window.
 */
export function isWithinDutyHours(timestampMs: number): boolean {
  if (!Number.isFinite(timestampMs)) return false;
  const minsOfDay = getLocalMinutesOfDay(new Date(timestampMs));
  return minsOfDay >= WORK_HOURS.startMinutes && minsOfDay < WORK_HOURS.endMinutes;
}

/**
 * Returns true when the company is closed (before 06:00 or at/after 17:30 local time).
 */
export function isCompanyClosedTime(timestampMs: number): boolean {
  if (!Number.isFinite(timestampMs)) return false;
  return isClosedMinuteOfDay(getLocalMinutesOfDay(new Date(timestampMs)));
}

/**
 * Evaluates clock-in timestamp against the 08:30–17:30 duty window (local time).
 * - Before 06:00 or at/after 17:30: CLOSED (neutral — company is closed, NOT late)
 * - 06:00 to 08:30: ON_TIME (green)
 * - 08:31 to 17:29: LATE (red)
 */
export function evaluateClockInPunctuality(
  clockInAt: string | null | undefined
): ClockInEvaluation | null {
  if (!clockInAt) return null;
  const ms = Date.parse(clockInAt);
  if (!Number.isFinite(ms)) return null;

  const minsOfDay = getLocalMinutesOfDay(new Date(ms));

  if (isClosedMinuteOfDay(minsOfDay)) {
    return {
      status: 'CLOSED',
      isLate: false,
      isClosed: true,
      minutesLate: 0,
      label: 'Company closed',
    };
  }

  const minutesLate = Math.max(0, minsOfDay - WORK_HOURS.startMinutes);

  if (minutesLate > 0) {
    return {
      status: 'LATE',
      isLate: true,
      isClosed: false,
      minutesLate,
      label: `Late · ${formatDuration(minutesLate)}`,
    };
  }

  return {
    status: 'ON_TIME',
    isLate: false,
    isClosed: false,
    minutesLate: 0,
    label: 'On time',
  };
}

/**
 * Evaluates clock-out timestamp against the 17:30 duty end (local time).
 * - If the shift started while the company was closed, returns CLOSED (never overtime/early).
 * - If a duty shift ended after 17:30 (or on a later calendar day): OVERTIME (green).
 * - If a duty shift ended at 17:30: ON_TIME (green).
 * - If a duty shift ended before 17:30: EARLY (red).
 */
export function evaluateClockOutTiming(
  clockOutAt: string | null | undefined,
  clockInAt?: string | null
): ClockOutEvaluation | null {
  if (!clockOutAt) return null;
  const outMs = Date.parse(clockOutAt);
  if (!Number.isFinite(outMs)) return null;

  if (clockInAt) {
    const inEval = evaluateClockInPunctuality(clockInAt);
    if (inEval?.isClosed) {
      return {
        status: 'CLOSED',
        isOvertime: false,
        isEarly: false,
        isClosed: true,
        overtimeMinutes: 0,
        earlyMinutes: 0,
        label: 'Off-hours',
      };
    }
  }

  const outDate = new Date(outMs);
  const outMinsOfDay = getLocalMinutesOfDay(outDate);

  let dayDiffMinutes = 0;
  if (clockInAt) {
    const inMs = Date.parse(clockInAt);
    if (Number.isFinite(inMs)) {
      const inDay = startOfLocalDayMs(new Date(inMs));
      const outDay = startOfLocalDayMs(outDate);
      if (outDay > inDay) {
        dayDiffMinutes = Math.round((outDay - inDay) / 60000);
      }
    }
  }

  const effectiveOutMinutes = outMinsOfDay + dayDiffMinutes;
  const delta = effectiveOutMinutes - WORK_HOURS.endMinutes;

  if (delta > 0) {
    return {
      status: 'OVERTIME',
      isOvertime: true,
      isEarly: false,
      isClosed: false,
      overtimeMinutes: delta,
      earlyMinutes: 0,
      label: `Overtime · +${formatDuration(delta)}`,
    };
  }

  if (delta < 0) {
    const earlyMinutes = Math.abs(delta);
    return {
      status: 'EARLY',
      isOvertime: false,
      isEarly: true,
      isClosed: false,
      overtimeMinutes: 0,
      earlyMinutes,
      label: `Early · ${formatDuration(earlyMinutes)}`,
    };
  }

  return {
    status: 'ON_TIME',
    isOvertime: false,
    isEarly: false,
    isClosed: false,
    overtimeMinutes: 0,
    earlyMinutes: 0,
    label: 'On time',
  };
}

/**
 * Evaluates total completed shift minutes against the 9h (08:30–17:30) duty requirement.
 */
export function isFullDutyDuration(durationMinutes: number | null | undefined): boolean | null {
  if (durationMinutes === null || durationMinutes === undefined || !Number.isFinite(durationMinutes)) {
    return null;
  }
  return durationMinutes >= WORK_HOURS.standardMinutes;
}

