import Stripe from 'stripe';
import {
  SUPPORTED_CURRENCIES,
  type RentTransaction,
  type SecurityDepositLedger,
  type SupportedCurrency,
} from '../../src/types/domain';
import {
  ensureDemoDatasetLoaded,
  persistDemoStore,
} from '../demo/demoSeedEngine';
import { createHashChainedEvent } from '../trust/auditChain';
import { computeRentReceiptHash } from '../rent/rentPayoutStore';
import { deriveDepositStatus } from '../api/wedgeBRoutes';

let cachedStripeClient: Stripe | null = null;
let cachedKeyFingerprint = '';

function getStripeSecretKey(): string {
  return process.env.STRIPE_SECRET_KEY?.trim() || process.env.CFO_KEY?.trim() || '';
}

function getStripeKeySource(): 'STRIPE_SECRET_KEY' | 'CFO_KEY' | 'none' {
  if (process.env.STRIPE_SECRET_KEY?.trim()) return 'STRIPE_SECRET_KEY';
  if (process.env.CFO_KEY?.trim()) return 'CFO_KEY';
  return 'none';
}

function getStripeWebhookSecret(): string {
  return process.env.STRIPE_WEBHOOK_SECRET?.trim() || '';
}

export function getStripeClient(): Stripe | null {
  const key = getStripeSecretKey();
  if (!key) return null;
  if (!cachedStripeClient || cachedKeyFingerprint !== key.slice(-8)) {
    cachedStripeClient = new Stripe(key);
    cachedKeyFingerprint = key.slice(-8);
  }
  return cachedStripeClient;
}

export interface StripeConfigurationStatus {
  configured: boolean;
  mode: 'live' | 'test' | 'unconfigured';
  keySource: 'STRIPE_SECRET_KEY' | 'CFO_KEY' | 'none';
  webhookConfigured: boolean;
  publishableKeyConfigured: boolean;
  supportedCurrencies: SupportedCurrency[];
}

export function getStripeConfigurationStatus(): StripeConfigurationStatus {
  const secret = getStripeSecretKey();
  const keySource = getStripeKeySource();
  const mode: 'live' | 'test' | 'unconfigured' = !secret
    ? 'unconfigured'
    : secret.startsWith('sk_live_') || secret.startsWith('rk_live_')
      ? 'live'
      : 'test';

  return {
    configured: Boolean(secret),
    mode,
    keySource,
    webhookConfigured: Boolean(getStripeWebhookSecret()),
    publishableKeyConfigured: Boolean(process.env.STRIPE_PUBLISHABLE_KEY?.trim()),
    supportedCurrencies: SUPPORTED_CURRENCIES.map((c) => c.code),
  };
}

export interface LiveStripeBalanceEntry {
  currency: string;
  amount: number;
}

export interface LiveStripeChargeItem {
  id: string;
  amount: number;
  currency: string;
  status: string;
  description: string;
  customerEmail?: string;
  paymentMethod?: string;
  createdAt: string;
  refunded: boolean;
  disputed: boolean;
  propertyId?: string;
  targetType?: string;
}

export interface LiveStripePayoutItem {
  id: string;
  amount: number;
  currency: string;
  status: string;
  arrivalDate: string;
  method: string;
}

export interface LiveStripeCfoTelemetry {
  connected: boolean;
  mode: 'live' | 'test' | 'unconfigured';
  keySource: 'STRIPE_SECRET_KEY' | 'CFO_KEY' | 'none';
  accountReachable: boolean;
  availableBalances: LiveStripeBalanceEntry[];
  pendingBalances: LiveStripeBalanceEntry[];
  recentCharges: LiveStripeChargeItem[];
  recentPayouts: LiveStripePayoutItem[];
  openDisputesCount: number;
  activeSubscriptionsCount: number;
  stripeGrossVolumeUsd: number;
  fetchedAt: string;
  apiLatencyMs: number;
  warnings: string[];
}

const ZERO_DECIMAL_CURRENCIES = new Set(['JPY', 'KRW', 'VND', 'CLP']);

