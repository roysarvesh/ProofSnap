import crypto from 'node:crypto';
import express from 'express';
import { z } from 'zod';
import {
  canAccessWorkspaceProperty,
  isWorkspaceStoreUser,
  requireAuthOrDemo,
} from '../security/authMiddleware';
import {
  ensureDemoDatasetLoaded,
  persistDemoStore,
} from '../demo/demoSeedEngine';
import { createHashChainedEvent } from '../trust/auditChain';
import {
  buildPartnerWebhookPreview,
  buildPublicAnnexurePayload,
  createAnnexureRecord,
  roleCanManageDeposit,
  verifyAnnexureToken,
} from '../annexure/annexureStore';
import type {
  DepositDeductionItem,
  SecurityDepositLedger,
} from '../../src/types/domain';
import { computeDepositSummary } from '../../src/types/domain';

export function deriveDepositStatus(deposit: SecurityDepositLedger): SecurityDepositLedger['status'] {
  const summary = computeDepositSummary(deposit);
  if (deposit.paidAmount <= 0) return 'demand_issued';
  if (deposit.returnedAmount > 0) {
    if (deposit.returnedAmount >= deposit.paidAmount && summary.acceptedDeductions === 0) {
      return 'returned';
    }
    return deposit.returnedAmount >= Math.max(0, deposit.paidAmount - summary.acceptedDeductions)
      ? 'partially_returned'
      : 'settlement_pending';
  }
  if (!deposit.paymentVerifiedByLandlord && deposit.paidAmount > 0) {
    return 'payment_submitted';
  }
  if (deposit.deductions.some((d) => d.category !== 'normal_wear_excluded' && d.status !== 'waived')) {
    return 'settlement_pending';
  }
  return 'held';
}

