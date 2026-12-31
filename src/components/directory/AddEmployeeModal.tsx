import { useState, type FormEvent } from 'react';
import { Modal } from '../ui/Modal.tsx';
import { api, ApiError } from '../../lib/api.ts';
import type { Department, EmployeePublic, UserRole } from '../../shared/types.ts';

interface AddEmployeeModalProps {
  open: boolean;
  onClose: () => void;
  departments: Department[];
  managers: EmployeePublic[];
  onCreated: (employee: EmployeePublic) => void;
}

export function AddEmployeeModal({
  open,
  onClose,
  departments,
  managers,
  onCreated,
}: AddEmployeeModalProps) {
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [jobTitle, setJobTitle] = useState('');
  const [departmentId, setDepartmentId] = useState(departments[0]?.id ?? '');
  const [managerId, setManagerId] = useState(managers[0]?.id ?? '');
  const [role, setRole] = useState<UserRole>('EMPLOYEE');
  const [location, setLocation] = useState('Remote, US');
  const [hireDate, setHireDate] = useState('2027-01-04');
  const [phone, setPhone] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const { employee } = await api.createEmployee({
        firstName,
        lastName,
        email,
        jobTitle,
        departmentId: departmentId || departments[0]?.id || '',
        managerId: managerId || null,
        role,
        location,
        hireDate,
        phone,
      });
      setFirstName('');
      setLastName('');
      setEmail('');
      setJobTitle('');
      setPhone('');
      onCreated(employee);
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to add employee.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Add employee"
      subtitle="Creates a directory profile and initializes annual leave balances."
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-800">
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div>
            <label htmlFor="add-emp-first" className="block text-sm font-medium text-slate-700 mb-1.5">
              First name
            </label>
            <input
              id="add-emp-first"
              required
              value={firstName}
              onChange={(e) => setFirstName(e.target.value)}
              className="w-full h-10 rounded-lg border border-slate-300 px-3 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
          <div>
            <label htmlFor="add-emp-last" className="block text-sm font-medium text-slate-700 mb-1.5">
              Last name
            </label>
            <input
              id="add-emp-last"
              required
              value={lastName}
              onChange={(e) => setLastName(e.target.value)}
              className="w-full h-10 rounded-lg border border-slate-300 px-3 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div>
            <label htmlFor="add-emp-email" className="block text-sm font-medium text-slate-700 mb-1.5">
              Work email
            </label>
            <input
              id="add-emp-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@prohr.demo"
              className="w-full h-10 rounded-lg border border-slate-300 px-3 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
          <div>
            <label htmlFor="add-emp-title" className="block text-sm font-medium text-slate-700 mb-1.5">
              Job title
            </label>
            <input
              id="add-emp-title"
              required
              value={jobTitle}
              onChange={(e) => setJobTitle(e.target.value)}
              placeholder="Software Engineer"
              className="w-full h-10 rounded-lg border border-slate-300 px-3 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div>
            <label htmlFor="add-emp-dept" className="block text-sm font-medium text-slate-700 mb-1.5">
              Department
            </label>
            <select
              id="add-emp-dept"
              value={departmentId || departments[0]?.id || ''}
              onChange={(e) => setDepartmentId(e.target.value)}
              className="w-full h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="add-emp-manager" className="block text-sm font-medium text-slate-700 mb-1.5">
              Manager
            </label>
            <select
              id="add-emp-manager"
              value={managerId}
              onChange={(e) => setManagerId(e.target.value)}
              className="w-full h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              <option value="">No direct manager</option>
              {managers.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.firstName} {m.lastName}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
          <div>
            <label htmlFor="add-emp-role" className="block text-sm font-medium text-slate-700 mb-1.5">
              Role
            </label>
            <select
              id="add-emp-role"
              value={role}
              onChange={(e) => setRole(e.target.value as UserRole)}
              className="w-full h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              <option value="EMPLOYEE">Employee</option>
              <option value="MANAGER">Manager</option>
              <option value="ADMIN">Admin</option>
            </select>
          </div>
          <div>
            <label htmlFor="add-emp-location" className="block text-sm font-medium text-slate-700 mb-1.5">
              Location
            </label>
            <input
              id="add-emp-location"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              className="w-full h-10 rounded-lg border border-slate-300 px-3 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
          <div>
            <label htmlFor="add-emp-hire" className="block text-sm font-medium text-slate-700 mb-1.5">
              Hire date
            </label>
            <input
              id="add-emp-hire"
              type="date"
              required
              value={hireDate}
              onChange={(e) => setHireDate(e.target.value)}
              className="w-full h-10 rounded-lg border border-slate-300 px-3 text-sm text-slate-900 font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
        </div>

        <div>
          <label htmlFor="add-emp-phone" className="block text-sm font-medium text-slate-700 mb-1.5">
            Phone (optional, encrypted at rest)
          </label>
          <input
            id="add-emp-phone"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="+1 (555) 010-0000"
            className="w-full h-10 rounded-lg border border-slate-300 px-3 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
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
            {submitting ? 'Adding...' : 'Add Employee'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