function toMajorUnits(minorAmount: number, currency: string): number {
  const upper = currency.toUpperCase();
  if (ZERO_DECIMAL_CURRENCIES.has(upper)) return Math.round(minorAmount);
  return Math.round(minorAmount) / 100;
}

const APPROX_FX_TO_USD: Record<string, number> = {
  USD: 1,
  EUR: 1.08,
  GBP: 1.27,
  INR: 0.0119,
  AED: 0.272,
  SGD: 0.745,
  AUD: 0.655,
  CAD: 0.73,
};

export function convertToUsdApprox(amount: number, currency: string): number {
  const rate = APPROX_FX_TO_USD[currency.toUpperCase()] ?? 1;
  return Math.round(amount * rate * 100) / 100;
}

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms);
    promise
      .then((val) => {
        clearTimeout(timer);
        resolve(val);
      })
      .catch((err) => {
        clearTimeout(timer);
        reject(err);
      });
  });
}

export async function fetchLiveStripeCfoTelemetry(): Promise<LiveStripeCfoTelemetry> {
  const t0 = performance.now();
  const cfg = getStripeConfigurationStatus();
  const stripe = getStripeClient();
  const fetchedAt = new Date().toISOString();

  if (!stripe || !cfg.configured) {
    return {
      connected: false,
      mode: 'unconfigured',
      keySource: 'none',
      accountReachable: false,
      availableBalances: [],
      pendingBalances: [],
      recentCharges: [],
      recentPayouts: [],
      openDisputesCount: 0,
      activeSubscriptionsCount: 0,
      stripeGrossVolumeUsd: 0,
      fetchedAt,
      apiLatencyMs: Number((performance.now() - t0).toFixed(2)),
      warnings: ['No Stripe API key (CFO_KEY / STRIPE_SECRET_KEY) configured in runtime secrets.'],
    };
  }

  const warnings: string[] = [];
  const [balanceRes, chargesRes, payoutsRes, disputesRes, subsRes] = await Promise.allSettled([
    withTimeout(stripe.balance.retrieve(), 5500, 'Stripe balance'),
    withTimeout(stripe.charges.list({ limit: 15 }), 5500, 'Stripe charges'),
    withTimeout(stripe.payouts.list({ limit: 10 }), 5500, 'Stripe payouts'),
    withTimeout(stripe.disputes.list({ limit: 10 }), 5500, 'Stripe disputes'),
    withTimeout(stripe.subscriptions.list({ limit: 10, status: 'active' }), 5500, 'Stripe subscriptions'),
  ]);

  let accountReachable = false;
  const availableBalances: LiveStripeBalanceEntry[] = [];
  const pendingBalances: LiveStripeBalanceEntry[] = [];

  if (balanceRes.status === 'fulfilled') {
    accountReachable = true;
    for (const b of balanceRes.value.available) {
      availableBalances.push({
        currency: b.currency.toUpperCase(),
        amount: toMajorUnits(b.amount, b.currency),
      });
    }
    for (const b of balanceRes.value.pending) {
      pendingBalances.push({
        currency: b.currency.toUpperCase(),
        amount: toMajorUnits(b.amount, b.currency),
      });
    }
  } else {
    warnings.push(`Balance scope: ${balanceRes.reason instanceof Error ? balanceRes.reason.message : 'unavailable'}`);
  }

  const recentCharges: LiveStripeChargeItem[] = [];
  if (chargesRes.status === 'fulfilled') {
    accountReachable = true;
    for (const ch of chargesRes.value.data) {
      const curr = ch.currency.toUpperCase();
      const brand = ch.payment_method_details?.card?.brand;
      const last4 = ch.payment_method_details?.card?.last4;
      recentCharges.push({
        id: ch.id,
        amount: toMajorUnits(ch.amount, curr),
        currency: curr,
        status: ch.status,
        description: ch.description || ch.metadata?.title || 'Stripe Payment',
        customerEmail: ch.billing_details?.email || ch.receipt_email || undefined,
        paymentMethod: brand && last4 ? `${brand.toUpperCase()} •••• ${last4}` : ch.payment_method_details?.type || 'card',
        createdAt: new Date(ch.created * 1000).toISOString(),
        refunded: Boolean(ch.refunded),
        disputed: Boolean(ch.disputed),
        propertyId: ch.metadata?.propertyId || undefined,
        targetType: ch.metadata?.targetType || undefined,
      });
    }
  } else {
    warnings.push(`Charges scope: ${chargesRes.reason instanceof Error ? chargesRes.reason.message : 'unavailable'}`);
  }

  const recentPayouts: LiveStripePayoutItem[] = [];
  if (payoutsRes.status === 'fulfilled') {
    accountReachable = true;
    for (const po of payoutsRes.value.data) {
      const curr = po.currency.toUpperCase();
      recentPayouts.push({
        id: po.id,
        amount: toMajorUnits(po.amount, curr),
        currency: curr,
        status: po.status,
        arrivalDate: new Date(po.arrival_date * 1000).toISOString(),
        method: po.method || 'standard',
      });
    }
  } else {
    warnings.push(`Payouts scope: ${payoutsRes.reason instanceof Error ? payoutsRes.reason.message : 'unavailable'}`);
  }

  let openDisputesCount = 0;
  if (disputesRes.status === 'fulfilled') {
    accountReachable = true;
    openDisputesCount = disputesRes.value.data.filter(
      (d) => d.status === 'needs_response' || d.status === 'under_review' || d.status === 'warning_needs_response',
    ).length;
  }

  let activeSubscriptionsCount = 0;
  if (subsRes.status === 'fulfilled') {
    accountReachable = true;
    activeSubscriptionsCount = subsRes.value.data.length;
  }

  const stripeGrossVolumeUsd = Number(
    recentCharges
      .filter((c) => c.status === 'succeeded')
      .reduce((sum, c) => sum + convertToUsdApprox(c.amount, c.currency), 0)
      .toFixed(2),
  );

  return {
    connected: true,
    mode: cfg.mode,
    keySource: cfg.keySource,
    accountReachable,
    availableBalances,
    pendingBalances,
    recentCharges,
    recentPayouts,
    openDisputesCount,
    activeSubscriptionsCount,
    stripeGrossVolumeUsd,
    fetchedAt,
    apiLatencyMs: Number((performance.now() - t0).toFixed(2)),
    warnings: warnings.slice(0, 3),
  };
}

