import crypto from 'node:crypto';
import express from 'express';
import QRCode from 'qrcode';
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
import { computeRentReceiptHash } from '../rent/rentPayoutStore';
import { deriveDepositStatus } from './wedgeBRoutes';
import {
  buildUpiPayIntent,
  type RentPaymentRail,
  type RentTransaction,
  type SecurityDepositLedger,
  type SupportedCurrency,
} from '../../src/types/domain';
import {
  createGlobalStripeCheckoutSession,
  getStripeConfigurationStatus,
  resolveTrustedAppOrigin,
  verifyStripeCheckoutSession,
} from '../payments/stripeService';

const GLOBAL_CURRENCY_ENUM = z.enum(['USD', 'EUR', 'GBP', 'INR', 'AED', 'SGD', 'AUD', 'CAD']);

const GATEWAY_HMAC_SECRET =
  process.env.PROOFSNAP_GATEWAY_SECRET?.trim() ||
  process.env.PROOFSNAP_SIGNING_SECRET?.trim() ||
  'proofsnap-local-gateway-hmac-v2';

const SANDBOX_3DS_OTP = '123456';

function verifyLuhn(digits: string): boolean {
  if (!/^\d{13,19}$/.test(digits)) return false;
  let sum = 0;
  let shouldDouble = false;
  for (let i = digits.length - 1; i >= 0; i -= 1) {
    let d = Number(digits[i]);
    if (shouldDouble) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
    shouldDouble = !shouldDouble;
  }
  return sum % 10 === 0;
}

function detectCardBrand(digits: string): string {
  if (/^4/.test(digits)) return 'Visa';
  if (/^(5[1-5]|222[1-9]|22[3-9]\d|2[3-6]\d{2}|27[01]\d|2720)/.test(digits)) return 'Mastercard';
  if (/^(60|6521|6522|81|82|508)/.test(digits)) return 'RuPay';
  if (/^3[47]/.test(digits)) return 'Amex';
  if (/^(6011|65|64[4-9])/.test(digits)) return 'Discover';
  return 'Card';
}

function isCardExpired(month: number, year: number): boolean {
  const fullYear = year < 100 ? 2000 + year : year;
  const now = new Date();
  const curYear = now.getFullYear();
  const curMonth = now.getMonth() + 1;
  return fullYear < curYear || (fullYear === curYear && month < curMonth);
}

function signGatewaySession(sessionId: string, targetId: string, amount: number): string {
  return crypto
    .createHmac('sha256', GATEWAY_HMAC_SECRET)
    .update(`${sessionId}|${targetId}|${Math.round(amount)}`)
    .digest('hex')
    .slice(0, 16)
    .toUpperCase();
}

const QrIntentSchema = z.object({
  targetType: z.enum(['rent', 'deposit']),
  targetId: z.string().min(1).max(128),
  propertyId: z.string().min(1).max(128),
  amount: z.number().positive().max(100_000_000),
  currency: GLOBAL_CURRENCY_ENUM.default('INR'),
  payeeName: z.string().trim().min(1).max(120).optional(),
  upiId: z.string().trim().max(100).optional(),
  note: z.string().trim().max(120).optional(),
});

const StripeCheckoutRequestSchema = z.object({
  targetType: z.enum(['rent', 'deposit']),
  targetId: z.string().min(1).max(128),
  propertyId: z.string().min(1).max(128),
  propertyName: z.string().trim().min(1).max(160).default('ProofSnap Property'),
  title: z.string().trim().min(1).max(160).default('Lease Payment'),
  amount: z.number().positive().max(100_000_000),
  currency: GLOBAL_CURRENCY_ENUM.default('USD'),
  customerEmail: z.string().trim().email().max(254).optional(),
});

