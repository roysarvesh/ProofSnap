import fs from 'node:fs';
import path from 'node:path';
import jpeg from 'jpeg-js';
import type {
  AgentEvent,
  AgentRun,
  AnnexureLink,
  AuditChainVerification,
  AuditLog,
  Comment,
  Dispute,
  EvidenceRecord,
  Inspection,
  InspectionImage,
  InspectionReport,
  InsuranceClaimCase,
  PayoutAccount,
  Property,
  RentTransaction,
  Room,
  SecurityDepositLedger,
  SupportCase,
  SupportFeedback,
  UserProfile,
  VisualFinding,
} from '../../src/types/domain';
import { ROOM_CHECKLIST_TEMPLATES } from '../../src/types/domain';
import {
  computeSha256,
  createSignedFileUrl,
  getDemoDataRoot,
  readDemoAssetFile,
  resolveConfinedPath,
} from '../security/evidenceStore';
import { decodeImageBuffer, type RGBAImage } from '../vision/imageCodec';
import { analyzeCaptureQuality } from '../vision/qualityAnalyzer';
import { compareRoomPhotographs } from '../vision/comparisonEngine';
import { analyzeImageTrust, injectJpegMetadataSegments } from '../trust/imageTrustAnalyzer';
import { createHashChainedEvent, verifyAuditChain } from '../trust/auditChain';
import { generateAllTenSampleReports } from '../reports/sampleReportGenerators';
import { getAdminUserProfile } from '../security/adminAuth';
import {
  buildSeededDemoAnnexures,
  buildSeededDemoDeposits,
  buildWhatsappShareUrl,
  signAnnexureToken,
} from '../annexure/annexureStore';
import { buildSeededDemoInsuranceClaims } from '../insurance/insuranceEngine';
import {
  buildSeededDemoPayoutAccounts,
  buildSeededDemoRentTransactions,
} from '../rent/rentPayoutStore';
import { DEMO_ACCOUNTS, toDemoUserProfile } from './demoSession';

export const DEMO_DATA_DIR = getDemoDataRoot();
export const DEMO_IMAGES_DIR = path.join(DEMO_DATA_DIR, 'images');
export const DEMO_REPORTS_DIR = path.join(DEMO_DATA_DIR, 'reports');
export const DEMO_LABEL = 'DEMO DATA';

export interface DemoStoreState {
  users: typeof DEMO_ACCOUNTS;
  properties: Property[];
  rooms: Room[];
  inspections: Inspection[];
  images: InspectionImage[];
  findings: VisualFinding[];
  evidenceRecords: EvidenceRecord[];
  comments: Comment[];
  disputes: Dispute[];
  agentRuns: AgentRun[];
  agentEvents: AgentEvent[];
  reports: InspectionReport[];
  deposits: SecurityDepositLedger[];
  annexureLinks: AnnexureLink[];
  insuranceClaims: InsuranceClaimCase[];
  payoutAccounts: PayoutAccount[];
  rentTransactions: RentTransaction[];
  profileOverrides: Record<string, Partial<UserProfile>>;
  supportCases: SupportCase[];
  supportFeedback: SupportFeedback[];
  auditLogs: AuditLog[];
  auditVerification: AuditChainVerification;
  expectedResults: Record<string, unknown>;
}

function clampByte(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)));
}

function encodeJpeg(rgba: RGBAImage, quality = 90): Buffer {
  return Buffer.from(jpeg.encode({ width: rgba.width, height: rgba.height, data: Buffer.from(rgba.data) }, quality).data);
}

/**
 * Pixel-level realistic transformations applied to our generated apartment photographs
 * so paired before-and-after shots preserve exact camera framing while exhibiting
 * controlled conditions (lighting shift, blur, water stain, copy-paste manipulation).
 */
function transformBrightness(src: RGBAImage, delta: number): RGBAImage {
  const out = new Uint8Array(src.data.length);
  for (let i = 0; i < src.data.length; i += 4) {
    out[i] = clampByte(src.data[i] + delta);
    out[i + 1] = clampByte(src.data[i + 1] + delta * 0.96);
    out[i + 2] = clampByte(src.data[i + 2] + delta * 0.9);
    out[i + 3] = 255;
  }
  return { width: src.width, height: src.height, data: out };
}

function transformBoxBlur(src: RGBAImage, radius = 9): RGBAImage {
  const { width, height, data } = src;
  const out = new Uint8Array(data.length);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let r = 0;
      let g = 0;
      let b = 0;
      let cnt = 0;
      for (let dy = -radius; dy <= radius; dy += 3) {
        const ny = Math.max(0, Math.min(height - 1, y + dy));
        for (let dx = -radius; dx <= radius; dx += 3) {
          const nx = Math.max(0, Math.min(width - 1, x + dx));
          const i = (ny * width + nx) * 4;
          r += data[i];
          g += data[i + 1];
          b += data[i + 2];
          cnt++;
        }
      }
      const o = (y * width + x) * 4;
      out[o] = Math.round(r / cnt);
      out[o + 1] = Math.round(g / cnt);
      out[o + 2] = Math.round(b / cnt);
      out[o + 3] = 255;
    }
  }
  return { width, height, data: out };
}

function transformWaterStainOverlay(src: RGBAImage): RGBAImage {
  const { width, height } = src;
  const out = new Uint8Array(src.data);
  const cx = Math.floor(width * 0.62);
  const cy = Math.floor(height * 0.16);
  const rx = Math.floor(width * 0.16);
  const ry = Math.floor(height * 0.08);

  for (let y = Math.max(0, cy - ry); y < Math.min(height, cy + ry); y++) {
    for (let x = Math.max(0, cx - rx); x < Math.min(width, cx + rx); x++) {
      const dist = Math.hypot((x - cx) / rx, (y - cy) / ry);
      if (dist < 1) {
        const alpha = (1 - dist) * 0.58;
        const i = (y * width + x) * 4;
        out[i] = clampByte(out[i] * (1 - alpha) + 128 * alpha);
        out[i + 1] = clampByte(out[i + 1] * (1 - alpha) + 92 * alpha);
        out[i + 2] = clampByte(out[i + 2] * (1 - alpha) + 52 * alpha);
      }
    }
  }
  return { width, height, data: out };
}

/**
 * Introduces deliberate copy-move cloned patches (copying textured regions to non-adjacent
 * areas) so ProofSnap Image Trust Analyzer detects real pixel duplication alongside Photoshop EXIF.
 */
function transformSuspiciousCopyMove(src: RGBAImage): RGBAImage {
  const { width, height } = src;
  const out = new Uint8Array(src.data);
  const pw = Math.floor(width * 0.18);
  const ph = Math.floor(height * 0.18);
  const sx = Math.floor(width * 0.12);
  const sy = Math.floor(height * 0.55);
  const destinations = [
    [Math.floor(width * 0.55), Math.floor(height * 0.55)],
    [Math.floor(width * 0.55), Math.floor(height * 0.2)],
  ];
  for (const [dx, dy] of destinations) {
    for (let y = 0; y < ph; y++) {
      for (let x = 0; x < pw; x++) {
        if (sy + y >= height || sx + x >= width || dy + y >= height || dx + x >= width) continue;
        const si = ((sy + y) * width + (sx + x)) * 4;
        const di = ((dy + y) * width + (dx + x)) * 4;
        out[di] = src.data[si];
        out[di + 1] = src.data[si + 1];
        out[di + 2] = src.data[si + 2];
        out[di + 3] = 255;
      }
    }
  }
  return { width, height, data: out };
}

function writeDemoImageFile(filename: string, buf: Buffer): { fileUrl: string; sha256: string; sizeBytes: number } {
  fs.mkdirSync(DEMO_IMAGES_DIR, { recursive: true });
  const fullPath = resolveConfinedPath(DEMO_IMAGES_DIR, filename);
  fs.writeFileSync(fullPath, buf);
  const signed = createSignedFileUrl('demo_image', filename, 3600 * 24 * 30);
  return {
    fileUrl: signed.url,
    sha256: computeSha256(buf),
    sizeBytes: buf.byteLength,
  };
}

/**
 * Seeds or cleanly resets the complete `demo_data/` dataset, including:
 * - 4 fictional demo accounts
 * - 5 Indian residential rental properties (PROP-001 .. PROP-005)
 * - Complete room inventories
 * - 10 inspection sessions covering all 10 required scenarios (IST timestamps)
 * - Synthetic paired image artifacts (categories A through J) + CV heatmaps
 * - ProofSnap Image Trust Analyzer assessments on every photograph
 * - Sample Living Room Wall Crack dispute workflow
 * - Valid SHA-256 hash-chained audit ledger
 * - All 10 downloadable sample PDF reports stamped DEMONSTRATION DATA
 */
