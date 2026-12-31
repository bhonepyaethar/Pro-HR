export type UserRole = 'ADMIN' | 'MANAGER' | 'EMPLOYEE';
export type EmploymentStatus = 'ACTIVE' | 'ON_LEAVE' | 'TERMINATED';
export type LeaveType = 'VACATION' | 'SICK' | 'UNPAID' | 'OTHER';
export type LeaveStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELLED';
export type ApproverType = 'DEPARTMENT_MANAGER' | 'HR_MANAGER';
export type OvertimeStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELLED';

export interface ApproverOption {
  id: string;
  name: string;
  jobTitle: string;
  departmentName: string;
  role: UserRole;
  approverType: ApproverType;
  avatarUrl: string | null;
  isDirectManager: boolean;
}

export interface Department {
  id: string;
  name: string;
  createdAt: string;
}

export interface EmployeePublic {
  id: string;
  userId: string;
  employeeCode: string;
  email: string;
  role: UserRole;
  firstName: string;
  lastName: string;
  jobTitle: string;
  departmentId: string;
  departmentName: string;
  managerId: string | null;
  managerName: string | null;
  avatarUrl: string | null;
  hireDate: string;
  status: EmploymentStatus;
  location: string;
  // Private fields are included only when actor is ADMIN, self, or direct MANAGER
  canViewPrivate: boolean;
  phone?: string | null;
  emergencyContactName?: string | null;
  emergencyContactPhone?: string | null;
  emergencyContactRelationship?: string | null;
}

export interface LeaveBalance {
  id: string;
  employeeId: string;
  leaveType: LeaveType;
  year: number;
  allocatedDays: number;
  usedDays: number;
  pendingDays: number;
  availableDays: number;
}

export interface LeaveRequest {
  id: string;
  employeeId: string;
  employeeName: string;
  employeeTitle: string;
  employeeDepartment: string;
  employeeAvatarUrl: string | null;
  leaveType: LeaveType;
  startDate: string; // YYYY-MM-DD
  endDate: string;   // YYYY-MM-DD
  totalDays: number;
  notes: string;
  status: LeaveStatus;
  approverId: string | null;
  approverName: string | null;
  approverType: ApproverType | null;
  reviewedBy: string | null;
  reviewedByName: string | null;
  reviewNote: string | null;
  reviewedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface OvertimeRequest {
  id: string;
  employeeId: string;
  employeeName: string;
  employeeTitle: string;
  employeeDepartment: string;
  employeeAvatarUrl: string | null;
  workDate: string; // YYYY-MM-DD
  startTime: string; // HH:MM (24h)
  endTime: string; // HH:MM (24h)
  durationMinutes: number;
  notes: string;
  status: OvertimeStatus;
  approverId: string | null;
  approverName: string | null;
  approverType: ApproverType | null;
  reviewedBy: string | null;
  reviewedByName: string | null;
  reviewNote: string | null;
  reviewedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AuthSessionResponse {
  token: string;
  user: {
    userId: string;
    employeeId: string;
    email: string;
    role: UserRole;
  };
  profile: EmployeePublic;
}

export interface DashboardSummary {
  profile: EmployeePublic;
  balances: LeaveBalance[];
  upcomingLeaves: LeaveRequest[];
  recentRequests: LeaveRequest[];
  pendingApprovalsCount: number;
  pendingOvertimeApprovalsCount?: number;
  pendingApprovalsPreview: LeaveRequest[];
  teamStats?: {
    totalHeadcount: number;
    onLeaveToday: number;
    pendingRequests: number;
    directReportsCount: number;
  };
  activeShift: AttendanceRecord | null;
  todayMinutes: number;
}

export type AttendanceStatus = 'CLOCKED_IN' | 'COMPLETED';

export interface OfficeLocation {
  id: string;
  name: string;
  address: string;
  latitude: number;
  longitude: number;
  radiusMeters: number;
}

export interface AttendanceRecord {
  id: string;
  employeeId: string;
  employeeName: string;
  employeeTitle: string;
  employeeDepartment: string;
  employeeAvatarUrl: string | null;
  clockInAt: string; // ISO timestamp (server-authoritative)
  clockInLocationLabel: string;
  clockInLat: number | null;
  clockInLng: number | null;
  clockInDistanceMeters: number | null;
  clockInWithinZone: boolean;
  clockOutAt: string | null;
  clockOutLocationLabel: string | null;
  clockOutLat: number | null;
  clockOutLng: number | null;
  clockOutDistanceMeters: number | null;
  clockOutWithinZone: boolean | null;
  durationMinutes: number | null;
  status: AttendanceStatus;
  notes: string;
}

export interface AttendanceSummary {
  activeShift: AttendanceRecord | null;
  todayMinutes: number;
  weekMinutes: number;
  teamClockedInCount: number;
  records: AttendanceRecord[];
  officeLocations: OfficeLocation[];
}

export interface CreateOfficePayload {
  name: string;
  address: string;
  latitude: number;
  longitude: number;
  radiusMeters: number;
}

export interface ClockActionPayload {
  locationLabel: string;
  latitude: number | null;
  longitude: number | null;
  notes?: string;
}

export interface CreateEmployeePayload {
  firstName: string;
  lastName: string;
  email: string;
  jobTitle: string;
  departmentId: string;
  managerId: string | null;
  role: UserRole;
  location: string;
  hireDate: string;
  phone?: string;
}

export interface UpdateProfilePayload {
  phone?: string;
  location?: string;
  emergencyContactName?: string;
  emergencyContactPhone?: string;
  emergencyContactRelationship?: string;
  avatarUrl?: string | null;
}

export interface CreateLeaveRequestPayload {
  leaveType: LeaveType;
  startDate: string;
  endDate: string;
  notes: string;
  approverId?: string;
}

export interface LeaveDecisionPayload {
  decision: 'APPROVED' | 'REJECTED';
  reviewNote?: string;
}

export interface CreateOvertimeRequestPayload {
  workDate: string;
  startTime: string;
  endTime: string;
  notes: string;
  approverId?: string;
}

export interface OvertimeDecisionPayload {
  decision: 'APPROVED' | 'REJECTED';
  reviewNote?: string;
}
