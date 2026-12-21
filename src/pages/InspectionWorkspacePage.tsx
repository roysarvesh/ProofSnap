import React, { useRef, useState } from 'react';
import {
  ArrowLeft,
  Camera,
  Check,
  CheckCircle2,
  Cpu,
  Download,
  FileText,
  Lock,
  MessageSquare,
  ShieldAlert,
  Upload,
} from 'lucide-react';
import type {
  AgentEvent,
  AgentRun,
  Comment,
  Dispute,
  EvidenceRecord,
  Inspection,
  InspectionImage,
  Property,
  Room,
  UserProfile,
  VisualFinding,
} from '../types/domain';
import { CLASSIFICATION_META } from '../types/domain';
import { VisualComparisonViewer } from '../components/VisualComparisonViewer';
import { AgentActivityPanel } from '../components/AgentActivityPanel';
import { formatBytes, formatTimestamp, humanizeLabel, shortHash, toMillis } from '../utils/format';

interface InspectionWorkspacePageProps {
  profile: UserProfile;
  properties: Property[];
  rooms: Room[];
  inspections: Inspection[];
  images: InspectionImage[];
  findings: VisualFinding[];
  evidenceRecords: EvidenceRecord[];
  agentRuns: AgentRun[];
  agentEvents: AgentEvent[];
  comments: Comment[];
  disputes: Dispute[];
  selectedInspectionId: string | null;
  onSelectInspection: (id: string | null) => void;
  onUploadPhoto: (params: {
    file: File;
    property: Property;
    inspection: Inspection;
    roomId: string;
    surfaceTag: string;
    viewpointLabel: string;
    existingHashes: string[];
  }) => Promise<void>;
  onRunAnalysis: (params: {
    property: Property;
    inspection: Inspection;
    rooms: Room[];
    baselineImages: InspectionImage[];
    currentImages: InspectionImage[];
  }) => Promise<void>;
  onReviewFinding: (
    property: Property,
    finding: VisualFinding,
    status: 'accepted' | 'disputed' | 'resolved',
  ) => Promise<void>;
  onRaiseDispute: (property: Property, finding: VisualFinding, reason: string) => Promise<void>;
  onResolveDispute: (property: Property, dispute: Dispute, note: string) => Promise<void>;
  onPostComment: (property: Property, inspectionId: string, body: string, findingId?: string) => Promise<void>;
  onSignInspection: (property: Property, inspection: Inspection, side: 'landlord' | 'tenant') => Promise<void>;
  onFinalizeInspection: (
    property: Property,
    inspection: Inspection,
    images: InspectionImage[],
    findings: VisualFinding[],
  ) => Promise<void>;
  onGeneratePdf: (
    property: Property,
    inspection: Inspection,
    rooms: Room[],
    images: InspectionImage[],
    findings: VisualFinding[],
    comments: Comment[],
    disputes: Dispute[],
    manifestSha256?: string,
  ) => Promise<string>;
}

