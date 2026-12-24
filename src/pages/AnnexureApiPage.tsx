import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Check,
  Copy,
  Link2,
  MessageCircle,
  Plus,
  Webhook,
} from 'lucide-react';
import type {
  AnnexureLink,
  Property,
  SecurityDepositLedger,
  UserProfile,
} from '../types/domain';
import { formatTimestamp, humanizeLabel } from '../utils/format';
import { fetchWebhookPreview } from '../services/apiClient';

interface AnnexureApiPageProps {
  profile: UserProfile;
  properties: Property[];
  deposits: SecurityDepositLedger[];
  annexureLinks: AnnexureLink[];
  isDemoSession: boolean;
  onCreateAnnexure: (params: {
    propertyId: string;
    depositId?: string;
    leaseReference: string;
    partnerName: string;
    title: string;
    recipientLabel: string;
    channel: AnnexureLink['channel'];
    scope: AnnexureLink['scope'];
    ttlDays: number;
  }) => Promise<AnnexureLink>;
  onRevokeAnnexure: (annexureId: string) => Promise<void>;
}

const WEBHOOK_EVENTS = [
  'deposit.demanded',
  'deposit.paid',
  'annexure.acknowledged',
  'inspection.finalized',
  'deposit.settled',
] as const;

export const AnnexureApiPage: React.FC<AnnexureApiPageProps> = ({
  profile,
  properties,
  deposits,
  annexureLinks,
  isDemoSession,
  onCreateAnnexure,
  onRevokeAnnexure,
}) => {
  const [showForm, setShowForm] = useState(false);
  const [propertyId, setPropertyId] = useState(properties[0]?.id || '');
  const [partnerName, setPartnerName] = useState('RentAgree eSign API');
  const [leaseRef, setLeaseRef] = useState('AGR-GGM-2026-0419');
  const [title, setTitle] = useState('Lease Move-In & Deposit Verification Annexure');
  const [recipientLabel, setRecipientLabel] = useState('Incoming Tenant');
  const [channel, setChannel] = useState<AnnexureLink['channel']>('whatsapp');
  const [scope, setScope] = useState<AnnexureLink['scope']>('full_annexure');
  const [ttlDays, setTtlDays] = useState(90);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Webhook preview
  const [selectedEvent, setSelectedEvent] = useState<(typeof WEBHOOK_EVENTS)[number]>('deposit.settled');
  const [webhookPreview, setWebhookPreview] = useState<{
    headers: Record<string, string>;
    body: Record<string, unknown>;
  } | null>(null);

  const propById = useMemo(() => new Map(properties.map((p) => [p.id, p])), [properties]);
  const isManagerOrLandlord =
    profile.role === 'landlord' || profile.role === 'property_manager' || profile.role === 'admin';

  useEffect(() => {
    fetchWebhookPreview(selectedEvent, deposits[0]?.id)
      .then(setWebhookPreview)
      .catch(() => {});
  }, [selectedEvent, deposits]);

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 2000);
    } catch {
      // clipboard unavailable in restricted context
    }
  };

  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://proofsnap.app';

  const curlSnippet = `curl -X POST ${origin}/api/v1/annexures/create \\
  -H "Authorization: Bearer <PARTNER_OR_USER_TOKEN>" \\
  -H "Content-Type: application/json" \\
  -d '{
    "propertyId": "${properties[0]?.id || 'PROP-001'}",
    "leaseReference": "${deposits[0]?.leaseReference || 'AGR-GGM-2026-0142'}",
    "partnerName": "RentAgree eSign API",
    "title": "Move-In & Deposit Verification Annexure",
    "recipientLabel": "Arjun Verma (Tenant)",
    "channel": "whatsapp",
    "scope": "full_annexure",
    "ttlDays": 90
  }'`;

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1.5">
          <p className="text-xs font-mono text-[#6B778C]">
            Embedded Verification Layer · Digital Leases, Escrow Lockers & Surety Bonds
          </p>
          <h1 className="text-2xl font-semibold tracking-tight text-[#0F1E36]">
            Verification annexure API & WhatsApp links
          </h1>
          <p className="text-sm text-[#526071] max-w-2xl">
            Instead of asking tenants and landlords to sign up standalone, partners embed ProofSnap
            directly into lease signing and deliver a signed WhatsApp verification link.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowForm((v) => !v)}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#157F56] hover:bg-[#0F6B48] rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Generate Annexure Link</span>
        </button>
      </div>

      {/* 4-Step Embedded Wedge Flow */}
      <div className="bg-white border border-[#E6E3DC] rounded-xl grid grid-cols-1 md:grid-cols-4 divide-y md:divide-y-0 md:divide-x divide-[#E6E3DC]">
        {[
          {
            step: '01. Lease signed',
            body: 'Rental agreement, deposit locker, or surety-bond partner calls POST /api/v1/annexures/create.',
          },
          {
            step: '02. WhatsApp link sent',
            body: 'HMAC-signed URL goes directly to tenant & landlord. Zero app install or password creation.',
          },
          {
            step: '03. Deposit & proof locked',
            body: 'Shows demanded vs. paid security money alongside SHA-256 baseline photographs.',
          },
          {
            step: '04. Move-out webhook',
            body: 'On settlement, partner receives signed deposit.settled payload with returned refund amount.',
          },
        ].map((item) => (
          <div key={item.step} className="p-5 space-y-1.5">
            <p className="text-xs font-semibold text-[#0F1E36]">{item.step}</p>
            <p className="text-xs text-[#526071] leading-relaxed">{item.body}</p>
          </div>
        ))}
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#991B1B]">
          {error}
        </div>
      )}

      {/* Create Form */}
      {showForm && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setError(null);
            try {
              const targetProp = propertyId || properties[0]?.id;
              const linkedDeposit = deposits.find((d) => d.propertyId === targetProp);
              await onCreateAnnexure({
                propertyId: targetProp,
                depositId: linkedDeposit?.id,
                leaseReference: leaseRef,
                partnerName,
                title,
                recipientLabel,
                channel,
                scope,
                ttlDays,
              });
              setShowForm(false);
            } catch (err) {
              setError(err instanceof Error ? err.message : 'Unable to create annexure link.');
            } finally {
              setBusy(false);
            }
          }}
          className="bg-white border border-[#E6E3DC] rounded-xl p-6 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-[#0F1E36]">
              Create embedded lease verification annexure
            </h2>
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="text-xs text-[#6B778C] hover:text-[#0F1E36] cursor-pointer"
            >
              Cancel
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <label className="space-y-1 text-xs text-[#42526E]">
              <span>Property</span>
              <select
                value={propertyId}
                onChange={(e) => {
                  const nextId = e.target.value;
                  setPropertyId(nextId);
                  const dep = deposits.find((d) => d.propertyId === nextId);
                  if (dep) setLeaseRef(dep.leaseReference);
                }}
                className="w-full px-3 py-2 bg-[#F8F7F4] border border-[#DCD8CE] rounded-lg text-sm"
              >
                {properties.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.id})
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1 text-xs text-[#42526E]">
              <span>Embedding Partner</span>
              <input
                required
                value={partnerName}
                onChange={(e) => setPartnerName(e.target.value)}
                className="w-full px-3 py-2 bg-[#F8F7F4] border border-[#DCD8CE] rounded-lg text-sm"
              />
            </label>
            <label className="space-y-1 text-xs text-[#42526E]">
              <span>Lease Reference</span>
              <input
                required
                value={leaseRef}
                onChange={(e) => setLeaseRef(e.target.value)}
                className="w-full px-3 py-2 bg-[#F8F7F4] border border-[#DCD8CE] rounded-lg text-sm font-mono"
              />
            </label>
            <label className="space-y-1 text-xs text-[#42526E] md:col-span-2">
              <span>Annexure Title</span>
              <input
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full px-3 py-2 bg-[#F8F7F4] border border-[#DCD8CE] rounded-lg text-sm"
              />
            </label>
            <label className="space-y-1 text-xs text-[#42526E]">
              <span>Recipient Label</span>
              <input
                required
                value={recipientLabel}
                onChange={(e) => setRecipientLabel(e.target.value)}
                className="w-full px-3 py-2 bg-[#F8F7F4] border border-[#DCD8CE] rounded-lg text-sm"
              />
            </label>
            <label className="space-y-1 text-xs text-[#42526E]">
              <span>Delivery Channel</span>
              <select
                value={channel}
                onChange={(e) => setChannel(e.target.value as AnnexureLink['channel'])}
                className="w-full px-3 py-2 bg-[#F8F7F4] border border-[#DCD8CE] rounded-lg text-sm"
              >
                <option value="whatsapp">WhatsApp Magic Link</option>
                <option value="api_embed">Partner API Embed</option>
                <option value="sms">SMS Link</option>
                <option value="email">Email Link</option>
              </select>
            </label>
            <label className="space-y-1 text-xs text-[#42526E]">
              <span>Verification Scope</span>
              <select
                value={scope}
                onChange={(e) => setScope(e.target.value as AnnexureLink['scope'])}
                className="w-full px-3 py-2 bg-[#F8F7F4] border border-[#DCD8CE] rounded-lg text-sm"
              >
                <option value="full_annexure">Full (Deposit + Photos + Findings)</option>
                <option value="deposit_only">Deposit Ledger Only</option>
                <option value="move_in_only">Move-In Baseline Only</option>
              </select>
            </label>
            <label className="space-y-1 text-xs text-[#42526E]">
              <span>Link Expiry (Days)</span>
              <input
                type="number"
                min={1}
                max={365}
                value={ttlDays}
                onChange={(e) => setTtlDays(Number(e.target.value) || 30)}
                className="w-full px-3 py-2 bg-[#F8F7F4] border border-[#DCD8CE] rounded-lg text-sm font-mono tabular-nums"
              />
            </label>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="px-4 py-2 text-xs text-[#42526E] border border-[#DCD8CE] rounded-lg cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="px-4 py-2 text-xs font-medium text-white bg-[#157F56] hover:bg-[#0F6B48] rounded-lg cursor-pointer"
            >
              {busy ? 'Generating…' : 'Issue Signed Link'}
            </button>
          </div>
        </form>
      )}

      {/* Active Annexure Links */}
      <div className="bg-white border border-[#E6E3DC] rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-[#E6E3DC] flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Link2 className="w-4 h-4 text-[#157F56]" />
            <h2 className="text-sm font-semibold text-[#0F1E36]">Active & acknowledged annexure links</h2>
          </div>
          <span className="text-xs text-[#6B778C]">
            {annexureLinks.length} links {isDemoSession ? '· DEMO DATA' : ''}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#E6E3DC] bg-[#F8F7F4]/70 text-xs font-medium text-[#6B778C]">
                <th className="py-3 px-4">Annexure & Property</th>
                <th className="py-3 px-4">Partner / Channel</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">Expires</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFECE6] text-xs">
              {annexureLinks.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-10 px-4 text-center text-[#6B778C]">
                    No annexure links created yet. Click "Generate Annexure Link" to issue a
                    no-login WhatsApp verification portal.
                  </td>
                </tr>
              ) : (
                annexureLinks.map((link) => {
                  const prop = propById.get(link.propertyId);
                  const absoluteUrl = `${origin}${link.portalPath}`;
                  return (
                    <tr key={link.id} className="hover:bg-[#F8F7F4]/70">
                      <td className="py-3.5 px-4">
                        <p className="text-sm font-medium text-[#0F1E36]">{link.title}</p>
                        <p className="text-[#6B778C] font-mono">
                          {link.id} · {prop?.name || link.propertyId} · {link.leaseReference}
                        </p>
                        {link.acknowledgements.length > 0 && (
                          <p className="mt-1 text-[#0F6B48]">
                            Acknowledged by {link.acknowledgements.map((a) => `${a.name} (${a.role})`).join(', ')}
                          </p>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-[#42526E]">
                        <p className="font-medium">{link.partnerName}</p>
                        <p className="text-[#6B778C]">
                          {humanizeLabel(link.channel)} · {link.recipientLabel}
                        </p>
                      </td>
                      <td className="py-3.5 px-4 font-medium whitespace-nowrap">
                        <span
                          className={
                            link.status === 'acknowledged'
                              ? 'text-[#0F6B48]'
                              : link.status === 'revoked' || link.status === 'expired'
                                ? 'text-[#991B1B]'
                                : 'text-[#B45309]'
                          }
                        >
                          {humanizeLabel(link.status)}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-[#526071] font-mono whitespace-nowrap">
                        {formatTimestamp(link.expiresAt, Boolean(link.isDemo))}
                      </td>
                      <td className="py-3.5 px-4 text-right whitespace-nowrap space-x-3">
                        <a
                          href={link.portalPath}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-medium text-[#0F1E36] hover:underline"
                        >
                          <span>Open</span>
                          <ArrowUpRight className="w-3 h-3" />
                        </a>
                        <button
                          type="button"
                          onClick={() => handleCopy(link.id, absoluteUrl)}
                          className="inline-flex items-center gap-1 font-medium text-[#526071] hover:text-[#0F1E36] cursor-pointer"
                        >
                          {copiedId === link.id ? (
                            <Check className="w-3 h-3 text-[#157F56]" />
                          ) : (
                            <Copy className="w-3 h-3" />
                          )}
                          <span>{copiedId === link.id ? 'Copied' : 'Copy'}</span>
                        </button>
                        <a
                          href={link.whatsappShareUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-medium text-[#157F56] hover:underline"
                        >
                          <MessageCircle className="w-3 h-3" />
                          <span>WhatsApp</span>
                        </a>
                        {isManagerOrLandlord && link.status !== 'revoked' && (
                          <button
                            type="button"
                            onClick={() => onRevokeAnnexure(link.id)}
                            className="font-medium text-[#991B1B] hover:underline cursor-pointer"
                          >
                            Revoke
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Developer Integration & Webhook Simulator */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
        <div className="bg-white border border-[#E6E3DC] rounded-xl p-6 flex flex-col gap-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-[#0F1E36]">Partner REST API — create annexure</h3>
            <button
              type="button"
              onClick={() => handleCopy('curl', curlSnippet)}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#526071] hover:text-[#0F1E36] cursor-pointer"
            >
              {copiedId === 'curl' ? <Check className="w-3.5 h-3.5 text-[#157F56]" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedId === 'curl' ? 'Copied' : 'Copy cURL'}</span>
            </button>
          </div>
          <pre className="p-4 rounded-lg bg-[#0F1E36] text-[#E6EDF5] text-[11px] font-mono overflow-x-auto leading-relaxed flex-1">
            {curlSnippet}
          </pre>
          <p className="text-xs text-[#6B778C]">
            Public verify endpoint:{' '}
            <code className="font-mono text-[#0F1E36]">GET /api/v1/annexures/verify/:token</code> ·
            External ack:{' '}
            <code className="font-mono text-[#0F1E36]">POST /api/v1/annexures/:token/acknowledge</code>
          </p>
        </div>

        <div className="bg-white border border-[#E6E3DC] rounded-xl p-6 flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Webhook className="w-4 h-4 text-[#157F56]" />
              <h3 className="text-sm font-semibold text-[#0F1E36]">Signed webhook payload preview</h3>
            </div>
            <select
              value={selectedEvent}
              onChange={(e) => setSelectedEvent(e.target.value as (typeof WEBHOOK_EVENTS)[number])}
              className="px-2.5 py-1.5 bg-[#F8F7F4] border border-[#DCD8CE] rounded-lg text-xs font-mono text-[#0F1E36]"
            >
              {WEBHOOK_EVENTS.map((ev) => (
                <option key={ev} value={ev}>
                  {ev}
                </option>
              ))}
            </select>
          </div>
          <pre className="p-4 rounded-lg bg-[#0F1E36] text-[#E6EDF5] text-[11px] font-mono overflow-x-auto leading-relaxed flex-1">
            {webhookPreview
              ? JSON.stringify(webhookPreview, null, 2)
              : 'Loading signed webhook payload…'}
          </pre>
          <p className="text-xs text-[#6B778C]">
            Every outbound webhook is HMAC-SHA256 signed in{' '}
            <code className="font-mono text-[#0F1E36]">X-ProofSnap-Signature</code> so escrow
            lockers can verify authenticity before releasing deposits.
          </p>
        </div>
      </div>
    </div>
  );
};