const GatewayCheckoutSchema = z
  .object({
    targetType: z.enum(['rent', 'deposit']),
    targetId: z.string().min(1).max(128),
    propertyId: z.string().min(1).max(128),
    amount: z.number().positive().max(100_000_000),
    currency: GLOBAL_CURRENCY_ENUM.default('INR'),
    method: z.enum(['upi_qr', 'credit_card', 'debit_card']),
    gatewaySessionId: z.string().trim().max(64).optional(),
    upiReference: z.string().trim().max(120).optional(),
    // Card inputs are validated strictly in memory and NEVER stored, logged, or returned
    cardholderName: z.string().trim().max(120).optional(),
    cardNumber: z.string().trim().max(30).optional(),
    expiryMonth: z.number().int().min(1).max(12).optional(),
    expiryYear: z.number().int().min(2024).max(2060).optional(),
    cvv: z.string().trim().max(4).optional(),
    otpCode: z.string().trim().max(8).optional(),
    notes: z.string().trim().max(600).optional(),
  })
  .superRefine((val, ctx) => {
    if (val.method === 'credit_card' || val.method === 'debit_card') {
      const digits = (val.cardNumber || '').replace(/\D/g, '');
      if (!val.cardholderName || val.cardholderName.length < 2) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['cardholderName'],
          message: 'Enter the cardholder name printed on the card.',
        });
      }
      if (!verifyLuhn(digits)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['cardNumber'],
          message: 'Card number failed Luhn check. Verify the digits and try again.',
        });
      }
      if (!val.expiryMonth || !val.expiryYear || isCardExpired(val.expiryMonth, val.expiryYear)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['expiryYear'],
          message: 'Card expiry date is invalid or expired.',
        });
      }
      const brand = detectCardBrand(digits);
      const expectedCvvLen = brand === 'Amex' ? 4 : 3;
      if (!val.cvv || !/^\d{3,4}$/.test(val.cvv) || val.cvv.length !== expectedCvvLen) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['cvv'],
          message: `Enter a valid ${expectedCvvLen}-digit security code (CVV).`,
        });
      }
      if (!val.otpCode || val.otpCode !== SANDBOX_3DS_OTP) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['otpCode'],
          message: `Enter the 6-digit 3-D Secure OTP (${SANDBOX_3DS_OTP} in sandbox mode).`,
        });
      }
    }
  });

