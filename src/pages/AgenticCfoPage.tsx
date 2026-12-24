import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  ArrowUpRight,
  CheckCircle2,
  CreditCard,
  Globe2,
  Landmark,
  Layers,
  RefreshCw,
  Send,
  ShieldCheck,
  TrendingUp,
} from 'lucide-react';
import type { SupportedCurrency, UserProfile } from '../types/domain';
import {
  askAgenticCfo,
  fetchAgenticCfoBriefing,
  runAgenticCfoSweep,
  type AgenticCfoBriefing,
  type CfoAskApiResponse,
  type StripeProductRecommendation,
} from '../services/apiClient';
import { formatMoney, formatTimestamp } from '../utils/format';

interface AgenticCfoPageProps {
  profile: UserProfile;
  isDemoSession: boolean;
  onOpenRent: () => void;
  onOpenDeposits: () => void;
}

const STARTER_PROMPTS = [
  'Which Stripe products should we plug into ProofSnap 2.0 first for maximum ROI?',
  'Summarize my 30, 60, and 90-day net cashflow and projected annual NOI.',
  'How healthy is my security deposit escrow coverage and SHA-256 audit chain?',
  'Reconcile my live Stripe balance with ProofSnap rent receivables across currencies.',
];

function formatUsd(amount: number): string {
  const sign = amount < 0 ? '-' : '';
  return `${sign}$${Math.abs(Math.round(amount)).toLocaleString('en-US')}`;
}

const SUPPORTED_CURRENCIES = new Set<SupportedCurrency>([
  'USD',
  'EUR',
  'GBP',
  'INR',
  'AED',
  'SGD',
  'AUD',
  'CAD',
]);

function formatCurrencySafe(amount: number, currency: string): string {
  const upper = currency.toUpperCase() as SupportedCurrency;
  if (SUPPORTED_CURRENCIES.has(upper)) {
    return formatMoney(amount, upper);
  }
  return `${upper} ${Math.round(amount).toLocaleString('en-US')}`;
}

