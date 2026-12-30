import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { UserProfile } from '../../src/types/domain';

export interface StoredAdminCredentials {
  adminId: string;
  displayName: string;
  email: string;
  organization: string;
  salt: string;
  passwordHash: string;
  createdAt: string;
  updatedAt: string;
}

export interface AdminSessionPayload {
  uid: string;
  adminId: string;
  email: string;
  name: string;
  role: 'admin';
  scope: 'proofsnap_master_admin';
  exp: number;
}

export interface AdminAuthStatus {
  configured: boolean;
  mode: 'env_secret' | 'claimed_profile' | 'needs_setup';
  defaultAdminIdHint: string;
  displayName?: string;
}

const DEFAULT_FOUNDER_EMAIL = 'sarveshkumarroy007@gmail.com';
const ADMIN_UID = 'proofsnap_admin';

// Session signing key: reads process.env or falls back to a cryptographically strong ephemeral key
const ADMIN_TOKEN_SECRET =
  process.env.ADMIN_SESSION_SECRET && process.env.ADMIN_SESSION_SECRET.length >= 16
    ? process.env.ADMIN_SESSION_SECRET
    : crypto.randomBytes(32).toString('hex');

// Simple in-memory brute-force protection for admin login
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILED_ATTEMPTS = 8;
const failedLoginTracker = new Map<string, { count: number; firstAttemptMs: number }>();

function resolveAdminStorePath(): string {
  const preferredDir = path.resolve(process.cwd(), 'data', 'admin');
  try {
    fs.mkdirSync(preferredDir, { recursive: true, mode: 0o700 });
    fs.accessSync(preferredDir, fs.constants.W_OK);
    return path.join(preferredDir, 'admin_credentials.json');
  } catch {
    const fallbackDir = path.join(os.tmpdir(), 'proofsnap', 'admin');
    fs.mkdirSync(fallbackDir, { recursive: true, mode: 0o700 });
    return path.join(fallbackDir, 'admin_credentials.json');
  }
}

function readStoredAdminCredentials(): StoredAdminCredentials | null {
  try {
    const filePath = resolveAdminStorePath();
    if (!fs.existsSync(filePath)) return null;
    const raw = fs.readFileSync(filePath, 'utf8');
    const parsed = JSON.parse(raw) as Partial<StoredAdminCredentials>;
    if (
      typeof parsed.adminId === 'string' &&
      typeof parsed.passwordHash === 'string' &&
      typeof parsed.salt === 'string'
    ) {
      return {
        adminId: parsed.adminId,
        displayName: parsed.displayName || 'ProofSnap Master Admin',
        email: parsed.email || DEFAULT_FOUNDER_EMAIL,
        organization: parsed.organization || 'ProofSnap Master Administration',
        salt: parsed.salt,
        passwordHash: parsed.passwordHash,
        createdAt: parsed.createdAt || new Date().toISOString(),
        updatedAt: parsed.updatedAt || new Date().toISOString(),
      };
    }
    return null;
  } catch {
    return null;
  }
}

function writeStoredAdminCredentials(creds: StoredAdminCredentials): void {
  const filePath = resolveAdminStorePath();
  fs.writeFileSync(filePath, JSON.stringify(creds, null, 2), { encoding: 'utf8', mode: 0o600 });
}

function hashPasswordScrypt(password: string, saltHex: string): string {
  return crypto.scryptSync(password, saltHex, 64, { N: 16384, r: 8, p: 1 }).toString('hex');
}

function timingSafeStringEqual(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a, 'utf8').digest();
  const hashB = crypto.createHash('sha256').update(b, 'utf8').digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

function getEnvAdminConfig(): { adminId: string; password: string } | null {
  const envPass = process.env.PROOFSNAP_ADMIN_PASSWORD?.trim();
  if (!envPass) return null;
  const envId = process.env.PROOFSNAP_ADMIN_ID?.trim() || DEFAULT_FOUNDER_EMAIL;
  return { adminId: envId, password: envPass };
}

export function getAdminAuthStatus(): AdminAuthStatus {
  const envCfg = getEnvAdminConfig();
  if (envCfg) {
    return {
      configured: true,
      mode: 'env_secret',
      defaultAdminIdHint: envCfg.adminId.includes('@') ? 'Configured via server secret' : 'Admin ID configured',
      displayName: 'ProofSnap Master Admin',
    };
  }
  const stored = readStoredAdminCredentials();
  if (stored) {
    return {
      configured: true,
      mode: 'claimed_profile',
      defaultAdminIdHint: 'Admin profile claimed',
      displayName: stored.displayName,
    };
  }
  return {
    configured: false,
    mode: 'needs_setup',
    defaultAdminIdHint: DEFAULT_FOUNDER_EMAIL,
  };
}

export function getAdminUserProfile(overrides?: Partial<UserProfile>): UserProfile {
  const stored = readStoredAdminCredentials();
  const envCfg = getEnvAdminConfig();
  const resolvedId = envCfg?.adminId || stored?.adminId || DEFAULT_FOUNDER_EMAIL;
  const resolvedEmail = resolvedId.includes('@') ? resolvedId : stored?.email || DEFAULT_FOUNDER_EMAIL;
  return {
    uid: ADMIN_UID,
    email: resolvedEmail,
    displayName: stored?.displayName || 'ProofSnap Master Admin',
    role: 'admin',
    organization: stored?.organization || 'ProofSnap Master Administration',
    city: 'Global Control Plane',
    country: 'Global',
    timezone: 'UTC',
    preferredLanguage: 'English',
    supportChannelPreference: 'both',
    ...overrides,
  };
}