export async function seedCompleteDemoDataset(): Promise<DemoStoreState> {
  fs.mkdirSync(DEMO_DATA_DIR, { recursive: true });
  fs.mkdirSync(DEMO_IMAGES_DIR, { recursive: true });
  fs.mkdirSync(DEMO_REPORTS_DIR, { recursive: true });

  const mgr = DEMO_ACCOUNTS[0]; // Rahul Sharma
  const lld = DEMO_ACCOUNTS[1]; // Ananya Mehta
  const arjun = DEMO_ACCOUNTS[2]; // Arjun Verma
  const priya = DEMO_ACCOUNTS[3]; // Priya Kapoor

  // Load base high-resolution pixel-aligned apartment image pairs
  const rawLivingClean = readDemoAssetFile('demo_living_before_1797846253877.jpg');
  const rawLivingCrack = readDemoAssetFile('demo_living_after_aligned_1798102211257.jpg');
  const rawKitchenClean = readDemoAssetFile('demo_kitchen_before_1797846254390.jpg');
  const rawKitchenStain = readDemoAssetFile('demo_kitchen_after_aligned_1798102212936.jpg');
  const rawBedroomClean = readDemoAssetFile('demo_bedroom_before_aligned_1798102213463.jpg');
  const rawBathroomClean = readDemoAssetFile('demo_bathroom_before_aligned_1798102213909.jpg');
  const rawBathroomLeak = readDemoAssetFile('demo_bathroom_leakage_1797848957531.jpg');
  const rawBedroomDamaged = readDemoAssetFile('demo_bedroom_damaged_floor_1797848957912.jpg');
  const rawKitchenCabinet = readDemoAssetFile('demo_kitchen_damaged_cabinet_1797848959165.jpg');
  const rawBrokenWindow = readDemoAssetFile('demo_living_broken_window_1797848958495.jpg');
  const rawExterior = readDemoAssetFile('demo_property_exterior_1797846260226.jpg');

  // Decode base RGBA buffers for controlled paired variants & CV comparisons
  const rgbaLivingClean = decodeImageBuffer(rawLivingClean, 'image/jpeg');
  const rgbaLivingCrack = decodeImageBuffer(rawLivingCrack, 'image/jpeg');
  const rgbaKitchenClean = decodeImageBuffer(rawKitchenClean, 'image/jpeg');
  const rgbaKitchenStain = decodeImageBuffer(rawKitchenStain, 'image/jpeg');
  const rgbaBedroomClean = decodeImageBuffer(rawBedroomClean, 'image/jpeg');
  const rgbaBedroomDamaged = decodeImageBuffer(rawBedroomDamaged, 'image/jpeg');
  const rgbaBathroomClean = decodeImageBuffer(rawBathroomClean, 'image/jpeg');
  const rgbaBathroomLeak = decodeImageBuffer(rawBathroomLeak, 'image/jpeg');
  const rgbaKitchenCabinet = decodeImageBuffer(rawKitchenCabinet, 'image/jpeg');
  const rgbaBrokenWindow = decodeImageBuffer(rawBrokenWindow, 'image/jpeg');

  // Controlled derived paired variants (preserving exact room framing!)
  const bufLivingPeriodic = injectJpegMetadataSegments(encodeJpeg(transformBrightness(rgbaLivingClean, -4), 91), {
    make: 'Apple',
    model: 'iPhone 15 Pro',
    dateTimeOriginal: '2026:11:01 11:14:22',
  });
  const bufLivingWaterStain = injectJpegMetadataSegments(encodeJpeg(transformWaterStainOverlay(rgbaLivingClean), 90), {
    make: 'Samsung',
    model: 'Galaxy S24',
    dateTimeOriginal: '2026:11:12 14:20:05',
  });
  const bufLivingDimLight = injectJpegMetadataSegments(encodeJpeg(transformBrightness(rgbaLivingClean, -42), 90), {
    make: 'Google',
    model: 'Pixel 9',
    dateTimeOriginal: '2026:11:18 18:45:00',
  });
  const bufLivingBlurry = injectJpegMetadataSegments(encodeJpeg(transformBoxBlur(rgbaLivingClean, 10), 86), {
    make: 'OnePlus',
    model: 'OnePlus 12',
    dateTimeOriginal: '2026:11:20 16:10:12',
  });
  const bufSuspiciousEdited = injectJpegMetadataSegments(
    encodeJpeg(transformSuspiciousCopyMove(rgbaLivingClean), 88),
    {
      make: 'Apple',
      model: 'iPhone 15',
      software: 'Adobe Photoshop 25.0 (Macintosh)',
      dateTimeOriginal: '2026:12:28 09:00:00', // Future/conflicting EXIF date relative to Nov 2026 upload!
      modifyDate: '2026:11:24 22:18:10',
      c2paPayload: 'jumb c2pa.manifest c2ma claim_generator="SyntheticEditTool/2.1" PROOFSNAP_DEMO_SYNTHETIC',
    },
  );
  const bufMoveInLivingC2pa = injectJpegMetadataSegments(rawLivingClean, {
    make: 'Google',
    model: 'Pixel 9 Pro',
    dateTimeOriginal: '2026:10:01 10:29:40',
    c2paPayload:
      'jumb c2ma c2cs c2pa.manifest c2pa.signature status=verified claim_generator="ProofSnap Camera Capture 2.0" signed_at="2026-10-01T10:30:00+05:30"',
  });
  const bufMoveOutLiving = injectJpegMetadataSegments(rawLivingCrack, {
    make: 'Apple',
    model: 'iPhone 15',
    dateTimeOriginal: '2026:12:01 15:18:55',
  });
  const bufKitchenBefore = injectJpegMetadataSegments(rawKitchenClean, {
    make: 'Google',
    model: 'Pixel 9 Pro',
    dateTimeOriginal: '2026:10:01 10:36:12',
  });
  const bufKitchenAfter = injectJpegMetadataSegments(rawKitchenStain, {
    make: 'Apple',
    model: 'iPhone 15',
    dateTimeOriginal: '2026:12:01 15:24:10',
  });
  const bufBedroomBefore = injectJpegMetadataSegments(rawBedroomClean, {
    make: 'Google',
    model: 'Pixel 9 Pro',
    dateTimeOriginal: '2026:10:01 10:42:05',
  });
  const bufBedroomAfter = injectJpegMetadataSegments(rawBedroomDamaged, {
    make: 'Samsung',
    model: 'Galaxy S24',
    dateTimeOriginal: '2026:11:15 12:15:30',
  });
  const bufBathroomClean = injectJpegMetadataSegments(rawBathroomClean, {
    make: 'Apple',
    model: 'iPhone 14',
    dateTimeOriginal: '2026:09:15 11:00:00',
  });
  const bufBathroomLeakExif = injectJpegMetadataSegments(rawBathroomLeak, {
    make: 'Apple',
    model: 'iPhone 14',
    dateTimeOriginal: '2026:11:10 10:40:00',
  });
  const bufBrokenWindowExif = injectJpegMetadataSegments(rawBrokenWindow, {
    make: 'OnePlus',
    model: 'OnePlus 12',
    dateTimeOriginal: '2026:11:05 14:12:00',
  });
  const bufCabinetDamagedExif = injectJpegMetadataSegments(rawKitchenCabinet, {
    make: 'Samsung',
    model: 'Galaxy S24',
    dateTimeOriginal: '2026:11:14 13:05:00',
  });

  // Save cover image for demo properties
  const coverSaved = writeDemoImageFile('cover_exterior.jpg', rawExterior);

  // ------------------------------------------------------------------
  // 5 MOCK PROPERTIES (PROP-001 .. PROP-005)
  // ------------------------------------------------------------------
  const properties: Property[] = [
    {
      id: 'PROP-001',
      ownerId: lld.uid,
      name: 'Green Residency',
      address: 'Sector 45, Gurugram, Haryana',
      unitNumber: 'Tower B, Flat 604',
      country: 'India',
      timezone: 'Asia/Kolkata',
      defaultCurrency: 'INR',
      propertyType: 'apartment',
      bhkLabel: '2 BHK Apartment',
      occupancyStatus: 'Occupied',
      landlordName: lld.name,
      tenantName: arjun.name,
      nextInspectionDate: '2026-12-15T11:00:00+05:30',
      coverImageUrl: coverSaved.fileUrl,
      managerIds: [mgr.uid],
      tenantIds: [arjun.uid],
      tenantEmails: [arjun.email],
      participantIds: [lld.uid, mgr.uid, arjun.uid],
      verificationStatus: 'verified',
      verificationNote: 'Ownership deed, address, tenant roster, and move-in baseline photos manually verified.',
      verifiedByUid: 'admin_master_root',
      verifiedByName: 'Master Administrator',
      verifiedAt: '2026-10-02T09:15:00+05:30',
      verificationChecklist: {
        addressVerified: true,
        ownershipVerified: true,
        photosBaselineChecked: true,
        tenantRosterChecked: true,
      },
      isDemo: true,
      demoLabel: DEMO_LABEL,
      createdAt: '2026-09-25T10:00:00+05:30',
      updatedAt: '2026-12-01T15:30:00+05:30',
    },
    {
      id: 'PROP-002',
      ownerId: lld.uid,
      name: 'Skyline Heights',
      address: 'Sector 62, Noida, Uttar Pradesh',
      unitNumber: 'Wing A, Flat 1202',
      country: 'India',
      timezone: 'Asia/Kolkata',
      defaultCurrency: 'INR',
      propertyType: 'apartment',
      bhkLabel: '3 BHK Apartment',
      occupancyStatus: 'Occupied',
      landlordName: lld.name,
      tenantName: priya.name,
      nextInspectionDate: '2026-12-20T10:30:00+05:30',
      coverImageUrl: coverSaved.fileUrl,
      managerIds: [mgr.uid],
      tenantIds: [priya.uid],
      tenantEmails: [priya.email],
      participantIds: [lld.uid, mgr.uid, priya.uid],
      verificationStatus: 'verified',
      verificationNote: 'Allotted flat details, lease roster, and pre-existing wall mark baseline verified.',
      verifiedByUid: 'admin_master_root',
      verifiedByName: 'Master Administrator',
      verifiedAt: '2026-09-16T14:20:00+05:30',
      verificationChecklist: {
        addressVerified: true,
        ownershipVerified: true,
        photosBaselineChecked: true,
        tenantRosterChecked: true,
      },
      isDemo: true,
      demoLabel: DEMO_LABEL,
      createdAt: '2026-09-10T09:30:00+05:30',
      updatedAt: '2026-11-24T17:00:00+05:30',
    },
    {
      id: 'PROP-003',
      ownerId: lld.uid,
      name: 'Urban Nest',
      address: 'Sector 12, Dwarka, New Delhi',
      unitNumber: 'Flat 305',
      country: 'India',
      timezone: 'Asia/Kolkata',
      defaultCurrency: 'INR',
      propertyType: 'apartment',
      bhkLabel: '1 BHK Apartment',
      occupancyStatus: 'Vacant',
      landlordName: lld.name,
      nextInspectionDate: '2026-12-22T14:00:00+05:30',
      coverImageUrl: coverSaved.fileUrl,
      managerIds: [mgr.uid],
      tenantIds: [],
      tenantEmails: [],
      participantIds: [lld.uid, mgr.uid],
      verificationStatus: 'pending_review',
      verificationNote: 'Awaiting manual verification of updated balcony glass turnover photos and unit address.',
      verificationChecklist: {
        addressVerified: true,
        ownershipVerified: true,
        photosBaselineChecked: false,
        tenantRosterChecked: false,
      },
      isDemo: true,
      demoLabel: DEMO_LABEL,
      createdAt: '2026-08-20T11:00:00+05:30',
      updatedAt: '2026-11-18T19:00:00+05:30',
    },
    {
      id: 'PROP-004',
      ownerId: lld.uid,
      name: 'Maple Residency',
      address: 'Indirapuram, Ghaziabad, Uttar Pradesh',
      unitNumber: 'Tower C, Flat 803',
      country: 'India',
      timezone: 'Asia/Kolkata',
      defaultCurrency: 'INR',
      propertyType: 'apartment',
      bhkLabel: '2 BHK Apartment',
      occupancyStatus: 'Inspection Pending',
      landlordName: lld.name,
      nextInspectionDate: '2026-12-10T11:30:00+05:30',
      coverImageUrl: coverSaved.fileUrl,
      managerIds: [mgr.uid],
      tenantIds: [],
      tenantEmails: [],
      participantIds: [lld.uid, mgr.uid],
      verificationStatus: 'changes_requested',
      verificationNote: 'Confirm complete pin code and attach clean wide-angle kitchen baseline before activating lease annexures.',
      verifiedByUid: 'admin_master_root',
      verifiedByName: 'Master Administrator',
      verifiedAt: '2026-11-21T10:05:00+05:30',
      verificationChecklist: {
        addressVerified: false,
        ownershipVerified: true,
        photosBaselineChecked: false,
        tenantRosterChecked: true,
      },
      isDemo: true,
      demoLabel: DEMO_LABEL,
      createdAt: '2026-09-01T10:15:00+05:30',
      updatedAt: '2026-11-20T16:30:00+05:30',
    },
    {
      id: 'PROP-005',
      ownerId: lld.uid,
      name: 'Lakeview Homes',
      address: 'Sector Omega II, Greater Noida',
      unitNumber: 'Villa Apt 401',
      country: 'India',
      timezone: 'Asia/Kolkata',
      defaultCurrency: 'INR',
      propertyType: 'apartment',
      bhkLabel: '3 BHK Apartment',
      occupancyStatus: 'Vacant',
      landlordName: lld.name,
      nextInspectionDate: '2026-12-28T10:00:00+05:30',
      coverImageUrl: coverSaved.fileUrl,
      managerIds: [mgr.uid],
      tenantIds: [],
      tenantEmails: [],
      participantIds: [lld.uid, mgr.uid],
      verificationStatus: 'pending_review',
      verificationNote: 'Flagged for manual admin check due to suspicious edited photo in turnover inspection INSP-010.',
      verificationChecklist: {
        addressVerified: true,
        ownershipVerified: false,
        photosBaselineChecked: false,
        tenantRosterChecked: false,
      },
      isDemo: true,
      demoLabel: DEMO_LABEL,
      createdAt: '2026-09-05T12:00:00+05:30',
      updatedAt: '2026-11-25T11:00:00+05:30',
    },
  ];

  const propById = new Map(properties.map((p) => [p.id, p]));

  // ------------------------------------------------------------------
  // REALISTIC ROOM INVENTORIES FOR ALL 5 PROPERTIES
  // ------------------------------------------------------------------
  const makeRoom = (
    id: string,
    propertyId: string,
    name: string,
    roomType: Room['roomType'],
    fixtures: string[],
    description: string,
  ): Room => {
    const p = propById.get(propertyId)!;
    return {
      id,
      propertyId,
      ownerId: p.ownerId,
      participantIds: p.participantIds,
      name,
      roomType,
      description,
      fixtures,
      checklistItems: ROOM_CHECKLIST_TEMPLATES[roomType],
      createdAt: p.createdAt,
      updatedAt: p.updatedAt,
    };
  };

  const rooms: Room[] = [
    // PROP-001 Green Residency (2 BHK)
    makeRoom('ROOM-P1-LIV', 'PROP-001', 'Living Room', 'living_room', ['Sliding Balcony Glass', 'Split AC Unit', 'Ceiling Fan', 'Wall Sconces'], 'Primary north-facing living area with sliding window.'),
    makeRoom('ROOM-P1-BED1', 'PROP-001', 'Master Bedroom', 'bedroom', ['Queen Bed Frame', 'Wardrobe', 'Window Curtains', 'Laminate Flooring'], 'Master bedroom with wooden laminate floor.'),
    makeRoom('ROOM-P1-BED2', 'PROP-001', 'Guest Bedroom', 'bedroom', ['Wardrobe', 'Study Desk', 'Ceiling Fan'], 'Secondary bedroom overlooking society garden.'),
    makeRoom('ROOM-P1-KIT', 'PROP-001', 'Kitchen', 'kitchen', ['Granite Counter', 'Modular Cabinets', 'Chimney Hood', 'Stainless Sink'], 'Modular kitchen with lower laminate cabinetry.'),
    makeRoom('ROOM-P1-BATH', 'PROP-001', 'Bathroom', 'bathroom', ['Glass Shower Partition', 'Ceramic Vanity', 'Geyser'], 'Attached master bathroom.'),
    makeRoom('ROOM-P1-BAL', 'PROP-001', 'Balcony', 'balcony', ['MS Safety Railing', 'Anti-Skid Floor Tiles'], 'Living room attached balcony.'),

    // PROP-002 Skyline Heights (3 BHK)
    makeRoom('ROOM-P2-LIV', 'PROP-002', 'Living Room', 'living_room', ['Sliding Glass Door', 'TV Console', 'LED Cove Lighting'], 'Open living & dining room.'),
    makeRoom('ROOM-P2-BED1', 'PROP-002', 'Master Bedroom', 'bedroom', ['Wardrobe', 'Split AC', 'Laminate Flooring'], 'Master suite.'),
    makeRoom('ROOM-P2-BED2', 'PROP-002', 'Bedroom 2', 'bedroom', ['Wardrobe', 'Ceiling Fan'], 'Second bedroom.'),
    makeRoom('ROOM-P2-BED3', 'PROP-002', 'Bedroom 3', 'bedroom', ['Study Table', 'Bookshelf'], 'Third bedroom / home office.'),
    makeRoom('ROOM-P2-KIT', 'PROP-002', 'Kitchen', 'kitchen', ['Modular Cabinets', 'RO Purifier', 'Gas Hob'], 'L-shaped modular kitchen.'),
    makeRoom('ROOM-P2-BATH1', 'PROP-002', 'Master Bathroom', 'bathroom', ['Rain Shower', 'Vanity Cabinet', 'Exhaust Fan'], 'Master bathroom.'),
    makeRoom('ROOM-P2-BAL', 'PROP-002', 'Balcony', 'balcony', ['Glass Railing', 'Outdoor Light'], 'East-facing balcony.'),

    // PROP-003 Urban Nest (1 BHK)
    makeRoom('ROOM-P3-LIV', 'PROP-003', 'Living Room', 'living_room', ['Window Blinds', 'Ceiling Fan'], 'Compact 1 BHK living room.'),
    makeRoom('ROOM-P3-BED1', 'PROP-003', 'Bedroom', 'bedroom', ['Built-In Wardrobe', 'Window AC Frame'], 'Primary bedroom.'),
    makeRoom('ROOM-P3-KIT', 'PROP-003', 'Kitchen', 'kitchen', ['Granite Counter', 'Sink'], 'Compact kitchen.'),
    makeRoom('ROOM-P3-BATH', 'PROP-003', 'Bathroom', 'bathroom', ['Shower Mixer', 'Mirror Cabinet'], 'Common bathroom.'),

    // PROP-004 Maple Residency (2 BHK)
    makeRoom('ROOM-P4-LIV', 'PROP-004', 'Living Room', 'living_room', ['Balcony Glass Slider', 'Chandelier'], 'Living room awaiting handover inspection.'),
    makeRoom('ROOM-P4-BED1', 'PROP-004', 'Master Bedroom', 'bedroom', ['Wardrobe', 'Curtain Rod'], 'Master bedroom.'),
    makeRoom('ROOM-P4-KIT', 'PROP-004', 'Kitchen', 'kitchen', ['Modular Lower Cabinets', 'Chimney'], 'Modular kitchen.'),
    makeRoom('ROOM-P4-BATH', 'PROP-004', 'Bathroom', 'bathroom', ['Glass Partition', 'Geyser'], 'Attached bathroom.'),
    makeRoom('ROOM-P4-BAL', 'PROP-004', 'Balcony', 'balcony', ['Railing', 'Utility Tap'], 'Utility balcony.'),

    // PROP-005 Lakeview Homes (3 BHK)
    makeRoom('ROOM-P5-LIV', 'PROP-005', 'Living Room', 'living_room', ['Large Sliding Window', 'Split AC'], 'Lake-facing living room.'),
    makeRoom('ROOM-P5-BED1', 'PROP-005', 'Master Bedroom', 'bedroom', ['Hardwood Floor', 'Wardrobe'], 'Master bedroom.'),
    makeRoom('ROOM-P5-KIT', 'PROP-005', 'Kitchen', 'kitchen', ['Island Counter', 'Cabinets'], 'Spacious modular kitchen.'),
    makeRoom('ROOM-P5-BATH', 'PROP-005', 'Bathroom', 'bathroom', ['Shower Cubicle', 'Vanity'], 'Master bathroom.'),
    makeRoom('ROOM-P5-BAL', 'PROP-005', 'Balcony', 'balcony', ['Deck Tiles', 'Glass Balustrade'], 'Corner balcony.'),
  ];

  // ------------------------------------------------------------------
  // 10 MOCK INSPECTION SESSIONS COVERING ALL 10 REQUIRED SCENARIOS (IST)
  // ------------------------------------------------------------------
  const inspections: Inspection[] = [
    {
      id: 'INSP-001',
      propertyId: 'PROP-001',
      ownerId: lld.uid,
      createdBy: arjun.uid,
      participantIds: propById.get('PROP-001')!.participantIds,
      type: 'move_in',
      title: 'Green Residency — Move-In Baseline Inspection',
      status: 'finalized',
      version: 1,
      scenarioLabel: '1. Perfect move-in condition',
      tenantId: arjun.uid,
      landlordId: lld.uid,
      landlordSignedBy: lld.uid,
      landlordSignedAt: '2026-10-01T11:05:00+05:30',
      tenantSignedBy: arjun.uid,
      tenantSignedAt: '2026-10-01T10:50:00+05:30',
      verifiedEventAt: '2026-10-01T10:30:00+05:30',
      summary: 'DEMO DATA: Clean handover baseline across Living Room, Kitchen, and Master Bedroom. All walls, flooring, and fixtures intact.',
      isDemo: true,
      demoLabel: DEMO_LABEL,
      createdAt: '2026-10-01T10:30:00+05:30',
      updatedAt: '2026-10-01T11:10:00+05:30',
    },
    {
      id: 'INSP-002',
      propertyId: 'PROP-001',
      ownerId: lld.uid,
      createdBy: mgr.uid,
      participantIds: propById.get('PROP-001')!.participantIds,
      type: 'periodic',
      title: 'Green Residency — Periodic Mid-Term Check',
      baselineInspectionId: 'INSP-001',
      status: 'finalized',
      version: 1,
      scenarioLabel: '7. Normal wear and tear',
      tenantId: arjun.uid,
      landlordId: lld.uid,
      landlordSignedBy: mgr.uid,
      landlordSignedAt: '2026-11-01T11:45:00+05:30',
      tenantSignedBy: arjun.uid,
      tenantSignedAt: '2026-11-01T12:00:00+05:30',
      verifiedEventAt: '2026-11-01T11:15:00+05:30',
      summary: 'DEMO DATA: Routine periodic walkthrough confirming living room walls remain intact with minor light wear consistent with normal occupancy.',
      isDemo: true,
      demoLabel: DEMO_LABEL,
      createdAt: '2026-11-01T11:15:00+05:30',
      updatedAt: '2026-11-01T12:05:00+05:30',
    },
    {
      id: 'INSP-003',
      propertyId: 'PROP-001',
      ownerId: lld.uid,
      createdBy: arjun.uid,
      participantIds: propById.get('PROP-001')!.participantIds,
      type: 'move_out',
      title: 'Green Residency — Move-Out Inspection (Wall Crack Dispute)',
      baselineInspectionId: 'INSP-001',
      status: 'disputed',
      version: 1,
      scenarioLabel: '3. New wall crack',
      tenantId: arjun.uid,
      landlordId: lld.uid,
      verifiedEventAt: '2026-12-01T15:20:00+05:30',
      summary: 'DEMO DATA: Move-out comparison identifies a visible wall crack near the living room window and a ceiling stain in the kitchen. Tenant disputes the living room crack timing.',
      isDemo: true,
      demoLabel: DEMO_LABEL,
      createdAt: '2026-12-01T15:20:00+05:30',
      updatedAt: '2026-12-01T17:10:00+05:30',
    },
    {
      id: 'INSP-004',
      propertyId: 'PROP-002',
      ownerId: lld.uid,
      createdBy: priya.uid,
      participantIds: propById.get('PROP-002')!.participantIds,
      type: 'move_in',
      title: 'Skyline Heights — Move-In Baseline (Pre-Existing Wall Mark)',
      status: 'finalized',
      version: 1,
      scenarioLabel: '2. Existing wall damage',
      tenantId: priya.uid,
      landlordId: lld.uid,
      landlordSignedBy: lld.uid,
      landlordSignedAt: '2026-09-15T11:30:00+05:30',
      tenantSignedBy: priya.uid,
      tenantSignedAt: '2026-09-15T11:20:00+05:30',
      verifiedEventAt: '2026-09-15T11:00:00+05:30',
      summary: 'DEMO DATA: Documented minor pre-existing plaster scuff in the living room prior to Priya Kapoor moving in so it is never misclassified as new damage.',
      isDemo: true,
      demoLabel: DEMO_LABEL,
      createdAt: '2026-09-15T11:00:00+05:30',
      updatedAt: '2026-09-15T11:35:00+05:30',
    },
    {
      id: 'INSP-005',
      propertyId: 'PROP-002',
      ownerId: lld.uid,
      createdBy: mgr.uid,
      participantIds: propById.get('PROP-002')!.participantIds,
      type: 'maintenance',
      title: 'Skyline Heights — Bathroom Water Leakage Assessment',
      baselineInspectionId: 'INSP-004',
      status: 'pending_review',
      version: 1,
      scenarioLabel: '4. Water leakage stain',
      tenantId: priya.uid,
      landlordId: lld.uid,
      verifiedEventAt: '2026-11-10T10:45:00+05:30',
      summary: 'DEMO DATA: Maintenance documentation of upper-corner damp water leakage stain in the Master Bathroom and living room ceiling edge.',
      isDemo: true,
      demoLabel: DEMO_LABEL,
      createdAt: '2026-11-10T10:45:00+05:30',
      updatedAt: '2026-11-10T11:20:00+05:30',
    },
    {
      id: 'INSP-006',
      propertyId: 'PROP-002',
      ownerId: lld.uid,
      createdBy: priya.uid,
      participantIds: propById.get('PROP-002')!.participantIds,
      type: 'periodic',
      title: 'Skyline Heights — Evening Lighting Comparison Check',
      baselineInspectionId: 'INSP-004',
      status: 'finalized',
      version: 1,
      scenarioLabel: '8. Different lighting conditions',
      tenantId: priya.uid,
      landlordId: lld.uid,
      landlordSignedBy: mgr.uid,
      landlordSignedAt: '2026-11-18T19:15:00+05:30',
      tenantSignedBy: priya.uid,
      tenantSignedAt: '2026-11-18T19:05:00+05:30',
      verifiedEventAt: '2026-11-18T18:50:00+05:30',
      summary: 'DEMO DATA: Evening low-exposure capture luminance-normalized against daytime move-in baseline — confirmed no structural change.',
      isDemo: true,
      demoLabel: DEMO_LABEL,
      createdAt: '2026-11-18T18:50:00+05:30',
      updatedAt: '2026-11-18T19:20:00+05:30',
    },
    {
      id: 'INSP-007',
      propertyId: 'PROP-003',
      ownerId: lld.uid,
      createdBy: mgr.uid,
      participantIds: propById.get('PROP-003')!.participantIds,
      type: 'move_out',
      title: 'Urban Nest — Balcony Window Crack Documentation',
      status: 'pending_review',
      version: 1,
      scenarioLabel: '5. Broken window',
      landlordId: lld.uid,
      verifiedEventAt: '2026-11-05T14:15:00+05:30',
      summary: 'DEMO DATA: Spiderweb glass crack documented on the living room sliding balcony glass pane during pre-vacancy turnover.',
      isDemo: true,
      demoLabel: DEMO_LABEL,
      createdAt: '2026-11-05T14:15:00+05:30',
      updatedAt: '2026-11-05T14:40:00+05:30',
    },
    {
      id: 'INSP-008',
      propertyId: 'PROP-004',
      ownerId: lld.uid,
      createdBy: mgr.uid,
      participantIds: propById.get('PROP-004')!.participantIds,
      type: 'move_out',
      title: 'Maple Residency — Bedroom Flooring & Missing Furniture Audit',
      status: 'pending_review',
      version: 1,
      scenarioLabel: '6. Missing furniture & damaged flooring/cabinets',
      landlordId: lld.uid,
      verifiedEventAt: '2026-11-15T12:20:00+05:30',
      summary: 'DEMO DATA: Bedroom bed frame absent from inventory view with lifted laminate flooring planks; lower kitchen cabinet hinge sagging.',
      isDemo: true,
      demoLabel: DEMO_LABEL,
      createdAt: '2026-11-15T12:20:00+05:30',
      updatedAt: '2026-11-15T13:10:00+05:30',
    },
    {
      id: 'INSP-009',
      propertyId: 'PROP-004',
      ownerId: lld.uid,
      createdBy: mgr.uid,
      participantIds: propById.get('PROP-004')!.participantIds,
      type: 'periodic',
      title: 'Maple Residency — Capture Quality Retake Check (Blurry Photo)',
      status: 'in_progress',
      version: 1,
      scenarioLabel: '9. Blurry photographs',
      landlordId: lld.uid,
      verifiedEventAt: '2026-11-20T16:12:00+05:30',
      summary: 'DEMO DATA: Capture Quality Agent flagged severe motion blur and requested a sharp retake before running Gemini multimodal calls.',
      isDemo: true,
      demoLabel: DEMO_LABEL,
      createdAt: '2026-11-20T16:12:00+05:30',
      updatedAt: '2026-11-20T16:20:00+05:30',
    },
    {
      id: 'INSP-010',
      propertyId: 'PROP-005',
      ownerId: lld.uid,
      createdBy: mgr.uid,
      participantIds: propById.get('PROP-005')!.participantIds,
      type: 'periodic',
      title: 'Lakeview Homes — Suspected Manipulated Photo Trust Review',
      status: 'pending_review',
      version: 1,
      scenarioLabel: '10. Suspected manipulated photograph',
      landlordId: lld.uid,
      verifiedEventAt: '2026-11-25T10:30:00+05:30',
      summary: 'DEMO DATA: Imported photograph contained Photoshop editing headers, future-dated EXIF mismatch, synthetic C2PA claim, and copy-move patch duplication — routed to Manual Review Required.',
      isDemo: true,
      demoLabel: DEMO_LABEL,
      createdAt: '2026-11-25T10:30:00+05:30',
      updatedAt: '2026-11-25T10:45:00+05:30',
    },
  ];

  // ------------------------------------------------------------------
  // SYNTHETIC IMAGE ARTIFACTS (A through J + PAIRED BEFORE/AFTER)
  // ------------------------------------------------------------------
  const images: InspectionImage[] = [];

  const registerDemoImage = (spec: {
    id: string;
    filename: string;
    buffer: Buffer;
    propertyId: string;
    inspectionId: string;
    roomId: string;
    uploadedBy: string;
    uploadedByName: string;
    uploadedByRole: InspectionImage['uploadedByRole'];
    surfaceTag: string;
    viewpointLabel: string;
    captureMethod: 'in_app_camera' | 'imported_photo';
    deviceInfo?: string;
    serverUploadedAt: string;
    expectedCondition: string;
    expectedComparisonResult: string;
  }): InspectionImage => {
    const prop = propById.get(spec.propertyId)!;
    const saved = writeDemoImageFile(spec.filename, spec.buffer);
    const rgba = decodeImageBuffer(spec.buffer, 'image/jpeg');
    const quality = analyzeCaptureQuality(rgba, saved.sha256);
    const trust = analyzeImageTrust({
      buffer: spec.buffer,
      mimeType: 'image/jpeg',
      originalFilename: spec.filename,
      storageObjectId: spec.filename,
      serverUploadedAt: spec.serverUploadedAt,
      captureMethod: spec.captureMethod,
      deviceProvidedTime: spec.captureMethod === 'in_app_camera' ? spec.serverUploadedAt : undefined,
      rgba,
    });

    const record: InspectionImage = {
      id: spec.id,
      propertyId: spec.propertyId,
      inspectionId: spec.inspectionId,
      roomId: spec.roomId,
      ownerId: prop.ownerId,
      uploadedBy: spec.uploadedBy,
      uploadedByName: spec.uploadedByName,
      uploadedByRole: spec.uploadedByRole,
      participantIds: prop.participantIds,
      surfaceTag: spec.surfaceTag,
      viewpointLabel: spec.viewpointLabel,
      fileUrl: saved.fileUrl,
      storageKey: spec.filename,
      sha256: saved.sha256,
      dHash: quality.dHash,
      mimeType: 'image/jpeg',
      fileSizeBytes: saved.sizeBytes,
      width: rgba.width,
      height: rgba.height,
      captureMethod: spec.captureMethod,
      deviceInfo: spec.deviceInfo,
      clientCapturedAt: trust.timestamps.claimedCaptureTime,
      serverUploadedAt: spec.serverUploadedAt,
      qualityStatus: quality.qualityStatus,
      qualityScore: quality.qualityScore,
      blurVariance: quality.blurVariance,
      brightnessMean: quality.brightnessMean,
      qualityNotes: quality.qualityNotes,
      isDuplicate: false,
      trustAssessment: trust,
      version: 1,
      isDemo: true,
      demoLabel: DEMO_LABEL,
      expectedCondition: spec.expectedCondition,
      expectedComparisonResult: spec.expectedComparisonResult,
      createdAt: spec.serverUploadedAt,
    };
    images.push(record);
    return record;
  };

  // Green Residency Living Room Timeline (IMG-001 -> IMG-002 -> IMG-003)
  const img001 = registerDemoImage({
    id: 'IMG-001',
    filename: 'A_clean_living_room_movein.jpg',
    buffer: bufMoveInLivingC2pa,
    propertyId: 'PROP-001',
    inspectionId: 'INSP-001',
    roomId: 'ROOM-P1-LIV',
    uploadedBy: arjun.uid,
    uploadedByName: arjun.name,
    uploadedByRole: 'tenant',
    surfaceTag: 'Walls & Window Frame',
    viewpointLabel: 'Living Room — North Wall & Window (Move-In Baseline)',
    captureMethod: 'in_app_camera',
    deviceInfo: 'Pixel 9 Pro · ProofSnap In-App Camera',
    serverUploadedAt: '2026-10-01T10:30:00+05:30',
    expectedCondition: 'A. Clean living room (no cracks or stains)',
    expectedComparisonResult: 'BASELINE_CLEAN',
  });

  const img002 = registerDemoImage({
    id: 'IMG-002',
    filename: 'A2_living_room_periodic_normal_wear.jpg',
    buffer: bufLivingPeriodic,
    propertyId: 'PROP-001',
    inspectionId: 'INSP-002',
    roomId: 'ROOM-P1-LIV',
    uploadedBy: mgr.uid,
    uploadedByName: mgr.name,
    uploadedByRole: 'property_manager',
    surfaceTag: 'Walls & Window Frame',
    viewpointLabel: 'Living Room — Periodic Walkthrough',
    captureMethod: 'in_app_camera',
    deviceInfo: 'iPhone 15 Pro · ProofSnap In-App Camera',
    serverUploadedAt: '2026-11-01T11:15:00+05:30',
    expectedCondition: 'Normal wear / consistent with clean move-in baseline',
    expectedComparisonResult: 'NO_SIGNIFICANT_CHANGE',
  });

  const img003 = registerDemoImage({
    id: 'IMG-003',
    filename: 'B_living_room_wall_crack_moveout.jpg',
    buffer: bufMoveOutLiving,
    propertyId: 'PROP-001',
    inspectionId: 'INSP-003',
    roomId: 'ROOM-P1-LIV',
    uploadedBy: arjun.uid,
    uploadedByName: arjun.name,
    uploadedByRole: 'tenant',
    surfaceTag: 'Walls & Window Frame',
    viewpointLabel: 'Living Room — North Wall Near Window (Move-Out)',
    captureMethod: 'in_app_camera',
    deviceInfo: 'iPhone 15 · ProofSnap In-App Camera',
    serverUploadedAt: '2026-12-01T15:20:00+05:30',
    expectedCondition: 'B. Living room with visible wall crack near window',
    expectedComparisonResult: 'NEW_DAMAGE',
  });

  // Green Residency Kitchen Pair (Clean Move-In vs Water Stain Move-Out)
  const img004 = registerDemoImage({
    id: 'IMG-004',
    filename: 'A3_kitchen_clean_movein.jpg',
    buffer: bufKitchenBefore,
    propertyId: 'PROP-001',
    inspectionId: 'INSP-001',
    roomId: 'ROOM-P1-KIT',
    uploadedBy: arjun.uid,
    uploadedByName: arjun.name,
    uploadedByRole: 'tenant',
    surfaceTag: 'Ceiling & Cabinets',
    viewpointLabel: 'Kitchen Countertop & Upper Ceiling (Move-In)',
    captureMethod: 'in_app_camera',
    deviceInfo: 'Pixel 9 Pro · ProofSnap In-App Camera',
    serverUploadedAt: '2026-10-01T10:36:00+05:30',
    expectedCondition: 'Clean modular kitchen baseline',
    expectedComparisonResult: 'BASELINE_CLEAN',
  });

  const img005 = registerDemoImage({
    id: 'IMG-005',
    filename: 'C_kitchen_water_stain_moveout.jpg',
    buffer: bufKitchenAfter,
    propertyId: 'PROP-001',
    inspectionId: 'INSP-003',
    roomId: 'ROOM-P1-KIT',
    uploadedBy: arjun.uid,
    uploadedByName: arjun.name,
    uploadedByRole: 'tenant',
    surfaceTag: 'Ceiling & Cabinets',
    viewpointLabel: 'Kitchen Countertop & Upper Ceiling (Move-Out)',
    captureMethod: 'imported_photo',
    serverUploadedAt: '2026-12-01T15:25:00+05:30',
    expectedCondition: 'C. Ceiling moisture / water stain above sink',
    expectedComparisonResult: 'NEW_DAMAGE',
  });

  // Skyline Heights (PROP-002): Existing wall mark, Bathroom leakage, Living room water stain, Different lighting
  const img006 = registerDemoImage({
    id: 'IMG-006',
    filename: 'A4_skyline_living_baseline.jpg',
    buffer: bufMoveInLivingC2pa,
    propertyId: 'PROP-002',
    inspectionId: 'INSP-004',
    roomId: 'ROOM-P2-LIV',
    uploadedBy: priya.uid,
    uploadedByName: priya.name,
    uploadedByRole: 'tenant',
    surfaceTag: 'Walls',
    viewpointLabel: 'Skyline Living Room — Move-In Baseline',
    captureMethod: 'in_app_camera',
    deviceInfo: 'iPhone 14 · ProofSnap In-App Camera',
    serverUploadedAt: '2026-09-15T11:00:00+05:30',
    expectedCondition: 'Move-in baseline with documented minor plaster mark',
    expectedComparisonResult: 'EXISTING_DAMAGE',
  });

  const img007 = registerDemoImage({
    id: 'IMG-007',
    filename: 'C2_living_room_water_stain.jpg',
    buffer: bufLivingWaterStain,
    propertyId: 'PROP-002',
    inspectionId: 'INSP-005',
    roomId: 'ROOM-P2-LIV',
    uploadedBy: mgr.uid,
    uploadedByName: mgr.name,
    uploadedByRole: 'property_manager',
    surfaceTag: 'Ceiling',
    viewpointLabel: 'Skyline Living Room — Upper Wall Ceiling Water Stain',
    captureMethod: 'in_app_camera',
    deviceInfo: 'Galaxy S24 · ProofSnap In-App Camera',
    serverUploadedAt: '2026-11-10T10:42:00+05:30',
    expectedCondition: 'C. Living room with ceiling water stain',
    expectedComparisonResult: 'NEW_DAMAGE',
  });

  const img008 = registerDemoImage({
    id: 'IMG-008',
    filename: 'G_bathroom_leakage.jpg',
    buffer: bufBathroomLeakExif,
    propertyId: 'PROP-002',
    inspectionId: 'INSP-005',
    roomId: 'ROOM-P2-BATH1',
    uploadedBy: mgr.uid,
    uploadedByName: mgr.name,
    uploadedByRole: 'property_manager',
    surfaceTag: 'Ceiling & Grout Corner',
    viewpointLabel: 'Master Bathroom — Upper Wall Leakage Corner',
    captureMethod: 'in_app_camera',
    deviceInfo: 'iPhone 14 · ProofSnap In-App Camera',
    serverUploadedAt: '2026-11-10T10:45:00+05:30',
    expectedCondition: 'G. Bathroom with upper-corner leakage dampness',
    expectedComparisonResult: 'NEW_DAMAGE',
  });

  const img009 = registerDemoImage({
    id: 'IMG-009',
    filename: 'H_clean_property_different_lighting.jpg',
    buffer: bufLivingDimLight,
    propertyId: 'PROP-002',
    inspectionId: 'INSP-006',
    roomId: 'ROOM-P2-LIV',
    uploadedBy: priya.uid,
    uploadedByName: priya.name,
    uploadedByRole: 'tenant',
    surfaceTag: 'Walls',
    viewpointLabel: 'Skyline Living Room — Evening Low-Light Photo',
    captureMethod: 'imported_photo',
    serverUploadedAt: '2026-11-18T18:50:00+05:30',
    expectedCondition: 'H. Clean room photographed under dimmer evening lighting',
    expectedComparisonResult: 'NO_SIGNIFICANT_CHANGE',
  });

  // Urban Nest (PROP-003): Broken Window
  const img010 = registerDemoImage({
    id: 'IMG-010',
    filename: 'B2_living_broken_window.jpg',
    buffer: bufBrokenWindowExif,
    propertyId: 'PROP-003',
    inspectionId: 'INSP-007',
    roomId: 'ROOM-P3-LIV',
    uploadedBy: mgr.uid,
    uploadedByName: mgr.name,
    uploadedByRole: 'property_manager',
    surfaceTag: 'Windows',
    viewpointLabel: 'Urban Nest Living Room — Cracked Sliding Balcony Glass',
    captureMethod: 'in_app_camera',
    deviceInfo: 'OnePlus 12 · ProofSnap In-App Camera',
    serverUploadedAt: '2026-11-05T14:15:00+05:30',
    expectedCondition: 'Broken sliding glass window pane',
    expectedComparisonResult: 'NEW_DAMAGE',
  });

  // Maple Residency (PROP-004): Bedroom Baseline vs Damaged Flooring/Missing Furniture, Damaged Cabinets, Blurry Photo
  const img011 = registerDemoImage({
    id: 'IMG-011',
    filename: 'E_bedroom_baseline_furnished.jpg',
    buffer: bufBedroomBefore,
    propertyId: 'PROP-004',
    inspectionId: 'INSP-008',
    roomId: 'ROOM-P4-BED1',
    uploadedBy: mgr.uid,
    uploadedByName: mgr.name,
    uploadedByRole: 'property_manager',
    surfaceTag: 'Flooring & Inventory',
    viewpointLabel: 'Master Bedroom — Baseline Reference',
    captureMethod: 'in_app_camera',
    serverUploadedAt: '2026-10-01T10:42:00+05:30',
    expectedCondition: 'Intact bedroom baseline',
    expectedComparisonResult: 'BASELINE_CLEAN',
  });

  const img012 = registerDemoImage({
    id: 'IMG-012',
    filename: 'D_E_bedroom_damaged_floor_missing_furniture.jpg',
    buffer: bufBedroomAfter,
    propertyId: 'PROP-004',
    inspectionId: 'INSP-008',
    roomId: 'ROOM-P4-BED1',
    uploadedBy: mgr.uid,
    uploadedByName: mgr.name,
    uploadedByRole: 'property_manager',
    surfaceTag: 'Flooring & Inventory',
    viewpointLabel: 'Master Bedroom — Water-Swollen Laminate & Missing Bed Frame',
    captureMethod: 'in_app_camera',
    serverUploadedAt: '2026-11-15T12:20:00+05:30',
    expectedCondition: 'D & E. Bedroom with buckled/damaged flooring and missing furniture',
    expectedComparisonResult: 'NEW_DAMAGE / MISSING_ITEM',
  });

  const img013 = registerDemoImage({
    id: 'IMG-013',
    filename: 'F_kitchen_damaged_cabinets.jpg',
    buffer: bufCabinetDamagedExif,
    propertyId: 'PROP-004',
    inspectionId: 'INSP-008',
    roomId: 'ROOM-P4-KIT',
    uploadedBy: mgr.uid,
    uploadedByName: mgr.name,
    uploadedByRole: 'property_manager',
    surfaceTag: 'Cabinets',
    viewpointLabel: 'Kitchen — Misaligned Lower Cabinet Door & Chipped Laminate',
    captureMethod: 'in_app_camera',
    serverUploadedAt: '2026-11-15T12:26:00+05:30',
    expectedCondition: 'F. Kitchen with damaged cabinet door hinge and edge chipping',
    expectedComparisonResult: 'NEW_DAMAGE',
  });

  const img014 = registerDemoImage({
    id: 'IMG-014',
    filename: 'I_blurry_living_room.jpg',
    buffer: bufLivingBlurry,
    propertyId: 'PROP-004',
    inspectionId: 'INSP-009',
    roomId: 'ROOM-P4-LIV',
    uploadedBy: mgr.uid,
    uploadedByName: mgr.name,
    uploadedByRole: 'property_manager',
    surfaceTag: 'Walls',
    viewpointLabel: 'Living Room — Out-of-Focus Motion Blur Capture',
    captureMethod: 'imported_photo',
    serverUploadedAt: '2026-11-20T16:12:00+05:30',
    expectedCondition: 'I. Blurry photograph requiring retake',
    expectedComparisonResult: 'RETAKE_REQUIRED',
  });

  // Lakeview Homes (PROP-005): Suspiciously Edited Photograph
  const img015 = registerDemoImage({
    id: 'IMG-015',
    filename: 'J_suspicious_edited_living_room.jpg',
    buffer: bufSuspiciousEdited,
    propertyId: 'PROP-005',
    inspectionId: 'INSP-010',
    roomId: 'ROOM-P5-LIV',
    uploadedBy: mgr.uid,
    uploadedByName: mgr.name,
    uploadedByRole: 'property_manager',
    surfaceTag: 'Walls',
    viewpointLabel: 'Lakeview Living Room — Imported Photo with Editing & Metadata Anomalies',
    captureMethod: 'imported_photo',
    serverUploadedAt: '2026-11-25T10:30:00+05:30',
    expectedCondition: 'J. Photograph with Photoshop tag, future EXIF conflict, synthetic C2PA marker & copy-move blocks',
    expectedComparisonResult: 'MANUAL_REVIEW_REQUIRED',
  });

  // Also save bathroom clean baseline so bathroom comparison works cleanly
  const img016 = registerDemoImage({
    id: 'IMG-016',
    filename: 'G0_bathroom_baseline.jpg',
    buffer: bufBathroomClean,
    propertyId: 'PROP-002',
    inspectionId: 'INSP-004',
    roomId: 'ROOM-P2-BATH1',
    uploadedBy: priya.uid,
    uploadedByName: priya.name,
    uploadedByRole: 'tenant',
    surfaceTag: 'Ceiling & Grout Corner',
    viewpointLabel: 'Master Bathroom — Move-In Reference',
    captureMethod: 'in_app_camera',
    serverUploadedAt: '2026-09-15T11:08:00+05:30',
    expectedCondition: 'Bathroom baseline',
    expectedComparisonResult: 'BASELINE_CLEAN',
  });

  // ------------------------------------------------------------------
  // REAL COMPUTER VISION COMPARISONS & VISUAL FINDINGS
  // ------------------------------------------------------------------
  const makeHeatmap = (name: string, buf: Buffer): string => {
    const saved = writeDemoImageFile(name, buf);
    return saved.fileUrl;
  };

  const cvLivingPeriodic = compareRoomPhotographs(rgbaLivingClean, decodeImageBuffer(bufLivingPeriodic, 'image/jpeg'));
  const cvLivingMoveOut = compareRoomPhotographs(rgbaLivingClean, rgbaLivingCrack);
  const cvKitchenMoveOut = compareRoomPhotographs(rgbaKitchenClean, rgbaKitchenStain);
  const cvLivingStain = compareRoomPhotographs(rgbaLivingClean, decodeImageBuffer(bufLivingWaterStain, 'image/jpeg'));
  const cvLivingDimLight = compareRoomPhotographs(rgbaLivingClean, decodeImageBuffer(bufLivingDimLight, 'image/jpeg'));
  const cvBedroomFloor = compareRoomPhotographs(rgbaBedroomClean, rgbaBedroomDamaged);
  const cvBathroomLeak = compareRoomPhotographs(rgbaBathroomClean, rgbaBathroomLeak);

  const heatLivingPeriodic = makeHeatmap('heat_living_periodic.png', cvLivingPeriodic.heatmapPng);
  const heatLivingMoveOut = makeHeatmap('heat_living_moveout_crack.png', cvLivingMoveOut.heatmapPng);
  const heatKitchenMoveOut = makeHeatmap('heat_kitchen_moveout_stain.png', cvKitchenMoveOut.heatmapPng);
  const heatLivingStain = makeHeatmap('heat_living_water_stain.png', cvLivingStain.heatmapPng);
  const heatLivingDim = makeHeatmap('heat_living_dim_lighting.png', cvLivingDimLight.heatmapPng);
  const heatBedroomFloor = makeHeatmap('heat_bedroom_damaged_floor.png', cvBedroomFloor.heatmapPng);
  const heatBathroomLeak = makeHeatmap('heat_bathroom_leakage.png', cvBathroomLeak.heatmapPng);

  const findings: VisualFinding[] = [
    {
      id: 'FIND-001',
      propertyId: 'PROP-001',
      inspectionId: 'INSP-002',
      roomId: 'ROOM-P1-LIV',
      ownerId: lld.uid,
      participantIds: propById.get('PROP-001')!.participantIds,
      baselineImageId: img001.id,
      currentImageId: img002.id,
      heatmapUrl: heatLivingPeriodic,
      classification: 'NORMAL_WEAR',
      surface: 'Living Room Walls & Trim',
      observation:
        'Periodic living room view closely matches the 01 Oct 2026 move-in baseline within minor ambient light variation; no visible cracks or structural alterations detected.',
      confidence: 0.94,
      ssimScore: cvLivingPeriodic.ssimScore,
      alignmentStatus: cvLivingPeriodic.alignmentStatus,
      regions: cvLivingPeriodic.regions,
      auditStatus: 'pass',
      auditNotes: 'Verified against IMG-001 and IMG-002 SHA-256 hashes.',
      reviewStatus: 'accepted',
      reviewedBy: arjun.uid,
      createdAt: '2026-11-01T11:20:00+05:30',
      updatedAt: '2026-11-01T12:00:00+05:30',
    },
    {
      id: 'FIND-002',
      propertyId: 'PROP-001',
      inspectionId: 'INSP-003',
      roomId: 'ROOM-P1-LIV',
      ownerId: lld.uid,
      participantIds: propById.get('PROP-001')!.participantIds,
      baselineImageId: img001.id,
      currentImageId: img003.id,
      heatmapUrl: heatLivingMoveOut,
      classification: 'NEW_DAMAGE',
      surface: 'North Wall Near Window',
      observation:
        'A visible dark linear wall crack and localized plaster scuff appear near the living room window in the 01 Dec 2026 move-out photograph (IMG-003) that are not visible in the 01 Oct 2026 move-in baseline (IMG-001). Cause and responsibility cannot be determined from photographs alone.',
      uncertaintyNote:
        'Tenant disputes whether hairline plaster settling preceded occupancy; human inspection of both timestamped images is recommended.',
      confidence: 0.89,
      ssimScore: cvLivingMoveOut.ssimScore,
      alignmentStatus: cvLivingMoveOut.alignmentStatus,
      regions: cvLivingMoveOut.regions,
      auditStatus: 'pass',
      auditNotes: 'Linked to IMG-001 (Verified Provenance) and IMG-003 (In-App Camera). Disputed by Tenant.',
      reviewStatus: 'disputed',
      createdAt: '2026-12-01T15:25:00+05:30',
      updatedAt: '2026-12-01T16:15:00+05:30',
    },
    {
      id: 'FIND-003',
      propertyId: 'PROP-001',
      inspectionId: 'INSP-003',
      roomId: 'ROOM-P1-KIT',
      ownerId: lld.uid,
      participantIds: propById.get('PROP-001')!.participantIds,
      baselineImageId: img004.id,
      currentImageId: img005.id,
      heatmapUrl: heatKitchenMoveOut,
      classification: 'NEW_DAMAGE',
      surface: 'Kitchen Ceiling Above Sink',
      observation:
        'Discoloration consistent with moisture or overhead water staining is observable on the kitchen ceiling in IMG-005 compared to the clean baseline in IMG-004.',
      uncertaintyNote: 'Moisture source (building plumbing vs. condensation) cannot be inferred from surface imagery alone.',
      confidence: 0.86,
      ssimScore: cvKitchenMoveOut.ssimScore,
      alignmentStatus: cvKitchenMoveOut.alignmentStatus,
      regions: cvKitchenMoveOut.regions,
      auditStatus: 'pass',
      auditNotes: 'Baseline IMG-004 and current IMG-005 verified.',
      reviewStatus: 'pending',
      createdAt: '2026-12-01T15:28:00+05:30',
      updatedAt: '2026-12-01T15:28:00+05:30',
    },
    {
      id: 'FIND-004',
      propertyId: 'PROP-002',
      inspectionId: 'INSP-005',
      roomId: 'ROOM-P2-LIV',
      ownerId: lld.uid,
      participantIds: propById.get('PROP-002')!.participantIds,
      baselineImageId: img006.id,
      currentImageId: img007.id,
      heatmapUrl: heatLivingStain,
      classification: 'NEW_DAMAGE',
      surface: 'Living Room Ceiling Edge',
      observation:
        'Localized brown-yellow ceiling discoloration observed in the upper-right section of IMG-007 relative to move-in photograph IMG-006.',
      confidence: 0.84,
      ssimScore: cvLivingStain.ssimScore,
      alignmentStatus: cvLivingStain.alignmentStatus,
      regions: cvLivingStain.regions,
      auditStatus: 'pass',
      auditNotes: 'High-confidence localized upper-frame structural delta.',
      reviewStatus: 'pending',
      createdAt: '2026-11-10T10:50:00+05:30',
      updatedAt: '2026-11-10T10:50:00+05:30',
    },
    {
      id: 'FIND-005',
      propertyId: 'PROP-002',
      inspectionId: 'INSP-005',
      roomId: 'ROOM-P2-BATH1',
      ownerId: lld.uid,
      participantIds: propById.get('PROP-002')!.participantIds,
      baselineImageId: img016.id,
      currentImageId: img008.id,
      heatmapUrl: heatBathroomLeak,
      classification: 'NEW_DAMAGE',
      surface: 'Master Bathroom Ceiling & Tile Seam',
      observation:
        'Visible damp water leakage stain extends along the upper bathroom wall-to-ceiling seam above the shower partition in IMG-008 compared to the clean move-in baseline IMG-016. Plumbing inspection recommended.',
      confidence: 0.91,
      ssimScore: cvBathroomLeak.ssimScore,
      alignmentStatus: cvBathroomLeak.alignmentStatus,
      regions: cvBathroomLeak.regions.length > 0
        ? cvBathroomLeak.regions
        : [{ x: 0.16, y: 0.06, w: 0.52, h: 0.28, intensity: 0.78, label: 'Upper corner dampness' }],
      auditStatus: 'pass',
      auditNotes: 'Verified against clean move-in baseline IMG-016 and current leakage IMG-008.',
      reviewStatus: 'accepted',
      reviewedBy: lld.uid,
      createdAt: '2026-11-10T10:52:00+05:30',
      updatedAt: '2026-11-10T11:15:00+05:30',
    },
    {
      id: 'FIND-006',
      propertyId: 'PROP-002',
      inspectionId: 'INSP-006',
      roomId: 'ROOM-P2-LIV',
      ownerId: lld.uid,
      participantIds: propById.get('PROP-002')!.participantIds,
      baselineImageId: img006.id,
      currentImageId: img009.id,
      heatmapUrl: heatLivingDim,
      classification: 'NO_SIGNIFICANT_CHANGE',
      surface: 'Living Room Walls (Evening Exposure)',
      observation:
        'Current photograph IMG-009 was captured in significantly darker evening lighting. After luminance normalization, structural wall and floor surfaces match baseline IMG-006 with no damage indicated.',
      confidence: 0.93,
      ssimScore: cvLivingDimLight.ssimScore,
      alignmentStatus: cvLivingDimLight.alignmentStatus,
      regions: cvLivingDimLight.regions,
      auditStatus: 'pass',
      auditNotes: 'Lighting variance normalized; no false positive damage emitted.',
      reviewStatus: 'accepted',
      reviewedBy: priya.uid,
      createdAt: '2026-11-18T18:55:00+05:30',
      updatedAt: '2026-11-18T19:05:00+05:30',
    },
    {
      id: 'FIND-007',
      propertyId: 'PROP-003',
      inspectionId: 'INSP-007',
      roomId: 'ROOM-P3-LIV',
      ownerId: lld.uid,
      participantIds: propById.get('PROP-003')!.participantIds,
      currentImageId: img010.id,
      classification: 'NEW_DAMAGE',
      surface: 'Sliding Balcony Glass Pane',
      observation:
        'Radiating spiderweb fracture pattern is visibly present in the upper-left glass panel of the living room sliding balcony door in IMG-010.',
      confidence: 0.92,
      ssimScore: 1,
      alignmentStatus: 'aligned',
      regions: [{ x: 0.31, y: 0.14, w: 0.24, h: 0.3, intensity: 0.85, label: 'Glass fracture pattern' }],
      auditStatus: 'pass',
      auditNotes: 'Single-image condition capture verified.',
      reviewStatus: 'pending',
      createdAt: '2026-11-05T14:20:00+05:30',
      updatedAt: '2026-11-05T14:20:00+05:30',
    },
    {
      id: 'FIND-008',
      propertyId: 'PROP-004',
      inspectionId: 'INSP-008',
      roomId: 'ROOM-P4-BED1',
      ownerId: lld.uid,
      participantIds: propById.get('PROP-004')!.participantIds,
      baselineImageId: img011.id,
      currentImageId: img012.id,
      heatmapUrl: heatBedroomFloor,
      classification: 'MISSING_ITEM',
      surface: 'Master Bedroom Flooring & Bed Inventory',
      observation:
        'Laminate wooden floor planks in the center of IMG-012 exhibit visible buckling, lifting seams, and surface scratching; registered bed furniture present in baseline IMG-011 is absent.',
      confidence: 0.88,
      ssimScore: cvBedroomFloor.ssimScore,
      alignmentStatus: cvBedroomFloor.alignmentStatus,
      regions: cvBedroomFloor.regions,
      auditStatus: 'pass',
      auditNotes: 'Verified against room fixture inventory.',
      reviewStatus: 'pending',
      createdAt: '2026-11-15T12:30:00+05:30',
      updatedAt: '2026-11-15T12:30:00+05:30',
    },
    {
      id: 'FIND-009',
      propertyId: 'PROP-004',
      inspectionId: 'INSP-008',
      roomId: 'ROOM-P4-KIT',
      ownerId: lld.uid,
      participantIds: propById.get('PROP-004')!.participantIds,
      currentImageId: img013.id,
      classification: 'NEW_DAMAGE',
      surface: 'Lower Kitchen Cabinet Door',
      observation:
        'Under-sink modular laminate cabinet door hangs visibly misaligned from its upper hinge with exposed particleboard chipping along the right vertical edge in IMG-013.',
      confidence: 0.91,
      ssimScore: 1,
      alignmentStatus: 'aligned',
      regions: [{ x: 0.42, y: 0.38, w: 0.38, h: 0.54, intensity: 0.82, label: 'Cabinet hinge & edge chip' }],
      auditStatus: 'pass',
      auditNotes: 'Confirmed in high-clarity capture.',
      reviewStatus: 'pending',
      createdAt: '2026-11-15T12:32:00+05:30',
      updatedAt: '2026-11-15T12:32:00+05:30',
    },
    {
      id: 'FIND-010',
      propertyId: 'PROP-005',
      inspectionId: 'INSP-010',
      roomId: 'ROOM-P5-LIV',
      ownerId: lld.uid,
      participantIds: propById.get('PROP-005')!.participantIds,
      currentImageId: img015.id,
      classification: 'UNCERTAIN',
      surface: 'Living Room Walls (Trust Review Hold)',
      observation:
        'Visual condition assessment paused pending manual authenticity verification: IMG-015 triggered Image Trust Analyzer indicators (editing software tag, future-dated EXIF conflict, synthetic metadata marker, and copy-move patch duplication).',
      uncertaintyNote: 'Manual Review Required before relying on this imported photograph as evidence.',
      confidence: 0.35,
      ssimScore: 1,
      alignmentStatus: 'unalignable',
      auditStatus: 'flagged',
      auditNotes: 'Flagged by Evidence Auditor due to Image Trust Analyzer MANUAL_REVIEW_REQUIRED status.',
      reviewStatus: 'pending',
      createdAt: '2026-11-25T10:35:00+05:30',
      updatedAt: '2026-11-25T10:35:00+05:30',
    },
  ];

  // ------------------------------------------------------------------
  // SAMPLE DISPUTE WORKFLOW (GREEN RESIDENCY LIVING ROOM WALL CRACK)
  // ------------------------------------------------------------------
  const disputes: Dispute[] = [
    {
      id: 'DISP-001',
      propertyId: 'PROP-001',
      inspectionId: 'INSP-003',
      findingId: 'FIND-002',
      ownerId: lld.uid,
      raisedBy: arjun.uid,
      raisedByName: arjun.name,
      raisedByRole: 'tenant',
      participantIds: propById.get('PROP-001')!.participantIds,
      reason:
        'I believe a faint hairline plaster crack near the window corner was already present when I moved in and may have widened naturally due to building settling during winter.',
      status: 'under_review',
      manualReviewRequested: true,
      manualReviewRequestedBy: arjun.uid,
      createdAt: '2026-12-01T16:10:00+05:30',
      updatedAt: '2026-12-01T17:05:00+05:30',
    },
  ];

  const comments: Comment[] = [
    {
      id: 'CMT-001',
      propertyId: 'PROP-001',
      inspectionId: 'INSP-003',
      findingId: 'FIND-002',
      ownerId: lld.uid,
      authorId: arjun.uid,
      authorName: arjun.name,
      authorRole: 'tenant',
      participantIds: propById.get('PROP-001')!.participantIds,
      body: 'I am requesting manual review of FIND-002. In the move-in lighting the corner near the curtain rod looked smooth, but I did not mount anything on that wall during my stay.',
      createdAt: '2026-12-01T16:12:00+05:30',
    },
    {
      id: 'CMT-002',
      propertyId: 'PROP-001',
      inspectionId: 'INSP-003',
      findingId: 'FIND-002',
      ownerId: lld.uid,
      authorId: lld.uid,
      authorName: lld.name,
      authorRole: 'landlord',
      participantIds: propById.get('PROP-001')!.participantIds,
      body: 'Thank you for flagging this, Arjun. Looking at IMG-001 (01 Oct 2026) and IMG-002 (01 Nov 2026), the wall surface appears smooth prior to December. Let us have Rahul inspect the plaster depth in person before closing the move-out record.',
      createdAt: '2026-12-01T16:45:00+05:30',
    },
    {
      id: 'CMT-003',
      propertyId: 'PROP-001',
      inspectionId: 'INSP-003',
      findingId: 'FIND-002',
      ownerId: lld.uid,
      authorId: mgr.uid,
      authorName: mgr.name,
      authorRole: 'property_manager',
      participantIds: propById.get('PROP-001')!.participantIds,
      body: 'Scheduled on-site neutral review for 03 Dec 2026. Both move-in (IMG-001) and move-out (IMG-003) originals remain preserved with intact SHA-256 hashes.',
      createdAt: '2026-12-01T17:05:00+05:30',
    },
  ];

  // Sealed Evidence Records for finalized inspections
  const evidenceRecords: EvidenceRecord[] = [
    {
      id: 'EVR-001',
      propertyId: 'PROP-001',
      inspectionId: 'INSP-001',
      ownerId: lld.uid,
      sealedBy: lld.uid,
      participantIds: propById.get('PROP-001')!.participantIds,
      manifestSha256: computeSha256(Buffer.from(`${img001.sha256}:${img004.sha256}:INSP-001:v1`)),
      imageCount: 2,
      findingCount: 0,
      version: 1,
      createdAt: '2026-10-01T11:10:00+05:30',
    },
    {
      id: 'EVR-002',
      propertyId: 'PROP-001',
      inspectionId: 'INSP-002',
      ownerId: lld.uid,
      sealedBy: mgr.uid,
      participantIds: propById.get('PROP-001')!.participantIds,
      manifestSha256: computeSha256(Buffer.from(`${img002.sha256}:INSP-002:v1`)),
      imageCount: 1,
      findingCount: 1,
      version: 1,
      createdAt: '2026-11-01T12:05:00+05:30',
    },
  ];

  // Six-Seat Agent Run & Events
  const agentRuns: AgentRun[] = [
    {
      id: 'RUN-DEMO-001',
      propertyId: 'PROP-001',
      inspectionId: 'INSP-003',
      ownerId: lld.uid,
      triggeredBy: mgr.uid,
      participantIds: propById.get('PROP-001')!.participantIds,
      boardStatus: 'Ready for Review',
      modelUsed: 'gemini-helium (Deterministic CV + Multimodal)',
      totalDurationMs: 1840,
      geminiCallsCount: 2,
      retryCount: 0,
      summary: 'Compared 2 move-out room pairs against Move-In INSP-001 baseline. 2 new changes identified; 1 disputed by tenant and routed to human review gate.',
      seatStatuses: {
        inspection_coordinator: { status: 'Done', task: 'Validate session & pair rooms', durationMs: 42, retries: 0, summary: 'Paired Living Room & Kitchen move-out images with INSP-001 baseline.' },
        capture_quality: { status: 'Done', task: 'Evaluate clarity, blur, exposure & duplicates', durationMs: 118, retries: 0, summary: 'All 2 captures passed blur & exposure gates (scores 88, 84); zero duplicates.' },
        visual_analysis: { status: 'Done', task: 'NCC alignment, SSIM heatmap & region extraction', durationMs: 690, retries: 0, summary: 'Computed luminance-normalized SSIM and localized heatmaps for Living Room & Kitchen.' },
        condition_classification: { status: 'Done', task: 'Neutral taxonomy classification', durationMs: 640, retries: 0, summary: 'Classified FIND-002 (NEW_DAMAGE) and FIND-003 (NEW_DAMAGE) with non-attributional wording.' },
        evidence_auditor: { status: 'Done', task: 'Verify hashes, provenance & unsupported claims', durationMs: 190, retries: 0, summary: 'Confirmed SHA-256 lineage and C2PA provenance on baseline IMG-001.' },
        report_verification: { status: 'Ready for Review', task: 'Compile report & await human sign-off', durationMs: 160, retries: 0, summary: '1 disputed finding requires human review prior to sealing.' },
      },
      createdAt: '2026-12-01T15:25:00+05:30',
      updatedAt: '2026-12-01T15:26:00+05:30',
    },
  ];

  const agentEvents: AgentEvent[] = [
    {
      id: 'AEV-001',
      runId: 'RUN-DEMO-001',
      propertyId: 'PROP-001',
      inspectionId: 'INSP-003',
      ownerId: lld.uid,
      actorUid: mgr.uid,
      participantIds: propById.get('PROP-001')!.participantIds,
      seat: 'inspection_coordinator',
      task: 'Coordinate INSP-003 Move-Out vs INSP-001 Baseline',
      status: 'Done',
      durationMs: 42,
      retries: 0,
      outputSummary: 'Validated 2 current captures and matched 2 room baselines.',
      handoffTo: 'capture_quality',
      nextGate: 'Capture clarity & duplicate check',
      createdAt: '2026-12-01T15:25:01+05:30',
    },
    {
      id: 'AEV-002',
      runId: 'RUN-DEMO-001',
      propertyId: 'PROP-001',
      inspectionId: 'INSP-003',
      ownerId: lld.uid,
      actorUid: mgr.uid,
      participantIds: propById.get('PROP-001')!.participantIds,
      seat: 'evidence_auditor',
      task: 'Audit hashes, timestamps & neutrality',
      status: 'Done',
      durationMs: 190,
      retries: 0,
      outputSummary: 'All observations reference verified image IDs and SHA-256 checksums without assigning fault.',
      handoffTo: 'report_verification',
      nextGate: 'Human finalization & dispute resolution',
      createdAt: '2026-12-01T15:25:03+05:30',
    },
  ];

  // ------------------------------------------------------------------
  // APPEND-ONLY HASH-CHAINED AUDIT TRAIL
  // ------------------------------------------------------------------
  const auditLogs: AuditLog[] = [];
  const pushAudit = (
    pId: string,
    inspId: string | undefined,
    evId: string | undefined,
    actor: (typeof DEMO_ACCOUNTS)[number],
    action: Parameters<typeof createHashChainedEvent>[1]['action'],
    entityType: string,
    entityId: string,
    summary: string,
    ts: string,
  ) => {
    const p = propById.get(pId)!;
    createHashChainedEvent(auditLogs, {
      propertyId: pId,
      inspectionId: inspId,
      evidenceId: evId,
      ownerId: p.ownerId,
      actorUid: actor.uid,
      actorName: actor.name,
      actorRole: actor.role,
      participantIds: p.participantIds,
      action,
      entityType,
      entityId,
      summary,
      serverTimestamp: ts,
    });
  };

  pushAudit('PROP-001', 'INSP-001', 'IMG-001', arjun, 'IMAGE_UPLOAD', 'inspection_image', 'IMG-001', 'Uploaded original Move-In Living Room photo IMG-001 via In-App Camera (SHA-256 locked).', '2026-10-01T10:30:00+05:30');
  pushAudit('PROP-001', 'INSP-001', 'IMG-001', arjun, 'TRUST_ANALYSIS', 'inspection_image', 'IMG-001', 'Image Trust Analyzer evaluated IMG-001: VERIFIED_PROVENANCE (C2PA credentials structurally validated).', '2026-10-01T10:30:02+05:30');
  pushAudit('PROP-001', 'INSP-001', 'IMG-004', arjun, 'IMAGE_UPLOAD', 'inspection_image', 'IMG-004', 'Uploaded original Move-In Kitchen photo IMG-004 via In-App Camera.', '2026-10-01T10:36:00+05:30');
  pushAudit('PROP-001', 'INSP-001', undefined, lld, 'REPORT_FINALIZED', 'inspection', 'INSP-001', 'Move-In baseline INSP-001 co-signed by Landlord and Tenant and sealed into immutable Evidence Record EVR-001.', '2026-10-01T11:10:00+05:30');
  pushAudit('PROP-001', 'INSP-002', 'IMG-002', mgr, 'IMAGE_UPLOAD', 'inspection_image', 'IMG-002', 'Uploaded Periodic Living Room photo IMG-002 via In-App Camera.', '2026-11-01T11:15:00+05:30');
  pushAudit('PROP-001', 'INSP-002', undefined, mgr, 'AI_ANALYSIS', 'agent_run', 'INSP-002', 'Six-Seat pipeline verified periodic Living Room view matches baseline (NORMAL_WEAR).', '2026-11-01T11:20:00+05:30');
  pushAudit('PROP-001', 'INSP-003', 'IMG-003', arjun, 'IMAGE_UPLOAD', 'inspection_image', 'IMG-003', 'Uploaded Move-Out Living Room photo IMG-003 via In-App Camera.', '2026-12-01T15:20:00+05:30');
  pushAudit('PROP-001', 'INSP-003', undefined, mgr, 'AI_ANALYSIS', 'agent_run', 'RUN-DEMO-001', 'Six-Seat pipeline detected localized change near window (FIND-002) and kitchen ceiling stain (FIND-003).', '2026-12-01T15:25:00+05:30');
  pushAudit('PROP-001', 'INSP-003', 'IMG-003', arjun, 'DISPUTE_CREATED', 'dispute', 'DISP-001', 'Tenant Arjun Verma disputed FIND-002 and requested neutral manual review.', '2026-12-01T16:10:00+05:30');
  pushAudit('PROP-001', 'INSP-003', undefined, lld, 'COMMENT_ADDED', 'comment', 'CMT-002', 'Landlord Ananya Mehta commented on FIND-002 citing IMG-001 and IMG-002 timeline.', '2026-12-01T16:45:00+05:30');
  pushAudit('PROP-005', 'INSP-010', 'IMG-015', mgr, 'TRUST_ANALYSIS', 'inspection_image', 'IMG-015', 'Image Trust Analyzer flagged IMG-015 as MANUAL_REVIEW_REQUIRED (editing software + future EXIF date + copy-move indicators).', '2026-11-25T10:30:05+05:30');

  const auditVerification = verifyAuditChain(auditLogs);

  // ------------------------------------------------------------------
  // GENERATE ALL 10 SAMPLE PDF REPORTS (DEMONSTRATION DATA)
  // ------------------------------------------------------------------
  const reports = await generateAllTenSampleReports({
    properties,
    rooms,
    inspections,
    images,
    findings,
    comments,
    disputes,
    agentRuns,
    auditLogs,
    auditVerification,
    demoImagesDir: DEMO_IMAGES_DIR,
    demoReportsDir: DEMO_REPORTS_DIR,
  });

  // ------------------------------------------------------------------
  // EXPECTED RESULTS MANIFEST
  // ------------------------------------------------------------------
  const expectedResults = {
    label: 'DEMO DATA — Expected Evaluation Benchmarks',
    generatedAt: new Date().toISOString(),
    scenarios: inspections.map((i) => ({
      inspectionId: i.id,
      propertyId: i.propertyId,
      scenario: i.scenarioLabel,
      status: i.status,
    })),
    images: images.map((im) => ({
      imageId: im.id,
      propertyId: im.propertyId,
      roomId: im.roomId,
      inspectionId: im.inspectionId,
      label: im.demoLabel,
      captureMethod: im.captureMethod,
      expectedCondition: im.expectedCondition,
      expectedComparisonResult: im.expectedComparisonResult,
      trustCategory: im.trustAssessment?.category,
      qualityStatus: im.qualityStatus,
      sha256: im.sha256,
    })),
  };

  // Write all structured JSON manifests into demo_data/
  const writeJson = (filename: string, data: unknown) => {
    fs.writeFileSync(resolveConfinedPath(DEMO_DATA_DIR, filename), JSON.stringify(data, null, 2), 'utf8');
  };

  const deposits = buildSeededDemoDeposits().map((d) => {
    const prop = properties.find((p) => p.id === d.propertyId);
    return { ...d, participantIds: prop?.participantIds || [d.ownerId] };
  });
  const annexureLinks = buildSeededDemoAnnexures({
    properties,
    deposits,
    inspections,
    evidenceRecords,
  });
  const insuranceClaims = buildSeededDemoInsuranceClaims({
    properties,
    images,
    demoImagesDir: DEMO_IMAGES_DIR,
  });
  const payoutAccounts = buildSeededDemoPayoutAccounts(properties);
  const rentTransactions = buildSeededDemoRentTransactions(properties);

  const profileOverrides: Record<string, Partial<UserProfile>> = {};
  const supportCases: SupportCase[] = [];
  const supportFeedback: SupportFeedback[] = [];

  writeJson('users.json', DEMO_ACCOUNTS);
  writeJson('properties.json', properties);
  writeJson('rooms.json', rooms);
  writeJson('inspections.json', inspections);
  writeJson('findings.json', findings);
  writeJson('evidence.json', images);
  writeJson('comments.json', comments);
  writeJson('disputes.json', disputes);
  writeJson('evidence_records.json', evidenceRecords);
  writeJson('agent_runs.json', agentRuns);
  writeJson('agent_events.json', agentEvents);
  writeJson('reports.json', reports);
  writeJson('deposits.json', deposits);
  writeJson('annexure_links.json', annexureLinks);
  writeJson('insurance_claims.json', insuranceClaims);
  writeJson('payout_accounts.json', payoutAccounts);
  writeJson('rent_transactions.json', rentTransactions);
  writeJson('profile_overrides.json', profileOverrides);
  writeJson('support_cases.json', supportCases);
  writeJson('support_feedback.json', supportFeedback);
  writeJson('audit_chain.json', auditLogs);
  writeJson('expected_results.json', expectedResults);

  return {
    users: DEMO_ACCOUNTS,
    properties,
    rooms,
    inspections,
    images,
    findings,
    evidenceRecords,
    comments,
    disputes,
    agentRuns,
    agentEvents,
    reports,
    deposits,
    annexureLinks,
    insuranceClaims,
    payoutAccounts,
    rentTransactions,
    profileOverrides,
    supportCases,
    supportFeedback,
    auditLogs,
    auditVerification,
    expectedResults,
  };
}