export const AgenticCfoPage: React.FC<AgenticCfoPageProps> = ({
  profile,
  isDemoSession,
  onOpenRent,
  onOpenDeposits,
}) => {
  const [briefing, setBriefing] = useState<AgenticCfoBriefing | null>(null);
  const [loading, setLoading] = useState(true);
  const [sweeping, setSweeping] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [priorityFilter, setPriorityFilter] = useState<'ALL' | 'P0' | 'P1' | 'P2'>('ALL');
  const [ledgerFilter, setLedgerFilter] = useState<'all' | 'Stripe Live' | 'ProofSnap Ledger'>('all');

  // Interactive Ask-the-Agentic-CFO advisor state
  const [question, setQuestion] = useState('');
  const [asking, setAsking] = useState(false);
  const [qaHistory, setQaHistory] = useState<
    Array<{ id: string; question: string; response: CfoAskApiResponse }>
  >([]);

  const loadBriefing = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchAgenticCfoBriefing();
      setBriefing(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load Agentic CFO telemetry.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadBriefing();
  }, [loadBriefing, profile.uid]);

  const handleRunSubAgents = async () => {
    setSweeping(true);
    setError(null);
    try {
      const data = await runAgenticCfoSweep();
      setBriefing(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'CFO sub-agent sweep failed.');
    } finally {
      setSweeping(false);
    }
  };

  const handleAsk = async (promptText?: string) => {
    const q = (promptText ?? question).trim();
    if (!q || asking) return;
    setAsking(true);
    setError(null);
    try {
      const response = await askAgenticCfo(q);
      setQaHistory((prev) => [
        { id: `qa_${Date.now().toString(36)}`, question: q, response },
        ...prev,
      ]);
      if (!promptText) setQuestion('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Agentic CFO could not answer.');
    } finally {
      setAsking(false);
    }
  };

  const filteredPlugins = useMemo<StripeProductRecommendation[]>(() => {
    if (!briefing) return [];
    if (priorityFilter === 'ALL') return briefing.stripeProductMatrix;
    return briefing.stripeProductMatrix.filter((p) => p.priority === priorityFilter);
  }, [briefing, priorityFilter]);

  const filteredLedger = useMemo(() => {
    if (!briefing) return [];
    if (ledgerFilter === 'all') return briefing.reconciliationRows;
    return briefing.reconciliationRows.filter((r) => r.source === ledgerFilter);
  }, [briefing, ledgerFilter]);

  if (loading && !briefing) {
    return (
      <div className="space-y-6">
        <div className="h-28 bg-white dark:bg-[#111216] border border-[#E6E2D8] dark:border-white/10 rounded-[12px] animate-pulse" />
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
          {Array.from({ length: 5 }).map((_, i) => (
            <div
              key={i}
              className="h-28 bg-white dark:bg-[#111216] border border-[#E6E2D8] dark:border-white/10 rounded-[12px] animate-pulse"
            />
          ))}
        </div>
        <div className="h-72 bg-white dark:bg-[#111216] border border-[#E6E2D8] dark:border-white/10 rounded-[12px] animate-pulse" />
      </div>
    );
  }

  const kpi = briefing?.executiveKpis;
  const stripe = briefing?.stripeTelemetry;

  return (
    <div className="space-y-8">
      {/* Executive Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-[#9A742E] dark:text-[#D6B26E]">
            <Landmark className="w-3.5 h-3.5" />
            <span>AGENTIC CFO · 5 PARALLEL TREASURY &amp; STRIPE SUB-AGENTS</span>
          </div>
          <h1 className="mt-1.5 text-2xl sm:text-3xl font-semibold tracking-tight text-[#0E0E11] dark:text-[#F5F3EE]">
            Autonomous Treasury, NOI &amp; Stripe Command
          </h1>
          <p className="mt-1 text-sm text-[#43434A] dark:text-[#A3A09A] max-w-3xl">
            Continuously reconciles live Stripe payment telemetry with multi-currency rent collections,
            ring-fenced security deposits, FX exposure, and insurance fraud savings.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onOpenRent}
            className="min-h-[44px] inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#0E0E11] dark:text-[#F5F3EE] bg-white dark:bg-[#141519] border border-[#DCD7CC] dark:border-white/15 hover:bg-[#F0EDE5] dark:hover:bg-white/10 rounded-[9px] transition-colors cursor-pointer"
          >
            <span>Rent &amp; Payouts</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onOpenDeposits}
            className="min-h-[44px] inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#0E0E11] dark:text-[#F5F3EE] bg-white dark:bg-[#141519] border border-[#DCD7CC] dark:border-white/15 hover:bg-[#F0EDE5] dark:hover:bg-white/10 rounded-[9px] transition-colors cursor-pointer"
          >
            <span>Deposit Escrow</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            disabled={sweeping}
            onClick={handleRunSubAgents}
            className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-[#F5F3EE] dark:text-[#070708] bg-[#0E0E11] dark:bg-[#D6B26E] hover:bg-[#222229] dark:hover:bg-[#E2C383] disabled:opacity-60 rounded-[9px] transition-colors cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${sweeping ? 'animate-spin' : ''}`} />
            <span>{sweeping ? 'Running 5 CFO Agents…' : 'Run 5 CFO Sub-Agents'}</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-[12px] bg-[#FEF2F2] dark:bg-red-950/40 border border-[#FECACA] dark:border-red-500/30 text-xs text-[#991B1B] dark:text-red-200 flex items-center justify-between gap-3">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setError(null)}
            className="font-semibold shrink-0 cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Live Stripe CFO_KEY Connection Readout & Executive Memo */}
      {briefing && stripe && (
        <section className="bg-[#0C0C0F] text-[#F5F3EE] border border-white/10 rounded-[14px] p-5 sm:p-6 space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-white/10 pb-4">
            <div className="flex items-start gap-3">
              <div className="mt-0.5 w-8 h-8 rounded-[8px] bg-[#D6B26E]/15 border border-[#D6B26E]/35 flex items-center justify-center shrink-0">
                <CreditCard className="w-4 h-4 text-[#D6B26E]" />
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                  <span className="font-semibold text-[#F5F3EE]">Stripe Live Treasury Link</span>
                  <span className="inline-flex items-center gap-1.5 font-mono text-[11px] text-[#D6B26E]">
                    <span
                      className={`w-2 h-2 rounded-full ${
                        stripe.accountReachable
                          ? 'bg-emerald-400'
                          : stripe.connected
                            ? 'bg-amber-400'
                            : 'bg-zinc-500'
                      }`}
                    />
                    {stripe.accountReachable
                      ? `CONNECTED · ${stripe.mode.toUpperCase()} (${stripe.keySource})`
                      : stripe.connected
                        ? `KEY LOADED · ${stripe.mode.toUpperCase()} (${stripe.keySource})`
                        : 'LEDGER MODE (NO STRIPE KEY)'}
                  </span>
                </div>
                <p className="mt-1 text-xs text-[#A3A09A]">
                  {stripe.accountReachable
                    ? `Live Stripe API verified in ${stripe.apiLatencyMs} ms · ${stripe.recentCharges.length} charge(s), ${stripe.recentPayouts.length} payout(s), ${stripe.activeSubscriptionsCount} subscription(s), ${stripe.openDisputesCount} open dispute(s).`
                    : stripe.warnings[0] ||
                      'Running full multi-currency CFO analytics over verified ProofSnap ledgers.'}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-4 text-[11px] font-mono tabular-nums text-[#A3A09A] shrink-0">
              <div>
                <span className="text-[#7E7B74]">SWEEP: </span>
                <span className="text-[#F5F3EE]">{briefing.orchestrationDurationMs} ms</span>
              </div>
              <div>
                <span className="text-[#7E7B74]">AUDIT CHAIN: </span>
                <span className={kpi?.auditChainValid ? 'text-emerald-400' : 'text-amber-400'}>
                  {kpi?.auditChainValid ? 'SHA-256 VALID' : 'VERIFY'}
                </span>
              </div>
              <div>
                <span className="text-[#7E7B74]">SYNCED: </span>
                <span className="text-[#F5F3EE]">
                  {formatTimestamp(briefing.generatedAt, isDemoSession)}
                </span>
              </div>
            </div>
          </div>

          <div className="space-y-1.5">
            <p className="text-[11px] font-mono uppercase tracking-wider text-[#D6B26E]">
              CFO Executive Brief
            </p>
            <p className="text-sm text-[#E9E6DF] leading-relaxed">{briefing.cfoExecutiveMemo}</p>
          </div>
        </section>
      )}

      {/* 5-Column Executive KPI Strip */}
      {kpi && (
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
          <div className="bg-white dark:bg-[#111216] border border-[#E6E2D8] dark:border-white/10 rounded-[12px] p-5">
            <p className="text-xs font-medium text-[#686871] dark:text-[#A3A09A]">
              Total Liquidity (USD Eq.)
            </p>
            <p className="mt-2 text-2xl font-semibold font-mono tabular-nums text-[#0E0E11] dark:text-[#F5F3EE]">
              {formatUsd(kpi.totalLiquidityUsd)}
            </p>
            <p className="mt-1 text-xs text-[#686871] dark:text-[#8A8882] font-mono tabular-nums">
              Stripe + verified collections
            </p>
          </div>

          <div className="bg-white dark:bg-[#111216] border border-[#E6E2D8] dark:border-white/10 rounded-[12px] p-5">
            <p className="text-xs font-medium text-[#686871] dark:text-[#A3A09A]">
              Verified Rent Collected
            </p>
            <p className="mt-2 text-2xl font-semibold font-mono tabular-nums text-[#0F7652] dark:text-emerald-400">
              {formatUsd(kpi.verifiedRentCollectedUsd)}
            </p>
            <p className="mt-1 text-xs text-[#686871] dark:text-[#8A8882] font-mono tabular-nums">
              {kpi.collectionRatePct}% collection efficiency
            </p>
          </div>

          <div className="bg-white dark:bg-[#111216] border border-[#E6E2D8] dark:border-white/10 rounded-[12px] p-5">
            <p className="text-xs font-medium text-[#686871] dark:text-[#A3A09A]">
              Pending Receivables
            </p>
            <p
              className={`mt-2 text-2xl font-semibold font-mono tabular-nums ${
                kpi.receivablesPendingUsd > 0
                  ? 'text-[#B45309] dark:text-amber-400'
                  : 'text-[#0E0E11] dark:text-[#F5F3EE]'
              }`}
            >
              {formatUsd(kpi.receivablesPendingUsd)}
            </p>
            <p className="mt-1 text-xs text-[#686871] dark:text-[#8A8882] font-mono tabular-nums">
              Owner returns {formatUsd(kpi.ownerReturnsProcessedUsd)}
            </p>
          </div>

          <div className="bg-white dark:bg-[#111216] border border-[#E6E2D8] dark:border-white/10 rounded-[12px] p-5">
            <p className="text-xs font-medium text-[#686871] dark:text-[#A3A09A]">
              Deposit Escrow Custody
            </p>
            <p className="mt-2 text-2xl font-semibold font-mono tabular-nums text-[#0E0E11] dark:text-[#F5F3EE]">
              {formatUsd(kpi.depositsCustodyUsd)}
            </p>
            <p className="mt-1 text-xs text-[#686871] dark:text-[#8A8882] font-mono tabular-nums">
              {kpi.escrowCoveragePct}% ring-fenced coverage
            </p>
          </div>

          <div className="bg-white dark:bg-[#111216] border border-[#E6E2D8] dark:border-white/10 rounded-[12px] p-5">
            <p className="text-xs font-medium text-[#686871] dark:text-[#A3A09A]">
              Projected Annual NOI
            </p>
            <p className="mt-2 text-2xl font-semibold font-mono tabular-nums text-[#9A742E] dark:text-[#D6B26E]">
              {formatUsd(kpi.projectedAnnualNoiUsd)}
            </p>
            <p className="mt-1 text-xs text-[#686871] dark:text-[#8A8882] font-mono tabular-nums">
              SIU saved {formatUsd(kpi.fraudPreventedUsd)}
            </p>
          </div>
        </section>
      )}

      {/* 5 Parallel CFO Sub-Agents Orchestration Grid */}
      {briefing && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-[#0E0E11] dark:text-[#F5F3EE]">
                5 Specialized CFO Sub-Agents
              </h2>
              <p className="text-xs text-[#686871] dark:text-[#A3A09A]">
                Executed concurrently over live Stripe telemetry and ProofSnap ledgers with real
                wall-clock timings.
              </p>
            </div>
            <span className="text-xs font-mono tabular-nums text-[#686871] dark:text-[#A3A09A]">
              Parallel orchestration: {briefing.orchestrationDurationMs} ms
            </span>
          </div>

          <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-4">
            {briefing.subAgents.map((agent) => {
              const dotClass =
                agent.status === 'nominal'
                  ? 'bg-emerald-500'
                  : agent.status === 'attention'
                    ? 'bg-amber-500'
                    : 'bg-red-500';
              const statusText =
                agent.status === 'nominal'
                  ? 'Nominal'
                  : agent.status === 'attention'
                    ? 'Attention'
                    : 'Action Required';

              return (
                <article
                  key={agent.id}
                  className="bg-white dark:bg-[#111216] border border-[#E6E2D8] dark:border-white/10 rounded-[12px] p-5 flex flex-col justify-between gap-4"
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-[11px] font-mono text-[#9A742E] dark:text-[#D6B26E]">
                          {agent.roleTitle}
                        </p>
                        <h3 className="mt-0.5 text-sm font-semibold text-[#0E0E11] dark:text-[#F5F3EE]">
                          {agent.name}
                        </h3>
                      </div>
                      <div className="text-right shrink-0">
                        <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#43434A] dark:text-[#D1CFC8]">
                          <span className={`w-2 h-2 rounded-full ${dotClass}`} />
                          {statusText}
                        </span>
                        <p className="mt-0.5 text-[11px] font-mono tabular-nums text-[#686871] dark:text-[#8A8882]">
                          {agent.durationMs} ms
                        </p>
                      </div>
                    </div>

                    <div className="py-2.5 px-3 bg-[#F6F4EF] dark:bg-white/[0.04] border border-[#E6E2D8] dark:border-white/10 rounded-[8px]">
                      <p className="text-sm font-semibold font-mono tabular-nums text-[#0E0E11] dark:text-[#F5F3EE]">
                        {agent.headlineMetric}
                      </p>
                    </div>

                    <p className="text-xs text-[#43434A] dark:text-[#C4C1BA] leading-relaxed">
                      {agent.summary}
                    </p>

                    <ul className="space-y-1.5 text-xs text-[#43434A] dark:text-[#A3A09A]">
                      {agent.findings.map((finding, idx) => (
                        <li key={idx} className="flex items-start gap-2">
                          <span className="mt-1.5 w-1 h-1 rounded-full bg-[#9A742E] dark:bg-[#D6B26E] shrink-0" />
                          <span>{finding}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  {agent.recommendedActions.length > 0 && (
                    <div className="pt-3 border-t border-[#EFECE6] dark:border-white/10">
                      <p className="text-[11px] font-mono uppercase tracking-wider text-[#686871] dark:text-[#8A8882]">
                        Next CFO Action
                      </p>
                      <p className="mt-1 text-xs font-medium text-[#0E0E11] dark:text-[#F5F3EE]">
                        {agent.recommendedActions[0]}
                      </p>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        </section>
      )}

      {/* 30/60/90-Day Cashflow Forecast + Multi-Currency FX Exposure */}
      {briefing && (
        <section className="grid lg:grid-cols-12 gap-6">
          {/* Rolling Cashflow Forecast */}
          <div className="lg:col-span-7 bg-white dark:bg-[#111216] border border-[#E6E2D8] dark:border-white/10 rounded-[12px] p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-[#0E0E11] dark:text-[#F5F3EE] flex items-center gap-2">
                  <TrendingUp className="w-4 h-4 text-[#9A742E] dark:text-[#D6B26E]" />
                  <span>30 / 60 / 90-Day Rolling Cashflow Forecast (USD Eq.)</span>
                </h2>
                <p className="mt-0.5 text-xs text-[#686871] dark:text-[#A3A09A]">
                  Weighted by historical collection efficiency and upcoming deposit settlement risk.
                </p>
              </div>
            </div>

            <div className="grid sm:grid-cols-3 gap-3">
              {briefing.cashflowForecast.map((bucket) => (
                <div
                  key={bucket.horizon}
                  className="p-4 bg-[#FAF8F4] dark:bg-white/[0.03] border border-[#E6E2D8] dark:border-white/10 rounded-[10px] space-y-2.5"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-[#0E0E11] dark:text-[#F5F3EE]">
                      {bucket.horizon}
                    </span>
                    <span className="text-[11px] font-mono tabular-nums text-[#686871] dark:text-[#A3A09A]">
                      {bucket.collectionConfidencePct}% conf.
                    </span>
                  </div>
                  <p className="text-xl font-semibold font-mono tabular-nums text-[#0F7652] dark:text-emerald-400">
                    {formatUsd(bucket.projectedNetCashflowUsd)}
                  </p>
                  <div className="pt-2 border-t border-[#E6E2D8] dark:border-white/10 space-y-1 text-[11px] font-mono tabular-nums">
                    <div className="flex justify-between text-[#43434A] dark:text-[#C4C1BA]">
                      <span>Inflows</span>
                      <span>+{formatUsd(bucket.projectedRentInflowUsd)}</span>
                    </div>
                    <div className="flex justify-between text-[#686871] dark:text-[#8A8882]">
                      <span>Refund Outflows</span>
                      <span>-{formatUsd(bucket.projectedRefundsOutflowUsd)}</span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Multi-Currency FX Exposure */}
          <div className="lg:col-span-5 bg-white dark:bg-[#111216] border border-[#E6E2D8] dark:border-white/10 rounded-[12px] p-5 space-y-4">
            <div>
              <h2 className="text-sm font-semibold text-[#0E0E11] dark:text-[#F5F3EE] flex items-center gap-2">
                <Globe2 className="w-4 h-4 text-[#9A742E] dark:text-[#D6B26E]" />
                <span>Cross-Border Currency Exposure</span>
              </h2>
              <p className="mt-0.5 text-xs text-[#686871] dark:text-[#A3A09A]">
                Consolidated multi-currency rents and escrow balances normalized to USD.
              </p>
            </div>

            {briefing.currencyExposure.length === 0 ? (
              <p className="text-xs text-[#686871] dark:text-[#A3A09A]">
                No currency balances recorded yet.
              </p>
            ) : (
              <div className="divide-y divide-[#EFECE6] dark:divide-white/10">
                {briefing.currencyExposure.map((row) => (
                  <div
                    key={row.currency}
                    className="py-2.5 flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-mono font-semibold text-[#0E0E11] dark:text-[#F5F3EE]">
                        {row.currency}
                      </p>
                      <p className="text-[11px] font-mono tabular-nums text-[#686871] dark:text-[#A3A09A]">
                        Collected {formatCurrencySafe(row.rentCollected, row.currency)} · Pending{' '}
                        {formatCurrencySafe(row.rentPending, row.currency)}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="font-mono font-semibold tabular-nums text-[#0E0E11] dark:text-[#F5F3EE]">
                        {formatUsd(row.usdEquivalentTotal)}
                      </p>
                      <p className="text-[11px] font-mono tabular-nums text-[#686871] dark:text-[#8A8882]">
                        Escrow {formatCurrencySafe(row.depositsHeld, row.currency)}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      )}

      {/* 7 Stripe Product Plug-In Strategist Matrix (PM + End-User + CFO ROI) */}
      {briefing && (
        <section className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-[#0E0E11] dark:text-[#F5F3EE] flex items-center gap-2">
                <Layers className="w-4 h-4 text-[#9A742E] dark:text-[#D6B26E]" />
                <span>Stripe Ecosystem Plug-In Matrix (PM + User + CFO Analysis)</span>
              </h2>
              <p className="mt-0.5 text-xs text-[#686871] dark:text-[#A3A09A]">
                Prioritized Stripe products evaluated for global cross-border property portfolios and
                escrow compliance.
              </p>
            </div>

            <div className="flex items-center gap-1 p-1 bg-[#EAE6DC] dark:bg-white/[0.06] rounded-[9px] self-start">
              {(['ALL', 'P0', 'P1', 'P2'] as const).map((tier) => (
                <button
                  key={tier}
                  type="button"
                  onClick={() => setPriorityFilter(tier)}
                  className={`px-3 py-1.5 text-xs font-mono font-medium rounded-[7px] transition-colors cursor-pointer ${
                    priorityFilter === tier
                      ? 'bg-[#0E0E11] text-[#F5F3EE] dark:bg-[#D6B26E] dark:text-[#070708]'
                      : 'text-[#43434A] dark:text-[#A3A09A] hover:text-[#0E0E11] dark:hover:text-[#F5F3EE]'
                  }`}
                >
                  {tier === 'ALL' ? `All (${briefing.stripeProductMatrix.length})` : tier}
                </button>
              ))}
            </div>
          </div>

          <div className="grid md:grid-cols-2 gap-4">
            {filteredPlugins.map((plugin) => (
              <article
                key={plugin.id}
                className="bg-white dark:bg-[#111216] border border-[#E6E2D8] dark:border-white/10 rounded-[12px] p-5 space-y-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-[11px] font-mono text-[#9A742E] dark:text-[#D6B26E]">
                      {plugin.priority} · {plugin.category}
                    </p>
                    <h3 className="mt-0.5 text-sm font-semibold text-[#0E0E11] dark:text-[#F5F3EE]">
                      {plugin.name}
                    </h3>
                  </div>
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-mono text-[#43434A] dark:text-[#C4C1BA] shrink-0">
                    <span
                      className={`w-2 h-2 rounded-full ${
                        plugin.readiness === 'live_connected'
                          ? 'bg-emerald-500'
                          : plugin.readiness === 'ready_to_activate'
                            ? 'bg-amber-500'
                            : 'bg-zinc-400'
                      }`}
                    />
                    {plugin.readiness === 'live_connected'
                      ? 'Live'
                      : plugin.readiness === 'ready_to_activate'
                        ? 'Ready'
                        : 'Roadmap'}
                  </span>
                </div>

                <div className="space-y-2 text-xs leading-relaxed">
                  <p className="text-[#43434A] dark:text-[#D1CFC8]">
                    <span className="font-semibold text-[#0E0E11] dark:text-[#F5F3EE]">
                      Product Manager:{' '}
                    </span>
                    {plugin.pmRationale}
                  </p>
                  <p className="text-[#43434A] dark:text-[#C4C1BA]">
                    <span className="font-semibold text-[#0E0E11] dark:text-[#F5F3EE]">
                      End-User Benefit:{' '}
                    </span>
                    {plugin.userBenefit}
                  </p>
                </div>

                <div className="pt-3 border-t border-[#EFECE6] dark:border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[11px]">
                  <span className="font-semibold text-[#0F7652] dark:text-emerald-400">
                    CFO Impact: {plugin.cfoImpactEstimate}
                  </span>
                  <span className="font-mono text-[#686871] dark:text-[#8A8882] truncate">
                    {plugin.apiSurface}
                  </span>
                </div>
              </article>
            ))}
          </div>
        </section>
      )}

      {/* Unified Live Stripe + ProofSnap Reconciliation Ledger */}
      {briefing && (
        <section className="bg-white dark:bg-[#111216] border border-[#E6E2D8] dark:border-white/10 rounded-[12px] overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E6E2D8] dark:border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-[#0E0E11] dark:text-[#F5F3EE] flex items-center gap-2">
                <Activity className="w-4 h-4 text-[#9A742E] dark:text-[#D6B26E]" />
                <span>Unified Stripe &amp; ProofSnap Reconciliation Ledger</span>
              </h2>
              <p className="mt-0.5 text-xs text-[#686871] dark:text-[#A3A09A]">
                Side-by-side settlement visibility across live Stripe charges and ProofSnap rent
                records.
              </p>
            </div>
            <div className="flex items-center gap-1 p-1 bg-[#EAE6DC] dark:bg-white/[0.06] rounded-[8px] self-start">
              {(['all', 'Stripe Live', 'ProofSnap Ledger'] as const).map((src) => (
                <button
                  key={src}
                  type="button"
                  onClick={() => setLedgerFilter(src)}
                  className={`px-2.5 py-1 text-[11px] font-medium rounded-[6px] transition-colors cursor-pointer ${
                    ledgerFilter === src
                      ? 'bg-[#0E0E11] text-[#F5F3EE] dark:bg-[#D6B26E] dark:text-[#070708]'
                      : 'text-[#43434A] dark:text-[#A3A09A]'
                  }`}
                >
                  {src === 'all' ? 'All Sources' : src}
                </button>
              ))}
            </div>
          </div>

          {filteredLedger.length === 0 ? (
            <p className="p-5 text-xs text-[#686871] dark:text-[#A3A09A]">
              No ledger entries match the current filter.
            </p>
          ) : (
            <>
              {/* Mobile-first Cards (< md) */}
              <div className="md:hidden divide-y divide-[#EFECE6] dark:divide-white/10">
                {filteredLedger.map((row) => (
                  <div key={row.id} className="p-4 space-y-2 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-[11px] font-mono text-[#9A742E] dark:text-[#D6B26E]">
                          {row.source} · {row.rail}
                        </p>
                        <p className="font-semibold text-[#0E0E11] dark:text-[#F5F3EE] truncate">
                          {row.propertyLabel}
                        </p>
                        <p className="text-[#686871] dark:text-[#A3A09A]">{row.periodOrDesc}</p>
                      </div>
                      <div className="text-right shrink-0">
                        <p className="font-mono font-semibold tabular-nums text-[#0E0E11] dark:text-[#F5F3EE]">
                          {formatCurrencySafe(row.amount, row.currency)}
                        </p>
                        <p className="text-[11px] font-mono tabular-nums text-[#686871] dark:text-[#8A8882]">
                          ~{formatUsd(row.usdEquivalent)}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center justify-between text-[11px] font-mono text-[#686871] dark:text-[#8A8882]">
                      <span className="truncate max-w-[60%]">Ref: {row.reference}</span>
                      <span
                        className={
                          row.status === 'reconciled'
                            ? 'text-[#0F7652] dark:text-emerald-400'
                            : row.status === 'pending_verify'
                              ? 'text-[#B45309] dark:text-amber-400'
                              : 'text-red-600 dark:text-red-400'
                        }
                      >
                        {row.status.replace('_', ' ').toUpperCase()}
                      </span>
                    </div>
                  </div>
                ))}
              </div>

              {/* Desktop Table (>= md) */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[#E6E2D8] dark:border-white/10 text-[11px] font-mono uppercase text-[#686871] dark:text-[#8A8882]">
                      <th className="py-3 px-5 font-medium">Source</th>
                      <th className="py-3 px-4 font-medium">Property / Counterparty</th>
                      <th className="py-3 px-4 font-medium">Period / Description</th>
                      <th className="py-3 px-4 font-medium">Rail</th>
                      <th className="py-3 px-4 font-medium text-right">Amount</th>
                      <th className="py-3 px-4 font-medium text-right">USD Eq.</th>
                      <th className="py-3 px-4 font-medium">Status</th>
                      <th className="py-3 px-5 font-medium">Reference</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EFECE6] dark:divide-white/10">
                    {filteredLedger.map((row) => (
                      <tr
                        key={row.id}
                        className="hover:bg-[#FAF8F4] dark:hover:bg-white/[0.02] transition-colors"
                      >
                        <td className="py-3 px-5 font-mono text-[11px] text-[#9A742E] dark:text-[#D6B26E] whitespace-nowrap">
                          {row.source}
                        </td>
                        <td className="py-3 px-4 font-medium text-[#0E0E11] dark:text-[#F5F3EE]">
                          {row.propertyLabel}
                        </td>
                        <td className="py-3 px-4 text-[#43434A] dark:text-[#C4C1BA]">
                          {row.periodOrDesc}
                        </td>
                        <td className="py-3 px-4 font-mono text-[11px] text-[#686871] dark:text-[#A3A09A] whitespace-nowrap">
                          {row.rail}
                        </td>
                        <td className="py-3 px-4 font-mono tabular-nums font-medium text-right text-[#0E0E11] dark:text-[#F5F3EE] whitespace-nowrap">
                          {formatCurrencySafe(row.amount, row.currency)}
                        </td>
                        <td className="py-3 px-4 font-mono tabular-nums text-right text-[#686871] dark:text-[#A3A09A] whitespace-nowrap">
                          {formatUsd(row.usdEquivalent)}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <span className="inline-flex items-center gap-1.5 font-mono text-[11px]">
                            <span
                              className={`w-2 h-2 rounded-full ${
                                row.status === 'reconciled'
                                  ? 'bg-emerald-500'
                                  : row.status === 'pending_verify'
                                    ? 'bg-amber-500'
                                    : 'bg-red-500'
                              }`}
                            />
                            <span className="text-[#43434A] dark:text-[#D1CFC8]">
                              {row.status.replace('_', ' ')}
                            </span>
                          </span>
                        </td>
                        <td className="py-3 px-5 font-mono text-[11px] text-[#686871] dark:text-[#8A8882] max-w-[180px] truncate">
                          {row.reference}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </section>
      )}

      {/* Interactive Ask the Agentic CFO Console */}
      <section className="bg-white dark:bg-[#111216] border border-[#E6E2D8] dark:border-white/10 rounded-[12px] p-5 sm:p-6 space-y-4">
        <div>
          <h2 className="text-sm font-semibold text-[#0E0E11] dark:text-[#F5F3EE] flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[#9A742E] dark:text-[#D6B26E]" />
            <span>Ask the Agentic CFO</span>
          </h2>
          <p className="mt-0.5 text-xs text-[#686871] dark:text-[#A3A09A]">
            Grounded strictly on your live Stripe telemetry, multi-currency rent &amp; deposit
            ledgers, and 5 CFO sub-agent outputs.
          </p>
        </div>

        {/* Starter Prompts */}
        <div className="grid sm:grid-cols-2 gap-2">
          {STARTER_PROMPTS.map((prompt) => (
            <button
              key={prompt}
              type="button"
              disabled={asking}
              onClick={() => void handleAsk(prompt)}
              className="text-left px-3.5 py-2.5 text-xs text-[#43434A] dark:text-[#D1CFC8] bg-[#FAF8F4] dark:bg-white/[0.03] hover:bg-[#F0EDE5] dark:hover:bg-white/[0.07] border border-[#E6E2D8] dark:border-white/10 rounded-[9px] transition-colors cursor-pointer disabled:opacity-60"
            >
              {prompt}
            </button>
          ))}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleAsk();
          }}
          className="flex flex-col sm:flex-row gap-2.5"
        >
          <input
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Ask about Stripe Connect payouts, 90-day NOI, FX exposure, or deposit escrow..."
            className="flex-1 min-h-[44px] px-3.5 py-2 text-xs text-[#0E0E11] dark:text-[#F5F3EE] bg-[#FAF8F4] dark:bg-[#0A0A0D] border border-[#DCD7CC] dark:border-white/15 rounded-[9px] focus:outline-none focus:border-[#9A742E] dark:focus:border-[#D6B26E]"
          />
          <button
            type="submit"
            disabled={asking || !question.trim()}
            className="min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-[#F5F3EE] dark:text-[#070708] bg-[#0E0E11] dark:bg-[#D6B26E] hover:bg-[#222229] dark:hover:bg-[#E2C383] disabled:opacity-50 rounded-[9px] transition-colors cursor-pointer shrink-0"
          >
            <Send className="w-3.5 h-3.5" />
            <span>{asking ? 'Synthesizing…' : 'Ask CFO'}</span>
          </button>
        </form>

        {qaHistory.length > 0 && (
          <div className="space-y-3 pt-2">
            {qaHistory.map((item) => (
              <div
                key={item.id}
                className="p-4 bg-[#FAF8F4] dark:bg-white/[0.03] border border-[#E6E2D8] dark:border-white/10 rounded-[10px] space-y-2"
              >
                <p className="text-xs font-semibold text-[#0E0E11] dark:text-[#F5F3EE]">
                  Q: {item.question}
                </p>
                <p className="text-xs text-[#43434A] dark:text-[#D1CFC8] leading-relaxed whitespace-pre-line">
                  {item.response.answer}
                </p>
                <div className="pt-2 border-t border-[#E6E2D8] dark:border-white/10 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-[#686871] dark:text-[#8A8882]">
                  <span className="inline-flex items-center gap-1.5">
                    <CheckCircle2 className="w-3 h-3 text-[#0F7652] dark:text-emerald-400" />
                    <span>Cited: {item.response.citedAgents.join(' · ')}</span>
                  </span>
                  <span>
                    {item.response.modelUsed} · {item.response.latencyMs} ms
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
