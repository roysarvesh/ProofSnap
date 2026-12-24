import React, { useEffect, useState } from 'react';
import { ArrowRight, Camera, FileCheck2, Layers, Wallet } from 'lucide-react';
import { VerificationSeal } from './VerificationSeal';

interface WorkflowStep {
  id: string;
  index: string;
  title: string;
  subtitle: string;
  description: string;
  metric: string;
  icon: React.ComponentType<{ className?: string; style?: React.CSSProperties }>;
}

const WORKFLOW_STEPS: WorkflowStep[] = [
  {
    id: 'capture',
    index: '01',
    title: 'Sealed Capture',
    subtitle: 'Controlled Camera · SHA-256 & C2PA',
    description:
      'Every move-in, periodic, and move-out photograph is hashed on ingestion with immutable server timestamps and device provenance.',
    metric: 'SHA-256 · 64-char immutable seal',
    icon: Camera,
  },
  {
    id: 'forensics',
    index: '02',
    title: 'Visual Forensics & SSIM',
    subtitle: 'Pixel Diff · EXIF/ELA · Six-Seat Audit',
    description:
      'Luminance-normalized computer vision compares room pairs, builds pixel diff heatmaps, and checks EXIF and copy-move manipulation cues.',
    metric: 'SSIM Delta · 4-pillar trust score',
    icon: Layers,
  },
  {
    id: 'deposits',
    index: '03',
    title: 'Deposit Transparency',
    subtitle: 'Paid · Itemized Deductions · Returned',
    description:
      'Track security money demanded, paid, evidence-linked deductions, and exact refunds—shared via no-login WhatsApp Verification Annexures.',
    metric: 'HMAC-signed WhatsApp annexure',
    icon: Wallet,
  },
  {
    id: 'dossier',
    index: '04',
    title: 'Carrier FNOL & PDF Pack',
    subtitle: 'SIU Fraud Triage · Signed Dossiers',
    description:
      'Compile court- and insurer-ready PDF reports containing baseline vs. damage imagery, heatmaps, and HMAC-SHA256 carrier webhooks.',
    metric: 'Signed PDF · Hash-chained ledger',
    icon: FileCheck2,
  },
];

