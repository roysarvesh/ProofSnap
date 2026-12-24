import React, { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Check,
  MessageCircle,
  Plus,
  QrCode,
  Receipt,
  ShieldAlert,
  Wallet,
} from 'lucide-react';
import { PaymentGatewayModal } from '../components/PaymentGatewayModal';
import type { GatewayCheckoutResponse } from '../services/apiClient';
import {
  computeDepositSummary,
  DEPOSIT_CUSTODY_META,
  DEPOSIT_STATUS_META,
  SUPPORTED_CURRENCIES,
  type AnnexureLink,
  type DepositCustodyType,
  type DepositDeductionCategory,
  type Property,
  type SecurityDepositLedger,
  type SupportedCurrency,
  type UserProfile,
  type VisualFinding,
} from '../types/domain';
import { formatMoney, formatTimestamp, humanizeLabel } from '../utils/format';

interface DepositsPageProps {
  profile: UserProfile;
  properties: Property[];
  deposits: SecurityDepositLedger[];
  findings: VisualFinding[];
  isDemoSession: boolean;
  onCreateDemand: (params: {
    propertyId: string;
    leaseReference: string;
    currency: SupportedCurrency;
    monthlyRent: number;
    demandedAmount: number;
    custodyType: DepositCustodyType;
    dueDate?: string;
    tenantName?: string;
    notes?: string;
  }) => Promise<void>;
  onRecordPayment: (
    depositId: string,
    params: { paidAmount: number; paymentMethod: string; paymentReference: string },
  ) => Promise<void>;
  onVerifyPayment: (depositId: string) => Promise<void>;
  onAddDeduction: (
    depositId: string,
    params: {
      description: string;
      category: DepositDeductionCategory;
      amount: number;
      linkedFindingId?: string;
      evidenceNote?: string;
    },
  ) => Promise<void>;
  onReviewDeduction: (
    depositId: string,
    deductionId: string,
    params: { status: 'accepted' | 'disputed' | 'waived'; note?: string },
  ) => Promise<void>;
  onRecordRefund: (
    depositId: string,
    params: { returnedAmount: number; refundMethod: string; refundReference: string; notes?: string },
  ) => Promise<void>;
  onAcknowledgeRefund: (depositId: string) => Promise<void>;
  onGenerateWhatsappAnnexure: (deposit: SecurityDepositLedger, property: Property) => Promise<AnnexureLink>;
  onGatewayPaymentComplete?: (
    deposit: SecurityDepositLedger,
    receipt: GatewayCheckoutResponse,
  ) => Promise<void>;
  onOpenInspection?: (inspectionId: string) => void;
}

const STATUS_FILTERS: Array<{ id: string; label: string }> = [
  { id: 'all', label: 'All Ledgers' },
  { id: 'demand_issued', label: 'Demand Pending' },
  { id: 'held', label: 'Paid & Held' },
  { id: 'settlement_pending', label: 'Settling' },
  { id: 'returned_group', label: 'Returned' },
];

const TONE_TEXT: Record<'emerald' | 'amber' | 'crimson' | 'slate', string> = {
  emerald: 'text-[#0F6B48]',
  amber: 'text-[#B45309]',
  crimson: 'text-[#991B1B]',
  slate: 'text-[#526071]',
};

