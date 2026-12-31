import crypto from 'node:crypto';
import type {
  ApproverOption,
  ApproverType,
  AttendanceRecord,
  AttendanceStatus,
  AttendanceSummary,
  ClockActionPayload,
  CreateEmployeePayload,
  CreateOfficePayload,
  DashboardSummary,
  Department,
  EmployeePublic,
  EmploymentStatus,
  LeaveBalance,
  LeaveRequest,
  LeaveStatus,
  LeaveType,
  OfficeLocation,
  OvertimeRequest,
  OvertimeStatus,
  UpdateProfilePayload,
  UserRole,
} from '../shared/types.ts';
import {
  calculateAvailableDays,
  canAccessPrivateEmployeeData,
  canDecideLeaveRequest,
  isSafeAvatarUrl,
  isValidEmail,
  isValidIsoDate,
  roleToApproverType,
  validateLeaveRequest,
} from '../shared/rules.ts';
import {
  canDecideOvertimeRequest,
  validateOvertimeRequest,
} from '../shared/overtime.ts';
import {
  calculateShiftMinutes,
  evaluateLocationZone,
  isValidCoordinates,
} from '../shared/attendance.ts';
import { decryptField, encryptField, hashPassword } from './lib/crypto.ts';

interface UserRecord {
  id: string;
  email: string;
  passwordHash: string;
  role: UserRole;
  isActive: boolean;
  isDemoAccount: boolean;
  lastLoginAt: string | null;
  createdAt: string;
}

interface EmployeeRecord {
  id: string;
  userId: string;
  employeeCode: string;
  firstName: string;
  lastName: string;
  jobTitle: string;
  departmentId: string;
  managerId: string | null;
  location: string;
  avatarUrl: string | null;
  hireDate: string;
  status: EmploymentStatus;
  phoneEnc: string | null;
  emergencyContactName: string | null;
  emergencyContactPhoneEnc: string | null;
  emergencyContactRelationship: string | null;
  createdAt: string;
  updatedAt: string;
}

interface LeaveBalanceRecord {
  id: string;
  employeeId: string;
  leaveType: LeaveType;
  year: number;
  allocatedDays: number;
  usedDays: number;
  pendingDays: number;
}

interface LeaveRequestRecord {
  id: string;
  employeeId: string;
  leaveType: LeaveType;
  startDate: string;
  endDate: string;
  totalDays: number;
  notes: string;
  status: LeaveStatus;
  approverId: string | null;
  approverType: ApproverType | null;
  reviewedBy: string | null;
  reviewNote: string | null;
  reviewedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

interface OvertimeRequestRecord {
  id: string;
  employeeId: string;
  workDate: string;
  startTime: string;
  endTime: string;
  durationMinutes: number;
  notes: string;
  status: OvertimeStatus;
  approverId: string | null;
  approverType: ApproverType | null;
  reviewedBy: string | null;
  reviewNote: string | null;
  reviewedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

interface AttendanceRecordInternal {
  id: string;
  employeeId: string;
  clockInAt: string;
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

const DEFAULT_ALLOCATIONS: Record<LeaveType, number> = {
  VACATION: 20,
  SICK: 10,
  UNPAID: 30,
  OTHER: 5,
};

const ACTIVE_YEARS = [2026, 2027];

export class DomainError extends Error {
  statusCode: number;
  constructor(statusCode: number, message: string) {
    super(message);
    this.statusCode = statusCode;
  }
}

class ProHrStore {
  private departments = new Map<string, Department>();
  private users = new Map<string, UserRecord>();
  private employees = new Map<string, EmployeeRecord>();
  private leaveBalances = new Map<string, LeaveBalanceRecord>();
  private leaveRequests = new Map<string, LeaveRequestRecord>();
  private overtimeRequests = new Map<string, OvertimeRequestRecord>();
  private officeLocations = new Map<string, OfficeLocation>();
  private attendanceRecords = new Map<string, AttendanceRecordInternal>();
  private employeeCounter = 109;
  private seeded = false;

