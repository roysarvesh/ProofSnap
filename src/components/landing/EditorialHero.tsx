import React, { useEffect, useState } from 'react';
import { Building2 } from 'lucide-react';
import { VerificationSeal } from './VerificationSeal';

const CYCLING_PHRASES = [
  'move-in baseline.',
  'deposit settlement.',
  'insurance FNOL claim.',
  'property condition audit.',
] as const;

const TRUST_PILLARS = [
  {
    index: '01.',
    title: 'Immutable Ledger',
    detail:
      'Original photographs sealed with server timestamps, immutable versions, and SHA-256 hash chains.',
  },
  {
    index: '02.',
    title: 'Forensics & SSIM',
    detail:
      'C2PA and EXIF authenticity signals, structural diff heatmaps, and neutral non-attributional findings.',
  },
  {
    index: '03.',
    title: 'Shared Truth',
    detail:
      'Identical finalized timelines, security deposit ledgers, and downloadable PDF dossiers for every party.',
  },
] as const;

export const EditorialHero: React.FC = () => {
  const [imageFailed, setImageFailed] = useState(false);
  const [phraseIdx, setPhraseIdx] = useState(0);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (paused) return;
    if (
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      return;
    }
    const timer = window.setInterval(() => {
      setPhraseIdx((prev) => (prev + 1) % CYCLING_PHRASES.length);
    }, 3200);
    return () => window.clearInterval(timer);
  }, [paused]);

  return (
    <section
      aria-labelledby="landing-hero-heading"
      className="flex flex-col justify-between gap-9 lg:gap-11"
    >
      {/* Top Editorial Proposition with Animated Display Typography */}
      <div className="space-y-6">
        <div
          className="lp-text-reveal-1 group inline-flex items-center gap-2.5 text-xs font-medium"
          style={{ color: 'var(--lp-ink-muted)' }}
        >
          <VerificationSeal size={20} />
          <span className="font-mono tracking-normal" style={{ color: 'var(--lp-accent)' }}>
            Cryptographic Property Evidence
          </span>
          <span aria-hidden="true">·</span>
          <span>SHA-256 &amp; C2PA Verified</span>
        </div>

        <h1
          id="landing-hero-heading"
          className="lp-text-reveal-2 font-editorial font-medium tracking-tight leading-[1.06] max-w-[18ch]"
          style={{
            fontSize: 'clamp(2.45rem, 4.2vw, 3.85rem)',
            color: 'var(--lp-ink)',
            letterSpacing: '-0.024em',
          }}
          onMouseEnter={() => setPaused(true)}
          onMouseLeave={() => setPaused(false)}
        >
          Neutral visual evidence for every{' '}
          <span className="block min-h-[1.15em] overflow-hidden mt-1">
            <span
              key={CYCLING_PHRASES[phraseIdx]}
              className="lp-phrase-slot lp-gold-text inline-block italic font-medium"
            >
              {CYCLING_PHRASES[phraseIdx]}
            </span>
          </span>
        </h1>

        <p
          className="lp-text-reveal-3 text-[15.5px] sm:text-[16px] leading-[1.68] max-w-[54ch]"
          style={{ color: 'var(--lp-ink-secondary)' }}
        >
          Document, compare, and audit residential property conditions from handover to move-out
          with tamper-evident hashes, luminance-normalized computer vision diffs, transparent
          security deposit tracking, and carrier-ready PDF dossiers.
        </p>

        {/* Three Verifiable Trust Pillars — Editorial Numbered Grid */}
        <div
          className="pt-6 border-t grid sm:grid-cols-3 gap-6"
          style={{ borderColor: 'var(--lp-border)' }}
        >
          {TRUST_PILLARS.map((pillar) => (
            <div key={pillar.index} className="space-y-2">
              <div className="flex items-baseline gap-2">
                <span
                  className="text-xs font-mono font-medium tabular-nums"
                  style={{ color: 'var(--lp-accent)' }}
                >
                  {pillar.index}
                </span>
                <h2
                  className="text-sm font-semibold tracking-tight"
                  style={{ color: 'var(--lp-ink)' }}
                >
                  {pillar.title}
                </h2>
              </div>
              <p
                className="text-[12.5px] leading-[1.6]"
                style={{ color: 'var(--lp-ink-muted)' }}
              >
                {pillar.detail}
              </p>
            </div>
          ))}
        </div>
      </div>

      {/* Unclipped Architectural Property Preview Figure */}
      <figure
        className="group lp-media-frame rounded-[14px] border overflow-hidden"
        style={{
          backgroundColor: 'var(--lp-surface)',
          borderColor: 'var(--lp-border)',
          boxShadow: 'var(--lp-shadow-card)',
        }}
      >
        <div
          className="relative aspect-[16/9] w-full overflow-hidden"
          style={{ backgroundColor: 'var(--lp-surface-inset)' }}
        >
          {!imageFailed ? (
            <img
              src="/src/assets/images/demo_property_exterior_1797846260226.jpg"
              alt="Green Residency residential apartment facade inspected under ProofSnap 2.0 baseline verification"
              referrerPolicy="no-referrer"
              onError={() => setImageFailed(true)}
              className="w-full h-full object-cover"
            />
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center gap-2 p-6 text-center">
              <Building2 className="w-7 h-7" style={{ color: 'var(--lp-accent)' }} />
              <p className="text-sm font-medium" style={{ color: 'var(--lp-ink)' }}>
                Green Residency · Move-In Baseline Archive
              </p>
              <p className="text-xs font-mono" style={{ color: 'var(--lp-ink-muted)' }}>
                PROP-001 · Sector 45, Gurugram
              </p>
            </div>
          )}
        </div>

        {/* Dedicated Unclipped Caption & Cryptographic Verification Strip */}
        <figcaption
          className="px-5 py-4 border-t flex flex-wrap items-center justify-between gap-x-4 gap-y-2"
          style={{
            borderColor: 'var(--lp-border)',
            backgroundColor: 'var(--lp-surface)',
          }}
        >
          <div className="min-w-0 space-y-0.5">
            <p className="text-sm font-medium" style={{ color: 'var(--lp-ink)' }}>
              Green Residency · Sector 45, Gurugram
            </p>
            <p className="text-xs" style={{ color: 'var(--lp-ink-muted)' }}>
              2 BHK Residential Baseline · Pre-Lease &amp; Move-Out Comparison Record
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs font-mono tabular-nums shrink-0">
            <VerificationSeal size={20} />
            <span style={{ color: 'var(--lp-verified)' }}>SHA-256 Sealed</span>
            <span aria-hidden="true" style={{ color: 'var(--lp-ink-muted)' }}>
              ·
            </span>
            <span style={{ color: 'var(--lp-ink-secondary)' }}>C2PA Ready</span>
          </div>
        </figcaption>
      </figure>
    </section>
  );
};
