import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  ChevronDown,
  LocateFixed,
  LogIn,
  LogOut,
  MapPin,
  Plus,
  Search,
} from 'lucide-react';
import { api, ApiError } from '../lib/api.ts';
import { Avatar } from '../components/ui/Avatar.tsx';
import {
  WORK_HOURS,
  evaluateClockInPunctuality,
  evaluateClockOutTiming,
  evaluateLocationZone,
  formatDistanceLabel,
  formatDuration,
  formatElapsedClock,
  formatShiftDate,
  formatTimeOfDay,
  isCompanyClosedTime,
  isFullDutyDuration,
  isValidCoordinates,
} from '../shared/attendance.ts';
import type {
  AttendanceRecord,
  AttendanceSummary,
  OfficeLocation,
  UserRole,
} from '../shared/types.ts';

interface AttendancePageProps {
  actorRole: UserRole;
  onChanged: () => void;
  onRequestOvertime?: () => void;
}

const REMOTE_PRESET_ID = '__REMOTE__';

function formatLiveClock(ms: number): string {
  return new Date(ms).toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  });
}

function formatLocationSummary(
  label: string | null,
  withinZone: boolean | null,
  distanceMeters: number | null
): { primary: string; meta: string; onSite: boolean } {
  if (!label) {
    return { primary: '—', meta: '', onSite: false };
  }
  if (withinZone) {
    const dist = formatDistanceLabel(distanceMeters);
    return {
      primary: label,
      meta: dist ? `On-site · ${dist}` : 'On-site',
      onSite: true,
    };
  }
  if (distanceMeters !== null) {
    return {
      primary: label,
      meta: `Remote · ${formatDistanceLabel(distanceMeters)}`,
      onSite: false,
    };
  }
  return {
    primary: label,
    meta: 'Remote',
    onSite: false,
  };
}