  async init(): Promise<void> {
    if (this.seeded) return;
    this.seeded = true;

    const now = new Date().toISOString();

    const deptDefs: Department[] = [
      { id: 'dept-people', name: 'People & HR', createdAt: now },
      { id: 'dept-eng', name: 'Engineering', createdAt: now },
      { id: 'dept-design', name: 'Product Design', createdAt: now },
      { id: 'dept-ops', name: 'Operations', createdAt: now },
      { id: 'dept-sales', name: 'Revenue', createdAt: now },
    ];
    for (const d of deptDefs) this.departments.set(d.id, d);

    // Seed demo accounts with non-loginable random boot hashes (access via /api/auth/demo);
    // custom registered accounts use real user-supplied passwords hashed with scrypt.
    const demoBootHash = await hashPassword(crypto.randomBytes(24).toString('hex'));

    const people: Array<{
      userId: string;
      empId: string;
      code: string;
      email: string;
      role: UserRole;
      firstName: string;
      lastName: string;
      jobTitle: string;
      departmentId: string;
      managerId: string | null;
      location: string;
      hireDate: string;
      status: EmploymentStatus;
      avatarUrl: string | null;
      phone: string;
      emergencyName: string;
      emergencyPhone: string;
      emergencyRel: string;
    }> = [
      {
        userId: 'usr-maya',
        empId: 'emp-maya',
        code: 'PHR-101',
        email: 'maya.lin@prohr.demo',
        role: 'ADMIN',
        firstName: 'Maya',
        lastName: 'Lin',
        jobTitle: 'VP of People',
        departmentId: 'dept-people',
        managerId: null,
        location: 'San Francisco, CA',
        hireDate: '2022-03-14',
        status: 'ACTIVE',
        avatarUrl: '/src/assets/images/avatar_maya_lin_1798724998977.jpg',
        phone: '+1 (415) 555-0142',
        emergencyName: 'Daniel Lin',
        emergencyPhone: '+1 (415) 555-0198',
        emergencyRel: 'Spouse',
      },
      {
        userId: 'usr-david',
        empId: 'emp-david',
        code: 'PHR-102',
        email: 'david.chen@prohr.demo',
        role: 'MANAGER',
        firstName: 'David',
        lastName: 'Chen',
        jobTitle: 'Engineering Manager',
        departmentId: 'dept-eng',
        managerId: 'emp-maya',
        location: 'Seattle, WA',
        hireDate: '2022-08-01',
        status: 'ACTIVE',
        avatarUrl: '/src/assets/images/avatar_david_chen_1798724998801.jpg',
        phone: '+1 (206) 555-0174',
        emergencyName: 'Grace Chen',
        emergencyPhone: '+1 (206) 555-0122',
        emergencyRel: 'Sister',
      },
      {
        userId: 'usr-sarah',
        empId: 'emp-sarah',
        code: 'PHR-103',
        email: 'sarah.jenkins@prohr.demo',
        role: 'EMPLOYEE',
        firstName: 'Sarah',
        lastName: 'Jenkins',
        jobTitle: 'Senior Product Designer',
        departmentId: 'dept-design',
        managerId: 'emp-david',
        location: 'Austin, TX',
        hireDate: '2023-02-20',
        status: 'ACTIVE',
        avatarUrl: '/src/assets/images/avatar_sarah_jenkins_1798724998716.jpg',
        phone: '+1 (512) 555-0161',
        emergencyName: 'Mark Jenkins',
        emergencyPhone: '+1 (512) 555-0109',
        emergencyRel: 'Partner',
      },
      {
        userId: 'usr-marcus',
        empId: 'emp-marcus',
        code: 'PHR-104',
        email: 'marcus.cole@prohr.demo',
        role: 'EMPLOYEE',
        firstName: 'Marcus',
        lastName: 'Cole',
        jobTitle: 'Senior Frontend Engineer',
        departmentId: 'dept-eng',
        managerId: 'emp-david',
        location: 'Chicago, IL',
        hireDate: '2023-06-12',
        status: 'ACTIVE',
        avatarUrl: '/src/assets/images/avatar_marcus_cole_1798724999628.jpg',
        phone: '+1 (312) 555-0185',
        emergencyName: 'Tanya Cole',
        emergencyPhone: '+1 (312) 555-0133',
        emergencyRel: 'Mother',
      },
      {
        userId: 'usr-priya',
        empId: 'emp-priya',
        code: 'PHR-105',
        email: 'priya.patel@prohr.demo',
        role: 'EMPLOYEE',
        firstName: 'Priya',
        lastName: 'Patel',
        jobTitle: 'Staff Backend Engineer',
        departmentId: 'dept-eng',
        managerId: 'emp-david',
        location: 'New York, NY',
        hireDate: '2024-01-15',
        status: 'ACTIVE',
        avatarUrl: '/src/assets/images/avatar_priya_patel_1798725000494.jpg',
        phone: '+1 (212) 555-0156',
        emergencyName: 'Rohan Patel',
        emergencyPhone: '+1 (212) 555-0148',
        emergencyRel: 'Brother',
      },
      {
        userId: 'usr-elena',
        empId: 'emp-elena',
        code: 'PHR-106',
        email: 'elena.rodriguez@prohr.demo',
        role: 'MANAGER',
        firstName: 'Elena',
        lastName: 'Rodriguez',
        jobTitle: 'Operations Lead',
        departmentId: 'dept-ops',
        managerId: 'emp-maya',
        location: 'Denver, CO',
        hireDate: '2023-09-05',
        status: 'ACTIVE',
        avatarUrl: '/src/assets/images/avatar_elena_rodriguez_1798725000674.jpg',
        phone: '+1 (303) 555-0191',
        emergencyName: 'Carlos Rodriguez',
        emergencyPhone: '+1 (303) 555-0117',
        emergencyRel: 'Father',
      },
      {
        userId: 'usr-liam',
        empId: 'emp-liam',
        code: 'PHR-107',
        email: 'liam.oconnor@prohr.demo',
        role: 'EMPLOYEE',
        firstName: 'Liam',
        lastName: "O'Connor",
        jobTitle: 'Account Executive',
        departmentId: 'dept-sales',
        managerId: 'emp-elena',
        location: 'Boston, MA',
        hireDate: '2024-05-06',
        status: 'ACTIVE',
        avatarUrl: null,
        phone: '+1 (617) 555-0139',
        emergencyName: 'Claire O’Connor',
        emergencyPhone: '+1 (617) 555-0172',
        emergencyRel: 'Spouse',
      },
      {
        userId: 'usr-hana',
        empId: 'emp-hana',
        code: 'PHR-108',
        email: 'hana.sato@prohr.demo',
        role: 'EMPLOYEE',
        firstName: 'Hana',
        lastName: 'Sato',
        jobTitle: 'People Operations Specialist',
        departmentId: 'dept-people',
        managerId: 'emp-maya',
        location: 'Portland, OR',
        hireDate: '2025-01-20',
        status: 'ACTIVE',
        avatarUrl: null,
        phone: '+1 (503) 555-0188',
        emergencyName: 'Kenji Sato',
        emergencyPhone: '+1 (503) 555-0144',
        emergencyRel: 'Brother',
      },
    ];

    for (const p of people) {
      this.users.set(p.userId, {
        id: p.userId,
        email: p.email,
        passwordHash: demoBootHash,
        role: p.role,
        isActive: true,
        isDemoAccount: true,
        lastLoginAt: null,
        createdAt: now,
      });

      this.employees.set(p.empId, {
        id: p.empId,
        userId: p.userId,
        employeeCode: p.code,
        firstName: p.firstName,
        lastName: p.lastName,
        jobTitle: p.jobTitle,
        departmentId: p.departmentId,
        managerId: p.managerId,
        location: p.location,
        avatarUrl: p.avatarUrl,
        hireDate: p.hireDate,
        status: p.status,
        phoneEnc: encryptField(p.phone),
        emergencyContactName: p.emergencyName,
        emergencyContactPhoneEnc: encryptField(p.emergencyPhone),
        emergencyContactRelationship: p.emergencyRel,
        createdAt: now,
        updatedAt: now,
      });

      this.seedBalancesForEmployee(p.empId);
    }

    // Seed realistic leave requests & adjust corresponding balances accurately
    this.seedLeaveRequest({
      id: 'req-101',
      employeeId: 'emp-sarah',
      leaveType: 'VACATION',
      startDate: '2027-01-18',
      endDate: '2027-01-20',
      totalDays: 3,
      notes: 'Long weekend trip to Santa Fe with family.',
      status: 'APPROVED',
      approverId: 'emp-david',
      approverType: 'DEPARTMENT_MANAGER',
      reviewedBy: 'usr-david',
      reviewNote: 'Enjoy the break! Sprint handoff looks solid.',
    });

    this.seedLeaveRequest({
      id: 'req-102',
      employeeId: 'emp-marcus',
      leaveType: 'VACATION',
      startDate: '2027-01-25',
      endDate: '2027-01-29',
      totalDays: 5,
      notes: 'Winter ski trip — laptop stays home.',
      status: 'PENDING',
      approverId: 'emp-david',
      approverType: 'DEPARTMENT_MANAGER',
      reviewedBy: null,
      reviewNote: null,
    });

    this.seedLeaveRequest({
      id: 'req-103',
      employeeId: 'emp-priya',
      leaveType: 'SICK',
      startDate: '2027-01-07',
      endDate: '2027-01-08',
      totalDays: 2,
      notes: 'Routine dental surgery and recovery day.',
      status: 'PENDING',
      approverId: 'emp-maya',
      approverType: 'HR_MANAGER',
      reviewedBy: null,
      reviewNote: null,
    });

    this.seedLeaveRequest({
      id: 'req-104',
      employeeId: 'emp-liam',
      leaveType: 'VACATION',
      startDate: '2027-02-08',
      endDate: '2027-02-10',
      totalDays: 3,
      notes: 'Attending my sister’s wedding in Vermont.',
      status: 'PENDING',
      approverId: 'emp-maya',
      approverType: 'HR_MANAGER',
      reviewedBy: null,
      reviewNote: null,
    });

    this.seedLeaveRequest({
      id: 'req-105',
      employeeId: 'emp-sarah',
      leaveType: 'SICK',
      startDate: '2026-11-12',
      endDate: '2026-11-12',
      totalDays: 1,
      notes: 'Out with a seasonal cold.',
      status: 'APPROVED',
      approverId: 'emp-david',
      approverType: 'DEPARTMENT_MANAGER',
      reviewedBy: 'usr-david',
      reviewNote: 'Feel better soon.',
    });

    this.seedLeaveRequest({
      id: 'req-106',
      employeeId: 'emp-david',
      leaveType: 'VACATION',
      startDate: '2027-02-15',
      endDate: '2027-02-19',
      totalDays: 5,
      notes: 'Family vacation in Kyoto.',
      status: 'APPROVED',
      approverId: 'emp-maya',
      approverType: 'HR_MANAGER',
      reviewedBy: 'usr-maya',
      reviewNote: 'Approved — Marcus can cover standups.',
    });

    // Seed realistic overtime requests routed to Department Manager or HR Manager
    this.seedOvertimeRequest({
      id: 'ot-101',
      employeeId: 'emp-sarah',
      workDate: '2026-12-28',
      startTime: '17:30',
      endTime: '19:30',
      durationMinutes: 120,
      notes: 'Finalizing mobile onboarding designs before release freeze.',
      status: 'APPROVED',
      approverId: 'emp-david',
      approverType: 'DEPARTMENT_MANAGER',
      reviewedBy: 'usr-david',
      reviewNote: 'Approved — thank you for wrapping up the handoff.',
    });

    this.seedOvertimeRequest({
      id: 'ot-102',
      employeeId: 'emp-marcus',
      workDate: '2027-01-05',
      startTime: '17:30',
      endTime: '20:00',
      durationMinutes: 150,
      notes: 'Database migration verification window after office hours.',
      status: 'PENDING',
      approverId: 'emp-david',
      approverType: 'DEPARTMENT_MANAGER',
      reviewedBy: null,
      reviewNote: null,
    });

    this.seedOvertimeRequest({
      id: 'ot-103',
      employeeId: 'emp-priya',
      workDate: '2027-01-06',
      startTime: '17:30',
      endTime: '19:00',
      durationMinutes: 90,
      notes: 'Year-end payroll audit reconciliation.',
      status: 'PENDING',
      approverId: 'emp-maya',
      approverType: 'HR_MANAGER',
      reviewedBy: null,
      reviewNote: null,
    });

    // Seed office geofences for location-verified time in / time out
    const offices: OfficeLocation[] = [
      {
        id: 'off-sf',
        name: 'San Francisco HQ',
        address: '548 Market St, San Francisco, CA',
        latitude: 37.7897,
        longitude: -122.4014,
        radiusMeters: 250,
      },
      {
        id: 'off-sea',
        name: 'Seattle Office',
        address: '1201 3rd Ave, Seattle, WA',
        latitude: 47.6062,
        longitude: -122.3321,
        radiusMeters: 300,
      },
      {
        id: 'off-aus',
        name: 'Austin Studio',
        address: '600 Congress Ave, Austin, TX',
        latitude: 30.2682,
        longitude: -97.7429,
        radiusMeters: 250,
      },
    ];
    for (const office of offices) {
      this.officeLocations.set(office.id, office);
    }

    // Seed realistic attendance history aligned to the 08:30–17:30 duty schedule
    const nowDate = new Date();
    const localTimeIso = (daysAgo: number, hour24: number, minute: number): string => {
      const d = new Date(
        nowDate.getFullYear(),
        nowDate.getMonth(),
        nowDate.getDate() - daysAgo,
        hour24,
        minute,
        0,
        0
      );
      return d.toISOString();
    };

    const addSeedShift = (input: {
      id: string;
      employeeId: string;
      clockInAt: string;
      clockOutAt: string | null;
      inLabel: string;
      inLat: number | null;
      inLng: number | null;
      outLabel?: string;
      notes: string;
    }) => {
      const inZone = evaluateLocationZone(
        input.inLat,
        input.inLng,
        Array.from(this.officeLocations.values())
      );
      this.attendanceRecords.set(input.id, {
        id: input.id,
        employeeId: input.employeeId,
        clockInAt: input.clockInAt,
        clockInLocationLabel: input.inLabel,
        clockInLat: input.inLat,
        clockInLng: input.inLng,
        clockInDistanceMeters: inZone.distanceMeters,
        clockInWithinZone: inZone.withinZone,
        clockOutAt: input.clockOutAt,
        clockOutLocationLabel: input.clockOutAt ? input.outLabel ?? input.inLabel : null,
        clockOutLat: input.clockOutAt ? input.inLat : null,
        clockOutLng: input.clockOutAt ? input.inLng : null,
        clockOutDistanceMeters: input.clockOutAt ? inZone.distanceMeters : null,
        clockOutWithinZone: input.clockOutAt ? inZone.withinZone : null,
        durationMinutes: input.clockOutAt
          ? calculateShiftMinutes(input.clockInAt, input.clockOutAt)
          : null,
        status: input.clockOutAt ? 'COMPLETED' : 'CLOCKED_IN',
        notes: input.notes,
      });
    };

    // Active shift: Marcus clocked in today (08:20 if past 08:20, else 2h ago)
    const today820 = new Date(
      nowDate.getFullYear(),
      nowDate.getMonth(),
      nowDate.getDate(),
      8,
      20,
      0,
      0
    );
    const marcusClockIn =
      nowDate.getTime() > today820.getTime()
        ? today820.toISOString()
        : new Date(nowDate.getTime() - 2 * 60 * 60 * 1000).toISOString();

    addSeedShift({
      id: 'att-101',
      employeeId: 'emp-marcus',
      clockInAt: marcusClockIn,
      clockOutAt: null,
      inLabel: 'San Francisco HQ',
      inLat: 37.7899,
      inLng: -122.4012,
      notes: 'Working on frontend release checklist.',
    });

    // Sarah: On-time full shift yesterday (08:25 – 17:30)
    addSeedShift({
      id: 'att-102',
      employeeId: 'emp-sarah',
      clockInAt: localTimeIso(1, 8, 25),
      clockOutAt: localTimeIso(1, 17, 30),
      inLabel: 'Austin Studio',
      inLat: 30.2683,
      inLng: -97.7428,
      notes: 'Design critique and handoff.',
    });

    // Sarah: Late clock-in 2 days ago (09:05 – 17:30)
    addSeedShift({
      id: 'att-103',
      employeeId: 'emp-sarah',
      clockInAt: localTimeIso(2, 9, 5),
      clockOutAt: localTimeIso(2, 17, 30),
      inLabel: 'Remote · Austin, TX',
      inLat: 30.295,
      inLng: -97.71,
      notes: 'Home office deep work.',
    });

    // David: On-time with overtime yesterday (08:30 – 18:45)
    addSeedShift({
      id: 'att-104',
      employeeId: 'emp-david',
      clockInAt: localTimeIso(1, 8, 30),
      clockOutAt: localTimeIso(1, 18, 45),
      inLabel: 'Seattle Office',
      inLat: 47.6064,
      inLng: -122.332,
      notes: 'Sprint planning and 1:1s.',
    });

    // Priya: Late in & early out yesterday (09:15 – 17:10)
    addSeedShift({
      id: 'att-105',
      employeeId: 'emp-priya',
      clockInAt: localTimeIso(1, 9, 15),
      clockOutAt: localTimeIso(1, 17, 10),
      inLabel: 'Remote · New York, NY',
      inLat: 40.7128,
      inLng: -74.006,
      notes: 'API migration testing.',
    });

    // Liam: Early in & overtime yesterday (08:15 – 18:10)
    addSeedShift({
      id: 'att-106',
      employeeId: 'emp-liam',
      clockInAt: localTimeIso(1, 8, 15),
      clockOutAt: localTimeIso(1, 18, 10),
      inLabel: 'Remote · Boston, MA',
      inLat: 42.3601,
      inLng: -71.0589,
      notes: 'Client onboarding calls.',
    });
  }