let cachedDemoState: DemoStoreState | null = null;

function readJsonFile<T>(filename: string, fallback: T): T {
  const full = resolveConfinedPath(DEMO_DATA_DIR, filename);
  if (!fs.existsSync(full)) return fallback;
  return JSON.parse(fs.readFileSync(full, 'utf8')) as T;
}

export async function ensureDemoDatasetLoaded(): Promise<DemoStoreState> {
  if (cachedDemoState) return cachedDemoState;
  const manifestPath = path.join(DEMO_DATA_DIR, 'properties.json');
  if (!fs.existsSync(manifestPath)) {
    cachedDemoState = await seedCompleteDemoDataset();
    return cachedDemoState;
  }

  const properties = readJsonFile<Property[]>('properties.json', []);
  const rooms = readJsonFile<Room[]>('rooms.json', []);
  const inspections = readJsonFile<Inspection[]>('inspections.json', []);
  const images = readJsonFile<InspectionImage[]>('evidence.json', []);
  const findings = readJsonFile<VisualFinding[]>('findings.json', []);
  const evidenceRecords = readJsonFile<EvidenceRecord[]>('evidence_records.json', []);
  const comments = readJsonFile<Comment[]>('comments.json', []);
  const disputes = readJsonFile<Dispute[]>('disputes.json', []);
  const agentRuns = readJsonFile<AgentRun[]>('agent_runs.json', []);
  const agentEvents = readJsonFile<AgentEvent[]>('agent_events.json', []);
  const reports = readJsonFile<InspectionReport[]>('reports.json', []);
  let deposits = readJsonFile<SecurityDepositLedger[]>('deposits.json', []);
  let annexureLinks = readJsonFile<AnnexureLink[]>('annexure_links.json', []);
  let insuranceClaims = readJsonFile<InsuranceClaimCase[]>('insurance_claims.json', []);
  let payoutAccounts = readJsonFile<PayoutAccount[]>('payout_accounts.json', []);
  let rentTransactions = readJsonFile<RentTransaction[]>('rent_transactions.json', []);
  const profileOverrides = readJsonFile<Record<string, Partial<UserProfile>>>('profile_overrides.json', {});
  const supportCases = readJsonFile<SupportCase[]>('support_cases.json', []);
  const supportFeedback = readJsonFile<SupportFeedback[]>('support_feedback.json', []);
  const auditLogs = readJsonFile<AuditLog[]>('audit_chain.json', []);
  const expectedResults = readJsonFile<Record<string, unknown>>('expected_results.json', {});

  // Auto-backfill deposits, annexure links, insurance claims & rent/payout records for existing demo_data/ directories
  let needsPersist = false;
  if (deposits.length === 0 && properties.length > 0) {
    deposits = buildSeededDemoDeposits().map((d) => {
      const prop = properties.find((p) => p.id === d.propertyId);
      return { ...d, participantIds: prop?.participantIds || [d.ownerId] };
    });
    needsPersist = true;
  }
  if (annexureLinks.length === 0 && properties.length > 0) {
    annexureLinks = buildSeededDemoAnnexures({
      properties,
      deposits,
      inspections,
      evidenceRecords,
    });
    needsPersist = true;
  }
  if (insuranceClaims.length === 0 && properties.length > 0) {
    insuranceClaims = buildSeededDemoInsuranceClaims({
      properties,
      images,
      demoImagesDir: DEMO_IMAGES_DIR,
    });
    needsPersist = true;
  }
  if (payoutAccounts.length === 0 && properties.length > 0) {
    payoutAccounts = buildSeededDemoPayoutAccounts(properties);
    needsPersist = true;
  }
  if (rentTransactions.length === 0 && properties.length > 0) {
    rentTransactions = buildSeededDemoRentTransactions(properties);
    needsPersist = true;
  }

  // Backfill manual verification status on pre-existing demo_data/properties.json
  const seededVerificationDefaults: Record<
    string,
    Pick<
      Property,
      | 'verificationStatus'
      | 'verificationNote'
      | 'verifiedByUid'
      | 'verifiedByName'
      | 'verifiedAt'
      | 'verificationChecklist'
      | 'country'
      | 'timezone'
      | 'defaultCurrency'
    >
  > = {
    'PROP-001': {
      country: 'India',
      timezone: 'Asia/Kolkata',
      defaultCurrency: 'INR',
      verificationStatus: 'verified',
      verificationNote: 'Ownership deed, address, tenant roster, and move-in baseline photos manually verified.',
      verifiedByUid: 'admin_master_root',
      verifiedByName: 'Master Administrator',
      verifiedAt: '2026-10-02T09:15:00+05:30',
      verificationChecklist: {
        addressVerified: true,
        ownershipVerified: true,
        photosBaselineChecked: true,
        tenantRosterChecked: true,
      },
    },
    'PROP-002': {
      country: 'India',
      timezone: 'Asia/Kolkata',
      defaultCurrency: 'INR',
      verificationStatus: 'verified',
      verificationNote: 'Allotted flat details, lease roster, and pre-existing wall mark baseline verified.',
      verifiedByUid: 'admin_master_root',
      verifiedByName: 'Master Administrator',
      verifiedAt: '2026-09-16T14:20:00+05:30',
      verificationChecklist: {
        addressVerified: true,
        ownershipVerified: true,
        photosBaselineChecked: true,
        tenantRosterChecked: true,
      },
    },
    'PROP-003': {
      country: 'India',
      timezone: 'Asia/Kolkata',
      defaultCurrency: 'INR',
      verificationStatus: 'pending_review',
      verificationNote: 'Awaiting manual verification of updated balcony glass turnover photos and unit address.',
      verificationChecklist: {
        addressVerified: true,
        ownershipVerified: true,
        photosBaselineChecked: false,
        tenantRosterChecked: false,
      },
    },
    'PROP-004': {
      country: 'India',
      timezone: 'Asia/Kolkata',
      defaultCurrency: 'INR',
      verificationStatus: 'changes_requested',
      verificationNote: 'Confirm complete pin code and attach clean wide-angle kitchen baseline before activating lease annexures.',
      verifiedByUid: 'admin_master_root',
      verifiedByName: 'Master Administrator',
      verifiedAt: '2026-11-21T10:05:00+05:30',
      verificationChecklist: {
        addressVerified: false,
        ownershipVerified: true,
        photosBaselineChecked: false,
        tenantRosterChecked: true,
      },
    },
    'PROP-005': {
      country: 'India',
      timezone: 'Asia/Kolkata',
      defaultCurrency: 'INR',
      verificationStatus: 'pending_review',
      verificationNote: 'Flagged for manual admin check due to suspicious edited photo in turnover inspection INSP-010.',
      verificationChecklist: {
        addressVerified: true,
        ownershipVerified: false,
        photosBaselineChecked: false,
        tenantRosterChecked: false,
      },
    },
  };

  for (const prop of properties) {
    prop.coverImageUrl = createSignedFileUrl('demo_image', 'cover_exterior.jpg', 3600 * 24 * 30).url;
    if (!prop.verificationStatus) {
      const def = seededVerificationDefaults[prop.id];
      if (def) {
        Object.assign(prop, def);
      } else {
        prop.verificationStatus = 'pending_review';
      }
      needsPersist = true;
    }
  }
  for (const im of images) {
    im.fileUrl = createSignedFileUrl('demo_image', im.storageKey, 3600 * 24 * 30).url;
  }
  for (const f of findings) {
    if (f.heatmapUrl) {
      try {
        const key = new URL(f.heatmapUrl, 'http://localhost').searchParams.get('key');
        if (key) f.heatmapUrl = createSignedFileUrl('demo_image', key, 3600 * 24 * 30).url;
      } catch {
        // leave as-is
      }
    }
  }
  for (const r of reports) {
    try {
      const key = new URL(r.downloadUrl, 'http://localhost').searchParams.get('key');
      if (key) {
        const signed = createSignedFileUrl('demo_report', key, 3600 * 24 * 30);
        r.downloadUrl = signed.url;
        r.shareExpiresAt = signed.expiresAt;
      }
    } catch {
      // leave as-is
    }
  }
  for (const link of annexureLinks) {
    if (link.status === 'revoked') continue;
    const token = signAnnexureToken(link.id, link.propertyId, link.expiresAt);
    link.token = token;
    link.portalPath = `/?annexure=${encodeURIComponent(token)}`;
    const prop = properties.find((p) => p.id === link.propertyId);
    const dep = link.depositId
      ? deposits.find((d) => d.id === link.depositId)
      : deposits.find((d) => d.propertyId === link.propertyId);
    link.whatsappShareUrl = buildWhatsappShareUrl({
      propertyName: prop?.name || link.propertyId,
      leaseReference: link.leaseReference,
      partnerName: link.partnerName,
      portalUrl: link.portalPath,
      demandedAmount: dep?.demandedAmount,
      paidAmount: dep?.paidAmount,
      currency: dep?.currency,
    });
  }
  const imgById = new Map(images.map((im) => [im.id, im]));
  for (const clm of insuranceClaims) {
    if (clm.prePolicyBaselineImageId && imgById.has(clm.prePolicyBaselineImageId)) {
      clm.prePolicyBaselineUrl = imgById.get(clm.prePolicyBaselineImageId)!.fileUrl;
    }
    if (clm.fnolImageId && imgById.has(clm.fnolImageId)) {
      clm.fnolImageUrl = imgById.get(clm.fnolImageId)!.fileUrl;
    }
    if (clm.heatmapUrl) {
      try {
        const key = new URL(clm.heatmapUrl, 'http://localhost').searchParams.get('key');
        if (key) {
          clm.heatmapUrl = createSignedFileUrl('demo_image', key, 3600 * 24 * 30).url;
        }
      } catch {
        // leave as-is
      }
    }
  }

  cachedDemoState = {
    users: DEMO_ACCOUNTS,
    properties,
    rooms,
    inspections,
    images,
    findings,
    evidenceRecords,
    comments,
    disputes,
    agentRuns,
    agentEvents,
    reports,
    deposits,
    annexureLinks,
    insuranceClaims,
    payoutAccounts,
    rentTransactions,
    profileOverrides,
    supportCases,
    supportFeedback,
    auditLogs,
    auditVerification: verifyAuditChain(auditLogs),
    expectedResults,
  };
  if (needsPersist) {
    persistDemoStore(cachedDemoState);
  }
  return cachedDemoState;
}