export const InspectionWorkspacePage: React.FC<InspectionWorkspacePageProps> = ({
  profile,
  properties,
  rooms,
  inspections,
  images,
  findings,
  evidenceRecords,
  agentRuns,
  agentEvents,
  comments,
  disputes,
  selectedInspectionId,
  onSelectInspection,
  onUploadPhoto,
  onRunAnalysis,
  onReviewFinding,
  onRaiseDispute,
  onResolveDispute,
  onPostComment,
  onSignInspection,
  onFinalizeInspection,
  onGeneratePdf,
}) => {
  const [activeRoomId, setActiveRoomId] = useState<string>('');
  const [surfaceTag, setSurfaceTag] = useState('Walls');
  const [viewpointLabel, setViewpointLabel] = useState('Wide Eye-Level View');
  const [uploading, setUploading] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [generatingPdf, setGeneratingPdf] = useState(false);
  const [sealing, setSealing] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [latestPdfUrl, setLatestPdfUrl] = useState<string | null>(null);

  const [commentBody, setCommentBody] = useState('');
  const [disputeFindingId, setDisputeFindingId] = useState<string | null>(null);
  const [disputeReason, setDisputeReason] = useState('');
  const [resolutionNotes, setResolutionNotes] = useState<Record<string, string>>({});

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const inspection = inspections.find((i) => i.id === selectedInspectionId) || null;
  const propById = new Map(properties.map((p) => [p.id, p]));

  if (!inspection) {
    const sorted = [...inspections].sort((a, b) => toMillis(b.updatedAt) - toMillis(a.updatedAt));
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-semibold text-[#0F1E36]">Inspections</h1>
          <p className="mt-1 text-sm text-[#526071]">
            Open an inspection session to capture room evidence, run Six-Seat AI visual analysis,
            review findings, and export PDF reports.
          </p>
        </div>

        {sorted.length === 0 ? (
          <div className="bg-white border border-[#E6E3DC] rounded-xl p-10 text-center">
            <p className="text-sm font-medium text-[#0F1E36]">No inspections created yet</p>
            <p className="mt-1 text-xs text-[#6B778C]">
              Open any property to launch a Move-In, Periodic, or Move-Out inspection session.
            </p>
          </div>
        ) : (
          <div className="bg-white border border-[#E6E3DC] rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#EFECE6] text-xs text-[#6B778C]">
                    <th className="py-3 px-6 font-medium">Inspection Title</th>
                    <th className="py-3 px-4 font-medium">Property</th>
                    <th className="py-3 px-4 font-medium">Type</th>
                    <th className="py-3 px-4 font-medium">Status</th>
                    <th className="py-3 px-4 font-medium text-right">Photos</th>
                    <th className="py-3 px-4 font-medium text-right">Findings</th>
                    <th className="py-3 px-6 font-medium text-right">Workspace</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFECE6] text-sm">
                  {sorted.map((insp) => {
                    const prop = propById.get(insp.propertyId);
                    const photoCount = images.filter((im) => im.inspectionId === insp.id).length;
                    const findCount = findings.filter((f) => f.inspectionId === insp.id).length;
                    return (
                      <tr key={insp.id} className="hover:bg-[#F8F7F4]">
                        <td className="py-3.5 px-6 font-medium text-[#0F1E36]">{insp.title}</td>
                        <td className="py-3.5 px-4 text-xs text-[#526071]">
                          {prop?.name || insp.propertyId}
                        </td>
                        <td className="py-3.5 px-4 text-xs text-[#526071]">
                          {humanizeLabel(insp.type)}
                        </td>
                        <td className="py-3.5 px-4 text-xs font-medium text-[#0F1E36]">
                          {humanizeLabel(insp.status)}
                        </td>
                        <td className="py-3.5 px-4 text-xs font-mono tabular-nums text-right">
                          {photoCount}
                        </td>
                        <td className="py-3.5 px-4 text-xs font-mono tabular-nums text-right">
                          {findCount}
                        </td>
                        <td className="py-3.5 px-6 text-right">
                          <button
                            type="button"
                            onClick={() => onSelectInspection(insp.id)}
                            className="px-3 py-1.5 text-xs font-medium text-white bg-[#0F1E36] hover:bg-[#1B2D4B] rounded-lg transition-colors cursor-pointer"
                          >
                            Open
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    );
  }

  const property = propById.get(inspection.propertyId);
  if (!property) {
    return <p className="text-sm text-[#B91C1C]">Property record not found for this inspection.</p>;
  }

  const propRooms = rooms.filter((r) => r.propertyId === property.id);
  const currentRoom = propRooms.find((r) => r.id === activeRoomId) || propRooms[0] || null;
  const inspImages = images.filter((i) => i.inspectionId === inspection.id);
  const baselineImages = inspection.baselineInspectionId
    ? images.filter((i) => i.inspectionId === inspection.baselineInspectionId)
    : [];
  const allRelevantImages = [...baselineImages, ...inspImages];
  const imageById = new Map(allRelevantImages.map((i) => [i.id, i]));

  const roomImages = currentRoom
    ? inspImages.filter((i) => i.roomId === currentRoom.id)
    : inspImages;

  const inspFindings = findings.filter((f) => f.inspectionId === inspection.id);
  const roomFindings = currentRoom
    ? inspFindings.filter((f) => f.roomId === currentRoom.id)
    : inspFindings;

  const inspRuns = [...agentRuns.filter((r) => r.inspectionId === inspection.id)].sort(
    (a, b) => toMillis(b.createdAt) - toMillis(a.createdAt),
  );
  const inspEvents = agentEvents.filter((e) => e.inspectionId === inspection.id);
  const inspComments = [...comments.filter((c) => c.inspectionId === inspection.id)].sort(
    (a, b) => toMillis(a.createdAt) - toMillis(b.createdAt),
  );
  const inspDisputes = disputes.filter((d) => d.inspectionId === inspection.id);
  const sealedRecord = evidenceRecords.find((r) => r.inspectionId === inspection.id);

  const isFinalized = inspection.status === 'finalized';
  const isOwnerOrManager =
    property.ownerId === profile.uid || property.managerIds.includes(profile.uid);
  const isAdmin = profile.role === 'admin' || profile.email === 'sarveshkumarroy007@gmail.com';

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !currentRoom) return;
    setErrorBanner(null);
    setStatusMessage(null);
    setUploading(true);
    try {
      await onUploadPhoto({
        file,
        property,
        inspection,
        roomId: currentRoom.id,
        surfaceTag,
        viewpointLabel,
        existingHashes: inspImages.map((i) => i.sha256),
      });
      setStatusMessage(`Uploaded and hashed photo for ${currentRoom.name} (${surfaceTag}).`);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Photo upload failed.');
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleRunSixSeat = async () => {
    if (inspImages.length === 0) {
      setErrorBanner('Upload at least one room photograph before running Six-Seat Analysis.');
      return;
    }
    setErrorBanner(null);
    setStatusMessage(null);
    setAnalyzing(true);
    try {
      await onRunAnalysis({
        property,
        inspection,
        rooms: propRooms,
        baselineImages,
        currentImages: inspImages,
      });
      setStatusMessage(
        'Six-Seat Analysis completed. Review CV heatmaps, Gemini visual observations, and audit gates below.',
      );
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Six-Seat Analysis failed.');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleGeneratePdf = async () => {
    setErrorBanner(null);
    setStatusMessage(null);
    setGeneratingPdf(true);
    try {
      const url = await onGeneratePdf(
        property,
        inspection,
        propRooms,
        allRelevantImages,
        inspFindings,
        inspComments,
        inspDisputes,
        sealedRecord?.manifestSha256,
      );
      setLatestPdfUrl(url);
      setStatusMessage('Verified multi-page PDF inspection report generated.');
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'PDF report generation failed.');
    } finally {
      setGeneratingPdf(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Workspace Header */}
      <div>
        <button
          type="button"
          onClick={() => onSelectInspection(null)}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[#526071] hover:text-[#0F1E36] mb-3 cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>All Inspections</span>
        </button>

        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold text-[#0F1E36]">{inspection.title}</h1>
            <p className="mt-1 text-sm text-[#526071]">
              {property.name} · {humanizeLabel(inspection.type)} · Status:{' '}
              <span className="font-medium text-[#0F1E36]">{humanizeLabel(inspection.status)}</span>{' '}
              · v{inspection.version}
              {isFinalized ? ' · Immutable Sealed Record' : ''}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!isFinalized && (
              <button
                type="button"
                disabled={analyzing || inspImages.length === 0}
                onClick={handleRunSixSeat}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#157F56] hover:bg-[#0F6B48] disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                <Cpu className="w-3.5 h-3.5" />
                <span>{analyzing ? 'Running Six-Seat Agents…' : 'Run Six-Seat AI Analysis'}</span>
              </button>
            )}
            <button
              type="button"
              disabled={generatingPdf}
              onClick={handleGeneratePdf}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#0F1E36] hover:bg-[#1B2D4B] disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>{generatingPdf ? 'Compiling PDF…' : 'Generate PDF Report'}</span>
            </button>
            {latestPdfUrl && (
              <a
                href={latestPdfUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#0F6B48] bg-[#ECFDF5] border border-[#A7F3D0] rounded-lg hover:bg-[#D1FAE5] whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download PDF</span>
              </a>
            )}
          </div>
        </div>
      </div>

      {statusMessage && (
        <div className="p-3.5 rounded-lg bg-[#ECFDF5] border border-[#A7F3D0] text-xs text-[#065F46]">
          {statusMessage}
        </div>
      )}
      {errorBanner && (
        <div className="p-3.5 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#991B1B]">
          {errorBanner}
        </div>
      )}

      {/* Room Navigation + Capture & Comparison Workspace */}
      <div className="grid lg:grid-cols-12 gap-6 items-start">
        {/* Left Room Navigation & Checklist */}
        <aside className="lg:col-span-3 bg-white border border-[#E6E3DC] rounded-xl overflow-hidden">
          <div className="px-4 py-3.5 border-b border-[#E6E3DC]">
            <h2 className="text-sm font-semibold text-[#0F1E36]">Rooms & Checklists</h2>
          </div>
          {propRooms.length === 0 ? (
            <p className="p-4 text-xs text-[#6B778C]">
              Add rooms on the Property Detail page first.
            </p>
          ) : (
            <div className="divide-y divide-[#EFECE6]">
              {propRooms.map((room) => {
                const active = currentRoom?.id === room.id;
                const count = inspImages.filter((i) => i.roomId === room.id).length;
                const fCount = inspFindings.filter((f) => f.roomId === room.id).length;
                return (
                  <button
                    key={room.id}
                    type="button"
                    onClick={() => {
                      setActiveRoomId(room.id);
                      if (room.checklistItems[0]) setSurfaceTag(room.checklistItems[0]);
                    }}
                    className={`w-full text-left px-4 py-3.5 transition-colors cursor-pointer ${
                      active ? 'bg-[#0F1E36] text-white' : 'hover:bg-[#F8F7F4] text-[#0F1E36]'
                    }`}
                  >
                    <p className="text-sm font-medium">{room.name}</p>
                    <p
                      className={`mt-0.5 text-xs font-mono tabular-nums ${
                        active ? 'text-[#C5D0E0]' : 'text-[#6B778C]'
                      }`}
                    >
                      {count} photo{count === 1 ? '' : 's'} · {fCount} finding{fCount === 1 ? '' : 's'}
                    </p>
                  </button>
                );
              })}
            </div>
          )}

          {/* Active Room Surface Checklist */}
          {currentRoom && (
            <div className="p-4 bg-[#F8F7F4] border-t border-[#E6E3DC]">
              <p className="text-xs font-semibold text-[#0F1E36] mb-2">
                {currentRoom.name} Checklist
              </p>
              <ul className="space-y-1.5">
                {currentRoom.checklistItems.map((item) => {
                  const covered = roomImages.some(
                    (img) =>
                      img.surfaceTag.toLowerCase().includes(item.toLowerCase()) ||
                      item.toLowerCase().includes(img.surfaceTag.toLowerCase()),
                  );
                  return (
                    <li
                      key={item}
                      className="flex items-center justify-between text-xs text-[#42526E]"
                    >
                      <span className="flex items-center gap-2">
                        <span
                          className={`w-4 h-4 rounded-xs border flex items-center justify-center ${
                            covered
                              ? 'bg-[#157F56] border-[#157F56] text-white'
                              : 'bg-white border-[#C9C4B8]'
                          }`}
                        >
                          {covered && <Check className="w-3 h-3" />}
                        </span>
                        <span>{item}</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => setSurfaceTag(item)}
                        className="text-[11px] text-[#157F56] hover:underline cursor-pointer"
                      >
                        Select
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </aside>

        {/* Right Workspace Column */}
        <div className="lg:col-span-9 space-y-6">
          {/* Smart Inspection Capture Card */}
          {currentRoom && !isFinalized && (
            <section className="bg-white border border-[#E6E3DC] rounded-xl p-6">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                <div>
                  <h2 className="text-base font-semibold text-[#0F1E36]">
                    Smart Inspection Capture — {currentRoom.name}
                  </h2>
                  <p className="text-xs text-[#526071]">
                    Stand straight-on at eye level with room lights on. Original files are hashed
                    (SHA-256) and stamped with server upload time immediately upon receipt.
                  </p>
                </div>
              </div>

              <div className="grid sm:grid-cols-3 gap-3 items-end">
                <div>
                  <label className="block text-xs font-medium text-[#526071] mb-1">
                    Surface / Checklist Item
                  </label>
                  <select
                    value={surfaceTag}
                    onChange={(e) => setSurfaceTag(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white border border-[#DCD8CE] rounded-lg focus:outline-none focus:border-[#157F56]"
                  >
                    {currentRoom.checklistItems.map((item) => (
                      <option key={item} value={item}>
                        {item}
                      </option>
                    ))}
                    <option value="Full Room Overview">Full Room Overview</option>
                    <option value="Close-up Detail">Close-up Detail</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#526071] mb-1">
                    Viewpoint Label
                  </label>
                  <input
                    type="text"
                    value={viewpointLabel}
                    onChange={(e) => setViewpointLabel(e.target.value)}
                    placeholder="e.g., North Wall Facing Window"
                    className="w-full px-3 py-2 text-sm bg-white border border-[#DCD8CE] rounded-lg focus:outline-none focus:border-[#157F56]"
                  />
                </div>

                <div>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/jpeg,image/png"
                    onChange={handleFileChange}
                    className="hidden"
                    id="proofsnap-photo-upload"
                  />
                  <label
                    htmlFor="proofsnap-photo-upload"
                    className={`w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium text-white bg-[#0F1E36] hover:bg-[#1B2D4B] rounded-lg transition-colors cursor-pointer ${
                      uploading ? 'opacity-60 pointer-events-none' : ''
                    }`}
                  >
                    {uploading ? <Upload className="w-3.5 h-3.5" /> : <Camera className="w-3.5 h-3.5" />}
                    <span>{uploading ? 'Verifying Quality & Hashing…' : 'Upload / Capture Photo'}</span>
                  </label>
                </div>
              </div>
            </section>
          )}

          {/* Room Evidence Gallery with Quality & Integrity Strip */}
          {currentRoom && (
            <section className="bg-white border border-[#E6E3DC] rounded-xl overflow-hidden">
              <div className="px-6 py-4 border-b border-[#E6E3DC] flex items-center justify-between">
                <h2 className="text-base font-semibold text-[#0F1E36]">
                  Captured Evidence — {currentRoom.name}
                </h2>
                <span className="text-xs text-[#6B778C] font-mono tabular-nums">
                  {roomImages.length} photograph{roomImages.length === 1 ? '' : 's'}
                </span>
              </div>
              {roomImages.length === 0 ? (
                <div className="p-6 text-xs text-[#6B778C]">
                  No photographs uploaded for {currentRoom.name} in this inspection yet.
                </div>
              ) : (
                <div className="p-6 grid md:grid-cols-2 gap-4">
                  {roomImages.map((img) => {
                    const qTone =
                      img.qualityStatus === 'pass'
                        ? 'text-[#0F6B48]'
                        : img.qualityStatus === 'warn'
                          ? 'text-[#B45309]'
                          : 'text-[#B91C1C]';
                    return (
                      <div
                        key={img.id}
                        className="border border-[#E6E3DC] rounded-lg overflow-hidden bg-[#F8F7F4]"
                      >
                        <img
                          src={img.fileUrl}
                          alt={`${currentRoom.name} — ${img.surfaceTag}`}
                          referrerPolicy="no-referrer"
                          className="w-full aspect-[4/3] object-cover"
                        />
                        <div className="p-3.5 bg-white space-y-1.5 text-xs">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-[#0F1E36]">{img.surfaceTag}</span>
                            <span className={`font-medium font-mono tabular-nums ${qTone}`}>
                              Quality {img.qualityScore}/100 ({humanizeLabel(img.qualityStatus)})
                            </span>
                          </div>
                          <p className="text-[#526071]">{img.viewpointLabel}</p>
                          {img.qualityNotes && (
                            <p className="text-[11px] text-[#6B778C]">{img.qualityNotes}</p>
                          )}
                          <div className="pt-2 border-t border-[#EFECE6] font-mono text-[11px] text-[#6B778C] space-y-0.5 tabular-nums">
                            <p>SHA-256: {shortHash(img.sha256)}</p>
                            <p>
                              Server Upload: {formatTimestamp(img.serverUploadedAt)} ·{' '}
                              {img.width}×{img.height} · {formatBytes(img.fileSizeBytes)}
                            </p>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {/* Room Visual Findings & Before-and-After Comparison */}
          <section className="space-y-4">
            <h2 className="text-base font-semibold text-[#0F1E36]">
              Visual Comparison & Findings ({roomFindings.length})
            </h2>

            {roomFindings.length === 0 ? (
              <div className="bg-white border border-[#E6E3DC] rounded-xl p-6 text-xs text-[#6B778C]">
                Run Six-Seat AI Analysis after uploading photos to generate SSIM comparisons,
                heatmaps, neutral visual observations, and audit verifications.
              </div>
            ) : (
              roomFindings.map((finding) => {
                const baseImg = finding.baselineImageId
                  ? imageById.get(finding.baselineImageId)
                  : undefined;
                const currImg = imageById.get(finding.currentImageId);
                const meta = CLASSIFICATION_META[finding.classification];
                const toneClass =
                  meta.tone === 'crimson'
                    ? 'text-[#B91C1C]'
                    : meta.tone === 'amber'
                      ? 'text-[#B45309]'
                      : meta.tone === 'emerald'
                        ? 'text-[#0F6B48]'
                        : 'text-[#526071]';

                return (
                  <div
                    key={finding.id}
                    className="bg-white border border-[#E6E3DC] rounded-xl p-6 space-y-4"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <p className="text-base font-semibold text-[#0F1E36]">{finding.surface}</p>
                        <p className="mt-0.5 text-xs text-[#6B778C] font-mono tabular-nums">
                          <span className={`font-sans font-semibold ${toneClass}`}>
                            {meta.label}
                          </span>{' '}
                          · Confidence {Math.round(finding.confidence * 100)}% · Audit:{' '}
                          {finding.auditStatus.toUpperCase()} · Review:{' '}
                          {finding.reviewStatus.toUpperCase()}
                        </p>
                      </div>

                      {!isFinalized && (
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => onReviewFinding(property, finding, 'accepted')}
                            className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer ${
                              finding.reviewStatus === 'accepted'
                                ? 'bg-[#157F56] border-[#157F56] text-white'
                                : 'bg-white border-[#DCD8CE] text-[#0F1E36] hover:bg-[#F8F7F4]'
                            }`}
                          >
                            Accept Observation
                          </button>
                          <button
                            type="button"
                            onClick={() => setDisputeFindingId(finding.id)}
                            className="px-3 py-1.5 text-xs font-medium rounded-lg border border-[#FECACA] text-[#991B1B] bg-[#FEF2F2] hover:bg-[#FEE2E2] transition-colors cursor-pointer"
                          >
                            Dispute
                          </button>
                        </div>
                      )}
                    </div>

                    {currImg && (
                      <VisualComparisonViewer
                        baselineUrl={baseImg?.fileUrl}
                        baselineLabel={
                          baseImg ? `Baseline (${baseImg.surfaceTag})` : undefined
                        }
                        currentUrl={currImg.fileUrl}
                        currentLabel={`Current (${currImg.surfaceTag})`}
                        heatmapUrl={finding.heatmapUrl}
                        regions={finding.regions}
                        ssimScore={finding.ssimScore}
                        alignmentStatus={finding.alignmentStatus}
                      />
                    )}

                    <div className="space-y-2 text-sm text-[#0F1E36]">
                      <p className="leading-relaxed">{finding.observation}</p>
                      {finding.uncertaintyNote && (
                        <p className="text-xs text-[#92400E] bg-[#FFFBEB] border border-[#FDE68A] rounded-lg px-3 py-2">
                          Uncertainty & Context: {finding.uncertaintyNote}
                        </p>
                      )}
                      {finding.auditNotes && (
                        <p className="text-xs text-[#526071] font-mono">
                          Evidence Auditor: {finding.auditNotes}
                        </p>
                      )}
                    </div>

                    {/* Inline Dispute Form */}
                    {disputeFindingId === finding.id && (
                      <form
                        onSubmit={async (e) => {
                          e.preventDefault();
                          if (disputeReason.trim().length < 5) return;
                          await onRaiseDispute(property, finding, disputeReason);
                          setDisputeReason('');
                          setDisputeFindingId(null);
                        }}
                        className="p-4 bg-[#FEF2F2] border border-[#FECACA] rounded-lg space-y-2.5"
                      >
                        <p className="text-xs font-semibold text-[#991B1B]">
                          Document Dispute on {finding.surface}
                        </p>
                        <textarea
                          required
                          minLength={5}
                          rows={2}
                          value={disputeReason}
                          onChange={(e) => setDisputeReason(e.target.value)}
                          placeholder="State factual context (e.g., pre-existing mark prior to lease start, or overhead leak reported on Oct 12)…"
                          className="w-full px-3 py-2 text-xs bg-white border border-[#FECACA] rounded-lg focus:outline-none"
                        />
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setDisputeFindingId(null)}
                            className="px-3 py-1.5 text-xs text-[#526071] cursor-pointer"
                          >
                            Cancel
                          </button>
                          <button
                            type="submit"
                            className="px-3.5 py-1.5 text-xs font-medium text-white bg-[#B91C1C] hover:bg-[#991B1B] rounded-lg cursor-pointer"
                          >
                            Submit Dispute
                          </button>
                        </div>
                      </form>
                    )}
                  </div>
                );
              })
            )}
          </section>

          {/* Six-Seat Agent Observability Panel */}
          <AgentActivityPanel runs={inspRuns} events={inspEvents} isAdmin={isAdmin} />

          {/* Collaboration, Disputes, Acknowledgements & Immutable Sealing */}
          <div className="grid md:grid-cols-2 gap-6">
            {/* Comments & Disputes */}
            <section className="bg-white border border-[#E6E3DC] rounded-xl p-6 space-y-4">
              <div className="flex items-center gap-2">
                <MessageSquare className="w-4 h-4 text-[#0F1E36]" />
                <h3 className="text-base font-semibold text-[#0F1E36]">
                  Tenant & Landlord Collaboration
                </h3>
              </div>

              {inspDisputes.length > 0 && (
                <div className="space-y-2.5 pb-4 border-b border-[#EFECE6]">
                  <p className="text-xs font-semibold text-[#991B1B] inline-flex items-center gap-1.5">
                    <ShieldAlert className="w-3.5 h-3.5" />
                    <span>Logged Disputes ({inspDisputes.length})</span>
                  </p>
                  {inspDisputes.map((d) => (
                    <div
                      key={d.id}
                      className="p-3 bg-[#F8F7F4] border border-[#E6E3DC] rounded-lg text-xs space-y-2"
                    >
                      <p className="font-medium text-[#0F1E36]">
                        {humanizeLabel(d.raisedByRole)} · Status: {humanizeLabel(d.status)}
                      </p>
                      <p className="text-[#526071]">{d.reason}</p>
                      {d.resolutionNote && (
                        <p className="text-[#0F6B48]">Resolution: {d.resolutionNote}</p>
                      )}
                      {d.status !== 'resolved' && !isFinalized && (
                        <div className="flex gap-2 pt-1">
                          <input
                            type="text"
                            value={resolutionNotes[d.id] || ''}
                            onChange={(e) =>
                              setResolutionNotes((prev) => ({ ...prev, [d.id]: e.target.value }))
                            }
                            placeholder="Resolution note…"
                            className="flex-1 px-2.5 py-1.5 text-xs bg-white border border-[#DCD8CE] rounded-md"
                          />
                          <button
                            type="button"
                            onClick={async () => {
                              const note = resolutionNotes[d.id]?.trim();
                              if (!note) return;
                              await onResolveDispute(property, d, note);
                              setResolutionNotes((prev) => ({ ...prev, [d.id]: '' }));
                            }}
                            className="px-3 py-1.5 text-xs font-medium text-white bg-[#157F56] rounded-md cursor-pointer"
                          >
                            Resolve
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}

              <div className="space-y-3 max-h-56 overflow-y-auto">
                {inspComments.length === 0 ? (
                  <p className="text-xs text-[#6B778C]">No comments posted yet.</p>
                ) : (
                  inspComments.map((c) => (
                    <div key={c.id} className="text-xs border-b border-[#EFECE6] pb-2.5 last:border-0">
                      <p className="font-medium text-[#0F1E36]">
                        {c.authorName} ·{' '}
                        <span className="font-normal text-[#6B778C]">
                          {humanizeLabel(c.authorRole)} · {formatTimestamp(c.createdAt)}
                        </span>
                      </p>
                      <p className="mt-1 text-[#42526E] leading-relaxed">{c.body}</p>
                    </div>
                  ))
                )}
              </div>

              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!commentBody.trim()) return;
                  await onPostComment(property, inspection.id, commentBody);
                  setCommentBody('');
                }}
                className="flex gap-2"
              >
                <input
                  type="text"
                  value={commentBody}
                  onChange={(e) => setCommentBody(e.target.value)}
                  placeholder="Add an observation note or response…"
                  className="flex-1 min-w-0 px-3 py-2 text-xs bg-white border border-[#DCD8CE] rounded-lg focus:outline-none focus:border-[#157F56]"
                />
                <button
                  type="submit"
                  className="px-3.5 py-2 text-xs font-medium text-white bg-[#0F1E36] hover:bg-[#1B2D4B] rounded-lg cursor-pointer"
                >
                  Post
                </button>
              </form>
            </section>

            {/* Signatures & Finalize Seal */}
            <section className="bg-white border border-[#E6E3DC] rounded-xl p-6 space-y-4">
              <div className="flex items-center gap-2">
                <Lock className="w-4 h-4 text-[#0F1E36]" />
                <h3 className="text-base font-semibold text-[#0F1E36]">
                  Acknowledgement & Evidence Sealing
                </h3>
              </div>

              <div className="space-y-3 text-xs">
                <div className="flex items-center justify-between py-2 border-b border-[#EFECE6]">
                  <div>
                    <p className="font-medium text-[#0F1E36]">Landlord / Manager Sign-Off</p>
                    <p className="text-[#6B778C]">
                      {inspection.landlordSignedAt
                        ? `Acknowledged ${formatTimestamp(inspection.landlordSignedAt)}`
                        : 'Pending acknowledgement'}
                    </p>
                  </div>
                  {!inspection.landlordSignedAt && !isFinalized && isOwnerOrManager && (
                    <button
                      type="button"
                      onClick={() => onSignInspection(property, inspection, 'landlord')}
                      className="px-3 py-1.5 text-xs font-medium text-white bg-[#0F1E36] hover:bg-[#1B2D4B] rounded-lg cursor-pointer"
                    >
                      Acknowledge & Sign
                    </button>
                  )}
                </div>

                <div className="flex items-center justify-between py-2 border-b border-[#EFECE6]">
                  <div>
                    <p className="font-medium text-[#0F1E36]">Tenant Sign-Off</p>
                    <p className="text-[#6B778C]">
                      {inspection.tenantSignedAt
                        ? `Acknowledged ${formatTimestamp(inspection.tenantSignedAt)}`
                        : 'Pending tenant acknowledgement'}
                    </p>
                  </div>
                  {!inspection.tenantSignedAt &&
                    !isFinalized &&
                    property.tenantIds.includes(profile.uid) && (
                      <button
                        type="button"
                        onClick={() => onSignInspection(property, inspection, 'tenant')}
                        className="px-3 py-1.5 text-xs font-medium text-white bg-[#157F56] hover:bg-[#0F6B48] rounded-lg cursor-pointer"
                      >
                        Acknowledge & Sign
                      </button>
                    )}
                </div>
              </div>

              {isFinalized ? (
                <div className="p-4 rounded-lg bg-[#ECFDF5] border border-[#A7F3D0] text-xs text-[#065F46] space-y-1">
                  <p className="font-semibold inline-flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Inspection Finalized & Cryptographically Sealed</span>
                  </p>
                  <p>
                    Verified Event Time: {formatTimestamp(inspection.verifiedEventAt)}
                  </p>
                  {sealedRecord && (
                    <p className="font-mono break-all">
                      Manifest SHA-256: {sealedRecord.manifestSha256}
                    </p>
                  )}
                </div>
              ) : (
                isOwnerOrManager && (
                  <div className="pt-2">
                    <p className="text-xs text-[#526071] mb-3">
                      Finalizing seals all photo SHA-256 hashes into an immutable Evidence Record
                      and permanently locks this inspection against edits.
                    </p>
                    <button
                      type="button"
                      disabled={sealing}
                      onClick={async () => {
                        setSealing(true);
                        try {
                          await onFinalizeInspection(
                            property,
                            inspection,
                            inspImages,
                            inspFindings,
                          );
                          setStatusMessage(
                            'Inspection finalized and sealed into an immutable Evidence Record.',
                          );
                        } finally {
                          setSealing(false);
                        }
                      }}
                      className="w-full py-2.5 px-4 text-xs font-medium text-white bg-[#0F1E36] hover:bg-[#1B2D4B] disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
                    >
                      {sealing ? 'Sealing Evidence Manifest…' : 'Finalize & Lock Inspection Record'}
                    </button>
                  </div>
                )
              )}
            </section>
          </div>
        </div>
      </div>
    </div>
  );
};
