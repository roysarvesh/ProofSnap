import React from 'react';

interface VerificationSealProps {
  active?: boolean;
  size?: number;
  className?: string;
}

/**
 * Restrained concentric-ring cryptographic verification seal.
 * Animates strictly on hover (via parent `.group`) or `active` state,
 * using compositor-only transform + opacity, honoring prefers-reduced-motion.
 */
export const VerificationSeal: React.FC<VerificationSealProps> = ({
  active = false,
  size = 22,
  className = '',
}) => {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 28 28"
      fill="none"
      aria-hidden="true"
      className={`shrink-0 ${active ? 'lp-seal-active' : ''} ${className}`}
    >
      {/* Outer concentric verification ring */}
      <circle
        cx="14"
        cy="14"
        r="12"
        stroke="var(--lp-accent)"
        strokeWidth="1"
        strokeDasharray="2.5 2.5"
        className="lp-seal-outer"
      />
      {/* Inner hairline precision ring */}
      <circle
        cx="14"
        cy="14"
        r="8.5"
        stroke="var(--lp-accent)"
        strokeOpacity="0.55"
        strokeWidth="1"
      />
      {/* Central geometric facet / seal mark */}
      <path
        d="M14 9.5L17.6 11.4V14.8C17.6 16.95 16.05 18.75 14 19.3C11.95 18.75 10.4 16.95 10.4 14.8V11.4L14 9.5Z"
        stroke="var(--lp-accent)"
        strokeWidth="1.25"
        fill="var(--lp-accent-soft)"
      />
      <path
        d="M12.4 14.3L13.5 15.4L15.8 13.1"
        stroke="var(--lp-accent)"
        strokeWidth="1.35"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
};
