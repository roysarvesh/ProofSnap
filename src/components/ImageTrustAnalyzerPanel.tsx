import React, { useRef, useState } from 'react';
import { ChevronDown, ChevronUp, ShieldCheck, ShieldAlert, Upload, Info } from 'lucide-react';
import {
  TRUST_CATEGORY_META,
  type CaptureMethod,
  type ImageTrustAssessment,
  type InspectionImage,
} from '../types/domain';
import { analyzeImageTrustStandalone } from '../services/apiClient';
import { formatBytes, formatTimestamp, humanizeLabel, shortHash } from '../utils/format';

export const TrustAssessmentDetails: React.FC<{
  assessment: ImageTrustAssessment;
  captureMethod?: CaptureMethod;
  compact?: boolean;
}> = ({ assessment, captureMethod, compact = false }) => {
  const [showTechnicalProof, setShowTechnicalProof] = useState(!compact);
  const meta = TRUST_CATEGORY_META[assessment.category];
  const toneText =
    meta.tone === 'emerald'
      ? 'text-[#0F6B48]'
      : meta.tone === 'amber'
        ? 'text-[#B45309]'
        : meta.tone === 'crimson'
          ? 'text-[#B91C1C]'
          : 'text-[#42526E]';
  const toneBox =
    meta.tone === 'emerald'
      ? 'bg-[#ECFDF5] border-[#A7F3D0]'
      : meta.tone === 'amber'
        ? 'bg-[#FFFBEB] border-[#FDE68A]'
        : meta.tone === 'crimson'
          ? 'bg-[#FEF2F2] border-[#FECACA]'
          : 'bg-[#F8F7F4] border-[#E6E3DC]';

  const isWarning =
    assessment.category === 'MANUAL_REVIEW_REQUIRED' ||
    assessment.category === 'INDICATORS_DETECTED';

  return (
    <div className="space-y-4 text-xs">
      {/* Plain-English Verdict First */}
      <div className={`rounded-xl border p-4 space-y-2 ${toneBox}`}>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex items-start gap-2.5 min-w-0">
            {isWarning ? (
              <ShieldAlert className={`w-4 h-4 mt-0.5 shrink-0 ${toneText}`} />
            ) : (
              <ShieldCheck className={`w-4 h-4 mt-0.5 shrink-0 ${toneText}`} />
            )}
            <div className="min-w-0">
              <p className={`text-sm font-semibold ${toneText}`}>{meta.plainTitle}</p>
              <p className="mt-1 text-[#2E3A4B] leading-relaxed">{meta.plainSummary}</p>
            </div>
          </div>
          <div className="text-right font-mono text-[11px] text-[#6B778C] tabular-nums shrink-0">
            <p>{captureMethod === 'in_app_camera' ? 'Live Camera' : 'Imported Photo'}</p>
            <p>{formatTimestamp(assessment.analyzedAt)}</p>
          </div>
        </div>

        <div className="pt-2 border-t border-black/10 flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] text-[#526071]">
            Status: <strong className="text-[#0F1E36]">{humanizeLabel(assessment.reviewStatus)}</strong> ·{' '}
            SHA-256 <span className="font-mono">{shortHash(assessment.integrity.sha256)}</span>
          </span>
          <button
            type="button"
            onClick={() => setShowTechnicalProof((v) => !v)}
            className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#0F1E36] hover:underline cursor-pointer"
          >
            <span>
              {showTechnicalProof
                ? 'Hide Technical Proof'
                : 'Inspect Technical Proof (SHA-256 · C2PA · ELA · EXIF)'}
            </span>
            {showTechnicalProof ? (
              <ChevronUp className="w-3.5 h-3.5" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" />
            )}
          </button>
        </div>
      </div>

      {showTechnicalProof && (
        <div className="space-y-4">
          <p className="text-[11px] text-[#526071] leading-relaxed px-1">
            <strong className="text-[#0F1E36]">Forensic Classification ({meta.label}):</strong>{' '}
            {assessment.summary}
          </p>

          {/* Separated Timestamps Table */}
          <div className="grid sm:grid-cols-2 gap-3 bg-[#F8F7F4] border border-[#E6E3DC] rounded-lg p-3.5">
            <div>
              <p className="font-medium text-[#0F1E36]">Timestamp Provenance Separation</p>
              <dl className="mt-2 space-y-1 text-[11px] font-mono tabular-nums">
                <div className="flex justify-between gap-2">
                  <dt className="text-[#6B778C] font-sans">Capture Method</dt>
                  <dd className="text-[#0F1E36]">
                    {captureMethod === 'in_app_camera' ? 'In-App Camera Capture' : 'Imported Photograph'}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-[#6B778C] font-sans">Server Upload Time</dt>
                  <dd className="text-[#0F6B48] font-medium">
                    {formatTimestamp(assessment.timestamps.serverUploadTime)}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-[#6B778C] font-sans">Claimed EXIF Time</dt>
                  <dd className="text-[#42526E]">
                    {assessment.timestamps.claimedCaptureTime
                      ? `${assessment.timestamps.claimedCaptureTime} (Unverified)`
                      : 'Not present'}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-[#6B778C] font-sans">Device-Provided Time</dt>
                  <dd className="text-[#42526E]">
                    {assessment.timestamps.deviceProvidedTime
                      ? formatTimestamp(assessment.timestamps.deviceProvidedTime)
                      : 'Not provided'}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-[#6B778C] font-sans">Verified Provenance Time</dt>
                  <dd className="text-[#0F1E36]">
                    {assessment.timestamps.verifiedProvenanceTime
                      ? formatTimestamp(assessment.timestamps.verifiedProvenanceTime)
                      : 'None validated'}
                  </dd>
                </div>
              </dl>
              {assessment.timestamps.conflictWarning && (
                <p className="mt-2 text-[11px] text-[#991B1B] bg-[#FEF2F2] border border-[#FECACA] rounded-md px-2.5 py-1.5">
                  {assessment.timestamps.conflictWarning}
                </p>
              )}
            </div>

            {/* File Integrity & EXIF Metadata */}
            <div>
              <p className="font-medium text-[#0F1E36]">File Metadata & SHA-256 Integrity</p>
              <dl className="mt-2 space-y-1 text-[11px] font-mono tabular-nums">
                <div className="flex justify-between gap-2">
                  <dt className="text-[#6B778C] font-sans">SHA-256</dt>
                  <dd className="text-[#0F1E36]">{shortHash(assessment.integrity.sha256)}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-[#6B778C] font-sans">Dimensions / Size</dt>
                  <dd className="text-[#42526E]">
                    {assessment.metadata.width}×{assessment.metadata.height} ·{' '}
                    {formatBytes(assessment.integrity.fileSizeBytes)}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-[#6B778C] font-sans">Camera EXIF</dt>
                  <dd className="text-[#42526E] truncate max-w-[190px]">
                    {assessment.metadata.cameraMake || assessment.metadata.cameraModel
                      ? `${assessment.metadata.cameraMake || ''} ${assessment.metadata.cameraModel || ''}`.trim()
                      : 'No EXIF camera tag'}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-[#6B778C] font-sans">Software Tag</dt>
                  <dd className="text-[#42526E] truncate max-w-[190px]">
                    {assessment.metadata.software || 'None recorded'}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-[#6B778C] font-sans">GPS Policy</dt>
                  <dd className="text-[#42526E]">{humanizeLabel(assessment.metadata.gpsStatus)}</dd>
                </div>
              </dl>
            </div>
          </div>

          {/* Indicators Grid */}
          <div className="grid sm:grid-cols-2 gap-4">
            <div className="border border-[#E6E3DC] rounded-lg p-3.5 space-y-1.5">
              <p className="font-semibold text-[#0F1E36]">AI-Generation &amp; Provenance Indicators</p>
              <p className="text-[#526071] font-mono text-[11px]">
                C2PA Credentials:{' '}
                {assessment.aiGenerationIndicators.c2paPresent
                  ? assessment.aiGenerationIndicators.c2paVerified
                    ? 'Present & Structurally Verified'
                    : 'Present (Unverified)'
                  : 'Not detected'}
              </p>
              {assessment.aiGenerationIndicators.c2paClaimGenerator && (
                <p className="text-[#526071] text-[11px]">
                  Claim Generator: {assessment.aiGenerationIndicators.c2paClaimGenerator}
                </p>
              )}
              <p className="text-[#526071] text-[11px]">
                Generator Signatures:{' '}
                {assessment.aiGenerationIndicators.generatorMetadataSignatures.length > 0
                  ? assessment.aiGenerationIndicators.generatorMetadataSignatures.join(', ')
                  : 'None detected'}
              </p>
              {typeof assessment.aiGenerationIndicators.aiSynthesisScore === 'number' && (
                <p className="text-[#526071] font-mono text-[11px] tabular-nums">
                  AI-Synthesis ML Index:{' '}
                  <span
                    className={
                      assessment.aiGenerationIndicators.aiSynthesisScore >= 0.62
                        ? 'text-[#B91C1C] font-semibold'
                        : 'text-[#0F6B48]'
                    }
                  >
                    {assessment.aiGenerationIndicators.aiSynthesisScore.toFixed(2)}
                  </span>
                  {assessment.aiGenerationIndicators.mlFeatureSignals && (
                    <>
                      {' '}· HF/Edge {assessment.aiGenerationIndicators.mlFeatureSignals.highFreqEnergyRatio.toFixed(2)}
                      {' '}· PRNU σ {assessment.aiGenerationIndicators.mlFeatureSignals.flatPatchNoiseFloor.toFixed(2)}
                      {assessment.aiGenerationIndicators.mlFeatureSignals.generativeDimensionPrior
                        ? ' · Gen-Canvas Prior'
                        : ''}
                    </>
                  )}
                </p>
              )}
              {assessment.aiGenerationIndicators.syntheticVisualCues.length > 0 && (
                <ul className="mt-1 space-y-1 text-[11px] text-[#9A3412] list-disc pl-4">
                  {assessment.aiGenerationIndicators.syntheticVisualCues.map((cue, idx) => (
                    <li key={idx}>{cue}</li>
                  ))}
                </ul>
              )}
            </div>

            <div className="border border-[#E6E3DC] rounded-lg p-3.5 space-y-1.5">
              <p className="font-semibold text-[#0F1E36]">Manipulation &amp; Forensic Indicators</p>
              <p className="text-[#526071] font-mono text-[11px] tabular-nums">
                ELA Residual Index: {assessment.manipulationIndicators.elaAnomalyScore.toFixed(2)} ·
                Copy-Move Pairs: {assessment.manipulationIndicators.copyMoveBlocksDetected} · Quadrant
                Noise Ratio: {assessment.manipulationIndicators.noiseInconsistencyRatio}x
              </p>
              <p className="text-[#526071] text-[11px]">
                Editing Software:{' '}
                {assessment.manipulationIndicators.editingSoftwareDetected || 'None detected'} ·
                Metadata Conflict:{' '}
                {assessment.manipulationIndicators.metadataConflictDetected ? 'Detected' : 'None'}
              </p>
            </div>
          </div>

          {/* Supporting Evidence & Explicit Detection Limitations */}
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <p className="font-semibold text-[#0F1E36] mb-1.5">Supporting Evidence</p>
              <ul className="space-y-1 text-[#42526E] list-disc pl-4">
                {assessment.supportingEvidence.map((item, idx) => (
                  <li key={idx} className="leading-relaxed">
                    {item}
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <p className="font-semibold text-[#0F1E36] mb-1.5 inline-flex items-center gap-1">
                <Info className="w-3.5 h-3.5 text-[#6B778C]" />
                <span>Detection Limitations</span>
              </p>
              <ul className="space-y-1 text-[#6B778C] list-disc pl-4">
                {assessment.limitations.map((lim, idx) => (
                  <li key={idx} className="leading-relaxed">
                    {lim}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export const ImageTrustAnalyzerPage: React.FC<{
  images: InspectionImage[];
}> = ({ images }) => {
  const [selectedImageId, setSelectedImageId] = useState<string>(images[0]?.id || '');
  const [standaloneResult, setStandaloneResult] = useState<ImageTrustAssessment | null>(null);
  const [standalonePreview, setStandalonePreview] = useState<string | null>(null);
  const [captureMethod, setCaptureMethod] = useState<CaptureMethod>('imported_photo');
  const [gpsConsent, setGpsConsent] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const selectedImg = images.find((i) => i.id === selectedImageId) || images[0] || null;

  const handleAnalyzeFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setAnalyzing(true);
    try {
      const preview = URL.createObjectURL(file);
      setStandalonePreview(preview);
      const res = await analyzeImageTrustStandalone({
        file,
        captureMethod,
        includeGpsConsent: gpsConsent,
      });
      setStandaloneResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to analyze photograph.');
    } finally {
      setAnalyzing(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-semibold text-[#0F1E36]">ProofSnap Image Trust Analyzer</h1>
        <p className="mt-1 text-sm text-[#526071] max-w-3xl">
          Inspect C2PA Content Credentials, AI-generator metadata signatures, EXIF integrity,
          timestamp separation, and pixel manipulation cues. Assessments are strictly probabilistic
          and never output fabricated authenticity percentages.
        </p>
      </div>

      {/* Standalone Upload Tester */}
      <section className="bg-white border border-[#E6E3DC] rounded-xl p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-[#0F1E36]">Analyze Any Photograph</h2>
            <p className="text-xs text-[#526071] mt-0.5">
              Upload a JPEG or PNG photograph to inspect EXIF metadata, C2PA credentials, ELA
              residuals, copy-move duplication cues, and SHA-256 hash.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex gap-1 p-1 bg-[#F3F1EC] rounded-lg">
              <button
                type="button"
                onClick={() => setCaptureMethod('in_app_camera')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                  captureMethod === 'in_app_camera'
                    ? 'bg-white text-[#0F1E36] shadow-xs'
                    : 'text-[#526071]'
                }`}
              >
                In-App Camera Flow
              </button>
              <button
                type="button"
                onClick={() => setCaptureMethod('imported_photo')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                  captureMethod === 'imported_photo'
                    ? 'bg-white text-[#0F1E36] shadow-xs'
                    : 'text-[#526071]'
                }`}
              >
                Imported Photo
              </button>
            </div>
            <label className="inline-flex items-center gap-1.5 text-xs text-[#526071] cursor-pointer">
              <input
                type="checkbox"
                checked={gpsConsent}
                onChange={(e) => setGpsConsent(e.target.checked)}
              />
              <span>Retain EXIF GPS (with consent)</span>
            </label>
            <input
              ref={fileRef}
              type="file"
              accept="image/jpeg,image/png"
              onChange={handleAnalyzeFile}
              className="hidden"
              id="standalone-trust-upload"
            />
            <label
              htmlFor="standalone-trust-upload"
              className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#0F1E36] hover:bg-[#1B2D4B] rounded-lg cursor-pointer whitespace-nowrap ${
                analyzing ? 'opacity-60 pointer-events-none' : ''
              }`}
            >
              <Upload className="w-3.5 h-3.5" />
              <span>{analyzing ? 'Running Forensics…' : 'Select Image to Analyze'}</span>
            </label>
          </div>
        </div>

        {error && (
          <p className="p-3 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#991B1B]">
            {error}
          </p>
        )}

        {standaloneResult && (
          <div className="pt-4 border-t border-[#EFECE6] grid lg:grid-cols-12 gap-6 items-start">
            {standalonePreview && (
              <div className="lg:col-span-4 border border-[#E6E3DC] rounded-lg overflow-hidden bg-[#F8F7F4]">
                <img
                  src={standalonePreview}
                  alt="Uploaded image under trust analysis"
                  referrerPolicy="no-referrer"
                  className="w-full aspect-[4/3] object-cover"
                />
              </div>
            )}
            <div className={standalonePreview ? 'lg:col-span-8' : 'lg:col-span-12'}>
              <TrustAssessmentDetails assessment={standaloneResult} captureMethod={captureMethod} />
            </div>
          </div>
        )}
      </section>

      {/* Workspace Evidence Trust Register */}
      <section className="grid lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-4 bg-white border border-[#E6E3DC] rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#E6E3DC] flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#0F1E36]">Recorded Evidence Trust Register</h2>
            <span className="text-xs font-mono text-[#6B778C] tabular-nums">{images.length}</span>
          </div>
          {images.length === 0 ? (
            <p className="p-5 text-xs text-[#6B778C]">No inspection photographs recorded yet.</p>
          ) : (
            <div className="divide-y divide-[#EFECE6] max-h-[640px] overflow-y-auto">
              {images.map((im) => {
                const active = selectedImg?.id === im.id;
                const cat = im.trustAssessment?.category ?? 'NO_KNOWN_INDICATORS';
                const catMeta = TRUST_CATEGORY_META[cat];
                return (
                  <button
                    key={im.id}
                    type="button"
                    onClick={() => setSelectedImageId(im.id)}
                    className={`w-full text-left px-5 py-3.5 transition-colors cursor-pointer ${
                      active ? 'bg-[#0F1E36] text-white' : 'hover:bg-[#F8F7F4] text-[#0F1E36]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-mono font-semibold">{im.id}</span>
                      {cat === 'MANUAL_REVIEW_REQUIRED' || cat === 'INDICATORS_DETECTED' ? (
                        <ShieldAlert
                          className={`w-3.5 h-3.5 ${active ? 'text-[#FCD34D]' : 'text-[#B91C1C]'}`}
                        />
                      ) : (
                        <ShieldCheck
                          className={`w-3.5 h-3.5 ${active ? 'text-[#6EE7B7]' : 'text-[#157F56]'}`}
                        />
                      )}
                    </div>
                    <p className={`mt-0.5 text-xs truncate ${active ? 'text-[#E2E8F0]' : 'text-[#42526E]'}`}>
                      {im.viewpointLabel}
                    </p>
                    <p
                      className={`mt-1 text-[11px] font-mono ${
                        active ? 'text-[#6EE7B7]' : 'text-[#6B778C]'
                      }`}
                    >
                      {catMeta.plainTitle} · {im.captureMethod === 'in_app_camera' ? 'Camera' : 'Imported'}
                      {im.isDemo ? ' · DEMO DATA' : ''}
                    </p>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="lg:col-span-8 bg-white border border-[#E6E3DC] rounded-xl p-6 space-y-5">
          {selectedImg ? (
            <>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h3 className="text-base font-semibold text-[#0F1E36]">
                    {selectedImg.id} — {selectedImg.viewpointLabel}
                  </h3>
                  <p className="text-xs text-[#526071] font-mono tabular-nums mt-0.5">
                    Property {selectedImg.propertyId} · Inspection {selectedImg.inspectionId} · v
                    {selectedImg.version ?? 1}
                    {selectedImg.isDemo ? ' · DEMO DATA' : ''}
                  </p>
                </div>
                <a
                  href={`${selectedImg.fileUrl}&download=1`}
                  className="px-3 py-1.5 text-xs font-medium text-[#0F1E36] border border-[#DCD8CE] hover:bg-[#F3F1EC] rounded-lg whitespace-nowrap"
                >
                  Download Original File
                </a>
              </div>

              <img
                src={selectedImg.fileUrl}
                alt={selectedImg.viewpointLabel}
                referrerPolicy="no-referrer"
                className="w-full max-h-72 object-cover rounded-lg border border-[#E6E3DC]"
              />

              {selectedImg.trustAssessment ? (
                <TrustAssessmentDetails
                  assessment={selectedImg.trustAssessment}
                  captureMethod={selectedImg.captureMethod}
                />
              ) : (
                <p className="text-xs text-[#6B778C]">
                  Trust assessment metadata was not stored on this legacy image record. Re-upload or
                  test using the analyzer above.
                </p>
              )}
            </>
          ) : (
            <p className="text-sm text-[#6B778C]">Select an inspection photograph to review its provenance.</p>
          )}
        </div>
      </section>
    </div>
  );
};
