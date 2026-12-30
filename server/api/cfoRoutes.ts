import type express from 'express';
import { z } from 'zod';
import { requireAuthOrDemo } from '../security/authMiddleware';
import {
  ensureDemoDatasetLoaded,
  filterDemoWorkspaceForUser,
} from '../demo/demoSeedEngine';
import { readServerAuditChain, verifyAuditChain } from '../trust/auditChain';
import {
  askAgenticCfoAdvisor,
  generateAgenticCfoBriefing,
  type CfoPortfolioInput,
} from '../cfo/agenticCfoService';

const AskCfoSchema = z.object({
  question: z.string().trim().min(2, 'Ask a financial or Stripe question.').max(1000),
});

async function loadScopedCfoInput(req: express.Request): Promise<CfoPortfolioInput> {
  const user = req.authUser!;
  if (user.isDemo || user.isAdmin) {
    const state = await ensureDemoDatasetLoaded();
    const filtered = filterDemoWorkspaceForUser(state, user.uid, Boolean(user.isAdmin));
    return {
      properties: filtered.properties,
      rentTransactions: filtered.rentTransactions,
      deposits: filtered.deposits,
      insuranceClaims: filtered.insuranceClaims,
      payoutAccounts: filtered.payoutAccounts,
      findings: filtered.findings,
      auditVerification: verifyAuditChain(state.auditLogs),
      actorName: user.name || user.email,
      actorRole: user.role || 'admin',
    };
  }

  const prodChain = readServerAuditChain('production');
  return {
    properties: [],
    rentTransactions: [],
    deposits: [],
    insuranceClaims: [],
    payoutAccounts: [],
    findings: [],
    auditVerification: verifyAuditChain(prodChain),
    actorName: user.name || user.email,
    actorRole: user.role || 'landlord',
  };
}

export function registerCfoRoutes(router: express.Router): void {
  // Full Agentic CFO Executive Briefing + Live Stripe Telemetry + 5 Sub-Agents
  router.get('/v1/cfo/briefing', requireAuthOrDemo, async (req, res) => {
    try {
      const portfolioInput = await loadScopedCfoInput(req);
      const briefing = await generateAgenticCfoBriefing(portfolioInput);
      res.json(briefing);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Unable to compile Agentic CFO briefing.',
      });
    }
  });

  // Trigger an on-demand parallel sweep of all 5 CFO Sub-Agents
  router.post('/v1/cfo/run-agents', requireAuthOrDemo, async (req, res) => {
    try {
      const portfolioInput = await loadScopedCfoInput(req);
      const briefing = await generateAgenticCfoBriefing(portfolioInput);
      res.json(briefing);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Unable to execute CFO sub-agents.',
      });
    }
  });

  // Interactive Ask-the-Agentic-CFO Advisor
  router.post('/v1/cfo/ask', requireAuthOrDemo, async (req, res) => {
    const parsed = AskCfoSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Enter a valid CFO question.',
      });
      return;
    }
    try {
      const portfolioInput = await loadScopedCfoInput(req);
      const briefing = await generateAgenticCfoBriefing(portfolioInput);
      const response = await askAgenticCfoAdvisor({
        question: parsed.data.question,
        briefing,
        actorName: portfolioInput.actorName,
        actorRole: portfolioInput.actorRole,
      });
      res.json(response);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Agentic CFO advisor could not respond.',
      });
    }
  });
}
