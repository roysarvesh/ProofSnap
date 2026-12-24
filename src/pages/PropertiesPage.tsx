import React, { useState } from 'react';
import { ArrowLeft, ArrowUpRight, Building2, Globe2, Plus, Search, Send, UserPlus } from 'lucide-react';
import type {
  AnnexureLink,
  Inspection,
  InspectionType,
  Property,
  PropertyType,
  Room,
  RoomType,
  SupportedCurrency,
  VisualFinding,
} from '../types/domain';
import { CLASSIFICATION_META, GLOBAL_TIMEZONES, SUPPORTED_CURRENCIES } from '../types/domain';
import { formatTimestamp, humanizeLabel } from '../utils/format';

interface PropertiesPageProps {
  properties: Property[];
  rooms: Room[];
  inspections: Inspection[];
  findings: VisualFinding[];
  selectedPropertyId: string | null;
  currentUid: string;
  showCreateModal: boolean;
  onToggleCreateModal: (open: boolean) => void;
  onSelectProperty: (id: string | null) => void;
  onCreateProperty: (input: {
    name: string;
    address: string;
    unitNumber?: string;
    propertyType: PropertyType;
    country?: string;
    timezone?: string;
    defaultCurrency?: SupportedCurrency;
    tenantEmail?: string;
  }) => Promise<void>;
  onAddRoom: (input: {
    property: Property;
    name: string;
    roomType: RoomType;
    description: string;
    fixtures: string[];
  }) => Promise<void>;
  onInviteTenant: (property: Property, email: string) => Promise<void>;
  onCreateInspection: (input: {
    property: Property;
    type: InspectionType;
    title: string;
    baselineInspectionId?: string;
  }) => Promise<void>;
  onOpenInspection: (inspectionId: string) => void;
  onQuickWhatsappAnnexure?: (property: Property) => Promise<AnnexureLink>;
}

