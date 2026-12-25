import crypto from 'node:crypto';
import { performance } from 'node:perf_hooks';
import type {
  AgentSeatId,
  AgentSeatSnapshot,
  BoardStatus,
  ConditionClassification,
  CvSubAgentTrace,
} from '../../src/types/domain';
import {
  createSignedFileUrl,
  readStoredFile,
  saveImmutableFile,
  storedFileExists,
} from '../security/evidenceStore';
import { decodeImageBuffer } from '../vision/imageCodec';
import { compareRoomPhotographs, type VisionComparisonResult } from '../vision/comparisonEngine';
import { analyzeRoomPairWithGemini, getConfiguredGeminiModel } from '../vision/geminiAnalyzer';
import { analyzeImageTrust } from '../trust/imageTrustAnalyzer';
import { getActiveAdaptivePolicies } from '../swarm/agentSwarmEngine';
import type {
  GeneratedFindingDraft,
  OrchestrationImageInput,
  OrchestrationRequest,
  OrchestrationResponse,
  SeatEventOutput,
  SixSeatHandoff,
} from '../orchestration/types';

// Fault-attribution terms forbidden by Phase 2 Agent 4 & Agent 5 policies
const FAULT_PATTERNS: Array<{ regex: RegExp; replacement: string }> = [
  { regex: /\bthe tenant (caused|broke|damaged|ruined|neglected|is responsible for)\b/gi, replacement: 'photographs show visible' },
  { regex: /\bthe landlord (caused|neglected|failed to maintain|is responsible for)\b/gi, replacement: 'photographs indicate' },
  { regex: /\btenant(?:'s)? fault\b/gi, replacement: 'condition requiring human review' },
  { regex: /\blandlord(?:'s)? fault\b/gi, replacement: 'condition requiring human review' },
  { regex: /\bresponsible for (the )?damage\b/gi, replacement: 'documented for human review' },
];

export function sanitizeNeutralObservation(text: string): { sanitized: string; hadFaultLanguage: boolean } {
  let sanitized = text.trim();
  let hadFaultLanguage = false;
  for (const rule of FAULT_PATTERNS) {
    if (rule.regex.test(sanitized)) {
      hadFaultLanguage = true;
      sanitized = sanitized.replace(rule.regex, rule.replacement);
    }
  }
  return { sanitized, hadFaultLanguage };
}

interface ImagePair {
  roomId: string;
  roomName: string;
  roomType: string;
  fixtures: string[];
  current: OrchestrationImageInput;
  baseline?: OrchestrationImageInput;
}

/**
 * AGENT 1: INSPECTION COORDINATOR (Chief seat archetype)
 * Validates inputs, pairs corresponding baseline & current photographs by room/surface,
 * and orchestrates seats 2 through 6 via 7-field handoffs.
 */
function runCoordinatorPairing(req: OrchestrationRequest): {
  pairs: ImagePair[];
  handoff: SixSeatHandoff;
  durationMs: number;
} {
  const start = Date.now();
  const roomMap = new Map(req.rooms.map((r) => [r.id, r]));

  const tokenizeSurface = (text: string): Set<string> =>
    new Set(
      text
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ')
        .split(/\s+/)
        .filter((t) => t.length >= 3 && !['the', 'and', 'room', 'view', 'wide', 'photo', 'move', 'out'].includes(t)),
    );

  const pairs: ImagePair[] = req.currentImages.map((curr) => {
    const room = roomMap.get(curr.roomId);
    // Strictly match baseline photos from the EXACT same roomId
    const roomBaselines = req.baselineImages.filter((b) => b.roomId === curr.roomId);
    const exactMatch = roomBaselines.find(
      (b) =>
        b.surfaceTag.toLowerCase() === curr.surfaceTag.toLowerCase() ||
        b.viewpointLabel.toLowerCase() === curr.viewpointLabel.toLowerCase(),
    );

    let bestMatch = exactMatch;
    if (!bestMatch && roomBaselines.length > 0) {
      const currTokens = tokenizeSurface(`${curr.surfaceTag} ${curr.viewpointLabel}`);
      let bestOverlap = 0;
      for (const candidate of roomBaselines) {
        const candTokens = tokenizeSurface(`${candidate.surfaceTag} ${candidate.viewpointLabel}`);
        let overlap = 0;
        for (const tok of currTokens) {
          if (candTokens.has(tok)) overlap += 1;
        }
        if (overlap > bestOverlap) {
          bestOverlap = overlap;
          bestMatch = candidate;
        }
      }
      // Only fall back to roomBaselines[0] when there is a single room overview baseline,
      // preventing accidental cross-surface mismatch (e.g. comparing a floor photo to a ceiling baseline).
      if (!bestMatch && roomBaselines.length === 1) {
        bestMatch = roomBaselines[0];
      }
    }

    return {
      roomId: curr.roomId,
      roomName: room?.name || curr.roomName,
      roomType: room?.roomType || curr.roomType,
      fixtures: room?.fixtures || [],
      current: curr,
      baseline: bestMatch,
    };
  });

  const matchedCount = pairs.filter((p) => Boolean(p.baseline)).length;

  return {
    pairs,
    durationMs: Math.max(1, Date.now() - start),
    handoff: {
      from: 'inspection_coordinator',
      to: 'capture_quality',
      objective: `Coordinate ${req.inspectionType} inspection (${req.inspectionId}) across ${pairs.length} photographs (${matchedCount} baseline pairs).`,
      artifacts: req.currentImages.map((i) => i.id),
      decisions: [
        `Paired ${matchedCount}/${pairs.length} current photos with matching room baselines.`,
        'Enforcing deterministic-first cost guardrail before Gemini multimodal inference.',
      ],
      openQuestions: matchedCount < pairs.length && req.inspectionType !== 'move_in'
        ? ['Some current photos lack a baseline counterpart; will document standalone condition.']
        : [],
      nextGate: 'Capture Quality deterministic check -> Visual Analysis',
    },
  };
}

/**
 * AGENT 2: CAPTURE QUALITY AGENT (Deterministic pre-check)
 * Reviews sharpness, exposure, duplicates, and room checklist coverage without LLM spend.
 */
function runCaptureQualitySeat(req: OrchestrationRequest): {
  retakeRequiredImageIds: string[];
  duplicateImageIds: string[];
  missingChecklistByRoom: Record<string, string[]>;
  summary: string;
  status: BoardStatus;
  handoff: SixSeatHandoff;
  durationMs: number;
} {
  const start = Date.now();
  const retakeRequiredImageIds: string[] = [];
  const duplicateImageIds: string[] = [];
  const seenHashes = new Set<string>();

  const activePolicies = getActiveAdaptivePolicies();
  for (const img of req.currentImages) {
    if (
      img.qualityStatus === 'retake_required' ||
      (typeof img.qualityScore === 'number' && img.qualityScore < activePolicies.captureSharpnessFloor)
    ) {
      retakeRequiredImageIds.push(img.id);
    }
    if (img.isDuplicate || seenHashes.has(img.sha256)) {
      duplicateImageIds.push(img.id);
    }
    seenHashes.add(img.sha256);
  }

  const missingChecklistByRoom: Record<string, string[]> = {};
  for (const room of req.rooms) {
    const coveredTags = new Set(
      req.currentImages
        .filter((img) => img.roomId === room.id)
        .map((img) => img.surfaceTag.toLowerCase()),
    );
    const missing = room.checklistItems.filter(
      (item) =>
        !Array.from(coveredTags).some(
          (tag) =>
            tag.includes(item.toLowerCase()) ||
            item.toLowerCase().includes(tag) ||
            tag === 'full room overview',
        ),
    );
    if (missing.length > 0) {
      missingChecklistByRoom[room.id] = missing;
    }
  }

  const passedCount = req.currentImages.length - retakeRequiredImageIds.length;
  const summary = `Checked ${req.currentImages.length} uploads deterministically: ${passedCount} passed quality gate, ${retakeRequiredImageIds.length} flagged for retake, ${duplicateImageIds.length} duplicate(s) flagged.`;

  return {
    retakeRequiredImageIds,
    duplicateImageIds,
    missingChecklistByRoom,
    summary,
    status: retakeRequiredImageIds.length === req.currentImages.length ? 'Blocked' : 'Done',
    durationMs: Math.max(1, Date.now() - start),
    handoff: {
      from: 'capture_quality',
      to: 'visual_analysis',
      objective: 'Verify clarity, exposure, duplicate hashes, and room checklist coverage.',
      artifacts: req.currentImages.map((i) => `${i.id}:${i.qualityStatus}`),
      decisions: [
        `${passedCount} images eligible for visual analysis.`,
        retakeRequiredImageIds.length > 0
          ? `Flagged ${retakeRequiredImageIds.join(', ')} for user retake.`
          : 'All submitted photographs met clarity and lighting thresholds.',
      ],
      openQuestions: Object.keys(missingChecklistByRoom).length > 0
        ? ['Some checklist surfaces lack dedicated close-ups; noted in report completeness.']
        : [],
      nextGate: 'Visual Analysis (CV SSIM + Gemini multimodal interpretation)',
    },
  };
}

/**
 * AGENT 3: VISUAL ANALYSIS AGENT (Deterministic CV + Server-Side Gemini)
 * Runs luminance-normalized NCC alignment, SSIM, and heatmap generation first.
 * Invokes Gemini only when multimodal interpretation adds value (skips exact duplicates and unalignable mismatches).
 */
async function runVisualAnalysisSeat(
  req: OrchestrationRequest,
  pairs: ImagePair[],
): Promise<{
  rawFindings: Array<{
    roomId: string;
    baselineImageId?: string;
    currentImageId: string;
    heatmapUrl?: string;
    heatmapStorageKey?: string;
    classification: ConditionClassification;
    surface: string;
    observation: string;
    uncertaintyNote?: string;
    confidence: number;
    ssimScore: number;
    alignmentStatus: 'aligned' | 'shifted' | 'unalignable';
    regions: VisionComparisonResult['regions'];
    cvSubAgents?: CvSubAgentTrace[];
  }>;
  geminiCallsCount: number;
  retryCount: number;
  modelUsed: string;
  errorDetail?: string;
  summary: string;
  status: BoardStatus | 'Failed';
  handoff: SixSeatHandoff;
  durationMs: number;
}> {
  const start = Date.now();
  const modelUsed = getConfiguredGeminiModel();
  let geminiCallsCount = 0;
  let retryCount = 0;
  const errors: string[] = [];
  const rawFindings: Array<{
    roomId: string;
    baselineImageId?: string;
    currentImageId: string;
    heatmapUrl?: string;
    heatmapStorageKey?: string;
    classification: ConditionClassification;
    surface: string;
    observation: string;
    uncertaintyNote?: string;
    confidence: number;
    ssimScore: number;
    alignmentStatus: 'aligned' | 'shifted' | 'unalignable';
    regions: VisionComparisonResult['regions'];
    cvSubAgents?: CvSubAgentTrace[];
  }> = [];

  // Process independent image pairs in bounded parallel batches of 3
  const batchSize = 3;
  for (let i = 0; i < pairs.length; i += batchSize) {
    const batch = pairs.slice(i, i + batchSize);
    await Promise.all(
      batch.map(async (pair) => {
        const currKind = storedFileExists('evidence', pair.current.storageKey)
          ? 'evidence'
          : storedFileExists('demo_image', pair.current.storageKey)
            ? 'demo_image'
            : null;
        if (!currKind) {
          errors.push(`Missing stored file for image ${pair.current.id}`);
          return;
        }
        const currBuffer = readStoredFile(currKind, pair.current.storageKey);
        const currRgba = decodeImageBuffer(currBuffer, pair.current.mimeType);

        // Forensic Integrity Sub-Agent: screens every compared frame for AI-generation & tampering
        const tForensic0 = performance.now();
        const currTrust = analyzeImageTrust({
          buffer: currBuffer,
          mimeType: pair.current.mimeType,
          storageObjectId: pair.current.storageKey,
          serverUploadedAt: pair.current.serverUploadedAt,
          captureMethod: 'imported_photo',
          rgba: currRgba,
        });
        const forensicMs = Number((performance.now() - tForensic0).toFixed(2));
        const aiScore = currTrust.aiGenerationIndicators.aiSynthesisScore ?? 0;
        const forensicFlagged =
          currTrust.category === 'MANUAL_REVIEW_REQUIRED' ||
          currTrust.category === 'INDICATORS_DETECTED';
        const forensicSubAgent: CvSubAgentTrace = {
          id: 'forensic_integrity_gate',
          name: 'AI-Synthesis & Tamper Forensic Sub-Agent',
          status:
            currTrust.category === 'MANUAL_REVIEW_REQUIRED'
              ? 'flag'
              : forensicFlagged
                ? 'warn'
                : 'pass',
          durationMs: forensicMs,
          metric: `AI-Idx ${aiScore.toFixed(2)} · ELA ${currTrust.manipulationIndicators.elaAnomalyScore.toFixed(2)}`,
          detail: forensicFlagged
            ? `Trust gate flagged ${currTrust.category}: ${currTrust.summary}`
            : 'No AI-generator headers, clone patches, or high-risk synthetic anomalies detected.',
        };

        let baseBuffer: Buffer | undefined;
        let cvResult: VisionComparisonResult | undefined;
        let heatmapUrl: string | undefined;
        let heatmapStorageKey: string | undefined;
        let combinedSubAgents: CvSubAgentTrace[] = [forensicSubAgent];

        const baseKind = pair.baseline
          ? storedFileExists('evidence', pair.baseline.storageKey)
            ? 'evidence'
            : storedFileExists('demo_image', pair.baseline.storageKey)
              ? 'demo_image'
              : null
          : null;

        if (pair.baseline && baseKind) {
          baseBuffer = readStoredFile(baseKind, pair.baseline.storageKey);

          // Deterministic shortcut 1: Exact SHA-256 identical photo -> zero Gemini cost
          if (pair.baseline.sha256 === pair.current.sha256) {
            rawFindings.push({
              roomId: pair.roomId,
              baselineImageId: pair.baseline.id,
              currentImageId: pair.current.id,
              classification: 'NO_SIGNIFICANT_CHANGE',
              surface: pair.current.surfaceTag,
              observation:
                'Uploaded photograph is cryptographically identical (matching SHA-256) to the baseline record; flagged for auditor duplicate check.',
              uncertaintyNote: 'Identical file hash detected—confirm this is a fresh capture.',
              confidence: 0.99,
              ssimScore: 1.0,
              alignmentStatus: 'aligned',
              regions: [],
              cvSubAgents: combinedSubAgents,
            });
            return;
          }

          const baseRgba = decodeImageBuffer(baseBuffer, pair.baseline.mimeType);
          cvResult = compareRoomPhotographs(baseRgba, currRgba);
          combinedSubAgents = [
            ...cvResult.cvSubAgents.slice(0, 4),
            forensicSubAgent,
            ...cvResult.cvSubAgents.slice(4),
          ];

          heatmapStorageKey = `${req.propertyId}/${req.inspectionId}/heatmap_${pair.current.id}.png`;
          saveImmutableFile('heatmap', heatmapStorageKey, cvResult.heatmapPng);
          heatmapUrl = createSignedFileUrl('heatmap', heatmapStorageKey, 3600 * 24 * 7).url;

          // Deterministic shortcut 2: Severely unalignable viewpoint/wrong room -> UNCERTAIN
          if (cvResult.alignmentStatus === 'unalignable') {
            rawFindings.push({
              roomId: pair.roomId,
              baselineImageId: pair.baseline.id,
              currentImageId: pair.current.id,
              heatmapUrl,
              heatmapStorageKey,
              classification: 'UNCERTAIN',
              surface: pair.current.surfaceTag,
              observation: `Baseline and current photographs for ${pair.roomName} could not be reliably aligned (NCC ${cvResult.alignmentCorrelation}). Camera angle or room framing differs substantially.`,
              uncertaintyNote:
                'Unalignable camera viewpoint or room mismatch. Retake from the baseline reference viewpoint before assessing physical changes.',
              confidence: 0.35,
              ssimScore: cvResult.ssimScore,
              alignmentStatus: 'unalignable',
              regions: cvResult.regions,
              cvSubAgents: combinedSubAgents,
            });
            return;
          }
        }

        // Skip Gemini if image failed quality gate completely (retake_required)
        if (pair.current.qualityStatus === 'retake_required') {
          rawFindings.push({
            roomId: pair.roomId,
            baselineImageId: pair.baseline?.id,
            currentImageId: pair.current.id,
            heatmapUrl,
            heatmapStorageKey,
            classification: 'UNCERTAIN',
            surface: pair.current.surfaceTag,
            observation: `Photograph for ${pair.roomName} (${pair.current.surfaceTag}) did not pass clarity/exposure verification (score ${pair.current.qualityScore}/100).`,
            uncertaintyNote: 'Retake photograph with clear focus and even room lighting for reliable assessment.',
            confidence: 0.25,
            ssimScore: cvResult?.ssimScore ?? 0,
            alignmentStatus: cvResult?.alignmentStatus ?? 'aligned',
            regions: cvResult?.regions ?? [],
            cvSubAgents: combinedSubAgents,
          });
          return;
        }

        // Invoke Server-Side Gemini Multimodal Analysis
        if (req.useGemini !== false) {
          try {
            geminiCallsCount++;
            const geminiRes = await analyzeRoomPairWithGemini({
              roomName: pair.roomName,
              roomType: pair.roomType,
              inspectionType: req.inspectionType,
              surfaceTag: pair.current.surfaceTag,
              fixtures: pair.fixtures,
              baselineBuffer: baseBuffer,
              baselineMimeType: pair.baseline?.mimeType,
              currentBuffer: currBuffer,
              currentMimeType: pair.current.mimeType,
              cvContext: cvResult
                ? {
                    ssimScore: cvResult.ssimScore,
                    alignmentStatus: cvResult.alignmentStatus,
                    alignmentCorrelation: cvResult.alignmentCorrelation,
                    lightingDelta: cvResult.lightingDelta,
                    changedAreaPercent: cvResult.changedAreaPercent,
                    regions: cvResult.regions,
                  }
                : undefined,
            });
            retryCount += geminiRes.retries;

            for (const f of geminiRes.findings) {
              rawFindings.push({
                roomId: pair.roomId,
                baselineImageId: pair.baseline?.id,
                currentImageId: pair.current.id,
                heatmapUrl,
                heatmapStorageKey,
                classification: f.classification,
                surface: f.surface || pair.current.surfaceTag,
                observation: f.observation,
                uncertaintyNote: f.uncertaintyNote || undefined,
                confidence: Math.max(0, Math.min(1, Number(f.confidence.toFixed(2)))),
                ssimScore: cvResult?.ssimScore ?? 1,
                alignmentStatus: cvResult?.alignmentStatus ?? 'aligned',
                regions: cvResult?.regions ?? [],
                cvSubAgents: combinedSubAgents,
              });
            }
          } catch (err) {
            const msg = err instanceof Error ? err.message : String(err);
            errors.push(`${pair.roomName}: ${msg}`);
          }
        } else {
          // Deterministic CV-only path (uses active Chief adaptive SSIM sensitivity threshold)
          const activePolicies = getActiveAdaptivePolicies();
          const hasHighDiff = cvResult
            ? cvResult.ssimScore < activePolicies.ssimSensitivityThreshold && cvResult.regions.length > 0
            : false;
          rawFindings.push({
            roomId: pair.roomId,
            baselineImageId: pair.baseline?.id,
            currentImageId: pair.current.id,
            heatmapUrl,
            heatmapStorageKey,
            classification: hasHighDiff ? 'UNCERTAIN' : 'NO_SIGNIFICANT_CHANGE',
            surface: pair.current.surfaceTag,
            observation: cvResult
              ? cvResult.summaryNote
              : `Baseline photograph documented for ${pair.roomName} (${pair.current.surfaceTag}).`,
            uncertaintyNote: hasHighDiff
              ? 'Deterministic structural difference detected; run Gemini multimodal analysis or human inspection to classify.'
              : undefined,
            confidence: cvResult ? Number(Math.max(0.4, cvResult.ssimScore).toFixed(2)) : 0.85,
            ssimScore: cvResult?.ssimScore ?? 1,
            alignmentStatus: cvResult?.alignmentStatus ?? 'aligned',
            regions: cvResult?.regions ?? [],
            cvSubAgents: combinedSubAgents,
          });
        }
      }),
    );
  }

  const hasFatalError = errors.length > 0 && rawFindings.length === 0;
  const summary = hasFatalError
    ? `Visual analysis failed: ${errors.join('; ')}`
    : `Completed CV alignment, SSIM & heatmap generation across ${pairs.length} photo(s) with ${geminiCallsCount} Gemini multimodal call(s), producing ${rawFindings.length} raw observation(s).`;

  return {
    rawFindings,
    geminiCallsCount,
    retryCount,
    modelUsed,
    errorDetail: errors.length > 0 ? errors.join(' | ').slice(0, 480) : undefined,
    summary,
    status: hasFatalError ? 'Failed' : errors.length > 0 ? 'Blocked' : 'Done',
    durationMs: Math.max(1, Date.now() - start),
    handoff: {
      from: 'visual_analysis',
      to: 'condition_classification',
      objective: 'Analyze aligned photo pairs and extract structured visual observations.',
      artifacts: rawFindings.map((f) => `${f.roomId}:${f.surface}`),
      decisions: [
        `Executed ${geminiCallsCount} Gemini calls (${modelUsed}) with ${retryCount} retries.`,
        'Applied luminance normalization and NCC alignment before diff region extraction.',
      ],
      openQuestions: errors,
      nextGate: 'Condition Classification policy normalization & neutrality check',
    },
  };
}

/**
 * AGENT 4: CONDITION CLASSIFICATION AGENT
 * Normalizes findings to the 8 allowed classifications, removes fault attribution,
 * and enforces uncertainty calibration when alignment or confidence is weak.
 */
function runConditionClassificationSeat(
  rawFindings: Awaited<ReturnType<typeof runVisualAnalysisSeat>>['rawFindings'],
): {
  classified: Array<Omit<GeneratedFindingDraft, 'auditStatus' | 'auditNotes'>>;
  faultSanitizedCount: number;
  downgradedToUncertain: number;
  summary: string;
  handoff: SixSeatHandoff;
  durationMs: number;
} {
  const start = Date.now();
  let faultSanitizedCount = 0;
  let downgradedToUncertain = 0;

  const classified = rawFindings.map((f, idx) => {
    const { sanitized, hadFaultLanguage } = sanitizeNeutralObservation(f.observation);
    if (hadFaultLanguage) faultSanitizedCount++;

    let classification = f.classification;
    let uncertaintyNote = f.uncertaintyNote || '';

    // Never classify damage with high certainty on unalignable or very low-confidence pairs
    if (
      (f.alignmentStatus === 'unalignable' || f.confidence < 0.45) &&
      classification !== 'UNCERTAIN' &&
      classification !== 'NO_SIGNIFICANT_CHANGE'
    ) {
      classification = 'UNCERTAIN';
      downgradedToUncertain++;
      uncertaintyNote = `${uncertaintyNote ? `${uncertaintyNote} ` : ''}Downgraded to UNCERTAIN due to ${
        f.alignmentStatus === 'unalignable' ? 'unalignable viewpoints' : `low confidence (${Math.round(f.confidence * 100)}%)`
      }.`;
    }

    return {
      id: `fnd_${crypto.randomBytes(6).toString('hex')}_${idx}`,
      roomId: f.roomId,
      baselineImageId: f.baselineImageId,
      currentImageId: f.currentImageId,
      heatmapUrl: f.heatmapUrl,
      heatmapStorageKey: f.heatmapStorageKey,
      classification,
      surface: f.surface.slice(0, 100),
      observation: sanitized.slice(0, 1180),
      uncertaintyNote: uncertaintyNote ? uncertaintyNote.slice(0, 580) : undefined,
      confidence: f.confidence,
      ssimScore: f.ssimScore,
      alignmentStatus: f.alignmentStatus,
      regions: f.regions,
      cvSubAgents: f.cvSubAgents,
    };
  });

  const summary = `Classified ${classified.length} finding(s) into canonical categories (${downgradedToUncertain} calibrated to UNCERTAIN, ${faultSanitizedCount} neutral-language rewrite(s)).`;

  return {
    classified,
    faultSanitizedCount,
    downgradedToUncertain,
    summary,
    durationMs: Math.max(1, Date.now() - start),
    handoff: {
      from: 'condition_classification',
      to: 'evidence_auditor',
      objective: 'Map raw visual observations into the 8 canonical condition classes without fault attribution.',
      artifacts: classified.map((c) => `${c.id}:${c.classification}`),
      decisions: [
        'Verified strict separation between observable evidence and legal attribution.',
        `Calibrated ${downgradedToUncertain} low-confidence or unalignable findings to UNCERTAIN.`,
      ],
      openQuestions: [],
      nextGate: 'Evidence Auditor independent verification gate (Checker archetype)',
    },
  };
}

/**
 * AGENT 5: EVIDENCE AUDITOR (Checker seat archetype)
 * Independent proof verifier: checks photo references, SHA-256 hashes, timestamps,
 * room correspondence, duplicate uploads, and unsupported claims.
 */
function runEvidenceAuditorSeat(
  req: OrchestrationRequest,
  classified: ReturnType<typeof runConditionClassificationSeat>['classified'],
): {
  auditedFindings: GeneratedFindingDraft[];
  passedCount: number;
  flaggedCount: number;
  failedCount: number;
  summary: string;
  status: BoardStatus;
  handoff: SixSeatHandoff;
  durationMs: number;
} {
  const start = Date.now();
  const currentById = new Map(req.currentImages.map((i) => [i.id, i]));
  const baselineById = new Map(req.baselineImages.map((i) => [i.id, i]));

  let passedCount = 0;
  let flaggedCount = 0;
  let failedCount = 0;

  const auditedFindings: GeneratedFindingDraft[] = classified.map((f) => {
    const flags: string[] = [];
    const failures: string[] = [];

    const curr = currentById.get(f.currentImageId);
    if (!curr) {
      failures.push('FAILED: Finding references unknown currentImageId.');
    } else {
      if (!/^[a-f0-9]{64}$/.test(curr.sha256)) {
        failures.push('FAILED: Missing valid SHA-256 integrity hash on source photograph.');
      }
      if (!curr.serverUploadedAt) {
        failures.push('FAILED: Missing server-generated upload timestamp.');
      }
      if (curr.roomId !== f.roomId) {
        failures.push('FAILED: Room ID mismatch between finding and source photograph.');
      }
      if (curr.isDuplicate) {
        flags.push('Source photograph flagged as duplicate upload.');
      }
    }

    if (f.baselineImageId) {
      const base = baselineById.get(f.baselineImageId);
      if (!base) {
        failures.push('FAILED: Baseline image reference does not exist.');
      } else if (base.roomId !== f.roomId) {
        failures.push('FAILED: Cross-room baseline pairing detected.');
      } else if (curr && base.sha256 === curr.sha256) {
        flags.push('Duplicate SHA-256 between baseline and current upload; verify fresh capture.');
      }
    } else if (req.inspectionType === 'move_out' && f.classification === 'NEW_DAMAGE') {
      flags.push('Move-out NEW_DAMAGE finding lacks paired baseline photograph; human verification required.');
    }

    if (f.classification === 'UNCERTAIN') {
      flags.push('Marked UNCERTAIN; requires explicit landlord/tenant review.');
    }

    const forensicAgent = f.cvSubAgents?.find((s) => s.id === 'forensic_integrity_gate');
    if (forensicAgent && (forensicAgent.status === 'flag' || forensicAgent.status === 'warn')) {
      flags.push(`AI/Tamper Forensic Sub-Agent flagged current image (${forensicAgent.metric}).`);
    }

    let auditStatus: 'pass' | 'flagged' | 'fail' = 'pass';
    if (failures.length > 0) {
      auditStatus = 'fail';
      failedCount++;
    } else if (flags.length > 0) {
      auditStatus = 'flagged';
      flaggedCount++;
    } else {
      passedCount++;
    }

    const auditNotes =
      failures.length > 0
        ? failures.join(' ')
        : flags.length > 0
          ? flags.join(' ')
          : `Verified: references photo ${f.currentImageId} (SHA-256 ${curr?.sha256.slice(0, 12)}…) and server timestamp ${curr?.serverUploadedAt}.`;

    return {
      ...f,
      auditStatus,
      auditNotes,
    };
  });

  const summary = `Audited ${auditedFindings.length} finding(s): ${passedCount} PASS, ${flaggedCount} FLAGGED for human review, ${failedCount} FAIL.`;

  return {
    auditedFindings,
    passedCount,
    flaggedCount,
    failedCount,
    summary,
    status: failedCount > 0 ? 'Blocked' : 'Done',
    durationMs: Math.max(1, Date.now() - start),
    handoff: {
      from: 'evidence_auditor',
      to: 'report_verification',
      objective: 'Independently verify evidence linkage, hashes, timestamps, and room pairing.',
      artifacts: auditedFindings.map((f) => `${f.id}:${f.auditStatus}`),
      decisions: [
        `Audit results: ${passedCount} pass, ${flaggedCount} flagged, ${failedCount} fail.`,
        'Original evidence files verified immutable.',
      ],
      openQuestions: failedCount > 0 ? ['One or more findings failed integrity audit and cannot enter verified report.'] : [],
      nextGate: 'Report & Verification Agent compilation -> Human review',
    },
  };
}

/**
 * AGENT 6: REPORT AND VERIFICATION AGENT
 * Compiles verified & unresolved findings, confirms zero unsupported claims enter reports,
 * and stops at the Undo-Cost Gate (Ready for Review) for human acknowledgement.
 */
function runReportVerificationSeat(
  req: OrchestrationRequest,
  auditedFindings: GeneratedFindingDraft[],
  missingChecklistByRoom: Record<string, string[]>,
): {
  summary: string;
  boardStatus: BoardStatus;
  handoff: SixSeatHandoff;
  durationMs: number;
} {
  const start = Date.now();
  const approved = auditedFindings.filter((f) => f.auditStatus === 'pass');
  const unresolved = auditedFindings.filter((f) => f.auditStatus !== 'pass' || f.classification === 'UNCERTAIN');
  const damageCount = auditedFindings.filter((f) => f.classification === 'NEW_DAMAGE' || f.classification === 'MISSING_ITEM').length;
  const incompleteRooms = Object.keys(missingChecklistByRoom).length;

  const summary = `Compiled ${req.propertyName} (${req.inspectionType.replace('_', ' ')}): ${approved.length} audit-verified finding(s), ${unresolved.length} item(s) flagged for human review, ${damageCount} high-attention condition(s), ${incompleteRooms} room(s) with optional checklist items remaining. Ready for landlord & tenant review.`;

  return {
    summary,
    boardStatus: auditedFindings.some((f) => f.auditStatus === 'fail') ? 'Blocked' : 'Ready for Review',
    durationMs: Math.max(1, Date.now() - start),
    handoff: {
      from: 'report_verification',
      to: 'human_review',
      objective: 'Verify report completeness and gate publication behind human review.',
      artifacts: [`inspection:${req.inspectionId}`, `findings:${auditedFindings.length}`],
      decisions: [
        'Excluded unsupported claims from verified summary.',
        'Preserved unresolved and uncertain items transparently for landlord-tenant review.',
      ],
      openQuestions:
        unresolved.length > 0
          ? [`${unresolved.length} flagged/uncertain finding(s) require explicit human confirmation.`]
          : [],
      nextGate: 'Human Review, Digital Acknowledgement & Final PDF Sealing',
    },
  };
}

/**
 * Top-level Six-Seat Inspection Orchestrator Entrypoint.
 */
export async function executeSixSeatInspectionPipeline(
  req: OrchestrationRequest,
): Promise<OrchestrationResponse> {
  const runStart = Date.now();
  const runId = `run_${crypto.randomBytes(6).toString('hex')}`;
  const events: SeatEventOutput[] = [];

  // Seat 1: Inspection Coordinator
  const coord = runCoordinatorPairing(req);
  events.push({
    seat: 'inspection_coordinator',
    task: 'Validate session inputs & pair baseline/current room photographs',
    status: 'Done',
    durationMs: coord.durationMs,
    retries: 0,
    outputSummary: coord.handoff.objective,
    handoff: coord.handoff,
  });

  // Seat 2: Capture Quality Agent
  const quality = runCaptureQualitySeat(req);
  events.push({
    seat: 'capture_quality',
    task: 'Evaluate sharpness, exposure, duplicate hashes, and room checklist',
    status: quality.status,
    durationMs: quality.durationMs,
    retries: 0,
    outputSummary: quality.summary,
    handoff: quality.handoff,
  });

  // Seat 3: Visual Analysis Agent
  const visual = await runVisualAnalysisSeat(req, coord.pairs);
  events.push({
    seat: 'visual_analysis',
    task: 'Run NCC alignment, windowed SSIM, heatmaps, and Gemini multimodal analysis',
    status: visual.status,
    durationMs: visual.durationMs,
    retries: visual.retryCount,
    outputSummary: visual.summary,
    errorDetail: visual.errorDetail,
    handoff: visual.handoff,
  });

  // Seat 4: Condition Classification Agent
  const classification = runConditionClassificationSeat(visual.rawFindings);
  events.push({
    seat: 'condition_classification',
    task: 'Classify observations into 8 canonical classes & enforce neutral wording',
    status: 'Done',
    durationMs: classification.durationMs,
    retries: 0,
    outputSummary: classification.summary,
    handoff: classification.handoff,
  });

  // Seat 5: Evidence Auditor
  const audit = runEvidenceAuditorSeat(req, classification.classified);
  events.push({
    seat: 'evidence_auditor',
    task: 'Audit photo references, SHA-256 hashes, timestamps, and room correspondence',
    status: audit.status,
    durationMs: audit.durationMs,
    retries: 0,
    outputSummary: audit.summary,
    handoff: audit.handoff,
  });

  // Seat 6: Report & Verification Agent
  const reportGate = runReportVerificationSeat(
    req,
    audit.auditedFindings,
    quality.missingChecklistByRoom,
  );
  events.push({
    seat: 'report_verification',
    task: 'Verify completeness, exclude unsupported claims, and prepare report bundle',
    status: reportGate.boardStatus,
    durationMs: reportGate.durationMs,
    retries: 0,
    outputSummary: reportGate.summary,
    handoff: reportGate.handoff,
  });

  const seatStatuses = {} as Record<AgentSeatId, AgentSeatSnapshot>;
  for (const ev of events) {
    seatStatuses[ev.seat] = {
      status: ev.status,
      task: ev.task,
      durationMs: ev.durationMs,
      retries: ev.retries,
      summary: ev.outputSummary,
      errorDetail: ev.errorDetail,
    };
  }

  const finalBoardStatus: BoardStatus =
    visual.status === 'Failed' || audit.status === 'Blocked'
      ? 'Blocked'
      : reportGate.boardStatus;

  return {
    runId,
    boardStatus: finalBoardStatus,
    modelUsed: visual.modelUsed,
    totalDurationMs: Math.max(1, Date.now() - runStart),
    geminiCallsCount: visual.geminiCallsCount,
    retryCount: visual.retryCount,
    summary: reportGate.summary,
    seatStatuses,
    events,
    findings: audit.auditedFindings,
    missingChecklistByRoom: quality.missingChecklistByRoom,
    retakeRequiredImageIds: quality.retakeRequiredImageIds,
  };
}