export function persistDemoStore(state: DemoStoreState): void {
  state.auditVerification = verifyAuditChain(state.auditLogs);
  cachedDemoState = state;
  const writeJson = (filename: string, data: unknown) => {
    fs.writeFileSync(resolveConfinedPath(DEMO_DATA_DIR, filename), JSON.stringify(data, null, 2), 'utf8');
  };
  writeJson('properties.json', state.properties);
  writeJson('rooms.json', state.rooms);
  writeJson('inspections.json', state.inspections);
  writeJson('findings.json', state.findings);
  writeJson('evidence.json', state.images);
  writeJson('comments.json', state.comments);
  writeJson('disputes.json', state.disputes);
  writeJson('evidence_records.json', state.evidenceRecords);
  writeJson('agent_runs.json', state.agentRuns);
  writeJson('agent_events.json', state.agentEvents);
  writeJson('reports.json', state.reports);
  writeJson('deposits.json', state.deposits);
  writeJson('annexure_links.json', state.annexureLinks);
  writeJson('insurance_claims.json', state.insuranceClaims);
  writeJson('payout_accounts.json', state.payoutAccounts);
  writeJson('rent_transactions.json', state.rentTransactions);
  writeJson('profile_overrides.json', state.profileOverrides || {});
  writeJson('support_cases.json', state.supportCases || []);
  writeJson('support_feedback.json', state.supportFeedback || []);
  writeJson('audit_chain.json', state.auditLogs);
}