  private seedBalancesForEmployee(employeeId: string): void {
    for (const year of ACTIVE_YEARS) {
      for (const leaveType of Object.keys(DEFAULT_ALLOCATIONS) as LeaveType[]) {
        const id = `bal-${employeeId}-${leaveType}-${year}`;
        if (!this.leaveBalances.has(id)) {
          this.leaveBalances.set(id, {
            id,
            employeeId,
            leaveType,
            year,
            allocatedDays: DEFAULT_ALLOCATIONS[leaveType],
            usedDays: 0,
            pendingDays: 0,
          });
        }
      }
    }
  }

  private getOrCreateBalance(employeeId: string, leaveType: LeaveType, year: number): LeaveBalanceRecord {
    const existing = Array.from(this.leaveBalances.values()).find(
      (b) => b.employeeId === employeeId && b.leaveType === leaveType && b.year === year
    );
    if (existing) return existing;
    const record: LeaveBalanceRecord = {
      id: `bal-${employeeId}-${leaveType}-${year}`,
      employeeId,
      leaveType,
      year,
      allocatedDays: DEFAULT_ALLOCATIONS[leaveType],
      usedDays: 0,
      pendingDays: 0,
    };
    this.leaveBalances.set(record.id, record);
    return record;
  }

  private seedLeaveRequest(input: {
    id: string;
    employeeId: string;
    leaveType: LeaveType;
    startDate: string;
    endDate: string;
    totalDays: number;
    notes: string;
    status: LeaveStatus;
    approverId: string | null;
    approverType: ApproverType | null;
    reviewedBy: string | null;
    reviewNote: string | null;
  }): void {
    const now = new Date().toISOString();
    const record: LeaveRequestRecord = {
      ...input,
      reviewedAt: input.reviewedBy ? now : null,
      createdAt: now,
      updatedAt: now,
    };
    this.leaveRequests.set(record.id, record);

    const year = Number(input.startDate.slice(0, 4));
    const bal = this.getOrCreateBalance(input.employeeId, input.leaveType, year);
    if (input.status === 'APPROVED') bal.usedDays += input.totalDays;
    if (input.status === 'PENDING') bal.pendingDays += input.totalDays;
  }

  private seedOvertimeRequest(input: {
    id: string;
    employeeId: string;
    workDate: string;
    startTime: string;
    endTime: string;
    durationMinutes: number;
    notes: string;
    status: OvertimeStatus;
    approverId: string | null;
    approverType: ApproverType | null;
    reviewedBy: string | null;
    reviewNote: string | null;
  }): void {
    const now = new Date().toISOString();
    const record: OvertimeRequestRecord = {
      ...input,
      reviewedAt: input.reviewedBy ? now : null,
      createdAt: now,
      updatedAt: now,
    };
    this.overtimeRequests.set(record.id, record);
  }

