import { Request, Response, NextFunction } from 'express';
import { UserProfile } from '@bulkup/shared';
import { AuthHttpError, AuthService } from '../services/authService';

export interface AuthenticatedRequest extends Request {
  user?: UserProfile;
}

function extractBearerToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return null;
  }
  return authHeader.slice('Bearer '.length).trim() || null;
}

/**
 * Requires a valid JWT Bearer token and loads the corresponding user profile.
 */
export async function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const token = extractBearerToken(req);
    if (!token) {
      return res.status(401).json({
        error: 'UNAUTHORIZED',
        message: 'Authentication required. Please sign in with WhatsApp OTP.',
      });
    }

    const payload = AuthService.verifyToken(token);
    const user = await AuthService.getUserById(payload.userId);
    if (!user) {
      return res.status(401).json({
        error: 'UNAUTHORIZED',
        message: 'Account not found. Please sign in again.',
      });
    }

    req.user = user;
    return next();
  } catch (err: any) {
    if (err instanceof AuthHttpError) {
      return res.status(err.statusCode).json({ error: err.code || 'UNAUTHORIZED', message: err.message });
    }
    return res.status(401).json({ error: 'UNAUTHORIZED', message: 'Invalid or expired session.' });
  }
}

/**
 * Attaches req.user when a valid token is present, but allows unauthenticated requests to proceed.
 */
export async function optionalAuth(
  req: AuthenticatedRequest,
  _res: Response,
  next: NextFunction
) {
  try {
    const token = extractBearerToken(req);
    if (token) {
      const payload = AuthService.verifyToken(token);
      const user = await AuthService.getUserById(payload.userId);
      if (user) {
        req.user = user;
      }
    }
  } catch {
    // Ignore invalid optional token for public radar browse
  }
  return next();
}

/**
 * Blocks creating pings, pair requests, or auto-matching until the user adds their name.
 */
export function requireProfileName(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  const name = req.user?.name?.trim() || '';
  if (name.length < 2) {
    return res.status(400).json({
      error: 'NAME_REQUIRED',
      message: 'Please add your name to your profile before creating a request.',
    });
  }
  return next();
}
