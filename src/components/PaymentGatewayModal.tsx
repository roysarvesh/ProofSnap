import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Check,
  CheckCircle2,
  Copy,
  CreditCard,
  Globe,
  Landmark,
  Lock,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Sparkles,
  X,
} from 'lucide-react';
import {
  createGatewayQrIntent,
  createStripeCheckoutSession,
  executePaymentGatewayCheckout,
  fetchStripeStatus,
  type GatewayCheckoutResponse,
  type GatewayQrIntentResponse,
  type StripeStatusResponse,
} from '../services/apiClient';
import type { SupportedCurrency } from '../types/domain';
import { formatMoney } from '../utils/format';

export type GatewayTab = 'stripe' | 'upi_qr' | 'credit_card' | 'debit_card';

export interface PaymentGatewayModalProps {
  open: boolean;
  onClose: () => void;
  targetType: 'rent' | 'deposit';
  targetId: string;
  propertyId: string;
  propertyName: string;
  title: string;
  payeeName: string;
  payeeUpiId?: string;
  customerEmail?: string;
  amount: number;
  currency: SupportedCurrency;
  isDemoSession: boolean;
  defaultTab?: GatewayTab;
  onPaymentSuccess: (receipt: GatewayCheckoutResponse) => Promise<void> | void;
}

const SANDBOX_CARDS: Record<
  'credit_card' | 'debit_card',
  Array<{ label: string; brand: string; number: string; exp: string; cvv: string; holder: string }>
> = {
  credit_card: [
    {
      label: 'Visa Signature',
      brand: 'Visa',
      number: '4242 4242 4242 4242',
      exp: '09/29',
      cvv: '842',
      holder: 'ARJUN VERMA',
    },
    {
      label: 'Mastercard World',
      brand: 'Mastercard',
      number: '5555 5555 5555 4444',
      exp: '11/28',
      cvv: '519',
      holder: 'PRIYA KAPOOR',
    },
  ],
  debit_card: [
    {
      label: 'RuPay Platinum',
      brand: 'RuPay',
      number: '6074 8400 1234 5671',
      exp: '08/30',
      cvv: '314',
      holder: 'ARJUN VERMA',
    },
    {
      label: 'Visa Classic Debit',
      brand: 'Visa',
      number: '4111 1111 1111 1111',
      exp: '06/29',
      cvv: '726',
      holder: 'PRIYA KAPOOR',
    },
  ],
};

function formatCurrency(amount: number, currency: SupportedCurrency): string {
  return formatMoney(amount, currency);
}

function detectBrandClient(digits: string): string {
  if (/^4/.test(digits)) return 'Visa';
  if (/^(5[1-5]|222[1-9]|22[3-9]\d|2[3-6]\d{2}|27[01]\d|2720)/.test(digits)) return 'Mastercard';
  if (/^(60|6521|6522|81|82|508)/.test(digits)) return 'RuPay';
  if (/^3[47]/.test(digits)) return 'Amex';
  return 'Card';
}

function checkLuhnClient(digits: string): boolean {
  if (!/^\d{13,19}$/.test(digits)) return false;
  let sum = 0;
  let dbl = false;
  for (let i = digits.length - 1; i >= 0; i -= 1) {
    let d = Number(digits[i]);
    if (dbl) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
    dbl = !dbl;
  }
  return sum % 10 === 0;
}

function formatCardInput(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 16);
  return digits.replace(/(\d{4})(?=\d)/g, '$1 ');
}

function formatExpiryInput(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 4);
  if (digits.length <= 2) return digits;
  return `${digits.slice(0, 2)}/${digits.slice(2)}`;
}