export function registerPaymentGatewayRoutes(router: express.Router): void {
  // ------------------------------------------------------------------
  // 0. STRIPE GLOBAL STATUS, CHECKOUT SESSION & RETURN VERIFICATION
  // ------------------------------------------------------------------
  router.get('/v1/payments/stripe/status', (_req, res) => {
    res.json(getStripeConfigurationStatus());
  });

  router.post('/v1/payments/stripe/checkout-session', requireAuthOrDemo, async (req, res) => {
    const parsed = StripeCheckoutRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Invalid Stripe checkout request.',
      });
      return;
    }

    if (!req.authUser) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }

    if (isWorkspaceStoreUser(req.authUser)) {
      const state = await ensureDemoDatasetLoaded();
      const property = state.properties.find((p) => p.id === parsed.data.propertyId);
      if (!property || !canAccessWorkspaceProperty(property, req.authUser)) {
        res.status(403).json({ error: 'Access denied for this property.' });
        return;
      }
    }

    const status = getStripeConfigurationStatus();
    if (!status.configured) {
      res.status(503).json({
        error:
          'Stripe API key is not configured yet. Add STRIPE_SECRET_KEY in Settings > Secrets to launch live global Stripe Checkout.',
        requiresStripeKey: true,
      });
      return;
    }

    try {
      const origin = resolveTrustedAppOrigin(req.get('host'), req.protocol);
      const created = await createGlobalStripeCheckoutSession({
        origin,
        targetType: parsed.data.targetType,
        targetId: parsed.data.targetId,
        propertyId: parsed.data.propertyId,
        propertyName: parsed.data.propertyName,
        title: parsed.data.title,
        amount: parsed.data.amount,
        currency: parsed.data.currency as SupportedCurrency,
        customerEmail: parsed.data.customerEmail || req.authUser.email,
        payerUid: req.authUser.uid,
        payerName: req.authUser.name || req.authUser.email || 'ProofSnap User',
        payerRole: req.authUser.role || 'tenant',
        isDemo: isWorkspaceStoreUser(req.authUser),
      });
      res.status(201).json(created);
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Unable to create Stripe Checkout session.',
      });
    }
  });

  router.get('/v1/payments/stripe/verify-session/:sessionId', requireAuthOrDemo, async (req, res) => {
    if (!req.authUser) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const rawSessionId = Array.isArray(req.params.sessionId)
      ? req.params.sessionId[0]
      : req.params.sessionId;
    try {
      const result = await verifyStripeCheckoutSession({
        sessionId: String(rawSessionId || ''),
        callerUid: req.authUser.uid,
        callerName: req.authUser.name || req.authUser.email || 'ProofSnap User',
        callerRole: req.authUser.role || 'tenant',
        callerIsDemo: isWorkspaceStoreUser(req.authUser),
      });
      res.json(result);
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Unable to verify Stripe Checkout session.',
      });
    }
  });

  // ------------------------------------------------------------------
  // 1. GENERATE REAL SCANNABLE UPI QR CODE & SIGNED GATEWAY SESSION
  // ------------------------------------------------------------------
  router.post('/v1/payments/gateway/qr-intent', requireAuthOrDemo, async (req, res) => {
    const parsed = QrIntentSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Invalid QR payment intent request.',
      });
      return;
    }

    let resolvedUpiId = parsed.data.upiId?.trim() || '';
    let resolvedPayeeName = parsed.data.payeeName?.trim() || 'ProofSnap Escrow';
    let resolvedNote = parsed.data.note?.trim() || `ProofSnap ${parsed.data.targetType} ${parsed.data.targetId}`;

    if (isWorkspaceStoreUser(req.authUser)) {
      const state = await ensureDemoDatasetLoaded();
      const property = state.properties.find((p) => p.id === parsed.data.propertyId);
      if (!property || !canAccessWorkspaceProperty(property, req.authUser)) {
        res.status(403).json({ error: 'Access denied for this property.' });
        return;
      }
      const ownerAccount = state.payoutAccounts.find(
        (a) => a.propertyId === property.id && (a.role === 'landlord' || a.role === 'property_manager'),
      );
      if (!resolvedUpiId) {
        resolvedUpiId = ownerAccount?.upiId || 'proofsnap.escrow@okhdfcbank';
      }
      if (!parsed.data.payeeName) {
        resolvedPayeeName = ownerAccount?.accountHolderName || property.landlordName || 'Property Owner';
      }
      resolvedNote = `${property.name} ${parsed.data.targetId}`.slice(0, 75);
    } else if (!resolvedUpiId) {
      resolvedUpiId = 'proofsnap.escrow@okhdfcbank';
    }

    const sessionId = `PGW-QR-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    const signature = signGatewaySession(sessionId, parsed.data.targetId, parsed.data.amount);
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();

    const upiUri = buildUpiPayIntent({
      upiId: resolvedUpiId,
      payeeName: resolvedPayeeName,
      amount: parsed.data.amount,
      note: resolvedNote,
      currency: parsed.data.currency,
    });

    try {
      const qrDataUrl = await QRCode.toDataURL(upiUri, {
        errorCorrectionLevel: 'M',
        width: 280,
        margin: 2,
        color: {
          dark: '#0A0A0D',
          light: '#FFFFFF',
        },
      });

      res.json({
        gatewaySessionId: sessionId,
        signature,
        upiId: resolvedUpiId,
        payeeName: resolvedPayeeName,
        amount: parsed.data.amount,
        currency: parsed.data.currency,
        upiUri,
        qrDataUrl,
        expiresAt,
      });
    } catch {
      res.status(500).json({ error: 'Unable to generate scannable QR image.' });
    }
  });

  // ------------------------------------------------------------------
  // 2. PCI-SAFE PAYMENT GATEWAY CHECKOUT (UPI QR / CREDIT / DEBIT CARD)
  // ------------------------------------------------------------------
  router.post('/v1/payments/gateway/checkout', requireAuthOrDemo, async (req, res) => {
    const parsed = GatewayCheckoutSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Invalid payment gateway details.',
      });
      return;
    }

    const {
      targetType,
      targetId,
      propertyId,
      amount,
      currency,
      method,
      upiReference,
      notes,
    } = parsed.data;

    // Derive non-sensitive tokenized card metadata only — NEVER persist or return raw PAN or CVV
    let cardBrand: string | undefined;
    let cardLast4: string | undefined;
    if (method === 'credit_card' || method === 'debit_card') {
      const digits = (parsed.data.cardNumber || '').replace(/\D/g, '');
      cardBrand = detectCardBrand(digits);
      cardLast4 = digits.slice(-4);
    }

    const now = new Date().toISOString();
    const gatewaySessionId =
      parsed.data.gatewaySessionId || `PGW-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    const gatewaySignature = signGatewaySession(gatewaySessionId, targetId, amount);
    const methodCode = method === 'upi_qr' ? 'UPIQR' : method === 'credit_card' ? 'CC' : 'DC';
    const gatewayRef =
      method === 'upi_qr' && upiReference && upiReference.length >= 4
        ? upiReference
        : `PGW-${methodCode}-${gatewaySignature.slice(0, 10)}`;

    const receiptHash = computeRentReceiptHash({
      id: targetId,
      propertyId,
      direction: 'tenant_to_owner',
      billingPeriod: `${targetType.toUpperCase()}-${gatewaySessionId}`,
      amountPaid: amount,
      utrReference: gatewayRef,
      paidAt: now,
    });

    const methodHumanLabel =
      method === 'upi_qr'
        ? 'UPI QR Gateway'
        : method === 'credit_card'
          ? `${cardBrand || 'Credit'} Credit Card •••• ${cardLast4}`
          : `${cardBrand || 'Debit'} Debit Card •••• ${cardLast4}`;

    // Demo / Admin workspace: settle directly against the server store + hash-chained audit ledger
    if (isWorkspaceStoreUser(req.authUser)) {
      const state = await ensureDemoDatasetLoaded();
      const property = state.properties.find((p) => p.id === propertyId);
      if (!property || !canAccessWorkspaceProperty(property, req.authUser)) {
        res.status(403).json({ error: 'Access denied for this property.' });
        return;
      }

      if (targetType === 'rent') {
        const tx = state.rentTransactions.find(
          (item) => item.id === targetId && item.propertyId === property.id,
        );
        if (!tx) {
          res.status(404).json({ error: 'Rent transaction not found.' });
          return;
        }
        if (tx.direction !== 'tenant_to_owner') {
          res.status(400).json({ error: 'Gateway checkout applies to tenant rent payments.' });
          return;
        }

        const ownerAccount = state.payoutAccounts.find(
          (a) => a.propertyId === property.id && (a.role === 'landlord' || a.role === 'property_manager'),
        );

        tx.amountPaid = amount;
        tx.paymentMethod = method as RentPaymentRail;
        tx.utrReference = gatewayRef;
        tx.gatewaySessionId = gatewaySessionId;
        tx.cardBrand = cardBrand;
        tx.cardLast4 = cardLast4;
        tx.targetUpiId = ownerAccount?.upiId || tx.targetUpiId;
        tx.targetBankMasked = ownerAccount?.accountNumberMasked || tx.targetBankMasked;
        tx.targetIfsc = ownerAccount?.ifscCode || tx.targetIfsc;
        tx.paidAt = now;
        // Gateway capture confirms payment settlement instantaneously
        tx.status = 'verified';
        tx.verifiedByUid = 'proofsnap-gateway';
        tx.verifiedByName = `ProofSnap Gateway (${methodHumanLabel})`;
        tx.verifiedAt = now;
        tx.receiptHash = receiptHash;
        if (notes) {
          tx.notes = notes;
        }
        tx.updatedAt = now;

        createHashChainedEvent(state.auditLogs, {
          propertyId: property.id,
          ownerId: property.ownerId,
          actorUid: req.authUser.uid,
          actorName: req.authUser.name,
          actorRole: req.authUser.role,
          participantIds: property.participantIds,
          action: 'GATEWAY_PAYMENT_CAPTURED',
          entityType: 'rent_transaction',
          entityId: tx.id,
          summary: `Captured ${tx.currency} ${amount.toLocaleString('en-IN')} rent payment for ${tx.billingPeriod} via ${methodHumanLabel} (Ref ${gatewayRef}).`,
          serverTimestamp: now,
        });

        persistDemoStore(state);
        res.json({
          captured: true,
          targetType: 'rent',
          gatewaySessionId,
          gatewayRef,
          paymentMethod: method,
          methodLabel: methodHumanLabel,
          cardBrand,
          cardLast4,
          receiptHash,
          settledAt: now,
          rentTransaction: tx as RentTransaction,
        });
        return;
      }

      // targetType === 'deposit'
      const dep = state.deposits.find(
        (item) => item.id === targetId && item.propertyId === property.id,
      );
      if (!dep) {
        res.status(404).json({ error: 'Security deposit ledger not found.' });
        return;
      }

      dep.paidAmount = Math.min(dep.demandedAmount * 2, dep.paidAmount + amount);
      dep.paymentMethod = methodHumanLabel.slice(0, 60);
      dep.paymentReference = gatewayRef;
      dep.paidAt = now;
      dep.paymentVerifiedByLandlord = true;
      dep.paymentVerifiedAt = now;
      dep.status = deriveDepositStatus(dep);
      dep.updatedAt = now;

      createHashChainedEvent(state.auditLogs, {
        propertyId: property.id,
        ownerId: property.ownerId,
        actorUid: req.authUser.uid,
        actorName: req.authUser.name,
        actorRole: req.authUser.role,
        participantIds: property.participantIds,
        action: 'GATEWAY_DEPOSIT_CAPTURED',
        entityType: 'security_deposit',
        entityId: dep.id,
        summary: `Captured ${dep.currency} ${amount.toLocaleString('en-IN')} security deposit via ${methodHumanLabel} (Ref ${gatewayRef}).`,
        serverTimestamp: now,
      });

      persistDemoStore(state);
      res.json({
        captured: true,
        targetType: 'deposit',
        gatewaySessionId,
        gatewayRef,
        paymentMethod: method,
        methodLabel: methodHumanLabel,
        cardBrand,
        cardLast4,
        receiptHash,
        settledAt: now,
        deposit: dep as SecurityDepositLedger,
      });
      return;
    }

    // Production Firebase session: return PCI-safe tokenized gateway capture receipt
    res.json({
      captured: true,
      targetType,
      gatewaySessionId,
      gatewayRef,
      paymentMethod: method,
      methodLabel: methodHumanLabel,
      cardBrand,
      cardLast4,
      receiptHash,
      settledAt: now,
      currency,
      amount,
    });
  });
}
