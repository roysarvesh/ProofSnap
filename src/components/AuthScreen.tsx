import React, { useEffect, useState } from 'react';
import { AlertCircle } from 'lucide-react';
import type { DemoAccountInfo, UserRole } from '../types/domain';
import { humanizeLabel } from '../utils/format';
import { EditorialHero } from './landing/EditorialHero';
import { LandingHeader, type LandingTheme } from './landing/LandingHeader';
import { ProductionSignInCard } from './landing/ProductionSignInCard';
import { VerificationSeal } from './landing/VerificationSeal';

interface AuthScreenProps {
  preferredRole: UserRole;
  onPreferredRoleChange: (role: UserRole) => void;
  demoModeEnabled: boolean;
  demoAccounts: DemoAccountInfo[];
  onDemoLogin: (uid: string) => Promise<void>;
}

const THEME_STORAGE_KEY = 'proofsnap_landing_theme';

function getInitialLandingTheme(): LandingTheme {
  if (typeof window === 'undefined') return 'dark';
  try {
    const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'light' || saved === 'dark') return saved;
  } catch {
    // Ignore restricted storage contexts
  }
  return 'dark';
}

export const AuthScreen: React.FC<AuthScreenProps> = ({
  preferredRole,
  onPreferredRoleChange,
  demoModeEnabled,
  demoAccounts,
  onDemoLogin,
}) => {
  const [theme, setTheme] = useState<LandingTheme>(getInitialLandingTheme);
  const [launchingAccount, setLaunchingAccount] = useState<DemoAccountInfo | null>(null);
  const [launchError, setLaunchError] = useState<string | null>(null);

  useEffect(() => {
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Ignore restricted storage contexts
    }
  }, [theme]);

  const toggleTheme = () => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  };

  const handleJumpToSignIn = () => {
    const el = document.getElementById('production-signin');
    if (!el) return;
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    el.scrollIntoView({ behavior: prefersReduced ? 'auto' : 'smooth', block: 'start' });
  };

  const handleSelectSampleAccount = async (account: DemoAccountInfo) => {
    setLaunchError(null);
    setLaunchingAccount(account);

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    try {
      if (!prefersReduced) {
        await new Promise((resolve) => window.setTimeout(resolve, 260));
      }
      await onDemoLogin(account.uid);
    } catch (err) {
      setLaunchError(
        err instanceof Error ? err.message : 'Unable to start workspace preview session.',
      );
      setLaunchingAccount(null);
    }
  };

  return (
    <div
      id="top"
      data-landing-theme={theme}
      className="min-h-screen flex flex-col transition-colors duration-200"
      style={{
        backgroundColor: 'var(--lp-canvas)',
        color: 'var(--lp-ink)',
      }}
    >
      {/* Minimal Luxury Header — Animated ProofSnap Logo + Theme Switch */}
      <LandingHeader
        theme={theme}
        onToggleTheme={toggleTheme}
        onJumpToSignIn={handleJumpToSignIn}
      />

      {/* Focused 7 / 5 Split: Editorial Animated Hero + Production Sign-In */}
      <main className="flex-1 w-full max-w-[1360px] mx-auto px-5 sm:px-8 lg:px-12 py-10 sm:py-12 lg:py-16 flex items-center">
        <div className="w-full grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-center">
          <div className="lg:col-span-7">
            <EditorialHero />
          </div>

          <aside aria-label="Account sign in" className="lg:col-span-5 space-y-4">
            <ProductionSignInCard
              preferredRole={preferredRole}
              onPreferredRoleChange={onPreferredRoleChange}
              disabled={launchingAccount !== null}
              sampleAccounts={demoModeEnabled ? demoAccounts : []}
              launchingUid={launchingAccount?.uid ?? null}
              onSelectSampleAccount={handleSelectSampleAccount}
            />

            {launchError && (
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
                <span>{launchError}</span>
              </div>
            )}
          </aside>
        </div>
      </main>

      {/* Quiet Archival Footer */}
      <footer
        className="w-full border-t"
        style={{
          borderColor: 'var(--lp-border)',
          backgroundColor: 'var(--lp-canvas)',
        }}
      >
        <div
          className="max-w-[1360px] mx-auto px-5 sm:px-8 lg:px-12 py-5 flex flex-wrap items-center justify-between gap-4 text-xs"
          style={{ color: 'var(--lp-ink-muted)' }}
        >
          <span>ProofSnap 2.0 · Neutral Property Evidence Ledger</span>
          <span className="font-mono">SHA-256 · C2PA Provenance · Dual-Party Verification</span>
        </div>
      </footer>

      {/* Controlled Detent Aperture Overlay when entering a Sample Workspace */}
      {launchingAccount && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="sandbox-aperture-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-6"
          style={{
            backgroundColor:
              theme === 'dark' ? 'rgba(5, 5, 6, 0.90)' : 'rgba(246, 244, 239, 0.92)',
            backdropFilter: 'blur(6px)',
          }}
        >
          <div
            className="lp-aperture-panel w-full max-w-md rounded-[14px] border p-7 space-y-4 text-center"
            style={{
              backgroundColor: 'var(--lp-surface)',
              borderColor: 'var(--lp-accent-border)',
              boxShadow: 'var(--lp-shadow-card)',
            }}
          >
            <div className="flex justify-center">
              <VerificationSeal active size={44} />
            </div>
            <div className="space-y-1">
              <p className="text-xs font-mono font-medium" style={{ color: 'var(--lp-accent)' }}>
                Preparing Workspace
              </p>
              <h2
                id="sandbox-aperture-title"
                className="text-xl font-medium tracking-tight font-editorial"
                style={{ color: 'var(--lp-ink)' }}
              >
                Entering {launchingAccount.name}&apos;s Workspace
              </h2>
              <p className="text-xs font-mono" style={{ color: 'var(--lp-ink-muted)' }}>
                {humanizeLabel(launchingAccount.role)} · {launchingAccount.email}
              </p>
            </div>
            <p className="text-xs leading-relaxed" style={{ color: 'var(--lp-ink-secondary)' }}>
              Loading scoped properties, sealed baselines, deposit ledgers, and forensic inspection
              records…
            </p>
          </div>
        </div>
      )}
    </div>
  );
};
