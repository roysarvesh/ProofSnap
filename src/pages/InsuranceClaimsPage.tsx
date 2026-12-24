import React, { useEffect, useMemo, useState } from 'react';
import {
  Camera,
  Check,
  Copy,
  Download,
  FileSearch,
  Plus,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Upload,
  Webhook,
} from 'lucide-react';
import {
  fetchInsuranceWebhookPreview,
  generateInsuranceClaimPdf,
} from '../services/apiClient';
import {
  computeInsurancePortfolioStats,
  INSURANCE_PERIL_META,
  INSURANCE_STAGE_META,
  INSURANCE_TRIAGE_META,
  SUPPORTED_CURRENCIES,
  type CaptureMethod,
  type InspectionImage,
  type InsuranceAdjusterDecisionType,
  type InsuranceClaimCase,
  type InsurancePerilType,
  type Property,
  type Room,
  type SupportedCurrency,
  type UserProfile,
} from '../types/domain';
import { formatMoney, formatTimestamp, humanizeLabel } from '../utils/format';

interface InsuranceClaimsPageProps {
  profile: UserProfile;
  properties: Property[];
  rooms: Room[];
  images: InspectionImage[];
  claims: InsuranceClaimCase[];
  isDemoSession: boolean;
  onCreateClaim: (params: {
    propertyId: string;
    policyNumber: string;
    insurerName: string;
    policyholderName?: string;
    perilType: InsurancePerilType;
    currency: SupportedCurrency;
    coverageLimit: number;
    deductibleAmount: number;
    claimedAmount: number;
    roomId?: string;
    roomLabel?: string;
    prePolicyBaselineImageId?: string;
    fnolImageId?: string;
    notes?: string;
  }) => Promise<InsuranceClaimCase>;
  onReverifyClaim: (claimId: string) => Promise<InsuranceClaimCase>;
  onUploadFnolPhoto: (
    claimId: string,
    file: File,
    captureMethod: CaptureMethod,
  ) => Promise<InsuranceClaimCase>;
  onRecordDecision: (
    claimId: string,
    params: {
      decision: InsuranceAdjusterDecisionType;
      approvedPayout: number;
      rationale: string;
    },
  ) => Promise<InsuranceClaimCase>;
  onOpenInspection?: (inspectionId: string) => void;
}

const TRIAGE_FILTERS: Array<{ id: string; label: string }> = [
  { id: 'all', label: 'All Claims' },
  { id: 'siu', label: 'SIU Fraud Hold' },
  { id: 'review', label: 'Adjuster Review' },
  { id: 'fast_track', label: 'Fast-Track' },
  { id: 'closed', label: 'Decided' },
];

const TONE_TEXT: Record<'emerald' | 'amber' | 'crimson' | 'slate', string> = {
  emerald: 'text-[#0F6B48]',
  amber: 'text-[#B45309]',
  crimson: 'text-[#991B1B]',
  slate: 'text-[#526071]',
};

const DECISION_LABELS: Record<InsuranceAdjusterDecisionType, string> = {
  approved_for_payout: 'Approve for Payout',
  escalated_siu: 'Escalate to SIU Hold',
  needs_field_adjuster: 'Dispatch Field Adjuster',
  rejected_preexisting: 'Reject — Pre-Existing Damage',
  rejected_tampered: 'Reject — Tampered Evidence',
};

