import path from 'node:path';
import express from 'express';
import dotenv from 'dotenv';
import { createServer as createViteServer } from 'vite';
import { store, DomainError } from './src/server/store.ts';
import { signAccessToken, verifyPassword } from './src/server/lib/crypto.ts';
import {
  handleApiError,
  requireAuth,
  requireRole,
  type AuthenticatedRequest,
} from './src/server/middleware/auth.ts';
import type { UserRole } from './src/shared/types.ts';

dotenv.config();

async function bootstrap(): Promise<void> {
  await store.init();

  const app = express();
  app.use(express.json({ limit: '1mb' }));

  // --- Security Headers (no wildcard CORS, no X-Frame-Options for AI Studio iframe) ---
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  // --- Auth routes ---
  app.post('/api/auth/demo', (req, res) => {
    try {
      const requestedRole = String(req.body?.role ?? '').toUpperCase();
      if (
        requestedRole !== 'ADMIN' &&
        requestedRole !== 'MANAGER' &&
        requestedRole !== 'EMPLOYEE'
      ) {
        throw new DomainError(400, 'Select Admin, Manager, or Employee.');
      }

      const found = store.getDemoUserByRole(requestedRole as UserRole);
      if (!found) {
        throw new DomainError(404, 'Demo account is unavailable.');
      }

      const token = signAccessToken({
        userId: found.user.id,
        employeeId: found.employee.id,
        email: found.user.email,
        role: found.user.role,
      });

      const bundle = store.getAuthBundleForUser(found.user.id);
      res.json({ token, ...bundle });
    } catch (error) {
      handleApiError(res, error);
    }
  });

  app.post('/api/auth/register', async (req, res) => {
    try {
      const created = await store.registerEmployee({
        firstName: String(req.body?.firstName ?? ''),
        lastName: String(req.body?.lastName ?? ''),
        email: String(req.body?.email ?? ''),
        password: String(req.body?.password ?? ''),
        jobTitle: typeof req.body?.jobTitle === 'string' ? req.body.jobTitle : undefined,
        departmentId:
          typeof req.body?.departmentId === 'string' ? req.body.departmentId : undefined,
      });

      const token = signAccessToken(created);
      const bundle = store.getAuthBundleForUser(created.userId);
      res.status(201).json({ token, ...bundle });
    } catch (error) {
      handleApiError(res, error);
    }
  });

  app.post('/api/auth/login', async (req, res) => {
    try {
      const email = String(req.body?.email ?? '').trim().toLowerCase();
      const password = String(req.body?.password ?? '');
      if (!email || !password) {
        throw new DomainError(400, 'Email and password are required.');
      }

      const user = store.findUserByEmail(email);
      if (!user || !user.isActive) {
        throw new DomainError(401, 'Invalid email or password.');
      }

      if (user.isDemoAccount) {
        throw new DomainError(
          401,
          'Use the quick demo role buttons to explore this workspace account, or register a new email.'
        );
      }

      const valid = await verifyPassword(password, user.passwordHash);
      if (!valid) {
        throw new DomainError(401, 'Invalid email or password.');
      }

      store.recordLogin(user.id);
      const bundle = store.getAuthBundleForUser(user.id);
      const token = signAccessToken(bundle.user);
      res.json({ token, ...bundle });
    } catch (error) {
      handleApiError(res, error);
    }
  });

  app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      const bundle = store.getAuthBundleForUser(req.user!.userId);
      res.json(bundle);
    } catch (error) {
      handleApiError(res, error);
    }
  });

  // --- Dashboard ---
  app.get('/api/dashboard', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      const summary = store.getDashboardSummary({
        role: req.user!.role,
        employeeId: req.user!.employeeId,
      });
      res.json(summary);
    } catch (error) {
      handleApiError(res, error);
    }
  });

  // --- Departments ---
  app.get('/api/departments', requireAuth, (_req, res) => {
    res.json({ departments: store.listDepartments() });
  });

  app.post(
    '/api/departments',
    requireAuth,
    requireRole('ADMIN'),
    (req: AuthenticatedRequest, res) => {
      try {
        const department = store.createDepartment(String(req.body?.name ?? ''));
        res.status(201).json({ department });
      } catch (error) {
        handleApiError(res, error);
      }
    }
  );

  // --- Employees / Directory ---
  app.get('/api/employees', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      const search = typeof req.query.search === 'string' ? req.query.search : '';
      const departmentId =
        typeof req.query.departmentId === 'string' ? req.query.departmentId : '';
      const employees = store.listEmployees(
        { role: req.user!.role, employeeId: req.user!.employeeId },
        { search, departmentId }
      );
      res.json({ employees });
    } catch (error) {
      handleApiError(res, error);
    }
  });

  app.get('/api/employees/:employeeId', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      const employee = store.getEmployeeById(
        { role: req.user!.role, employeeId: req.user!.employeeId },
        String(req.params.employeeId)
      );
      res.json({ employee });
    } catch (error) {
      handleApiError(res, error);
    }
  });

  app.post(
    '/api/employees',
    requireAuth,
    requireRole('ADMIN'),
    async (req: AuthenticatedRequest, res) => {
      try {
        const employee = await store.createEmployee({
          firstName: String(req.body?.firstName ?? ''),
          lastName: String(req.body?.lastName ?? ''),
          email: String(req.body?.email ?? ''),
          jobTitle: String(req.body?.jobTitle ?? ''),
          departmentId: String(req.body?.departmentId ?? ''),
          managerId:
            typeof req.body?.managerId === 'string' && req.body.managerId.trim()
              ? req.body.managerId.trim()
              : null,
          role: (req.body?.role ?? 'EMPLOYEE') as UserRole,
          location: String(req.body?.location ?? ''),
          hireDate: String(req.body?.hireDate ?? ''),
          phone: typeof req.body?.phone === 'string' ? req.body.phone : undefined,
        });
        res.status(201).json({ employee });
      } catch (error) {
        handleApiError(res, error);
      }
    }
  );

  app.patch('/api/employees/:employeeId/profile', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      const employee = store.updateEmployeeProfile(
        { role: req.user!.role, employeeId: req.user!.employeeId },
        String(req.params.employeeId),
        {
          phone: typeof req.body?.phone === 'string' ? req.body.phone : undefined,
          location: typeof req.body?.location === 'string' ? req.body.location : undefined,
          emergencyContactName:
            typeof req.body?.emergencyContactName === 'string'
              ? req.body.emergencyContactName
              : undefined,
          emergencyContactPhone:
            typeof req.body?.emergencyContactPhone === 'string'
              ? req.body.emergencyContactPhone
              : undefined,
          emergencyContactRelationship:
            typeof req.body?.emergencyContactRelationship === 'string'
              ? req.body.emergencyContactRelationship
              : undefined,
          avatarUrl:
            req.body?.avatarUrl === null || typeof req.body?.avatarUrl === 'string'
              ? req.body.avatarUrl
              : undefined,
        }
      );
      res.json({ employee });
    } catch (error) {
      handleApiError(res, error);
    }
  });

  app.patch(
    '/api/employees/:employeeId/role',
    requireAuth,
    requireRole('ADMIN'),
    (req: AuthenticatedRequest, res) => {
      try {
        const nextRole = String(req.body?.role ?? '').toUpperCase();
        if (nextRole !== 'ADMIN' && nextRole !== 'MANAGER' && nextRole !== 'EMPLOYEE') {
          throw new DomainError(400, 'Invalid role specified.');
        }
        const employee = store.updateEmployeeRole(
          String(req.params.employeeId),
          nextRole as UserRole
        );
        res.json({ employee });
      } catch (error) {
        handleApiError(res, error);
      }
    }
  );

  // --- Approvers (HR Manager / Department Manager) ---
  app.get('/api/approvers', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      const approvers = store.listApprovers(req.user!.employeeId);
      res.json({ approvers });
    } catch (error) {
      handleApiError(res, error);
    }
  });

  // --- Leave & Time Off ---
  app.get('/api/leaves/balances', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      const year = Number(req.query.year) || 2027;
      const balances = store.getBalancesForEmployee(req.user!.employeeId, year);
      res.json({ balances, year });
    } catch (error) {
      handleApiError(res, error);
    }
  });

  app.get('/api/leaves/mine', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      const requests = store.listMyLeaveRequests(req.user!.employeeId);
      const balances = store.getBalancesForEmployee(req.user!.employeeId, 2027);
      res.json({ requests, balances });
    } catch (error) {
      handleApiError(res, error);
    }
  });

  app.get(
    '/api/leaves/approvals',
    requireAuth,
    requireRole('ADMIN', 'MANAGER'),
    (req: AuthenticatedRequest, res) => {
      try {
        const requests = store.listApprovalQueue({
          role: req.user!.role,
          employeeId: req.user!.employeeId,
        });
        res.json({ requests });
      } catch (error) {
        handleApiError(res, error);
      }
    }
  );

  app.post('/api/leaves', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      const result = store.createLeaveRequest(req.user!.employeeId, {
        leaveType: req.body?.leaveType,
        startDate: String(req.body?.startDate ?? ''),
        endDate: String(req.body?.endDate ?? ''),
        notes: String(req.body?.notes ?? ''),
        approverId:
          typeof req.body?.approverId === 'string' ? req.body.approverId : undefined,
      });
      res.status(201).json(result);
    } catch (error) {
      handleApiError(res, error);
    }
  });

  app.post('/api/leaves/:requestId/cancel', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      const result = store.cancelLeaveRequest(
        req.user!.employeeId,
        String(req.params.requestId)
      );
      res.json(result);
    } catch (error) {
      handleApiError(res, error);
    }
  });

  app.patch(
    '/api/leaves/:requestId/decision',
    requireAuth,
    requireRole('ADMIN', 'MANAGER'),
    (req: AuthenticatedRequest, res) => {
      try {
        const decision = String(req.body?.decision ?? '').toUpperCase();
        if (decision !== 'APPROVED' && decision !== 'REJECTED') {
          throw new DomainError(400, 'Decision must be APPROVED or REJECTED.');
        }
        const request = store.decideLeaveRequest(
          {
            userId: req.user!.userId,
            role: req.user!.role,
            employeeId: req.user!.employeeId,
          },
          String(req.params.requestId),
          decision,
          typeof req.body?.reviewNote === 'string' ? req.body.reviewNote : undefined
        );
        res.json({ request });
      } catch (error) {
        handleApiError(res, error);
      }
    }
  );

  // --- Overtime Requests ---
  app.get('/api/overtime/mine', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      const requests = store.listMyOvertimeRequests(req.user!.employeeId);
      res.json({ requests });
    } catch (error) {
      handleApiError(res, error);
    }
  });

  app.get(
    '/api/overtime/approvals',
    requireAuth,
    requireRole('ADMIN', 'MANAGER'),
    (req: AuthenticatedRequest, res) => {
      try {
        const requests = store.listOvertimeApprovalQueue({
          role: req.user!.role,
          employeeId: req.user!.employeeId,
        });
        res.json({ requests });
      } catch (error) {
        handleApiError(res, error);
      }
    }
  );

  app.post('/api/overtime', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      const request = store.createOvertimeRequest(req.user!.employeeId, {
        workDate: String(req.body?.workDate ?? ''),
        startTime: String(req.body?.startTime ?? ''),
        endTime: String(req.body?.endTime ?? ''),
        notes: String(req.body?.notes ?? ''),
        approverId:
          typeof req.body?.approverId === 'string' ? req.body.approverId : undefined,
      });
      res.status(201).json({ request });
    } catch (error) {
      handleApiError(res, error);
    }
  });

  app.post('/api/overtime/:requestId/cancel', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      const request = store.cancelOvertimeRequest(
        req.user!.employeeId,
        String(req.params.requestId)
      );
      res.json({ request });
    } catch (error) {
      handleApiError(res, error);
    }
  });

  app.patch(
    '/api/overtime/:requestId/decision',
    requireAuth,
    requireRole('ADMIN', 'MANAGER'),
    (req: AuthenticatedRequest, res) => {
      try {
        const decision = String(req.body?.decision ?? '').toUpperCase();
        if (decision !== 'APPROVED' && decision !== 'REJECTED') {
          throw new DomainError(400, 'Decision must be APPROVED or REJECTED.');
        }
        const request = store.decideOvertimeRequest(
          {
            userId: req.user!.userId,
            role: req.user!.role,
            employeeId: req.user!.employeeId,
          },
          String(req.params.requestId),
          decision,
          typeof req.body?.reviewNote === 'string' ? req.body.reviewNote : undefined
        );
        res.json({ request });
      } catch (error) {
        handleApiError(res, error);
      }
    }
  );

  // --- Attendance (Time In / Time Out with Location) ---
  app.get('/api/attendance', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      const scope = req.query.scope === 'team' ? 'team' : 'mine';
      const search = typeof req.query.search === 'string' ? req.query.search : '';
      const todayOnly = req.query.todayOnly === 'true';
      const summary = store.getAttendanceSummary(
        { role: req.user!.role, employeeId: req.user!.employeeId },
        { scope, search, todayOnly }
      );
      res.json(summary);
    } catch (error) {
      handleApiError(res, error);
    }
  });

  app.post('/api/attendance/clock-in', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      const record = store.clockIn(req.user!.employeeId, {
        locationLabel: String(req.body?.locationLabel ?? ''),
        latitude:
          typeof req.body?.latitude === 'number' ? req.body.latitude : null,
        longitude:
          typeof req.body?.longitude === 'number' ? req.body.longitude : null,
        notes: typeof req.body?.notes === 'string' ? req.body.notes : undefined,
      });
      res.status(201).json({ record });
    } catch (error) {
      handleApiError(res, error);
    }
  });

  app.post('/api/attendance/clock-out', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      const record = store.clockOut(req.user!.employeeId, {
        locationLabel: String(req.body?.locationLabel ?? ''),
        latitude:
          typeof req.body?.latitude === 'number' ? req.body.latitude : null,
        longitude:
          typeof req.body?.longitude === 'number' ? req.body.longitude : null,
        notes: typeof req.body?.notes === 'string' ? req.body.notes : undefined,
      });
      res.json({ record });
    } catch (error) {
      handleApiError(res, error);
    }
  });

  app.post(
    '/api/attendance/offices',
    requireAuth,
    requireRole('ADMIN'),
    (req: AuthenticatedRequest, res) => {
      try {
        const parseFiniteNumber = (value: unknown): number => {
          if (typeof value === 'number') return value;
          if (typeof value === 'string' && value.trim() !== '') return Number(value);
          return NaN;
        };
        const office = store.createOfficeLocation({
          name: String(req.body?.name ?? ''),
          address: String(req.body?.address ?? ''),
          latitude: parseFiniteNumber(req.body?.latitude),
          longitude: parseFiniteNumber(req.body?.longitude),
          radiusMeters: parseFiniteNumber(req.body?.radiusMeters),
        });
        res.status(201).json({ office });
      } catch (error) {
        handleApiError(res, error);
      }
    }
  );

  // Unknown API route guard
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // --- Frontend serving ---
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      appType: 'spa',
    });
    // Vite 8 still emits transport.connect() in /@vite/client even with hmr/ws disabled,
    // which triggers failed WebSocket errors against unexposed port 24678 behind proxies.
    // Neutralize only the connect call while preserving Vite's real updateStyle/exports.
    app.get('/@vite/client', async (_req, res, next) => {
      try {
        const result = await vite.transformRequest('/@vite/client');
        if (!result?.code) {
          return next();
        }
        const patched = result.code.replace(
          'transport.connect(createHMRHandler(handleMessage));',
          '/* HMR WebSocket disabled in middleware mode */'
        );
        res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        res.send(patched);
      } catch {
        next();
      }
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const PORT = Number(process.env.PORT) || 3000;
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Pro HR server running on http://0.0.0.0:${PORT}`);
  });
}

bootstrap().catch((err) => {
  console.error('Failed to start Pro HR server:', err);
  process.exit(1);
});
