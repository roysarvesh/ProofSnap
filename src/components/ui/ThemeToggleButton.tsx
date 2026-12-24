import React from 'react';
import { Moon, Sun } from 'lucide-react';
import { useTheme } from '../../context/ThemeContext';

interface ThemeToggleButtonProps {
  className?: string;
}

/**
 * Icon-only global Dark / Light theme toggle rendered on every page.
 * Contains zero visible text label — accessible via aria-label & title.
 */
export const ThemeToggleButton: React.FC<ThemeToggleButtonProps> = ({ className = '' }) => {
  const { isDark, toggleTheme } = useTheme();

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-pressed={!isDark}
      aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
      title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
      className={`group inline-flex items-center justify-center w-10 h-10 rounded-[10px] border cursor-pointer shrink-0 lp-focus-ring lp-detent-card transition-colors ${className}`}
      style={{
        backgroundColor: 'var(--lp-surface)',
        borderColor: 'var(--lp-border-strong)',
        color: 'var(--lp-accent)',
      }}
    >
      {isDark ? (
        <Sun className="w-[18px] h-[18px] transition-transform duration-200 group-hover:rotate-45" />
      ) : (
        <Moon className="w-[18px] h-[18px] transition-transform duration-200 group-hover:-rotate-12" />
      )}
    </button>
  );
};