export function AttendancePage({
  actorRole,
  onChanged,
  onRequestOvertime,
}: AttendancePageProps) {
  const isLeader = actorRole === 'ADMIN' || actorRole === 'MANAGER';
  const isAdmin = actorRole === 'ADMIN';

  const [scope, setScope] = useState<'mine' | 'team'>('mine');
  const [search, setSearch] = useState('');
  const [todayOnly, setTodayOnly] = useState(false);

  const [summary, setSummary] = useState<AttendanceSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ text: string; tone: 'green' | 'red' | 'slate' } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Live clock (single interval driving wall clock & active shift elapsed time)
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  // Location selection state
  const [selectedPresetId, setSelectedPresetId] = useState<string>('');
  const [gpsCoords, setGpsCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [gpsBusy, setGpsBusy] = useState(false);
  const [gpsMessage, setGpsMessage] = useState<string | null>(null);
  const [notes, setNotes] = useState('');

  // Admin add-office form state
  const [showAddOffice, setShowAddOffice] = useState(false);
  const [officeName, setOfficeName] = useState('');
  const [officeAddress, setOfficeAddress] = useState('');
  const [officeLat, setOfficeLat] = useState('');
  const [officeLng, setOfficeLng] = useState('');
  const [officeRadius, setOfficeRadius] = useState('300');
  const [officeError, setOfficeError] = useState<string | null>(null);
  const [officeSaving, setOfficeSaving] = useState(false);

  const loadAttendance = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await api.getAttendance({
        scope: isLeader ? scope : 'mine',
        search: search.trim() || undefined,
        todayOnly,
      });
      setSummary(data);
      setSelectedPresetId((prev) => {
        if (prev) return prev;
        return data.officeLocations[0]?.id ?? REMOTE_PRESET_ID;
      });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load attendance.');
    } finally {
      setLoading(false);
    }
  }, [isLeader, scope, search, todayOnly]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      loadAttendance();
    }, search ? 150 : 0);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- search is captured via loadAttendance
  }, [loadAttendance]);

  const offices: OfficeLocation[] = summary?.officeLocations ?? [];
  const activeShift: AttendanceRecord | null = summary?.activeShift ?? null;
  const records: AttendanceRecord[] = summary?.records ?? [];

  const selectedOffice = offices.find((o) => o.id === selectedPresetId) ?? null;

  // Derive active zone evaluation when GPS coordinates are captured
  const gpsZone = gpsCoords
    ? evaluateLocationZone(gpsCoords.lat, gpsCoords.lng, offices)
    : null;

  function resolveClockPayload(): {
    locationLabel: string;
    latitude: number | null;
    longitude: number | null;
    notes: string;
  } {
    if (gpsCoords && gpsZone) {
      return {
        locationLabel: gpsZone.withinZone && gpsZone.officeName
          ? gpsZone.officeName
          : selectedOffice
          ? `${selectedOffice.name} (Off-site)`
          : 'GPS Location',
        latitude: gpsCoords.lat,
        longitude: gpsCoords.lng,
        notes: notes.trim(),
      };
    }

    if (selectedOffice) {
      return {
        locationLabel: selectedOffice.name,
        latitude: selectedOffice.latitude,
        longitude: selectedOffice.longitude,
        notes: notes.trim(),
      };
    }

    return {
      locationLabel: 'Remote / Field',
      latitude: null,
      longitude: null,
      notes: notes.trim(),
    };
  }

  function handleDetectGps() {
    if (!('geolocation' in navigator)) {
      setGpsMessage('GPS is not available in this browser. Choose a location below.');
      return;
    }
    setGpsBusy(true);
    setGpsMessage(null);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const lat = Number(position.coords.latitude.toFixed(6));
        const lng = Number(position.coords.longitude.toFixed(6));
        if (!isValidCoordinates(lat, lng)) {
          setGpsMessage('Could not verify coordinates. Choose a location below.');
          setGpsBusy(false);
          return;
        }
        setGpsCoords({ lat, lng });
        const zone = evaluateLocationZone(lat, lng, offices);
        if (zone.withinZone && zone.officeId && zone.officeName) {
          setSelectedPresetId(zone.officeId);
          setGpsMessage(
            `GPS verified inside ${zone.officeName} (${formatDistanceLabel(zone.distanceMeters)}).`
          );
        } else if (zone.officeName && zone.distanceMeters !== null) {
          setGpsMessage(
            `GPS captured (${lat.toFixed(4)}, ${lng.toFixed(4)}). Nearest office: ${zone.officeName}, ${formatDistanceLabel(zone.distanceMeters)}.`
          );
        } else {
          setGpsMessage(`GPS captured (${lat.toFixed(4)}, ${lng.toFixed(4)}).`);
        }
        setGpsBusy(false);
      },
      (geoError) => {
        setGpsBusy(false);
        if (geoError.code === geoError.PERMISSION_DENIED) {
          setGpsMessage('Location permission denied. Select an office or Remote below.');
        } else {
          setGpsMessage('Unable to detect GPS right now. Select an office or Remote below.');
        }
      },
      { enableHighAccuracy: true, timeout: 7000, maximumAge: 60000 }
    );
  }

  function handlePresetChange(nextId: string) {
    setSelectedPresetId(nextId);
    // Clear manual GPS override when user explicitly picks another preset
    if (gpsCoords) {
      setGpsCoords(null);
      setGpsMessage(null);
    }
  }

  async function handleClockAction() {
    setSubmitting(true);
    setError(null);
    setNotice(null);
    const payload = resolveClockPayload();
    try {
      if (activeShift) {
        const { record } = await api.clockOut(payload);
        const outEval = evaluateClockOutTiming(record.clockOutAt, record.clockInAt);
        setNotice({
          text: `Timed out at ${formatTimeOfDay(record.clockOutAt)} (${formatDuration(
            record.durationMinutes
          )})${outEval ? ` · ${outEval.label}` : ''} from ${
            record.clockOutLocationLabel ?? payload.locationLabel
          }.`,
          tone: outEval?.isClosed ? 'slate' : outEval?.isEarly ? 'red' : 'green',
        });
      } else {
        const { record } = await api.clockIn(payload);
        const inEval = evaluateClockInPunctuality(record.clockInAt);
        setNotice({
          text: `Timed in at ${formatTimeOfDay(record.clockInAt)}${
            inEval ? ` · ${inEval.label}` : ''
          } from ${record.clockInLocationLabel}.`,
          tone: inEval?.isClosed ? 'slate' : inEval?.isLate ? 'red' : 'green',
        });
      }
      setNotes('');
      await loadAttendance();
      onChanged();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to record attendance.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleAddOffice(e: FormEvent) {
    e.preventDefault();
    setOfficeError(null);
    const lat = Number(officeLat);
    const lng = Number(officeLng);
    const radiusMeters = Number(officeRadius);
    if (!officeName.trim() || !officeAddress.trim()) {
      setOfficeError('Office name and address are required.');
      return;
    }
    if (officeLat.trim() === '' || officeLng.trim() === '' || !isValidCoordinates(lat, lng)) {
      setOfficeError('Enter valid latitude (-90 to 90) and longitude (-180 to 180).');
      return;
    }
    if (!Number.isFinite(radiusMeters) || radiusMeters < 25 || radiusMeters > 10000) {
      setOfficeError('Geofence radius must be between 25 and 10,000 meters.');
      return;
    }

    setOfficeSaving(true);
    try {
      await api.createOffice({
        name: officeName.trim(),
        address: officeAddress.trim(),
        latitude: lat,
        longitude: lng,
        radiusMeters: Math.round(radiusMeters),
      });
      setOfficeName('');
      setOfficeAddress('');
      setOfficeLat('');
      setOfficeLng('');
      setOfficeRadius('300');
      setShowAddOffice(false);
      await loadAttendance();
    } catch (err) {
      setOfficeError(err instanceof ApiError ? err.message : 'Unable to add office.');
    } finally {
      setOfficeSaving(false);
    }
  }

  const showEmployeeCol = isLeader && scope === 'team';
  const activeInEval = activeShift ? evaluateClockInPunctuality(activeShift.clockInAt) : null;
  const companyClosedNow = isCompanyClosedTime(nowMs);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-2">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Attendance
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Simple time in and time out recorded with server time and location.
          </p>
        </div>
        <p className="text-xs text-slate-600 font-mono tabular-nums flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
          <span className="whitespace-nowrap">
            Working Hours: <span className="font-semibold text-slate-900">{WORK_HOURS.label}</span>
          </span>
          <span className="hidden sm:inline text-slate-300" aria-hidden="true">·</span>
          <span className="font-sans whitespace-nowrap">
            <span className="text-red-600 font-medium">Late</span>
            <span className="mx-1.5 text-slate-300" aria-hidden="true">/</span>
            <span className="text-emerald-700 font-medium">On time &amp; Overtime</span>
            <span className="mx-1.5 text-slate-300" aria-hidden="true">/</span>
            <span className="text-slate-500 font-medium">Closed</span>
          </span>
        </p>
        {onRequestOvertime && (
          <button
            type="button"
            onClick={onRequestOvertime}
            className="mt-3 h-9 px-3.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-medium inline-flex items-center gap-1.5 transition-colors"
          >
            Request Overtime
          </button>
        )}
      </div>

      {/* Live Time In / Time Out Station */}
      <section className="rounded-xl bg-white border border-slate-200 p-5 sm:p-6">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Clock & active shift status */}
          <div className="lg:col-span-5 space-y-3">
            <div className="text-xs font-medium text-slate-500">Current Time</div>
            <div className="text-3xl sm:text-4xl font-semibold tracking-tight text-slate-900 font-mono tabular-nums">
              {formatLiveClock(nowMs)}
            </div>
            <div className="text-sm text-slate-600">
              {activeShift ? (
                <div className="space-y-1">
                  <p
                    className={`font-medium ${
                      activeInEval?.isClosed
                        ? 'text-slate-600'
                        : activeInEval?.isLate
                        ? 'text-red-600'
                        : 'text-emerald-700'
                    }`}
                  >
                    Clocked in since{' '}
                    <span className="font-mono tabular-nums">
                      {formatTimeOfDay(activeShift.clockInAt)}
                    </span>
                    {activeInEval && (
                      <span className="ml-1.5 font-normal">({activeInEval.label})</span>
                    )}
                  </p>
                  <p className="text-xs text-slate-500">
                    Elapsed:{' '}
                    <span className="font-mono text-slate-900 tabular-nums font-medium">
                      {formatElapsedClock(activeShift.clockInAt, nowMs)}
                    </span>
                    <span className="mx-1.5 text-slate-300" aria-hidden="true">·</span>
                    {activeShift.clockInLocationLabel}
                  </p>
                </div>
              ) : companyClosedNow ? (
                <p className="text-slate-600">
                  <span className="font-medium text-slate-700">Company closed</span>
                  <span className="mx-1.5 text-slate-300" aria-hidden="true">·</span>
                  Outside duty hours{' '}
                  <span className="font-mono tabular-nums text-slate-700 whitespace-nowrap">
                    {WORK_HOURS.label}
                  </span>
                </p>
              ) : (
                <p className="text-slate-500">
                  Currently clocked out · Duty hours{' '}
                  <span className="font-mono tabular-nums text-slate-700 whitespace-nowrap">
                    {WORK_HOURS.label}
                  </span>
                </p>
              )}
            </div>
          </div>

          {/* Location controls & primary action */}
          <div className="lg:col-span-7 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
              <div className="sm:col-span-7">
                <label
                  htmlFor="attendance-location-select"
                  className="block text-xs font-medium text-slate-700 mb-1.5"
                >
                  Work Location
                </label>
                <div className="relative">
                  <select
                    id="attendance-location-select"
                    value={selectedPresetId}
                    onChange={(e) => handlePresetChange(e.target.value)}
                    disabled={loading || submitting}
                    className="appearance-none w-full h-10 rounded-lg border border-slate-300 bg-white pl-3 pr-9 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 disabled:opacity-60"
                  >
                    {offices.map((office) => (
                      <option key={office.id} value={office.id}>
                        {office.name}
                      </option>
                    ))}
                    <option value={REMOTE_PRESET_ID}>Remote / Field</option>
                  </select>
                  <ChevronDown
                    className="h-4 w-4 text-slate-400 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2"
                    aria-hidden="true"
                  />
                </div>
              </div>

              <div className="sm:col-span-5">
                <button
                  type="button"
                  onClick={handleDetectGps}
                  disabled={gpsBusy || submitting}
                  className="w-full h-10 px-3.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-sm font-medium text-slate-700 inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-60"
                >
                  <LocateFixed className="h-4 w-4 shrink-0" aria-hidden="true" />
                  {gpsBusy ? 'Detecting...' : 'Detect GPS'}
                </button>
              </div>
            </div>

            {gpsMessage && (
              <p className="text-xs text-slate-600 flex items-start gap-1.5">
                <MapPin className="h-3.5 w-3.5 mt-0.5 shrink-0 text-slate-400" aria-hidden="true" />
                <span>{gpsMessage}</span>
              </p>
            )}

            <div className="flex flex-col sm:flex-row sm:items-center gap-3">
              <div className="flex-1 min-w-0">
                <label htmlFor="attendance-note-input" className="sr-only">
                  Optional shift note
                </label>
                <input
                  id="attendance-note-input"
                  type="text"
                  maxLength={200}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder={
                    activeShift
                      ? 'Add wrap-up note (optional)'
                      : 'Add shift note (optional)'
                  }
                  className="w-full h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <button
                type="button"
                onClick={handleClockAction}
                disabled={loading || submitting}
                className={`h-10 px-5 rounded-lg text-white text-sm font-medium inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0 disabled:opacity-60 ${
                  activeShift
                    ? 'bg-slate-900 hover:bg-slate-800'
                    : 'bg-[#1D4ED8] hover:bg-blue-800'
                }`}
              >
                {activeShift ? (
                  <>
                    <LogOut className="h-4 w-4" aria-hidden="true" />
                    {submitting ? 'Timing Out...' : 'Time Out'}
                  </>
                ) : (
                  <>
                    <LogIn className="h-4 w-4" aria-hidden="true" />
                    {submitting ? 'Timing In...' : 'Time In'}
                  </>
                )}
              </button>
            </div>
          </div>
        </div>

        {notice && (
          <div
            role="status"
            className={`mt-4 rounded-lg border px-3.5 py-2.5 text-sm ${
              notice.tone === 'red'
                ? 'border-red-200 bg-red-50 text-red-700'
                : notice.tone === 'slate'
                ? 'border-slate-200 bg-slate-50 text-slate-700'
                : 'border-emerald-200 bg-emerald-50 text-emerald-800'
            }`}
          >
            {notice.text}
          </div>
        )}
        {error && (
          <div
            role="alert"
            className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-800"
          >
            {error}
          </div>
        )}
      </section>

      {/* Summary Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-3 gap-4" aria-label="Attendance summary">
        <div className="rounded-xl bg-white border border-slate-200 px-5 py-4">
          <p className="text-xs font-medium text-slate-500">Today&apos;s Hours</p>
          <p className="mt-1.5 text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            {summary ? formatDuration(summary.todayMinutes) : '—'}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {activeShift ? 'Includes active shift' : 'Completed today'}
          </p>
        </div>

        <div className="rounded-xl bg-white border border-slate-200 px-5 py-4">
          <p className="text-xs font-medium text-slate-500">Last 7 Days</p>
          <p className="mt-1.5 text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            {summary ? formatDuration(summary.weekMinutes) : '—'}
          </p>
          <p className="mt-1 text-xs text-slate-500">Logged work time</p>
        </div>

        <div className="rounded-xl bg-white border border-slate-200 px-5 py-4">
          <p className="text-xs font-medium text-slate-500">
            {isLeader ? 'Team Clocked In' : 'Current Status'}
          </p>
          {isLeader ? (
            <>
              <p className="mt-1.5 text-2xl font-semibold text-slate-900 font-mono tabular-nums">
                {summary ? summary.teamClockedInCount : '—'}
              </p>
              <p className="mt-1 text-xs text-slate-500">Active right now</p>
            </>
          ) : (
            <>
              <p
                className={`mt-1.5 text-2xl font-semibold tracking-tight ${
                  activeShift ? 'text-emerald-700' : 'text-slate-900'
                }`}
              >
                {activeShift ? 'Clocked In' : 'Clocked Out'}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {activeShift ? activeShift.clockInLocationLabel : 'Ready to start'}
              </p>
            </>
          )}
        </div>
      </section>

      {/* Filter Toolbar & History */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        {isLeader ? (
          <div
            role="tablist"
            aria-label="Attendance views"
            className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 border border-slate-200/80 self-start"
          >
            <button
              type="button"
              role="tab"
              aria-selected={scope === 'mine'}
              onClick={() => setScope('mine')}
              className={`px-3.5 py-1.5 text-sm font-medium rounded-md transition-colors whitespace-nowrap ${
                scope === 'mine'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              My Attendance
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={scope === 'team'}
              onClick={() => setScope('team')}
              className={`px-3.5 py-1.5 text-sm font-medium rounded-md transition-colors whitespace-nowrap ${
                scope === 'team'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Team Attendance
            </button>
          </div>
        ) : (
          <h2 className="text-base font-semibold text-slate-900">My Attendance History</h2>
        )}

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative flex-1 sm:flex-initial">
            <Search
              className="h-4 w-4 text-slate-400 pointer-events-none absolute left-3 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
            <label htmlFor="attendance-search" className="sr-only">
              Search attendance records
            </label>
            <input
              id="attendance-search"
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={showEmployeeCol ? 'Search employee or location' : 'Search location or note'}
              className="h-9 w-full sm:w-64 rounded-lg border border-slate-300 bg-white pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div className="relative">
            <label htmlFor="attendance-date-filter" className="sr-only">
              Filter by date
            </label>
            <select
              id="attendance-date-filter"
              value={todayOnly ? 'TODAY' : 'ALL'}
              onChange={(e) => setTodayOnly(e.target.value === 'TODAY')}
              className="appearance-none h-9 rounded-lg border border-slate-300 bg-white pl-3 pr-9 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 min-w-[128px]"
            >
              <option value="ALL">All Dates</option>
              <option value="TODAY">Today</option>
            </select>
            <ChevronDown
              className="h-4 w-4 text-slate-400 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
          </div>
        </div>
      </div>

      {/* History List — Card layout on mobile, full-fit table on desktop */}
      <div className="rounded-xl bg-white border border-slate-200 overflow-hidden">
        {/* Mobile card layout */}
        <div className="md:hidden divide-y divide-slate-100">
          {loading ? (
            Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="p-4">
                <div className="h-16 rounded bg-slate-100 animate-pulse" />
              </div>
            ))
          ) : records.length === 0 ? (
            <div className="py-10 px-5 text-center text-sm text-slate-500">
              No attendance records match your current filter.
            </div>
          ) : (
            records.map((rec) => {
              const [first, ...rest] = rec.employeeName.split(' ');
              const inLoc = formatLocationSummary(
                rec.clockInLocationLabel,
                rec.clockInWithinZone,
                rec.clockInDistanceMeters
              );
              const outLoc = formatLocationSummary(
                rec.clockOutLocationLabel,
                rec.clockOutWithinZone,
                rec.clockOutDistanceMeters
              );
              const isActive = rec.status === 'CLOCKED_IN';
              const inEval = evaluateClockInPunctuality(rec.clockInAt);
              const outEval = evaluateClockOutTiming(rec.clockOutAt, rec.clockInAt);
              const fullDuty = isFullDutyDuration(rec.durationMinutes);
              const inTone = inEval?.isClosed
                ? 'text-slate-600'
                : inEval?.isLate
                ? 'text-red-600'
                : 'text-emerald-700';
              const outTone = outEval?.isClosed
                ? 'text-slate-600'
                : outEval?.isEarly
                ? 'text-red-600'
                : 'text-emerald-700';
              const durationTone =
                inEval?.isClosed
                  ? 'text-slate-600'
                  : isActive
                  ? inTone
                  : fullDuty === false
                  ? 'text-red-600'
                  : 'text-emerald-700';
              return (
                <div key={rec.id} className="p-4 space-y-2.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      {showEmployeeCol && (
                        <Avatar
                          firstName={first}
                          lastName={rest.join(' ')}
                          src={rec.employeeAvatarUrl}
                          size="sm"
                          decorative
                        />
                      )}
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-slate-900 truncate">
                          {showEmployeeCol ? rec.employeeName : formatShiftDate(rec.clockInAt)}
                        </p>
                        <p className="text-xs font-mono tabular-nums flex flex-wrap items-center gap-x-1">
                          {showEmployeeCol && (
                            <span className="text-slate-500">{formatShiftDate(rec.clockInAt)} ·</span>
                          )}
                          <span className={`${inTone} font-medium`}>
                            {formatTimeOfDay(rec.clockInAt)}
                          </span>
                          <span className="text-slate-400">–</span>
                          {rec.clockOutAt ? (
                            <span className={`${outTone} font-medium`}>
                              {formatTimeOfDay(rec.clockOutAt)}
                            </span>
                          ) : (
                            <span className={`${inTone} font-medium`}>
                              Active
                            </span>
                          )}
                        </p>
                      </div>
                    </div>
                    <span className={`text-xs font-mono tabular-nums font-medium whitespace-nowrap ${durationTone}`}>
                      {isActive ? 'Clocked in' : formatDuration(rec.durationMinutes)}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] font-medium">
                    {inEval && <span className={inTone}>In: {inEval.label}</span>}
                    {outEval && (
                      <>
                        <span className="text-slate-300" aria-hidden="true">·</span>
                        <span className={outTone}>Out: {outEval.label}</span>
                      </>
                    )}
                  </div>

                  <div className="text-xs text-slate-600 space-y-0.5">
                    <p>
                      In: <span className="font-medium text-slate-800">{inLoc.primary}</span>{' '}
                      <span className={inLoc.onSite ? 'text-emerald-700' : 'text-slate-500'}>
                        ({inLoc.meta})
                      </span>
                    </p>
                    {rec.clockOutAt && (
                      <p>
                        Out: <span className="font-medium text-slate-800">{outLoc.primary}</span>{' '}
                        <span className={outLoc.onSite ? 'text-emerald-700' : 'text-slate-500'}>
                          ({outLoc.meta})
                        </span>
                      </p>
                    )}
                    {rec.notes && <p className="text-slate-500 pt-0.5">{rec.notes}</p>}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Desktop table layout */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                {showEmployeeCol && <th className="py-3 pl-4 pr-3">Employee</th>}
                <th className={`py-3 ${showEmployeeCol ? 'px-3' : 'pl-4 pr-3'}`}>Date</th>
                <th className="py-3 px-3">Time In</th>
                <th className="py-3 px-3">Time Out</th>
                <th className="py-3 px-3 text-right">Duration</th>
                <th className="py-3 pl-3 pr-4">Location</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {loading ? (
                Array.from({ length: 4 }).map((_, i) => (
                  <tr key={i}>
                    <td colSpan={showEmployeeCol ? 6 : 5} className="py-4 px-4">
                      <div className="h-6 rounded bg-slate-100 animate-pulse" />
                    </td>
                  </tr>
                ))
              ) : records.length === 0 ? (
                <tr>
                  <td
                    colSpan={showEmployeeCol ? 6 : 5}
                    className="py-12 px-5 text-center text-slate-500"
                  >
                    No attendance records match your current filter.
                  </td>
                </tr>
              ) : (
                records.map((rec) => {
                  const [first, ...rest] = rec.employeeName.split(' ');
                  const inLoc = formatLocationSummary(
                    rec.clockInLocationLabel,
                    rec.clockInWithinZone,
                    rec.clockInDistanceMeters
                  );
                  const outLoc = formatLocationSummary(
                    rec.clockOutLocationLabel,
                    rec.clockOutWithinZone,
                    rec.clockOutDistanceMeters
                  );
                  const isActive = rec.status === 'CLOCKED_IN';
                  const inEval = evaluateClockInPunctuality(rec.clockInAt);
                  const outEval = evaluateClockOutTiming(rec.clockOutAt, rec.clockInAt);
                  const fullDuty = isFullDutyDuration(rec.durationMinutes);
                  const inTone = inEval?.isClosed
                    ? 'text-slate-600'
                    : inEval?.isLate
                    ? 'text-red-600'
                    : 'text-emerald-700';
                  const outTone = outEval?.isClosed
                    ? 'text-slate-600'
                    : outEval?.isEarly
                    ? 'text-red-600'
                    : 'text-emerald-700';
                  const durationTone = inEval?.isClosed
                    ? 'text-slate-600'
                    : fullDuty === false
                    ? 'text-red-600'
                    : 'text-emerald-700';
                  return (
                    <tr key={rec.id} className="hover:bg-slate-50/70 transition-colors">
                      {showEmployeeCol && (
                        <td className="py-3 pl-4 pr-3">
                          <div className="flex items-center gap-2.5 min-w-[160px]">
                            <Avatar
                              firstName={first}
                              lastName={rest.join(' ')}
                              src={rec.employeeAvatarUrl}
                              size="sm"
                              decorative
                            />
                            <div className="min-w-0">
                              <p className="font-medium text-slate-900 truncate">
                                {rec.employeeName}
                              </p>
                              <p className="text-xs text-slate-500 truncate">
                                {rec.employeeDepartment}
                              </p>
                            </div>
                          </div>
                        </td>
                      )}
                      <td
                        className={`py-3 ${
                          showEmployeeCol ? 'px-3' : 'pl-4 pr-3'
                        } font-mono text-xs text-slate-700 tabular-nums whitespace-nowrap`}
                      >
                        {formatShiftDate(rec.clockInAt)}
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <p className={`font-mono text-xs font-medium tabular-nums ${inTone}`}>
                          {formatTimeOfDay(rec.clockInAt)}
                        </p>
                        {inEval && (
                          <p className={`text-[11px] font-medium ${inTone}`}>
                            {inEval.label}
                          </p>
                        )}
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        {isActive ? (
                          <span className={`text-xs font-medium ${inTone}`}>
                            Clocked in
                          </span>
                        ) : (
                          <>
                            <p className={`font-mono text-xs font-medium tabular-nums ${outTone}`}>
                              {formatTimeOfDay(rec.clockOutAt)}
                            </p>
                            {outEval && (
                              <p className={`text-[11px] font-medium ${outTone}`}>
                                {outEval.label}
                              </p>
                            )}
                          </>
                        )}
                      </td>
                      <td className="py-3 px-3 text-right whitespace-nowrap">
                        {isActive ? (
                          <span className="font-mono text-xs text-slate-400 tabular-nums">—</span>
                        ) : (
                          <span className={`font-mono text-xs font-semibold tabular-nums ${durationTone}`}>
                            {formatDuration(rec.durationMinutes)}
                          </span>
                        )}
                      </td>
                      <td className="py-3 pl-3 pr-4 max-w-[260px]">
                        <p className="text-xs text-slate-900 font-medium truncate">
                          {inLoc.primary}
                        </p>
                        <p className="text-[11px] truncate">
                          <span className={inLoc.onSite ? 'text-emerald-700' : 'text-slate-500'}>
                            {inLoc.meta}
                          </span>
                          {rec.clockOutAt &&
                            outLoc.primary !== inLoc.primary && (
                              <span className="text-slate-400">
                                {' '}
                                → {outLoc.primary} ({outLoc.meta})
                              </span>
                            )}
                        </p>
                        {rec.notes && (
                          <p className="text-[11px] text-slate-400 truncate" title={rec.notes}>
                            {rec.notes}
                          </p>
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

      {/* Admin Office Geofence Locations */}
      {isAdmin && (
        <section className="rounded-xl bg-white border border-slate-200 overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Office Locations</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Configured geofences used to verify on-site clock-ins.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setShowAddOffice((prev) => !prev);
                setOfficeError(null);
              }}
              className="h-9 px-3.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              {showAddOffice ? 'Close' : 'Add Office'}
            </button>
          </div>

          {showAddOffice && (
            <form
              onSubmit={handleAddOffice}
              className="px-5 py-4 bg-slate-50/70 border-b border-slate-200 space-y-3"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                <input
                  type="text"
                  required
                  value={officeName}
                  onChange={(e) => setOfficeName(e.target.value)}
                  placeholder="Office name"
                  aria-label="Office name"
                  className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
                <input
                  type="text"
                  required
                  value={officeAddress}
                  onChange={(e) => setOfficeAddress(e.target.value)}
                  placeholder="Street address"
                  aria-label="Street address"
                  className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
                <input
                  type="number"
                  step="any"
                  required
                  value={officeLat}
                  onChange={(e) => setOfficeLat(e.target.value)}
                  placeholder="Latitude"
                  aria-label="Latitude"
                  className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-sm font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
                <input
                  type="number"
                  step="any"
                  required
                  value={officeLng}
                  onChange={(e) => setOfficeLng(e.target.value)}
                  placeholder="Longitude"
                  aria-label="Longitude"
                  className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-sm font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
                <input
                  type="number"
                  min={25}
                  max={10000}
                  required
                  value={officeRadius}
                  onChange={(e) => setOfficeRadius(e.target.value)}
                  placeholder="Radius (m)"
                  aria-label="Geofence radius in meters"
                  className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-sm font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              {officeError && (
                <p role="alert" className="text-xs text-rose-700">
                  {officeError}
                </p>
              )}

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowAddOffice(false)}
                  className="h-9 px-3.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={officeSaving}
                  className="h-9 px-4 rounded-lg bg-[#1D4ED8] hover:bg-blue-800 text-white text-xs font-medium disabled:opacity-60"
                >
                  {officeSaving ? 'Saving...' : 'Save Office'}
                </button>
              </div>
            </form>
          )}

          <ul className="divide-y divide-slate-100">
            {offices.map((office) => (
              <li
                key={office.id}
                className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-sm"
              >
                <div className="min-w-0">
                  <p className="font-medium text-slate-900">{office.name}</p>
                  <p className="text-xs text-slate-500 truncate">{office.address}</p>
                </div>
                <p className="text-xs font-mono text-slate-500 tabular-nums whitespace-nowrap">
                  {office.latitude.toFixed(4)}, {office.longitude.toFixed(4)} · {office.radiusMeters}m radius
                </p>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