export const DepositsPage: React.FC<DepositsPageProps> = ({
  profile,
  properties,
  deposits,
  findings,
  isDemoSession,
  onCreateDemand,
  onRecordPayment,
  onVerifyPayment,
  onAddDeduction,
  onReviewDeduction,
  onRecordRefund,
  onAcknowledgeRefund,
  onGenerateWhatsappAnnexure,
  onGatewayPaymentComplete,
  onOpenInspection,
}) => {
  const [statusFilter, setStatusFilter] = useState('all');
  const [selectedDepositId, setSelectedDepositId] = useState<string | null>(
    deposits[0]?.id || null,
  );
  const [showDemandForm, setShowDemandForm] = useState(false);
  const [activeAction, setActiveAction] = useState<'none' | 'pay' | 'deduction' | 'refund'>('none');
  const [gatewayOpen, setGatewayOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successNote, setSuccessNote] = useState<string | null>(null);
  const [generatedLink, setGeneratedLink] = useState<AnnexureLink | null>(null);

  // Demand form
  const [demandPropertyId, setDemandPropertyId] = useState(properties[0]?.id || '');
  const [demandCurrency, setDemandCurrency] = useState<SupportedCurrency>(
    properties[0]?.defaultCurrency || 'INR',
  );
  const [leaseRef, setLeaseRef] = useState('AGR-NCR-2026-0412');
  const [monthlyRent, setMonthlyRent] = useState('35000');
  const [demandedAmount, setDemandedAmount] = useState('70000');
  const [custodyType, setCustodyType] = useState<DepositCustodyType>('escrow_locker');
  const [demandTenantName, setDemandTenantName] = useState('');
  const [demandNotes, setDemandNotes] = useState('');

  // Payment form
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState('UPI Escrow Transfer');
  const [payRef, setPayRef] = useState('');

  // Deduction form
  const [dedDesc, setDedDesc] = useState('');
  const [dedCat, setDedCat] = useState<DepositDeductionCategory>('damage');
  const [dedAmt, setDedAmt] = useState('');
  const [dedFindingId, setDedFindingId] = useState('');
  const [dedEvidenceNote, setDedEvidenceNote] = useState('');

  // Refund form
  const [refundAmt, setRefundAmt] = useState('');
  const [refundMethod, setRefundMethod] = useState('NEFT Escrow Release');
  const [refundRef, setRefundRef] = useState('');
  const [refundNotes, setRefundNotes] = useState('');

  const isManagerOrLandlord =
    profile.role === 'landlord' || profile.role === 'property_manager' || profile.role === 'admin';

  const propById = useMemo(
    () => new Map(properties.map((p) => [p.id, p])),
    [properties],
  );

  const filteredDeposits = useMemo(() => {
    return deposits.filter((d) => {
      if (statusFilter === 'all') return true;
      if (statusFilter === 'returned_group') {
        return d.status === 'returned' || d.status === 'partially_returned';
      }
      return d.status === statusFilter;
    });
  }, [deposits, statusFilter]);

  const selectedDeposit = useMemo(() => {
    return (
      filteredDeposits.find((d) => d.id === selectedDepositId) ||
      filteredDeposits[0] ||
      deposits[0] ||
      null
    );
  }, [filteredDeposits, selectedDepositId, deposits]);

  const selectedProperty = selectedDeposit ? propById.get(selectedDeposit.propertyId) : undefined;
  const propertyFindings = useMemo(
    () => (selectedDeposit ? findings.filter((f) => f.propertyId === selectedDeposit.propertyId) : []),
    [findings, selectedDeposit],
  );

  const portfolioTotals = useMemo(() => {
    let demanded = 0;
    let paid = 0;
    let returned = 0;
    let pending = 0;
    for (const d of deposits) {
      const s = computeDepositSummary(d);
      demanded += d.demandedAmount;
      paid += d.paidAmount;
      returned += d.returnedAmount;
      pending += s.pendingRefundToTenant;
    }
    return { demanded, paid, returned, pending };
  }, [deposits]);

  const runAction = async (fn: () => Promise<void>, okMessage: string) => {
    setBusy(true);
    setError(null);
    setSuccessNote(null);
    try {
      await fn();
      setSuccessNote(okMessage);
      setActiveAction('none');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Operation failed.');
    } finally {
      setBusy(false);
    }
  };

  if (properties.length === 0) {
    return (
      <div className="bg-white border border-[#E6E3DC] rounded-xl p-10 text-center space-y-3">
        <Wallet className="w-8 h-8 mx-auto text-[#6B778C]" />
        <h2 className="text-lg font-semibold text-[#0F1E36]">No security deposit ledgers yet</h2>
        <p className="text-sm text-[#526071] max-w-md mx-auto">
          Register a rental property or switch into Demo Mode to inspect end-to-end deposit demands,
          tenant payments, evidence-linked deductions, and move-out refunds.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1.5">
          <p className="text-xs font-mono text-[#6B778C]">
            Security Deposit Ledger · Transparent Move-In to Move-Out Money Trail
          </p>
          <h1 className="text-2xl font-semibold tracking-tight text-[#0F1E36]">
            Security deposits & refunds
          </h1>
          <p className="text-sm text-[#526071] max-w-2xl">
            Every rupee demanded, paid by the tenant, held in custody, deducted against documented
            evidence, and returned back at move-out is visible to both parties.
          </p>
        </div>

        {isManagerOrLandlord && (
          <button
            type="button"
            onClick={() => setShowDemandForm((v) => !v)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#157F56] hover:bg-[#0F6B48] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Issue Deposit Demand</span>
          </button>
        )}
      </div>

      {/* Portfolio Totals Strip (Single-Elevation, Zero Nested Cards) */}
      <div className="bg-white border border-[#E6E3DC] rounded-xl grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-[#E6E3DC]">
        <div className="p-5">
          <p className="text-xs text-[#6B778C]">Total Demanded</p>
          <p className="mt-1.5 text-2xl font-semibold text-[#0F1E36] font-mono tabular-nums">
            {formatMoney(portfolioTotals.demanded, 'INR')}
          </p>
          <p className="mt-1 text-xs text-[#6B778C]">{deposits.length} active or settled leases</p>
        </div>
        <div className="p-5">
          <p className="text-xs text-[#6B778C]">Paid by Tenants</p>
          <p className="mt-1.5 text-2xl font-semibold text-[#0F6B48] font-mono tabular-nums">
            {formatMoney(portfolioTotals.paid, 'INR')}
          </p>
          <p className="mt-1 text-xs text-[#6B778C]">Verified receipts logged</p>
        </div>
        <div className="p-5">
          <p className="text-xs text-[#6B778C]">Held / Pending Return</p>
          <p className="mt-1.5 text-2xl font-semibold text-[#B45309] font-mono tabular-nums">
            {formatMoney(portfolioTotals.pending, 'INR')}
          </p>
          <p className="mt-1 text-xs text-[#6B778C]">After accepted deductions</p>
        </div>
        <div className="p-5">
          <p className="text-xs text-[#6B778C]">Returned Back</p>
          <p className="mt-1.5 text-2xl font-semibold text-[#0F1E36] font-mono tabular-nums">
            {formatMoney(portfolioTotals.returned, 'INR')}
          </p>
          <p className="mt-1 text-xs text-[#6B778C]">Refunded on move-out</p>
        </div>
      </div>

      {/* Inline Feedback */}
      {error && (
        <div className="p-4 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#991B1B] flex items-center justify-between gap-3">
          <span>{error}</span>
          <button type="button" onClick={() => setError(null)} className="font-semibold cursor-pointer">
            Dismiss
          </button>
        </div>
      )}
      {successNote && (
        <div className="p-4 rounded-xl bg-[#ECFDF5] border border-[#A7F3D0] text-xs text-[#065F46] flex items-center justify-between gap-3">
          <span>{successNote}</span>
          <button type="button" onClick={() => setSuccessNote(null)} className="font-semibold cursor-pointer">
            Dismiss
          </button>
        </div>
      )}

      {/* Create Demand Drawer */}
      {showDemandForm && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            runAction(
              () =>
                onCreateDemand({
                  propertyId: demandPropertyId || properties[0].id,
                  leaseReference: leaseRef,
                  currency: demandCurrency,
                  monthlyRent: Number(monthlyRent) || 0,
                  demandedAmount: Number(demandedAmount) || 0,
                  custodyType,
                  tenantName: demandTenantName || undefined,
                  notes: demandNotes || undefined,
                }),
              'Security deposit demand issued and added to the audit chain.',
            ).then(() => setShowDemandForm(false));
          }}
          className="bg-white border border-[#E6E3DC] rounded-xl p-6 space-y-4"
        >
          <div className="flex items-center justify-between gap-4">
            <h2 className="text-base font-semibold text-[#0F1E36]">Issue new security deposit demand</h2>
            <button
              type="button"
              onClick={() => setShowDemandForm(false)}
              className="text-xs text-[#6B778C] hover:text-[#0F1E36] cursor-pointer"
            >
              Cancel
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <label className="space-y-1 text-xs text-[#42526E]">
              <span>Property</span>
              <select
                value={demandPropertyId}
                onChange={(e) => {
                  const nextId = e.target.value;
                  setDemandPropertyId(nextId);
                  const prop = propById.get(nextId);
                  if (prop?.defaultCurrency) setDemandCurrency(prop.defaultCurrency);
                }}
                className="w-full px-3 py-2 bg-[#F8F7F4] border border-[#DCD8CE] rounded-lg text-sm text-[#0F1E36]"
              >
                {properties.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.id})
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1 text-xs text-[#42526E]">
              <span>Lease Reference</span>
              <input
                required
                value={leaseRef}
                onChange={(e) => setLeaseRef(e.target.value)}
                className="w-full px-3 py-2 bg-[#F8F7F4] border border-[#DCD8CE] rounded-lg text-sm text-[#0F1E36] font-mono"
              />
            </label>
            <label className="space-y-1 text-xs text-[#42526E]">
              <span>Currency</span>
              <select
                value={demandCurrency}
                onChange={(e) => setDemandCurrency(e.target.value as SupportedCurrency)}
                className="w-full px-3 py-2 bg-[#F8F7F4] border border-[#DCD8CE] rounded-lg text-sm text-[#0F1E36]"
              >
                {SUPPORTED_CURRENCIES.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.code} ({c.symbol}) — {c.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1 text-xs text-[#42526E]">
              <span>Custody Mode</span>
              <select
                value={custodyType}
                onChange={(e) => setCustodyType(e.target.value as DepositCustodyType)}
                className="w-full px-3 py-2 bg-[#F8F7F4] border border-[#DCD8CE] rounded-lg text-sm text-[#0F1E36]"
              >
                <option value="escrow_locker">Escrow Locker</option>
                <option value="landlord_direct">Landlord Held</option>
                <option value="surety_bond">Zero-Deposit Surety Bond</option>
              </select>
            </label>
            <label className="space-y-1 text-xs text-[#42526E]">
              <span>Monthly Rent ({demandCurrency})</span>
              <input
                type="number"
                min={0}
                required
                value={monthlyRent}
                onChange={(e) => setMonthlyRent(e.target.value)}
                className="w-full px-3 py-2 bg-[#F8F7F4] border border-[#DCD8CE] rounded-lg text-sm text-[#0F1E36] font-mono tabular-nums"
              />
            </label>
            <label className="space-y-1 text-xs text-[#42526E]">
              <span>Security Deposit Demanded ({demandCurrency})</span>
              <input
                type="number"
                min={1}
                required
                value={demandedAmount}
                onChange={(e) => setDemandedAmount(e.target.value)}
                className="w-full px-3 py-2 bg-[#F8F7F4] border border-[#DCD8CE] rounded-lg text-sm text-[#0F1E36] font-mono tabular-nums"
              />
            </label>
            <label className="space-y-1 text-xs text-[#42526E]">
              <span>Tenant Name (optional)</span>
              <input
                value={demandTenantName}
                onChange={(e) => setDemandTenantName(e.target.value)}
                placeholder="e.g. Neha Singh"
                className="w-full px-3 py-2 bg-[#F8F7F4] border border-[#DCD8CE] rounded-lg text-sm text-[#0F1E36]"
              />
            </label>
          </div>
          <label className="block space-y-1 text-xs text-[#42526E]">
            <span>Terms / Notes</span>
            <input
              value={demandNotes}
              onChange={(e) => setDemandNotes(e.target.value)}
              placeholder="e.g. 2-month deposit cap aligned with state tenancy rules; refundable within 15 days of move-out."
              className="w-full px-3 py-2 bg-[#F8F7F4] border border-[#DCD8CE] rounded-lg text-sm text-[#0F1E36]"
            />
          </label>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowDemandForm(false)}
              className="px-4 py-2 text-xs font-medium text-[#42526E] border border-[#DCD8CE] rounded-lg cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="px-4 py-2 text-xs font-medium text-white bg-[#157F56] hover:bg-[#0F6B48] rounded-lg cursor-pointer"
            >
              {busy ? 'Issuing…' : 'Create Demand'}
            </button>
          </div>
        </form>
      )}

      {/* Segmented Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-[#EFECE6] rounded-lg">
          {STATUS_FILTERS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                statusFilter === tab.id
                  ? 'bg-white text-[#0F1E36] shadow-xs'
                  : 'text-[#526071] hover:text-[#0F1E36]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
        {isDemoSession && (
          <p className="text-xs font-mono text-[#B45309]">DEMO DATA · Fictional INR transactions</p>
        )}
      </div>

      {/* Ledger Table */}
      <div className="bg-white border border-[#E6E3DC] rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#E6E3DC] bg-[#F8F7F4]/70 text-xs font-medium text-[#6B778C]">
                <th className="py-3 px-4">Property & Lease</th>
                <th className="py-3 px-4">Custody</th>
                <th className="py-3 px-4 text-right">Demanded</th>
                <th className="py-3 px-4 text-right">Paid by Tenant</th>
                <th className="py-3 px-4 text-right">Deductions</th>
                <th className="py-3 px-4 text-right">Returned Back</th>
                <th className="py-3 px-4">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFECE6] text-sm">
              {filteredDeposits.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 px-4 text-center text-xs text-[#6B778C]">
                    No deposit ledgers match this filter.
                  </td>
                </tr>
              ) : (
                filteredDeposits.map((dep) => {
                  const prop = propById.get(dep.propertyId);
                  const sum = computeDepositSummary(dep);
                  const meta = DEPOSIT_STATUS_META[dep.status];
                  const active = selectedDeposit?.id === dep.id;
                  return (
                    <tr
                      key={dep.id}
                      onClick={() => {
                        setSelectedDepositId(dep.id);
                        setActiveAction('none');
                        setGeneratedLink(null);
                      }}
                      className={`cursor-pointer transition-colors ${
                        active ? 'bg-[#F3F1EC]' : 'hover:bg-[#F8F7F4]'
                      }`}
                    >
                      <td className="py-3.5 px-4">
                        <p className="font-medium text-[#0F1E36]">{prop?.name || dep.propertyId}</p>
                        <p className="text-xs text-[#6B778C] font-mono">
                          {dep.leaseReference} · {dep.tenantName || 'Pending Tenant'}
                        </p>
                      </td>
                      <td className="py-3.5 px-4 text-xs text-[#42526E]">
                        {DEPOSIT_CUSTODY_META[dep.custodyType]}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums text-[#0F1E36]">
                        {formatMoney(dep.demandedAmount, dep.currency)}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums text-[#0F6B48]">
                        {formatMoney(dep.paidAmount, dep.currency)}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums text-[#526071]">
                        {formatMoney(sum.approvedDeductions, dep.currency)}
                        {sum.disputedDeductions > 0 && (
                          <span className="block text-[11px] text-[#991B1B]">
                            +{formatMoney(sum.disputedDeductions, dep.currency)} disputed
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums font-medium text-[#0F1E36]">
                        {formatMoney(dep.returnedAmount, dep.currency)}
                      </td>
                      <td className={`py-3.5 px-4 text-xs font-medium whitespace-nowrap ${TONE_TEXT[meta.tone]}`}>
                        {meta.label}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Selected Deposit Full Transparency Detail */}
      {selectedDeposit && selectedProperty && (
        <DepositDetailPanel
          deposit={selectedDeposit}
          property={selectedProperty}
          findings={propertyFindings}
          isManagerOrLandlord={isManagerOrLandlord}
          busy={busy}
          activeAction={activeAction}
          setActiveAction={(next) => {
            setActiveAction(next);
            if (next === 'pay') {
              setPayAmount(
                String(
                  Math.max(0, selectedDeposit.demandedAmount - selectedDeposit.paidAmount) ||
                    selectedDeposit.demandedAmount,
                ),
              );
            }
            if (next === 'refund') {
              const s = computeDepositSummary(selectedDeposit);
              setRefundAmt(String(s.projectedRefund));
            }
          }}
          payAmount={payAmount}
          setPayAmount={setPayAmount}
          payMethod={payMethod}
          setPayMethod={setPayMethod}
          payRef={payRef}
          setPayRef={setPayRef}
          dedDesc={dedDesc}
          setDedDesc={setDedDesc}
          dedCat={dedCat}
          setDedCat={setDedCat}
          dedAmt={dedAmt}
          setDedAmt={setDedAmt}
          dedFindingId={dedFindingId}
          setDedFindingId={setDedFindingId}
          dedEvidenceNote={dedEvidenceNote}
          setDedEvidenceNote={setDedEvidenceNote}
          refundAmt={refundAmt}
          setRefundAmt={setRefundAmt}
          refundMethod={refundMethod}
          setRefundMethod={setRefundMethod}
          refundRef={refundRef}
          setRefundRef={setRefundRef}
          refundNotes={refundNotes}
          setRefundNotes={setRefundNotes}
          generatedLink={generatedLink}
          onSubmitPay={() =>
            runAction(
              () =>
                onRecordPayment(selectedDeposit.id, {
                  paidAmount: Number(payAmount) || 0,
                  paymentMethod: payMethod,
                  paymentReference: payRef,
                }),
              'Tenant payment recorded and logged to the audit chain.',
            )
          }
          onVerifyPayment={() =>
            runAction(
              () => onVerifyPayment(selectedDeposit.id),
              'Deposit receipt confirmed by landlord/manager.',
            )
          }
          onSubmitDeduction={() =>
            runAction(
              () =>
                onAddDeduction(selectedDeposit.id, {
                  description: dedDesc,
                  category: dedCat,
                  amount: dedCat === 'normal_wear_excluded' ? 0 : Number(dedAmt) || 0,
                  linkedFindingId: dedFindingId || undefined,
                  evidenceNote: dedEvidenceNote || undefined,
                }),
              'Deduction item added transparently to the settlement ledger.',
            ).then(() => {
              setDedDesc('');
              setDedAmt('');
              setDedEvidenceNote('');
            })
          }
          onReviewDeduction={(deductionId, status, note) =>
            runAction(
              () => onReviewDeduction(selectedDeposit.id, deductionId, { status, note }),
              `Deduction marked as ${status}.`,
            )
          }
          onSubmitRefund={() =>
            runAction(
              () =>
                onRecordRefund(selectedDeposit.id, {
                  returnedAmount: Number(refundAmt) || 0,
                  refundMethod,
                  refundReference: refundRef,
                  notes: refundNotes || undefined,
                }),
              'Move-out security refund payout recorded.',
            )
          }
          onAcknowledgeRefund={() =>
            runAction(
              () => onAcknowledgeRefund(selectedDeposit.id),
              'Tenant refund receipt acknowledged.',
            )
          }
          onShareWhatsapp={async () => {
            setBusy(true);
            setError(null);
            try {
              const link = await onGenerateWhatsappAnnexure(selectedDeposit, selectedProperty);
              setGeneratedLink(link);
              setSuccessNote('WhatsApp verification annexure link created (no login required).');
            } catch (err) {
              setError(err instanceof Error ? err.message : 'Unable to create annexure link.');
            } finally {
              setBusy(false);
            }
          }}
          onOpenGateway={() => {
            setActiveAction('none');
            setGatewayOpen(true);
          }}
          onOpenInspection={onOpenInspection}
        />
      )}

      {selectedDeposit && selectedProperty && (
        <PaymentGatewayModal
          open={gatewayOpen}
          onClose={() => setGatewayOpen(false)}
          targetType="deposit"
          targetId={selectedDeposit.id}
          propertyId={selectedDeposit.propertyId}
          propertyName={selectedProperty.name}
          title={`Security Deposit · ${selectedDeposit.leaseReference}`}
          payeeName={selectedDeposit.landlordName}
          customerEmail={profile.email}
          amount={Math.max(1, selectedDeposit.demandedAmount - selectedDeposit.paidAmount)}
          currency={selectedDeposit.currency}
          isDemoSession={isDemoSession}
          onPaymentSuccess={async (receipt) => {
            if (onGatewayPaymentComplete) {
              await onGatewayPaymentComplete(selectedDeposit, receipt);
            }
            setSuccessNote(
              `Security deposit captured via ${receipt.methodLabel} (Ref ${receipt.gatewayRef}).`,
            );
          }}
        />
      )}
    </div>
  );
};

interface DepositDetailPanelProps {
  deposit: SecurityDepositLedger;
  property: Property;
  findings: VisualFinding[];
  isManagerOrLandlord: boolean;
  busy: boolean;
  activeAction: 'none' | 'pay' | 'deduction' | 'refund';
  setActiveAction: (a: 'none' | 'pay' | 'deduction' | 'refund') => void;
  payAmount: string;
  setPayAmount: (v: string) => void;
  payMethod: string;
  setPayMethod: (v: string) => void;
  payRef: string;
  setPayRef: (v: string) => void;
  dedDesc: string;
  setDedDesc: (v: string) => void;
  dedCat: DepositDeductionCategory;
  setDedCat: (v: DepositDeductionCategory) => void;
  dedAmt: string;
  setDedAmt: (v: string) => void;
  dedFindingId: string;
  setDedFindingId: (v: string) => void;
  dedEvidenceNote: string;
  setDedEvidenceNote: (v: string) => void;
  refundAmt: string;
  setRefundAmt: (v: string) => void;
  refundMethod: string;
  setRefundMethod: (v: string) => void;
  refundRef: string;
  setRefundRef: (v: string) => void;
  refundNotes: string;
  setRefundNotes: (v: string) => void;
  generatedLink: AnnexureLink | null;
  onSubmitPay: () => void;
  onVerifyPayment: () => void;
  onSubmitDeduction: () => void;
  onReviewDeduction: (id: string, status: 'accepted' | 'disputed' | 'waived', note?: string) => void;
  onSubmitRefund: () => void;
  onAcknowledgeRefund: () => void;
  onShareWhatsapp: () => void;
  onOpenGateway: () => void;
  onOpenInspection?: (inspectionId: string) => void;
}

const DepositDetailPanel: React.FC<DepositDetailPanelProps> = ({
  deposit,
  property,
  findings,
  isManagerOrLandlord,
  busy,
  activeAction,
  setActiveAction,
  payAmount,
  setPayAmount,
  payMethod,
  setPayMethod,
  payRef,
  setPayRef,
  dedDesc,
  setDedDesc,
  dedCat,
  setDedCat,
  dedAmt,
  setDedAmt,
  dedFindingId,
  setDedFindingId,
  dedEvidenceNote,
  setDedEvidenceNote,
  refundAmt,
  setRefundAmt,
  refundMethod,
  setRefundMethod,
  refundRef,
  setRefundRef,
  refundNotes,
  setRefundNotes,
  generatedLink,
  onSubmitPay,
  onVerifyPayment,
  onSubmitDeduction,
  onReviewDeduction,
  onSubmitRefund,
  onAcknowledgeRefund,
  onShareWhatsapp,
  onOpenGateway,
  onOpenInspection,
}) => {
  const sum = computeDepositSummary(deposit);
  const statusMeta = DEPOSIT_STATUS_META[deposit.status];
  const baseTotal = Math.max(deposit.demandedAmount, deposit.paidAmount, 1);
  const returnedPct = Math.min(100, (deposit.returnedAmount / baseTotal) * 100);
  const dedPct = Math.min(100 - returnedPct, (sum.acceptedDeductions / baseTotal) * 100);
  const heldPct = Math.max(
    0,
    Math.min(100 - returnedPct - dedPct, ((deposit.paidAmount - deposit.returnedAmount - sum.acceptedDeductions) / baseTotal) * 100),
  );

  return (
    <section className="bg-white border border-[#E6E3DC] rounded-xl overflow-hidden">
      {/* Header Row */}
      <div className="p-6 border-b border-[#E6E3DC] flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2 text-xs text-[#6B778C]">
            <span className="font-mono">{deposit.id}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono">{deposit.leaseReference}</span>
            <span aria-hidden="true">·</span>
            <span className={`font-medium ${TONE_TEXT[statusMeta.tone]}`}>{statusMeta.label}</span>
          </div>
          <h2 className="text-xl font-semibold text-[#0F1E36]">
            {property.name} — {property.unitNumber || property.address}
          </h2>
          <p className="text-xs text-[#526071]">
            Landlord: {deposit.landlordName} · Tenant: {deposit.tenantName || 'Pending assignment'} ·{' '}
            {DEPOSIT_CUSTODY_META[deposit.custodyType]}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={onShareWhatsapp}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#157F56] hover:bg-[#0F6B48] rounded-lg whitespace-nowrap cursor-pointer"
          >
            <MessageCircle className="w-3.5 h-3.5" />
            <span>Send Lease Annexure on WhatsApp</span>
          </button>
          {deposit.paidAmount < deposit.demandedAmount && (
            <>
              <button
                type="button"
                onClick={onOpenGateway}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#050506] bg-[#D6B26E] hover:bg-[#E5C689] rounded-lg whitespace-nowrap cursor-pointer"
              >
                <QrCode className="w-3.5 h-3.5" />
                <span>Pay via Stripe / QR / Card</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveAction(activeAction === 'pay' ? 'none' : 'pay')}
                className="px-3.5 py-2 text-xs font-medium text-white bg-[#157F56] hover:bg-[#0F6B48] rounded-lg whitespace-nowrap cursor-pointer"
              >
                Record Manual Payment
              </button>
            </>
          )}
          {deposit.paidAmount > 0 && !deposit.paymentVerifiedByLandlord && isManagerOrLandlord && (
            <button
              type="button"
              disabled={busy}
              onClick={onVerifyPayment}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#0F1E36] hover:bg-[#1B2F52] rounded-lg whitespace-nowrap cursor-pointer"
            >
              <Check className="w-3.5 h-3.5" />
              <span>Confirm Receipt</span>
            </button>
          )}
          {deposit.paidAmount > 0 && isManagerOrLandlord && (
            <button
              type="button"
              onClick={() => setActiveAction(activeAction === 'deduction' ? 'none' : 'deduction')}
              className="px-3.5 py-2 text-xs font-medium text-[#0F1E36] border border-[#DCD8CE] hover:bg-[#F3F1EC] rounded-lg whitespace-nowrap cursor-pointer"
            >
              Add Deduction
            </button>
          )}
          {deposit.paidAmount > 0 && deposit.returnedAmount < deposit.paidAmount && isManagerOrLandlord && (
            <button
              type="button"
              onClick={() => setActiveAction(activeAction === 'refund' ? 'none' : 'refund')}
              className="px-3.5 py-2 text-xs font-medium text-white bg-[#0F1E36] hover:bg-[#1B2F52] rounded-lg whitespace-nowrap cursor-pointer"
            >
              Record Refund Payout
            </button>
          )}
          {deposit.returnedAmount > 0 && !deposit.refundAcknowledgedByTenant && (
            <button
              type="button"
              disabled={busy}
              onClick={onAcknowledgeRefund}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#157F56] hover:bg-[#0F6B48] rounded-lg whitespace-nowrap cursor-pointer"
            >
              <Check className="w-3.5 h-3.5" />
              <span>Acknowledge Refund Received</span>
            </button>
          )}
        </div>
      </div>

      {/* WhatsApp Share Result Banner */}
      {generatedLink && (
        <div className="px-6 py-4 bg-[#ECFDF5] border-b border-[#A7F3D0] flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="space-y-0.5 min-w-0">
            <p className="font-semibold text-[#065F46]">
              No-login WhatsApp verification link ready ({generatedLink.id})
            </p>
            <p className="text-[#065F46]/90 font-mono truncate max-w-xl">
              {window.location.origin}
              {generatedLink.portalPath}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <a
              href={generatedLink.portalPath}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 px-3 py-1.5 font-medium bg-white border border-[#157F56]/30 text-[#065F46] rounded-lg hover:bg-[#F3FBF7]"
            >
              <span>Open Portal</span>
              <ArrowUpRight className="w-3 h-3" />
            </a>
            <a
              href={generatedLink.whatsappShareUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 px-3 py-1.5 font-medium bg-[#157F56] text-white rounded-lg hover:bg-[#0F6B48]"
            >
              <MessageCircle className="w-3 h-3" />
              <span>Send on WhatsApp</span>
            </a>
          </div>
        </div>
      )}

      {/* Money Flow Visual & 4-Step Breakdown */}
      <div className="p-6 border-b border-[#E6E3DC] space-y-5">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
          <div className="space-y-1">
            <p className="text-xs text-[#6B778C]">01. Demanded</p>
            <p className="text-xl font-semibold font-mono tabular-nums text-[#0F1E36]">
              {formatMoney(deposit.demandedAmount, deposit.currency)}
            </p>
            <p className="text-xs text-[#6B778C]">
              Rent {formatMoney(deposit.monthlyRent, deposit.currency)}/mo ·{' '}
              {formatTimestamp(deposit.demandedAt, Boolean(deposit.isDemo))}
            </p>
          </div>
          <div className="space-y-1">
            <p className="text-xs text-[#6B778C]">02. Paid by Tenant</p>
            <p className="text-xl font-semibold font-mono tabular-nums text-[#0F6B48]">
              {formatMoney(deposit.paidAmount, deposit.currency)}
            </p>
            <p className="text-xs text-[#6B778C]">
              {deposit.paidAt ? (
                <>
                  {deposit.paymentMethod} ·{' '}
                  {deposit.paymentVerifiedByLandlord ? 'Receipt verified' : 'Awaiting landlord confirm'}
                </>
              ) : (
                `Balance due: ${formatMoney(sum.balanceDueFromTenant, deposit.currency)}`
              )}
            </p>
          </div>
          <div className="space-y-1">
            <p className="text-xs text-[#6B778C]">03. Accepted Deductions</p>
            <p className="text-xl font-semibold font-mono tabular-nums text-[#B45309]">
              {formatMoney(sum.acceptedDeductions, deposit.currency)}
            </p>
            <p className="text-xs text-[#6B778C]">
              {sum.disputedDeductions > 0
                ? `${formatMoney(sum.disputedDeductions, deposit.currency)} currently disputed`
                : 'Normal wear excluded (₹0)'}
            </p>
          </div>
          <div className="space-y-1">
            <p className="text-xs text-[#6B778C]">04. Returned Back to Tenant</p>
            <p className="text-xl font-semibold font-mono tabular-nums text-[#0F1E36]">
              {formatMoney(deposit.returnedAmount, deposit.currency)}
            </p>
            <p className="text-xs text-[#6B778C]">
              {deposit.returnedAt ? (
                <>
                  {deposit.refundMethod} ·{' '}
                  {deposit.refundAcknowledgedByTenant ? 'Confirmed by tenant' : 'Pending tenant confirm'}
                </>
              ) : (
                `Projected return: ${formatMoney(sum.projectedRefund, deposit.currency)}`
              )}
            </p>
          </div>
        </div>

        {/* Clean Proportional Allocation Bar */}
        <div className="space-y-2">
          <div className="h-2.5 w-full bg-[#EFECE6] rounded-full overflow-hidden flex">
            {returnedPct > 0 && (
              <div
                style={{ width: `${returnedPct}%` }}
                className="bg-[#157F56] h-full"
                title={`Returned: ${formatMoney(deposit.returnedAmount, deposit.currency)}`}
              />
            )}
            {heldPct > 0 && (
              <div
                style={{ width: `${heldPct}%` }}
                className="bg-[#0F1E36] h-full"
                title="Held / Pending Refund"
              />
            )}
            {dedPct > 0 && (
              <div
                style={{ width: `${dedPct}%` }}
                className="bg-[#D97706] h-full"
                title={`Accepted Deductions: ${formatMoney(sum.acceptedDeductions, deposit.currency)}`}
              />
            )}
          </div>
          <div className="flex flex-wrap items-center gap-4 text-xs text-[#526071]">
            <span>Green: Returned back</span>
            <span aria-hidden="true">·</span>
            <span>Navy: Held / awaiting move-out release</span>
            <span aria-hidden="true">·</span>
            <span>Amber: Accepted deductions</span>
            <span aria-hidden="true">·</span>
            <span>Gray: Unpaid demand</span>
          </div>
        </div>

        {/* Payment & Refund Reference Strip */}
        {(deposit.paymentReference || deposit.refundReference || deposit.notes) && (
          <div className="pt-2 flex flex-wrap gap-x-6 gap-y-2 text-xs text-[#42526E]">
            {deposit.paymentReference && (
              <span className="inline-flex items-center gap-1.5 font-mono">
                <Receipt className="w-3.5 h-3.5 text-[#6B778C]" />
                Payment Ref: {deposit.paymentReference}
              </span>
            )}
            {deposit.refundReference && (
              <span className="inline-flex items-center gap-1.5 font-mono">
                <Receipt className="w-3.5 h-3.5 text-[#157F56]" />
                Refund Ref: {deposit.refundReference}
              </span>
            )}
            {deposit.notes && <span className="text-[#526071]">{deposit.notes}</span>}
          </div>
        )}
      </div>

      {/* Inline Action Drawer: Payment / Deduction / Refund */}
      {activeAction === 'pay' && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            onSubmitPay();
          }}
          className="p-6 bg-[#F8F7F4] border-b border-[#E6E3DC] space-y-4"
        >
          <h3 className="text-sm font-semibold text-[#0F1E36]">Record tenant security deposit payment</h3>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <label className="space-y-1 text-xs text-[#42526E]">
              <span>Amount Paid ({deposit.currency})</span>
              <input
                type="number"
                min={1}
                required
                value={payAmount}
                onChange={(e) => setPayAmount(e.target.value)}
                className="w-full px-3 py-2 bg-white border border-[#DCD8CE] rounded-lg text-sm font-mono tabular-nums"
              />
            </label>
            <label className="space-y-1 text-xs text-[#42526E]">
              <span>Payment Method</span>
              <input
                required
                value={payMethod}
                onChange={(e) => setPayMethod(e.target.value)}
                className="w-full px-3 py-2 bg-white border border-[#DCD8CE] rounded-lg text-sm"
              />
            </label>
            <label className="space-y-1 text-xs text-[#42526E]">
              <span>UTR / Escrow Reference</span>
              <input
                required
                placeholder="e.g. UTR-619204558120"
                value={payRef}
                onChange={(e) => setPayRef(e.target.value)}
                className="w-full px-3 py-2 bg-white border border-[#DCD8CE] rounded-lg text-sm font-mono"
              />
            </label>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setActiveAction('none')}
              className="px-3.5 py-2 text-xs text-[#42526E] border border-[#DCD8CE] bg-white rounded-lg cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="px-4 py-2 text-xs font-medium text-white bg-[#157F56] hover:bg-[#0F6B48] rounded-lg cursor-pointer"
            >
              {busy ? 'Saving…' : 'Save Payment Proof'}
            </button>
          </div>
        </form>
      )}

      {activeAction === 'deduction' && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            onSubmitDeduction();
          }}
          className="p-6 bg-[#F8F7F4] border-b border-[#E6E3DC] space-y-4"
        >
          <h3 className="text-sm font-semibold text-[#0F1E36]">Add evidence-linked deduction item</h3>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <label className="space-y-1 text-xs text-[#42526E] md:col-span-2">
              <span>Description</span>
              <input
                required
                placeholder="e.g. Balcony sliding door latch replacement"
                value={dedDesc}
                onChange={(e) => setDedDesc(e.target.value)}
                className="w-full px-3 py-2 bg-white border border-[#DCD8CE] rounded-lg text-sm"
              />
            </label>
            <label className="space-y-1 text-xs text-[#42526E]">
              <span>Category</span>
              <select
                value={dedCat}
                onChange={(e) => setDedCat(e.target.value as DepositDeductionCategory)}
                className="w-full px-3 py-2 bg-white border border-[#DCD8CE] rounded-lg text-sm"
              >
                <option value="damage">Documented Damage</option>
                <option value="missing_item">Missing Inventory Item</option>
                <option value="cleanliness">Deep Cleaning</option>
                <option value="utility_arrears">Unpaid Utility Arrears</option>
                <option value="normal_wear_excluded">Normal Wear (₹0 Excluded)</option>
              </select>
            </label>
            <label className="space-y-1 text-xs text-[#42526E]">
              <span>Amount ({deposit.currency})</span>
              <input
                type="number"
                min={0}
                disabled={dedCat === 'normal_wear_excluded'}
                required={dedCat !== 'normal_wear_excluded'}
                value={dedCat === 'normal_wear_excluded' ? '0' : dedAmt}
                onChange={(e) => setDedAmt(e.target.value)}
                className="w-full px-3 py-2 bg-white border border-[#DCD8CE] rounded-lg text-sm font-mono tabular-nums disabled:opacity-60"
              />
            </label>
            <label className="space-y-1 text-xs text-[#42526E]">
              <span>Link Inspection Finding (recommended)</span>
              <select
                value={dedFindingId}
                onChange={(e) => setDedFindingId(e.target.value)}
                className="w-full px-3 py-2 bg-white border border-[#DCD8CE] rounded-lg text-sm"
              >
                <option value="">No linked finding</option>
                {findings.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.id} — {f.surface}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1 text-xs text-[#42526E]">
              <span>Invoice / Evidence Note</span>
              <input
                value={dedEvidenceNote}
                onChange={(e) => setDedEvidenceNote(e.target.value)}
                placeholder="Vendor quote or baseline reference"
                className="w-full px-3 py-2 bg-white border border-[#DCD8CE] rounded-lg text-sm"
              />
            </label>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setActiveAction('none')}
              className="px-3.5 py-2 text-xs text-[#42526E] border border-[#DCD8CE] bg-white rounded-lg cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="px-4 py-2 text-xs font-medium text-white bg-[#0F1E36] rounded-lg cursor-pointer"
            >
              {busy ? 'Adding…' : 'Propose Deduction'}
            </button>
          </div>
        </form>
      )}

      {activeAction === 'refund' && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            onSubmitRefund();
          }}
          className="p-6 bg-[#F8F7F4] border-b border-[#E6E3DC] space-y-4"
        >
          <h3 className="text-sm font-semibold text-[#0F1E36]">Record move-out security refund payout</h3>
          <p className="text-xs text-[#526071]">
            Paid: {formatMoney(deposit.paidAmount, deposit.currency)} · Accepted deductions:{' '}
            {formatMoney(sum.acceptedDeductions, deposit.currency)} · Suggested refund:{' '}
            <span className="font-mono font-medium text-[#0F1E36]">
              {formatMoney(sum.maxRefundIfDisputedWaived, deposit.currency)}
            </span>
          </p>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <label className="space-y-1 text-xs text-[#42526E]">
              <span>Returned Amount ({deposit.currency})</span>
              <input
                type="number"
                min={0}
                max={deposit.paidAmount}
                required
                value={refundAmt}
                onChange={(e) => setRefundAmt(e.target.value)}
                className="w-full px-3 py-2 bg-white border border-[#DCD8CE] rounded-lg text-sm font-mono tabular-nums"
              />
            </label>
            <label className="space-y-1 text-xs text-[#42526E]">
              <span>Payout Method</span>
              <input
                required
                value={refundMethod}
                onChange={(e) => setRefundMethod(e.target.value)}
                className="w-full px-3 py-2 bg-white border border-[#DCD8CE] rounded-lg text-sm"
              />
            </label>
            <label className="space-y-1 text-xs text-[#42526E]">
              <span>Refund Transaction Reference</span>
              <input
                required
                placeholder="e.g. NEFT-REF-20261224-09"
                value={refundRef}
                onChange={(e) => setRefundRef(e.target.value)}
                className="w-full px-3 py-2 bg-white border border-[#DCD8CE] rounded-lg text-sm font-mono"
              />
            </label>
          </div>
          <label className="block space-y-1 text-xs text-[#42526E]">
            <span>Settlement Note</span>
            <input
              value={refundNotes}
              onChange={(e) => setRefundNotes(e.target.value)}
              placeholder="e.g. Released to tenant bank account after final key handover."
              className="w-full px-3 py-2 bg-white border border-[#DCD8CE] rounded-lg text-sm"
            />
          </label>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setActiveAction('none')}
              className="px-3.5 py-2 text-xs text-[#42526E] border border-[#DCD8CE] bg-white rounded-lg cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="px-4 py-2 text-xs font-medium text-white bg-[#157F56] hover:bg-[#0F6B48] rounded-lg cursor-pointer"
            >
              {busy ? 'Recording…' : 'Record Refund Returned'}
            </button>
          </div>
        </form>
      )}

      {/* Itemized Deductions Table */}
      <div className="p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-[#0F1E36]">Itemized move-out deductions</h3>
          <span className="text-xs text-[#6B778C]">
            Normal wear & tear is always logged as ₹0 non-deductible
          </span>
        </div>

        {deposit.deductions.length === 0 ? (
          <p className="text-sm text-[#6B778C] py-4 border-t border-[#EFECE6]">
            No deductions proposed. Full {formatMoney(deposit.paidAmount, deposit.currency)} remains
            eligible for return upon clean handover.
          </p>
        ) : (
          <div className="overflow-x-auto border-t border-[#EFECE6]">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="text-xs text-[#6B778C] border-b border-[#EFECE6]">
                  <th className="py-2.5 pr-4 font-medium">Item & Evidence Basis</th>
                  <th className="py-2.5 px-4 font-medium">Category</th>
                  <th className="py-2.5 px-4 font-medium text-right">Amount</th>
                  <th className="py-2.5 px-4 font-medium">Review</th>
                  <th className="py-2.5 pl-4 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFECE6] text-xs">
                {deposit.deductions.map((item) => {
                  const linkedFinding = item.linkedFindingId
                    ? findings.find((f) => f.id === item.linkedFindingId)
                    : undefined;
                  return (
                    <tr key={item.id}>
                      <td className="py-3 pr-4 align-top">
                        <p className="text-sm font-medium text-[#0F1E36]">{item.description}</p>
                        {item.evidenceNote && (
                          <p className="mt-0.5 text-[#526071]">{item.evidenceNote}</p>
                        )}
                        {item.disputeNote && (
                          <p className="mt-1 inline-flex items-start gap-1 text-[#991B1B]">
                            <ShieldAlert className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                            <span>{item.disputeNote}</span>
                          </p>
                        )}
                        {linkedFinding && onOpenInspection && (
                          <button
                            type="button"
                            onClick={() => onOpenInspection(linkedFinding.inspectionId)}
                            className="mt-1 inline-flex items-center gap-1 font-mono text-[#157F56] hover:underline cursor-pointer"
                          >
                            <span>View linked evidence ({linkedFinding.id})</span>
                            <ArrowUpRight className="w-3 h-3" />
                          </button>
                        )}
                      </td>
                      <td className="py-3 px-4 align-top text-[#42526E] whitespace-nowrap">
                        {humanizeLabel(item.category)}
                      </td>
                      <td className="py-3 px-4 align-top text-right font-mono tabular-nums text-sm text-[#0F1E36]">
                        {formatMoney(item.amount, deposit.currency)}
                      </td>
                      <td className="py-3 px-4 align-top whitespace-nowrap">
                        <span
                          className={`font-medium ${
                            item.status === 'accepted'
                              ? 'text-[#0F6B48]'
                              : item.status === 'disputed'
                                ? 'text-[#991B1B]'
                                : item.status === 'waived'
                                  ? 'text-[#6B778C]'
                                  : 'text-[#B45309]'
                          }`}
                        >
                          {humanizeLabel(item.status)}
                        </span>
                      </td>
                      <td className="py-3 pl-4 align-top text-right whitespace-nowrap space-x-2">
                        {item.category !== 'normal_wear_excluded' && item.status !== 'accepted' && item.status !== 'waived' && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => onReviewDeduction(item.id, 'accepted')}
                            className="font-medium text-[#0F6B48] hover:underline cursor-pointer"
                          >
                            Accept
                          </button>
                        )}
                        {item.category !== 'normal_wear_excluded' && item.status !== 'disputed' && item.status !== 'waived' && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              onReviewDeduction(
                                item.id,
                                'disputed',
                                'Disputed pending independent review against move-in baseline photo.',
                              )
                            }
                            className="font-medium text-[#991B1B] hover:underline cursor-pointer"
                          >
                            Dispute
                          </button>
                        )}
                        {isManagerOrLandlord && item.status !== 'waived' && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => onReviewDeduction(item.id, 'waived', 'Waived by property owner/manager.')}
                            className="font-medium text-[#526071] hover:underline cursor-pointer"
                          >
                            Waive
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
};
