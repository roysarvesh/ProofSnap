import React, { useEffect, useRef, useState } from 'react';
import { Eye, RotateCcw, ScanLine, ShieldCheck, SlidersHorizontal } from 'lucide-react';
import { ProductWorkflowStage } from './ProductWorkflowStage';
import { VerificationSeal } from './VerificationSeal';

const HERO_WORD = 'PROOFSNAP';
const CYCLING_PHRASES = [
  'move-in baseline.',
  'monthly rent ledger.',
  'deposit settlement.',
  'insurance FNOL claim.',
  'property condition audit.',
] as const;

type HeroStageMode = 'stage' | 'diff' | 'telemetry';

interface ClickRipple {
  id: number;
  x: number;
  y: number;
  hashTag: string;
}

const TELEMETRY_NODES = [
  {
    id: 'c2pa',
    label: 'C2PA Provenance',
    metric: 'Verified Camera Signer',
    detail: 'Hardware capture origin & manifest signature verified at upload time.',
    hash: 'c2pa:9f4a…21d8',
  },
  {
    id: 'ssim',
    label: 'Aligned SSIM Diff',
    metric: '0.946 · Localized Δ',
    detail: '1:1 viewpoint-aligned luminance & structural comparison isolates true changes.',
    hash: 'ssim:0.946 · Δ1.8%',
  },
  {
    id: 'sha256',
    label: 'SHA-256 Chain',
    metric: 'Tamper-Evident Seal',
    detail: 'Every photo, deposit receipt, and rent UTR is hash-chained in sequence.',
    hash: 'sha256:e4b8…90c1',
  },
] as const;

/**
 * Interactive Harborlux-inspired cinematic architectural hero stage for ProofSnap 2.0:
 * - Matte obsidian lacquer doors split-open intro (replayable, skipped under reduced-motion)
 * - 100% unobstructed giant PROOFSNAP sky wordmark with per-letter magnetic hover
 * - Interactive warm-gold optical spotlight beam + 4-layer pointer parallax
 * - Tactile click-to-seal verification ripple bursts right where users tap/click
 * - Interactive 3-mode stage switcher:
 *     1) Stage: Live architectural hero with executive figure artifact
 *     2) Live Diff: Interactive drag-to-reveal Before/After Move-In vs Move-Out pixel-aligned preview
 *     3) Trust Scan: Live C2PA + SSIM + SHA-256 optical verification scanner
 */