/**
 * Resolve a safe, server-trusted base origin for Stripe Checkout redirects.
 * Never accepts arbitrary user-supplied redirect URLs.
 */
export function resolveTrustedAppOrigin(reqHost?: string, reqProto?: string): string {
  const configured = process.env.APP_URL?.trim();
  if (configured) {
    try {
      const parsed = new URL(configured);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return parsed.origin;
      }
    } catch {
      // fall through to host header
    }
  }
  const safeProto = reqProto === 'https' ? 'https' : 'http';
  const safeHost =
    reqHost && /^[a-zA-Z0-9.-]+(:\d{1,5})?$/.test(reqHost) ? reqHost : 'localhost:3000';
  return `${safeProto}://${safeHost}`;
}

export interface StripeSettlementResult {
  settled: boolean;
  sessionId: string;
  paymentIntentId?: string;
  paymentStatus: string;
  targetType: 'rent' | 'deposit';
  targetId: string;
  propertyId: string;
  amount: number;
  currency: SupportedCurrency;
  cardBrand?: string;
  cardLast4?: string;
  methodLabel: string;
  gatewayRef: string;
  receiptHash: string;
  settledAt: string;
  rentTransaction?: RentTransaction;
  deposit?: SecurityDepositLedger;
}

async function applyDemoStripeSettlement(params: {
  sessionId: string;
  targetType: 'rent' | 'deposit';
  targetId: string;
  propertyId: string;
  amount: number;
  currency: SupportedCurrency;
  actorUid: string;
  actorName: string;
  actorRole: string;
  paymentIntentId?: string;
  cardBrand?: string;
  cardLast4?: string;
  methodLabel: string;
  gatewayRef: string;
  receiptHash: string;
  settledAt: string;
}): Promise<{ rentTransaction?: RentTransaction; deposit?: SecurityDepositLedger }> {
  const state = await ensureDemoDatasetLoaded();
  const property = state.properties.find((p) => p.id === params.propertyId);
  if (!property) return {};

  if (params.targetType === 'rent') {
    const tx = state.rentTransactions.find(
      (item) => item.id === params.targetId && item.propertyId === property.id,
    );
    if (!tx) return {};

    // Idempotent check: skip duplicate settlement if already settled with this Stripe session
    if (tx.gatewaySessionId === params.sessionId && tx.status === 'verified') {
      return { rentTransaction: tx };
    }

    tx.amountPaid = params.amount;
    tx.paymentMethod = 'stripe';
    tx.utrReference = params.gatewayRef;
    tx.gatewaySessionId = params.sessionId;
    tx.cardBrand = params.cardBrand;
    tx.cardLast4 = params.cardLast4;
    tx.paidAt = params.settledAt;
    tx.status = 'verified';
    tx.verifiedByUid = 'stripe-global-gateway';
    tx.verifiedByName = `Stripe Global (${params.methodLabel})`;
    tx.verifiedAt = params.settledAt;
    tx.receiptHash = params.receiptHash;
    tx.updatedAt = params.settledAt;

    createHashChainedEvent(state.auditLogs, {
      propertyId: property.id,
      ownerId: property.ownerId,
      actorUid: params.actorUid,
      actorName: params.actorName,
      actorRole: params.actorRole as 'landlord' | 'tenant' | 'property_manager' | 'admin',
      participantIds: property.participantIds,
      action: 'STRIPE_PAYMENT_SETTLED',
      entityType: 'rent_transaction',
      entityId: tx.id,
      summary: `Settled ${params.currency} ${params.amount} via Stripe (${params.methodLabel}, Ref ${params.gatewayRef}).`,
      serverTimestamp: params.settledAt,
    });

    persistDemoStore(state);
    return { rentTransaction: tx };
  }

  const dep = state.deposits.find(
    (item) => item.id === params.targetId && item.propertyId === property.id,
  );
  if (!dep) return {};

  if (dep.paymentReference === params.gatewayRef && dep.paymentVerifiedByLandlord) {
    return { deposit: dep };
  }

  dep.paidAmount = Math.min(dep.demandedAmount * 2, dep.paidAmount + params.amount);
  dep.paymentMethod = `Stripe (${params.methodLabel})`.slice(0, 60);
  dep.paymentReference = params.gatewayRef;
  dep.paidAt = params.settledAt;
  dep.paymentVerifiedByLandlord = true;
  dep.paymentVerifiedAt = params.settledAt;
  dep.status = deriveDepositStatus(dep);
  dep.updatedAt = params.settledAt;

  createHashChainedEvent(state.auditLogs, {
    propertyId: property.id,
    ownerId: property.ownerId,
    actorUid: params.actorUid,
    actorName: params.actorName,
    actorRole: params.actorRole as 'landlord' | 'tenant' | 'property_manager' | 'admin',
    participantIds: property.participantIds,
    action: 'STRIPE_DEPOSIT_SETTLED',
    entityType: 'security_deposit',
    entityId: dep.id,
    summary: `Settled ${params.currency} ${params.amount} security deposit via Stripe (${params.methodLabel}, Ref ${params.gatewayRef}).`,
    serverTimestamp: params.settledAt,
  });

  persistDemoStore(state);
  return { deposit: dep };
}