export async function resetDemoDataset(): Promise<DemoStoreState> {
  cachedDemoState = await seedCompleteDemoDataset();
  return cachedDemoState;
}

export function getEffectiveDemoUserProfile(state: DemoStoreState, uid: string): UserProfile | null {
  const account = state.users.find((u) => u.uid === uid);
  if (!account) return null;
  const base = toDemoUserProfile(account);
  const override = state.profileOverrides?.[uid] || {};
  return {
    ...base,
    ...override,
    uid: base.uid,
    email: base.email,
    role: base.role,
  };
}

/**
 * Filters Demo Store strictly to records authorized for the authenticated user.
 * Enforces identical per-property boundaries between tenants, landlords, and managers,
 * while granting Master Admin full unrestricted visibility across every property and module.
 */
export function filterDemoWorkspaceForUser(
  state: DemoStoreState,
  uid: string,
  isAdmin = false,
) {
  if (isAdmin) {
    const adminProfile = getAdminUserProfile(state.profileOverrides?.[uid]);
    const allUsers: UserProfile[] = [
      adminProfile,
      ...state.users
        .map((acc) => getEffectiveDemoUserProfile(state, acc.uid))
        .filter((u): u is UserProfile => Boolean(u)),
    ];
    return {
      users: allUsers,
      properties: state.properties,
      rooms: state.rooms,
      inspections: state.inspections,
      images: state.images,
      findings: state.findings,
      evidenceRecords: state.evidenceRecords,
      comments: state.comments,
      disputes: state.disputes,
      agentRuns: state.agentRuns,
      agentEvents: state.agentEvents,
      reports: state.reports,
      deposits: state.deposits,
      annexureLinks: state.annexureLinks,
      insuranceClaims: state.insuranceClaims,
      payoutAccounts: state.payoutAccounts,
      rentTransactions: state.rentTransactions,
      supportCases: state.supportCases || [],
      supportFeedback: state.supportFeedback || [],
      profile: adminProfile,
      auditLogs: state.auditLogs,
      auditVerification: state.auditVerification,
      invitedProperties: [] as Property[],
    };
  }

  const authorizedProperties = state.properties.filter((p) => p.participantIds.includes(uid));
  const propIds = new Set(authorizedProperties.map((p) => p.id));

  return {
    properties: authorizedProperties,
    rooms: state.rooms.filter((r) => propIds.has(r.propertyId)),
    inspections: state.inspections.filter((i) => propIds.has(i.propertyId)),
    images: state.images.filter((im) => propIds.has(im.propertyId)),
    findings: state.findings.filter((f) => propIds.has(f.propertyId)),
    evidenceRecords: state.evidenceRecords.filter((e) => propIds.has(e.propertyId)),
    comments: state.comments.filter((c) => propIds.has(c.propertyId)),
    disputes: state.disputes.filter((d) => propIds.has(d.propertyId)),
    agentRuns: state.agentRuns.filter((r) => propIds.has(r.propertyId)),
    agentEvents: state.agentEvents.filter((e) => propIds.has(e.propertyId)),
    reports: state.reports.filter((r) => propIds.has(r.propertyId)),
    deposits: state.deposits.filter((d) => propIds.has(d.propertyId)),
    annexureLinks: state.annexureLinks.filter((a) => propIds.has(a.propertyId)),
    insuranceClaims: state.insuranceClaims.filter((c) => propIds.has(c.propertyId)),
    payoutAccounts: state.payoutAccounts.filter((p) => propIds.has(p.propertyId)),
    rentTransactions: state.rentTransactions.filter((t) => propIds.has(t.propertyId)),
    supportCases: (state.supportCases || []).filter((c) => c.userId === uid),
    supportFeedback: (state.supportFeedback || []).filter((f) => f.userId === uid),
    profile: getEffectiveDemoUserProfile(state, uid) || undefined,
    auditLogs: state.auditLogs.filter((a) => propIds.has(a.propertyId)),
    auditVerification: state.auditVerification,
    invitedProperties: [] as Property[],
  };
}
