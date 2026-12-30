import crypto from 'node:crypto';
import path from 'node:path';
import express from 'express';
import multer from 'multer';
import { z } from 'zod';
import {
  canAccessWorkspaceProperty,
  isAdminAuthUser,
  isWorkspaceStoreUser,
  requireAdminFirebaseAuth,
  requireAuthOrDemo,
  requireFirebaseAuth,
} from '../security/authMiddleware';
import {
  computeSha256,
  createSignedFileUrl,
  readDemoAssetFile,
  readStoredFile,
  sanitizeSegment,
  saveImmutableFile,
  storedFileExists,
  verifySignedFileRequest,
  type StorageKind,
} from '../security/evidenceStore';
import {
  ALLOWED_IMAGE_MIMES,
  GenerateReportSchema,
  MAX_IMAGE_BYTES,
  RunOrchestrationSchema,
  UploadMetadataSchema,
} from '../validators/schemas';
import { decodeImageBuffer } from '../vision/imageCodec';
import { analyzeCaptureQuality } from '../vision/qualityAnalyzer';
import { compareRoomPhotographs } from '../vision/comparisonEngine';
import { getConfiguredGeminiModel } from '../vision/geminiAnalyzer';
import { executeSixSeatInspectionPipeline } from '../agents/sixSeatAgents';
import { generateInspectionPdfReport } from '../reports/pdfGenerator';
import { generateNeutralDisputePdf } from '../reports/sampleReportGenerators';
import { analyzeImageTrust } from '../trust/imageTrustAnalyzer';
import {
  appendServerAuditEvent,
  createHashChainedEvent,
  readServerAuditChain,
  verifyAuditChain,
} from '../trust/auditChain';
import {
  DEMO_ACCOUNTS,
  isDemoModeEnabled,
  issueDemoSessionToken,
  setDemoModeEnabled,
} from '../demo/demoSession';
import {
  DEMO_IMAGES_DIR,
  DEMO_LABEL,
  ensureDemoDatasetLoaded,
  filterDemoWorkspaceForUser,
  persistDemoStore,
  resetDemoDataset,
} from '../demo/demoSeedEngine';
import type { CaptureMethod, InspectionImage } from '../../src/types/domain';
import { registerWedgeBRoutes } from './wedgeBRoutes';
import { registerWedgeDRoutes } from './wedgeDRoutes';
import { registerRentPayoutRoutes } from './rentPayoutRoutes';
import { registerPaymentGatewayRoutes } from './paymentGatewayRoutes';
import { registerSupportRoutes } from './supportRoutes';
import { registerCfoRoutes } from './cfoRoutes';
import { registerSwarmRoutes } from './swarmRoutes';
import { registerAdminAuthRoutes } from './adminAuthRoutes';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_IMAGE_BYTES, files: 1 },
});

const VALID_STORAGE_KINDS = new Set<StorageKind>([
  'evidence',
  'heatmap',
  'report',
  'demo_image',
  'demo_report',
]);