export async function createGlobalStripeCheckoutSession(params: {
  origin: string;
  targetType: 'rent' | 'deposit';
  targetId: string;
  propertyId: string;
  propertyName: string;
  title: string;
  amount: number;
  currency: SupportedCurrency;
  customerEmail?: string;
  payerUid: string;
  payerName: string;
  payerRole: string;
  isDemo: boolean;
}): Promise<{ sessionId: string; checkoutUrl: string; mode: 'live' | 'test' }> {
  const stripe = getStripeClient();
  if (!stripe) {
    throw new Error(
      'STRIPE_SECRET_KEY is not configured on the server. Add your Stripe API key in Settings > Secrets to enable live global Stripe checkout.',
    );
  }

  const unitAmountMinor = Math.round(params.amount * 100);
  if (!Number.isFinite(unitAmountMinor) || unitAmountMinor < 50) {
    throw new Error('Stripe checkout amount must be at least 0.50 in the selected currency.');
  }

  const successParams = new URLSearchParams({
    stripe_session_id: '{CHECKOUT_SESSION_ID}',
    stripe_target_type: params.targetType,
    stripe_target_id: params.targetId,
    stripe_property_id: params.propertyId,
  });
  const cancelParams = new URLSearchParams({
    stripe_cancelled: '1',
    stripe_target_type: params.targetType,
    stripe_target_id: params.targetId,
  });

  // Note: URLSearchParams encodes { and }; restore Stripe's required literal placeholder
  const successUrl = `${params.origin}/?${successParams
    .toString()
    .replace('%7BCHECKOUT_SESSION_ID%7D', '{CHECKOUT_SESSION_ID}')}`;
  const cancelUrl = `${params.origin}/?${cancelParams.toString()}`;

  const session = await stripe.checkout.sessions.create({
    mode: 'payment',
    customer_email: params.customerEmail || undefined,
    line_items: [
      {
        quantity: 1,
        price_data: {
          currency: params.currency.toLowerCase(),
          unit_amount: unitAmountMinor,
          product_data: {
            name: `${params.title} — ${params.propertyName}`.slice(0, 120),
            description:
              params.targetType === 'deposit'
                ? 'ProofSnap Verified Security Deposit Settlement (SHA-256 Ledger Receipt)'
                : 'ProofSnap Verified Cross-Border Rent Settlement (SHA-256 Ledger Receipt)',
          },
        },
      },
    ],
    metadata: {
      targetType: params.targetType,
      targetId: params.targetId,
      propertyId: params.propertyId,
      payerUid: params.payerUid,
      payerName: params.payerName.slice(0, 100),
      payerRole: params.payerRole,
      isDemo: params.isDemo ? 'true' : 'false',
      currency: params.currency,
      majorAmount: String(params.amount),
    },
    success_url: successUrl,
    cancel_url: cancelUrl,
  });

  if (!session.url) {
    throw new Error('Stripe did not return a hosted checkout URL.');
  }

  return {
    sessionId: session.id,
    checkoutUrl: session.url,
    mode: getStripeSecretKey().startsWith('sk_live_') ? 'live' : 'test',
  };
}

