import fs from 'node:fs';
import type {
  InspectionImage,
  InsuranceClaimCase,
  InsuranceClaimStage,
  InsuranceVerificationSignals,
  Property,
} from '../../src/types/domain';
import {
  createSignedFileUrl,
  readStoredFile,
  resolveConfinedPath,
  saveImmutableFile,
  storedFileExists,
} from '../security/evidenceStore';
import { decodeImageBuffer, type RGBAImage } from '../vision/imageCodec';
import { compareRoomPhotographs } from '../vision/comparisonEngine';
import { analyzeImageTrust } from '../trust/imageTrustAnalyzer';

function readImageBuffer(storageKey: string, isDemo: boolean, demoImagesDir: string): Buffer {
  const primaryKind = isDemo ? 'demo_image' : 'evidence';
  if (storedFileExists(primaryKind, storageKey)) {
    return readStoredFile(primaryKind, storageKey);
  }
  const fallbackKind = isDemo ? 'evidence' : 'demo_image';
  if (storedFileExists(fallbackKind, storageKey)) {
    return readStoredFile(fallbackKind, storageKey);
  }
  const directCandidate = resolveConfinedPath(demoImagesDir, storageKey);
  if (fs.existsSync(directCandidate)) {
    return fs.readFileSync(directCandidate);
  }
  throw new Error(`Evidence file "${storageKey}" not found on server.`);
}

export interface ClaimForensicsResult {
  signals: InsuranceVerificationSignals;
  heatmapUrl?: string;
  heatmapStorageKey?: string;
  recommendedPayout: number;
  suggestedStage: InsuranceClaimStage;
}

/**
 * Runs ProofSnap's unified four-pillar forensic verification engine on a
 * Pre-Policy Baseline + FNOL Claim photograph pair:
 *   1. Controlled Capture integrity (in-app camera vs imported external file)
 *   2. C2PA Content Credentials / provenance checks
 *   3. EXIF + Pixel Forensics (ELA anomaly, copy-move block detection, editing software, timestamp conflict)
 *   4. SSIM Structural Alignment & Difference Heatmap against Pre-Policy Baseline
 */
