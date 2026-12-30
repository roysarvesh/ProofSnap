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
  computeRentReceiptHash,
  roleCanManageRent,
} from '../rent/rentPayoutStore';
import {
  maskBankAccountNumber,
  type PayoutAccount,
  type RentTransaction,
} from '../../src/types/domain';

const UPI_REGEX = /^[a-zA-Z0-9._-]{2,64}@[a-zA-Z0-9.-]{2,32}$/;
const IFSC_REGEX = /^[A-Z]{4}0[A-Z0-9]{6}$/;
const IBAN_REGEX = /^[A-Z]{2}[0-9]{2}[A-Z0-9]{10,30}$/;
const SWIFT_REGEX = /^[A-Z]{6}[A-Z0-9]{2}([A-Z0-9]{3})?$/;
const GLOBAL_CURRENCY_ENUM = z.enum(['USD', 'EUR', 'GBP', 'INR', 'AED', 'SGD', 'AUD', 'CAD']);
const GLOBAL_PAYMENT_RAIL_ENUM = z.enum([
  'stripe',
  'upi',
  'upi_qr',
  'credit_card',
  'debit_card',
  'bank_transfer',
  'imps_neft',
  'iban_sepa',
  'swift_wire',
]);

function maskIbanValue(raw: string): { masked: string; last4: string } {
  const clean = raw.replace(/\s+/g, '').toUpperCase();
  const prefix = clean.slice(0, 4);
  const last4 = clean.slice(-4);
  return { masked: `${prefix} •••• •••• ${last4}`, last4 };
}

const PayoutAccountUpsertSchema = z
  .object({
    propertyId: z.string().min(1).max(64),
    accountHolderName: z.string().trim().min(2).max(120),
    upiId: z
      .string()
      .trim()
      .max(100)
      .optional()
      .transform((v) => (v && v.length > 0 ? v : undefined)),
    bankName: z
      .string()
      .trim()
      .max(120)
      .optional()
      .transform((v) => (v && v.length > 0 ? v : undefined)),
    accountNumber: z
      .string()
      .trim()
      .max(24)
      .optional()
      .transform((v) => (v && v.length > 0 ? v.replace(/\s+/g, '') : undefined)),
    ifscCode: z
      .string()
      .trim()
      .max(16)
      .optional()
      .transform((v) => (v && v.length > 0 ? v.toUpperCase() : undefined)),
    ibanNumber: z
      .string()
      .trim()
      .max(40)
      .optional()
      .transform((v) => (v && v.length > 0 ? v.replace(/\s+/g, '').toUpperCase() : undefined)),
    swiftBic: z
      .string()
      .trim()
      .max(16)
      .optional()
      .transform((v) => (v && v.length > 0 ? v.replace(/\s+/g, '').toUpperCase() : undefined)),
    routingNumber: z
      .string()
      .trim()
      .max(20)
      .optional()
      .transform((v) => (v && v.length > 0 ? v.replace(/\s+/g, '') : undefined)),
    countryCode: z
      .string()
      .trim()
      .max(3)
      .optional()
      .transform((v) => (v && v.length > 0 ? v.toUpperCase() : undefined)),
    currency: GLOBAL_CURRENCY_ENUM.optional(),
    accountType: z.enum(['savings', 'current']).default('savings'),
    preferredMethod: z
      .enum(['stripe', 'upi', 'bank_transfer', 'iban_sepa', 'swift_wire'])
      .default('stripe'),
  })
  .superRefine((val, ctx) => {
    const hasUpi = Boolean(val.upiId);
    const hasLocalBank = Boolean(val.accountNumber || val.ifscCode || val.routingNumber);
    const hasIntlBank = Boolean(val.ibanNumber || val.swiftBic);
    const isStripePreferred = val.preferredMethod === 'stripe';

    if (!hasUpi && !hasLocalBank && !hasIntlBank && !isStripePreferred) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Provide at least a Stripe rail, IBAN/SWIFT, UPI ID, or Bank Account details.',
      });
    }
    if (val.upiId && !UPI_REGEX.test(val.upiId)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['upiId'],
        message: 'Enter a valid UPI ID (e.g. name@okhdfcbank).',
      });
    }
    if (val.ibanNumber && !IBAN_REGEX.test(val.ibanNumber)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['ibanNumber'],
        message: 'Enter a valid IBAN (e.g. DE89370400440532013000 or GB29NWBK60161331926819).',
      });
    }
    if (val.swiftBic && !SWIFT_REGEX.test(val.swiftBic)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['swiftBic'],
        message: 'Enter a valid 8- or 11-character SWIFT/BIC code (e.g. CHASUS33 or BARCGB22).',
      });
    }
    if (val.accountNumber && !/^\d{6,18}$/.test(val.accountNumber)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['accountNumber'],
        message: 'Bank account number must be 6 to 18 digits.',
      });
    }
    if (val.ifscCode && !IFSC_REGEX.test(val.ifscCode)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['ifscCode'],
        message: 'Enter a valid 11-character IFSC code (e.g. HDFC0001245).',
      });
    }
    if (hasLocalBank && !val.bankName) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['bankName'],
        message: 'Bank name is required when adding a bank account.',
      });
    }
  });

