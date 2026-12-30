import crypto from 'node:crypto';
import fs from 'node:fs';
import express from 'express';
import multer from 'multer';
import { z } from 'zod';
import {
  canAccessWorkspaceProperty,
  requireAuthOrDemo,
} from '../security/authMiddleware';
import {
  DEMO_IMAGES_DIR,
  DEMO_REPORTS_DIR,
  ensureDemoDatasetLoaded,
  persistDemoStore,
} from '../demo/demoSeedEngine';
import {
  computeSha256,
  createSignedFileUrl,
  resolveConfinedPath,
  saveImmutableFile,
} from '../security/evidenceStore';
import { decodeImageBuffer } from '../vision/imageCodec';
import { analyzeCaptureQuality } from '../vision/qualityAnalyzer';
import { analyzeImageTrust } from '../trust/imageTrustAnalyzer';
import { createHashChainedEvent } from '../trust/auditChain';
import { roleCanManageDeposit } from '../annexure/annexureStore';
import { evaluateClaimForensics } from '../insurance/insuranceEngine';
import {
  buildCarrierWebhookPreview,
  generateInsuranceClaimPdfDossier,
} from '../insurance/insuranceReportGenerator';
import type {
  InspectionImage,
  InsuranceAdjusterDecisionType,
  InsuranceClaimCase,
} from '../../src/types/domain';

const fnolUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024 },
});

