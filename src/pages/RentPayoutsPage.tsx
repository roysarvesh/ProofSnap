import React, { useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Banknote,
  Building2,
  Check,
  CheckCircle2,
  Copy,
  CreditCard,
  FileCheck2,
  Landmark,
  MessageCircle,
  Plus,
  QrCode,
  Search,
  Send,
  ShieldCheck,
  Smartphone,
  Wallet,
  X,
} from 'lucide-react';
import { PaymentGatewayModal } from '../components/PaymentGatewayModal';
import type { GatewayCheckoutResponse } from '../services/apiClient';
import {
  buildUpiPayIntent,
  computeRentPortfolioStats,
  RENT_CATEGORY_META,
  RENT_STATUS_META,
  SUPPORTED_CURRENCIES,
  type BankAccountType,
  type PayoutAccount,
  type PayoutPreferredRail,
  type Property,
  type RentPaymentRail,
  type RentTransaction,
  type RentTransactionCategory,
  type RentTransactionDirection,
  type SupportedCurrency,
  type UserProfile,
} from '../types/domain';
import { formatMoney, formatTimestamp } from '../utils/format';

const TONE_BADGE_STYLES: Record<'emerald' | 'amber' | 'crimson' | 'slate', string> = {
  emerald: 'bg-[#157F56]/15 text-[#157F56] border-[#157F56]/30',
  amber: 'bg-[#D97706]/15 text-[#D97706] border-[#D97706]/30',
  crimson: 'bg-[#DC2626]/15 text-[#DC2626] border-[#DC2626]/30',
  slate: 'bg-black/10 dark:bg-white/10 text-[var(--ps-ink-secondary)] border-[var(--ps-border)]',
};

const StatusBadge: React.FC<{
  label: string;
  tone: 'emerald' | 'amber' | 'crimson' | 'slate';
}> = ({ label, tone }) => (
  <span
    className={`inline-flex items-center px-2 py-0.5 text-[11px] font-medium rounded-md border ${TONE_BADGE_STYLES[tone]}`}
  >
    {label}
  </span>
);

interface RentPayoutsPageProps {
  profile: UserProfile;
  properties: Property[];
  payoutAccounts: PayoutAccount[];
  rentTransactions: RentTransaction[];
  isDemoSession: boolean;
  onSavePayoutAccount: (params: {
    propertyId: string;
    accountHolderName: string;
    upiId?: string;
    bankName?: string;
    accountNumber?: string;
    ifscCode?: string;
    ibanNumber?: string;
    swiftBic?: string;
    routingNumber?: string;
    countryCode?: string;
    currency?: SupportedCurrency;
    accountType?: BankAccountType;
    preferredMethod: PayoutPreferredRail;
  }) => Promise<void>;
  onCreateTransaction: (params: {
    propertyId: string;
    direction: RentTransactionDirection;
    category: RentTransactionCategory;
    billingPeriod: string;
    currency: SupportedCurrency;
    amountDue: number;
    lateFee?: number;
    dueDate?: string;
    paymentMethod?: RentPaymentRail;
    utrReference?: string;
    notes?: string;
  }) => Promise<void>;
  onPayRent: (
    txId: string,
    params: {
      amountPaid: number;
      paymentMethod: RentPaymentRail;
      utrReference: string;
      notes?: string;
    },
  ) => Promise<void>;
  onVerifyTransaction: (txId: string) => Promise<void>;
  onGatewayPaymentComplete?: (tx: RentTransaction, receipt: GatewayCheckoutResponse) => Promise<void>;
}

type LedgerFilter = 'all' | 'tenant_to_owner' | 'owner_to_tenant' | 'action_needed';