export async function verifyStripeCheckoutSession(params: {
  sessionId: string;
  callerUid: string;
  callerName: string;
  callerRole: string;
  callerIsDemo: boolean;
}): Promise<StripeSettlementResult> {
  if (!/^cs_(test|live)_[A-Za-z0-9_]{8,128}$/.test(params.sessionId)) {
    throw new Error('Invalid Stripe Checkout session identifier.');
  }
  const stripe = getStripeClient();
  if (!stripe) {
    throw new Error('STRIPE_SECRET_KEY is not configured on the server.');
  }

  const session = await stripe.checkout.sessions.retrieve(params.sessionId, {
    expand: ['payment_intent.payment_method'],
  });

  const md = session.metadata || {};
  const targetType = md.targetType === 'deposit' ? 'deposit' : 'rent';
  const targetId = md.targetId || '';
  const propertyId = md.propertyId || '';
  const currency = (
    (session.currency || md.currency || 'USD').toUpperCase()
  ) as SupportedCurrency;
  const amount =
    typeof session.amount_total === 'number'
      ? Math.round((session.amount_total / 100) * 100) / 100
      : Number(md.majorAmount || 0);

  // Extract card brand / last4 safely if expanded
  let paymentIntentId: string | undefined;
  let cardBrand: string | undefined;
  let cardLast4: string | undefined;
  if (session.payment_intent && typeof session.payment_intent !== 'string') {
    paymentIntentId = session.payment_intent.id;
    const pm = session.payment_intent.payment_method;
    if (pm && typeof pm !== 'string' && pm.card) {
      cardBrand = pm.card.brand ? pm.card.brand.toUpperCase() : 'CARD';
      cardLast4 = pm.card.last4 || undefined;
    }
  } else if (typeof session.payment_intent === 'string') {
    paymentIntentId = session.payment_intent;
  }

  const now = new Date().toISOString();
  const gatewayRef = paymentIntentId || session.id;
  const methodLabel =
    cardBrand && cardLast4
      ? `Stripe · ${cardBrand} •••• ${cardLast4}`
      : 'Stripe Global Checkout';

  const receiptHash = computeRentReceiptHash({
    id: targetId || session.id,
    propertyId: propertyId || 'global',
    direction: 'tenant_to_owner',
    billingPeriod: `STRIPE-${session.id}`,
    amountPaid: amount,
    utrReference: gatewayRef,
    paidAt: now,
  });

  const isPaid = session.payment_status === 'paid';
  let settledDemo: { rentTransaction?: RentTransaction; deposit?: SecurityDepositLedger } = {};

  if (isPaid && params.callerIsDemo && targetId && propertyId) {
    settledDemo = await applyDemoStripeSettlement({
      sessionId: session.id,
      targetType,
      targetId,
      propertyId,
      amount,
      currency,
      actorUid: params.callerUid,
      actorName: params.callerName,
      actorRole: params.callerRole,
      paymentIntentId,
      cardBrand,
      cardLast4,
      methodLabel,
      gatewayRef,
      receiptHash,
      settledAt: now,
    });
  }

  return {
    settled: isPaid,
    sessionId: session.id,
    paymentIntentId,
    paymentStatus: session.payment_status,
    targetType,
    targetId,
    propertyId,
    amount,
    currency,
    cardBrand,
    cardLast4,
    methodLabel,
    gatewayRef,
    receiptHash,
    settledAt: now,
    ...settledDemo,
  };
}