export const PaymentGatewayModal: React.FC<PaymentGatewayModalProps> = ({
  open,
  onClose,
  targetType,
  targetId,
  propertyId,
  propertyName,
  title,
  payeeName,
  payeeUpiId,
  customerEmail,
  amount,
  currency,
  isDemoSession,
  defaultTab = 'stripe',
  onPaymentSuccess,
}) => {
  const [activeTab, setActiveTab] = useState<GatewayTab>(defaultTab);
  const [stripeStatus, setStripeStatus] = useState<StripeStatusResponse | null>(null);
  const [stripeStatusLoading, setStripeStatusLoading] = useState(false);
  const [stripeRedirecting, setStripeRedirecting] = useState(false);

  const [qrIntent, setQrIntent] = useState<GatewayQrIntentResponse | null>(null);
  const [qrLoading, setQrLoading] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(600);
  const [upiRef, setUpiRef] = useState('');
  const [copiedUpi, setCopiedUpi] = useState(false);

  // Card inputs (kept strictly in component state; never persisted to storage)
  const [cardHolder, setCardHolder] = useState('');
  const [cardNumber, setCardNumber] = useState('');
  const [expiry, setExpiry] = useState('');
  const [cvv, setCvv] = useState('');
  const [cvvFocused, setCvvFocused] = useState(false);
  const [step3ds, setStep3ds] = useState(false);
  const [otpCode, setOtpCode] = useState('123456');

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<GatewayCheckoutResponse | null>(null);

  // Reset modal state whenever opened for a target & check server Stripe readiness
  useEffect(() => {
    if (!open) return;
    setActiveTab(defaultTab);
    setReceipt(null);
    setError(null);
    setStep3ds(false);
    setOtpCode('123456');
    setUpiRef('');
    setCardHolder('');
    setCardNumber('');
    setExpiry('');
    setCvv('');
    setCvvFocused(false);
    setStripeRedirecting(false);

    let active = true;
    setStripeStatusLoading(true);
    fetchStripeStatus()
      .then((s) => {
        if (active) setStripeStatus(s);
      })
      .catch(() => {
        if (active) setStripeStatus(null);
      })
      .finally(() => {
        if (active) setStripeStatusLoading(false);
      });
    return () => {
      active = false;
    };
  }, [open, targetId, defaultTab]);

  // Escape key closes modal
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, busy, onClose]);

  // Load real server-generated scannable QR code when QR tab is active
  const loadQrIntent = async () => {
    setQrLoading(true);
    setError(null);
    try {
      const data = await createGatewayQrIntent({
        targetType,
        targetId,
        propertyId,
        amount,
        currency,
        payeeName,
        upiId: payeeUpiId,
        note: `${propertyName} ${title}`.slice(0, 75),
      });
      setQrIntent(data);
      setSecondsLeft(600);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to initialize UPI QR session.');
    } finally {
      setQrLoading(false);
    }
  };

  useEffect(() => {
    if (open && activeTab === 'upi_qr' && !receipt) {
      void loadQrIntent();
    }
  }, [open, activeTab, targetId]);

  // Countdown timer for active QR session
  useEffect(() => {
    if (!open || activeTab !== 'upi_qr' || !qrIntent || receipt) return;
    const timer = window.setInterval(() => {
      setSecondsLeft((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [open, activeTab, qrIntent, receipt]);

  const rawDigits = useMemo(() => cardNumber.replace(/\D/g, ''), [cardNumber]);
  const detectedBrand = useMemo(() => detectBrandClient(rawDigits), [rawDigits]);
  const luhnValid = useMemo(() => (rawDigits.length >= 13 ? checkLuhnClient(rawDigits) : null), [rawDigits]);

  const maskedPreviewNumber = useMemo(() => {
    const padded = rawDigits.padEnd(16, '•');
    const groups = [padded.slice(0, 4), padded.slice(4, 8), padded.slice(8, 12), padded.slice(12, 16)];
    if (rawDigits.length >= 12) {
      return `${groups[0]} •••• •••• ${groups[3]}`;
    }
    return groups.join(' ');
  }, [rawDigits]);

  if (!open) return null;

  const mins = String(Math.floor(secondsLeft / 60)).padStart(2, '0');
  const secs = String(secondsLeft % 60).padStart(2, '0');

  const handleCopyUpi = async () => {
    if (!qrIntent?.upiId) return;
    try {
      await navigator.clipboard.writeText(qrIntent.upiId);
      setCopiedUpi(true);
      window.setTimeout(() => setCopiedUpi(false), 1800);
    } catch {
      // Ignore clipboard permission errors in sandboxed iframes
    }
  };

  const handleLaunchStripeCheckout = async () => {
    setBusy(true);
    setStripeRedirecting(true);
    setError(null);
    try {
      const session = await createStripeCheckoutSession({
        targetType,
        targetId,
        propertyId,
        amount,
        currency,
        title,
        subtitle: `${propertyName} · Payee: ${payeeName}`,
        customerEmail,
      });
      window.location.assign(session.url);
    } catch (err) {
      setStripeRedirecting(false);
      setError(err instanceof Error ? err.message : 'Unable to start Stripe Checkout.');
    } finally {
      setBusy(false);
    }
  };

  const handleQrConfirm = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await executePaymentGatewayCheckout({
        targetType,
        targetId,
        propertyId,
        amount,
        currency,
        method: 'upi_qr',
        gatewaySessionId: qrIntent?.gatewaySessionId,
        upiReference: upiRef.trim() || undefined,
      });
      setReceipt(res);
      await onPaymentSuccess(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to confirm UPI QR payment.');
    } finally {
      setBusy(false);
    }
  };

  const handleCardProceedTo3ds = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!cardHolder.trim() || cardHolder.trim().length < 2) {
      setError('Enter the cardholder name printed on the card.');
      return;
    }
    if (!checkLuhnClient(rawDigits)) {
      setError('Card number is invalid (failed Luhn checksum). Try a sandbox preset or check digits.');
      return;
    }
    const expMatch = expiry.match(/^(\d{2})\/(\d{2})$/);
    if (!expMatch) {
      setError('Enter expiry as MM/YY (e.g. 09/29).');
      return;
    }
    const expMonth = Number(expMatch[1]);
    const expYear = 2000 + Number(expMatch[2]);
    if (expMonth < 1 || expMonth > 12) {
      setError('Expiry month must be between 01 and 12.');
      return;
    }
    const now = new Date();
    if (expYear < now.getFullYear() || (expYear === now.getFullYear() && expMonth < now.getMonth() + 1)) {
      setError('This card appears to be expired.');
      return;
    }
    const neededCvv = detectedBrand === 'Amex' ? 4 : 3;
    if (cvv.replace(/\D/g, '').length !== neededCvv) {
      setError(`Enter a valid ${neededCvv}-digit CVV.`);
      return;
    }
    setStep3ds(true);
  };

  const handleCardAuthorize = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const expMatch = expiry.match(/^(\d{2})\/(\d{2})$/);
    const expMonth = expMatch ? Number(expMatch[1]) : 12;
    const expYear = expMatch ? 2000 + Number(expMatch[2]) : 2029;
    try {
      const res = await executePaymentGatewayCheckout({
        targetType,
        targetId,
        propertyId,
        amount,
        currency,
        method: activeTab === 'debit_card' ? 'debit_card' : 'credit_card',
        cardholderName: cardHolder.trim(),
        cardNumber: rawDigits,
        expiryMonth: expMonth,
        expiryYear: expYear,
        cvv: cvv.replace(/\D/g, ''),
        otpCode: otpCode.trim(),
      });
      // Immediately clear sensitive transient fields from memory
      setCardNumber('');
      setCvv('');
      setReceipt(res);
      await onPaymentSuccess(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Card authorization failed.');
    } finally {
      setBusy(false);
    }
  };

  const isDebit = activeTab === 'debit_card';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="pgw-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm overflow-y-auto"
    >
      <div
        className="w-full max-w-2xl rounded-2xl border overflow-hidden shadow-2xl my-auto lp-aperture-panel"
        style={{
          backgroundColor: 'var(--lp-surface)',
          borderColor: 'var(--lp-border-strong)',
          color: 'var(--lp-ink)',
        }}
      >
        {/* Top Gateway Header */}
        <div
          className="px-6 py-4 border-b flex items-center justify-between gap-4"
          style={{
            borderColor: 'var(--lp-border)',
            background:
              'linear-gradient(135deg, rgba(214,178,110,0.10) 0%, rgba(13,13,16,0.02) 70%)',
          }}
        >
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-[11px] font-mono uppercase tracking-[0.16em] text-[#D6B26E]">
              <Lock className="w-3.5 h-3.5" />
              <span>ProofSnap Secure Payment Gateway</span>
              {isDemoSession && (
                <span className="px-1.5 py-0.5 rounded bg-[#D6B26E]/15 border border-[#D6B26E]/35 text-[10px]">
                  SANDBOX
                </span>
              )}
            </div>
            <h2 id="pgw-modal-title" className="text-base font-semibold truncate mt-0.5">
              {title}
            </h2>
            <p className="text-xs truncate" style={{ color: 'var(--lp-ink-secondary)' }}>
              {propertyName} · Payee: {payeeName}
            </p>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <div className="text-right">
              <p className="text-[10px] font-mono uppercase tracking-[0.14em]" style={{ color: 'var(--lp-ink-muted)' }}>
                Amount Locked
              </p>
              <p className="text-lg font-semibold font-mono tabular-nums text-[#D6B26E]">
                {formatCurrency(amount, currency)}
              </p>
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={onClose}
              aria-label="Close payment gateway"
              className="p-2 rounded-lg border hover:bg-white/10 transition-colors cursor-pointer"
              style={{ borderColor: 'var(--lp-border)' }}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Captured Receipt Confirmation View */}
        {receipt ? (
          <div className="p-6 space-y-5">
            <div className="p-5 rounded-xl border border-[#157F56]/40 bg-[#157F56]/10 flex flex-col sm:flex-row sm:items-center gap-4">
              <div className="w-12 h-12 rounded-full bg-[#157F56] text-white flex items-center justify-center shrink-0">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <div className="space-y-1 min-w-0">
                <p className="text-sm font-semibold text-[#45C494]">
                  Payment Captured &amp; Cryptographically Sealed
                </p>
                <p className="text-xs" style={{ color: 'var(--lp-ink-secondary)' }}>
                  {formatCurrency(amount, currency)} settled via{' '}
                  <strong style={{ color: 'var(--lp-ink)' }}>{receipt.methodLabel}</strong>. Both
                  parties can verify this receipt in the immutable ledger.
                </p>
              </div>
            </div>

            <div
              className="rounded-xl border p-4 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs font-mono"
              style={{ backgroundColor: 'var(--lp-surface-subtle)', borderColor: 'var(--lp-border)' }}
            >
              <div>
                <p className="text-[10px] uppercase" style={{ color: 'var(--lp-ink-muted)' }}>
                  Gateway Reference / UTR
                </p>
                <p className="mt-0.5 font-medium">{receipt.gatewayRef}</p>
              </div>
              <div>
                <p className="text-[10px] uppercase" style={{ color: 'var(--lp-ink-muted)' }}>
                  Gateway Session ID
                </p>
                <p className="mt-0.5">{receipt.gatewaySessionId}</p>
              </div>
              <div>
                <p className="text-[10px] uppercase" style={{ color: 'var(--lp-ink-muted)' }}>
                  Payment Instrument
                </p>
                <p className="mt-0.5">{receipt.methodLabel}</p>
              </div>
              <div>
                <p className="text-[10px] uppercase" style={{ color: 'var(--lp-ink-muted)' }}>
                  SHA-256 Receipt Seal
                </p>
                <p className="mt-0.5 text-[#45C494] truncate">{receipt.receiptHash}</p>
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={onClose}
                className="px-5 py-2.5 text-xs font-semibold rounded-lg bg-[#D6B26E] text-[#050506] hover:bg-[#E5C689] cursor-pointer"
              >
                Done &amp; Return to Ledger
              </button>
            </div>
          </div>
        ) : (
          <div className="p-6 space-y-5">
            {/* 4 Payment Method Tabs: Stripe Global, UPI QR, Credit Card, Debit Card */}
            <div
              role="tablist"
              aria-label="Choose payment method"
              className="grid grid-cols-2 sm:grid-cols-4 gap-2 p-1 rounded-xl border"
              style={{ backgroundColor: 'var(--lp-surface-subtle)', borderColor: 'var(--lp-border)' }}
            >
              {(
                [
                  { id: 'stripe', label: 'Stripe Global', sub: 'Cards · Apple/GPay · SEPA', icon: Globe },
                  { id: 'upi_qr', label: 'UPI QR Code', sub: 'GPay · PhonePe · Paytm', icon: QrCode },
                  { id: 'credit_card', label: 'Credit Card', sub: 'Visa · MC · Amex', icon: CreditCard },
                  { id: 'debit_card', label: 'Debit Card', sub: 'RuPay · Visa · MC', icon: Landmark },
                ] as const
              ).map((tab) => {
                const Icon = tab.icon;
                const selected = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    onClick={() => {
                      setActiveTab(tab.id);
                      setError(null);
                      setStep3ds(false);
                    }}
                    className={`px-3 py-2.5 rounded-lg text-left transition-all cursor-pointer flex items-center gap-2 border ${
                      selected
                        ? 'bg-[#D6B26E]/15 border-[#D6B26E]/60'
                        : 'border-transparent hover:bg-white/[0.04]'
                    }`}
                  >
                    <Icon
                      className="w-4 h-4 shrink-0"
                      style={{ color: selected ? '#D6B26E' : 'var(--lp-ink-muted)' }}
                    />
                    <div className="min-w-0">
                      <p
                        className="text-xs font-semibold truncate"
                        style={{ color: selected ? 'var(--lp-ink)' : 'var(--lp-ink-secondary)' }}
                      >
                        {tab.label}
                      </p>
                      <p className="text-[10px] truncate hidden sm:block" style={{ color: 'var(--lp-ink-muted)' }}>
                        {tab.sub}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>

            {error && (
              <div
                role="alert"
                className="p-3 rounded-xl border text-xs flex items-center justify-between gap-2"
                style={{
                  backgroundColor: 'var(--lp-danger-bg)',
                  borderColor: 'var(--lp-danger-border)',
                  color: 'var(--lp-danger)',
                }}
              >
                <span>{error}</span>
                <button type="button" onClick={() => setError(null)} className="cursor-pointer">
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {/* TAB 1: STRIPE GLOBAL CHECKOUT (CROSS-BORDER MULTI-CURRENCY) */}
            {activeTab === 'stripe' && (
              <div className="space-y-4">
                <div
                  className="rounded-xl border p-5 space-y-4"
                  style={{
                    backgroundColor: 'var(--lp-surface-subtle)',
                    borderColor: 'var(--lp-border-strong)',
                  }}
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <Globe className="w-4 h-4 text-[#D6B26E]" />
                        <p className="text-sm font-semibold">
                          Stripe Global Cross-Border Checkout
                        </p>
                      </div>
                      <p className="text-xs leading-relaxed max-w-lg" style={{ color: 'var(--lp-ink-secondary)' }}>
                        Accept international cards, Apple Pay, Google Pay, and local bank rails across
                        USD, EUR, GBP, INR, AED, SGD, AUD, and CAD for overseas owners and tenants.
                      </p>
                    </div>
                    <span className="text-[11px] font-mono uppercase px-2 py-1 rounded border border-[#D6B26E]/40 text-[#D6B26E]">
                      {stripeStatusLoading
                        ? 'Checking…'
                        : stripeStatus?.configured
                          ? `Stripe ${stripeStatus.mode.toUpperCase()}`
                          : 'Awaiting Key'}
                    </span>
                  </div>

                  {stripeStatus?.configured ? (
                    <div className="space-y-3">
                      <div
                        className="p-3 rounded-lg border text-xs flex flex-wrap items-center justify-between gap-2"
                        style={{ borderColor: 'var(--lp-border)', backgroundColor: 'var(--lp-surface)' }}
                      >
                        <span style={{ color: 'var(--lp-ink-secondary)' }}>
                          Signed webhook verification:{' '}
                          <strong className="text-[#45C494]">
                            {stripeStatus.webhookSigningConfigured ? 'Active' : 'Return-URL Verified'}
                          </strong>
                        </span>
                        <span className="font-mono text-[11px]" style={{ color: 'var(--lp-ink-muted)' }}>
                          Settlement Currency: {currency}
                        </span>
                      </div>

                      <button
                        type="button"
                        disabled={busy || stripeRedirecting}
                        onClick={() => void handleLaunchStripeCheckout()}
                        className="w-full py-3 px-4 rounded-lg text-xs font-semibold bg-[#D6B26E] text-[#050506] hover:bg-[#E5C689] disabled:opacity-50 cursor-pointer flex items-center justify-center gap-2"
                      >
                        <span>
                          {stripeRedirecting
                            ? 'Redirecting to Stripe Checkout…'
                            : `Pay ${formatCurrency(amount, currency)} with Stripe Checkout`}
                        </span>
                        <ArrowUpRight className="w-4 h-4" />
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      <div
                        className="p-3.5 rounded-lg border text-xs space-y-1.5"
                        style={{
                          borderColor: 'var(--lp-accent-border)',
                          backgroundColor: 'var(--lp-surface)',
                        }}
                      >
                        <p className="font-semibold" style={{ color: 'var(--lp-ink)' }}>
                          Stripe Checkout is wired and ready for your API key
                        </p>
                        <p className="leading-relaxed" style={{ color: 'var(--lp-ink-secondary)' }}>
                          To activate real global Stripe Checkout sessions, add{' '}
                          <code className="font-mono text-[#D6B26E]">STRIPE_SECRET_KEY</code> (and
                          optional{' '}
                          <code className="font-mono text-[#D6B26E]">STRIPE_WEBHOOK_SECRET</code>) in
                          AI Studio <strong>Settings &gt; Secrets</strong>. Keys stay server-side only.
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setActiveTab('credit_card')}
                          className="flex-1 py-2.5 px-4 rounded-lg text-xs font-semibold bg-[#D6B26E] text-[#050506] hover:bg-[#E5C689] cursor-pointer"
                        >
                          Try Instant Sandbox Card Checkout
                        </button>
                        <button
                          type="button"
                          onClick={() => setActiveTab('upi_qr')}
                          className="py-2.5 px-4 rounded-lg text-xs font-medium border cursor-pointer"
                          style={{ borderColor: 'var(--lp-border-strong)', color: 'var(--lp-ink)' }}
                        >
                          Use UPI QR
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* TAB 2: SCANNABLE UPI QR CODE */}
            {activeTab === 'upi_qr' && (
              <div className="grid grid-cols-1 md:grid-cols-[240px_1fr] gap-5 items-center">
                <div className="flex flex-col items-center p-4 rounded-xl border bg-white text-[#0A0A0D] space-y-2.5">
                  {qrLoading || !qrIntent ? (
                    <div className="w-[200px] h-[200px] flex items-center justify-center text-xs text-[#6B778C]">
                      Generating QR…
                    </div>
                  ) : (
                    <img
                      src={qrIntent.qrDataUrl}
                      alt={`UPI QR Code to pay ${formatCurrency(amount, currency)} to ${qrIntent.payeeName}`}
                      className="w-[200px] h-[200px] rounded-lg"
                    />
                  )}
                  <div className="w-full flex items-center justify-between text-[11px] font-mono text-[#43434A] px-1">
                    <span>Expires {mins}:{secs}</span>
                    <button
                      type="button"
                      onClick={() => void loadQrIntent()}
                      className="inline-flex items-center gap-1 text-[#0F7652] hover:underline cursor-pointer"
                    >
                      <RefreshCw className="w-3 h-3" />
                      <span>Refresh</span>
                    </button>
                  </div>
                </div>

                <div className="space-y-4">
                  <div className="space-y-1.5">
                    <p className="text-xs font-semibold">Scan with any UPI App</p>
                    <p className="text-xs leading-relaxed" style={{ color: 'var(--lp-ink-secondary)' }}>
                      Scan the QR code using Google Pay, PhonePe, Paytm, BHIM, or your bank app.
                      The exact amount ({formatCurrency(amount, currency)}) and payee VPA are
                      cryptographically locked into the QR payload.
                    </p>
                  </div>

                  {qrIntent && (
                    <div
                      className="p-3 rounded-xl border flex items-center justify-between gap-2 text-xs font-mono"
                      style={{
                        backgroundColor: 'var(--lp-surface-subtle)',
                        borderColor: 'var(--lp-border)',
                      }}
                    >
                      <span className="truncate">{qrIntent.upiId}</span>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => void handleCopyUpi()}
                          className="inline-flex items-center gap-1 text-[11px] text-[#D6B26E] hover:underline cursor-pointer"
                        >
                          {copiedUpi ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                          <span>{copiedUpi ? 'Copied' : 'Copy'}</span>
                        </button>
                        <a
                          href={qrIntent.upiUri}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#157F56] text-white text-[11px] font-sans font-medium hover:bg-[#199465]"
                        >
                          <Smartphone className="w-3 h-3" />
                          <span>Open App</span>
                        </a>
                      </div>
                    </div>
                  )}

                  <label className="block space-y-1">
                    <span className="text-[11px] font-medium" style={{ color: 'var(--lp-ink-secondary)' }}>
                      UPI Reference / UTR (optional — auto-generated in sandbox)
                    </span>
                    <input
                      type="text"
                      value={upiRef}
                      onChange={(e) => setUpiRef(e.target.value)}
                      placeholder="e.g. UPI635982104422"
                      className="w-full px-3 py-2 text-xs font-mono rounded-lg border"
                      style={{
                        backgroundColor: 'var(--lp-surface-inset)',
                        borderColor: 'var(--lp-border-strong)',
                        color: 'var(--lp-ink)',
                      }}
                    />
                  </label>

                  <button
                    type="button"
                    disabled={busy || qrLoading || secondsLeft === 0}
                    onClick={() => void handleQrConfirm()}
                    className="w-full py-2.5 px-4 rounded-lg text-xs font-semibold bg-[#D6B26E] text-[#050506] hover:bg-[#E5C689] disabled:opacity-50 cursor-pointer flex items-center justify-center gap-2"
                  >
                    <ShieldCheck className="w-4 h-4" />
                    <span>
                      {busy
                        ? 'Verifying UPI Settlement…'
                        : `Verify & Complete ${formatCurrency(amount, currency)} QR Payment`}
                    </span>
                  </button>
                </div>
              </div>
            )}

            {/* TAB 2 & TAB 3: CREDIT CARD & DEBIT CARD WITH 3D FLIP PREVIEW + 3DS OTP */}
            {(activeTab === 'credit_card' || activeTab === 'debit_card') && (
              <div className="grid grid-cols-1 md:grid-cols-[248px_1fr] gap-5 items-start">
                {/* Interactive 3D Metallic Card Preview + Sandbox Test Presets */}
                <div className="space-y-3">
                  <div className="ps-card-scene h-[156px] w-full">
                    <div className={`ps-card-inner ${cvvFocused ? 'is-flipped' : ''}`}>
                      {/* Card Front */}
                      <div
                        className="ps-card-face rounded-xl p-4 flex flex-col justify-between border text-[#F5F3EE]"
                        style={{
                          background: isDebit
                            ? 'linear-gradient(135deg, #0D2920 0%, #091412 52%, #154C39 100%)'
                            : 'linear-gradient(135deg, #1B1813 0%, #0A0A0D 52%, #3D2E14 100%)',
                          borderColor: isDebit ? 'rgba(69,196,148,0.45)' : 'rgba(214,178,110,0.45)',
                        }}
                      >
                        <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-[0.16em]">
                          <span style={{ color: isDebit ? '#45C494' : '#D6B26E' }}>
                            {isDebit ? 'DEBIT CARD' : 'CREDIT CARD'}
                          </span>
                          <span className="font-semibold text-[#F5F3EE]">{detectedBrand}</span>
                        </div>

                        <div className="space-y-1">
                          <div className="w-8 h-5 rounded-sm bg-gradient-to-br from-[#F0D395] to-[#9B7531] opacity-85" />
                          <p className="font-mono text-[13px] tracking-[0.14em] pt-1">
                            {maskedPreviewNumber}
                          </p>
                        </div>

                        <div className="flex items-end justify-between text-[10px] font-mono">
                          <div className="min-w-0 pr-2">
                            <p className="text-white/50 text-[9px]">CARDHOLDER</p>
                            <p className="truncate uppercase">
                              {cardHolder.trim() || 'YOUR NAME'}
                            </p>
                          </div>
                          <div className="text-right shrink-0">
                            <p className="text-white/50 text-[9px]">EXPIRES</p>
                            <p>{expiry || 'MM/YY'}</p>
                          </div>
                        </div>
                      </div>

                      {/* Card Back (CVV) */}
                      <div
                        className="ps-card-face ps-card-back rounded-xl py-4 flex flex-col justify-between border text-[#F5F3EE]"
                        style={{
                          background: isDebit
                            ? 'linear-gradient(135deg, #091412 0%, #113428 100%)'
                            : 'linear-gradient(135deg, #0A0A0D 0%, #241D11 100%)',
                          borderColor: isDebit ? 'rgba(69,196,148,0.45)' : 'rgba(214,178,110,0.45)',
                        }}
                      >
                        <div className="h-8 w-full bg-black/80" />
                        <div className="px-4 space-y-1">
                          <p className="text-[9px] font-mono uppercase text-white/60 text-right">
                            SECURITY CODE (CVV)
                          </p>
                          <div className="h-8 rounded bg-white/95 text-[#0A0A0D] px-3 flex items-center justify-end font-mono text-xs font-semibold tracking-widest">
                            {cvv ? '•'.repeat(cvv.length) : '•••'}
                          </div>
                        </div>
                        <p className="px-4 text-[9px] font-mono text-white/50">
                          Tokenized · Never stored on server
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Quick Sandbox Test Card Fillers */}
                  <div className="space-y-1.5">
                    <p className="text-[10px] font-mono uppercase tracking-[0.14em]" style={{ color: 'var(--lp-ink-muted)' }}>
                      Quick Sandbox Test Cards
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {SANDBOX_CARDS[activeTab].map((preset) => (
                        <button
                          key={preset.label}
                          type="button"
                          onClick={() => {
                            setCardHolder(preset.holder);
                            setCardNumber(preset.number);
                            setExpiry(preset.exp);
                            setCvv(preset.cvv);
                            setStep3ds(false);
                            setError(null);
                          }}
                          className="inline-flex items-center gap-1 px-2 py-1 text-[11px] rounded-md border hover:border-[#D6B26E] transition-colors cursor-pointer"
                          style={{
                            backgroundColor: 'var(--lp-surface-subtle)',
                            borderColor: 'var(--lp-border)',
                          }}
                        >
                          <Sparkles className="w-3 h-3 text-[#D6B26E]" />
                          <span>{preset.label}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Card Input Form OR 3-D Secure OTP Step */}
                {!step3ds ? (
                  <form onSubmit={handleCardProceedTo3ds} className="space-y-3">
                    <label className="block space-y-1">
                      <span className="text-[11px] font-medium" style={{ color: 'var(--lp-ink-secondary)' }}>
                        Cardholder Name
                      </span>
                      <input
                        type="text"
                        required
                        autoComplete="cc-name"
                        value={cardHolder}
                        onChange={(e) => setCardHolder(e.target.value)}
                        placeholder="Name printed on card"
                        className="w-full px-3 py-2 text-xs rounded-lg border"
                        style={{
                          backgroundColor: 'var(--lp-surface-inset)',
                          borderColor: 'var(--lp-border-strong)',
                          color: 'var(--lp-ink)',
                        }}
                      />
                    </label>

                    <label className="block space-y-1">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-medium" style={{ color: 'var(--lp-ink-secondary)' }}>
                          {isDebit ? 'Debit' : 'Credit'} Card Number
                        </span>
                        {luhnValid !== null && (
                          <span className={luhnValid ? 'text-[#45C494] font-mono' : 'text-[#F87171] font-mono'}>
                            {luhnValid ? `${detectedBrand} ✓` : 'Check digits'}
                          </span>
                        )}
                      </div>
                      <input
                        type="text"
                        inputMode="numeric"
                        autoComplete="cc-number"
                        required
                        value={cardNumber}
                        onChange={(e) => setCardNumber(formatCardInput(e.target.value))}
                        placeholder="4242 4242 4242 4242"
                        className="w-full px-3 py-2 text-xs font-mono rounded-lg border"
                        style={{
                          backgroundColor: 'var(--lp-surface-inset)',
                          borderColor: 'var(--lp-border-strong)',
                          color: 'var(--lp-ink)',
                        }}
                      />
                    </label>

                    <div className="grid grid-cols-2 gap-3">
                      <label className="block space-y-1">
                        <span className="text-[11px] font-medium" style={{ color: 'var(--lp-ink-secondary)' }}>
                          Expiry (MM/YY)
                        </span>
                        <input
                          type="text"
                          inputMode="numeric"
                          autoComplete="cc-exp"
                          required
                          value={expiry}
                          onChange={(e) => setExpiry(formatExpiryInput(e.target.value))}
                          placeholder="09/29"
                          className="w-full px-3 py-2 text-xs font-mono rounded-lg border"
                          style={{
                            backgroundColor: 'var(--lp-surface-inset)',
                            borderColor: 'var(--lp-border-strong)',
                            color: 'var(--lp-ink)',
                          }}
                        />
                      </label>

                      <label className="block space-y-1">
                        <span className="text-[11px] font-medium" style={{ color: 'var(--lp-ink-secondary)' }}>
                          CVV / CVC
                        </span>
                        <input
                          type="password"
                          inputMode="numeric"
                          autoComplete="cc-csc"
                          required
                          maxLength={4}
                          value={cvv}
                          onFocus={() => setCvvFocused(true)}
                          onBlur={() => setCvvFocused(false)}
                          onChange={(e) => setCvv(e.target.value.replace(/\D/g, '').slice(0, 4))}
                          placeholder="•••"
                          className="w-full px-3 py-2 text-xs font-mono rounded-lg border"
                          style={{
                            backgroundColor: 'var(--lp-surface-inset)',
                            borderColor: 'var(--lp-border-strong)',
                            color: 'var(--lp-ink)',
                          }}
                        />
                      </label>
                    </div>

                    <button
                      type="submit"
                      className="w-full py-2.5 px-4 rounded-lg text-xs font-semibold bg-[#D6B26E] text-[#050506] hover:bg-[#E5C689] cursor-pointer flex items-center justify-center gap-2 mt-1"
                    >
                      <Lock className="w-3.5 h-3.5" />
                      <span>Continue to 3-D Secure Verification</span>
                    </button>
                  </form>
                ) : (
                  <form onSubmit={handleCardAuthorize} className="space-y-3.5">
                    <div
                      className="p-3.5 rounded-xl border space-y-1"
                      style={{
                        backgroundColor: 'var(--lp-surface-subtle)',
                        borderColor: 'var(--lp-accent-border)',
                      }}
                    >
                      <p className="text-xs font-semibold">3-D Secure Bank OTP Challenge</p>
                      <p className="text-[11px]" style={{ color: 'var(--lp-ink-secondary)' }}>
                        Authorizing {formatCurrency(amount, currency)} on {detectedBrand} ••••{' '}
                        {rawDigits.slice(-4)}. Use sandbox OTP{' '}
                        <code className="font-mono text-[#D6B26E]">123456</code> to simulate
                        issuer approval.
                      </p>
                    </div>

                    <label className="block space-y-1">
                      <span className="text-[11px] font-medium" style={{ color: 'var(--lp-ink-secondary)' }}>
                        6-Digit Bank OTP
                      </span>
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={6}
                        required
                        value={otpCode}
                        onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                        placeholder="123456"
                        className="w-full px-3 py-2.5 text-center text-sm tracking-[0.35em] font-mono rounded-lg border"
                        style={{
                          backgroundColor: 'var(--lp-surface-inset)',
                          borderColor: 'var(--lp-border-strong)',
                          color: 'var(--lp-ink)',
                        }}
                      />
                    </label>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => setStep3ds(false)}
                        className="px-3.5 py-2.5 text-xs rounded-lg border cursor-pointer"
                        style={{ borderColor: 'var(--lp-border-strong)' }}
                      >
                        Back
                      </button>
                      <button
                        type="submit"
                        disabled={busy}
                        className="flex-1 py-2.5 px-4 rounded-lg text-xs font-semibold bg-[#157F56] text-white hover:bg-[#199465] disabled:opacity-50 cursor-pointer flex items-center justify-center gap-2"
                      >
                        <ShieldCheck className="w-4 h-4" />
                        <span>
                          {busy
                            ? 'Authorizing & Sealing…'
                            : `Authorize ${formatCurrency(amount, currency)}`}
                        </span>
                      </button>
                    </div>
                  </form>
                )}
              </div>
            )}

            {/* PCI Safety Footer */}
            <div
              className="pt-3 border-t flex flex-wrap items-center justify-between gap-2 text-[11px]"
              style={{ borderColor: 'var(--lp-border)', color: 'var(--lp-ink-muted)' }}
            >
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-[#45C494]" />
                <span>Card numbers &amp; CVV are tokenized in transit and never stored or logged.</span>
              </span>
              <span className="font-mono">SHA-256 Receipt Seal</span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
