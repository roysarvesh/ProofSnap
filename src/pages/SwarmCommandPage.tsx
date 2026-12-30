import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight,
  CalendarClock,
  CheckCircle2,
  Cpu,
  MessageSquare,
  Pause,
  Play,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  Sliders,
  Star,
  Zap,
} from 'lucide-react';
import type {
  ChiefUpgradeProposal,
  ProductScenarioId,
  SwarmDispatchResult,
  SwarmOverviewResponse,
  SwarmWingId,
  UserProfile,
} from '../types/domain';
import {
  applyChiefUpgradeApi,
  dispatchSwarmApi,
  fetchSwarmOverview,
  runChiefEvolutionApi,
  runChiefRoundtableTurnApi,
  submitScenarioRatingApi,
  triggerChiefCampaignTickApi,
  updateChiefCampaignApi,
} from '../services/apiClient';
import { formatTimestamp } from '../utils/format';

interface SwarmCommandPageProps {
  profile: UserProfile;
  isDemoSession: boolean;
  onNavigateSection?: (section: 'inspections' | 'deposits' | 'claims' | 'rent' | 'annexure' | 'timeline') => void;
  onUpgradeApplied?: () => Promise<void> | void;
}

const WING_FILTERS: Array<{ id: 'all' | SwarmWingId; label: string }> = [
  { id: 'all', label: 'All 12 Agents' },
  { id: 'forensics_vision', label: 'Forensics & Vision' },
  { id: 'legal_mediation', label: 'Legal & Mediation' },
  { id: 'financial_insurance', label: 'Financial & Insurance' },
  { id: 'chief_evolution', label: 'Chief Evolution' },
];

const SCENARIO_NAV_MAP: Partial<
  Record<ProductScenarioId, 'inspections' | 'deposits' | 'claims' | 'rent' | 'annexure' | 'timeline'>
> = {
  inspections: 'inspections',
  deposits: 'deposits',
  insurance_fnol: 'claims',
  rent_payouts: 'rent',
  annexure_portal: 'annexure',
  evidence_timeline: 'timeline',
};

