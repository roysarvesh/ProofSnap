import React from 'react';
import { Moon, Sun } from 'lucide-react';
import { ProofSnapLogo } from '../brand/ProofSnapLogo';

export type LandingTheme = 'dark' | 'light';

interface LandingHeaderProps {
  theme: LandingTheme;
  onToggleTheme: () => void;
  onJumpToSignIn: () => void;
}

/**
 * Clean minimal landing header with Animated ProofSnap Logo,
 * Sign In jump action, and Obsidian Dark / Alabaster Light toggle.
 * ("Evidence Model" and "Demo Sandbox" links intentionally removed.)
 */
export const LandingHeader: React.FC<LandingHeaderProps> = ({
  theme,
  onToggleTheme,
  onJumpToSignIn,
}) => {
  const isDark = theme === 'dark';

  return (
    <header
      className="w-full border-b"
      style={{
        borderColor: 'var(--lp-border)',
        backgroundColor: 'var(--lp-canvas)',
      }}
    >
      <div className="max-w-[1360px] mx-auto px-5 sm:px-8 lg:px-12 h-16 flex items-center justify-between gap-8">
        {/* Zone 1: Animated ProofSnap Logo */}
        <a
          href="#top"
          onClick={(e) => {
            e.preventDefault();
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          className="lp-focus-ring rounded-md py-1"
          aria-label="ProofSnap Home"
        >
          <ProofSnapLogo size={30} showWordmark tone="auto" />
        </a>

        {/* Zone 2: Minimal Right Actions — Sign In + Theme Switcher */}
        <div className="flex items-center gap-5 shrink-0">
          <button
            type="button"
            onClick={onJumpToSignIn}
            className="hidden sm:inline-block text-sm font-medium whitespace-nowrap shrink-0 hover:underline underline-offset-4 cursor-pointer lp-focus-ring rounded py-1"
            style={{ color: 'var(--lp-ink-secondary)' }}
          >
            Sign In
          </button>

          <button
            type="button"
            onClick={onToggleTheme}
            aria-pressed={!isDark}
            aria-label={isDark ? 'Switch to Alabaster Light theme' : 'Switch to Obsidian Black theme'}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-[10px] border whitespace-nowrap shrink-0 cursor-pointer lp-focus-ring lp-detent-card"
            style={{
              backgroundColor: 'var(--lp-surface)',
              borderColor: 'var(--lp-border-strong)',
              color: 'var(--lp-ink)',
              minHeight: '40px',
            }}
          >
            {isDark ? (
              <Sun className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--lp-accent)' }} />
            ) : (
              <Moon className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--lp-accent)' }} />
            )}
            <span>{isDark ? 'Alabaster Light' : 'Obsidian Black'}</span>
          </button>
        </div>
      </div>
    </header>
  );
};
