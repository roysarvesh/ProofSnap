import { z } from 'zod';

const idSchema = z.string().regex(/^[a-zA-Z0-9_-]{1,128}$/, 'Invalid identifier');

export const ALLOWED_IMAGE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);
export const MAX_IMAGE_BYTES = 15 * 1024 * 1024; // 15 MB

export const UploadMetadataSchema = z.object({
  propertyId: idSchema,
  inspectionId: idSchema,
  roomId: idSchema,
  surfaceTag: z.string().min(1).max(80),
  viewpointLabel: z.string().min(1).max(120),
  clientCapturedAt: z.string().max(64).optional(),
  existingHashes: z.array(z.string().max(64)).max(200).optional(),
});

export const OrchestrationImageInputSchema = z.object({
  id: idSchema,
  roomId: idSchema,
  roomName: z.string().min(1).max(120),
  roomType: z.string().min(1).max(40),
  surfaceTag: z.string().min(1).max(80),
  viewpointLabel: z.string().min(1).max(120),
  storageKey: z.string().min(1).max(512),
  sha256: z.string().regex(/^[a-f0-9]{64}$/),
  dHash: z.string().max(64).optional(),
  mimeType: z.enum(['image/jpeg', 'image/png', 'image/webp']),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  serverUploadedAt: z.string().min(1).max(64),
  qualityStatus: z.enum(['pass', 'warn', 'retake_required']),
  qualityScore: z.number().min(0).max(100),
  isDuplicate: z.boolean(),
});

export const RunOrchestrationSchema = z.object({
  propertyId: idSchema,
  propertyName: z.string().min(1).max(160),
  inspectionId: idSchema,
  inspectionType: z.enum(['move_in', 'periodic', 'maintenance', 'move_out']),
  rooms: z
    .array(
      z.object({
        id: idSchema,
        name: z.string().min(1).max(120),
        roomType: z.string().min(1).max(40),
        fixtures: z.array(z.string().max(100)).max(30),
        checklistItems: z.array(z.string().max(100)).max(20),
      }),
    )
    .max(30),
  baselineImages: z.array(OrchestrationImageInputSchema).max(100),
  currentImages: z.array(OrchestrationImageInputSchema).min(1).max(100),
  useGemini: z.boolean().optional(),
});

export const GenerateReportSchema = z.object({
  property: z.object({
    id: idSchema,
    name: z.string().min(1).max(160),
    address: z.string().min(1).max(300),
    unitNumber: z.string().max(40).optional(),
    propertyType: z.string().max(40),
  }),
  inspection: z.object({
    id: idSchema,
    title: z.string().min(1).max(180),
    type: z.enum(['move_in', 'periodic', 'maintenance', 'move_out']),
    status: z.string().max(40),
    version: z.number().int().positive(),
    verifiedEventAt: z.string().max(64).optional(),
    landlordSignedBy: z.string().max(128).optional(),
    landlordSignedAt: z.string().max(64).optional(),
    tenantSignedBy: z.string().max(128).optional(),
    tenantSignedAt: z.string().max(64).optional(),
    summary: z.string().max(2000).optional(),
  }),
  rooms: z
    .array(
      z.object({
        id: idSchema,
        name: z.string().min(1).max(120),
        roomType: z.string().max(40),
      }),
    )
    .max(40),
  images: z
    .array(
      z.object({
        id: idSchema,
        roomId: idSchema,
        surfaceTag: z.string().max(80),
        viewpointLabel: z.string().max(120),
        storageKey: z.string().max(512),
        sha256: z.string().regex(/^[a-f0-9]{64}$/),
        serverUploadedAt: z.string().max(64),
        clientCapturedAt: z.string().max(64).optional(),
        qualityStatus: z.string().max(32),
        qualityScore: z.number(),
        isBaseline: z.boolean().optional(),
      }),
    )
    .max(120),
  findings: z
    .array(
      z.object({
        id: idSchema,
        roomId: idSchema,
        baselineImageId: z.string().max(128).optional(),
        currentImageId: idSchema,
        heatmapStorageKey: z.string().max(512).optional(),
        classification: z.string().max(40),
        surface: z.string().max(100),
        observation: z.string().max(1200),
        uncertaintyNote: z.string().max(600).optional(),
        confidence: z.number().min(0).max(1),
        ssimScore: z.number().min(0).max(1),
        alignmentStatus: z.string().max(32),
        auditStatus: z.string().max(32),
        auditNotes: z.string().max(600).optional(),
        reviewStatus: z.string().max(32),
      }),
    )
    .max(200),
  comments: z
    .array(
      z.object({
        authorName: z.string().max(120),
        authorRole: z.string().max(40),
        body: z.string().max(2000),
        findingId: z.string().max(128).optional(),
        createdAt: z.string().max(64).optional(),
      }),
    )
    .max(200),
  disputes: z
    .array(
      z.object({
        findingId: idSchema,
        raisedByRole: z.string().max(40),
        reason: z.string().max(1500),
        status: z.string().max(32),
        resolutionNote: z.string().max(1500).optional(),
      }),
    )
    .max(100),
  manifestSha256: z.string().max(64).optional(),
});