  private getEmployeeByUserId(userId: string): EmployeeRecord | undefined {
    for (const emp of this.employees.values()) {
      if (emp.userId === userId) return emp;
    }
    return undefined;
  }

  private projectEmployee(
    record: EmployeeRecord,
    actor: { role: UserRole; employeeId: string }
  ): EmployeePublic {
    const user = this.users.get(record.userId);
    const dept = this.departments.get(record.departmentId);
    const manager = record.managerId ? this.employees.get(record.managerId) : undefined;
    const canViewPrivate = canAccessPrivateEmployeeData(actor, {
      id: record.id,
      managerId: record.managerId,
    });

    const base: EmployeePublic = {
      id: record.id,
      userId: record.userId,
      employeeCode: record.employeeCode,
      email: user?.email ?? '',
      role: user?.role ?? 'EMPLOYEE',
      firstName: record.firstName,
      lastName: record.lastName,
      jobTitle: record.jobTitle,
      departmentId: record.departmentId,
      departmentName: dept?.name ?? 'General',
      managerId: record.managerId,
      managerName: manager ? `${manager.firstName} ${manager.lastName}` : null,
      avatarUrl: record.avatarUrl,
      hireDate: record.hireDate,
      status: record.status,
      location: record.location,
      canViewPrivate,
    };

    if (canViewPrivate) {
      base.phone = decryptField(record.phoneEnc);
      base.emergencyContactName = record.emergencyContactName;
      base.emergencyContactPhone = decryptField(record.emergencyContactPhoneEnc);
      base.emergencyContactRelationship = record.emergencyContactRelationship;
    }

    return base;
  }

  private projectLeaveRequest(record: LeaveRequestRecord): LeaveRequest {
    const emp = this.employees.get(record.employeeId);
    const dept = emp ? this.departments.get(emp.departmentId) : undefined;
    const reviewerUser = record.reviewedBy ? this.users.get(record.reviewedBy) : undefined;
    const reviewerEmp = reviewerUser ? this.getEmployeeByUserId(reviewerUser.id) : undefined;
    const approverEmp = record.approverId ? this.employees.get(record.approverId) : undefined;
    const approverUser = approverEmp ? this.users.get(approverEmp.userId) : undefined;

    return {
      id: record.id,
      employeeId: record.employeeId,
      employeeName: emp ? `${emp.firstName} ${emp.lastName}` : 'Former Employee',
      employeeTitle: emp?.jobTitle ?? '',
      employeeDepartment: dept?.name ?? 'General',
      employeeAvatarUrl: emp?.avatarUrl ?? null,
      leaveType: record.leaveType,
      startDate: record.startDate,
      endDate: record.endDate,
      totalDays: record.totalDays,
      notes: record.notes,
      status: record.status,
      approverId: record.approverId,
      approverName: approverEmp ? `${approverEmp.firstName} ${approverEmp.lastName}` : null,
      approverType: record.approverType ?? (approverUser ? roleToApproverType(approverUser.role) : null),
      reviewedBy: record.reviewedBy,
      reviewedByName: reviewerEmp ? `${reviewerEmp.firstName} ${reviewerEmp.lastName}` : null,
      reviewNote: record.reviewNote,
      reviewedAt: record.reviewedAt,
      createdAt: record.createdAt,
      updatedAt: record.updatedAt,
    };
  }

  private projectOvertimeRequest(record: OvertimeRequestRecord): OvertimeRequest {
    const emp = this.employees.get(record.employeeId);
    const dept = emp ? this.departments.get(emp.departmentId) : undefined;
    const reviewerUser = record.reviewedBy ? this.users.get(record.reviewedBy) : undefined;
    const reviewerEmp = reviewerUser ? this.getEmployeeByUserId(reviewerUser.id) : undefined;
    const approverEmp = record.approverId ? this.employees.get(record.approverId) : undefined;
    const approverUser = approverEmp ? this.users.get(approverEmp.userId) : undefined;

    return {
      id: record.id,
      employeeId: record.employeeId,
      employeeName: emp ? `${emp.firstName} ${emp.lastName}` : 'Former Employee',
      employeeTitle: emp?.jobTitle ?? '',
      employeeDepartment: dept?.name ?? 'General',
      employeeAvatarUrl: emp?.avatarUrl ?? null,
      workDate: record.workDate,
      startTime: record.startTime,
      endTime: record.endTime,
      durationMinutes: record.durationMinutes,
      notes: record.notes,
      status: record.status,
      approverId: record.approverId,
      approverName: approverEmp ? `${approverEmp.firstName} ${approverEmp.lastName}` : null,
      approverType: record.approverType ?? (approverUser ? roleToApproverType(approverUser.role) : null),
      reviewedBy: record.reviewedBy,
      reviewedByName: reviewerEmp ? `${reviewerEmp.firstName} ${reviewerEmp.lastName}` : null,
      reviewNote: record.reviewNote,
      reviewedAt: record.reviewedAt,
      createdAt: record.createdAt,
      updatedAt: record.updatedAt,
    };
  }

  private projectBalance(record: LeaveBalanceRecord): LeaveBalance {
    return {
      id: record.id,
      employeeId: record.employeeId,
      leaveType: record.leaveType,
      year: record.year,
      allocatedDays: record.allocatedDays,
      usedDays: record.usedDays,
      pendingDays: record.pendingDays,
      availableDays: calculateAvailableDays(
        record.allocatedDays,
        record.usedDays,
        record.pendingDays
      ),
    };
  }

  // --- Auth operations ---

  getDemoUserByRole(role: UserRole): { user: UserRecord; employee: EmployeeRecord } | null {
    const targetId =
      role === 'ADMIN' ? 'usr-maya' : role === 'MANAGER' ? 'usr-david' : 'usr-sarah';
    const user = this.users.get(targetId);
    if (!user) return null;
    const employee = this.getEmployeeByUserId(user.id);
    if (!employee) return null;
    user.lastLoginAt = new Date().toISOString();
    return { user, employee };
  }

  findUserByEmail(email: string): UserRecord | undefined {
    const normalized = email.trim().toLowerCase();
    for (const user of this.users.values()) {
      if (user.email === normalized) return user;
    }
    return undefined;
  }

  getAuthBundleForUser(userId: string): {
    user: { userId: string; employeeId: string; email: string; role: UserRole };
    profile: EmployeePublic;
  } {
    const user = this.users.get(userId);
    if (!user || !user.isActive) {
      throw new DomainError(401, 'Account is not active.');
    }
    const employee = this.getEmployeeByUserId(user.id);
    if (!employee) {
      throw new DomainError(404, 'Employee profile not found.');
    }
    const actor = { role: user.role, employeeId: employee.id };
    return {
      user: {
        userId: user.id,
        employeeId: employee.id,
        email: user.email,
        role: user.role,
      },
      profile: this.projectEmployee(employee, actor),
    };
  }

  async registerEmployee(input: {
    firstName: string;
    lastName: string;
    email: string;
    password: string;
    jobTitle?: string;
    departmentId?: string;
  }): Promise<{ userId: string; employeeId: string; email: string; role: UserRole }> {
    const email = input.email.trim().toLowerCase();
    const firstName = input.firstName.trim().slice(0, 60);
    const lastName = input.lastName.trim().slice(0, 60);
    if (!firstName || !lastName) {
      throw new DomainError(400, 'First and last name are required.');
    }
    if (!isValidEmail(email)) {
      throw new DomainError(400, 'Please enter a valid work email address.');
    }
    if (input.password.length < 8) {
      throw new DomainError(400, 'Password must be at least 8 characters long.');
    }
    if (input.password.length > 128) {
      throw new DomainError(400, 'Password must be 128 characters or fewer.');
    }
    if (this.findUserByEmail(email)) {
      throw new DomainError(409, 'An account with that email already exists.');
    }

    const deptId =
      input.departmentId && this.departments.has(input.departmentId)
        ? input.departmentId
        : 'dept-eng';
    const defaultManagerId = this.employees.has('emp-david')
      ? 'emp-david'
      : Array.from(this.employees.values())[0]?.id ?? null;

    const userId = `usr-${crypto.randomUUID()}`;
    const empId = `emp-${crypto.randomUUID()}`;
    const now = new Date().toISOString();
    const passwordHash = await hashPassword(input.password);

    this.users.set(userId, {
      id: userId,
      email,
      passwordHash,
      role: 'EMPLOYEE',
      isActive: true,
      isDemoAccount: false,
      lastLoginAt: now,
      createdAt: now,
    });

    this.employees.set(empId, {
      id: empId,
      userId,
      employeeCode: `PHR-${this.employeeCounter++}`,
      firstName,
      lastName,
      jobTitle: input.jobTitle?.trim().slice(0, 80) || 'Team Member',
      departmentId: deptId,
      managerId: defaultManagerId,
      location: 'Remote, US',
      avatarUrl: null,
      hireDate: now.slice(0, 10),
      status: 'ACTIVE',
      phoneEnc: null,
      emergencyContactName: null,
      emergencyContactPhoneEnc: null,
      emergencyContactRelationship: null,
      createdAt: now,
      updatedAt: now,
    });

    this.seedBalancesForEmployee(empId);
    return { userId, employeeId: empId, email, role: 'EMPLOYEE' };
  }