const CreateRentTxSchema = z.object({
  propertyId: z.string().min(1).max(64),
  direction: z.enum(['tenant_to_owner', 'owner_to_tenant']),
  category: z.enum([
    'monthly_rent',
    'maintenance',
    'utility_bill',
    'rent_refund',
    'advance_return',
    'deposit_balance_return',
    'repair_reimbursement',
  ]),
  billingPeriod: z.string().trim().min(2).max(40),
  currency: GLOBAL_CURRENCY_ENUM.default('USD'),
  amountDue: z.number().positive().max(100_000_000),
  lateFee: z.number().nonnegative().max(10_000_000).default(0),
  dueDate: z.string().max(64).optional(),
  paymentMethod: GLOBAL_PAYMENT_RAIL_ENUM.optional(),
  utrReference: z.string().trim().max(120).optional(),
  notes: z.string().trim().max(1200).optional(),
});

const PayRentTxSchema = z.object({
  amountPaid: z.number().positive().max(100_000_000),
  paymentMethod: GLOBAL_PAYMENT_RAIL_ENUM,
  utrReference: z.string().trim().min(4).max(120),
  notes: z.string().trim().max(1200).optional(),
});

export function registerRentPayoutRoutes(router: express.Router): void {
  // ------------------------------------------------------------------
  // PAYOUT ACCOUNTS (UPI ID + MASKED BANK ACCOUNT FOR TENANT & OWNER)
  // ------------------------------------------------------------------
  router.get('/v1/payout-accounts', requireAuthOrDemo, async (req, res) => {
    if (!isWorkspaceStoreUser(req.authUser)) {
      res.status(403).json({ error: 'Demo or Admin session required for payout store.' });
      return;
    }
    const state = await ensureDemoDatasetLoaded();
    const allowedPropIds = new Set(
      state.properties.filter((p) => canAccessWorkspaceProperty(p, req.authUser)).map((p) => p.id),
    );
    res.json(state.payoutAccounts.filter((a) => allowedPropIds.has(a.propertyId)));
  });

  router.post('/v1/payout-accounts', requireAuthOrDemo, async (req, res) => {
    if (!isWorkspaceStoreUser(req.authUser)) {
      res.status(403).json({ error: 'Demo or Admin session required for payout store.' });
      return;
    }
    const parsed = PayoutAccountUpsertSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Invalid UPI ID or bank account details.',
      });
      return;
    }

    const state = await ensureDemoDatasetLoaded();
    const property = state.properties.find((p) => p.id === parsed.data.propertyId);
    if (!property || !canAccessWorkspaceProperty(property, req.authUser)) {
      res.status(403).json({ error: 'Access denied for this property.' });
      return;
    }

    const now = new Date().toISOString();
    const maskedBank = parsed.data.accountNumber
      ? maskBankAccountNumber(parsed.data.accountNumber)
      : null;
    const maskedIban = parsed.data.ibanNumber ? maskIbanValue(parsed.data.ibanNumber) : null;

    const existingIdx = state.payoutAccounts.findIndex(
      (a) => a.propertyId === property.id && a.userId === req.authUser!.uid,
    );

    const role: PayoutAccount['role'] =
      req.authUser.role === 'tenant'
        ? 'tenant'
        : req.authUser.role === 'property_manager'
          ? 'property_manager'
          : 'landlord';

    const record: PayoutAccount = {
      id:
        existingIdx >= 0
          ? state.payoutAccounts[existingIdx].id
          : `PAY-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
      userId: req.authUser.uid,
      propertyId: property.id,
      ownerId: property.ownerId,
      participantIds: property.participantIds,
      role,
      accountHolderName: parsed.data.accountHolderName,
      upiId: parsed.data.upiId,
      bankName: parsed.data.bankName,
      accountNumberMasked: maskedBank?.masked,
      accountLast4: maskedBank?.last4 || maskedIban?.last4,
      ifscCode: parsed.data.ifscCode,
      ibanMasked: maskedIban?.masked,
      swiftBic: parsed.data.swiftBic,
      routingNumber: parsed.data.routingNumber,
      countryCode: parsed.data.countryCode,
      currency: parsed.data.currency,
      accountType: maskedBank ? parsed.data.accountType : undefined,
      preferredMethod: parsed.data.preferredMethod,
      verified: true,
      isDemo: true,
      demoLabel: 'DEMO DATA',
      createdAt: existingIdx >= 0 ? state.payoutAccounts[existingIdx].createdAt : now,
      updatedAt: now,
    };

    if (existingIdx >= 0) {
      state.payoutAccounts[existingIdx] = record;
    } else {
      state.payoutAccounts.unshift(record);
    }

    const railSummaryParts = [
      record.preferredMethod === 'stripe' ? 'Stripe Global' : '',
      record.ibanMasked ? `IBAN ${record.ibanMasked}` : '',
      record.swiftBic ? `SWIFT ${record.swiftBic}` : '',
      record.upiId ? `UPI ${record.upiId}` : '',
      record.accountNumberMasked ? `${record.bankName || 'Bank'} ${record.accountNumberMasked}` : '',
    ].filter(Boolean);

    createHashChainedEvent(state.auditLogs, {
      propertyId: property.id,
      ownerId: property.ownerId,
      actorUid: req.authUser.uid,
      actorName: req.authUser.name,
      actorRole: req.authUser.role,
      participantIds: property.participantIds,
      action: 'PAYOUT_ACCOUNT_SAVED',
      entityType: 'payout_account',
      entityId: record.id,
      summary: `${req.authUser.name} (${role}) updated global payout rails for ${property.name}: ${railSummaryParts.join(' · ')}.`,
      serverTimestamp: now,
    });

    persistDemoStore(state);
    res.status(existingIdx >= 0 ? 200 : 201).json(record);
  });

  // ------------------------------------------------------------------
  // RENT PAYMENTS & OWNER-TO-TENANT MONEY RETURNS LEDGER
  // ------------------------------------------------------------------
  router.get('/v1/rent/transactions', requireAuthOrDemo, async (req, res) => {
    if (!isWorkspaceStoreUser(req.authUser)) {
      res.status(403).json({ error: 'Demo or Admin session required for rent store.' });
      return;
    }
    const state = await ensureDemoDatasetLoaded();
    const allowedPropIds = new Set(
      state.properties.filter((p) => canAccessWorkspaceProperty(p, req.authUser)).map((p) => p.id),
    );
    res.json(state.rentTransactions.filter((t) => allowedPropIds.has(t.propertyId)));
  });

  router.post('/v1/rent/transactions', requireAuthOrDemo, async (req, res) => {
    if (!isWorkspaceStoreUser(req.authUser)) {
      res.status(403).json({ error: 'Demo or Admin session required for rent store.' });
      return;
    }
    const parsed = CreateRentTxSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Invalid rent or refund transaction details.',
      });
      return;
    }

    const state = await ensureDemoDatasetLoaded();
    const property = state.properties.find((p) => p.id === parsed.data.propertyId);
    if (!property || !canAccessWorkspaceProperty(property, req.authUser)) {
      res.status(403).json({ error: 'Access denied for this property.' });
      return;
    }

    const actorRole = req.authUser.role || 'tenant';
    const actorName = req.authUser.name || 'User';
    const isOwnerOrManager = roleCanManageRent(actorRole);
    if (parsed.data.direction === 'owner_to_tenant' && !isOwnerOrManager) {
      res.status(403).json({
        error: 'Only landlords or property managers can initiate a money return to a tenant.',
      });
      return;
    }

    if (parsed.data.direction === 'owner_to_tenant') {
      if (!parsed.data.utrReference || parsed.data.utrReference.length < 4) {
        res.status(400).json({
          error: 'Enter the UPI / IMPS / NEFT transaction reference (UTR) for the money return.',
        });
        return;
      }
    }

    const now = new Date().toISOString();
    const txId = `RENT-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

    const ownerAccount = state.payoutAccounts.find(
      (a) => a.propertyId === property.id && (a.role === 'landlord' || a.role === 'property_manager'),
    );
    const tenantAccount = state.payoutAccounts.find(
      (a) => a.propertyId === property.id && a.role === 'tenant',
    );

    const isOwnerReturn = parsed.data.direction === 'owner_to_tenant';
    const isDirectTenantPay = !isOwnerReturn && !isOwnerOrManager && Boolean(parsed.data.utrReference);

    const targetAccount = isOwnerReturn ? tenantAccount : ownerAccount;
    const paidNow = isOwnerReturn || isDirectTenantPay;
    const amountPaid = paidNow ? parsed.data.amountDue + parsed.data.lateFee : 0;

    const status: RentTransaction['status'] = isOwnerReturn
      ? 'payment_submitted'
      : isDirectTenantPay
        ? 'payment_submitted'
        : 'due';

    const tx: RentTransaction = {
      id: txId,
      propertyId: property.id,
      ownerId: property.ownerId,
      participantIds: property.participantIds,
      direction: parsed.data.direction,
      category: parsed.data.category,
      billingPeriod: parsed.data.billingPeriod,
      payerUid: isOwnerReturn ? req.authUser.uid : property.tenantIds[0] || req.authUser.uid,
      payerName: isOwnerReturn
        ? property.landlordName || actorName
        : property.tenantName || actorName,
      payeeUid: isOwnerReturn ? property.tenantIds[0] : property.ownerId,
      payeeName: isOwnerReturn
        ? property.tenantName || 'Tenant'
        : property.landlordName || 'Landlord',
      currency: parsed.data.currency,
      amountDue: parsed.data.amountDue,
      amountPaid,
      lateFee: parsed.data.lateFee,
      status,
      paymentMethod: paidNow ? parsed.data.paymentMethod || targetAccount?.preferredMethod || 'upi' : undefined,
      targetUpiId: targetAccount?.upiId,
      targetBankMasked: targetAccount?.accountNumberMasked,
      targetIfsc: targetAccount?.ifscCode,
      utrReference: paidNow ? parsed.data.utrReference : undefined,
      receiptHash: paidNow
        ? computeRentReceiptHash({
            id: txId,
            propertyId: property.id,
            direction: parsed.data.direction,
            billingPeriod: parsed.data.billingPeriod,
            amountPaid,
            utrReference: parsed.data.utrReference,
            paidAt: now,
          })
        : undefined,
      dueDate: parsed.data.dueDate,
      paidAt: paidNow ? now : undefined,
      notes: parsed.data.notes,
      isDemo: true,
      demoLabel: 'DEMO DATA',
      createdAt: now,
      updatedAt: now,
    };

    state.rentTransactions.unshift(tx);

    createHashChainedEvent(state.auditLogs, {
      propertyId: property.id,
      ownerId: property.ownerId,
      actorUid: req.authUser.uid,
      actorName: req.authUser.name,
      actorRole: req.authUser.role,
      participantIds: property.participantIds,
      action: isOwnerReturn
        ? 'OWNER_RETURN_RECORDED'
        : isDirectTenantPay
          ? 'RENT_PAYMENT_SUBMITTED'
          : 'RENT_DEMAND_ISSUED',
      entityType: 'rent_transaction',
      entityId: tx.id,
      summary: isOwnerReturn
        ? `Owner recorded ${tx.currency} ${tx.amountPaid.toLocaleString('en-IN')} return (${tx.category}) to ${tx.payeeName} for ${property.name} (UTR ${tx.utrReference}).`
        : `Created ${tx.billingPeriod} rent entry (${tx.currency} ${tx.amountDue.toLocaleString('en-IN')}) for ${property.name}.`,
      serverTimestamp: now,
    });

    persistDemoStore(state);
    res.status(201).json(tx);
  });

  // Record tenant payment against a due/overdue rent transaction
  router.post('/v1/rent/transactions/:txId/pay', requireAuthOrDemo, async (req, res) => {
    if (!isWorkspaceStoreUser(req.authUser)) {
      res.status(403).json({ error: 'Demo or Admin session required for rent store.' });
      return;
    }
    const parsed = PayRentTxSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Enter a valid payment amount, method, and UTR reference.',
      });
      return;
    }

    const state = await ensureDemoDatasetLoaded();
    const tx = state.rentTransactions.find((item) => item.id === req.params.txId);
    if (!tx) {
      res.status(404).json({ error: 'Rent transaction not found.' });
      return;
    }
    const property = state.properties.find((p) => p.id === tx.propertyId);
    if (!property || !canAccessWorkspaceProperty(property, req.authUser)) {
      res.status(403).json({ error: 'Access denied for this rent transaction.' });
      return;
    }
    if (tx.direction !== 'tenant_to_owner') {
      res.status(400).json({ error: 'Only tenant-to-owner rent items can be settled via this action.' });
      return;
    }

    const now = new Date().toISOString();
    const ownerAccount = state.payoutAccounts.find(
      (a) => a.propertyId === property.id && (a.role === 'landlord' || a.role === 'property_manager'),
    );
    const isOwnerRecording = roleCanManageRent(req.authUser.role || 'tenant');

    tx.amountPaid = parsed.data.amountPaid;
    tx.paymentMethod = parsed.data.paymentMethod;
    tx.utrReference = parsed.data.utrReference;
    tx.targetUpiId = ownerAccount?.upiId || tx.targetUpiId;
    tx.targetBankMasked = ownerAccount?.accountNumberMasked || tx.targetBankMasked;
    tx.targetIfsc = ownerAccount?.ifscCode || tx.targetIfsc;
    tx.paidAt = now;
    tx.status = isOwnerRecording ? 'verified' : 'payment_submitted';
    if (isOwnerRecording) {
      tx.verifiedByUid = req.authUser.uid;
      tx.verifiedByName = req.authUser.name;
      tx.verifiedAt = now;
    }
    if (parsed.data.notes) {
      tx.notes = parsed.data.notes;
    }
    tx.receiptHash = computeRentReceiptHash({
      id: tx.id,
      propertyId: tx.propertyId,
      direction: tx.direction,
      billingPeriod: tx.billingPeriod,
      amountPaid: tx.amountPaid,
      utrReference: tx.utrReference,
      paidAt: now,
    });
    tx.updatedAt = now;

    createHashChainedEvent(state.auditLogs, {
      propertyId: property.id,
      ownerId: property.ownerId,
      actorUid: req.authUser.uid,
      actorName: req.authUser.name,
      actorRole: req.authUser.role,
      participantIds: property.participantIds,
      action: isOwnerRecording ? 'RENT_PAYMENT_VERIFIED' : 'RENT_PAYMENT_SUBMITTED',
      entityType: 'rent_transaction',
      entityId: tx.id,
      summary: `Recorded ${tx.currency} ${tx.amountPaid.toLocaleString('en-IN')} payment for ${tx.billingPeriod} via ${tx.paymentMethod} (UTR ${tx.utrReference}).`,
      serverTimestamp: now,
    });

    persistDemoStore(state);
    res.json(tx);
  });

  // Verify received rent (Owner) OR acknowledge received refund (Tenant)
  router.post('/v1/rent/transactions/:txId/verify', requireAuthOrDemo, async (req, res) => {
    if (!isWorkspaceStoreUser(req.authUser)) {
      res.status(403).json({ error: 'Demo or Admin session required for rent store.' });
      return;
    }
    const state = await ensureDemoDatasetLoaded();
    const tx = state.rentTransactions.find((item) => item.id === req.params.txId);
    if (!tx) {
      res.status(404).json({ error: 'Rent transaction not found.' });
      return;
    }
    const property = state.properties.find((p) => p.id === tx.propertyId);
    if (!property || !canAccessWorkspaceProperty(property, req.authUser)) {
      res.status(403).json({ error: 'Access denied for this rent transaction.' });
      return;
    }

    const now = new Date().toISOString();
    const isOwnerOrManager = roleCanManageRent(req.authUser.role || 'tenant');

    if (tx.direction === 'tenant_to_owner') {
      if (!isOwnerOrManager) {
        res.status(403).json({ error: 'Only the landlord or property manager can verify received rent.' });
        return;
      }
      if (tx.amountPaid <= 0) {
        res.status(400).json({ error: 'No payment has been submitted against this rent bill yet.' });
        return;
      }
      tx.status = 'verified';
      tx.verifiedByUid = req.authUser.uid;
      tx.verifiedByName = req.authUser.name;
      tx.verifiedAt = now;
      tx.updatedAt = now;

      createHashChainedEvent(state.auditLogs, {
        propertyId: property.id,
        ownerId: property.ownerId,
        actorUid: req.authUser.uid,
        actorName: req.authUser.name,
        actorRole: req.authUser.role,
        participantIds: property.participantIds,
        action: 'RENT_PAYMENT_VERIFIED',
        entityType: 'rent_transaction',
        entityId: tx.id,
        summary: `${req.authUser.name} verified ${tx.currency} ${tx.amountPaid.toLocaleString('en-IN')} rent receipt for ${tx.billingPeriod}.`,
        serverTimestamp: now,
      });
    } else {
      // owner_to_tenant return: tenant acknowledges receipt (or admin/owner finalizes if offline)
      if (req.authUser.role !== 'tenant' && req.authUser.role !== 'admin') {
        res.status(403).json({ error: 'Only the tenant can acknowledge receipt of an owner money return.' });
        return;
      }
      tx.status = 'returned';
      tx.verifiedByUid = req.authUser.uid;
      tx.verifiedByName = req.authUser.name;
      tx.verifiedAt = now;
      tx.updatedAt = now;

      createHashChainedEvent(state.auditLogs, {
        propertyId: property.id,
        ownerId: property.ownerId,
        actorUid: req.authUser.uid,
        actorName: req.authUser.name,
        actorRole: req.authUser.role,
        participantIds: property.participantIds,
        action: 'OWNER_RETURN_ACKNOWLEDGED',
        entityType: 'rent_transaction',
        entityId: tx.id,
        summary: `${req.authUser.name} acknowledged receipt of ${tx.currency} ${tx.amountPaid.toLocaleString('en-IN')} return from owner (UTR ${tx.utrReference || 'recorded'}).`,
        serverTimestamp: now,
      });
    }

    persistDemoStore(state);
    res.json(tx);
  });
}
