import React from 'react';

interface ProofSnapLogoProps {
  size?: number;
  showWordmark?: boolean;
  tone?: 'auto' | 'dark' | 'light';
  className?: string;
}

/**
 * Animated ProofSnap Geometric Aperture & Cryptographic Seal Logo.
 * Combines 4 optical viewfinder corners, a slowly breathing octagonal lens aperture,
 * and a centered champagne-gold verification facet. Strictly compositor-only animations
 * with full prefers-reduced-motion fallback.
 */
export const ProofSnapLogo: React.FC<ProofSnapLogoProps> = ({
  size = 30,
  showWordmark = true,
  tone = 'auto',
  className = '',
}) => {
  const accentColor =
    tone === 'dark'
      ? '#D6B26E'
      : tone === 'light'
        ? '#9A742E'
        : 'var(--lp-accent, #D6B26E)';

  const inkColor =
    tone === 'dark'
      ? '#F5F3EE'
      : tone === 'light'
        ? '#0E0E11'
        : 'var(--lp-ink, #F5F3EE)';

  return (
    <span
      className={`group inline-flex items-center gap-2.5 whitespace-nowrap shrink-0 select-none ${className}`}
    >
      <svg
        width={size}
        height={size}
        viewBox="0 0 36 36"
        fill="none"
        aria-hidden="true"
        className="shrink-0"
      >
        {/* Outer architectural viewfinder corners */}
        <path
          d="M5 12V7C5 5.89543 5.89543 5 7 5H12"
          stroke={inkColor}
          strokeOpacity="0.88"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
        <path
          d="M24 5H29C30.1046 5 31 5.89543 31 7V12"
          stroke={inkColor}
          strokeOpacity="0.88"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
        <path
          d="M31 24V29C31 30.1046 30.1046 31 29 31H24"
          stroke={inkColor}
          strokeOpacity="0.88"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
        <path
          d="M12 31H7C5.89543 31 5 30.1046 5 29V24"
          stroke={inkColor}
          strokeOpacity="0.88"
          strokeWidth="1.6"
          strokeLinecap="round"
        />

        {/* Animated rotating cryptographic shutter aperture */}
        <g className="lp-logo-aperture">
          <rect
            x="10.5"
            y="10.5"
            width="15"
            height="15"
            rx="3.2"
            stroke={accentColor}
            strokeWidth="1.35"
            strokeOpacity="0.85"
          />
          <circle
            cx="18"
            cy="18"
            r="9.2"
            stroke={accentColor}
            strokeWidth="0.9"
            strokeDasharray="2.2 3.2"
            strokeOpacity="0.55"
          />
        </g>

        {/* Centered pulsing champagne-gold cryptographic seal facet */}
        <path
          d="M18 13.4L22.2 18L18 22.6L13.8 18L18 13.4Z"
          fill={accentColor}
          className="lp-logo-diamond"
        />
      </svg>

      {showWordmark && (
        <span
          className="text-[19px] font-semibold tracking-tight leading-none font-editorial"
          style={{ color: inkColor }}
        >
          ProofSnap
        </span>
      )}
    </span>
  );
};
