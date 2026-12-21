import { describe, expect, it } from 'vitest';
import type { RGBAImage } from '../server/vision/imageCodec';
import { encodePngBuffer } from '../server/vision/imageCodec';
import { analyzeCaptureQuality } from '../server/vision/qualityAnalyzer';
import { compareRoomPhotographs } from '../server/vision/comparisonEngine';
import { executeSixSeatInspectionPipeline, sanitizeNeutralObservation } from '../server/agents/sixSeatAgents';
import {
  computeSha256,
  createSignedFileUrl,
  resolveConfinedPath,
  saveImmutableFile,
  verifySignedFileRequest,
} from '../server/security/evidenceStore';
import { generateInspectionPdfReport } from '../server/reports/pdfGenerator';

/**
 * Helper to synthesize crisp architectural test room scenes (walls, window frame, baseboards, floor planks)
 * so all 12 Phase 9 scenarios execute against real pixel buffers deterministically.
 */
function synthesizeRoom(opts: {
  width?: number;
  height?: number;
  brightnessOffset?: number;
  shiftX?: number;
  blurRadius?: number;
  wallCrack?: boolean;
  waterStain?: boolean;
  brokenWindow?: boolean;
  missingSofa?: boolean;
  existingScratch?: boolean;
  differentRoomLayout?: boolean;
}): RGBAImage {
  const width = opts.width ?? 640;
  const height = opts.height ?? 480;
  const data = new Uint8Array(width * height * 4);
  const bright = opts.brightnessOffset ?? 0;
  const shift = opts.shiftX ?? 0;

  const setPx = (x: number, y: number, r: number, g: number, b: number) => {
    const sx = x + shift;
    if (sx < 0 || sx >= width || y < 0 || y >= height) return;
    const i = (y * width + sx) * 4;
    data[i] = Math.max(0, Math.min(255, Math.round(r + bright)));
    data[i + 1] = Math.max(0, Math.min(255, Math.round(g + bright)));
    data[i + 2] = Math.max(0, Math.min(255, Math.round(b + bright)));
    data[i + 3] = 255;
  };

  if (opts.differentRoomLayout) {
    // Completely different tiled bathroom geometry for wrong-room / unalignable scenario
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const tile = ((Math.floor(x / 32) + Math.floor(y / 32)) % 2) * 55;
        setPx(x, y, 60 + tile, 95 + tile, 125 + tile);
      }
    }
    return { width, height, data };
  }

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (y < 85) {
        // Ceiling
        setPx(x, y, 232, 230, 224);
      } else if (y < 325) {
        // Warm plaster wall with subtle texture
        const grain = ((x * 7 + y * 13) % 7) - 3;
        setPx(x, y, 224 + grain, 219 + grain, 209 + grain);
      } else if (y < 342) {
        // White baseboard trim
        setPx(x, y, 244, 243, 238);
      } else {
        // Hardwood floor planks with sharp plank seams
        const seam = y % 22 === 0 || x % 96 === 0 ? -42 : ((x + y) % 11) - 5;
        setPx(x, y, 178 + seam, 146 + seam, 112 + seam);
      }

      // Window frame & panes (center-back)
      if (x >= 220 && x <= 420 && y >= 110 && y <= 265) {
        const isFrame =
          x < 232 || x > 408 || y < 122 || y > 253 || (x >= 316 && x <= 324) || (y >= 184 && y <= 190);
        if (isFrame) {
          setPx(x, y, 48, 56, 68);
        } else {
          setPx(x, y, 195, 220, 238);
        }
      }

      // Furniture: sofa on right side unless missingSofa is true
      if (!opts.missingSofa && x >= 445 && x <= 605 && y >= 245 && y <= 360) {
        const cushionLine = x === 525 || y === 300 ? -35 : 0;
        setPx(x, y, 128 + cushionLine, 134 + cushionLine, 140 + cushionLine);
      }
    }
  }

  // Scenario: Existing damage (present in both baseline & current)
  if (opts.existingScratch) {
    for (let t = 0; t < 75; t++) {
      setPx(90 + t, 390 + Math.floor(t * 0.2), 55, 42, 32);
      setPx(90 + t, 391 + Math.floor(t * 0.2), 55, 42, 32);
    }
  }

  // Scenario: New wall crack (high-contrast jagged fissure on left wall)
  if (opts.wallCrack) {
    for (let y = 115; y < 305; y++) {
      const cx = Math.round(115 + Math.sin(y * 0.09) * 14);
      for (let dx = -3; dx <= 3; dx++) {
        setPx(cx + dx, y, 32, 28, 25);
      }
    }
  }

  // Scenario: New water stain on ceiling
  if (opts.waterStain) {
    for (let y = 18; y < 80; y++) {
      for (let x = 265; x < 395; x++) {
        const dist = Math.hypot((x - 330) / 58, (y - 49) / 26);
        if (dist < 1) {
          setPx(x, y, 138, 98, 56);
        }
      }
    }
  }

  // Scenario: Broken window glass spiderweb fractures
  if (opts.brokenWindow) {
    for (let r = 0; r < 68; r++) {
      for (let a = 0; a < 10; a++) {
        const ang = (a / 10) * Math.PI * 2;
        const px = Math.round(275 + Math.cos(ang) * r);
        const py = Math.round(160 + Math.sin(ang) * r * 0.7);
        setPx(px, py, 24, 28, 34);
        setPx(px + 1, py, 24, 28, 34);
      }
    }
  }

  // Scenario: Blur (box blur kernel)
  if (opts.blurRadius && opts.blurRadius > 0) {
    const r = opts.blurRadius;
    const blurred = new Uint8Array(data.length);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        let sr = 0;
        let sg = 0;
        let sb = 0;
        let cnt = 0;
        for (let dy = -r; dy <= r; dy += 2) {
          for (let dx = -r; dx <= r; dx += 2) {
            const nx = Math.max(0, Math.min(width - 1, x + dx));
            const ny = Math.max(0, Math.min(height - 1, y + dy));
            const idx = (ny * width + nx) * 4;
            sr += data[idx];
            sg += data[idx + 1];
            sb += data[idx + 2];
            cnt++;
          }
        }
        const out = (y * width + x) * 4;
        blurred[out] = Math.round(sr / cnt);
        blurred[out + 1] = Math.round(sg / cnt);
        blurred[out + 2] = Math.round(sb / cnt);
        blurred[out + 3] = 255;
      }
    }
    return { width, height, data: blurred };
  }

  return { width, height, data };
}