export function evaluateClaimForensics(params: {
  claimId: string;
  claimedAmount: number;
  coverageLimit: number;
  deductibleAmount: number;
  baselineImage?: InspectionImage;
  fnolImage?: InspectionImage;
  fnolBufferOverride?: Buffer;
  demoImagesDir: string;
  writeHeatmapToDemoDir: boolean;
}): ClaimForensicsResult {
  const nowIso = new Date().toISOString();
  const findings: string[] = [];

  if (!params.fnolImage && !params.fnolBufferOverride) {
    const signals: InsuranceVerificationSignals = {
      c2paStatus: params.baselineImage?.trustAssessment?.aiGenerationIndicators.c2paVerified
        ? 'verified'
        : 'absent',
      captureIntegrity:
        params.baselineImage?.captureMethod === 'in_app_camera'
          ? 'controlled_in_app'
          : 'imported_external',
      trustScore: params.baselineImage?.trustAssessment?.aiGenerationIndicators.c2paVerified ? 92 : 76,
      trustCategory: params.baselineImage?.trustAssessment?.category || 'NO_KNOWN_INDICATORS',
      ssimScore: 1,
      alignmentStatus: 'aligned',
      lightingDelta: 0,
      changedRegionCount: 0,
      preExistingDamageDetected: false,
      exifTimestampConflict: false,
      editingSoftwareDetected: null,
      copyMoveSuspected: false,
      triageRecommendation: 'adjuster_review',
      fraudRiskScore: 10,
      fraudPreventedEstimate: 0,
      engineFindings: [
        'Pre-policy baseline photo is sealed with SHA-256 hash; awaiting FNOL damage submission to run before/after SSIM delta.',
      ],
      verifiedAt: nowIso,
    };
    return {
      signals,
      recommendedPayout: 0,
      suggestedStage: 'pre_policy_baseline',
    };
  }

  // Decode FNOL buffer & run fresh Image Trust Analyzer
  let fnolBuffer: Buffer;
  const fnolMime: 'image/jpeg' | 'image/png' | 'image/webp' = params.fnolImage?.mimeType || 'image/jpeg';
  if (params.fnolBufferOverride) {
    fnolBuffer = params.fnolBufferOverride;
  } else if (params.fnolImage) {
    fnolBuffer = readImageBuffer(
      params.fnolImage.storageKey,
      Boolean(params.fnolImage.isDemo),
      params.demoImagesDir,
    );
  } else {
    throw new Error('Missing FNOL evidence photograph.');
  }

  const fnolRgba: RGBAImage = decodeImageBuffer(fnolBuffer, fnolMime);
  const fnolTrust =
    params.fnolImage?.trustAssessment ||
    analyzeImageTrust({
      buffer: fnolBuffer,
      mimeType: fnolMime,
      originalFilename: params.fnolImage?.storageKey || `${params.claimId}_fnol.jpg`,
      storageObjectId: params.fnolImage?.storageKey || `${params.claimId}_fnol.jpg`,
      serverUploadedAt: params.fnolImage?.serverUploadedAt || nowIso,
      captureMethod: params.fnolImage?.captureMethod || 'imported_photo',
      deviceProvidedTime:
        params.fnolImage?.captureMethod === 'in_app_camera'
          ? params.fnolImage.serverUploadedAt
          : undefined,
      rgba: fnolRgba,
    });

  // Decode Baseline buffer & run real SSIM comparison if available
  let ssimScore = 0.85;
  let alignmentStatus: 'aligned' | 'shifted' | 'unalignable' = 'aligned';
  let lightingDelta = 0;
  let changedRegionCount = 0;
  let heatmapUrl: string | undefined;
  let heatmapStorageKey: string | undefined;

  if (params.baselineImage) {
    try {
      const baseBuffer = readImageBuffer(
        params.baselineImage.storageKey,
        Boolean(params.baselineImage.isDemo),
        params.demoImagesDir,
      );
      const baseRgba = decodeImageBuffer(baseBuffer, params.baselineImage.mimeType);
      const cv = compareRoomPhotographs(baseRgba, fnolRgba);
      ssimScore = Number(cv.ssimScore.toFixed(4));
      alignmentStatus = cv.alignmentStatus;
      lightingDelta = Number(cv.lightingDelta.toFixed(1));
      changedRegionCount = cv.regions.length;

      const heatFilename = `heat_claim_${params.claimId.replace(/[^a-zA-Z0-9_-]/g, '')}.png`;
      if (params.writeHeatmapToDemoDir) {
        fs.mkdirSync(params.demoImagesDir, { recursive: true });
        const heatFullPath = resolveConfinedPath(params.demoImagesDir, heatFilename);
        fs.writeFileSync(heatFullPath, cv.heatmapPng);
        heatmapUrl = createSignedFileUrl('demo_image', heatFilename, 3600 * 24 * 30).url;
      } else {
        const uniqueHeatKey = `heat_claim_${params.claimId.replace(/[^a-zA-Z0-9_-]/g, '')}_${Date.now()}.png`;
        saveImmutableFile('heatmap', uniqueHeatKey, cv.heatmapPng);
        heatmapUrl = createSignedFileUrl('heatmap', uniqueHeatKey, 3600 * 24 * 30).url;
      }
      heatmapStorageKey = heatFilename;

      findings.push(
        `SSIM structural comparison vs pre-policy baseline (${params.baselineImage.id}): ${ssimScore.toFixed(3)} (${alignmentStatus}), ${changedRegionCount} localized change region(s), lighting delta ${lightingDelta}.`,
      );
    } catch {
      findings.push(
        'Pre-policy baseline file could not be aligned pixel-for-pixel; forensic assessment evaluated on FNOL photograph alone.',
      );
    }
  } else {
    findings.push(
      'No sealed pre-policy baseline photograph was linked to this policy; unable to rule out pre-existing damage via SSIM comparison.',
    );
  }

  // Evaluate C2PA provenance across FNOL & Baseline
  const aiInd = fnolTrust.aiGenerationIndicators;
  const manip = fnolTrust.manipulationIndicators;
  const hasSyntheticMarker =
    aiInd.generatorMetadataSignatures.length > 0 ||
    aiInd.syntheticVisualCues.length > 0 ||
    Boolean(aiInd.c2paClaimGenerator && /synthetic|photoshop|edit/i.test(aiInd.c2paClaimGenerator));

  let c2paStatus: InsuranceVerificationSignals['c2paStatus'] = 'absent';
  if (hasSyntheticMarker) {
    c2paStatus = 'synthetic_marker';
  } else if (aiInd.c2paVerified) {
    c2paStatus = 'verified';
  } else if (aiInd.c2paPresent && !aiInd.c2paVerified) {
    c2paStatus = 'tampered';
  }

  const baselineC2paVerified = Boolean(
    params.baselineImage?.trustAssessment?.aiGenerationIndicators.c2paVerified,
  );
  if (baselineC2paVerified) {
    findings.push(
      `Pre-policy baseline ${params.baselineImage?.id} carries a verified C2PA Content Credential.`,
    );
  }
  if (c2paStatus === 'verified') {
    findings.push('FNOL capture carries a verified C2PA Content Credential.');
  } else if (c2paStatus === 'synthetic_marker' || c2paStatus === 'tampered') {
    findings.push(
      `FNOL credential anomaly detected (${aiInd.c2paClaimGenerator || 'unverified/synthetic C2PA claim'}).`,
    );
  } else {
    findings.push(
      'No C2PA Content Credential embedded in FNOL upload (common on standard smartphones; evaluated alongside capture channel & pixel forensics).',
    );
  }

  // Deterministic, explainable fraud risk scoring (never black-box)
  let risk = 14;
  const captureIntegrity: InsuranceVerificationSignals['captureIntegrity'] =
    params.fnolImage?.captureMethod === 'in_app_camera' ? 'controlled_in_app' : 'imported_external';

  if (captureIntegrity === 'controlled_in_app') {
    risk -= 8;
    findings.push('Controlled capture verified: FNOL image originated from the in-app camera pipeline.');
  } else {
    risk += 12;
    findings.push('External gallery import: FNOL image was imported rather than captured live in-app.');
  }

  if (baselineC2paVerified) risk -= 6;
  if (c2paStatus === 'verified') risk -= 10;
  if (c2paStatus === 'synthetic_marker' || c2paStatus === 'tampered') risk += 28;

  const editingSoftwareDetected = manip.editingSoftwareDetected || null;
  if (editingSoftwareDetected) {
    risk += 34;
    findings.push(`Editing software signature found in file metadata: "${editingSoftwareDetected}".`);
  }

  const copyMoveSuspected = manip.copyMoveBlocksDetected > 0;
  if (copyMoveSuspected) {
    risk += 34;
    findings.push(
      `Pixel copy-move forensics detected ${manip.copyMoveBlocksDetected} duplicated textured block pair(s) indicating possible cloning or patch tampering.`,
    );
  }

  const exifTimestampConflict = Boolean(
    manip.metadataConflictDetected || fnolTrust.timestamps.conflictWarning,
  );
  if (exifTimestampConflict) {
    risk += 22;
    findings.push(
      fnolTrust.timestamps.conflictWarning ||
        'EXIF capture/modification timestamps conflict with server upload time.',
    );
  }

  if (manip.elaAnomalyScore >= 0.45) {
    risk += 14;
    findings.push(
      `Elevated Error Level Analysis (ELA) compression variance (${manip.elaAnomalyScore.toFixed(2)}) detected across image blocks.`,
    );
  }

  const preExistingDamageDetected = Boolean(
    params.baselineImage && ssimScore >= 0.96 && changedRegionCount === 0,
  );
  if (preExistingDamageDetected) {
    risk += 20;
    findings.push(
      'High structural similarity (SSIM >= 0.96) with zero new diff regions vs pre-policy baseline suggests condition may be pre-existing or unchanged.',
    );
  }

  if (alignmentStatus === 'unalignable') {
    risk += 15;
    findings.push(
      'Camera framing between pre-policy baseline and FNOL photo could not be aligned; field adjuster angle verification recommended.',
    );
  }

  const fraudRiskScore = Math.max(0, Math.min(100, Math.round(risk)));
  const trustScore = Math.max(0, Math.min(100, 100 - fraudRiskScore));

  let triageRecommendation: InsuranceVerificationSignals['triageRecommendation'] = 'adjuster_review';
  if (
    fraudRiskScore >= 55 ||
    fnolTrust.category === 'MANUAL_REVIEW_REQUIRED' ||
    (copyMoveSuspected && Boolean(editingSoftwareDetected))
  ) {
    triageRecommendation = 'siu_fraud_hold';
  } else if (
    fraudRiskScore <= 22 &&
    !preExistingDamageDetected &&
    !exifTimestampConflict &&
    !copyMoveSuspected &&
    !editingSoftwareDetected &&
    Boolean(params.baselineImage) &&
    changedRegionCount >= 1
  ) {
    triageRecommendation = 'fast_track_eligible';
  }

  const coveredGross = Math.min(params.claimedAmount, params.coverageLimit);
  const netEligible = Math.max(0, coveredGross - params.deductibleAmount);
  const recommendedPayout = triageRecommendation === 'siu_fraud_hold' ? 0 : netEligible;
  const fraudPreventedEstimate =
    triageRecommendation === 'siu_fraud_hold' || preExistingDamageDetected
      ? params.claimedAmount
      : 0;

  const suggestedStage: InsuranceClaimStage =
    triageRecommendation === 'siu_fraud_hold'
      ? 'siu_fraud_hold'
      : triageRecommendation === 'fast_track_eligible'
        ? 'forensics_verified'
        : 'adjuster_review';

  const signals: InsuranceVerificationSignals = {
    c2paStatus,
    captureIntegrity,
    trustScore,
    trustCategory: fnolTrust.category,
    ssimScore,
    alignmentStatus,
    lightingDelta,
    changedRegionCount,
    preExistingDamageDetected,
    exifTimestampConflict,
    editingSoftwareDetected,
    copyMoveSuspected,
    triageRecommendation,
    fraudRiskScore,
    fraudPreventedEstimate,
    engineFindings: findings,
    verifiedAt: nowIso,
  };

  return {
    signals,
    heatmapUrl,
    heatmapStorageKey,
    recommendedPayout,
    suggestedStage,
  };
}

