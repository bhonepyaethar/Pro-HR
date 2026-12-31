import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { Camera, Check, Plus, Trash2 } from 'lucide-react';
import { api, ApiError } from '../lib/api.ts';
import { processAvatarFile } from '../lib/avatar.ts';
import { Avatar } from '../components/ui/Avatar.tsx';
import { formatRoleLabel, formatShortDate } from '../shared/rules.ts';
import type { Department, EmployeePublic } from '../shared/types.ts';

interface ProfilePageProps {
  profile: EmployeePublic;
  departments: Department[];
  onProfileUpdated: (profile: EmployeePublic) => void;
  onDepartmentAdded: (department: Department) => void;
}

export function ProfilePage({
  profile,
  departments,
  onProfileUpdated,
  onDepartmentAdded,
}: ProfilePageProps) {
  const [phone, setPhone] = useState(profile.phone ?? '');
  const [location, setLocation] = useState(profile.location ?? '');
  const [emergencyName, setEmergencyName] = useState(profile.emergencyContactName ?? '');
  const [emergencyPhone, setEmergencyPhone] = useState(profile.emergencyContactPhone ?? '');
  const [emergencyRel, setEmergencyRel] = useState(
    profile.emergencyContactRelationship ?? ''
  );
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [newDeptName, setNewDeptName] = useState('');
  const [deptError, setDeptError] = useState<string | null>(null);
  const [deptSaving, setDeptSaving] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [photoSaved, setPhotoSaved] = useState<string | null>(null);

  useEffect(() => {
    setPhone(profile.phone ?? '');
    setLocation(profile.location ?? '');
    setEmergencyName(profile.emergencyContactName ?? '');
    setEmergencyPhone(profile.emergencyContactPhone ?? '');
    setEmergencyRel(profile.emergencyContactRelationship ?? '');
  }, [profile]);

  async function handleSaveProfile(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setSaved(false);
    setError(null);
    try {
      const { employee } = await api.updateProfile(profile.id, {
        phone,
        location,
        emergencyContactName: emergencyName,
        emergencyContactPhone: emergencyPhone,
        emergencyContactRelationship: emergencyRel,
      });
      onProfileUpdated(employee);
      setSaved(true);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to save profile.');
    } finally {
      setSaving(false);
    }
  }

  async function handleAddDepartment(e: FormEvent) {
    e.preventDefault();
    if (!newDeptName.trim()) return;
    setDeptSaving(true);
    setDeptError(null);
    try {
      const { department } = await api.createDepartment(newDeptName);
      onDepartmentAdded(department);
      setNewDeptName('');
    } catch (err) {
      setDeptError(err instanceof ApiError ? err.message : 'Unable to add department.');
    } finally {
      setDeptSaving(false);
    }
  }

  async function handlePhotoSelected(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    // Reset input so re-selecting the same file still fires onChange
    e.target.value = '';
    if (!file) return;

    setPhotoError(null);
    setPhotoSaved(null);
    setPhotoBusy(true);
    try {
      const dataUrl = await processAvatarFile(file);
      const { employee } = await api.updateProfile(profile.id, { avatarUrl: dataUrl });
      onProfileUpdated(employee);
      setPhotoSaved('Profile photo updated.');
    } catch (err) {
      if (err instanceof ApiError) {
        setPhotoError(err.message);
      } else if (err instanceof Error) {
        setPhotoError(err.message);
      } else {
        setPhotoError('Unable to update profile photo.');
      }
    } finally {
      setPhotoBusy(false);
    }
  }

  async function handleRemovePhoto() {
    setPhotoError(null);
    setPhotoSaved(null);
    setPhotoBusy(true);
    try {
      const { employee } = await api.updateProfile(profile.id, { avatarUrl: null });
      onProfileUpdated(employee);
      setPhotoSaved('Profile photo removed.');
    } catch (err) {
      setPhotoError(
        err instanceof ApiError ? err.message : 'Unable to remove profile photo.'
      );
    } finally {
      setPhotoBusy(false);
    }
  }

  return (
    <div className="space-y-8 max-w-3xl">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
          My Profile
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Update your personal contact information and emergency contact details.
        </p>
      </div>

      {/* Read-only HR summary + Profile Photo Controls */}
      <section className="rounded-xl bg-white border border-slate-200 p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center gap-5">
          <Avatar
            firstName={profile.firstName}
            lastName={profile.lastName}
            src={profile.avatarUrl}
            size="xl"
          />
          <div className="min-w-0 flex-1">
            <h2 className="text-lg font-semibold text-slate-900">
              {profile.firstName} {profile.lastName}
            </h2>
            <p className="text-sm text-slate-600">
              {profile.jobTitle} · {profile.departmentName}
            </p>
            <p className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
              {profile.employeeCode} · {formatRoleLabel(profile.role)} · Hired {formatShortDate(profile.hireDate)}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={handlePhotoSelected}
              className="hidden"
              tabIndex={-1}
              aria-hidden="true"
              id="profile-photo-input"
            />
            <button
              type="button"
              disabled={photoBusy}
              onClick={() => fileInputRef.current?.click()}
              className="h-9 px-3.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 inline-flex items-center gap-1.5 transition-colors disabled:opacity-60 whitespace-nowrap"
            >
              <Camera className="h-3.5 w-3.5" aria-hidden="true" />
              {photoBusy ? 'Uploading...' : 'Change photo'}
            </button>
            {profile.avatarUrl && (
              <button
                type="button"
                disabled={photoBusy}
                onClick={handleRemovePhoto}
                className="h-9 px-3 rounded-lg text-xs font-medium text-rose-700 hover:bg-rose-50 inline-flex items-center gap-1 transition-colors disabled:opacity-60 whitespace-nowrap"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                Remove
              </button>
            )}
          </div>
        </div>

        <p className="text-xs text-slate-500">
          JPG, PNG, or WebP up to 5 MB. Photos are automatically cropped to a square.
        </p>

        {photoError && (
          <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs text-rose-800">
            {photoError}
          </div>
        )}
        {photoSaved && (
          <div role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs text-emerald-800 flex items-center gap-1.5">
            <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            {photoSaved}
          </div>
        )}
      </section>

      {/* Editable self-service form */}
      <form
        onSubmit={handleSaveProfile}
        className="rounded-xl bg-white border border-slate-200 p-6 space-y-5"
      >
        <div className="border-b border-slate-200 pb-3">
          <h2 className="text-base font-semibold text-slate-900">
            Personal & Emergency Details
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Phone numbers are encrypted on the server and visible only to you, your direct manager, and Admins.
          </p>
        </div>

        {error && (
          <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-800">
            {error}
          </div>
        )}
        {saved && (
          <div role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-800 flex items-center gap-2">
            <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
            Profile changes saved.
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="prof-phone" className="block text-sm font-medium text-slate-700 mb-1.5">
              Personal phone
            </label>
            <input
              id="prof-phone"
              type="tel"
              value={phone}
              onChange={(e) => {
                setPhone(e.target.value);
                setSaved(false);
              }}
              placeholder="+1 (415) 555-0100"
              className="w-full h-10 rounded-lg border border-slate-300 px-3 text-sm text-slate-900 font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
          <div>
            <label htmlFor="prof-location" className="block text-sm font-medium text-slate-700 mb-1.5">
              Work location
            </label>
            <input
              id="prof-location"
              type="text"
              value={location}
              onChange={(e) => {
                setLocation(e.target.value);
                setSaved(false);
              }}
              className="w-full h-10 rounded-lg border border-slate-300 px-3 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 border-t border-slate-100">
          <div>
            <label htmlFor="prof-emg-name" className="block text-sm font-medium text-slate-700 mb-1.5">
              Emergency contact name
            </label>
            <input
              id="prof-emg-name"
              type="text"
              value={emergencyName}
              onChange={(e) => {
                setEmergencyName(e.target.value);
                setSaved(false);
              }}
              className="w-full h-10 rounded-lg border border-slate-300 px-3 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
          <div>
            <label htmlFor="prof-emg-rel" className="block text-sm font-medium text-slate-700 mb-1.5">
              Relationship
            </label>
            <input
              id="prof-emg-rel"
              type="text"
              value={emergencyRel}
              onChange={(e) => {
                setEmergencyRel(e.target.value);
                setSaved(false);
              }}
              placeholder="Spouse, Parent..."
              className="w-full h-10 rounded-lg border border-slate-300 px-3 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
          <div>
            <label htmlFor="prof-emg-phone" className="block text-sm font-medium text-slate-700 mb-1.5">
              Emergency phone
            </label>
            <input
              id="prof-emg-phone"
              type="tel"
              value={emergencyPhone}
              onChange={(e) => {
                setEmergencyPhone(e.target.value);
                setSaved(false);
              }}
              placeholder="+1 (415) 555-0199"
              className="w-full h-10 rounded-lg border border-slate-300 px-3 text-sm text-slate-900 font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
        </div>

        <div className="flex justify-end pt-2">
          <button
            type="submit"
            disabled={saving}
            className="h-10 px-5 rounded-lg bg-[#1D4ED8] hover:bg-blue-800 text-white text-sm font-medium transition-colors disabled:opacity-60"
          >
            {saving ? 'Saving...' : 'Save Changes'}
          </button>
        </div>
      </form>

      {/* Admin Organization Departments Section */}
      {profile.role === 'ADMIN' && (
        <section className="rounded-xl bg-white border border-slate-200 p-6 space-y-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Departments</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Manage the departments shown in the company directory.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-slate-700">
            {departments.map((d, i) => (
              <span key={d.id}>
                {d.name}
                {i < departments.length - 1 && (
                  <span className="ml-3 text-slate-300" aria-hidden="true">·</span>
                )}
              </span>
            ))}
          </div>
          {deptError && (
            <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2 text-sm text-rose-800">
              {deptError}
            </div>
          )}
          <form onSubmit={handleAddDepartment} className="flex items-center gap-2.5 pt-2">
            <label htmlFor="new-dept-name" className="sr-only">
              New department name
            </label>
            <input
              id="new-dept-name"
              type="text"
              value={newDeptName}
              onChange={(e) => setNewDeptName(e.target.value)}
              placeholder="New department name (e.g., Finance)"
              className="flex-1 h-10 rounded-lg border border-slate-300 px-3 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
            <button
              type="submit"
              disabled={deptSaving || !newDeptName.trim()}
              className="h-10 px-4 rounded-lg border border-slate-200 bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium inline-flex items-center gap-1.5 transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Add
            </button>
          </form>
        </section>
      )}
    </div>
  );
}