  recordLogin(userId: string): void {
    const user = this.users.get(userId);
    if (user) user.lastLoginAt = new Date().toISOString();
  }

  // --- Department & Employee operations ---

  listDepartments(): Department[] {
    return Array.from(this.departments.values()).sort((a, b) => a.name.localeCompare(b.name));
  }

  createDepartment(name: string): Department {
    const trimmed = name.trim();
    if (trimmed.length < 2 || trimmed.length > 60) {
      throw new DomainError(400, 'Department name must be between 2 and 60 characters.');
    }
    const exists = Array.from(this.departments.values()).some(
      (d) => d.name.toLowerCase() === trimmed.toLowerCase()
    );
    if (exists) {
      throw new DomainError(409, 'A department with that name already exists.');
    }
    const dept: Department = {
      id: `dept-${crypto.randomUUID().slice(0, 8)}`,
      name: trimmed,
      createdAt: new Date().toISOString(),
    };
    this.departments.set(dept.id, dept);
    return dept;
  }

  isDirectReport(managerEmployeeId: string, targetEmployeeId: string): boolean {
    const target = this.employees.get(targetEmployeeId);
    return Boolean(target && target.managerId === managerEmployeeId);
  }

  listEmployees(
    actor: { role: UserRole; employeeId: string },
    filters?: { search?: string; departmentId?: string }
  ): EmployeePublic[] {
    const search = filters?.search?.trim().toLowerCase() ?? '';
    const departmentId = filters?.departmentId?.trim() ?? '';

    return Array.from(this.employees.values())
      .map((emp) => this.projectEmployee(emp, actor))
      .filter((emp) => {
        if (departmentId && departmentId !== 'ALL' && emp.departmentId !== departmentId) {
          return false;
        }
        if (search) {
          const haystack = `${emp.firstName} ${emp.lastName} ${emp.email} ${emp.jobTitle} ${emp.departmentName} ${emp.location} ${emp.employeeCode}`.toLowerCase();
          if (!haystack.includes(search)) return false;
        }
        return true;
      })
      .sort((a, b) => a.firstName.localeCompare(b.firstName));
  }

  getEmployeeById(
    actor: { role: UserRole; employeeId: string },
    employeeId: string
  ): EmployeePublic {
    const record = this.employees.get(employeeId);
    if (!record) throw new DomainError(404, 'Employee not found.');
    return this.projectEmployee(record, actor);
  }

  async createEmployee(payload: CreateEmployeePayload): Promise<EmployeePublic> {
    const firstName = payload.firstName?.trim() ?? '';
    const lastName = payload.lastName?.trim() ?? '';
    const email = payload.email?.trim().toLowerCase() ?? '';
    const jobTitle = payload.jobTitle?.trim() ?? '';
    const location = payload.location?.trim() || 'Remote, US';
    const hireDate = payload.hireDate?.trim() || new Date().toISOString().slice(0, 10);

    if (!firstName || !lastName || !jobTitle) {
      throw new DomainError(400, 'First name, last name, and job title are required.');
    }
    if (!isValidEmail(email)) {
      throw new DomainError(400, 'Please enter a valid work email.');
    }
    if (!isValidIsoDate(hireDate)) {
      throw new DomainError(400, 'Hire date must be a valid YYYY-MM-DD date.');
    }
    if (!this.departments.has(payload.departmentId)) {
      throw new DomainError(400, 'Please select a valid department.');
    }
    if (payload.managerId && !this.employees.has(payload.managerId)) {
      throw new DomainError(400, 'Selected manager does not exist.');
    }
    if (this.findUserByEmail(email)) {
      throw new DomainError(409, 'An employee with this email already exists.');
    }
    const role: UserRole =
      payload.role === 'ADMIN' || payload.role === 'MANAGER' ? payload.role : 'EMPLOYEE';

    const userId = `usr-${crypto.randomUUID()}`;
    const empId = `emp-${crypto.randomUUID()}`;
    const now = new Date().toISOString();
    const initialHash = await hashPassword(crypto.randomBytes(24).toString('hex'));

    this.users.set(userId, {
      id: userId,
      email,
      passwordHash: initialHash,
      role,
      isActive: true,
      isDemoAccount: false,
      lastLoginAt: null,
      createdAt: now,
    });

    const record: EmployeeRecord = {
      id: empId,
      userId,
      employeeCode: `PHR-${this.employeeCounter++}`,
      firstName,
      lastName,
      jobTitle,
      departmentId: payload.departmentId,
      managerId: payload.managerId || null,
      location,
      avatarUrl: null,
      hireDate,
      status: 'ACTIVE',
      phoneEnc: payload.phone?.trim() ? encryptField(payload.phone.trim()) : null,
      emergencyContactName: null,
      emergencyContactPhoneEnc: null,
      emergencyContactRelationship: null,
      createdAt: now,
      updatedAt: now,
    };

    this.employees.set(empId, record);
    this.seedBalancesForEmployee(empId);

    return this.projectEmployee(record, { role: 'ADMIN', employeeId: empId });
  }

  updateEmployeeProfile(
    actor: { role: UserRole; employeeId: string },
    targetEmployeeId: string,
    payload: UpdateProfilePayload
  ): EmployeePublic {
    const record = this.employees.get(targetEmployeeId);
    if (!record) throw new DomainError(404, 'Employee not found.');

    if (actor.role !== 'ADMIN' && actor.employeeId !== targetEmployeeId) {
      throw new DomainError(403, 'You can only edit your own personal information.');
    }

    if (payload.phone !== undefined) {
      const cleaned = payload.phone.trim();
      record.phoneEnc = cleaned ? encryptField(cleaned) : null;
    }
    if (payload.location !== undefined) {
      const cleaned = payload.location.trim();
      if (cleaned) record.location = cleaned;
    }
    if (payload.emergencyContactName !== undefined) {
      record.emergencyContactName = payload.emergencyContactName.trim() || null;
    }
    if (payload.emergencyContactPhone !== undefined) {
      const cleaned = payload.emergencyContactPhone.trim();
      record.emergencyContactPhoneEnc = cleaned ? encryptField(cleaned) : null;
    }
    if (payload.emergencyContactRelationship !== undefined) {
      record.emergencyContactRelationship = payload.emergencyContactRelationship.trim() || null;
    }
    if (payload.avatarUrl !== undefined) {
      if (!isSafeAvatarUrl(payload.avatarUrl)) {
        throw new DomainError(
          400,
          'Invalid profile photo. Please upload a JPG, PNG, or WebP image under 360 KB.'
        );
      }
      record.avatarUrl = payload.avatarUrl || null;
    }

    record.updatedAt = new Date().toISOString();
    return this.projectEmployee(record, actor);
  }

  updateEmployeeRole(employeeId: string, role: UserRole): EmployeePublic {
    const record = this.employees.get(employeeId);
    if (!record) throw new DomainError(404, 'Employee not found.');
    const user = this.users.get(record.userId);
    if (!user) throw new DomainError(404, 'User record not found.');
    user.role = role;
    record.updatedAt = new Date().toISOString();
    return this.projectEmployee(record, { role: 'ADMIN', employeeId });
  }

  // --- Approver directory & resolution ---

