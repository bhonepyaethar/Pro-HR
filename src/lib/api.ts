import type {
  ApproverOption,
  AttendanceRecord,
  AttendanceSummary,
  AuthSessionResponse,
  ClockActionPayload,
  CreateEmployeePayload,
  CreateLeaveRequestPayload,
  CreateOfficePayload,
  CreateOvertimeRequestPayload,
  DashboardSummary,
  Department,
  EmployeePublic,
  LeaveBalance,
  LeaveDecisionPayload,
  LeaveRequest,
  OfficeLocation,
  OvertimeDecisionPayload,
  OvertimeRequest,
  UpdateProfilePayload,
  UserRole,
} from '../shared/types.ts';

// Keep access token strictly in JS memory — never in localStorage or sessionStorage.
let inMemoryToken: string | null = null;

export function setAccessToken(token: string | null): void {
  inMemoryToken = token;
}

export function getAccessToken(): string | null {
  return inMemoryToken;
}

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function request<T>(url: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (inMemoryToken) {
    headers.set('Authorization', `Bearer ${inMemoryToken}`);
  }
  if (typeof init.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const response = await fetch(url, { ...init, headers });
  const contentType = response.headers.get('content-type') ?? '';
  const data = contentType.includes('application/json') ? await response.json() : null;

  if (!response.ok) {
    const message =
      data && typeof data.error === 'string'
        ? data.error
        : `Request failed (${response.status})`;
    throw new ApiError(response.status, message);
  }
  return data as T;
}

export const api = {
  async demoSignIn(role: UserRole): Promise<AuthSessionResponse> {
    return request<AuthSessionResponse>('/api/auth/demo', {
      method: 'POST',
      body: JSON.stringify({ role }),
    });
  },

  async login(email: string, password: string): Promise<AuthSessionResponse> {
    return request<AuthSessionResponse>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
  },

  async register(payload: {
    firstName: string;
    lastName: string;
    email: string;
    password: string;
    jobTitle?: string;
    departmentId?: string;
  }): Promise<AuthSessionResponse> {
    return request<AuthSessionResponse>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async getDashboard(): Promise<DashboardSummary> {
    return request<DashboardSummary>('/api/dashboard');
  },

  async getDepartments(): Promise<{ departments: Department[] }> {
    return request<{ departments: Department[] }>('/api/departments');
  },

  async createDepartment(name: string): Promise<{ department: Department }> {
    return request<{ department: Department }>('/api/departments', {
      method: 'POST',
      body: JSON.stringify({ name }),
    });
  },

  async getEmployees(params?: {
    search?: string;
    departmentId?: string;
  }): Promise<{ employees: EmployeePublic[] }> {
    const qs = new URLSearchParams();
    if (params?.search) qs.set('search', params.search);
    if (params?.departmentId && params.departmentId !== 'ALL') {
      qs.set('departmentId', params.departmentId);
    }
    const query = qs.toString();
    return request<{ employees: EmployeePublic[] }>(
      `/api/employees${query ? `?${query}` : ''}`
    );
  },

  async getEmployee(employeeId: string): Promise<{ employee: EmployeePublic }> {
    return request<{ employee: EmployeePublic }>(
      `/api/employees/${encodeURIComponent(employeeId)}`
    );
  },

  async createEmployee(
    payload: CreateEmployeePayload
  ): Promise<{ employee: EmployeePublic }> {
    return request<{ employee: EmployeePublic }>('/api/employees', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async updateProfile(
    employeeId: string,
    payload: UpdateProfilePayload
  ): Promise<{ employee: EmployeePublic }> {
    return request<{ employee: EmployeePublic }>(
      `/api/employees/${encodeURIComponent(employeeId)}/profile`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }
    );
  },

  async updateEmployeeRole(
    employeeId: string,
    role: UserRole
  ): Promise<{ employee: EmployeePublic }> {
    return request<{ employee: EmployeePublic }>(
      `/api/employees/${encodeURIComponent(employeeId)}/role`,
      {
        method: 'PATCH',
        body: JSON.stringify({ role }),
      }
    );
  },

  async getMyLeaves(): Promise<{ requests: LeaveRequest[]; balances: LeaveBalance[] }> {
    return request<{ requests: LeaveRequest[]; balances: LeaveBalance[] }>(
      '/api/leaves/mine'
    );
  },

  async getApprovalQueue(): Promise<{ requests: LeaveRequest[] }> {
    return request<{ requests: LeaveRequest[] }>('/api/leaves/approvals');
  },

  async createLeaveRequest(
    payload: CreateLeaveRequestPayload
  ): Promise<{ request: LeaveRequest; balances: LeaveBalance[] }> {
    return request<{ request: LeaveRequest; balances: LeaveBalance[] }>('/api/leaves', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async cancelLeaveRequest(
    requestId: string
  ): Promise<{ request: LeaveRequest; balances: LeaveBalance[] }> {
    return request<{ request: LeaveRequest; balances: LeaveBalance[] }>(
      `/api/leaves/${encodeURIComponent(requestId)}/cancel`,
      { method: 'POST' }
    );
  },

  async decideLeaveRequest(
    requestId: string,
    payload: LeaveDecisionPayload
  ): Promise<{ request: LeaveRequest }> {
    return request<{ request: LeaveRequest }>(
      `/api/leaves/${encodeURIComponent(requestId)}/decision`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }
    );
  },

  async getApprovers(): Promise<{ approvers: ApproverOption[] }> {
    return request<{ approvers: ApproverOption[] }>('/api/approvers');
  },

  async getMyOvertime(): Promise<{ requests: OvertimeRequest[] }> {
    return request<{ requests: OvertimeRequest[] }>('/api/overtime/mine');
  },

  async getOvertimeApprovalQueue(): Promise<{ requests: OvertimeRequest[] }> {
    return request<{ requests: OvertimeRequest[] }>('/api/overtime/approvals');
  },

  async createOvertimeRequest(
    payload: CreateOvertimeRequestPayload
  ): Promise<{ request: OvertimeRequest }> {
    return request<{ request: OvertimeRequest }>('/api/overtime', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async cancelOvertimeRequest(
    requestId: string
  ): Promise<{ request: OvertimeRequest }> {
    return request<{ request: OvertimeRequest }>(
      `/api/overtime/${encodeURIComponent(requestId)}/cancel`,
      { method: 'POST' }
    );
  },

  async decideOvertimeRequest(
    requestId: string,
    payload: OvertimeDecisionPayload
  ): Promise<{ request: OvertimeRequest }> {
    return request<{ request: OvertimeRequest }>(
      `/api/overtime/${encodeURIComponent(requestId)}/decision`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }
    );
  },

  async getAttendance(params?: {
    scope?: 'mine' | 'team';
    search?: string;
    todayOnly?: boolean;
  }): Promise<AttendanceSummary> {
    const qs = new URLSearchParams();
    if (params?.scope) qs.set('scope', params.scope);
    if (params?.search) qs.set('search', params.search);
    if (params?.todayOnly) qs.set('todayOnly', 'true');
    const query = qs.toString();
    return request<AttendanceSummary>(
      `/api/attendance${query ? `?${query}` : ''}`
    );
  },

  async clockIn(
    payload: ClockActionPayload
  ): Promise<{ record: AttendanceRecord }> {
    return request<{ record: AttendanceRecord }>('/api/attendance/clock-in', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async clockOut(
    payload: ClockActionPayload
  ): Promise<{ record: AttendanceRecord }> {
    return request<{ record: AttendanceRecord }>('/api/attendance/clock-out', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async createOffice(
    payload: CreateOfficePayload
  ): Promise<{ office: OfficeLocation }> {
    return request<{ office: OfficeLocation }>('/api/attendance/offices', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
};
