import crypto from 'node:crypto';
import path from 'node:path';
import express from 'express';
import multer from 'multer';
import { z } from 'zod';
import { requireFirebaseAuth } from '../security/authMiddleware';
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

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_IMAGE_BYTES, files: 1 },
});

export function createApiRouter(): express.Router {
  const router = express.Router();

  // Lightweight status endpoint (never exposes secrets)
  router.get('/health', (_req, res) => {
    res.json({
      ok: true,
      service: 'proofsnap-2',
      configuredModel: getConfiguredGeminiModel(),
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
      serverTime: new Date().toISOString(),
    });
  });

  // Cryptographically signed, expiring file delivery (evidence images, heatmaps, PDF reports)
  router.get('/files/:kind', (req, res) => {
    const kind = req.params.kind as StorageKind;
    if (kind !== 'evidence' && kind !== 'heatmap' && kind !== 'report') {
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
      if (kind === 'report') {
        const filename = path.basename(key).replace(/[^a-zA-Z0-9_.-]/g, '_');
        res.setHeader('Content-Disposition', `inline; filename="${filename}"`);
      }
      res.send(buffer);
    } catch {
      res.status(400).json({ error: 'Invalid file request.' });
    }
  });

  // Re-sign stored evidence/heatmap/report keys for authenticated users
  router.post('/files/resign', requireFirebaseAuth, (req, res) => {
    const schema = z.object({
      kind: z.enum(['evidence', 'heatmap', 'report']),
      storageKey: z.string().min(1).max(512),
      ttlSeconds: z.number().int().min(300).max(3600 * 24 * 7).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid resign payload.' });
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

  // Upload immutable inspection photograph + deterministic Capture Quality check
  router.post('/evidence/upload', requireFirebaseAuth, upload.single('file'), (req, res) => {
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

      // Decode bytes to confirm authentic image structure and dimensions
      const rgba = decodeImageBuffer(req.file.buffer, req.file.mimetype);
      const imageId = `img_${crypto.randomBytes(6).toString('hex')}`;
      const ext = req.file.mimetype === 'image/png' ? 'png' : 'jpg';
      const storageKey = `${sanitizeSegment(meta.propertyId)}/${sanitizeSegment(meta.inspectionId)}/${imageId}.${ext}`;

      const saved = saveImmutableFile('evidence', storageKey, req.file.buffer);
      const quality = analyzeCaptureQuality(
        rgba,
        saved.sha256,
        meta.existingHashes || [],
      );
      const signed = createSignedFileUrl('evidence', storageKey, 3600 * 24 * 7);
      const serverUploadedAt = new Date().toISOString();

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
        clientCapturedAt: meta.clientCapturedAt,
        serverUploadedAt,
        qualityStatus: quality.qualityStatus,
        qualityScore: quality.qualityScore,
        blurVariance: quality.blurVariance,
        brightnessMean: quality.brightnessMean,
        qualityNotes: quality.qualityNotes,
        isDuplicate: quality.isDuplicate,
      });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Image upload validation failed.',
      });
    }
  });

  // Seed clearly marked Demo Workspace images into the immutable evidence store with real CV metrics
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
          asset: 'demo_living_after_1797846256207.jpg',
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
          asset: 'demo_kitchen_after_1797846256078.jpg',
          inspectionId: moveOutInspectionId,
          surfaceTag: 'Ceiling, Sink & Cabinets',
          viewpointLabel: 'Kitchen Countertop & Ceiling — Wide',
        },
        {
          key: 'bedroom_before',
          asset: 'demo_bedroom_before_1797846256196.jpg',
          inspectionId: moveInInspectionId,
          surfaceTag: 'Walls, Carpet & Window',
          viewpointLabel: 'Master Bedroom — Entry Viewpoint',
        },
      ] as const;

      const uploaded: Record<string, any> = {};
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
          serverUploadedAt: new Date().toISOString(),
          qualityStatus: quality.qualityStatus,
          qualityScore: quality.qualityScore,
          blurVariance: quality.blurVariance,
          brightnessMean: quality.brightnessMean,
          qualityNotes: quality.qualityNotes,
          isDuplicate: false,
          surfaceTag: spec.surfaceTag,
          viewpointLabel: spec.viewpointLabel,
        };
      }

      // Compute genuine CV comparison heatmaps for the demo move-in vs move-out pairs
      const livingCv = compareRoomPhotographs(decodedMap.living_before, decodedMap.living_after);
      const livingHeatKey = `${propertyId}/${moveOutInspectionId}/heatmap_${uploaded.living_after.id}.png`;
      saveImmutableFile('heatmap', livingHeatKey, livingCv.heatmapPng);
      const livingHeatUrl = createSignedFileUrl('heatmap', livingHeatKey, 3600 * 24 * 7).url;

      const kitchenCv = compareRoomPhotographs(decodedMap.kitchen_before, decodedMap.kitchen_after);
      const kitchenHeatKey = `${propertyId}/${moveOutInspectionId}/heatmap_${uploaded.kitchen_after.id}.png`;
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
          },
          kitchen: {
            ssimScore: kitchenCv.ssimScore,
            alignmentStatus: kitchenCv.alignmentStatus,
            regions: kitchenCv.regions,
            heatmapUrl: kitchenHeatUrl,
            heatmapStorageKey: kitchenHeatKey,
            summaryNote: kitchenCv.summaryNote,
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
  router.post('/inspections/analyze', requireFirebaseAuth, async (req, res) => {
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
  router.post('/evidence/seal-manifest', requireFirebaseAuth, (req, res) => {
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
  router.post('/reports/generate', requireFirebaseAuth, async (req, res) => {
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

  return router;
}