/**
 * Seeds four realistic Home Insurance Pre-Policy & FNOL verification cases
 * evaluated live through ProofSnap's real C2PA + pixel forensics + SSIM engine.
 */
export function buildSeededDemoInsuranceClaims(params: {
  properties: Property[];
  images: InspectionImage[];
  demoImagesDir: string;
}): InsuranceClaimCase[] {
  const propById = new Map(params.properties.map((p) => [p.id, p]));
  const imgById = new Map(params.images.map((im) => [im.id, im]));

  const buildCase = (spec: {
    id: string;
    propertyId: string;
    policyNumber: string;
    insurerName: string;
    policyholderName: string;
    perilType: InsuranceClaimCase['perilType'];
    coverageLimit: number;
    deductibleAmount: number;
    claimedAmount: number;
    incidentDate: string;
    reportedAt: string;
    roomId: string;
    roomLabel: string;
    baselineImageId?: string;
    fnolImageId?: string;
    linkedInspectionId?: string;
    notes: string;
  }): InsuranceClaimCase | null => {
    const prop = propById.get(spec.propertyId);
    if (!prop) return null;
    const baseline = spec.baselineImageId ? imgById.get(spec.baselineImageId) : undefined;
    const fnol = spec.fnolImageId ? imgById.get(spec.fnolImageId) : undefined;

    const evaluated = evaluateClaimForensics({
      claimId: spec.id,
      claimedAmount: spec.claimedAmount,
      coverageLimit: spec.coverageLimit,
      deductibleAmount: spec.deductibleAmount,
      baselineImage: baseline,
      fnolImage: fnol,
      demoImagesDir: params.demoImagesDir,
      writeHeatmapToDemoDir: true,
    });

    return {
      id: spec.id,
      propertyId: prop.id,
      ownerId: prop.ownerId,
      participantIds: prop.participantIds,
      policyNumber: spec.policyNumber,
      insurerName: spec.insurerName,
      policyholderName: spec.policyholderName,
      perilType: spec.perilType,
      claimStage: evaluated.suggestedStage,
      currency: 'INR',
      coverageLimit: spec.coverageLimit,
      deductibleAmount: spec.deductibleAmount,
      claimedAmount: spec.claimedAmount,
      recommendedPayout: evaluated.recommendedPayout,
      incidentDate: spec.incidentDate,
      reportedAt: spec.reportedAt,
      roomId: spec.roomId,
      roomLabel: spec.roomLabel,
      prePolicyBaselineImageId: baseline?.id,
      prePolicyBaselineUrl: baseline?.fileUrl,
      prePolicyVerifiedAt: baseline?.serverUploadedAt,
      fnolImageId: fnol?.id,
      fnolImageUrl: fnol?.fileUrl,
      fnolSubmittedAt: fnol?.serverUploadedAt,
      heatmapUrl: evaluated.heatmapUrl,
      linkedInspectionId: spec.linkedInspectionId,
      verificationSignals: evaluated.signals,
      notes: spec.notes,
      isDemo: true,
      demoLabel: 'DEMO DATA',
      createdAt: spec.reportedAt,
      updatedAt: spec.reportedAt,
    };
  };

  const cases = [
    buildCase({
      id: 'CLM-INS-001',
      propertyId: 'PROP-002',
      policyNumber: 'HDFC-HOME-2026-88412',
      insurerName: 'HDFC ERGO Home Shield (Demo Carrier)',
      policyholderName: 'Ananya Mehta / Priya Kapoor',
      perilType: 'water_damage',
      coverageLimit: 1500000,
      deductibleAmount: 10000,
      claimedAmount: 185000,
      incidentDate: '2026-11-09T21:00:00+05:30',
      reportedAt: '2026-11-10T10:50:00+05:30',
      roomId: 'ROOM-P2-LIV',
      roomLabel: 'Living Room Ceiling & Upper Wall',
      baselineImageId: 'IMG-006',
      fnolImageId: 'IMG-007',
      linkedInspectionId: 'INSP-005',
      notes:
        'DEMO DATA: Overhead riser pipe seepage reported in Skyline Heights. Pre-policy C2PA-verified baseline compared against live in-app FNOL photo.',
    }),
    buildCase({
      id: 'CLM-INS-002',
      propertyId: 'PROP-005',
      policyNumber: 'ICICI-LOMB-2026-55910',
      insurerName: 'ICICI Lombard Bharat Griha (Demo Carrier)',
      policyholderName: 'Ananya Mehta',
      perilType: 'structural_crack',
      coverageLimit: 2500000,
      deductibleAmount: 15000,
      claimedAmount: 420000,
      incidentDate: '2026-11-23T14:00:00+05:30',
      reportedAt: '2026-11-25T10:35:00+05:30',
      roomId: 'ROOM-P5-LIV',
      roomLabel: 'Living Room North Wall',
      baselineImageId: 'IMG-001',
      fnolImageId: 'IMG-015',
      linkedInspectionId: 'INSP-010',
      notes:
        'DEMO DATA: High-value structural claim submitted with an external gallery upload. Engine checks Photoshop metadata, future-dated EXIF, synthetic C2PA marker, and copy-move block clones.',
    }),
    buildCase({
      id: 'CLM-INS-003',
      propertyId: 'PROP-001',
      policyNumber: 'BAJAJ-ALLZ-2026-30194',
      insurerName: 'Bajaj Allianz Home Care (Demo Carrier)',
      policyholderName: 'Ananya Mehta / Arjun Verma',
      perilType: 'structural_crack',
      coverageLimit: 1800000,
      deductibleAmount: 10000,
      claimedAmount: 240000,
      incidentDate: '2026-11-29T18:00:00+05:30',
      reportedAt: '2026-12-01T15:30:00+05:30',
      roomId: 'ROOM-P1-LIV',
      roomLabel: 'Living Room Window Wall',
      baselineImageId: 'IMG-001',
      fnolImageId: 'IMG-003',
      linkedInspectionId: 'INSP-003',
      notes:
        'DEMO DATA: Move-out damage claim paired with move-in C2PA baseline. SSIM heatmap localizes the vertical plaster crack near the north window for adjuster review.',
    }),
    buildCase({
      id: 'CLM-INS-004',
      propertyId: 'PROP-004',
      policyNumber: 'TATA-AIG-2026-71208',
      insurerName: 'Tata AIG Home Secure (Demo Carrier)',
      policyholderName: 'Ananya Mehta',
      perilType: 'flooring_damage',
      coverageLimit: 1200000,
      deductibleAmount: 7500,
      claimedAmount: 310000,
      incidentDate: '2026-11-14T09:00:00+05:30',
      reportedAt: '2026-11-15T12:30:00+05:30',
      roomId: 'ROOM-P4-BED1',
      roomLabel: 'Master Bedroom Laminate Floor',
      baselineImageId: 'IMG-011',
      fnolImageId: 'IMG-012',
      linkedInspectionId: 'INSP-008',
      notes:
        'DEMO DATA: AC drain overflow caused swollen laminate planks in Master Bedroom. Verified against pre-policy baseline with SSIM structural diff.',
    }),
  ];

  return cases.filter((c): c is InsuranceClaimCase => Boolean(c));
}
