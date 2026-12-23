/* eslint-disable @typescript-eslint/no-explicit-any */
// src/app/middlewares/auth.ts
import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import config from '../config';
import { User } from '../modules/user/user.model';

// Role hierarchy — higher index = higher authority
const ROLE_HIERARCHY: Record<string, number> = {
  parent: 1,
  student: 2,
  mentor: 3,
  trainingManager: 4,
  admin: 5,
  superAdmin: 6,
};

// A login lasts long, so each one is checked against the account: a blocked or deleted person is out, and a
// changed role counts at once. The answer is kept for half a minute to spare the database.
type Account = { role: string; open: boolean; loginsFrom: number };
const accounts = new Map<string, { until: number; account: Account | null }>();
export const forgetAccount = (id: string) => accounts.delete(id);
const accountOf = async (id: string): Promise<Account | null> => {
  const kept = accounts.get(id);
  if (kept && kept.until > Date.now()) return kept.account;
  const user = await User.findById(id).select('role status isDeleted loginsFrom').lean();
  const account = user && { role: user.role, open: !user.isDeleted && user.status === 'active', loginsFrom: user.loginsFrom ? +user.loginsFrom : 0 };
  if (accounts.size > 5000) accounts.clear();
  accounts.set(id, { until: Date.now() + 30000, account });
  return account;
};

// JWT Authentication middleware
export const authMiddleware = async (req: Request, res: Response, next: NextFunction) => {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ success: false, message: 'Unauthorized access' });
  }

  const token = authHeader.split(' ')[1];

  try {
    const decoded = jwt.verify(token, config.jwt.access_secret) as any;
    let account: Account | null | undefined;
    try {
      account = await accountOf(String(decoded._id));
    } catch {
      account = undefined; // the database did not answer: the login itself is still valid
    }
    if (account === null || (account && (!account.open || (decoded.iat + 1) * 1000 <= account.loginsFrom)))
      return res.status(401).json({ success: false, message: 'Please log in again' });
    if (account) decoded.role = account.role;
    // A super admin in someone's panel (People.viewAs): only while they are still one
    if (decoded.viewBy) {
      const viewer = await accountOf(String(decoded.viewBy));
      if (!viewer?.open || viewer.role !== 'superAdmin' || (decoded.iat + 1) * 1000 <= viewer.loginsFrom || !['mentor', 'student'].includes(decoded.role))
        return res.status(401).json({ success: false, message: 'Please log in again' });
    }
    (req as any).user = decoded;
  } catch (err) {
    // 401, so the dashboard signs the person out and sends them to log in, instead of showing empty pages
    return res.status(401).json({ success: false, message: 'Invalid or expired token' });
  }
  next();
};

// For pages anyone may open that show more to a logged-in person: a missing or bad login just means a visitor
export const optionalAuth = (req: Request, res: Response, next: NextFunction) => {
  if (!req.headers.authorization?.startsWith('Bearer ')) return next();
  const visitor = { status: () => visitor, json: () => next() } as unknown as Response;
  return authMiddleware(req, visitor, next);
};

// Role-based Authorization middleware
// Usage: authorize('admin', 'trainingManager') → only these roles + superAdmin can access
export const authorize = (...allowedRoles: string[]) => {
  return (req: Request, res: Response, next: NextFunction) => {
    const user = (req as any).user;

    if (!user || !user.role) {
      return res.status(403).json({ success: false, message: 'Access denied: No role found' });
    }

    const userRole = user.role;

    // superAdmin always has access
    if (userRole === 'superAdmin') {
      return next();
    }

    // Check if user's role is in the allowed list
    if (allowedRoles.includes(userRole)) {
      return next();
    }

    return res.status(403).json({
      success: false,
      message: `Access denied: '${userRole}' role is not authorized for this action`,
    });
  };
};