export function registerWedgeBRoutes(router: express.Router): void {
  // ------------------------------------------------------------------
  // SECURITY DEPOSIT LEDGER ROUTES (DEMO SANDBOX + AUTHORIZATION)
  // ------------------------------------------------------------------
  router.get('/demo/deposits', requireAuthOrDemo, async (req, res) => {
    if (!isWorkspaceStoreUser(req.authUser)) {
      res.status(403).json({ error: 'Demo or Admin session required.' });
      return;
    }
    const state = await ensureDemoDatasetLoaded();
    const allowedPropIds = new Set(
      state.properties.filter((p) => canAccessWorkspaceProperty(p, req.authUser)).map((p) => p.id),
    );
    res.json(state.deposits.filter((d) => allowedPropIds.has(d.propertyId)));
  });

  // Create or issue a security deposit demand on a property
  router.post('/demo/deposits', requireAuthOrDemo, async (req, res) => {
    if (!isWorkspaceStoreUser(req.authUser)) {
      res.status(403).json({ error: 'Demo or Admin session required.' });
      return;
    }
    if (!roleCanManageDeposit(req.authUser!.role)) {
      res.status(403).json({ error: 'Only landlords or property managers can issue a security deposit demand.' });
      return;
    }
    const schema = z.object({
      propertyId: z.string().min(1).max(64),
      leaseReference: z.string().min(3).max(80),
      currency: z.enum(['USD', 'EUR', 'GBP', 'INR', 'AED', 'SGD', 'AUD', 'CAD']).default('INR'),
      monthlyRent: z.number().nonnegative().max(10_000_000),
      demandedAmount: z.number().positive().max(100_000_000),
      custodyType: z.enum(['landlord_direct', 'escrow_locker', 'surety_bond']).default('escrow_locker'),
      dueDate: z.string().max(64).optional(),
      tenantName: z.string().max(120).optional(),
      notes: z.string().max(1200).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid deposit demand details.' });
      return;
    }
    const state = await ensureDemoDatasetLoaded();
    const property = state.properties.find((p) => p.id === parsed.data.propertyId);
    if (!property || !canAccessWorkspaceProperty(property, req.authUser)) {
      res.status(403).json({ error: 'Access denied for this property.' });
      return;
    }
    const now = new Date().toISOString();
    const deposit: SecurityDepositLedger = {
      id: `DEP-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
      propertyId: property.id,
      ownerId: property.ownerId,
      participantIds: property.participantIds,
      landlordName: property.landlordName || 'Landlord',
      tenantId: property.tenantIds[0],
      tenantName: parsed.data.tenantName?.trim() || property.tenantName,
      leaseReference: parsed.data.leaseReference.trim(),
      currency: parsed.data.currency,
      monthlyRent: parsed.data.monthlyRent,
      demandedAmount: parsed.data.demandedAmount,
      custodyType: parsed.data.custodyType,
      status: 'demand_issued',
      demandedAt: now,
      dueDate: parsed.data.dueDate,
      paidAmount: 0,
      deductions: [],
      returnedAmount: 0,
      notes: parsed.data.notes?.trim(),
      isDemo: true,
      demoLabel: 'DEMO DATA',
      createdAt: now,
      updatedAt: now,
    };
    state.deposits.unshift(deposit);
    createHashChainedEvent(state.auditLogs, {
      propertyId: property.id,
      ownerId: property.ownerId,
      actorUid: req.authUser.uid,
      actorName: req.authUser.name,
      actorRole: req.authUser.role,
      participantIds: property.participantIds,
      action: 'DEPOSIT_DEMAND_ISSUED',
      entityType: 'security_deposit',
      entityId: deposit.id,
      summary: `Issued ${deposit.currency} ${deposit.demandedAmount.toLocaleString('en-IN')} security deposit demand (${deposit.leaseReference}) for ${property.name}.`,
      serverTimestamp: now,
    });
    persistDemoStore(state);
    res.status(201).json(deposit);
  });

  // Record tenant payment against demanded security deposit
  router.post('/demo/deposits/:depositId/pay', requireAuthOrDemo, async (req, res) => {
    if (!isWorkspaceStoreUser(req.authUser)) {
      res.status(403).json({ error: 'Demo or Admin session required.' });
      return;
    }
    const schema = z.object({
      paidAmount: z.number().positive().max(100_000_000),
      paymentMethod: z.string().min(2).max(60),
      paymentReference: z.string().min(3).max(120),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Enter a valid payment amount, method, and transaction reference.' });
      return;
    }
    const state = await ensureDemoDatasetLoaded();
    const deposit = state.deposits.find((d) => d.id === req.params.depositId);
    if (!deposit) {
      res.status(404).json({ error: 'Security deposit record not found.' });
      return;
    }
    const property = state.properties.find((p) => p.id === deposit.propertyId);
    if (!property || !canAccessWorkspaceProperty(property, req.authUser)) {
      res.status(403).json({ error: 'Access denied for this deposit record.' });
      return;
    }
    const now = new Date().toISOString();
    deposit.paidAmount = Math.min(deposit.demandedAmount * 2, parsed.data.paidAmount);
    deposit.paymentMethod = parsed.data.paymentMethod.trim();
    deposit.paymentReference = parsed.data.paymentReference.trim();
    deposit.paidAt = now;
    if (roleCanManageDeposit(req.authUser.role)) {
      deposit.paymentVerifiedByLandlord = true;
      deposit.paymentVerifiedAt = now;
    }
    deposit.status = deriveDepositStatus(deposit);
    deposit.updatedAt = now;

    createHashChainedEvent(state.auditLogs, {
      propertyId: deposit.propertyId,
      ownerId: deposit.ownerId,
      actorUid: req.authUser.uid,
      actorName: req.authUser.name,
      actorRole: req.authUser.role,
      participantIds: property.participantIds,
      action: 'DEPOSIT_PAYMENT_RECORDED',
      entityType: 'security_deposit',
      entityId: deposit.id,
      summary: `Recorded tenant payment of ${deposit.currency} ${deposit.paidAmount.toLocaleString('en-IN')} via ${deposit.paymentMethod} (Ref: ${deposit.paymentReference}).`,
      serverTimestamp: now,
    });
    persistDemoStore(state);
    res.json(deposit);
  });

  // Landlord / Manager confirms receipt of tenant's deposit payment
  router.post('/demo/deposits/:depositId/verify-payment', requireAuthOrDemo, async (req, res) => {
    if (!isWorkspaceStoreUser(req.authUser)) {
      res.status(403).json({ error: 'Demo or Admin session required.' });
      return;
    }
    if (!roleCanManageDeposit(req.authUser!.role)) {
      res.status(403).json({ error: 'Only landlords or property managers can confirm receipt.' });
      return;
    }
    const state = await ensureDemoDatasetLoaded();
    const deposit = state.deposits.find((d) => d.id === req.params.depositId);
    if (!deposit) {
      res.status(404).json({ error: 'Deposit record not found.' });
      return;
    }
    const property = state.properties.find((p) => p.id === deposit.propertyId);
    if (!property || !canAccessWorkspaceProperty(property, req.authUser)) {
      res.status(403).json({ error: 'Access denied.' });
      return;
    }
    const now = new Date().toISOString();
    deposit.paymentVerifiedByLandlord = true;
    deposit.paymentVerifiedAt = now;
    deposit.status = deriveDepositStatus(deposit);
    deposit.updatedAt = now;
    createHashChainedEvent(state.auditLogs, {
      propertyId: deposit.propertyId,
      ownerId: deposit.ownerId,
      actorUid: req.authUser.uid,
      actorName: req.authUser.name,
      actorRole: req.authUser.role,
      participantIds: property.participantIds,
      action: 'DEPOSIT_PAYMENT_VERIFIED',
      entityType: 'security_deposit',
      entityId: deposit.id,
      summary: `${req.authUser.name} verified receipt of ${deposit.currency} ${deposit.paidAmount.toLocaleString('en-IN')} for ${deposit.leaseReference}.`,
      serverTimestamp: now,
    });
    persistDemoStore(state);
    res.json(deposit);
  });

  // Propose an evidence-linked deduction item
  router.post('/demo/deposits/:depositId/deductions', requireAuthOrDemo, async (req, res) => {
    if (!isWorkspaceStoreUser(req.authUser)) {
      res.status(403).json({ error: 'Demo or Admin session required.' });
      return;
    }
    if (!roleCanManageDeposit(req.authUser!.role)) {
      res.status(403).json({ error: 'Only landlords or property managers can propose move-out deductions.' });
      return;
    }
    const schema = z.object({
      description: z.string().min(4).max(300),
      category: z.enum(['damage', 'missing_item', 'cleanliness', 'utility_arrears', 'normal_wear_excluded']),
      amount: z.number().nonnegative().max(100_000_000),
      linkedFindingId: z.string().max(64).optional(),
      evidenceNote: z.string().max(600).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Provide a clear deduction description, category, and non-negative amount.' });
      return;
    }
    const state = await ensureDemoDatasetLoaded();
    const deposit = state.deposits.find((d) => d.id === req.params.depositId);
    if (!deposit) {
      res.status(404).json({ error: 'Deposit record not found.' });
      return;
    }
    const property = state.properties.find((p) => p.id === deposit.propertyId);
    if (!property || !canAccessWorkspaceProperty(property, req.authUser)) {
      res.status(403).json({ error: 'Access denied.' });
      return;
    }
    const now = new Date().toISOString();
    const isNormalWear = parsed.data.category === 'normal_wear_excluded';
    const item: DepositDeductionItem = {
      id: `DED-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
      description: parsed.data.description.trim(),
      category: parsed.data.category,
      amount: isNormalWear ? 0 : parsed.data.amount,
      status: isNormalWear ? 'waived' : 'proposed',
      linkedFindingId: parsed.data.linkedFindingId || undefined,
      evidenceNote: parsed.data.evidenceNote?.trim(),
      proposedBy: req.authUser.uid,
      proposedByRole: req.authUser.role || 'property_manager',
      proposedAt: now,
    };
    deposit.deductions.push(item);
    deposit.status = deriveDepositStatus(deposit);
    deposit.updatedAt = now;

    createHashChainedEvent(state.auditLogs, {
      propertyId: deposit.propertyId,
      ownerId: deposit.ownerId,
      actorUid: req.authUser.uid,
      actorName: req.authUser.name,
      actorRole: req.authUser.role,
      participantIds: property.participantIds,
      action: 'DEPOSIT_DEDUCTION_PROPOSED',
      entityType: 'security_deposit',
      entityId: deposit.id,
      summary: isNormalWear
        ? `Logged normal wear item "${item.description}" (₹0 non-deductible).`
        : `Proposed deduction of ${deposit.currency} ${item.amount.toLocaleString('en-IN')} (${item.category}) for "${item.description}".`,
      serverTimestamp: now,
    });
    persistDemoStore(state);
    res.status(201).json(deposit);
  });

  // Review a deduction line item (accept, dispute, waive)
  router.post('/demo/deposits/:depositId/deductions/:deductionId/review', requireAuthOrDemo, async (req, res) => {
    if (!isWorkspaceStoreUser(req.authUser)) {
      res.status(403).json({ error: 'Demo or Admin session required.' });
      return;
    }
    const schema = z.object({
      status: z.enum(['accepted', 'disputed', 'waived']),
      note: z.string().max(600).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid review action.' });
      return;
    }
    const state = await ensureDemoDatasetLoaded();
    const deposit = state.deposits.find((d) => d.id === req.params.depositId);
    if (!deposit) {
      res.status(404).json({ error: 'Deposit record not found.' });
      return;
    }
    const property = state.properties.find((p) => p.id === deposit.propertyId);
    if (!property || !canAccessWorkspaceProperty(property, req.authUser)) {
      res.status(403).json({ error: 'Access denied.' });
      return;
    }
    const item = deposit.deductions.find((x) => x.id === req.params.deductionId);
    if (!item) {
      res.status(404).json({ error: 'Deduction item not found.' });
      return;
    }
    if (parsed.data.status === 'waived' && !roleCanManageDeposit(req.authUser.role)) {
      res.status(403).json({ error: 'Only landlords or managers can waive a proposed deduction.' });
      return;
    }
    const now = new Date().toISOString();
    item.status = parsed.data.status;
    item.reviewedBy = req.authUser.uid;
    item.reviewedAt = now;
    if (parsed.data.note?.trim()) {
      item.disputeNote = parsed.data.note.trim();
    }
    deposit.status = deriveDepositStatus(deposit);
    deposit.updatedAt = now;

    createHashChainedEvent(state.auditLogs, {
      propertyId: deposit.propertyId,
      ownerId: deposit.ownerId,
      actorUid: req.authUser.uid,
      actorName: req.authUser.name,
      actorRole: req.authUser.role,
      participantIds: property.participantIds,
      action: 'DEPOSIT_DEDUCTION_REVIEWED',
      entityType: 'security_deposit',
      entityId: deposit.id,
      summary: `${req.authUser.name} marked deduction "${item.description}" as ${parsed.data.status.toUpperCase()}.`,
      serverTimestamp: now,
    });
    persistDemoStore(state);
    res.json(deposit);
  });

  // Record move-out refund payout returned back to the tenant
  router.post('/demo/deposits/:depositId/refund', requireAuthOrDemo, async (req, res) => {
    if (!isWorkspaceStoreUser(req.authUser)) {
      res.status(403).json({ error: 'Demo or Admin session required.' });
      return;
    }
    if (!roleCanManageDeposit(req.authUser!.role)) {
      res.status(403).json({ error: 'Only landlords or property managers can record refund payouts.' });
      return;
    }
    const schema = z.object({
      returnedAmount: z.number().nonnegative().max(100_000_000),
      refundMethod: z.string().min(2).max(60),
      refundReference: z.string().min(3).max(120),
      notes: z.string().max(1200).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Enter a valid refund amount, method, and payout reference.' });
      return;
    }
    const state = await ensureDemoDatasetLoaded();
    const deposit = state.deposits.find((d) => d.id === req.params.depositId);
    if (!deposit) {
      res.status(404).json({ error: 'Deposit record not found.' });
      return;
    }
    const property = state.properties.find((p) => p.id === deposit.propertyId);
    if (!property || !canAccessWorkspaceProperty(property, req.authUser)) {
      res.status(403).json({ error: 'Access denied.' });
      return;
    }
    if (parsed.data.returnedAmount > deposit.paidAmount) {
      res.status(400).json({ error: 'Refund amount cannot exceed the amount paid by the tenant.' });
      return;
    }
    const now = new Date().toISOString();
    deposit.returnedAmount = parsed.data.returnedAmount;
    deposit.refundMethod = parsed.data.refundMethod.trim();
    deposit.refundReference = parsed.data.refundReference.trim();
    deposit.returnedAt = now;
    if (parsed.data.notes?.trim()) deposit.notes = parsed.data.notes.trim();
    deposit.status = deriveDepositStatus(deposit);
    deposit.updatedAt = now;

    createHashChainedEvent(state.auditLogs, {
      propertyId: deposit.propertyId,
      ownerId: deposit.ownerId,
      actorUid: req.authUser!.uid,
      actorName: req.authUser!.name,
      actorRole: req.authUser!.role,
      participantIds: property.participantIds,
      action: 'DEPOSIT_REFUND_RECORDED',
      entityType: 'security_deposit',
      entityId: deposit.id,
      summary: `Returned ${deposit.currency} ${deposit.returnedAmount.toLocaleString('en-IN')} to tenant via ${deposit.refundMethod} (Ref: ${deposit.refundReference}).`,
      serverTimestamp: now,
    });
    persistDemoStore(state);
    res.json(deposit);
  });

  // Tenant acknowledges receipt of returned security deposit
  router.post('/demo/deposits/:depositId/acknowledge-refund', requireAuthOrDemo, async (req, res) => {
    if (!isWorkspaceStoreUser(req.authUser)) {
      res.status(403).json({ error: 'Demo or Admin session required.' });
      return;
    }
    const state = await ensureDemoDatasetLoaded();
    const deposit = state.deposits.find((d) => d.id === req.params.depositId);
    if (!deposit) {
      res.status(404).json({ error: 'Deposit record not found.' });
      return;
    }
    const property = state.properties.find((p) => p.id === deposit.propertyId);
    if (!property || !canAccessWorkspaceProperty(property, req.authUser)) {
      res.status(403).json({ error: 'Access denied.' });
      return;
    }
    const now = new Date().toISOString();
    deposit.refundAcknowledgedByTenant = true;
    deposit.refundAcknowledgedAt = now;
    deposit.updatedAt = now;
    createHashChainedEvent(state.auditLogs, {
      propertyId: deposit.propertyId,
      ownerId: deposit.ownerId,
      actorUid: req.authUser.uid,
      actorName: req.authUser.name,
      actorRole: req.authUser.role,
      participantIds: property.participantIds,
      action: 'DEPOSIT_REFUND_ACKNOWLEDGED',
      entityType: 'security_deposit',
      entityId: deposit.id,
      summary: `${req.authUser.name} confirmed receipt of ${deposit.currency} ${deposit.returnedAmount.toLocaleString('en-IN')} security deposit refund.`,
      serverTimestamp: now,
    });
    persistDemoStore(state);
    res.json(deposit);
  });

  // ------------------------------------------------------------------
  // WEDGE B: EMBEDDED VERIFICATION ANNEXURE API & WHATSAPP LINKS
  // ------------------------------------------------------------------
  router.get('/v1/annexures', requireAuthOrDemo, async (req, res) => {
    const state = await ensureDemoDatasetLoaded();
    if (isWorkspaceStoreUser(req.authUser)) {
      const allowedPropIds = new Set(
        state.properties.filter((p) => canAccessWorkspaceProperty(p, req.authUser)).map((p) => p.id),
      );
      res.json(state.annexureLinks.filter((a) => allowedPropIds.has(a.propertyId)));
      return;
    }
    res.json(state.annexureLinks.filter((a) => a.createdBy === req.authUser!.uid));
  });

  router.post('/v1/annexures/create', requireAuthOrDemo, async (req, res) => {
    const schema = z.object({
      propertyId: z.string().min(1).max(64),
      depositId: z.string().max(64).optional(),
      inspectionId: z.string().max(64).optional(),
      leaseReference: z.string().min(2).max(80),
      partnerName: z.string().min(2).max(120).default('Lease Agreement Partner API'),
      partnerWebhookUrl: z
        .string()
        .url()
        .max(300)
        .refine((v) => v.startsWith('https://') || v.startsWith('http://'), {
          message: 'Webhook URL must use http:// or https://',
        })
        .optional(),
      title: z.string().min(3).max(180),
      recipientLabel: z.string().min(2).max(120),
      channel: z.enum(['whatsapp', 'sms', 'email', 'api_embed']).default('whatsapp'),
      scope: z.enum(['full_annexure', 'deposit_only', 'move_in_only']).default('full_annexure'),
      ttlDays: z.number().int().min(1).max(365).default(30),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid annexure creation payload.' });
      return;
    }
    const state = await ensureDemoDatasetLoaded();
    const property = state.properties.find((p) => p.id === parsed.data.propertyId);
    if (!property) {
      res.status(404).json({ error: 'Property not found.' });
      return;
    }
    if (!canAccessWorkspaceProperty(property, req.authUser)) {
      res.status(403).json({ error: 'Access denied for this property.' });
      return;
    }
    const deposit = parsed.data.depositId
      ? state.deposits.find((d) => d.id === parsed.data.depositId)
      : state.deposits.find((d) => d.propertyId === property.id);
    const evRec = state.evidenceRecords.find((r) => r.propertyId === property.id);

    const protocol = req.headers['x-forwarded-proto'] === 'https' ? 'https' : req.protocol || 'http';
    const host = req.headers['x-forwarded-host'] || req.get('host') || '';
    const origin = host ? `${protocol}://${host}` : undefined;

    const link = createAnnexureRecord({
      propertyId: property.id,
      ownerId: property.ownerId,
      participantIds: property.participantIds,
      depositId: deposit?.id,
      inspectionId: parsed.data.inspectionId,
      leaseReference: parsed.data.leaseReference.trim(),
      partnerName: parsed.data.partnerName.trim(),
      partnerWebhookUrl: parsed.data.partnerWebhookUrl,
      title: parsed.data.title.trim(),
      recipientLabel: parsed.data.recipientLabel.trim(),
      channel: parsed.data.channel,
      scope: parsed.data.scope,
      ttlDays: parsed.data.ttlDays,
      createdBy: req.authUser!.uid,
      createdByName: req.authUser!.name || req.authUser!.email,
      manifestSha256: evRec?.manifestSha256,
      propertyName: property.name,
      demandedAmount: deposit?.demandedAmount,
      paidAmount: deposit?.paidAmount,
      currency: deposit?.currency,
      origin,
      isDemo: Boolean(req.authUser?.isDemo),
      demoLabel: req.authUser?.isDemo ? 'DEMO DATA' : undefined,
    });

    state.annexureLinks.unshift(link);
    createHashChainedEvent(state.auditLogs, {
      propertyId: property.id,
      ownerId: property.ownerId,
      actorUid: req.authUser!.uid,
      actorName: req.authUser!.name,
      actorRole: req.authUser!.role,
      participantIds: property.participantIds,
      action: 'ANNEXURE_LINK_CREATED',
      entityType: 'annexure_link',
      entityId: link.id,
      summary: `Created ${link.channel} verification annexure ${link.id} for lease ${link.leaseReference} via ${link.partnerName}.`,
      serverTimestamp: link.createdAt,
    });
    persistDemoStore(state);
    res.status(201).json(link);
  });

  router.post('/v1/annexures/:annexureId/revoke', requireAuthOrDemo, async (req, res) => {
    const state = await ensureDemoDatasetLoaded();
    const link = state.annexureLinks.find((a) => a.id === req.params.annexureId);
    if (!link) {
      res.status(404).json({ error: 'Annexure link not found.' });
      return;
    }
    if (
      link.createdBy !== req.authUser!.uid &&
      !canAccessWorkspaceProperty(link, req.authUser)
    ) {
      res.status(403).json({ error: 'Access denied.' });
      return;
    }
    if (
      link.createdBy !== req.authUser!.uid &&
      !roleCanManageDeposit(req.authUser!.role)
    ) {
      res.status(403).json({ error: 'Only landlords or property managers can revoke annexure links.' });
      return;
    }
    const now = new Date().toISOString();
    link.status = 'revoked';
    link.updatedAt = now;
    createHashChainedEvent(state.auditLogs, {
      propertyId: link.propertyId,
      ownerId: link.ownerId,
      actorUid: req.authUser!.uid,
      actorName: req.authUser!.name,
      actorRole: req.authUser!.role,
      participantIds: link.participantIds,
      action: 'ANNEXURE_LINK_REVOKED',
      entityType: 'annexure_link',
      entityId: link.id,
      summary: `${req.authUser!.name || req.authUser!.email} revoked verification annexure link ${link.id}.`,
      serverTimestamp: now,
    });
    persistDemoStore(state);
    res.json(link);
  });

  // Public capability-token verification portal (NO standalone login required!)
  router.get('/v1/annexures/verify/:token', async (req, res) => {
    const token = String(req.params.token || '');
    const verified = verifyAnnexureToken(token);
    if (!verified.valid || !verified.annexureId) {
      res.status(403).json({ error: 'Verification annexure link is invalid or tampered with.' });
      return;
    }
    const state = await ensureDemoDatasetLoaded();
    const link = state.annexureLinks.find(
      (a) => a.id === verified.annexureId && a.propertyId === verified.propertyId,
    );
    if (!link) {
      res.status(404).json({ error: 'Verification annexure was not found.' });
      return;
    }
    if (link.status === 'revoked') {
      res.status(410).json({ error: 'This verification annexure link has been revoked by the property owner or manager.' });
      return;
    }
    if (verified.expired) {
      link.status = 'expired';
    }
    const payload = buildPublicAnnexurePayload({
      state,
      link,
      signatureValid: true,
      isExpired: verified.expired,
    });
    if (!payload) {
      res.status(404).json({ error: 'Associated property record not found.' });
      return;
    }
    res.json(payload);
  });

  // Public one-tap acknowledgement from WhatsApp link (no standalone login required)
  router.post('/v1/annexures/:token/acknowledge', async (req, res) => {
    const token = String(req.params.token || '');
    const verified = verifyAnnexureToken(token);
    if (!verified.valid || !verified.annexureId) {
      res.status(403).json({ error: 'Invalid annexure verification token.' });
      return;
    }
    if (verified.expired) {
      res.status(410).json({ error: 'This annexure link has expired and can no longer accept acknowledgements.' });
      return;
    }
    const schema = z.object({
      name: z.string().min(2).max(120),
      role: z.enum(['tenant', 'landlord', 'partner']),
      note: z.string().max(400).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Enter your full name and select your role to acknowledge.' });
      return;
    }
    const state = await ensureDemoDatasetLoaded();
    const link = state.annexureLinks.find(
      (a) => a.id === verified.annexureId && a.propertyId === verified.propertyId,
    );
    if (!link || link.status === 'revoked') {
      res.status(410).json({ error: 'Annexure link is unavailable or revoked.' });
      return;
    }
    const now = new Date().toISOString();
    link.acknowledgements.push({
      name: parsed.data.name.trim(),
      role: parsed.data.role,
      note: parsed.data.note?.trim(),
      acknowledgedAt: now,
      viaChannel: 'whatsapp_link',
    });
    link.status = 'acknowledged';
    link.updatedAt = now;

    // Mirror acknowledgement onto linked deposit if refund/payment confirmation applies
    const deposit = link.depositId
      ? state.deposits.find((d) => d.id === link.depositId)
      : state.deposits.find((d) => d.propertyId === link.propertyId);
    if (deposit && parsed.data.role === 'tenant' && deposit.returnedAmount > 0 && !deposit.refundAcknowledgedByTenant) {
      deposit.refundAcknowledgedByTenant = true;
      deposit.refundAcknowledgedAt = now;
      deposit.updatedAt = now;
    }

    createHashChainedEvent(state.auditLogs, {
      propertyId: link.propertyId,
      ownerId: link.ownerId,
      actorUid: `external_${parsed.data.role}`,
      actorName: parsed.data.name.trim(),
      actorRole: parsed.data.role === 'partner' ? 'property_manager' : parsed.data.role,
      participantIds: link.participantIds,
      action: 'ANNEXURE_ACKNOWLEDGED_EXTERNAL',
      entityType: 'annexure_link',
      entityId: link.id,
      summary: `${parsed.data.name.trim()} (${parsed.data.role}) acknowledged annexure ${link.id} via no-login WhatsApp link.`,
      serverTimestamp: now,
    });
    persistDemoStore(state);

    const payload = buildPublicAnnexurePayload({
      state,
      link,
      signatureValid: true,
      isExpired: false,
    });
    res.json(payload);
  });

  // Live HMAC-signed partner webhook payload preview
  router.get('/v1/webhooks/preview', requireAuthOrDemo, async (req, res) => {
    const eventType = String(req.query.event || 'deposit.settled') as
      | 'deposit.demanded'
      | 'deposit.paid'
      | 'annexure.acknowledged'
      | 'inspection.finalized'
      | 'deposit.settled';
    const validEvents = new Set([
      'deposit.demanded',
      'deposit.paid',
      'annexure.acknowledged',
      'inspection.finalized',
      'deposit.settled',
    ]);
    const safeEvent = validEvents.has(eventType) ? eventType : 'deposit.settled';
    const state = await ensureDemoDatasetLoaded();
    const depositId = typeof req.query.depositId === 'string' ? req.query.depositId : undefined;
    const deposit =
      (depositId ? state.deposits.find((d) => d.id === depositId) : undefined) ||
      state.deposits.find((d) => d.status === 'partially_returned') ||
      state.deposits[0];
    const annexure = state.annexureLinks.find((a) => a.propertyId === deposit?.propertyId);
    res.json(
      buildPartnerWebhookPreview({
        eventType: safeEvent,
        propertyId: deposit?.propertyId || 'PROP-001',
        leaseReference: deposit?.leaseReference || 'AGR-GGM-2026-0142',
        partnerName: annexure?.partnerName || 'RentAgree eSign API',
        deposit,
        annexureId: annexure?.id,
      }),
    );
  });
}