export function createApiRouter(): express.Router {
  const router = express.Router();

  // Lightweight status endpoint (never exposes secrets)
  router.get('/health', (_req, res) => {
    res.json({
      ok: true,
      service: 'proofsnap-2',
      configuredModel: getConfiguredGeminiModel(),
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
      demoModeEnabled: isDemoModeEnabled(),
      serverTime: new Date().toISOString(),
    });
  });

  // ------------------------------------------------------------------
  // DEMO MODE PUBLIC DISCOVERY & SANDBOXED SESSION ISSUER (NO PASSWORDS)
  // ------------------------------------------------------------------
  router.get('/demo/accounts', (_req, res) => {
    res.json({
      demoModeEnabled: isDemoModeEnabled(),
      disclaimer:
        'Fictional demonstration accounts strictly isolated from real user data. Never represents real customers.',
      accounts: isDemoModeEnabled() ? DEMO_ACCOUNTS : [],
    });
  });

  router.post('/demo/session', async (req, res) => {
    const schema = z.object({ uid: z.string().min(1).max(64) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Select a valid fictional demo account.' });
      return;
    }
    try {
      await ensureDemoDatasetLoaded();
      const session = issueDemoSessionToken(parsed.data.uid);
      res.json(session);
    } catch (err) {
      res.status(403).json({
        error: err instanceof Error ? err.message : 'Unable to create demo session.',
      });
    }
  });

  // Admin toggle to enable/disable Demo Mode at runtime
  router.post('/admin/demo-mode', requireAdminFirebaseAuth, (req, res) => {
    const schema = z.object({ enabled: z.boolean() });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Boolean enabled flag required.' });
      return;
    }
    const enabled = setDemoModeEnabled(parsed.data.enabled);
    res.json({ demoModeEnabled: enabled });
  });

  // Safe Demo Mode dataset reset (allowed for Master Admin or Demo Property Manager)
  router.post('/demo/reset', requireAuthOrDemo, async (req, res) => {
    const isAllowed =
      isAdminAuthUser(req.authUser) ||
      (req.authUser?.isDemo && req.authUser?.role === 'property_manager');
    if (!isAllowed) {
      res.status(403).json({ error: 'Only an Administrator or Demo Property Manager can reset demo data.' });
      return;
    }
    try {
      const state = await resetDemoDataset();
      res.json({
        ok: true,
        counts: {
          properties: state.properties.length,
          inspections: state.inspections.length,
          images: state.images.length,
          reports: state.reports.length,
          auditEvents: state.auditLogs.length,
        },
        auditValid: state.auditVerification.valid,
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Demo reset failed.' });
    }
  });

  // ------------------------------------------------------------------
  // SIGNED FILE DELIVERY (PRODUCTION & ISOLATED DEMO ARTIFACTS)
  // ------------------------------------------------------------------
  router.get('/files/:kind', (req, res) => {
    const kind = req.params.kind as StorageKind;
    if (!VALID_STORAGE_KINDS.has(kind)) {
      res.status(400).json({ error: 'Invalid file kind.' });
      return;
    }
    const key = typeof req.query.key === 'string' ? req.query.key : '';
    const exp = typeof req.query.exp === 'string' ? req.query.exp : '';
    const sig = typeof req.query.sig === 'string' ? req.query.sig : '';

    if (!key || !verifySignedFileRequest(kind, key, exp, sig)) {
      res.status(403).json({ error: 'Signed evidence URL is invalid or expired.' });
      return;
    }

    try {
      if (!storedFileExists(kind, key)) {
        res.status(404).json({ error: 'Requested evidence file was not found.' });
        return;
      }
      const buffer = readStoredFile(kind, key);
      const ext = path.extname(key).toLowerCase();
      const contentType =
        ext === '.pdf'
          ? 'application/pdf'
          : ext === '.png'
            ? 'image/png'
            : ext === '.webp'
              ? 'image/webp'
              : 'image/jpeg';

      res.setHeader('Content-Type', contentType);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'private, max-age=3600');
      if (kind === 'report' || kind === 'demo_report') {
        const filename = path.basename(key).replace(/[^a-zA-Z0-9_.-]/g, '_');
        res.setHeader('Content-Disposition', `inline; filename="${filename}"`);
      } else if (req.query.download === '1') {
        const filename = path.basename(key).replace(/[^a-zA-Z0-9_.-]/g, '_');
        res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      }
      res.send(buffer);
    } catch {
      res.status(400).json({ error: 'Invalid file request.' });
    }
  });

  // Re-sign stored evidence/heatmap/report keys for authenticated users
  router.post('/files/resign', requireAuthOrDemo, (req, res) => {
    const schema = z.object({
      kind: z.enum(['evidence', 'heatmap', 'report', 'demo_image', 'demo_report']),
      storageKey: z.string().min(1).max(512),
      ttlSeconds: z.number().int().min(300).max(3600 * 24 * 7).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid resign payload.' });
      return;
    }
    if (req.authUser?.isDemo && !parsed.data.kind.startsWith('demo_')) {
      res.status(403).json({ error: 'Demo sessions cannot sign production evidence keys.' });
      return;
    }
    try {
      if (!storedFileExists(parsed.data.kind, parsed.data.storageKey)) {
        res.status(404).json({ error: 'File not found in evidence store.' });
        return;
      }
      const signed = createSignedFileUrl(
        parsed.data.kind,
        parsed.data.storageKey,
        parsed.data.ttlSeconds ?? 3600 * 24,
      );
      res.json(signed);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to sign URL.' });
    }
  });

  // ------------------------------------------------------------------
  // PROOFSNAP IMAGE TRUST ANALYZER (STANDALONE ON-DEMAND ASSESSMENT)
  // ------------------------------------------------------------------
  router.post('/trust/analyze', requireAuthOrDemo, upload.single('file'), (req, res) => {
    try {
      if (!req.file) {
        res.status(400).json({ error: 'No image file uploaded for trust analysis.' });
        return;
      }
      if (!ALLOWED_IMAGE_MIMES.has(req.file.mimetype)) {
        res.status(400).json({ error: 'Unsupported file type. Upload JPEG or PNG photographs.' });
        return;
      }
      const captureMethod: CaptureMethod =
        req.body.captureMethod === 'in_app_camera' ? 'in_app_camera' : 'imported_photo';
      const includeGpsConsent = req.body.includeGpsConsent === 'true';
      const deviceProvidedTime =
        typeof req.body.clientCapturedAt === 'string' && req.body.clientCapturedAt.trim()
          ? req.body.clientCapturedAt.trim()
          : undefined;
      const serverUploadedAt = new Date().toISOString();
      const assessment = analyzeImageTrust({
        buffer: req.file.buffer,
        mimeType: req.file.mimetype,
        originalFilename: req.file.originalname,
        storageObjectId: `inspect_${crypto.randomBytes(4).toString('hex')}`,
        serverUploadedAt,
        captureMethod,
        deviceProvidedTime,
        includeGpsConsent,
      });
      res.json(assessment);
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Image trust analysis failed.',
      });
    }
  });

  // ------------------------------------------------------------------
  // UPLOAD IMMUTABLE INSPECTION PHOTO + QUALITY + TRUST ANALYZER + AUDIT
  // ------------------------------------------------------------------
  router.post('/evidence/upload', requireAuthOrDemo, upload.single('file'), async (req, res) => {
    try {
      if (!req.file) {
        res.status(400).json({ error: 'No image file uploaded.' });
        return;
      }
      if (!ALLOWED_IMAGE_MIMES.has(req.file.mimetype)) {
        res.status(400).json({ error: 'Unsupported file type. Upload JPEG or PNG photographs.' });
        return;
      }

      const rawMeta = {
        propertyId: req.body.propertyId,
        inspectionId: req.body.inspectionId,
        roomId: req.body.roomId,
        surfaceTag: req.body.surfaceTag,
        viewpointLabel: req.body.viewpointLabel,
        clientCapturedAt: req.body.clientCapturedAt || undefined,
        existingHashes: req.body.existingHashes
          ? JSON.parse(String(req.body.existingHashes))
          : [],
      };
      const meta = UploadMetadataSchema.parse(rawMeta);
      const captureMethod: CaptureMethod =
        req.body.captureMethod === 'in_app_camera' ? 'in_app_camera' : 'imported_photo';
      const deviceInfo =
        typeof req.body.deviceInfo === 'string' ? req.body.deviceInfo.slice(0, 160) : undefined;
      const includeGpsConsent = req.body.includeGpsConsent === 'true';

      // Decode bytes to confirm authentic image structure and dimensions
      const rgba = decodeImageBuffer(req.file.buffer, req.file.mimetype);
      const imageId = `img_${crypto.randomBytes(6).toString('hex')}`;
      const ext = req.file.mimetype === 'image/png' ? 'png' : 'jpg';
      const serverUploadedAt = new Date().toISOString();

      // Isolated storage for Demo/Admin workspace vs Production uploads
      if (isWorkspaceStoreUser(req.authUser)) {
        const state = await ensureDemoDatasetLoaded();
        const property = state.properties.find((p) => p.id === meta.propertyId);
        if (!property || !canAccessWorkspaceProperty(property, req.authUser)) {
          createHashChainedEvent(state.auditLogs, {
            propertyId: meta.propertyId,
            inspectionId: meta.inspectionId,
            ownerId: property?.ownerId || 'unknown',
            actorUid: req.authUser.uid,
            actorName: req.authUser.name,
            actorRole: req.authUser.role,
            participantIds: property?.participantIds || [req.authUser.uid],
            action: 'UNAUTHORIZED_ACCESS_DENIED',
            entityType: 'property',
            entityId: meta.propertyId,
            summary: `Rejected upload attempt by unauthorized user ${req.authUser.email} on ${meta.propertyId}.`,
            serverTimestamp: serverUploadedAt,
          });
          persistDemoStore(state);
          res.status(403).json({ error: 'Access denied: you are not authorized for this property.' });
          return;
        }
        const insp = state.inspections.find((i) => i.id === meta.inspectionId);
        if (insp?.status === 'finalized') {
          res.status(403).json({ error: 'Finalized inspection records are immutable and cannot accept direct edits.' });
          return;
        }

        const storageKey = `${sanitizeSegment(meta.propertyId)}_${sanitizeSegment(meta.inspectionId)}_${imageId}.${ext}`;
        const saved = saveImmutableFile('demo_image', storageKey, req.file.buffer);
        const quality = analyzeCaptureQuality(rgba, saved.sha256, meta.existingHashes || []);
        const trustAssessment = analyzeImageTrust({
          buffer: req.file.buffer,
          mimeType: req.file.mimetype,
          originalFilename: req.file.originalname,
          storageObjectId: storageKey,
          serverUploadedAt,
          captureMethod,
          deviceProvidedTime: meta.clientCapturedAt,
          includeGpsConsent,
          rgba,
        });
        const signed = createSignedFileUrl('demo_image', storageKey, 3600 * 24 * 7);

        const newImage: InspectionImage = {
          id: imageId,
          propertyId: property.id,
          inspectionId: meta.inspectionId,
          roomId: meta.roomId,
          ownerId: property.ownerId,
          uploadedBy: req.authUser.uid,
          uploadedByName: req.authUser.name,
          uploadedByRole: req.authUser.role,
          participantIds: property.participantIds,
          surfaceTag: meta.surfaceTag,
          viewpointLabel: meta.viewpointLabel,
          fileUrl: signed.url,
          storageKey,
          sha256: saved.sha256,
          dHash: quality.dHash,
          mimeType: req.file.mimetype as InspectionImage['mimeType'],
          fileSizeBytes: saved.sizeBytes,
          width: rgba.width,
          height: rgba.height,
          captureMethod,
          deviceInfo,
          clientCapturedAt: trustAssessment.timestamps.claimedCaptureTime || meta.clientCapturedAt,
          serverUploadedAt,
          qualityStatus: quality.qualityStatus,
          qualityScore: quality.qualityScore,
          blurVariance: quality.blurVariance,
          brightnessMean: quality.brightnessMean,
          qualityNotes: quality.qualityNotes,
          isDuplicate: quality.isDuplicate,
          trustAssessment,
          version: 1,
          isDemo: true,
          demoLabel: DEMO_LABEL,
          createdAt: serverUploadedAt,
        };

        state.images.push(newImage);
        createHashChainedEvent(state.auditLogs, {
          propertyId: property.id,
          inspectionId: meta.inspectionId,
          evidenceId: imageId,
          ownerId: property.ownerId,
          actorUid: req.authUser.uid,
          actorName: req.authUser.name,
          actorRole: req.authUser.role,
          participantIds: property.participantIds,
          action: 'IMAGE_UPLOAD',
          entityType: 'inspection_image',
          entityId: imageId,
          summary: `Uploaded ${captureMethod === 'in_app_camera' ? 'In-App Camera' : 'Imported'} photo ${imageId} (${meta.surfaceTag}); Trust=${trustAssessment.category}.`,
          serverTimestamp: serverUploadedAt,
        });
        persistDemoStore(state);
        res.status(201).json(newImage);
        return;
      }

      // Production upload path (strictly stored under data/evidence/)
      const storageKey = `${sanitizeSegment(meta.propertyId)}/${sanitizeSegment(meta.inspectionId)}/${imageId}.${ext}`;
      const saved = saveImmutableFile('evidence', storageKey, req.file.buffer);
      const quality = analyzeCaptureQuality(rgba, saved.sha256, meta.existingHashes || []);
      const trustAssessment = analyzeImageTrust({
        buffer: req.file.buffer,
        mimeType: req.file.mimetype,
        originalFilename: req.file.originalname,
        storageObjectId: storageKey,
        serverUploadedAt,
        captureMethod,
        deviceProvidedTime: meta.clientCapturedAt,
        includeGpsConsent,
        rgba,
      });
      const signed = createSignedFileUrl('evidence', storageKey, 3600 * 24 * 7);

      appendServerAuditEvent('production', {
        propertyId: meta.propertyId,
        inspectionId: meta.inspectionId,
        evidenceId: imageId,
        ownerId: req.authUser!.uid,
        actorUid: req.authUser!.uid,
        actorName: req.authUser!.name || req.authUser!.email,
        participantIds: [req.authUser!.uid],
        action: 'IMAGE_UPLOAD',
        entityType: 'inspection_image',
        entityId: imageId,
        summary: `Uploaded ${captureMethod === 'in_app_camera' ? 'In-App Camera' : 'Imported'} photo ${imageId} (${meta.surfaceTag}); SHA-256 ${saved.sha256.slice(0, 12)}...; Trust=${trustAssessment.category}.`,
        serverTimestamp: serverUploadedAt,
      });

      res.status(201).json({
        id: imageId,
        storageKey,
        fileUrl: signed.url,
        sha256: saved.sha256,
        dHash: quality.dHash,
        mimeType: req.file.mimetype,
        fileSizeBytes: saved.sizeBytes,
        width: rgba.width,
        height: rgba.height,
        captureMethod,
        deviceInfo,
        clientCapturedAt: trustAssessment.timestamps.claimedCaptureTime || meta.clientCapturedAt,
        serverUploadedAt,
        qualityStatus: quality.qualityStatus,
        qualityScore: quality.qualityScore,
        blurVariance: quality.blurVariance,
        brightnessMean: quality.brightnessMean,
        qualityNotes: quality.qualityNotes,
        isDuplicate: quality.isDuplicate,
        trustAssessment,
        version: 1,
      });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Image upload validation failed.',
      });
    }
  });

  // ------------------------------------------------------------------
  // VERSIONED IMAGE REPLACEMENT (NEVER OVERWRITES ORIGINAL)
  // ------------------------------------------------------------------
  router.post(
    '/evidence/:imageId/replace',
    requireAuthOrDemo,
    upload.single('file'),
    async (req, res) => {
      try {
        if (!req.file) {
          res.status(400).json({ error: 'Replacement image file is required.' });
          return;
        }
        if (!ALLOWED_IMAGE_MIMES.has(req.file.mimetype)) {
          res.status(400).json({ error: 'Unsupported file type. Upload JPEG or PNG photographs.' });
          return;
        }
        const reason = typeof req.body.reason === 'string' ? req.body.reason.trim() : '';
        if (reason.length < 5) {
          res.status(400).json({ error: 'A clear replacement reason (min 5 characters) is required.' });
          return;
        }

        const originalImageId = sanitizeSegment(String(req.params.imageId || ''));
        const captureMethod: CaptureMethod =
          req.body.captureMethod === 'in_app_camera' ? 'in_app_camera' : 'imported_photo';
        const serverUploadedAt = new Date().toISOString();
        const rgba = decodeImageBuffer(req.file.buffer, req.file.mimetype);
        const newImageId = `img_v_${crypto.randomBytes(5).toString('hex')}`;
        const ext = req.file.mimetype === 'image/png' ? 'png' : 'jpg';

        if (isWorkspaceStoreUser(req.authUser)) {
          const state = await ensureDemoDatasetLoaded();
          const original = state.images.find((im) => im.id === originalImageId);
          if (!original) {
            res.status(404).json({ error: 'Original evidence photograph not found.' });
            return;
          }
          const property = state.properties.find((p) => p.id === original.propertyId);
          if (!property || !canAccessWorkspaceProperty(property, req.authUser)) {
            res.status(403).json({ error: 'Access denied for this property.' });
            return;
          }

          const newVersion = (original.version ?? 1) + 1;
          const storageKey = `${sanitizeSegment(property.id)}_${sanitizeSegment(original.inspectionId)}_${newImageId}.${ext}`;
          const saved = saveImmutableFile('demo_image', storageKey, req.file.buffer);
          const quality = analyzeCaptureQuality(rgba, saved.sha256, [original.sha256]);
          const trustAssessment = analyzeImageTrust({
            buffer: req.file.buffer,
            mimeType: req.file.mimetype,
            originalFilename: req.file.originalname,
            storageObjectId: storageKey,
            serverUploadedAt,
            captureMethod,
            rgba,
          });
          const signed = createSignedFileUrl('demo_image', storageKey, 3600 * 24 * 7);

          const replacementRecord: InspectionImage = {
            ...original,
            id: newImageId,
            uploadedBy: req.authUser.uid,
            uploadedByName: req.authUser.name,
            uploadedByRole: req.authUser.role,
            fileUrl: signed.url,
            storageKey,
            sha256: saved.sha256,
            dHash: quality.dHash,
            mimeType: req.file.mimetype as InspectionImage['mimeType'],
            fileSizeBytes: saved.sizeBytes,
            width: rgba.width,
            height: rgba.height,
            captureMethod,
            clientCapturedAt: trustAssessment.timestamps.claimedCaptureTime,
            serverUploadedAt,
            qualityStatus: quality.qualityStatus,
            qualityScore: quality.qualityScore,
            blurVariance: quality.blurVariance,
            brightnessMean: quality.brightnessMean,
            qualityNotes: quality.qualityNotes,
            isDuplicate: quality.isDuplicate,
            trustAssessment,
            version: newVersion,
            parentImageId: original.id,
            supersededByImageId: undefined,
            replacementReason: reason,
            createdAt: serverUploadedAt,
          };

          // Preserve original intact and link it to the new version
          original.supersededByImageId = newImageId;
          state.images.push(replacementRecord);

          const auditEvent = createHashChainedEvent(state.auditLogs, {
            propertyId: property.id,
            inspectionId: original.inspectionId,
            evidenceId: newImageId,
            ownerId: property.ownerId,
            actorUid: req.authUser.uid,
            actorName: req.authUser.name,
            actorRole: req.authUser.role,
            participantIds: property.participantIds,
            action: 'IMAGE_REPLACEMENT_VERSIONED',
            entityType: 'inspection_image',
            entityId: newImageId,
            summary: `Created evidence version v${newVersion} (${newImageId}) superseding ${original.id} (original preserved). Reason: ${reason}`,
            serverTimestamp: serverUploadedAt,
          });
          persistDemoStore(state);

          res.status(201).json({
            originalPreserved: true,
            originalImageId: original.id,
            replacement: replacementRecord,
            auditEvent,
          });
          return;
        }

        // Production versioned replacement
        const propertyId = sanitizeSegment(String(req.body.propertyId || ''));
        const inspectionId = sanitizeSegment(String(req.body.inspectionId || ''));
        const prevVersion = Number(req.body.previousVersion) || 1;
        const newVersion = prevVersion + 1;
        const storageKey = `${propertyId}/${inspectionId}/${newImageId}.${ext}`;
        const saved = saveImmutableFile('evidence', storageKey, req.file.buffer);
        const quality = analyzeCaptureQuality(rgba, saved.sha256);
        const trustAssessment = analyzeImageTrust({
          buffer: req.file.buffer,
          mimeType: req.file.mimetype,
          originalFilename: req.file.originalname,
          storageObjectId: storageKey,
          serverUploadedAt,
          captureMethod,
          rgba,
        });
        const signed = createSignedFileUrl('evidence', storageKey, 3600 * 24 * 7);

        const auditEvent = appendServerAuditEvent('production', {
          propertyId,
          inspectionId,
          evidenceId: newImageId,
          ownerId: req.authUser!.uid,
          actorUid: req.authUser!.uid,
          actorName: req.authUser!.name || req.authUser!.email,
          participantIds: [req.authUser!.uid],
          action: 'IMAGE_REPLACEMENT_VERSIONED',
          entityType: 'inspection_image',
          entityId: newImageId,
          summary: `Created evidence version v${newVersion} (${newImageId}) superseding ${originalImageId} (original preserved). Reason: ${reason}`,
          serverTimestamp: serverUploadedAt,
        });

        res.status(201).json({
          originalPreserved: true,
          originalImageId,
          replacement: {
            id: newImageId,
            storageKey,
            fileUrl: signed.url,
            sha256: saved.sha256,
            dHash: quality.dHash,
            mimeType: req.file.mimetype,
            fileSizeBytes: saved.sizeBytes,
            width: rgba.width,
            height: rgba.height,
            captureMethod,
            serverUploadedAt,
            qualityStatus: quality.qualityStatus,
            qualityScore: quality.qualityScore,
            qualityNotes: quality.qualityNotes,
            isDuplicate: quality.isDuplicate,
            trustAssessment,
            version: newVersion,
            parentImageId: originalImageId,
            replacementReason: reason,
          },
          auditEvent,
        });
      } catch (err) {
        res.status(400).json({
          error: err instanceof Error ? err.message : 'Versioned replacement failed.',
        });
      }
    },
  );

  // ------------------------------------------------------------------
  // ORIGINAL EVIDENCE DELETION PROTECTION (ALWAYS REJECTED + AUDITED)
  // ------------------------------------------------------------------
  router.delete('/evidence/:imageId', requireAuthOrDemo, async (req, res) => {
    const imageId = String(req.params.imageId || '').slice(0, 128);
    const serverTimestamp = new Date().toISOString();

    if (req.authUser?.isDemo) {
      const state = await ensureDemoDatasetLoaded();
      const target = state.images.find((im) => im.id === imageId);
      const property = target ? state.properties.find((p) => p.id === target.propertyId) : undefined;
      const auditEvent = createHashChainedEvent(state.auditLogs, {
        propertyId: target?.propertyId || 'UNKNOWN',
        inspectionId: target?.inspectionId,
        evidenceId: imageId,
        ownerId: property?.ownerId || 'unknown',
        actorUid: req.authUser.uid,
        actorName: req.authUser.name,
        actorRole: req.authUser.role,
        participantIds: property?.participantIds || [req.authUser.uid],
        action: 'IMAGE_DELETE_REJECTED',
        entityType: 'inspection_image',
        entityId: imageId,
        summary: `Blocked deletion attempt on original evidence ${imageId} by ${req.authUser.name} (${req.authUser.role}). Original file remains preserved.`,
        serverTimestamp,
      });
      persistDemoStore(state);
      res.status(403).json({
        error:
          'Original inspection evidence cannot be deleted. To correct a photograph, upload a new versioned replacement with a documented reason.',
        auditEvent,
      });
      return;
    }

    const propertyId = typeof req.query.propertyId === 'string' ? req.query.propertyId : 'UNKNOWN';
    const inspectionId = typeof req.query.inspectionId === 'string' ? req.query.inspectionId : undefined;
    const auditEvent = appendServerAuditEvent('production', {
      propertyId,
      inspectionId,
      evidenceId: imageId,
      ownerId: req.authUser!.uid,
      actorUid: req.authUser!.uid,
      actorName: req.authUser!.name || req.authUser!.email,
      participantIds: [req.authUser!.uid],
      action: 'IMAGE_DELETE_REJECTED',
      entityType: 'inspection_image',
      entityId: imageId,
      summary: `Blocked deletion attempt on original evidence ${imageId} by ${req.authUser!.email}.`,
      serverTimestamp,
    });
    res.status(403).json({
      error:
        'Original inspection evidence cannot be deleted. To correct a photograph, upload a new versioned replacement with a documented reason.',
      auditEvent,
    });
  });

  // ------------------------------------------------------------------
  // COMPARE ANY TWO HISTORICAL IMAGES ON DEMAND (EVIDENCE TIMELINE)
  // ------------------------------------------------------------------
  router.post('/compare/pair', requireAuthOrDemo, async (req, res) => {
    const schema = z.object({
      baselineStorageKey: z.string().min(1).max(512),
      currentStorageKey: z.string().min(1).max(512),
      baselineMimeType: z.string().default('image/jpeg'),
      currentMimeType: z.string().default('image/jpeg'),
      isDemo: z.boolean().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid image pair comparison payload.' });
      return;
    }
    try {
      const useDemoStore = Boolean(req.authUser?.isDemo || parsed.data.isDemo);
      const readKind: StorageKind = useDemoStore ? 'demo_image' : 'evidence';
      const heatKind: StorageKind = useDemoStore ? 'demo_image' : 'heatmap';

      if (
        !storedFileExists(readKind, parsed.data.baselineStorageKey) ||
        !storedFileExists(readKind, parsed.data.currentStorageKey)
      ) {
        res.status(404).json({ error: 'One or both historical photographs could not be located.' });
        return;
      }
      const baseBuf = readStoredFile(readKind, parsed.data.baselineStorageKey);
      const currBuf = readStoredFile(readKind, parsed.data.currentStorageKey);
      const baseRgba = decodeImageBuffer(baseBuf, parsed.data.baselineMimeType);
      const currRgba = decodeImageBuffer(currBuf, parsed.data.currentMimeType);

      const cv = compareRoomPhotographs(baseRgba, currRgba);
      const tForensic = performance.now();
      const currTrust = analyzeImageTrust({
        buffer: currBuf,
        mimeType: parsed.data.currentMimeType,
        originalFilename: parsed.data.currentStorageKey,
        storageObjectId: parsed.data.currentStorageKey,
        serverUploadedAt: new Date().toISOString(),
        captureMethod: 'imported_photo',
      });
      const aiScore = currTrust.aiGenerationIndicators.aiSynthesisScore ?? 0;
      const forensicAgent = {
        id: 'forensic_integrity_gate' as const,
        name: 'Forensic AI-Synthesis & Tamper Gate',
        status:
          currTrust.category === 'INDICATORS_DETECTED' ||
          currTrust.category === 'MANUAL_REVIEW_REQUIRED'
            ? ('warning' as const)
            : ('completed' as const),
        durationMs: Number((performance.now() - tForensic).toFixed(2)),
        metricSummary: `Trust=${currTrust.category} · AI-index=${aiScore.toFixed(2)}`,
        detail: currTrust.summary,
      };
      const heatKey = useDemoStore
        ? `pair_heat_${crypto.randomBytes(5).toString('hex')}.png`
        : `ad_hoc/pair_heat_${crypto.randomBytes(5).toString('hex')}.png`;
      saveImmutableFile(heatKind, heatKey, cv.heatmapPng);
      const signedHeat = createSignedFileUrl(heatKind, heatKey, 3600 * 24);

      res.json({
        ssimScore: cv.ssimScore,
        alignmentStatus: cv.alignmentStatus,
        shiftX: cv.shiftX,
        shiftY: cv.shiftY,
        lightingDelta: cv.lightingDelta,
        regions: cv.regions,
        summaryNote: cv.summaryNote,
        heatmapUrl: signedHeat.url,
        cvSubAgents: [...cv.cvSubAgents, forensicAgent],
      });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Unable to compare historical image pair.',
      });
    }
  });

  // ------------------------------------------------------------------
  // DEMO WORKSPACE AUTHORIZED READ & COLLABORATION ROUTES
  // ------------------------------------------------------------------
  router.get('/demo/workspace', requireAuthOrDemo, async (req, res) => {
    if (!isWorkspaceStoreUser(req.authUser)) {
      res.status(403).json({ error: 'Workspace endpoint requires an active Admin or Demo Mode session.' });
      return;
    }
    const state = await ensureDemoDatasetLoaded();
    res.json(filterDemoWorkspaceForUser(state, req.authUser!.uid, isAdminAuthUser(req.authUser)));
  });

  // Strict per-property access check (returns 403 + logs audit event when unauthorized)
  router.get('/demo/properties/:propertyId', requireAuthOrDemo, async (req, res) => {
    if (!isWorkspaceStoreUser(req.authUser)) {
      res.status(403).json({ error: 'Demo or Admin session required.' });
      return;
    }
    const state = await ensureDemoDatasetLoaded();
    const property = state.properties.find((p) => p.id === req.params.propertyId);
    if (!property) {
      res.status(404).json({ error: 'Property not found.' });
      return;
    }
    if (!canAccessWorkspaceProperty(property, req.authUser)) {
      const auditEvent = createHashChainedEvent(state.auditLogs, {
        propertyId: property.id,
        ownerId: property.ownerId,
        actorUid: req.authUser.uid,
        actorName: req.authUser.name,
        actorRole: req.authUser.role,
        participantIds: property.participantIds,
        action: 'UNAUTHORIZED_ACCESS_DENIED',
        entityType: 'property',
        entityId: property.id,
        summary: `Denied unauthorized property access by ${req.authUser.name} (${req.authUser.email}) to ${property.name} (${property.id}).`,
      });
      persistDemoStore(state);
      res.status(403).json({
        error: 'Access denied: you are not an authorized party on this property.',
        auditEvent,
      });
      return;
    }
    res.json(property);
  });

  // Demo comment creation
  router.post('/demo/comments', requireAuthOrDemo, async (req, res) => {
    if (!isWorkspaceStoreUser(req.authUser)) {
      res.status(403).json({ error: 'Demo or Admin session required.' });
      return;
    }
    const schema = z.object({
      propertyId: z.string().min(1).max(64),
      inspectionId: z.string().min(1).max(64),
      findingId: z.string().max(64).optional(),
      body: z.string().min(1).max(2000),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid comment payload.' });
      return;
    }
    const state = await ensureDemoDatasetLoaded();
    const property = state.properties.find((p) => p.id === parsed.data.propertyId);
    if (!canAccessWorkspaceProperty(property, req.authUser) || !property) {
      res.status(403).json({ error: 'Access denied for this property.' });
      return;
    }
    const now = new Date().toISOString();
    const comment = {
      id: `CMT-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
      propertyId: property.id,
      inspectionId: parsed.data.inspectionId,
      findingId: parsed.data.findingId,
      ownerId: property.ownerId,
      authorId: req.authUser!.uid,
      authorName: req.authUser!.name || req.authUser!.email,
      authorRole: req.authUser!.role || 'tenant',
      participantIds: property.participantIds,
      body: parsed.data.body.trim(),
      createdAt: now,
    };
    state.comments.push(comment);
    createHashChainedEvent(state.auditLogs, {
      propertyId: property.id,
      inspectionId: parsed.data.inspectionId,
      ownerId: property.ownerId,
      actorUid: req.authUser!.uid,
      actorName: req.authUser!.name,
      actorRole: req.authUser!.role,
      participantIds: property.participantIds,
      action: 'COMMENT_ADDED',
      entityType: 'comment',
      entityId: comment.id,
      summary: `${comment.authorName} (${comment.authorRole}) posted a comment on ${parsed.data.inspectionId}.`,
      serverTimestamp: now,
    });
    persistDemoStore(state);
    res.status(201).json(comment);
  });

  // Demo dispute creation
  router.post('/demo/disputes', requireAuthOrDemo, async (req, res) => {
    if (!isWorkspaceStoreUser(req.authUser)) {
      res.status(403).json({ error: 'Demo or Admin session required.' });
      return;
    }
    const schema = z.object({
      propertyId: z.string().min(1).max(64),
      inspectionId: z.string().min(1).max(64),
      findingId: z.string().min(1).max(64),
      reason: z.string().min(5).max(2000),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Dispute reason must be at least 5 characters.' });
      return;
    }
    const state = await ensureDemoDatasetLoaded();
    const property = state.properties.find((p) => p.id === parsed.data.propertyId);
    if (!canAccessWorkspaceProperty(property, req.authUser) || !property) {
      res.status(403).json({ error: 'Access denied for this property.' });
      return;
    }
    const now = new Date().toISOString();
    const dispute = {
      id: `DISP-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
      propertyId: property.id,
      inspectionId: parsed.data.inspectionId,
      findingId: parsed.data.findingId,
      ownerId: property.ownerId,
      raisedBy: req.authUser.uid,
      raisedByName: req.authUser.name || req.authUser.email,
      raisedByRole: req.authUser.role || 'tenant',
      participantIds: property.participantIds,
      reason: parsed.data.reason.trim(),
      status: 'open' as const,
      manualReviewRequested: false,
      createdAt: now,
      updatedAt: now,
    };
    state.disputes.push(dispute);
    const finding = state.findings.find((f) => f.id === parsed.data.findingId);
    if (finding) finding.reviewStatus = 'disputed';

    createHashChainedEvent(state.auditLogs, {
      propertyId: property.id,
      inspectionId: parsed.data.inspectionId,
      ownerId: property.ownerId,
      actorUid: req.authUser.uid,
      actorName: req.authUser.name,
      actorRole: req.authUser.role,
      participantIds: property.participantIds,
      action: 'DISPUTE_CREATED',
      entityType: 'dispute',
      entityId: dispute.id,
      summary: `${dispute.raisedByName} raised dispute ${dispute.id} on finding ${parsed.data.findingId}.`,
      serverTimestamp: now,
    });
    persistDemoStore(state);
    res.status(201).json(dispute);
  });

  // Demo manual review request & resolution on disputes
  router.post('/demo/disputes/:disputeId/manual-review', requireAuthOrDemo, async (req, res) => {
    if (!isWorkspaceStoreUser(req.authUser)) {
      res.status(403).json({ error: 'Demo or Admin session required.' });
      return;
    }
    const state = await ensureDemoDatasetLoaded();
    const dispute = state.disputes.find((d) => d.id === req.params.disputeId);
    if (!dispute) {
      res.status(404).json({ error: 'Dispute not found.' });
      return;
    }
    if (!canAccessWorkspaceProperty(dispute, req.authUser)) {
      res.status(403).json({ error: 'Access denied.' });
      return;
    }
    const now = new Date().toISOString();
    dispute.manualReviewRequested = true;
    dispute.manualReviewRequestedBy = req.authUser!.uid;
    if (dispute.status === 'open') dispute.status = 'under_review';
    dispute.updatedAt = now;

    createHashChainedEvent(state.auditLogs, {
      propertyId: dispute.propertyId,
      inspectionId: dispute.inspectionId,
      ownerId: dispute.ownerId,
      actorUid: req.authUser!.uid,
      actorName: req.authUser!.name,
      actorRole: req.authUser!.role,
      participantIds: dispute.participantIds,
      action: 'DISPUTE_UPDATED',
      entityType: 'dispute',
      entityId: dispute.id,
      summary: `${req.authUser!.name} requested neutral manual review on dispute ${dispute.id}.`,
      serverTimestamp: now,
    });
    persistDemoStore(state);
    res.json(dispute);
  });

  router.post('/demo/disputes/:disputeId/resolve', requireAuthOrDemo, async (req, res) => {
    if (!isWorkspaceStoreUser(req.authUser)) {
      res.status(403).json({ error: 'Demo or Admin session required.' });
      return;
    }
    const schema = z.object({ resolutionNote: z.string().min(3).max(2000) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Resolution note required.' });
      return;
    }
    const state = await ensureDemoDatasetLoaded();
    const dispute = state.disputes.find((d) => d.id === req.params.disputeId);
    if (!dispute || !canAccessWorkspaceProperty(dispute, req.authUser)) {
      res.status(403).json({ error: 'Access denied or dispute not found.' });
      return;
    }
    const now = new Date().toISOString();
    dispute.status = 'resolved';
    dispute.resolutionNote = parsed.data.resolutionNote.trim();
    dispute.resolvedBy = req.authUser!.uid;
    dispute.updatedAt = now;

    createHashChainedEvent(state.auditLogs, {
      propertyId: dispute.propertyId,
      inspectionId: dispute.inspectionId,
      ownerId: dispute.ownerId,
      actorUid: req.authUser!.uid,
      actorName: req.authUser!.name,
      actorRole: req.authUser!.role,
      participantIds: dispute.participantIds,
      action: 'HUMAN_REVIEW',
      entityType: 'dispute',
      entityId: dispute.id,
      summary: `${req.authUser!.name} recorded resolution on dispute ${dispute.id}.`,
      serverTimestamp: now,
    });
    persistDemoStore(state);
    res.json(dispute);
  });

  // Generate Neutral Dispute Evidence PDF Report on demand
  router.post('/demo/disputes/:disputeId/report', requireAuthOrDemo, async (req, res) => {
    if (!isWorkspaceStoreUser(req.authUser)) {
      res.status(403).json({ error: 'Demo or Admin session required.' });
      return;
    }
    const state = await ensureDemoDatasetLoaded();
    const dispute = state.disputes.find((d) => d.id === req.params.disputeId);
    if (!dispute || !canAccessWorkspaceProperty(dispute, req.authUser)) {
      res.status(403).json({ error: 'Access denied or dispute not found.' });
      return;
    }
    const property = state.properties.find((p) => p.id === dispute.propertyId)!;
    const inspection = state.inspections.find((i) => i.id === dispute.inspectionId)!;
    const finding = state.findings.find((f) => f.id === dispute.findingId)!;
    const baselineImage = finding.baselineImageId
      ? state.images.find((im) => im.id === finding.baselineImageId)
      : undefined;
    const currentImage = state.images.find((im) => im.id === finding.currentImageId);
    const relComments = state.comments.filter((c) => c.inspectionId === dispute.inspectionId);

    const generated = await generateNeutralDisputePdf({
      property,
      inspection,
      finding,
      dispute,
      baselineImage,
      currentImage,
      comments: relComments,
      isDemo: true,
      demoImagesDir: DEMO_IMAGES_DIR,
    });

    const now = new Date().toISOString();
    const reportRecord = {
      id: generated.reportId,
      propertyId: property.id,
      inspectionId: inspection.id,
      ownerId: property.ownerId,
      generatedBy: req.authUser!.uid,
      participantIds: property.participantIds,
      title: `Neutral Dispute Report — ${property.name} (${finding.surface})`,
      reportType: 'dispute_report',
      verificationStatus: 'flagged' as const,
      pdfSha256: generated.pdfSha256,
      downloadUrl: generated.downloadUrl,
      shareExpiresAt: generated.shareExpiresAt,
      unresolvedCount: dispute.status === 'resolved' ? 0 : 1,
      isDemo: true,
      demoLabel: 'DEMONSTRATION DATA - NOT A REAL INSPECTION',
      createdAt: now,
    };
    state.reports.unshift(reportRecord);
    createHashChainedEvent(state.auditLogs, {
      propertyId: property.id,
      inspectionId: inspection.id,
      ownerId: property.ownerId,
      actorUid: req.authUser!.uid,
      actorName: req.authUser!.name,
      actorRole: req.authUser!.role,
      participantIds: property.participantIds,
      action: 'REPORT_GENERATED',
      entityType: 'report',
      entityId: reportRecord.id,
      summary: `Generated Neutral Dispute Evidence PDF (${reportRecord.id}) including ${relComments.length} comments and both parties' evidence.`,
      serverTimestamp: now,
    });
    persistDemoStore(state);
    res.status(201).json(reportRecord);
  });

  // Demo finding review update
  router.post('/demo/findings/:findingId/review', requireAuthOrDemo, async (req, res) => {
    if (!isWorkspaceStoreUser(req.authUser)) {
      res.status(403).json({ error: 'Demo or Admin session required.' });
      return;
    }
    const schema = z.object({ reviewStatus: z.enum(['accepted', 'disputed', 'resolved']) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid review status.' });
      return;
    }
    const state = await ensureDemoDatasetLoaded();
    const finding = state.findings.find((f) => f.id === req.params.findingId);
    if (!finding || !canAccessWorkspaceProperty(finding, req.authUser)) {
      res.status(403).json({ error: 'Access denied or finding not found.' });
      return;
    }
    const now = new Date().toISOString();
    finding.reviewStatus = parsed.data.reviewStatus;
    finding.reviewedBy = req.authUser!.uid;
    finding.updatedAt = now;
    createHashChainedEvent(state.auditLogs, {
      propertyId: finding.propertyId,
      inspectionId: finding.inspectionId,
      ownerId: finding.ownerId,
      actorUid: req.authUser!.uid,
      actorName: req.authUser!.name,
      actorRole: req.authUser!.role,
      participantIds: finding.participantIds,
      action: 'HUMAN_REVIEW',
      entityType: 'visual_finding',
      entityId: finding.id,
      summary: `${req.authUser!.name} marked finding ${finding.id} as ${parsed.data.reviewStatus.toUpperCase()}.`,
      serverTimestamp: now,
    });
    persistDemoStore(state);
    res.json(finding);
  });

  // Hash-Chain Verification Endpoint (Admin, Demo, or Production)
  router.get('/audit/verify', requireAuthOrDemo, async (req, res) => {
    if (isWorkspaceStoreUser(req.authUser)) {
      const state = await ensureDemoDatasetLoaded();
      const filtered = filterDemoWorkspaceForUser(state, req.authUser!.uid, isAdminAuthUser(req.authUser));
      res.json({
        scope: isAdminAuthUser(req.authUser) ? 'production' : 'demo',
        verification: verifyAuditChain(state.auditLogs),
        events: filtered.auditLogs,
      });
      return;
    }
    const chain = readServerAuditChain('production');
    res.json({
      scope: 'production',
      verification: verifyAuditChain(chain),
      events: chain.filter((e) => e.actorUid === req.authUser!.uid),
    });
  });

  // ------------------------------------------------------------------
  // EXISTING PRODUCTION ROUTES (PRESERVED 100% COMPATIBLE)
  // ------------------------------------------------------------------
  router.post('/evidence/seed-demo-assets', requireFirebaseAuth, (req, res) => {
    const schema = z.object({
      propertyId: z.string().regex(/^[a-zA-Z0-9_-]{1,128}$/),
      moveInInspectionId: z.string().regex(/^[a-zA-Z0-9_-]{1,128}$/),
      moveOutInspectionId: z.string().regex(/^[a-zA-Z0-9_-]{1,128}$/),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid demo seed parameters.' });
      return;
    }

    try {
      const { propertyId, moveInInspectionId, moveOutInspectionId } = parsed.data;
      const demoSpecs = [
        {
          key: 'living_before',
          asset: 'demo_living_before_1797846253877.jpg',
          inspectionId: moveInInspectionId,
          surfaceTag: 'Walls & Flooring',
          viewpointLabel: 'Main Living Room — Wide Eye-Level',
        },
        {
          key: 'living_after',
          asset: 'demo_living_after_aligned_1798102211257.jpg',
          inspectionId: moveOutInspectionId,
          surfaceTag: 'Walls & Flooring',
          viewpointLabel: 'Main Living Room — Wide Eye-Level',
        },
        {
          key: 'kitchen_before',
          asset: 'demo_kitchen_before_1797846254390.jpg',
          inspectionId: moveInInspectionId,
          surfaceTag: 'Ceiling, Sink & Cabinets',
          viewpointLabel: 'Kitchen Countertop & Ceiling — Wide',
        },
        {
          key: 'kitchen_after',
          asset: 'demo_kitchen_after_aligned_1798102212936.jpg',
          inspectionId: moveOutInspectionId,
          surfaceTag: 'Ceiling, Sink & Cabinets',
          viewpointLabel: 'Kitchen Countertop & Ceiling — Wide',
        },
        {
          key: 'bedroom_before',
          asset: 'demo_bedroom_before_aligned_1798102213463.jpg',
          inspectionId: moveInInspectionId,
          surfaceTag: 'Walls, Flooring & Inventory',
          viewpointLabel: 'Master Bedroom — Entry Viewpoint',
        },
      ] as const;

      const uploaded: Record<string, unknown> = {};
      const decodedMap: Record<string, ReturnType<typeof decodeImageBuffer>> = {};

      for (const spec of demoSpecs) {
        const buf = readDemoAssetFile(spec.asset);
        const rgba = decodeImageBuffer(buf, 'image/jpeg');
        decodedMap[spec.key] = rgba;
        const imageId = `img_demo_${spec.key}_${crypto.randomBytes(3).toString('hex')}`;
        const storageKey = `${propertyId}/${spec.inspectionId}/${imageId}.jpg`;
        const saved = saveImmutableFile('evidence', storageKey, buf);
        const quality = analyzeCaptureQuality(rgba, saved.sha256);
        const signed = createSignedFileUrl('evidence', storageKey, 3600 * 24 * 7);
        const now = new Date().toISOString();
        const trustAssessment = analyzeImageTrust({
          buffer: buf,
          mimeType: 'image/jpeg',
          originalFilename: spec.asset,
          storageObjectId: storageKey,
          serverUploadedAt: now,
          captureMethod: 'imported_photo',
          rgba,
        });

        uploaded[spec.key] = {
          id: imageId,
          storageKey,
          fileUrl: signed.url,
          sha256: saved.sha256,
          dHash: quality.dHash,
          mimeType: 'image/jpeg',
          fileSizeBytes: saved.sizeBytes,
          width: rgba.width,
          height: rgba.height,
          serverUploadedAt: now,
          qualityStatus: quality.qualityStatus,
          qualityScore: quality.qualityScore,
          blurVariance: quality.blurVariance,
          brightnessMean: quality.brightnessMean,
          qualityNotes: quality.qualityNotes,
          isDuplicate: false,
          surfaceTag: spec.surfaceTag,
          viewpointLabel: spec.viewpointLabel,
          trustAssessment,
        };
      }

      const livingCv = compareRoomPhotographs(decodedMap.living_before, decodedMap.living_after);
      const livingAfterId = (uploaded.living_after as { id: string }).id;
      const livingHeatKey = `${propertyId}/${moveOutInspectionId}/heatmap_${livingAfterId}.png`;
      saveImmutableFile('heatmap', livingHeatKey, livingCv.heatmapPng);
      const livingHeatUrl = createSignedFileUrl('heatmap', livingHeatKey, 3600 * 24 * 7).url;

      const kitchenCv = compareRoomPhotographs(decodedMap.kitchen_before, decodedMap.kitchen_after);
      const kitchenAfterId = (uploaded.kitchen_after as { id: string }).id;
      const kitchenHeatKey = `${propertyId}/${moveOutInspectionId}/heatmap_${kitchenAfterId}.png`;
      saveImmutableFile('heatmap', kitchenHeatKey, kitchenCv.heatmapPng);
      const kitchenHeatUrl = createSignedFileUrl('heatmap', kitchenHeatKey, 3600 * 24 * 7).url;

      res.json({
        images: uploaded,
        comparisons: {
          living: {
            ssimScore: livingCv.ssimScore,
            alignmentStatus: livingCv.alignmentStatus,
            regions: livingCv.regions,
            heatmapUrl: livingHeatUrl,
            heatmapStorageKey: livingHeatKey,
            summaryNote: livingCv.summaryNote,
            cvSubAgents: livingCv.cvSubAgents,
          },
          kitchen: {
            ssimScore: kitchenCv.ssimScore,
            alignmentStatus: kitchenCv.alignmentStatus,
            regions: kitchenCv.regions,
            heatmapUrl: kitchenHeatUrl,
            heatmapStorageKey: kitchenHeatKey,
            summaryNote: kitchenCv.summaryNote,
            cvSubAgents: kitchenCv.cvSubAgents,
          },
        },
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to initialize demo evidence assets.',
      });
    }
  });

  // Execute the Six-Seat Runtime Inspection Orchestration Pipeline (CV + Server-Side Gemini)
  router.post('/inspections/analyze', requireAuthOrDemo, async (req, res) => {
    const parsed = RunOrchestrationSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: 'Invalid orchestration request payload.',
        details: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`),
      });
      return;
    }

    try {
      const result = await executeSixSeatInspectionPipeline(parsed.data);
      res.json(result);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Six-seat inspection analysis failed.',
      });
    }
  });

  // Compute canonical SHA-256 sealed evidence manifest hash
  router.post('/evidence/seal-manifest', requireAuthOrDemo, (req, res) => {
    const schema = z.object({
      propertyId: z.string().min(1).max(128),
      inspectionId: z.string().min(1).max(128),
      version: z.number().int().positive(),
      imageHashes: z.array(z.string().regex(/^[a-f0-9]{64}$/)).max(500),
      findingIds: z.array(z.string().min(1).max(128)).max(500),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid seal manifest payload.' });
      return;
    }
    const sealedAt = new Date().toISOString();
    const canonical = JSON.stringify({
      propertyId: parsed.data.propertyId,
      inspectionId: parsed.data.inspectionId,
      version: parsed.data.version,
      imageHashes: [...parsed.data.imageHashes].sort(),
      findingIds: [...parsed.data.findingIds].sort(),
      sealedBy: req.authUser?.uid,
      sealedAt,
    });
    const manifestSha256 = computeSha256(Buffer.from(canonical, 'utf8'));
    res.json({ manifestSha256, sealedAt });
  });

  // Generate verifiable multi-page PDF inspection report
  router.post('/reports/generate', requireAuthOrDemo, async (req, res) => {
    const parsed = GenerateReportSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: 'Invalid PDF report request payload.',
        details: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`),
      });
      return;
    }

    try {
      const pdfReport = await generateInspectionPdfReport(parsed.data);
      res.status(201).json(pdfReport);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'PDF report generation failed.',
      });
    }
  });

  // Mount Security Deposit Ledger & Wedge B Verification Annexure API routes
  registerWedgeBRoutes(router);
  // Mount Wedge D Home Insurance Pre-Policy & FNOL Claim Verification routes
  registerWedgeDRoutes(router);
  // Mount Monthly Rent Payments, Owner-to-Tenant Money Returns & UPI/Bank Payout Account routes
  registerRentPayoutRoutes(router);
  // Mount PCI-Safe Payment Gateway (UPI QR, Credit Card, Debit Card) routes
  registerPaymentGatewayRoutes(router);
  // Mount Multilingual AI Customer Support Agent, Case Escalation, Profile & 5-Star Feedback routes
  registerSupportRoutes(router);
  // Mount Agentic CFO (5 Financial Sub-Agents + Live Stripe CFO_KEY Telemetry + Product Strategist)
  registerCfoRoutes(router);
  // Mount v3.1 Master Admin ID/Password Auth & Unrestricted Admin Workspace routes
  registerAdminAuthRoutes(router);
  // Mount v3.0 12-Agent ProofSnap Swarm & Chief Rating-Driven Product Evolution Engine (Admin-Only)
  registerSwarmRoutes(router);

  return router;
}