export async function processSignedStripeWebhook(
  rawBody: Buffer,
  signatureHeader: string | undefined,
): Promise<{ received: true; eventType: string; handled: boolean }> {
  const stripe = getStripeClient();
  const webhookSecret = getStripeWebhookSecret();
  if (!stripe || !webhookSecret) {
    throw new Error('Stripe webhook verification requires STRIPE_SECRET_KEY and STRIPE_WEBHOOK_SECRET.');
  }
  if (!signatureHeader) {
    throw new Error('Missing Stripe-Signature header.');
  }

  const event = stripe.webhooks.constructEvent(rawBody, signatureHeader, webhookSecret);

  if (event.type === 'checkout.session.completed') {
    const session = event.data.object as Stripe.Checkout.Session;
    const md = session.metadata || {};
    if (
      session.payment_status === 'paid' &&
      md.isDemo === 'true' &&
      md.targetId &&
      md.propertyId
    ) {
      const currency = ((session.currency || md.currency || 'USD').toUpperCase()) as SupportedCurrency;
      const amount =
        typeof session.amount_total === 'number'
          ? Math.round((session.amount_total / 100) * 100) / 100
          : Number(md.majorAmount || 0);
      const now = new Date().toISOString();
      const gatewayRef =
        typeof session.payment_intent === 'string' ? session.payment_intent : session.id;
      const receiptHash = computeRentReceiptHash({
        id: md.targetId,
        propertyId: md.propertyId,
        direction: 'tenant_to_owner',
        billingPeriod: `STRIPE-WH-${session.id}`,
        amountPaid: amount,
        utrReference: gatewayRef,
        paidAt: now,
      });

      await applyDemoStripeSettlement({
        sessionId: session.id,
        targetType: md.targetType === 'deposit' ? 'deposit' : 'rent',
        targetId: md.targetId,
        propertyId: md.propertyId,
        amount,
        currency,
        actorUid: md.payerUid || 'stripe_webhook',
        actorName: md.payerName || 'Stripe Payer',
        actorRole: md.payerRole || 'tenant',
        paymentIntentId: typeof session.payment_intent === 'string' ? session.payment_intent : undefined,
        methodLabel: 'Stripe Global Webhook Verified',
        gatewayRef,
        receiptHash,
        settledAt: now,
      });
    }
    return { received: true, eventType: event.type, handled: true };
  }

  return { received: true, eventType: event.type, handled: false };
}