  listApprovers(requesterEmployeeId: string): ApproverOption[] {
    const requester = this.employees.get(requesterEmployeeId);
    const requesterUser = requester ? this.users.get(requester.userId) : undefined;
    const isRequesterAdmin = requesterUser?.role === 'ADMIN';

    const results: ApproverOption[] = [];
    for (const emp of this.employees.values()) {
      if (emp.status === 'TERMINATED') continue;
      const user = this.users.get(emp.userId);
      if (!user || !user.isActive) continue;
      const approverType = roleToApproverType(user.role);
      if (!approverType) continue;
      // Non-admin requesters cannot select themselves as approver
      if (!isRequesterAdmin && emp.id === requesterEmployeeId) continue;

      const dept = this.departments.get(emp.departmentId);
      results.push({
        id: emp.id,
        name: `${emp.firstName} ${emp.lastName}`,
        jobTitle: emp.jobTitle,
        departmentName: dept?.name ?? 'General',
        role: user.role,
        approverType,
        avatarUrl: emp.avatarUrl,
        isDirectManager: requester?.managerId === emp.id,
      });
    }

    // Sort: direct manager first, then Department Managers, then HR Managers
    return results.sort((a, b) => {
      if (a.isDirectManager !== b.isDirectManager) return a.isDirectManager ? -1 : 1;
      if (a.approverType !== b.approverType) {
        return a.approverType === 'DEPARTMENT_MANAGER' ? -1 : 1;
      }
      return a.name.localeCompare(b.name);
    });
  }

  private resolveApprover(
    requesterEmployeeId: string,
    requestedApproverId?: string
  ): { approverId: string | null; approverType: ApproverType | null } {
    const requester = this.employees.get(requesterEmployeeId);
    if (!requester) throw new DomainError(404, 'Employee not found.');
    const requesterUser = this.users.get(requester.userId);
    const isRequesterAdmin = requesterUser?.role === 'ADMIN';

    const trimmed = requestedApproverId?.trim();
    if (trimmed) {
      const candidate = this.employees.get(trimmed);
      if (!candidate || candidate.status === 'TERMINATED') {
        throw new DomainError(400, 'Selected approval person is not available.');
      }
      const candidateUser = this.users.get(candidate.userId);
      const approverType = candidateUser ? roleToApproverType(candidateUser.role) : null;
      if (!candidateUser || !candidateUser.isActive || !approverType) {
        throw new DomainError(
          400,
          'Approval person must be a Department Manager or HR Manager.'
        );
      }
      if (!isRequesterAdmin && candidate.id === requesterEmployeeId) {
        throw new DomainError(400, 'You cannot select yourself as the approval person.');
      }
      return { approverId: candidate.id, approverType };
    }

    // Default to direct manager when eligible, otherwise first available approver
    const options = this.listApprovers(requesterEmployeeId);
    const fallback = options[0];
    return {
      approverId: fallback ? fallback.id : null,
      approverType: fallback ? fallback.approverType : null,
    };
  }

  // --- Leave operations ---

  getBalancesForEmployee(employeeId: string, year = 2027): LeaveBalance[] {
    if (!this.employees.has(employeeId)) {
      throw new DomainError(404, 'Employee not found.');
    }
    const order: LeaveType[] = ['VACATION', 'SICK', 'UNPAID', 'OTHER'];
    return order.map((type) => this.projectBalance(this.getOrCreateBalance(employeeId, type, year)));
  }