export const SwarmCommandPage: React.FC<SwarmCommandPageProps> = ({
  profile,
  isDemoSession,
  onNavigateSection,
  onUpgradeApplied,
}) => {
  const [overview, setOverview] = useState<SwarmOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Interactive rating form state
  const [selectedScenario, setSelectedScenario] = useState<ProductScenarioId>('deposits');
  const [ratingStars, setRatingStars] = useState<1 | 2 | 3 | 4 | 5>(3);
  const [frictionNote, setFrictionNote] = useState('');
  const [submittingRating, setSubmittingRating] = useState(false);

  // Active execution states
  const [evolving, setEvolving] = useState(false);
  const [dispatching, setDispatching] = useState(false);
  const [applyingId, setApplyingId] = useState<string | null>(null);
  const [updatingCampaign, setUpdatingCampaign] = useState(false);
  const [tickingCampaign, setTickingCampaign] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [activeProposal, setActiveProposal] = useState<ChiefUpgradeProposal | null>(null);
  const [activeDispatch, setActiveDispatch] = useState<SwarmDispatchResult | null>(null);

  // Live Chief × Product Manager × User Upgrade Roundtable state
  const [roundtableInput, setRoundtableInput] = useState('');
  const [roundtableScenario, setRoundtableScenario] = useState<'auto' | ProductScenarioId>('auto');
  const [runningRoundtable, setRunningRoundtable] = useState(false);
  const [continuousRoundtable, setContinuousRoundtable] = useState(false);
  const runningRoundtableRef = useRef(false);

  // Directory filters
  const [wingFilter, setWingFilter] = useState<'all' | SwarmWingId>('all');
  const [agentSearch, setAgentSearch] = useState('');

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchSwarmOverview();
      setOverview(data);
      if (data.upgradeHistory.length > 0) {
        setActiveProposal((prev) => prev ?? data.upgradeHistory[0]);
      }
      if (data.recentDispatches.length > 0) {
        setActiveDispatch((prev) => prev ?? data.recentDispatches[0]);
      }
      const lowest = [...data.scenarioRatings].sort((a, b) => a.averageRating - b.averageRating)[0];
      if (lowest) {
        setSelectedScenario((prev) => prev || lowest.scenario);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load Agent Swarm overview.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview, profile.uid]);

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  const handleSubmitRating = async (e: React.FormEvent) => {
    e.preventDefault();
    if (frictionNote.trim().length < 3 || submittingRating) return;
    setSubmittingRating(true);
    setError(null);
    setNotice(null);
    try {
      const res = await submitScenarioRatingApi({
        scenario: selectedScenario,
        rating: ratingStars,
        frictionNote: frictionNote.trim(),
      });
      setOverview(res.overview);
      setFrictionNote('');
      setNotice(
        `Recorded ${ratingStars}/5 rating for ${
          res.overview.scenarioRatings.find((s) => s.scenario === selectedScenario)?.label ||
          selectedScenario
        }. Chief's priority queue updated live.`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit rating.');
    } finally {
      setSubmittingRating(false);
    }
  };

  const handleRunChiefCycle = async (targetScenario?: ProductScenarioId) => {
    if (evolving) return;
    setEvolving(true);
    setError(null);
    setNotice(null);
    try {
      const res = await runChiefEvolutionApi(targetScenario ? { targetScenario } : undefined);
      setOverview(res.overview);
      setActiveProposal(res.proposal);
      setNotice(
        `Chief generated ${res.proposal.versionTag} for ${res.proposal.targetScenarioLabel} using all 12 specialist agents.`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Chief evolution cycle failed.');
    } finally {
      setEvolving(false);
    }
  };

  const handleDispatchFullSwarm = async (scenario: ProductScenarioId) => {
    if (dispatching) return;
    setDispatching(true);
    setError(null);
    setNotice(null);
    try {
      const res = await dispatchSwarmApi({ scenario, fullSwarm: true });
      setOverview(res.overview);
      setActiveDispatch(res.dispatch);
      setNotice(
        `Dispatched all ${res.dispatch.deliverables.length} agents on ${res.dispatch.scenarioLabel} in ${res.dispatch.durationMs} ms.`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Swarm dispatch failed.');
    } finally {
      setDispatching(false);
    }
  };

  const handleApplyUpgrade = async (upgradeId: string) => {
    if (applyingId) return;
    setApplyingId(upgradeId);
    setError(null);
    setNotice(null);
    try {
      const res = await applyChiefUpgradeApi(upgradeId);
      setOverview(res.overview);
      setActiveProposal(res.applied);
      setNotice(
        `Activated ${res.applied.versionTag} live across ProofSnap runtime guardrails (Audit Hash ${res.applied.auditHash?.slice(0, 12)}…).`,
      );
      await onUpgradeApplied?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to apply Chief upgrade.');
    } finally {
      setApplyingId(null);
    }
  };

  const handleUpdateCampaign = async (patch: {
    enabled?: boolean;
    endAt?: string;
    cadenceMinutes?: number;
    autoApplyUpgrades?: boolean;
  }) => {
    if (updatingCampaign) return;
    setUpdatingCampaign(true);
    setError(null);
    setNotice(null);
    try {
      const res = await updateChiefCampaignApi(patch);
      setOverview(res.overview);
      setNotice(
        `Chief campaign updated: ${res.campaign.status.toUpperCase()} through ${new Date(
          res.campaign.endAt,
        ).toLocaleDateString()} (every ${res.campaign.cadenceMinutes}m).`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update Chief campaign.');
    } finally {
      setUpdatingCampaign(false);
    }
  };

  const handleTriggerCampaignTick = async () => {
    if (tickingCampaign) return;
    setTickingCampaign(true);
    setError(null);
    setNotice(null);
    try {
      const res = await triggerChiefCampaignTickApi();
      setOverview(res.overview);
      if (res.proposal) {
        setActiveProposal(res.proposal);
      }
      setNotice(res.reason);
      if (res.ran) {
        await onUpgradeApplied?.();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to run Chief campaign cycle.');
    } finally {
      setTickingCampaign(false);
    }
  };

  const handleRunRoundtableTurn = useCallback(
    async (opts?: { userPrompt?: string; targetScenario?: ProductScenarioId }) => {
      if (runningRoundtableRef.current) return;
      runningRoundtableRef.current = true;
      setRunningRoundtable(true);
      setError(null);
      try {
        const res = await runChiefRoundtableTurnApi({
          userPrompt: opts?.userPrompt?.trim() || undefined,
          targetScenario: opts?.targetScenario,
          autoApply: true,
        });
        setOverview(res.overview);
        if (res.overview.upgradeHistory.length > 0) {
          setActiveProposal(res.overview.upgradeHistory[0]);
        }
        setNotice(
          `Round #${res.turn.roundNumber} completed on ${res.turn.scenarioLabel}: Chief shipped ${res.turn.chiefDirector.shippedVersion} live after talking with ${res.turn.userVoice.speaker} and ${res.turn.productManager.speaker}.`,
        );
        if (res.turn.chiefDirector.appliedLive) {
          await onUpgradeApplied?.();
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to run Chief × PM × User roundtable.');
        setContinuousRoundtable(false);
      } finally {
        runningRoundtableRef.current = false;
        setRunningRoundtable(false);
      }
    },
    [onUpgradeApplied],
  );

  const handleSubmitRoundtablePrompt = async (e: React.FormEvent) => {
    e.preventDefault();
    const prompt = roundtableInput.trim();
    if (!prompt || runningRoundtable) return;
    setRoundtableInput('');
    await handleRunRoundtableTurn({
      userPrompt: prompt,
      targetScenario: roundtableScenario === 'auto' ? undefined : roundtableScenario,
    });
  };

  useEffect(() => {
    if (!continuousRoundtable) return;
    const intervalId = window.setInterval(() => {
      if (!runningRoundtableRef.current) {
        void handleRunRoundtableTurn({
          targetScenario: roundtableScenario === 'auto' ? undefined : roundtableScenario,
        });
      }
    }, 12_000);
    return () => window.clearInterval(intervalId);
  }, [continuousRoundtable, roundtableScenario, handleRunRoundtableTurn]);

  const filteredAgents = useMemo(() => {
    if (!overview) return [];
    const q = agentSearch.trim().toLowerCase();
    return overview.agents.filter((a) => {
      if (wingFilter !== 'all' && a.wing !== wingFilter) return false;
      if (!q) return true;
      return (
        a.name.toLowerCase().includes(q) ||
        a.mission.toLowerCase().includes(q) ||
        a.lastVerdict.toLowerCase().includes(q)
      );
    });
  }, [overview, wingFilter, agentSearch]);

  const lowestRatedScenario = useMemo(() => {
    if (!overview || overview.scenarioRatings.length === 0) return null;
    return [...overview.scenarioRatings].sort((a, b) => a.averageRating - b.averageRating)[0];
  }, [overview]);

  if (loading && !overview) {
    return (
      <div className="space-y-6">
        <div className="h-24 bg-white dark:bg-[#111216] border border-[#E6E2D8] dark:border-white/10 rounded-[12px] animate-pulse" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div
              key={i}
              className="h-28 bg-white dark:bg-[#111216] border border-[#E6E2D8] dark:border-white/10 rounded-[12px] animate-pulse"
            />
          ))}
        </div>
        <div className="h-80 bg-white dark:bg-[#111216] border border-[#E6E2D8] dark:border-white/10 rounded-[12px] animate-pulse" />
      </div>
    );
  }

  if (!overview) {
    return (
      <div className="bg-white dark:bg-[#111216] border border-[#E6E2D8] dark:border-white/10 rounded-[12px] p-8 text-center space-y-3">
        <p className="text-sm font-medium text-[#0E0E11] dark:text-[#F5F3EE]">
          Unable to load the ProofSnap Agent Swarm.
        </p>
        {error && <p className="text-xs text-[#B42318] dark:text-[#F87171]">{error}</p>}
        <button
          type="button"
          onClick={() => void loadOverview()}
          className="px-4 py-2 text-xs font-medium bg-[#0E0E11] dark:bg-[#D6B26E] text-[#F5F3EE] dark:text-[#070708] rounded-[9px] cursor-pointer"
        >
          Retry Loading Swarm
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-7">
      {/* Header & Primary Orchestration Controls */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-mono text-[#9A742E] dark:text-[#D6B26E] font-medium">
            ProofSnap v{overview.releaseVersion} · Autonomous 12-Agent Swarm &amp; Chief Loop
          </p>
          <h1 className="mt-1 text-3xl font-medium text-[#0E0E11] dark:text-[#F5F3EE] tracking-tight font-editorial">
            Agent Swarm &amp; Rating-Driven Evolution
          </h1>
          <p className="mt-1.5 text-sm text-[#43434A] dark:text-[#A3A09A] max-w-3xl">
            Every ProofSnap workflow is staffed by dedicated specialist agents. Submit live 1–5★
            scenario ratings below (or via Snap Support) and dispatch the Chief Director to ship
            verified runtime guardrail upgrades across the platform.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={evolving}
            onClick={() => void handleRunChiefCycle()}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-[#F5F3EE] dark:text-[#070708] bg-[#0E0E11] dark:bg-[#D6B26E] hover:bg-[#222229] dark:hover:bg-[#E4C687] disabled:opacity-60 rounded-[9px] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Zap className="w-3.5 h-3.5 text-[#D6B26E] dark:text-[#070708]" />
            <span>
              {evolving
                ? 'Chief Running 12-Agent Cycle…'
                : 'Run Chief Upgrade Cycle'}
            </span>
          </button>
          <button
            type="button"
            disabled={dispatching}
            onClick={() => void handleDispatchFullSwarm(selectedScenario)}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-[#0E0E11] dark:text-[#F5F3EE] bg-white dark:bg-[#14141A] border border-[#DCD7CC] dark:border-white/15 hover:bg-[#F0EDE5] dark:hover:bg-[#1E1E26] disabled:opacity-60 rounded-[9px] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Play className="w-3.5 h-3.5 text-[#9A742E] dark:text-[#D6B26E]" />
            <span>{dispatching ? 'Dispatching 12 Agents…' : 'Dispatch 12-Agent Sweep'}</span>
          </button>
          <button
            type="button"
            onClick={() => void loadOverview()}
            aria-label="Refresh swarm state"
            className="p-2 text-[#43434A] dark:text-[#B8B5AD] bg-white dark:bg-[#14141A] border border-[#DCD7CC] dark:border-white/15 hover:text-[#0E0E11] dark:hover:text-[#F5F3EE] rounded-[9px] cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Feedback Banners */}
      {notice && (
        <div className="p-4 rounded-[11px] bg-[#ECFDF5] dark:bg-[#0D1F18] border border-[#A7F3D0] dark:border-[#45C494]/35 text-xs text-[#065F46] dark:text-[#A7F3D0] flex items-center justify-between gap-3">
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="font-semibold shrink-0 cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {error && (
        <div className="p-4 rounded-[11px] bg-[#FEF2F2] dark:bg-[#221012] border border-[#FECACA] dark:border-[#F87171]/35 text-xs text-[#991B1B] dark:text-[#FCA5A5] flex items-center justify-between gap-3">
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

      {/* 4-Column Live KPI Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-[#111216] border border-[#E6E2D8] dark:border-white/10 rounded-[12px] p-5">
          <p className="text-xs font-medium text-[#686871] dark:text-[#9C9992]">Active Swarm Roster</p>
          <p className="mt-2 text-3xl font-semibold font-mono tabular-nums text-[#0E0E11] dark:text-[#F5F3EE]">
            {overview.stats.totalAgents}
          </p>
          <p className="mt-1 text-xs text-[#686871] dark:text-[#8E8B84]">
            4 wings · {overview.stats.totalSwarmRuns} total swarm run(s)
          </p>
        </div>

        <div className="bg-white dark:bg-[#111216] border border-[#E6E2D8] dark:border-white/10 rounded-[12px] p-5">
          <p className="text-xs font-medium text-[#686871] dark:text-[#9C9992]">Live User Rating Average</p>
          <p className="mt-2 text-3xl font-semibold font-mono tabular-nums text-[#0E0E11] dark:text-[#F5F3EE]">
            {overview.stats.overallAverageRating.toFixed(2)}
            <span className="text-base font-normal text-[#686871] dark:text-[#8E8B84]"> / 5</span>
          </p>
          <p className="mt-1 text-xs text-[#686871] dark:text-[#8E8B84]">
            {overview.stats.totalRatings} ratings across 7 scenarios + Snap
          </p>
        </div>

        <div className="bg-white dark:bg-[#111216] border border-[#E6E2D8] dark:border-white/10 rounded-[12px] p-5">
          <p className="text-xs font-medium text-[#686871] dark:text-[#9C9992]">Active Guardrail Baseline</p>
          <p className="mt-2 text-3xl font-semibold font-mono tabular-nums text-[#9A742E] dark:text-[#D6B26E]">
            {overview.activePolicies.activePolicyVersion}
          </p>
          <p className="mt-1 text-xs text-[#686871] dark:text-[#8E8B84]">
            {overview.stats.appliedUpgradesCount} Chief upgrade(s) live
          </p>
        </div>

        <div className="bg-white dark:bg-[#111216] border border-[#E6E2D8] dark:border-white/10 rounded-[12px] p-5">
          <p className="text-xs font-medium text-[#686871] dark:text-[#9C9992]">Top Evolution Priority</p>
          <p className="mt-2 text-lg font-semibold text-[#0E0E11] dark:text-[#F5F3EE] truncate">
            {lowestRatedScenario ? lowestRatedScenario.label : 'All Scenarios Balanced'}
          </p>
          <p className="mt-1 text-xs font-mono tabular-nums text-[#B42318] dark:text-[#F87171]">
            {lowestRatedScenario
              ? `${lowestRatedScenario.averageRating.toFixed(2)} / 5 (${lowestRatedScenario.priorityBand.toUpperCase()})`
              : 'Nominal'}
          </p>
        </div>
      </section>

      {/* Chief Autonomous Upgrade Campaign Scheduler (Active through Dec 30, 2026) */}
      {(() => {
        const camp = overview.campaign;
        const remainingMs = Math.max(0, Date.parse(camp.endAt) - nowMs);
        const remDays = Math.floor(remainingMs / (1000 * 60 * 60 * 24));
        const remHours = Math.floor((remainingMs / (1000 * 60 * 60)) % 24);
        const remMins = Math.floor((remainingMs / (1000 * 60)) % 60);
        const endDateInput = camp.endAt.slice(0, 10);

        return (
          <section className="bg-[#0C0C0F] text-[#F5F3EE] border border-[#D6B26E]/35 rounded-[14px] p-5 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="space-y-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
                  <CalendarClock className="w-4 h-4 text-[#D6B26E] shrink-0" />
                  <span className="text-[#D6B26E] font-semibold uppercase">
                    Chief Autopilot · {camp.status}
                  </span>
                  <span className="text-white/25">·</span>
                  <span className="text-[#45C494] tabular-nums">
                    {camp.status === 'completed'
                      ? 'Campaign Window Completed'
                      : `${remDays}d ${remHours}h ${remMins}m remaining until ${new Date(
                          camp.endAt,
                        ).toLocaleDateString('en-US', {
                          month: 'short',
                          day: 'numeric',
                          year: 'numeric',
                          timeZone: 'UTC',
                        })}`}
                  </span>
                </div>
                <h2 className="text-lg font-medium font-editorial text-[#F5F3EE]">
                  {camp.campaignName}
                </h2>
                <p className="text-xs text-[#A3A09A] font-mono tabular-nums">
                  Cycles Completed: {camp.cyclesCompleted}
                  {camp.lastAppliedVersion ? ` · Latest: ${camp.lastAppliedVersion}` : ''}
                  {camp.nextScheduledRunAt
                    ? ` · Next Auto-Run: ${formatTimestamp(camp.nextScheduledRunAt, isDemoSession)}`
                    : ''}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={tickingCampaign || camp.status === 'completed'}
                  onClick={() => void handleTriggerCampaignTick()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#070708] bg-[#D6B26E] hover:bg-[#E5C585] disabled:opacity-50 rounded-[9px] whitespace-nowrap cursor-pointer"
                >
                  <Zap className="w-3.5 h-3.5" />
                  <span>{tickingCampaign ? 'Executing Autopilot…' : 'Run Autopilot Cycle Now'}</span>
                </button>
                <button
                  type="button"
                  disabled={updatingCampaign || camp.status === 'completed'}
                  onClick={() => void handleUpdateCampaign({ enabled: !camp.enabled })}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#F5F3EE] bg-[#181820] border border-white/15 hover:bg-[#22222C] disabled:opacity-50 rounded-[9px] whitespace-nowrap cursor-pointer"
                >
                  {camp.enabled ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                  <span>{camp.enabled ? 'Pause Campaign' : 'Resume Campaign'}</span>
                </button>
              </div>
            </div>

            <div className="pt-3 border-t border-white/10 grid sm:grid-cols-3 gap-3 text-xs">
              <label className="flex items-center justify-between gap-2 px-3 py-2 rounded-[9px] bg-[#14141A] border border-white/10">
                <span className="text-[#A3A09A] whitespace-nowrap">Upgrade Until</span>
                <input
                  type="date"
                  value={endDateInput}
                  disabled={updatingCampaign}
                  onChange={(e) => {
                    if (e.target.value) {
                      void handleUpdateCampaign({
                        endAt: `${e.target.value}T23:59:59.000Z`,
                        enabled: true,
                      });
                    }
                  }}
                  className="bg-transparent font-mono text-[#F5F3EE] text-right focus:outline-none"
                />
              </label>

              <label className="flex items-center justify-between gap-2 px-3 py-2 rounded-[9px] bg-[#14141A] border border-white/10">
                <span className="text-[#A3A09A] whitespace-nowrap">Cadence</span>
                <select
                  value={camp.cadenceMinutes}
                  disabled={updatingCampaign}
                  onChange={(e) =>
                    void handleUpdateCampaign({ cadenceMinutes: Number(e.target.value) })
                  }
                  className="bg-[#14141A] font-mono text-[#F5F3EE] focus:outline-none cursor-pointer"
                >
                  <option value={15}>Every 15 min</option>
                  <option value={60}>Every 1 hour</option>
                  <option value={360}>Every 6 hours</option>
                  <option value={1440}>Every 24 hours</option>
                </select>
              </label>

              <button
                type="button"
                disabled={updatingCampaign}
                onClick={() =>
                  void handleUpdateCampaign({ autoApplyUpgrades: !camp.autoApplyUpgrades })
                }
                className="flex items-center justify-between gap-2 px-3 py-2 rounded-[9px] bg-[#14141A] border border-white/10 hover:border-[#D6B26E]/50 transition-colors cursor-pointer"
              >
                <span className="text-[#A3A09A] whitespace-nowrap">Auto-Apply Guardrails</span>
                <span
                  className={`font-mono font-semibold ${
                    camp.autoApplyUpgrades ? 'text-[#45C494]' : 'text-[#D6B26E]'
                  }`}
                >
                  {camp.autoApplyUpgrades ? 'ON (LIVE)' : 'REVIEW ONLY'}
                </span>
              </button>
            </div>
          </section>
        );
      })()}

      {/* Live Chief × Product Manager × User Upgrade Roundtable */}
      <section className="bg-white dark:bg-[#111216] border border-[#E6E2D8] dark:border-white/10 rounded-[14px] overflow-hidden">
        <div className="px-6 py-5 border-b border-[#E6E2D8] dark:border-white/10 flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
              <MessageSquare className="w-4 h-4 text-[#9A742E] dark:text-[#D6B26E] shrink-0" />
              <span className="text-[#9A742E] dark:text-[#D6B26E] font-semibold uppercase">
                Live Upgrade Roundtable · Chief × Product Manager × User
              </span>
              <span className="text-[#C8C3B8] dark:text-white/25">·</span>
              <span className="text-[#686871] dark:text-[#9C9992] tabular-nums">
                {overview.roundtableTurns.length} round(s) logged
              </span>
            </div>
            <h2 className="text-xl font-medium font-editorial text-[#0E0E11] dark:text-[#F5F3EE]">
              Continuous Talk-and-Upgrade Studio
            </h2>
            <p className="text-xs text-[#43434A] dark:text-[#A3A09A] max-w-3xl">
              Speak directly to the Chief Evolution Director and Principal Product Manager Maya Lin,
              or switch on Continuous Mode so Chief continuously interviews users, collects PM
              acceptance criteria, dispatches all 12 specialist agents, and ships live guardrail
              upgrades.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={runningRoundtable}
              onClick={() =>
                void handleRunRoundtableTurn({
                  targetScenario: roundtableScenario === 'auto' ? undefined : roundtableScenario,
                })
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#F5F3EE] dark:text-[#070708] bg-[#0E0E11] dark:bg-[#D6B26E] hover:opacity-90 disabled:opacity-50 rounded-[9px] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Zap className="w-3.5 h-3.5 text-[#D6B26E] dark:text-[#070708]" />
              <span>
                {runningRoundtable ? 'Chief Talking & Upgrading…' : 'Run Next Autonomous Round'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                const next = !continuousRoundtable;
                setContinuousRoundtable(next);
                if (next && !runningRoundtableRef.current) {
                  void handleRunRoundtableTurn({
                    targetScenario: roundtableScenario === 'auto' ? undefined : roundtableScenario,
                  });
                }
              }}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-[9px] border whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                continuousRoundtable
                  ? 'bg-[#0F7652] text-white border-[#0F7652] hover:bg-[#0B5E41]'
                  : 'bg-white dark:bg-[#181820] text-[#0E0E11] dark:text-[#F5F3EE] border-[#DCD7CC] dark:border-white/15 hover:border-[#9A742E] dark:hover:border-[#D6B26E]'
              }`}
            >
              {continuousRoundtable ? (
                <Pause className="w-3.5 h-3.5" />
              ) : (
                <Play className="w-3.5 h-3.5 text-[#9A742E] dark:text-[#D6B26E]" />
              )}
              <span>
                {continuousRoundtable
                  ? 'Live Talk & Upgrade Loop: ON (12s)'
                  : 'Live Talk & Upgrade Loop: OFF'}
              </span>
            </button>
          </div>
        </div>

        {/* Interactive User Interjection Bar */}
        <form
          onSubmit={handleSubmitRoundtablePrompt}
          className="px-6 py-4 bg-[#FAF9F6] dark:bg-[#0C0C10] border-b border-[#E6E2D8] dark:border-white/10 flex flex-wrap items-center gap-2.5"
        >
          <select
            aria-label="Target product scenario for roundtable"
            value={roundtableScenario}
            onChange={(e) => setRoundtableScenario(e.target.value as 'auto' | ProductScenarioId)}
            className="px-3 py-2 text-xs rounded-[9px] bg-white dark:bg-[#14141A] border border-[#DCD7CC] dark:border-white/15 text-[#0E0E11] dark:text-[#F5F3EE] shrink-0"
          >
            <option value="auto">Auto-detect Scenario</option>
            {overview.scenarioRatings.map((s) => (
              <option key={s.scenario} value={s.scenario}>
                {s.label} ({s.averageRating.toFixed(1)}★)
              </option>
            ))}
          </select>

          <input
            type="text"
            value={roundtableInput}
            onChange={(e) => setRoundtableInput(e.target.value)}
            placeholder="Talk to Chief & PM (e.g. 'Tighten AI-synthetic photo detection on insurance claims and speed up overseas rent alerts')…"
            className="flex-1 min-w-[240px] px-3.5 py-2 text-xs rounded-[9px] bg-white dark:bg-[#14141A] border border-[#DCD7CC] dark:border-white/15 text-[#0E0E11] dark:text-[#F5F3EE] placeholder:text-[#8E8B84]"
          />

          <button
            type="submit"
            disabled={runningRoundtable || roundtableInput.trim().length < 2}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-[#F5F3EE] dark:text-[#070708] bg-[#0E0E11] dark:bg-[#D6B26E] hover:opacity-90 disabled:opacity-50 rounded-[9px] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Send className="w-3.5 h-3.5" />
            <span>Send &amp; Ship Upgrade</span>
          </button>
        </form>

        {/* Live 3-Speaker Transcript Feed */}
        <div className="divide-y divide-[#EFECE6] dark:divide-white/[0.06] max-h-[620px] overflow-y-auto">
          {overview.roundtableTurns.length === 0 ? (
            <div className="px-6 py-8 text-center space-y-2">
              <p className="text-sm font-medium text-[#0E0E11] dark:text-[#F5F3EE]">
                No Chief × PM × User roundtable sessions recorded yet.
              </p>
              <p className="text-xs text-[#686871] dark:text-[#9C9992] max-w-xl mx-auto">
                Send a message above or click <strong className="text-[#0E0E11] dark:text-[#F5F3EE]">Run Next Autonomous Round</strong> to watch Chief talk with a live user and Principal PM Maya Lin while activating a real runtime guardrail upgrade.
              </p>
            </div>
          ) : (
            overview.roundtableTurns.map((turn) => (
              <article key={turn.id} className="px-6 py-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono tabular-nums">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-[#0E0E11] dark:text-[#F5F3EE]">
                      ROUND #{turn.roundNumber}
                    </span>
                    <span className="text-[#C8C3B8] dark:text-white/25">·</span>
                    <span className="text-[#9A742E] dark:text-[#D6B26E] font-medium">
                      {turn.scenarioLabel}
                    </span>
                    <span className="text-[#C8C3B8] dark:text-white/25">·</span>
                    <span className="text-[#0F7652] dark:text-[#45C494] font-semibold">
                      {turn.chiefDirector.appliedLive
                        ? `SHIPPED ${turn.chiefDirector.shippedVersion} LIVE`
                        : `PROPOSED ${turn.chiefDirector.shippedVersion}`}
                    </span>
                  </div>
                  <span className="text-[#686871] dark:text-[#8E8B84]">
                    {formatTimestamp(turn.createdAt, isDemoSession)} · {turn.modelUsed}
                  </span>
                </div>

                <div className="grid lg:grid-cols-3 gap-4">
                  {/* 1. User Voice */}
                  <div className="p-4 rounded-[11px] bg-[#FAF9F6] dark:bg-[#16171D] border border-[#E6E2D8] dark:border-white/10 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-[11px] font-mono uppercase text-[#686871] dark:text-[#9C9992]">
                          User Voice{turn.userInterjection ? ' · Live Interjection' : ''}
                        </p>
                        <p className="text-xs font-semibold text-[#0E0E11] dark:text-[#F5F3EE] truncate">
                          {turn.userVoice.speaker}
                        </p>
                        <p className="text-[11px] text-[#686871] dark:text-[#8E8B84] truncate">
                          {turn.userVoice.role}
                        </p>
                      </div>
                      <span className="text-xs font-mono font-semibold tabular-nums text-[#9A742E] dark:text-[#D6B26E] shrink-0">
                        {turn.userVoice.rating}/5 ★
                      </span>
                    </div>
                    <p className="text-xs text-[#2E2E35] dark:text-[#DEDBD2] leading-relaxed">
                      &ldquo;{turn.userVoice.message}&rdquo;
                    </p>
                    <p className="text-[11px] text-[#686871] dark:text-[#9C9992] pt-1 border-t border-[#E6E2D8] dark:border-white/[0.06]">
                      Pain point: {turn.userVoice.painPoint}
                    </p>
                  </div>

                  {/* 2. Principal Product Manager */}
                  <div className="p-4 rounded-[11px] bg-[#FAF9F6] dark:bg-[#16171D] border border-[#E6E2D8] dark:border-white/10 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-[11px] font-mono uppercase text-[#9A742E] dark:text-[#D6B26E]">
                          Product Manager Review
                        </p>
                        <p className="text-xs font-semibold text-[#0E0E11] dark:text-[#F5F3EE] truncate">
                          {turn.productManager.speaker}
                        </p>
                        <p className="text-[11px] text-[#686871] dark:text-[#8E8B84] truncate">
                          {turn.productManager.role}
                        </p>
                      </div>
                      <span className="text-xs font-mono font-semibold tabular-nums text-[#0E0E11] dark:text-[#F5F3EE] shrink-0">
                        PM {turn.productManager.scorecardRating}/5 ★
                      </span>
                    </div>
                    <p className="text-xs text-[#2E2E35] dark:text-[#DEDBD2] leading-relaxed">
                      {turn.productManager.critique}
                    </p>
                    <ul className="space-y-1 pt-1 border-t border-[#E6E2D8] dark:border-white/[0.06] text-[11px] text-[#43434A] dark:text-[#B8B5AD]">
                      {turn.productManager.acceptanceCriteria.map((item, idx) => (
                        <li key={idx} className="flex items-start gap-1.5">
                          <CheckCircle2 className="w-3 h-3 text-[#9A742E] dark:text-[#D6B26E] shrink-0 mt-0.5" />
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  {/* 3. Chief Evolution Director */}
                  <div className="p-4 rounded-[11px] bg-[#0C0C0F] text-[#F5F3EE] border border-[#D6B26E]/35 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-[11px] font-mono uppercase text-[#D6B26E]">
                          Chief Evolution Director
                        </p>
                        <p className="text-xs font-semibold text-[#F5F3EE] truncate">
                          {turn.chiefDirector.speaker}
                        </p>
                        <p className="text-[11px] text-[#A3A09A] truncate">
                          {turn.chiefDirector.role}
                        </p>
                      </div>
                      <span className="text-xs font-mono font-semibold tabular-nums text-[#45C494] shrink-0">
                        {turn.chiefDirector.shippedVersion}
                      </span>
                    </div>
                    <p className="text-xs text-[#DEDBD2] leading-relaxed">
                      {turn.chiefDirector.decision}
                    </p>
                    <ul className="space-y-1 pt-1 border-t border-white/10 text-[11px] text-[#A7F3D0]">
                      {turn.chiefDirector.policyChanges.map((change, idx) => (
                        <li key={idx} className="flex items-start gap-1.5">
                          <ShieldCheck className="w-3 h-3 text-[#45C494] shrink-0 mt-0.5" />
                          <span>{change}</span>
                        </li>
                      ))}
                    </ul>
                    <div className="pt-1 border-t border-white/10 text-[11px] text-[#A3A09A] space-y-0.5">
                      <p>Next focus: {turn.chiefDirector.nextFocus}</p>
                      {turn.chiefDirector.auditHash && (
                        <p className="font-mono tabular-nums text-[#D6B26E]">
                          Audit SHA-256: {turn.chiefDirector.auditHash.slice(0, 16)}…
                        </p>
                      )}
                    </div>
                  </div>
                </div>

                {turn.geminiStatus === 'deterministic_only' && turn.geminiError && (
                  <p className="text-[11px] font-mono text-[#9A742E] dark:text-[#D6B26E]">
                    Deterministic roundtable mode: {turn.geminiError}
                  </p>
                )}
              </article>
            ))
          )}
        </div>
      </section>

      {/* Scenario Rating Matrix + Submit New User Rating */}
      <section className="grid lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-8 bg-white dark:bg-[#111216] border border-[#E6E2D8] dark:border-white/10 rounded-[12px] overflow-hidden">
          <div className="px-6 py-4 border-b border-[#E6E2D8] dark:border-white/10 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-[#0E0E11] dark:text-[#F5F3EE]">
                Product Scenario Rating Matrix
              </h2>
              <p className="text-xs text-[#686871] dark:text-[#9C9992]">
                Aggregates direct scenario reviews and Snap Support 1–5★ feedback. Chief prioritizes
                the lowest-rated scenario automatically.
              </p>
            </div>
            <span className="text-xs font-mono text-[#686871] dark:text-[#9C9992] tabular-nums">
              7 scenarios monitored
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E6E2D8] dark:border-white/10 text-[11px] font-mono uppercase tracking-wider text-[#686871] dark:text-[#8E8B84]">
                  <th className="py-3 px-5">Scenario</th>
                  <th className="py-3 px-3 text-right">Avg Rating</th>
                  <th className="py-3 px-3 text-right">Reviews</th>
                  <th className="py-3 px-3">Priority</th>
                  <th className="py-3 px-5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFECE6] dark:divide-white/[0.06] text-xs">
                {overview.scenarioRatings.map((row) => {
                  const navTarget = SCENARIO_NAV_MAP[row.scenario];
                  const priorityColor =
                    row.priorityBand === 'critical'
                      ? 'text-[#B42318] dark:text-[#F87171]'
                      : row.priorityBand === 'watch'
                        ? 'text-[#9A742E] dark:text-[#D6B26E]'
                        : 'text-[#0F7652] dark:text-[#45C494]';

                  return (
                    <tr
                      key={row.scenario}
                      className="hover:bg-[#F6F4EF]/70 dark:hover:bg-white/[0.02] transition-colors"
                    >
                      <td className="py-3.5 px-5 align-top">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-[#0E0E11] dark:text-[#F5F3EE]">
                            {row.label}
                          </span>
                          {navTarget && onNavigateSection && (
                            <button
                              type="button"
                              onClick={() => onNavigateSection(navTarget)}
                              className="text-[#9A742E] dark:text-[#D6B26E] hover:underline inline-flex items-center cursor-pointer"
                              title={`Open ${row.label}`}
                            >
                              <ArrowUpRight className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                        <p className="mt-0.5 text-[11.5px] text-[#686871] dark:text-[#9C9992] line-clamp-1">
                          {row.recentNotes[0]?.frictionNote || row.description}
                        </p>
                      </td>
                      <td className="py-3.5 px-3 text-right font-mono tabular-nums font-semibold text-[#0E0E11] dark:text-[#F5F3EE] whitespace-nowrap">
                        {row.averageRating.toFixed(2)} ★
                      </td>
                      <td className="py-3.5 px-3 text-right font-mono tabular-nums text-[#686871] dark:text-[#9C9992]">
                        {row.ratingCount}
                      </td>
                      <td className={`py-3.5 px-3 font-mono text-[11px] font-semibold uppercase ${priorityColor}`}>
                        {row.priorityBand}
                      </td>
                      <td className="py-3.5 px-5 text-right whitespace-nowrap">
                        <button
                          type="button"
                          disabled={evolving}
                          onClick={() => void handleRunChiefCycle(row.scenario)}
                          className="px-3 py-1.5 text-xs font-medium text-[#0E0E11] dark:text-[#F5F3EE] border border-[#DCD7CC] dark:border-white/15 hover:border-[#9A742E] dark:hover:border-[#D6B26E] rounded-[8px] whitespace-nowrap cursor-pointer disabled:opacity-50"
                        >
                          Upgrade Scenario
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* Interactive User Scenario Rating Form */}
        <form
          onSubmit={handleSubmitRating}
          className="lg:col-span-4 bg-white dark:bg-[#111216] border border-[#E6E2D8] dark:border-white/10 rounded-[12px] p-5 space-y-4"
        >
          <div>
            <h2 className="text-base font-semibold text-[#0E0E11] dark:text-[#F5F3EE]">
              Rate a Scenario for Chief
            </h2>
            <p className="mt-1 text-xs text-[#686871] dark:text-[#9C9992]">
              Submit a real product rating and friction note to reprioritize Chief&apos;s next
              12-agent upgrade cycle.
            </p>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="swarm-scenario-select"
              className="block text-xs font-medium text-[#2E2E35] dark:text-[#DEDBD2]"
            >
              Product Scenario
            </label>
            <select
              id="swarm-scenario-select"
              value={selectedScenario}
              onChange={(e) => setSelectedScenario(e.target.value as ProductScenarioId)}
              className="w-full px-3 py-2 text-xs rounded-[9px] bg-[#FAF9F6] dark:bg-[#09090C] border border-[#DCD7CC] dark:border-white/15 text-[#0E0E11] dark:text-[#F5F3EE]"
            >
              {overview.scenarioRatings.map((s) => (
                <option key={s.scenario} value={s.scenario}>
                  {s.label} ({s.averageRating.toFixed(1)}★)
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <span className="block text-xs font-medium text-[#2E2E35] dark:text-[#DEDBD2]">
              User Rating ({ratingStars} / 5)
            </span>
            <div className="flex items-center gap-1.5" role="radiogroup" aria-label="Scenario star rating">
              {([1, 2, 3, 4, 5] as const).map((star) => (
                <button
                  key={star}
                  type="button"
                  role="radio"
                  aria-checked={ratingStars === star}
                  onClick={() => setRatingStars(star)}
                  className={`p-2 rounded-[8px] border transition-colors cursor-pointer ${
                    ratingStars === star
                      ? 'border-[#9A742E] dark:border-[#D6B26E] bg-[#D6B26E]/15'
                      : 'border-[#E6E2D8] dark:border-white/10 hover:border-[#D6B26E]/60'
                  }`}
                >
                  <Star
                    className={`w-4 h-4 ${
                      star <= ratingStars
                        ? 'fill-[#D6B26E] text-[#D6B26E]'
                        : 'text-[#A8A49B] dark:text-[#55555F]'
                    }`}
                  />
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="swarm-friction-note"
              className="block text-xs font-medium text-[#2E2E35] dark:text-[#DEDBD2]"
            >
              What should the swarm upgrade?
            </label>
            <textarea
              id="swarm-friction-note"
              rows={3}
              required
              minLength={3}
              value={frictionNote}
              onChange={(e) => setFrictionNote(e.target.value)}
              placeholder="Example: Tighten blur rejection on bathroom move-out photos or shorten WhatsApp link expiry…"
              className="w-full px-3 py-2 text-xs rounded-[9px] bg-[#FAF9F6] dark:bg-[#09090C] border border-[#DCD7CC] dark:border-white/15 text-[#0E0E11] dark:text-[#F5F3EE] resize-none"
            />
          </div>

          <button
            type="submit"
            disabled={submittingRating || frictionNote.trim().length < 3}
            className="w-full py-2.5 px-4 text-xs font-medium text-[#F5F3EE] dark:text-[#070708] bg-[#0E0E11] dark:bg-[#D6B26E] hover:opacity-90 disabled:opacity-50 rounded-[9px] cursor-pointer"
          >
            {submittingRating ? 'Recording Rating…' : 'Submit Rating to Chief'}
          </button>
        </form>
      </section>

      {/* Active Chief Upgrade Blueprint + Live Adaptive Guardrails */}
      <section className="grid lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-8 bg-[#0C0C0F] text-[#F5F3EE] border border-white/10 rounded-[14px] p-6 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-1">
              <p className="text-[11px] font-mono text-[#D6B26E]">
                Chief Product Evolution Blueprint
              </p>
              <h2 className="text-xl font-medium font-editorial text-[#F5F3EE]">
                {activeProposal
                  ? activeProposal.title
                  : 'Run Chief Upgrade Cycle to Generate Next Version'}
              </h2>
              {activeProposal && (
                <p className="text-xs text-[#A3A09A] font-mono tabular-nums">
                  {activeProposal.versionTag} · Target: {activeProposal.targetScenarioLabel} ·
                  Trigger Rating: {activeProposal.triggerAverageRating.toFixed(2)}/5 · Engine:{' '}
                  {activeProposal.modelUsed}
                </p>
              )}
            </div>

            {activeProposal && (
              <div className="shrink-0">
                {activeProposal.status === 'applied' ? (
                  <span className="inline-flex items-center gap-1.5 text-xs font-mono text-[#45C494]">
                    <CheckCircle2 className="w-4 h-4" />
                    <span>LIVE IN RUNTIME</span>
                  </span>
                ) : (
                  <button
                    type="button"
                    disabled={applyingId === activeProposal.id}
                    onClick={() => void handleApplyUpgrade(activeProposal.id)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-[#070708] bg-[#D6B26E] hover:bg-[#E5C585] disabled:opacity-60 rounded-[9px] whitespace-nowrap cursor-pointer"
                  >
                    <ShieldCheck className="w-4 h-4" />
                    <span>
                      {applyingId === activeProposal.id ? 'Activating…' : 'Apply Upgrade Live'}
                    </span>
                  </button>
                )}
              </div>
            )}
          </div>

          {activeProposal ? (
            <>
              <p className="text-sm text-[#DEDBD2] leading-relaxed">
                {activeProposal.executiveSummary}
              </p>

              {activeProposal.geminiStatus === 'deterministic_only' && activeProposal.geminiError && (
                <div className="p-3 rounded-[9px] bg-[#1A1610] border border-[#D6B26E]/35 text-xs text-[#E5C585]">
                  Gemini synthesis notice: {activeProposal.geminiError}
                </div>
              )}

              {/* Concrete Policy Changes */}
              <div className="border-t border-white/10 pt-4 space-y-2">
                <p className="text-xs font-mono text-[#D6B26E]">Runtime Policy Changes in {activeProposal.versionTag}</p>
                <ul className="space-y-1.5 text-xs text-[#DEDBD2]">
                  {activeProposal.policyPatchSummary.map((line, idx) => (
                    <li key={idx} className="flex items-start gap-2">
                      <CheckCircle2 className="w-3.5 h-3.5 text-[#45C494] shrink-0 mt-0.5" />
                      <span>{line}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {/* Per-Agent Deliverables Summary */}
              <div className="border-t border-white/10 pt-4 space-y-2.5">
                <p className="text-xs font-mono text-[#9C9992]">
                  12-Agent Deliverables ({activeProposal.deliverables.length} seats reporting)
                </p>
                <div className="grid sm:grid-cols-2 gap-3 max-h-72 overflow-y-auto pr-1">
                  {activeProposal.deliverables.map((d) => (
                    <div
                      key={d.agentId}
                      className="p-3 rounded-[9px] bg-[#14141A] border border-white/[0.08] space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-[#F5F3EE] truncate">{d.agentName}</span>
                        <span className="font-mono text-[11px] text-[#D6B26E] tabular-nums shrink-0">
                          {Math.round(d.confidence * 100)}%
                        </span>
                      </div>
                      <p className="text-[11.5px] text-[#A3A09A] leading-snug">{d.verdict}</p>
                      <p className="text-[11.5px] text-[#45C494] leading-snug">
                        Upgrade: {d.recommendedUpgrade}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            </>
          ) : (
            <div className="py-6 space-y-3 border-t border-white/10">
              <p className="text-xs text-[#A3A09A] leading-relaxed">
                No Chief evolution cycle has been run in this session yet. Click{' '}
                <strong className="text-[#F5F3EE]">Run Chief Upgrade Cycle</strong> above to
                dispatch all 12 ProofSnap agents against the lowest-rated scenario and generate an
                immediately applicable upgrade package.
              </p>
            </div>
          )}
        </div>

        {/* Live Active Adaptive Guardrails Panel */}
        <div className="lg:col-span-4 bg-white dark:bg-[#111216] border border-[#E6E2D8] dark:border-white/10 rounded-[12px] p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-[#0E0E11] dark:text-[#F5F3EE] inline-flex items-center gap-2">
              <Sliders className="w-4 h-4 text-[#9A742E] dark:text-[#D6B26E]" />
              <span>Live Runtime Guardrails</span>
            </h2>
            <span className="text-xs font-mono font-semibold text-[#9A742E] dark:text-[#D6B26E]">
              {overview.activePolicies.activePolicyVersion}
            </span>
          </div>

          <dl className="divide-y divide-[#EFECE6] dark:divide-white/[0.06] text-xs">
            <div className="py-2.5 flex items-center justify-between gap-2">
              <dt className="text-[#686871] dark:text-[#9C9992]">Capture Sharpness Floor</dt>
              <dd className="font-mono tabular-nums font-semibold text-[#0E0E11] dark:text-[#F5F3EE]">
                {overview.activePolicies.captureSharpnessFloor} / 100
              </dd>
            </div>
            <div className="py-2.5 flex items-center justify-between gap-2">
              <dt className="text-[#686871] dark:text-[#9C9992]">SSIM Diff Sensitivity</dt>
              <dd className="font-mono tabular-nums font-semibold text-[#0E0E11] dark:text-[#F5F3EE]">
                {overview.activePolicies.ssimSensitivityThreshold.toFixed(2)}
              </dd>
            </div>
            <div className="py-2.5 flex items-center justify-between gap-2">
              <dt className="text-[#686871] dark:text-[#9C9992]">AI-Synthetic Hold Threshold</dt>
              <dd className="font-mono tabular-nums font-semibold text-[#0E0E11] dark:text-[#F5F3EE]">
                {overview.activePolicies.aiSyntheticHoldThreshold.toFixed(2)}
              </dd>
            </div>
            <div className="py-2.5 flex items-center justify-between gap-2">
              <dt className="text-[#686871] dark:text-[#9C9992]">Auto-Zero Normal Wear</dt>
              <dd className="font-mono font-semibold text-[#0F7652] dark:text-[#45C494]">
                {overview.activePolicies.autoZeroNormalWear ? 'ENFORCED' : 'ADVISORY'}
              </dd>
            </div>
            <div className="py-2.5 flex items-center justify-between gap-2">
              <dt className="text-[#686871] dark:text-[#9C9992]">Dual Sign-Off Sealing Lock</dt>
              <dd className="font-mono font-semibold text-[#0F7652] dark:text-[#45C494]">
                {overview.activePolicies.strictDualSignoffRequired ? 'STRICT' : 'STANDARD'}
              </dd>
            </div>
            <div className="py-2.5 flex items-center justify-between gap-2">
              <dt className="text-[#686871] dark:text-[#9C9992]">CFO Overdue Alert Lead</dt>
              <dd className="font-mono tabular-nums font-semibold text-[#0E0E11] dark:text-[#F5F3EE]">
                {overview.activePolicies.cfoOverdueAlertDays} day(s)
              </dd>
            </div>
            <div className="py-2.5 flex items-center justify-between gap-2">
              <dt className="text-[#686871] dark:text-[#9C9992]">WhatsApp Annexure Default TTL</dt>
              <dd className="font-mono tabular-nums font-semibold text-[#0E0E11] dark:text-[#F5F3EE]">
                {overview.activePolicies.annexureDefaultTtlDays} days
              </dd>
            </div>
          </dl>

          <p className="text-[11px] font-mono text-[#686871] dark:text-[#8E8B84] tabular-nums">
            Updated {formatTimestamp(overview.activePolicies.lastUpdatedAt, isDemoSession)}
          </p>
        </div>
      </section>

      {/* Latest Live 12-Agent Sweep Output (if dispatched) */}
      {activeDispatch && (
        <section className="bg-white dark:bg-[#111216] border border-[#E6E2D8] dark:border-white/10 rounded-[12px] p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-xs font-mono text-[#9A742E] dark:text-[#D6B26E]">
                Latest 12-Agent Swarm Dispatch · {activeDispatch.runId}
              </p>
              <h2 className="mt-0.5 text-base font-semibold text-[#0E0E11] dark:text-[#F5F3EE]">
                {activeDispatch.scenarioLabel}
              </h2>
            </div>
            <p className="text-xs font-mono tabular-nums text-[#686871] dark:text-[#9C9992]">
              {activeDispatch.deliverables.length} agents · {activeDispatch.durationMs} ms ·
              Confidence {Math.round(activeDispatch.overallConfidence * 100)}%
            </p>
          </div>
          <p className="text-xs text-[#43434A] dark:text-[#C8C5BD] leading-relaxed">
            {activeDispatch.consensusSummary}
          </p>
          {activeDispatch.geminiStatus === 'deterministic_only' && activeDispatch.geminiError && (
            <p className="text-xs text-[#9A742E] dark:text-[#D6B26E]">
              {activeDispatch.geminiError}
            </p>
          )}
        </section>
      )}

      {/* 12-Agent Swarm Roster Directory */}
      <section className="bg-white dark:bg-[#111216] border border-[#E6E2D8] dark:border-white/10 rounded-[12px] overflow-hidden">
        <div className="px-6 py-4 border-b border-[#E6E2D8] dark:border-white/10 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-[#0E0E11] dark:text-[#F5F3EE] inline-flex items-center gap-2">
              <Cpu className="w-4 h-4 text-[#9A742E] dark:text-[#D6B26E]" />
              <span>Full 12-Agent ProofSnap Swarm Roster</span>
            </h2>
            <p className="text-xs text-[#686871] dark:text-[#9C9992]">
              Every seat monitors live portfolio data and reports directly to the Chief Evolution
              Director.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#8E8B84] absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={agentSearch}
                onChange={(e) => setAgentSearch(e.target.value)}
                placeholder="Search agents…"
                className="pl-8 pr-3 py-1.5 text-xs rounded-[8px] bg-[#FAF9F6] dark:bg-[#09090C] border border-[#DCD7CC] dark:border-white/15 text-[#0E0E11] dark:text-[#F5F3EE]"
              />
            </div>
          </div>
        </div>

        {/* Wing Segmented Tabs */}
        <div className="px-6 py-2.5 border-b border-[#EFECE6] dark:border-white/[0.06] flex items-center gap-1.5 overflow-x-auto">
          {WING_FILTERS.map((w) => (
            <button
              key={w.id}
              type="button"
              onClick={() => setWingFilter(w.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-[8px] whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                wingFilter === w.id
                  ? 'bg-[#0E0E11] dark:bg-[#D6B26E] text-[#F5F3EE] dark:text-[#070708]'
                  : 'text-[#52525B] dark:text-[#A3A09A] hover:text-[#0E0E11] dark:hover:text-[#F5F3EE]'
              }`}
            >
              {w.label}
            </button>
          ))}
        </div>

        <div className="divide-y divide-[#EFECE6] dark:divide-white/[0.06]">
          {filteredAgents.map((agent) => (
            <div
              key={agent.id}
              className="px-6 py-4 flex flex-wrap items-start justify-between gap-4 hover:bg-[#FAF9F6] dark:hover:bg-white/[0.02] transition-colors"
            >
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-mono text-[#9A742E] dark:text-[#D6B26E] font-semibold tabular-nums">
                    SEAT {String(agent.seatNumber).padStart(2, '0')}
                  </span>
                  <span className="text-[#C8C3B8] dark:text-white/20">·</span>
                  <span className="text-sm font-semibold text-[#0E0E11] dark:text-[#F5F3EE]">
                    {agent.name}
                  </span>
                  <span className="text-[#C8C3B8] dark:text-white/20">·</span>
                  <span className="text-[#686871] dark:text-[#9C9992]">{agent.wingLabel}</span>
                </div>
                <p className="text-xs text-[#52525B] dark:text-[#A3A09A] leading-relaxed">
                  {agent.mission}
                </p>
                <p className="text-xs text-[#0E0E11] dark:text-[#DEDBD2] leading-relaxed">
                  <span className="font-mono text-[11px] text-[#686871] dark:text-[#8E8B84]">
                    VERDICT:{' '}
                  </span>
                  {agent.lastVerdict}
                </p>
              </div>

              <div className="text-right shrink-0 space-y-1">
                <p className="text-xs font-mono tabular-nums font-semibold text-[#0E0E11] dark:text-[#F5F3EE]">
                  {Math.round(agent.confidence * 100)}% conf.
                </p>
                <p className="text-[11px] font-mono text-[#686871] dark:text-[#9C9992] tabular-nums">
                  {agent.metricsSummary}
                </p>
                <p
                  className={`text-[11px] font-mono uppercase font-semibold ${
                    agent.status === 'upgraded'
                      ? 'text-[#0F7652] dark:text-[#45C494]'
                      : agent.status === 'dispatched'
                        ? 'text-[#9A742E] dark:text-[#D6B26E]'
                        : 'text-[#686871] dark:text-[#9C9992]'
                  }`}
                >
                  {agent.status}
                </p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Versioned Chief Upgrade Release Log */}
      {overview.upgradeHistory.length > 0 && (
        <section className="bg-white dark:bg-[#111216] border border-[#E6E2D8] dark:border-white/10 rounded-[12px] overflow-hidden">
          <div className="px-6 py-4 border-b border-[#E6E2D8] dark:border-white/10">
            <h2 className="text-base font-semibold text-[#0E0E11] dark:text-[#F5F3EE]">
              Chief Evolution Release Log ({overview.upgradeHistory.length})
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#E6E2D8] dark:border-white/10 text-[11px] font-mono uppercase tracking-wider text-[#686871] dark:text-[#8E8B84]">
                  <th className="py-3 px-5">Version</th>
                  <th className="py-3 px-3">Target Scenario</th>
                  <th className="py-3 px-3 text-right">Trigger Rating</th>
                  <th className="py-3 px-3">Status</th>
                  <th className="py-3 px-3">Audit Hash</th>
                  <th className="py-3 px-5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFECE6] dark:divide-white/[0.06]">
                {overview.upgradeHistory.map((item) => (
                  <tr key={item.id} className="hover:bg-[#FAF9F6] dark:hover:bg-white/[0.02]">
                    <td className="py-3 px-5 font-mono font-semibold text-[#0E0E11] dark:text-[#F5F3EE]">
                      {item.versionTag}
                    </td>
                    <td className="py-3 px-3 text-[#2E2E35] dark:text-[#DEDBD2]">
                      {item.targetScenarioLabel}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-[#686871] dark:text-[#9C9992]">
                      {item.triggerAverageRating.toFixed(2)} ★
                    </td>
                    <td
                      className={`py-3 px-3 font-mono uppercase text-[11px] font-semibold ${
                        item.status === 'applied'
                          ? 'text-[#0F7652] dark:text-[#45C494]'
                          : 'text-[#9A742E] dark:text-[#D6B26E]'
                      }`}
                    >
                      {item.status}
                    </td>
                    <td className="py-3 px-3 font-mono text-[11px] text-[#686871] dark:text-[#8E8B84]">
                      {item.auditHash ? `${item.auditHash.slice(0, 12)}…` : 'Pending activation'}
                    </td>
                    <td className="py-3 px-5 text-right whitespace-nowrap space-x-2">
                      <button
                        type="button"
                        onClick={() => setActiveProposal(item)}
                        className="text-xs font-medium text-[#9A742E] dark:text-[#D6B26E] hover:underline cursor-pointer"
                      >
                        Inspect
                      </button>
                      {item.status !== 'applied' && (
                        <button
                          type="button"
                          disabled={applyingId === item.id}
                          onClick={() => void handleApplyUpgrade(item.id)}
                          className="px-2.5 py-1 text-xs font-medium bg-[#0E0E11] dark:bg-[#D6B26E] text-[#F5F3EE] dark:text-[#070708] rounded-[7px] cursor-pointer disabled:opacity-50"
                        >
                          Apply Live
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
};