export const RentPayoutsPage: React.FC<RentPayoutsPageProps> = ({
  profile,
  properties,
  payoutAccounts,
  rentTransactions,
  isDemoSession,
  onSavePayoutAccount,
  onCreateTransaction,
  onPayRent,
  onVerifyTransaction,
  onGatewayPaymentComplete,
}) => {
  const isOwnerOrManager =
    profile.role === 'landlord' || profile.role === 'property_manager' || profile.role === 'admin';

  const [selectedPropertyId, setSelectedPropertyId] = useState<string>('all');
  const [ledgerFilter, setLedgerFilter] = useState<LedgerFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Drawers / inline forms
  const [showPayoutDrawer, setShowPayoutDrawer] = useState(false);
  const [createMode, setCreateMode] = useState<null | 'rent_bill' | 'owner_return' | 'direct_pay'>(
    null,
  );
  const [payingTxId, setPayingTxId] = useState<string | null>(null);
  const [gatewayTx, setGatewayTx] = useState<RentTransaction | null>(null);
  const [expandedReceiptId, setExpandedReceiptId] = useState<string | null>(null);

  // Feedback
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Payout Account Form State (Global Cross-Border + Domestic Rails)
  const defaultPropertyId = properties[0]?.id || '';
  const [acctPropertyId, setAcctPropertyId] = useState(defaultPropertyId);
  const [acctHolderName, setAcctHolderName] = useState(profile.displayName || '');
  const [acctUpiId, setAcctUpiId] = useState('');
  const [acctBankName, setAcctBankName] = useState('');
  const [acctNumber, setAcctNumber] = useState('');
  const [acctIfsc, setAcctIfsc] = useState('');
  const [acctIban, setAcctIban] = useState('');
  const [acctSwiftBic, setAcctSwiftBic] = useState('');
  const [acctRouting, setAcctRouting] = useState('');
  const [acctCountryCode, setAcctCountryCode] = useState('IN');
  const [acctCurrency, setAcctCurrency] = useState<SupportedCurrency>(
    properties[0]?.defaultCurrency || 'USD',
  );
  const [acctType, setAcctType] = useState<BankAccountType>('savings');
  const [acctPreferred, setAcctPreferred] = useState<PayoutPreferredRail>('stripe');

  // Create Rent / Owner Return Form State
  const [txPropertyId, setTxPropertyId] = useState(defaultPropertyId);
  const [txCategory, setTxCategory] = useState<RentTransactionCategory>('monthly_rent');
  const [txCurrency, setTxCurrency] = useState<SupportedCurrency>(
    properties[0]?.defaultCurrency || 'INR',
  );
  const [txPeriod, setTxPeriod] = useState('Jan 2027');
  const [txAmount, setTxAmount] = useState('42000');
  const [txLateFee, setTxLateFee] = useState('0');
  const [txDueDate, setTxDueDate] = useState('2027-01-05');
  const [txMethod, setTxMethod] = useState<RentPaymentRail>('stripe');
  const [txUtr, setTxUtr] = useState('');
  const [txNotes, setTxNotes] = useState('');

  // Inline Pay Rent Form State
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState<RentPaymentRail>('upi');
  const [payUtr, setPayUtr] = useState('');
  const [payNotes, setPayNotes] = useState('');

  const propById = useMemo(
    () => new Map(properties.map((p) => [p.id, p])),
    [properties],
  );

  const scopedTransactions = useMemo(() => {
    const byProp =
      selectedPropertyId === 'all'
        ? rentTransactions
        : rentTransactions.filter((t) => t.propertyId === selectedPropertyId);

    const byTab = byProp.filter((t) => {
      if (ledgerFilter === 'tenant_to_owner') return t.direction === 'tenant_to_owner';
      if (ledgerFilter === 'owner_to_tenant') return t.direction === 'owner_to_tenant';
      if (ledgerFilter === 'action_needed') {
        return t.status === 'due' || t.status === 'overdue' || t.status === 'payment_submitted';
      }
      return true;
    });

    const q = searchQuery.trim().toLowerCase();
    if (!q) return byTab;
    return byTab.filter((t) => {
      const propName = propById.get(t.propertyId)?.name.toLowerCase() || '';
      return (
        t.billingPeriod.toLowerCase().includes(q) ||
        t.payerName.toLowerCase().includes(q) ||
        t.payeeName.toLowerCase().includes(q) ||
        (t.utrReference || '').toLowerCase().includes(q) ||
        (t.targetUpiId || '').toLowerCase().includes(q) ||
        propName.includes(q)
      );
    });
  }, [rentTransactions, selectedPropertyId, ledgerFilter, searchQuery, propById]);

  const stats = useMemo(
    () =>
      computeRentPortfolioStats(
        selectedPropertyId === 'all'
          ? rentTransactions
          : rentTransactions.filter((t) => t.propertyId === selectedPropertyId),
      ),
    [rentTransactions, selectedPropertyId],
  );

  const activeRailPropertyId =
    selectedPropertyId !== 'all' ? selectedPropertyId : properties[0]?.id || '';

  const ownerPayoutAccount = useMemo(
    () =>
      payoutAccounts.find(
        (a) =>
          a.propertyId === activeRailPropertyId &&
          (a.role === 'landlord' || a.role === 'property_manager'),
      ),
    [payoutAccounts, activeRailPropertyId],
  );

  const tenantPayoutAccount = useMemo(
    () =>
      payoutAccounts.find(
        (a) => a.propertyId === activeRailPropertyId && a.role === 'tenant',
      ),
    [payoutAccounts, activeRailPropertyId],
  );

  const openMyPayoutEditor = (propId?: string) => {
    const targetPropId = propId || activeRailPropertyId || properties[0]?.id || '';
    const prop = propById.get(targetPropId);
    const existing = payoutAccounts.find(
      (a) => a.propertyId === targetPropId && a.userId === profile.uid,
    );
    setAcctPropertyId(targetPropId);
    setAcctHolderName(existing?.accountHolderName || profile.displayName || '');
    setAcctUpiId(existing?.upiId || '');
    setAcctBankName(existing?.bankName || '');
    setAcctNumber('');
    setAcctIfsc(existing?.ifscCode || '');
    setAcctIban('');
    setAcctSwiftBic(existing?.swiftBic || '');
    setAcctRouting(existing?.routingNumber || '');
    setAcctCountryCode(existing?.countryCode || 'IN');
    setAcctCurrency(existing?.currency || prop?.defaultCurrency || 'USD');
    setAcctType(existing?.accountType || 'savings');
    setAcctPreferred(existing?.preferredMethod || 'stripe');
    setError(null);
    setShowPayoutDrawer(true);
  };

  const openCreateForm = (mode: 'rent_bill' | 'owner_return' | 'direct_pay') => {
    const targetPropId = activeRailPropertyId || properties[0]?.id || '';
    const prop = propById.get(targetPropId);
    setTxPropertyId(targetPropId);
    setTxCurrency(prop?.defaultCurrency || 'INR');
    setCreateMode(mode);
    setError(null);
    if (mode === 'owner_return') {
      setTxCategory('rent_refund');
      setTxAmount('5000');
      setTxLateFee('0');
      setTxUtr('');
      setTxNotes('');
    } else if (mode === 'direct_pay') {
      setTxCategory('monthly_rent');
      setTxAmount('42000');
      setTxLateFee('0');
      setTxUtr('');
      setTxNotes('');
    } else {
      setTxCategory('monthly_rent');
      setTxAmount('42000');
      setTxLateFee('0');
      setTxUtr('');
      setTxNotes('');
    }
  };

  const copyText = async (key: string, text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setNotice(`Copied ${label} to clipboard.`);
      window.setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 2200);
    } catch {
      setError('Unable to copy to clipboard in this browser context.');
    }
  };

  const handleSavePayoutSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!acctPropertyId) {
      setError('Select a property first.');
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await onSavePayoutAccount({
        propertyId: acctPropertyId,
        accountHolderName: acctHolderName.trim(),
        upiId: acctUpiId.trim() || undefined,
        bankName: acctBankName.trim() || undefined,
        accountNumber: acctNumber.trim() || undefined,
        ifscCode: acctIfsc.trim().toUpperCase() || undefined,
        ibanNumber: acctIban.trim().toUpperCase() || undefined,
        swiftBic: acctSwiftBic.trim().toUpperCase() || undefined,
        routingNumber: acctRouting.trim() || undefined,
        countryCode: acctCountryCode.trim().toUpperCase() || undefined,
        currency: acctCurrency,
        accountType: acctType,
        preferredMethod: acctPreferred,
      });
      setShowPayoutDrawer(false);
      setNotice('Verified global payout rail (Stripe / IBAN / SWIFT / UPI / Bank) saved and masked securely.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save payout details.');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!createMode || !txPropertyId) return;
    const numericAmount = Number(txAmount);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      setError('Enter a valid amount greater than 0.');
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const direction: RentTransactionDirection =
        createMode === 'owner_return' ? 'owner_to_tenant' : 'tenant_to_owner';
      await onCreateTransaction({
        propertyId: txPropertyId,
        direction,
        category: txCategory,
        billingPeriod: txPeriod.trim(),
        currency: txCurrency,
        amountDue: numericAmount,
        lateFee: Math.max(0, Number(txLateFee) || 0),
        dueDate: createMode === 'rent_bill' ? txDueDate : undefined,
        paymentMethod: createMode !== 'rent_bill' ? txMethod : undefined,
        utrReference: createMode !== 'rent_bill' ? txUtr.trim() : undefined,
        notes: txNotes.trim() || undefined,
      });
      setCreateMode(null);
      setNotice(
        createMode === 'owner_return'
          ? 'Money return to tenant recorded with SHA-256 receipt hash.'
          : createMode === 'direct_pay'
            ? 'Rent payment submitted for landlord verification.'
            : 'Monthly rent demand issued to tenant ledger.',
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save transaction.');
    } finally {
      setBusy(false);
    }
  };

  const handlePaySubmit = async (e: React.FormEvent, tx: RentTransaction) => {
    e.preventDefault();
    const numericAmount = Number(payAmount);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      setError('Enter a valid payment amount.');
      return;
    }
    if (payUtr.trim().length < 4) {
      setError('Enter the UPI / IMPS / NEFT UTR transaction reference.');
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await onPayRent(tx.id, {
        amountPaid: numericAmount,
        paymentMethod: payMethod,
        utrReference: payUtr.trim(),
        notes: payNotes.trim() || undefined,
      });
      setPayingTxId(null);
      setPayUtr('');
      setPayNotes('');
      setNotice('Payment recorded with SHA-256 receipt hash.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to record payment.');
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyClick = async (tx: RentTransaction) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await onVerifyTransaction(tx.id);
      setNotice(
        tx.direction === 'owner_to_tenant'
          ? 'Tenant acknowledgement sealed on money return.'
          : 'Rent payment verified and digital receipt finalized.',
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to confirm transaction.');
    } finally {
      setBusy(false);
    }
  };

  const buildWhatsappMessage = (tx: RentTransaction): string => {
    const prop = propById.get(tx.propertyId);
    const propName = prop?.name || tx.propertyId;
    const total = tx.amountDue + tx.lateFee;
    if (tx.direction === 'owner_to_tenant') {
      return `ProofSnap Return Receipt (${tx.id}) — ${propName}: ${tx.payerName} returned ${formatMoney(tx.amountPaid, tx.currency)} (${RENT_CATEGORY_META[tx.category].label}, ${tx.billingPeriod}) to ${tx.payeeName}${tx.targetUpiId ? ` via ${tx.targetUpiId}` : ''}. UTR: ${tx.utrReference || 'Recorded'}${tx.receiptHash ? ` · SHA-256: ${tx.receiptHash.slice(0, 12)}` : ''}.`;
    }
    if (tx.status === 'due' || tx.status === 'overdue') {
      return `ProofSnap Rent Reminder — ${propName} (${tx.billingPeriod}): ${formatMoney(total, tx.currency)} is ${tx.status === 'overdue' ? 'overdue' : 'due'}${tx.dueDate ? ` (Due: ${tx.dueDate})` : ''}. Pay directly to ${tx.payeeName}${tx.targetUpiId ? ` · UPI: ${tx.targetUpiId}` : ''}${tx.targetBankMasked ? ` · Bank: ${tx.targetBankMasked} (${tx.targetIfsc || ''})` : ''}.`;
    }
    return `ProofSnap Rent Receipt (${tx.id}) — ${propName} (${tx.billingPeriod}): ${formatMoney(tx.amountPaid, tx.currency)} received from ${tx.payerName}. UTR: ${tx.utrReference || 'Recorded'}${tx.receiptHash ? ` · SHA-256: ${tx.receiptHash.slice(0, 12)}` : ''}.`;
  };

  const configuredRailsCount = useMemo(() => {
    const uniqueUsers = new Set(
      payoutAccounts
        .filter((a) => selectedPropertyId === 'all' || a.propertyId === selectedPropertyId)
        .map((a) => `${a.propertyId}:${a.role}`),
    );
    return uniqueUsers.size;
  }, [payoutAccounts, selectedPropertyId]);

  const ownerReturnTargetAccount = useMemo(
    () =>
      payoutAccounts.find((a) => a.propertyId === txPropertyId && a.role === 'tenant'),
    [payoutAccounts, txPropertyId],
  );

  const directPayTargetAccount = useMemo(
    () =>
      payoutAccounts.find(
        (a) =>
          a.propertyId === txPropertyId &&
          (a.role === 'landlord' || a.role === 'property_manager'),
      ),
    [payoutAccounts, txPropertyId],
  );

  return (
    <div className="space-y-6">
      {/* Page Header & Action Controls */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-[11px] font-mono uppercase tracking-[0.18em] text-[#D6B26E]">
            <Banknote className="w-3.5 h-3.5" />
            <span>Bidirectional Rent &amp; Refund Ledger</span>
          </div>
          <h1
            className="font-editorial text-2xl sm:text-3xl font-medium tracking-tight"
            style={{ color: 'var(--ps-ink)' }}
          >
            Rent Payments &amp; Owner Payouts
          </h1>
          <p className="text-sm max-w-2xl" style={{ color: 'var(--ps-ink-secondary)' }}>
            Collect monthly rent via verified UPI or bank transfer, return advances or repair
            reimbursements directly to tenants, and maintain one cryptographic receipt trail.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => openMyPayoutEditor()}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg border transition-all cursor-pointer lp-focus-ring ps-macro-card"
            style={{
              backgroundColor: 'var(--ps-surface)',
              borderColor: 'var(--ps-border-strong)',
              color: 'var(--ps-ink)',
            }}
          >
            <Landmark className="w-3.5 h-3.5 text-[#D6B26E]" />
            <span>My UPI &amp; Bank Details</span>
          </button>

          {isOwnerOrManager ? (
            <>
              <button
                type="button"
                onClick={() => openCreateForm('rent_bill')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#D6B26E] text-[#050506] hover:bg-[#E5C689] transition-colors cursor-pointer lp-focus-ring"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Issue Rent Bill</span>
              </button>
              <button
                type="button"
                onClick={() => openCreateForm('owner_return')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#157F56] text-white hover:bg-[#199465] transition-colors cursor-pointer lp-focus-ring"
              >
                <ArrowUpRight className="w-3.5 h-3.5" />
                <span>Return Money to Tenant</span>
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => openCreateForm('direct_pay')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#D6B26E] text-[#050506] hover:bg-[#E5C689] transition-colors cursor-pointer lp-focus-ring"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Pay Monthly Rent</span>
            </button>
          )}
        </div>
      </div>

      {/* Notifications & Errors */}
      {error && (
        <div className="p-3.5 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#991B1B] flex items-center justify-between gap-3">
          <span>{error}</span>
          <button type="button" onClick={() => setError(null)} className="font-semibold cursor-pointer">
            Dismiss
          </button>
        </div>
      )}
      {notice && (
        <div className="p-3.5 rounded-xl bg-[#ECFDF5] border border-[#A7F3D0] text-xs text-[#065F46] flex items-center justify-between gap-3">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            {notice}
          </span>
          <button type="button" onClick={() => setNotice(null)} className="font-semibold cursor-pointer">
            Dismiss
          </button>
        </div>
      )}

      {/* 4-Column Dynamic KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div
          className="p-5 rounded-xl border ps-macro-card"
          style={{ backgroundColor: 'var(--ps-surface)', borderColor: 'var(--ps-border)' }}
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-mono uppercase tracking-[0.14em]" style={{ color: 'var(--ps-ink-muted)' }}>
              Rent Collected
            </span>
            <ArrowDownLeft className="w-4 h-4 text-[#157F56]" />
          </div>
          <p className="mt-2.5 text-2xl font-semibold tabular-nums" style={{ color: 'var(--ps-ink)' }}>
            {formatMoney(stats.totalRentCollected)}
          </p>
          <div className="mt-3 space-y-1.5">
            <div className="flex items-center justify-between text-[11px]" style={{ color: 'var(--ps-ink-secondary)' }}>
              <span>Collection rate</span>
              <span className="font-mono font-semibold text-[#157F56] tabular-nums">
                {stats.collectionRate}%
              </span>
            </div>
            <div className="h-1.5 rounded-full overflow-hidden bg-black/10 dark:bg-white/10">
              <div
                className="h-full rounded-full bg-[#157F56] transition-all duration-500"
                style={{ width: `${stats.collectionRate}%` }}
              />
            </div>
          </div>
        </div>

        <div
          className="p-5 rounded-xl border ps-macro-card"
          style={{ backgroundColor: 'var(--ps-surface)', borderColor: 'var(--ps-border)' }}
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-mono uppercase tracking-[0.14em]" style={{ color: 'var(--ps-ink-muted)' }}>
              Pending / Overdue
            </span>
            <Wallet className="w-4 h-4 text-[#D97706]" />
          </div>
          <p className="mt-2.5 text-2xl font-semibold tabular-nums" style={{ color: 'var(--ps-ink)' }}>
            {formatMoney(stats.pendingRentDue)}
          </p>
          <p className="mt-2 text-xs" style={{ color: 'var(--ps-ink-secondary)' }}>
            {stats.overdueCount > 0 ? (
              <span className="text-[#DC2626] font-medium">
                {stats.overdueCount} overdue bill{stats.overdueCount > 1 ? 's' : ''} — send WhatsApp reminder
              </span>
            ) : (
              'All active bills within due window'
            )}
          </p>
        </div>

        <div
          className="p-5 rounded-xl border ps-macro-card"
          style={{ backgroundColor: 'var(--ps-surface)', borderColor: 'var(--ps-border)' }}
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-mono uppercase tracking-[0.14em]" style={{ color: 'var(--ps-ink-muted)' }}>
              Returned to Tenants
            </span>
            <ArrowUpRight className="w-4 h-4 text-[#D6B26E]" />
          </div>
          <p className="mt-2.5 text-2xl font-semibold tabular-nums" style={{ color: 'var(--ps-ink)' }}>
            {formatMoney(stats.totalReturnedToTenants)}
          </p>
          <p className="mt-2 text-xs" style={{ color: 'var(--ps-ink-secondary)' }}>
            Advances, pro-rata refunds &amp; repair reimbursements
          </p>
        </div>

        <div
          className="p-5 rounded-xl border ps-macro-card"
          style={{ backgroundColor: 'var(--ps-surface)', borderColor: 'var(--ps-border)' }}
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-mono uppercase tracking-[0.14em]" style={{ color: 'var(--ps-ink-muted)' }}>
              Verified Payout Rails
            </span>
            <ShieldCheck className="w-4 h-4 text-[#D6B26E]" />
          </div>
          <p className="mt-2.5 text-2xl font-semibold tabular-nums" style={{ color: 'var(--ps-ink)' }}>
            {configuredRailsCount}
          </p>
          <p className="mt-2 text-xs" style={{ color: 'var(--ps-ink-secondary)' }}>
            UPI IDs &amp; masked bank accounts linked to leases
          </p>
        </div>
      </div>

      {/* Property Scope Switcher */}
      {properties.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSelectedPropertyId('all')}
            className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-all cursor-pointer ${
              selectedPropertyId === 'all'
                ? 'bg-[#D6B26E] text-[#050506] border-[#D6B26E]'
                : ''
            }`}
            style={
              selectedPropertyId === 'all'
                ? undefined
                : {
                    backgroundColor: 'var(--ps-surface)',
                    borderColor: 'var(--ps-border)',
                    color: 'var(--ps-ink-secondary)',
                  }
            }
          >
            All Properties ({properties.length})
          </button>
          {properties.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setSelectedPropertyId(p.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-all cursor-pointer inline-flex items-center gap-1.5 ${
                selectedPropertyId === p.id
                  ? 'bg-[#D6B26E] text-[#050506] border-[#D6B26E]'
                  : ''
              }`}
              style={
                selectedPropertyId === p.id
                  ? undefined
                  : {
                      backgroundColor: 'var(--ps-surface)',
                      borderColor: 'var(--ps-border)',
                      color: 'var(--ps-ink-secondary)',
                    }
              }
            >
              <Building2 className="w-3.5 h-3.5" />
              <span>{p.name}</span>
            </button>
          ))}
        </div>
      )}

      {/* Counterparty UPI ID & Masked Bank Account Coordinates Panel */}
      {activeRailPropertyId && (
        <section
          aria-label="Verified UPI and Bank Payout Coordinates"
          className="rounded-xl border p-5 space-y-4"
          style={{ backgroundColor: 'var(--ps-surface)', borderColor: 'var(--ps-border)' }}
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold" style={{ color: 'var(--ps-ink)' }}>
                Verified Payout Accounts — {propById.get(activeRailPropertyId)?.name || activeRailPropertyId}
              </h2>
              <p className="text-xs mt-0.5" style={{ color: 'var(--ps-ink-secondary)' }}>
                Both landowner and tenant can register their UPI ID and Bank Account so rent payments
                and refunds settle cleanly without phone-number confusion.
              </p>
            </div>
            <button
              type="button"
              onClick={() => openMyPayoutEditor(activeRailPropertyId)}
              className="text-xs font-semibold text-[#D6B26E] hover:underline cursor-pointer shrink-0"
            >
              + Add / Update My Account
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Owner Receiving Account */}
            <div
              className="p-4 rounded-xl border space-y-3 ps-macro-card"
              style={{ backgroundColor: 'var(--ps-surface-2)', borderColor: 'var(--ps-border)' }}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-lg bg-[#D6B26E]/15 text-[#D6B26E] flex items-center justify-center">
                    <Landmark className="w-4 h-4" />
                  </div>
                  <div>
                    <p className="text-xs font-semibold" style={{ color: 'var(--ps-ink)' }}>
                      Landowner Account (Receive Rent)
                    </p>
                    <p className="text-[11px]" style={{ color: 'var(--ps-ink-muted)' }}>
                      {ownerPayoutAccount?.accountHolderName ||
                        propById.get(activeRailPropertyId)?.landlordName ||
                        'Not configured yet'}
                    </p>
                  </div>
                </div>
                {ownerPayoutAccount ? (
                  <StatusBadge label="Verified" tone="emerald" />
                ) : (
                  <StatusBadge label="Pending Setup" tone="amber" />
                )}
              </div>

              {ownerPayoutAccount ? (
                <div className="space-y-2 text-xs">
                  {ownerPayoutAccount.upiId && (
                    <div className="flex items-center justify-between gap-2 p-2.5 rounded-lg border" style={{ borderColor: 'var(--ps-border)' }}>
                      <div className="flex items-center gap-2 min-w-0">
                        <Smartphone className="w-3.5 h-3.5 text-[#D6B26E] shrink-0" />
                        <span className="font-mono truncate" style={{ color: 'var(--ps-ink)' }}>
                          {ownerPayoutAccount.upiId}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          copyText('owner-upi', ownerPayoutAccount.upiId!, 'Owner UPI ID')
                        }
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-[#D6B26E] cursor-pointer shrink-0"
                      >
                        {copiedKey === 'owner-upi' ? (
                          <Check className="w-3.5 h-3.5" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        <span>Copy</span>
                      </button>
                    </div>
                  )}
                  {ownerPayoutAccount.ibanMasked && (
                    <div className="flex items-center justify-between gap-2 p-2.5 rounded-lg border" style={{ borderColor: 'var(--ps-border)' }}>
                      <div className="min-w-0">
                        <p className="font-mono text-[11px]" style={{ color: 'var(--ps-ink)' }}>
                          IBAN: {ownerPayoutAccount.ibanMasked}
                        </p>
                        <p className="text-[11px] font-mono" style={{ color: 'var(--ps-ink-muted)' }}>
                          {ownerPayoutAccount.swiftBic ? `SWIFT/BIC: ${ownerPayoutAccount.swiftBic}` : 'SEPA / Wire'}
                          {ownerPayoutAccount.currency ? ` · ${ownerPayoutAccount.currency}` : ''}
                        </p>
                      </div>
                    </div>
                  )}
                  {ownerPayoutAccount.accountNumberMasked && (
                    <div className="flex items-center justify-between gap-2 p-2.5 rounded-lg border" style={{ borderColor: 'var(--ps-border)' }}>
                      <div className="min-w-0">
                        <p className="font-medium" style={{ color: 'var(--ps-ink)' }}>
                          {ownerPayoutAccount.bankName} ·{' '}
                          <span className="font-mono">{ownerPayoutAccount.accountNumberMasked}</span>
                        </p>
                        <p className="text-[11px] font-mono" style={{ color: 'var(--ps-ink-muted)' }}>
                          {ownerPayoutAccount.ifscCode ? `IFSC: ${ownerPayoutAccount.ifscCode}` : ''}
                          {ownerPayoutAccount.routingNumber ? `Routing: ${ownerPayoutAccount.routingNumber}` : ''}
                          {ownerPayoutAccount.swiftBic && !ownerPayoutAccount.ibanMasked ? ` · SWIFT: ${ownerPayoutAccount.swiftBic}` : ''}
                          {' · '}
                          {(ownerPayoutAccount.accountType || 'savings').toUpperCase()}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          copyText(
                            'owner-bank',
                            `${ownerPayoutAccount.accountHolderName} | ${ownerPayoutAccount.bankName} | ${ownerPayoutAccount.accountNumberMasked} | ${ownerPayoutAccount.ifscCode || ownerPayoutAccount.swiftBic || ownerPayoutAccount.routingNumber || ''}`,
                            'Owner Bank Summary',
                          )
                        }
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-[#D6B26E] cursor-pointer shrink-0"
                      >
                        {copiedKey === 'owner-bank' ? (
                          <Check className="w-3.5 h-3.5" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        <span>Copy</span>
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                <p className="text-xs" style={{ color: 'var(--ps-ink-muted)' }}>
                  Landlord has not added UPI or bank coordinates for this property yet.
                </p>
              )}
            </div>

            {/* Tenant Receiving Account */}
            <div
              className="p-4 rounded-xl border space-y-3 ps-macro-card"
              style={{ backgroundColor: 'var(--ps-surface-2)', borderColor: 'var(--ps-border)' }}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-lg bg-[#157F56]/15 text-[#157F56] flex items-center justify-center">
                    <CreditCard className="w-4 h-4" />
                  </div>
                  <div>
                    <p className="text-xs font-semibold" style={{ color: 'var(--ps-ink)' }}>
                      Tenant Account (Receive Money Returns)
                    </p>
                    <p className="text-[11px]" style={{ color: 'var(--ps-ink-muted)' }}>
                      {tenantPayoutAccount?.accountHolderName ||
                        propById.get(activeRailPropertyId)?.tenantName ||
                        'Not configured yet'}
                    </p>
                  </div>
                </div>
                {tenantPayoutAccount ? (
                  <StatusBadge label="Verified" tone="emerald" />
                ) : (
                  <StatusBadge label="Pending Setup" tone="amber" />
                )}
              </div>

              {tenantPayoutAccount ? (
                <div className="space-y-2 text-xs">
                  {tenantPayoutAccount.upiId && (
                    <div className="flex items-center justify-between gap-2 p-2.5 rounded-lg border" style={{ borderColor: 'var(--ps-border)' }}>
                      <div className="flex items-center gap-2 min-w-0">
                        <Smartphone className="w-3.5 h-3.5 text-[#157F56] shrink-0" />
                        <span className="font-mono truncate" style={{ color: 'var(--ps-ink)' }}>
                          {tenantPayoutAccount.upiId}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          copyText('tenant-upi', tenantPayoutAccount.upiId!, 'Tenant UPI ID')
                        }
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-[#157F56] cursor-pointer shrink-0"
                      >
                        {copiedKey === 'tenant-upi' ? (
                          <Check className="w-3.5 h-3.5" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        <span>Copy</span>
                      </button>
                    </div>
                  )}
                  {tenantPayoutAccount.ibanMasked && (
                    <div className="flex items-center justify-between gap-2 p-2.5 rounded-lg border" style={{ borderColor: 'var(--ps-border)' }}>
                      <div className="min-w-0">
                        <p className="font-mono text-[11px]" style={{ color: 'var(--ps-ink)' }}>
                          IBAN: {tenantPayoutAccount.ibanMasked}
                        </p>
                        <p className="text-[11px] font-mono" style={{ color: 'var(--ps-ink-muted)' }}>
                          {tenantPayoutAccount.swiftBic ? `SWIFT/BIC: ${tenantPayoutAccount.swiftBic}` : 'SEPA / Wire'}
                          {tenantPayoutAccount.currency ? ` · ${tenantPayoutAccount.currency}` : ''}
                        </p>
                      </div>
                    </div>
                  )}
                  {tenantPayoutAccount.accountNumberMasked && (
                    <div className="flex items-center justify-between gap-2 p-2.5 rounded-lg border" style={{ borderColor: 'var(--ps-border)' }}>
                      <div className="min-w-0">
                        <p className="font-medium" style={{ color: 'var(--ps-ink)' }}>
                          {tenantPayoutAccount.bankName} ·{' '}
                          <span className="font-mono">{tenantPayoutAccount.accountNumberMasked}</span>
                        </p>
                        <p className="text-[11px] font-mono" style={{ color: 'var(--ps-ink-muted)' }}>
                          {tenantPayoutAccount.ifscCode ? `IFSC: ${tenantPayoutAccount.ifscCode}` : ''}
                          {tenantPayoutAccount.routingNumber ? `Routing: ${tenantPayoutAccount.routingNumber}` : ''}
                          {tenantPayoutAccount.swiftBic && !tenantPayoutAccount.ibanMasked ? ` · SWIFT: ${tenantPayoutAccount.swiftBic}` : ''}
                          {' · '}
                          {(tenantPayoutAccount.accountType || 'savings').toUpperCase()}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          copyText(
                            'tenant-bank',
                            `${tenantPayoutAccount.accountHolderName} | ${tenantPayoutAccount.bankName} | ${tenantPayoutAccount.accountNumberMasked} | ${tenantPayoutAccount.ifscCode || tenantPayoutAccount.swiftBic || tenantPayoutAccount.routingNumber || ''}`,
                            'Tenant Bank Summary',
                          )
                        }
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-[#157F56] cursor-pointer shrink-0"
                      >
                        {copiedKey === 'tenant-bank' ? (
                          <Check className="w-3.5 h-3.5" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        <span>Copy</span>
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                <p className="text-xs" style={{ color: 'var(--ps-ink-muted)' }}>
                  Tenant has not added UPI or bank account details for receiving refunds yet.
                </p>
              )}
            </div>
          </div>
        </section>
      )}

      {/* Inline Drawer: Add / Update My UPI ID & Bank Account */}
      {showPayoutDrawer && (
        <form
          onSubmit={handleSavePayoutSubmit}
          className="rounded-xl border p-5 space-y-4"
          style={{ backgroundColor: 'var(--ps-surface)', borderColor: '#D6B26E' }}
        >
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold" style={{ color: 'var(--ps-ink)' }}>
                Register / Update Your UPI ID &amp; Bank Account ({profile.role.replace('_', ' ')})
              </h3>
              <p className="text-xs mt-0.5" style={{ color: 'var(--ps-ink-secondary)' }}>
                Bank account numbers are automatically masked to the last 4 digits (XXXX XXXX 1234)
                on save — raw full account numbers are never stored or exposed.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowPayoutDrawer(false)}
              className="p-1.5 rounded-lg hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
              aria-label="Close payout details form"
            >
              <X className="w-4 h-4" style={{ color: 'var(--ps-ink-muted)' }} />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
            <label className="block space-y-1">
              <span className="text-[11px] font-medium" style={{ color: 'var(--ps-ink-secondary)' }}>
                Property
              </span>
              <select
                value={acctPropertyId}
                onChange={(e) => setAcctPropertyId(e.target.value)}
                required
                className="w-full px-3 py-2 text-xs rounded-lg border"
                style={{
                  backgroundColor: 'var(--ps-surface-2)',
                  borderColor: 'var(--ps-border-strong)',
                  color: 'var(--ps-ink)',
                }}
              >
                {properties.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="block space-y-1">
              <span className="text-[11px] font-medium" style={{ color: 'var(--ps-ink-secondary)' }}>
                Account Holder Full Name
              </span>
              <input
                type="text"
                value={acctHolderName}
                onChange={(e) => setAcctHolderName(e.target.value)}
                required
                minLength={2}
                placeholder="e.g. Ananya Mehta"
                className="w-full px-3 py-2 text-xs rounded-lg border"
                style={{
                  backgroundColor: 'var(--ps-surface-2)',
                  borderColor: 'var(--ps-border-strong)',
                  color: 'var(--ps-ink)',
                }}
              />
            </label>

            <label className="block space-y-1">
              <span className="text-[11px] font-medium" style={{ color: 'var(--ps-ink-secondary)' }}>
                UPI ID (VPA)
              </span>
              <input
                type="text"
                value={acctUpiId}
                onChange={(e) => setAcctUpiId(e.target.value)}
                placeholder="e.g. name@okhdfcbank"
                className="w-full px-3 py-2 text-xs font-mono rounded-lg border"
                style={{
                  backgroundColor: 'var(--ps-surface-2)',
                  borderColor: 'var(--ps-border-strong)',
                  color: 'var(--ps-ink)',
                }}
              />
            </label>

            <label className="block space-y-1">
              <span className="text-[11px] font-medium" style={{ color: 'var(--ps-ink-secondary)' }}>
                Bank Name
              </span>
              <input
                type="text"
                value={acctBankName}
                onChange={(e) => setAcctBankName(e.target.value)}
                placeholder="e.g. HDFC Bank / ICICI / SBI"
                className="w-full px-3 py-2 text-xs rounded-lg border"
                style={{
                  backgroundColor: 'var(--ps-surface-2)',
                  borderColor: 'var(--ps-border-strong)',
                  color: 'var(--ps-ink)',
                }}
              />
            </label>

            <label className="block space-y-1">
              <span className="text-[11px] font-medium" style={{ color: 'var(--ps-ink-secondary)' }}>
                Bank Account Number (9–18 digits, masked on save)
              </span>
              <input
                type="text"
                inputMode="numeric"
                value={acctNumber}
                onChange={(e) => setAcctNumber(e.target.value.replace(/[^\d\s]/g, ''))}
                placeholder="e.g. 501002394821"
                className="w-full px-3 py-2 text-xs font-mono rounded-lg border"
                style={{
                  backgroundColor: 'var(--ps-surface-2)',
                  borderColor: 'var(--ps-border-strong)',
                  color: 'var(--ps-ink)',
                }}
              />
            </label>

            <label className="block space-y-1">
              <span className="text-[11px] font-medium" style={{ color: 'var(--ps-ink-secondary)' }}>
                IFSC Code (India — optional)
              </span>
              <input
                type="text"
                value={acctIfsc}
                onChange={(e) => setAcctIfsc(e.target.value.toUpperCase())}
                maxLength={11}
                placeholder="e.g. HDFC0001245"
                className="w-full px-3 py-2 text-xs font-mono uppercase rounded-lg border"
                style={{
                  backgroundColor: 'var(--ps-surface-2)',
                  borderColor: 'var(--ps-border-strong)',
                  color: 'var(--ps-ink)',
                }}
              />
            </label>

            <label className="block space-y-1">
              <span className="text-[11px] font-medium" style={{ color: 'var(--ps-ink-secondary)' }}>
                IBAN (Europe / UK / UAE — masked on save)
              </span>
              <input
                type="text"
                value={acctIban}
                onChange={(e) => setAcctIban(e.target.value.toUpperCase())}
                placeholder="e.g. GB29 NWBK 6016 1331 9268 19"
                className="w-full px-3 py-2 text-xs font-mono uppercase rounded-lg border"
                style={{
                  backgroundColor: 'var(--ps-surface-2)',
                  borderColor: 'var(--ps-border-strong)',
                  color: 'var(--ps-ink)',
                }}
              />
            </label>

            <label className="block space-y-1">
              <span className="text-[11px] font-medium" style={{ color: 'var(--ps-ink-secondary)' }}>
                SWIFT / BIC (International Wire)
              </span>
              <input
                type="text"
                value={acctSwiftBic}
                onChange={(e) => setAcctSwiftBic(e.target.value.toUpperCase())}
                maxLength={11}
                placeholder="e.g. BARCGB22"
                className="w-full px-3 py-2 text-xs font-mono uppercase rounded-lg border"
                style={{
                  backgroundColor: 'var(--ps-surface-2)',
                  borderColor: 'var(--ps-border-strong)',
                  color: 'var(--ps-ink)',
                }}
              />
            </label>

            <label className="block space-y-1">
              <span className="text-[11px] font-medium" style={{ color: 'var(--ps-ink-secondary)' }}>
                Routing / Sort Code / BSB (US / UK / AU)
              </span>
              <input
                type="text"
                value={acctRouting}
                onChange={(e) => setAcctRouting(e.target.value)}
                placeholder="e.g. 021000021 or 60-16-13"
                className="w-full px-3 py-2 text-xs font-mono rounded-lg border"
                style={{
                  backgroundColor: 'var(--ps-surface-2)',
                  borderColor: 'var(--ps-border-strong)',
                  color: 'var(--ps-ink)',
                }}
              />
            </label>

            <label className="block space-y-1">
              <span className="text-[11px] font-medium" style={{ color: 'var(--ps-ink-secondary)' }}>
                Settlement Currency
              </span>
              <select
                value={acctCurrency}
                onChange={(e) => setAcctCurrency(e.target.value as SupportedCurrency)}
                className="w-full px-3 py-2 text-xs rounded-lg border"
                style={{
                  backgroundColor: 'var(--ps-surface-2)',
                  borderColor: 'var(--ps-border-strong)',
                  color: 'var(--ps-ink)',
                }}
              >
                {SUPPORTED_CURRENCIES.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.code} ({c.symbol}) — {c.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="block space-y-1">
              <span className="text-[11px] font-medium" style={{ color: 'var(--ps-ink-secondary)' }}>
                Country Code (ISO 2-letter)
              </span>
              <input
                type="text"
                value={acctCountryCode}
                onChange={(e) => setAcctCountryCode(e.target.value.toUpperCase().slice(0, 2))}
                maxLength={2}
                placeholder="US, GB, DE, AE, SG, IN"
                className="w-full px-3 py-2 text-xs font-mono uppercase rounded-lg border"
                style={{
                  backgroundColor: 'var(--ps-surface-2)',
                  borderColor: 'var(--ps-border-strong)',
                  color: 'var(--ps-ink)',
                }}
              />
            </label>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <label className="inline-flex items-center gap-1.5" style={{ color: 'var(--ps-ink-secondary)' }}>
                <span>Preferred Rail:</span>
                <select
                  value={acctPreferred}
                  onChange={(e) => setAcctPreferred(e.target.value as PayoutPreferredRail)}
                  className="px-2.5 py-1 text-xs rounded-md border"
                  style={{
                    backgroundColor: 'var(--ps-surface-2)',
                    borderColor: 'var(--ps-border-strong)',
                    color: 'var(--ps-ink)',
                  }}
                >
                  <option value="stripe">Stripe Global</option>
                  <option value="iban_sepa">IBAN / SEPA</option>
                  <option value="swift_wire">SWIFT International Wire</option>
                  <option value="upi">UPI (India)</option>
                  <option value="bank_transfer">Domestic Bank Transfer</option>
                </select>
              </label>
              <select
                value={acctType}
                onChange={(e) => setAcctType(e.target.value as BankAccountType)}
                className="px-2.5 py-1 text-xs rounded-md border"
                style={{
                  backgroundColor: 'var(--ps-surface-2)',
                  borderColor: 'var(--ps-border-strong)',
                  color: 'var(--ps-ink)',
                }}
              >
                <option value="savings">Savings Account</option>
                <option value="current">Current / Checking Account</option>
              </select>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowPayoutDrawer(false)}
                className="px-3.5 py-2 text-xs font-medium rounded-lg border cursor-pointer"
                style={{ borderColor: 'var(--ps-border-strong)', color: 'var(--ps-ink)' }}
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#D6B26E] text-[#050506] hover:bg-[#E5C689] disabled:opacity-50 cursor-pointer"
              >
                {busy ? 'Saving…' : 'Save Verified Payout Details'}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Inline Form: Issue Rent Bill / Return Money to Tenant / Direct Tenant Payment */}
      {createMode && (
        <form
          onSubmit={handleCreateSubmit}
          className="rounded-xl border p-5 space-y-4"
          style={{
            backgroundColor: 'var(--ps-surface)',
            borderColor: createMode === 'owner_return' ? '#157F56' : '#D6B26E',
          }}
        >
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold" style={{ color: 'var(--ps-ink)' }}>
                {createMode === 'owner_return'
                  ? 'Return Money to Tenant (Refund / Advance / Repair Reimbursement)'
                  : createMode === 'direct_pay'
                    ? 'Submit Monthly Rent Payment to Landowner'
                    : 'Issue Monthly Rent Demand'}
              </h3>
              {createMode === 'owner_return' && ownerReturnTargetAccount && (
                <p className="text-xs mt-1 text-[#157F56] font-mono">
                  Tenant Destination: {ownerReturnTargetAccount.accountHolderName}
                  {ownerReturnTargetAccount.upiId ? ` · UPI: ${ownerReturnTargetAccount.upiId}` : ''}
                  {ownerReturnTargetAccount.accountNumberMasked
                    ? ` · ${ownerReturnTargetAccount.bankName} ${ownerReturnTargetAccount.accountNumberMasked} (${ownerReturnTargetAccount.ifscCode})`
                    : ''}
                </p>
              )}
              {createMode === 'direct_pay' && directPayTargetAccount && (
                <p className="text-xs mt-1 text-[#D6B26E] font-mono">
                  Landowner Destination: {directPayTargetAccount.accountHolderName}
                  {directPayTargetAccount.upiId ? ` · UPI: ${directPayTargetAccount.upiId}` : ''}
                  {directPayTargetAccount.accountNumberMasked
                    ? ` · ${directPayTargetAccount.bankName} ${directPayTargetAccount.accountNumberMasked}`
                    : ''}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => setCreateMode(null)}
              className="p-1.5 rounded-lg hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
              aria-label="Close transaction form"
            >
              <X className="w-4 h-4" style={{ color: 'var(--ps-ink-muted)' }} />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            <label className="block space-y-1">
              <span className="text-[11px] font-medium" style={{ color: 'var(--ps-ink-secondary)' }}>
                Property
              </span>
              <select
                value={txPropertyId}
                onChange={(e) => setTxPropertyId(e.target.value)}
                required
                className="w-full px-3 py-2 text-xs rounded-lg border"
                style={{
                  backgroundColor: 'var(--ps-surface-2)',
                  borderColor: 'var(--ps-border-strong)',
                  color: 'var(--ps-ink)',
                }}
              >
                {properties.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="block space-y-1">
              <span className="text-[11px] font-medium" style={{ color: 'var(--ps-ink-secondary)' }}>
                Category
              </span>
              <select
                value={txCategory}
                onChange={(e) => setTxCategory(e.target.value as RentTransactionCategory)}
                className="w-full px-3 py-2 text-xs rounded-lg border"
                style={{
                  backgroundColor: 'var(--ps-surface-2)',
                  borderColor: 'var(--ps-border-strong)',
                  color: 'var(--ps-ink)',
                }}
              >
                {createMode === 'owner_return' ? (
                  <>
                    <option value="rent_refund">Pro-Rata Rent Refund</option>
                    <option value="advance_return">Advance Return</option>
                    <option value="deposit_balance_return">Deposit Balance Return</option>
                    <option value="repair_reimbursement">Repair Reimbursement</option>
                  </>
                ) : (
                  <>
                    <option value="monthly_rent">Monthly Rent</option>
                    <option value="maintenance">Society Maintenance</option>
                    <option value="utility_bill">Utility Share</option>
                  </>
                )}
              </select>
            </label>

            <label className="block space-y-1">
              <span className="text-[11px] font-medium" style={{ color: 'var(--ps-ink-secondary)' }}>
                Billing Period
              </span>
              <input
                type="text"
                value={txPeriod}
                onChange={(e) => setTxPeriod(e.target.value)}
                required
                placeholder="e.g. Jan 2027"
                className="w-full px-3 py-2 text-xs rounded-lg border"
                style={{
                  backgroundColor: 'var(--ps-surface-2)',
                  borderColor: 'var(--ps-border-strong)',
                  color: 'var(--ps-ink)',
                }}
              />
            </label>

            <label className="block space-y-1">
              <span className="text-[11px] font-medium" style={{ color: 'var(--ps-ink-secondary)' }}>
                Currency
              </span>
              <select
                value={txCurrency}
                onChange={(e) => setTxCurrency(e.target.value as SupportedCurrency)}
                className="w-full px-3 py-2 text-xs rounded-lg border"
                style={{
                  backgroundColor: 'var(--ps-surface-2)',
                  borderColor: 'var(--ps-border-strong)',
                  color: 'var(--ps-ink)',
                }}
              >
                {SUPPORTED_CURRENCIES.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.code} ({c.symbol})
                  </option>
                ))}
              </select>
            </label>

            <label className="block space-y-1">
              <span className="text-[11px] font-medium" style={{ color: 'var(--ps-ink-secondary)' }}>
                Amount ({txCurrency})
              </span>
              <input
                type="number"
                min={1}
                value={txAmount}
                onChange={(e) => setTxAmount(e.target.value)}
                required
                className="w-full px-3 py-2 text-xs font-mono rounded-lg border"
                style={{
                  backgroundColor: 'var(--ps-surface-2)',
                  borderColor: 'var(--ps-border-strong)',
                  color: 'var(--ps-ink)',
                }}
              />
            </label>

            {createMode === 'rent_bill' ? (
              <>
                <label className="block space-y-1">
                  <span className="text-[11px] font-medium" style={{ color: 'var(--ps-ink-secondary)' }}>
                    Due Date
                  </span>
                  <input
                    type="date"
                    value={txDueDate}
                    onChange={(e) => setTxDueDate(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-lg border"
                    style={{
                      backgroundColor: 'var(--ps-surface-2)',
                      borderColor: 'var(--ps-border-strong)',
                      color: 'var(--ps-ink)',
                    }}
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-[11px] font-medium" style={{ color: 'var(--ps-ink-secondary)' }}>
                    Late Fee (optional)
                  </span>
                  <input
                    type="number"
                    min={0}
                    value={txLateFee}
                    onChange={(e) => setTxLateFee(e.target.value)}
                    className="w-full px-3 py-2 text-xs font-mono rounded-lg border"
                    style={{
                      backgroundColor: 'var(--ps-surface-2)',
                      borderColor: 'var(--ps-border-strong)',
                      color: 'var(--ps-ink)',
                    }}
                  />
                </label>
              </>
            ) : (
              <>
                <label className="block space-y-1">
                  <span className="text-[11px] font-medium" style={{ color: 'var(--ps-ink-secondary)' }}>
                    Payment Rail
                  </span>
                  <select
                    value={txMethod}
                    onChange={(e) => setTxMethod(e.target.value as RentPaymentRail)}
                    className="w-full px-3 py-2 text-xs rounded-lg border"
                    style={{
                      backgroundColor: 'var(--ps-surface-2)',
                      borderColor: 'var(--ps-border-strong)',
                      color: 'var(--ps-ink)',
                    }}
                  >
                    <option value="stripe">Stripe Global</option>
                    <option value="iban_sepa">IBAN / SEPA Transfer</option>
                    <option value="swift_wire">SWIFT Wire</option>
                    <option value="upi">UPI Transfer</option>
                    <option value="imps_neft">IMPS / NEFT</option>
                    <option value="bank_transfer">Bank Transfer</option>
                  </select>
                </label>
                <label className="block space-y-1">
                  <span className="text-[11px] font-medium" style={{ color: 'var(--ps-ink-secondary)' }}>
                    UTR / Reference Number
                  </span>
                  <input
                    type="text"
                    value={txUtr}
                    onChange={(e) => setTxUtr(e.target.value)}
                    required
                    minLength={4}
                    placeholder="e.g. UPI639184772011"
                    className="w-full px-3 py-2 text-xs font-mono rounded-lg border"
                    style={{
                      backgroundColor: 'var(--ps-surface-2)',
                      borderColor: 'var(--ps-border-strong)',
                      color: 'var(--ps-ink)',
                    }}
                  />
                </label>
              </>
            )}

            <label className="block space-y-1 sm:col-span-2">
              <span className="text-[11px] font-medium" style={{ color: 'var(--ps-ink-secondary)' }}>
                Note / Reason
              </span>
              <input
                type="text"
                value={txNotes}
                onChange={(e) => setTxNotes(e.target.value)}
                placeholder="e.g. Plumbing invoice refund or monthly rent note"
                className="w-full px-3 py-2 text-xs rounded-lg border"
                style={{
                  backgroundColor: 'var(--ps-surface-2)',
                  borderColor: 'var(--ps-border-strong)',
                  color: 'var(--ps-ink)',
                }}
              />
            </label>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setCreateMode(null)}
              className="px-3.5 py-2 text-xs font-medium rounded-lg border cursor-pointer"
              style={{ borderColor: 'var(--ps-border-strong)', color: 'var(--ps-ink)' }}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className={`px-4 py-2 text-xs font-semibold rounded-lg disabled:opacity-50 cursor-pointer ${
                createMode === 'owner_return'
                  ? 'bg-[#157F56] text-white hover:bg-[#199465]'
                  : 'bg-[#D6B26E] text-[#050506] hover:bg-[#E5C689]'
              }`}
            >
              {busy
                ? 'Saving…'
                : createMode === 'owner_return'
                  ? 'Record Return to Tenant'
                  : createMode === 'direct_pay'
                    ? 'Submit Rent Payment'
                    : 'Issue Rent Demand'}
            </button>
          </div>
        </form>
      )}

      {/* Filter & Search Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              ['all', 'All Entries'],
              ['tenant_to_owner', 'Rent Payments'],
              ['owner_to_tenant', 'Returns to Tenant'],
              ['action_needed', 'Action Needed'],
            ] as Array<[LedgerFilter, string]>
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setLedgerFilter(id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer ${
                ledgerFilter === id ? 'bg-[#D6B26E]/15 text-[#D6B26E] border-[#D6B26E]/50' : ''
              }`}
              style={
                ledgerFilter === id
                  ? undefined
                  : {
                      backgroundColor: 'var(--ps-surface)',
                      borderColor: 'var(--ps-border)',
                      color: 'var(--ps-ink-secondary)',
                    }
              }
            >
              {label}
            </button>
          ))}
        </div>

        <div className="relative w-full md:w-72">
          <Search
            className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            style={{ color: 'var(--ps-ink-muted)' }}
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search period, UTR, UPI, property…"
            className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border"
            style={{
              backgroundColor: 'var(--ps-surface)',
              borderColor: 'var(--ps-border)',
              color: 'var(--ps-ink)',
            }}
          />
        </div>
      </div>

      {/* Bidirectional Rent & Owner Return Cards */}
      {scopedTransactions.length === 0 ? (
        <div
          className="rounded-xl border p-10 text-center space-y-2"
          style={{ backgroundColor: 'var(--ps-surface)', borderColor: 'var(--ps-border)' }}
        >
          <p className="text-sm font-medium" style={{ color: 'var(--ps-ink)' }}>
            No rent or payout entries match this filter.
          </p>
          <p className="text-xs" style={{ color: 'var(--ps-ink-secondary)' }}>
            Issue a monthly rent bill, submit a payment, or record a return to a tenant to populate
            the cryptographic ledger.
          </p>
        </div>
      ) : (
        <div className="space-y-3.5">
          {scopedTransactions.map((tx) => {
            const prop = propById.get(tx.propertyId);
            const isReturn = tx.direction === 'owner_to_tenant';
            const statusMeta = RENT_STATUS_META[tx.status];
            const catMeta = RENT_CATEGORY_META[tx.category];
            const totalPayable = tx.amountDue + tx.lateFee;
            const isPaying = payingTxId === tx.id;
            const isReceiptOpen = expandedReceiptId === tx.id;

            const upiUri =
              !isReturn && tx.targetUpiId
                ? buildUpiPayIntent({
                    upiId: tx.targetUpiId,
                    payeeName: tx.payeeName,
                    amount: totalPayable,
                    note: `${prop?.name || tx.propertyId} ${tx.billingPeriod} Rent`,
                    currency: tx.currency,
                  })
                : null;

            return (
              <article
                key={tx.id}
                className="rounded-xl border p-5 space-y-4 ps-macro-card"
                style={{ backgroundColor: 'var(--ps-surface)', borderColor: 'var(--ps-border)' }}
              >
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div className="flex items-start gap-3.5 min-w-0">
                    <div
                      className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                        isReturn
                          ? 'bg-[#157F56]/15 text-[#157F56]'
                          : 'bg-[#D6B26E]/15 text-[#D6B26E]'
                      }`}
                    >
                      {isReturn ? (
                        <ArrowUpRight className="w-5 h-5" />
                      ) : (
                        <ArrowDownLeft className="w-5 h-5" />
                      )}
                    </div>

                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold" style={{ color: 'var(--ps-ink)' }}>
                          {catMeta.label} · {tx.billingPeriod}
                        </span>
                        <StatusBadge label={statusMeta.label} tone={statusMeta.tone} />
                        <span
                          className="text-[11px] font-mono px-2 py-0.5 rounded border"
                          style={{
                            borderColor: 'var(--ps-border)',
                            color: 'var(--ps-ink-muted)',
                          }}
                        >
                          {isReturn ? 'Owner → Tenant' : 'Tenant → Owner'}
                        </span>
                      </div>

                      <p className="text-xs" style={{ color: 'var(--ps-ink-secondary)' }}>
                        <span className="font-medium" style={{ color: 'var(--ps-ink)' }}>
                          {prop?.name || tx.propertyId}
                        </span>{' '}
                        · From {tx.payerName} to {tx.payeeName}
                        {tx.dueDate && (tx.status === 'due' || tx.status === 'overdue')
                          ? ` · Due ${tx.dueDate}`
                          : ''}
                      </p>

                      {(tx.targetUpiId || tx.targetBankMasked || tx.utrReference || tx.cardLast4) && (
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-mono" style={{ color: 'var(--ps-ink-muted)' }}>
                          {tx.targetUpiId && <span>UPI: {tx.targetUpiId}</span>}
                          {tx.targetBankMasked && (
                            <span>
                              Bank: {tx.targetBankMasked}
                              {tx.targetIfsc ? ` (${tx.targetIfsc})` : ''}
                            </span>
                          )}
                          {tx.cardLast4 && (
                            <span className="text-[#D6B26E]">
                              {tx.cardBrand || 'Card'} ({tx.paymentMethod === 'debit_card' ? 'Debit' : 'Credit'}) •••• {tx.cardLast4}
                            </span>
                          )}
                          {tx.utrReference && (
                            <span className="text-[#157F56]">Ref: {tx.utrReference}</span>
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Right Amount + Action Controls */}
                  <div className="flex flex-col sm:flex-row sm:items-center gap-3 lg:shrink-0">
                    <div className="text-left sm:text-right">
                      <p className="text-lg font-semibold tabular-nums" style={{ color: 'var(--ps-ink)' }}>
                        {formatMoney(tx.amountPaid > 0 ? tx.amountPaid : totalPayable, tx.currency)}
                      </p>
                      {tx.lateFee > 0 && (
                        <p className="text-[11px] text-[#DC2626] tabular-nums">
                          Includes {formatMoney(tx.lateFee, tx.currency)} late fee
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {/* Tenant / Owner Gateway + Manual Pay Actions on Due/Overdue Rent */}
                      {!isReturn && (tx.status === 'due' || tx.status === 'overdue') && (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              setPayingTxId(null);
                              setGatewayTx(tx);
                            }}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#D6B26E] text-[#050506] hover:bg-[#E5C689] cursor-pointer"
                          >
                            <QrCode className="w-3.5 h-3.5" />
                            <span>Pay via Stripe / QR / Card</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setPayingTxId(isPaying ? null : tx.id);
                              setPayAmount(String(totalPayable));
                              setPayMethod('upi');
                              setPayUtr('');
                              setPayNotes('');
                            }}
                            className="px-2.5 py-1.5 text-xs font-medium rounded-lg border cursor-pointer"
                            style={{
                              borderColor: 'var(--ps-border-strong)',
                              color: 'var(--ps-ink-secondary)',
                            }}
                          >
                            {isPaying ? 'Close Manual' : 'Manual UTR'}
                          </button>
                        </>
                      )}

                      {/* Owner Verify Submitted Rent */}
                      {!isReturn && tx.status === 'payment_submitted' && isOwnerOrManager && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleVerifyClick(tx)}
                          className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#157F56] text-white hover:bg-[#199465] disabled:opacity-50 cursor-pointer"
                        >
                          Verify Receipt
                        </button>
                      )}

                      {/* Tenant Acknowledge Owner Money Return */}
                      {isReturn && tx.status === 'payment_submitted' && !isOwnerOrManager && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleVerifyClick(tx)}
                          className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#157F56] text-white hover:bg-[#199465] disabled:opacity-50 cursor-pointer"
                        >
                          Acknowledge Received
                        </button>
                      )}

                      {/* WhatsApp Message Copy (PM/Dealer workflow) */}
                      <button
                        type="button"
                        onClick={() =>
                          copyText(
                            `wa-${tx.id}`,
                            buildWhatsappMessage(tx),
                            'WhatsApp reminder / receipt',
                          )
                        }
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border cursor-pointer"
                        style={{
                          borderColor: 'var(--ps-border-strong)',
                          color: 'var(--ps-ink-secondary)',
                        }}
                        title="Copy WhatsApp-ready reminder or receipt message"
                      >
                        {copiedKey === `wa-${tx.id}` ? (
                          <Check className="w-3.5 h-3.5 text-[#157F56]" />
                        ) : (
                          <MessageCircle className="w-3.5 h-3.5 text-[#157F56]" />
                        )}
                        <span>WhatsApp</span>
                      </button>

                      {/* Receipt Inspector */}
                      {tx.amountPaid > 0 && (
                        <button
                          type="button"
                          onClick={() => setExpandedReceiptId(isReceiptOpen ? null : tx.id)}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border cursor-pointer"
                          style={{
                            borderColor: 'var(--ps-border-strong)',
                            color: 'var(--ps-ink-secondary)',
                          }}
                        >
                          <FileCheck2 className="w-3.5 h-3.5 text-[#D6B26E]" />
                          <span>Receipt</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {tx.notes && (
                  <p className="text-xs border-t pt-3" style={{ borderColor: 'var(--ps-border)', color: 'var(--ps-ink-secondary)' }}>
                    {tx.notes}
                  </p>
                )}

                {/* Inline Pay Rent Panel with UPI Deep-Link + UTR Submission */}
                {isPaying && (
                  <form
                    onSubmit={(e) => handlePaySubmit(e, tx)}
                    className="rounded-xl border p-4 space-y-3.5"
                    style={{ backgroundColor: 'var(--ps-surface-2)', borderColor: '#D6B26E' }}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div>
                        <p className="text-xs font-semibold" style={{ color: 'var(--ps-ink)' }}>
                          Complete Payment to {tx.payeeName}
                        </p>
                        <p className="text-[11px] font-mono mt-0.5" style={{ color: 'var(--ps-ink-muted)' }}>
                          {tx.targetUpiId ? `UPI: ${tx.targetUpiId}` : 'Add owner UPI in Payout Accounts'}
                          {tx.targetBankMasked ? ` · Bank: ${tx.targetBankMasked} (${tx.targetIfsc || ''})` : ''}
                        </p>
                      </div>
                      {upiUri && (
                        <div className="flex items-center gap-2">
                          <a
                            href={upiUri}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#157F56] text-white hover:bg-[#199465]"
                          >
                            <Smartphone className="w-3.5 h-3.5" />
                            <span>Open UPI App</span>
                          </a>
                          <button
                            type="button"
                            onClick={() => copyText(`upi-uri-${tx.id}`, upiUri, 'UPI payment link')}
                            className="px-2.5 py-1.5 text-xs rounded-lg border cursor-pointer"
                            style={{ borderColor: 'var(--ps-border-strong)', color: 'var(--ps-ink)' }}
                          >
                            Copy UPI Link
                          </button>
                        </div>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <label className="block space-y-1">
                        <span className="text-[11px] font-medium" style={{ color: 'var(--ps-ink-secondary)' }}>
                          Amount Paid ({tx.currency})
                        </span>
                        <input
                          type="number"
                          min={1}
                          value={payAmount}
                          onChange={(e) => setPayAmount(e.target.value)}
                          required
                          className="w-full px-3 py-2 text-xs font-mono rounded-lg border"
                          style={{
                            backgroundColor: 'var(--ps-surface)',
                            borderColor: 'var(--ps-border-strong)',
                            color: 'var(--ps-ink)',
                          }}
                        />
                      </label>
                      <label className="block space-y-1">
                        <span className="text-[11px] font-medium" style={{ color: 'var(--ps-ink-secondary)' }}>
                          Payment Rail
                        </span>
                        <select
                          value={payMethod}
                          onChange={(e) => setPayMethod(e.target.value as RentPaymentRail)}
                          className="w-full px-3 py-2 text-xs rounded-lg border"
                          style={{
                            backgroundColor: 'var(--ps-surface)',
                            borderColor: 'var(--ps-border-strong)',
                            color: 'var(--ps-ink)',
                          }}
                        >
                          <option value="upi">UPI</option>
                          <option value="imps_neft">IMPS / NEFT</option>
                          <option value="bank_transfer">Bank Transfer</option>
                        </select>
                      </label>
                      <label className="block space-y-1">
                        <span className="text-[11px] font-medium" style={{ color: 'var(--ps-ink-secondary)' }}>
                          UTR / Transaction Ref
                        </span>
                        <input
                          type="text"
                          value={payUtr}
                          onChange={(e) => setPayUtr(e.target.value)}
                          required
                          minLength={4}
                          placeholder="e.g. UPI635512908844"
                          className="w-full px-3 py-2 text-xs font-mono rounded-lg border"
                          style={{
                            backgroundColor: 'var(--ps-surface)',
                            borderColor: 'var(--ps-border-strong)',
                            color: 'var(--ps-ink)',
                          }}
                        />
                      </label>
                    </div>

                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setPayingTxId(null)}
                        className="px-3 py-1.5 text-xs rounded-lg border cursor-pointer"
                        style={{ borderColor: 'var(--ps-border-strong)', color: 'var(--ps-ink)' }}
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={busy}
                        className="px-4 py-1.5 text-xs font-semibold rounded-lg bg-[#D6B26E] text-[#050506] hover:bg-[#E5C689] disabled:opacity-50 cursor-pointer"
                      >
                        {busy ? 'Recording…' : 'Confirm Payment & Seal Receipt'}
                      </button>
                    </div>
                  </form>
                )}

                {/* Expandable Verifiable Cryptographic Receipt */}
                {isReceiptOpen && (
                  <div
                    className="rounded-xl border p-4 space-y-2.5 text-xs"
                    style={{ backgroundColor: 'var(--ps-surface-2)', borderColor: 'var(--ps-border-strong)' }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono uppercase tracking-[0.14em] text-[11px] text-[#D6B26E]">
                        Verifiable Digital Receipt · {tx.id}
                      </span>
                      {isDemoSession && <StatusBadge label="DEMO DATA" tone="slate" />}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 font-mono text-[11px]">
                      <div>
                        <p style={{ color: 'var(--ps-ink-muted)' }}>PAID AT</p>
                        <p style={{ color: 'var(--ps-ink)' }}>{tx.paidAt ? formatTimestamp(tx.paidAt) : '—'}</p>
                      </div>
                      <div>
                        <p style={{ color: 'var(--ps-ink-muted)' }}>UTR REFERENCE</p>
                        <p style={{ color: 'var(--ps-ink)' }}>{tx.utrReference || '—'}</p>
                      </div>
                      <div>
                        <p style={{ color: 'var(--ps-ink-muted)' }}>CONFIRMED BY</p>
                        <p style={{ color: 'var(--ps-ink)' }}>
                          {tx.verifiedByName || 'Awaiting counterparty confirmation'}
                        </p>
                      </div>
                      <div>
                        <p style={{ color: 'var(--ps-ink-muted)' }}>SHA-256 SEAL</p>
                        <p className="truncate" style={{ color: '#157F56' }}>
                          {tx.receiptHash ? `${tx.receiptHash.slice(0, 18)}…` : 'Recorded'}
                        </p>
                      </div>
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
      {/* PCI-Safe Global Payment Gateway Modal (Stripe, UPI QR, Credit Card, Debit Card) */}
      {gatewayTx && (
        <PaymentGatewayModal
          open={Boolean(gatewayTx)}
          onClose={() => setGatewayTx(null)}
          targetType="rent"
          targetId={gatewayTx.id}
          propertyId={gatewayTx.propertyId}
          propertyName={propById.get(gatewayTx.propertyId)?.name || gatewayTx.propertyId}
          title={`${RENT_CATEGORY_META[gatewayTx.category].label} · ${gatewayTx.billingPeriod}`}
          payeeName={gatewayTx.payeeName}
          payeeUpiId={gatewayTx.targetUpiId || ownerPayoutAccount?.upiId}
          customerEmail={profile.email}
          amount={gatewayTx.amountDue + gatewayTx.lateFee}
          currency={gatewayTx.currency}
          isDemoSession={isDemoSession}
          onPaymentSuccess={async (receipt) => {
            if (onGatewayPaymentComplete) {
              await onGatewayPaymentComplete(gatewayTx, receipt);
            }
            setNotice(
              `Gateway payment captured via ${receipt.methodLabel} (Ref ${receipt.gatewayRef}).`,
            );
          }}
        />
      )}
    </div>
  );
};
