import { useState } from 'react';
import { Lock, Mail, MapPin, Phone, ShieldAlert, Calendar } from 'lucide-react';
import { Modal } from '../ui/Modal.tsx';
import { Avatar } from '../ui/Avatar.tsx';
import { EmploymentStatusText } from '../ui/StatusText.tsx';
import { api, ApiError } from '../../lib/api.ts';
import { formatRoleLabel, formatShortDate } from '../../shared/rules.ts';
import type { EmployeePublic, UserRole } from '../../shared/types.ts';

interface EmployeeDrawerProps {
  employee: EmployeePublic | null;
  actorRole: UserRole;
  onClose: () => void;
  onUpdated: (updated: EmployeePublic) => void;
}

export function EmployeeDrawer({
  employee,
  actorRole,
  onClose,
  onUpdated,
}: EmployeeDrawerProps) {
  const [roleSaving, setRoleSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!employee) return null;

  async function handleRoleChange(nextRole: UserRole) {
    if (!employee) return;
    setRoleSaving(true);
    setError(null);
    try {
      const { employee: updated } = await api.updateEmployeeRole(employee.id, nextRole);
      onUpdated(updated);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to update role.');
    } finally {
      setRoleSaving(false);
    }
  }

  return (
    <Modal
      open={Boolean(employee)}
      onClose={onClose}
      title={`${employee.firstName} ${employee.lastName}`}
      subtitle={`${employee.jobTitle} · ${employee.departmentName}`}
      maxWidthClass="max-w-xl"
    >
      <div className="space-y-6">
        {error && (
          <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-800">
            {error}
          </div>
        )}

        <div className="flex items-center gap-4">
          <Avatar
            firstName={employee.firstName}
            lastName={employee.lastName}
            src={employee.avatarUrl}
            size="xl"
          />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span className="font-mono text-xs text-slate-500">{employee.employeeCode}</span>
              <span aria-hidden="true" className="text-slate-300">·</span>
              <span className="text-xs font-medium text-slate-700">
                {formatRoleLabel(employee.role)}
              </span>
              <span aria-hidden="true" className="text-slate-300">·</span>
              <EmploymentStatusText status={employee.status} />
            </div>
            <p className="mt-1 text-sm text-slate-600">
              Reports to {employee.managerName ?? 'Executive Leadership'}
            </p>
          </div>
        </div>

        <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-4 border-t border-slate-200 text-sm">
          <div>
            <dt className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
              <Mail className="h-3.5 w-3.5" aria-hidden="true" />
              Work email
            </dt>
            <dd className="mt-1 text-slate-900 break-all">{employee.email}</dd>
          </div>
          <div>
            <dt className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
              <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
              Location
            </dt>
            <dd className="mt-1 text-slate-900">{employee.location}</dd>
          </div>
          <div>
            <dt className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
              <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
              Start date
            </dt>
            <dd className="mt-1 font-mono text-xs text-slate-900 tabular-nums">
              {formatShortDate(employee.hireDate)}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-medium text-slate-500">Department</dt>
            <dd className="mt-1 text-slate-900">{employee.departmentName}</dd>
          </div>
        </dl>

        {/* RBAC-scoped private information */}
        <section className="pt-4 border-t border-slate-200">
          <h3 className="text-sm font-semibold text-slate-900 mb-3">
            Personal & Emergency Contact
          </h3>
          {employee.canViewPrivate ? (
            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
              <div>
                <dt className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
                  <Phone className="h-3.5 w-3.5" aria-hidden="true" />
                  Phone
                </dt>
                <dd className="mt-1 font-mono text-xs text-slate-900 tabular-nums">
                  {employee.phone || 'Not provided'}
                </dd>
              </div>
              <div>
                <dt className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
                  <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                  Emergency contact
                </dt>
                <dd className="mt-1 text-slate-900">
                  {employee.emergencyContactName ? (
                    <>
                      {employee.emergencyContactName}
                      {employee.emergencyContactRelationship && (
                        <span className="text-slate-500">
                          {' '}
                          ({employee.emergencyContactRelationship})
                        </span>
                      )}
                    </>
                  ) : (
                    'Not provided'
                  )}
                </dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-xs font-medium text-slate-500">Emergency phone</dt>
                <dd className="mt-1 font-mono text-xs text-slate-900 tabular-nums">
                  {employee.emergencyContactPhone || 'Not provided'}
                </dd>
              </div>
            </dl>
          ) : (
            <div className="flex items-start gap-3 rounded-lg bg-slate-50 border border-slate-200 px-4 py-3 text-sm text-slate-600">
              <Lock className="h-4 w-4 text-slate-400 shrink-0 mt-0.5" aria-hidden="true" />
              <p>
                Personal phone and emergency contact details are restricted to{' '}
                {employee.firstName}, their direct manager, and HR Admins.
              </p>
            </div>
          )}
        </section>

        {/* Admin-only role control */}
        {actorRole === 'ADMIN' && (
          <section className="pt-4 border-t border-slate-200 flex items-center justify-between gap-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Access role</h3>
              <p className="text-xs text-slate-500">
                Determines directory visibility and approval authority.
              </p>
            </div>
            <label className="sr-only" htmlFor="drawer-role-select">
              Access role
            </label>
            <select
              id="drawer-role-select"
              value={employee.role}
              disabled={roleSaving}
              onChange={(e) => handleRoleChange(e.target.value as UserRole)}
              className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 disabled:opacity-60"
            >
              <option value="EMPLOYEE">Employee</option>
              <option value="MANAGER">Manager</option>
              <option value="ADMIN">Admin</option>
            </select>
          </section>
        )}
      </div>
    </Modal>
  );
}
