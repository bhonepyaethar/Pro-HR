import type { Request, Response, NextFunction } from 'express';
import { verifyAccessToken, type AuthTokenPayload } from '../lib/crypto.ts';
import type { UserRole } from '../../shared/types.ts';
import { DomainError, store } from '../store.ts';

export interface AuthenticatedRequest extends Request {
  user?: AuthTokenPayload;
}

/**
 * Verifies the Bearer access token and attaches req.user.
 */
export function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }

  const token = header.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }

  try {
    req.user = verifyAccessToken(token);
    next();
  } catch {
    res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
  }
}

/**
 * Enforces coarse-grained RBAC role checks.
 */
export function requireRole(...allowedRoles: UserRole[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!allowedRoles.includes(req.user.role)) {
      res.status(403).json({ error: 'You do not have permission to perform this action.' });
      return;
    }
    next();
  };
}

/**
 * Enforces fine-grained self / direct-manager / admin record ownership checks.
 */
export function requireEmployeeAccess(
  getTargetEmployeeId: (req: AuthenticatedRequest) => string | undefined
) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    const actor = req.user;
    if (!actor) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const targetId = getTargetEmployeeId(req);
    if (!targetId) {
      res.status(400).json({ error: 'Missing employee identifier.' });
      return;
    }
    if (actor.role === 'ADMIN' || actor.employeeId === targetId) {
      next();
      return;
    }
    if (actor.role === 'MANAGER' && store.isDirectReport(actor.employeeId, targetId)) {
      next();
      return;
    }
    res.status(403).json({ error: 'You do not have access to this record.' });
  };
}

/**
 * Maps DomainError and unexpected errors to clean JSON responses without leaking internals.
 */
export function handleApiError(res: Response, error: unknown): void {
  if (error instanceof DomainError) {
    res.status(error.statusCode).json({ error: error.message });
    return;
  }
  console.error('Unhandled API error:', error);
  res.status(500).json({ error: 'Something went wrong. Please try again.' });
}
