import React, { useState } from 'react';
import { ShieldCheck, Layers, FileCheck2, ArrowRight, UserCheck } from 'lucide-react';
import {
  registerWithEmail,
  signInWithEmail,
  signInWithGooglePopup,
} from '../services/firebase';
import type { DemoAccountInfo, UserRole } from '../types/domain';
import { humanizeLabel } from '../utils/format';

interface AuthScreenProps {
  preferredRole: UserRole;
  onPreferredRoleChange: (role: UserRole) => void;
  demoModeEnabled: boolean;
  demoAccounts: DemoAccountInfo[];
  onDemoLogin: (uid: string) => Promise<void>;
}

export const AuthScreen: React.FC<AuthScreenProps> = ({
  preferredRole,
  onPreferredRoleChange,
  demoModeEnabled,
  demoAccounts,
  onDemoLogin,
}) => {
  const [authMode, setAuthMode] = useState<'google' | 'email_signin' | 'email_signup'>('google');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [demoBusyUid, setDemoBusyUid] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const handleGoogle = async () => {
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      await signInWithGooglePopup();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google sign-in failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      if (authMode === 'email_signup') {
        await registerWithEmail(email.trim(), password);
        setNotice(
          'Account created. Check your inbox and verify your email address before creating inspection records.',
        );
      } else {
        await signInWithEmail(email.trim(), password);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Email authentication failed.';
      if (msg.includes('operation-not-allowed')) {
        setError(
          'Email/Password sign-in is not yet enabled in Firebase Console (Authentication > Sign-in method). Use Google Sign-In above, or enable Email/Password in your Firebase project.',
        );
      } else {
        setError(msg);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleDemoEnter = async (uid: string) => {
    setError(null);
    setNotice(null);
    setDemoBusyUid(uid);
    try {
      await onDemoLogin(uid);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to start demo session.');
    } finally {
      setDemoBusyUid(null);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8F7F4] grid lg:grid-cols-12">
      {/* Left Architectural Product Brief */}
      <div className="lg:col-span-7 bg-[#0F1E36] text-white p-8 lg:p-16 flex flex-col justify-between">
        <div>
          <p className="text-lg font-semibold tracking-tight font-[var(--font-display)]">
            ProofSnap 2.0
          </p>
          <h1 className="mt-10 text-3xl lg:text-5xl font-semibold tracking-tight leading-[1.12] max-w-xl">
            Neutral visual evidence across the rental property lifecycle.
          </h1>
          <p className="mt-6 text-base text-[#C5D0E0] max-w-lg leading-relaxed">
            Document move-in, periodic, and move-out property conditions with cryptographic SHA-256
            photo integrity, Image Trust Analyzer provenance checks, luminance-normalized computer
            vision comparisons, six-seat agentic auditing, and verifiable PDF reports shared
            transparently between landlords and tenants.
          </p>

          <div className="mt-10 grid sm:grid-cols-3 gap-6 border-t border-white/15 pt-8 max-w-2xl">
            <div>
              <ShieldCheck className="w-5 h-5 text-[#6EE7B7] mb-3" />
              <p className="text-sm font-medium text-white">Immutable Evidence</p>
              <p className="mt-1 text-xs text-[#A9B8CD] leading-relaxed">
                Original uploads preserved with server timestamps, version history, and hash-chained
                audit logs.
              </p>
            </div>
            <div>
              <Layers className="w-5 h-5 text-[#6EE7B7] mb-3" />
              <p className="text-sm font-medium text-white">Trust Layer & CV</p>
              <p className="mt-1 text-xs text-[#A9B8CD] leading-relaxed">
                C2PA/EXIF provenance cues, SSIM heatmaps, and neutral non-attributional observations.
              </p>
            </div>
            <div>
              <FileCheck2 className="w-5 h-5 text-[#6EE7B7] mb-3" />
              <p className="text-sm font-medium text-white">Shared Reports</p>
              <p className="mt-1 text-xs text-[#A9B8CD] leading-relaxed">
                Separate tenant & landlord dashboards viewing identical finalized records and PDFs.
              </p>
            </div>
          </div>
        </div>

        <div className="mt-10 overflow-hidden rounded-xl border border-white/10">
          <img
            src="/src/assets/images/demo_property_exterior_1797846260226.jpg"
            alt="Contemporary residential rental building facade"
            referrerPolicy="no-referrer"
            className="w-full h-44 lg:h-52 object-cover opacity-90"
          />
        </div>
      </div>

      {/* Right Authentication & Demo Mode Panel */}
      <div className="lg:col-span-5 flex items-center justify-center p-6 lg:p-10">
        <div className="w-full max-w-md space-y-5">
          {/* Interactive Demo Mode Card (Isolated Fictional Sandbox) */}
          {demoModeEnabled && demoAccounts.length > 0 && (
            <section className="bg-white border border-[#157F56]/40 rounded-xl p-6 space-y-3.5">
              <div>
                <p className="text-xs font-mono uppercase tracking-wide text-[#157F56] font-semibold">
                  Interactive Demo Mode · Fictional Accounts
                </p>
                <h2 className="mt-1 text-base font-semibold text-[#0F1E36]">
                  Explore Pre-Populated Rental Evidence Sandbox
                </h2>
                <p className="mt-1 text-xs text-[#526071] leading-relaxed">
                  Sign into an isolated demonstration environment with 5 NCR properties, 10 inspection
                  scenarios, Trust Analyzer samples, and 10 downloadable PDFs. Strictly separated
                  from real user accounts — no production credentials.
                </p>
              </div>

              <div className="grid sm:grid-cols-2 gap-2.5">
                {demoAccounts.map((acct) => {
                  const isBusy = demoBusyUid === acct.uid;
                  return (
                    <button
                      key={acct.uid}
                      type="button"
                      disabled={demoBusyUid !== null}
                      onClick={() => handleDemoEnter(acct.uid)}
                      className="text-left p-3 rounded-lg border border-[#E6E3DC] hover:border-[#157F56] hover:bg-[#F8F7F4] disabled:opacity-60 transition-colors cursor-pointer"
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-xs font-semibold text-[#0F1E36] truncate">
                          {acct.name}
                        </span>
                        <UserCheck className="w-3.5 h-3.5 text-[#157F56] shrink-0" />
                      </div>
                      <p className="text-[11px] font-medium text-[#157F56] mt-0.5">
                        {humanizeLabel(acct.role)}
                      </p>
                      <p className="text-[10px] font-mono text-[#6B778C] truncate mt-0.5">
                        {acct.email}
                      </p>
                      <p className="text-[11px] text-[#526071] mt-1 line-clamp-2 leading-snug">
                        {isBusy ? 'Entering demo sandbox…' : acct.description}
                      </p>
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          {/* Standard Production Authentication */}
          <div className="bg-white border border-[#E6E3DC] rounded-xl p-7">
            <h2 className="text-xl font-semibold text-[#0F1E36]">Production Account Sign In</h2>
            <p className="mt-1 text-xs text-[#526071]">
              Sign in with Google or verified email to manage live rental properties in Firestore.
            </p>

            {/* Role Selection for Onboarding */}
            <div className="mt-5">
              <label className="block text-xs font-medium text-[#526071] mb-2">
                Workspace Role (for new accounts)
              </label>
              <div className="grid grid-cols-3 gap-1.5 p-1 bg-[#F3F1EC] rounded-lg">
                {(
                  [
                    { id: 'landlord', label: 'Landlord' },
                    { id: 'property_manager', label: 'Manager' },
                    { id: 'tenant', label: 'Tenant' },
                  ] as const
                ).map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => onPreferredRoleChange(r.id)}
                    className={`py-1.5 px-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                      preferredRole === r.id
                        ? 'bg-white text-[#0F1E36] shadow-xs'
                        : 'text-[#526071] hover:text-[#0F1E36]'
                    }`}
                  >
                    {r.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Primary Google Authentication */}
            <div className="mt-5">
              <button
                type="button"
                disabled={busy}
                onClick={handleGoogle}
                className="w-full py-2.5 px-4 bg-[#0F1E36] hover:bg-[#1B2D4B] disabled:opacity-60 text-white text-sm font-medium rounded-lg transition-colors flex items-center justify-center gap-2 cursor-pointer"
              >
                <span>{busy ? 'Connecting…' : 'Continue with Google'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>

            <div className="my-5 flex items-center gap-3 text-xs text-[#7A869A]">
              <div className="h-px flex-1 bg-[#E6E3DC]" />
              <span>or use email</span>
              <div className="h-px flex-1 bg-[#E6E3DC]" />
            </div>

            <div className="flex gap-1 p-1 bg-[#F3F1EC] rounded-lg mb-3.5">
              <button
                type="button"
                onClick={() => {
                  setAuthMode('email_signin');
                  setError(null);
                }}
                className={`flex-1 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  authMode !== 'email_signup'
                    ? 'bg-white text-[#0F1E36] shadow-xs'
                    : 'text-[#526071]'
                }`}
              >
                Email Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setAuthMode('email_signup');
                  setError(null);
                }}
                className={`flex-1 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  authMode === 'email_signup'
                    ? 'bg-white text-[#0F1E36] shadow-xs'
                    : 'text-[#526071]'
                }`}
              >
                Create Account
              </button>
            </div>

            <form onSubmit={handleEmailSubmit} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-[#526071] mb-1">
                  Email address
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@propertygroup.com"
                  className="w-full px-3 py-2 text-sm bg-white border border-[#DCD8CE] rounded-lg focus:outline-none focus:border-[#157F56]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#526071] mb-1">Password</label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimum 6 characters"
                  className="w-full px-3 py-2 text-sm bg-white border border-[#DCD8CE] rounded-lg focus:outline-none focus:border-[#157F56]"
                />
              </div>
              <button
                type="submit"
                disabled={busy}
                className="w-full py-2.5 px-4 bg-white border border-[#0F1E36] text-[#0F1E36] hover:bg-[#F3F1EC] disabled:opacity-60 text-sm font-medium rounded-lg transition-colors cursor-pointer"
              >
                {authMode === 'email_signup' ? 'Create Account with Email' : 'Sign In with Email'}
              </button>
            </form>

            {error && (
              <div className="mt-4 p-3 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#991B1B] leading-relaxed">
                {error}
              </div>
            )}
            {notice && (
              <div className="mt-4 p-3 rounded-lg bg-[#ECFDF5] border border-[#A7F3D0] text-xs text-[#065F46] leading-relaxed">
                {notice}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