describe('ProofSnap 2.0 — Phase 9 Evaluation Scenarios (12 Scenarios)', () => {
  const cleanBaseline = synthesizeRoom({});

  it('Scenario 1: Clean room with no changes yields high SSIM and zero diff regions', () => {
    const res = compareRoomPhotographs(cleanBaseline, synthesizeRoom({}));
    expect(res.alignmentStatus).toBe('aligned');
    expect(res.ssimScore).toBeGreaterThan(0.99);
    expect(res.regions.length).toBe(0);
  });

  it('Scenario 2: New wall crack produces localized structural difference region and heatmap', () => {
    const cracked = synthesizeRoom({ wallCrack: true });
    const res = compareRoomPhotographs(cleanBaseline, cracked);
    expect(res.alignmentStatus).toBe('aligned');
    expect(res.regions.length).toBeGreaterThan(0);
    expect(res.heatmapPng.byteLength).toBeGreaterThan(500);
  });

  it('Scenario 3: New ceiling water stain is localized in upper region', () => {
    const stained = synthesizeRoom({ waterStain: true });
    const res = compareRoomPhotographs(cleanBaseline, stained);
    expect(res.regions.length).toBeGreaterThan(0);
    expect(res.regions.some((r) => r.y < 0.3)).toBe(true);
  });

  it('Scenario 4: Broken window creates strong structural difference over window pane', () => {
    const broken = synthesizeRoom({ brokenWindow: true });
    const res = compareRoomPhotographs(cleanBaseline, broken);
    expect(res.regions.length).toBeGreaterThan(0);
    expect(res.regions.some((r) => r.x >= 0.25 && r.x <= 0.65 && r.y >= 0.15 && r.y <= 0.65)).toBe(true);
    expect(res.ssimScore).toBeLessThan(0.995);
  });

  it('Scenario 5: Missing furniture (removed sofa) triggers localized right-side diff region', () => {
    const missing = synthesizeRoom({ missingSofa: true });
    const res = compareRoomPhotographs(cleanBaseline, missing);
    expect(res.regions.length).toBeGreaterThan(0);
    expect(res.regions.some((r) => r.x > 0.5)).toBe(true);
  });

  it('Scenario 6: Existing damage present in both baseline & current yields no false new-change region', () => {
    const baseWithScratch = synthesizeRoom({ existingScratch: true });
    const currWithSameScratch = synthesizeRoom({ existingScratch: true });
    const res = compareRoomPhotographs(baseWithScratch, currWithSameScratch);
    expect(res.ssimScore).toBeGreaterThan(0.99);
    expect(res.regions.length).toBe(0);
  });

  it('Scenario 7: Different lighting/brightness resists false positive damage via luminance normalization', () => {
    const darkerLighting = synthesizeRoom({ brightnessOffset: -36 });
    const res = compareRoomPhotographs(cleanBaseline, darkerLighting);
    expect(res.lightingDelta).toBeGreaterThan(20);
    expect(res.ssimScore).toBeGreaterThan(0.95);
    expect(res.regions.length).toBe(0);
  });

  it('Scenario 8: Minor camera shift aligns via NCC registration without crashing', () => {
    const shifted = synthesizeRoom({ shiftX: 16 });
    const res = compareRoomPhotographs(cleanBaseline, shifted);
    expect(['aligned', 'shifted']).toContain(res.alignmentStatus);
    expect(Math.abs(res.shiftX)).toBeGreaterThan(0);
  });

  it('Scenario 9: Blurry image is caught deterministically by Capture Quality Agent', () => {
    const sharpQuality = analyzeCaptureQuality(cleanBaseline, 'a'.repeat(64));
    const blurryImg = synthesizeRoom({ blurRadius: 8 });
    const blurryQuality = analyzeCaptureQuality(blurryImg, 'b'.repeat(64));
    expect(sharpQuality.blurVariance).toBeGreaterThan(blurryQuality.blurVariance);
    expect(blurryQuality.qualityScore).toBeLessThan(sharpQuality.qualityScore);
    expect(['warn', 'retake_required']).toContain(blurryQuality.qualityStatus);
  });

  it('Scenario 10: Duplicate photograph is flagged via SHA-256 and perceptual dHash', () => {
    const hash = 'c'.repeat(64);
    const dup = analyzeCaptureQuality(cleanBaseline, hash, [hash]);
    expect(dup.isDuplicate).toBe(true);
    expect(dup.issues.some((i) => i.toLowerCase().includes('duplicate'))).toBe(true);
  });

  it('Scenario 11: Incorrect room pairing is marked unalignable -> UNCERTAIN by Six-Seat Orchestrator', async () => {
    const basePng = encodePngBuffer(cleanBaseline);
    const wrongRoomPng = encodePngBuffer(synthesizeRoom({ differentRoomLayout: true }));
    const propId = 'prop_test_suite';
    const inspId = 'insp_test_suite';
    const baseKey = `${propId}/base/img_base_living.png`;
    const currKey = `${propId}/${inspId}/img_curr_wrong.png`;
    const savedBase = saveImmutableFile('evidence', baseKey, basePng);
    const savedCurr = saveImmutableFile('evidence', currKey, wrongRoomPng);

    const orch = await executeSixSeatInspectionPipeline({
      propertyId: propId,
      propertyName: 'Test Property',
      inspectionId: inspId,
      inspectionType: 'move_out',
      rooms: [
        {
          id: 'room_living',
          name: 'Living Room',
          roomType: 'living_room',
          fixtures: ['Oak floor'],
          checklistItems: ['Walls', 'Flooring'],
        },
      ],
      baselineImages: [
        {
          id: 'img_base_1',
          roomId: 'room_living',
          roomName: 'Living Room',
          roomType: 'living_room',
          surfaceTag: 'Walls',
          viewpointLabel: 'Main View',
          storageKey: baseKey,
          sha256: savedBase.sha256,
          mimeType: 'image/png',
          width: 640,
          height: 480,
          serverUploadedAt: new Date().toISOString(),
          qualityStatus: 'pass',
          qualityScore: 95,
          isDuplicate: false,
        },
      ],
      currentImages: [
        {
          id: 'img_curr_1',
          roomId: 'room_living',
          roomName: 'Living Room',
          roomType: 'living_room',
          surfaceTag: 'Walls',
          viewpointLabel: 'Main View',
          storageKey: currKey,
          sha256: savedCurr.sha256,
          mimeType: 'image/png',
          width: 640,
          height: 480,
          serverUploadedAt: new Date().toISOString(),
          qualityStatus: 'pass',
          qualityScore: 90,
          isDuplicate: false,
        },
      ],
      useGemini: false,
    });

    expect(orch.events.length).toBe(6);
    expect(orch.findings[0]?.classification).toBe('UNCERTAIN');
    expect(orch.findings[0]?.alignmentStatus).toBe('unalignable');
    expect(orch.findings[0]?.auditStatus).toBe('flagged');
    expect(orch.geminiCallsCount).toBe(0); // Cost guardrail skipped Gemini on unalignable pair
  });

  it('Scenario 12: Neutrality sanitizer strips fault language & PDF compiles disputed observations cleanly', async () => {
    const check = sanitizeNeutralObservation(
      'The tenant caused a deep crack and is responsible for the damage on the living wall.',
    );
    expect(check.hadFaultLanguage).toBe(true);
    expect(check.sanitized.toLowerCase()).not.toContain('tenant caused');
    expect(check.sanitized.toLowerCase()).not.toContain('responsible for');

    const pdf = await generateInspectionPdfReport({
      property: {
        id: 'prop_test_suite',
        name: 'Test Property',
        address: '100 Main St',
        propertyType: 'apartment',
      },
      inspection: {
        id: 'insp_test_suite',
        title: 'Move-Out Test Inspection',
        type: 'move_out',
        status: 'disputed',
        version: 1,
      },
      rooms: [{ id: 'room_living', name: 'Living Room', roomType: 'living_room' }],
      images: [
        {
          id: 'img_curr_1',
          roomId: 'room_living',
          surfaceTag: 'Walls',
          viewpointLabel: 'Main View',
          storageKey: 'prop_test_suite/insp_test_suite/img_curr_wrong.png',
          sha256: computeSha256(Buffer.from('test')),
          serverUploadedAt: new Date().toISOString(),
          qualityStatus: 'pass',
          qualityScore: 92,
        },
      ],
      findings: [
        {
          id: 'fnd_1',
          roomId: 'room_living',
          currentImageId: 'img_curr_1',
          classification: 'UNCERTAIN',
          surface: 'Living Room Wall',
          observation: check.sanitized,
          confidence: 0.65,
          ssimScore: 0.72,
          alignmentStatus: 'shifted',
          auditStatus: 'flagged',
          reviewStatus: 'disputed',
        },
      ],
      comments: [
        { authorName: 'Landlord', authorRole: 'landlord', body: 'Crack appeared after move-in.' },
        { authorName: 'Tenant', authorRole: 'tenant', body: 'Settling hairline crack existed previously.' },
      ],
      disputes: [
        {
          findingId: 'fnd_1',
          raisedByRole: 'tenant',
          reason: 'Conflicting observation regarding pre-existing hairline plaster settling.',
          status: 'open',
        },
      ],
    });

    expect(pdf.pdfSha256).toMatch(/^[a-f0-9]{64}$/);
    expect(pdf.verificationStatus).toBe('flagged');
    expect(pdf.unresolvedCount).toBe(1);
    const parsedUrl = new URL(pdf.downloadUrl, 'http://localhost:3000');
    expect(
      verifySignedFileRequest(
        'report',
        parsedUrl.searchParams.get('key')!,
        parsedUrl.searchParams.get('exp')!,
        parsedUrl.searchParams.get('sig')!,
      ),
    ).toBe(true);
    expect(() => resolveConfinedPath('/tmp/evidence', '../../etc/passwd')).toThrow();
    expect(createSignedFileUrl('report', pdf.storageKey, 60).url).toContain('/api/files/report');
  });
});
