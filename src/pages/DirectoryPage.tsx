import { useEffect, useState } from 'react';
import { ChevronDown, Search, UserPlus } from 'lucide-react';
import { api, ApiError } from '../lib/api.ts';
import { Avatar } from '../components/ui/Avatar.tsx';
import { EmploymentStatusText } from '../components/ui/StatusText.tsx';
import { EmployeeDrawer } from '../components/directory/EmployeeDrawer.tsx';
import { AddEmployeeModal } from '../components/directory/AddEmployeeModal.tsx';
import { formatRoleLabel } from '../shared/rules.ts';
import type { Department, EmployeePublic, UserRole } from '../shared/types.ts';

interface DirectoryPageProps {
  actorRole: UserRole;
  departments: Department[];
  onRefreshDashboard: () => void;
}

export function DirectoryPage({
  actorRole,
  departments,
  onRefreshDashboard,
}: DirectoryPageProps) {
  const [employees, setEmployees] = useState<EmployeePublic[]>([]);
  const [search, setSearch] = useState('');
  const [departmentId, setDepartmentId] = useState('ALL');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<EmployeePublic | null>(null);
  const [showAddModal, setShowAddModal] = useState(false);

  async function loadEmployees(nextSearch: string, nextDept: string) {
    setLoading(true);
    setError(null);
    try {
      const data = await api.getEmployees({
        search: nextSearch,
        departmentId: nextDept,
      });
      setEmployees(data.employees);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load directory.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    const timer = window.setTimeout(() => {
      loadEmployees(search, departmentId);
    }, 150);
    return () => window.clearTimeout(timer);
  }, [search, departmentId]);

  const managerCandidates = employees.filter(
    (e) => e.role === 'ADMIN' || e.role === 'MANAGER'
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Company Directory
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            {employees.length} {employees.length === 1 ? 'person' : 'people'} matching your current filter
          </p>
        </div>

        {actorRole === 'ADMIN' && (
          <button
            type="button"
            onClick={() => setShowAddModal(true)}
            className="h-10 px-4 rounded-lg bg-[#1D4ED8] hover:bg-blue-800 text-white text-sm font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto"
          >
            <UserPlus className="h-4 w-4" aria-hidden="true" />
            Add Employee
          </button>
        )}
      </div>

      {/* Filter Toolbar */}
      <div className="flex flex-col md:flex-row md:items-center gap-3">
        <div className="relative flex-1 max-w-md">
          <Search
            className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <label htmlFor="directory-search" className="sr-only">
            Search employees
          </label>
          <input
            id="directory-search"
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name, title, email, or location..."
            className="w-full h-10 rounded-lg border border-slate-300 bg-white pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
          />
        </div>

        <div className="relative self-start sm:self-auto">
          <label htmlFor="directory-dept-filter" className="sr-only">
            Filter by department
          </label>
          <select
            id="directory-dept-filter"
            value={departmentId}
            onChange={(e) => setDepartmentId(e.target.value)}
            className="appearance-none h-10 rounded-lg border border-slate-300 bg-white pl-3.5 pr-9 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 min-w-[188px]"
          >
            <option value="ALL">All Departments</option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
          <ChevronDown
            className="h-4 w-4 text-slate-400 pointer-events-none absolute right-3 top-1/2 -translate-y-1/2"
            aria-hidden="true"
          />
        </div>
      </div>

      {error && (
        <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {error}
        </div>
      )}

      {/* High-density Directory Table */}
      <div className="rounded-xl bg-white border border-slate-200 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                <th className="py-3 px-5">Employee</th>
                <th className="py-3 px-4">Department</th>
                <th className="py-3 px-4">Location</th>
                <th className="py-3 px-4">Role</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-5 text-right">Profile</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {loading && employees.length === 0 ? (
                Array.from({ length: 5 }).map((_, idx) => (
                  <tr key={idx}>
                    <td colSpan={6} className="py-4 px-5">
                      <div className="h-6 rounded bg-slate-100 animate-pulse" />
                    </td>
                  </tr>
                ))
              ) : employees.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12 px-5 text-center text-slate-500">
                    No employees matched your search. Try clearing the filters.
                  </td>
                </tr>
              ) : (
                employees.map((emp) => (
                  <tr
                    key={emp.id}
                    className="hover:bg-slate-50/80 transition-colors"
                  >
                    <td className="py-3 px-5">
                      <div className="flex items-center gap-3 min-w-[220px]">
                        <Avatar
                          firstName={emp.firstName}
                          lastName={emp.lastName}
                          src={emp.avatarUrl}
                          size="md"
                          decorative
                        />
                        <div className="min-w-0">
                          <div className="font-medium text-slate-900 truncate">
                            {emp.firstName} {emp.lastName}
                          </div>
                          <div className="text-xs text-slate-500 truncate">
                            {emp.jobTitle}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-4 text-slate-700 whitespace-nowrap">
                      {emp.departmentName}
                    </td>
                    <td className="py-3 px-4 text-slate-600 whitespace-nowrap">
                      {emp.location}
                    </td>
                    <td className="py-3 px-4 text-slate-600 whitespace-nowrap">
                      {formatRoleLabel(emp.role)}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <EmploymentStatusText status={emp.status} />
                    </td>
                    <td className="py-3 px-5 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => setSelected(emp)}
                        aria-label={`View profile for ${emp.firstName} ${emp.lastName}`}
                        className="text-xs font-medium text-blue-700 hover:text-blue-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded px-2 py-1"
                      >
                        View
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <EmployeeDrawer
        employee={selected}
        actorRole={actorRole}
        onClose={() => setSelected(null)}
        onUpdated={(updated) => {
          setEmployees((prev) => prev.map((e) => (e.id === updated.id ? updated : e)));
          setSelected(updated);
          onRefreshDashboard();
        }}
      />

      <AddEmployeeModal
        open={showAddModal}
        onClose={() => setShowAddModal(false)}
        departments={departments}
        managers={managerCandidates}
        onCreated={() => {
          loadEmployees(search, departmentId);
          onRefreshDashboard();
        }}
      />
    </div>
  );
}
