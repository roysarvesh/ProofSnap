import React from 'react';
import { ProofSnapLogo } from '../brand/ProofSnapLogo';
import { ThemeToggleButton } from '../ui/ThemeToggleButton';

interface LandingHeaderProps {
  onJumpToSignIn: () => void;
}

/**
 * Clean minimal landing header:
 * Left: Animated ProofSnap Logo
 * Right: Single-line Sign In link + Icon-only Dark/Light button (zero text label)
 */
export const LandingHeader: React.FC<LandingHeaderProps> = ({ onJumpToSignIn }) => {
  return (
    <header
      className="w-full border-b sticky top-0 z-40 backdrop-blur-md"
      style={{
        borderColor: 'var(--lp-border)',
        backgroundColor: 'color-mix(in srgb, var(--lp-canvas) 88%, transparent)',
      }}
    >
      <div className="max-w-[1380px] mx-auto px-5 sm:px-8 lg:px-12 h-16 flex items-center justify-between gap-6">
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

        <div className="flex items-center gap-4 shrink-0">
          <button
            type="button"
            onClick={onJumpToSignIn}
            className="hidden sm:inline-block text-sm font-medium whitespace-nowrap shrink-0 hover:underline underline-offset-4 cursor-pointer lp-focus-ring rounded py-1"
            style={{ color: 'var(--lp-ink-secondary)' }}
          >
            Sign In
          </button>
          <ThemeToggleButton />
        </div>
      </div>
    </header>
  );
};
