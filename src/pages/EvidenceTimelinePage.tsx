import React, { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Download,
  Expand,
  History,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import {
  TRUST_CATEGORY_META,
  type Comment,
  type DiffRegion,
  type Inspection,
  type InspectionImage,
  type Property,
  type Room,
  type VisualFinding,
} from '../types/domain';
import { VisualComparisonViewer } from '../components/VisualComparisonViewer';
import { TrustAssessmentDetails } from '../components/ImageTrustAnalyzerPanel';
import { compareHistoricalPair } from '../services/apiClient';
import { formatTimestamp, humanizeLabel, shortHash, toMillis } from '../utils/format';

interface EvidenceTimelinePageProps {
  properties: Property[];
  rooms: Room[];
  inspections: Inspection[];
  images: InspectionImage[];
  findings: VisualFinding[];
  comments: Comment[];
  onOpenInspection: (id: string) => void;
  onStartFollowupComparison?: (property: Property, baselineInspection: Inspection) => Promise<void>;
}

export const EvidenceTimelinePage: React.FC<EvidenceTimelinePageProps> = ({
  properties,
  rooms,
  inspections,
  images,
  findings,
  comments,
  onOpenInspection,
  onStartFollowupComparison,
}) => {
  const [selectedPropId, setSelectedPropId] = useState<string>(properties[0]?.id || '');
  const activeProp = properties.find((p) => p.id === selectedPropId) || properties[0] || null;

  const propRooms = useMemo(
    () => (activeProp ? rooms.filter((r) => r.propertyId === activeProp.id) : []),
    [activeProp, rooms],
  );
  const [selectedRoomId, setSelectedRoomId] = useState<string>('');
  const activeRoom = propRooms.find((r) => r.id === selectedRoomId) || propRooms[0] || null;

  const inspById = useMemo(() => new Map(inspections.map((i) => [i.id, i])), [inspections]);

  // Chronological photographs for the selected room (earliest Move-In -> Periodic -> Move-Out)
  const roomTimelineImages = useMemo(() => {
    if (!activeRoom) return [];
    return [...images]
      .filter((im) => im.roomId === activeRoom.id)
      .sort((a, b) => toMillis(a.serverUploadedAt) - toMillis(b.serverUploadedAt));
  }, [activeRoom, images]);

  const [compareLeftId, setCompareLeftId] = useState<string>('');
  const [compareRightId, setCompareRightId] = useState<string>('');
  const [comparing, setComparing] = useState(false);
  const [compareError, setCompareError] = useState<string | null>(null);
  const [pairResult, setPairResult] = useState<{
    ssimScore: number;
    alignmentStatus: 'aligned' | 'shifted' | 'unalignable';
    regions: DiffRegion[];
    heatmapUrl: string;
    summaryNote: string;
  } | null>(null);

  const [lightboxImage, setLightboxImage] = useState<InspectionImage | null>(null);
  const [expandedTrustId, setExpandedTrustId] = useState<string | null>(null);

  const leftImg =
    roomTimelineImages.find((im) => im.id === compareLeftId) || roomTimelineImages[0] || null;
  const rightImg =
    roomTimelineImages.find((im) => im.id === compareRightId) ||
    roomTimelineImages[roomTimelineImages.length - 1] ||
    null;

  const handleCompareTwoHistorical = async () => {
    if (!leftImg || !rightImg || leftImg.id === rightImg.id) return;
    setComparing(true);
    setCompareError(null);
    try {
      const res = await compareHistoricalPair({
        baselineStorageKey: leftImg.storageKey,
        currentStorageKey: rightImg.storageKey,
        baselineMimeType: leftImg.mimeType,
        currentMimeType: rightImg.mimeType,
        isDemo: leftImg.isDemo,
      });
      setPairResult({
        ssimScore: res.ssimScore,
        alignmentStatus: res.alignmentStatus,
        regions: res.regions,
        heatmapUrl: res.heatmapUrl,
        summaryNote: res.summaryNote,
      });
    } catch (err) {
      setCompareError(err instanceof Error ? err.message : 'Unable to compare historical pair.');
    } finally {
      setComparing(false);
    }
  };

  const handleDownloadTimelineJson = () => {
    if (!activeProp) return;
    const payload = {
      exportedAt: new Date().toISOString(),
      property: {
        id: activeProp.id,
        name: activeProp.name,
        address: activeProp.address,
        demoLabel: activeProp.demoLabel,
      },
      room: activeRoom ? { id: activeRoom.id, name: activeRoom.name } : null,
      chronologicalEvidence: roomTimelineImages.map((im) => ({
        imageId: im.id,
        inspectionId: im.inspectionId,
        inspectionType: inspById.get(im.inspectionId)?.type,
        version: im.version ?? 1,
        parentImageId: im.parentImageId,
        uploadedBy: im.uploadedByName || im.uploadedBy,
        uploadedByRole: im.uploadedByRole,
        captureMethod: im.captureMethod,
        claimedExifCaptureTime: im.trustAssessment?.timestamps.claimedCaptureTime,
        serverUploadedAt: im.serverUploadedAt,
        sha256: im.sha256,
        trustCategory: im.trustAssessment?.category,
      })),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `proofsnap_timeline_${activeProp.id}_${activeRoom?.id || 'all'}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const propInspections = useMemo(
    () =>
      activeProp
        ? [...inspections]
            .filter((i) => i.propertyId === activeProp.id)
            .sort((a, b) => toMillis(a.verifiedEventAt || a.createdAt) - toMillis(b.verifiedEventAt || b.createdAt))
        : [],
    [activeProp, inspections],
  );

  return (
    <div className="space-y-8">
      {/* Header & Property/Room Selectors */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-[#0F1E36]">Property Evidence Timeline</h1>
          <p className="mt-1 text-sm text-[#526071] max-w-3xl">
            Shared, chronological visual history accessible to both landlord and tenant. Original
            move-in photographs are preserved verbatim and never overwritten.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={activeProp?.id || ''}
            onChange={(e) => {
              setSelectedPropId(e.target.value);
              setSelectedRoomId('');
              setPairResult(null);
            }}
            className="px-3 py-2 text-xs bg-white border border-[#DCD8CE] rounded-lg focus:outline-none focus:border-[#157F56]"
          >
            {properties.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} ({p.id})
              </option>
            ))}
          </select>

          <select
            value={activeRoom?.id || ''}
            onChange={(e) => {
              setSelectedRoomId(e.target.value);
              setCompareLeftId('');
              setCompareRightId('');
              setPairResult(null);
            }}
            className="px-3 py-2 text-xs bg-white border border-[#DCD8CE] rounded-lg focus:outline-none focus:border-[#157F56]"
          >
            {propRooms.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={handleDownloadTimelineJson}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#0F1E36] bg-white border border-[#DCD8CE] hover:bg-[#F3F1EC] rounded-lg cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export Timeline JSON</span>
          </button>
        </div>
      </div>

      {/* Room Chronological Evidence Strip */}
      {!activeProp || !activeRoom ? (
        <div className="bg-white border border-[#E6E3DC] rounded-xl p-10 text-center">
          <History className="w-7 h-7 text-[#7A869A] mx-auto mb-2" />
          <p className="text-sm font-medium text-[#0F1E36]">No property rooms available yet</p>
        </div>
      ) : (
        <section className="space-y-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <h2 className="text-lg font-semibold text-[#0F1E36]">
                {activeProp.name} — {activeRoom.name}
              </h2>
              <p className="text-xs text-[#6B778C] font-mono tabular-nums">
                {activeProp.address} · {roomTimelineImages.length} chronological photograph
                {roomTimelineImages.length === 1 ? '' : 's'}
                {activeProp.isDemo ? ' · DEMO DATA' : ''}
              </p>
            </div>
          </div>

          {roomTimelineImages.length === 0 ? (
            <div className="bg-white border border-[#E6E3DC] rounded-xl p-8 text-center text-xs text-[#6B778C]">
              No photographs have been recorded for {activeRoom.name} yet. Select another room or
              upload photographs in an inspection.
            </div>
          ) : (
            <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-5">
              {roomTimelineImages.map((im, idx) => {
                const insp = inspById.get(im.inspectionId);
                const trustCat = im.trustAssessment?.category ?? 'NO_KNOWN_INDICATORS';
                const trustMeta = TRUST_CATEGORY_META[trustCat];
                const relFindings = findings.filter(
                  (f) => f.currentImageId === im.id || f.baselineImageId === im.id,
                );
                const relComments = comments.filter((c) => c.inspectionId === im.inspectionId);
                const isExpanded = expandedTrustId === im.id;

                return (
                  <article
                    key={im.id}
                    className="bg-white border border-[#E6E3DC] rounded-xl overflow-hidden flex flex-col"
                  >
                    <div className="relative bg-[#F3F1EC]">
                      <img
                        src={im.fileUrl}
                        alt={`${activeRoom.name} — ${im.viewpointLabel}`}
                        referrerPolicy="no-referrer"
                        className="w-full aspect-[4/3] object-cover"
                      />
                      <button
                        type="button"
                        onClick={() => setLightboxImage(im)}
                        className="absolute bottom-2.5 right-2.5 inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-white bg-[#0F1E36]/85 hover:bg-[#0F1E36] rounded-md cursor-pointer"
                      >
                        <Expand className="w-3 h-3" />
                        <span>Full Res</span>
                      </button>
                    </div>

                    <div className="p-4 flex-1 flex flex-col justify-between space-y-3 text-xs">
                      <div className="space-y-1.5">
                        <p className="font-mono text-[11px] text-[#157F56] font-semibold tabular-nums">
                          {String(idx + 1).padStart(2, '0')} ·{' '}
                          {insp ? humanizeLabel(insp.type) : 'Inspection'} · {im.id} (v
                          {im.version ?? 1})
                        </p>
                        <p className="text-sm font-semibold text-[#0F1E36]">{im.viewpointLabel}</p>
                        <p className="text-[#526071] font-mono text-[11px] tabular-nums">
                          Server Upload: {formatTimestamp(im.serverUploadedAt, Boolean(im.isDemo))}
                        </p>
                        <p className="text-[#6B778C]">
                          Uploaded by {im.uploadedByName || im.uploadedBy} (
                          {humanizeLabel(im.uploadedByRole || 'user')}) ·{' '}
                          {im.captureMethod === 'in_app_camera'
                            ? 'In-App Camera'
                            : 'Imported Photo'}
                        </p>
                        <p className="text-[11px] text-[#526071] font-mono tabular-nums">
                          SHA-256: {shortHash(im.sha256)}
                        </p>
                        <p className="text-[11px] text-[#42526E]">
                          Provenance:{' '}
                          <span className="font-semibold text-[#0F1E36]">{trustMeta.label}</span>
                          {im.supersededByImageId
                            ? ` · Superseded by ${im.supersededByImageId} (Original preserved)`
                            : ' · Original upload preserved'}
                        </p>
                        {relFindings.length > 0 && (
                          <p className="text-[11px] text-[#6B778C]">
                            Linked Findings: {relFindings.length} · Comments: {relComments.length}
                          </p>
                        )}
                      </div>

                      {isExpanded && im.trustAssessment && (
                        <div className="pt-3 border-t border-[#EFECE6]">
                          <TrustAssessmentDetails
                            assessment={im.trustAssessment}
                            captureMethod={im.captureMethod}
                            compact
                          />
                        </div>
                      )}

                      <div className="pt-3 border-t border-[#EFECE6] flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setExpandedTrustId(isExpanded ? null : im.id)}
                            className="text-[11px] font-medium text-[#157F56] hover:underline cursor-pointer"
                          >
                            {isExpanded ? 'Hide Trust Details' : 'Trust & Metadata'}
                          </button>
                          <span className="text-[#D0CCC2]">·</span>
                          <a
                            href={`${im.fileUrl}&download=1`}
                            className="text-[11px] font-medium text-[#0F1E36] hover:underline"
                          >
                            Download
                          </a>
                        </div>
                        <button
                          type="button"
                          onClick={() => onOpenInspection(im.inspectionId)}
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-[#0F1E36] hover:text-[#157F56] cursor-pointer"
                        >
                          <span>{im.inspectionId}</span>
                          <ArrowUpRight className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}

          {/* Interactive Compare Any Two Historical Images Tool */}
          {roomTimelineImages.length >= 2 && (
            <div className="bg-white border border-[#E6E3DC] rounded-xl p-6 space-y-5">
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                  <h3 className="text-base font-semibold text-[#0F1E36] inline-flex items-center gap-2">
                    <SlidersHorizontal className="w-4 h-4 text-[#157F56]" />
                    <span>Compare Any Two Historical Photographs</span>
                  </h3>
                  <p className="mt-1 text-xs text-[#526071]">
                    Select any earlier and later record from {activeRoom.name} to run on-demand
                    luminance-normalized SSIM alignment, heatmap generation, and before-and-after
                    slider review.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={leftImg?.id || ''}
                    onChange={(e) => {
                      setCompareLeftId(e.target.value);
                      setPairResult(null);
                    }}
                    className="px-3 py-2 text-xs bg-white border border-[#DCD8CE] rounded-lg"
                  >
                    {roomTimelineImages.map((im) => (
                      <option key={im.id} value={im.id}>
                        Before: {im.id} ({formatTimestamp(im.serverUploadedAt, Boolean(im.isDemo))})
                      </option>
                    ))}
                  </select>
                  <select
                    value={rightImg?.id || ''}
                    onChange={(e) => {
                      setCompareRightId(e.target.value);
                      setPairResult(null);
                    }}
                    className="px-3 py-2 text-xs bg-white border border-[#DCD8CE] rounded-lg"
                  >
                    {roomTimelineImages.map((im) => (
                      <option key={im.id} value={im.id}>
                        After: {im.id} ({formatTimestamp(im.serverUploadedAt, Boolean(im.isDemo))})
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={comparing || !leftImg || !rightImg || leftImg.id === rightImg.id}
                    onClick={handleCompareTwoHistorical}
                    className="px-4 py-2 text-xs font-medium text-white bg-[#157F56] hover:bg-[#0F6B48] disabled:opacity-50 rounded-lg cursor-pointer whitespace-nowrap"
                  >
                    {comparing ? 'Computing SSIM Heatmap…' : 'Compare Historical Pair'}
                  </button>
                </div>
              </div>

              {compareError && (
                <p className="p-3 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#991B1B]">
                  {compareError}
                </p>
              )}

              {leftImg && rightImg && leftImg.id !== rightImg.id && (
                <VisualComparisonViewer
                  baselineUrl={leftImg.fileUrl}
                  baselineLabel={`${leftImg.id} · ${formatTimestamp(leftImg.serverUploadedAt, Boolean(leftImg.isDemo))}`}
                  currentUrl={rightImg.fileUrl}
                  currentLabel={`${rightImg.id} · ${formatTimestamp(rightImg.serverUploadedAt, Boolean(rightImg.isDemo))}`}
                  heatmapUrl={pairResult?.heatmapUrl}
                  regions={pairResult?.regions}
                  ssimScore={pairResult?.ssimScore ?? 0.96}
                  alignmentStatus={pairResult?.alignmentStatus ?? 'aligned'}
                />
              )}

              {pairResult && (
                <p className="text-xs text-[#42526E] bg-[#F8F7F4] border border-[#E6E3DC] rounded-lg px-3.5 py-2.5">
                  {pairResult.summaryNote}
                </p>
              )}
            </div>
          )}
        </section>
      )}

      {/* Chronological Inspection Ledger */}
      <section className="space-y-3">
        <h2 className="text-base font-semibold text-[#0F1E36]">
          Inspection Session History ({propInspections.length})
        </h2>
        <div className="space-y-3">
          {propInspections.map((insp, idx) => {
            const photoCount = images.filter((i) => i.inspectionId === insp.id).length;
            const inspFindings = findings.filter((f) => f.inspectionId === insp.id);
            return (
              <div
                key={insp.id}
                className="bg-white border border-[#E6E3DC] rounded-xl p-5 flex flex-wrap items-start justify-between gap-4"
              >
                <div className="space-y-1 max-w-2xl">
                  <p className="text-xs font-mono text-[#6B778C] tabular-nums">
                    {String(idx + 1).padStart(2, '0')} · {insp.id} · {humanizeLabel(insp.type)} ·{' '}
                    {formatTimestamp(insp.verifiedEventAt || insp.createdAt, Boolean(insp.isDemo))}
                    {insp.isDemo ? ' · DEMO DATA' : ''}
                  </p>
                  <h3 className="text-sm font-semibold text-[#0F1E36]">{insp.title}</h3>
                  <p className="text-xs text-[#526071]">
                    Status: {humanizeLabel(insp.status)} · {photoCount} photo
                    {photoCount === 1 ? '' : 's'} · {inspFindings.length} finding
                    {inspFindings.length === 1 ? '' : 's'}
                    {insp.scenarioLabel ? ` · Scenario: ${insp.scenarioLabel}` : ''}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onOpenInspection(insp.id)}
                    className="inline-flex items-center gap-1 px-3.5 py-2 text-xs font-medium text-white bg-[#0F1E36] hover:bg-[#1B2D4B] rounded-lg cursor-pointer"
                  >
                    <span>Open Record</span>
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </button>
                  {activeProp && onStartFollowupComparison && !activeProp.isDemo && (
                    <button
                      type="button"
                      onClick={() => onStartFollowupComparison(activeProp, insp)}
                      className="px-3.5 py-2 text-xs font-medium text-[#0F1E36] bg-white border border-[#DCD8CE] hover:bg-[#F3F1EC] rounded-lg cursor-pointer"
                    >
                      Compare New Inspection
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Full-Resolution Photo Lightbox Modal */}
      {lightboxImage && (
        <div className="fixed inset-0 z-50 bg-[#0F1E36]/75 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-4xl w-full max-h-[90vh] overflow-y-auto p-5 space-y-4">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 className="text-base font-semibold text-[#0F1E36]">
                  {lightboxImage.id} — {lightboxImage.viewpointLabel}
                </h3>
                <p className="text-xs font-mono text-[#6B778C] tabular-nums">
                  Server Upload: {formatTimestamp(lightboxImage.serverUploadedAt, Boolean(lightboxImage.isDemo))}{' '}
                  · SHA-256: {lightboxImage.sha256}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setLightboxImage(null)}
                className="p-1.5 text-[#526071] hover:text-[#0F1E36] cursor-pointer"
                aria-label="Close full resolution view"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <img
              src={lightboxImage.fileUrl}
              alt={lightboxImage.viewpointLabel}
              referrerPolicy="no-referrer"
              className="w-full rounded-lg border border-[#E6E3DC]"
            />
            {lightboxImage.trustAssessment && (
              <TrustAssessmentDetails
                assessment={lightboxImage.trustAssessment}
                captureMethod={lightboxImage.captureMethod}
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
};
