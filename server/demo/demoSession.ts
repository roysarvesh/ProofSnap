import crypto from 'node:crypto';
import type { DemoAccountInfo, UserProfile } from '../../src/types/domain';

export const DEMO_ACCOUNTS: DemoAccountInfo[] = [
  {
    uid: 'demo_mgr_rahul',
    name: 'Rahul Sharma',
    email: 'rahul.manager@proofsnap.demo',
    role: 'property_manager',
    label: 'Account A · Property Manager',
    organization: 'NCR Residential Inspections (Demo)',
    description: 'Full access to all 5 demo properties, 10 inspections, audit chain, and sample reports.',
  },
  {
    uid: 'demo_lld_ananya',
    name: 'Ananya Mehta',
    email: 'ananya.landlord@proofsnap.demo',
    role: 'landlord',
    label: 'Account B · Landlord',
    organization: 'Mehta Residential Holdings (Demo)',
    description: 'Landlord view across Green Residency, Skyline Heights, Urban Nest, Maple Residency & Lakeview Homes.',
  },
  {
    uid: 'demo_tnt_arjun',
    name: 'Arjun Verma',
    email: 'arjun.tenant@proofsnap.demo',
    role: 'tenant',
    label: 'Account C · Tenant (Green Residency)',
    organization: 'Tenant — PROP-001 (Demo)',
    description: 'Scoped exclusively to Green Residency (PROP-001) including the Living Room wall crack dispute.',
  },
  {
    uid: 'demo_tnt_priya',
    name: 'Priya Kapoor',
    email: 'priya.tenant@proofsnap.demo',
    role: 'tenant',
    label: 'Account D · Tenant (Skyline Heights)',
    organization: 'Tenant — PROP-002 (Demo)',
    description: 'Scoped exclusively to Skyline Heights (PROP-002) with bathroom leakage and lighting tests.',
  },
];

const DEMO_TOKEN_SECRET =
  process.env.DEMO_SESSION_SECRET && process.env.DEMO_SESSION_SECRET.length >= 16
    ? process.env.DEMO_SESSION_SECRET
    : crypto.randomBytes(32).toString('hex');

let demoModeEnabled = process.env.PROOFSNAP_DEMO_MODE !== 'false';

export function isDemoModeEnabled(): boolean {
  return demoModeEnabled;
}

export function setDemoModeEnabled(enabled: boolean): boolean {
  demoModeEnabled = enabled;
  return demoModeEnabled;
}

export function getDemoAccountByUid(uid: string): DemoAccountInfo | undefined {
  return DEMO_ACCOUNTS.find((a) => a.uid === uid);
}

export const DEMO_DEFAULT_CONTACTS: Record<
  string,
  { phone: string; city: string; preferredLanguage: string; supportChannelPreference: 'email' | 'phone' | 'both' }
> = {
  demo_mgr_rahul: {
    phone: '+91 98104 22019',
    city: 'Gurugram, NCR',
    preferredLanguage: 'English',
    supportChannelPreference: 'both',
  },
  demo_lld_ananya: {
    phone: '+91 98201 77431',
    city: 'Mumbai, MH',
    preferredLanguage: 'English',
    supportChannelPreference: 'email',
  },
  demo_tnt_arjun: {
    phone: '+91 99103 64582',
    city: 'Noida, NCR',
    preferredLanguage: 'Hindi / English',
    supportChannelPreference: 'both',
  },
  demo_tnt_priya: {
    phone: '+91 98711 50328',
    city: 'Bengaluru, KA',
    preferredLanguage: 'English',
    supportChannelPreference: 'phone',
  },
};

export function toDemoUserProfile(account: DemoAccountInfo): UserProfile {
  const contact = DEMO_DEFAULT_CONTACTS[account.uid];
  return {
    uid: account.uid,
    email: account.email,
    displayName: account.name,
    role: account.role,
    organization: account.organization,
    phone: contact?.phone || '+91 98000 00000',
    city: contact?.city || 'New Delhi',
    preferredLanguage: contact?.preferredLanguage || 'English',
    supportChannelPreference: contact?.supportChannelPreference || 'both',
  };
}

/**
 * Issues a short-lived HMAC-signed bearer token strictly scoped to a fictional demo account.
 * Never grants access to real Firestore records or production user uploads.
 */
export function issueDemoSessionToken(uid: string, ttlSeconds = 3600 * 8): {
  token: string;
  expiresAt: string;
  account: DemoAccountInfo;
} {
  if (!demoModeEnabled) {
    throw new Error('Demo Mode is currently disabled by an administrator.');
  }
  const account = getDemoAccountByUid(uid);
  if (!account) {
    throw new Error('Unknown fictional demo account.');
  }
  const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
  const payloadB64 = Buffer.from(
    JSON.stringify({
      uid: account.uid,
      email: account.email,
      role: account.role,
      name: account.name,
      exp,
      scope: 'demo_sandbox',
    }),
    'utf8',
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', DEMO_TOKEN_SECRET)
    .update(payloadB64)
    .digest('base64url');
  return {
    token: `demo.${payloadB64}.${sig}`,
    expiresAt: new Date(exp * 1000).toISOString(),
    account,
  };
}

export function verifyDemoSessionToken(token: string): DemoAccountInfo | null {
  if (!demoModeEnabled || !token.startsWith('demo.')) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [, payloadB64, sig] = parts;
  const expected = crypto
    .createHmac('sha256', DEMO_TOKEN_SECRET)
    .update(payloadB64)
    .digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;

  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as {
      uid: string;
      exp: number;
      scope: string;
    };
    if (parsed.scope !== 'demo_sandbox') return null;
    if (!parsed.exp || parsed.exp < Math.floor(Date.now() / 1000)) return null;
    return getDemoAccountByUid(parsed.uid) ?? null;
  } catch {
    return null;
  }
}