export const ProductWorkflowStage: React.FC = () => {
  const [activeIndex, setActiveIndex] = useState(0);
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
      setActiveIndex((prev) => (prev + 1) % WORKFLOW_STEPS.length);
    }, 4200);
    return () => window.clearInterval(timer);
  }, [paused]);

  const active = WORKFLOW_STEPS[activeIndex];

  return (
    <div
      className="rounded-[14px] border overflow-hidden"
      style={{
        backgroundColor: 'var(--lp-surface)',
        borderColor: 'var(--lp-border)',
        boxShadow: 'var(--lp-shadow-card)',
      }}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
    >
      {/* Workflow Header & Interactive Step Selector */}
      <div
        className="px-5 py-4 border-b flex flex-wrap items-center justify-between gap-3"
        style={{ borderColor: 'var(--lp-border)' }}
      >
        <div className="flex items-center gap-2 text-xs font-mono">
          <span style={{ color: 'var(--lp-accent)' }} className="font-medium">
            How ProofSnap Works
          </span>
          <span aria-hidden="true" style={{ color: 'var(--lp-ink-muted)' }}>
            ·
          </span>
          <span style={{ color: 'var(--lp-ink-muted)' }}>4-Stage Verification Pipeline</span>
        </div>

        <div className="flex items-center gap-1" role="tablist" aria-label="Product workflow steps">
          {WORKFLOW_STEPS.map((step, idx) => {
            const isCurrent = idx === activeIndex;
            return (
              <button
                key={step.id}
                type="button"
                role="tab"
                aria-selected={isCurrent}
                onClick={() => setActiveIndex(idx)}
                className="px-2.5 py-1 text-[11px] font-mono font-medium rounded-[7px] cursor-pointer transition-colors lp-focus-ring"
                style={{
                  backgroundColor: isCurrent ? 'var(--lp-accent-soft)' : 'transparent',
                  color: isCurrent ? 'var(--lp-accent)' : 'var(--lp-ink-muted)',
                  border: isCurrent
                    ? '1px solid var(--lp-accent-border)'
                    : '1px solid transparent',
                }}
              >
                {step.index}
              </button>
            );
          })}
        </div>
      </div>

      {/* Animated Interactive Stage Canvas + Step Explanation */}
      <div className="p-5 grid sm:grid-cols-12 gap-5 items-center">
        {/* Left: Live Animated Visual Pipeline Stage (replaces static property image) */}
        <div
          className="sm:col-span-5 relative h-44 rounded-[10px] border overflow-hidden p-4 flex flex-col justify-between"
          style={{
            backgroundColor: 'var(--lp-surface-inset)',
            borderColor: 'var(--lp-border)',
          }}
        >
          {/* Animated Forensic Scan Beam */}
          <div
            aria-hidden="true"
            className="ps-scan-line pointer-events-none absolute inset-x-0 h-10"
            style={{
              background:
                'linear-gradient(180deg, transparent 0%, rgba(214,178,110,0.16) 50%, transparent 100%)',
            }}
          />

          {active.id === 'capture' && (
            <div className="lp-phrase-slot relative z-10 h-full flex flex-col justify-between">
              <div className="flex items-center justify-between text-[10.5px] font-mono">
                <span style={{ color: 'var(--lp-accent)' }}>CAPTURE_LOCK</span>
                <span style={{ color: 'var(--lp-verified)' }}>200 OK</span>
              </div>
              <div className="mx-auto w-24 h-16 relative flex items-center justify-center">
                <span
                  className="absolute top-0 left-0 w-3.5 h-3.5 border-t-2 border-l-2"
                  style={{ borderColor: 'var(--lp-accent)' }}
                />
                <span
                  className="absolute top-0 right-0 w-3.5 h-3.5 border-t-2 border-r-2"
                  style={{ borderColor: 'var(--lp-accent)' }}
                />
                <span
                  className="absolute bottom-0 left-0 w-3.5 h-3.5 border-b-2 border-l-2"
                  style={{ borderColor: 'var(--lp-accent)' }}
                />
                <span
                  className="absolute bottom-0 right-0 w-3.5 h-3.5 border-b-2 border-r-2"
                  style={{ borderColor: 'var(--lp-accent)' }}
                />
                <VerificationSeal active size={28} />
              </div>
              <p
                className="text-[10px] font-mono truncate tabular-nums"
                style={{ color: 'var(--lp-ink-muted)' }}
              >
                sha256:9f84b2c1e0a7…44d2
              </p>
            </div>
          )}

          {active.id === 'forensics' && (
            <div className="lp-phrase-slot relative z-10 h-full flex flex-col justify-between">
              <div className="flex items-center justify-between text-[10.5px] font-mono">
                <span style={{ color: 'var(--lp-accent)' }}>SSIM DIFF GRID</span>
                <span style={{ color: 'var(--lp-ink)' }}>0.942</span>
              </div>
              <div className="grid grid-cols-5 gap-1.5 my-1">
                {[0.12, 0.14, 0.72, 0.85, 0.18, 0.12, 0.65, 0.92, 0.3, 0.14].map((op, i) => (
                  <div
                    key={i}
                    className="h-5 rounded-[4px]"
                    style={{
                      backgroundColor: op > 0.5 ? 'var(--lp-accent)' : 'var(--lp-border-strong)',
                      opacity: op,
                    }}
                  />
                ))}
              </div>
              <p className="text-[10px] font-mono" style={{ color: 'var(--lp-verified)' }}>
                2 structural deltas · EXIF intact
              </p>
            </div>
          )}

          {active.id === 'deposits' && (
            <div className="lp-phrase-slot relative z-10 h-full flex flex-col justify-between">
              <div className="flex items-center justify-between text-[10.5px] font-mono">
                <span style={{ color: 'var(--lp-accent)' }}>ESCROW LEDGER</span>
                <span style={{ color: 'var(--lp-verified)' }}>VERIFIED</span>
              </div>
              <div className="space-y-2">
                <div className="space-y-1">
                  <div
                    className="flex justify-between text-[10px] font-mono tabular-nums"
                    style={{ color: 'var(--lp-ink-secondary)' }}
                  >
                    <span>Paid</span>
                    <span>₹1,20,000</span>
                  </div>
                  <div
                    className="h-1.5 rounded-full overflow-hidden"
                    style={{ backgroundColor: 'var(--lp-border)' }}
                  >
                    <div
                      className="h-full w-full rounded-full"
                      style={{ backgroundColor: 'var(--lp-accent)' }}
                    />
                  </div>
                </div>
                <div className="space-y-1">
                  <div
                    className="flex justify-between text-[10px] font-mono tabular-nums"
                    style={{ color: 'var(--lp-verified)' }}
                  >
                    <span>Returned</span>
                    <span>₹1,08,500</span>
                  </div>
                  <div
                    className="h-1.5 rounded-full overflow-hidden"
                    style={{ backgroundColor: 'var(--lp-border)' }}
                  >
                    <div
                      className="h-full w-[90%] rounded-full"
                      style={{ backgroundColor: 'var(--lp-verified)' }}
                    />
                  </div>
                </div>
              </div>
              <p className="text-[10px] font-mono" style={{ color: 'var(--lp-ink-muted)' }}>
                WhatsApp Annexure · Signed
              </p>
            </div>
          )}

          {active.id === 'dossier' && (
            <div className="lp-phrase-slot relative z-10 h-full flex flex-col justify-between">
              <div className="flex items-center justify-between text-[10.5px] font-mono">
                <span style={{ color: 'var(--lp-accent)' }}>CARRIER PACK</span>
                <span style={{ color: 'var(--lp-verified)' }}>HMAC-256</span>
              </div>
              <div className="flex items-center gap-3 my-auto">
                <VerificationSeal active size={34} />
                <div className="space-y-1 min-w-0">
                  <p className="text-xs font-medium truncate" style={{ color: 'var(--lp-ink)' }}>
                    FNOL_Dossier.pdf
                  </p>
                  <p
                    className="text-[10px] font-mono truncate"
                    style={{ color: 'var(--lp-ink-muted)' }}
                  >
                    Baseline · Diff · Audit Chain
                  </p>
                </div>
              </div>
              <p className="text-[10px] font-mono" style={{ color: 'var(--lp-verified)' }}>
                Ready for insurer &amp; dispute review
              </p>
            </div>
          )}
        </div>

        {/* Right: Active Step Copy + Interactive Step Progress Rail */}
        <div key={active.id} className="sm:col-span-7 lp-phrase-slot space-y-3">
          <div className="space-y-1">
            <p className="text-[11px] font-mono" style={{ color: 'var(--lp-accent)' }}>
              Step {active.index} · {active.subtitle}
            </p>
            <h3
              className="text-lg font-medium tracking-tight font-editorial"
              style={{ color: 'var(--lp-ink)' }}
            >
              {active.title}
            </h3>
          </div>
          <p className="text-[13px] leading-[1.62]" style={{ color: 'var(--lp-ink-secondary)' }}>
            {active.description}
          </p>
          <div
            className="pt-2 border-t flex items-center justify-between gap-2 text-[11px] font-mono"
            style={{ borderColor: 'var(--lp-border)' }}
          >
            <span style={{ color: 'var(--lp-verified)' }}>{active.metric}</span>
            <button
              type="button"
              onClick={() => setActiveIndex((prev) => (prev + 1) % WORKFLOW_STEPS.length)}
              className="inline-flex items-center gap-1 cursor-pointer lp-focus-ring rounded"
              style={{ color: 'var(--lp-accent)' }}
            >
              <span>Next step</span>
              <ArrowRight className="w-3 h-3" />
            </button>
          </div>
        </div>
      </div>

      {/* Bottom 4-Step Interactive Strip */}
      <div
        className="grid grid-cols-2 sm:grid-cols-4 border-t divide-x"
        style={{ borderColor: 'var(--lp-border)' }}
      >
        {WORKFLOW_STEPS.map((step, idx) => {
          const Icon = step.icon;
          const isCurrent = idx === activeIndex;
          return (
            <button
              key={step.id}
              type="button"
              onClick={() => setActiveIndex(idx)}
              className="px-3.5 py-2.5 text-left flex items-center gap-2 transition-colors cursor-pointer lp-focus-ring"
              style={{
                backgroundColor: isCurrent ? 'var(--lp-surface-subtle)' : 'transparent',
                borderColor: 'var(--lp-border)',
              }}
            >
              <Icon
                className="w-3.5 h-3.5 shrink-0"
                style={{ color: isCurrent ? 'var(--lp-accent)' : 'var(--lp-ink-muted)' }}
              />
              <span
                className="text-[11.5px] font-medium truncate"
                style={{ color: isCurrent ? 'var(--lp-ink)' : 'var(--lp-ink-muted)' }}
              >
                {step.title}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
};
