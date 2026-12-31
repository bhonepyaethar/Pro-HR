import { formatApproverTypeLabel } from '../../shared/rules.ts';
import type { ApproverOption } from '../../shared/types.ts';

interface ApproverSelectFieldProps {
  id: string;
  value: string;
  onChange: (nextId: string) => void;
  approvers: ApproverOption[];
  disabled?: boolean;
}

export function ApproverSelectField({
  id,
  value,
  onChange,
  approvers,
  disabled = false,
}: ApproverSelectFieldProps) {
  const departmentManagers = approvers.filter(
    (a) => a.approverType === 'DEPARTMENT_MANAGER'
  );
  const hrManagers = approvers.filter((a) => a.approverType === 'HR_MANAGER');
  const selected = approvers.find((a) => a.id === value) ?? null;

  return (
    <div>
      <label htmlFor={id} className="block text-sm font-medium text-slate-700 mb-1.5">
        Approval person
      </label>
      <select
        id={id}
        required
        value={value}
        disabled={disabled || approvers.length === 0}
        onChange={(e) => onChange(e.target.value)}
        className="w-full h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600 disabled:bg-slate-50 disabled:text-slate-500"
      >
        {approvers.length === 0 && (
          <option value="">No approvers available</option>
        )}
        {departmentManagers.length > 0 && (
          <optgroup label="Department Manager">
            {departmentManagers.map((person) => (
              <option key={person.id} value={person.id}>
                {person.name} — Department Manager
                {person.isDirectManager ? ' (Your manager)' : ''}
              </option>
            ))}
          </optgroup>
        )}
        {hrManagers.length > 0 && (
          <optgroup label="HR Manager">
            {hrManagers.map((person) => (
              <option key={person.id} value={person.id}>
                {person.name} — HR Manager
              </option>
            ))}
          </optgroup>
        )}
      </select>
      {selected && (
        <p className="mt-1.5 text-xs text-slate-500">
          Routed to {formatApproverTypeLabel(selected.approverType)} · {selected.jobTitle} ({selected.departmentName})
        </p>
      )}
    </div>
  );
}
