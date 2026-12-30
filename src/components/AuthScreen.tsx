import React, { useState } from 'react';
import { AlertCircle } from 'lucide-react';
import { useTheme } from '../context/ThemeContext';
import type { AdminSessionResponse } from '../services/apiClient';
import type { DemoAccountInfo, UserRole } from '../types/domain';
import { humanizeLabel } from '../utils/format';
import { EditorialHero } from './landing/EditorialHero';
import { LandingHeader } from './landing/LandingHeader';
import { ProductionSignInCard } from './landing/ProductionSignInCard';
import { VerificationSeal } from './landing/VerificationSeal';

interface AuthScreenProps {
  preferredRole: UserRole;
  onPreferredRoleChange: (role: UserRole) => void;
  demoModeEnabled: boolean;
  demoAccounts: DemoAccountInfo[];
  onDemoLogin: (uid: string) => Promise<void>;
  onAdminLogin: (session: AdminSessionResponse) => Promise<void>;
}

export const AuthScreen: React.FC<AuthScreenProps> = ({
  preferredRole,
  onPreferredRoleChange,
  demoModeEnabled,
  demoAccounts,
  onDemoLogin,
  onAdminLogin,
}) => {
  const { theme } = useTheme();
  const [launchingAccount, setLaunchingAccount] = useState<DemoAccountInfo | null>(null);
  const [launchError, setLaunchError] = useState<string | null>(null);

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
      className="min-h-screen flex flex-col transition-colors duration-200 overflow-x-hidden"
      style={{
        backgroundColor: 'var(--lp-canvas)',
        color: 'var(--lp-ink)',
      }}
    >
      {/* Minimal Header — Animated ProofSnap Logo + Icon-Only Dark/Light Button */}
      <LandingHeader onJumpToSignIn={handleJumpToSignIn} />

      {/* Balanced 7 / 5 Split: Cinematic Stage + Animated Workflow (Left) & Sign-In Rail (Right) */}
      <main className="flex-1 w-full max-w-[1380px] mx-auto px-5 sm:px-8 lg:px-12 py-8 sm:py-10 lg:py-12">
        <div className="w-full grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start">
          <div className="lg:col-span-7">
            <EditorialHero />
          </div>

          <aside
            aria-label="Account sign in"
            className="lg:col-span-5 lg:sticky lg:top-24 space-y-4"
          >
            <ProductionSignInCard
              preferredRole={preferredRole}
              onPreferredRoleChange={onPreferredRoleChange}
              disabled={launchingAccount !== null}
              sampleAccounts={demoModeEnabled ? demoAccounts : []}
              launchingUid={launchingAccount?.uid ?? null}
              onSelectSampleAccount={handleSelectSampleAccount}
              onAdminLogin={onAdminLogin}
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
        className="w-full border-t mt-6"
        style={{
          borderColor: 'var(--lp-border)',
          backgroundColor: 'var(--lp-canvas)',
        }}
      >
        <div
          className="max-w-[1380px] mx-auto px-5 sm:px-8 lg:px-12 py-5 flex flex-wrap items-center justify-between gap-4 text-xs"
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
