import pkg from 'bcryptjs';
const { hash: _hash, compare: _compare } = pkg;
import jwt from 'jsonwebtoken';
import { config } from './config.js';
import type { Request, Response, NextFunction } from 'express';

export interface JwtPayload {
  userId: string;
  username: string;
  role: string;
}

export async function hashPassword(password: string): Promise<string> {
  return _hash(password, 10);
}

export async function comparePassword(password: string, hash: string): Promise<boolean> {
  return _compare(password, hash);
}

export function generateToken(payload: JwtPayload): string {
  return jwt.sign(payload, config.jwt.secret as string, { expiresIn: config.jwt.expiresIn } as any);
}

export function verifyToken(token: string): JwtPayload {
  return jwt.verify(token, config.jwt.secret as string) as JwtPayload;
}

export function authMiddleware(req: Request, _res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith('Bearer ')) {
    _res.status(401).json({ code: 401, message: '未登录或登录已过期' });
    return;
  }
  try {
    const token = authHeader.slice(7);
    const payload = verifyToken(token);
    (req as any).user = payload;
    next();
  } catch {
    _res.status(401).json({ code: 401, message: '登录已过期，请重新登录' });
  }
}

export function roleMiddleware(...roles: string[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    const user = (req as any).user as JwtPayload | undefined;
    if (!user) {
      _res.status(401).json({ code: 401, message: '未登录' });
      return;
    }
    if (!roles.includes(user.role)) {
      _res.status(403).json({ code: 403, message: '权限不足' });
      return;
    }
    next();
  };
}