export const PropertiesPage: React.FC<PropertiesPageProps> = ({
  properties,
  rooms,
  inspections,
  findings,
  selectedPropertyId,
  currentUid,
  showCreateModal,
  onToggleCreateModal,
  onSelectProperty,
  onCreateProperty,
  onAddRoom,
  onInviteTenant,
  onCreateInspection,
  onOpenInspection,
  onQuickWhatsappAnnexure,
}) => {
  // New property form
  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const [unitNumber, setUnitNumber] = useState('');
  const [propertyType, setPropertyType] = useState<PropertyType>('apartment');
  const [country, setCountry] = useState('United States');
  const [timezone, setTimezone] = useState('America/New_York');
  const [defaultCurrency, setDefaultCurrency] = useState<SupportedCurrency>('USD');
  const [tenantEmail, setTenantEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Room form
  const [roomName, setRoomName] = useState('');
  const [roomType, setRoomType] = useState<RoomType>('living_room');
  const [roomDesc, setRoomDesc] = useState('');
  const [fixturesRaw, setFixturesRaw] = useState('');

  // Inspection creation form
  const [inspType, setInspType] = useState<InspectionType>('move_in');
  const [inspTitle, setInspTitle] = useState('');
  const [baselineId, setBaselineId] = useState('');

  // Tenant invite, quick WhatsApp annexure & portfolio search
  const [inviteEmail, setInviteEmail] = useState('');
  const [propertySearch, setPropertySearch] = useState('');
  const [sharingWhatsapp, setSharingWhatsapp] = useState(false);
  const [whatsappLink, setWhatsappLink] = useState<AnnexureLink | null>(null);
  const [whatsappFeedback, setWhatsappFeedback] = useState<string | null>(null);

  const selectedProperty = properties.find((p) => p.id === selectedPropertyId) || null;

  const handlePropertySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await onCreateProperty({
        name,
        address,
        unitNumber,
        propertyType,
        country,
        timezone,
        defaultCurrency,
        tenantEmail,
      });
      setName('');
      setAddress('');
      setUnitNumber('');
      setTenantEmail('');
      onToggleCreateModal(false);
    } finally {
      setSubmitting(false);
    }
  };

  if (selectedProperty) {
    const propRooms = rooms.filter((r) => r.propertyId === selectedProperty.id);
    const propInspections = inspections.filter((i) => i.propertyId === selectedProperty.id);
    const propFindings = findings.filter((f) => f.propertyId === selectedProperty.id);
    const outstandingFindings = propFindings.filter(
      (f) => f.reviewStatus === 'pending' || f.reviewStatus === 'disputed' || f.classification === 'NEW_DAMAGE',
    );
    const isOwnerOrManager =
      selectedProperty.ownerId === currentUid || selectedProperty.managerIds.includes(currentUid);

    return (
      <div className="space-y-8">
        {/* Header & Back */}
        <div>
          <button
            type="button"
            onClick={() => onSelectProperty(null)}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#526071] hover:text-[#0F1E36] mb-3 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Properties</span>
          </button>

          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <h1 className="text-2xl font-semibold text-[#0F1E36]">{selectedProperty.name}</h1>
              <p className="mt-1 text-sm text-[#526071]">
                {selectedProperty.address}
                {selectedProperty.unitNumber ? ` · ${selectedProperty.unitNumber}` : ''} ·{' '}
                {humanizeLabel(selectedProperty.propertyType)}
                {selectedProperty.country ? ` · ${selectedProperty.country}` : ''}
                {selectedProperty.timezone ? ` (${selectedProperty.timezone})` : ''}
                {selectedProperty.defaultCurrency ? ` · ${selectedProperty.defaultCurrency}` : ''}
                {selectedProperty.isDemo ? ' · Demo Workspace' : ''}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-3 text-xs text-[#526071] font-mono tabular-nums">
                <span>{propRooms.length} rooms</span>
                <span>·</span>
                <span>{propInspections.length} inspections</span>
                <span>·</span>
                <span>{outstandingFindings.length} attention items</span>
              </div>
              {onQuickWhatsappAnnexure && (
                <button
                  type="button"
                  disabled={sharingWhatsapp}
                  onClick={async () => {
                    setSharingWhatsapp(true);
                    setWhatsappFeedback(null);
                    try {
                      const link = await onQuickWhatsappAnnexure(selectedProperty);
                      setWhatsappLink(link);
                      setWhatsappFeedback(
                        'Zero-login WhatsApp Lease Annexure created! Send directly to your tenant or overseas co-signer.',
                      );
                    } finally {
                      setSharingWhatsapp(false);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#157F56] hover:bg-[#0F6B48] disabled:opacity-50 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{sharingWhatsapp ? 'Generating…' : 'Send Lease Annexure on WhatsApp'}</span>
                </button>
              )}
            </div>
          </div>

          {whatsappLink && (
            <div className="mt-4 p-4 rounded-xl bg-[#ECFDF5] border border-[#A7F3D0] text-xs text-[#065F46] flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-0.5 min-w-0">
                <p className="font-semibold">
                  {whatsappFeedback || 'Shareable Lease Annexure Ready (No Login Needed)'}
                </p>
                <p className="font-mono text-[11px] truncate">{whatsappLink.portalPath}</p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    const fullUrl = `${window.location.origin}${whatsappLink.portalPath}`;
                    navigator.clipboard?.writeText(fullUrl).catch(() => {});
                    setWhatsappFeedback('Copied verification link to clipboard.');
                  }}
                  className="px-3 py-1.5 text-xs font-medium bg-white text-[#065F46] border border-[#A7F3D0] rounded-lg hover:bg-[#F0FDF4] cursor-pointer"
                >
                  Copy Link
                </button>
                <a
                  href={
                    whatsappLink.whatsappShareUrl ||
                    `https://wa.me/?text=${encodeURIComponent(
                      `Verify & acknowledge ${selectedProperty.name} on ProofSnap: ${window.location.origin}${whatsappLink.portalPath}`,
                    )}`
                  }
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#157F56] hover:bg-[#0F6B48] rounded-lg"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Open WhatsApp</span>
                </a>
              </div>
            </div>
          )}
        </div>

        <div className="grid lg:grid-cols-12 gap-6 items-start">
          {/* Left 7 cols: Room Inventory + Inspection History */}
          <div className="lg:col-span-7 space-y-6">
            {/* Room Inventory */}
            <section className="bg-white border border-[#E6E3DC] rounded-xl overflow-hidden">
              <div className="px-6 py-4 border-b border-[#E6E3DC] flex items-center justify-between">
                <h2 className="text-base font-semibold text-[#0F1E36]">Room Inventory & Fixtures</h2>
                <span className="text-xs text-[#6B778C] font-mono tabular-nums">
                  {propRooms.length} rooms
                </span>
              </div>

              {propRooms.length === 0 ? (
                <div className="p-6 text-sm text-[#6B778C]">
                  No rooms registered yet. Add rooms below to enable structured inspection checklists.
                </div>
              ) : (
                <div className="divide-y divide-[#EFECE6]">
                  {propRooms.map((room) => (
                    <div key={room.id} className="px-6 py-4">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-sm font-semibold text-[#0F1E36]">{room.name}</p>
                        <span className="text-xs text-[#6B778C]">
                          {humanizeLabel(room.roomType)}
                        </span>
                      </div>
                      {room.description && (
                        <p className="mt-1 text-xs text-[#526071]">{room.description}</p>
                      )}
                      <p className="mt-2 text-xs text-[#6B778C]">
                        <span className="font-medium text-[#0F1E36]">Fixtures:</span>{' '}
                        {room.fixtures.length > 0 ? room.fixtures.join(' · ') : 'None listed'}
                      </p>
                      <p className="mt-1 text-xs text-[#6B778C]">
                        <span className="font-medium text-[#0F1E36]">Checklist:</span>{' '}
                        {room.checklistItems.join(' · ')}
                      </p>
                    </div>
                  ))}
                </div>
              )}

              {isOwnerOrManager && (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (!roomName.trim()) return;
                    setSubmitting(true);
                    try {
                      await onAddRoom({
                        property: selectedProperty,
                        name: roomName,
                        roomType,
                        description: roomDesc,
                        fixtures: fixturesRaw
                          .split(',')
                          .map((s) => s.trim())
                          .filter(Boolean),
                      });
                      setRoomName('');
                      setRoomDesc('');
                      setFixturesRaw('');
                    } finally {
                      setSubmitting(false);
                    }
                  }}
                  className="p-6 bg-[#F8F7F4] border-t border-[#E6E3DC] space-y-3"
                >
                  <p className="text-xs font-semibold text-[#0F1E36]">Add Room to Inventory</p>
                  <div className="grid sm:grid-cols-2 gap-3">
                    <input
                      type="text"
                      required
                      value={roomName}
                      onChange={(e) => setRoomName(e.target.value)}
                      placeholder="Room name (e.g., Living Room)"
                      className="px-3 py-2 text-sm bg-white border border-[#DCD8CE] rounded-lg focus:outline-none focus:border-[#157F56]"
                    />
                    <select
                      value={roomType}
                      onChange={(e) => setRoomType(e.target.value as RoomType)}
                      className="px-3 py-2 text-sm bg-white border border-[#DCD8CE] rounded-lg focus:outline-none focus:border-[#157F56]"
                    >
                      <option value="living_room">Living Room</option>
                      <option value="kitchen">Kitchen</option>
                      <option value="bedroom">Bedroom</option>
                      <option value="bathroom">Bathroom</option>
                      <option value="hallway">Hallway</option>
                      <option value="balcony">Balcony</option>
                      <option value="exterior">Exterior</option>
                      <option value="utility">Utility</option>
                    </select>
                  </div>
                  <input
                    type="text"
                    value={fixturesRaw}
                    onChange={(e) => setFixturesRaw(e.target.value)}
                    placeholder="Fixtures & inventory (comma-separated, e.g., Oak floor, Blinds, Ceiling light)"
                    className="w-full px-3 py-2 text-sm bg-white border border-[#DCD8CE] rounded-lg focus:outline-none focus:border-[#157F56]"
                  />
                  <input
                    type="text"
                    value={roomDesc}
                    onChange={(e) => setRoomDesc(e.target.value)}
                    placeholder="Optional room notes or baseline description"
                    className="w-full px-3 py-2 text-sm bg-white border border-[#DCD8CE] rounded-lg focus:outline-none focus:border-[#157F56]"
                  />
                  <button
                    type="submit"
                    disabled={submitting}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#0F1E36] hover:bg-[#1B2D4B] disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Room</span>
                  </button>
                </form>
              )}
            </section>

            {/* Inspection History */}
            <section className="bg-white border border-[#E6E3DC] rounded-xl overflow-hidden">
              <div className="px-6 py-4 border-b border-[#E6E3DC]">
                <h2 className="text-base font-semibold text-[#0F1E36]">Inspection History</h2>
              </div>
              {propInspections.length === 0 ? (
                <div className="p-6 text-sm text-[#6B778C]">
                  No inspections created for this property yet.
                </div>
              ) : (
                <div className="divide-y divide-[#EFECE6]">
                  {propInspections.map((insp) => (
                    <div
                      key={insp.id}
                      className="px-6 py-4 flex flex-wrap items-center justify-between gap-3"
                    >
                      <div>
                        <p className="text-sm font-medium text-[#0F1E36]">{insp.title}</p>
                        <p className="text-xs text-[#6B778C]">
                          {humanizeLabel(insp.type)} · {humanizeLabel(insp.status)} · v{insp.version}{' '}
                          · {formatTimestamp(insp.createdAt)}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => onOpenInspection(insp.id)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-[#0F1E36] bg-[#F8F7F4] border border-[#DCD8CE] hover:bg-[#EFECE6] rounded-lg transition-colors cursor-pointer"
                      >
                        <span>Open Workspace</span>
                        <ArrowUpRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>

          {/* Right 5 cols: Start Inspection + Outstanding Findings + Tenant Roster */}
          <div className="lg:col-span-5 space-y-6">
            {/* Start New Inspection */}
            <section className="bg-white border border-[#E6E3DC] rounded-xl p-6">
              <h2 className="text-base font-semibold text-[#0F1E36]">Start New Inspection</h2>
              <p className="mt-1 text-xs text-[#526071]">
                Pair periodic or move-out inspections with an earlier baseline to enable automated
                visual comparison.
              </p>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  setSubmitting(true);
                  try {
                    const defaultTitle = `${humanizeLabel(inspType)} Inspection — ${new Date().toLocaleDateString('en-US', { month: 'short', year: 'numeric' })}`;
                    await onCreateInspection({
                      property: selectedProperty,
                      type: inspType,
                      title: inspTitle.trim() || defaultTitle,
                      baselineInspectionId: baselineId || undefined,
                    });
                    setInspTitle('');
                  } finally {
                    setSubmitting(false);
                  }
                }}
                className="mt-4 space-y-3"
              >
                <div>
                  <label className="block text-xs font-medium text-[#526071] mb-1">
                    Inspection Type
                  </label>
                  <select
                    value={inspType}
                    onChange={(e) => setInspType(e.target.value as InspectionType)}
                    className="w-full px-3 py-2 text-sm bg-white border border-[#DCD8CE] rounded-lg focus:outline-none focus:border-[#157F56]"
                  >
                    <option value="move_in">Move-In Baseline</option>
                    <option value="periodic">Periodic Inspection</option>
                    <option value="maintenance">Maintenance Record</option>
                    <option value="move_out">Move-Out Comparison</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#526071] mb-1">Title</label>
                  <input
                    type="text"
                    value={inspTitle}
                    onChange={(e) => setInspTitle(e.target.value)}
                    placeholder="e.g., Fall 2026 Move-Out Inspection"
                    className="w-full px-3 py-2 text-sm bg-white border border-[#DCD8CE] rounded-lg focus:outline-none focus:border-[#157F56]"
                  />
                </div>
                {propInspections.length > 0 && inspType !== 'move_in' && (
                  <div>
                    <label className="block text-xs font-medium text-[#526071] mb-1">
                      Compare Against Baseline
                    </label>
                    <select
                      value={baselineId}
                      onChange={(e) => setBaselineId(e.target.value)}
                      className="w-full px-3 py-2 text-sm bg-white border border-[#DCD8CE] rounded-lg focus:outline-none focus:border-[#157F56]"
                    >
                      <option value="">None (Standalone)</option>
                      {propInspections.map((pi) => (
                        <option key={pi.id} value={pi.id}>
                          {pi.title} ({humanizeLabel(pi.type)})
                        </option>
                      ))}
                    </select>
                  </div>
                )}
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-2.5 px-4 text-xs font-medium text-white bg-[#157F56] hover:bg-[#0F6B48] disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
                >
                  Create Inspection Session
                </button>
              </form>
            </section>

            {/* Outstanding Findings */}
            <section className="bg-white border border-[#E6E3DC] rounded-xl p-6">
              <h2 className="text-base font-semibold text-[#0F1E36]">Outstanding Findings</h2>
              {outstandingFindings.length === 0 ? (
                <p className="mt-2 text-xs text-[#6B778C]">
                  No unresolved or high-attention visual findings on this property.
                </p>
              ) : (
                <div className="mt-3 divide-y divide-[#EFECE6]">
                  {outstandingFindings.slice(0, 5).map((f) => {
                    const meta = CLASSIFICATION_META[f.classification];
                    return (
                      <div key={f.id} className="py-3">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-semibold text-[#0F1E36]">{f.surface}</span>
                          <span
                            className={
                              meta.tone === 'crimson'
                                ? 'text-[#B91C1C] font-medium'
                                : meta.tone === 'amber'
                                  ? 'text-[#B45309] font-medium'
                                  : 'text-[#526071] font-medium'
                            }
                          >
                            {meta.label}
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-[#526071] line-clamp-2">{f.observation}</p>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Tenant Assignment */}
            <section className="bg-white border border-[#E6E3DC] rounded-xl p-6">
              <h2 className="text-base font-semibold text-[#0F1E36]">Assigned Tenants</h2>
              <p className="mt-1 text-xs text-[#526071]">
                Invited tenants receive transparent read, comment, dispute, and acknowledgement
                access strictly for this property.
              </p>
              <div className="mt-3 space-y-1.5 text-xs text-[#0F1E36]">
                {selectedProperty.tenantEmails.length === 0 ? (
                  <p className="text-[#6B778C]">No tenants invited yet.</p>
                ) : (
                  selectedProperty.tenantEmails.map((em) => (
                    <p key={em} className="font-mono">
                      {em}
                    </p>
                  ))
                )}
              </div>
              {isOwnerOrManager && (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (!inviteEmail.trim()) return;
                    await onInviteTenant(selectedProperty, inviteEmail);
                    setInviteEmail('');
                  }}
                  className="mt-4 flex gap-2"
                >
                  <input
                    type="email"
                    required
                    value={inviteEmail}
                    onChange={(e) => setInviteEmail(e.target.value)}
                    placeholder="tenant@email.com"
                    className="flex-1 min-w-0 px-3 py-2 text-xs bg-white border border-[#DCD8CE] rounded-lg focus:outline-none focus:border-[#157F56]"
                  />
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium text-white bg-[#0F1E36] hover:bg-[#1B2D4B] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    <span>Invite</span>
                  </button>
                </form>
              )}
            </section>
          </div>
        </div>
      </div>
    );
  }

  const filteredProperties = propertySearch.trim()
    ? properties.filter((p) => {
        const q = propertySearch.trim().toLowerCase();
        return (
          p.name.toLowerCase().includes(q) ||
          p.address.toLowerCase().includes(q) ||
          (p.tenantName || '').toLowerCase().includes(q)
        );
      })
    : properties;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-editorial text-2xl font-semibold text-[#0F1E36]">Properties</h1>
          <p className="mt-1 text-sm text-[#526071]">
            Register rental properties, manage room fixture inventories, and assign tenant access.
          </p>
        </div>
        {properties.length > 0 && (
          <div className="relative w-full sm:w-72">
            <Search className="w-3.5 h-3.5 text-[#7A869A] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={propertySearch}
              onChange={(e) => setPropertySearch(e.target.value)}
              placeholder="Search property, address, tenant…"
              className="w-full pl-9 pr-3 py-2 text-xs bg-white border border-[#DCD8CE] rounded-lg focus:outline-none focus:border-[#D6B26E]"
            />
          </div>
        )}
      </div>

      {/* Inline Registration Form Drawer */}
      {showCreateModal && (
        <form
          onSubmit={handlePropertySubmit}
          className="bg-white border border-[#E6E3DC] rounded-xl p-6 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-[#0F1E36]">Register New Property</h2>
            <button
              type="button"
              onClick={() => onToggleCreateModal(false)}
              className="text-xs text-[#6B778C] hover:text-[#0F1E36] cursor-pointer"
            >
              Cancel
            </button>
          </div>
          <div className="grid md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#526071] mb-1">Property Name</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g., Maplewood Lofts — Unit 3A"
                className="w-full px-3 py-2 text-sm border border-[#DCD8CE] rounded-lg focus:outline-none focus:border-[#157F56]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#526071] mb-1">Street Address</label>
              <input
                type="text"
                required
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="1204 NW Glisan St, Portland, OR"
                className="w-full px-3 py-2 text-sm border border-[#DCD8CE] rounded-lg focus:outline-none focus:border-[#157F56]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#526071] mb-1">Unit / Suite</label>
              <input
                type="text"
                value={unitNumber}
                onChange={(e) => setUnitNumber(e.target.value)}
                placeholder="Unit 3A"
                className="w-full px-3 py-2 text-sm border border-[#DCD8CE] rounded-lg focus:outline-none focus:border-[#157F56]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#526071] mb-1">Property Type</label>
              <select
                value={propertyType}
                onChange={(e) => setPropertyType(e.target.value as PropertyType)}
                className="w-full px-3 py-2 text-sm border border-[#DCD8CE] rounded-lg focus:outline-none focus:border-[#157F56]"
              >
                <option value="apartment">Apartment</option>
                <option value="house">House</option>
                <option value="condo">Condominium</option>
                <option value="townhouse">Townhouse</option>
                <option value="commercial">Commercial</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#526071] mb-1">Country / Region</label>
              <input
                type="text"
                value={country}
                onChange={(e) => setCountry(e.target.value)}
                placeholder="e.g., United Kingdom, UAE, India, USA"
                className="w-full px-3 py-2 text-sm border border-[#DCD8CE] rounded-lg focus:outline-none focus:border-[#157F56]"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#526071] mb-1">Property Timezone</label>
                <select
                  value={timezone}
                  onChange={(e) => setTimezone(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-[#DCD8CE] rounded-lg focus:outline-none focus:border-[#157F56]"
                >
                  {GLOBAL_TIMEZONES.map((tz) => (
                    <option key={tz.id} value={tz.id}>
                      {tz.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#526071] mb-1">Default Currency</label>
                <select
                  value={defaultCurrency}
                  onChange={(e) => setDefaultCurrency(e.target.value as SupportedCurrency)}
                  className="w-full px-3 py-2 text-sm border border-[#DCD8CE] rounded-lg focus:outline-none focus:border-[#157F56]"
                >
                  {SUPPORTED_CURRENCIES.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.code} ({c.symbol})
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-[#526071] mb-1">
                Optional Tenant Invite Email
              </label>
              <input
                type="email"
                value={tenantEmail}
                onChange={(e) => setTenantEmail(e.target.value)}
                placeholder="tenant@example.com"
                className="w-full px-3 py-2 text-sm border border-[#DCD8CE] rounded-lg focus:outline-none focus:border-[#157F56]"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2.5 text-xs font-medium text-white bg-[#157F56] hover:bg-[#0F6B48] disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
            >
              {submitting ? 'Saving…' : 'Save Property'}
            </button>
          </div>
        </form>
      )}

      {/* Property Grid */}
      {properties.length === 0 ? (
        <div className="bg-white border border-[#E6E3DC] rounded-xl p-10 text-center">
          <Building2 className="w-7 h-7 text-[#7A869A] mx-auto mb-2" />
          <p className="text-sm font-medium text-[#0F1E36]">No properties registered</p>
          <p className="mt-1 text-xs text-[#6B778C]">
            Use the Register Property button in the top right to add your first rental unit.
          </p>
        </div>
      ) : (
        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-5">
          {filteredProperties.map((prop) => {
            const roomCount = rooms.filter((r) => r.propertyId === prop.id).length;
            const inspCount = inspections.filter((i) => i.propertyId === prop.id).length;
            return (
              <button
                key={prop.id}
                type="button"
                onClick={() => onSelectProperty(prop.id)}
                className="group ps-macro-card text-left bg-white border border-[#E6E3DC] hover:border-[#D6B26E]/60 rounded-xl overflow-hidden flex flex-col cursor-pointer"
              >
                <div className="aspect-[16/9] w-full bg-[#EFECE6] overflow-hidden">
                  {prop.coverImageUrl ? (
                    <img
                      src={prop.coverImageUrl}
                      alt={prop.name}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                    />
                  ) : (
                    <div className="w-full h-full flex flex-col items-center justify-center bg-[#F3F1EC] text-[#6B778C]">
                      <Building2 className="w-7 h-7 mb-1.5" />
                      <span className="text-xs font-medium">{humanizeLabel(prop.propertyType)}</span>
                    </div>
                  )}
                </div>
                <div className="p-5 flex-1 flex flex-col justify-between">
                  <div>
                    <p className="text-base font-semibold text-[#0F1E36]">{prop.name}</p>
                    <p className="mt-1 text-xs text-[#526071]">{prop.address}</p>
                    {(prop.country || prop.timezone) && (
                      <p className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-mono text-[#6B778C]">
                        <Globe2 className="w-3 h-3 text-[#D6B26E]" />
                        <span>
                          {[prop.country, prop.timezone, prop.defaultCurrency].filter(Boolean).join(' · ')}
                        </span>
                      </p>
                    )}
                  </div>
                  <div className="mt-4 pt-3 border-t border-[#EFECE6] flex items-center justify-between text-xs text-[#6B778C] font-mono tabular-nums">
                    <span>
                      {roomCount} rooms · {inspCount} inspections
                    </span>
                    <ArrowUpRight className="w-4 h-4 text-[#0F1E36] transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
