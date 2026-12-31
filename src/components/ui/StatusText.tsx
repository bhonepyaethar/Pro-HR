import type { LeaveStatus, EmploymentStatus } from '../../shared/types.ts';
import { CheckCircle2, Clock, XCircle, Ban } from 'lucide-react';

export function LeaveStatusText({ status }: { status: LeaveStatus }) {
  switch (status) {
    case 'APPROVED':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 whitespace-nowrap">
          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          Approved
        </span>
      );
    case 'PENDING':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 whitespace-nowrap">
          <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          Pending
        </span>
      );
    case 'REJECTED':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-rose-700 whitespace-nowrap">
          <XCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          Rejected
        </span>
      );
    case 'CANCELLED':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 whitespace-nowrap">
          <Ban className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          Cancelled
        </span>
      );
  }
}

export function EmploymentStatusText({ status }: { status: EmploymentStatus }) {
  switch (status) {
    case 'ACTIVE':
      return <span className="text-xs font-medium text-emerald-700 whitespace-nowrap">Active</span>;
    case 'ON_LEAVE':
      return <span className="text-xs font-medium text-amber-700 whitespace-nowrap">On Leave</span>;
    case 'TERMINATED':
      return <span className="text-xs font-medium text-slate-500 whitespace-nowrap">Inactive</span>;
  }
}
