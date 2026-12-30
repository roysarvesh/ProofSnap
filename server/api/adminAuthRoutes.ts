import type express from 'express';
import { z } from 'zod';
import {
  authenticateAdminCredentials,
  getAdminAuthStatus,
  setupInitialAdminProfile,
} from '../security/adminAuth';
import { requireAdminAuth } from '../security/authMiddleware';
import {
  ensureDemoDatasetLoaded,
  filterDemoWorkspaceForUser,
  persistDemoStore,
} from '../demo/demoSeedEngine';
import { createHashChainedEvent } from '../trust/auditChain';

const AdminSetupSchema = z.object({
  adminId: z.string().trim().min(3, 'Admin ID must be at least 3 characters.').max(120),
  password: z.string().min(8, 'Admin password must be at least 8 characters.').max(128),
  displayName: z.string().trim().min(2).max(80).optional(),
  email: z.string().trim().email().max(120).optional(),
});

const AdminLoginSchema = z.object({
  adminId: z.string().trim().min(2, 'Enter your Admin ID.').max(120),
  password: z.string().min(1, 'Enter your Admin password.').max(128),
});

const AdminVerifyPropertySchema = z.object({
  verificationStatus: z.enum(['pending_review', 'verified', 'changes_requested', 'suspended']),
  verificationNote: z.string().trim().max(1200).optional(),
  verificationChecklist: z
    .object({
      addressVerified: z.boolean(),
      ownershipVerified: z.boolean(),
      photosBaselineChecked: z.boolean(),
      tenantRosterChecked: z.boolean(),
    })
    .optional(),
  name: z.string().trim().min(1).max(160).optional(),
  address: z.string().trim().min(3).max(300).optional(),
  unitNumber: z.string().trim().max(40).optional(),
  propertyType: z.enum(['apartment', 'house', 'condo', 'townhouse', 'commercial']).optional(),
  country: z.string().trim().max(80).optional(),
  timezone: z.string().trim().max(64).optional(),
});

const AdminSupportCaseUpdateSchema = z.object({
  status: z.enum(['open', 'in_progress', 'resolved']),
  adminResolutionNote: z.string().trim().max(1500).optional(),
});