  listMyLeaveRequests(employeeId: string): LeaveRequest[] {
    return Array.from(this.leaveRequests.values())
      .filter((r) => r.employeeId === employeeId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((r) => this.projectLeaveRequest(r));
  }

  listApprovalQueue(actor: { role: UserRole; employeeId: string }): LeaveRequest[] {
    if (actor.role === 'EMPLOYEE') {
      throw new DomainError(403, 'Insufficient permissions.');
    }

    return Array.from(this.leaveRequests.values())
      .filter((r) => {
        const targetEmp = this.employees.get(r.employeeId);
        if (!targetEmp) return false;
        if (actor.role === 'ADMIN') return true;
        if (r.approverId) return r.approverId === actor.employeeId;
        return targetEmp.managerId === actor.employeeId;
      })
      .sort((a, b) => {
        // Pending requests surface first, then newest
        if (a.status === 'PENDING' && b.status !== 'PENDING') return -1;
        if (a.status !== 'PENDING' && b.status === 'PENDING') return 1;
        return b.createdAt.localeCompare(a.createdAt);
      })
      .map((r) => this.projectLeaveRequest(r));
  }

  createLeaveRequest(
    employeeId: string,
    payload: {
      leaveType: LeaveType;
      startDate: string;
      endDate: string;
      notes: string;
      approverId?: string;
    }
  ): { request: LeaveRequest; balances: LeaveBalance[] } {
    if (!this.employees.has(employeeId)) {
      throw new DomainError(404, 'Employee not found.');
    }
    const allowedTypes: LeaveType[] = ['VACATION', 'SICK', 'UNPAID', 'OTHER'];
    if (!allowedTypes.includes(payload.leaveType)) {
      throw new DomainError(400, 'Please choose a valid leave type.');
    }

    const requestYear = Number((payload.startDate ?? '').slice(0, 4)) || 2027;
    const balances = this.getBalancesForEmployee(employeeId, requestYear);
    const existing = Array.from(this.leaveRequests.values()).filter(
      (r) => r.employeeId === employeeId
    );

    const validation = validateLeaveRequest({
      leaveType: payload.leaveType,
      startDate: payload.startDate,
      endDate: payload.endDate,
      balances,
      existingRequests: existing,
    });

    if (!validation.valid) {
      throw new DomainError(400, validation.error ?? 'Invalid leave request.');
    }

    const { approverId, approverType } = this.resolveApprover(employeeId, payload.approverId);
    const balanceRec = this.getOrCreateBalance(employeeId, payload.leaveType, requestYear);
    const now = new Date().toISOString();
    const record: LeaveRequestRecord = {
      id: `req-${crypto.randomUUID().slice(0, 8)}`,
      employeeId,
      leaveType: payload.leaveType,
      startDate: payload.startDate,
      endDate: payload.endDate,
      totalDays: validation.totalDays,
      notes: (payload.notes ?? '').trim().slice(0, 500),
      status: 'PENDING',
      approverId,
      approverType,
      reviewedBy: null,
      reviewNote: null,
      reviewedAt: null,
      createdAt: now,
      updatedAt: now,
    };

    // Atomic state update mirroring a PostgreSQL transaction
    balanceRec.pendingDays += validation.totalDays;
    this.leaveRequests.set(record.id, record);

    return {
      request: this.projectLeaveRequest(record),
      balances: this.getBalancesForEmployee(employeeId, requestYear),
    };
  }

  cancelLeaveRequest(employeeId: string, requestId: string): { request: LeaveRequest; balances: LeaveBalance[] } {
    const record = this.leaveRequests.get(requestId);
    if (!record) throw new DomainError(404, 'Leave request not found.');
    if (record.employeeId !== employeeId) {
      throw new DomainError(403, 'You can only cancel your own leave requests.');
    }
    if (record.status !== 'PENDING') {
      throw new DomainError(400, 'Only pending leave requests can be cancelled.');
    }

    const year = Number(record.startDate.slice(0, 4));
    const balanceRec = this.getOrCreateBalance(record.employeeId, record.leaveType, year);
    balanceRec.pendingDays = Math.max(0, balanceRec.pendingDays - record.totalDays);

    record.status = 'CANCELLED';
    record.updatedAt = new Date().toISOString();

    return {
      request: this.projectLeaveRequest(record),
      balances: this.getBalancesForEmployee(employeeId, year),
    };
  }

  decideLeaveRequest(
    actor: { userId: string; role: UserRole; employeeId: string },
    requestId: string,
    decision: 'APPROVED' | 'REJECTED',
    reviewNote?: string
  ): LeaveRequest {
    const record = this.leaveRequests.get(requestId);
    if (!record) throw new DomainError(404, 'Leave request not found.');

    const targetEmp = this.employees.get(record.employeeId);
    if (!targetEmp) throw new DomainError(404, 'Employee not found.');

    if (
      !canDecideLeaveRequest(
        actor,
        { id: targetEmp.id, managerId: targetEmp.managerId },
        record.approverId
      )
    ) {
      throw new DomainError(403, 'You do not have permission to review this request.');
    }

    if (record.status !== 'PENDING') {
      throw new DomainError(400, `This request has already been ${record.status.toLowerCase()}.`);
    }

    const year = Number(record.startDate.slice(0, 4));
    const balanceRec = this.getOrCreateBalance(record.employeeId, record.leaveType, year);

    balanceRec.pendingDays = Math.max(0, balanceRec.pendingDays - record.totalDays);
    if (decision === 'APPROVED') {
      balanceRec.usedDays += record.totalDays;
    }

    const now = new Date().toISOString();
    record.status = decision;
    record.reviewedBy = actor.userId;
    record.reviewNote = reviewNote?.trim().slice(0, 500) || null;
    record.reviewedAt = now;
    record.updatedAt = now;

    return this.projectLeaveRequest(record);
  }

  // --- Overtime request operations ---

  listMyOvertimeRequests(employeeId: string): OvertimeRequest[] {
    return Array.from(this.overtimeRequests.values())
      .filter((r) => r.employeeId === employeeId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((r) => this.projectOvertimeRequest(r));
  }

  listOvertimeApprovalQueue(actor: { role: UserRole; employeeId: string }): OvertimeRequest[] {
    if (actor.role === 'EMPLOYEE') {
      throw new DomainError(403, 'Insufficient permissions.');
    }

    return Array.from(this.overtimeRequests.values())
      .filter((r) => {
        const targetEmp = this.employees.get(r.employeeId);
        if (!targetEmp) return false;
        if (actor.role === 'ADMIN') return true;
        if (r.approverId) return r.approverId === actor.employeeId;
        return targetEmp.managerId === actor.employeeId;
      })
      .sort((a, b) => {
        if (a.status === 'PENDING' && b.status !== 'PENDING') return -1;
        if (a.status !== 'PENDING' && b.status === 'PENDING') return 1;
        return b.createdAt.localeCompare(a.createdAt);
      })
      .map((r) => this.projectOvertimeRequest(r));
  }

  createOvertimeRequest(
    employeeId: string,
    payload: {
      workDate: string;
      startTime: string;
      endTime: string;
      notes: string;
      approverId?: string;
    }
  ): OvertimeRequest {
    if (!this.employees.has(employeeId)) {
      throw new DomainError(404, 'Employee not found.');
    }

    const existing = Array.from(this.overtimeRequests.values()).filter(
      (r) => r.employeeId === employeeId
    );
    const validation = validateOvertimeRequest({
      workDate: payload.workDate,
      startTime: payload.startTime,
      endTime: payload.endTime,
      notes: payload.notes ?? '',
      existingRequests: existing,
    });

    if (!validation.valid) {
      throw new DomainError(400, validation.error ?? 'Invalid overtime request.');
    }

    const { approverId, approverType } = this.resolveApprover(employeeId, payload.approverId);
    const now = new Date().toISOString();
    const record: OvertimeRequestRecord = {
      id: `ot-${crypto.randomUUID().slice(0, 8)}`,
      employeeId,
      workDate: payload.workDate,
      startTime: payload.startTime,
      endTime: payload.endTime,
      durationMinutes: validation.durationMinutes,
      notes: payload.notes.trim().slice(0, 500),
      status: 'PENDING',
      approverId,
      approverType,
      reviewedBy: null,
      reviewNote: null,
      reviewedAt: null,
      createdAt: now,
      updatedAt: now,
    };

    this.overtimeRequests.set(record.id, record);
    return this.projectOvertimeRequest(record);
  }

  cancelOvertimeRequest(employeeId: string, requestId: string): OvertimeRequest {
    const record = this.overtimeRequests.get(requestId);
    if (!record) throw new DomainError(404, 'Overtime request not found.');
    if (record.employeeId !== employeeId) {
      throw new DomainError(403, 'You can only cancel your own overtime requests.');
    }
    if (record.status !== 'PENDING') {
      throw new DomainError(400, 'Only pending overtime requests can be cancelled.');
    }

    record.status = 'CANCELLED';
    record.updatedAt = new Date().toISOString();
    return this.projectOvertimeRequest(record);
  }

  decideOvertimeRequest(
    actor: { userId: string; role: UserRole; employeeId: string },
    requestId: string,
    decision: 'APPROVED' | 'REJECTED',
    reviewNote?: string
  ): OvertimeRequest {
    const record = this.overtimeRequests.get(requestId);
    if (!record) throw new DomainError(404, 'Overtime request not found.');

    const targetEmp = this.employees.get(record.employeeId);
    if (!targetEmp) throw new DomainError(404, 'Employee not found.');

    if (
      !canDecideOvertimeRequest(
        actor,
        { id: targetEmp.id, managerId: targetEmp.managerId },
        record.approverId
      )
    ) {
      throw new DomainError(403, 'You do not have permission to review this overtime request.');
    }

    if (record.status !== 'PENDING') {
      throw new DomainError(400, `This request has already been ${record.status.toLowerCase()}.`);
    }

    const now = new Date().toISOString();
    record.status = decision;
    record.reviewedBy = actor.userId;
    record.reviewNote = reviewNote?.trim().slice(0, 500) || null;
    record.reviewedAt = now;
    record.updatedAt = now;

    return this.projectOvertimeRequest(record);
  }

  // --- Attendance (Time In / Time Out with Location) ---

  private projectAttendanceRecord(record: AttendanceRecordInternal): AttendanceRecord {
    const emp = this.employees.get(record.employeeId);
    const dept = emp ? this.departments.get(emp.departmentId) : undefined;
    return {
      ...record,
      employeeName: emp ? `${emp.firstName} ${emp.lastName}` : 'Former Employee',
      employeeTitle: emp?.jobTitle ?? '',
      employeeDepartment: dept?.name ?? 'General',
      employeeAvatarUrl: emp?.avatarUrl ?? null,
    };
  }

  private getActiveShiftInternal(employeeId: string): AttendanceRecordInternal | undefined {
    for (const rec of this.attendanceRecords.values()) {
      if (rec.employeeId === employeeId && rec.status === 'CLOCKED_IN') {
        return rec;
      }
    }
    return undefined;
  }

  private computeEmployeeMinutes(employeeId: string, sinceMs: number): number {
    const nowMs = Date.now();
    let total = 0;
    for (const rec of this.attendanceRecords.values()) {
      if (rec.employeeId !== employeeId) continue;
      if (Date.parse(rec.clockInAt) < sinceMs) continue;
      if (rec.status === 'COMPLETED' && rec.durationMinutes !== null) {
        total += rec.durationMinutes;
      } else if (rec.status === 'CLOCKED_IN') {
        total += calculateShiftMinutes(rec.clockInAt, new Date(nowMs).toISOString());
      }
    }
    return total;
  }

  listOfficeLocations(): OfficeLocation[] {
    return Array.from(this.officeLocations.values()).sort((a, b) =>
      a.name.localeCompare(b.name)
    );
  }

  createOfficeLocation(payload: CreateOfficePayload): OfficeLocation {
    const name = payload.name.trim();
    const address = payload.address.trim();
    const radiusMeters = Math.round(Number(payload.radiusMeters));

    if (name.length < 2 || name.length > 60) {
      throw new DomainError(400, 'Office name must be between 2 and 60 characters.');
    }
    if (!address) {
      throw new DomainError(400, 'Office address is required.');
    }
    if (!isValidCoordinates(payload.latitude, payload.longitude)) {
      throw new DomainError(400, 'Please enter valid latitude (-90 to 90) and longitude (-180 to 180).');
    }
    if (!Number.isFinite(radiusMeters) || radiusMeters < 25 || radiusMeters > 10000) {
      throw new DomainError(400, 'Geofence radius must be between 25m and 10,000m.');
    }

    const office: OfficeLocation = {
      id: `off-${crypto.randomUUID().slice(0, 8)}`,
      name,
      address,
      latitude: Number(payload.latitude.toFixed(6)),
      longitude: Number(payload.longitude.toFixed(6)),
      radiusMeters,
    };
    this.officeLocations.set(office.id, office);
    return office;
  }

  getAttendanceSummary(
    actor: { role: UserRole; employeeId: string },
    options?: { scope?: 'mine' | 'team'; search?: string; todayOnly?: boolean }
  ): AttendanceSummary {
    const scope =
      options?.scope === 'team' && (actor.role === 'ADMIN' || actor.role === 'MANAGER')
        ? 'team'
        : 'mine';
    const search = options?.search?.trim().toLowerCase() ?? '';
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);
    const todayStartMs = todayStart.getTime();
    const weekStartMs = todayStartMs - 6 * 24 * 60 * 60 * 1000;

    const activeInternal = this.getActiveShiftInternal(actor.employeeId);

    // Determine visible employee records strictly by RBAC
    const canSeeRecord = (rec: AttendanceRecordInternal): boolean => {
      if (scope === 'mine') return rec.employeeId === actor.employeeId;
      if (actor.role === 'ADMIN') return true;
      if (actor.role === 'MANAGER') {
        return (
          rec.employeeId === actor.employeeId ||
          this.isDirectReport(actor.employeeId, rec.employeeId)
        );
      }
      return rec.employeeId === actor.employeeId;
    };

    const teamClockedInCount = Array.from(this.attendanceRecords.values()).filter((rec) => {
      if (rec.status !== 'CLOCKED_IN') return false;
      if (actor.role === 'ADMIN') return true;
      if (actor.role === 'MANAGER') {
        return (
          rec.employeeId === actor.employeeId ||
          this.isDirectReport(actor.employeeId, rec.employeeId)
        );
      }
      return rec.employeeId === actor.employeeId;
    }).length;

    const records = Array.from(this.attendanceRecords.values())
      .filter(canSeeRecord)
      .filter((rec) => {
        if (options?.todayOnly && Date.parse(rec.clockInAt) < todayStartMs) {
          return false;
        }
        return true;
      })
      .map((rec) => this.projectAttendanceRecord(rec))
      .filter((rec) => {
        if (!search) return true;
        const haystack = `${rec.employeeName} ${rec.employeeDepartment} ${rec.clockInLocationLabel} ${rec.clockOutLocationLabel ?? ''} ${rec.notes}`.toLowerCase();
        return haystack.includes(search);
      })
      .sort((a, b) => b.clockInAt.localeCompare(a.clockInAt));

    return {
      activeShift: activeInternal ? this.projectAttendanceRecord(activeInternal) : null,
      todayMinutes: this.computeEmployeeMinutes(actor.employeeId, todayStartMs),
      weekMinutes: this.computeEmployeeMinutes(actor.employeeId, weekStartMs),
      teamClockedInCount,
      records,
      officeLocations: this.listOfficeLocations(),
    };
  }

  clockIn(employeeId: string, payload: ClockActionPayload): AttendanceRecord {
    if (!this.employees.has(employeeId)) {
      throw new DomainError(404, 'Employee not found.');
    }
    if (this.getActiveShiftInternal(employeeId)) {
      throw new DomainError(409, 'You are already clocked in. Clock out before starting a new shift.');
    }

    const lat =
      typeof payload.latitude === 'number' && Number.isFinite(payload.latitude)
        ? payload.latitude
        : null;
    const lng =
      typeof payload.longitude === 'number' && Number.isFinite(payload.longitude)
        ? payload.longitude
        : null;

    if ((lat !== null || lng !== null) && !isValidCoordinates(lat, lng)) {
      throw new DomainError(400, 'Invalid GPS coordinates received.');
    }

    const label = (payload.locationLabel ?? '').trim().slice(0, 80);
    if (!label) {
      throw new DomainError(400, 'Please provide or detect a check-in location.');
    }

    const offices = this.listOfficeLocations();
    const zone = evaluateLocationZone(lat, lng, offices);
    const nowIso = new Date().toISOString();

    const record: AttendanceRecordInternal = {
      id: `att-${crypto.randomUUID().slice(0, 8)}`,
      employeeId,
      clockInAt: nowIso,
      clockInLocationLabel:
        zone.withinZone && zone.officeName ? zone.officeName : label,
      clockInLat: lat,
      clockInLng: lng,
      clockInDistanceMeters: zone.distanceMeters,
      clockInWithinZone: zone.withinZone,
      clockOutAt: null,
      clockOutLocationLabel: null,
      clockOutLat: null,
      clockOutLng: null,
      clockOutDistanceMeters: null,
      clockOutWithinZone: null,
      durationMinutes: null,
      status: 'CLOCKED_IN',
      notes: (payload.notes ?? '').trim().slice(0, 300),
    };

    this.attendanceRecords.set(record.id, record);
    return this.projectAttendanceRecord(record);
  }

  clockOut(employeeId: string, payload: ClockActionPayload): AttendanceRecord {
    const active = this.getActiveShiftInternal(employeeId);
    if (!active) {
      throw new DomainError(400, 'No active shift found. Clock in first.');
    }

    const lat =
      typeof payload.latitude === 'number' && Number.isFinite(payload.latitude)
        ? payload.latitude
        : null;
    const lng =
      typeof payload.longitude === 'number' && Number.isFinite(payload.longitude)
        ? payload.longitude
        : null;

    if ((lat !== null || lng !== null) && !isValidCoordinates(lat, lng)) {
      throw new DomainError(400, 'Invalid GPS coordinates received.');
    }

    const label = (payload.locationLabel ?? '').trim().slice(0, 80);
    const offices = this.listOfficeLocations();
    const zone = evaluateLocationZone(lat, lng, offices);
    const nowIso = new Date().toISOString();

    active.clockOutAt = nowIso;
    active.clockOutLocationLabel =
      zone.withinZone && zone.officeName
        ? zone.officeName
        : label || active.clockInLocationLabel;
    active.clockOutLat = lat;
    active.clockOutLng = lng;
    active.clockOutDistanceMeters = zone.distanceMeters;
    active.clockOutWithinZone = zone.withinZone;
    active.durationMinutes = calculateShiftMinutes(active.clockInAt, nowIso);
    active.status = 'COMPLETED';

    const noteText = (payload.notes ?? '').trim().slice(0, 300);
    if (noteText) {
      active.notes = active.notes ? `${active.notes} | ${noteText}` : noteText;
    }

    return this.projectAttendanceRecord(active);
  }

  // --- Dashboard summary ---

  getDashboardSummary(actor: { role: UserRole; employeeId: string }): DashboardSummary {
    const profile = this.getEmployeeById(actor, actor.employeeId);
    const balances = this.getBalancesForEmployee(actor.employeeId, 2027);
    const myRequests = this.listMyLeaveRequests(actor.employeeId);
    const today = new Date().toISOString().slice(0, 10);

    const upcomingLeaves = myRequests
      .filter((r) => (r.status === 'APPROVED' || r.status === 'PENDING') && r.endDate >= today)
      .sort((a, b) => a.startDate.localeCompare(b.startDate))
      .slice(0, 4);

    let pendingApprovalsCount = 0;
    let pendingOvertimeApprovalsCount = 0;
    let pendingApprovalsPreview: LeaveRequest[] = [];
    let teamStats: DashboardSummary['teamStats'];

    if (actor.role === 'ADMIN' || actor.role === 'MANAGER') {
      const queue = this.listApprovalQueue(actor);
      const pendingLeave = queue.filter((r) => r.status === 'PENDING');
      const otQueue = this.listOvertimeApprovalQueue(actor);
      const pendingOvertime = otQueue.filter((r) => r.status === 'PENDING');

      pendingOvertimeApprovalsCount = pendingOvertime.length;
      pendingApprovalsCount = pendingLeave.length + pendingOvertime.length;
      pendingApprovalsPreview = pendingLeave.slice(0, 4);

      const allEmps = Array.from(this.employees.values());
      const scopedEmps =
        actor.role === 'ADMIN'
          ? allEmps
          : allEmps.filter((e) => e.managerId === actor.employeeId);

      const onLeaveToday = Array.from(this.leaveRequests.values()).filter(
        (r) =>
          r.status === 'APPROVED' &&
          r.startDate <= today &&
          r.endDate >= today &&
          scopedEmps.some((e) => e.id === r.employeeId)
      ).length;

      teamStats = {
        totalHeadcount: scopedEmps.length,
        onLeaveToday,
        pendingRequests: pendingApprovalsCount,
        directReportsCount: allEmps.filter((e) => e.managerId === actor.employeeId).length,
      };
    }

    const activeInternal = this.getActiveShiftInternal(actor.employeeId);
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);

    return {
      profile,
      balances,
      upcomingLeaves,
      recentRequests: myRequests.slice(0, 5),
      pendingApprovalsCount,
      pendingOvertimeApprovalsCount,
      pendingApprovalsPreview,
      teamStats,
      activeShift: activeInternal ? this.projectAttendanceRecord(activeInternal) : null,
      todayMinutes: this.computeEmployeeMinutes(actor.employeeId, todayStart.getTime()),
    };
  }
}

export const store = new ProHrStore();
