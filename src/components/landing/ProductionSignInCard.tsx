import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Lock,
  ShieldCheck,
} from 'lucide-react';
import {
  registerWithEmail,
  signInWithEmail,
  signInWithGooglePopup,
} from '../../services/firebase';
import {
  fetchAdminAuthStatus,
  loginAdminApi,
  setupAdminProfileApi,
  type AdminAuthStatus,
  type AdminSessionResponse,
} from '../../services/apiClient';
import type { DemoAccountInfo, UserRole } from '../../types/domain';
import { humanizeLabel } from '../../utils/format';

interface ProductionSignInCardProps {
  preferredRole: UserRole;
  onPreferredRoleChange: (role: UserRole) => void;
  disabled?: boolean;
  sampleAccounts?: DemoAccountInfo[];
  launchingUid?: string | null;
  onSelectSampleAccount?: (account: DemoAccountInfo) => void;
  onAdminLogin?: (session: AdminSessionResponse) => Promise<void>;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const ProductionSignInCard: React.FC<ProductionSignInCardProps> = ({
  preferredRole,
  onPreferredRoleChange,
  disabled = false,
  sampleAccounts = [],
  launchingUid = null,
  onSelectSampleAccount,
  onAdminLogin,
}) => {
  const [authMode, setAuthMode] = useState<'email_signin' | 'email_signup'>('email_signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [emailTouched, setEmailTouched] = useState(false);
  const [passwordTouched, setPasswordTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [showSampleDrawer, setShowSampleDrawer] = useState(false);

  // Master Admin ID/Password Console state
  const [showAdminDrawer, setShowAdminDrawer] = useState(false);
  const [adminStatus, setAdminStatus] = useState<AdminAuthStatus | null>(null);
  const [adminStatusLoading, setAdminStatusLoading] = useState(false);
  const [adminId, setAdminId] = useState('');
  const [adminDisplayName, setAdminDisplayName] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [adminConfirmPassword, setAdminConfirmPassword] = useState('');
  const [adminBusy, setAdminBusy] = useState(false);
  const [adminError, setAdminError] = useState<string | null>(null);

  useEffect(() => {
    if (!showAdminDrawer || adminStatus) return;
    let active = true;
    setAdminStatusLoading(true);
    setAdminError(null);
    fetchAdminAuthStatus()
      .then((status) => {
        if (!active) return;
        setAdminStatus(status);
      })
      .catch((err) => {
        if (!active) return;
        setAdminError(err instanceof Error ? err.message : 'Unable to reach Admin Console.');
      })
      .finally(() => {
        if (active) setAdminStatusLoading(false);
      });
    return () => {
      active = false;
    };
  }, [showAdminDrawer, adminStatus]);

  const emailInvalid = emailTouched && !EMAIL_PATTERN.test(email.trim());
  const passwordInvalid = passwordTouched && password.length < 6;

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
    setEmailTouched(true);
    setPasswordTouched(true);
    setError(null);
    setNotice(null);

    if (!EMAIL_PATTERN.test(email.trim())) {
      setError('Enter a valid email address before continuing.');
      return;
    }
    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }

    setBusy(true);
    try {
      if (authMode === 'email_signup') {
        await registerWithEmail(email.trim(), password);
        setNotice(
          'Account created. Check your inbox and verify your email address before opening live records.',
        );
      } else {
        await signInWithEmail(email.trim(), password);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Email authentication failed.';
      if (msg.includes('operation-not-allowed')) {
        setError(
          'Email/Password sign-in is not yet enabled in Firebase Console. Use Google Sign-In above, or enable Email/Password in Firebase Authentication.',
        );
      } else {
        setError(msg);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleAdminSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onAdminLogin) return;
    setAdminError(null);

    const trimmedId = adminId.trim();
    if (trimmedId.length < 3) {
      setAdminError('Admin ID must be at least 3 characters.');
      return;
    }

    const isSetup = adminStatus?.mode === 'needs_setup';
    if (isSetup) {
      if (adminPassword.length < 8) {
        setAdminError('Choose a strong Master Admin password of at least 8 characters.');
        return;
      }
      if (adminPassword !== adminConfirmPassword) {
        setAdminError('Password confirmation does not match.');
        return;
      }
    } else if (!adminPassword) {
      setAdminError('Enter your Master Admin password.');
      return;
    }

    setAdminBusy(true);
    try {
      const session = isSetup
        ? await setupAdminProfileApi({
            adminId: trimmedId,
            password: adminPassword,
            displayName: adminDisplayName.trim() || undefined,
          })
        : await loginAdminApi({
            adminId: trimmedId,
            password: adminPassword,
          });
      setAdminPassword('');
      setAdminConfirmPassword('');
      await onAdminLogin(session);
    } catch (err) {
      setAdminError(err instanceof Error ? err.message : 'Master Admin authentication failed.');
    } finally {
      setAdminBusy(false);
    }
  };

  return (
    <section
      id="production-signin"
      aria-labelledby="production-signin-heading"
      className="rounded-[14px] border p-6 sm:p-8 space-y-6"
      style={{
        backgroundColor: 'var(--lp-surface)',
        borderColor: 'var(--lp-border)',
        boxShadow: 'var(--lp-shadow-card)',
      }}
    >
      <div className="space-y-1.5">
        <div className="flex items-center gap-2 text-xs font-mono">
          <span style={{ color: 'var(--lp-accent)' }} className="font-medium">
            Workspace Access
          </span>
          <span aria-hidden="true" style={{ color: 'var(--lp-ink-muted)' }}>
            ·
          </span>
          <span style={{ color: 'var(--lp-ink-muted)' }}>Verified Accounts</span>
        </div>
        <h2
          id="production-signin-heading"
          className="text-2xl font-medium tracking-tight font-editorial"
          style={{ color: 'var(--lp-ink)' }}
        >
          Sign in to ProofSnap
        </h2>
        <p className="text-[13px] leading-relaxed" style={{ color: 'var(--lp-ink-secondary)' }}>
          Authenticate with Google or a verified email account to document properties, track
          security deposits, and issue sealed reports.
        </p>
      </div>

      {/* Onboarding Role Segmented Control */}
      <div className="space-y-2">
        <span className="block text-xs font-medium" style={{ color: 'var(--lp-ink-secondary)' }}>
          Workspace role (for new accounts)
        </span>
        <div
          role="radiogroup"
          aria-label="Workspace role for new accounts"
          className="grid grid-cols-3 gap-1 p-1 rounded-[10px] border"
          style={{
            backgroundColor: 'var(--lp-surface-inset)',
            borderColor: 'var(--lp-border)',
          }}
        >
          {(
            [
              { id: 'landlord', label: 'Landlord' },
              { id: 'property_manager', label: 'Manager' },
              { id: 'tenant', label: 'Tenant' },
            ] as const
          ).map((r) => {
            const active = preferredRole === r.id;
            return (
              <button
                key={r.id}
                type="button"
                role="radio"
                aria-checked={active}
                disabled={disabled || busy}
                onClick={() => onPreferredRoleChange(r.id)}
                className="py-2 px-2 text-xs font-medium rounded-[7px] whitespace-nowrap cursor-pointer lp-focus-ring transition-colors"
                style={{
                  backgroundColor: active ? 'var(--lp-surface-subtle)' : 'transparent',
                  color: active ? 'var(--lp-ink)' : 'var(--lp-ink-muted)',
                  border: active ? '1px solid var(--lp-accent-border)' : '1px solid transparent',
                }}
              >
                {r.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Single Primary CTA — Champagne Gold on Obsidian / Carbon Ink on Alabaster */}
      <button
        type="button"
        disabled={disabled || busy}
        onClick={handleGoogle}
        className="w-full py-3 px-4 text-sm font-semibold rounded-[10px] flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer disabled:opacity-60 lp-focus-ring lp-detent-card"
        style={{
          backgroundColor: 'var(--lp-cta-primary-bg)',
          color: 'var(--lp-cta-primary-ink)',
          minHeight: '46px',
        }}
      >
        <span>{busy ? 'Connecting to Google…' : 'Continue with Google'}</span>
        <ArrowRight className="w-4 h-4 shrink-0" />
      </button>

      {/* Hairline Divider */}
      <div className="flex items-center gap-3 text-xs" style={{ color: 'var(--lp-ink-muted)' }}>
        <div className="h-px flex-1" style={{ backgroundColor: 'var(--lp-border)' }} />
        <span>or continue with email</span>
        <div className="h-px flex-1" style={{ backgroundColor: 'var(--lp-border)' }} />
      </div>

      {/* Email Sign In / Create Account Mode Switcher */}
      <div
        className="grid grid-cols-2 gap-1 p-1 rounded-[10px] border"
        style={{
          backgroundColor: 'var(--lp-surface-inset)',
          borderColor: 'var(--lp-border)',
        }}
      >
        <button
          type="button"
          onClick={() => {
            setAuthMode('email_signin');
            setError(null);
          }}
          className="py-2 text-xs font-medium rounded-[7px] whitespace-nowrap cursor-pointer lp-focus-ring transition-colors"
          style={{
            backgroundColor: authMode === 'email_signin' ? 'var(--lp-surface-subtle)' : 'transparent',
            color: authMode === 'email_signin' ? 'var(--lp-ink)' : 'var(--lp-ink-muted)',
            border:
              authMode === 'email_signin'
                ? '1px solid var(--lp-border-strong)'
                : '1px solid transparent',
          }}
        >
          Email Sign In
        </button>
        <button
          type="button"
          onClick={() => {
            setAuthMode('email_signup');
            setError(null);
          }}
          className="py-2 text-xs font-medium rounded-[7px] whitespace-nowrap cursor-pointer lp-focus-ring transition-colors"
          style={{
            backgroundColor: authMode === 'email_signup' ? 'var(--lp-surface-subtle)' : 'transparent',
            color: authMode === 'email_signup' ? 'var(--lp-ink)' : 'var(--lp-ink-muted)',
            border:
              authMode === 'email_signup'
                ? '1px solid var(--lp-border-strong)'
                : '1px solid transparent',
          }}
        >
          Create Account
        </button>
      </div>

      <form onSubmit={handleEmailSubmit} noValidate className="space-y-4">
        <div>
          <label
            htmlFor="lp-email"
            className="block text-xs font-medium mb-1.5"
            style={{ color: 'var(--lp-ink-secondary)' }}
          >
            Email address
          </label>
          <input
            id="lp-email"
            type="email"
            autoComplete="email"
            required
            value={email}
            onBlur={() => setEmailTouched(true)}
            onChange={(e) => setEmail(e.target.value)}
            aria-invalid={emailInvalid}
            aria-describedby={emailInvalid ? 'lp-email-error' : undefined}
            placeholder="name@propertygroup.com"
            className="w-full px-3.5 py-2.5 text-sm rounded-[8px] border lp-focus-ring"
            style={{
              backgroundColor: 'var(--lp-surface-inset)',
              borderColor: emailInvalid ? 'var(--lp-danger-border)' : 'var(--lp-border-strong)',
              color: 'var(--lp-ink)',
              minHeight: '44px',
            }}
          />
          {emailInvalid && (
            <p
              id="lp-email-error"
              role="alert"
              className="mt-1.5 flex items-center gap-1.5 text-xs"
              style={{ color: 'var(--lp-danger)' }}
            >
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              <span>Please enter a valid email address.</span>
            </p>
          )}
        </div>

        <div>
          <label
            htmlFor="lp-password"
            className="block text-xs font-medium mb-1.5"
            style={{ color: 'var(--lp-ink-secondary)' }}
          >
            Password
          </label>
          <input
            id="lp-password"
            type="password"
            autoComplete={authMode === 'email_signup' ? 'new-password' : 'current-password'}
            required
            minLength={6}
            value={password}
            onBlur={() => setPasswordTouched(true)}
            onChange={(e) => setPassword(e.target.value)}
            aria-invalid={passwordInvalid}
            aria-describedby={passwordInvalid ? 'lp-password-error' : undefined}
            placeholder="Minimum 6 characters"
            className="w-full px-3.5 py-2.5 text-sm rounded-[8px] border lp-focus-ring"
            style={{
              backgroundColor: 'var(--lp-surface-inset)',
              borderColor: passwordInvalid ? 'var(--lp-danger-border)' : 'var(--lp-border-strong)',
              color: 'var(--lp-ink)',
              minHeight: '44px',
            }}
          />
          {passwordInvalid && (
            <p
              id="lp-password-error"
              role="alert"
              className="mt-1.5 flex items-center gap-1.5 text-xs"
              style={{ color: 'var(--lp-danger)' }}
            >
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              <span>Password must be at least 6 characters long.</span>
            </p>
          )}
        </div>

        <button
          type="submit"
          disabled={disabled || busy}
          className="w-full py-2.5 px-4 text-sm font-medium rounded-[10px] border whitespace-nowrap cursor-pointer disabled:opacity-60 lp-focus-ring lp-detent-card"
          style={{
            backgroundColor: 'transparent',
            borderColor: 'var(--lp-border-strong)',
            color: 'var(--lp-ink)',
            minHeight: '44px',
          }}
        >
          {busy
            ? 'Authenticating…'
            : authMode === 'email_signup'
              ? 'Create Account with Email'
              : 'Sign In with Email'}
        </button>
      </form>

      {error && (
        <div
          role="alert"
          className="p-3.5 rounded-[10px] border text-xs leading-relaxed flex items-start gap-2"
          style={{
            backgroundColor: 'var(--lp-danger-bg)',
            borderColor: 'var(--lp-danger-border)',
            color: 'var(--lp-danger)',
          }}
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {notice && (
        <div
          role="status"
          className="p-3.5 rounded-[10px] border text-xs leading-relaxed flex items-start gap-2"
          style={{
            backgroundColor: 'var(--lp-verified-soft)',
            borderColor: 'var(--lp-verified)',
            color: 'var(--lp-verified)',
          }}
        >
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{notice}</span>
        </div>
      )}

      {/* Optional Discreet Sample Preview Drawer (collapsed by default — keeps landing uncluttered) */}
      {sampleAccounts.length > 0 && onSelectSampleAccount && (
        <div className="pt-4 border-t" style={{ borderColor: 'var(--lp-border)' }}>
          <button
            type="button"
            onClick={() => setShowSampleDrawer((v) => !v)}
            aria-expanded={showSampleDrawer}
            className="w-full flex items-center justify-between text-xs font-medium py-1 cursor-pointer lp-focus-ring rounded"
            style={{ color: 'var(--lp-ink-muted)' }}
          >
            <span>Preview workspace with a sample role</span>
            {showSampleDrawer ? (
              <ChevronUp className="w-3.5 h-3.5 shrink-0" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5 shrink-0" />
            )}
          </button>

          {showSampleDrawer && (
            <div className="mt-3 space-y-2">
              {sampleAccounts.map((acct) => {
                const isLaunching = launchingUid === acct.uid;
                return (
                  <button
                    key={acct.uid}
                    type="button"
                    disabled={disabled || launchingUid !== null}
                    onClick={() => onSelectSampleAccount(acct)}
                    className="w-full text-left px-3.5 py-2.5 rounded-[8px] border flex items-center justify-between gap-3 cursor-pointer lp-detent-card lp-focus-ring"
                    style={{
                      backgroundColor: 'var(--lp-surface-subtle)',
                      borderColor: isLaunching ? 'var(--lp-accent)' : 'var(--lp-border)',
                    }}
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold" style={{ color: 'var(--lp-ink)' }}>
                        {acct.name}{' '}
                        <span className="font-normal" style={{ color: 'var(--lp-accent)' }}>
                          · {humanizeLabel(acct.role)}
                        </span>
                      </p>
                      <p
                        className="text-[11px] font-mono break-all"
                        style={{ color: 'var(--lp-ink-muted)' }}
                      >
                        {acct.email}
                      </p>
                    </div>
                    <ArrowRight
                      className="w-3.5 h-3.5 shrink-0"
                      style={{ color: 'var(--lp-accent)' }}
                    />
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Discreet Master Admin Console (ID & Password — Full Unrestricted System & Agent Swarm Access) */}
      {onAdminLogin && (
        <div className="pt-4 border-t" style={{ borderColor: 'var(--lp-border)' }}>
          <button
            type="button"
            onClick={() => setShowAdminDrawer((v) => !v)}
            aria-expanded={showAdminDrawer}
            className="w-full flex items-center justify-between text-xs font-medium py-1 cursor-pointer lp-focus-ring rounded"
            style={{ color: 'var(--lp-ink-muted)' }}
          >
            <span className="inline-flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--lp-accent)' }} />
              <span>Admin Console (ID &amp; Password)</span>
            </span>
            {showAdminDrawer ? (
              <ChevronUp className="w-3.5 h-3.5 shrink-0" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5 shrink-0" />
            )}
          </button>

          {showAdminDrawer && (
            <div
              className="mt-3 p-4 rounded-[10px] border space-y-3"
              style={{
                backgroundColor: 'var(--lp-surface-inset)',
                borderColor: 'var(--lp-accent-border)',
              }}
            >
              <div className="flex items-start gap-2">
                <ShieldCheck
                  className="w-4 h-4 shrink-0 mt-0.5"
                  style={{ color: 'var(--lp-accent)' }}
                />
                <div className="min-w-0">
                  <p className="text-xs font-semibold" style={{ color: 'var(--lp-ink)' }}>
                    {adminStatus?.mode === 'needs_setup'
                      ? 'First-Run Master Admin Setup'
                      : 'Master Administrator Sign In'}
                  </p>
                  <p
                    className="text-[11px] leading-relaxed mt-0.5"
                    style={{ color: 'var(--lp-ink-muted)' }}
                  >
                    {adminStatus?.mode === 'needs_setup'
                      ? 'No Master Admin credentials are configured yet. Create your Admin ID and password once to lock full system, CFO, and Agent Swarm access.'
                      : 'Sign in with your Master Admin ID and password for unrestricted access to all properties, ledgers, settings, and the 12-Agent Swarm.'}
                  </p>
                </div>
              </div>

              {adminStatusLoading ? (
                <p className="text-xs font-mono" style={{ color: 'var(--lp-ink-muted)' }}>
                  Checking admin profile status…
                </p>
              ) : (
                <form onSubmit={handleAdminSubmit} noValidate className="space-y-3">
                  <div>
                    <label
                      htmlFor="lp-admin-id"
                      className="block text-[11px] font-medium mb-1"
                      style={{ color: 'var(--lp-ink-secondary)' }}
                    >
                      Admin ID
                    </label>
                    <input
                      id="lp-admin-id"
                      type="text"
                      autoComplete="username"
                      required
                      value={adminId}
                      onChange={(e) => setAdminId(e.target.value)}
                      placeholder="e.g. proofsnap-admin"
                      className="w-full px-3 py-2 text-xs rounded-[8px] border lp-focus-ring"
                      style={{
                        backgroundColor: 'var(--lp-surface)',
                        borderColor: 'var(--lp-border-strong)',
                        color: 'var(--lp-ink)',
                        minHeight: '38px',
                      }}
                    />
                  </div>

                  {adminStatus?.mode === 'needs_setup' && (
                    <div>
                      <label
                        htmlFor="lp-admin-name"
                        className="block text-[11px] font-medium mb-1"
                        style={{ color: 'var(--lp-ink-secondary)' }}
                      >
                        Display Name (optional)
                      </label>
                      <input
                        id="lp-admin-name"
                        type="text"
                        value={adminDisplayName}
                        onChange={(e) => setAdminDisplayName(e.target.value)}
                        placeholder="Master Administrator"
                        className="w-full px-3 py-2 text-xs rounded-[8px] border lp-focus-ring"
                        style={{
                          backgroundColor: 'var(--lp-surface)',
                          borderColor: 'var(--lp-border-strong)',
                          color: 'var(--lp-ink)',
                          minHeight: '38px',
                        }}
                      />
                    </div>
                  )}

                  <div>
                    <label
                      htmlFor="lp-admin-password"
                      className="block text-[11px] font-medium mb-1"
                      style={{ color: 'var(--lp-ink-secondary)' }}
                    >
                      Password
                    </label>
                    <input
                      id="lp-admin-password"
                      type="password"
                      autoComplete={
                        adminStatus?.mode === 'needs_setup' ? 'new-password' : 'current-password'
                      }
                      required
                      value={adminPassword}
                      onChange={(e) => setAdminPassword(e.target.value)}
                      placeholder={
                        adminStatus?.mode === 'needs_setup'
                          ? 'Minimum 8 characters'
                          : 'Enter Master Admin password'
                      }
                      className="w-full px-3 py-2 text-xs rounded-[8px] border lp-focus-ring"
                      style={{
                        backgroundColor: 'var(--lp-surface)',
                        borderColor: 'var(--lp-border-strong)',
                        color: 'var(--lp-ink)',
                        minHeight: '38px',
                      }}
                    />
                  </div>

                  {adminStatus?.mode === 'needs_setup' && (
                    <div>
                      <label
                        htmlFor="lp-admin-confirm"
                        className="block text-[11px] font-medium mb-1"
                        style={{ color: 'var(--lp-ink-secondary)' }}
                      >
                        Confirm Password
                      </label>
                      <input
                        id="lp-admin-confirm"
                        type="password"
                        autoComplete="new-password"
                        required
                        value={adminConfirmPassword}
                        onChange={(e) => setAdminConfirmPassword(e.target.value)}
                        placeholder="Re-enter Master Admin password"
                        className="w-full px-3 py-2 text-xs rounded-[8px] border lp-focus-ring"
                        style={{
                          backgroundColor: 'var(--lp-surface)',
                          borderColor: 'var(--lp-border-strong)',
                          color: 'var(--lp-ink)',
                          minHeight: '38px',
                        }}
                      />
                    </div>
                  )}

                  {adminError && (
                    <div
                      role="alert"
                      className="p-2.5 rounded-[8px] border text-[11px] leading-relaxed flex items-start gap-1.5"
                      style={{
                        backgroundColor: 'var(--lp-danger-bg)',
                        borderColor: 'var(--lp-danger-border)',
                        color: 'var(--lp-danger)',
                      }}
                    >
                      <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                      <span>{adminError}</span>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={disabled || adminBusy}
                    className="w-full py-2.5 px-3 text-xs font-semibold rounded-[8px] flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-60 lp-focus-ring"
                    style={{
                      backgroundColor: 'var(--lp-cta-primary-bg)',
                      color: 'var(--lp-cta-primary-ink)',
                      minHeight: '40px',
                    }}
                  >
                    <span>
                      {adminBusy
                        ? 'Verifying Credentials…'
                        : adminStatus?.mode === 'needs_setup'
                          ? 'Create Master Admin & Enter'
                          : 'Sign In as Master Admin'}
                    </span>
                    <ArrowRight className="w-3.5 h-3.5 shrink-0" />
                  </button>
                </form>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
};
