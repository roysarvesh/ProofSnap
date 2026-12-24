import React, { useEffect, useRef, useState } from 'react';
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
  RefreshCw,
  Send,
  ShieldAlert,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import type {
  AgentEvent,
  AgentRun,
  AnnexureLink,
  CaptureMethod,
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
import { CLASSIFICATION_META, TRUST_CATEGORY_META } from '../types/domain';
import { VisualComparisonViewer } from '../components/VisualComparisonViewer';
import { AgentActivityPanel } from '../components/AgentActivityPanel';
import { TrustAssessmentDetails } from '../components/ImageTrustAnalyzerPanel';
import { GuidedCaptureModal } from '../components/capture/GuidedCaptureModal';
import {
  formatBytes,
  formatDualTimezoneTimestamp,
  formatTimestamp,
  humanizeLabel,
  shortHash,
  toMillis,
} from '../utils/format';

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
    captureMethod: CaptureMethod;
    includeGpsConsent: boolean;
    existingHashes: string[];
  }) => Promise<void>;
  onReplacePhoto?: (params: {
    originalImage: InspectionImage;
    property: Property;
    inspection: Inspection;
    file: File;
    reason: string;
    captureMethod: CaptureMethod;
  }) => Promise<void>;
  onAttemptDeletePhoto?: (params: {
    image: InspectionImage;
    property: Property;
    inspection: Inspection;
  }) => Promise<{ rejected: boolean; message: string }>;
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
  onRequestManualReview?: (dispute: Dispute) => Promise<void>;
  onGenerateDisputePdf?: (dispute: Dispute) => Promise<string>;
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
  onQuickWhatsappAnnexure?: (property: Property, inspection: Inspection) => Promise<AnnexureLink>;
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
  onReplacePhoto,
  onAttemptDeletePhoto,
  onRunAnalysis,
  onReviewFinding,
  onRaiseDispute,
  onRequestManualReview,
  onGenerateDisputePdf,
  onResolveDispute,
  onPostComment,
  onSignInspection,
  onFinalizeInspection,
  onGeneratePdf,
  onQuickWhatsappAnnexure,
}) => {
  const [activeRoomId, setActiveRoomId] = useState<string>('');
  const [surfaceTag, setSurfaceTag] = useState('Walls');
  const [viewpointLabel, setViewpointLabel] = useState('Wide Eye-Level View');
  const [captureMethod, setCaptureMethod] = useState<CaptureMethod>('imported_photo');
  const [includeGpsConsent, setIncludeGpsConsent] = useState(false);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [guidedCaptureOpen, setGuidedCaptureOpen] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [generatingPdf, setGeneratingPdf] = useState(false);
  const [sealing, setSealing] = useState(false);
  const [sharingWhatsapp, setSharingWhatsapp] = useState(false);
  const [quickAnnexure, setQuickAnnexure] = useState<AnnexureLink | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [latestPdfUrl, setLatestPdfUrl] = useState<string | null>(null);

  const [expandedTrustId, setExpandedTrustId] = useState<string | null>(null);
  const [replacingImageId, setReplacingImageId] = useState<string | null>(null);
  const [replaceReason, setReplaceReason] = useState('');
  const [replaceFile, setReplaceFile] = useState<File | null>(null);
  const [replacingBusy, setReplacingBusy] = useState(false);

  const [commentBody, setCommentBody] = useState('');
  const [disputeFindingId, setDisputeFindingId] = useState<string | null>(null);
  const [disputeReason, setDisputeReason] = useState('');
  const [resolutionNotes, setResolutionNotes] = useState<Record<string, string>>({});
  const [disputePdfUrls, setDisputePdfUrls] = useState<Record<string, string>>({});

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  };

  const startCamera = async () => {
    setCameraError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError('Live browser camera API is unavailable here. Use the camera file picker or Imported Photograph flow.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
        audio: false,
      });
      streamRef.current = stream;
      setCameraActive(true);
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
      }, 60);
    } catch {
      setCameraError('Camera permission was declined or no camera is connected. You can still upload via Imported Photograph.');
    }
  };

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

  const submitCapturedFile = async (file: File, method: CaptureMethod) => {
    if (!currentRoom) return;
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
        captureMethod: method,
        includeGpsConsent,
        existingHashes: inspImages.map((i) => i.sha256),
      });
      setStatusMessage(
        `Uploaded (${method === 'in_app_camera' ? 'In-App Camera' : 'Imported Photo'}), SHA-256 hashed, and Trust Analyzed for ${currentRoom.name}.`,
      );
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Photo upload failed.');
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    await submitCapturedFile(file, captureMethod);
  };

  const handleCameraSnapshot = async () => {
    if (!videoRef.current) return;
    const video = videoRef.current;
    const width = video.videoWidth || 1280;
    const height = video.videoHeight || 720;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, width, height);
    const blob: Blob | null = await new Promise((resolve) =>
      canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.9),
    );
    if (!blob) return;
    const snapshotFile = new File([blob], `camera_${Date.now()}.jpg`, { type: 'image/jpeg' });
    stopCamera();
    await submitCapturedFile(snapshotFile, 'in_app_camera');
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
            {!isFinalized && propRooms.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  stopCamera();
                  setGuidedCaptureOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-[#070709] bg-[#D6B26E] hover:bg-[#E5C585] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Guided Capture (30% Ghost)</span>
              </button>
            )}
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
            {onQuickWhatsappAnnexure && (
              <button
                type="button"
                disabled={sharingWhatsapp}
                onClick={async () => {
                  setSharingWhatsapp(true);
                  setErrorBanner(null);
                  try {
                    const link = await onQuickWhatsappAnnexure(property, inspection);
                    setQuickAnnexure(link);
                    setStatusMessage(
                      'Zero-login WhatsApp Lease Annexure generated. Share directly with tenant, landlord, or broker below.',
                    );
                  } catch (err) {
                    setErrorBanner(
                      err instanceof Error ? err.message : 'Unable to create WhatsApp annexure link.',
                    );
                  } finally {
                    setSharingWhatsapp(false);
                  }
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#065F46] bg-[#ECFDF5] border border-[#A7F3D0] hover:bg-[#D1FAE5] disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{sharingWhatsapp ? 'Generating Link…' : 'Send Annexure on WhatsApp'}</span>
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

      {quickAnnexure && (
        <div className="p-4 rounded-xl bg-[#ECFDF5] border border-[#A7F3D0] text-xs text-[#065F46] flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5 min-w-0">
            <p className="font-semibold">
              WhatsApp Lease Annexure Ready — No Login Required for Recipient
            </p>
            <p className="font-mono text-[11px] truncate">{quickAnnexure.portalPath}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                const fullUrl = `${window.location.origin}${quickAnnexure.portalPath}`;
                navigator.clipboard?.writeText(fullUrl).catch(() => {});
                setStatusMessage('Copied shareable verification annexure link to clipboard.');
              }}
              className="px-3 py-1.5 text-xs font-medium bg-white text-[#065F46] border border-[#A7F3D0] rounded-lg hover:bg-[#F0FDF4] cursor-pointer"
            >
              Copy Link
            </button>
            <a
              href={
                quickAnnexure.whatsappShareUrl ||
                `https://wa.me/?text=${encodeURIComponent(
                  `Review & acknowledge ${inspection.title} on ProofSnap (no login needed): ${window.location.origin}${quickAnnexure.portalPath}`,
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
          {/* Smart Inspection Capture Card (Method A In-App Camera vs Method B Imported Photo) */}
          {currentRoom && !isFinalized && (
            <section className="bg-white border border-[#E6E3DC] rounded-xl p-6 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-base font-semibold text-[#0F1E36]">
                    Smart Inspection Capture — {currentRoom.name}
                  </h2>
                  <p className="text-xs text-[#526071] mt-0.5">
                    Select capture provenance method. Original bytes are hashed (SHA-256), analyzed
                    by the Image Trust Analyzer, and stamped with server upload time immediately.
                  </p>
                </div>
                <div className="flex gap-1 p-1 bg-[#F3F1EC] rounded-lg shrink-0">
                  <button
                    type="button"
                    onClick={() => setCaptureMethod('in_app_camera')}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                      captureMethod === 'in_app_camera'
                        ? 'bg-white text-[#0F1E36] shadow-xs'
                        : 'text-[#526071]'
                    }`}
                  >
                    Method A: In-App Camera
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      stopCamera();
                      setCaptureMethod('imported_photo');
                    }}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                      captureMethod === 'imported_photo'
                        ? 'bg-white text-[#0F1E36] shadow-xs'
                        : 'text-[#526071]'
                    }`}
                  >
                    Method B: Imported Photo
                  </button>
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
                    capture={captureMethod === 'in_app_camera' ? 'environment' : undefined}
                    onChange={handleFileChange}
                    className="hidden"
                    id="proofsnap-photo-upload"
                  />
                  {captureMethod === 'in_app_camera' ? (
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={uploading}
                        onClick={cameraActive ? handleCameraSnapshot : startCamera}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-[#157F56] hover:bg-[#0F6B48] disabled:opacity-60 rounded-lg cursor-pointer whitespace-nowrap"
                      >
                        <Camera className="w-3.5 h-3.5" />
                        <span>{cameraActive ? 'Snap Photo' : 'Open Camera'}</span>
                      </button>
                      <label
                        htmlFor="proofsnap-photo-upload"
                        className="px-3 py-2 text-xs font-medium text-[#0F1E36] bg-white border border-[#DCD8CE] hover:bg-[#F3F1EC] rounded-lg cursor-pointer whitespace-nowrap"
                      >
                        File
                      </label>
                    </div>
                  ) : (
                    <label
                      htmlFor="proofsnap-photo-upload"
                      className={`w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium text-white bg-[#0F1E36] hover:bg-[#1B2D4B] rounded-lg transition-colors cursor-pointer ${
                        uploading ? 'opacity-60 pointer-events-none' : ''
                      }`}
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>{uploading ? 'Analyzing & Hashing…' : 'Upload Imported Photo'}</span>
                    </label>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#6B778C]">
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeGpsConsent}
                    onChange={(e) => setIncludeGpsConsent(e.target.checked)}
                  />
                  <span>Retain EXIF GPS coordinates (opt-in consent; redacted by default)</span>
                </label>
                <span className="font-mono text-[11px]">
                  {captureMethod === 'in_app_camera'
                    ? 'In-App Capture · Stronger provenance than imported files'
                    : 'Imported Photo · Marked Imported · EXIF timestamps unverified'}
                </span>
              </div>

              {cameraError && (
                <p className="text-xs text-[#92400E] bg-[#FFFBEB] border border-[#FDE68A] rounded-lg px-3 py-2">
                  {cameraError}
                </p>
              )}

              {cameraActive && (
                <div className="space-y-2 border border-[#E6E3DC] rounded-lg p-3 bg-[#0F1E36]/5">
                  <video
                    ref={videoRef}
                    autoPlay
                    playsInline
                    muted
                    className="w-full max-h-64 rounded-lg bg-black object-cover"
                  />
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={stopCamera}
                      className="px-3 py-1.5 text-xs text-[#526071] cursor-pointer"
                    >
                      Cancel Camera
                    </button>
                    <button
                      type="button"
                      onClick={handleCameraSnapshot}
                      className="px-3.5 py-1.5 text-xs font-medium text-white bg-[#157F56] rounded-lg cursor-pointer"
                    >
                      Capture & Hash Frame
                    </button>
                  </div>
                </div>
              )}
            </section>
          )}

          {/* Room Evidence Gallery with Quality, Trust Analyzer, Versioned Replacement & Protected Delete */}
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
                    const trustCat = img.trustAssessment?.category;
                    const trustMeta = trustCat ? TRUST_CATEGORY_META[trustCat] : null;
                    const isTrustOpen = expandedTrustId === img.id;
                    const isReplacing = replacingImageId === img.id;

                    return (
                      <div
                        key={img.id}
                        className="border border-[#E6E3DC] rounded-lg overflow-hidden bg-[#F8F7F4] flex flex-col"
                      >
                        <img
                          src={img.fileUrl}
                          alt={`${currentRoom.name} — ${img.surfaceTag}`}
                          referrerPolicy="no-referrer"
                          className="w-full aspect-[4/3] object-cover"
                        />
                        <div className="p-3.5 bg-white space-y-2 text-xs flex-1 flex flex-col justify-between">
                          <div className="space-y-1.5">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-semibold text-[#0F1E36]">
                                {img.surfaceTag} · v{img.version ?? 1}
                              </span>
                              <span className={`font-medium font-mono tabular-nums ${qTone}`}>
                                Quality {img.qualityScore}/100 ({humanizeLabel(img.qualityStatus)})
                              </span>
                            </div>
                            <p className="text-[#526071]">{img.viewpointLabel}</p>
                            {trustMeta && (
                              <div className="p-2.5 rounded-lg bg-[#F8F7F4] border border-[#E6E3DC] space-y-0.5">
                                <p className="text-xs font-semibold text-[#0F1E36]">
                                  {trustMeta.plainTitle}
                                </p>
                                <p className="text-[11px] text-[#526071] leading-snug">
                                  {trustMeta.plainSummary}
                                </p>
                              </div>
                            )}
                            {img.parentImageId && (
                              <p className="text-[11px] text-[#157F56]">
                                Versioned replacement of {img.parentImageId} (Original preserved)
                              </p>
                            )}
                            {img.supersededByImageId && (
                              <p className="text-[11px] text-[#92400E]">
                                Superseded by {img.supersededByImageId} — Original file preserved
                              </p>
                            )}
                            {img.qualityNotes && (
                              <p className="text-[11px] text-[#6B778C]">{img.qualityNotes}</p>
                            )}
                            <div className="pt-2 border-t border-[#EFECE6] font-mono text-[11px] text-[#6B778C] space-y-0.5 tabular-nums">
                              <p>SHA-256: {shortHash(img.sha256)}</p>
                              <p>
                                Captured:{' '}
                                {(() => {
                                  if (!property.timezone) {
                                    return formatTimestamp(img.serverUploadedAt, Boolean(img.isDemo));
                                  }
                                  const dual = formatDualTimezoneTimestamp(
                                    img.serverUploadedAt,
                                    property.timezone,
                                  );
                                  return dual.propertyLocal
                                    ? `${dual.local} (Property: ${dual.propertyLocal})`
                                    : dual.local;
                                })()}{' '}
                                · {img.width}×{img.height} · {formatBytes(img.fileSizeBytes)}
                              </p>
                            </div>
                          </div>

                          {isTrustOpen && img.trustAssessment && (
                            <div className="pt-2 border-t border-[#EFECE6]">
                              <TrustAssessmentDetails
                                assessment={img.trustAssessment}
                                captureMethod={img.captureMethod}
                                compact
                              />
                            </div>
                          )}

                          {/* Inline Versioned Replacement Form (Preserves Original v1) */}
                          {isReplacing && onReplacePhoto && (
                            <form
                              onSubmit={async (e) => {
                                e.preventDefault();
                                if (!replaceFile || replaceReason.trim().length < 5) return;
                                setReplacingBusy(true);
                                setErrorBanner(null);
                                try {
                                  await onReplacePhoto({
                                    originalImage: img,
                                    property,
                                    inspection,
                                    file: replaceFile,
                                    reason: replaceReason.trim(),
                                    captureMethod,
                                  });
                                  setStatusMessage(
                                    `Created version v${(img.version ?? 1) + 1} replacement while preserving original ${img.id}.`,
                                  );
                                  setReplacingImageId(null);
                                  setReplaceReason('');
                                  setReplaceFile(null);
                                } catch (err) {
                                  setErrorBanner(
                                    err instanceof Error ? err.message : 'Replacement failed.',
                                  );
                                } finally {
                                  setReplacingBusy(false);
                                }
                              }}
                              className="p-3 bg-[#F8F7F4] border border-[#E6E3DC] rounded-lg space-y-2"
                            >
                              <p className="font-semibold text-[#0F1E36]">
                                Append Versioned Replacement (Original {img.id} stays preserved)
                              </p>
                              <input
                                type="file"
                                required
                                accept="image/jpeg,image/png"
                                onChange={(e) => setReplaceFile(e.target.files?.[0] || null)}
                                className="w-full text-[11px]"
                              />
                              <input
                                type="text"
                                required
                                minLength={5}
                                value={replaceReason}
                                onChange={(e) => setReplaceReason(e.target.value)}
                                placeholder="Reason for retake (e.g., clearer focus on wall corner)…"
                                className="w-full px-2.5 py-1.5 text-xs bg-white border border-[#DCD8CE] rounded-md"
                              />
                              <div className="flex justify-end gap-2">
                                <button
                                  type="button"
                                  onClick={() => setReplacingImageId(null)}
                                  className="px-2.5 py-1 text-[11px] text-[#526071] cursor-pointer"
                                >
                                  Cancel
                                </button>
                                <button
                                  type="submit"
                                  disabled={replacingBusy}
                                  className="px-3 py-1 text-[11px] font-medium text-white bg-[#0F1E36] rounded-md cursor-pointer"
                                >
                                  {replacingBusy ? 'Saving v2…' : 'Save New Version'}
                                </button>
                              </div>
                            </form>
                          )}

                          <div className="pt-2 border-t border-[#EFECE6] flex flex-wrap items-center justify-between gap-2 text-[11px]">
                            <div className="flex items-center gap-2.5">
                              {img.trustAssessment && (
                                <button
                                  type="button"
                                  onClick={() => setExpandedTrustId(isTrustOpen ? null : img.id)}
                                  className="font-medium text-[#157F56] hover:underline cursor-pointer"
                                >
                                  {isTrustOpen
                                    ? 'Hide Technical Proof'
                                    : 'Inspect Technical Proof (SHA-256 · EXIF)'}
                                </button>
                              )}
                              {!isFinalized && onReplacePhoto && (
                                <button
                                  type="button"
                                  onClick={() => setReplacingImageId(isReplacing ? null : img.id)}
                                  className="inline-flex items-center gap-1 font-medium text-[#0F1E36] hover:underline cursor-pointer"
                                >
                                  <RefreshCw className="w-3 h-3" />
                                  <span>Replace (Versioned)</span>
                                </button>
                              )}
                            </div>
                            {onAttemptDeletePhoto && (
                              <button
                                type="button"
                                onClick={async () => {
                                  setStatusMessage(null);
                                  setErrorBanner(null);
                                  const res = await onAttemptDeletePhoto({
                                    image: img,
                                    property,
                                    inspection,
                                  });
                                  setErrorBanner(
                                    res.rejected
                                      ? `Protected Evidence Guard (403): ${res.message}`
                                      : res.message,
                                  );
                                }}
                                className="inline-flex items-center gap-1 text-[#991B1B] hover:underline cursor-pointer"
                                title="Evidence photographs cannot be deleted; attempts are rejected and audit-logged"
                              >
                                <Trash2 className="w-3 h-3" />
                                <span>Delete</span>
                              </button>
                            )}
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
                        {d.id} · {humanizeLabel(d.raisedByRole)} · Status: {humanizeLabel(d.status)}
                      </p>
                      <p className="text-[#526071]">{d.reason}</p>
                      {d.resolutionNote && (
                        <p className="text-[#0F6B48]">Resolution: {d.resolutionNote}</p>
                      )}
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        {onRequestManualReview && d.status === 'open' && (
                          <button
                            type="button"
                            onClick={async () => {
                              await onRequestManualReview(d);
                              setStatusMessage(
                                `Manual independent review requested for dispute ${d.id}.`,
                              );
                            }}
                            className="px-2.5 py-1.5 text-[11px] font-medium text-[#92400E] bg-[#FFFBEB] border border-[#FDE68A] hover:bg-[#FEF3C7] rounded-md cursor-pointer"
                          >
                            Request Manual Review
                          </button>
                        )}
                        {onGenerateDisputePdf && (
                          <button
                            type="button"
                            onClick={async () => {
                              const url = await onGenerateDisputePdf(d);
                              setDisputePdfUrls((prev) => ({ ...prev, [d.id]: url }));
                              setStatusMessage(`Neutral Dispute PDF generated for ${d.id}.`);
                            }}
                            className="px-2.5 py-1.5 text-[11px] font-medium text-[#0F1E36] bg-white border border-[#DCD8CE] hover:bg-[#F3F1EC] rounded-md cursor-pointer"
                          >
                            Generate Neutral Dispute PDF
                          </button>
                        )}
                        {disputePdfUrls[d.id] && (
                          <a
                            href={disputePdfUrls[d.id]}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="px-2.5 py-1.5 text-[11px] font-medium text-[#0F6B48] bg-[#ECFDF5] border border-[#A7F3D0] rounded-md"
                          >
                            Download Dispute PDF
                          </a>
                        )}
                      </div>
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

      {/* 60-Second Mobile Guided Camera Capture Modal with 30% Ghost-Alignment Overlay */}
      <GuidedCaptureModal
        open={guidedCaptureOpen}
        onClose={() => setGuidedCaptureOpen(false)}
        propertyName={property.name}
        inspectionTitle={inspection.title}
        rooms={propRooms}
        initialRoomId={currentRoom?.id}
        baselineImages={baselineImages}
        existingImages={inspImages}
        onCaptureFile={async ({ file, roomId, surfaceTag: sTag, viewpointLabel: vp, captureMethod: cm }) => {
          await onUploadPhoto({
            file,
            property,
            inspection,
            roomId,
            surfaceTag: sTag,
            viewpointLabel: vp,
            captureMethod: cm,
            includeGpsConsent,
            existingHashes: inspImages.map((i) => i.sha256),
          });
        }}
      />
    </div>
  );
};
