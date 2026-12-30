import type express from 'express';
import { z } from 'zod';
import { requireAdminAuth } from '../security/authMiddleware';
import {
  applyChiefUpgradeProposal,
  dispatchSwarmForScenario,
  executeChiefCampaignTick,
  getSwarmOverview,
  runChiefEvolutionCycle,
  runChiefPmUserRoundtableTurn,
  submitScenarioRating,
  updateChiefCampaign,
} from '../swarm/agentSwarmEngine';

const ScenarioEnum = z.enum([
  'inspections',
  'deposits',
  'insurance_fnol',
  'rent_payouts',
  'annexure_portal',
  'evidence_timeline',
  'support_ux',
]);

const RateScenarioSchema = z.object({
  scenario: ScenarioEnum,
  rating: z.number().int().min(1).max(5),
  frictionNote: z.string().trim().min(3, 'Share a brief note on what worked or needs upgrading.').max(600),
});

const DispatchSwarmSchema = z.object({
  scenario: ScenarioEnum,
  fullSwarm: z.boolean().optional(),
});

const ChiefEvolveSchema = z.object({
  targetScenario: ScenarioEnum.optional(),
});

const ApplyUpgradeSchema = z.object({
  upgradeId: z.string().trim().min(3).max(80),
});

const UpdateCampaignSchema = z.object({
  enabled: z.boolean().optional(),
  endAt: z
    .string()
    .refine((v) => !Number.isNaN(Date.parse(v)), { message: 'Provide a valid ISO campaign end date.' })
    .optional(),
  cadenceMinutes: z.number().int().min(15).max(1440).optional(),
  autoApplyUpgrades: z.boolean().optional(),
  campaignName: z.string().trim().min(3).max(140).optional(),
});

const RoundtableTurnSchema = z.object({
  userPrompt: z.string().trim().max(800).optional(),
  targetScenario: ScenarioEnum.optional(),
  autoApply: z.boolean().optional(),
});

export function registerSwarmRoutes(router: express.Router): void {
  // Fetch full 12-agent swarm roster, rating matrix, active adaptive policies & upgrade log
  router.get('/v1/swarm/overview', requireAdminAuth, async (_req, res) => {
    try {
      const overview = await getSwarmOverview();
      res.json(overview);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Unable to load Agent Swarm overview.',
      });
    }
  });

  // Submit a real 1-5 star scenario rating + friction note that feeds Chief's upgrade loop
  router.post('/v1/swarm/rate-scenario', requireAdminAuth, async (req, res) => {
    const parsed = RateScenarioSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Invalid scenario rating payload.',
      });
      return;
    }
    try {
      const result = await submitScenarioRating({
        scenario: parsed.data.scenario,
        rating: parsed.data.rating as 1 | 2 | 3 | 4 | 5,
        frictionNote: parsed.data.frictionNote,
        reviewerName: req.authUser?.name || 'Workspace User',
        reviewerRole: req.authUser?.role || 'landlord',
        source: 'swarm_command',
      });
      res.status(201).json(result);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Unable to record scenario rating.',
      });
    }
  });

  // Dispatch targeted or full 12-agent swarm on a chosen product scenario
  router.post('/v1/swarm/dispatch', requireAdminAuth, async (req, res) => {
    const parsed = DispatchSwarmSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Invalid swarm dispatch request.',
      });
      return;
    }
    try {
      const result = await dispatchSwarmForScenario({
        scenario: parsed.data.scenario,
        fullSwarm: parsed.data.fullSwarm,
      });
      res.json(result);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Swarm dispatch failed.',
      });
    }
  });

  // Chief Product Evolution Director runs a rating-driven 12-agent upgrade cycle
  router.post('/v1/swarm/chief-evolve', requireAdminAuth, async (req, res) => {
    const parsed = ChiefEvolveSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Invalid Chief evolution payload.',
      });
      return;
    }
    try {
      const result = await runChiefEvolutionCycle({
        targetScenario: parsed.data.targetScenario,
      });
      res.status(201).json(result);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Chief evolution cycle failed.',
      });
    }
  });

  // Apply a Chief-generated upgrade package live to ProofSnap runtime guardrails
  router.post('/v1/swarm/apply-upgrade', requireAdminAuth, async (req, res) => {
    const parsed = ApplyUpgradeSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Invalid upgradeId.',
      });
      return;
    }
    try {
      const result = await applyChiefUpgradeProposal({
        upgradeId: parsed.data.upgradeId,
        actorUid: req.authUser?.uid || 'system',
        actorName: req.authUser?.name || 'Workspace User',
        actorRole: req.authUser?.role || 'landlord',
      });
      res.json(result);
    } catch (err) {
      res.status(404).json({
        error: err instanceof Error ? err.message : 'Unable to apply Chief upgrade.',
      });
    }
  });

  // Update Chief autonomous upgrade campaign schedule (active through Dec 30, 2026)
  router.put('/v1/swarm/campaign', requireAdminAuth, async (req, res) => {
    const parsed = UpdateCampaignSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Invalid campaign update payload.',
      });
      return;
    }
    try {
      const result = await updateChiefCampaign(parsed.data);
      res.json(result);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Unable to update Chief upgrade campaign.',
      });
    }
  });

  // Trigger an immediate Chief autonomous campaign cycle (generate + auto-apply if enabled)
  router.post('/v1/swarm/campaign/tick', requireAdminAuth, async (req, res) => {
    try {
      const result = await executeChiefCampaignTick({
        force: true,
        actorUid: req.authUser?.uid || 'chief_autopilot',
        actorName: req.authUser?.name || 'Chief Autopilot',
      });
      res.json(result);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Chief campaign tick failed.',
      });
    }
  });

  // Live Chief x Product Manager x User upgrade roundtable dialogue + live upgrade execution
  router.post('/v1/swarm/roundtable/turn', requireAdminAuth, async (req, res) => {
    const parsed = RoundtableTurnSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Invalid roundtable payload.',
      });
      return;
    }
    try {
      const result = await runChiefPmUserRoundtableTurn({
        userPrompt: parsed.data.userPrompt,
        targetScenario: parsed.data.targetScenario,
        autoApply: parsed.data.autoApply,
        actorUid: req.authUser?.uid,
        actorName: req.authUser?.name,
        actorRole: req.authUser?.role,
      });
      res.status(201).json(result);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Chief roundtable turn failed.',
      });
    }
  });
}