export const EditorialHero: React.FC = () => {
  const [introKey, setIntroKey] = useState(0);
  const [doorsDone, setDoorsDone] = useState(false);
  const [figureError, setFigureError] = useState(false);
  const [phraseIdx, setPhraseIdx] = useState(0);
  const [paused, setPaused] = useState(false);
  const [stageMode, setStageMode] = useState<HeroStageMode>('stage');
  const [parallax, setParallax] = useState({ x: 0, y: 0 });
  const [spotlight, setSpotlight] = useState({ x: 50, y: 38, active: false });
  const [ripples, setRipples] = useState<ClickRipple[]>([]);
  const [diffSplit, setDiffSplit] = useState(54);
  const [activeNodeId, setActiveNodeId] = useState<string>('c2pa');
  const rippleCounterRef = useRef(0);

  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) {
      setDoorsDone(true);
      return;
    }
    setDoorsDone(false);
    const t = window.setTimeout(() => setDoorsDone(true), 1350);
    return () => window.clearTimeout(t);
  }, [introKey]);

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

  const handleStagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - rect.left) / rect.width) * 100;
    const py = ((e.clientY - rect.top) / rect.height) * 100;
    setSpotlight({
      x: Math.max(0, Math.min(100, px)),
      y: Math.max(0, Math.min(100, py)),
      active: true,
    });

    if (
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      return;
    }
    const nx = (e.clientX - rect.left) / rect.width - 0.5;
    const ny = (e.clientY - rect.top) / rect.height - 0.5;
    setParallax({ x: nx * 14, y: ny * 9 });
  };

  const handleStagePointerLeave = () => {
    setParallax({ x: 0, y: 0 });
    setSpotlight((prev) => ({ ...prev, active: false }));
  };

  const handleStageClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (stageMode !== 'stage') return;
    // Ignore clicks on buttons/controls inside the footer bar
    if ((e.target as HTMLElement).closest('button, input, a')) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * 100;
    const y = ((e.clientY - rect.top) / rect.height) * 100;
    const id = ++rippleCounterRef.current;
    const hashTag = `SHA-256 · ${(0x8a00 + ((id * 7919) % 0x7000)).toString(16).toUpperCase()}`;
    setRipples((prev) => [...prev.slice(-3), { id, x, y, hashTag }]);
    window.setTimeout(() => {
      setRipples((prev) => prev.filter((r) => r.id !== id));
    }, 950);
  };

  const selectedTelemetry =
    TELEMETRY_NODES.find((n) => n.id === activeNodeId) || TELEMETRY_NODES[0];

  return (
    <section aria-labelledby="landing-hero-heading" className="flex flex-col gap-7">
      {/* Interactive Harborlux-Inspired Cinematic Layered Stage */}
      <div
        key={introKey}
        onPointerMove={handleStagePointerMove}
        onPointerLeave={handleStagePointerLeave}
        onClick={handleStageClick}
        className="relative rounded-[16px] border overflow-hidden select-none group/stage"
        style={{
          backgroundColor: '#050506',
          borderColor: 'var(--lp-border-strong)',
          minHeight: '420px',
          height: 'clamp(420px, 52vh, 505px)',
          cursor: stageMode === 'stage' ? 'crosshair' : 'default',
        }}
      >
        {/* MODE 1: LIVE ARCHITECTURAL STAGE */}
        {stageMode === 'stage' && (
          <>
            {/* Layer 1 (Back): Obsidian Atmospheric Horizon & Subtle Gold Depth */}
            <div
              aria-hidden="true"
              className="ps-sky-drift absolute inset-0 pointer-events-none"
              style={{
                background:
                  'radial-gradient(ellipse 82% 58% at 50% 18%, rgba(214,178,110,0.18) 0%, rgba(28,24,18,0.22) 44%, #050506 84%)',
                transform: `translate3d(${-parallax.x * 0.35}px, ${-parallax.y * 0.35}px, 0)`,
                transition: 'transform 260ms cubic-bezier(0.16, 1, 0.3, 1)',
              }}
            />

            {/* Interactive Pointer-Tracking Forensic Optical Spotlight */}
            <div
              aria-hidden="true"
              className="absolute inset-0 pointer-events-none transition-opacity duration-300"
              style={{
                opacity: spotlight.active ? 1 : 0,
                background: `radial-gradient(240px circle at ${spotlight.x}% ${spotlight.y}%, rgba(214,178,110,0.20) 0%, rgba(69,196,148,0.06) 42%, transparent 72%)`,
              }}
            />

            {/* Subtle Architectural Grid Horizon Lines */}
            <div
              aria-hidden="true"
              className="absolute inset-0 pointer-events-none opacity-30"
              style={{
                backgroundImage:
                  'linear-gradient(to right, rgba(214,178,110,0.11) 1px, transparent 1px), linear-gradient(to bottom, rgba(245,243,238,0.06) 1px, transparent 1px)',
                backgroundSize: '64px 64px',
                transform: `translate3d(${-parallax.x * 0.15}px, ${-parallax.y * 0.15}px, 0)`,
                transition: 'transform 260ms cubic-bezier(0.16, 1, 0.3, 1)',
                maskImage: 'linear-gradient(to bottom, rgba(0,0,0,0.75), transparent 76%)',
                WebkitMaskImage: 'linear-gradient(to bottom, rgba(0,0,0,0.75), transparent 76%)',
              }}
            />

            {/* Interactive Click-to-Seal Concentric Ripples */}
            {ripples.map((r) => (
              <div
                key={r.id}
                aria-hidden="true"
                className="pointer-events-none absolute z-30"
                style={{ left: `${r.x}%`, top: `${r.y}%` }}
              >
                <div className="ps-click-ripple w-16 h-16 rounded-full border border-[#D6B26E]/80" />
                <span className="absolute left-3 -top-3 px-2 py-0.5 rounded bg-black/80 border border-[#D6B26E]/40 text-[10px] font-mono text-[#D6B26E] whitespace-nowrap">
                  {r.hashTag}
                </span>
              </div>
            ))}

            {/* Layer 2 (Upper Sky Zone, z-20): 100% Unobstructed Monumental PROOFSNAP Wordmark with Per-Letter Hover */}
            <div
              className="absolute inset-x-0 top-[6%] sm:top-[7%] z-20 flex flex-col items-center text-center px-4"
              style={{
                transform: `translate3d(${parallax.x * 0.24}px, ${parallax.y * 0.24}px, 0)`,
                transition: 'transform 240ms cubic-bezier(0.16, 1, 0.3, 1)',
              }}
            >
              <p className="lp-text-reveal-1 text-[11px] sm:text-xs font-mono tracking-[0.28em] uppercase text-[#D6B26E] pointer-events-none">
                Claim Your Proof
              </p>
              <div
                aria-hidden="true"
                className="mt-1.5 font-editorial font-semibold tracking-[-0.035em] leading-none text-[#F5F3EE] whitespace-nowrap"
                style={{
                  fontSize: 'clamp(2.4rem, 5.4vw, 4.65rem)',
                  textShadow: '0 6px 28px rgba(0,0,0,0.75), 0 0 40px rgba(214,178,110,0.16)',
                }}
              >
                {HERO_WORD.split('').map((char, idx) => (
                  <span
                    key={`${char}-${idx}`}
                    className="ps-letter-span ps-hero-letter"
                    style={{ animationDelay: `${340 + idx * 45}ms` }}
                  >
                    {char}
                  </span>
                ))}
              </div>
              <div
                aria-hidden="true"
                className="mt-2.5 h-px w-28 pointer-events-none"
                style={{
                  background:
                    'linear-gradient(90deg, transparent 0%, rgba(214,178,110,0.55) 50%, transparent 100%)',
                }}
              />
            </div>

            {/* Layer 3 (Lower Foreground, z-10): Rising Executive Figure Cleanly Framed Beneath PROOFSNAP */}
            <div
              className="ps-figure-stage absolute inset-x-0 bottom-0 z-10 flex justify-center pointer-events-none"
              style={{ height: '61%' }}
            >
              {!figureError ? (
                <img
                  src="/src/assets/images/proofsnap_hero_figure_1798099457890.jpg"
                  alt="Executive property inspector standing in a tailored dark coat overlooking ProofSnap cryptographic verification"
                  referrerPolicy="no-referrer"
                  onError={() => setFigureError(true)}
                  className="h-full w-auto max-w-none object-contain object-bottom"
                  style={{
                    mixBlendMode: 'lighten',
                    transform: `translate3d(${parallax.x * 0.72}px, ${parallax.y * 0.35}px, 0)`,
                    transition: 'transform 220ms cubic-bezier(0.16, 1, 0.3, 1)',
                    maskImage:
                      'linear-gradient(to top, rgba(0,0,0,0.96) 0%, black 18%, black 80%, transparent 100%)',
                    WebkitMaskImage:
                      'linear-gradient(to top, rgba(0,0,0,0.96) 0%, black 18%, black 80%, transparent 100%)',
                  }}
                />
              ) : (
                <div className="h-full flex items-end pb-10">
                  <VerificationSeal active size={56} />
                </div>
              )}
            </div>

            {/* Layer 4 (Architectural Glass Rail Horizon) */}
            <div
              aria-hidden="true"
              className="absolute inset-x-[4%] bottom-[13%] h-[21%] z-20 pointer-events-none rounded-t-[4px]"
              style={{
                borderTop: '1px solid rgba(245,243,238,0.18)',
                background:
                  'linear-gradient(180deg, rgba(214,178,110,0.06) 0%, rgba(245,243,238,0.02) 60%, rgba(5,5,6,0.55) 100%)',
                backdropFilter: 'blur(1.2px)',
              }}
            />

            {/* Subtle Interactive Hint Chip (top-right, fades softly when user hovers) */}
            <div className="absolute top-3.5 right-4 z-30 pointer-events-none hidden sm:flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-black/55 border border-white/10 text-[10px] font-mono text-[#B8B5AD]">
              <span className="w-1.5 h-1.5 rounded-full bg-[#D6B26E]" />
              <span>Move &amp; click stage to pulse SHA-256 seal</span>
            </div>
          </>
        )}

        {/* MODE 2: INTERACTIVE LIVE BEFORE/AFTER FORENSIC DIFF SLIDER (PIXEL-ALIGNED PAIR) */}
        {stageMode === 'diff' && (
          <div className="absolute inset-0 bottom-[52px] z-20 overflow-hidden bg-[#08080A] lp-aperture-panel">
            {/* After (Move-Out with Wall Crack) */}
            <img
              src="/src/assets/images/demo_living_after_aligned_1798102211257.jpg"
              alt="Move-out living room photograph showing localized left-wall crack"
              className="absolute inset-0 w-full h-full object-cover"
            />
            {/* Before (Move-In Clean Baseline) clipped by slider */}
            <div
              className="absolute inset-0 overflow-hidden"
              style={{ clipPath: `inset(0 ${100 - diffSplit}% 0 0)` }}
            >
              <img
                src="/src/assets/images/demo_living_before_1797846253877.jpg"
                alt="Move-in clean living room baseline photograph"
                className="w-full h-full object-cover"
              />
            </div>

            {/* Golden Divider Line + Drag Handle */}
            <div
              aria-hidden="true"
              className="absolute inset-y-0 z-20 w-[2px] bg-[#D6B26E] pointer-events-none shadow-[0_0_18px_rgba(214,178,110,0.85)]"
              style={{ left: `${diffSplit}%` }}
            >
              <div className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-8 h-8 rounded-full bg-[#050506]/90 border-2 border-[#D6B26E] text-[#D6B26E] flex items-center justify-center shadow-lg">
                <SlidersHorizontal className="w-3.5 h-3.5" />
              </div>
            </div>

            {/* Corner Labels */}
            <div className="absolute top-3.5 left-4 z-20 px-2.5 py-1 rounded-md bg-black/75 border border-white/15 text-[11px] font-mono text-[#F5F3EE]">
              Move-In Baseline · 01 Oct
            </div>
            <div className="absolute top-3.5 right-4 z-20 px-2.5 py-1 rounded-md bg-black/75 border border-[#D6B26E]/45 text-[11px] font-mono text-[#D6B26E]">
              Move-Out Aligned · Wall Crack Detected
            </div>

            {/* Accessible Range Overlay for Smooth Drag / Keyboard Control */}
            <input
              type="range"
              min={5}
              max={95}
              value={diffSplit}
              onChange={(e) => setDiffSplit(Number(e.target.value))}
              aria-label="Drag to compare Move-In baseline versus Move-Out photograph"
              className="absolute inset-0 w-full h-full opacity-0 cursor-ew-resize z-30"
            />
          </div>
        )}

        {/* MODE 3: INTERACTIVE CRYPTOGRAPHIC TRUST SCAN */}
        {stageMode === 'telemetry' && (
          <div className="absolute inset-0 bottom-[52px] z-20 p-5 sm:p-6 flex flex-col justify-between bg-[#070709] lp-aperture-panel overflow-hidden">
            <div
              aria-hidden="true"
              className="ps-scan-line absolute inset-x-0 h-[2px] pointer-events-none"
              style={{
                background:
                  'linear-gradient(90deg, transparent 0%, rgba(69,196,148,0.85) 50%, transparent 100%)',
              }}
            />

            <div className="space-y-1">
              <p className="text-[11px] font-mono uppercase tracking-[0.2em] text-[#45C494]">
                Interactive Trust Architecture
              </p>
              <p className="font-editorial text-xl sm:text-2xl text-[#F5F3EE]">
                Inspect every cryptographic proof layer
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 relative z-10">
              {TELEMETRY_NODES.map((node) => {
                const active = node.id === activeNodeId;
                return (
                  <button
                    key={node.id}
                    type="button"
                    onClick={() => setActiveNodeId(node.id)}
                    className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer ${
                      active
                        ? 'bg-[#D6B26E]/15 border-[#D6B26E]/70'
                        : 'bg-white/[0.03] border-white/10 hover:border-white/25'
                    }`}
                  >
                    <p className="text-[10px] font-mono uppercase tracking-[0.14em] text-[#D6B26E]">
                      {node.label}
                    </p>
                    <p className="mt-1 text-xs font-semibold text-[#F5F3EE]">{node.metric}</p>
                    <p className="mt-1 text-[10px] font-mono text-[#45C494]">{node.hash}</p>
                  </button>
                );
              })}
            </div>

            <div className="p-3.5 rounded-xl bg-white/[0.04] border border-white/10 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <ShieldCheck className="w-4 h-4 text-[#45C494] shrink-0" />
                <p className="text-xs text-[#C2BFB7] truncate sm:whitespace-normal">
                  <strong className="text-[#F5F3EE]">{selectedTelemetry.label}:</strong>{' '}
                  {selectedTelemetry.detail}
                </p>
              </div>
              <span className="text-[10px] font-mono text-[#D6B26E] shrink-0 hidden sm:inline">
                VERIFIED
              </span>
            </div>
          </div>
        )}

        {/* Interactive Bottom Control Bar: Verification Status + 3-Mode Switcher + Replay */}
        <div className="absolute inset-x-0 bottom-0 z-30 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 bg-gradient-to-t from-[#050506] via-[#050506]/95 to-transparent">
          <div className="flex items-center gap-2 text-[11px] font-mono text-[#B8B5AD]">
            <VerificationSeal size={17} />
            <span className="text-[#45C494]">SHA-256 Sealed</span>
            <span className="hidden md:inline" aria-hidden="true">·</span>
            <span className="hidden md:inline">C2PA &amp; SSIM</span>
          </div>

          <div className="flex items-center gap-1.5">
            <div
              role="tablist"
              aria-label="Hero interactive preview mode"
              className="inline-flex items-center p-0.5 rounded-[8px] bg-white/[0.06] border border-white/10"
            >
              {(
                [
                  { id: 'stage', label: 'Stage', icon: Eye },
                  { id: 'diff', label: 'Live Diff', icon: SlidersHorizontal },
                  { id: 'telemetry', label: 'Trust Scan', icon: ScanLine },
                ] as const
              ).map((mode) => {
                const Icon = mode.icon;
                const active = stageMode === mode.id;
                return (
                  <button
                    key={mode.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setStageMode(mode.id)}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-mono rounded-[6px] transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#D6B26E] text-[#050506] font-semibold'
                        : 'text-[#B8B5AD] hover:text-[#F5F3EE]'
                    }`}
                  >
                    <Icon className="w-3 h-3" />
                    <span>{mode.label}</span>
                  </button>
                );
              })}
            </div>

            {stageMode === 'stage' && (
              <button
                type="button"
                onClick={() => setIntroKey((k) => k + 1)}
                aria-label="Replay intro animation"
                title="Replay intro animation"
                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-mono text-[#D6B26E] hover:text-[#F5F3EE] bg-white/[0.05] hover:bg-white/[0.10] border border-white/10 rounded-[7px] transition-colors cursor-pointer lp-focus-ring"
              >
                <RotateCcw className="w-3 h-3" />
                <span className="hidden sm:inline">Replay</span>
              </button>
            )}
          </div>
        </div>

        {/* Opening Matte Obsidian Lacquer Doors (part from exact center seam, unmount cleanly) */}
        {!doorsDone && (
          <div
            aria-hidden="true"
            className="absolute inset-0 z-40 flex pointer-events-none"
          >
            <div
              className="ps-door-left w-1/2 h-full border-r"
              style={{
                background:
                  'linear-gradient(135deg, #0A0A0D 0%, #050506 60%, #111116 100%)',
                borderColor: 'rgba(214,178,110,0.35)',
              }}
            />
            <div
              className="ps-door-right w-1/2 h-full border-l"
              style={{
                background:
                  'linear-gradient(225deg, #0A0A0D 0%, #050506 60%, #111116 100%)',
                borderColor: 'rgba(214,178,110,0.35)',
              }}
            />
          </div>
        )}
      </div>

      {/* Animated Editorial Proposition Copy */}
      <div
        className="space-y-3"
        onMouseEnter={() => setPaused(true)}
        onMouseLeave={() => setPaused(false)}
      >
        <h1
          id="landing-hero-heading"
          className="lp-text-reveal-2 font-editorial font-medium tracking-tight leading-[1.1]"
          style={{
            fontSize: 'clamp(1.85rem, 3vw, 2.65rem)',
            color: 'var(--lp-ink)',
            letterSpacing: '-0.022em',
          }}
        >
          Neutral visual evidence for every{' '}
          <span className="inline-block align-bottom overflow-hidden">
            <span
              key={CYCLING_PHRASES[phraseIdx]}
              className="lp-phrase-slot lp-gold-text inline-block italic font-medium"
            >
              {CYCLING_PHRASES[phraseIdx]}
            </span>
          </span>
        </h1>

        <p
          className="lp-text-reveal-3 text-[15px] leading-[1.65] max-w-[60ch]"
          style={{ color: 'var(--lp-ink-secondary)' }}
        >
          From controlled move-in capture to pixel-level SSIM diffs, transparent security deposit
          settlements, UPI/Card rent collection, and carrier-ready FNOL dossiers—every party sees
          one verifiable record.
        </p>
      </div>

      {/* Animated 4-Stage Product Workflow Showcase */}
      <ProductWorkflowStage />
    </section>
  );
};