export const InsuranceClaimsPage: React.FC<InsuranceClaimsPageProps> = ({
  profile,
  properties,
  rooms,
  images,
  claims,
  isDemoSession: _isDemoSession,
  onCreateClaim,
  onReverifyClaim,
  onUploadFnolPhoto,
  onRecordDecision,
  onOpenInspection,
}) => {
  const [triageFilter, setTriageFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedClaimId, setSelectedClaimId] = useState<string | null>(claims[0]?.id || null);
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [activePanel, setActivePanel] = useState<'none' | 'upload' | 'decision'>('none');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  // Create claim form state
  const [formPropertyId, setFormPropertyId] = useState(properties[0]?.id || '');
  const [formCurrency, setFormCurrency] = useState<SupportedCurrency>(
    properties[0]?.defaultCurrency || 'INR',
  );
  const [policyNumber, setPolicyNumber] = useState('HDFC-HOME-2026-90415');
  const [insurerName, setInsurerName] = useState('HDFC ERGO Home Shield');
  const [perilType, setPerilType] = useState<InsurancePerilType>('water_damage');
  const [coverageLimit, setCoverageLimit] = useState('2000000');
  const [deductibleAmount, setDeductibleAmount] = useState('10000');
  const [claimedAmount, setClaimedAmount] = useState('195000');
  const [baselineImageId, setBaselineImageId] = useState('');
  const [fnolImageId, setFnolImageId] = useState('');
  const [claimNotes, setClaimNotes] = useState('');

  // Upload FNOL form state
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadMethod, setUploadMethod] = useState<CaptureMethod>('in_app_camera');

  // Adjuster decision form state
  const [decisionType, setDecisionType] =
    useState<InsuranceAdjusterDecisionType>('approved_for_payout');
  const [approvedPayout, setApprovedPayout] = useState('');
  const [rationale, setRationale] = useState('');

  // Carrier PDF dossier state
  const [pdfBusy, setPdfBusy] = useState(false);
  const [pdfResult, setPdfResult] = useState<{
    claimId: string;
    reportId: string;
    filename: string;
    pdfSha256: string;
    downloadUrl: string;
  } | null>(null);

  // Carrier FNOL API & Signed Webhook preview state
  const [showCarrierApi, setShowCarrierApi] = useState(false);
  const [webhookEvent, setWebhookEvent] = useState<
    'claim.siu_hold' | 'claim.fast_track' | 'claim.decided'
  >('claim.siu_hold');
  const [webhookPreview, setWebhookPreview] = useState<{
    headers: Record<string, string>;
    body: Record<string, unknown>;
  } | null>(null);
  const [webhookLoading, setWebhookLoading] = useState(false);
  const [copiedCurl, setCopiedCurl] = useState(false);

  const propById = useMemo(() => new Map(properties.map((p) => [p.id, p])), [properties]);
  const imgById = useMemo(() => new Map(images.map((im) => [im.id, im])), [images]);
  const isAdjusterOrManager =
    profile.role === 'landlord' || profile.role === 'property_manager' || profile.role === 'admin';

  const stats = useMemo(() => computeInsurancePortfolioStats(claims), [claims]);

  const filteredClaims = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return claims.filter((c) => {
      if (triageFilter === 'siu') {
        if (
          c.claimStage !== 'siu_fraud_hold' &&
          c.verificationSignals?.triageRecommendation !== 'siu_fraud_hold'
        ) {
          return false;
        }
      } else if (triageFilter === 'review') {
        if (
          c.claimStage !== 'adjuster_review' &&
          c.claimStage !== 'fnol_submitted' &&
          c.verificationSignals?.triageRecommendation !== 'adjuster_review'
        ) {
          return false;
        }
      } else if (triageFilter === 'fast_track') {
        if (
          c.claimStage !== 'forensics_verified' &&
          c.verificationSignals?.triageRecommendation !== 'fast_track_eligible'
        ) {
          return false;
        }
      } else if (triageFilter === 'closed') {
        if (c.claimStage !== 'approved_for_payout' && c.claimStage !== 'rejected') {
          return false;
        }
      }

      if (!q) return true;
      const prop = propById.get(c.propertyId);
      return (
        c.policyNumber.toLowerCase().includes(q) ||
        c.insurerName.toLowerCase().includes(q) ||
        c.id.toLowerCase().includes(q) ||
        (prop?.name || '').toLowerCase().includes(q)
      );
    });
  }, [claims, triageFilter, searchQuery, propById]);

  const selectedClaim =
    filteredClaims.find((c) => c.id === selectedClaimId) ||
    claims.find((c) => c.id === selectedClaimId) ||
    filteredClaims[0] ||
    null;

  const selectedProperty = selectedClaim ? propById.get(selectedClaim.propertyId) : undefined;
  const baselineImg = selectedClaim?.prePolicyBaselineImageId
    ? imgById.get(selectedClaim.prePolicyBaselineImageId)
    : undefined;
  const fnolImg = selectedClaim?.fnolImageId ? imgById.get(selectedClaim.fnolImageId) : undefined;

  const propertyImagesForForm = useMemo(
    () => images.filter((im) => im.propertyId === formPropertyId),
    [images, formPropertyId],
  );
  const propertyRoomsForForm = useMemo(
    () => rooms.filter((r) => r.propertyId === formPropertyId),
    [rooms, formPropertyId],
  );

  const handleCreateClaim = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setStatusNotice(null);
    try {
      const created = await onCreateClaim({
        propertyId: formPropertyId || properties[0]?.id || '',
        policyNumber,
        insurerName,
        perilType,
        currency: formCurrency,
        coverageLimit: Number(coverageLimit) || 1500000,
        deductibleAmount: Number(deductibleAmount) || 0,
        claimedAmount: Number(claimedAmount) || 0,
        roomId: propertyRoomsForForm[0]?.id,
        roomLabel: propertyRoomsForForm[0]?.name || 'Primary Room',
        prePolicyBaselineImageId: baselineImageId || undefined,
        fnolImageId: fnolImageId || undefined,
        notes: claimNotes || undefined,
      });
      setSelectedClaimId(created.id);
      setShowCreateForm(false);
      setClaimNotes('');
      setStatusNotice(`Created claim ${created.id} and ran live four-pillar forensic verification.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create claim case.');
    } finally {
      setBusy(false);
    }
  };

  const handleReverify = async () => {
    if (!selectedClaim) return;
    setBusy(true);
    setError(null);
    setStatusNotice(null);
    try {
      const updated = await onReverifyClaim(selectedClaim.id);
      setStatusNotice(
        `Forensics re-verified (${updated.id}): SSIM ${updated.verificationSignals?.ssimScore.toFixed(3)}, Fraud Risk ${updated.verificationSignals?.fraudRiskScore}/100.`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Re-verification failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedClaim || !uploadFile) return;
    setBusy(true);
    setError(null);
    setStatusNotice(null);
    try {
      const updated = await onUploadFnolPhoto(selectedClaim.id, uploadFile, uploadMethod);
      setUploadFile(null);
      setActivePanel('none');
      setStatusNotice(
        `Live FNOL photograph processed with SHA-256, pixel forensics & SSIM diff (${updated.verificationSignals?.triageRecommendation ? INSURANCE_TRIAGE_META[updated.verificationSignals.triageRecommendation].label : 'Verified'}).`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'FNOL upload failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleDecisionSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedClaim) return;
    setBusy(true);
    setError(null);
    setStatusNotice(null);
    try {
      const payoutVal =
        decisionType === 'approved_for_payout'
          ? Number(approvedPayout || selectedClaim.recommendedPayout)
          : 0;
      const updated = await onRecordDecision(selectedClaim.id, {
        decision: decisionType,
        approvedPayout: payoutVal,
        rationale,
      });
      setActivePanel('none');
      setRationale('');
      setStatusNotice(
        `Decision recorded on ${updated.id}: ${DECISION_LABELS[decisionType]}.`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save decision.');
    } finally {
      setBusy(false);
    }
  };

  const handleGeneratePdfDossier = async () => {
    if (!selectedClaim) return;
    setPdfBusy(true);
    setError(null);
    setStatusNotice(null);
    try {
      const pdf = await generateInsuranceClaimPdf(selectedClaim.id);
      setPdfResult({
        claimId: selectedClaim.id,
        reportId: pdf.reportId,
        filename: pdf.filename,
        pdfSha256: pdf.pdfSha256,
        downloadUrl: pdf.downloadUrl,
      });
      setStatusNotice(
        `Carrier verification PDF dossier generated (${pdf.filename}) with embedded visual evidence & SHA-256 seal.`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to generate carrier PDF dossier.');
    } finally {
      setPdfBusy(false);
    }
  };

  useEffect(() => {
    if (!showCarrierApi) return;
    let active = true;
    setWebhookLoading(true);
    fetchInsuranceWebhookPreview(webhookEvent, selectedClaim?.id)
      .then((res) => {
        if (active) setWebhookPreview(res);
      })
      .catch(() => {
        if (active) setWebhookPreview(null);
      })
      .finally(() => {
        if (active) setWebhookLoading(false);
      });
    return () => {
      active = false;
    };
  }, [showCarrierApi, webhookEvent, selectedClaim?.id]);

  const originUrl = typeof window !== 'undefined' ? window.location.origin : 'https://app.proofsnap.example';
  const carrierCurlSnippet = `curl -X POST "${originUrl}/api/v1/insurance/claims" \\
  -H "Authorization: Bearer <CARRIER_API_TOKEN>" \\
  -H "Content-Type: application/json" \\
  -d '{
    "propertyId": "${selectedClaim?.propertyId || properties[0]?.id || 'PROP-001'}",
    "policyNumber": "${selectedClaim?.policyNumber || 'HDFC-HOME-2026-90415'}",
    "insurerName": "${selectedClaim?.insurerName || 'HDFC ERGO Home Shield'}",
    "perilType": "${selectedClaim?.perilType || 'water_damage'}",
    "currency": "INR",
    "coverageLimit": ${selectedClaim?.coverageLimit || 2000000},
    "deductibleAmount": ${selectedClaim?.deductibleAmount || 10000},
    "claimedAmount": ${selectedClaim?.claimedAmount || 195000}
  }'`;

  const signals = selectedClaim?.verificationSignals;
  const riskScore = signals?.fraudRiskScore ?? 0;

  return (
    <div className="space-y-8">
      {/* Page Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="max-w-2xl">
          <h1 className="text-2xl font-semibold tracking-tight text-[#0F1E36] font-[var(--font-display)]">
            Insurance Pre-Policy & FNOL Verification
          </h1>
          <p className="mt-1.5 text-sm text-[#526071] leading-relaxed">
            Applies ProofSnap&apos;s controlled capture, C2PA provenance, EXIF/pixel forensics, and
            SSIM structural diffing to home insurance binding and First Notice of Loss (FNOL) damage
            claims.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setShowCreateForm((v) => !v);
            setError(null);
          }}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#157F56] hover:bg-[#0F6B48] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>{showCreateForm ? 'Close Form' : 'New Claim Case'}</span>
        </button>
      </div>

      {/* Portfolio Exposure & Fraud Prevention KPI Strip */}
      <section className="bg-white border border-[#E6E3DC] rounded-xl grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-[#E6E3DC]">
        <div className="p-5">
          <p className="text-xs text-[#6B778C]">Total Claimed Exposure</p>
          <p className="mt-2 text-2xl font-semibold text-[#0F1E36] font-mono tabular-nums">
            {formatMoney(stats.totalClaimed, 'INR')}
          </p>
          <p className="mt-1 text-xs text-[#6B778C] font-mono tabular-nums">
            {stats.totalClaims} active claim dossier{stats.totalClaims === 1 ? '' : 's'}
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs text-[#6B778C]">Fraud Exposure Held (SIU)</p>
          <p className="mt-2 text-2xl font-semibold text-[#991B1B] font-mono tabular-nums">
            {formatMoney(stats.fraudHoldExposure, 'INR')}
          </p>
          <p className="mt-1 text-xs text-[#991B1B] font-mono tabular-nums">
            {stats.siuCount} flagged for forensic hold
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs text-[#6B778C]">Verified Eligible Payout</p>
          <p className="mt-2 text-2xl font-semibold text-[#0F6B48] font-mono tabular-nums">
            {formatMoney(stats.verifiedFastTrack, 'INR')}
          </p>
          <p className="mt-1 text-xs text-[#6B778C]">Net of policy deductibles</p>
        </div>
        <div className="p-5">
          <p className="text-xs text-[#6B778C]">Forensic Engine Scope</p>
          <p className="mt-2 text-base font-semibold text-[#0F1E36]">4-Pillar Verification</p>
          <p className="mt-1 text-xs text-[#6B778C]">
            Capture · C2PA · Pixel ELA · SSIM
          </p>
        </div>
      </section>

      {error && (
        <div className="p-4 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#991B1B]">
          {error}
        </div>
      )}
      {statusNotice && (
        <div className="p-4 rounded-xl bg-[#ECFDF5] border border-[#A7F3D0] text-xs text-[#065F46]">
          {statusNotice}
        </div>
      )}

      {/* Inline Create Claim Case Form */}
      {showCreateForm && (
        <form
          onSubmit={handleCreateClaim}
          className="bg-white border border-[#E6E3DC] rounded-xl p-6 space-y-5"
        >
          <div className="flex items-center justify-between border-b border-[#E6E3DC] pb-3">
            <div>
              <h2 className="text-base font-semibold text-[#0F1E36]">
                Open Pre-Policy or FNOL Claim Verification Case
              </h2>
              <p className="text-xs text-[#6B778C] mt-0.5">
                Link a sealed pre-policy baseline and FNOL damage image to run immediate C2PA +
                pixel forensics + SSIM triage.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#42526E] mb-1.5">Property</label>
              <select
                value={formPropertyId}
                onChange={(e) => {
                  const nextId = e.target.value;
                  setFormPropertyId(nextId);
                  setBaselineImageId('');
                  setFnolImageId('');
                  const prop = propById.get(nextId);
                  if (prop?.defaultCurrency) setFormCurrency(prop.defaultCurrency);
                }}
                required
                className="w-full px-3 py-2 text-sm bg-white border border-[#DCD8CE] rounded-lg text-[#0F1E36]"
              >
                {properties.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.id})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#42526E] mb-1.5">
                Policy Number
              </label>
              <input
                type="text"
                value={policyNumber}
                onChange={(e) => setPolicyNumber(e.target.value)}
                required
                className="w-full px-3 py-2 text-sm font-mono bg-white border border-[#DCD8CE] rounded-lg text-[#0F1E36]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#42526E] mb-1.5">
                Insurer / Carrier Name
              </label>
              <input
                type="text"
                value={insurerName}
                onChange={(e) => setInsurerName(e.target.value)}
                required
                className="w-full px-3 py-2 text-sm bg-white border border-[#DCD8CE] rounded-lg text-[#0F1E36]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#42526E] mb-1.5">
                Claimed Peril
              </label>
              <select
                value={perilType}
                onChange={(e) => setPerilType(e.target.value as InsurancePerilType)}
                className="w-full px-3 py-2 text-sm bg-white border border-[#DCD8CE] rounded-lg text-[#0F1E36]"
              >
                {(Object.keys(INSURANCE_PERIL_META) as InsurancePerilType[]).map((k) => (
                  <option key={k} value={k}>
                    {INSURANCE_PERIL_META[k]}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block text-xs font-medium text-[#42526E] mb-1.5">
                  Currency
                </label>
                <select
                  value={formCurrency}
                  onChange={(e) => setFormCurrency(e.target.value as SupportedCurrency)}
                  className="w-full px-2 py-2 text-sm bg-white border border-[#DCD8CE] rounded-lg text-[#0F1E36]"
                >
                  {SUPPORTED_CURRENCIES.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.code}
                    </option>
                  ))}
                </select>
              </div>
              <div className="col-span-2">
                <label className="block text-xs font-medium text-[#42526E] mb-1.5">
                  Claimed Amount ({formCurrency})
                </label>
                <input
                  type="number"
                  min={1}
                  step={100}
                  value={claimedAmount}
                  onChange={(e) => setClaimedAmount(e.target.value)}
                  required
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-[#DCD8CE] rounded-lg text-[#0F1E36]"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#42526E] mb-1.5">
                  Coverage Limit
                </label>
                <input
                  type="number"
                  min={10000}
                  step={10000}
                  value={coverageLimit}
                  onChange={(e) => setCoverageLimit(e.target.value)}
                  required
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-[#DCD8CE] rounded-lg text-[#0F1E36]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#42526E] mb-1.5">
                  Deductible
                </label>
                <input
                  type="number"
                  min={0}
                  step={500}
                  value={deductibleAmount}
                  onChange={(e) => setDeductibleAmount(e.target.value)}
                  required
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-[#DCD8CE] rounded-lg text-[#0F1E36]"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#42526E] mb-1.5">
                Pre-Policy Baseline Photo
              </label>
              <select
                value={baselineImageId}
                onChange={(e) => setBaselineImageId(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-[#DCD8CE] rounded-lg text-[#0F1E36]"
              >
                <option value="">Auto-select property baseline</option>
                {propertyImagesForForm.map((im) => (
                  <option key={im.id} value={im.id}>
                    {im.id} — {im.viewpointLabel}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#42526E] mb-1.5">
                FNOL Claim Photo (Optional — or upload after)
              </label>
              <select
                value={fnolImageId}
                onChange={(e) => setFnolImageId(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-[#DCD8CE] rounded-lg text-[#0F1E36]"
              >
                <option value="">None yet (Pre-policy baseline only)</option>
                {propertyImagesForForm.map((im) => (
                  <option key={im.id} value={im.id}>
                    {im.id} — {im.viewpointLabel}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#42526E] mb-1.5">
                Claim Notes
              </label>
              <input
                type="text"
                placeholder="Incident summary or adjuster reference"
                value={claimNotes}
                onChange={(e) => setClaimNotes(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-[#DCD8CE] rounded-lg text-[#0F1E36]"
              />
            </div>
          </div>

          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setShowCreateForm(false)}
              className="px-4 py-2 text-xs font-medium text-[#42526E] border border-[#DCD8CE] rounded-lg hover:bg-[#F3F1EC] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy || properties.length === 0}
              className="px-4 py-2 text-xs font-medium text-white bg-[#157F56] hover:bg-[#0F6B48] disabled:opacity-50 rounded-lg cursor-pointer"
            >
              {busy ? 'Running Forensics…' : 'Create & Run Forensics'}
            </button>
          </div>
        </form>
      )}

      {/* Filter Bar & Claims Register Table */}
      <section className="bg-white border border-[#E6E3DC] rounded-xl overflow-hidden">
        <div className="p-4 border-b border-[#E6E3DC] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 bg-[#F3F1EC] rounded-lg overflow-x-auto">
            {TRIAGE_FILTERS.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setTriageFilter(f.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  triageFilter === f.id
                    ? 'bg-white text-[#0F1E36] shadow-xs'
                    : 'text-[#526071] hover:text-[#0F1E36]'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter by policy, insurer, or property…"
            className="px-3 py-1.5 text-xs bg-[#F8F7F4] border border-[#DCD8CE] rounded-lg text-[#0F1E36] w-full sm:w-64"
          />
        </div>

        {filteredClaims.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <p className="text-sm font-medium text-[#0F1E36]">No matching insurance claim dossiers</p>
            <p className="text-xs text-[#6B778C]">
              Adjust your triage filter or open a new Pre-Policy / FNOL verification case.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E6E3DC] text-[11px] font-medium text-[#6B778C] bg-[#FAF9F6]">
                  <th className="py-3 px-4">Claim & Policy</th>
                  <th className="py-3 px-4">Property & Peril</th>
                  <th className="py-3 px-4 text-right">Claimed</th>
                  <th className="py-3 px-4 text-right">Fraud Risk / SSIM</th>
                  <th className="py-3 px-4 text-right">Triage & Stage</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFECE6] text-xs">
                {filteredClaims.map((c) => {
                  const prop = propById.get(c.propertyId);
                  const stageMeta = INSURANCE_STAGE_META[c.claimStage];
                  const triageMeta = c.verificationSignals
                    ? INSURANCE_TRIAGE_META[c.verificationSignals.triageRecommendation]
                    : null;
                  const active = selectedClaim?.id === c.id;
                  return (
                    <tr
                      key={c.id}
                      onClick={() => {
                        setSelectedClaimId(c.id);
                        setActivePanel('none');
                        setError(null);
                      }}
                      className={`cursor-pointer transition-colors ${
                        active ? 'bg-[#F3F7F5]' : 'hover:bg-[#FAF9F6]'
                      }`}
                    >
                      <td className="py-3 px-4">
                        <div className="font-mono font-semibold text-[#0F1E36]">{c.policyNumber}</div>
                        <div className="text-[#6B778C] mt-0.5">
                          {c.id} · {c.insurerName}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-[#0F1E36]">{prop?.name || c.propertyId}</div>
                        <div className="text-[#6B778C] mt-0.5">
                          {INSURANCE_PERIL_META[c.perilType]} · {c.roomLabel || 'Primary Room'}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums">
                        <div className="font-semibold text-[#0F1E36]">
                          {formatMoney(c.claimedAmount, c.currency)}
                        </div>
                        <div className="text-[#6B778C] mt-0.5">
                          Rec: {formatMoney(c.recommendedPayout, c.currency)}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums">
                        <div
                          className={`font-semibold ${
                            (c.verificationSignals?.fraudRiskScore ?? 0) >= 55
                              ? 'text-[#991B1B]'
                              : (c.verificationSignals?.fraudRiskScore ?? 0) <= 22
                                ? 'text-[#0F6B48]'
                                : 'text-[#B45309]'
                          }`}
                        >
                          Risk {c.verificationSignals?.fraudRiskScore ?? 0}/100
                        </div>
                        <div className="text-[#6B778C] mt-0.5">
                          SSIM {c.verificationSignals ? c.verificationSignals.ssimScore.toFixed(3) : '—'}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className={`font-semibold ${TONE_TEXT[stageMeta.tone]}`}>
                          {stageMeta.label}
                        </div>
                        {triageMeta && (
                          <div className={`text-[11px] mt-0.5 ${TONE_TEXT[triageMeta.tone]}`}>
                            {triageMeta.label}
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Selected Claim Forensic Dossier */}
      {selectedClaim && (
        <section className="bg-white border border-[#E6E3DC] rounded-xl divide-y divide-[#E6E3DC]">
          {/* Dossier Header & Actions */}
          <div className="p-6 flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2 text-xs text-[#6B778C]">
                <span className="font-mono font-semibold text-[#0F1E36]">{selectedClaim.id}</span>
                <span>·</span>
                <span className="font-mono">{selectedClaim.policyNumber}</span>
                <span>·</span>
                <span>{selectedClaim.insurerName}</span>
                {selectedClaim.isDemo && (
                  <>
                    <span>·</span>
                    <span className="font-mono text-[#B45309]">DEMO DATA</span>
                  </>
                )}
              </div>
              <h2 className="text-lg font-semibold text-[#0F1E36]">
                {selectedProperty?.name || selectedClaim.propertyId} —{' '}
                {INSURANCE_PERIL_META[selectedClaim.perilType]}
              </h2>
              <p className="text-xs text-[#526071]">
                Policyholder: {selectedClaim.policyholderName} · Reported{' '}
                {formatTimestamp(selectedClaim.reportedAt)} · Stage:{' '}
                <span
                  className={`font-semibold ${TONE_TEXT[INSURANCE_STAGE_META[selectedClaim.claimStage].tone]}`}
                >
                  {INSURANCE_STAGE_META[selectedClaim.claimStage].label}
                </span>
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={pdfBusy}
                onClick={handleGeneratePdfDossier}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#0F1E36] bg-white border border-[#DCD8CE] hover:bg-[#F3F1EC] disabled:opacity-60 rounded-lg whitespace-nowrap cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 text-[#157F56]" />
                <span>{pdfBusy ? 'Compiling PDF…' : 'Carrier Dossier PDF'}</span>
              </button>
              <button
                type="button"
                onClick={() => setActivePanel((p) => (p === 'upload' ? 'none' : 'upload'))}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#0F1E36] bg-white border border-[#DCD8CE] hover:bg-[#F3F1EC] rounded-lg whitespace-nowrap cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Upload Live FNOL Photo</span>
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={handleReverify}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#0F1E36] bg-white border border-[#DCD8CE] hover:bg-[#F3F1EC] rounded-lg whitespace-nowrap cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} />
                <span>Re-Run Forensics</span>
              </button>
              {isAdjusterOrManager && (
                <button
                  type="button"
                  onClick={() => {
                    setApprovedPayout(String(selectedClaim.recommendedPayout));
                    setActivePanel((p) => (p === 'decision' ? 'none' : 'decision'));
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#0F1E36] hover:bg-[#1E3252] rounded-lg whitespace-nowrap cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>Record Decision</span>
                </button>
              )}
              {selectedClaim.linkedInspectionId && onOpenInspection && (
                <button
                  type="button"
                  onClick={() => onOpenInspection(selectedClaim.linkedInspectionId!)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#157F56] hover:underline whitespace-nowrap cursor-pointer"
                >
                  <FileSearch className="w-3.5 h-3.5" />
                  <span>Open Linked Inspection</span>
                </button>
              )}
            </div>
          </div>

          {/* Ready-to-Download Carrier Forensic PDF Banner */}
          {pdfResult && pdfResult.claimId === selectedClaim.id && (
            <div className="px-6 py-3.5 bg-[#F3F7F5] flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs text-[#0F1E36] space-y-0.5">
                <p className="font-semibold">
                  Carrier Forensic Dossier Ready: <span className="font-mono">{pdfResult.filename}</span>
                </p>
                <p className="text-[11px] text-[#526071] font-mono">
                  PDF SHA-256: {pdfResult.pdfSha256.slice(0, 24)}… · Includes Baseline, FNOL, SSIM Heatmap &amp; 4-Pillar Forensics
                </p>
              </div>
              <a
                href={pdfResult.downloadUrl}
                target="_blank"
                rel="noopener noreferrer"
                download={pdfResult.filename}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#157F56] hover:bg-[#0F6B48] rounded-lg whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download Signed PDF</span>
              </a>
            </div>
          )}

          {/* Inline Live FNOL Photo Upload Form */}
          {activePanel === 'upload' && (
            <form onSubmit={handleUploadSubmit} className="p-6 bg-[#FAF9F6] space-y-4">
              <div>
                <h3 className="text-sm font-semibold text-[#0F1E36]">
                  Upload Live FNOL Damage Photograph
                </h3>
                <p className="text-xs text-[#6B778C] mt-0.5">
                  Computes server SHA-256, runs EXIF/ELA/copy-move pixel forensics, and generates a
                  real SSIM diff heatmap against the sealed pre-policy baseline.
                </p>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#42526E] mb-1.5">
                    FNOL Damage Image (JPEG, PNG, or WebP)
                  </label>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    required
                    onChange={(e) => setUploadFile(e.target.files?.[0] || null)}
                    className="w-full text-xs text-[#0F1E36] file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border file:border-[#DCD8CE] file:bg-white file:text-xs file:font-medium"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#42526E] mb-1.5">
                    Capture Provenance Channel
                  </label>
                  <select
                    value={uploadMethod}
                    onChange={(e) => setUploadMethod(e.target.value as CaptureMethod)}
                    className="w-full px-3 py-2 text-xs bg-white border border-[#DCD8CE] rounded-lg text-[#0F1E36]"
                  >
                    <option value="in_app_camera">Controlled In-App Camera Capture</option>
                    <option value="imported_photo">External Gallery Import (Higher Scrutiny)</option>
                  </select>
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setActivePanel('none')}
                  className="px-3 py-1.5 text-xs font-medium text-[#526071] border border-[#DCD8CE] rounded-lg bg-white cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy || !uploadFile}
                  className="px-4 py-1.5 text-xs font-medium text-white bg-[#157F56] hover:bg-[#0F6B48] disabled:opacity-50 rounded-lg cursor-pointer"
                >
                  {busy ? 'Analyzing Photo…' : 'Upload & Run 4-Pillar Forensics'}
                </button>
              </div>
            </form>
          )}

          {/* Inline Adjuster Triage Decision Form */}
          {activePanel === 'decision' && isAdjusterOrManager && (
            <form onSubmit={handleDecisionSubmit} className="p-6 bg-[#FAF9F6] space-y-4">
              <div>
                <h3 className="text-sm font-semibold text-[#0F1E36]">
                  Record Adjuster / SIU Claim Decision
                </h3>
                <p className="text-xs text-[#6B778C] mt-0.5">
                  Appends an immutable decision entry into ProofSnap&apos;s SHA-256 hash-chained
                  audit log.
                </p>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#42526E] mb-1.5">
                    Decision Outcome
                  </label>
                  <select
                    value={decisionType}
                    onChange={(e) =>
                      setDecisionType(e.target.value as InsuranceAdjusterDecisionType)
                    }
                    className="w-full px-3 py-2 text-xs bg-white border border-[#DCD8CE] rounded-lg text-[#0F1E36]"
                  >
                    {(Object.keys(DECISION_LABELS) as InsuranceAdjusterDecisionType[]).map((k) => (
                      <option key={k} value={k}>
                        {DECISION_LABELS[k]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#42526E] mb-1.5">
                    Approved Payout ({selectedClaim.currency})
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={selectedClaim.claimedAmount}
                    disabled={decisionType !== 'approved_for_payout'}
                    value={decisionType === 'approved_for_payout' ? approvedPayout : '0'}
                    onChange={(e) => setApprovedPayout(e.target.value)}
                    className="w-full px-3 py-2 text-xs font-mono tabular-nums bg-white border border-[#DCD8CE] rounded-lg text-[#0F1E36] disabled:bg-[#F3F1EC]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#42526E] mb-1.5">
                    Adjuster Rationale
                  </label>
                  <input
                    type="text"
                    required
                    minLength={4}
                    placeholder="Cite C2PA, SSIM heatmap, or SIU finding"
                    value={rationale}
                    onChange={(e) => setRationale(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white border border-[#DCD8CE] rounded-lg text-[#0F1E36]"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setActivePanel('none')}
                  className="px-3 py-1.5 text-xs font-medium text-[#526071] border border-[#DCD8CE] rounded-lg bg-white cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-1.5 text-xs font-medium text-white bg-[#0F1E36] hover:bg-[#1E3252] disabled:opacity-50 rounded-lg cursor-pointer"
                >
                  {busy ? 'Recording…' : 'Confirm Decision'}
                </button>
              </div>
            </form>
          )}

          {/* 3-Panel Visual Evidence Strip: Pre-Policy Baseline vs FNOL vs SSIM Heatmap */}
          <div className="p-6">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              {/* Pre-Policy Baseline */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-[#0F1E36]">1. Pre-Policy Baseline</span>
                  <span className="font-mono text-[#6B778C]">
                    {selectedClaim.prePolicyBaselineImageId || 'Unlinked'}
                  </span>
                </div>
                <div className="aspect-4/3 bg-[#F3F1EC] border border-[#E6E3DC] rounded-lg overflow-hidden flex items-center justify-center">
                  {selectedClaim.prePolicyBaselineUrl || baselineImg?.fileUrl ? (
                    <img
                      src={selectedClaim.prePolicyBaselineUrl || baselineImg?.fileUrl}
                      alt={`Pre-policy baseline for ${selectedClaim.policyNumber}`}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="text-center p-4 text-xs text-[#6B778C]">
                      <Camera className="w-5 h-5 mx-auto mb-1 text-[#97A0AF]" />
                      <span>No sealed pre-policy baseline attached</span>
                    </div>
                  )}
                </div>
                <p className="text-[11px] text-[#6B778C] font-mono truncate">
                  {baselineImg
                    ? `SHA-256 ${baselineImg.sha256.slice(0, 14)}… · ${humanizeLabel(baselineImg.captureMethod || 'in_app_camera')}`
                    : 'Pre-policy verification pending'}
                </p>
              </div>

              {/* FNOL Claim Photo */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-[#0F1E36]">2. FNOL Claim Photograph</span>
                  <span className="font-mono text-[#6B778C]">
                    {selectedClaim.fnolImageId || 'Awaiting FNOL'}
                  </span>
                </div>
                <div className="aspect-4/3 bg-[#F3F1EC] border border-[#E6E3DC] rounded-lg overflow-hidden flex items-center justify-center">
                  {selectedClaim.fnolImageUrl || fnolImg?.fileUrl ? (
                    <img
                      src={selectedClaim.fnolImageUrl || fnolImg?.fileUrl}
                      alt={`FNOL damage photograph for ${selectedClaim.policyNumber}`}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="text-center p-4 text-xs text-[#6B778C]">
                      <Upload className="w-5 h-5 mx-auto mb-1 text-[#97A0AF]" />
                      <span>Upload an FNOL photo to trigger verification</span>
                    </div>
                  )}
                </div>
                <p className="text-[11px] text-[#6B778C] font-mono truncate">
                  {fnolImg
                    ? `SHA-256 ${fnolImg.sha256.slice(0, 14)}… · ${humanizeLabel(fnolImg.captureMethod || 'imported_photo')}`
                    : 'Awaiting claimant FNOL evidence'}
                </p>
              </div>

              {/* SSIM Structural Difference Heatmap */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-[#0F1E36]">3. SSIM Structural Diff Heatmap</span>
                  <span className="font-mono text-[#6B778C] tabular-nums">
                    {signals ? `SSIM ${signals.ssimScore.toFixed(3)}` : '—'}
                  </span>
                </div>
                <div className="aspect-4/3 bg-[#0F1E36]/5 border border-[#E6E3DC] rounded-lg overflow-hidden flex items-center justify-center">
                  {selectedClaim.heatmapUrl ? (
                    <img
                      src={selectedClaim.heatmapUrl}
                      alt={`SSIM difference heatmap for ${selectedClaim.policyNumber}`}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="text-center p-4 text-xs text-[#6B778C]">
                      <ShieldCheck className="w-5 h-5 mx-auto mb-1 text-[#97A0AF]" />
                      <span>Heatmap generated once baseline & FNOL are paired</span>
                    </div>
                  )}
                </div>
                <p className="text-[11px] text-[#6B778C] font-mono truncate">
                  {signals
                    ? `${humanizeLabel(signals.alignmentStatus)} · ${signals.changedRegionCount} changed region(s) · ΔLum ${signals.lightingDelta}`
                    : 'Run forensics to compute pixel difference map'}
                </p>
              </div>
            </div>
          </div>

          {/* 4-Pillar Forensics Breakdown */}
          {signals && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[#E6E3DC]">
              <div className="p-5 space-y-1">
                <p className="text-[11px] text-[#6B778C]">Pillar 1 · Controlled Capture</p>
                <p
                  className={`text-sm font-semibold ${
                    signals.captureIntegrity === 'controlled_in_app'
                      ? 'text-[#0F6B48]'
                      : 'text-[#B45309]'
                  }`}
                >
                  {signals.captureIntegrity === 'controlled_in_app'
                    ? 'In-App Camera Verified'
                    : 'External Gallery Import'}
                </p>
                <p className="text-xs text-[#6B778C]">
                  {signals.captureIntegrity === 'controlled_in_app'
                    ? 'Captured directly inside controlled evidence pipeline'
                    : 'Gallery file subject to stricter EXIF & ELA checks'}
                </p>
              </div>

              <div className="p-5 space-y-1">
                <p className="text-[11px] text-[#6B778C]">Pillar 2 · C2PA Provenance</p>
                <p
                  className={`text-sm font-semibold ${
                    signals.c2paStatus === 'verified'
                      ? 'text-[#0F6B48]'
                      : signals.c2paStatus === 'absent'
                        ? 'text-[#526071]'
                        : 'text-[#991B1B]'
                  }`}
                >
                  {signals.c2paStatus === 'verified'
                    ? 'Verified Credential'
                    : signals.c2paStatus === 'synthetic_marker'
                      ? 'Synthetic / Edited Marker'
                      : signals.c2paStatus === 'tampered'
                        ? 'Unverified / Altered Claim'
                        : 'No C2PA Embedded'}
                </p>
                <p className="text-xs text-[#6B778C]">
                  Trust Category: {humanizeLabel(signals.trustCategory)}
                </p>
              </div>

              <div className="p-5 space-y-1">
                <p className="text-[11px] text-[#6B778C]">Pillar 3 · Pixel & EXIF Forensics</p>
                <p
                  className={`text-sm font-semibold ${
                    signals.copyMoveSuspected ||
                    signals.editingSoftwareDetected ||
                    signals.exifTimestampConflict
                      ? 'text-[#991B1B]'
                      : 'text-[#0F6B48]'
                  }`}
                >
                  {signals.copyMoveSuspected
                    ? 'Copy-Move Clones Flagged'
                    : signals.editingSoftwareDetected
                      ? `Edited (${signals.editingSoftwareDetected})`
                      : signals.exifTimestampConflict
                        ? 'Timestamp Mismatch'
                        : 'No Manipulation Indicators'}
                </p>
                <p className="text-xs text-[#6B778C] font-mono tabular-nums">
                  Provenance Score {signals.trustScore}/100
                </p>
              </div>

              <div className="p-5 space-y-1">
                <p className="text-[11px] text-[#6B778C]">Pillar 4 · SSIM Structural Delta</p>
                <p
                  className={`text-sm font-semibold font-mono tabular-nums ${
                    signals.preExistingDamageDetected ? 'text-[#B45309]' : 'text-[#0F1E36]'
                  }`}
                >
                  SSIM {signals.ssimScore.toFixed(3)} · {signals.changedRegionCount} region
                  {signals.changedRegionCount === 1 ? '' : 's'}
                </p>
                <p className="text-xs text-[#6B778C]">
                  {signals.preExistingDamageDetected
                    ? 'Minimal structural delta — verify pre-existing status'
                    : `Alignment: ${humanizeLabel(signals.alignmentStatus)}`}
                </p>
              </div>
            </div>
          )}

          {/* Explainable Fraud Risk Meter, Payout Breakdown & Evidence Findings */}
          <div className="p-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-5 space-y-4">
              <div>
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-[#0F1E36]">Composite Fraud Risk Signal</span>
                  <span
                    className={`font-mono font-semibold tabular-nums ${
                      riskScore >= 55
                        ? 'text-[#991B1B]'
                        : riskScore <= 22
                          ? 'text-[#0F6B48]'
                          : 'text-[#B45309]'
                    }`}
                  >
                    {riskScore} / 100 ·{' '}
                    {signals ? INSURANCE_TRIAGE_META[signals.triageRecommendation].label : 'Pending'}
                  </span>
                </div>
                <div className="mt-2 h-2 w-full bg-[#EFECE6] rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all ${
                      riskScore >= 55
                        ? 'bg-[#991B1B]'
                        : riskScore <= 22
                          ? 'bg-[#157F56]'
                          : 'bg-[#D97706]'
                    }`}
                    style={{ width: `${Math.max(4, riskScore)}%` }}
                  />
                </div>
              </div>

              <dl className="divide-y divide-[#EFECE6] text-xs">
                <div className="py-2 flex justify-between">
                  <dt className="text-[#6B778C]">Coverage Limit</dt>
                  <dd className="font-mono tabular-nums text-[#0F1E36]">
                    {formatMoney(selectedClaim.coverageLimit, selectedClaim.currency)}
                  </dd>
                </div>
                <div className="py-2 flex justify-between">
                  <dt className="text-[#6B778C]">Policy Deductible</dt>
                  <dd className="font-mono tabular-nums text-[#0F1E36]">
                    {formatMoney(selectedClaim.deductibleAmount, selectedClaim.currency)}
                  </dd>
                </div>
                <div className="py-2 flex justify-between">
                  <dt className="text-[#6B778C]">Claimed Damage Amount</dt>
                  <dd className="font-mono tabular-nums font-semibold text-[#0F1E36]">
                    {formatMoney(selectedClaim.claimedAmount, selectedClaim.currency)}
                  </dd>
                </div>
                <div className="py-2 flex justify-between">
                  <dt className="text-[#6B778C]">Engine Recommended Payout</dt>
                  <dd
                    className={`font-mono tabular-nums font-semibold ${
                      selectedClaim.recommendedPayout === 0 ? 'text-[#991B1B]' : 'text-[#0F6B48]'
                    }`}
                  >
                    {formatMoney(selectedClaim.recommendedPayout, selectedClaim.currency)}
                  </dd>
                </div>
              </dl>

              {selectedClaim.adjusterDecision && (
                <div className="pt-3 border-t border-[#E6E3DC] space-y-1 text-xs">
                  <div className="font-semibold text-[#0F1E36]">
                    Adjuster Decision: {DECISION_LABELS[selectedClaim.adjusterDecision.decision]}
                  </div>
                  <p className="text-[#526071]">{selectedClaim.adjusterDecision.rationale}</p>
                  <p className="text-[11px] text-[#6B778C] font-mono tabular-nums">
                    Approved:{' '}
                    {formatMoney(
                      selectedClaim.adjusterDecision.approvedPayout,
                      selectedClaim.currency,
                    )}{' '}
                    · By {selectedClaim.adjusterDecision.decidedByName} ·{' '}
                    {formatTimestamp(selectedClaim.adjusterDecision.decidedAt)}
                  </p>
                </div>
              )}
            </div>

            <div className="lg:col-span-7 space-y-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#0F1E36]">
                {riskScore >= 55 ? (
                  <ShieldAlert className="w-4 h-4 text-[#991B1B]" />
                ) : (
                  <ShieldCheck className="w-4 h-4 text-[#157F56]" />
                )}
                <span>Objective Forensic Evidence Findings</span>
              </div>
              <ul className="space-y-2 text-xs text-[#42526E] leading-relaxed">
                {(signals?.engineFindings || []).map((line, i) => (
                  <li key={i} className="flex items-start gap-2">
                    <span className="font-mono text-[#97A0AF] select-none">
                      {String(i + 1).padStart(2, '0')}.
                    </span>
                    <span>{line}</span>
                  </li>
                ))}
              </ul>
              {selectedClaim.notes && (
                <p className="pt-3 border-t border-[#EFECE6] text-xs text-[#6B778C]">
                  Case Note: {selectedClaim.notes}
                </p>
              )}
              <p className="text-[11px] text-[#6B778C]">
                Advisory notice: Forensic signals quantify metadata, credential, and pixel
                consistency to support adjuster triage. Absence of manipulation indicators does not
                constitute absolute proof of authenticity.
              </p>
            </div>
          </div>
        </section>
      )}

      {/* Carrier FNOL Integration API & Signed Webhook Preview */}
      <section className="bg-white border border-[#E6E3DC] rounded-xl overflow-hidden">
        <div className="px-6 py-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Webhook className="w-4 h-4 text-[#157F56] shrink-0" />
            <div>
              <h2 className="text-sm font-semibold text-[#0F1E36]">
                Carrier FNOL API &amp; Signed Webhook Stream
              </h2>
              <p className="text-xs text-[#6B778C]">
                Embed ProofSnap verification directly into insurer FNOL portals, TPA claim
                management, and SIU fraud queues via HMAC-SHA256 webhooks.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShowCarrierApi((v) => !v)}
            className="px-3.5 py-1.5 text-xs font-medium text-[#0F1E36] bg-white border border-[#DCD8CE] hover:bg-[#F3F1EC] rounded-lg whitespace-nowrap cursor-pointer"
          >
            {showCarrierApi ? 'Hide API & Webhook Preview' : 'Inspect Carrier API & Webhook'}
          </button>
        </div>

        {showCarrierApi && (
          <div className="border-t border-[#E6E3DC] p-6 grid grid-cols-1 lg:grid-cols-12 gap-6 bg-[#FAF9F6]">
            <div className="lg:col-span-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-[#0F1E36]">
                  1. Open Claim &amp; Trigger 4-Pillar Triage (REST)
                </p>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(carrierCurlSnippet);
                    setCopiedCurl(true);
                    setTimeout(() => setCopiedCurl(false), 1800);
                  }}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-[#157F56] hover:underline cursor-pointer"
                >
                  <Copy className="w-3 h-3" />
                  <span>{copiedCurl ? 'Copied' : 'Copy cURL'}</span>
                </button>
              </div>
              <pre className="p-3.5 rounded-lg bg-[#0F1E36] text-[#E6EDF5] text-[11px] font-mono overflow-x-auto leading-relaxed">
                {carrierCurlSnippet}
              </pre>
              <div className="text-xs text-[#526071] space-y-1">
                <p className="font-medium text-[#0F1E36]">Carrier Endpoints</p>
                <p className="font-mono text-[11px]">POST /api/v1/insurance/claims</p>
                <p className="font-mono text-[11px]">
                  POST /api/v1/insurance/claims/:claimId/upload-fnol
                </p>
                <p className="font-mono text-[11px]">POST /api/v1/insurance/claims/:claimId/report</p>
                <p className="font-mono text-[11px]">
                  POST /api/v1/insurance/claims/:claimId/decision
                </p>
              </div>
            </div>

            <div className="lg:col-span-7 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-semibold text-[#0F1E36]">
                  2. Live Signed HMAC-SHA256 Carrier Webhook Payload
                </p>
                <div className="flex items-center gap-1 p-0.5 bg-white border border-[#DCD8CE] rounded-lg">
                  {(
                    [
                      { id: 'claim.siu_hold', label: 'SIU Hold' },
                      { id: 'claim.fast_track', label: 'Fast-Track' },
                      { id: 'claim.decided', label: 'Decided' },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setWebhookEvent(tab.id)}
                      className={`px-2.5 py-1 text-[11px] font-medium rounded-md cursor-pointer ${
                        webhookEvent === tab.id
                          ? 'bg-[#0F1E36] text-white'
                          : 'text-[#526071] hover:text-[#0F1E36]'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>

              {webhookLoading ? (
                <div className="p-4 rounded-lg bg-white border border-[#E6E3DC] text-xs text-[#6B778C] font-mono">
                  Signing live carrier webhook payload…
                </div>
              ) : webhookPreview ? (
                <div className="space-y-2">
                  <div className="p-3 rounded-lg bg-white border border-[#E6E3DC] font-mono text-[11px] text-[#42526E] space-y-1 break-all">
                    <div>
                      <span className="text-[#6B778C]">X-ProofSnap-Event:</span>{' '}
                      <span className="text-[#0F1E36] font-semibold">
                        {webhookPreview.headers['X-ProofSnap-Event']}
                      </span>
                    </div>
                    <div>
                      <span className="text-[#6B778C]">X-ProofSnap-Signature-256:</span>{' '}
                      <span className="text-[#0F6B48]">
                        {webhookPreview.headers['X-ProofSnap-Signature-256']}
                      </span>
                    </div>
                  </div>
                  <pre className="p-3.5 rounded-lg bg-[#0F1E36] text-[#E6EDF5] text-[11px] font-mono overflow-x-auto max-h-64 leading-relaxed">
                    {JSON.stringify(webhookPreview.body, null, 2)}
                  </pre>
                </div>
              ) : (
                <div className="p-4 rounded-lg bg-white border border-[#E6E3DC] text-xs text-[#6B778C]">
                  Open a claim case first to preview its signed webhook payload.
                </div>
              )}
            </div>
          </div>
        )}
      </section>
    </div>
  );
};
