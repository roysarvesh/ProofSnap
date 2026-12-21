import type { Request, Response, NextFunction } from 'express';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import fs from 'node:fs';
import path from 'node:path';
import type { UserRole } from '../../src/types/domain';
import { verifyDemoSessionToken } from '../demo/demoSession';

export interface AuthenticatedUser {
  uid: string;
  email: string;
  emailVerified: boolean;
  name?: string;
  role?: UserRole;
  isDemo?: boolean;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      authUser?: AuthenticatedUser;
    }
  }
}

interface FirebaseAppletConfig {
  projectId: string;
}

function loadProjectId(): string {
  const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
  const raw = fs.readFileSync(configPath, 'utf8');
  const parsed = JSON.parse(raw) as FirebaseAppletConfig;
  return parsed.projectId;
}

const projectId = loadProjectId();
const FIREBASE_JWKS = createRemoteJWKSet(
  new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'),
);

export const ADMIN_EMAIL = 'sarveshkumarroy007@gmail.com';

export async function verifyFirebaseBearerToken(token: string): Promise<AuthenticatedUser> {
  const { payload } = await jwtVerify(token, FIREBASE_JWKS, {
    issuer: `https://securetoken.google.com/${projectId}`,
    audience: projectId,
  });

  const uid = typeof payload.sub === 'string' ? payload.sub : '';
  const email = typeof payload.email === 'string' ? payload.email : '';
  const emailVerified = payload.email_verified === true;
  const name = typeof payload.name === 'string' ? payload.name : undefined;

  if (!uid || !email || !emailVerified) {
    throw new Error('Verified Firebase user identity required.');
  }

  return { uid, email, emailVerified, name, isDemo: false };
}

function extractBearerToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice('Bearer '.length).trim();
  if (!token || token.length > 8192) return null;
  return token;
}

/**
 * Strictly requires a verified production Firebase Auth ID token.
 * Rejects Demo Mode tokens so production-only routes remain isolated.
 */
export async function requireFirebaseAuth(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const token = extractBearerToken(req);
    if (!token) {
      res.status(401).json({ error: 'Missing Authorization Bearer token.' });
      return;
    }
    if (token.startsWith('demo.')) {
      res.status(403).json({ error: 'Demo sessions cannot access production-only endpoints.' });
      return;
    }
    req.authUser = await verifyFirebaseBearerToken(token);
    next();
  } catch (err) {
    res.status(401).json({
      error: err instanceof Error ? err.message : 'Invalid or expired authentication token.',
    });
  }
}

/**
 * Accepts either a verified Firebase Auth ID token (production scope)
 * OR a signed Demo Mode sandbox token (strictly isolated to demo_data/).
 */
export async function requireAuthOrDemo(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const token = extractBearerToken(req);
    if (!token) {
      res.status(401).json({ error: 'Missing Authorization Bearer token.' });
      return;
    }
    if (token.startsWith('demo.')) {
      const demoAcc = verifyDemoSessionToken(token);
      if (!demoAcc) {
        res.status(401).json({ error: 'Demo session is invalid, expired, or Demo Mode is disabled.' });
        return;
      }
      req.authUser = {
        uid: demoAcc.uid,
        email: demoAcc.email,
        emailVerified: true,
        name: demoAcc.name,
        role: demoAcc.role,
        isDemo: true,
      };
      next();
      return;
    }
    req.authUser = await verifyFirebaseBearerToken(token);
    next();
  } catch (err) {
    res.status(401).json({
      error: err instanceof Error ? err.message : 'Invalid or expired authentication token.',
    });
  }
}

export async function requireAdminFirebaseAuth(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  await requireFirebaseAuth(req, res, () => {
    if (req.authUser?.email.toLowerCase() !== ADMIN_EMAIL.toLowerCase()) {
      res.status(403).json({ error: 'Administrator privileges required.' });
      return;
    }
    next();
  });
}
