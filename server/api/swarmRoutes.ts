import type express from 'express';
import { z } from 'zod';
import { requireAuthOrDemo } from '../security/authMiddleware';
import {
  applyChiefUpgradeProposal,
  dispatchSwarmForScenario,
  getSwarmOverview,
  runChiefEvolutionCycle,
  submitScenarioRating,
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

export function registerSwarmRoutes(router: express.Router): void {
  // Fetch full 12-agent swarm roster, rating matrix, active adaptive policies & upgrade log
  router.get('/v1/swarm/overview', requireAuthOrDemo, async (_req, res) => {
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
  router.post('/v1/swarm/rate-scenario', requireAuthOrDemo, async (req, res) => {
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
  router.post('/v1/swarm/dispatch', requireAuthOrDemo, async (req, res) => {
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
  router.post('/v1/swarm/chief-evolve', requireAuthOrDemo, async (req, res) => {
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
  router.post('/v1/swarm/apply-upgrade', requireAuthOrDemo, async (req, res) => {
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
}