function detectSafeImageMime(buf: Buffer): 'image/jpeg' | 'image/png' | 'image/webp' | null {
  if (buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return 'image/png';
  }
  if (
    buf.slice(0, 4).toString('ascii') === 'RIFF' &&
    buf.slice(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp';
  }
  return null;
}

export function registerWedgeDRoutes(router: express.Router): void {
  // List insurance pre-policy / FNOL claim cases scoped to caller's authorized properties
  router.get('/v1/insurance/claims', requireAuthOrDemo, async (req, res) => {
    const state = await ensureDemoDatasetLoaded();
    const allowedPropIds = new Set(
      state.properties
        .filter((p) => canAccessWorkspaceProperty(p, req.authUser))
        .map((p) => p.id),
    );
    const claims = state.insuranceClaims.filter(
      (c) => allowedPropIds.has(c.propertyId) || c.ownerId === req.authUser!.uid,
    );
    res.json(claims);
  });

  // Create a new Home Insurance Pre-Policy / FNOL Claim verification case
  router.post('/v1/insurance/claims', requireAuthOrDemo, async (req, res) => {
    const schema = z.object({
      propertyId: z.string().min(1).max(64),
      policyNumber: z.string().min(3).max(80),
      insurerName: z.string().min(2).max(120),
      policyholderName: z.string().min(2).max(120).optional(),
      perilType: z.enum([
        'water_damage',
        'structural_crack',
        'glass_breakage',
        'fire_smoke',
        'flooring_damage',
        'theft_missing_assets',
      ]),
      currency: z.enum(['USD', 'EUR', 'GBP', 'INR', 'AED', 'SGD', 'AUD', 'CAD']).default('INR'),
      coverageLimit: z.number().positive().max(500_000_000),
      deductibleAmount: z.number().nonnegative().max(10_000_000).default(10000),
      claimedAmount: z.number().positive().max(500_000_000),
      incidentDate: z.string().min(4).max(64).optional(),
      roomId: z.string().max(64).optional(),
      roomLabel: z.string().max(120).optional(),
      prePolicyBaselineImageId: z.string().max(64).optional(),
      fnolImageId: z.string().max(64).optional(),
      notes: z.string().max(1200).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Enter valid policy details, peril type, coverage limit, and claimed amount.' });
      return;
    }

    const state = await ensureDemoDatasetLoaded();
    const property = state.properties.find((p) => p.id === parsed.data.propertyId);
    if (!property || !canAccessWorkspaceProperty(property, req.authUser)) {
      res.status(403).json({ error: 'Access denied for this property.' });
      return;
    }

    const now = new Date().toISOString();
    const id = `CLM-INS-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

    const baseline = parsed.data.prePolicyBaselineImageId
      ? state.images.find(
          (im) => im.id === parsed.data.prePolicyBaselineImageId && im.propertyId === property.id,
        )
      : state.images.find((im) => im.propertyId === property.id);
    const fnol = parsed.data.fnolImageId
      ? state.images.find(
          (im) => im.id === parsed.data.fnolImageId && im.propertyId === property.id,
        )
      : undefined;

    const evaluated = evaluateClaimForensics({
      claimId: id,
      claimedAmount: parsed.data.claimedAmount,
      coverageLimit: parsed.data.coverageLimit,
      deductibleAmount: parsed.data.deductibleAmount,
      baselineImage: baseline,
      fnolImage: fnol,
      demoImagesDir: DEMO_IMAGES_DIR,
      writeHeatmapToDemoDir: Boolean(req.authUser?.isDemo),
    });

    const room = parsed.data.roomId
      ? state.rooms.find((r) => r.id === parsed.data.roomId)
      : undefined;

    const claim: InsuranceClaimCase = {
      id,
      propertyId: property.id,
      ownerId: property.ownerId,
      participantIds: property.participantIds,
      policyNumber: parsed.data.policyNumber.trim(),
      insurerName: parsed.data.insurerName.trim(),
      policyholderName:
        parsed.data.policyholderName?.trim() ||
        property.landlordName ||
        req.authUser!.name ||
        'Policyholder',
      perilType: parsed.data.perilType,
      claimStage: evaluated.suggestedStage,
      currency: parsed.data.currency,
      coverageLimit: parsed.data.coverageLimit,
      deductibleAmount: parsed.data.deductibleAmount,
      claimedAmount: parsed.data.claimedAmount,
      recommendedPayout: evaluated.recommendedPayout,
      incidentDate: parsed.data.incidentDate || now,
      reportedAt: now,
      roomId: room?.id || parsed.data.roomId,
      roomLabel: parsed.data.roomLabel?.trim() || room?.name || 'Primary Room',
      prePolicyBaselineImageId: baseline?.id,
      prePolicyBaselineUrl: baseline?.fileUrl,
      prePolicyVerifiedAt: baseline?.serverUploadedAt,
      fnolImageId: fnol?.id,
      fnolImageUrl: fnol?.fileUrl,
      fnolSubmittedAt: fnol?.serverUploadedAt,
      heatmapUrl: evaluated.heatmapUrl,
      verificationSignals: evaluated.signals,
      notes: parsed.data.notes?.trim(),
      isDemo: Boolean(req.authUser?.isDemo),
      demoLabel: req.authUser?.isDemo ? 'DEMO DATA' : undefined,
      createdAt: now,
      updatedAt: now,
    };

    state.insuranceClaims.unshift(claim);
    createHashChainedEvent(state.auditLogs, {
      propertyId: property.id,
      ownerId: property.ownerId,
      actorUid: req.authUser!.uid,
      actorName: req.authUser!.name,
      actorRole: req.authUser!.role,
      participantIds: property.participantIds,
      action: 'INSURANCE_CLAIM_CREATED',
      entityType: 'insurance_claim',
      entityId: claim.id,
      summary: `Opened FNOL claim ${claim.id} (${claim.policyNumber}, ${claim.currency} ${claim.claimedAmount.toLocaleString('en-IN')}) — initial triage: ${claim.verificationSignals?.triageRecommendation}.`,
      serverTimestamp: now,
    });
    persistDemoStore(state);
    res.status(201).json(claim);
  });

  // Re-run live 4-pillar forensics (Controlled Capture + C2PA + Pixel Forensics + SSIM)
  router.post('/v1/insurance/claims/:claimId/verify', requireAuthOrDemo, async (req, res) => {
    const state = await ensureDemoDatasetLoaded();
    const claim = state.insuranceClaims.find((c) => c.id === req.params.claimId);
    if (!claim) {
      res.status(404).json({ error: 'Insurance claim record not found.' });
      return;
    }
    const property = state.properties.find((p) => p.id === claim.propertyId);
    if (!property || !canAccessWorkspaceProperty(property, req.authUser)) {
      res.status(403).json({ error: 'Access denied for this claim.' });
      return;
    }

    const schema = z
      .object({
        baselineImageId: z.string().max(64).optional(),
        fnolImageId: z.string().max(64).optional(),
      })
      .optional();
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid verification parameters.' });
      return;
    }

    const baselineId = parsed.data?.baselineImageId || claim.prePolicyBaselineImageId;
    const fnolId = parsed.data?.fnolImageId || claim.fnolImageId;
    const baseline = baselineId ? state.images.find((im) => im.id === baselineId) : undefined;
    const fnol = fnolId ? state.images.find((im) => im.id === fnolId) : undefined;

    try {
      const evaluated = evaluateClaimForensics({
        claimId: claim.id,
        claimedAmount: claim.claimedAmount,
        coverageLimit: claim.coverageLimit,
        deductibleAmount: claim.deductibleAmount,
        baselineImage: baseline,
        fnolImage: fnol,
        demoImagesDir: DEMO_IMAGES_DIR,
        writeHeatmapToDemoDir: Boolean(claim.isDemo),
      });

      const now = new Date().toISOString();
      claim.prePolicyBaselineImageId = baseline?.id;
      claim.prePolicyBaselineUrl = baseline?.fileUrl;
      claim.fnolImageId = fnol?.id;
      claim.fnolImageUrl = fnol?.fileUrl;
      claim.heatmapUrl = evaluated.heatmapUrl;
      claim.verificationSignals = evaluated.signals;
      claim.recommendedPayout = evaluated.recommendedPayout;
      if (claim.claimStage !== 'approved_for_payout' && claim.claimStage !== 'rejected') {
        claim.claimStage = evaluated.suggestedStage;
      }
      claim.updatedAt = now;

      createHashChainedEvent(state.auditLogs, {
        propertyId: claim.propertyId,
        ownerId: claim.ownerId,
        actorUid: req.authUser!.uid,
        actorName: req.authUser!.name,
        actorRole: req.authUser!.role,
        participantIds: property.participantIds,
        action: 'INSURANCE_FORENSICS_VERIFIED',
        entityType: 'insurance_claim',
        entityId: claim.id,
        summary: `Re-verified claim ${claim.id}: SSIM ${evaluated.signals.ssimScore.toFixed(3)}, Fraud Risk ${evaluated.signals.fraudRiskScore}/100, Triage ${evaluated.signals.triageRecommendation}.`,
        serverTimestamp: now,
      });
      persistDemoStore(state);
      res.json(claim);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Forensic verification failed.',
      });
    }
  });

  // Upload a live FNOL damage photo and immediately run C2PA + Pixel Forensics + SSIM diff
  router.post(
    '/v1/insurance/claims/:claimId/upload-fnol',
    requireAuthOrDemo,
    fnolUpload.single('file'),
    async (req, res) => {
      if (!req.file || !req.file.buffer?.length) {
        res.status(400).json({ error: 'Attach a JPEG, PNG, or WebP FNOL damage photograph.' });
        return;
      }
      const detectedMime = detectSafeImageMime(req.file.buffer);
      if (!detectedMime) {
        res.status(400).json({ error: 'Unsupported or invalid image file format. Use JPEG, PNG, or WebP.' });
        return;
      }

      const state = await ensureDemoDatasetLoaded();
      const claim = state.insuranceClaims.find((c) => c.id === req.params.claimId);
      if (!claim) {
        res.status(404).json({ error: 'Insurance claim record not found.' });
        return;
      }
      const property = state.properties.find((p) => p.id === claim.propertyId);
      if (!property || !canAccessWorkspaceProperty(property, req.authUser)) {
        res.status(403).json({ error: 'Access denied for this claim.' });
        return;
      }

      const captureMethod =
        req.body?.captureMethod === 'in_app_camera' ? 'in_app_camera' : 'imported_photo';

      try {
        const now = new Date().toISOString();
        const ext = detectedMime === 'image/png' ? 'png' : detectedMime === 'image/webp' ? 'webp' : 'jpg';
        const storageKey = `fnol_${claim.id.replace(/[^a-zA-Z0-9_-]/g, '')}_${crypto.randomBytes(4).toString('hex')}.${ext}`;
        const storageKind = claim.isDemo ? 'demo_image' : 'evidence';
        if (claim.isDemo) {
          fs.mkdirSync(DEMO_IMAGES_DIR, { recursive: true });
          const fullPath = resolveConfinedPath(DEMO_IMAGES_DIR, storageKey);
          fs.writeFileSync(fullPath, req.file.buffer);
        } else {
          saveImmutableFile('evidence', storageKey, req.file.buffer);
        }

        const sha256 = computeSha256(req.file.buffer);
        const rgba = decodeImageBuffer(req.file.buffer, detectedMime);
        const quality = analyzeCaptureQuality(rgba, sha256);
        const trust = analyzeImageTrust({
          buffer: req.file.buffer,
          mimeType: detectedMime,
          originalFilename: req.file.originalname || storageKey,
          storageObjectId: storageKey,
          serverUploadedAt: now,
          captureMethod,
          deviceProvidedTime: captureMethod === 'in_app_camera' ? now : undefined,
          rgba,
        });

        const signed = createSignedFileUrl(storageKind, storageKey, 3600 * 24 * 30);

        const imageRecord: InspectionImage = {
          id: `IMG-FNOL-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
          propertyId: claim.propertyId,
          inspectionId: claim.linkedInspectionId || claim.id,
          roomId: claim.roomId || 'ROOM-FNOL',
          ownerId: claim.ownerId,
          uploadedBy: req.authUser!.uid,
          uploadedByName: req.authUser!.name,
          uploadedByRole: req.authUser!.role,
          participantIds: property.participantIds,
          surfaceTag: claim.roomLabel || 'FNOL Claim Surface',
          viewpointLabel: `FNOL Upload — ${claim.policyNumber}`,
          fileUrl: signed.url,
          storageKey,
          sha256,
          dHash: quality.dHash,
          mimeType: detectedMime,
          fileSizeBytes: req.file.buffer.byteLength,
          width: rgba.width,
          height: rgba.height,
          captureMethod,
          clientCapturedAt: trust.timestamps.claimedCaptureTime,
          serverUploadedAt: now,
          qualityStatus: quality.qualityStatus,
          qualityScore: quality.qualityScore,
          blurVariance: quality.blurVariance,
          brightnessMean: quality.brightnessMean,
          qualityNotes: quality.qualityNotes,
          isDuplicate: false,
          trustAssessment: trust,
          version: 1,
          isDemo: Boolean(claim.isDemo),
          demoLabel: claim.isDemo ? 'DEMO DATA' : undefined,
          createdAt: now,
        };

        state.images.push(imageRecord);

        const baseline = claim.prePolicyBaselineImageId
          ? state.images.find((im) => im.id === claim.prePolicyBaselineImageId)
          : undefined;

        const evaluated = evaluateClaimForensics({
          claimId: claim.id,
          claimedAmount: claim.claimedAmount,
          coverageLimit: claim.coverageLimit,
          deductibleAmount: claim.deductibleAmount,
          baselineImage: baseline,
          fnolImage: imageRecord,
          fnolBufferOverride: req.file.buffer,
          demoImagesDir: DEMO_IMAGES_DIR,
          writeHeatmapToDemoDir: Boolean(claim.isDemo),
        });

        claim.fnolImageId = imageRecord.id;
        claim.fnolImageUrl = imageRecord.fileUrl;
        claim.fnolSubmittedAt = now;
        claim.heatmapUrl = evaluated.heatmapUrl;
        claim.verificationSignals = evaluated.signals;
        claim.recommendedPayout = evaluated.recommendedPayout;
        claim.claimStage = evaluated.suggestedStage;
        claim.updatedAt = now;

        createHashChainedEvent(state.auditLogs, {
          propertyId: claim.propertyId,
          ownerId: claim.ownerId,
          actorUid: req.authUser!.uid,
          actorName: req.authUser!.name,
          actorRole: req.authUser!.role,
          participantIds: property.participantIds,
          action: 'INSURANCE_FNOL_UPLOADED',
          entityType: 'insurance_claim',
          entityId: claim.id,
          summary: `Uploaded live FNOL photo ${imageRecord.id} (SHA-256 ${sha256.slice(0, 12)}…) — Fraud Risk ${evaluated.signals.fraudRiskScore}/100, Triage ${evaluated.signals.triageRecommendation}.`,
          serverTimestamp: now,
        });
        persistDemoStore(state);
        res.status(201).json({ claim, image: imageRecord });
      } catch (err) {
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Unable to process FNOL damage photo.',
        });
      }
    },
  );

  // Record Adjuster / SIU Triage Decision
  router.post('/v1/insurance/claims/:claimId/decision', requireAuthOrDemo, async (req, res) => {
    if (!roleCanManageDeposit(req.authUser?.role)) {
      res
        .status(403)
        .json({ error: 'Only adjusters, property managers, or landlords can record claim triage decisions.' });
      return;
    }
    const schema = z.object({
      decision: z.enum([
        'approved_for_payout',
        'escalated_siu',
        'needs_field_adjuster',
        'rejected_preexisting',
        'rejected_tampered',
      ]),
      approvedPayout: z.number().nonnegative().max(500_000_000),
      rationale: z.string().min(4).max(1000),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Provide a valid decision, payout amount, and concise rationale.' });
      return;
    }

    const state = await ensureDemoDatasetLoaded();
    const claim = state.insuranceClaims.find((c) => c.id === req.params.claimId);
    if (!claim) {
      res.status(404).json({ error: 'Insurance claim record not found.' });
      return;
    }
    const property = state.properties.find((p) => p.id === claim.propertyId);
    if (!property || !canAccessWorkspaceProperty(property, req.authUser)) {
      res.status(403).json({ error: 'Access denied.' });
      return;
    }
    if (parsed.data.approvedPayout > claim.claimedAmount) {
      res.status(400).json({ error: 'Approved payout cannot exceed the claimed amount.' });
      return;
    }

    const now = new Date().toISOString();
    const decisionStageMap: Record<InsuranceAdjusterDecisionType, InsuranceClaimCase['claimStage']> = {
      approved_for_payout: 'approved_for_payout',
      escalated_siu: 'siu_fraud_hold',
      needs_field_adjuster: 'adjuster_review',
      rejected_preexisting: 'rejected',
      rejected_tampered: 'rejected',
    };

    claim.adjusterDecision = {
      decision: parsed.data.decision,
      approvedPayout:
        parsed.data.decision === 'approved_for_payout' ? parsed.data.approvedPayout : 0,
      rationale: parsed.data.rationale.trim(),
      decidedBy: req.authUser!.uid,
      decidedByName: req.authUser!.name || req.authUser!.email,
      decidedAt: now,
    };
    claim.claimStage = decisionStageMap[parsed.data.decision];
    claim.updatedAt = now;

    createHashChainedEvent(state.auditLogs, {
      propertyId: claim.propertyId,
      ownerId: claim.ownerId,
      actorUid: req.authUser!.uid,
      actorName: req.authUser!.name,
      actorRole: req.authUser!.role,
      participantIds: property.participantIds,
      action: 'INSURANCE_CLAIM_DECIDED',
      entityType: 'insurance_claim',
      entityId: claim.id,
      summary: `${req.authUser!.name || req.authUser!.email} recorded ${parsed.data.decision} on ${claim.id} (Payout: ${claim.currency} ${claim.adjusterDecision.approvedPayout.toLocaleString('en-IN')}).`,
      serverTimestamp: now,
    });
    persistDemoStore(state);
    res.json(claim);
  });

  // Generate downloadable Carrier FNOL Forensic Verification Dossier PDF
  router.post('/v1/insurance/claims/:claimId/report', requireAuthOrDemo, async (req, res) => {
    const state = await ensureDemoDatasetLoaded();
    const claim = state.insuranceClaims.find((c) => c.id === req.params.claimId);
    if (!claim) {
      res.status(404).json({ error: 'Insurance claim record not found.' });
      return;
    }
    const property = state.properties.find((p) => p.id === claim.propertyId);
    if (!property || !canAccessWorkspaceProperty(property, req.authUser)) {
      res.status(403).json({ error: 'Access denied for this claim.' });
      return;
    }

    const baselineImage = claim.prePolicyBaselineImageId
      ? state.images.find((im) => im.id === claim.prePolicyBaselineImageId)
      : undefined;
    const fnolImage = claim.fnolImageId
      ? state.images.find((im) => im.id === claim.fnolImageId)
      : undefined;

    try {
      const pdf = await generateInsuranceClaimPdfDossier({
        claim,
        property,
        baselineImage,
        fnolImage,
        demoImagesDir: DEMO_IMAGES_DIR,
        demoReportsDir: DEMO_REPORTS_DIR,
      });

      const now = new Date().toISOString();
      createHashChainedEvent(state.auditLogs, {
        propertyId: claim.propertyId,
        ownerId: claim.ownerId,
        actorUid: req.authUser!.uid,
        actorName: req.authUser!.name,
        actorRole: req.authUser!.role,
        participantIds: property.participantIds,
        action: 'INSURANCE_REPORT_GENERATED',
        entityType: 'insurance_claim',
        entityId: claim.id,
        summary: `Generated carrier forensic PDF dossier ${pdf.reportId} (SHA-256 ${pdf.pdfSha256.slice(0, 12)}…) for ${claim.policyNumber}.`,
        serverTimestamp: now,
      });
      persistDemoStore(state);
      res.status(201).json(pdf);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Unable to generate carrier claim dossier PDF.',
      });
    }
  });

  // Live HMAC-SHA256 signed carrier webhook payload preview
  router.get('/v1/insurance/webhook-preview', requireAuthOrDemo, async (req, res) => {
    const rawEvent = String(req.query.event || 'claim.siu_hold');
    const allowed = new Set(['claim.siu_hold', 'claim.fast_track', 'claim.decided']);
    const eventType = (allowed.has(rawEvent) ? rawEvent : 'claim.siu_hold') as
      | 'claim.siu_hold'
      | 'claim.fast_track'
      | 'claim.decided';

    const state = await ensureDemoDatasetLoaded();
    const allowedPropIds = new Set(
      state.properties
        .filter((p) => canAccessWorkspaceProperty(p, req.authUser))
        .map((p) => p.id),
    );
    const claimId = typeof req.query.claimId === 'string' ? req.query.claimId : undefined;
    const scopedClaims = state.insuranceClaims.filter((c) => allowedPropIds.has(c.propertyId));
    const claim =
      (claimId ? scopedClaims.find((c) => c.id === claimId) : undefined) ||
      (eventType === 'claim.siu_hold'
        ? scopedClaims.find((c) => c.verificationSignals?.triageRecommendation === 'siu_fraud_hold')
        : scopedClaims[0]) ||
      scopedClaims[0];

    res.json(buildCarrierWebhookPreview({ eventType, claim }));
  });
}
