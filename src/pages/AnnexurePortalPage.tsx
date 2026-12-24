import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  FileCheck2,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import {
  CLASSIFICATION_META,
  computeDepositSummary,
  DEPOSIT_CUSTODY_META,
  DEPOSIT_STATUS_META,
  type PublicAnnexurePayload,
} from '../types/domain';
import { acknowledgePublicAnnexure, fetchPublicAnnexure } from '../services/apiClient';
import { formatMoney, formatTimestamp, humanizeLabel, shortHash } from '../utils/format';
import { ProofSnapLogo } from '../components/brand/ProofSnapLogo';
import { ThemeToggleButton } from '../components/ui/ThemeToggleButton';

interface AnnexurePortalPageProps {
  token: string;
  onBackToApp: () => void;
}

export const AnnexurePortalPage: React.FC<AnnexurePortalPageProps> = ({ token, onBackToApp }) => {
  const [payload, setPayload] = useState<PublicAnnexurePayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // External no-login acknowledgement form
  const [name, setName] = useState('');
  const [role, setRole] = useState<'tenant' | 'landlord' | 'partner'>('tenant');
  const [note, setNote] = useState('');
  const [consent, setConsent] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [ackError, setAckError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    setError(null);
    fetchPublicAnnexure(token)
      .then(setPayload)
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to verify annexure link.'))
      .finally(() => setLoading(false));
  }, [token]);

  const handleAcknowledge = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!consent) return;
    setSubmitting(true);
    setAckError(null);
    try {
      const updated = await acknowledgePublicAnnexure(token, { name, role, note });
      setPayload(updated);
      setName('');
      setNote('');
      setConsent(false);
    } catch (err) {
      setAckError(err instanceof Error ? err.message : 'Could not record acknowledgement.');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F8F7F4] flex items-center justify-center p-6">
        <p className="text-sm font-mono text-[#526071]">Verifying signed annexure link…</p>
      </div>
    );
  }

  if (error || !payload) {
    return (
      <div className="min-h-screen bg-[#F8F7F4] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white border border-[#E6E3DC] rounded-xl p-8 space-y-4">
          <ShieldAlert className="w-8 h-8 text-[#991B1B]" />
          <h1 className="text-lg font-semibold text-[#0F1E36]">Unable to open verification annexure</h1>
          <p className="text-sm text-[#526071]">{error || 'This link is invalid or expired.'}</p>
          <button
            type="button"
            onClick={onBackToApp}
            className="px-4 py-2 text-xs font-medium text-white bg-[#0F1E36] rounded-lg cursor-pointer"
          >
            Go to ProofSnap Workspace
          </button>
        </div>
      </div>
    );
  }

  const { annexure, property, deposit, inspections, findings, evidenceIntegrity } = payload;
  const depSum = deposit ? computeDepositSummary(deposit) : null;

  return (
    <div className="ps-workspace-canvas min-h-screen bg-[#F6F4EF] dark:bg-[#050506] text-[#0E0E11] dark:text-[#F5F3EE] transition-colors duration-200">
      {/* Minimal Top Bar with Animated Logo & Icon-Only Dark/Light Toggle */}
      <header className="bg-white/95 dark:bg-[#0A0A0D]/95 backdrop-blur-md border-b border-[#E6E2D8] dark:border-white/10 px-6 h-16 flex items-center justify-between gap-4 sticky top-0 z-30">
        <div className="flex items-center gap-3 min-w-0">
          <ProofSnapLogo size={26} showWordmark tone="auto" />
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={onBackToApp}
            className="px-3.5 py-2 text-xs font-medium text-[#0E0E11] dark:text-[#F5F3EE] bg-white dark:bg-[#141419] border border-[#DCD7CC] dark:border-white/15 rounded-[9px] hover:bg-[#F0EDE5] dark:hover:bg-[#1E1E26] whitespace-nowrap cursor-pointer"
          >
            Open Full Workspace
          </button>
          <ThemeToggleButton />
        </div>
      </header>

      <main className="ps-workspace-main ps-page-enter max-w-4xl mx-auto px-4 py-8 space-y-6">
        {/* Demo / Disclosure Banner */}
        <div className="px-4 py-3 rounded-xl bg-[#FFFBEB] border border-[#FDE68A] text-xs text-[#92400E] leading-relaxed">
          {payload.disclosure}
        </div>

        {/* Annexure Identity Card */}
        <section className="bg-white border border-[#E6E3DC] rounded-xl p-6 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-1">
              <p className="text-xs text-[#6B778C] font-mono">
                {annexure.id} · Lease {annexure.leaseReference} · via {annexure.partnerName}
              </p>
              <h1 className="text-2xl font-semibold text-[#0F1E36]">{annexure.title}</h1>
              <p className="text-sm text-[#526071]">
                {property.name}
                {property.unitNumber ? ` — ${property.unitNumber}` : ''} · {property.address}
              </p>
            </div>
            <div className="text-right text-xs space-y-1 shrink-0">
              <p className="inline-flex items-center gap-1.5 font-medium text-[#0F6B48]">
                <ShieldCheck className="w-4 h-4" />
                <span>{payload.signatureValid ? 'HMAC Signature Valid' : 'Signature Unverified'}</span>
              </p>
              <p className="text-[#6B778C] font-mono">
                {payload.isExpired ? 'Expired link' : `Valid until ${formatTimestamp(annexure.expiresAt, Boolean(annexure.isDemo))}`}
              </p>
            </div>
          </div>

          <div className="pt-4 border-t border-[#EFECE6] grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
            <div>
              <p className="text-[#6B778C]">Landlord</p>
              <p className="mt-0.5 text-sm font-medium text-[#0F1E36]">{property.landlordName || '—'}</p>
            </div>
            <div>
              <p className="text-[#6B778C]">Tenant</p>
              <p className="mt-0.5 text-sm font-medium text-[#0F1E36]">{property.tenantName || annexure.recipientLabel}</p>
            </div>
            <div>
              <p className="text-[#6B778C]">Evidence Seal</p>
              <p className="mt-0.5 text-sm font-mono text-[#0F1E36]">
                {evidenceIntegrity.manifestSha256
                  ? shortHash(evidenceIntegrity.manifestSha256)
                  : `${evidenceIntegrity.totalPhotos} hashed photos`}
              </p>
            </div>
          </div>
        </section>

        {/* Security Deposit Transparency Section */}
        {deposit && depSum && (
          <section className="bg-white border border-[#E6E3DC] rounded-xl overflow-hidden">
            <div className="p-6 border-b border-[#EFECE6] flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold text-[#0F1E36]">
                  Security deposit & move-out settlement ledger
                </h2>
                <p className="text-xs text-[#6B778C]">
                  {DEPOSIT_CUSTODY_META[deposit.custodyType]} ·{' '}
                  {DEPOSIT_STATUS_META[deposit.status].label}
                </p>
              </div>
              <span className="text-xs font-mono text-[#526071]">{deposit.id}</span>
            </div>

            <div className="grid grid-cols-2 md:grid-cols-4 divide-y md:divide-y-0 md:divide-x divide-[#EFECE6]">
              <div className="p-5">
                <p className="text-xs text-[#6B778C]">Demanded</p>
                <p className="mt-1 text-lg font-semibold font-mono tabular-nums text-[#0F1E36]">
                  {formatMoney(deposit.demandedAmount, deposit.currency)}
                </p>
              </div>
              <div className="p-5">
                <p className="text-xs text-[#6B778C]">Paid by Tenant</p>
                <p className="mt-1 text-lg font-semibold font-mono tabular-nums text-[#0F6B48]">
                  {formatMoney(deposit.paidAmount, deposit.currency)}
                </p>
                {deposit.paymentReference && (
                  <p className="mt-0.5 text-[11px] font-mono text-[#6B778C] truncate">
                    {deposit.paymentReference}
                  </p>
                )}
              </div>
              <div className="p-5">
                <p className="text-xs text-[#6B778C]">Accepted Deductions</p>
                <p className="mt-1 text-lg font-semibold font-mono tabular-nums text-[#B45309]">
                  {formatMoney(depSum.acceptedDeductions, deposit.currency)}
                </p>
                {depSum.disputedDeductions > 0 && (
                  <p className="mt-0.5 text-[11px] text-[#991B1B]">
                    +{formatMoney(depSum.disputedDeductions, deposit.currency)} disputed
                  </p>
                )}
              </div>
              <div className="p-5">
                <p className="text-xs text-[#6B778C]">Returned Back</p>
                <p className="mt-1 text-lg font-semibold font-mono tabular-nums text-[#0F1E36]">
                  {formatMoney(deposit.returnedAmount, deposit.currency)}
                </p>
                {deposit.refundReference && (
                  <p className="mt-0.5 text-[11px] font-mono text-[#6B778C] truncate">
                    {deposit.refundReference}
                  </p>
                )}
              </div>
            </div>

            {deposit.deductions.length > 0 && (
              <div className="p-6 border-t border-[#EFECE6] space-y-2">
                <p className="text-xs font-semibold text-[#0F1E36]">Itemized deductions</p>
                <div className="divide-y divide-[#EFECE6] text-xs">
                  {deposit.deductions.map((item) => (
                    <div key={item.id} className="py-2.5 flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <p className="font-medium text-[#0F1E36]">{item.description}</p>
                        <p className="text-[#6B778C]">
                          {humanizeLabel(item.category)} · {humanizeLabel(item.status)}
                          {item.evidenceNote ? ` · ${item.evidenceNote}` : ''}
                        </p>
                      </div>
                      <span className="font-mono tabular-nums font-medium text-[#0F1E36]">
                        {formatMoney(item.amount, deposit.currency)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>
        )}

        {/* Linked Inspections & Neutral Findings */}
        {(inspections.length > 0 || findings.length > 0) && (
          <section className="bg-white border border-[#E6E3DC] rounded-xl p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <FileCheck2 className="w-4 h-4 text-[#157F56]" />
                <h2 className="text-base font-semibold text-[#0F1E36]">
                  Verified property condition summary
                </h2>
              </div>
              <span className="text-xs text-[#6B778C]">
                {evidenceIntegrity.totalPhotos} photos · {evidenceIntegrity.trustFlagsCount} flagged for review
              </span>
            </div>

            {inspections.length > 0 && (
              <div className="divide-y divide-[#EFECE6] text-xs">
                {inspections.map((ins) => (
                  <div key={ins.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-medium text-[#0F1E36]">{ins.title}</p>
                      <p className="text-[#6B778C]">
                        {humanizeLabel(ins.type)} · {ins.imageCount} photos · {ins.findingCount} findings
                      </p>
                    </div>
                    <span className="font-medium text-[#42526E]">{humanizeLabel(ins.status)}</span>
                  </div>
                ))}
              </div>
            )}

            {findings.length > 0 && (
              <div className="pt-3 border-t border-[#EFECE6] space-y-2">
                <p className="text-xs font-semibold text-[#0F1E36]">Key visual observations (neutral)</p>
                <div className="divide-y divide-[#EFECE6] text-xs">
                  {findings.slice(0, 6).map((f) => (
                    <div key={f.id} className="py-2.5 space-y-0.5">
                      <p className="font-medium text-[#0F1E36]">
                        {f.surface}{' '}
                        <span className="font-normal text-[#6B778C]">
                          · {CLASSIFICATION_META[f.classification].label} ·{' '}
                          {humanizeLabel(f.reviewStatus)}
                        </span>
                      </p>
                      <p className="text-[#526071]">{f.observation}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>
        )}

        {/* Existing Acknowledgements */}
        {annexure.acknowledgements.length > 0 && (
          <section className="bg-white border border-[#E6E3DC] rounded-xl p-6 space-y-3">
            <h2 className="text-sm font-semibold text-[#0F1E36]">Recorded acknowledgements</h2>
            <div className="divide-y divide-[#EFECE6] text-xs">
              {annexure.acknowledgements.map((ack, idx) => (
                <div key={`${ack.acknowledgedAt}-${idx}`} className="py-2.5 flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-[#157F56] shrink-0 mt-0.5" />
                  <div>
                    <p className="font-medium text-[#0F1E36]">
                      {ack.name} · {humanizeLabel(ack.role)} ·{' '}
                      <span className="font-mono font-normal text-[#6B778C]">
                        {formatTimestamp(ack.acknowledgedAt, Boolean(annexure.isDemo))}
                      </span>
                    </p>
                    {ack.note && <p className="text-[#526071] mt-0.5">{ack.note}</p>}
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* One-Tap No-Login Acknowledgement Form */}
        {!payload.isExpired && (
          <form
            onSubmit={handleAcknowledge}
            className="bg-white border border-[#E6E3DC] rounded-xl p-6 space-y-4"
          >
            <div>
              <h2 className="text-base font-semibold text-[#0F1E36]">
                Acknowledge this annexure (no account required)
              </h2>
              <p className="text-xs text-[#526071]">
                Your confirmation is appended to the property's tamper-evident audit chain and
                notifies the partner lease platform.
              </p>
            </div>
            {ackError && (
              <p className="text-xs text-[#991B1B] bg-[#FEF2F2] border border-[#FECACA] rounded-lg px-3 py-2">
                {ackError}
              </p>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="space-y-1 text-xs text-[#42526E]">
                <span>Your Full Name</span>
                <input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Arjun Verma"
                  className="w-full px-3 py-2 bg-[#F8F7F4] border border-[#DCD8CE] rounded-lg text-sm"
                />
              </label>
              <label className="space-y-1 text-xs text-[#42526E]">
                <span>Your Role</span>
                <select
                  value={role}
                  onChange={(e) => setRole(e.target.value as 'tenant' | 'landlord' | 'partner')}
                  className="w-full px-3 py-2 bg-[#F8F7F4] border border-[#DCD8CE] rounded-lg text-sm"
                >
                  <option value="tenant">Tenant</option>
                  <option value="landlord">Landlord</option>
                  <option value="partner">Partner / Witness</option>
                </select>
              </label>
            </div>
            <label className="block space-y-1 text-xs text-[#42526E]">
              <span>Optional Note</span>
              <input
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="e.g. Confirmed security deposit receipt and move-in photos match apartment condition."
                className="w-full px-3 py-2 bg-[#F8F7F4] border border-[#DCD8CE] rounded-lg text-sm"
              />
            </label>
            <label className="flex items-start gap-2.5 text-xs text-[#42526E] cursor-pointer">
              <input
                type="checkbox"
                checked={consent}
                onChange={(e) => setConsent(e.target.checked)}
                className="mt-0.5"
              />
              <span>
                I have reviewed the deposit ledger and documented property condition summary above
                and wish to record my acknowledgement.
              </span>
            </label>
            <button
              type="submit"
              disabled={!consent || submitting}
              className="px-5 py-2.5 text-xs font-medium text-white bg-[#157F56] hover:bg-[#0F6B48] disabled:opacity-50 rounded-lg cursor-pointer"
            >
              {submitting ? 'Recording…' : 'Confirm & Record Acknowledgement'}
            </button>
          </form>
        )}
      </main>
    </div>
  );
};