export function issueAdminSessionToken(
  profile: UserProfile,
  adminId: string,
  ttlSeconds = 3600 * 8,
): { token: string; expiresAt: string; profile: UserProfile } {
  const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
  const payload: AdminSessionPayload = {
    uid: ADMIN_UID,
    adminId,
    email: profile.email,
    name: profile.displayName,
    role: 'admin',
    scope: 'proofsnap_master_admin',
    exp,
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', ADMIN_TOKEN_SECRET)
    .update(payloadB64)
    .digest('base64url');
  return {
    token: `admin.${payloadB64}.${sig}`,
    expiresAt: new Date(exp * 1000).toISOString(),
    profile,
  };
}

export function verifyAdminSessionToken(token: string): AdminSessionPayload | null {
  if (!token.startsWith('admin.')) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [, payloadB64, sig] = parts;
  const expected = crypto
    .createHmac('sha256', ADMIN_TOKEN_SECRET)
    .update(payloadB64)
    .digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;

  try {
    const parsed = JSON.parse(
      Buffer.from(payloadB64, 'base64url').toString('utf8'),
    ) as Partial<AdminSessionPayload>;
    if (parsed.scope !== 'proofsnap_master_admin' || parsed.role !== 'admin') return null;
    if (!parsed.exp || parsed.exp < Math.floor(Date.now() / 1000)) return null;
    if (!parsed.uid || !parsed.adminId || !parsed.email) return null;
    return parsed as AdminSessionPayload;
  } catch {
    return null;
  }
}

export function setupInitialAdminProfile(input: {
  adminId: string;
  password: string;
  displayName?: string;
  email?: string;
}): { token: string; expiresAt: string; profile: UserProfile } {
  const status = getAdminAuthStatus();
  if (status.configured) {
    throw new Error(
      status.mode === 'env_secret'
        ? 'Admin credentials are already configured via server environment variables. Sign in with your Admin ID and password.'
        : 'Master Admin profile has already been claimed. Sign in with your Admin ID and password.',
    );
  }

  const normalizedId = input.adminId.trim();
  if (normalizedId.length < 3 || normalizedId.length > 120) {
    throw new Error('Admin ID must be between 3 and 120 characters.');
  }
  if (input.password.length < 8 || input.password.length > 128) {
    throw new Error('Admin password must be between 8 and 128 characters.');
  }

  const salt = crypto.randomBytes(16).toString('hex');
  const passwordHash = hashPasswordScrypt(input.password, salt);
  const now = new Date().toISOString();
  const displayName = (input.displayName?.trim() || 'ProofSnap Master Admin').slice(0, 80);
  const email = input.email?.trim() || (normalizedId.includes('@') ? normalizedId : DEFAULT_FOUNDER_EMAIL);

  const creds: StoredAdminCredentials = {
    adminId: normalizedId,
    displayName,
    email,
    organization: 'ProofSnap Master Administration',
    salt,
    passwordHash,
    createdAt: now,
    updatedAt: now,
  };
  writeStoredAdminCredentials(creds);

  const profile = getAdminUserProfile({
    displayName: creds.displayName,
    email: creds.email,
    organization: creds.organization,
  });
  return issueAdminSessionToken(profile, creds.adminId);
}

export function authenticateAdminCredentials(input: {
  adminId: string;
  password: string;
  clientKey: string;
}): { token: string; expiresAt: string; profile: UserProfile } {
  const now = Date.now();
  const record = failedLoginTracker.get(input.clientKey);
  if (record && now - record.firstAttemptMs < LOGIN_WINDOW_MS && record.count >= MAX_FAILED_ATTEMPTS) {
    throw new Error('Too many failed admin sign-in attempts. Please wait 15 minutes before retrying.');
  }

  const recordFailure = () => {
    const existing = failedLoginTracker.get(input.clientKey);
    if (!existing || now - existing.firstAttemptMs >= LOGIN_WINDOW_MS) {
      failedLoginTracker.set(input.clientKey, { count: 1, firstAttemptMs: now });
    } else {
      failedLoginTracker.set(input.clientKey, {
        count: existing.count + 1,
        firstAttemptMs: existing.firstAttemptMs,
      });
    }
  };

  const envCfg = getEnvAdminConfig();
  const submittedId = input.adminId.trim().toLowerCase();
  const submittedPass = input.password;

  // Server environment credentials always take precedence when configured
  if (envCfg) {
    const idMatches = timingSafeStringEqual(submittedId, envCfg.adminId.trim().toLowerCase());
    const passMatches = timingSafeStringEqual(submittedPass, envCfg.password);
    if (!idMatches || !passMatches) {
      recordFailure();
      throw new Error('Invalid Admin ID or password.');
    }
    failedLoginTracker.delete(input.clientKey);
    const profile = getAdminUserProfile();
    return issueAdminSessionToken(profile, envCfg.adminId);
  }

  const stored = readStoredAdminCredentials();
  if (!stored) {
    throw new Error('Admin profile is not yet configured. Complete first-run Admin Setup first.');
  }

  const idMatches = timingSafeStringEqual(submittedId, stored.adminId.trim().toLowerCase());
  const computedHash = hashPasswordScrypt(submittedPass, stored.salt);
  const hashMatches = timingSafeStringEqual(computedHash, stored.passwordHash);

  if (!idMatches || !hashMatches) {
    recordFailure();
    throw new Error('Invalid Admin ID or password.');
  }

  failedLoginTracker.delete(input.clientKey);
  const profile = getAdminUserProfile({
    displayName: stored.displayName,
    email: stored.email,
    organization: stored.organization,
  });
  return issueAdminSessionToken(profile, stored.adminId);
}