export function registerAdminAuthRoutes(router: express.Router): void {
  // Public discovery of whether Master Admin ID/Password profile is configured or awaiting first-run setup
  router.get('/v1/admin/auth/status', (_req, res) => {
    res.json(getAdminAuthStatus());
  });

  // One-time first-run Master Admin claim/setup (locks automatically once claimed or when env secret is set)
  router.post('/v1/admin/auth/setup', async (req, res) => {
    const parsed = AdminSetupSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Invalid admin setup details.',
      });
      return;
    }
    try {
      await ensureDemoDatasetLoaded();
      const session = setupInitialAdminProfile({
        adminId: parsed.data.adminId,
        password: parsed.data.password,
        displayName: parsed.data.displayName,
        email: parsed.data.email,
      });
      res.status(201).json(session);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to configure Master Admin profile.';
      const status = msg.includes('already') ? 409 : 400;
      res.status(status).json({ error: msg });
    }
  });

  // Server-verified Master Admin ID + Password sign-in (issues short-lived in-memory Bearer token)
  router.post('/v1/admin/auth/login', async (req, res) => {
    const parsed = AdminLoginSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Enter your Admin ID and password.',
      });
      return;
    }
    try {
      await ensureDemoDatasetLoaded();
      const clientKey = req.ip || req.socket.remoteAddress || 'unknown';
      const session = authenticateAdminCredentials({
        adminId: parsed.data.adminId,
        password: parsed.data.password,
        clientKey,
      });
      res.json(session);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Invalid Admin ID or password.';
      const status = msg.includes('Too many') ? 429 : 401;
      res.status(status).json({ error: msg });
    }
  });

  // Complete, unrestricted workspace snapshot for the authenticated Master Admin
  router.get('/v1/admin/workspace', requireAdminAuth, async (req, res) => {
    try {
      const state = await ensureDemoDatasetLoaded();
      res.json(filterDemoWorkspaceForUser(state, req.authUser!.uid, true));
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Unable to load Master Admin workspace.',
      });
    }
  });

  // Manual property verification & detail correction (strictly Admin-only)
  router.post('/v1/admin/properties/:propertyId/verify', requireAdminAuth, async (req, res) => {
    const parsed = AdminVerifyPropertySchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Invalid property verification payload.',
      });
      return;
    }
    try {
      const state = await ensureDemoDatasetLoaded();
      const prop = state.properties.find((p) => p.id === req.params.propertyId);
      if (!prop) {
        res.status(404).json({ error: 'Property not found.' });
        return;
      }

      const now = new Date().toISOString();
      const adminName = req.authUser!.name || 'Master Administrator';
      const data = parsed.data;

      if (data.name) prop.name = data.name;
      if (data.address) prop.address = data.address;
      if (data.unitNumber !== undefined) prop.unitNumber = data.unitNumber;
      if (data.propertyType) prop.propertyType = data.propertyType;
      if (data.country !== undefined) prop.country = data.country;
      if (data.timezone !== undefined) prop.timezone = data.timezone;

      prop.verificationStatus = data.verificationStatus;
      prop.verificationNote = data.verificationNote ?? prop.verificationNote;
      if (data.verificationChecklist) {
        prop.verificationChecklist = data.verificationChecklist;
      }
      prop.verifiedByUid = req.authUser!.uid;
      prop.verifiedByName = adminName;
      prop.verifiedAt = now;
      prop.updatedAt = now;

      const actionByStatus: Record<typeof data.verificationStatus, string> = {
        verified: 'ADMIN_PROPERTY_VERIFIED',
        changes_requested: 'ADMIN_PROPERTY_CHANGES_REQUESTED',
        suspended: 'ADMIN_PROPERTY_SUSPENDED',
        pending_review: 'ADMIN_PROPERTY_RESET_REVIEW',
      };

      const auditEvent = createHashChainedEvent(state.auditLogs, {
        id: `aud_admin_prop_${Date.now()}`,
        propertyId: prop.id,
        ownerId: prop.ownerId,
        actorUid: req.authUser!.uid,
        actorName: adminName,
        actorRole: 'admin',
        participantIds: prop.participantIds,
        action: actionByStatus[data.verificationStatus],
        entityType: 'property',
        entityId: prop.id,
        summary: `Master Admin set ${prop.name} (${prop.id}) verification status to "${data.verificationStatus}"${
          data.verificationNote ? ` — ${data.verificationNote}` : ''
        }.`,
        serverTimestamp: now,
      });
      persistDemoStore(state);

      res.json({
        property: prop,
        auditLog: auditEvent,
        auditVerification: state.auditVerification,
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Unable to update property verification.',
      });
    }
  });

  // Admin triage & resolution of user support cases (strictly Admin-only)
  router.post('/v1/admin/support-cases/:caseId/status', requireAdminAuth, async (req, res) => {
    const parsed = AdminSupportCaseUpdateSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Invalid support case update payload.',
      });
      return;
    }
    try {
      const state = await ensureDemoDatasetLoaded();
      const supportCase = (state.supportCases || []).find((c) => c.id === req.params.caseId);
      if (!supportCase) {
        res.status(404).json({ error: 'Support case not found.' });
        return;
      }

      const now = new Date().toISOString();
      const adminName = req.authUser!.name || 'Master Administrator';
      supportCase.status = parsed.data.status;
      if (parsed.data.adminResolutionNote !== undefined) {
        supportCase.adminResolutionNote = parsed.data.adminResolutionNote;
      }
      supportCase.resolvedByName = adminName;
      supportCase.updatedAt = now;

      const anchorProperty = state.properties[0];
      const auditEvent = createHashChainedEvent(state.auditLogs, {
        id: `aud_admin_case_${Date.now()}`,
        propertyId: anchorProperty?.id || 'PLATFORM',
        ownerId: anchorProperty?.ownerId || req.authUser!.uid,
        actorUid: req.authUser!.uid,
        actorName: adminName,
        actorRole: 'admin',
        participantIds: anchorProperty?.participantIds || [req.authUser!.uid],
        action: 'ADMIN_SUPPORT_CASE_UPDATED',
        entityType: 'support_case',
        entityId: supportCase.id,
        summary: `Master Admin updated support case ${supportCase.caseNumber} (${supportCase.userName}) to "${supportCase.status}"${
          supportCase.adminResolutionNote ? ` — ${supportCase.adminResolutionNote}` : ''
        }.`,
        serverTimestamp: now,
      });
      persistDemoStore(state);

      res.json({
        supportCase,
        auditLog: auditEvent,
        auditVerification: state.auditVerification,
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Unable to update support case.',
      });
    }
  });
}

